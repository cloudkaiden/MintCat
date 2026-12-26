// ============================================================
// 灵蕴系统 (FairyMineSystem.js) —— 仙界矿脉（灵力经济）
// ------------------------------------------------------------
//   · 4 条灵脉，每条只出一种灵矿；后三条用灵石解锁
//   · 开采改为「开关式持续开采」：开启后每秒扣 upkeep 灵石、产矿石
//   · 每秒产出 = 灵脉 base × 镐子 mult × (1 + 修为 + 灵识·探脉诀 + lingOreYield)
//   · 灵石耗尽自动停采(开关保持开启，灵石回补后继续)
//   · 镐子 5 档(灵石购买)，mult 同时作用于所有灵脉
//   · 转生：矿石 / 镐子 / 已解锁灵脉全部保留(材料层)，仅关闭开采开关
// 存档键 FAIRY_MINE_CONFIG.SAVE_KEY
// ============================================================
const { FAIRY_MINE_CONFIG: FMC } = require('./config');
const { storage } = require('./platform');

const VEIN_BY_ID = {};
FMC.VEINS.forEach((v) => { VEIN_BY_ID[v.id] = v; });
const ORE_BY_KEY = {};
FMC.ORES.forEach((o) => { ORE_BY_KEY[o.key] = o; });

class FairyMineSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = {
      ores: {},                 // { oreKey: 数量 }(内部可含小数，展示取整)
      veins: { [FMC.VEINS[0].id]: true }, // 已解锁灵脉(id → true)，首条免费
      active: {},               // 正在开采的灵脉(id → true)
      pickTier: 1,              // 当前镐子档位(1..5)
      totalMined: 0,            // 历史累计开采量(统计)
    };
    this._saveClock = 0;
    this.load();
    FairyMineSystem._instance = this;
  }

  static get Instance() { return FairyMineSystem._instance || null; }
  static reset() { FairyMineSystem._instance = null; }

  _fairy() { return this.gm && this.gm.fairySys; }

  unlocked() {
    if (this.gm && this.gm.godMode) return true;
    const f = this._fairy();
    return !!(f && f.unlocked());
  }

  veins() { return FMC.VEINS; }
  vein(id) { return VEIN_BY_ID[id] || null; }
  ore(key) { return ORE_BY_KEY[key] || null; }
  ores() { return FMC.ORES; }

  isVeinUnlocked(id) { return !!(this.state.veins[id] || (VEIN_BY_ID[id] && VEIN_BY_ID[id].unlockCost === 0)); }

  // 解锁灵脉(消耗灵石)
  unlockVein(id) {
    const v = VEIN_BY_ID[id];
    const f = this._fairy();
    if (!v || this.isVeinUnlocked(id)) return { ok: false, reason: '已解锁' };
    if (!f) return { ok: false, reason: '仙界未开放' };
    if (f.getStones() < v.unlockCost) return { ok: false, reason: '灵石不足' };
    if (!f.spendStones(v.unlockCost)) return { ok: false, reason: '灵石不足' };
    this.state.veins[id] = true;
    this.save();
    return { ok: true };
  }

  // ---------- 镐子 ----------
  pick() { return FMC.PICK_TIERS[this.currentPickIndex()] || FMC.PICK_TIERS[0]; }

  currentPickIndex() {
    const i = FMC.PICK_TIERS.findIndex((t) => t.tier === this.state.pickTier);
    return i < 0 ? 0 : i;
  }

  nextPick() {
    const i = this.currentPickIndex();
    return FMC.PICK_TIERS[i + 1] || null;
  }

  upgradePick() {
    const f = this._fairy();
    const next = this.nextPick();
    if (!next) return { ok: false, reason: '已满级' };
    if (!f) return { ok: false, reason: '仙界未开放' };
    if (f.getStones() < next.cost) return { ok: false, reason: '灵石不足' };
    if (!f.spendStones(next.cost)) return { ok: false, reason: '灵石不足' };
    this.state.pickTier = next.tier;
    this.save();
    return { ok: true, tier: next.tier };
  }

  // ---------- 持续开采 ----------
  _total(type) {
    return (this.gm && this.gm.getTotalBonus) ? this.gm.getTotalBonus(type) : 0;
  }

  // 开采速度加成(%)：修为天赋(仙界·灵蕴) + 灵识 + 灵器套装
  yieldBonus() {
    return this._total('fairyOreRate') + this._total('lingOreYield');
  }

  // 某灵脉每秒产出(含镐子与所有加成，小数)
  ratePerSec(veinId) {
    const v = VEIN_BY_ID[veinId];
    if (!v) return 0;
    return v.base * this.pick().mult * (1 + this.yieldBonus() / 100);
  }

  // 某灵脉每秒灵石消耗
  upkeepPerSec(veinId) {
    const v = VEIN_BY_ID[veinId];
    return v ? v.upkeep : 0;
  }

  isActive(id) { return !!(this.state.active[id] && this.isVeinUnlocked(id)); }

  activeCount() {
    let n = 0;
    FMC.VEINS.forEach((v) => { if (this.isActive(v.id)) n += 1; });
    return n;
  }

  // 所有开采中灵脉的每秒总耗
  totalUpkeep() {
    let total = 0;
    FMC.VEINS.forEach((v) => { if (this.isActive(v.id)) total += v.upkeep; });
    return total;
  }

  // 开关灵脉开采
  toggleVein(id) {
    const v = VEIN_BY_ID[id];
    if (!v || !this.isVeinUnlocked(id)) return { ok: false, reason: '未解锁' };
    if (!this.unlocked()) return { ok: false, reason: '仙界未开放' };
    if (this.state.active[id]) delete this.state.active[id];
    else this.state.active[id] = true;
    this.save();
    return { ok: true, active: !!this.state.active[id] };
  }

  // 灵石耗尽时正在开采的灵脉
  isStalled() {
    const f = this._fairy();
    return !!(f && this.activeCount() > 0 && f.stones <= 0);
  }

  // 每帧结算：开采 + 持续扣灵石
  update(dt) {
    if (!(dt > 0) || !this.unlocked()) return;
    const f = this._fairy();
    if (!f) return;
    let changed = false;
    for (let i = 0; i < FMC.VEINS.length; i++) {
      const v = FMC.VEINS[i];
      if (!this.isActive(v.id)) continue;
      const want = v.upkeep * dt;
      const got = want > 0 ? f.drainStones(want) : 0;
      const k = want > 0 ? got / want : 0;
      const add = this.ratePerSec(v.id) * dt * k;
      if (add > 0) {
        this.state.ores[v.ore] = (this.state.ores[v.ore] || 0) + add;
        this.state.totalMined += add;
        changed = true;
      }
    }
    if (changed) {
      this._saveClock += dt;
      if (this._saveClock >= 8) { this._saveClock = 0; this.save(); }
    }
  }

  // ---------- 矿石库存(灵器坊消耗) ----------
  oreCount(key) { return Math.floor(this.state.ores[key] || 0); }

  totalOreCount() {
    let n = 0;
    Object.keys(this.state.ores).forEach((k) => { n += Math.floor(this.state.ores[k] || 0); });
    return n;
  }

  stockList() {
    const out = [];
    FMC.ORES.forEach((o) => {
      const n = this.oreCount(o.key);
      if (n > 0) out.push({ ...o, count: n });
    });
    return out;
  }

  addOre(key, n) {
    const add = Math.max(0, Math.floor(n || 0));
    if (!ORE_BY_KEY[key] || add <= 0) return 0;
    this.state.ores[key] = (this.state.ores[key] || 0) + add;
    this.save();
    return add;
  }

  removeOre(key, n) {
    const need = Math.max(0, Math.floor(n || 0));
    if (need <= 0) return true;
    if (this.oreCount(key) < need) return false;
    this.state.ores[key] = (this.state.ores[key] || 0) - need;
    this.save();
    return true;
  }

  // 灵蕴精炼：3 份低阶矿 → 1 份下一阶(库存条点一下即可)
  refineOre(key, times) {
    const ore = ORE_BY_KEY[key];
    if (!ore) return { ok: false, reason: '没有这种灵蕴' };
    // 只在同一系内往上升一阶，避免主系最高阶串到副系去
    const next = FMC.ORES.find((o) => o.family === ore.family && o.rank === ore.rank + 1);
    if (!next) return { ok: false, reason: ore.name + '已是最高阶' };
    const rate = FMC.REFINE_RATE || 3;
    const n = Math.max(1, Math.floor(times || 1));
    const cost = rate * n;
    if (this.oreCount(key) < cost) {
      return { ok: false, reason: '「' + ore.name + '」不足 ' + cost + ' 份' };
    }
    this.state.ores[key] = this.oreCount(key) - cost;
    this.state.ores[next.key] = this.oreCount(next.key) + n;
    this.save();
    return { ok: true, from: ore, to: next, spent: cost, got: n };
  }

  // ---------- 存档 ----------
  save() {
    try {
      if (storage.available) {
        storage.setItem(FMC.SAVE_KEY, JSON.stringify(this.getSaveState()));
      }
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(FMC.SAVE_KEY);
      if (raw) this.setLoadedState(JSON.parse(raw));
    } catch (e) { /* 损坏存档保持默认 */ }
  }

  getSaveState() {
    const ores = {};
    Object.keys(this.state.ores).forEach((k) => {
      const v = this.state.ores[k] || 0;
      if (v > 0) ores[k] = Math.round(v * 10000) / 10000;
    });
    return {
      ores,
      veins: { ...this.state.veins },
      active: { ...this.state.active },
      pickTier: this.state.pickTier,
      totalMined: Math.max(0, Math.round(this.state.totalMined || 0)),
    };
  }

  setLoadedState(s) {
    if (!s || typeof s !== 'object') return;
    const num = (v) => (isFinite(v) && v > 0 ? Math.floor(v) : 0);
    if (s.ores && typeof s.ores === 'object') {
      Object.keys(s.ores).forEach((k) => {
        const n = parseFloat(s.ores[k]);
        if (ORE_BY_KEY[k] && isFinite(n) && n > 0) this.state.ores[k] = n;
      });
    }
    if (s.veins && typeof s.veins === 'object') {
      Object.keys(s.veins).forEach((id) => {
        if (VEIN_BY_ID[id] && s.veins[id]) this.state.veins[id] = true;
      });
    }
    if (s.active && typeof s.active === 'object') {
      Object.keys(s.active).forEach((id) => {
        if (VEIN_BY_ID[id] && s.active[id] && this.isVeinUnlocked(id)) this.state.active[id] = true;
      });
    }
    const tier = num(parseInt(s.pickTier, 10));
    if (FMC.PICK_TIERS.some((t) => t.tier === tier)) this.state.pickTier = tier;
    this.state.totalMined = num(parseInt(s.totalMined, 10));
  }

  // 转生：材料层(矿石/镐子/灵脉)全保留，仅关闭开采开关
  onRebirth() {
    this.state.active = {};
    this.save();
  }

  fullReset() {
    this.state = {
      ores: {},
      veins: { [FMC.VEINS[0].id]: true },
      active: {},
      pickTier: 1,
      totalMined: 0,
    };
    this._saveClock = 0;
    try {
      if (storage.available) storage.removeItem(FMC.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { FairyMineSystem, FAIRY_ORE: ORE_BY_KEY };
