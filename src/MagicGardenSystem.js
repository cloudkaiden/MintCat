// ============================================================
// 魔药系统 (MagicGardenSystem.js) —— 魔法学院花园（魔晶经济）
// ------------------------------------------------------------
//   · 4 块魔田，4 个品种(rank1..4)：品种决定培植费 / 每秒魔晶耗 / 生长时间 / 产量
//   · 播种一次性扣 plantCost；生长期间每秒扣 upkeep 魔晶，魔晶耗尽立即停耕
//     (进度冻结，回补魔晶后继续)，魔晶成为魔药产出的硬门槛
//   · 生长速度 = 品种 grow ÷ (1 + 魔法学院天赋 + 魔研·催生咒)
//   · 产量 = 品种 yield × (1 + 魔法学院天赋 + 魔研·丰盈咒)
//   · 产物进本系统库存，供魔器坊消耗
//   · 转生(onRebirth)：清空魔田当茬，保留产物库存(材料层)
// 存档键 MAGIC_GARDEN_CONFIG.SAVE_KEY（独立于主世界花园与仙界灵植）
// ============================================================
const { MAGIC_GARDEN_CONFIG: MGG } = require('./config');
const { storage } = require('./platform');

const SPECIES_BY_KEY = {};
MGG.SPECIES.forEach((s) => { SPECIES_BY_KEY[s.key] = s; });

class MagicGardenSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = {
      stock: {},                                        // { speciesKey: 魔药产物数 }
      // 魔田：null | { key, prog }，prog = 已累计生长秒数(魔晶耗尽时冻结)
      plots: new Array(MGG.PLOT_COUNT).fill(null),
      totalHarvest: 0,                                  // 历史累计收获(统计)
    };
    this._paused = new Array(MGG.PLOT_COUNT).fill(false);
    this._saveClock = 0;
    this.load();
    MagicGardenSystem._instance = this;
  }

  static get Instance() { return MagicGardenSystem._instance || null; }
  static reset() { MagicGardenSystem._instance = null; }

  _magic() { return this.gm && this.gm.magicSys; }

  // 魔法学院未开放时整条产线不可用
  unlocked() {
    if (this.gm && this.gm.godMode) return true;
    const m = this._magic();
    return !!(m && m.unlocked());
  }

  species(key) { return SPECIES_BY_KEY[key] || null; }
  list() { return MGG.SPECIES; }

  // ---------- 加成口径 ----------
  // 全部走 gm.getTotalBonus：魔法学院天赋树 + 魔研同口径累加
  _total(type) {
    return (this.gm && this.gm.getTotalBonus) ? this.gm.getTotalBonus(type) : 0;
  }

  // 生长速度倍率(1 = 品种原速)
  _speedMul() {
    return 1 + this._total('magicPlantSpeed') / 100;
  }

  // 产量加成(%)：魔法学院天赋(魔药) + 魔研(丰盈咒)
  yieldBonus() {
    return this._total('magicPlantYield');
  }

  // 品种在一个生长周期内每秒的魔晶消耗
  upkeepPerSec(key) {
    const sp = SPECIES_BY_KEY[key];
    return sp ? sp.upkeep : 0;
  }

  // 当前所有生长中魔田的每秒总耗
  totalUpkeep() {
    let total = 0;
    this.state.plots.forEach((p) => { if (p) total += this.upkeepPerSec(p.key); });
    return total;
  }

  // ---------- 魔田 ----------
  plotCount() { return MGG.PLOT_COUNT; }

  // 某品种成熟所需秒数(吃速度加成)
  growSeconds(key) {
    const sp = SPECIES_BY_KEY[key];
    if (!sp) return 60;
    return sp.grow / this._speedMul();
  }

  plotView(i) {
    if (i < 0 || i >= MGG.PLOT_COUNT) return 'locked';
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

  // 该魔田是否因魔晶耗尽停耕
  plotPaused(i) { return !!this._paused[i]; }

  // 播种(消耗魔晶培植费)
  plant(i, seedKey) {
    if (i < 0 || i >= MGG.PLOT_COUNT) return false;
    if (!this.unlocked()) return false;
    if (this.state.plots[i]) return false;
    let key = seedKey;
    if (!key) {
      for (let k = MGG.SPECIES.length - 1; k >= 0; k--) {
        if (this.canPlant(MGG.SPECIES[k].key)) { key = MGG.SPECIES[k].key; break; }
      }
    }
    if (!key || !SPECIES_BY_KEY[key] || !this.canPlant(key)) return false;
    const m = this._magic();
    if (!m || !m.spendMana(SPECIES_BY_KEY[key].plantCost)) return false;
    this.state.plots[i] = { key, prog: 0 };
    this._paused[i] = false;
    this.save();
    return true;
  }

  // 魔晶是否够付某品种的培植费
  canPlant(key) {
    const sp = SPECIES_BY_KEY[key];
    const m = this._magic();
    if (!sp || !m) return false;
    return m.getMana() >= sp.plantCost;
  }

  // 第一个空魔田(没有返回 -1)
  firstEmptyPlot() {
    for (let i = 0; i < MGG.PLOT_COUNT; i++) if (!this.state.plots[i]) return i;
    return -1;
  }

  // 反派契约期间：魔药整条产线停产（不生长、不扣魔晶、不可收获）
  _contractBlocked() {
    const c = this.gm && this.gm.factionContractSys;
    return !!(c && typeof c.blocked === 'function' && c.blocked('magic'));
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
      this.gm.analytics.track('magic_plant_harvest', { key: p.key, count });
    }
    return { key: p.key, name: sp.name, count };
  }

  // 每帧结算：生长 + 持续扣魔晶；魔晶为 0 时停耕(进度冻结)
  update(dt) {
    if (!(dt > 0) || !this.unlocked()) return;
    if (this._contractBlocked()) return;
    const m = this._magic();
    if (!m) return;
    const speed = this._speedMul();
    let changed = false;
    for (let i = 0; i < MGG.PLOT_COUNT; i++) {
      const p = this.state.plots[i];
      if (!p) { this._paused[i] = false; continue; }
      if (p.prog >= this.growSeconds(p.key)) { this._paused[i] = false; continue; }
      const upkeep = this.upkeepPerSec(p.key);
      const want = upkeep * dt;
      const got = m.drainMana(want);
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

  // ---------- 产物库存(魔器坊消耗) ----------
  plantCount(key) { return this.state.stock[key] || 0; }

  totalPlantCount() {
    let n = 0;
    Object.keys(this.state.stock).forEach((k) => { n += this.state.stock[k] || 0; });
    return n;
  }

  // 产物清单(UI 用)
  stockList() {
    const out = [];
    MGG.SPECIES.forEach((s) => {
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

  // 魔药精炼：3 株低阶 → 1 株下一阶(库存条点一下即可)
  refinePlant(key, times) {
    const sp = SPECIES_BY_KEY[key];
    if (!sp) return { ok: false, reason: '没有这种魔药' };
    // 只在同一系内往上升一阶，避免主系最高阶串到副系去
    const next = MGG.SPECIES.find((s) => s.family === sp.family && s.rank === sp.rank + 1);
    if (!next) return { ok: false, reason: sp.name + '已是最高阶' };
    const rate = MGG.REFINE_RATE || 3;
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
        storage.setItem(MGG.SAVE_KEY, JSON.stringify(this.getSaveState()));
      }
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(MGG.SAVE_KEY);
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
      for (let i = 0; i < MGG.PLOT_COUNT; i++) {
        const p = s.plots[i];
        if (!p || !SPECIES_BY_KEY[p.key] || !isFinite(p.prog) || p.prog <= 0) continue;
        this.state.plots[i] = { key: p.key, prog: Number(p.prog) };
      }
    }
    this.state.totalHarvest = num(parseInt(s.totalHarvest, 10));
  }

  // 转生：魔田当茬清空，产物库存保留
  onRebirth() {
    this.state.plots = new Array(MGG.PLOT_COUNT).fill(null);
    this._paused = new Array(MGG.PLOT_COUNT).fill(false);
    this.save();
  }

  // 彻底重置
  fullReset() {
    this.state = {
      stock: {},
      plots: new Array(MGG.PLOT_COUNT).fill(null),
      totalHarvest: 0,
    };
    this._paused = new Array(MGG.PLOT_COUNT).fill(false);
    this._saveClock = 0;
    try {
      if (storage.available) storage.removeItem(MGG.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { MagicGardenSystem, MAGIC_SPECIES: SPECIES_BY_KEY };
