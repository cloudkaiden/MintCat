// ============================================================
// 新势力访问 (FactionVisitSystem.js) —— 功能预设
// ------------------------------------------------------------
// 用户当前只要「能跑通、可扩展」的骨架，视觉与入口留到下一轮设计：
//   · 仙界 / 魔法学院各有正面来客：给本世界固有资源 + 正向限时 buff
//   · 反派（魔道喵 / 黑魔法喵）：同样给资源，但 buff 有负值
//     （例如猫草产出 -25% 换花园生长 +40%）
// 触发：roll() 按「当前开放阵营 + 冷却 + 权重」抽一位来客进 pending；
//   玩家 accept() 后结算资源与 buff，decline() 只清掉本次来访。
// 所有 buff 统一写 BuffSystem（已支持负值），资源走各产线既有 API。
// 存档键 FACTION_VISIT_CONFIG.SAVE_KEY
// ============================================================
const { FACTION_VISIT_CONFIG: VC, FACTION_NPC_CONFIG: FN } = require('./config');
const { storage } = require('./platform');
const tapGuard = require('./tapGuard');

const GUEST_BY_ID = {};
VC.GUESTS.forEach((g) => { GUEST_BY_ID[g.id] = g; });
const NPC_BY_ID = {};
FN.NPC.forEach((n) => { NPC_BY_ID[n.id] = n; });
const MAX_PENDING = Math.max(1, VC.MAX_PENDING || 1);

// 老档没有 intro 字段时补一份默认值：教程未看、样本未领
function defaultIntro() {
  const out = {};
  Object.keys(FN.STARTER).forEach((w) => { out[w] = { seen: false, claimed: false }; });
  return out;
}

class FactionVisitSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = {
      pending: [],      // [{ id, at }]
      lastSpawnAt: 0,
      accepted: {},     // { guestId: 次数 }
      intro: defaultIntro(), // 每个世界的保底访客：教程看过 / 样本领过
    };
    this.load();
    FactionVisitSystem._instance = this;
  }

  static get Instance() { return FactionVisitSystem._instance || null; }
  static reset() { FactionVisitSystem._instance = null; }

  _fairy() { return this.gm && this.gm.fairySys; }
  _magic() { return this.gm && this.gm.magicSys; }

  // 当前可来访的阵营（仙魔互斥，同周目通常只有一个）
  currentWorld() {
    const m = this._magic();
    if (m && m.unlocked()) return 'magic';
    const f = this._fairy();
    if (f && f.unlocked()) return 'fairy';
    return null;
  }

  unlocked() { return !!(this.gm && this.gm.godMode) || !!this.currentWorld(); }

  guests(world) {
    return VC.GUESTS.filter((g) => !world || g.world === world);
  }

  guest(id) { return GUEST_BY_ID[id] || null; }

  // ---------- 阵营来访 NPC（第一层：占位 + 教程） ----------
  npc(id) { return NPC_BY_ID[id] || null; }

  // 该世界的保底引路 NPC：固定取配置里的正面阵营，不参与随机
  starterNpc(world) {
    const id = FN.STARTER[world];
    return id ? (NPC_BY_ID[id] || null) : null;
  }

  introState(world) {
    return (this.state.intro && this.state.intro[world]) || { seen: false, claimed: false };
  }

  tutorialSeen(world) { return !!this.introState(world).seen; }
  sampleClaimed(world) { return !!this.introState(world).claimed; }

  // 第一次点开即记为"讲过"；之后再点只是回看，不会重置任何东西
  markTutorialSeen(world, now) {
    const st = this.state.intro && this.state.intro[world];
    if (!st) return false;
    if (st.seen) return false;
    st.seen = true;
    this.save();
    return true;
  }

  // 领取入门样本：claimed 标记 + tapGuard 双保险，连点/回调重入都只发一次
  claimSample(world, now) {
    const st = this.state.intro && this.state.intro[world];
    if (!st) return { ok: false, reason: '该世界暂无阵营访客' };
    if (st.claimed) return { ok: false, reason: '样本已经领过了' };
    const cfg = FN.SAMPLE[world];
    const ms = world === 'magic' ? this._magicMine() : this._fairyMine();
    if (!cfg || !ms || typeof ms.addOre !== 'function') return { ok: false, reason: '矿脉尚未开放' };
    if (tapGuard.blocked('faction_sample_' + world, 800)) return { ok: false, reason: '手速太快' };
    const added = ms.addOre(cfg.ore, cfg.count);
    if (!added) return { ok: false, reason: '矿脉尚未开放' };
    st.claimed = true;
    st.seen = true;
    this.save();
    const t = now === undefined ? Date.now() : now;
    if (this.gm && this.gm.events) this.gm.events.emit('factionSampleClaimed', world, cfg.ore, t);
    return { ok: true, world, npc: this.starterNpc(world), sample: cfg };
  }

  _fairyMine() { return this.gm && this.gm.fairyMineSys; }
  _magicMine() { return this.gm && this.gm.magicMineSys; }

  getPending() {
    return this.state.pending
      .map((p) => GUEST_BY_ID[p.id])
      .filter(Boolean);
  }

  pendingCount() { return this.getPending().length; }
  hasPending() { return this.pendingCount() > 0; }
  isFull() { return this.pendingCount() >= MAX_PENDING; }

  // 冷却是否结束（秒级配置，按真实时间）
  offCooldown(now) {
    const t = now === undefined ? Date.now() : now;
    if (!this.state.lastSpawnAt) return true;
    return (t - this.state.lastSpawnAt) >= VC.INTERVAL_HOURS * 3600 * 1000;
  }

  // 抽取来访者；返回 { ok, guest, world, at } 或 { ok:false, reason }
  // rng 可注入（测试固定随机数），默认 Math.random
  roll(now, rng) {
    if (!VC.SPAWN_ENABLED) return { ok: false, reason: '来访总开关关闭' };
    const t = now === undefined ? Date.now() : now;
    const world = this.currentWorld();
    if (!world) return { ok: false, reason: '仙魔两界都未开放' };
    if (this.isFull()) return { ok: false, reason: '已有来客等待接待' };
    if (!this.offCooldown(t)) return { ok: false, reason: '来访冷却中' };

    const pool = this.guests(world);
    if (!pool.length) return { ok: false, reason: '该阵营暂无可来访者' };
    const r = typeof rng === 'function' ? rng : Math.random;
    const total = pool.reduce((n, g) => n + Math.max(0, g.weight || 0), 0);
    let pick = null;
    if (total > 0) {
      let roll = Math.max(0, Math.min(0.999999, Number(r()) || 0)) * total;
      for (let i = 0; i < pool.length; i++) {
        roll -= Math.max(0, pool[i].weight || 0);
        if (roll < 0) { pick = pool[i]; break; }
      }
    }
    if (!pick) pick = pool[pool.length - 1];

    this.state.pending.push({ id: pick.id, at: t });
    this.state.lastSpawnAt = t;
    this.save();
    return { ok: true, guest: pick, world, at: t };
  }

  // 接待：发放资源 + 写入限时 buff；返回 { ok, guest, grant, buffs }
  accept(id, now) {
    const idx = this.state.pending.findIndex((p) => !id || p.id === id);
    if (idx < 0) return { ok: false, reason: '没有这位来客' };
    const p = this.state.pending[idx];
    const g = GUEST_BY_ID[p.id];
    if (!g) { this.state.pending.splice(idx, 1); this.save(); return { ok: false, reason: '来客数据缺失' }; }

    this.state.pending.splice(idx, 1);
    const grant = this._grant(g);
    const buffs = [];
    const bs = this.gm && this.gm.buffSys;
    (g.buffs || []).forEach((b) => {
      if (!bs) return;
      const e = bs.add(b.type, b.value, b.dur, g.name, b.label);
      if (e) buffs.push({ type: b.type, value: b.value, label: b.label });
    });
    this.state.accepted[g.id] = (this.state.accepted[g.id] || 0) + 1;
    this.save();
    const t = now === undefined ? Date.now() : now;
    if (g.kind === 'villain' && this.gm && this.gm.events) {
      this.gm.events.emit('factionVillainAccepted', g.id, buffs, t);
    }
    return { ok: true, guest: g, grant, buffs };
  }

  // 拒绝：只清掉本次来访
  decline(id) {
    const idx = this.state.pending.findIndex((p) => !id || p.id === id);
    if (idx < 0) return { ok: false, reason: '没有这位来客' };
    const p = this.state.pending[idx];
    this.state.pending.splice(idx, 1);
    this.save();
    return { ok: true, guest: GUEST_BY_ID[p.id] || null };
  }

  // 资源发放：按来客所属世界走对应产线
  _grant(g) {
    const out = { stones: 0, plants: {}, ores: {} };
    const world = g.world;
    if (world === 'magic') {
      const m = this._magic();
      if (m && g.grant.stones) { m.addMana(g.grant.stones); out.stones = g.grant.stones; }
      const gs = this.gm && this.gm.magicGardenSys;
      Object.keys(g.grant.plants || {}).forEach((k) => {
        if (gs) { gs.addPlant(k, g.grant.plants[k]); out.plants[k] = g.grant.plants[k]; }
      });
      const ms = this.gm && this.gm.magicMineSys;
      Object.keys(g.grant.ores || {}).forEach((k) => {
        if (ms) { ms.addOre(k, g.grant.ores[k]); out.ores[k] = g.grant.ores[k]; }
      });
    } else {
      const f = this._fairy();
      if (f && g.grant.stones) { f.addStones(g.grant.stones); out.stones = g.grant.stones; }
      const gs = this.gm && this.gm.fairyGardenSys;
      Object.keys(g.grant.plants || {}).forEach((k) => {
        if (gs) { gs.addPlant(k, g.grant.plants[k]); out.plants[k] = g.grant.plants[k]; }
      });
      const ms = this.gm && this.gm.fairyMineSys;
      Object.keys(g.grant.ores || {}).forEach((k) => {
        if (ms) { ms.addOre(k, g.grant.ores[k]); out.ores[k] = g.grant.ores[k]; }
      });
    }
    return out;
  }

  acceptedCount(id) { return this.state.accepted[id] || 0; }

  // 新来访体系：正派/反派的逐次来访奖励都写在 NPC.visit 上
  // 与老 GUESTS 的 grant 字段同构，复用同一条发放逻辑
  grantVisit(npc) {
    if (!npc || !npc.visit) return { stones: 0, plants: {}, ores: {} };
    return this._grant({ world: npc.world, grant: npc.visit });
  }

  // ---------- 存档 ----------
  save() {
    try {
      if (storage.available) storage.setItem(VC.SAVE_KEY, JSON.stringify(this.getSaveState()));
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(VC.SAVE_KEY);
      if (raw) this.setLoadedState(JSON.parse(raw));
    } catch (e) { /* 损坏存档保持默认 */ }
  }

  getSaveState() {
    return {
      pending: this.state.pending.map((p) => ({ ...p })),
      lastSpawnAt: this.state.lastSpawnAt,
      accepted: { ...this.state.accepted },
      intro: JSON.parse(JSON.stringify(this.state.intro || defaultIntro())),
    };
  }

  setLoadedState(s) {
    if (!s || typeof s !== 'object') return;
    const pending = Array.isArray(s.pending) ? s.pending : [];
    this.state.pending = pending
      .filter((p) => p && GUEST_BY_ID[p.id])
      .slice(0, MAX_PENDING)
      .map((p) => ({ id: p.id, at: isFinite(p.at) ? p.at : 0 }));
    this.state.lastSpawnAt = isFinite(s.lastSpawnAt) ? s.lastSpawnAt : 0;
    if (s.accepted && typeof s.accepted === 'object') {
      Object.keys(s.accepted).forEach((k) => {
        const n = isFinite(s.accepted[k]) ? Math.floor(s.accepted[k]) : 0;
        if (GUEST_BY_ID[k] && n > 0) this.state.accepted[k] = n;
      });
    }
    // 老档没有 intro：整段走默认值，不报错、不重复弹教程
    const intro = defaultIntro();
    const src = (s.intro && typeof s.intro === 'object') ? s.intro : {};
    Object.keys(intro).forEach((w) => {
      const v = src[w];
      if (v && typeof v === 'object') {
        intro[w].seen = !!v.seen;
        intro[w].claimed = !!v.claimed;
      }
    });
    this.state.intro = intro;
  }

  // 转生：来访者清空（资源与 buff 已结算过，不重复）
  onRebirth() {
    this.state.pending = [];
    this.state.lastSpawnAt = 0;
    this.save();
  }

  fullReset() {
    this.state = { pending: [], lastSpawnAt: 0, accepted: {}, intro: defaultIntro() };
    try {
      if (storage.available) storage.removeItem(VC.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { FactionVisitSystem, FACTION_GUESTS: GUEST_BY_ID, FACTION_NPCS: NPC_BY_ID };
