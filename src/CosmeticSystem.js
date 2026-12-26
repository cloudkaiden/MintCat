// ============================================================
// 外观道具系统 (CosmeticSystem.js)
// ------------------------------------------------------------
// 16个外观道具(挂饰/玩具)的背包管理、手动放置/移除、加成计算。
//   - 背包 inventory: { id: count }（获得外观仅入背包，不自动装备）
//   - 合成材料 materials: { key: count }（花园收获的16品种作物 + 21种中间材料；
//     原矿/精炼矿材不入此库，直接读矿产系统 MineralSystem.getStock / getRefined）
//   - 装备槽 equipped: { wall: [id|null ×4], yard: [id|null ×4] }
//     wall=挂饰挂墙上(hanging)，yard=玩具放院子(toy)
//     数组索引=位置槽位，值为 itemId 或 null(空)
//   - 放置: equipAt(id, slot, pos) 将外观放到指定位置(已占则交换)
//   - 加成 getBonus(type): 遍历已装备外观，累加同类型加成
// 存档键 douyin_bzm_cosmetic
// 兼容：旧存档的 home→wall, garden→yard 自动迁移；旧紧凑数组→null填充
// ============================================================
const { COSMETIC_ITEMS, COSMETIC_CONFIG, COSMETIC_SETS, LAYOUT_COSMETIC_SLOTS, SPECIAL_EFFECTS, COSMETIC_SPECIAL_DEFAULT, GARDEN_CONFIG } = require('./config');
const { storage } = require('./platform');

// 旧版 4 族精华 id → 新版该族 Lv1 品种精华 id(存档迁移 1:1，避免旧材料凭空消失)
function migrateLegacyMaterial(key) {
  if (key.indexOf('ess_') !== 0) return key;
  const family = key.slice(4);
  const fam = GARDEN_CONFIG.FAMILIES.find((f) => f.id === family);
  return fam ? 'essr_' + fam.species[0] : key;
}

class CosmeticSystem {
  constructor(gm) {
    this.gm = gm;
    this.state = {
      inventory: {},
      materials: {},
      // 图鉴：只要"曾经获得过"就永久点亮。装备被合成吃掉、被当胚子消耗，
      // 只扣 inventory，这里永远不清(收藏玩家不会因为吃件而灭灯)。
      catalog: {},
      firstAt: 0, // 首次进入时间(用于庭院格位按天解锁)
      equipped: {
        wall: new Array(this._slotCount('wall')).fill(null),
        yard: new Array(this._slotCount('yard')).fill(null),
      },
    };
    this.ensureFirstAt();
    CosmeticSystem._instance = this;
  }

  static get Instance() { return CosmeticSystem._instance || null; }
  static reset() { CosmeticSystem._instance = null; }

  fullReset() {
    this.state = {
      inventory: {},
      materials: {},
      catalog: {},
      firstAt: 0,
      equipped: {
        wall: new Array(this._slotCount('wall')).fill(null),
        yard: new Array(this._slotCount('yard')).fill(null),
      },
    };
    this.ensureFirstAt();
  }

  // 槽位容量(墙面/地面格数)
  _slotCount(slot) {
    const c = COSMETIC_CONFIG.SLOT_COUNT || {};
    return c[slot] || COSMETIC_CONFIG.MAX_EQUIP_PER_SLOT || 4;
  }

  // 安装第几天(与花园田畦同口径)
  ensureFirstAt(now) {
    const t = now === undefined ? Date.now() : now;
    if (!this.state.firstAt) this.state.firstAt = t;
    return this.state.firstAt;
  }

  dayIndex(now) {
    if (!this.state.firstAt) return 0;
    const t = now === undefined ? Date.now() : now;
    return Math.max(0, Math.floor((t - this.state.firstAt) / 86400000));
  }

  // 某格是否已解锁：普通格直接可用；unlock:'rebirth' 的格需完成一次转生(二周目)
  // 旧存档已占用但当前规则锁定的格仍视为已解锁，避免外观被"锁回"
  isSlotUnlocked(slot, pos, now) {
    if (this.gm && this.gm.godMode) return true;
    const arr = this.state.equipped[slot];
    if (arr && arr[pos]) return true;
    const def = (LAYOUT_COSMETIC_SLOTS[slot] || [])[pos];
    if (!def) return false;
    if (def.unlock === 'rebirth') return this._rebirths() >= (def.rebirth || 1);
    return true;
  }

  // 已完成的转生次数(二周目 = 至少 1 次)
  _rebirths() {
    const rs = this.gm && this.gm.rebirthSys;
    return rs && typeof rs.getRebirths === 'function' ? rs.getRebirths() : 0;
  }

  // 当前已解锁格数
  unlockedSlotCount(slot, now) {
    const total = this._slotCount(slot);
    if (this.gm && this.gm.godMode) return total;
    let n = 0;
    for (let i = 0; i < total; i++) if (this.isSlotUnlocked(slot, i, now)) n++;
    return n;
  }

  // 该格的锁定说明(未锁定返回 ''): '二周目' 或 '未解锁'
  slotLockText(slot, pos) {
    if (this.isSlotUnlocked(slot, pos)) return '';
    const def = (LAYOUT_COSMETIC_SLOTS[slot] || [])[pos];
    if (def && def.unlock === 'rebirth') return '二周目';
    return '未解锁';
  }

  // === 查询 ===
  getItemDef(id) { return COSMETIC_ITEMS.find((c) => c.id === id); }
  getCount(id) { return this.state.inventory[id] || 0; }
  getMaterialCount(key) { return this.state.materials[key] || 0; }

  // 已装备数量(墙面 + 地面槽位里该 id 的数量)
  equippedCount(id) {
    let n = 0;
    ['wall', 'yard'].forEach((slot) => {
      (this.state.equipped[slot] || []).forEach((x) => { if (x === id) n += 1; });
    });
    return n;
  }

  // 可用数量 = 背包数量 - 已装备数量：合成只吃"没穿在身上的重复件"
  availableCount(id) {
    return Math.max(0, this.getCount(id) - this.equippedCount(id));
  }

  // 已装备列表(过滤null，返回纯id数组——用于计数/加成遍历)
  getEquipped(slot) {
    return (this.state.equipped[slot] || []).filter((x) => x !== null && x !== undefined);
  }

  // 原始槽位数组(含null——用于按位置绘制/放置模式)
  getEquippedSlots(slot) {
    return this.state.equipped[slot] || [];
  }

  // 已收集的外观(库存>0，背包页用；图鉴页请用 getCollectedItems)
  getOwnedItems() {
    return COSMETIC_ITEMS.filter((c) => (this.state.inventory[c.id] || 0) > 0);
  }

  // === 图鉴(永久点亮) ===
  isCollected(id) { return !!this.state.catalog[id]; }

  // 图鉴里已点亮的外观清单(不看库存)
  getCollectedItems() {
    return COSMETIC_ITEMS.filter((c) => this.isCollected(c.id));
  }

  // 图鉴点亮数量(收集率统计统一走这里)
  collectedCount() {
    let n = 0;
    COSMETIC_ITEMS.forEach((c) => { if (this.isCollected(c.id)) n++; });
    return n;
  }

  // 把某件补记进图鉴(旧档回填 / 容错用)
  markCollected(id) {
    if (!id) return;
    if (!this.state.catalog) this.state.catalog = {};
    this.state.catalog[id] = true;
  }

  // 按面板标签过滤
  getItemsByTab(tab) {
    const owned = this.getOwnedItems();
    if (tab === '背包' || tab === '全部') return owned;
    if (tab === '挂件') return owned.filter((c) => c.category === 'hanging');
    if (tab === '玩具') return owned.filter((c) => c.category === 'toy');
    if (tab === '合成' || tab === '材料') return [];
    return owned;
  }

  // 是否已装备
  isEquipped(id, slot) {
    return (this.state.equipped[slot] || []).indexOf(id) >= 0;
  }

  // 能否装备到该槽(槽位未满 且 道具槽位匹配 且 未装备)
  canEquip(id, slot) {
    const def = this.getItemDef(id);
    if (!def) return false;
    if (slot === 'wall' && def.category !== 'hanging' && def.category !== 'both') return false;
    if (slot === 'yard' && def.category !== 'toy' && def.category !== 'both') return false;
    if (this.isEquipped(id, slot)) return false;
    return this.getEquipped(slot).length < this.unlockedSlotCount(slot);
  }

  // === 装备/卸下 ===
  // equip: 找第一个已解锁空位放入(用于非位置敏感的装备)
  equip(id, slot) {
    if (!this.canEquip(id, slot)) return false;
    const arr = this.state.equipped[slot];
    let idx = -1;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] === null && this.isSlotUnlocked(slot, i)) { idx = i; break; }
    }
    if (idx < 0) return false;
    arr[idx] = id;
    this.save();
    return true;
  }

  // equipAt: 放到指定位置(已有同件→移动位置；目标有其他件→交换；目标空→放入)
  equipAt(id, slot, pos) {
    const def = this.getItemDef(id);
    if (!def) return false;
    if (slot === 'wall' && def.category !== 'hanging' && def.category !== 'both') return false;
    if (slot === 'yard' && def.category !== 'toy' && def.category !== 'both') return false;
    const arr = this.state.equipped[slot];
    if (!arr || pos < 0 || pos >= this._slotCount(slot)) return false;
    if (!this.isSlotUnlocked(slot, pos)) return false;

    const oldIdx = arr.indexOf(id);
    const targetId = arr[pos];

    // 新增(未装备过)且目标空：需检查已解锁空位上限
    if (oldIdx < 0 && !targetId) {
      if (this.getEquipped(slot).length >= this.unlockedSlotCount(slot)) return false;
    }
    // 从旧位置移除
    if (oldIdx >= 0) arr[oldIdx] = null;
    // 放到目标位置(如有旧件则被替换移回背包——它仍在inventory中)
    arr[pos] = id;
    this.save();
    return true;
  }

  unequip(id, slot) {
    const arr = this.state.equipped[slot] || [];
    const i = arr.indexOf(id);
    if (i < 0) return false;
    arr[i] = null;
    this.save();
    return true;
  }

  // === 获取外观(仅入背包，不自动装备) ===
  addCosmetic(id, count) {
    count = count || 1;
    this.state.inventory[id] = (this.state.inventory[id] || 0) + count;
    // 获得即点亮图鉴(此后无论消耗多少件都不会灭灯)
    this.markCollected(id);
    this.save();
  }

  // 消耗外观(交易或合成时用)：只动未装备的重复件，已装备的那份永远受保护。
  // 注意：这里**不碰 catalog**，吃掉的只是库存，图鉴照常点亮。
  removeCosmetic(id, count) {
    count = count || 1;
    if (this.availableCount(id) < count) return false;
    this.state.inventory[id] = (this.state.inventory[id] || 0) - count;
    this.save();
    return true;
  }

  // === 合成材料(花园收获的16品种作物 + 4族精华) ===
  addMaterial(key, count) {
    count = count || 1;
    this.state.materials[key] = (this.state.materials[key] || 0) + count;
    this.save();
  }

  removeMaterial(key, count) {
    count = count || 1;
    if ((this.state.materials[key] || 0) < count) return false;
    this.state.materials[key] -= count;
    this.save();
    return true;
  }

  // 全部材料(供合成页/调试读取)：[{key,count}]
  materialList() {
    return Object.keys(this.state.materials)
      .filter((k) => this.state.materials[k] > 0)
      .map((k) => ({ key: k, count: this.state.materials[k] }));
  }

  // === 加成计算 ===
  // 单件加成(遍历墙面+院子已装备件) + 套装加成(同 set 件数达到 need 档)
  getBonus(type) {
    let total = this.getItemBonus(type) + this.getSetBonus(type);
    return total;
  }

  // 单件加成(不含套装)：一件外观可有主/副两条属性(bonus / bonus2)
  getItemBonus(type) {
    let total = 0;
    ['wall', 'yard'].forEach((slot) => {
      (this.state.equipped[slot] || []).forEach((id) => {
        if (!id) return;
        const def = this.getItemDef(id);
        if (!def) return;
        [def.bonus, def.bonus2].forEach((b) => {
          if (b && b.type === type) total += b.value;
        });
      });
    });
    return total;
  }

  // 某套装在已装备格位里的件数(灵器套装靠这个判定 2/4 件效果)
  getSetCount(setId) {
    const set = COSMETIC_SETS.find((s) => s.id === setId);
    if (!set) return 0;
    let n = 0;
    ['wall', 'yard'].forEach((slot) => {
      (this.state.equipped[slot] || []).forEach((id) => {
        if (id && set.items.indexOf(id) >= 0) n += 1;
      });
    });
    return n;
  }

  // 套装加成：按已达成档位累加(2件+4件各算一段)
  getSetBonus(type) {
    let total = 0;
    COSMETIC_SETS.forEach((set) => {
      const n = this.getSetCount(set.id);
      set.bonuses.forEach((b) => {
        if (n >= b.need && b.type === type) total += b.value;
      });
    });
    return total;
  }

  // 套装总览(供灵器坊/背包展示)：[{ id, name, count, total, bonuses:[{...active}] }]
  getSetSummary() {
    return COSMETIC_SETS.map((set) => {
      const n = this.getSetCount(set.id);
      return {
        id: set.id, name: set.name, desc: set.desc, count: n, total: set.items.length,
        bonuses: set.bonuses.map((b) => ({ ...b, active: n >= b.need })),
      };
    });
  }

  getBonusSummary() {
    const types = ['scoreRate', 'clickValue', 'mutationRate', 'minerEfficiency',
      'exploreReward', 'gardenGrowth', 'lingPlantYield', 'lingOreYield',
      'fairyExploreYield', 'magicPlantSpeed', 'magicPlantYield', 'magicOreRate',
      'magicOreYield', 'buyCrit', 'synthDiscount', 'parkBonus'];
    const labels = {
      scoreRate: '猫草产出', clickValue: '点击值', mutationRate: '变异率',
      minerEfficiency: '挖矿效率', exploreReward: '探索奖励', gardenGrowth: '花园生长',
      lingPlantYield: '灵植产出', lingOreYield: '灵蕴产出',
      fairyExploreYield: '历练产量',
      magicPlantSpeed: '魔药生长', magicPlantYield: '魔药产量',
      magicOreRate: '魔矿开采', magicOreYield: '魔矿产量',
      buyCrit: '购猫暴击', synthDiscount: '合成折耗', parkBonus: '游乐园加成',
    };
    return types.map((t) => ({ type: t, label: labels[t], value: this.getBonus(t) }))
      .filter((b) => b.value > 0);
  }

  // === 特殊特效(统一占位) ===
  // 高品质(epic/legendary)外观的专属特效与联动效果尚未实现，
  // 当前统一按稀有度回退到 COSMETIC_SPECIAL_DEFAULT 的占位特效(aura)。
  // 道具可用 special 字段显式指定特效 id；后续实现真实特效时只改 config 注册表。

  // 取某外观的特效定义；无特效返回 null
  getSpecial(id) {
    const def = this.getItemDef(id);
    if (!def) return null;
    const sid = def.special || COSMETIC_SPECIAL_DEFAULT[def.rarity];
    if (!sid) return null;
    return SPECIAL_EFFECTS[sid] || null;
  }

  hasSpecial(id) { return !!this.getSpecial(id); }

  // 已装备且带特效的外观列表(供渲染角标 / 联动统计)
  getActiveSpecials() {
    const out = [];
    ['wall', 'yard'].forEach((slot) => {
      this.getEquipped(slot).forEach((id) => {
        const effect = this.getSpecial(id);
        if (effect) out.push({ id, def: this.getItemDef(id), effect });
      });
    });
    return out;
  }

  // 统一特效分发(占位)：按特效 id 返回中性结果，不产生任何真实效果。
  // 后续接入真实联动时在此扩展(如 aura 提升产出、linkage 跨系统加成)。
  applySpecial(effectId) {
    const hits = this.getActiveSpecials().filter((a) => a.effect.id === effectId);
    return { active: hits.length > 0, count: hits.length, value: 0, placeholder: true };
  }

  // === 存档 ===
  save() {
    try {
      if (storage.available) {
        storage.setItem(COSMETIC_CONFIG.SAVE_KEY, JSON.stringify(this.state));
      }
    } catch (e) { /* 忽略存储异常 */ }
  }

  load() {
    try {
      if (storage.available) {
        const raw = storage.getItem(COSMETIC_CONFIG.SAVE_KEY);
        if (raw) {
          const data = JSON.parse(raw);
          this.state.inventory = (data && data.inventory) || {};
          // 材料：新材料库；旧档的变异草(herbs)已归档，仅保留空表结构
          const mats = (data && data.materials) || {};
          this.state.materials = {};
          Object.keys(mats).forEach((k) => {
            const n = Math.floor(mats[k]);
            if (n <= 0) return;
            const key = migrateLegacyMaterial(k);
            this.state.materials[key] = (this.state.materials[key] || 0) + n;
          });
          const eq = (data && data.equipped) || {};
          this.state.firstAt = (data && data.firstAt) || 0;
          this.ensureFirstAt();
          // 旧存档迁移: home→wall, garden→yard; 紧凑数组→null填充定长(按新网格容量)
          this.state.equipped = {
            wall: this._padSlots(eq.wall || eq.home || [], 'wall'),
            yard: this._padSlots(eq.yard || eq.garden || [], 'yard'),
          };
          // 图鉴：旧档没有 catalog → 从背包 + 身上装备回填，并立刻落盘固化
          if (data && data.catalog && typeof data.catalog === 'object') {
            this.state.catalog = {};
            Object.keys(data.catalog).forEach((id) => { if (data.catalog[id]) this.state.catalog[id] = true; });
          } else {
            this.state.catalog = {};
            this._backfillCatalog();
            this.save();
          }
          // 兜底：背包里还有的、身上还带着的，一律补记(防止存档被外部改坏)
          this._backfillCatalog();
        }
      }
    } catch (e) { /* 忽略损坏数据 */ }
    this.ensureFirstAt();
  }

  // 旧档回填图鉴：背包里有的 + 身上装备的，都算"曾经拥有"
  _backfillCatalog() {
    if (!this.state.catalog) this.state.catalog = {};
    Object.keys(this.state.inventory || {}).forEach((id) => {
      if ((this.state.inventory[id] || 0) > 0) this.state.catalog[id] = true;
    });
    ['wall', 'yard'].forEach((slot) => {
      (this.state.equipped[slot] || []).forEach((id) => {
        if (id) this.state.catalog[id] = true;
      });
    });
  }

  // 将紧凑id数组迁移为 null 填充的定长数组(容量按墙面/地面格数)
  _padSlots(arr, slot) {
    const n = this._slotCount(slot);
    const result = new Array(n).fill(null);
    for (let i = 0; i < Math.min(arr.length, n); i++) {
      if (arr[i]) result[i] = arr[i];
    }
    return result;
  }
}

module.exports = { CosmeticSystem };
