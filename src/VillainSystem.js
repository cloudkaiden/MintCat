// ============================================================
// 反派喵与邪道道具系统 (VillainSystem.js) —— 占位实现
// ------------------------------------------------------------
// 阵营反派：仙境的「魔道喵」/ 魔法的「黑魔法喵」，双身份(喵星球敌人 / 庭院商人)。
// 邪道道具：某方面巨大加成 + 明确负面效果；净修正 = 正面 − 负面，按加成类型汇总，
//   与 GameManager.getTotalBonus 同口径(百分点)，可直接相加。
// 当前实现：道具拥有/卖出 + 净修正计算 + 存档。
// 待开发：刷新概率、敌人遭遇与战斗、商人购买 UI
//   (VILLAIN_CONFIG.SPAWN_ENABLED=false 时不产生任何刷新)。
// 属永久层：转生保留，仅 gm.reset() 清空。
// 存档键 VILLAIN_CONFIG.SAVE_KEY
// 详见 .trae/documents/转生世界前瞻计划.md
// ============================================================
const { VILLAIN_CONFIG, VILLAIN_CATS, VILLAIN_ITEMS, BONUS_TYPES } = require('./config');
const { storage } = require('./platform');

let _instance = null;

class VillainSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = { owned: {} };  // { 道具id: 数量 } —— 拥有的邪道道具
    VillainSystem._instance = this;
    this.load();
  }

  static get Instance() { return VillainSystem._instance || null; }
  static reset() { VillainSystem._instance = null; }

  fullReset() {
    this.state = { owned: {} };
    try {
      if (storage.available) storage.removeItem(VILLAIN_CONFIG.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }

  // ============ 数据查询 ============
  cats() { return VILLAIN_CATS; }
  catsOfWorld(worldId) { return VILLAIN_CATS.filter((c) => c.world === worldId); }
  items() { return VILLAIN_ITEMS; }
  itemsOfWorld(worldId) { return VILLAIN_ITEMS.filter((i) => i.world === worldId); }
  itemDef(id) { return VILLAIN_ITEMS.find((i) => i.id === id) || null; }
  // 占位阶段恒为 false，不产生任何刷新
  isSpawnEnabled() { return !!VILLAIN_CONFIG.SPAWN_ENABLED; }

  // ============ 拥有 ============
  owns(id) { return this.getCount(id) > 0; }
  getCount(id) { return this.state.owned[id] || 0; }
  getOwnedItems() { return VILLAIN_ITEMS.filter((i) => this.owns(i.id)); }

  // 获得(商人购买 / 敌人掉落)
  acquire(id, n) {
    if (!this.itemDef(id)) return false;
    n = n || 1;
    this.state.owned[id] = (this.state.owned[id] || 0) + n;
    this.save();
    return true;
  }

  // 卖出/失去
  lose(id, n) {
    n = n || 1;
    if (this.getCount(id) < n) return false;
    this.state.owned[id] -= n;
    if (this.state.owned[id] <= 0) delete this.state.owned[id];
    this.save();
    return true;
  }

  // ============ 净修正(百分点)：某加成类型上 正面 − 负面 ============
  getModifier(type) {
    let total = 0;
    VILLAIN_ITEMS.forEach((it) => {
      const c = this.getCount(it.id);
      if (c <= 0) return;
      if (it.good && it.good.type === type) total += it.good.value * c;
      if (it.bad && it.bad.type === type) total -= it.bad.value * c;
    });
    return total;
  }

  // UI 文案：由 good/bad 组合，例如「花园生长 +40%，但猫草产出 -15%」
  effectText(id) {
    const it = this.itemDef(id);
    if (!it) return '';
    const label = (t) => BONUS_TYPES[t] || t;
    const parts = [];
    if (it.good) parts.push(label(it.good.type) + ' +' + it.good.value + '%');
    if (it.bad) parts.push(label(it.bad.type) + ' -' + it.bad.value + '%');
    return parts.join('，但');
  }

  // ============ 随机刷新(占位) ============
  // 后续实现：按 rs.currentWorld() 的阵营 + 日期/概率刷新 魔道喵/黑魔法喵，
  //   并分流为「庭院商人(售卖邪道道具)」或「喵星球遭遇的敌人」。
  rollSpawn() {
    if (!this.isSpawnEnabled()) return null;
    return null; // TODO(转生世界): 阵营反派刷新
  }

  // ============ 存档 ============
  save() {
    try {
      if (storage.available) {
        storage.setItem(VILLAIN_CONFIG.SAVE_KEY, JSON.stringify(this.state));
      }
    } catch (e) { /* 忽略存储异常 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(VILLAIN_CONFIG.SAVE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      this.state.owned = (d && d.owned) || {};
    } catch (e) { /* 损坏存档保持默认 */ }
  }
}

module.exports = { VillainSystem };
