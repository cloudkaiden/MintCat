// ============================================================
// 埋点上报通道 (AnalyticsSender.js) —— 任务书 D1
// ------------------------------------------------------------
// 现状：ANALYTICS_CONFIG.ENABLED=false、URL 为空 → 不注入 sender，
//       埋点仍只进本地环形缓冲，不产生任何网络请求。
// 备案域名 + 平台域名白名单就绪后：把 ENABLED 改 true、URL 填上报地址即可。
// 约束：断网/超时/非 2xx 一律 reject，Analytics.flush 会把批次回填缓冲，不丢事件、不阻塞游戏。
// ============================================================
const { ANALYTICS_CONFIG } = require('./config');
const platform = require('./platform');

function isEnabled() {
  return !!(ANALYTICS_CONFIG.ENABLED && ANALYTICS_CONFIG.URL && platform.has('request'));
}

// 返回 sender(batch, meta) -> Promise；未启用时返回 null(调用方不注入)
function createSender() {
  if (!isEnabled()) return null;
  return function sendBatch(batch, meta) {
    return new Promise((resolve, reject) => {
      try {
        platform.request({
          url: ANALYTICS_CONFIG.URL,
          method: 'POST',
          header: { 'content-type': 'application/json' },
          timeout: ANALYTICS_CONFIG.TIMEOUT,
          data: { meta, events: batch },
          success: (res) => {
            const code = res && res.statusCode;
            if (code >= 200 && code < 300) resolve(res);
            else reject(new Error('http_' + code));
          },
          fail: (err) => reject(err || new Error('request_fail')),
        });
      } catch (e) {
        reject(e);
      }
    });
  };
}

module.exports = { createSender, isEnabled };
