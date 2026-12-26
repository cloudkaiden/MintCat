// 轻量事件系统：对齐 Unity C# 的 event/Action 机制
// GameManager 通过它通知 UI 刷新（onScoreChanged / onCatPurchased / onScoreClicked）

class EventEmitter {
  constructor() {
    this._listeners = Object.create(null);
  }

  // 注册监听
  on(event, handler) {
    if (!this._listeners[event]) this._listeners[event] = [];
    this._listeners[event].push(handler);
    return () => this.off(event, handler); // 返回取消函数
  }

  // 触发事件
  emit(event, ...args) {
    const list = this._listeners[event];
    if (!list) return;
    // 复制一份，避免回调中 off 导致遍历错乱
    list.slice().forEach((h) => {
      try { h(...args); } catch (e) { console.error('[EventEmitter]', event, e); }
    });
  }

  // 取消监听
  off(event, handler) {
    const list = this._listeners[event];
    if (!list) return;
    const i = list.indexOf(handler);
    if (i >= 0) list.splice(i, 1);
  }

  // 清空全部
  clear() {
    this._listeners = Object.create(null);
  }
}

module.exports = { EventEmitter };
