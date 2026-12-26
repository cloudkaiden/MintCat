// ============================================================
// 魔法学院 (MagicSystem.js) —— 第二个转生世界
// ------------------------------------------------------------
// 设计边界（与主世界 / 仙界严格隔开）：
//   · 魔法猫(type 17–21)不进 config.CATS，不进主世界购猫列
//   · 三套货币互不相通：猫草(gm.score) / 灵石(fairySys) / 魔晶(本文件 mana)
//       请魔法猫 → 花猫草(gm.score)；魔法猫产出 → 魔晶(mana)
//   · 存档独立键 MAGIC_CONFIG.SAVE_KEY；主世界/仙界存档互不影响
//   · 每次闭店转生清空魔法猫与魔晶(本周目进度)，魔法研习等级保留(见 MagicResearchSystem)
// 加成口径：机制向四类(buyCrit/mineralQuality/parkBonus/synthDiscount)由研习系统提供，
//   统一经 gm.getTotalBonus 汇总，本文件只负责货币与产量。
// ============================================================
const { MAGIC_CONFIG } = require('./config');
const { storage } = require('./platform');

let _instance = null;

class MagicSystem {
  constructor(gm) {
    this.gm = gm || null;
    this._cats = Object.create(null);   // type -> 持有数量
    this.mana = 0;                      // 魔晶(本周目)
    this.totalMana = 0;                 // 历史累计魔晶(统计用，转生不清)
    this._saveClock = 0;
    this._catMap = Object.create(null);
    MAGIC_CONFIG.CATS.forEach((c) => { this._catMap[c.type] = c; });
    MagicSystem._instance = this;
    this.load();
  }

  static get Instance() { return MagicSystem._instance || null; }
  static reset() { MagicSystem._instance = null; }

  // 魔法学院是否可进：本周目已选魔法阵营(或开发者模式)。
  // 注意不能用 worldUnlocked：它要求「本周目持有魔法猫咪」，而魔法转生后猫咪会清空，
  // 已入阵营的玩家仍需继续买魔法猫/花魔晶，因此以 worldEnterable(阵营门禁)为准。
  unlocked() {
    if (this.gm && this.gm.godMode) return true;
    const rb = this.gm && this.gm.rebirthSys;
    return !!(rb && rb.worldEnterable && rb.worldEnterable('magic'));
  }

  catList() { return MAGIC_CONFIG.CATS; }
  catData(type) { return this._catMap[type] || null; }
  getCount(type) { return this._cats[type] || 0; }

  // 当前单价(与主世界/仙界同一套指数曲线)
  getCost(type) {
    const c = this._catMap[type];
    if (!c) return Infinity;
    return Math.round(c.baseCost * Math.pow(c.growth, this.getCount(type)));
  }

  // 批量购买预算：最多 qty 只，按逐只累加成本；返回 { n, cost }
  getBulkPlan(type, qty) {
    const c = this._catMap[type];
    if (!c) return { n: 0, cost: 0 };
    let maxQty = Math.floor(qty);
    if (!isFinite(maxQty) || maxQty < 1) maxQty = 1;
    const owned = this.getCount(type);
    const score = this.gm ? this.gm.score : 0;
    let n = 0, cost = 0;
    while (n < maxQty) {
      const unit = Math.round(c.baseCost * Math.pow(c.growth, owned + n));
      if (score < cost + unit) break;
      cost += unit;
      n += 1;
    }
    return { n, cost };
  }

  // 花猫草请魔法猫；买不起时自动降级为买得起的最大只数
  tryPurchaseCat(type, qty) {
    const c = this._catMap[type];
    if (!c || !this.gm) return false;
    if (!this.unlocked()) return false;
    const plan = this.getBulkPlan(type, qty === undefined ? 1 : qty);
    if (plan.n <= 0) return false;
    this.gm.score -= plan.cost;
    this._cats[type] = this.getCount(type) + plan.n;
    if (this.gm.events) {
      this.gm.events.emit('scoreChanged', this.gm.score);
      this.gm.events.emit('magicCatPurchased', type, this._cats[type]);
    }
    this.save();
    return { bought: plan.n, cost: plan.cost };
  }

  // 单种魔法猫每秒魔晶
  getCatIncome(type, countArg) {
    const c = this._catMap[type];
    const cnt = countArg === undefined ? this.getCount(type) : countArg;
    if (!c || cnt <= 0) return 0;
    return Math.ceil(c.baseScore * cnt);
  }

  // 每秒魔晶总收入(吃魔法学院天赋「魔源本源」magicIncome 加成)
  getIncomePerSecond() {
    let total = 0;
    MAGIC_CONFIG.CATS.forEach((c) => { total += this.getCatIncome(c.type); });
    const bonus = (this.gm && this.gm.getTotalBonus) ? this.gm.getTotalBonus('magicIncome') : 0;
    return total * (1 + bonus / 100);
  }

  getMana() { return Math.floor(this.mana); }

  // 花魔晶(研习)。不足返回 false，不扣。
  spendMana(n) {
    const cost = Math.floor(n || 0);
    if (cost <= 0) return true;
    if (this.getMana() < cost) return false;
    this.mana -= cost;
    this.save();
    return true;
  }

  // 法力经济：按 dt 连续扣除(魔药培植/魔矿开采的每秒消耗)，返回实际扣除量。
  // 不落盘(逐帧调用)，由各系统在自己的节流点统一 save。
  drainMana(n) {
    const want = Math.max(0, n || 0);
    if (want <= 0) return 0;
    const got = Math.min(this.mana, want);
    this.mana -= got;
    if (this.mana < 1e-9) this.mana = 0;
    this.totalSpent = (this.totalSpent || 0) + got;
    return got;
  }

  // 直接发放魔晶(广告/补偿等；计入历史累计)
  addMana(n) {
    const add = Math.max(0, Math.floor(n || 0));
    if (add <= 0) return 0;
    this.mana += add;
    this.totalMana += add;
    this.save();
    return add;
  }

  // 逐帧累加(不落盘；由节流 save 统一写)
  update(dt) {
    if (!this.unlocked()) return;
    const rate = this.getIncomePerSecond();
    if (rate > 0) {
      const gain = rate * dt;
      this.mana += gain;
      this.totalMana += gain;
    }
    this._saveClock += dt;
    if (this._saveClock >= (MAGIC_CONFIG.SAVE_INTERVAL || 8)) {
      this._saveClock = 0;
      this.save();
    }
  }

  // 转生：本周目魔法猫与魔晶归零(研习等级由 MagicResearchSystem 自行保留)
  onRebirth() {
    this._cats = Object.create(null);
    this.mana = 0;
    this.save();
  }

  // 彻底归零(测试重置/清档)：连历史累计一起清
  fullReset() {
    this._cats = Object.create(null);
    this.mana = 0;
    this.totalMana = 0;
    this.save();
  }

  // ============ 存档 ============
  getSaveState() {
    const cats = {};
    MAGIC_CONFIG.CATS.forEach((c) => {
      const n = this.getCount(c.type);
      if (n > 0) cats[c.type] = n;
    });
    return { cats, mana: this.mana, totalMana: this.totalMana };
  }

  setLoadedState(s) {
    if (!s || typeof s !== 'object') return;
    this._cats = Object.create(null);
    Object.keys(s.cats || {}).forEach((k) => {
      const n = Number(s.cats[k]) || 0;
      if (n > 0) this._cats[k] = n;
    });
    this.mana = Math.max(0, Number(s.mana) || 0);
    this.totalMana = Math.max(0, Number(s.totalMana) || 0);
  }

  save() {
    try {
      if (storage.available) {
        storage.setItem(MAGIC_CONFIG.SAVE_KEY, JSON.stringify(this.getSaveState()));
      }
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(MAGIC_CONFIG.SAVE_KEY);
      if (!raw) return;
      this.setLoadedState(JSON.parse(raw));
    } catch (e) { /* 坏档回到初始状态 */ }
  }
}

module.exports = { MagicSystem };
