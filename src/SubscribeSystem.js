// ============================================================
// 订阅消息系统 (SubscribeSystem.js) —— 召回能力(虚拟接口)
// ------------------------------------------------------------
// 现状：SUBSCRIBE_CONFIG.ENABLED=false、模板 ID 为空 → 所有请求安全降级为
//       { ok:false, reason:'disabled' }，不弹平台授权框、不产生任何副作用。
// 拿到模板 ID 后：把 ENABLED 改 true、按点位填 TEMPLATE_IDS，无需改业务代码。
// 合规：必须由用户主动点击触发；设置面板可随时关闭。
// 存档：SUBSCRIBE_CONFIG.SAVE_KEY（douyin_bzm_subscribe）
// ============================================================
const { SUBSCRIBE_CONFIG } = require('./config');
const platform = require('./platform');
const { storage } = platform;

const POINT_KEYS = ['garden', 'explore', 'offline', 'mine'];

class SubscribeSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = { enabled: false, points: {} }; // { enabled, points: { garden:true } }
    this.load();
    SubscribeSystem._instance = this;
  }

  static get Instance() { return SubscribeSystem._instance || null; }
  static reset() { SubscribeSystem._instance = null; }

  load() {
    try {
      const raw = storage.getItem(SUBSCRIBE_CONFIG.SAVE_KEY);
      const obj = raw ? JSON.parse(raw) : null;
      if (obj && typeof obj === 'object') {
        this.state = {
          enabled: !!obj.enabled,
          points: (obj.points && typeof obj.points === 'object') ? obj.points : {},
        };
      }
    } catch (e) { /* 存档损坏按默认关闭 */ }
  }

  save() {
    try {
      storage.setItem(SUBSCRIBE_CONFIG.SAVE_KEY, JSON.stringify(this.state));
    } catch (e) { /* 存储不可用则忽略 */ }
  }

  isEnabled() { return !!(SUBSCRIBE_CONFIG.ENABLED && this.state.enabled); }

  // 当前点位是否已订阅
  hasPoint(key) { return !!(this.state.points && this.state.points[key]); }

  _track(event, params) {
    if (this.gm && this.gm.analytics) this.gm.analytics.track(event, params);
  }

  // 主动请求订阅：keys 为点位数组，内部换算成平台模板 ID
  request(keys, cb) {
    const done = typeof cb === 'function' ? cb : function () {};
    if (!SUBSCRIBE_CONFIG.ENABLED) { done({ ok: false, reason: 'disabled' }); return false; }
    const list = (keys || []).filter((k) => POINT_KEYS.indexOf(k) >= 0);
    const ids = [];
    const idToKey = {};
    list.forEach((k) => {
      const id = SUBSCRIBE_CONFIG.TEMPLATE_IDS[k];
      if (id) { ids.push(id); idToKey[id] = k; }
    });
    if (!ids.length) { done({ ok: false, reason: 'no_template' }); return false; }
    if (!platform.hasSubscribeMessage()) { done({ ok: false, reason: 'unavailable' }); return false; }

    this._track('subscribe_show', { points: list.join(',') });
    try {
      platform.requestSubscribeMessage({
        tmplIds: ids,
        success: (res) => {
          // 平台返回 { errMsg, [tmplId]: 'accept' | 'reject' | 'ban' }
          const accepted = ids.filter((id) => res && res[id] === 'accept');
          accepted.forEach((id) => {
            const key = idToKey[id];
            if (key) this.state.points[key] = true;
          });
          if (accepted.length > 0) this.state.enabled = true;
          this.save();
          this._track('subscribe_result', {
            accepted: accepted.length, total: ids.length,
          });
          done({ ok: accepted.length > 0, accepted: accepted.length, res });
        },
        fail: (err) => {
          this._track('subscribe_result', { accepted: 0, total: ids.length, fail: true });
          done({ ok: false, reason: 'fail', err });
        },
      });
    } catch (e) {
      done({ ok: false, reason: 'error' });
      return false;
    }
    return true;
  }

  // 设置面板开关：开 → 主动请求全部点位；关 → 本地关闭
  setEnabled(on, cb) {
    const done = typeof cb === 'function' ? cb : function () {};
    if (!on) {
      this.state.enabled = false;
      this.state.points = {};
      this.save();
      this._track('subscribe_change', { enabled: false });
      done({ ok: true, enabled: false });
      return true;
    }
    return this.request(POINT_KEYS.slice(), (res) => {
      if (res && res.ok) this._track('subscribe_change', { enabled: true });
      done(res || { ok: false, reason: 'unknown' });
    });
  }

  fullReset() {
    this.state = { enabled: false, points: {} };
    this.save();
  }
}

module.exports = { SubscribeSystem, POINT_KEYS };
