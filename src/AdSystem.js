// ============================================================
// 广告系统 (AdSystem.js) —— 抖音 / 微信小游戏纯广告变现(IAA)
// ------------------------------------------------------------
// 两类点位：
//   1) 一次性点位(showRewarded)：白猫广告/新手外观等，完整观看后发奖并持久化领取标记；
//   2) 每日点位(showPlacement)：离线翻倍/花园加速/乐园加次/每日赠礼/免费宝箱，
//      每个点位有每日次数上限(见 config.js 的 AD_CONFIG.PLACEMENTS)，跨天自动重置。
// 规则：
//   · 播放完整结束(res.isEnded === true) 才发奖；中途关闭/拉取失败不发奖、不扣次数；
//   · 平台未提供广告能力时静默降级，绝不阻塞游戏；
//   · 同一时刻只允许一个广告在播(busy 时直接回调失败，防连点)；
//   · 所有拉起/成功/失败都写入埋点(ad_show / ad_reward / ad_fail)。
// 接入：抖音填 AD_CONFIG.AD_UNIT_IDS，微信填 AD_CONFIG.AD_UNIT_IDS_WX（由 platform.js 自动选表）。
// 占位模式：AD_CONFIG.INSTANT_REWARD=true 时跳过真实广告，点击立即发奖。
// ============================================================
const { AD_CONFIG, INTERSTITIAL_CONFIG } = require('./config');
const platform = require('./platform');
const { storage } = platform;
const SAVE_KEY = 'douyin_bzm_ads';

let _instance = null;

function _todayKey(now) {
  const d = new Date(now === undefined ? Date.now() : now);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
}

class AdSystem {
  constructor(gm) {
    if (_instance) return _instance;
    _instance = this;
    this.gm = gm || null;
    this.state = { claimed: {}, dailyDate: '', dailyCounts: {} }; // 一次性标记 + 每日次数
    this._ads = {};               // 按广告位 ID 缓存实例(不同点位有不同 adUnitId)
    this._pending = null;         // 当前等待回调的点位 { onceId, placement, done, requestId, settled }
    this._reqSeq = 0;             // 广告请求自增号：每次播放生成唯一 requestId，供发奖侧幂等校验
    // 插屏(低频)：启动时刻 + 上次展示时刻，用于合规频控
    this._bootAt = Date.now();
    this._interstitial = null;
    this._lastInterstitialAt = 0;
    this.load();
  }

  static get Instance() { return _instance; }
  static reset() { _instance = null; }

  // 是否具备广告能力(真机/已接入)；测试环境无 tt/wx 时为 false
  get available() {
    return platform.hasRewardedAd();
  }

  load() {
    try {
      if (storage.available) {
        const raw = storage.getItem(SAVE_KEY);
        if (raw) this.state = JSON.parse(raw) || this.state;
      }
    } catch (e) { /* 存档损坏则重置 */ }
    if (!this.state || typeof this.state !== 'object') this.state = { claimed: {}, dailyDate: '', dailyCounts: {} };
    if (!this.state.claimed || typeof this.state.claimed !== 'object') this.state.claimed = {};
    if (!this.state.dailyCounts || typeof this.state.dailyCounts !== 'object') this.state.dailyCounts = {};
    this._checkDailyReset();
    return this.state;
  }

  save() {
    try {
      if (storage.available) storage.setItem(SAVE_KEY, JSON.stringify(this.state));
    } catch (e) { /* 忽略 */ }
  }

  // 重置(游戏重置时一并清空领取记录与每日次数)
  fullReset() {
    this.state = { claimed: {}, dailyDate: '', dailyCounts: {} };
    this.save();
  }

  isClaimed(pointId) { return !!(this.state.claimed && this.state.claimed[pointId]); }

  // 一次性点位的手动领取标记：走铃铛币替代广告时也要记一笔，
  // 否则换成币就能反复领同一份新手福利(免费广告那条路仍不受影响)。
  markClaimed(pointId) {
    if (!pointId) return;
    if (!this.state.claimed) this.state.claimed = {};
    this.state.claimed[pointId] = true;
    this.save();
  }

  // ---- 每日点位 ----
  _checkDailyReset(now) {
    const today = _todayKey(now);
    if (this.state.dailyDate !== today) {
      this.state.dailyDate = today;
      this.state.dailyCounts = {};
    }
  }

  getPlacementDef(placement) {
    return (AD_CONFIG.PLACEMENTS && AD_CONFIG.PLACEMENTS[placement]) || null;
  }

  // 今日已看次数
  usedToday(placement) {
    this._checkDailyReset();
    return this.state.dailyCounts[placement] || 0;
  }

  // 今日剩余次数
  remaining(placement) {
    const def = this.getPlacementDef(placement);
    if (!def) return 0;
    return Math.max(0, def.dailyLimit - this.usedToday(placement));
  }

  canShowPlacement(placement) {
    const def = this.getPlacementDef(placement);
    if (!def) return { ok: false, reason: 'unknown' };
    if (this.remaining(placement) <= 0) return { ok: false, reason: 'daily_limit' };
    return { ok: true, remaining: this.remaining(placement) };
  }

  // 今日全部点位剩余次数(调试/经济模型用)
  getDailySummary() {
    const out = {};
    const defs = AD_CONFIG.PLACEMENTS || {};
    Object.keys(defs).forEach((k) => {
      out[k] = { used: this.usedToday(k), remaining: this.remaining(k), limit: defs[k].dailyLimit };
    });
    return out;
  }

  _adUnitFor(id) {
    // 两端广告位 ID 不通用：微信走微信表，其余(抖音/未知)走抖音表
    const ids = (platform.isWechat ? AD_CONFIG.AD_UNIT_IDS_WX : AD_CONFIG.AD_UNIT_IDS) || {};
    return ids[id] || '';
  }

  _track(event, params) {
    if (this.gm && this.gm.analytics) this.gm.analytics.track(event, params);
  }

  // 一次性点位：完整观看后回调 onResult({ok:true})，持久化 claimed
  showRewarded(pointId, onResult) {
    return this._play(pointId, null, onResult);
  }

  // 每日点位：成功才计次；次数用完返回 {ok:false, reason:'daily_limit'}
  showPlacement(placement, onResult) {
    const check = this.canShowPlacement(placement);
    if (!check.ok) {
      const done = onResult || function () {};
      done({ ok: false, reason: check.reason });
      this._track('ad_fail', { placement, reason: check.reason });
      return false;
    }
    return this._play(placement, placement, onResult);
  }

  // 统一播放：onceId 为空表示每日点位(不写 claimed)
  _play(onceId, placement, onResult) {
    const done = onResult || function () {};
    const adId = placement || onceId;
    const def = placement ? this.getPlacementDef(placement) : null;
    // 每次请求一个唯一 ID：SDK 重复回调 / 旧监听器串台时，发奖侧据此只算一次
    const requestId = adId + '-' + Date.now() + '-' + (++this._reqSeq);
    this._track('ad_show', { placement: adId, instant: !!AD_CONFIG.INSTANT_REWARD });

    // 占位模式：直接发奖(每日点位仍受次数限制)
    if (AD_CONFIG.INSTANT_REWARD) {
      if (placement) {
        this._checkDailyReset();
        this.state.dailyCounts[placement] = this.usedToday(placement) + 1;
      } else if (onceId) {
        this.state.claimed[onceId] = true;
      }
      this.save();
      this._track('ad_reward', { placement: adId, source: 'instant' });
      done({ ok: true, instant: true, requestId, reward: def ? def.gift : undefined });
      return true;
    }

    if (!this.available) {
      this._track('ad_fail', { placement: adId, reason: 'unavailable' });
      done({ ok: false, reason: 'unavailable', requestId });
      return false;
    }
    if (this._pending) {
      this._track('ad_fail', { placement: adId, reason: 'busy' });
      done({ ok: false, reason: 'busy', requestId });
      return false;
    }

    const unitId = this._adUnitFor(adId);
    if (!unitId) {
      this._track('ad_fail', { placement: adId, reason: 'no_unit_id' });
      done({ ok: false, reason: 'no_unit_id', requestId });
      return false;
    }

    let ad = this._ads[unitId];
    if (!ad) {
      try { ad = platform.createRewardedVideoAd({ adUnitId: unitId }); this._ads[unitId] = ad; }
      catch (e) {
        this._track('ad_fail', { placement: adId, reason: 'load_error' });
        done({ ok: false, reason: 'load_error', requestId });
        return false;
      }
    }

    this._pending = { onceId, placement, done, requestId, settled: false };
    // 只认当前这次请求的回调：旧监听器晚触发时不会偷领新请求的奖励
    const mine = (p) => !!p && p.requestId === requestId && !p.settled;

    const onClose = (res) => {
      const p = this._pending;
      if (!mine(p)) { this._unbind(ad, onClose, onError); return; }
      p.settled = true;
      this._pending = null;
      this._unbind(ad, onClose, onError);
      if (res && res.isEnded === true) {
        if (p.placement) {
          this._checkDailyReset();
          this.state.dailyCounts[p.placement] = this.usedToday(p.placement) + 1;
        } else if (p.onceId) {
          this.state.claimed[p.onceId] = true;
        }
        this.save();
        this._track('ad_reward', { placement: p.placement || p.onceId, source: 'real' });
        p.done({ ok: true, requestId: p.requestId });
      } else {
        this._track('ad_fail', { placement: p.placement || p.onceId, reason: 'not_end' });
        p.done({ ok: false, reason: 'not_end', requestId: p.requestId });
      }
    };
    const onError = () => {
      const p = this._pending;
      if (!mine(p)) { this._unbind(ad, onClose, onError); return; }
      p.settled = true;
      this._pending = null;
      this._unbind(ad, onClose, onError);
      // 拉取失败：不发奖、不扣次数(已发状态不动)
      this._track('ad_fail', { placement: p.placement || p.onceId, reason: 'load_error' });
      p.done({ ok: false, reason: 'load_error', requestId: p.requestId });
    };

    try {
      ad.onClose(onClose);
      ad.onError(onError);
      const shown = ad.show ? ad.show() : null;
      // 首次播放可能未预加载：show 失败后 load 再 show 一次；
      // 若这次请求已经结算(已看过)，不再补播，避免同一次请求出两次广告
      if (shown && typeof shown.catch === 'function') {
        shown.catch(() => {
          if (!mine(this._pending)) return;
          try {
            const loaded = ad.load();
            if (loaded && typeof loaded.then === 'function') loaded.then(() => { if (mine(this._pending)) ad.show(); });
            else ad.show();
          } catch (e) { onError(); }
        });
      }
    } catch (e) {
      onError();
    }
    return true;
  }

  _unbind(ad, onClose, onError) {
    try { if (ad && ad.offClose) ad.offClose(onClose); } catch (e) { /* 忽略 */ }
    try { if (ad && ad.offError) ad.offError(onError); } catch (e) { /* 忽略 */ }
  }

  // ============================================================
  // 插屏广告(低频、灰度)：默认关闭（INTERSTITIAL_CONFIG.ENABLED=false）
  // 合规约束：启动 30s 内禁止；两次间隔 ≥60s；场景切换额外 ≥180s。
  // 拿到广告位 ID 后把 ENABLED 打开、ID 回填即可启用，无需改业务代码。
  // ============================================================
  _interstitialUnitId() {
    return (platform.isWechat ? INTERSTITIAL_CONFIG.ID_WX : INTERSTITIAL_CONFIG.ID) || '';
  }

  canShowInterstitial(now, minGapSeconds) {
    if (!INTERSTITIAL_CONFIG.ENABLED) return false;
    if (!this._interstitialUnitId()) return false;
    if (!platform.hasInterstitialAd()) return false;
    const t = (now === undefined) ? Date.now() : now;
    if ((t - this._bootAt) / 1000 < INTERSTITIAL_CONFIG.STARTUP_GUARD) return false;
    const gap = minGapSeconds || INTERSTITIAL_CONFIG.MIN_INTERVAL;
    if (this._lastInterstitialAt > 0 && (t - this._lastInterstitialAt) / 1000 < gap) return false;
    return true;
  }

  // 场景切换等低频时点调用；返回是否真的展示(默认关闭时静默返回 false)
  showInterstitial(reason) {
    const now = Date.now();
    if (!this.canShowInterstitial(now, INTERSTITIAL_CONFIG.MIN_GAP_SECONDS)) return false;
    if (this._pending) return false; // 激励视频播放中不打断
    const unitId = this._interstitialUnitId();
    this._track('ad_show', { placement: 'interstitial', reason: reason || '' });
    let ad = this._interstitial;
    if (!ad) {
      try {
        ad = platform.createInterstitialAd({ adUnitId: unitId });
        this._interstitial = ad;
      } catch (e) {
        this._track('ad_fail', { placement: 'interstitial', reason: 'load_error' });
        return false;
      }
    }
    if (!ad) {
      this._track('ad_fail', { placement: 'interstitial', reason: 'unavailable' });
      return false;
    }
    this._lastInterstitialAt = now;
    try {
      const r = ad.show ? ad.show() : null;
      if (r && typeof r.catch === 'function') {
        r.catch(() => this._track('ad_fail', { placement: 'interstitial', reason: 'show_error' }));
      }
    } catch (e) {
      this._track('ad_fail', { placement: 'interstitial', reason: 'show_error' });
      return false;
    }
    return true;
  }
}

module.exports = { AdSystem };
