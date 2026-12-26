// ============================================================
// 灵植系统 (FairyGardenSystem.js) —— 仙界花园（灵力经济）
// ------------------------------------------------------------
//   · 4 块灵田，4 个品种(rank1..4)：品种决定培植费 / 每秒灵石耗 / 生长时间 / 产量
//   · 播种一次性扣 plantCost；生长期间每秒扣 upkeep 灵石，灵石耗尽立即停耕
//     (进度冻结，回补灵石后继续)，灵石成为灵植产出的硬门槛
//   · 生长速度 = 品种 grow ÷ (1 + 修为 + 灵识·催生诀 + 花园生长)
//   · 产量 = 品种 yield × (1 + 修为 + 灵识·丰实诀 + lingPlantYield 套装)
//   · 产物进本系统库存，供灵器坊消耗
//   · 转生(onRebirth)：清空灵田当茬，保留产物库存(材料层)
// 存档键 FAIRY_GARDEN_CONFIG.SAVE_KEY（独立于主世界花园与仙界主存档）
// ============================================================
const { FAIRY_GARDEN_CONFIG: FGG } = require('./config');
const { storage } = require('./platform');

const SPECIES_BY_KEY = {};
FGG.SPECIES.forEach((s) => { SPECIES_BY_KEY[s.key] = s; });

class FairyGardenSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = {
      stock: {},                                        // { speciesKey: 灵植产物数 }
      // 灵田：null | { key, prog }，prog = 已累计生长秒数(灵石耗尽时冻结)
      plots: new Array(FGG.PLOT_COUNT).fill(null),
      totalHarvest: 0,                                  // 历史累计收获(统计)
    };
    this._paused = new Array(FGG.PLOT_COUNT).fill(false);
    this._saveClock = 0;
    this.load();
    FairyGardenSystem._instance = this;
  }

  static get Instance() { return FairyGardenSystem._instance || null; }
  static reset() { FairyGardenSystem._instance = null; }

  _fairy() { return this.gm && this.gm.fairySys; }

  // 仙界未开放时整条产线不可用
  unlocked() {
    if (this.gm && this.gm.godMode) return true;
    const f = this._fairy();
    return !!(f && f.unlocked());
  }

  species(key) { return SPECIES_BY_KEY[key] || null; }
  list() { return FGG.SPECIES; }

  // ---------- 加成口径 ----------
  // 全部走 gm.getTotalBonus：修为天赋树 + 灵识研发同口径累加
  _total(type) {
    return (this.gm && this.gm.getTotalBonus) ? this.gm.getTotalBonus(type) : 0;
  }

  // 生长速度倍率(1 = 品种原速)
  _speedMul() {
    const bonus = this._total('fairyPlantSpeed') + this._total('gardenGrowth');
    return 1 + bonus / 100;
  }

  // 产量加成(%)：修为天赋(仙界·灵植) + 灵识 + 灵器套装
  yieldBonus() {
    return this._total('fairyPlantYield') + this._total('lingPlantYield');
  }

  // 品种在一个生长周期内每秒的灵石消耗
  upkeepPerSec(key) {
    const sp = SPECIES_BY_KEY[key];
    return sp ? sp.upkeep : 0;
  }

  // 当前所有生长中灵田的每秒总耗
  totalUpkeep() {
    let total = 0;
    this.state.plots.forEach((p) => { if (p) total += this.upkeepPerSec(p.key); });
    return total;
  }

  // ---------- 灵田 ----------
  plotCount() { return FGG.PLOT_COUNT; }

  // 某品种成熟所需秒数(吃速度加成)
  growSeconds(key) {
    const sp = SPECIES_BY_KEY[key];
    if (!sp) return 60;
    return sp.grow / this._speedMul();
  }

  plotView(i) {
    if (i < 0 || i >= FGG.PLOT_COUNT) return 'locked';
    const p = this.state.plots[i];
    if (!p) return 'empty';
    return p.prog >= this.growSeconds(p.key) ? 'ready' : 'growing';
  }

  plotKey(i) {
    const p = this.state.plots[i];
    return p ? p.key : null;
  }

  plotProgress(i) {
    const p = this.state.plots[i];
    if (!p) return 0;
    return Math.max(0, Math.min(1, p.prog / this.growSeconds(p.key)));
  }

  plotRemaining(i) {
    const p = this.state.plots[i];
    if (!p) return 0;
    return Math.max(0, Math.ceil(this.growSeconds(p.key) - p.prog));
  }

  // 该灵田是否因灵石耗尽停耕
  plotPaused(i) { return !!this._paused[i]; }

  // 播种(消耗灵石培植费)
  plant(i, seedKey) {
    if (i < 0 || i >= FGG.PLOT_COUNT) return false;
    if (!this.unlocked()) return false;
    if (this.state.plots[i]) return false;
    let key = seedKey;
    if (!key) {
      for (let k = FGG.SPECIES.length - 1; k >= 0; k--) {
        if (this.canPlant(FGG.SPECIES[k].key)) { key = FGG.SPECIES[k].key; break; }
      }
    }
    if (!key || !SPECIES_BY_KEY[key] || !this.canPlant(key)) return false;
    const f = this._fairy();
    if (!f || !f.spendStones(SPECIES_BY_KEY[key].plantCost)) return false;
    this.state.plots[i] = { key, prog: 0 };
    this._paused[i] = false;
    this.save();
    return true;
  }

  // 灵石是否够付某品种的培植费
  canPlant(key) {
    const sp = SPECIES_BY_KEY[key];
    const f = this._fairy();
    if (!sp || !f) return false;
    return f.getStones() >= sp.plantCost;
  }

  // 第一个空灵田(没有返回 -1)
  firstEmptyPlot() {
    for (let i = 0; i < FGG.PLOT_COUNT; i++) if (!this.state.plots[i]) return i;
    return -1;
  }

  // 反派契约期间：灵植整条产线停产（不生长、不扣灵石、不可收获）
  _contractBlocked() {
    const c = this.gm && this.gm.factionContractSys;
    return !!(c && typeof c.blocked === 'function' && c.blocked('fairy'));
  }

  // 收获：成熟才可收。产量 = 品种 yield × (1 + 加成)，向下取整至少 1
  harvest(i) {
    if (this._contractBlocked()) return null;
    if (this.plotView(i) !== 'ready') return null;
    const p = this.state.plots[i];
    const sp = SPECIES_BY_KEY[p.key];
    if (!sp) { this.state.plots[i] = null; return null; }
    const count = Math.max(1, Math.round(sp.yield * (1 + this.yieldBonus() / 100)));
    this.state.stock[p.key] = (this.state.stock[p.key] || 0) + count;
    this.state.totalHarvest += count;
    this.state.plots[i] = null;
    this._paused[i] = false;
    this.save();
    if (this.gm && this.gm.analytics) {
      this.gm.analytics.track('fairy_plant_harvest', { key: p.key, count });
    }
    return { key: p.key, name: sp.name, count };
  }

  // 每帧结算：生长 + 持续扣灵石；灵石为 0 时停耕(进度冻结)
  update(dt) {
    if (!(dt > 0) || !this.unlocked()) return;
    if (this._contractBlocked()) return;
    const f = this._fairy();
    if (!f) return;
    const speed = this._speedMul();
    let changed = false;
    for (let i = 0; i < FGG.PLOT_COUNT; i++) {
      const p = this.state.plots[i];
      if (!p) { this._paused[i] = false; continue; }
      if (p.prog >= this.growSeconds(p.key)) { this._paused[i] = false; continue; }
      const upkeep = this.upkeepPerSec(p.key);
      const want = upkeep * dt;
      const got = f.drainStones(want);
      const growDt = upkeep > 0 ? dt * (got / want) : dt;
      if (growDt > 0) {
        p.prog = Math.min(this.growSeconds(p.key), p.prog + growDt * speed);
        changed = true;
      }
      this._paused[i] = got + 1e-9 < want;
    }
    if (changed) {
      this._saveClock += dt;
      if (this._saveClock >= 8) { this._saveClock = 0; this.save(); }
    }
  }

  // ---------- 产物库存(灵器坊消耗) ----------
  plantCount(key) { return this.state.stock[key] || 0; }

  totalPlantCount() {
    let n = 0;
    Object.keys(this.state.stock).forEach((k) => { n += this.state.stock[k] || 0; });
    return n;
  }

  // 产物清单(UI 用)
  stockList() {
    const out = [];
    FGG.SPECIES.forEach((s) => {
      const n = this.state.stock[s.key] || 0;
      if (n > 0) out.push({ ...s, count: n });
    });
    return out;
  }

  addPlant(key, n) {
    const add = Math.max(0, Math.floor(n || 0));
    if (!SPECIES_BY_KEY[key] || add <= 0) return 0;
    this.state.stock[key] = this.plantCount(key) + add;
    this.save();
    return add;
  }

  removePlant(key, n) {
    const need = Math.max(0, Math.floor(n || 0));
    if (need <= 0) return true;
    if (this.plantCount(key) < need) return false;
    this.state.stock[key] -= need;
    this.save();
    return true;
  }

  // 灵植精炼：3 株低阶 → 1 株下一阶(库存条点一下即可)
  refinePlant(key, times) {
    const sp = SPECIES_BY_KEY[key];
    if (!sp) return { ok: false, reason: '没有这种灵植' };
    // 只在同一系内往上升一阶，避免主系最高阶串到副系去
    const next = FGG.SPECIES.find((s) => s.family === sp.family && s.rank === sp.rank + 1);
    if (!next) return { ok: false, reason: sp.name + '已是最高阶' };
    const rate = FGG.REFINE_RATE || 3;
    const n = Math.max(1, Math.floor(times || 1));
    const cost = rate * n;
    if (this.plantCount(key) < cost) {
      return { ok: false, reason: '「' + sp.name + '」不足 ' + cost + ' 株' };
    }
    this.state.stock[key] = this.plantCount(key) - cost;
    this.state.stock[next.key] = this.plantCount(next.key) + n;
    this.save();
    return { ok: true, from: sp, to: next, spent: cost, got: n };
  }

  // ---------- 存档 ----------
  save() {
    try {
      if (storage.available) {
        storage.setItem(FGG.SAVE_KEY, JSON.stringify(this.getSaveState()));
      }
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(FGG.SAVE_KEY);
      if (raw) this.setLoadedState(JSON.parse(raw));
    } catch (e) { /* 损坏存档保持默认 */ }
  }

  getSaveState() {
    return {
      stock: { ...this.state.stock },
      plots: this.state.plots.map((p) => (p ? { key: p.key, prog: p.prog } : null)),
      totalHarvest: Math.max(0, Math.round(this.state.totalHarvest || 0)),
    };
  }

  setLoadedState(s) {
    if (!s || typeof s !== 'object') return;
    const num = (v) => (isFinite(v) && v > 0 ? Math.floor(v) : 0);
    if (s.stock && typeof s.stock === 'object') {
      Object.keys(s.stock).forEach((k) => {
        const n = num(parseInt(s.stock[k], 10));
        if (SPECIES_BY_KEY[k] && n > 0) this.state.stock[k] = n;
      });
    }
    if (Array.isArray(s.plots)) {
      for (let i = 0; i < FGG.PLOT_COUNT; i++) {
        const p = s.plots[i];
        if (!p || !SPECIES_BY_KEY[p.key] || !isFinite(p.prog) || p.prog <= 0) continue;
        this.state.plots[i] = { key: p.key, prog: Number(p.prog) };
      }
    }
    this.state.totalHarvest = num(parseInt(s.totalHarvest, 10));
  }

  // 转生：灵田当茬清空，产物库存保留
  onRebirth() {
    this.state.plots = new Array(FGG.PLOT_COUNT).fill(null);
    this._paused = new Array(FGG.PLOT_COUNT).fill(false);
    this.save();
  }

  // 彻底重置
  fullReset() {
    this.state = {
      stock: {},
      plots: new Array(FGG.PLOT_COUNT).fill(null),
      totalHarvest: 0,
    };
    this._paused = new Array(FGG.PLOT_COUNT).fill(false);
    this._saveClock = 0;
    try {
      if (storage.available) storage.removeItem(FGG.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { FairyGardenSystem, FAIRY_SPECIES: SPECIES_BY_KEY };
