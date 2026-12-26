// catalogPanel.js —— 由 MainScene.js 拆分而来
// 图鉴（猫咪/外观/园艺/矿物/仙界材料/魔界材料）：大卡片 + 合成路径 + 缺料来源跳转
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾），保持 this 语义不变。
const {
  COLORS, CATS, MINERALS, MINE_LAYERS, GARDEN_CONFIG, COSMETIC_ITEMS, COSMETIC_RARITY, LAYOUT_CATALOG,
  FAIRY_GARDEN_CONFIG, FAIRY_MINE_CONFIG, FAIRY_CRAFT_CONFIG,
  MAGIC_GARDEN_CONFIG, MAGIC_MINE_CONFIG, MAGIC_CRAFT_CONFIG,
  ENCHANT_CONFIG, SYNTH_CONFIG, REFINED_MATERIALS,
} = require('../../config');
const { hitRect } = require('../../input');
const { fmtBtn, fmtScore } = require('../../format');
const { MineralSystem } = require('../../MineralSystem');
const vp = require('../../viewport');

// 常用索引表：图鉴详情里反复按 key 找名称/图标，先在模块加载时建好
const COSMETIC_BY_ID = {};
COSMETIC_ITEMS.forEach((it) => { COSMETIC_BY_ID[it.id] = it; });
const GARDEN_BY_KEY = {};
GARDEN_CONFIG.SPECIES.forEach((s) => { GARDEN_BY_KEY[s.key] = s; });
const REFINED_BY_TYPE = {};
REFINED_MATERIALS.forEach((r) => { REFINED_BY_TYPE[r.type] = r; });
const ENCHANT_BY_ITEM = {};
ENCHANT_CONFIG.RECIPES.forEach((r) => { ENCHANT_BY_ITEM[r.item] = r; });

// 仙魔材料索引：plants / ores / mats 三类
function buildMatIndex(cfg) {
  const out = { plant: {}, ore: {}, mat: {} };
  (cfg.SPECIES || cfg.ORES || []).forEach((d) => {
    // 植物配置用 key，矿石配置也用 key；分别放到对应桶
    if (cfg.SPECIES) out.plant[d.key] = d;
  });
  if (cfg.ORES) cfg.ORES.forEach((d) => { out.ore[d.key] = d; });
  if (cfg.MATS) cfg.MATS.forEach((d) => { out.mat[d.key] = d; });
  return out;
}
const FAIRY_MATS = buildMatIndex({ SPECIES: FAIRY_GARDEN_CONFIG.SPECIES, ORES: FAIRY_MINE_CONFIG.ORES, MATS: FAIRY_CRAFT_CONFIG.MATS });
const MAGIC_MATS = buildMatIndex({ SPECIES: MAGIC_GARDEN_CONFIG.SPECIES, ORES: MAGIC_MINE_CONFIG.ORES, MATS: MAGIC_CRAFT_CONFIG.MATS });
const RANK_RARITY = ['common', 'rare', 'epic', 'legendary'];
const MAT_FALLBACK_NAMES = {
  essr_mint_silver: '薄荷精华', essr_rice_gold: '谷物精华',
  essr_fluff_pink: '绒毛精华', essr_mush_blue: '夜灵精华',
};

const mixin = {
  _openCatalogPanel() {
    this.catalogOpen = true;
    this.catalogTab = 0;
    this.catalogDetail = null;
    this.catalogScroll = 0;
    this.catalogDrag = null;
  },

  // ============ 图鉴面板(猫咪/外观/园艺/矿物/仙界材料/魔界材料) ============

  // 外观条目统一格式
  _makeCosmeticItem(it) {
    const cs = this.gm && this.gm.cosmeticSys;
    return {
      id: it.id, name: it.name, icon: it.icon, fallbackIcon: it.fallbackIcon || '',
      owned: cs ? cs.isCollected(it.id) : false,
      count: cs ? cs.getCount(it.id) : 0,
      rarity: it.rarity, type: 'cosmetic', ref: it,
      special: cs ? cs.getSpecial(it.id) : null,
    };
  },

  // 仙魔材料条目(植物/矿石/中间材)：faction = fairy|magic，kind = plant|ore|mat
  _makeMaterialItem(faction, kind, def) {
    const gm = this.gm;
    let have = 0;
    let rarity = 'common';
    if (kind === 'plant') {
      const gs = faction === 'fairy' ? gm.fairyGardenSys : gm.magicGardenSys;
      have = gs ? gs.plantCount(def.key) : 0;
      rarity = RANK_RARITY[(def.rank || 1) - 1] || 'common';
    } else if (kind === 'ore') {
      const ms = faction === 'fairy' ? gm.fairyMineSys : gm.magicMineSys;
      have = ms ? ms.oreCount(def.key) : 0;
      rarity = RANK_RARITY[(def.rank || 1) - 1] || 'common';
    } else {
      const cs = faction === 'fairy' ? gm.fairyCraftSys : gm.magicCraftSys;
      have = cs ? cs.matCount(def.key) : 0;
      rarity = RANK_RARITY[(def.tier || 1) - 1] || 'common';
    }
    return {
      id: faction + '_' + kind + '_' + def.key, name: def.name, icon: def.icon,
      fallbackIcon: def.fallback || '', owned: have > 0, count: have, rarity,
      type: faction === 'fairy' ? 'fmat' : 'mmat', faction, matKind: kind,
      ref: { kind, key: def.key, def },
    };
  },

  // 获取当前标签的图鉴条目列表
  _catalogItems() {
    const tab = this.catalogTab;
    const gm = this.gm;
    const cs = gm.cosmeticSys;
    if (tab === 0) { // 猫咪
      return CATS.map((c) => ({
        id: 'cat_' + c.type, name: c.name, icon: c.img, owned: gm.getCatCount(c.type) > 0,
        count: gm.getCatCount(c.type), rarity: 'common', type: 'cat', ref: c,
      }));
    }
    if (tab === 1) { // 外观
      return COSMETIC_ITEMS.map((it) => this._makeCosmeticItem(it));
    }
    if (tab === 2) { // 园艺(16 品种 = 4 家族 × 4 稀有度)
      const gs = this.gardenSys;
      return GARDEN_CONFIG.SPECIES.map((sp) => {
        const owned = (gs && gs.discovered(sp.key)) || (cs && cs.getMaterialCount(sp.key) > 0);
        return {
          id: sp.key, name: sp.name, icon: sp.img, owned,
          count: cs ? cs.getMaterialCount(sp.key) : 0,
          rarity: RANK_RARITY[(sp.rank || 1) - 1] || 'common', type: 'crop', ref: sp,
        };
      });
    }
    if (tab === 3) { // 矿物(每层一对：宝石 + 金属；有图用图，缺图回退表情)
      const MIN_RARITY = ['common', 'common', 'rare', 'rare', 'epic', 'epic', 'legendary', 'legendary'];
      return MINERALS.map((m) => {
        const layer = MINE_LAYERS.find((l) => l.mineralTypes.includes(m.type));
        const ms = MineralSystem.Instance;
        const unlocked = ms ? (layer ? ms._layers[layer.layer] !== undefined : false) : false;
        return {
          id: 'min_' + m.type, name: m.name, icon: m.img || m.icon, owned: unlocked,
          count: unlocked ? 1 : 0, rarity: MIN_RARITY[m.tier] || 'common', type: 'mineral', ref: m, layer,
        };
      });
    }
    if (tab === 4) { // 仙界材料：灵植 8 + 灵矿 8 + 中间材 8
      const out = [];
      FAIRY_GARDEN_CONFIG.SPECIES.forEach((d) => out.push(this._makeMaterialItem('fairy', 'plant', d)));
      FAIRY_MINE_CONFIG.ORES.forEach((d) => out.push(this._makeMaterialItem('fairy', 'ore', d)));
      FAIRY_CRAFT_CONFIG.MATS.forEach((d) => out.push(this._makeMaterialItem('fairy', 'mat', d)));
      return out;
    }
    // 魔界材料：魔药 8 + 魔矿 8 + 中间材 8
    const out = [];
    MAGIC_GARDEN_CONFIG.SPECIES.forEach((d) => out.push(this._makeMaterialItem('magic', 'plant', d)));
    MAGIC_MINE_CONFIG.ORES.forEach((d) => out.push(this._makeMaterialItem('magic', 'ore', d)));
    MAGIC_CRAFT_CONFIG.MATS.forEach((d) => out.push(this._makeMaterialItem('magic', 'mat', d)));
    return out;
  },

  // ---------- 合成配方查找 & 材料行构造 ----------

  // 某件仙/魔外观对应的炼制配方：返回 { recipe, kind: 'common'|'final' }
  _craftRecipeOf(faction, id) {
    const cfg = faction === 'fairy' ? FAIRY_CRAFT_CONFIG : MAGIC_CRAFT_CONFIG;
    const common = (cfg.COMMON_RECIPES || []).find((r) => r.item === id);
    if (common) return { recipe: common, kind: 'common' };
    const final = (cfg.RECIPES || []).find((r) => r.item === id);
    if (final) return { recipe: final, kind: 'final' };
    return null;
  },

  _mainMatMeta(key) {
    const ss = this.gm && this.gm.synthSys;
    if (ss && ss._matMeta) {
      const meta = ss._matMeta(key);
      if (meta && meta.name && meta.name !== key) return meta;
    }
    const all = (SYNTH_CONFIG.SPECIES_ESSENCES || []).concat(SYNTH_CONFIG.ESSENCE_TIER2 || []);
    const m = all.find((e) => e.id === key);
    if (m) return { name: m.name, icon: m.icon || '' };
    if (SYNTH_CONFIG.CORE && key === SYNTH_CONFIG.CORE.id) {
      return { name: SYNTH_CONFIG.CORE.name, icon: SYNTH_CONFIG.CORE.icon || '' };
    }
    return { name: MAT_FALLBACK_NAMES[key] || key, icon: '' };
  },

  // 主世界外观的来源说明 + 跳转目标
  _mainCosmeticSource(def) {
    if (!def) return { short: '', long: '', jump: null };
    if (def.source === 'synthesis') {
      return { short: '手工台合成', long: '通过手工台合成获得', jump: { kind: 'panel', panel: 'cosmetic', tab: 1 } };
    }
    if (def.source === 'trade') {
      return { short: '喵星交易中心', long: '在喵星交易中心的外观订单中获得', jump: { kind: 'outer', open: 'trade' } };
    }
    if (def.source === 'explore') {
      return { short: '探索带回', long: '通过狸花哥哥探索带回', jump: { kind: 'panel', panel: 'explore' } };
    }
    if (def.source === 'fairy') {
      const r = this._craftRecipeOf('fairy', def.id);
      return { short: '灵器坊炼制', long: '在喵仙界「灵器坊」炼制获得', jump: { kind: 'world', scene: 'fairy', tab: 'craft', craftTab: r && r.kind === 'common' ? 'common' : 'final' } };
    }
    if (def.source === 'magic') {
      const r = this._craftRecipeOf('magic', def.id);
      return { short: '魔器坊炼制', long: '在魔法学院「魔器坊」炼制获得', jump: { kind: 'world', scene: 'magic', tab: 'craft', craftTab: r && r.kind === 'common' ? 'common' : 'final' } };
    }
    if (def.source === 'enchant') {
      return { short: '背包 · 附魔', long: '在背包「附魔」页把对应传说外观仙化 / 魔化后获得', jump: { kind: 'panel', panel: 'cosmetic', tab: 3 } };
    }
    return { short: '', long: '', jump: null };
  },

  // 主世界合成配方的材料行(园艺/精炼矿/中间材/重复件)
  _synthRecipeRows(def) {
    const rows = [];
    const ss = this.gm && this.gm.synthSys;
    const rec = ss && ss.resolveRecipe ? ss.resolveRecipe(def.id) : null;
    if (!rec) return rows;
    rec.garden.forEach((g) => rows.push({
      icon: g.icon, name: g.name, have: g.have, need: g.need, enough: g.have >= g.need,
      sourceLabel: '花园', sourceText: '主世界花园种植', jump: { kind: 'panel', panel: 'garden' },
    }));
    rec.mineral.forEach((m) => rows.push({
      icon: m.icon, name: m.name, have: m.have, need: m.need, enough: m.have >= m.need,
      sourceLabel: '矿洞', sourceText: '矿洞提炼', jump: { kind: 'outer' },
    }));
    rec.mats.forEach((m) => rows.push({
      icon: m.icon, name: m.name, have: m.have, need: m.need, enough: m.have >= m.need,
      sourceLabel: '合成', sourceText: '白猫妹妹合成', jump: { kind: 'panel', panel: 'cosmetic', tab: 1 },
    }));
    rec.cosmetics.forEach((c) => {
      const cdef = COSMETIC_BY_ID[c.id];
      const src = this._mainCosmeticSource(cdef);
      rows.push({
        icon: c.icon, fallbackIcon: cdef ? (cdef.fallbackIcon || '') : '',
        name: c.name, have: c.have, need: c.need, enough: c.have >= c.need,
        sourceLabel: src.short || '外观', sourceText: '先获得该外观',
        jump: src.jump,
      });
    });
    return rows;
  },

  // 仙/魔界炼制配方的材料行：器胚、中间材、灵植/魔药、灵矿/魔矿、主世界辅料、灵石/魔晶
  _craftRecipeRows(faction, recipe) {
    const gm = this.gm;
    const cs = gm.cosmeticSys;
    const isFairy = faction === 'fairy';
    const craftSys = isFairy ? gm.fairyCraftSys : gm.magicCraftSys;
    const gardenSys = isFairy ? gm.fairyGardenSys : gm.magicGardenSys;
    const mineSys = isFairy ? gm.fairyMineSys : gm.magicMineSys;
    const plantIdx = isFairy ? FAIRY_MATS.plant : MAGIC_MATS.plant;
    const oreIdx = isFairy ? FAIRY_MATS.ore : MAGIC_MATS.ore;
    const matIdx = isFairy ? FAIRY_MATS.mat : MAGIC_MATS.mat;
    const craftTabName = isFairy ? '灵器坊' : '魔器坊';
    const rows = [];

    // 前置器胚/外观
    Object.keys(recipe.cosmetics || {}).forEach((id) => {
      const cdef = COSMETIC_BY_ID[id];
      const have = cs ? cs.availableCount(id) : 0;
      const need = recipe.cosmetics[id];
      const cr = this._craftRecipeOf(faction, id);
      rows.push({
        icon: cdef ? cdef.icon : '', fallbackIcon: cdef ? (cdef.fallbackIcon || '') : '',
        name: cdef ? cdef.name : id, have, need, enough: have >= need,
        sourceLabel: craftTabName, sourceText: cr && cr.kind === 'common' ? '炼制器胚' : '炼制成品',
        jump: { kind: 'world', scene: faction, tab: 'craft', craftTab: cr && cr.kind === 'common' ? 'common' : 'final' },
      });
    });
    // 中间材
    Object.keys(recipe.mats || {}).forEach((key) => {
      const md = matIdx[key] || { name: key, icon: '' };
      const have = craftSys ? craftSys.matCount(key) : 0;
      const need = recipe.mats[key];
      rows.push({
        icon: md.icon, fallbackIcon: md.fallback || '', name: md.name, have, need, enough: have >= need,
        sourceLabel: craftTabName, sourceText: '炼制中间材',
        jump: { kind: 'world', scene: faction, tab: 'craft', craftTab: 'mat' },
      });
    });
    // 灵植 / 魔药
    Object.keys(recipe.plants || {}).forEach((key) => {
      const pd = plantIdx[key] || { name: key, icon: '' };
      const have = gardenSys ? gardenSys.plantCount(key) : 0;
      const need = recipe.plants[key];
      rows.push({
        icon: pd.icon, fallbackIcon: pd.fallback || '', name: pd.name, have, need, enough: have >= need,
        sourceLabel: isFairy ? '灵田' : '魔草田', sourceText: '种植' + pd.name,
        jump: { kind: 'world', scene: faction, tab: 'garden' },
      });
    });
    // 灵矿 / 魔矿
    Object.keys(recipe.ores || {}).forEach((key) => {
      const od = oreIdx[key] || { name: key, icon: '' };
      const have = mineSys ? mineSys.oreCount(key) : 0;
      const need = recipe.ores[key];
      rows.push({
        icon: od.icon, fallbackIcon: od.fallback || '', name: od.name, have, need, enough: have >= need,
        sourceLabel: isFairy ? '灵蕴' : '魔矿', sourceText: '开采' + od.name,
        jump: { kind: 'world', scene: faction, tab: 'mine' },
      });
    });
    // 主世界辅料(只出现在低阶/中阶配方)
    const w = recipe.world || {};
    Object.keys(w.crops || {}).forEach((key) => {
      const sp = GARDEN_BY_KEY[key] || { name: key, img: '' };
      const have = this.gardenSys ? this.gardenSys.getCropCount(key) : 0;
      const need = w.crops[key];
      rows.push({
        icon: sp.img || '', name: sp.name, have, need, enough: have >= need,
        sourceLabel: '花园', sourceText: '主世界花园种植', jump: { kind: 'panel', panel: 'garden' },
      });
    });
    Object.keys(w.mats || {}).forEach((key) => {
      const meta = this._mainMatMeta(key);
      const have = cs ? cs.getMaterialCount(key) : 0;
      const need = w.mats[key];
      rows.push({
        icon: meta.icon || '', name: meta.name, have, need, enough: have >= need,
        sourceLabel: '合成', sourceText: '白猫妹妹合成', jump: { kind: 'panel', panel: 'cosmetic', tab: 1 },
      });
    });
    Object.keys(w.refined || {}).forEach((key) => {
      const ref = REFINED_BY_TYPE[Number(key)] || { name: '精炼矿材' + key, icon: '' };
      const ms = MineralSystem.Instance || gm.mineralSys || null;
      const have = ms ? ms.getRefined(Number(key)) : 0;
      const need = w.refined[key];
      rows.push({
        icon: ref.icon || '', name: ref.name, have, need, enough: have >= need,
        sourceLabel: '矿洞', sourceText: '矿洞提炼', jump: { kind: 'outer' },
      });
    });
    // 灵石 / 魔晶
    if (recipe.stones > 0) {
      const sys = isFairy ? gm.fairySys : gm.magicSys;
      const have = sys ? (isFairy ? sys.getStones() : sys.getMana()) : 0;
      rows.push({
        icon: '', emoji: isFairy ? '💎' : '🔮', name: isFairy ? '灵石' : '魔晶',
        have, need: recipe.stones, enough: have >= recipe.stones,
        sourceLabel: isFairy ? '历练' : '试炼', sourceText: isFairy ? '仙界历练 / 产出' : '魔法试炼 / 产出',
        jump: { kind: 'world', scene: faction, tab: isFairy ? 'explore' : 'trial' },
      });
    }
    return rows;
  },

  // 附魔配方的材料行：胚子 + 三阶段累计材料
  _enchantRecipeRows(recipe) {
    const gm = this.gm;
    const cs = gm.cosmeticSys;
    const isFairy = recipe.faction === 'fairy';
    const rows = [];
    const baseDef = COSMETIC_BY_ID[recipe.base];
    const baseHave = cs ? cs.availableCount(recipe.base) : 0;
    const baseSrc = this._mainCosmeticSource(baseDef);
    rows.push({
      icon: baseDef ? baseDef.icon : '', fallbackIcon: baseDef ? (baseDef.fallbackIcon || '') : '',
      name: '胚子 · ' + (baseDef ? baseDef.name : recipe.base), have: baseHave, need: 1,
      enough: baseHave >= 1, sourceLabel: baseSrc.short || '外观', sourceText: '先获得该外观',
      jump: baseSrc.jump,
    });
    const agg = { mats: {}, plants: {}, ores: {}, cosmetics: {}, stones: 0 };
    (recipe.stages || []).forEach((st) => {
      Object.keys(st.mats || {}).forEach((k) => { agg.mats[k] = (agg.mats[k] || 0) + st.mats[k]; });
      Object.keys(st.plants || {}).forEach((k) => { agg.plants[k] = (agg.plants[k] || 0) + st.plants[k]; });
      Object.keys(st.ores || {}).forEach((k) => { agg.ores[k] = (agg.ores[k] || 0) + st.ores[k]; });
      Object.keys(st.cosmetics || {}).forEach((k) => { agg.cosmetics[k] = (agg.cosmetics[k] || 0) + st.cosmetics[k]; });
      agg.stones += st.stones || 0;
    });
    const plantIdx = isFairy ? FAIRY_MATS.plant : MAGIC_MATS.plant;
    const oreIdx = isFairy ? FAIRY_MATS.ore : MAGIC_MATS.ore;
    const gardenSys = isFairy ? gm.fairyGardenSys : gm.magicGardenSys;
    const mineSys = isFairy ? gm.fairyMineSys : gm.magicMineSys;
    Object.keys(agg.mats).forEach((key) => {
      const meta = this._mainMatMeta(key);
      const have = cs ? cs.getMaterialCount(key) : 0;
      const need = agg.mats[key];
      rows.push({
        icon: meta.icon || '', name: meta.name, have, need, enough: have >= need,
        sourceLabel: '合成', sourceText: '白猫妹妹合成', jump: { kind: 'panel', panel: 'cosmetic', tab: 1 },
      });
    });
    Object.keys(agg.plants).forEach((key) => {
      const pd = plantIdx[key] || { name: key, icon: '' };
      const have = gardenSys ? gardenSys.plantCount(key) : 0;
      const need = agg.plants[key];
      rows.push({
        icon: pd.icon, fallbackIcon: pd.fallback || '', name: pd.name, have, need, enough: have >= need,
        sourceLabel: isFairy ? '灵田' : '魔草田', sourceText: '种植' + pd.name,
        jump: { kind: 'world', scene: recipe.faction, tab: 'garden' },
      });
    });
    Object.keys(agg.ores).forEach((key) => {
      const od = oreIdx[key] || { name: key, icon: '' };
      const have = mineSys ? mineSys.oreCount(key) : 0;
      const need = agg.ores[key];
      rows.push({
        icon: od.icon, fallbackIcon: od.fallback || '', name: od.name, have, need, enough: have >= need,
        sourceLabel: isFairy ? '灵蕴' : '魔矿', sourceText: '开采' + od.name,
        jump: { kind: 'world', scene: recipe.faction, tab: 'mine' },
      });
    });
    Object.keys(agg.cosmetics).forEach((id) => {
      const cdef = COSMETIC_BY_ID[id];
      const have = cs ? cs.availableCount(id) : 0;
      const need = agg.cosmetics[id];
      const src = this._mainCosmeticSource(cdef);
      rows.push({
        icon: cdef ? cdef.icon : '', fallbackIcon: cdef ? (cdef.fallbackIcon || '') : '',
        name: cdef ? cdef.name : id, have, need, enough: have >= need,
        sourceLabel: src.short || '外观', sourceText: '先获得该外观', jump: src.jump,
      });
    });
    if (agg.stones > 0) {
      const sys = isFairy ? gm.fairySys : gm.magicSys;
      const have = sys ? (isFairy ? sys.getStones() : sys.getMana()) : 0;
      rows.push({
        icon: '', emoji: isFairy ? '💎' : '🔮', name: isFairy ? '灵石' : '魔晶',
        have, need: agg.stones, enough: have >= agg.stones,
        sourceLabel: isFairy ? '历练' : '试炼', sourceText: isFairy ? '仙界历练 / 产出' : '魔法试炼 / 产出',
        jump: { kind: 'world', scene: recipe.faction, tab: isFairy ? 'explore' : 'trial' },
      });
    }
    return rows;
  },

  // 材料用途(合成路径)：这件材料会被哪些配方吃掉
  _materialUsages(faction, kind, key) {
    const isFairy = faction === 'fairy';
    const cfg = isFairy ? FAIRY_CRAFT_CONFIG : MAGIC_CRAFT_CONFIG;
    const ench = ENCHANT_CONFIG.RECIPES.filter((r) => r.faction === faction);
    const out = [];
    const seen = {};
    const addCosmetic = (id, note) => {
      if (!id || seen['c:' + id]) return;
      const def = COSMETIC_BY_ID[id];
      if (!def) return;
      seen['c:' + id] = true;
      out.push({ type: 'cosmetic', id, name: def.name, icon: def.icon, fallbackIcon: def.fallbackIcon || '', note });
    };
    const addMat = (id, note) => {
      if (!id || seen['m:' + id]) return;
      const def = (isFairy ? FAIRY_MATS : MAGIC_MATS).mat[id];
      if (!def) return;
      seen['m:' + id] = true;
      out.push({ type: isFairy ? 'fmat' : 'mmat', faction, matKind: 'mat', key: id, name: def.name, icon: def.icon, fallbackIcon: def.fallback || '', note });
    };
    const hit = (r) => {
      if (kind === 'plant') return !!(r.plants && r.plants[key]);
      if (kind === 'ore') return !!(r.ores && r.ores[key]);
      return !!(r.mats && r.mats[key]);
    };
    // 中间材配方：吃同线低一阶中间材 / 植物 / 矿
    (cfg.MAT_RECIPES || []).forEach((r) => {
      if (hit(r)) addMat(r.id, (isFairy ? '灵器坊' : '魔器坊') + ' · 中间材');
    });
    // 器胚配方
    (cfg.COMMON_RECIPES || []).forEach((r) => {
      if (hit(r)) addCosmetic(r.item, (isFairy ? '灵器坊' : '魔器坊') + ' · 器胚');
    });
    // 成品配方
    (cfg.RECIPES || []).forEach((r) => {
      if (hit(r)) addCosmetic(r.item, (isFairy ? '灵器坊' : '魔器坊') + ' · 成品');
    });
    // 附魔配方：植物 / 矿
    if (kind === 'plant' || kind === 'ore') {
      ench.forEach((r) => {
        const used = (r.stages || []).some((st) => {
          if (kind === 'plant') return !!(st.plants && st.plants[key]);
          return !!(st.ores && st.ores[key]);
        });
        if (used) addCosmetic(r.item, '附魔 · ' + (isFairy ? '仙化' : '魔化'));
      });
    }
    return out;
  },

  // 主世界园艺/矿物材料的用途(用于合成哪些外观)
  _mainMaterialUsages(item) {
    const out = [];
    const r = item.ref;
    COSMETIC_ITEMS.forEach((def) => {
      const rec = def.recipe;
      if (!rec || def.source !== 'synthesis') return;
      let used = false;
      if (item.type === 'crop') {
        used = (rec.garden || []).some((g) => g.family === r.family && g.rank === r.rank);
      } else if (item.type === 'mineral' && item.layer) {
        used = !!(rec.mineral && rec.mineral.layer === item.layer.layer);
      }
      if (used) out.push({ type: 'cosmetic', id: def.id, name: def.name, icon: def.icon, fallbackIcon: def.fallbackIcon || '', note: '手工台合成' });
    });
    return out;
  },

  // 图鉴条目点击：显示详情 + 需求材料列表 + 用途/来源
  _catalogItemDetail(item) {
    if (!item) return null;
    const r = item.ref;
    let sourceText = '';
    let recipeText = '';
    let catRateText = '';
    let bonusText = '';
    let materialRows = [];
    let useRows = [];
    let jump = null;
    let listTitle = '';
    const cs = this.gm ? this.gm.cosmeticSys : null;

    if (item.type === 'cat') {
      sourceText = item.owned ? '已解锁' : '通过猫草购买解锁';
      if (!item.owned) sourceText += '(需 ' + fmtBtn(r.baseCost) + ' 猫草)';
      const gm = this.gm;
      const count = gm ? gm.getCatCount(r.type) : item.count || 0;
      if (!(r.baseScore > 0)) {
        catRateText = '功能型猫咪，不产猫草';
      } else if (gm) {
        const per = count > 0 ? gm.getCatIncome(r.type) / count : gm.getCatIncome(r.type, 1);
        const perText = per >= 10000 ? fmtScore(per) : String(Math.round(per * 10) / 10);
        catRateText = '每只 ' + perText + ' 猫草/秒';
      }
    } else if (item.type === 'cosmetic') {
      bonusText = r.bonus ? r.bonus.desc : '';
      if (r.source === 'synthesis') {
        sourceText = '通过手工台合成获得';
        const parts = [];
        materialRows = this._synthRecipeRows(r);
        materialRows.forEach((m) => parts.push(m.name + '×' + m.need));
        const ss = this.gm.synthSys;
        recipeText = '合成方式：' + parts.join(' + ')
          + (ss ? '（耗时 ' + this._fmtDur(ss.getDuration(r.rarity)) + '）' : '');
        jump = { kind: 'panel', panel: 'cosmetic', tab: 1 };
      } else if (r.source === 'trade') {
        sourceText = '在喵星交易中心的外观订单中获得';
        if (r.trade) recipeText = '市场偶有挂出，价格会随行情浮动';
        jump = { kind: 'outer', open: 'trade' };
      } else if (r.source === 'explore') {
        sourceText = '通过狸花哥哥探索带回';
        jump = { kind: 'panel', panel: 'explore' };
      } else if (r.source === 'fairy' || r.source === 'magic') {
        const faction = r.source;
        const isFairy = faction === 'fairy';
        const cr = this._craftRecipeOf(faction, r.id);
        if (isFairy) {
          sourceText = '在喵仙界「灵器坊」' + (cr && cr.kind === 'common' ? '炼制器胚' : '炼制成品') + '获得';
          recipeText = '灵炼方式：在灵器坊按下列需求材料炼制（器胚 / 灵材 / 灵植 / 灵矿 / 灵石）';
        } else {
          sourceText = '在魔法学院「魔器坊」' + (cr && cr.kind === 'common' ? '炼制器胚' : '炼制成品') + '获得';
          recipeText = '炼制方式：在魔器坊按下列需求材料炼制（器胚 / 魔材 / 魔药 / 魔矿 / 魔晶）';
        }
        if (cr) {
          materialRows = this._craftRecipeRows(faction, cr.recipe);
          jump = { kind: 'world', scene: faction, tab: 'craft', craftTab: cr.kind === 'common' ? 'common' : 'final' };
        }
      } else if (r.source === 'enchant') {
        const isFairy = r.faction === 'fairy';
        sourceText = '在背包「附魔」页把对应传说外观' + (isFairy ? '仙化' : '魔化') + '后获得';
        recipeText = '附魔方式：三阶段（开灵→重铸→注灵）共需以下材料';
        const er = ENCHANT_BY_ITEM[r.id];
        if (er) {
          materialRows = this._enchantRecipeRows(er);
          jump = { kind: 'panel', panel: 'cosmetic', tab: 3 };
        }
      }
      listTitle = materialRows.length ? '需求材料（点击可前往获取）' : '';
    } else if (item.type === 'crop') {
      const fam = GARDEN_CONFIG.FAMILIES.find((f) => f.id === r.family);
      sourceText = item.owned ? '已收集 · 主世界花园种植获得' : '主世界花园种植并收获该品种获得';
      recipeText = '收获后得到「' + r.name + '」×1'
        + ' · 轮作或摆出阵型可多收 1 份'
        + ' · 可炼「' + r.name + '精华」'
        + ' · 所属：' + (fam ? fam.name : r.family) + ' Lv' + r.rank;
      useRows = this._mainMaterialUsages(item);
      jump = { kind: 'panel', panel: 'garden' };
      listTitle = useRows.length ? '合成路径（共 ' + useRows.length + ' 条，点击查看）' : '';
    } else if (item.type === 'mineral') {
      sourceText = item.owned ? '已解锁矿层 · 由暹罗矿工挖到并提炼' : '解锁矿洞后由暹罗矿工挖到并提炼';
      if (item.layer) recipeText = '所在矿层：' + item.layer.name
        + (r.kind === 'metal' ? '（金属' : '（宝石') + ' · 每格可挖出 ' + r.baseOutput + ' 个原矿）';
      useRows = this._mainMaterialUsages(item);
      jump = { kind: 'outer' };
      listTitle = useRows.length ? '合成路径（共 ' + useRows.length + ' 条，点击查看）' : '';
    } else if (item.type === 'fmat' || item.type === 'mmat') {
      const faction = item.faction;
      const kind = item.matKind;
      const isFairy = faction === 'fairy';
      const def = item.ref.def;
      if (kind === 'plant') {
        sourceText = (isFairy ? '在灵田种植' : '在魔草田种植') + '「' + def.name + '」并收获获得';
        recipeText = '获取方式：前往' + (isFairy ? '灵田' : '魔草田') + '种下对应灵种，成熟后收获'
          + ' · 同系 3 株低阶可精炼成 1 株高阶';
        jump = { kind: 'world', scene: faction, tab: 'garden' };
      } else if (kind === 'ore') {
        sourceText = (isFairy ? '在灵蕴灵脉开采' : '在魔矿矿脉开采') + '「' + def.name + '」获得';
        recipeText = '获取方式：前往' + (isFairy ? '灵蕴' : '魔矿') + '开启对应矿脉持续开采'
          + ' · 同系 3 份低阶可精炼成 1 份高阶';
        jump = { kind: 'world', scene: faction, tab: 'mine' };
      } else {
        sourceText = '在' + (isFairy ? '灵器坊「灵材」' : '魔器坊「魔材」') + '分页炼制获得';
        recipeText = '获取方式：' + (isFairy ? '灵器坊' : '魔器坊') + '炼制中间材'
          + ' · 每件成品都要吃掉本界两线最高阶中间材';
        jump = { kind: 'world', scene: faction, tab: 'craft', craftTab: 'mat' };
      }
      useRows = this._materialUsages(faction, kind, def.key);
      listTitle = useRows.length ? '合成路径（共 ' + useRows.length + ' 条，点击查看）' : '';
    }

    // 特殊特效(高品质外观)：展示占位特效名称与"待实现"状态
    let specialText = '';
    if (item.type === 'cosmetic') {
      const sp = cs ? cs.getSpecial(r.id) : null;
      if (sp) specialText = '特效：' + sp.emoji + ' ' + sp.name + (sp.placeholder ? '（待实现）' : '');
    }
    return {
      item, sourceText, recipeText, specialText, catRateText,
      bonusText, materialRows, useRows, jump, listTitle,
    };
  },

  // 图鉴卡片第二/第三行短信息：让每张卡都能看出「是什么 + 从哪来/做什么用」
  _catalogCardInfo(it) {
    const gm = this.gm;
    if (it.type === 'cat') {
      const r = it.ref;
      if (!(r.baseScore > 0)) return { line1: '功能型猫咪', line2: it.owned ? '已解锁' : '猫草购买解锁' };
      let per = 0;
      if (gm && gm.getCatIncome) {
        per = it.count > 0 ? gm.getCatIncome(r.type) / it.count : gm.getCatIncome(r.type, 1);
      }
      const perText = per >= 10000 ? fmtScore(per) : String(Math.round(per * 10) / 10);
      return { line1: '每只 ' + perText + ' 草/秒', line2: it.owned ? '已解锁' : '猫草购买解锁' };
    }
    if (it.type === 'cosmetic') {
      const r = it.ref;
      const src = this._mainCosmeticSource(r);
      return { line1: r.bonus ? r.bonus.desc : '', line2: src.short || '外观' };
    }
    if (it.type === 'crop') {
      const fam = GARDEN_CONFIG.FAMILIES.find((f) => f.id === it.ref.family);
      return { line1: '花园种植 · ' + (fam ? fam.name.split('·')[0] : it.ref.family), line2: '用于合成外观' };
    }
    if (it.type === 'mineral') {
      return { line1: '矿洞提炼' + (it.layer ? ' · ' + it.layer.name : ''), line2: '用于合成外观' };
    }
    if (it.type === 'fmat' || it.type === 'mmat') {
      const isFairy = it.faction === 'fairy';
      const kind = it.matKind;
      const source = kind === 'plant' ? (isFairy ? '灵田种植' : '魔草田种植')
        : (kind === 'ore' ? (isFairy ? '灵蕴开采' : '魔矿开采') : (isFairy ? '灵器坊炼制' : '魔器坊炼制'));
      const uses = this._materialUsages(it.faction, kind, it.ref.key);
      const useText = uses.length ? ('用于：' + uses[0].name + (uses.length > 1 ? ' 等' + uses.length + '项' : '')) : '暂无用途';
      return { line1: source, line2: useText };
    }
    return { line1: '', line2: '' };
  },

  // 内容高度(网格行数)与滚动上限
  _catalogContentHeight(items) {
    const L = LAYOUT_CATALOG;
    const list = items || this._catalogItems();
    const rows = Math.ceil(list.length / L.grid.cols);
    return rows * (L.grid.cellH + L.grid.gap);
  },

  // 滚动偏移钳制到有效范围
  _clampCatalogScroll(items) {
    const L = LAYOUT_CATALOG;
    const max = Math.max(0, this._catalogContentHeight(items) - L.view.h);
    if (this.catalogScroll > max) this.catalogScroll = max;
    if (this.catalogScroll < 0) this.catalogScroll = 0;
    return max;
  },

  // 滚动条：仅内容高于视口时显示(细条 + 滑块)
  _drawCatalogScrollbar(ctx, items) {
    const L = LAYOUT_CATALOG;
    const S = L.scroll;
    const max = this._clampCatalogScroll(items);
    if (max <= 0) return;
    const contentH = max + L.view.h;
    ctx.fillStyle = 'rgba(150,120,90,0.22)';
    ctx.fillRect(S.x, L.view.y, S.w, L.view.h);
    const thumbH = Math.max(S.minThumb, L.view.h * (L.view.h / contentH));
    const thumbY = L.view.y + (L.view.h - thumbH) * (this.catalogScroll / max);
    // 新UI：猫头滚动条把手(scroll_handle)，缺图回退棕色圆角条
    const handle = this._lastImages && this._lastImages['ui/scroll_handle'];
    if (handle && handle.width) {
      ctx.drawImage(handle, S.x - 2, thumbY, S.w + 4, thumbH);
      return;
    }
    this._roundRect(ctx, S.x, thumbY, S.w, thumbH, S.w / 2);
    ctx.fillStyle = 'rgba(166,112,56,0.85)';
    ctx.fill();
  },

  // 拖动滚动(位移超过 dragSlop 即视为滚动，不再触发条目点击)
  _scrollCatalogTo(y) {
    const drag = this.catalogDrag;
    if (!drag) return;
    const L = LAYOUT_CATALOG;
    const dy = drag.y0 - y;
    if (!drag.moved && Math.abs(dy) < L.dragSlop) return;
    drag.moved = true;
    this.catalogScroll = drag.scroll0 + dy;
    this._clampCatalogScroll();
  },

  // 拖动结束：未发生滚动的按下视为点击条目，弹出详情
  _handleCatalogRelease(x, y) {
    const drag = this.catalogDrag;
    this.catalogDrag = null;
    if (!drag || drag.moved) return;
    const L = LAYOUT_CATALOG;
    const items = this._catalogItems();
    const G = L.grid;
    for (let idx = 0; idx < items.length; idx++) {
      const col = idx % G.cols;
      const row = Math.floor(idx / G.cols);
      const cx = G.x + col * (G.cellW + G.gap);
      const cy = G.y + row * (G.cellH + G.gap) - this.catalogScroll;
      if (hitRect(x, y, { x: cx, y: cy, w: G.cellW, h: G.cellH })) {
        this.catalogDetail = this._catalogItemDetail(items[idx]);
        return;
      }
    }
  },

  // 绘制图鉴面板
  _drawCatalogPanel(ctx, images) {
    this._lastImages = images || this._lastImages;
    const L = LAYOUT_CATALOG;
    const c = L.card;
    // 全屏遮罩
    ctx.fillStyle = COLORS.placeholderBg;
    vp.fillFull(ctx);
    // 卡片
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 24);
    ctx.fillStyle = COLORS.placeholderCard;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = COLORS.btnBorder;
    ctx.stroke();
    // 标题
    this._text(ctx, '📖 图鉴', L.title.x, L.title.y, L.title.fontSize, '#5A3A1E', 'center', 'middle');
    // 关闭按钮
    const cb = L.closeBtn;
    this._text(ctx, '✕', cb.x + cb.w / 2, cb.y + cb.h / 2, cb.fontSize, '#8B6B4E', 'center', 'middle');
    // 「?」教程回看：与 ✕ 同字号、同尺寸，贴在左侧
    this._drawPanelHelp(ctx, cb, { plain: true, color: '#4E7D62' });
    // 标签栏(新UI：选中 tab_on 绿色猫耳条 / 未选中 tab_off 奶油猫耳条)
    const tabs = L.tabs;
    const tabW = (c.w - 60) / tabs.items.length;
    tabs.items.forEach((label, i) => {
      const tx = c.x + 30 + i * tabW;
      const ty = tabs.y;
      const active = this.catalogTab === i;
      const art = images && images[active ? 'ui/tab_on' : 'ui/tab_off'];
      if (art && art.width) {
        this._draw9Slice(ctx, art, tx, ty, tabW - 8, tabs.h,
          Math.round(art.width * 0.28), Math.round(art.height * 0.42));
      } else {
        this._roundRect(ctx, tx, ty, tabW - 8, tabs.h, 10);
        ctx.fillStyle = active ? 'rgba(166,112,56,0.95)' : 'rgba(200,180,150,0.55)';
        ctx.fill();
      }
      this._text(ctx, label, tx + (tabW - 8) / 2, ty + tabs.h / 2, tabs.fontSize,
        art ? (active ? '#FFF7EE' : '#7A5C42') : (active ? '#FFF6E0' : '#7A5C42'), 'center', 'middle');
    });
    // 网格条目(大卡片：大图标 + 名称 + 加成/来源 + 合成路径；超出视口拖动滚动)
    const items = this._catalogItems();
    const G = L.grid;
    const view = L.view;
    const sc = this.catalogScroll;
    ctx.save();
    ctx.beginPath();
    ctx.rect(c.x, view.y, c.w, view.h);
    ctx.clip();
    items.forEach((it, idx) => {
      const col = idx % G.cols;
      const row = Math.floor(idx / G.cols);
      const cx = G.x + col * (G.cellW + G.gap);
      const cy = G.y + row * (G.cellH + G.gap) - sc;
      if (cy + G.cellH < view.y || cy > view.y + view.h) return; // 视口外跳过
      const rar = COSMETIC_RARITY[it.rarity] || COSMETIC_RARITY.common;
      // 格子底
      this._roundRect(ctx, cx, cy, G.cellW, G.cellH, 14);
      ctx.fillStyle = it.owned ? 'rgba(255,248,232,0.94)' : 'rgba(206,196,180,0.5)';
      ctx.fill();
      ctx.lineWidth = (it.owned && rar.glow) ? 3 : 2;
      ctx.strokeStyle = it.owned ? rar.color : 'rgba(140,130,120,0.6)';
      ctx.stroke();
      // 大图标(96px)：未获得显示灰色剪影
      const iconSize = 96;
      const ix = cx + (G.cellW - iconSize) / 2;
      const iy = cy + 8;
      const img = images && (images[it.icon] || (it.fallbackIcon ? images[it.fallbackIcon] : null));
      if (img && it.owned) {
        ctx.drawImage(img, ix, iy, iconSize, iconSize);
      } else {
        this._roundRect(ctx, ix, iy, iconSize, iconSize, 12);
        ctx.fillStyle = 'rgba(150,150,150,0.5)';
        ctx.fill();
        this._text(ctx, '?', ix + iconSize / 2, iy + iconSize / 2, 40, 'rgba(120,120,120,0.8)', 'center', 'middle');
      }
      // 名称(18px，够大)
      this._drawFitText(ctx, it.name, cx + G.cellW / 2, cy + 122, G.cellW - 16, 18,
        it.owned ? '#5A3A1E' : '#8A7A6A', 'center');
      // 两行短信息：加成/来源 + 合成路径/用途
      const info = this._catalogCardInfo(it);
      if (info.line1) {
        this._drawFitText(ctx, info.line1, cx + G.cellW / 2, cy + 146, G.cellW - 16, 13,
          it.owned ? '#7A5C42' : '#8A7E72', 'center');
      }
      if (info.line2) {
        this._drawFitText(ctx, info.line2, cx + G.cellW / 2, cy + 167, G.cellW - 16, 13,
          it.owned ? '#B0561C' : '#8A7E72', 'center');
      }
      // 持有数 / 未获得角标
      if (it.owned && it.count > 1) {
        this._text(ctx, '×' + it.count, cx + G.cellW - 12, cy + 10, 14, '#3E7D3A', 'right', 'top');
      } else if (!it.owned) {
        this._text(ctx, '未获得', cx + G.cellW - 12, cy + 10, 13, '#8A7E72', 'right', 'top');
      }
      // 特殊特效角标(高品质外观统一占位；未获得时淡显，提示该外观自带特效)
      if (it.special) {
        ctx.globalAlpha = it.owned ? 1 : 0.45;
        this._drawSpecialBadge(ctx, cx + 16, cy + 16, 24, it.special);
        ctx.globalAlpha = 1;
      }
    });
    ctx.restore();
    this._drawCatalogScrollbar(ctx, items);
    // 底部统计
    const ownedCount = items.filter((i) => i.owned).length;
    this._text(ctx, '已收集 ' + ownedCount + ' / ' + items.length, 360, L.footer.y, L.footer.fontSize, '#8A6A4E', 'center', 'middle');
    // 详情浮层
    if (this.catalogDetail) this._drawCatalogDetail(ctx, images);
  },

  // 详情浮层里的可点击行布局：外观=需求材料行；材料=用途行
  _catalogDetailRows() {
    const d = this.catalogDetail;
    if (!d) return [];
    const L = LAYOUT_CATALOG.detail;
    const rows = d.materialRows && d.materialRows.length ? d.materialRows : (d.useRows || []);
    const out = [];
    // 材料/园艺/矿物详情底部有「前往获取」按钮，列表要给按钮留位置
    const hasJumpBtn = !!d.jump && !(d.materialRows && d.materialRows.length);
    const limitY = L.y + L.h - (hasJumpBtn ? 96 : 46);
    rows.forEach((row, i) => {
      const y = L.listY + i * (L.rowH + L.rowGap);
      if (y + L.rowH > limitY) return; // 超出可显示区域就不画/不响应
      const x = L.x + 14;
      const w = L.w - 28;
      const btn = row.jump ? { x: x + w - 68, y: y + 8, w: 60, h: 32 } : null;
      out.push({ row, x, y, w, h: L.rowH, btn, isUse: !(d.materialRows && d.materialRows.length) });
    });
    return out;
  },

  // 详情浮层底部的「前往获取」按钮(材料/园艺/矿物详情用)
  _catalogDetailJumpRect() {
    const d = this.catalogDetail;
    if (!d || !d.jump) return null;
    if (d.materialRows && d.materialRows.length) return null; // 外观详情直接点材料行跳转
    const L = LAYOUT_CATALOG.detail;
    return { x: 360 - 100, y: L.y + L.h - 88, w: 200, h: 44 };
  },

  // 图鉴详情浮层：大图标 + 名称/加成/来源 + 需求材料列表(缺料提示来源，可点击跳转)
  _drawCatalogDetail(ctx, images) {
    const d = this.catalogDetail;
    const L = LAYOUT_CATALOG.detail;
    // 压暗
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    vp.fillFull(ctx);
    // 卡片
    this._roundRect(ctx, L.x, L.y, L.w, L.h, 20);
    ctx.fillStyle = 'rgba(252,244,228,0.98)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(166,112,56,0.95)';
    ctx.stroke();
    // 大图标
    const img = images && (images[d.item.icon] || (d.item.fallbackIcon ? images[d.item.fallbackIcon] : null));
    const ix = 360 - L.iconSize / 2;
    const iy = L.y + 24;
    if (img) {
      ctx.drawImage(img, ix, iy, L.iconSize, L.iconSize);
    } else {
      this._roundRect(ctx, ix, iy, L.iconSize, L.iconSize, 14);
      ctx.fillStyle = 'rgba(150,150,150,0.4)';
      ctx.fill();
      this._text(ctx, '?', 360, iy + L.iconSize / 2, 44, 'rgba(120,120,120,0.8)', 'center', 'middle');
    }
    // 名称
    this._drawFitText(ctx, d.item.name, 360, L.y + 152, L.w - 40, L.titleFS, '#5A3A1E', 'center');
    // 稀有度 + 加成
    const rar = COSMETIC_RARITY[d.item.rarity];
    const rarText = rar ? rar.name : '';
    const headLine = d.bonusText ? (rarText + ' · ' + d.bonusText) : rarText;
    if (headLine) this._drawFitText(ctx, headLine, 360, L.y + 180, L.w - 40, 16,
      rar ? rar.color : '#999', 'center');
    // 来源
    let ty = L.y + 206;
    const maxW = L.w - 36;
    if (d.sourceText) {
      this._wrapCatalogText(ctx, d.sourceText, maxW, L.fontSize, 2).forEach((ln) => {
        this._drawFitText(ctx, ln, 360, ty, maxW, 16, '#7A5C42', 'center');
        ty += 24;
      });
    }
    // 猫咪当前每只每秒产出
    if (d.catRateText) {
      this._drawFitText(ctx, d.catRateText, 360, ty, maxW, 16, '#3E7D3A', 'center');
      ty += 24;
    }
    // 合成方式/获取方式摘要
    if (d.recipeText) {
      this._wrapCatalogText(ctx, d.recipeText, maxW, 15, 2).forEach((ln) => {
        this._drawFitText(ctx, ln, 360, ty, maxW, 14, '#B0561C', 'center');
        ty += 22;
      });
    }
    // 特殊特效(占位)
    if (d.specialText) {
      this._drawFitText(ctx, d.specialText, 360, ty, maxW, 15, '#8C3FB0', 'center');
    }
    // 列表标题(需求材料 / 合成路径)
    if (d.listTitle) {
      this._text(ctx, d.listTitle, L.x + 18, L.listTitleY, 15, '#5A3A1E', 'left', 'middle');
    }
    // 材料行 / 用途行
    this._catalogDetailRows().forEach((it) => {
      const row = it.row;
      const enough = row.enough !== false;
      this._roundRect(ctx, it.x, it.y, it.w, it.h, 10);
      ctx.fillStyle = it.isUse ? 'rgba(255,250,240,0.95)' : (enough ? 'rgba(232,247,228,0.95)' : 'rgba(255,236,220,0.96)');
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = it.isUse ? 'rgba(166,112,56,0.5)' : (enough ? 'rgba(62,125,58,0.7)' : 'rgba(196,92,48,0.8)');
      ctx.stroke();
      // 小图标 / emoji
      const rimg = images && (images[row.icon] || (row.fallbackIcon ? images[row.fallbackIcon] : null));
      const ic = L.rowIcon;
      const cx = it.x + 10;
      const cy = it.y + (it.h - ic) / 2;
      if (rimg) {
        ctx.drawImage(rimg, cx, cy, ic, ic);
      } else if (row.emoji) {
        this._text(ctx, row.emoji, cx + ic / 2, it.y + it.h / 2, 24, '#8A6A4E', 'center', 'middle');
      } else {
        this._roundRect(ctx, cx, cy, ic, ic, 8);
        ctx.fillStyle = 'rgba(166,112,56,0.2)';
        ctx.fill();
      }
      // 名称
      const tx = cx + ic + 8;
      const btnX = it.btn ? it.btn.x : (it.x + it.w - 8);
      const numW = it.isUse ? 0 : 62;
      const nameMaxW = Math.max(80, btnX - tx - numW - 8);
      this._drawFitText(ctx, row.name, tx, it.y + 14, nameMaxW, 16, '#4A2C12', 'left');
      // 第二行：来源提示 / 用途说明
      let sub = '';
      if (it.isUse) {
        sub = row.note || '点击查看合成路径';
      } else if (enough) {
        sub = '已足够 · ' + (row.sourceLabel || '') + ' · ' + (row.sourceText || '');
      } else {
        sub = '不足 · ' + (row.sourceLabel || '获取') + '：' + (row.sourceText || '');
      }
      const subMaxW = Math.max(80, btnX - tx - (it.isUse ? 0 : numW) - 8);
      this._drawFitText(ctx, sub, tx, it.y + 33, subMaxW, 12,
        it.isUse ? '#8A6A4E' : (enough ? '#4E7D42' : '#B0561C'), 'left');
      // 拥有/需要
      if (!it.isUse) {
        this._text(ctx, row.have + '/' + row.need, btnX - 8, it.y + it.h / 2, 14,
          enough ? '#3E7D3A' : '#B0561C', 'right', 'middle');
      }
      // 前往/查看按钮
      if (it.btn) {
        this._roundRect(ctx, it.btn.x, it.btn.y, it.btn.w, it.btn.h, 8);
        ctx.fillStyle = it.isUse ? 'rgba(166,112,56,0.88)' : (enough ? 'rgba(62,125,58,0.9)' : 'rgba(196,92,48,0.92)');
        ctx.fill();
        this._text(ctx, it.isUse ? '查看' : '前往', it.btn.x + it.btn.w / 2, it.btn.y + it.btn.h / 2, 14, '#FFF6E0', 'center', 'middle');
      }
    });
    // 材料/园艺/矿物详情底部的「前往获取」按钮
    const jr = this._catalogDetailJumpRect();
    if (jr) {
      this._roundRect(ctx, jr.x, jr.y, jr.w, jr.h, 12);
      ctx.fillStyle = 'rgba(166,112,56,0.9)';
      ctx.fill();
      this._text(ctx, '前往获取', jr.x + jr.w / 2, jr.y + jr.h / 2, 18, '#FFF6E0', 'center', 'middle');
    }
    // 提示关闭
    const hasMatRows = !!(d.materialRows && d.materialRows.length);
    const tipText = hasMatRows ? '点击材料行可前往获取 · 点击空白处关闭' : '点击列表可查看 · 点击空白处关闭';
    this._text(ctx, tipText, 360, L.y + L.h - 26, 14, 'rgba(120,100,70,0.75)', 'center', 'middle');
  },

  // 把长文案按「 · 」拆成最多 maxLines 行；到上限后剩余内容并入最后一行
  _wrapCatalogText(ctx, text, maxW, base, maxLines) {
    const parts = String(text || '').split(' · ');
    const lines = [];
    let cur = '';
    for (let i = 0; i < parts.length; i++) {
      const cand = cur ? cur + ' · ' + parts[i] : parts[i];
      if (!cur || lines.length >= maxLines - 1 || this._fitTextFont(ctx, cand, maxW, base) === base) {
        cur = cand;
      } else {
        lines.push(cur);
        cur = parts[i];
      }
    }
    if (cur) lines.push(cur);
    return lines;
  },

  // 图鉴里点击材料行/用途行后的跳转
  _catalogJump(jump) {
    if (!jump) return false;
    const gm = this.gm;
    if (jump.kind === 'world') {
      const isFairy = jump.scene === 'fairy';
      const sys = isFairy ? gm.fairySys : gm.magicSys;
      const unlocked = gm.godMode || (sys && sys.unlocked && sys.unlocked());
      if (!unlocked) {
        this._showTip((isFairy ? '仙界' : '魔法学院') + '尚未开放，完成对应闭关后即可前往');
        return true;
      }
      this.catalogOpen = false;
      this.catalogDetail = null;
      this.catalogDrag = null;
      gm.pendingWorldTab = { scene: jump.scene, tab: jump.tab || (isFairy ? 'garden' : 'garden') };
      if (jump.craftTab) gm.pendingWorldTab.craftTab = jump.craftTab;
      if (typeof this.switchScene === 'function') this.switchScene(isFairy ? 'Fairy' : 'Magic');
      return true;
    }
    if (jump.kind === 'panel') {
      this.catalogOpen = false;
      this.catalogDetail = null;
      this.catalogDrag = null;
      if (jump.panel === 'garden') {
        this.gardenOpen = true;
      } else if (jump.panel === 'cosmetic') {
        this.cosmeticOpen = true;
        this.cosmeticTab = jump.tab || 0;
        this.cosmeticScroll = 0;
      } else if (jump.panel === 'explore') {
        this.exploreOpen = true;
      }
      return true;
    }
    if (jump.kind === 'outer') {
      this.catalogOpen = false;
      this.catalogDetail = null;
      this.catalogDrag = null;
      if (jump.open) gm.pendingOuterOpen = jump.open;
      if (typeof this.switchScene === 'function') this.switchScene('OuterSpace');
      return true;
    }
    return false;
  },

  // 材料详情里点用途行：直接切到目标外观/材料的详情，形成合成路径链路
  _catalogOpenUsageTarget(target) {
    if (!target) return false;
    if (target.type === 'cosmetic') {
      const def = COSMETIC_BY_ID[target.id];
      if (!def) return false;
      this.catalogDetail = this._catalogItemDetail(this._makeCosmeticItem(def));
      return true;
    }
    if (target.type === 'fmat' || target.type === 'mmat') {
      const idx = target.faction === 'fairy' ? FAIRY_MATS : MAGIC_MATS;
      const def = idx[target.matKind] && idx[target.matKind][target.key];
      if (!def) return false;
      this.catalogDetail = this._catalogItemDetail(this._makeMaterialItem(target.faction, target.matKind, def));
      return true;
    }
    return false;
  },

  // 图鉴面板触摸
  _handleCatalogTouch(x, y) {
    const L = LAYOUT_CATALOG;
    // 详情浮层优先：点材料行跳转/查看；点「前往获取」跳转；点空白关闭
    if (this.catalogDetail) {
      const rows = this._catalogDetailRows();
      for (let i = 0; i < rows.length; i++) {
        const it = rows[i];
        if (hitRect(x, y, { x: it.x, y: it.y, w: it.w, h: it.h })) {
          if (it.isUse) {
            this._catalogOpenUsageTarget(it.row);
          } else if (it.row.jump) {
            this._catalogJump(it.row.jump);
          }
          return;
        }
      }
      const jr = this._catalogDetailJumpRect();
      if (jr && hitRect(x, y, jr)) {
        this._catalogJump(this.catalogDetail.jump);
        return;
      }
      this.catalogDetail = null;
      return;
    }
    // 关闭按钮
    const cb = L.closeBtn;
    // 「?」→ 回看图鉴教程(不关闭面板)
    if (this._panelHelpTouch(x, y, cb, 'panel:catalog')) return;
    if (hitRect(x, y, { x: cb.x - 12, y: cb.y - 12, w: cb.w + 24, h: cb.h + 24 })) {
      this.catalogOpen = false;
      this.catalogDrag = null;
      return;
    }
    // 标签切换(切标签时内容回到顶部)
    const tabs = L.tabs;
    const tabW = (L.card.w - 60) / tabs.items.length;
    for (let i = 0; i < tabs.items.length; i++) {
      const tx = L.card.x + 30 + i * tabW;
      if (hitRect(x, y, { x: tx, y: tabs.y, w: tabW - 8, h: tabs.h })) {
        if (this.catalogTab !== i) {
          this.catalogTab = i;
          this.catalogScroll = 0;
        }
        this.catalogDrag = null;
        return;
      }
    }
    // 内容区按下即开始拖动；单击条目延后到抬手判定(避免滚动时误弹详情)
    if (hitRect(x, y, { x: L.card.x, y: L.view.y, w: L.card.w, h: L.view.h })) {
      this._clampCatalogScroll();
      this.catalogDrag = { y0: y, scroll0: this.catalogScroll, moved: false };
    }
  },
};

module.exports = mixin;
