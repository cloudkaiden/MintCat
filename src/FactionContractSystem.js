// FactionContractSystem.js —— 反派来访的「交换契约」
// ------------------------------------------------------------
// 口径：给一笔材料，换一段时间内「本界主资源产出提高 + 本界次级资源停产」。
//   · 仙界：灵石↑ / 灵植停产；魔法界：魔晶↑ / 魔药停产
//   · 同世界同时只挂一份；新的「增益% × 时长」更大才覆盖，剩余时间不累加
//   · 两界互不影响，可各挂一份
//   · 到期按墙钟 endAt 判定，离线照常倒计时
// 存档：douyin_bzm_faction_contract(只存未到期条目)
// ============================================================
const { FACTION_NPC_CONFIG: FN } = require('./config');
const { storage } = require('./platform');

const CFG = FN.CONTRACT;
const SAVE_KEY = CFG.SAVE_KEY;
const WORLDS = ['fairy', 'magic'];

function emptyState() {
  const s = {};
  WORLDS.forEach((w) => { s[w] = null; });
  return s;
}

class FactionContractSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = emptyState();
    this.load();
    FactionContractSystem._instance = this;
  }

  static get Instance() { return FactionContractSystem._instance || null; }
  static reset() { FactionContractSystem._instance = null; }

  // 面板展示用的契约预览：说清楚给什么 / 提高什么 / 停什么 / 多久
  preview(npc) {
    if (!npc || !npc.effect) return null;
    return {
      world: npc.world,
      npcId: npc.id,
      name: npc.name,
      img: npc.img,
      grant: npc.visit || { stones: 0 },
      boostType: npc.effect.buffType,
      boost: npc.effect.boost,
      durMin: npc.effect.durMin,
      stopName: npc.effect.stopName || CFG.STOP_TEXT[npc.world] || '',
    };
  }

  // 收下契约：先结算材料，再写入 buff 与停产窗口
  // 返回值 ok=false 时表示「已有更强的契约在生效」，玩家不收这次
  accept(npc, now) {
    if (!npc || !npc.effect) return { ok: false, reason: '这不是契约来客' };
    const t = now === undefined ? Date.now() : now;
    const durSec = Math.max(1, Math.round(npc.effect.durMin * 60));
    const endAt = t + durSec * 1000;
    const world = npc.world;
    const cur = this.state[world];

    if (cur && cur.endAt > t) {
      const curLeftMin = (cur.endAt - t) / 60000;
      const curScore = cur.boost * curLeftMin;
      const newScore = npc.effect.boost * npc.effect.durMin;
      if (newScore <= curScore) {
        return { ok: false, reason: '已有更强的契约在生效', current: cur };
      }
    }

    const fm = this.gm && this.gm.factionVisitSys;
    const grant = fm && typeof fm.grantVisit === 'function'
      ? fm.grantVisit(npc)
      : { stones: 0, plants: {}, ores: {} };

    const bs = this.gm && this.gm.buffSys;
    if (bs && typeof bs.add === 'function') {
      const label = npc.effect.buffType === 'fairyStoneRate' ? '灵石产出' : '魔晶产出';
      bs.add(npc.effect.buffType, npc.effect.boost, durSec, npc.name, label);
    }

    const replaced = !!(cur && cur.endAt > t);
    this.state[world] = {
      npcId: npc.id,
      name: npc.name,
      boostType: npc.effect.buffType,
      boost: npc.effect.boost,
      stopName: npc.effect.stopName || CFG.STOP_TEXT[world] || '',
      durMin: npc.effect.durMin,
      startAt: t,
      endAt,
      stopUntil: endAt,
    };
    this.save();
    if (this.gm && this.gm.events) {
      this.gm.events.emit('factionContractAccepted', world, npc.id, this.state[world], grant);
    }
    return { ok: true, replaced, contract: this.state[world], grant };
  }

  // 拒绝：不写契约、不发材料，由调用方让访客离开
  decline(npc) {
    if (this.gm && this.gm.events) {
      this.gm.events.emit('factionContractDeclined', npc && npc.world, npc && npc.id);
    }
    return { ok: true };
  }

  blocked(world, now) {
    const c = this.state[world];
    if (!c) return false;
    const t = now === undefined ? Date.now() : now;
    return c.stopUntil > t;
  }

  remaining(world, now) {
    const c = this.state[world];
    if (!c) return 0;
    const t = now === undefined ? Date.now() : now;
    return Math.max(0, Math.round((c.stopUntil - t) / 1000));
  }

  // UI 用：当前生效的契约（已过期的自动清掉）
  getActive(now) {
    const t = now === undefined ? Date.now() : now;
    let changed = false;
    const out = [];
    WORLDS.forEach((w) => {
      const c = this.state[w];
      if (!c) return;
      if (c.endAt <= t) { this.state[w] = null; changed = true; return; }
      out.push({
        world: w,
        npcId: c.npcId,
        name: c.name,
        boost: c.boost,
        stopName: c.stopName,
        remaining: Math.max(0, Math.round((c.endAt - t) / 1000)),
      });
    });
    if (changed) this.save();
    return out;
  }

  // 到期清理（每帧或 UI 打开时调用都安全）
  prune(now) {
    const t = now === undefined ? Date.now() : now;
    let changed = false;
    WORLDS.forEach((w) => {
      if (this.state[w] && this.state[w].endAt <= t) { this.state[w] = null; changed = true; }
    });
    if (changed) this.save();
    return changed;
  }

  save() {
    try {
      if (!storage.available) return;
      storage.setItem(SAVE_KEY, JSON.stringify(this.getSaveState()));
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(SAVE_KEY);
      if (raw) this.setLoadedState(JSON.parse(raw));
    } catch (e) { /* 损坏存档保持默认 */ }
  }

  getSaveState() {
    const out = {};
    WORLDS.forEach((w) => { out[w] = this.state[w] ? { ...this.state[w] } : null; });
    return out;
  }

  setLoadedState(s) {
    if (!s || typeof s !== 'object') return;
    const now = Date.now();
    WORLDS.forEach((w) => {
      const c = s[w];
      if (!c || typeof c !== 'object') { this.state[w] = null; return; }
      if (!isFinite(c.endAt) || c.endAt <= now) { this.state[w] = null; return; }
      this.state[w] = {
        npcId: typeof c.npcId === 'string' ? c.npcId : '',
        name: c.name || '',
        boostType: c.boostType || '',
        boost: isFinite(c.boost) ? Number(c.boost) : 0,
        stopName: c.stopName || CFG.STOP_TEXT[w] || '',
        durMin: isFinite(c.durMin) ? Number(c.durMin) : 0,
        startAt: isFinite(c.startAt) ? Number(c.startAt) : 0,
        endAt: Number(c.endAt),
        stopUntil: isFinite(c.stopUntil) ? Number(c.stopUntil) : Number(c.endAt),
      };
    });
  }

  onRebirth() {
    this.state = emptyState();
    this.save();
  }

  fullReset() {
    this.state = emptyState();
    try {
      if (storage.available) storage.removeItem(SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { FactionContractSystem };
