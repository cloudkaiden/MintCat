// ============================================================
// 成就系统 (AchievementSystem.js)
// ------------------------------------------------------------
// 职责：追踪玩家成就进度；达成只解锁，奖励必须到成就页手动领取(不主动弹提示)。
// 数据源：config.js 的 ACHIEVEMENTS 数组(type/icon/desc/target/reward/stat)
// 统计来源：
//   - totalClicks  ← GameManager.registerClick 时 recordClick()，或由事件接入
//   - uniqueCats   ← 购买/赠予猫咪时 recordCatUnlock()，加载后 updateOnLoad()
//   - maxLayer     ← MineralSystem.tryDescend 时 recordLayerDescend()
//   - totalScore   ← 每 tick 后 recordScore(score)
// 存档：由 SaveSystem 以 KEY_ACHIEVEMENTS 读写(getSaveData/loadSaveData)
// ============================================================
const { CATS, ACHIEVEMENTS } = require('./config');
const { storage } = require('./platform');

const KEY_ACHIEVEMENTS = 'douyin_bzm_achievements';

let _instance = null;

class AchievementSystem {
  constructor(gameManager) {
    if (_instance) return _instance;
    _instance = this;
    this.gm = gameManager;
    this._unlocked = {}; // type -> { timestamp }
    this._claimed = {};  // type -> true 奖励已领取
    this._stats = { totalClicks: 0, uniqueCats: 0, maxLayer: 0, totalScore: 0 };
    this._checking = false;    // 重入保护(判定会触发存档，避免递归)
  }

  static get Instance() { return _instance; }
  static reset() { _instance = null; }

  // ============ 记录(供各系统调用) ============

  recordClick() {
    this._stats.totalClicks++;
    this._checkAchievements('totalClicks');
  }

  // 记录猫咪解锁：uniqueCats = 拥有数 >0 的猫咪种类数
  recordCatUnlock() {
    this._recountCats();
    this._checkAchievements('uniqueCats');
  }

  // 记录下钻矿层(供 MineralSystem.tryDescend 调用)
  recordLayerDescend(layerIdx) {
    this._stats.maxLayer = Math.max(this._stats.maxLayer, layerIdx);
    this._checkAchievements('maxLayer');
  }

  // 记录分数变化(取历史最高分)
  recordScore(score) {
    if (!isFinite(score)) return;
    this._stats.totalScore = Math.max(this._stats.totalScore, Math.floor(score));
    this._checkAchievements('totalScore');
  }

  // ============ 查询 ============

  isUnlocked(type) { return !!this._unlocked[type]; }
  isClaimed(type) { return !!this._claimed[type]; }

  // 已达成但奖励还没领的成就(成就页据此高亮「领取」)
  getClaimable() {
    return ACHIEVEMENTS.filter((a) => this._unlocked[a.type] && !this._claimed[a.type]);
  }

  // 领取某条成就的奖励：仅「已达成 + 未领取」有效，返回实际发放的猫草(无效返回 0)
  claim(type) {
    const a = ACHIEVEMENTS.find((x) => x.type === type);
    if (!a || !this._unlocked[type] || this._claimed[type]) return 0;
    this._claimed[type] = true;
    if (a.reward > 0 && this.gm && typeof this.gm._addScore === 'function') {
      this.gm._addScore(a.reward);
    }
    this.save();
    // 领取后立即整档落盘：避免「已领取」标记生效但猫草还没存进分数的错位
    if (this.gm && typeof this.gm.save === 'function') this.gm.save();
    return a.reward;
  }

  // 一键领取所有可领奖励：返回 { count, total }，只落盘一次
  claimAll() {
    const list = this.getClaimable();
    if (!list.length) return { count: 0, total: 0 };
    let total = 0;
    list.forEach((a) => {
      this._claimed[a.type] = true;
      total += a.reward;
    });
    if (total > 0 && this.gm && typeof this.gm._addScore === 'function') this.gm._addScore(total);
    this.save();
    if (this.gm && typeof this.gm.save === 'function') this.gm.save();
    return { count: list.length, total };
  }

  getUnlocked() {
    return Object.keys(this._unlocked).map((t) => ACHIEVEMENTS.find((a) => a.type === t)).filter(Boolean);
  }

  // 面板展示顺序：已达成未领取 → 未达成 → 已领取（同组保持原配置顺序）
  getSorted() {
    const rank = (a) => (a.unlocked && !a.claimed ? 0 : (a.unlocked ? 2 : 1));
    return this.getAll()
      .map((a, i) => ({ a, i }))
      .sort((p, q) => rank(p.a) - rank(q.a) || p.i - q.i)
      .map((p) => p.a);
  }

  // 全部成就(带进度与达成态)，供面板渲染
  getAll() {
    return ACHIEVEMENTS.map((a) => {
      const raw = this._stats[a.stat] || 0;
      return {
        type: a.type, icon: a.icon, desc: a.desc, target: a.target, reward: a.reward,
        unlocked: !!this._unlocked[a.type],
        claimed: !!this._claimed[a.type],
        current: Math.min(raw, a.target),
        rawCurrent: raw,
      };
    });
  }

  getUnlockedCount() { return Object.keys(this._unlocked).length; }

  // 下一个待达成的成就
  getNextAchievement() {
    return ACHIEVEMENTS.find((a) => !this._unlocked[a.type]) || null;
  }

  // ============ 内部：达成判定(只解锁，不发奖) ============

  _recountCats() {
    const owned = new Set();
    if (this.gm && typeof this.gm.getAllCounts === 'function') {
      const cnts = this.gm.getAllCounts();
      CATS.forEach((c) => { if ((cnts[c.type] || 0) > 0) owned.add(c.type); });
    }
    this._stats.uniqueCats = owned.size;
  }

  _checkAchievements(statName) {
    if (this._checking) return;
    // 开发者模式(供调试)不判定成就，避免注入的满资源直接刷出全部成就
    if (this.gm && this.gm.godMode) return;
    // 教程期间不判定成就：新手引导是脚本化流程，不被提示打断；
    // 教程结束时 MainScene 会补判一次，把教程里累计的点击/猫咪直接记为达成
    if (this.gm && !this.gm.tutorialDone) return;
    this._checking = true;
    try {
      ACHIEVEMENTS.forEach((a) => {
        if (this._unlocked[a.type]) return;
        if (a.stat !== statName) return;
        const current = this._stats[statName] || 0;
        if (current < a.target) return;
        // 只记达成；猫草奖励改为成就页手动领取(不主动提示、不到账)
        this._unlocked[a.type] = { timestamp: Date.now() };
        this.save();
      });
    } finally {
      this._checking = false;
    }
  }

  // ============ 存档支持 ============

  getSaveData() {
    return { unlocked: this._unlocked, claimed: this._claimed, stats: this._stats };
  }

  loadSaveData(data) {
    if (!data) return;
    this._unlocked = data.unlocked || {};
    this._stats = Object.assign({}, this._stats, data.stats || {});
    if (data.claimed) {
      this._claimed = data.claimed;
    } else {
      // 兼容旧存档：老版本达成时已自动发放过奖励，迁移为"已领取"，避免重复领取
      this._claimed = {};
      Object.keys(this._unlocked).forEach((t) => { this._claimed[t] = true; });
    }
  }

  reset() {
    this._unlocked = {};
    this._claimed = {};
    this._stats = { totalClicks: 0, uniqueCats: 0, maxLayer: 0, totalScore: 0 };
    this._checking = false;
  }

  // ====== SaveSystem 所需接口 ======
  markCatOwned() { this._recountCats(); }

  // 存档加载后：基于猫 counts 计算 uniqueCats，并补判所有统计项
  updateOnLoad(counts) {
    const owned = new Set();
    CATS.forEach((c) => { if (counts && (counts[c.type] || 0) > 0) owned.add(c.type); });
    this._stats.uniqueCats = owned.size;
    this._checkAchievements('uniqueCats');
    this._checkAchievements('maxLayer');
    this._checkAchievements('totalClicks');
    this._checkAchievements('totalScore');
  }

  getAllState() { return this.getSaveData(); }

  setLoadedState(data) { this.loadSaveData(data); }

  // 立即落盘(与 SaveSystem.save 的 KEY_ACHIEVEMENTS 保持一致)
  save() {
    try {
      if (storage.available) {
        storage.setItem(KEY_ACHIEVEMENTS, JSON.stringify(this.getSaveData()));
      }
    } catch (e) { /* 忽略存储异常 */ }
  }
}

module.exports = { AchievementSystem, KEY_ACHIEVEMENTS };
