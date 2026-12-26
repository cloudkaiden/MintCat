// ============================================================
// 魔法研习 (MagicResearchSystem.js) —— 魔法学院研发（7 节点）
// ------------------------------------------------------------
// 用魔晶参悟的永久研发：魔药催生/丰盈、魔矿探脉、魔器炉火、试炼缩地/满载/寻珍。
//   · 等级跨周目保留(魔晶在转生时清零，天然形成「本周目攒魔晶→永久变强」的循环)
//   · 效果走 getBonus(type)，与魔法学院天赋/套装同口径(百分比直接相加)
//   · 仅 gm.reset() 会清空
// 存档键 MAGIC_RESEARCH_CONFIG.SAVE_KEY
// ============================================================
const { MAGIC_RESEARCH_CONFIG: MRC } = require('./config');
const { storage } = require('./platform');

const NODE_BY_ID = {};
MRC.NODES.forEach((n) => { NODE_BY_ID[n.id] = n; });

class MagicResearchSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = { levels: Object.create(null) };
    this.load();
    MagicResearchSystem._instance = this;
  }

  static get Instance() { return MagicResearchSystem._instance || null; }
  static reset() { MagicResearchSystem._instance = null; }

  _magic() { return this.gm && this.gm.magicSys; }

  unlocked() {
    if (this.gm && this.gm.godMode) return true;
    const m = this._magic();
    return !!(m && m.unlocked());
  }

  nodes() { return MRC.NODES; }
  node(id) { return NODE_BY_ID[id] || null; }
  getLevel(id) { return this.state.levels[id] || 0; }

  // 某项加成(百分比)：所有该 bonus 节点的「每级 × 等级」之和
  getBonus(type) {
    let total = 0;
    MRC.NODES.forEach((n) => {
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

  // 下一级所需魔晶(满级返回 Infinity)
  getCost(id) {
    const n = NODE_BY_ID[id];
    if (!n) return Infinity;
    const lv = this.getLevel(id);
    if (lv >= n.maxLevel) return Infinity;
    return Math.round(n.baseCost * Math.pow(MRC.GROWTH, lv));
  }

  canUpgrade(id) {
    const n = NODE_BY_ID[id];
    if (!n || !this.unlocked()) return false;
    if (this.getLevel(id) >= n.maxLevel) return false;
    const m = this._magic();
    return !!(m && m.getMana() >= this.getCost(id));
  }

  // 花魔晶升一级
  upgrade(id) {
    const n = NODE_BY_ID[id];
    if (!n) return { ok: false, reason: '研习项目不存在' };
    if (!this.unlocked()) return { ok: false, reason: '完成魔法转生后才能研习' };
    if (this.getLevel(id) >= n.maxLevel) return { ok: false, reason: '已达最高等级' };
    const cost = this.getCost(id);
    const m = this._magic();
    if (!m || !m.spendMana(cost)) return { ok: false, reason: '魔晶不足' };
    this.state.levels[id] = this.getLevel(id) + 1;
    if (this.gm && this.gm.events) this.gm.events.emit('magicUpgraded', id, this.state.levels[id]);
    this.save();
    return { ok: true, id, level: this.state.levels[id], node: n };
  }

  // 当前生效描述(把 {v} 替换为「每级 × 当前等级」)
  effectText(id) {
    const n = NODE_BY_ID[id];
    if (!n) return '';
    return n.desc.replace('{v}', String(n.perLevel * this.getLevel(id)));
  }

  // 下一级描述
  nextText(id) {
    const n = NODE_BY_ID[id];
    if (!n) return '';
    return n.desc.replace('{v}', String(n.perLevel * (this.getLevel(id) + 1)));
  }

  // 转生：研习等级保留(魔晶已由 MagicSystem.onRebirth 清零)
  onRebirth() { this.save(); }

  // ---------- 存档 ----------
  save() {
    try {
      if (storage.available) {
        storage.setItem(MRC.SAVE_KEY, JSON.stringify(this.getSaveState()));
      }
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(MRC.SAVE_KEY);
      if (raw) this.setLoadedState(JSON.parse(raw));
    } catch (e) { /* 坏档回到未研习状态 */ }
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

  fullReset() {
    this.state = { levels: Object.create(null) };
    this.save();
  }
}

module.exports = { MagicResearchSystem };
