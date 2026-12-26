// ============================================================
// 研发系统 (ResearchSystem.js) —— 奶牛博士(type=9)解锁的猫咪专属研究
// ------------------------------------------------------------
// 里程碑翻倍模型（参考 Cookie Clicker 建筑升级）：
//   - 每只生产猫一条研究线(cat:<type>)：持有数达到 10/20/35/55/80/105 只时
//     解锁一档；花猫草买下后该猫整体产量 ×2，多档可叠加。
//   - 价格 = 该档产量基准 × MILESTONE_SECONDS 秒 × COST_GROWTH^当前档位。
//   - getBonus 恒为 0；每猫翻倍由 GameManager.getCatIncome 读取 getCatMultiplier。
//   - 等级持久化于 SAVE_KEY，gm.reset()/闭关时清空。
// 与外观系统的关系：GameManager.getTotalBonus(type) = 外观加成 + 研发加成。
// ============================================================
const { RESEARCH_CONFIG } = require('./config');
const { storage } = require('./platform');

let _instance = null;

class ResearchSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = { levels: Object.create(null) };
    ResearchSystem._instance = this;
    this.load();
  }

  static get Instance() { return ResearchSystem._instance || null; }
  static reset() { ResearchSystem._instance = null; }

  // 解锁：拥有奶牛博士(type=9)；开发者模式始终解锁
  unlocked() {
    if (this.gm && this.gm.godMode) return true;
    return !!(this.gm && this.gm.getCatCount && this.gm.getCatCount(RESEARCH_CONFIG.UNLOCK_TYPE) > 0);
  }

  // ============ 离心提炼机(研究与矿洞系统联动) ============
  _ms() {
    const { MineralSystem } = require('./MineralSystem');
    return MineralSystem.Instance || (this.gm && this.gm.mineralSys) || null;
  }
  refineryUnlocked() { const ms = this._ms(); return !!(ms && ms.isRefineryUnlocked()); }
  canUnlockRefinery() {
    const ms = this._ms();
    return this.unlocked() && !!ms && ms.canUnlockRefinery();
  }
  unlockRefinery() {
    const ms = this._ms();
    if (!ms) return { ok: false, reason: '矿洞系统未初始化' };
    if (!this.unlocked()) return { ok: false, reason: '雇佣奶牛博士后解锁研究所' };
    const res = ms.unlockRefinery();
    if (res && res.ok && this.gm && this.gm.guideSys) this.gm.guideSys.trigger('refinery');
    return res;
  }
  refineryCostText() {
    const ms = this._ms();
    if (!ms) return '';
    const u = ms.getRefineryUnlockCost();
    return '🌿' + u.catnip + ' + 园艺材料 + 原矿';
  }

  // ============ 动态研究条目 ============
  // 每只生产猫一条：档位上限 = 当前持有只数已越过的里程碑数。
  items() {
    const out = [];
    const gm = this.gm;
    if (!gm) return out;
    RESEARCH_CONFIG.CAT_RESEARCH.forEach((cfg) => {
      const data = gm.getCatData ? gm.getCatData(cfg.type) : null;
      if (!data || !(data.baseScore > 0)) return;
      const count = gm.getCatCount(cfg.type) || 0;
      out.push({
        id: 'cat:' + cfg.type,
        kind: 'cat',
        type: cfg.type,
        name: cfg.name,
        icon: cfg.icon,
        perLevel: RESEARCH_CONFIG.DOUBLE,
        count,
        maxLevel: this._achievedTiers(count),
        nextUnlock: RESEARCH_CONFIG.MILESTONES[this._achievedTiers(count)] || null,
        desc: '产量 +' + ((RESEARCH_CONFIG.DOUBLE - 1) * 100) + '%',
      });
    });
    return out;
  }

  branches() { return this.items(); }

  itemById(id) { return this.items().find((it) => it.id === id) || null; }

  // 当前持有 count 只时已越过的里程碑数（= 最多可购买到第几档）
  _achievedTiers(count) {
    let n = 0;
    RESEARCH_CONFIG.MILESTONES.forEach((t) => { if (count >= t) n++; });
    return n;
  }

  _validIds() {
    const set = new Set();
    RESEARCH_CONFIG.CAT_RESEARCH.forEach((c) => set.add('cat:' + c.type));
    return set;
  }

  getLevel(id) { return this.state.levels[id] || 0; }

  // 该猫当前已购档位对应的产量倍率（2^lv）
  getCatMultiplier(type) {
    return Math.pow(RESEARCH_CONFIG.DOUBLE, this.getLevel('cat:' + type));
  }

  isMaxed(id) {
    const it = this.itemById(id);
    return !!it && this.getLevel(id) >= it.maxLevel;
  }

  // 某档位下，count 只该猫的每秒总产量（含已购翻倍，向上取整）
  catOutputAt(type, count, lv) {
    const data = this.gm && this.gm.getCatData ? this.gm.getCatData(type) : null;
    const n = Math.max(0, Math.floor(count));
    if (!data || !(data.baseScore > 0) || n <= 0) return 0;
    const lvl = Math.max(0, Math.floor(lv));
    return Math.ceil(data.baseScore * Math.pow(RESEARCH_CONFIG.DOUBLE, lvl) * n);
  }

  // 购买下一档所需猫草(不可购买返回 Infinity)
  // 价格 = 该档里程碑只数下、含当前倍率的产量 × MILESTONE_SECONDS × COST_GROWTH^lv
  getCost(id) {
    const it = this.itemById(id);
    if (!it) return Infinity;
    const lv = this.getLevel(id);
    if (lv >= it.maxLevel) return Infinity;
    const threshold = RESEARCH_CONFIG.MILESTONES[lv];
    if (!threshold) return Infinity;
    const perSec = this.catOutputAt(it.type, threshold, lv);
    return Math.round(perSec * RESEARCH_CONFIG.MILESTONE_SECONDS * Math.pow(RESEARCH_CONFIG.COST_GROWTH, lv));
  }

  canUpgrade(id) {
    const it = this.itemById(id);
    if (!it || !this.unlocked()) return false;
    if (this.getLevel(id) >= it.maxLevel) return false;
    return !!this.gm && this.gm.score >= this.getCost(id);
  }

  // 购买一档：扣猫草、升级、通知 UI、落盘
  upgrade(id) {
    const it = this.itemById(id);
    if (!it) return { ok: false, reason: '研究线不存在' };
    if (!this.unlocked()) return { ok: false, reason: '雇佣奶牛博士后解锁研究所' };
    const lv = this.getLevel(id);
    if (lv >= it.maxLevel) {
      return { ok: false, reason: '拥有数量不足，无法解锁下一档' };
    }
    const cost = this.getCost(id);
    if (!this.gm || this.gm.score < cost) return { ok: false, reason: '猫草不足' };
    this.gm.score -= cost;
    this.state.levels[id] = lv + 1;
    this.gm.events.emit('scoreChanged', this.gm.score);
    this.gm.events.emit('researchUpgraded', id, lv + 1);
    this.save();
    return { ok: true, id, level: lv + 1, item: it };
  }

  // 一键研发：反复购买当前"最便宜且猫草够付"的条目，直到再无任何一线可升级。
  // 用于高周目重做前几周目研发、积压很多时一次性补齐，省去重复点击。
  batchUpgrade() {
    if (!this.unlocked()) return { ok: false, reason: '雇佣奶牛博士后解锁研究所', count: 0, spent: 0 };
    let count = 0, spent = 0;
    for (let guard = 0; guard < 10000; guard++) {
      let bestId = null, bestCost = Infinity;
      this.items().forEach((it) => {
        if (this.getLevel(it.id) >= it.maxLevel) return;
        const c = this.getCost(it.id);
        if (c <= (this.gm ? this.gm.score : 0) && c < bestCost) { bestCost = c; bestId = it.id; }
      });
      if (!bestId) break;
      const r = this.upgrade(bestId);
      if (!r.ok) break;
      count++; spent += bestCost;
    }
    return { ok: count > 0, count, spent };
  }

  // 是否还有可升级且猫草够付的条目(供"一键研发"按钮高亮)
  hasPendingUpgrade() {
    if (!this.unlocked()) return false;
    return this.items().some((it) => this.canUpgrade(it.id));
  }

  // 里程碑翻倍只作用于该猫自身，不进全局 bonus 汇总(保留接口给 GameManager)。
  getBonus(type) {
    return 0;
  }

  // 当前生效值描述(供 UI)：只说明这项研究提供什么，不展示叠加算法
  effectText(it) {
    if (!it) return '';
    return it.desc;
  }

  // 下一档描述(供 UI)
  nextText(it) {
    if (!it) return '';
    return it.desc;
  }

  // 奶牛博士台词：随机取一句(进入页面/点新研发时播报)。
  // 看上去博学、实则"清澈的愚蠢"，纯演出文本，不影响数值。
  _pickLine(pool) {
    if (!pool || !pool.length) return '';
    return pool[Math.floor(Math.random() * pool.length)];
  }
  // 高周目似曾相识：重生次数 ≥ HIGH_REBIRTH_MIN 时按概率蹦出一句"我是不是见过你"。
  // 周目 0 永不出现该台词(守卫在重生次数上，而非随机数)。
  _maybeDejaVu() {
    const r = (this.gm && this.gm.rebirthSys && this.gm.rebirthSys.getRebirths)
      ? this.gm.rebirthSys.getRebirths() : 0;
    if (r < (RESEARCH_CONFIG.HIGH_REBIRTH_MIN || 1)) return null;
    if (Math.random() >= (RESEARCH_CONFIG.HIGH_REBIRTH_CHANCE || 0.25)) return null;
    return this._pickLine(RESEARCH_CONFIG.DIALOGUE_HIGH_REBIRTH);
  }
  lineEnter() { return this._maybeDejaVu() || this._pickLine(RESEARCH_CONFIG.DIALOGUE_ENTER); }
  lineUpgrade() { return this._maybeDejaVu() || this._pickLine(RESEARCH_CONFIG.DIALOGUE_UPGRADE); }

  // ============ 存档 ============
  // 只接受已知研究线 id；旧版(猫草/点击/园艺…)存档会被自然丢弃，相当于研发重置。
  _hydrate(src) {
    const levels = Object.create(null);
    if (!src || typeof src !== 'object') return levels;
    const valid = this._validIds();
    valid.forEach((id) => {
      const v = parseInt(src[id], 10);
      if (isFinite(v) && v > 0) levels[id] = Math.min(v, 9999);
    });
    return levels;
  }

  save() {
    try {
      if (storage.available) {
        storage.setItem(RESEARCH_CONFIG.SAVE_KEY, JSON.stringify(this.state));
      }
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(RESEARCH_CONFIG.SAVE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (s && s.levels && typeof s.levels === 'object') {
        this.state.levels = this._hydrate(s.levels);
      }
    } catch (e) { /* 损坏存档保持默认 */ }
  }

  // 供 SaveSystem 统一保存(返回可序列化状态)
  getSaveState() { return { levels: { ...this.state.levels } }; }
  setLoadedState(s) {
    if (!s || !s.levels) return;
    this.state.levels = this._hydrate(s.levels);
  }

  fullReset() {
    this.state = { levels: Object.create(null) };
    try {
      if (storage.available) storage.removeItem(RESEARCH_CONFIG.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { ResearchSystem };
