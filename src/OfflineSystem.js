// ============================================================
// 离线收益系统 (OfflineSystem.js)
// ------------------------------------------------------------
// 职责：玩家关闭游戏后累计产出猫草，下次打开时显示待领取并一键领取。
// 结算口径：离线秒数 × 当前每秒总产出(gm.getIncomePerSecond())，上限 OFFLINE_CONFIG.MAX_HOURS。
// 时间锚：SaveSystem 的 KEY_OFFLINE 时间戳(每次 save 时刷新)。
// 注意：矿物的离线产出不在这里结算 —— 由 MineralSystem 的"离开挖矿界面挂机结算"
//   (setMineOpen / _settleIdle) 按矿工效率负责，避免两处重复计数。
// ============================================================
const { OFFLINE_CONFIG } = require('./config');
const { SaveSystem } = require('./SaveSystem');

let _instance = null;

class OfflineSystem {
  constructor(gameManager, mineralSystem) {
    if (_instance) return _instance;
    _instance = this;
    this.gm = gameManager;
    this.mineralSys = mineralSystem;
    this._lastOnlineTime = null; // 上次在线时间戳(ms)
    this._pendingReward = 0;      // 待领取的离线猫草
    this._pendingMinutes = 0;     // 待领取的离线分钟数
    this._maxOfflineHours = OFFLINE_CONFIG.MAX_HOURS;
  }

  static get Instance() { return _instance; }
  static reset() { _instance = null; }

  // ============ 公共接口 ============

  // 游戏启动时调用：计算离线收益(用上次在线时间戳与当前每秒总产出结算)
  calculateOfflineReward() {
    if (!this._lastOnlineTime) {
      this._lastOnlineTime = Date.now();
      return null;
    }

    const now = Date.now();
    const elapsed = Math.min((now - this._lastOnlineTime) / 1000, this._maxOfflineHours * 3600);
    if (elapsed < OFFLINE_CONFIG.MIN_SECONDS) { // 离线过短不结算
      this._lastOnlineTime = now;
      return null;
    }

    // 与「加成后的总产出」挂钩：含猫草加成与轮回倍率(只乘一次)，再吃离线猫草天赋
    const catgrassPerSec = this.gm
      ? (this.gm.getEffectiveIncomePerSecond ? this.gm.getEffectiveIncomePerSecond() : this.gm.getIncomePerSecond())
      : 0;
    const offlineBonus = this.gm && this.gm.getTotalBonus ? this.gm.getTotalBonus('offlineGrass') : 0;
    const reward = Math.floor(catgrassPerSec * elapsed * (1 + offlineBonus / 100));
    this._pendingReward = reward;
    this._pendingMinutes = Math.floor(elapsed / 60);

    // 矿物离线产出不在此结算(见文件头说明)，统一由 MineralSystem 的挂机结算负责
    this._lastOnlineTime = now;

    if (reward > 0) {
      return { reward: this._pendingReward, mineral: 0, minutes: this._pendingMinutes };
    }
    return null;
  }

  // 领取离线奖励(发放猫草)。mult 为翻倍倍数：免费看广告 / 花铃铛币时传 2，普通领取传 1。
  // 发奖前重新读取待领取值，保证动作短锁之后不会按旧快照重复发放。
  claimReward(mult) {
    const m = Math.max(1, Math.floor(Number(mult) || 1));
    const base = this._pendingReward;
    if (base <= 0) return 0;
    const claimed = base * m;
    if (this.gm && typeof this.gm._addScore === 'function') this.gm._addScore(claimed);
    this._pendingReward = 0;
    this._pendingMinutes = 0;
    this._lastOnlineTime = Date.now();
    if (this.gm) this.gm.save();
    return claimed;
  }

  // 游戏关闭前调用：保存时间戳
  onAppPause() {
    this._lastOnlineTime = Date.now();
  }

  // 获取待领取状态(mineral 恒为 0：矿物产出由 MineralSystem 挂机结算负责)
  getPending() {
    return {
      hasPending: this._pendingReward > 0,
      reward: this._pendingReward,
      mineral: 0,
      minutes: this._pendingMinutes,
    };
  }

  // ============ 存档支持 ============
  getSaveData() {
    return { lastOnlineTime: this._lastOnlineTime };
  }

  loadSaveData(data) {
    if (!data) return;
    this._lastOnlineTime = data.lastOnlineTime || Date.now();
  }

  // 从 SaveSystem 的时间戳锚点恢复上次在线时间
  load() {
    const ts = SaveSystem.getOfflineTimestamp();
    this._lastOnlineTime = ts > 0 ? ts : Date.now();
  }

  reset() {
    this._lastOnlineTime = null;
    this._pendingReward = 0;
    this._pendingMinutes = 0;
  }
}

module.exports = { OfflineSystem };
