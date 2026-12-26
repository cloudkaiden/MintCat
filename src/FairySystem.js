// 喵仙界系统 (FairySystem.js) —— 第一个转生世界的独立数据层
// ------------------------------------------------------------
// 设计边界（与主世界严格隔开）：
//   · 仙界猫(type 12–16)不进 config.CATS，不进主世界购猫列，也不占用主包资源
//   · 灵石(stones)与主世界猫草(gm.score)完全是两套货币：
//       请仙界猫 → 花猫草(gm.score)
//       仙界猫产出 → 灵石(本文件 stones)
//   · 存档独立键 FAIRY_CONFIG.SAVE_KEY；主世界存档损坏/重置不会波及仙界
//   · 每次转生(闭关)会清空仙界猫与灵石(本周目进度)，但天赋/材料按转生规则继承
//   · 天赋树待制作：本文件只保留 stones 与产量接口，后续天赋直接乘在收入上
// ============================================================
const { FAIRY_CONFIG } = require('./config');
const { storage } = require('./platform');

let _instance = null;

class FairySystem {
  constructor(gm) {
    this.gm = gm || null;
    this._cats = Object.create(null);   // type -> 持有数量
    this.stones = 0;                    // 灵石(本周目)
    this.totalStones = 0;               // 历史累计灵石(统计用，转生不清)
    this._saveClock = 0;                // 自动落盘节流
    this._catMap = Object.create(null);
    FAIRY_CONFIG.CATS.forEach((c) => { this._catMap[c.type] = c; });
    FairySystem._instance = this;
    this.load();
  }

  static get Instance() { return FairySystem._instance || null; }
  static reset() { FairySystem._instance = null; }

  // 仙界是否已开放：首次闭关转生后由 RebirthSystem.worldUnlocked('fairy') 判定
  unlocked() {
    if (this.gm && this.gm.godMode) return true;
    const rb = this.gm && this.gm.rebirthSys;
    return !!(rb && rb.worldUnlocked && rb.worldUnlocked('fairy'));
  }

  catList() { return FAIRY_CONFIG.CATS; }
  catData(type) { return this._catMap[type] || null; }
  getCount(type) { return this._cats[type] || 0; }

  // 当前单价(与主世界同一套指数曲线)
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

  // 花猫草请仙界猫；猫草不够时自动降级为买得起的最多只数
  tryPurchaseCat(type, qty) {
    const c = this._catMap[type];
    if (!c || !this.gm) return false;
    if (!this.unlocked()) return false;
    const plan = this.getBulkPlan(type, qty === undefined ? 1 : qty);
    if (plan.n <= 0) return false;
    this.gm.score -= plan.cost;
    this._cats[type] = this.getCount(type) + plan.n;
    this.save();
    if (this.gm.events) this.gm.events.emit('fairyCatPurchased', type, this._cats[type]);
    return { bought: plan.n, cost: plan.cost };
  }

  // 单种仙界猫每秒灵石（仙界成长体系后续单独设计，暂不套用主世界里程碑）
  getCatIncome(type, countArg) {
    const c = this._catMap[type];
    const cnt = countArg === undefined ? this.getCount(type) : countArg;
    if (!c || cnt <= 0) return 0;
    return Math.ceil(c.baseScore * cnt);
  }

  // 全部仙界猫每秒灵石（吃修为天赋「仙界·灵石」加成）
  getIncomePerSecond() {
    let total = 0;
    FAIRY_CONFIG.CATS.forEach((c) => { total += this.getCatIncome(c.type); });
    const bonus = (this.gm && this.gm.getTotalBonus) ? this.gm.getTotalBonus('fairyStoneRate') : 0;
    return total * (1 + bonus / 100);
  }

  // 灵石余额(展示用取整)
  getStones() { return Math.floor(this.stones); }

  // 花灵石（灵植购种 / 灵脉解锁 / 镐子升级 / 灵器坊）。不足返回 false，不扣。
  spendStones(n) {
    const cost = Math.floor(n || 0);
    if (cost <= 0) return true;
    if (this.getStones() < cost) return false;
    this.stones = Math.max(0, this.stones - cost);
    this.save();
    return true;
  }

  // 灵力经济：按 dt 连续扣除(培植/开采的每秒消耗)，返回实际扣除量。
  // 不落盘(逐帧调用)，由各系统在自己的节流点统一 save。
  drainStones(n) {
    const want = Math.max(0, n || 0);
    if (want <= 0) return 0;
    const got = Math.min(this.stones, want);
    this.stones -= got;
    if (this.stones < 1e-9) this.stones = 0;
    this.totalSpent = (this.totalSpent || 0) + got;
    return got;
  }

  // 直接发放灵石（广告/补偿等；计入历史累计）
  addStones(n) {
    const add = Math.max(0, Math.floor(n || 0));
    if (add <= 0) return 0;
    this.stones += add;
    this.totalStones += add;
    this.save();
    return add;
  }

  // 强化上限：持有最多的那只(用于右侧云台展示)
  topCat() {
    let best = null;
    FAIRY_CONFIG.CATS.forEach((c) => {
      const n = this.getCount(c.type);
      if (n > 0 && (!best || n > this.getCount(best.type))) best = c;
    });
    return best || FAIRY_CONFIG.CATS[0];
  }

  // 每帧结算灵石；只有拥有仙界猫时才累加
  update(dt) {
    if (!(dt > 0)) return;
    const income = this.getIncomePerSecond();
    if (income > 0) {
      this.stones += income * dt;
      this.totalStones += income * dt;
      this._saveClock += dt;
      if (this._saveClock >= FAIRY_CONFIG.SAVE_INTERVAL) {
        this._saveClock = 0;
        this.save();
      }
    }
  }

  // 转生：仙界本周目进度清零(猫与灵石)，历史统计保留
  onRebirth() {
    this._cats = Object.create(null);
    this.stones = 0;
    this._saveClock = 0;
    this.save();
  }

  // ============ 存档 ============
  save() {
    try {
      if (!storage.available) return;
      storage.setItem(FAIRY_CONFIG.SAVE_KEY, JSON.stringify(this.getSaveState()));
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(FAIRY_CONFIG.SAVE_KEY);
      if (!raw) return;
      this.setLoadedState(JSON.parse(raw));
    } catch (e) { /* 损坏存档保持默认 */ }
  }

  getSaveState() {
    return {
      stones: Math.max(0, Math.round(this.stones)),
      totalStones: Math.max(0, Math.round(this.totalStones)),
      cats: { ...this._cats },
    };
  }

  setLoadedState(s) {
    if (!s || typeof s !== 'object') return;
    const num = (v) => (isFinite(v) && v >= 0 ? Math.floor(v) : 0);
    this.stones = num(parseFloat(s.stones));
    this.totalStones = num(parseFloat(s.totalStones));
    const cats = Object.create(null);
    if (s.cats && typeof s.cats === 'object') {
      FAIRY_CONFIG.CATS.forEach((c) => {
        const v = num(parseInt(s.cats[c.type], 10));
        if (v > 0) cats[c.type] = v;
      });
    }
    this._cats = cats;
  }

  // 彻底重置(仅 gm.reset)：仙界数据全部清空
  fullReset() {
    this._cats = Object.create(null);
    this.stones = 0;
    this.totalStones = 0;
    this._saveClock = 0;
    try {
      if (storage.available) storage.removeItem(FAIRY_CONFIG.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { FairySystem };
