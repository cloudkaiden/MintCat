// ============================================================
// 存档系统 (SaveSystem.js)
// ------------------------------------------------------------
// 负责：保存/加载所有玩家状态到 localStorage，包含：
//   - 主游戏：分数、各猫咪持有数、教程完成状态
//   - 矿产系统：矿物值、当前/最大矿层、各层矿脉网格、累计产出
//   - 成就与签到
//   - 离线收益(见 OfflineSystem)
//   - 数据迁移：旧版 MINERS_KEY 迁移为暹罗猫(type=5) count
// ============================================================
const { CATS, MINERALS } = require('./config');
const { storage } = require('./platform');
const { MineralSystem } = require('./MineralSystem');
const { AchievementSystem } = require('./AchievementSystem');
const { ExploreSystem } = require('./ExploreSystem');
const { GardenSystem } = require('./GardenSystem');

const KEY_SCORE = 'douyin_bzm_score';
const KEY_MEOW_GOLD_LEGACY = 'douyin_bzm_meow_gold'; // 已废弃：喵金币取消，加载时清理
const KEY_CAT_COUNTS = 'douyin_bzm_cat_counts';
const KEY_TUTORIAL = 'douyin_bzm_tutorial_done';
const KEY_MINE_STATE = 'douyin_bzm_mine_state';
const KEY_TIME_SPENT = 'douyin_bzm_mine_time_spent'; // 每层停留秒数(三消时间权重)
const KEY_ACHIEVEMENTS = 'douyin_bzm_achievements';
const KEY_SIGNIN = 'douyin_bzm_signin';
const KEY_OFFLINE = 'douyin_bzm_offline_timestamp';
const KEY_EXPLORE = 'douyin_bzm_explore';
const KEY_GARDEN = 'douyin_bzm_garden';
const KEY_STORY_SEEN = 'douyin_bzm_story_seen';
// 旧版矿工存档键(迁移后不再写入)
const KEY_MINE_MINERS = 'douyin_bzm_mine_miners';

const DEFAULT_COUNTS = {};
CATS.forEach((c) => { DEFAULT_COUNTS[c.type] = 0; });

class SaveSystem {
  static load(gameManager) {
    try {
      // --- 分数 ---
      let score = parseInt(storage.getItem(KEY_SCORE) || '0', 10);
      if (!isFinite(score) || score < 0) score = 0;

      // --- 猫咪数量 ---
      const rawCounts = JSON.parse(storage.getItem(KEY_CAT_COUNTS) || 'null');
      const counts = { ...DEFAULT_COUNTS };
      if (rawCounts && typeof rawCounts === 'object') {
        CATS.forEach((c) => {
          const v = parseInt(rawCounts[c.type], 10);
          if (isFinite(v) && v >= 0) counts[c.type] = v;
        });
      }

      // --- 数据迁移：旧版矿工数 → 暹罗猫(type=5) count ---
      // 仅当暹罗猫 count 为 0 且旧矿工数存在时迁移(避免重复迁移覆盖新购买)
      if ((counts[5] === undefined || counts[5] === 0)) {
        const oldMinersRaw = storage.getItem(KEY_MINE_MINERS);
        if (oldMinersRaw) {
          try {
            const oldMinersData = JSON.parse(oldMinersRaw);
            if (oldMinersData && Array.isArray(oldMinersData.miners)) {
              const minerCount = oldMinersData.miners.length;
              if (minerCount > 0) {
                // 迁移为暹罗猫数量，同时让玩家额外获得对应产出（简化：直接加 count）
                counts[5] = Math.max(counts[5] || 0, minerCount);
                console.log(`[SaveSystem] 迁移旧矿工 ${minerCount} → 暹罗猫`);
              }
            }
          } catch (e) { /* 忽略旧格式 */ }
          // 迁移完成后删除旧键
          storage.removeItem(KEY_MINE_MINERS);
        }
      }

      // --- 教程状态 ---
      const tutorialDone = storage.getItem(KEY_TUTORIAL) === '1';

      // --- 解锁链剧情卡 seen 标记 ---
      // 键缺失时保持 null(交给 MainScene.enter 做老存档迁移预置)；键存在则为对象
      const rawStorySeen = storage.getItem(KEY_STORY_SEEN);
      if (rawStorySeen) {
        try {
          const s = JSON.parse(rawStorySeen);
          gameManager.storySeen = (s && typeof s === 'object' && !Array.isArray(s)) ? s : {};
        } catch (e) {
          gameManager.storySeen = {};
        }
      }

      // --- 旧版喵金币：已取消(断头货币)，直接清理存档键 ---
      storage.removeItem(KEY_MEOW_GOLD_LEGACY);

      // --- 注入 GM ---
      gameManager.setLoadedState(score, counts);
      gameManager.tutorialDone = tutorialDone;

      // --- 矿产系统 ---
      const mine = MineralSystem.Instance || new MineralSystem(gameManager);
      const rawMine = storage.getItem(KEY_MINE_STATE);
      let mineData = null;
      if (rawMine) {
        try { mineData = JSON.parse(rawMine); } catch (e) { /* 忽略损坏数据 */ }
      }
      // 旧档兼容：timeSpent 缺失 → 优先从独立键读取，仍缺失则默认全 0
      if (mineData && !mineData.timeSpent) {
        const rawTS = storage.getItem(KEY_TIME_SPENT);
        if (rawTS) {
          try { mineData.timeSpent = JSON.parse(rawTS); } catch (e) { /* 忽略 */ }
        }
      }
      if (mineData) mine.setLoadedState(mineData);

      // --- 成就系统 ---
      const ach = AchievementSystem.Instance || new AchievementSystem();
      const rawAch = storage.getItem(KEY_ACHIEVEMENTS);
      if (rawAch) {
        try { ach.setLoadedState(JSON.parse(rawAch)); } catch (e) { /* 忽略 */ }
      }

      // --- 探索系统 ---
      const exp = ExploreSystem.Instance || new ExploreSystem(gameManager);
      const rawExp = storage.getItem(KEY_EXPLORE);
      if (rawExp) {
        try { exp.setLoadedState(JSON.parse(rawExp)); } catch (e) { /* 忽略损坏数据 */ }
      }

      // --- 花园系统(锚定首次游戏时间，用于格子按天解锁) ---
      const gar = GardenSystem.Instance || new GardenSystem(gameManager);
      const rawGar = storage.getItem(KEY_GARDEN);
      if (rawGar) {
        try { gar.setLoadedState(JSON.parse(rawGar)); } catch (e) { /* 忽略损坏数据 */ }
      }
      gar.ensureFirstAt();
      storage.setItem(KEY_GARDEN, JSON.stringify(gar.getSaveState()));

      // 触发"解锁猫"统计(含迁移来的暹罗猫)
      CATS.forEach((c) => {
        if ((counts[c.type] || 0) > 0) ach.markCatOwned(c.type);
      });
      ach.updateOnLoad(counts);
    } catch (e) {
      console.warn('[SaveSystem] 加载失败，使用默认状态', e);
    }
  }

  static save(gameManager) {
    try {
      // --- 分数 ---
      storage.setItem(KEY_SCORE, String(Math.floor(gameManager.score)));

      // --- 猫咪数量 ---
      const counts = gameManager.getAllCounts();
      const outCounts = {};
      CATS.forEach((c) => { outCounts[c.type] = counts[c.type] || 0; });
      storage.setItem(KEY_CAT_COUNTS, JSON.stringify(outCounts));

      // --- 教程状态 ---
      storage.setItem(KEY_TUTORIAL, gameManager.tutorialDone ? '1' : '0');

      // --- 解锁链剧情卡 seen 标记(为 null 时保持键缺失，便于下次进入触发迁移) ---
      if (gameManager.storySeen) {
        storage.setItem(KEY_STORY_SEEN, JSON.stringify(gameManager.storySeen));
      }

      // --- 矿产系统 ---
      const mine = MineralSystem.Instance;
      if (mine) {
        storage.setItem(KEY_MINE_STATE, JSON.stringify(mine.getAllState()));
        storage.setItem(KEY_TIME_SPENT, JSON.stringify(mine.timeSpent || []));
      }

      // --- 成就 ---
      const ach = AchievementSystem.Instance;
      if (ach) {
        storage.setItem(KEY_ACHIEVEMENTS, JSON.stringify(ach.getAllState()));
      }

      // --- 探索状态 ---
      const exp = ExploreSystem.Instance;
      if (exp) {
        storage.setItem(KEY_EXPLORE, JSON.stringify(exp.getSaveState()));
      }

      // --- 花园状态 ---
      const gar = GardenSystem.Instance;
      if (gar) {
        gar.ensureFirstAt();
        storage.setItem(KEY_GARDEN, JSON.stringify(gar.getSaveState()));
      }

      // --- 交易市场(订单/免费刷新/广告刷新记录) ---
      if (gameManager.tradeSys) gameManager.tradeSys.save();

      // --- 外观系统状态(背包/装备/升级草) ---
      if (gameManager.cosmeticSys) {
        storage.setItem('douyin_bzm_cosmetic', JSON.stringify(gameManager.cosmeticSys.state));
      }

      // --- 研发系统状态(研究线等级) ---
      if (gameManager.researchSys) {
        storage.setItem('douyin_bzm_research', JSON.stringify(gameManager.researchSys.getSaveState()));
      }

      // --- 元婴重生状态(修为/道分支/重生次数/本轮回累计产出) ---
      if (gameManager.rebirthSys) {
        storage.setItem('douyin_bzm_rebirth', JSON.stringify(gameManager.rebirthSys.getSaveState()));
      }

      // --- 喵仙界(独立键：仙界猫 type 12–16 + 灵石，与主世界猫咪/猫草隔离) ---
      if (gameManager.fairySys) {
        storage.setItem('douyin_bzm_fairy', JSON.stringify(gameManager.fairySys.getSaveState()));
      }

      // --- 仙界五条产线(灵植/灵蕴/灵器/灵识/历练，各自独立键) ---
      if (gameManager.fairyGardenSys) gameManager.fairyGardenSys.save();
      if (gameManager.fairyMineSys) gameManager.fairyMineSys.save();
      if (gameManager.fairyCraftSys) gameManager.fairyCraftSys.save();
      if (gameManager.fairyResearchSys) gameManager.fairyResearchSys.save();
      if (gameManager.fairyExploreSys) gameManager.fairyExploreSys.save();

      // --- 魔法学院五条产线(魔药/魔矿/魔器/魔研/试炼) + 魔晶主存档 ---
      // 以前只在退出魔法场景时手动保存，主界面自动存档会漏掉；这里统一并进自动存档
      if (gameManager.magicSys) gameManager.magicSys.save();
      if (gameManager.magicGardenSys) gameManager.magicGardenSys.save();
      if (gameManager.magicMineSys) gameManager.magicMineSys.save();
      if (gameManager.magicCraftSys) gameManager.magicCraftSys.save();
      if (gameManager.magicResearchSys) gameManager.magicResearchSys.save();
      if (gameManager.magicTrialSys) gameManager.magicTrialSys.save();

      // --- 限时加成(庭院来访猫互动奖励) ---
      if (gameManager.buffSys) {
        gameManager.buffSys.save();
      }

      // --- 反派来访契约(限时增益 + 停产窗口) ---
      if (gameManager.factionContractSys) gameManager.factionContractSys.save();

      // --- 新手引导已看标记(每个系统首次开放说明) ---
      if (gameManager.guideSys) {
        gameManager.guideSys.save();
      }

      // --- 订阅偏好(召回开关；虚拟接口默认关闭) ---
      if (gameManager.subscribeSys) {
        gameManager.subscribeSys.save();
      }

      // --- 旧版矿工键不再写入(保持删除态) ---
      storage.removeItem(KEY_MINE_MINERS);

      // --- 最后活跃时间(离线结算用) ---
      const now = Date.now();
      storage.setItem(KEY_OFFLINE, String(now));
    } catch (e) {
      console.warn('[SaveSystem] 保存失败', e);
    }
  }

  static getOfflineTimestamp() {
    const v = parseInt(storage.getItem(KEY_OFFLINE), 10);
    return isFinite(v) ? v : 0;
  }

  static clear() {
    storage.removeItem(KEY_SCORE);
    storage.removeItem(KEY_MEOW_GOLD_LEGACY);
    storage.removeItem(KEY_CAT_COUNTS);
    storage.removeItem(KEY_TUTORIAL);
    storage.removeItem(KEY_MINE_STATE);
    storage.removeItem(KEY_TIME_SPENT);
    storage.removeItem(KEY_ACHIEVEMENTS);
    storage.removeItem(KEY_SIGNIN);
    storage.removeItem(KEY_OFFLINE);
    storage.removeItem(KEY_EXPLORE);
    storage.removeItem(KEY_GARDEN);
    storage.removeItem(KEY_STORY_SEEN);
    storage.removeItem(KEY_MINE_MINERS);
    storage.removeItem('douyin_bzm_research');
    storage.removeItem('douyin_bzm_rebirth');
    storage.removeItem('douyin_bzm_synth_queue');
    storage.removeItem('douyin_bzm_buffs');
    storage.removeItem('douyin_bzm_guides');
    storage.removeItem('douyin_bzm_subscribe');
    storage.removeItem('douyin_bzm_trade');
    storage.removeItem('douyin_bzm_fairy');
  }
}

module.exports = { SaveSystem };
