// ============================================================
// 点击幂等短锁 (tapGuard.js)
// ------------------------------------------------------------
// 背景：一次物理点击在部分环境(模拟器注入/真机双击/快速连点)会派发多次 touchstart。
// 发币、扣币、签到翻倍、开格、加速这类写状态动作必须做到「一次点击只结算一次」。
//
// 用法：进入动作前调用 blocked(key, 400)。首次返回 false 并上锁；
// 锁期内再次调用返回 true，调用方直接 return(不做任何状态写入)。
// 锁只作用于同一个 key，不同按钮/不同格子互不影响，避免影响正常连点玩法。
//
// 时长取 400ms：足够覆盖重复事件与误触，又不会让正常点击感觉「卡住」；
// 视觉反馈仍在第一次点击瞬间触发(特效与提示在动作内部立即绘制)。
// 测试可 setNow(fn) 注入假时钟，验证锁过期后动作恢复。
// ============================================================

const DEFAULT_MS = 400;

let _nowFn = null;
const _until = Object.create(null);

function _now() {
  return _nowFn ? _nowFn() : Date.now();
}

// 是否处于锁定期；未锁则写入「now + ms」并返回 false
function blocked(key, ms) {
  const span = Math.max(0, Math.floor(ms == null ? DEFAULT_MS : ms));
  const now = _now();
  if ((_until[key] || 0) > now) return true;
  _until[key] = now + span;
  return false;
}

// 只读查询，不上锁(用于判断「同一位置的重复触摸」)
function locked(key) {
  return (_until[key] || 0) > _now();
}

function clear(key) {
  if (key == null) {
    Object.keys(_until).forEach((k) => { delete _until[k]; });
  } else {
    delete _until[key];
  }
}

function setNow(fn) {
  _nowFn = typeof fn === 'function' ? fn : null;
}

module.exports = { DEFAULT_MS, blocked, locked, clear, setNow };
