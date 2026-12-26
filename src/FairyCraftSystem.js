// ============================================================
// 灵器坊 (FairyCraftSystem.js) —— 仙界合成（成品 8 + 中间材 8 + 器胚 4 + 2 炉排队）
// ------------------------------------------------------------
// 三类配方共用一个炉次队列：
//   · 成品(final)：现有 8 件灵器，吃 T4 灵植材 + T4 灵矿材 + 普通外观 B + 两系 4 阶产物
//   · 灵材(mat) ：灵植线 / 灵矿线各 4 阶中间材，T2 吃 2×T1、T3 吃 2×T2、T4 吃 1×T3
//   · 器胚(common)：4 件普通品质外观，A → B → 成品；可装备也可当材料
// 材料在开炉时扣，离线也在炼；最多 2 炉(1 炉在炼 + 1 炉排队)
// 主世界辅料走 world 字段(crops 作物 / mats 精华与核心 / refined 精炼矿材 type)
// 产出：外观进 CosmeticSystem 背包；中间材进本系统 mats 库存
// 存档键 FAIRY_CRAFT_CONFIG.SAVE_KEY（已造件数 + 炉次队列 + 中间材库存）
// ============================================================
const {
  FAIRY_CRAFT_CONFIG: FCC, COSMETIC_ITEMS,
  GARDEN_CONFIG, SYNTH_CONFIG, REFINED_MATERIALS,
} = require('./config');
const { storage } = require('./platform');

const GARDEN_SPECIES = {};
GARDEN_CONFIG.SPECIES.forEach((s) => { GARDEN_SPECIES[s.key] = s; });

const FINAL_BY_ID = {};
const MAT_BY_ID = {};
const COMMON_BY_ID = {};
const RECIPE_BY_ID = {};
FCC.RECIPES.forEach((r) => { FINAL_BY_ID[r.id] = r; RECIPE_BY_ID[r.id] = r; });
(FCC.MAT_RECIPES || []).forEach((r) => { MAT_BY_ID[r.id] = r; RECIPE_BY_ID[r.id] = r; });
(FCC.COMMON_RECIPES || []).forEach((r) => { COMMON_BY_ID[r.id] = r; RECIPE_BY_ID[r.id] = r; });
const MAT_BY_KEY = {};
(FCC.MATS || []).forEach((m) => { MAT_BY_KEY[m.key] = m; });

const MAX_JOBS = Math.max(1, FCC.MAX_JOBS || 4);
const BASE_JOBS = Math.max(1, Math.min(MAX_JOBS, FCC.BASE_JOBS || 2));
const AD_JOBS = Math.max(0, Math.min(FCC.AD_JOBS || 0, MAX_JOBS - BASE_JOBS));

class FairyCraftSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = {
      crafted: {},            // { recipeId: 已造件数(含中间材/器胚/成品) }
      jobs: [],               // [{ id, kind, startAt, endAt, dur }] 每个炉位并行在炼
      mats: {},               // { matKey: 中间材库存 }
      adSlots: 0,             // 看广告解锁的额外炉位数(0..AD_JOBS)
    };
    this._saveClock = 0;
    this.load();
    FairyCraftSystem._instance = this;
  }

  static get Instance() { return FairyCraftSystem._instance || null; }
  static reset() { FairyCraftSystem._instance = null; }

  _cosmetic() { return this.gm && this.gm.cosmeticSys; }
  _garden() { return this.gm && this.gm.fairyGardenSys; }
  _mine() { return this.gm && this.gm.fairyMineSys; }
  _fairy() { return this.gm && this.gm.fairySys; }
  _mainGarden() {
    if (this.gm && this.gm.gardenSys) return this.gm.gardenSys;
    const m = require('./GardenSystem');
    return m.GardenSystem.Instance || null;
  }
  _mainMineral() {
    if (this.gm && this.gm.mineralSys) return this.gm.mineralSys;
    const m = require('./MineralSystem');
    return m.MineralSystem.Instance || null;
  }
  _rebirths() {
    const rs = this.gm && this.gm.rebirthSys;
    return rs && typeof rs.getRebirths === 'function' ? rs.getRebirths() : 0;
  }

  unlocked() {
    if (this.gm && this.gm.godMode) return true;
    const f = this._fairy();
    return !!(f && f.unlocked());
  }

  recipes() { return FCC.RECIPES; }
  matRecipes() { return FCC.MAT_RECIPES || []; }
  commonRecipes() { return FCC.COMMON_RECIPES || []; }
  matDef(key) { return MAT_BY_KEY[key] || null; }
  matsList() { return FCC.MATS || []; }
  recipe(id) { return RECIPE_BY_ID[id] || null; }
  tierName(tier) {
    const t = FCC.TIERS.find((x) => x.tier === tier);
    return t ? t.name : '';
  }

  itemDef(id) { return COSMETIC_ITEMS.find((c) => c.id === id) || null; }
  baseDef(id) { return COSMETIC_ITEMS.find((c) => c.id === id) || null; }

  // 炼制速度加成(%)：修为天赋(仙界·灵器) + 灵识·炉火诀
  speedBonus() {
    return (this.gm && this.gm.getTotalBonus) ? this.gm.getTotalBonus('fairyCraftSpeed') : 0;
  }

  // 某配方当前实际耗时(秒)：优先用配方自带 seconds
  craftSeconds(id) {
    const r = RECIPE_BY_ID[id];
    if (!r) return 0;
    const base = r.seconds || FCC.TIER_SECONDS[r.tier] || 60;
    return base / (1 + this.speedBonus() / 100);
  }

  // 配方解锁状态：成品看对应仙界猫 + 闭关次数；中间材/器胚只要仙界开放
  unlockState(id) {
    const r = RECIPE_BY_ID[id];
    if (!r) return { unlocked: false };
    if (!r.unlock) {
      return { unlocked: this.unlocked(), hasCat: true, hasRebirths: true, needCat: 0, needRebirths: 0 };
    }
    const f = this._fairy();
    const hasCat = !!(f && f.getCount(r.unlock.catType) > 0);
    const hasRebirths = this._rebirths() >= r.unlock.rebirths;
    const god = !!(this.gm && this.gm.godMode);
    return {
      unlocked: (hasCat && hasRebirths) || god,
      hasCat, hasRebirths, needCat: r.unlock.catType, needRebirths: r.unlock.rebirths,
    };
  }

  // ---------- 炉位(4 炉并行：基础 2 炉 + 广告解锁 2 炉) ----------
  jobs() { return this.state.jobs; }
  jobsCount() { return this.state.jobs.length; }
  baseJobs() { return BASE_JOBS; }
  adJobsMax() { return AD_JOBS; }
  adSlotsUnlocked() {
    const n = Math.floor(this.state.adSlots || 0);
    return Math.max(0, Math.min(AD_JOBS, n));
  }
  maxJobs() { return Math.min(MAX_JOBS, BASE_JOBS + this.adSlotsUnlocked()); }
  canUnlockAdSlot() { return this.adSlotsUnlocked() < AD_JOBS; }
  // 看广告成功后调用：解锁下一个额外炉位
  unlockAdSlot() {
    if (!this.canUnlockAdSlot()) return { ok: false, reason: 'max', maxJobs: this.maxJobs() };
    this.state.adSlots = this.adSlotsUnlocked() + 1;
    this.save();
    return { ok: true, adSlots: this.state.adSlots, maxJobs: this.maxJobs() };
  }
  isBusy() { return this.state.jobs.length > 0; }
  isFull() { return this.state.jobs.length >= this.maxJobs(); }
  // 最早完成的那一炉(UI 顶部展示用)
  _activeIndex() {
    let best = 0;
    for (let i = 1; i < this.state.jobs.length; i++) {
      if (this.state.jobs[i].endAt < this.state.jobs[best].endAt) best = i;
    }
    return best;
  }
  activeJob() { return this.state.jobs.length ? this.state.jobs[this._activeIndex()] : null; }
  queuedIndex(id) { return this.state.jobs.findIndex((j) => j.id === id); }

  // 第 i 炉进度 0..1(不传 i 时取最早完成的那一炉)
  jobProgress(i, now) {
    const idx = i === undefined ? this._activeIndex() : i;
    const j = this.state.jobs[idx];
    if (!j) return 0;
    const t = now === undefined ? Date.now() : now;
    return Math.max(0, Math.min(1, (t - j.startAt) / Math.max(1, j.endAt - j.startAt)));
  }

  // 第 i 炉剩余秒数(不传 i 时取最早完成的那一炉)
  jobRemaining(i, now) {
    const idx = i === undefined ? this._activeIndex() : i;
    const j = this.state.jobs[idx];
    if (!j) return 0;
    const t = now === undefined ? Date.now() : now;
    return Math.max(0, Math.ceil((j.endAt - t) / 1000));
  }

  // ---------- 中间材库存 ----------
  matCount(key) { return (this.state.mats && this.state.mats[key]) || 0; }
  addMat(key, n) {
    const add = Math.max(0, Math.floor(n || 0));
    if (!MAT_BY_KEY[key] || add <= 0) return 0;
    if (!this.state.mats) this.state.mats = {};
    this.state.mats[key] = this.matCount(key) + add;
    this.save();
    return add;
  }
  removeMat(key, n) {
    const need = Math.max(0, Math.floor(n || 0));
    if (need <= 0) return true;
    if (this.matCount(key) < need) return false;
    this.state.mats[key] = this.matCount(key) - need;
    this.save();
    return true;
  }

  // 主世界辅料名称(UI 文案用)
  _worldLabel(kind, key) {
    if (kind === 'crop') {
      const sp = GARDEN_SPECIES[key];
      return sp ? sp.name : key;
    }
    if (kind === 'mat') {
      const all = (SYNTH_CONFIG.SPECIES_ESSENCES || []).concat(SYNTH_CONFIG.ESSENCE_TIER2 || []);
      const m = all.find((e) => e.id === key);
      if (m) return m.name;
      if (SYNTH_CONFIG.CORE && key === SYNTH_CONFIG.CORE.id) return SYNTH_CONFIG.CORE.name;
      return key;
    }
    if (kind === 'refined') {
      const ref = REFINED_MATERIALS.find((x) => x.type === Number(key));
      return ref ? ref.name : ('精炼矿材' + key);
    }
    return key;
  }

  // 展开主世界辅料：crops / mats / refined 三类
  _worldItems(r) {
    const w = r.world || {};
    const out = [];
    Object.keys(w.crops || {}).forEach((k) => { out.push({ kind: 'crop', key: k, need: w.crops[k] }); });
    Object.keys(w.mats || {}).forEach((k) => { out.push({ kind: 'mat', key: k, need: w.mats[k] }); });
    Object.keys(w.refined || {}).forEach((k) => { out.push({ kind: 'refined', key: k, need: w.refined[k] }); });
    return out;
  }

  _worldHave(kind, key) {
    const cs = this._cosmetic();
    if (kind === 'crop') {
      const gs = this._mainGarden();
      return gs ? gs.getCropCount(key) : 0;
    }
    if (kind === 'mat') return cs ? cs.getMaterialCount(key) : 0;
    if (kind === 'refined') {
      const ms = this._mainMineral();
      return ms ? ms.getRefined(Number(key)) : 0;
    }
    return 0;
  }

  // 可造判定：返回 { ok, reasons[], miss[] }
  //   reasons: 人类可读的失败原因（解锁/胚子/材料/灵石/炉次已满）
  //   miss   : 材料明细，供 UI 逐条打勾
  canCraft(id) {
    const r = RECIPE_BY_ID[id];
    if (!r) return { ok: false, reasons: ['配方不存在'], miss: [] };
    // 外观类成品必须登记在 COSMETIC_ITEMS 里，否则炼出来也进不了背包/格位
    if (r.item && !this.itemDef(r.item)) return { ok: false, reasons: ['成品外观未登记'], miss: [] };
    const reasons = [];
    const miss = [];
    const u = this.unlockState(id);
    if (!u.unlocked) {
      const f = this._fairy();
      const cat = f && f.catData ? f.catData(u.needCat) : null;
      if (!u.hasCat) reasons.push('需先请到「' + (cat ? cat.name : '仙界猫') + '」');
      if (!u.hasRebirths) reasons.push('需 ' + u.needRebirths + ' 次闭关');
    }
    if (this.isFull()) reasons.push('炉位已满(' + this.maxJobs() + ' 炉同时炼制)');

    const cs = this._cosmetic();
    if (r.base) {
      const baseHave = cs ? cs.availableCount(r.base) : 0;
      const baseName = (this.baseDef(r.base) || {}).name || r.base;
      miss.push({ kind: 'base', label: baseName, have: baseHave, need: 1, ok: baseHave >= 1 });
      if (baseHave < 1) reasons.push('缺未装备的「' + baseName + '」');
    }

    // 中间材(灵材)
    Object.keys(r.mats || {}).forEach((k) => {
      const md = this.matDef(k);
      const have = this.matCount(k);
      const need = r.mats[k];
      miss.push({ kind: 'mat', key: k, label: md ? md.name : k, have, need, ok: have >= need });
      if (have < need) reasons.push('缺灵材「' + (md ? md.name : k) + '」');
    });

    // 外观消耗件(器胚 A/B)
    Object.keys(r.cosmetics || {}).forEach((k) => {
      const cd = this.itemDef(k);
      const have = cs ? cs.availableCount(k) : 0;
      const need = r.cosmetics[k];
      miss.push({ kind: 'cosmetic', key: k, label: cd ? cd.name : k, have, need, ok: have >= need });
      if (have < need) reasons.push('缺未装备的「' + (cd ? cd.name : k) + '」');
    });

    const gs = this._garden();
    Object.keys(r.plants || {}).forEach((k) => {
      const sp = (gs && gs.species) ? gs.species(k) : null;
      const have = gs ? gs.plantCount(k) : 0;
      const need = r.plants[k];
      miss.push({ kind: 'plant', key: k, label: sp ? sp.name : k, have, need, ok: have >= need });
      if (have < need) reasons.push('缺灵植「' + (sp ? sp.name : k) + '」');
    });

    const ms = this._mine();
    Object.keys(r.ores || {}).forEach((k) => {
      const ore = ms && ms.ore ? ms.ore(k) : null;
      const have = ms ? ms.oreCount(k) : 0;
      const need = r.ores[k];
      miss.push({ kind: 'ore', key: k, label: ore ? ore.name : k, have, need, ok: have >= need });
      if (have < need) reasons.push('缺灵蕴「' + (ore ? ore.name : k) + '」');
    });

    // 主世界辅料(只有中间材/器胚配方会用到)
    this._worldItems(r).forEach((it) => {
      const have = this._worldHave(it.kind, it.key);
      const label = this._worldLabel(it.kind, it.key);
      miss.push({ kind: 'world_' + it.kind, key: it.key, label, have, need: it.need, ok: have >= it.need });
      if (have < it.need) reasons.push('缺' + label);
    });

    const f = this._fairy();
    const stones = f ? f.getStones() : 0;
    if (r.stones > 0) {
      miss.push({ kind: 'stone', label: '灵石', have: stones, need: r.stones, ok: stones >= r.stones });
      if (stones < r.stones) reasons.push('灵石不足');
    }

    return { ok: reasons.length === 0, reasons, miss };
  }

  // 开炉：扣材料与灵石，排入炉次队列(最多 MAX_JOBS 炉)
  // 成功返回 { ok:true, item, name, seconds, queued, kind }，失败返回 { ok:false, reason }
  craft(id) {
    const r = RECIPE_BY_ID[id];
    if (!r) return { ok: false, reason: '配方不存在' };
    if (r.item && !this.itemDef(r.item)) return { ok: false, reason: '成品外观未登记' };
    if (!this.unlocked()) return { ok: false, reason: '仙界未开放' };
    const check = this.canCraft(id);
    if (!check.ok) return { ok: false, reason: check.reasons[0] || '材料不足' };

    const cs = this._cosmetic();
    const gs = this._garden();
    const ms = this._mine();
    const f = this._fairy();
    if (!cs || !gs || !ms || !f) return { ok: false, reason: '系统未就绪' };

    // 先扣胚子/外观件(只扣未装备的重复件)
    if (r.base && !cs.removeCosmetic(r.base, 1)) return { ok: false, reason: '胚子被占用' };
    const cosKeys = Object.keys(r.cosmetics || {});
    for (let i = 0; i < cosKeys.length; i++) {
      const k = cosKeys[i];
      if (!cs.removeCosmetic(k, r.cosmetics[k])) return { ok: false, reason: '外观件被占用' };
    }
    Object.keys(r.mats || {}).forEach((k) => { this.removeMat(k, r.mats[k]); });
    Object.keys(r.plants || {}).forEach((k) => { gs.removePlant(k, r.plants[k]); });
    Object.keys(r.ores || {}).forEach((k) => { ms.removeOre(k, r.ores[k]); });

    // 扣主世界辅料
    const mgs = this._mainGarden();
    const mms = this._mainMineral();
    const world = this._worldItems(r);
    for (let i = 0; i < world.length; i++) {
      const it = world[i];
      if (it.kind === 'crop' && mgs) mgs.consumeCrop(it.key, it.need, cs);
      else if (it.kind === 'mat') cs.removeMaterial(it.key, it.need);
      else if (it.kind === 'refined' && mms) mms.consumeRefined(Number(it.key), it.need);
    }
    if (r.stones > 0) f.spendStones(r.stones);

    const seconds = this.craftSeconds(id);
    const now = Date.now();
    // 每个炉位各自计时，互不排队
    this.state.jobs.push({ id, kind: r.kind || 'final', startAt: now, endAt: now + Math.round(seconds * 1000), dur: seconds });
    this.save();
    const slot = this.state.jobs.length - 1;
    if (this.gm && this.gm.analytics) {
      this.gm.analytics.track('fairy_craft_start', { id, item: r.item || id, tier: r.tier, kind: r.kind || 'final', seconds, slot });
    }
    return { ok: true, item: r.item || null, name: r.name, seconds, slot, kind: r.kind || 'final' };
  }

  // 每帧检查所有炉位是否完成(离线也在炼；可能一帧连收多炉)
  update(dt) {
    let guard = 0;
    while (guard < 8) {
      const now = Date.now();
      let idx = -1;
      for (let i = 0; i < this.state.jobs.length; i++) {
        if (now >= this.state.jobs[i].endAt) { idx = i; break; }
      }
      if (idx < 0) break;
      this._finishJob(idx);
      guard += 1;
    }
  }

  // 收炉：传 index 收指定炉位；不传则收最早完成的一炉
  _finishJob(index) {
    let idx = index;
    if (idx === undefined || idx < 0 || idx >= this.state.jobs.length) {
      if (!this.state.jobs.length) return null;
      idx = this._activeIndex();
    }
    const j = this.state.jobs.splice(idx, 1)[0];
    if (!j) return null;
    const r = RECIPE_BY_ID[j.id];
    if (!r) { this.save(); return null; }
    const cs = this._cosmetic();
    if (r.kind === 'mat') {
      if (!this.state.mats) this.state.mats = {};
      this.state.mats[r.id] = (this.state.mats[r.id] || 0) + 1;
    } else if (cs && r.item) {
      cs.addCosmetic(r.item, 1);
    }
    this.state.crafted[j.id] = (this.state.crafted[j.id] || 0) + 1;
    this.save();
    if (this.gm) {
      if (this.gm.analytics) this.gm.analytics.track('fairy_craft', { id: j.id, item: r.item || j.id, tier: r.tier, kind: r.kind || 'final' });
      if (this.gm.events) this.gm.events.emit('fairyCrafted', j.id, r.item || null);
    }
    return { id: j.id, item: r.item || null, name: r.name, kind: r.kind || 'final' };
  }

  // 立即完成队首(测试/调试用)
  finishNow() { return this._finishJob(); }

  craftedCount(id) { return this.state.crafted[id] || 0; }
  totalCrafted() {
    let n = 0;
    Object.keys(this.state.crafted).forEach((k) => { n += this.state.crafted[k] || 0; });
    return n;
  }

  // ---------- 存档 ----------
  save() {
    try {
      if (storage.available) {
        storage.setItem(FCC.SAVE_KEY, JSON.stringify(this.getSaveState()));
      }
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(FCC.SAVE_KEY);
      if (raw) this.setLoadedState(JSON.parse(raw));
    } catch (e) { /* 损坏存档保持默认 */ }
  }

  getSaveState() {
    return {
      crafted: { ...this.state.crafted },
      jobs: this.state.jobs.map((j) => ({ ...j })),
      mats: { ...(this.state.mats || {}) },
      adSlots: this.adSlotsUnlocked(),
    };
  }

  setLoadedState(s) {
    if (!s || typeof s !== 'object') return;
    if (isFinite(s.adSlots)) {
      this.state.adSlots = Math.max(0, Math.min(AD_JOBS, Math.floor(s.adSlots)));
    }
    if (s.crafted && typeof s.crafted === 'object') {
      Object.keys(s.crafted).forEach((id) => {
        const n = isFinite(s.crafted[id]) ? Math.floor(s.crafted[id]) : 0;
        if (RECIPE_BY_ID[id] && n > 0) this.state.crafted[id] = n;
      });
    }
    if (s.mats && typeof s.mats === 'object') {
      Object.keys(s.mats).forEach((k) => {
        const n = isFinite(s.mats[k]) ? Math.floor(s.mats[k]) : 0;
        if (MAT_BY_KEY[k] && n > 0) this.state.mats[k] = n;
      });
    }
    // 兼容旧档：单个 job → jobs[0]；旧 job 没有 kind，按配方补齐
    const raw = Array.isArray(s.jobs) ? s.jobs : (s.job ? [s.job] : []);
    const jobs = [];
    raw.slice(0, MAX_JOBS).forEach((j) => {
      const rec = j ? RECIPE_BY_ID[j.id] : null;
      if (j && rec && isFinite(j.endAt) && j.endAt > 0) {
        jobs.push({
          id: j.id,
          kind: j.kind || rec.kind || 'final',
          startAt: isFinite(j.startAt) ? j.startAt : j.endAt,
          endAt: j.endAt,
          dur: isFinite(j.dur) ? j.dur : 0,
        });
      }
    });
    this.state.jobs = jobs;
  }

  // 转生：灵器/中间材是材料层，不清；炉次保留(正在炼的会炼完)
  onRebirth() { this.save(); }

  fullReset() {
    this.state = { crafted: {}, jobs: [], mats: {}, adSlots: 0 };
    try {
      if (storage.available) storage.removeItem(FCC.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { FairyCraftSystem, FAIRY_RECIPES: RECIPE_BY_ID };
