// ============================================================
// 埋点系统 (Analytics.js)
// ------------------------------------------------------------
// 传统游戏统计口径：会话 / 行为 / 系统 / 商业化 / 留存 五类事件。
//   · 事件先进内存环形缓冲(最近 MAX_BUFFER 条)，便于调试与崩溃前导出；
//   · setSender(fn) 预留上报口：上架接抖音/自建统计 SDK 时注入发送函数即可，
//     未注入时只保留本地缓冲，不产生任何网络请求；
//   · 元数据(安装 ID / 首次启动时间)持久化到 localStorage，用于算安装天数；
//   · 所有 track 调用都做了保护，埋点异常绝不阻塞游戏逻辑。
// 事件命名统一 snake_case：session_start / system_open / cat_buy / synth_ok ...
// 参数统一附带：sid(会话) / day(安装第几天) / ts(毫秒时间戳)。
// ============================================================
const { storage } = require('./platform');
const { ANALYTICS_CONFIG } = require('./config');

const SAVE_KEY = 'douyin_bzm_analytics_meta';
const MAX_BUFFER = 300;

// 事件字典(供查口径，新增事件时同步登记)
const EVENTS = {
  sessionStart: 'session_start',     // 启动/进入会话
  sessionEnd: 'session_end',         // 退出会话(带时长)
  sceneEnter: 'scene_enter',         // 进入场景(main/outer)
  systemOpen: 'system_open',         // 打开系统面板
  systemClose: 'system_close',
  click: 'click',                    // 点击主猫
  catBuy: 'cat_buy',                 // 购买猫咪
  catGrant: 'cat_grant',             // 赠送/解锁猫咪
  scoreMilestone: 'score_milestone', // 猫草里程碑
  synthOk: 'synth_ok',               // 合成外观成功
  synthFail: 'synth_fail',
  materialCraft: 'material_craft',   // 合成材料(精华/核心)
  gardenPlant: 'garden_plant',
  gardenHarvest: 'garden_harvest',
  exploreStart: 'explore_start',
  exploreClaim: 'explore_claim',
  mineSwap: 'mine_swap',
  mineDescend: 'mine_descend',
  mineExchange: 'mine_exchange',
  tradeBuy: 'trade_buy',
  parkPlay: 'park_play',
  parkReward: 'park_reward',
  adShow: 'ad_show',                 // 拉起广告
  adReward: 'ad_reward',             // 完整观看并发奖
  adFail: 'ad_fail',
  offlineClaim: 'offline_claim',
  signin: 'signin',
  achievement: 'achievement_unlock',
  rebirth: 'rebirth',
  cosmeticEquip: 'cosmetic_equip',
  cosmeticUnequip: 'cosmetic_unequip',
  grantReward: 'grant_reward',
};

function _now() { return Date.now(); }

class Analytics {
  constructor(gm) {
    this.gm = gm || null;
    this.buffer = [];
    this.sender = null;
    this.sessionId = 's' + _now().toString(36) + Math.random().toString(36).slice(2, 6);
    this.sessionStartAt = _now();
    this.meta = { installId: '', firstAt: 0 };
    this._loadMeta();
  }

  static get Instance() { return Analytics._instance || null; }
  static reset() { Analytics._instance = null; }

  _loadMeta() {
    try {
      if (storage.available) {
        const raw = storage.getItem(SAVE_KEY);
        if (raw) this.meta = Object.assign(this.meta, JSON.parse(raw) || {});
      }
    } catch (e) { /* 忽略损坏数据 */ }
    if (!this.meta.installId) {
      this.meta.installId = 'i' + _now().toString(36) + Math.random().toString(36).slice(2, 8);
    }
    if (!this.meta.firstAt) this.meta.firstAt = _now();
    this._saveMeta();
  }

  _saveMeta() {
    try {
      if (storage.available) storage.setItem(SAVE_KEY, JSON.stringify(this.meta));
    } catch (e) { /* 忽略 */ }
  }

  // 安装第几天(0 = 首日)
  get installDay() {
    if (!this.meta.firstAt) return 0;
    return Math.max(0, Math.floor((_now() - this.meta.firstAt) / 86400000));
  }

  get sessionSeconds() {
    return Math.max(0, (_now() - this.sessionStartAt) / 1000);
  }

  get installId() { return this.meta.installId; }

  // 记录一个事件。params 建议只放数值/短字符串，避免后续上报包体过大。
  track(event, params) {
    if (!event) return null;
    let p = null;
    if (params && typeof params === 'object') {
      p = {};
      Object.keys(params).forEach((k) => {
        const v = params[k];
        if (v === undefined || v === null) return;
        if (typeof v === 'number' && !isFinite(v)) return;
        p[k] = (typeof v === 'string' && v.length > 64) ? v.slice(0, 64) : v;
      });
    }
    const item = {
      e: event,
      ts: _now(),
      sid: this.sessionId,
      day: this.installDay,
      p,
    };
    this.buffer.push(item);
    if (this.buffer.length > MAX_BUFFER) this.buffer.splice(0, this.buffer.length - MAX_BUFFER);
    // 已注入上报通道时按批自动上送(未注入时保持纯本地缓冲，不产生网络请求)
    if (this.sender && this.buffer.length >= (ANALYTICS_CONFIG.BATCH || 20)) this.flush();
    return item;
  }

  // 预留上报口：上架后注入真实发送函数(返回 Promise 或 true 表示成功)
  setSender(fn) { this.sender = typeof fn === 'function' ? fn : null; }

  // 上报并清空本地缓冲。未接 SDK 时保留缓冲(供调试导出)，返回 { sent:0, pending:n }
  flush(force) {
    if (!this.sender) return { sent: 0, pending: this.buffer.length, queued: true };
    const batch = this.buffer.slice();
    if (!batch.length) return { sent: 0, pending: 0 };
    try {
      const ret = this.sender(batch, this.meta);
      if (ret && typeof ret.then === 'function') {
        // 异步发送：失败时把批次放回缓冲头部，避免丢事件
        ret.then(() => {}).catch(() => {
          this.buffer = batch.concat(this.buffer);
          if (this.buffer.length > MAX_BUFFER) this.buffer.splice(0, this.buffer.length - MAX_BUFFER);
        });
      }
      this.buffer = this.buffer.slice(batch.length);
      return { sent: batch.length, pending: this.buffer.length };
    } catch (e) {
      return { sent: 0, pending: this.buffer.length, error: true };
    }
  }

  // 导出最近事件(调试/客服排障用)
  snapshot(limit) {
    const n = limit === undefined ? this.buffer.length : limit;
    return this.buffer.slice(Math.max(0, this.buffer.length - n));
  }

  exportJSON() {
    return JSON.stringify({ meta: this.meta, session: this.sessionId, events: this.buffer });
  }

  // 会话结束：补一条 session_end 并尽力上报一次
  endSession() {
    this.track(EVENTS.sessionEnd, {
      seconds: Math.round(this.sessionSeconds),
      events: this.buffer.length,
    });
    this.flush();
  }

  reset() {
    this.buffer = [];
    this.sessionStartAt = _now();
    this.sessionId = 's' + _now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
}

Analytics.EVENTS = EVENTS;
Analytics.SAVE_KEY = SAVE_KEY;

module.exports = { Analytics, EVENTS };
