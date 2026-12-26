// ============================================================
// 灵识 (FairyResearchSystem.js) —— 仙界研发（第 4 个入口）
// ------------------------------------------------------------
// 用灵石参悟的永久研发：灵植催生/丰实、灵蕴探脉、灵器炉火、历练缩地/满载/寻珍。
//   · 等级跨周目保留(灵石在转生时清零，天然形成「本周目攒灵石→永久变强」的循环)
//   · 效果走 getBonus(type)，与修为/套装同口径(百分比直接相加)
//   · 仅 gm.reset() 会清空
// 存档键 FAIRY_RESEARCH_CONFIG.SAVE_KEY
// ============================================================
const { FAIRY_RESEARCH_CONFIG: FRC } = require('./config');
const { storage } = require('./platform');

const NODE_BY_ID = {};
FRC.NODES.forEach((n) => { NODE_BY_ID[n.id] = n; });

class FairyResearchSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = { levels: Object.create(null) };
    this.load();
    FairyResearchSystem._instance = this;
  }

  static get Instance() { return FairyResearchSystem._instance || null; }
  static reset() { FairyResearchSystem._instance = null; }

  _fairy() { return this.gm && this.gm.fairySys; }

  unlocked() {
    if (this.gm && this.gm.godMode) return true;
    const f = this._fairy();
    return !!(f && f.unlocked());
  }

  nodes() { return FRC.NODES; }
  node(id) { return NODE_BY_ID[id] || null; }
  getLevel(id) { return this.state.levels[id] || 0; }

  // 某项加成(百分比)：所有该 bonus 节点的「每级 × 等级」之和
  getBonus(type) {
    let total = 0;
    FRC.NODES.forEach((n) => {
      const lv = this.getLevel(n.id);
      if (lv <= 0) return;
      if (n.bonus === type) total += n.perLevel * lv;
    });
    return total;
  }

  isMaxed(id) {
    const n = NODE_BY_ID[id];
    return !!n && this.getLevel(id) >= n.maxLevel;
  }

  // 下一级所需灵石(满级返回 Infinity)
  getCost(id) {
    const n = NODE_BY_ID[id];
    if (!n) return Infinity;
    const lv = this.getLevel(id);
    if (lv >= n.maxLevel) return Infinity;
    return Math.round(n.baseCost * Math.pow(FRC.GROWTH, lv));
  }

  canUpgrade(id) {
    const n = NODE_BY_ID[id];
    if (!n || !this.unlocked()) return false;
    if (this.getLevel(id) >= n.maxLevel) return false;
    const f = this._fairy();
    return !!f && f.getStones() >= this.getCost(id);
  }

  upgrade(id) {
    const n = NODE_BY_ID[id];
    if (!n) return { ok: false, reason: '灵识节点不存在' };
    if (!this.unlocked()) return { ok: false, reason: '仙界未开放' };
    const lv = this.getLevel(id);
    if (lv >= n.maxLevel) return { ok: false, reason: '已达最高等级' };
    const cost = this.getCost(id);
    const f = this._fairy();
    if (!f) return { ok: false, reason: '系统未就绪' };
    if (f.getStones() < cost) return { ok: false, reason: '灵石不足' };
    if (!f.spendStones(cost)) return { ok: false, reason: '灵石不足' };
    this.state.levels[id] = lv + 1;
    this.save();
    if (this.gm && this.gm.events) this.gm.events.emit('fairyResearched', id, lv + 1);
    return { ok: true, id, level: lv + 1, node: n };
  }

  // 当前生效描述(把 {v} 替换为「每级 × 当前等级」)
  effectText(n) {
    if (!n) return '';
    return n.desc.replace('{v}', String(n.perLevel * this.getLevel(n.id)));
  }

  // 下一级描述
  nextText(n) {
    if (!n) return '';
    return n.desc.replace('{v}', String(n.perLevel * (this.getLevel(n.id) + 1)));
  }

  // ---------- 存档 ----------
  save() {
    try {
      if (storage.available) {
        storage.setItem(FRC.SAVE_KEY, JSON.stringify(this.getSaveState()));
      }
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(FRC.SAVE_KEY);
      if (raw) this.setLoadedState(JSON.parse(raw));
    } catch (e) { /* 损坏存档保持默认 */ }
  }

  getSaveState() { return { levels: { ...this.state.levels } }; }

  setLoadedState(s) {
    if (!s || !s.levels || typeof s.levels !== 'object') return;
    Object.keys(s.levels).forEach((id) => {
      const n = NODE_BY_ID[id];
      const v = parseInt(s.levels[id], 10);
      if (n && isFinite(v) && v > 0) this.state.levels[id] = Math.min(v, n.maxLevel);
    });
  }

  // 转生：灵识等级属于永久层(保留)，仅落盘
  onRebirth() { this.save(); }

  fullReset() {
    this.state = { levels: Object.create(null) };
    try {
      if (storage.available) storage.removeItem(FRC.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { FairyResearchSystem };
