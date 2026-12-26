// ============================================================
// 每日签到系统 (DailyRewardSystem.js)
// ------------------------------------------------------------
// 职责：按本地日期判断今日是否可签到，连续签到发放递增奖励，断签重置连续天数。
// 规则：
//   · 同一天只能签到一次
//   · 与上次签到间隔 1 天 → 连续天数 +1；间隔 > 1 天 → 连续天数重置为 1
//   · 连续天数按 7 天一轮循环取奖励(第7天为 bonusDay 大礼包)
// 数据源：config.js 的 DAILY_REWARDS 数组
// 存档键：douyin_bzm_signin
// ============================================================
const { DAILY_REWARDS } = require('./config');
const { storage } = require('./platform');

const SAVE_KEY = 'douyin_bzm_signin';

let _instance = null;

class DailyRewardSystem {
  constructor(gameManager) {
    if (_instance) return _instance;
    _instance = this;
    this.gm = gameManager;
    this._currentStreak = 0;      // 当前连续签到天数(累计，按 7 天一轮循环取奖励)
    this._lastSignDate = null;    // 上次签到日期(YYYY-MM-DD，本地时区)
    this._totalSignedDays = 0;    // 累计签到天数
    this._pendingSign = false;    // 今日是否可签到
    this._todaySigned = false;    // 今日是否已签到
    this._nextStreak = 1;         // 今日签到后的连续天数
  }

  static get Instance() { return _instance; }
  static reset() { _instance = null; }

  // ============ 日期工具 ============

  // 本地日期字符串 YYYY-MM-DD
  _dateStr(ts) {
    const d = ts ? new Date(ts) : new Date();
    const m = d.getMonth() + 1;
    const day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }

  // 两个 YYYY-MM-DD 自然日之间的天数差(按本地零点计算)
  _dayDiff(fromStr, toStr) {
    const a = new Date(fromStr + 'T00:00:00');
    const b = new Date(toStr + 'T00:00:00');
    if (isNaN(a.getTime()) || isNaN(b.getTime())) return Infinity;
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  // 连续天数推进：间隔 1 天 → +1；否则重置为 1
  _advanceStreak(gap) { return gap === 1 ? this._currentStreak + 1 : 1; }

  // ============ 公共接口 ============

  // 检查是否今日可签到(启动/每次进入主场景时调用)
  checkDaily(ts) {
    const today = this._dateStr(ts);
    if (this._lastSignDate === today) {
      this._pendingSign = false;
      this._todaySigned = true;
      this._nextStreak = this._currentStreak + 1;
      return false;
    }
    const gap = this._lastSignDate ? this._dayDiff(this._lastSignDate, today) : Infinity;
    this._nextStreak = this._advanceStreak(gap);
    this._pendingSign = true;
    this._todaySigned = false;
    return true;
  }

  // 执行签到：发奖 + 落盘
  signIn(ts) {
    if (!this._pendingSign || this._todaySigned) return { success: false };
    const today = this._dateStr(ts);
    if (this._lastSignDate === today) return { success: false };
    const gap = this._lastSignDate ? this._dayDiff(this._lastSignDate, today) : Infinity;
    this._currentStreak = this._advanceStreak(gap);
    this._nextStreak = this._currentStreak + 1;
    this._lastSignDate = today;
    this._totalSignedDays++;
    this._todaySigned = true;
    this._pendingSign = false;

    const reward = DAILY_REWARDS[(this._currentStreak - 1) % DAILY_REWARDS.length] || DAILY_REWARDS[0];
    // 签到不再发猫草，只发铃铛币：平时 3 枚、连续第 7 天 6 枚(数量与规则都在 AdCoinSystem 里)
    let coins = 0;
    if (this.gm && this.gm.adCoinSys) {
      const got = this.gm.adCoinSys.grantSignInCoins(this._currentStreak, ts);
      coins = got ? got.coins : 0;
    }
    this.save();
    return { success: true, reward, streak: this._currentStreak, coins };
  }

  // 当前签到状态(供 UI 显示)
  getStatus() {
    const canSign = this._pendingSign && !this._todaySigned;
    const streakForNext = canSign ? this._nextStreak : this._currentStreak + 1;
    return {
      currentStreak: this._currentStreak,
      totalSignedDays: this._totalSignedDays,
      todaySigned: this._todaySigned,
      canSign,
      nextReward: DAILY_REWARDS[(Math.max(1, streakForNext) - 1) % DAILY_REWARDS.length],
    };
  }

  // 7 日格子状态：signed=本周期已领；today=今日待领
  getDayStates() {
    const total = DAILY_REWARDS.length;
    const canSign = this._pendingSign && !this._todaySigned;
    const active = canSign ? this._nextStreak : this._currentStreak;
    const cycleDay = active > 0 ? ((active - 1) % total) + 1 : 0;
    const todayDay = canSign ? cycleDay : 0;
    return DAILY_REWARDS.map((r, i) => {
      const idx = i + 1;
      return {
        day: r.day, bonusDay: !!r.bonusDay,
        signed: idx < cycleDay || (idx === cycleDay && idx !== todayDay),
        today: idx === todayDay,
      };
    });
  }

  // ============ 存档支持 ============

  getSaveData() {
    return {
      currentStreak: this._currentStreak,
      lastSignDate: this._lastSignDate,
      totalSignedDays: this._totalSignedDays,
    };
  }

  loadSaveData(data) {
    if (!data) return;
    this._currentStreak = data.currentStreak || 0;
    this._lastSignDate = data.lastSignDate || null;
    this._totalSignedDays = data.totalSignedDays || 0;
  }

  load() {
    try {
      if (storage.available) {
        const raw = storage.getItem(SAVE_KEY);
        if (raw) this.loadSaveData(JSON.parse(raw));
      }
    } catch (e) { /* 忽略损坏数据 */ }
  }

  save() {
    try {
      if (storage.available) {
        storage.setItem(SAVE_KEY, JSON.stringify(this.getSaveData()));
      }
    } catch (e) { /* 忽略存储异常 */ }
  }

  reset() {
    this._currentStreak = 0;
    this._lastSignDate = null;
    this._totalSignedDays = 0;
    this._pendingSign = false;
    this._todaySigned = false;
    this._nextStreak = 1;
    try {
      if (storage.available) storage.removeItem(SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { DailyRewardSystem, KEY_SIGNIN: SAVE_KEY };
