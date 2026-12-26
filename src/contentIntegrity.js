// ============================================================
// 内容完整性校验 (contentIntegrity.js)
// ------------------------------------------------------------
// 用途：给「道具 / 外观」这一整套内容做一次自检，防止以后新加东西时
// 出现「配方写了、外观没登记」「套装写了、成员不存在」「外观有 source、
// 但没有任何产出方」这类断点。
//
// 怎么用：
//   const { checkContentIntegrity } = require('./contentIntegrity');
//   const errs = checkContentIntegrity(); // 返回中文错误说明数组，空数组 = 全部通过
//
// 校验范围：
//   1. COSMETIC_ITEMS 自身字段(唯一 id / 品质 / 分类 / 加成类型 / 特效)
//   2. 每件外观的 source 是否真有产出方(合成 / 交易 / 探索 / 灵器坊 / 魔器坊 / 附魔)
//   3. COSMETIC_SETS 与外观的 set 字段双向对得上
//   4. SYNTH_RECIPES 配方材料是否都存在
//   5. 灵器坊 / 魔器坊 / 附魔 配方：成品、胚子、材料、解锁猫型是否存在
//   6. 交易行外观池 / 探索掉落池 / 新手赠送外观是否指向真实存在的外观
//
// 注意：只读配置，不修改任何数据；后续接新外观时，这里报错就是断点清单。
// ============================================================
const {
  COSMETIC_ITEMS, COSMETIC_SETS, COSMETIC_RARITY, SPECIAL_EFFECTS, COSMETIC_SPECIAL_DEFAULT,
  BONUS_TYPES, SYNTH_RECIPES, SYNTH_CONFIG, GARDEN_CONFIG, MINE_LAYERS,
  REFINED_MATERIALS,
  TRADE_CONFIG, EXPLORE_CONFIG, AD_CONFIG,
  FAIRY_CRAFT_CONFIG, MAGIC_CRAFT_CONFIG, ENCHANT_CONFIG,
  FAIRY_GARDEN_CONFIG, FAIRY_MINE_CONFIG, MAGIC_GARDEN_CONFIG, MAGIC_MINE_CONFIG,
  FAIRY_CONFIG, MAGIC_CONFIG,
} = require('./config');

// 小工具：取某配置数组里的 key/type 集合
function _keySet(list, field) {
  const set = {};
  (list || []).forEach((x) => { if (x && x[field] !== undefined) set[x[field]] = true; });
  return set;
}

function checkContentIntegrity() {
  const errors = [];
  const push = (msg) => { errors.push(msg); };

  const itemById = {};
  COSMETIC_ITEMS.forEach((it) => {
    if (!it || !it.id) { push('外观登记：存在缺少 id 的条目'); return; }
    if (itemById[it.id]) push('外观登记：id 重复「' + it.id + '」');
    itemById[it.id] = it;
  });
  const hasItem = (id) => !!itemById[id];

  // ---------- 1. 外观自身字段 ----------
  const validCategories = { hanging: true, toy: true, both: true };
  const validSlots = { home: true, garden: true, both: true };
  const validSources = { synthesis: true, trade: true, explore: true, fairy: true, magic: true, enchant: true };
  COSMETIC_ITEMS.forEach((it) => {
    if (!it || !it.id) return;
    const tag = '外观「' + it.id + '」';
    if (!it.name) push(tag + '：缺少 name');
    if (!it.icon) push(tag + '：缺少 icon');
    if (!COSMETIC_RARITY[it.rarity]) push(tag + '：品质 rarity 非法「' + it.rarity + '」');
    if (!validCategories[it.category]) push(tag + '：分类 category 非法「' + it.category + '」');
    if (!validSlots[it.slot]) push(tag + '：槽位 slot 非法「' + it.slot + '」');
    if (!validSources[it.source]) push(tag + '：来源 source 未登记「' + it.source + '」');
    if (!it.bonus || typeof it.bonus !== 'object') {
      push(tag + '：缺少 bonus');
    } else {
      if (!BONUS_TYPES[it.bonus.type]) push(tag + '：bonus.type 未在 BONUS_TYPES 登记「' + it.bonus.type + '」');
      if (!(Number(it.bonus.value) > 0)) push(tag + '：bonus.value 必须大于 0');
      if (!it.bonus.desc) push(tag + '：缺少 bonus.desc');
    }
    if (it.bonus2) {
      if (!BONUS_TYPES[it.bonus2.type]) push(tag + '：bonus2.type 未在 BONUS_TYPES 登记「' + it.bonus2.type + '」');
      if (!(Number(it.bonus2.value) > 0)) push(tag + '：bonus2.value 必须大于 0');
      if (!it.bonus2.desc) push(tag + '：缺少 bonus2.desc');
    }
    if (it.special && !SPECIAL_EFFECTS[it.special]) push(tag + '：special 指向未登记的特效「' + it.special + '」');
    if (!it.special && COSMETIC_SPECIAL_DEFAULT[it.rarity] && !SPECIAL_EFFECTS[COSMETIC_SPECIAL_DEFAULT[it.rarity]]) {
      push(tag + '：稀有度默认特效缺失「' + COSMETIC_SPECIAL_DEFAULT[it.rarity] + '」');
    }
  });

  // ---------- 2. 各产出方清单 ----------
  const fairyOutputs = {};
  const magicOutputs = {};
  const enchantOutputs = {};
  (FAIRY_CRAFT_CONFIG.RECIPES || []).forEach((r) => { if (r && r.item) fairyOutputs[r.item] = true; });
  (MAGIC_CRAFT_CONFIG.RECIPES || []).forEach((r) => { if (r && r.item) magicOutputs[r.item] = true; });
  (FAIRY_CRAFT_CONFIG.COMMON_RECIPES || []).forEach((r) => { if (r && r.item) fairyOutputs[r.item] = true; });
  (MAGIC_CRAFT_CONFIG.COMMON_RECIPES || []).forEach((r) => { if (r && r.item) magicOutputs[r.item] = true; });
  (ENCHANT_CONFIG.RECIPES || []).forEach((r) => { if (r && r.item) enchantOutputs[r.item] = true; });

  // 交易行抽外观时排除的世界专属来源(与 TradeSystem._genCosmeticOrder 口径一致)
  const tradeLockedSources = ['fairy', 'magic', 'enchant'];
  const tradeRarities = TRADE_CONFIG.COSMETIC_RARITIES || [];

  // 每件外观的 source 必须能找到真实产出方
  COSMETIC_ITEMS.forEach((it) => {
    if (!it || !it.id) return;
    const tag = '外观「' + it.id + '」';
    if (it.source === 'synthesis') {
      if (!SYNTH_RECIPES[it.id]) push(tag + '：source=synthesis 但 SYNTH_RECIPES 里没有它的配方');
    } else if (it.source === 'trade') {
      if (tradeRarities.indexOf(it.rarity) < 0) push(tag + '：source=trade 但品质不在 TRADE_CONFIG.COSMETIC_RARITIES 里');
    } else if (it.source === 'explore') {
      if (it.rarity !== 'common' && it.rarity !== 'rare') push(tag + '：探索掉落只按 common/rare 配权，当前品质「' + it.rarity + '」');
    } else if (it.source === 'fairy') {
      if (!fairyOutputs[it.id]) push(tag + '：source=fairy 但 FAIRY_CRAFT_CONFIG.RECIPES 里没有产出它的配方');
    } else if (it.source === 'magic') {
      if (!magicOutputs[it.id]) push(tag + '：source=magic 但 MAGIC_CRAFT_CONFIG.RECIPES 里没有产出它的配方');
    } else if (it.source === 'enchant') {
      if (!enchantOutputs[it.id]) push(tag + '：source=enchant 但 ENCHANT_CONFIG.RECIPES 里没有产出它的配方');
      if (!it.enchantOf || !hasItem(it.enchantOf)) push(tag + '：附魔成品缺少合法的 enchantOf 胚子');
    }
  });

  // ---------- 3. 套装双向校验 ----------
  const setIds = {};
  const setById = {};
  COSMETIC_SETS.forEach((s) => {
    if (!s || !s.id) { push('套装登记：存在缺少 id 的套装'); return; }
    if (setIds[s.id]) push('套装登记：id 重复「' + s.id + '」');
    setIds[s.id] = true;
    setById[s.id] = s;
    if (!s.name) push('套装「' + s.id + '」：缺少 name');
    if (!Array.isArray(s.items) || s.items.length !== 4) push('套装「' + s.id + '」：必须正好 4 件成员');
    (s.items || []).forEach((id) => {
      if (!hasItem(id)) { push('套装「' + s.id + '」：成员外观不存在「' + id + '」'); return; }
      if (itemById[id].set !== s.id) push('套装「' + s.id + '」：成员「' + id + '」的 set 字段不是「' + s.id + '」');
    });
    if (!Array.isArray(s.bonuses) || !s.bonuses.length) push('套装「' + s.id + '」：缺少 bonuses');
    (s.bonuses || []).forEach((b) => {
      if (!BONUS_TYPES[b.type]) push('套装「' + s.id + '」：bonus.type 未在 BONUS_TYPES 登记「' + b.type + '」');
      if (!(b.need >= 1 && b.need <= 4)) push('套装「' + s.id + '」：bonus.need 必须在 1~4');
      if (!(Number(b.value) > 0)) push('套装「' + s.id + '」：bonus.value 必须大于 0');
    });
  });
  COSMETIC_ITEMS.forEach((it) => {
    if (!it || !it.id || !it.set) return;
    if (!setById[it.set]) { push('外观「' + it.id + '」：set 指向不存在的套装「' + it.set + '」'); return; }
    if ((setById[it.set].items || []).indexOf(it.id) < 0) {
      push('外观「' + it.id + '」：写了 set=' + it.set + ' 但不在该套装成员列表里');
    }
  });

  // ---------- 4. 主世界合成配方 SYNTH_RECIPES ----------
  const familyIds = _keySet(GARDEN_CONFIG.FAMILIES, 'id');
  const speciesList = GARDEN_CONFIG.SPECIES || [];
  const hasSpecies = (family, rank) => speciesList.some((sp) => sp.family === family && sp.rank === rank);
  const matKeys = { [SYNTH_CONFIG.CORE.id]: true };
  (SYNTH_CONFIG.ESSENCE_TIER2 || []).forEach((e) => { matKeys[e.id] = true; });
  const maxLayer = (MINE_LAYERS || []).length - 1;

  Object.keys(SYNTH_RECIPES).forEach((id) => {
    const tag = '合成配方「' + id + '」';
    const rec = SYNTH_RECIPES[id];
    if (!hasItem(id)) { push(tag + '：成品外观不存在'); return; }
    // 注：交易/探索来源的外观也能手工合成(多来源)，所以这里只要求成品存在，不限制 source
    (rec.garden || []).forEach((g) => {
      if (!familyIds[g.family]) push(tag + '：garden.family 不存在「' + g.family + '」');
      if (!hasSpecies(g.family, g.rank)) push(tag + '：garden 品种不存在「' + g.family + ' / rank ' + g.rank + '」');
      if (!(g.n > 0)) push(tag + '：garden 数量必须大于 0');
    });
    if (rec.mineral) {
      if (!(rec.mineral.layer >= 0 && rec.mineral.layer <= maxLayer)) {
        push(tag + '：mineral.layer 超出矿层范围「' + rec.mineral.layer + '」');
      }
      if (!(rec.mineral.portions > 0)) push(tag + '：mineral.portions 必须大于 0');
    }
    Object.keys(rec.mats || {}).forEach((k) => {
      if (!matKeys[k]) push(tag + '：mats 材料不存在「' + k + '」');
    });
    Object.keys(rec.cosmetics || {}).forEach((k) => {
      if (!hasItem(k)) push(tag + '：cosmetics 消耗件不存在「' + k + '」');
    });
  });
  COSMETIC_ITEMS.forEach((it) => {
    if (it && it.id && it.source === 'synthesis' && !SYNTH_RECIPES[it.id]) {
      push('外观「' + it.id + '」：source=synthesis 但没有 SYNTH_RECIPES 配方');
    }
  });

  // ---------- 5. 灵器坊 / 魔器坊 配方 ----------
  const fairyPlantKeys = _keySet(FAIRY_GARDEN_CONFIG.SPECIES, 'key');
  const fairyOreKeys = _keySet(FAIRY_MINE_CONFIG.ORES, 'key');
  const fairyCatTypes = _keySet(FAIRY_CONFIG.CATS, 'type');
  const magicPlantKeys = _keySet(MAGIC_GARDEN_CONFIG.SPECIES, 'key');
  const magicOreKeys = _keySet(MAGIC_MINE_CONFIG.ORES, 'key');
  const magicCatTypes = _keySet(MAGIC_CONFIG.CATS, 'type');

  // 主世界辅料 key 集合(中间材/器胚配方的 world 字段用)
  const mainCropKeys = _keySet(GARDEN_CONFIG.SPECIES, 'key');
  const mainMatKeys = {};
  (SYNTH_CONFIG.SPECIES_ESSENCES || []).forEach((e) => { mainMatKeys[e.id] = true; });
  (SYNTH_CONFIG.ESSENCE_TIER2 || []).forEach((e) => { mainMatKeys[e.id] = true; });
  if (SYNTH_CONFIG.CORE && SYNTH_CONFIG.CORE.id) mainMatKeys[SYNTH_CONFIG.CORE.id] = true;
  const refinedTypeSet = {};
  (REFINED_MATERIALS || []).forEach((r) => { refinedTypeSet[String(r.type)] = true; });

  function checkCraftRecipes(cfg, sourceName, plantKeys, oreKeys, catTypes, label) {
    const seen = {};
    // 炉位：基础免费 + 广告解锁 = 总炉位
    const baseJobs = cfg.BASE_JOBS || 0;
    const adJobs = cfg.AD_JOBS || 0;
    if (!(baseJobs >= 1)) push(label + '：BASE_JOBS 必须 >= 1');
    if (!(adJobs >= 1)) push(label + '：AD_JOBS 必须 >= 1（后两个炉位走广告解锁）');
    if (cfg.MAX_JOBS !== baseJobs + adJobs) {
      push(label + '：MAX_JOBS 应等于 BASE_JOBS + AD_JOBS');
    }
    const matKeys = _keySet(cfg.MATS, 'key');
    const matByKey = {};
    (cfg.MATS || []).forEach((m) => {
      if (!m || !m.key) { push(label + '：存在缺少 key 的中间材'); return; }
      if (matByKey[m.key]) push(label + '：中间材 key 重复「' + m.key + '」');
      matByKey[m.key] = m;
      if (!m.name) push(label + '中间材「' + m.key + '」：缺少 name');
      if (!m.icon) push(label + '中间材「' + m.key + '」：缺少 icon');
      if (m.line !== 'garden' && m.line !== 'mine') push(label + '中间材「' + m.key + '」：line 非法「' + m.line + '」');
      if (!(m.tier >= 1 && m.tier <= 4)) push(label + '中间材「' + m.key + '」：tier 必须在 1~4');
    });

    // 公共字段：本界材料 / 中间材 / 外观件 / 主世界辅料 / 货币 / 耗时
    function checkRecipeBody(r, tag) {
      if (!r.name) push(tag + '：缺少 name');
      if (!(r.stones >= 0)) push(tag + '：stones 必须是非负数字');
      if (!(r.seconds > 0)) push(tag + '：seconds 必须大于 0');
      Object.keys(r.plants || {}).forEach((k) => {
        if (!plantKeys[k]) push(tag + '：植物材料不存在「' + k + '」');
        if (!(r.plants[k] > 0)) push(tag + '：植物数量必须大于 0「' + k + '」');
      });
      Object.keys(r.ores || {}).forEach((k) => {
        if (!oreKeys[k]) push(tag + '：矿石材料不存在「' + k + '」');
        if (!(r.ores[k] > 0)) push(tag + '：矿石数量必须大于 0「' + k + '」');
      });
      Object.keys(r.mats || {}).forEach((k) => {
        if (!matKeys[k]) push(tag + '：中间材不存在「' + k + '」');
        if (!(r.mats[k] > 0)) push(tag + '：中间材数量必须大于 0「' + k + '」');
      });
      Object.keys(r.cosmetics || {}).forEach((k) => {
        if (!hasItem(k)) push(tag + '：外观消耗件不存在「' + k + '」');
        if (!(r.cosmetics[k] > 0)) push(tag + '：外观消耗件数量必须大于 0「' + k + '」');
      });
      const w = r.world || {};
      Object.keys(w.crops || {}).forEach((k) => {
        if (!mainCropKeys[k]) push(tag + '：主世界作物不存在「' + k + '」');
        if (!(w.crops[k] > 0)) push(tag + '：主世界作物数量必须大于 0「' + k + '」');
      });
      Object.keys(w.mats || {}).forEach((k) => {
        if (!mainMatKeys[k]) push(tag + '：主世界材料不存在「' + k + '」');
        if (!(w.mats[k] > 0)) push(tag + '：主世界材料数量必须大于 0「' + k + '」');
      });
      Object.keys(w.refined || {}).forEach((k) => {
        if (!refinedTypeSet[String(k)]) push(tag + '：精炼矿材 type 不存在「' + k + '」');
        if (!(w.refined[k] > 0)) push(tag + '：精炼矿材数量必须大于 0「' + k + '」');
      });
    }

    // 中间材配方
    (cfg.MAT_RECIPES || []).forEach((r) => {
      if (!r || !r.id) { push(label + '中间材配方：存在缺少 id 的配方'); return; }
      const tag = label + '中间材配方「' + r.id + '」';
      if (seen[r.id]) push(tag + '：配方 id 重复');
      seen[r.id] = true;
      if (!matKeys[r.id]) push(tag + '：产物未在 MATS 登记');
      if (r.kind !== 'mat') push(tag + '：kind 应为 mat');
      if (cfg.MAT_SECONDS && cfg.MAT_SECONDS[r.tier] !== r.seconds) {
        push(tag + '：seconds 与 MAT_SECONDS[' + r.tier + '] 不一致');
      }
      checkRecipeBody(r, tag);
    });

    // 器胚配方(普通品质外观)
    (cfg.COMMON_RECIPES || []).forEach((r) => {
      if (!r || !r.id) { push(label + '器胚配方：存在缺少 id 的配方'); return; }
      const tag = label + '器胚配方「' + r.id + '」';
      if (seen[r.id]) push(tag + '：配方 id 重复');
      seen[r.id] = true;
      if (!r.item || !hasItem(r.item)) {
        push(tag + '：成品外观不存在「' + r.item + '」');
      } else if (itemById[r.item].source !== sourceName) {
        push(tag + '：成品 source 应为「' + sourceName + '」，实际是「' + itemById[r.item].source + '」');
      }
      if (r.kind !== 'common') push(tag + '：kind 应为 common');
      if (cfg.COMMON_SECONDS && cfg.COMMON_SECONDS !== r.seconds) {
        push(tag + '：seconds 与 COMMON_SECONDS 不一致');
      }
      checkRecipeBody(r, tag);
    });

    // 成品配方(统一模板)
    (cfg.RECIPES || []).forEach((r) => {
      if (!r || !r.id) { push(label + '：存在缺少 id 的配方'); return; }
      const tag = label + '配方「' + r.id + '」';
      if (seen[r.id]) push(tag + '：配方 id 重复');
      seen[r.id] = true;
      if (!r.item || !hasItem(r.item)) {
        push(tag + '：成品外观不存在「' + r.item + '」');
      } else if (itemById[r.item].source !== sourceName) {
        push(tag + '：成品 source 应为「' + sourceName + '」，实际是「' + itemById[r.item].source + '」');
      }
      if (!r.icon) push(tag + '：缺少 icon');
      if (r.kind !== 'final') push(tag + '：kind 应为 final');
      if (!r.unlock || !catTypes[r.unlock.catType]) {
        push(tag + '：解锁猫型不存在「' + (r.unlock ? r.unlock.catType : '') + '」');
      }
      // 成品严禁再吃主世界直料
      if (r.base) push(tag + '：成品配方不允许再吃主世界胚子 base');
      if (r.world) push(tag + '：成品配方不允许直接吃主世界材料 world');
      // 统一模板：恰好 2 种 T4 中间材(一植一矿) + 2 件本界普通外观 B
      const fm = Object.keys(r.mats || {});
      if (fm.length !== 2 || !fm.every((k) => matByKey[k] && matByKey[k].tier === 4)) {
        push(tag + '：成品需恰好 2 种 T4 中间材');
      } else {
        const lines = fm.map((k) => matByKey[k].line).sort().join(',');
        if (lines !== 'garden,mine') push(tag + '：成品需 1 种灵植/魔药 T4 材 + 1 种灵矿/魔矿 T4 材');
      }
      const fc = Object.keys(r.cosmetics || {});
      if (fc.length !== 2 || !fc.every((k) => hasItem(k) && itemById[k].source === sourceName
        && itemById[k].rarity === 'common')) {
        push(tag + '：成品需恰好 2 件本界普通品质外观作材料');
      }
      if (cfg.FINAL_SECONDS && cfg.FINAL_SECONDS !== r.seconds) {
        push(tag + '：seconds 与 FINAL_SECONDS 不一致');
      }
      checkRecipeBody(r, tag);
    });
  }
  checkCraftRecipes(FAIRY_CRAFT_CONFIG, 'fairy', fairyPlantKeys, fairyOreKeys, fairyCatTypes, '灵器坊');
  checkCraftRecipes(MAGIC_CRAFT_CONFIG, 'magic', magicPlantKeys, magicOreKeys, magicCatTypes, '魔器坊');

  // ---------- 6. 附魔配方 ENCHANT_CONFIG ----------
  const enchantStageCount = (ENCHANT_CONFIG.STAGES || []).length;
  const enchantSeen = {};
  (ENCHANT_CONFIG.RECIPES || []).forEach((r) => {
    if (!r || !r.id) { push('附魔配方：存在缺少 id 的配方'); return; }
    const tag = '附魔配方「' + r.id + '」';
    if (enchantSeen[r.id]) push(tag + '：配方 id 重复');
    enchantSeen[r.id] = true;
    if (!r.item || !hasItem(r.item)) {
      push(tag + '：成品外观不存在「' + r.item + '」');
    } else if (itemById[r.item].source !== 'enchant') {
      push(tag + '：成品 source 应为 enchant，实际是「' + itemById[r.item].source + '」');
    }
    if (!r.base || !hasItem(r.base)) push(tag + '：胚子外观不存在「' + r.base + '」');
    if (!ENCHANT_CONFIG.FACTIONS[r.faction]) push(tag + '：阵营不存在「' + r.faction + '」');
    const catTypes = r.faction === 'magic' ? magicCatTypes : fairyCatTypes;
    if (!r.unlock || !catTypes[r.unlock.catType]) {
      push(tag + '：解锁猫型不存在「' + (r.unlock ? r.unlock.catType : '') + '」');
    }
    const plantKeys = r.faction === 'magic' ? magicPlantKeys : fairyPlantKeys;
    const oreKeys = r.faction === 'magic' ? magicOreKeys : fairyOreKeys;
    if (!Array.isArray(r.stages) || r.stages.length !== enchantStageCount) {
      push(tag + '：阶段数量应为 ' + enchantStageCount + '，实际 ' + (r.stages ? r.stages.length : 0));
    }
    (r.stages || []).forEach((st, si) => {
      Object.keys(st.mats || {}).forEach((k) => {
        if (!matKeys[k]) push(tag + ' 第' + (si + 1) + '阶段：mats 材料不存在「' + k + '」');
      });
      Object.keys(st.plants || {}).forEach((k) => {
        if (!plantKeys[k]) push(tag + ' 第' + (si + 1) + '阶段：植物材料不存在「' + k + '」');
      });
      Object.keys(st.ores || {}).forEach((k) => {
        if (!oreKeys[k]) push(tag + ' 第' + (si + 1) + '阶段：矿石材料不存在「' + k + '」');
      });
      Object.keys(st.cosmetics || {}).forEach((k) => {
        if (!hasItem(k)) push(tag + ' 第' + (si + 1) + '阶段：祭品外观不存在「' + k + '」');
      });
      if (!(st.stones >= 0)) push(tag + ' 第' + (si + 1) + '阶段：stones 必须是非负数字');
    });
  });

  // ---------- 7. 入口 / 掉落 / 赠送指向 ----------
  if (!AD_CONFIG || !hasItem(AD_CONFIG.GIFT_COSMETIC)) {
    push('新手赠送外观 AD_CONFIG.GIFT_COSMETIC 不存在「' + (AD_CONFIG && AD_CONFIG.GIFT_COSMETIC) + '」');
  }
  // 仙魔炉位广告点位：一次性点位 ID 要同时在抖音/微信广告位表里有 key
  if (AD_CONFIG) {
    ['POINT_FAIRY_SLOT', 'POINT_MAGIC_SLOT'].forEach((k) => {
      const pid = AD_CONFIG[k];
      if (!pid) { push('AD_CONFIG.' + k + ' 未配置'); return; }
      if (!AD_CONFIG.AD_UNIT_IDS || !(pid in AD_CONFIG.AD_UNIT_IDS)) {
        push('AD_CONFIG.AD_UNIT_IDS 缺少炉位广告位「' + pid + '」');
      }
      if (!AD_CONFIG.AD_UNIT_IDS_WX || !(pid in AD_CONFIG.AD_UNIT_IDS_WX)) {
        push('AD_CONFIG.AD_UNIT_IDS_WX 缺少炉位广告位「' + pid + '」');
      }
    });
  }
  if (!EXPLORE_CONFIG) push('探索配置缺失，无法确认探索外观掉落池');
  const exploreDrops = COSMETIC_ITEMS.filter((c) => c && c.source === 'explore');
  if (!exploreDrops.length) push('探索外观掉落池为空：没有任何 source=explore 的外观');
  const tradePool = COSMETIC_ITEMS.filter((c) => c && tradeRarities.indexOf(c.rarity) >= 0
    && tradeLockedSources.indexOf(c.source) < 0);
  if (!tradePool.length) push('交易行外观池为空：没有任何可挂出的主世界外观');

  return errors;
}

module.exports = { checkContentIntegrity };
