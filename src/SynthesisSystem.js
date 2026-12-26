// ============================================================
// 合成系统 (SynthesisSystem.js) —— v2 固定材料 + 限时队列
// ------------------------------------------------------------
// 四条材料线交叉：
//   园艺材料 —— 花园 16 品种收获(GardenSystem.state.crops，同步镜像到 CosmeticSystem.materials)
//   精炼矿材 —— 矿洞原矿经离心提炼机提纯(MineralSystem._refined，key=refine_*)
//   中间材料 —— 同族作物 → 精华 → 月华精华 → 星辉核心(即时合成，不占队列)
//   外观材料 —— 背包里「未装备的重复件」(equippedCount 保护)
// 配方来自 COSMETIC_ITEMS[].recipe(SYNTH_RECIPES 写入)：
//   recipe.garden    [{ family, rank, n }]      族 + 阶 + 数量
//   recipe.mineral   { layer, portions }        该层宝石/金属精炼矿材各 portions 份
//   recipe.mats      { star_core, ess2_* }      中间材料
//   recipe.cosmetics { id: n }                  低阶外观重复件
// 外观合成改为限时队列：默认 1 槽(累计完成 8/24 次解锁第 2/3 槽)，FIFO，
// 提交即扣材料，按 Date.now() 推进(离线照走)，取消 100% 返料。
// 解锁条件：拥有白猫妹妹(type=2)。
// ============================================================
const {
  GARDEN_CONFIG, COSMETIC_ITEMS, COSMETIC_CONFIG, SYNTH_CONFIG,
  MINE_LAYERS, REFINED_BY_KEY, REFINED_MATERIALS,
} = require('./config');
const { storage } = require('./platform');
const { GardenSystem } = require('./GardenSystem');
const { MineralSystem } = require('./MineralSystem');

const SAVE_KEY = 'douyin_bzm_synth_queue';
const GARDEN_SPECIES = {};
GARDEN_CONFIG.SPECIES.forEach((s) => { GARDEN_SPECIES[s.key] = s; });

// 材料合成配方(三层)：
//   tier1: 3 个同名作物 → 1 个该品种专属精华(薄荷草精华 / 幽蓝菇精华，互不替代)
//   tier2: 同族 3 个不同品种的专属精华按比例(2/2/1) → 1 个月华精华
//   tier3: 任意 2 个月华精华(分支，不要求同族) → 1 个星辉核心
const MATERIAL_RECIPES = SYNTH_CONFIG.SPECIES_ESSENCES.map((e) => {
  const sp = GARDEN_SPECIES[e.from];
  return {
    id: e.id,                   // 产出：该品种精华(id 与材料库键一致)
    name: e.name,               // 产出名(薄荷草精华/幽蓝菇精华…)
    icon: e.icon,               // 产出图标(沿用成熟苗木)
    fromKeys: [{ key: e.from, n: e.need }], // 消耗：同名作物 ×N，不能用同族其他品种替代
    fromIcon: sp ? sp.img : e.icon,
    need: e.need,
    tier: 1,
    family: e.family,
    rank: e.rank,
  };
});

(SYNTH_CONFIG.ESSENCE_TIER2 || []).forEach((e) => {
  const fromMats = {};
  (e.fromSpecies || []).forEach((x) => {
    const ess = SYNTH_CONFIG.SPECIES_ESSENCES.find((s) => s.from === x.key);
    if (ess) fromMats[ess.id] = x.n;
  });
  const first = (e.fromSpecies || [])[0];
  const firstEss = first ? SYNTH_CONFIG.SPECIES_ESSENCES.find((s) => s.from === first.key) : null;
  MATERIAL_RECIPES.push({
    id: e.id,
    name: e.name,
    icon: e.icon,
    fromMats,                        // 消耗：同族 3 个不同品种精华 ×N
    fromIcon: firstEss ? firstEss.icon : e.icon,
    need: e.need,
    tier: 2,
    family: e.family,
  });
});

if (SYNTH_CONFIG.CORE) {
  MATERIAL_RECIPES.push({
    id: SYNTH_CONFIG.CORE.id,
    name: SYNTH_CONFIG.CORE.name,
    icon: SYNTH_CONFIG.CORE.icon,
    fromAnyTier2: SYNTH_CONFIG.CORE.fromAnyTier2,
    need: SYNTH_CONFIG.CORE.fromAnyTier2,
    tier: SYNTH_CONFIG.CORE.tier || 3,
  });
}

class SynthesisSystem {
  constructor(gm) {
    this.gm = gm;
    this.cosmeticSys = gm.cosmeticSys || null;
    this.state = { completed: 0, tasks: [] };
    this._load();
    SynthesisSystem._instance = this;
  }

  static get Instance() { return SynthesisSystem._instance || null; }
  static reset() { SynthesisSystem._instance = null; }

  // 合成功能解锁条件：拥有白猫妹妹(type=2)；开发者模式下始终解锁
  isUnlocked() {
    if (this.gm && this.gm.godMode) return true;
    return !!(this.gm && this.gm.getCatCount && this.gm.getCatCount(COSMETIC_CONFIG.SYNTH_UNLOCK_TYPE) > 0);
  }

  // 全部外观配方(有 recipe 即可合成；v2 已覆盖 56 件)
  getRecipes() {
    return COSMETIC_ITEMS.filter((c) => c.recipe && (c.recipe.garden || c.recipe.mineral));
  }

  // 材料合成配方(16 品种精华 + 4 月华精华 + 1 星辉核心)
  getUpgradeRecipes() { return MATERIAL_RECIPES; }

  _cs() { return this.cosmeticSys || (this.gm && this.gm.cosmeticSys); }
  _gs() { return GardenSystem.Instance || (this.gm && this.gm.gardenSys) || null; }
  _ms() { return MineralSystem.Instance || (this.gm && this.gm.mineralSys) || null; }

  _def(id) { return COSMETIC_ITEMS.find((c) => c.id === id) || null; }

  // ============ 材料统一读写(园艺材料在花园，中间材料在外观材料库) ============
  countMat(key) {
    if (GARDEN_SPECIES[key]) {
      const gs = this._gs();
      return gs ? gs.getCropCount(key) : 0;
    }
    const cs = this._cs();
    return cs ? cs.getMaterialCount(key) : 0;
  }

  removeMat(key, n) {
    if (GARDEN_SPECIES[key]) {
      const gs = this._gs();
      return gs ? gs.consumeCrop(key, n, this._cs()) : false;
    }
    const cs = this._cs();
    return cs ? cs.removeMaterial(key, n) : false;
  }

  addMat(key, n) {
    if (GARDEN_SPECIES[key]) {
      const gs = this._gs();
      if (!gs) return false;
      gs.state.crops[key] = (gs.state.crops[key] || 0) + n;
      if (gs.syncMaterial) gs.syncMaterial(key, n);
      return true;
    }
    const cs = this._cs();
    if (!cs) return false;
    cs.addMaterial(key, n);
    return true;
  }

  _matMeta(key) {
    const all = SYNTH_CONFIG.SPECIES_ESSENCES.concat(SYNTH_CONFIG.ESSENCE_TIER2 || []);
    const m = all.find((e) => e.id === key);
    if (m) return { name: m.name, icon: m.icon };
    if (SYNTH_CONFIG.CORE && key === SYNTH_CONFIG.CORE.id) {
      return { name: SYNTH_CONFIG.CORE.name, icon: SYNTH_CONFIG.CORE.icon };
    }
    return { name: key, icon: '' };
  }

  // 园艺材料「族 + 阶」→ 具体品种 key
  _speciesKey(family, rank) {
    const sp = GARDEN_CONFIG.SPECIES.find((s) => s.family === family && s.rank === rank);
    return sp ? sp.key : null;
  }

  // 精炼矿材：层 → 该层宝石/金属两种 type
  _layerRefined(layer) {
    const L = MINE_LAYERS[layer];
    if (!L) return [];
    return [L.match.ownGem, L.match.ownMetal];
  }

  // 逐条展开配方(UI 与判定共用)
  resolveRecipe(itemId) {
    const def = this._def(itemId);
    if (!def || !def.recipe) return null;
    const r = def.recipe;
    const gs = this._gs();
    const cs = this._cs();
    const ms = this._ms();
    const garden = [];
    (r.garden || []).forEach((g) => {
      const key = this._speciesKey(g.family, g.rank);
      if (!key) return;
      const sp = GARDEN_SPECIES[key];
      garden.push({ key, family: g.family, rank: g.rank, need: g.n, have: this.countMat(key), name: sp.name, icon: sp.img });
    });
    const mineral = [];
    if (r.mineral) {
      // 魔法学院机制加成「合成折耗」：按百分点减少每份精炼矿材消耗(至少 1 份)
      const disc = (this.gm && this.gm.getTotalBonus) ? Math.max(0, Math.min(50, this.gm.getTotalBonus('synthDiscount'))) : 0;
      const needPer = Math.max(1, Math.ceil(r.mineral.portions * (1 - disc / 100)));
      this._layerRefined(r.mineral.layer).forEach((type) => {
        const ref = REFINED_MATERIALS.find((x) => x.type === type);
        if (!ref) return;
        mineral.push({
          key: ref.key, type, need: needPer,
          have: ms ? ms.getRefined(type) : 0,
          name: ref.name, icon: ref.icon, layer: r.mineral.layer,
        });
      });
    }
    const mats = [];
    Object.keys(r.mats || {}).forEach((key) => {
      const meta = this._matMeta(key);
      mats.push({ key, need: r.mats[key], have: cs ? cs.getMaterialCount(key) : 0, name: meta.name, icon: meta.icon });
    });
    const cosmetics = [];
    Object.keys(r.cosmetics || {}).forEach((id) => {
      const cd = this._def(id);
      cosmetics.push({
        id, need: r.cosmetics[id],
        have: cs ? cs.availableCount(id) : 0,
        equipped: cs ? cs.equippedCount(id) : 0,
        name: cd ? cd.name : id, icon: cd ? cd.icon : '',
      });
    });
    return { garden, mineral, mats, cosmetics };
  }

  getDuration(rarity) {
    return (SYNTH_CONFIG.DURATION && SYNTH_CONFIG.DURATION[rarity]) || SYNTH_CONFIG.DURATION.common;
  }

  // ============ 材料合成(即时，不占队列) ============
  _tier2Total(cs) {
    let n = 0;
    (SYNTH_CONFIG.ESSENCE_TIER2 || []).forEach((e) => { n += cs.getMaterialCount(e.id); });
    return n;
  }

  canUpgrade(id) {
    const r = MATERIAL_RECIPES.find((m) => m.id === id);
    if (!r) return false;
    if (this.gm && this.gm.godMode) return true;
    const cs = this._cs();
    if (!cs) return false;
    if (r.fromKeys) {
      for (const x of r.fromKeys) {
        if (this.countMat(x.key) < x.n) return false;
      }
      return true;
    }
    if (r.fromMats) {
      for (const k in r.fromMats) {
        if (cs.getMaterialCount(k) < r.fromMats[k]) return false;
      }
      return true;
    }
    if (r.fromAnyTier2) return this._tier2Total(cs) >= r.fromAnyTier2;
    return false;
  }

  upgrade(id) {
    if (!this.isUnlocked()) return { ok: false, reason: '拥有白猫妹妹后解锁材料合成' };
    const r = MATERIAL_RECIPES.find((m) => m.id === id);
    if (!r) return { ok: false, reason: '配方不存在' };
    if (!this.canUpgrade(id)) return { ok: false, reason: '材料不足' };
    const cs = this._cs();
    if (!cs) return { ok: false, reason: '外观系统未初始化' };
    if (!(this.gm && this.gm.godMode)) {
      if (r.fromKeys) {
        for (const x of r.fromKeys) {
          if (!this.removeMat(x.key, x.n)) return { ok: false, reason: '材料不足' };
        }
      } else if (r.fromMats) {
        for (const k in r.fromMats) cs.removeMaterial(k, r.fromMats[k]);
      } else if (r.fromAnyTier2) {
        // 分支消耗：从存量最多的月华精华开始扣，玩家种哪族都能用
        let left = r.fromAnyTier2;
        const list = (SYNTH_CONFIG.ESSENCE_TIER2 || [])
          .map((e) => ({ id: e.id, n: cs.getMaterialCount(e.id) }))
          .sort((a, b) => b.n - a.n);
        for (let i = 0; i < list.length && left > 0; i++) {
          const take = Math.min(left, list[i].n);
          if (take > 0) { cs.removeMaterial(list[i].id, take); left -= take; }
        }
      }
      if (this.gm && this.gm.save) this.gm.save();
    }
    cs.addMaterial(r.id, 1);
    if (this.gm && this.gm.analytics) {
      this.gm.analytics.track('material_craft', { id: r.id, tier: r.tier || 1 });
    }
    return { ok: true, id: r.id, name: r.name };
  }

  // ============ 外观合成：材料判定 / 扣减 / 返还 ============
  canSynth(itemId) {
    const def = this._def(itemId);
    if (!def || !def.recipe) return false;
    if (this.gm && this.gm.godMode) return true;
    const d = this.resolveRecipe(itemId);
    if (!d) return false;
    if (d.garden.some((g) => g.have < g.need)) return false;
    if (d.mineral.some((m) => m.have < m.need)) return false;
    if (d.mats.some((m) => m.have < m.need)) return false;
    if (d.cosmetics.some((c) => c.have < c.need)) return false;
    return true;
  }

  _payRecipe(itemId) {
    const d = this.resolveRecipe(itemId);
    if (!d) return false;
    for (const g of d.garden) {
      if (!this.removeMat(g.key, g.need)) return false;
    }
    const ms = this._ms();
    for (const m of d.mineral) {
      if (ms) ms.consumeRefined(m.type, m.need);
    }
    for (const m of d.mats) this.removeMat(m.key, m.need);
    const cs = this._cs();
    for (const c of d.cosmetics) {
      if (cs) cs.removeCosmetic(c.id, c.need);
    }
    return true;
  }

  _refundRecipe(itemId) {
    const d = this.resolveRecipe(itemId);
    if (!d) return;
    for (const g of d.garden) this.addMat(g.key, g.need);
    const ms = this._ms();
    for (const m of d.mineral) {
      if (ms) ms.addRefined(m.type, m.need);
    }
    for (const m of d.mats) this.addMat(m.key, m.need);
    const cs = this._cs();
    for (const c of d.cosmetics) {
      if (cs) cs.addCosmetic(c.id, c.need);
    }
  }

  // ============ 队列 ============
  getSlotCount() {
    const Q = SYNTH_CONFIG.QUEUE || { BASE_SLOTS: 1, MAX_SLOTS: 3, UNLOCK_AT: [8, 24] };
    let slots = Q.BASE_SLOTS || 1;
    (Q.UNLOCK_AT || []).forEach((at) => {
      if (this.state.completed >= at) slots += 1;
    });
    return Math.min(slots, Q.MAX_SLOTS || 3);
  }

  // 下一槽解锁进度：null 表示已满槽
  getNextSlotInfo() {
    const Q = SYNTH_CONFIG.QUEUE || {};
    const list = Q.UNLOCK_AT || [];
    const slots = this.getSlotCount();
    if (slots >= (Q.MAX_SLOTS || 3)) return null;
    const at = list[slots - 1];
    if (at == null) return null;
    return { need: at, have: this.state.completed, remaining: Math.max(0, at - this.state.completed) };
  }

  getCompletedCount() { return this.state.completed; }

  _slotTasks(slot) {
    return this.state.tasks.filter((t) => t.slot === slot).sort((a, b) => a.startAt - b.startAt);
  }

  _slotFreeAt(slot, now) {
    const list = this._slotTasks(slot);
    if (!list.length) return now;
    return Math.max(now, list[list.length - 1].endAt);
  }

  // 提交合成：立刻扣材料并排入最早空闲的槽位
  synth(itemId) {
    if (!this.isUnlocked()) return { ok: false, reason: '拥有白猫妹妹后解锁外观合成' };
    const def = this._def(itemId);
    if (!def) return { ok: false, reason: '配方不存在' };
    if (!this.canSynth(itemId)) return { ok: false, reason: '材料不足' };
    const now = Date.now();
    // 找最早可用的槽位
    const slots = this.getSlotCount();
    let slot = 0;
    let bestAt = Infinity;
    for (let i = 0; i < slots; i++) {
      const at = this._slotFreeAt(i, now);
      if (at < bestAt) { bestAt = at; slot = i; }
    }
    if (!(this.gm && this.gm.godMode)) this._payRecipe(itemId);
    // 限时加成「合成耗时 -X%」：只作用于加成生效期间新提交的任务
    const speed = (this.gm && typeof this.gm.getTotalBonus === 'function')
      ? Math.max(0, Math.min(0.8, this.gm.getTotalBonus('synthSpeed') / 100)) : 0;
    const duration = Math.max(1, Math.round(this.getDuration(def.rarity) * (1 - speed)));
    const task = {
      uid: 't' + now + '_' + Math.floor(Math.random() * 1e6),
      itemId, rarity: def.rarity, slot,
      startAt: bestAt, endAt: bestAt + duration * 1000, duration,
    };
    this.state.tasks.push(task);
    if (this.gm && this.gm.godMode) {
      // 开发者模式：不消耗材料，但照常排队(便于观察队列行为)
    }
    this._save();
    if (this.gm && this.gm.save) this.gm.save();
    if (this.gm && this.gm.analytics) {
      this.gm.analytics.track('synth_queued', { item: itemId, rarity: def.rarity, slot });
    }
    return { ok: true, queued: true, item: def, task, duration };
  }

  // 结算所有已到点的任务(离线照走)：返回本次完成的列表
  settle(now) {
    const t = now === undefined ? Date.now() : now;
    const done = [];
    let guard = 0;
    while (guard++ < 1000) {
      const idx = this.state.tasks.findIndex((x) => x.endAt <= t);
      if (idx < 0) break;
      const task = this.state.tasks.splice(idx, 1)[0];
      const cs = this._cs();
      if (cs) cs.addCosmetic(task.itemId, 1);
      this.state.completed += 1;
      done.push(task);
    }
    if (done.length) {
      this._save();
      if (this.gm && this.gm.save) this.gm.save();
      if (this.gm && this.gm.analytics) {
        done.forEach((x) => this.gm.analytics.track('synth_ok', { item: x.itemId, rarity: x.rarity }));
      }
    }
    return { count: done.length, tasks: done };
  }

  // 取消任务：100% 返还材料；后续任务按规则前移
  cancel(taskUid) {
    const idx = this.state.tasks.findIndex((x) => x.uid === taskUid);
    if (idx < 0) return { ok: false, reason: '任务不存在' };
    const now = Date.now();
    const task = this.state.tasks[idx];
    this.state.tasks.splice(idx, 1);
    this._refundRecipe(task.itemId);
    // 重新排该槽剩余任务：已开始的任务取消后，下一个立即开始；未开始的，从被取消任务的起点开始
    const cursorBase = task.startAt <= now ? now : task.startAt;
    let cursor = cursorBase;
    this._slotTasks(task.slot).forEach((x) => {
      x.startAt = cursor;
      x.endAt = cursor + x.duration * 1000;
      cursor = x.endAt;
    });
    this._save();
    if (this.gm && this.gm.save) this.gm.save();
    return { ok: true, task };
  }

  // 广告加速：只作用于最早的任务。剩余 ≤60 秒直接完成；否则剩余 ×0.7
  speedUp() {
    const now = Date.now();
    this.settle(now);
    if (!this.state.tasks.length) return { ok: false, reason: '当前没有合成任务' };
    const task = this.state.tasks.slice().sort((a, b) => a.endAt - b.endAt)[0];
    const cfg = SYNTH_CONFIG.AD_SPEED || { factor: 0.7, instantUnder: 60 };
    const remainingMs = Math.max(0, task.endAt - Math.max(now, task.startAt));
    let instant = false;
    let deltaMs = 0;
    if (remainingMs <= (cfg.instantUnder || 60) * 1000) {
      instant = true;
      deltaMs = Math.max(0, task.endAt - now);
      task.endAt = now;
    } else {
      const newRemain = remainingMs * (cfg.factor == null ? 0.7 : cfg.factor);
      deltaMs = remainingMs - newRemain;
      task.endAt -= deltaMs;
    }
    // 同槽后续任务整体前移
    this._slotTasks(task.slot).forEach((x) => {
      if (x === task) return;
      if (x.startAt <= task.startAt) return;
      x.startAt = Math.max(now, x.startAt - deltaMs);
      x.endAt = Math.max(x.startAt, x.endAt - deltaMs);
    });
    this._save();
    if (instant) this.settle(now);
    return { ok: true, instant, item: this._def(task.itemId), deltaMs };
  }

  // 队列视图(UI)：按开始时间排序
  getQueueView() {
    const now = Date.now();
    return this.state.tasks.slice().sort((a, b) => a.startAt - b.startAt).map((x) => {
      const def = this._def(x.itemId) || {};
      return {
        uid: x.uid, itemId: x.itemId, name: def.name || x.itemId,
        icon: def.icon || '', rarity: x.rarity, slot: x.slot,
        startAt: x.startAt, endAt: x.endAt, duration: x.duration,
        running: x.startAt <= now && x.endAt > now,
        remainingMs: Math.max(0, x.endAt - now),
        progress: Math.max(0, Math.min(1, (now - x.startAt) / Math.max(1, x.endAt - x.startAt))),
      };
    });
  }

  // ============ 存档 ============
  getSaveState() {
    return {
      completed: this.state.completed || 0,
      tasks: this.state.tasks.map((x) => ({
        uid: x.uid, itemId: x.itemId, rarity: x.rarity, slot: x.slot,
        startAt: x.startAt, endAt: x.endAt, duration: x.duration,
      })),
    };
  }

  setLoadedState(s) {
    if (!s) return;
    this.state.completed = Math.max(0, parseInt(s.completed, 10) || 0);
    this.state.tasks = [];
    (s.tasks || []).forEach((x) => {
      if (!x || !x.itemId) return;
      const dur = parseInt(x.duration, 10) || this.getDuration(x.rarity);
      const startAt = parseInt(x.startAt, 10) || Date.now();
      this.state.tasks.push({
        uid: x.uid || ('t' + startAt + '_' + Math.random().toString(36).slice(2, 7)),
        itemId: x.itemId, rarity: x.rarity, slot: parseInt(x.slot, 10) || 0,
        startAt, endAt: parseInt(x.endAt, 10) || (startAt + dur * 1000), duration: dur,
      });
    });
  }

  _save() {
    try {
      if (storage.available) storage.setItem(SAVE_KEY, JSON.stringify(this.getSaveState()));
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  _load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(SAVE_KEY);
      if (raw) this.setLoadedState(JSON.parse(raw));
    } catch (e) { /* 损坏存档保持默认 */ }
  }

  // 读档后立即结算一次离线完成的队列
  settleOnLoad() { return this.settle(); }

  fullReset() {
    this.state = { completed: 0, tasks: [] };
    try {
      if (storage.available) storage.removeItem(SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { SynthesisSystem, MATERIAL_RECIPES, SAVE_KEY };
