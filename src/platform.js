// ============================================================
// 平台适配层 (platform.js) —— 同一套代码跑抖音(tt) / 微信(wx)小游戏
// ------------------------------------------------------------
// 约定：业务代码不直接访问 tt / wx，统一从这里取能力。
//   · 抖音小游戏全局对象是 tt，微信小游戏是 wx，两者 API 名称基本一一对应；
//   · 能力缺失时给出安全降级（不抛错、不阻塞启动），便于在浏览器/Node 测试环境跑；
//   · 新增平台差异只改本文件，不散落到业务里。
// 存储：微信没有 localStorage，这里统一封装成 getItem/setItem/removeItem，
//       优先走平台同步缓存 API，其次 localStorage，最后内存兜底。
// ============================================================

const api = (typeof tt !== 'undefined' && tt)
  ? tt
  : ((typeof wx !== 'undefined' && wx) ? wx : null);

const isDouyin = !!(typeof tt !== 'undefined' && tt);
const isWechat = !isDouyin && !!(typeof wx !== 'undefined' && wx);
const name = isDouyin ? 'douyin' : (isWechat ? 'wechat' : 'unknown');

function has(fn) {
  return !!(api && typeof api[fn] === 'function');
}

function call(fn, args) {
  return has(fn) ? api[fn].apply(api, args) : undefined;
}

// ---------- 基础能力 ----------

// 屏幕信息；取不到时给竖屏手机兜底值，只影响适配比例
function getSystemInfoSync() {
  return call('getSystemInfoSync', []) || { pixelRatio: 2, windowWidth: 375, windowHeight: 812 };
}

function createCanvas() { return call('createCanvas', []) || null; }
function createImage() { return call('createImage', []) || null; }

// 文件系统缓存(远端资源用)；不支持时返回 null，调用方回退包内资源
function getFileSystemManager() { return call('getFileSystemManager', []) || null; }
function getEnv() { return (api && api.env) || null; }
// 运行环境版本：develop(开发者工具/预览) / trial(体验版) / release(正式版)
// 取不到时返回 null，调用方按「正式版」处理更安全。
function getEnvVersion() {
  try {
    const info = call('getAccountInfoSync', []);
    return (info && info.miniProgram && info.miniProgram.envVersion) || null;
  } catch (e) { return null; }
}
function downloadFile(opts) { return call('downloadFile', [opts]); }

function loadFontFace(opts) { return call('loadFontFace', [opts]); }

// 抖音小游戏没有 loadFontFace，只有同步的 loadFont(path)：
// 加载成功返回平台生成的字体 family 值，失败返回 null(调用方自行降级)
function hasLoadFont() { return has('loadFont'); }
function loadFont(path) {
  try { return call('loadFont', [path]) || null; } catch (e) { return null; }
}

// HTTP 请求(埋点上报/外部接口用)；能力缺失时返回 undefined，调用方自行降级
function request(opts) { return call('request', [opts]); }

// 分享/保存图片(调试截图、后续分享功能)
function shareAppMessage(opts) { return call('shareAppMessage', [opts]); }
function saveImageToPhotosAlbum(opts) { return call('saveImageToPhotosAlbum', [opts]); }

// 订阅消息(召回)：需要用户主动点击触发，模板 ID 由调用方传入
function hasSubscribeMessage() { return has('requestSubscribeMessage'); }
function requestSubscribeMessage(opts) { return call('requestSubscribeMessage', [opts]); }

// 开放数据域(好友排行 E1 占位)：主体与子包就绪后再接入
function getOpenDataContext() { return call('getOpenDataContext', []) || null; }

// ---------- 触摸与生命周期 ----------

function onTouchStart(cb) { return call('onTouchStart', [cb]); }
function onTouchMove(cb) { return call('onTouchMove', [cb]); }
function onTouchEnd(cb) { return call('onTouchEnd', [cb]); }
function onHide(cb) { return call('onHide', [cb]); }
function onShow(cb) { return call('onShow', [cb]); }
function onError(cb) { return call('onError', [cb]); }

// 帧循环：两端都有全局 requestAnimationFrame，缺失时 setTimeout 兜底
const raf = (typeof requestAnimationFrame === 'function')
  ? requestAnimationFrame
  : function (cb) { return setTimeout(function () { cb(Date.now()); }, 16); };

// ---------- 分包 ----------

// 加载名为 pkgName 的分包；返回 Promise<boolean>，失败/能力缺失均 resolve(false)
function loadSubpackage(pkgName) {
  return new Promise(function (resolve) {
    if (!has('loadSubpackage')) return resolve(false);
    try {
      api.loadSubpackage({
        name: pkgName,
        success: function () { resolve(true); },
        fail: function () { resolve(false); },
      });
    } catch (e) {
      resolve(false);
    }
  });
}

// ---------- 广告 ----------

function hasRewardedAd() { return has('createRewardedVideoAd'); }

// 创建激励视频实例；能力缺失时返回 null(AdSystem 会按不可用降级)
function createRewardedVideoAd(opts) {
  return hasRewardedAd() ? api.createRewardedVideoAd(opts) : null;
}

// 插屏广告(低频)：能力缺失时返回 null(AdSystem 静默跳过)
function hasInterstitialAd() { return has('createInterstitialAd'); }
function createInterstitialAd(opts) {
  return hasInterstitialAd() ? api.createInterstitialAd(opts) : null;
}

// ---------- 本地存储 ----------

// 内存兜底(仅测试/无存储能力环境；重开即丢)
const _memory = {};

// 诊断：记录实际生效的存储后端('tt' | 'local' | 'memory')。
// 退到 memory 说明平台存储 API 缺失或写入抛错 —— 重开必丢档，首次发生时告警一次。
let _backend = null;
let _warnedMemory = false;
function _useMemoryBackend() {
  _backend = 'memory';
  if (!_warnedMemory) {
    _warnedMemory = true;
    console.error('[platform] 本地存储不可用，本次运行数据仅内存暂存，重开将丢失存档');
  }
}

const storage = {
  available: true,
  get backend() { return _backend; },

  getItem(key) {
    try {
      if (has('getStorageSync')) {
        _backend = _backend || 'tt';
        const v = api.getStorageSync(key);
        return (v === '' || v === undefined || v === null) ? null : v;
      }
      if (typeof localStorage !== 'undefined' && localStorage && localStorage.getItem) {
        _backend = _backend || 'local';
        return localStorage.getItem(key);
      }
    } catch (e) { /* 存储异常按未命中处理 */ }
    return Object.prototype.hasOwnProperty.call(_memory, key) ? _memory[key] : null;
  },

  setItem(key, value) {
    const v = String(value);
    try {
      if (has('setStorageSync')) { _backend = _backend || 'tt'; api.setStorageSync(key, v); return; }
      if (typeof localStorage !== 'undefined' && localStorage && localStorage.setItem) {
        _backend = _backend || 'local';
        localStorage.setItem(key, v);
        return;
      }
    } catch (e) { /* 存储满了/被禁用时退到内存，保证本次运行不崩 */ }
    _useMemoryBackend();
    _memory[key] = v;
  },

  removeItem(key) {
    try {
      if (has('removeStorageSync')) { api.removeStorageSync(key); return; }
      if (typeof localStorage !== 'undefined' && localStorage && localStorage.removeItem) {
        localStorage.removeItem(key);
        return;
      }
    } catch (e) { /* 忽略 */ }
    delete _memory[key];
  },
};

module.exports = {
  name, isDouyin, isWechat, api, has,
  getSystemInfoSync, createCanvas, createImage,
  getFileSystemManager, getEnv, getEnvVersion, downloadFile,
  loadFontFace, hasLoadFont, loadFont, request, shareAppMessage, saveImageToPhotosAlbum,
  hasSubscribeMessage, requestSubscribeMessage, getOpenDataContext,
  onTouchStart, onTouchMove, onTouchEnd, onHide, onShow, onError,
  raf, loadSubpackage,
  hasRewardedAd, createRewardedVideoAd,
  hasInterstitialAd, createInterstitialAd,
  storage,
};
