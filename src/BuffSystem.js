// BuffSystem.js —— 限时加成(来自庭院来访猫的互动奖励)
// ------------------------------------------------------------
// 模型：每条加成 = { type, value, endAt, name, label }
//   · type：scoreRate(猫草产出 +%) / clickValue(点击值 +%) / synthSpeed(合成耗时 -%)
//   · value：百分比数值；endAt：到期时间戳(ms，离线期间照常倒计时)
//   · 同类加成相加，由 GameManager.getTotalBonus(type) 统一汇总
// 存档：douyin_bzm_buffs(只存未到期的条目，读档时自动清掉过期项)
// ============================================================
const { storage } = require('./platform');

const SAVE_KEY = 'douyin_bzm_buffs';

class BuffSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.entries = [];
    this.load();
  }

  // 新增一条限时加成；durSec 为持续秒数，value 为百分比数值
  // value 允许负值(反派来客的 debuff，如猫草产出 -25%)
  add(type, value, durSec, name, label) {
    const v = Number(value);
    const d = Number(durSec);
    if (!type || !isFinite(v) || v === 0 || !isFinite(d) || d <= 0) return null;
    const now = Date.now();
    const entry = {
      type,
      value: v,
      endAt: now + Math.round(d * 1000),
      name: name || '',
      label: label || '',
    };
    this.entries.push(entry);
    this.prune(now);
    this._emit();
    return entry;
  }

  // 清掉已到期条目
  prune(now) {
    const t = now === undefined ? Date.now() : now;
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.endAt > t);
    return before - this.entries.length;
  }

  // 某类加成的当前总百分比(同类相加)
  getBonus(type) {
    this.prune();
    let sum = 0;
    this.entries.forEach((e) => { if (e.type === type) sum += e.value; });
    return sum;
  }

  // 当前生效的加成(按到期时间排序)，供 UI 展示
  getActive(now) {
    const t = now === undefined ? Date.now() : now;
    this.prune(t);
    return this.entries
      .slice()
      .sort((a, b) => a.endAt - b.endAt)
      .map((e) => ({
        type: e.type,
        value: e.value,
        name: e.name,
        label: e.label,
        remaining: Math.max(0, Math.round((e.endAt - t) / 1000)),
      }));
  }

  // 同类型加成合并后的展示行(避免 UI 出现 3 行同样的字)
  getSummary(now) {
    const active = this.getActive(now);
    const map = Object.create(null);
    const order = [];
    active.forEach((b) => {
      if (!map[b.type]) {
        map[b.type] = { type: b.type, value: 0, remaining: 0, label: b.label };
        order.push(b.type);
      }
      map[b.type].value += b.value;
      map[b.type].remaining = Math.max(map[b.type].remaining, b.remaining);
    });
    return order.map((k) => map[k]);
  }

  clear() {
    this.entries = [];
    this._removeSave();
  }

  // ============ 存档 ============
  save() {
    try {
      if (!storage.available) return;
      this.prune();
      storage.setItem(SAVE_KEY, JSON.stringify({ entries: this.entries }));
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(SAVE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (!s || !Array.isArray(s.entries)) return;
      const now = Date.now();
      this.entries = s.entries
        .filter((e) => e && typeof e.type === 'string' && isFinite(e.value)
          && isFinite(e.endAt) && e.endAt > now)
        .map((e) => ({
          type: e.type,
          value: Number(e.value),
          endAt: Number(e.endAt),
          name: e.name || '',
          label: e.label || '',
        }));
    } catch (e) { /* 损坏存档保持默认 */ }
  }

  getSaveState() { return { entries: this.entries.slice() }; }

  fullReset() { this.clear(); }

  _removeSave() {
    try {
      if (storage.available) storage.removeItem(SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }

  _emit() {
    if (this.gm && this.gm.events) this.gm.events.emit('buffChanged', this.getActive());
  }
}

module.exports = { BuffSystem };
