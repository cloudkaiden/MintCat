// ============================================================
// 仙魔附魔 (EnchantSystem.js) —— 把主世界传说外观仙化/魔化
// ------------------------------------------------------------
// 与主场景合成不是一个维度：
//   · 时间：三阶段「开灵 6h → 重铸 10h → 注灵 12h」合计 28h，
//           是主场景传说（12h）的 2.3 倍；一次只能炼一件。
//   · 材料：每阶段都要「主世界星辉核心 + 本世界最高阶灵植/魔药
//           + 高阶灵矿/魔矿 + 灵石/魔晶」，中段还要吃一件史诗/传说祭品。
//   · 门禁：对应仙界猫/魔法猫已请到 + 周目数达标；仙界与魔法互斥，
//           所以每条配方只用本阵营资源，不会出现跨世界死锁。
// 流程：
//   start(id) 扣「胚子 + 第一阶段材料」→ 炉次进入 running；
//   阶段到时若下一阶段材料够 → 自动扣料续炼（离线也续）；
//   不够 → 停在 waiting，等玩家补料后 advance()。
//   最后一阶段完成 → 成品直接进 CosmeticSystem 背包（放回庭院才生效）。
// 存档键 ENCHANT_CONFIG.SAVE_KEY
// ============================================================
const { ENCHANT_CONFIG: EC, COSMETIC_ITEMS } = require('./config');
const { storage } = require('./platform');

const RECIPE_BY_ID = {};
EC.RECIPES.forEach((r) => { RECIPE_BY_ID[r.id] = r; });

const STAGES = EC.STAGES;
const MAX_JOBS = Math.max(1, EC.MAX_JOBS || 1);
const MAT_LABELS = { star_core: '星辉核心' };

class EnchantSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = {
      jobs: [],        // [{ id, stage, startAt, endAt, dur, state:'running'|'waiting' }]
      crafted: {},     // { recipeId: 件数 }
    };
    this.load();
    EnchantSystem._instance = this;
  }

  static get Instance() { return EnchantSystem._instance || null; }
  static reset() { EnchantSystem._instance = null; }

  _cosmetic() { return this.gm && this.gm.cosmeticSys; }
  _fairy() { return this.gm && this.gm.fairySys; }
  _magic() { return this.gm && this.gm.magicSys; }
  _garden(faction) {
    return faction === 'magic' ? (this.gm && this.gm.magicGardenSys) : (this.gm && this.gm.fairyGardenSys);
  }
  _mine(faction) {
    return faction === 'magic' ? (this.gm && this.gm.magicMineSys) : (this.gm && this.gm.fairyMineSys);
  }
  _rebirths() {
    const rs = this.gm && this.gm.rebirthSys;
    return rs && typeof rs.getRebirths === 'function' ? rs.getRebirths() : 0;
  }

  // 本阵营是否已开放（仙界/魔法学院互斥，同周目只会有一个为 true）
  factionUnlocked(faction) {
    if (this.gm && this.gm.godMode) return true;
    if (faction === 'magic') {
      const m = this._magic();
      return !!(m && m.unlocked());
    }
    const f = this._fairy();
    return !!(f && f.unlocked());
  }

  anyUnlocked() {
    return this.factionUnlocked('fairy') || this.factionUnlocked('magic');
  }

  // 与旧系统保持同名，方便 UI/测试统一判断
  unlocked() { return this.anyUnlocked(); }

  recipes() { return EC.RECIPES; }
  recipe(id) { return RECIPE_BY_ID[id] || null; }
  itemDef(id) { return COSMETIC_ITEMS.find((c) => c.id === id) || null; }
  factionDef(faction) { return EC.FACTIONS[faction] || null; }
  stageName(i) { return (STAGES[i] || {}).name || ''; }
  stageCount() { return STAGES.length; }

  // 单阶段基础耗时（秒）；预留 enchantSpeed 加速口子，默认 0
  speedBonus() {
    return (this.gm && this.gm.getTotalBonus) ? this.gm.getTotalBonus('enchantSpeed') : 0;
  }
  stageSeconds(id, stage) {
    const base = (STAGES[stage] || STAGES[STAGES.length - 1] || {}).seconds || 60;
    return base / (1 + this.speedBonus() / 100);
  }
  totalSeconds(id) {
    let sum = 0;
    STAGES.forEach((s, i) => { sum += this.stageSeconds(id, i); });
    return sum;
  }

  // 解锁：猫已拥有 + 周目达标的（godMode 直通）
  unlockState(id) {
    const r = RECIPE_BY_ID[id];
    if (!r) return { unlocked: false };
    const sys = r.faction === 'magic' ? this._magic() : this._fairy();
    const cat = r.unlock.catType;
    const hasCat = !!(sys && sys.getCount && sys.getCount(cat) > 0);
    const hasRebirths = this._rebirths() >= r.unlock.rebirths;
    const factionOk = this.factionUnlocked(r.faction);
    return {
      unlocked: factionOk && hasCat && hasRebirths,
      factionOk, hasCat, hasRebirths,
      needCat: cat, needRebirths: r.unlock.rebirths,
    };
  }

  // ---------- 资源读取/扣除 ----------
  _currency(faction) {
    if (faction === 'magic') {
      const m = this._magic();
      return m ? m.getMana() : 0;
    }
    const f = this._fairy();
    return f ? f.getStones() : 0;
  }

  _currencyName(faction) {
    const def = EC.FACTIONS[faction];
    return def ? def.currencyName : '灵石';
  }

  _matLabel(key) {
    if (MAT_LABELS[key]) return MAT_LABELS[key];
    const cs = this._cosmetic();
    if (cs && cs.getMaterialName) return cs.getMaterialName(key) || key;
    return key;
  }

  // 某阶段的需求明细（含 base 时 kind='base'）
  stageNeeds(id, stage) {
    const r = RECIPE_BY_ID[id];
    if (!r) return [];
    const st = r.stages[stage] || {};
    const out = [];
    const cs = this._cosmetic();
    const gs = this._garden(r.faction);
    const ms = this._mine(r.faction);
    Object.keys(st.mats || {}).forEach((k) => {
      out.push({
        kind: 'mat', key: k, label: this._matLabel(k),
        have: cs ? cs.getMaterialCount(k) : 0, need: st.mats[k],
      });
    });
    Object.keys(st.plants || {}).forEach((k) => {
      const sp = gs && gs.species ? gs.species(k) : null;
      out.push({
        kind: 'plant', key: k, label: sp ? sp.name : k,
        have: gs ? gs.plantCount(k) : 0, need: st.plants[k],
      });
    });
    Object.keys(st.ores || {}).forEach((k) => {
      const ore = ms && ms.ore ? ms.ore(k) : null;
      out.push({
        kind: 'ore', key: k, label: ore ? ore.name : k,
        have: ms ? ms.oreCount(k) : 0, need: st.ores[k],
      });
    });
    Object.keys(st.cosmetics || {}).forEach((k) => {
      const def = this.itemDef(k);
      out.push({
        kind: 'cosmetic', key: k, label: def ? def.name : k,
        have: cs ? cs.availableCount(k) : 0, need: st.cosmetics[k],
      });
    });
    if (st.stones > 0) {
      out.push({
        kind: 'currency', key: r.faction, label: this._currencyName(r.faction),
        have: this._currency(r.faction), need: st.stones,
      });
    }
    return out.map((n) => ({ ...n, ok: n.have >= n.need }));
  }

  _payNeeds(needs, faction) {
    const cs = this._cosmetic();
    const gs = this._garden(faction);
    const ms = this._mine(faction);
    for (let i = 0; i < needs.length; i++) {
      const n = needs[i];
      if (n.kind === 'mat') {
        if (!cs || !cs.removeMaterial(n.key, n.need)) return false;
      } else if (n.kind === 'plant') {
        if (!gs || !gs.removePlant(n.key, n.need)) return false;
      } else if (n.kind === 'ore') {
        if (!ms || !ms.removeOre(n.key, n.need)) return false;
      } else if (n.kind === 'cosmetic') {
        if (!cs || !cs.removeCosmetic(n.key, n.need)) return false;
      } else if (n.kind === 'currency') {
        if (faction === 'magic') {
          const m = this._magic();
          if (!m || !m.spendMana(n.need)) return false;
        } else {
          const f = this._fairy();
          if (!f || !f.spendStones(n.need)) return false;
        }
      }
    }
    return true;
  }

  // 可开炉判定（只检查第一阶段；后续阶段到时候再补）
  canStart(id) {
    const r = RECIPE_BY_ID[id];
    if (!r) return { ok: false, reasons: ['配方不存在'], miss: [] };
    // 成品必须登记在 COSMETIC_ITEMS 里，否则炼出来也进不了背包/格位
    if (!this.itemDef(r.item)) return { ok: false, reasons: ['成品外观未登记'], miss: [] };
    const reasons = [];
    const miss = [];
    const u = this.unlockState(id);
    if (!u.factionOk) reasons.push(r.faction === 'magic' ? '魔法学院未开放' : '仙界未开放');
    if (!u.hasCat) {
      const sys = r.faction === 'magic' ? this._magic() : this._fairy();
      const cat = sys && sys.catData ? sys.catData(u.needCat) : null;
      reasons.push('需先请到「' + (cat ? cat.name : '本界猫咪') + '」');
    }
    if (!u.hasRebirths) reasons.push('需 ' + u.needRebirths + ' 次闭关');
    if (this.isFull()) reasons.push('附魔炉一次只能炼一件');

    const cs = this._cosmetic();
    const baseDef = this.itemDef(r.base);
    const baseHave = cs ? cs.availableCount(r.base) : 0;
    miss.push({
      kind: 'base', key: r.base, label: baseDef ? baseDef.name : r.base,
      have: baseHave, need: 1, ok: baseHave >= 1,
    });
    if (baseHave < 1) reasons.push('缺未装备的「' + (baseDef ? baseDef.name : r.base) + '」');

    const needs = this.stageNeeds(id, 0);
    needs.forEach((n) => {
      miss.push(n);
      if (!n.ok) reasons.push('缺「' + n.label + '」' + n.have + '/' + n.need);
    });
    return { ok: reasons.length === 0, reasons, miss };
  }

  // 等待补料的炉次：还差哪一阶段材料
  advanceCheck() {
    const job = this.activeJob();
    if (!job || job.state !== 'waiting') return { ok: false, reasons: ['没有待补料的炉次'], miss: [] };
    const r = RECIPE_BY_ID[job.id];
    if (!r) return { ok: false, reasons: ['配方不存在'], miss: [] };
    const next = job.stage + 1;
    const needs = this.stageNeeds(job.id, next);
    const miss = needs.map((n) => ({ ...n, ok: n.have >= n.need }));
    const reasons = [];
    miss.forEach((n) => { if (!n.ok) reasons.push('缺「' + n.label + '」' + n.have + '/' + n.need); });
    return { ok: reasons.length === 0, reasons, miss, stage: next };
  }

  // 开炉：扣胚子 + 第一阶段材料
  start(id) {
    const r = RECIPE_BY_ID[id];
    if (!r) return { ok: false, reason: '配方不存在' };
    if (!this.itemDef(r.item)) return { ok: false, reason: '成品外观未登记' };
    const check = this.canStart(id);
    if (!check.ok) return { ok: false, reason: check.reasons[0] || '条件不足' };

    const cs = this._cosmetic();
    if (!cs || !cs.removeCosmetic(r.base, 1)) return { ok: false, reason: '胚子被占用' };
    const needs = this.stageNeeds(id, 0);
    if (!this._payNeeds(needs, r.faction)) {
      // 理论上前面的 canStart 已校验，这里失败只可能是并发改动，回滚胚子
      cs.addCosmetic(r.base, 1);
      return { ok: false, reason: '材料不足' };
    }

    const seconds = this.stageSeconds(id, 0);
    const now = Date.now();
    this.state.jobs.push({
      id,
      stage: 0,
      startAt: now,
      endAt: now + Math.round(seconds * 1000),
      dur: seconds,
      state: 'running',
    });
    this.save();
    if (this.gm && this.gm.analytics) {
      this.gm.analytics.track('enchant_start', { id, item: r.item, faction: r.faction, seconds });
    }
    return { ok: true, item: r.item, name: r.name, seconds, stage: 0 };
  }

  // 补料续炼（waiting → running）
  advance() {
    const job = this.activeJob();
    if (!job || job.state !== 'waiting') return { ok: false, reason: '当前没有待补料的炉次' };
    const r = RECIPE_BY_ID[job.id];
    if (!r) return { ok: false, reason: '配方不存在' };
    const check = this.advanceCheck();
    if (!check.ok) return { ok: false, reason: check.reasons[0] || '材料不足' };
    if (!this._payNeeds(check.miss, r.faction)) return { ok: false, reason: '材料不足' };

    const next = job.stage + 1;
    const seconds = this.stageSeconds(job.id, next);
    const now = Date.now();
    job.stage = next;
    job.state = 'running';
    job.startAt = now;
    job.endAt = now + Math.round(seconds * 1000);
    job.dur = seconds;
    this.save();
    return { ok: true, item: r.item, name: r.name, stage: next, seconds };
  }

  // ---------- 炉次查询 ----------
  jobs() { return this.state.jobs; }
  jobsCount() { return this.state.jobs.length; }
  maxJobs() { return MAX_JOBS; }
  isBusy() { return this.state.jobs.length > 0; }
  isFull() { return this.state.jobs.length >= MAX_JOBS; }
  activeJob() { return this.state.jobs[0] || null; }
  isWaiting() { const j = this.activeJob(); return !!(j && j.state === 'waiting'); }
  jobRecipe() { const j = this.activeJob(); return j ? RECIPE_BY_ID[j.id] || null : null; }

  // 当前阶段进度 0..1（waiting 时为 1）
  jobProgress(now) {
    const j = this.activeJob();
    if (!j) return 0;
    if (j.state === 'waiting') return 1;
    const t = now === undefined ? Date.now() : now;
    return Math.max(0, Math.min(1, (t - j.startAt) / Math.max(1, j.endAt - j.startAt)));
  }

  // 当前阶段剩余秒数
  jobRemaining(now) {
    const j = this.activeJob();
    if (!j) return 0;
    if (j.state === 'waiting') return 0;
    const t = now === undefined ? Date.now() : now;
    return Math.max(0, Math.ceil((j.endAt - t) / 1000));
  }

  // 每帧推进：阶段到时自动续炼（材料够）或停在 waiting
  update(dt) {
    let guard = 0;
    while (this.state.jobs.length && guard < 8) {
      const job = this.state.jobs[0];
      if (!job || job.state !== 'running') break;
      if (Date.now() < job.endAt) break;
      const r = RECIPE_BY_ID[job.id];
      if (!r) { this.state.jobs.shift(); this.save(); guard += 1; continue; }
      const next = job.stage + 1;
      if (next < r.stages.length) {
        const needs = this.stageNeeds(job.id, next);
        if (needs.every((n) => n.ok) && this._payNeeds(needs, r.faction)) {
          const seconds = this.stageSeconds(job.id, next);
          job.stage = next;
          job.startAt = job.endAt;             // 离线也接着炼，不吞时间
          job.endAt = job.startAt + Math.round(seconds * 1000);
          job.dur = seconds;
          this.save();
          guard += 1;
          if (Date.now() < job.endAt) break;
          continue;
        }
        job.state = 'waiting';
        this.save();
        break;
      }
      this._finishJob();
      guard += 1;
    }
  }

  _finishJob() {
    const j = this.state.jobs.shift();
    if (!j) return null;
    const r = RECIPE_BY_ID[j.id];
    if (!r) { this.save(); return null; }
    const cs = this._cosmetic();
    if (cs) cs.addCosmetic(r.item, 1);
    this.state.crafted[j.id] = (this.state.crafted[j.id] || 0) + 1;
    this.save();
    if (this.gm) {
      if (this.gm.analytics) this.gm.analytics.track('enchant_done', { id: j.id, item: r.item, faction: r.faction });
      if (this.gm.events) this.gm.events.emit('enchantDone', j.id, r.item);
    }
    return { id: j.id, item: r.item, name: r.name };
  }

  // 立即完成队首（测试/调试用）
  finishNow() { return this._finishJob(); }

  craftedCount(id) { return this.state.crafted[id] || 0; }
  totalCrafted() {
    let n = 0;
    Object.keys(this.state.crafted).forEach((k) => { n += this.state.crafted[k] || 0; });
    return n;
  }

  // ---------- 存档 ----------
  save() {
    try {
      if (storage.available) storage.setItem(EC.SAVE_KEY, JSON.stringify(this.getSaveState()));
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(EC.SAVE_KEY);
      if (raw) this.setLoadedState(JSON.parse(raw));
    } catch (e) { /* 损坏存档保持默认 */ }
  }

  getSaveState() {
    return {
      crafted: { ...this.state.crafted },
      jobs: this.state.jobs.map((j) => ({ ...j })),
    };
  }

  setLoadedState(s) {
    if (!s || typeof s !== 'object') return;
    if (s.crafted && typeof s.crafted === 'object') {
      Object.keys(s.crafted).forEach((id) => {
        const n = isFinite(s.crafted[id]) ? Math.floor(s.crafted[id]) : 0;
        if (RECIPE_BY_ID[id] && n > 0) this.state.crafted[id] = n;
      });
    }
    const raw = Array.isArray(s.jobs) ? s.jobs : [];
    const jobs = [];
    raw.slice(0, MAX_JOBS).forEach((j) => {
      if (!j || !RECIPE_BY_ID[j.id] || !isFinite(j.endAt) || j.endAt <= 0) return;
      const stage = isFinite(j.stage) ? Math.max(0, Math.min(STAGES.length - 1, Math.floor(j.stage))) : 0;
      jobs.push({
        id: j.id,
        stage,
        startAt: isFinite(j.startAt) ? j.startAt : j.endAt,
        endAt: j.endAt,
        dur: isFinite(j.dur) ? j.dur : 0,
        state: j.state === 'waiting' ? 'waiting' : 'running',
      });
    });
    this.state.jobs = jobs;
  }

  // 转生：附魔成品属材料/永久层，保留；炉次继续炼
  onRebirth() { this.save(); }

  fullReset() {
    this.state = { jobs: [], crafted: {} };
    try {
      if (storage.available) storage.removeItem(EC.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { EnchantSystem, ENCHANT_RECIPES: RECIPE_BY_ID };
