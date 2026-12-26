// ============================================================
// 核心逻辑单例 (GameManager.js) —— 对齐 Unity GameManager.cs
// ------------------------------------------------------------
// 职责：分数、购买猫、自动产分 tick、跨场景存活、事件通知、存档对接。
// 调参指引：猫咪单价/产出/提升幅度、点击奖励、tick 间隔
//           均在 src/config.js 的 CATS / CLICK_REWARD / TICK_INTERVAL 中调整，
//           本文件只负责"按这些数值运算"，一般无需改动。
// ============================================================
// ------------------------------------------------------------
// 翻这个文件先看五处，其余都是按配置做运算：
//   ① tick 用浮点累加，不取整——1 只猫爪 0.1/秒，取整会被吞成 0
//   ② 购猫暴击逐只掷骰，赠品不扣费；批量购买按逐只累加算价
//   ③ 累计猫草单独喂给 RebirthSystem，余额会被买猫花掉，不能拿来做天赋点
//   ④ 闭关只重置生产态，矿产/花园走 rebirthReset 保库存
//   ⑤ 开发者模式的资源一律 Math.max 覆盖，反复开关不会越刷越多
// ------------------------------------------------------------
const { CATS, CLICK_REWARD, TICK_INTERVAL, RESEARCH_CONFIG, BUY_CRIT,
  GARDEN_CONFIG, SYNTH_CONFIG, MINERALS, COSMETIC_ITEMS, ANALYTICS_CONFIG } = require('./config');
const { EventEmitter } = require('./events');
const { SaveSystem } = require('./SaveSystem');
const { Analytics } = require('./Analytics');

let _instance = null;

class GameManager {
  constructor() {
    // 单例保护（对齐 DontDestroyOnLoad + Instance 检查）
    if (_instance) return _instance;
    _instance = this;

    this.score = 0;
    this.clickReward = CLICK_REWARD;
    this.tickInterval = TICK_INTERVAL;
    this._tickTimer = 0;
    this.runEarned = 0; // 本轮回累计产出(重生闭关时据此凝聚修为；由 RebirthSystem 持久化)
    this._firstOutputTracked = false; // 首分钟漏斗：首次产出只上报一次
    this._firstOfflineTracked = false; // 首分钟漏斗：首次离线领取只上报一次
    this.tutorialDone = false; // 教程是否已完成(存档持久化；reset 后重置为 false 重新教程)
    this.godMode = false;      // 开发者模式(仅内存，不写存档)：解锁全部功能 + 外观自由合成，供测试使用
    // 解锁链剧情卡"已看过"标记(存档持久化)。null = 老存档无此键 → 首次进入做迁移预置
    this.storySeen = null;

    // type -> 配置；type -> 持有数量
    this._catDataMap = Object.create(null);
    this._catCounts = Object.create(null);

    this.events = new EventEmitter();

    this._initializeCatData(); // 对齐 Awake.InitializeCatData
    SaveSystem.load(this);     // 对齐 Awake.SaveSystem.Load

    // 外观系统和合成系统(跨场景单例，存档在 SaveSystem.load 之后加载)
    const { CosmeticSystem } = require('./CosmeticSystem');
    const { SynthesisSystem } = require('./SynthesisSystem');
    this.cosmeticSys = CosmeticSystem.Instance || new CosmeticSystem(this);
    this.synthSys = SynthesisSystem.Instance || new SynthesisSystem(this);
    this.cosmeticSys.gm = this;
    this.synthSys.cosmeticSys = this.cosmeticSys;
    this.cosmeticSys.load();

    // 限时加成系统(庭院来访猫互动奖励；存档键 douyin_bzm_buffs)
    const { BuffSystem } = require('./BuffSystem');
    this.buffSys = new BuffSystem(this);

    // 新手引导(每个系统首次开放/打开时的一次性说明；存档键 douyin_bzm_guides)
    const { GuideSystem } = require('./GuideSystem');
    this.guideSys = new GuideSystem(this);

    // 广告系统(纯 IAA 变现)：激励视频发奖与一次性领取标记
    const { AdSystem } = require('./AdSystem');
    this.adSys = AdSystem.Instance || new AdSystem(this);
    this.adSys.gm = this;

    // 交易市场(物物交换订单；时间货币，无中间货币。存档键 douyin_bzm_trade)
    const { TradeSystem } = require('./TradeSystem');
    this.tradeSys = TradeSystem.Instance || new TradeSystem(this);
    this.tradeSys.gm = this;
    this.tradeSys.load();

    // 订阅消息(召回)：默认关闭，模板 ID 就绪后只改 config
    const { SubscribeSystem } = require('./SubscribeSystem');
    this.subscribeSys = SubscribeSystem.Instance ? SubscribeSystem.Instance : new SubscribeSystem(this);
    this.subscribeSys.gm = this;

    // 研发系统(奶牛博士 type=9 解锁；自持久化，构造时自动 load)
    const { ResearchSystem } = require('./ResearchSystem');
    this.researchSys = ResearchSystem.Instance || new ResearchSystem(this);
    this.researchSys.gm = this;

    // 成就系统(存档已由 SaveSystem.load 读取；此处补齐 gm 引用并接线)
    const { AchievementSystem } = require('./AchievementSystem');
    this.achievementSys = AchievementSystem.Instance || new AchievementSystem(this);
    this.achievementSys.gm = this;
    // 猫咪数量变化 → 刷新"解锁猫种类"统计
    this.events.on('catPurchased', () => {
      if (this.achievementSys) this.achievementSys.recordCatUnlock();
    });

    // 每日签到系统(本地日期连续签到；存档键 douyin_bzm_signin)
    const { DailyRewardSystem } = require('./DailyRewardSystem');
    this.dailyRewardSys = DailyRewardSystem.Instance || new DailyRewardSystem(this);
    this.dailyRewardSys.gm = this;
    this.dailyRewardSys.load();
    this.dailyRewardSys.checkDaily();

    // 铃铛币(万能稀有货币)：签到 / 看广告获得，先用于提前开田；自持久化
    // 存档键 douyin_bzm_adcoin，老档缺字段自动兜底(见 AdCoinSystem._defaults)
    const { AdCoinSystem } = require('./AdCoinSystem');
    this.adCoinSys = AdCoinSystem.Instance || new AdCoinSystem(this);
    this.adCoinSys.gm = this;

    // 喵星球乐园(小游戏大厅；自持久化，存档键 douyin_bzm_park)
    const { ParkSystem } = require('./ParkSystem');
    this.parkSys = ParkSystem.Instance || new ParkSystem(this);
    this.parkSys.gm = this;
    this.parkSys.load();

    // 离线收益系统：用上次在线时间戳 × 当前每秒产出结算(上限 OFFLINE_CONFIG.MAX_HOURS)
    const { MineralSystem } = require('./MineralSystem');
    const { OfflineSystem } = require('./OfflineSystem');
    this.offlineSys = OfflineSystem.Instance || new OfflineSystem(this, MineralSystem.Instance);
    this.offlineSys.gm = this;
    this.offlineSys.load();
    this.offlineSys.calculateOfflineReward();

    // 元婴重生系统(闭关凝聚修为 + 永久道分支加成)
    const { RebirthSystem } = require('./RebirthSystem');
    this.rebirthSys = RebirthSystem.Instance || new RebirthSystem(this);
    this.rebirthSys.gm = this;
    this.rebirthSys.load();
    this.rebirthSys._syncToGm();

    // 喵仙界(第一个转生世界)：独立存档 + 独立猫咪(type 12–16)，与主世界数据隔离。
    // 入口门禁由 rebirthSys.worldUnlocked('fairy') 判定(首次闭关转生后开放)。
    const { FairySystem } = require('./FairySystem');
    this.fairySys = FairySystem.Instance || new FairySystem(this);
    this.fairySys.gm = this;

    // 仙界产线：灵植(花园) / 灵蕴(矿脉) / 灵器坊(合成) / 灵识(研发) / 历练
    // 各自独立存档；灵石消耗统一走 fairySys.spendStones，加成统一走 gm.getTotalBonus
    const { FairyGardenSystem } = require('./FairyGardenSystem');
    const { FairyMineSystem } = require('./FairyMineSystem');
    const { FairyCraftSystem } = require('./FairyCraftSystem');
    const { FairyResearchSystem } = require('./FairyResearchSystem');
    const { FairyExploreSystem } = require('./FairyExploreSystem');
    this.fairyGardenSys = FairyGardenSystem.Instance || new FairyGardenSystem(this);
    this.fairyMineSys = FairyMineSystem.Instance || new FairyMineSystem(this);
    this.fairyCraftSys = FairyCraftSystem.Instance || new FairyCraftSystem(this);
    this.fairyResearchSys = FairyResearchSystem.Instance || new FairyResearchSystem(this);
    this.fairyExploreSys = FairyExploreSystem.Instance || new FairyExploreSystem(this);
    this.fairyGardenSys.gm = this;
    this.fairyMineSys.gm = this;
    this.fairyCraftSys.gm = this;
    this.fairyResearchSys.gm = this;
    this.fairyExploreSys.gm = this;

    // 魔法学院(第二个转生世界)：魔晶货币 + 魔法猫(type 17–21) + 魔晶研习(机制类加成)
    // 门禁由 rebirthSys.worldUnlocked('magic') 判定；与仙界互斥(EXCLUSIVE)
    const { MagicSystem } = require('./MagicSystem');
    const { MagicResearchSystem } = require('./MagicResearchSystem');
    this.magicSys = MagicSystem.Instance || new MagicSystem(this);
    this.magicSys.gm = this;
    this.magicResearchSys = MagicResearchSystem.Instance || new MagicResearchSystem(this);
    this.magicResearchSys.gm = this;

    // 魔法学院五条产线：魔药(花园) / 魔矿(矿脉) / 魔器坊(合成) / 魔研(研发) / 试炼(历练)
    // 各自独立存档；魔晶消耗统一走 magicSys.spendMana，加成统一走 gm.getTotalBonus
    const { MagicGardenSystem } = require('./MagicGardenSystem');
    const { MagicMineSystem } = require('./MagicMineSystem');
    const { MagicCraftSystem } = require('./MagicCraftSystem');
    const { MagicExploreSystem } = require('./MagicExploreSystem');
    this.magicGardenSys = MagicGardenSystem.Instance || new MagicGardenSystem(this);
    this.magicMineSys = MagicMineSystem.Instance || new MagicMineSystem(this);
    this.magicCraftSys = MagicCraftSystem.Instance || new MagicCraftSystem(this);
    this.magicTrialSys = MagicExploreSystem.Instance || new MagicExploreSystem(this);
    this.magicGardenSys.gm = this;
    this.magicMineSys.gm = this;
    this.magicCraftSys.gm = this;
    this.magicTrialSys.gm = this;

    // 反派喵与邪道道具系统(占位：拥有/净修正已实现，刷新与商敌玩法待开发)
    const { VillainSystem } = require('./VillainSystem');
    this.villainSys = VillainSystem.Instance || new VillainSystem(this);
    this.villainSys.gm = this;

    // 仙魔附魔(把主世界传说外观仙化/魔化)：三阶段长线炉次 + 成品带第二属性
    const { EnchantSystem } = require('./EnchantSystem');
    this.enchantSys = EnchantSystem.Instance || new EnchantSystem(this);
    this.enchantSys.gm = this;

    // 新势力访问(仙界/魔法来客 + 反派喵)：功能预设，视觉与入口待设计
    const { FactionVisitSystem } = require('./FactionVisitSystem');
    this.factionVisitSys = FactionVisitSystem.Instance || new FactionVisitSystem(this);
    this.factionVisitSys.gm = this;

    // 反派来访契约：限时提高本界主资源、同时停掉本界次级资源
    const { FactionContractSystem } = require('./FactionContractSystem');
    this.factionContractSys = FactionContractSystem.Instance || new FactionContractSystem(this);
    this.factionContractSys.gm = this;

    // 埋点：所有系统初始化完成后建立会话(元数据持久化，事件先入本地环形缓冲)
    this.analytics = Analytics.Instance || new Analytics(this);
    // 上报通道(D1)：域名备案/白名单就绪(ANALYTICS_CONFIG.ENABLED=true)后才注入
    if (ANALYTICS_CONFIG.ENABLED) {
      const { createSender } = require('./AnalyticsSender');
      const sender = createSender();
      if (sender) this.analytics.setSender(sender);
    }
    this.analytics.track('session_start', {
      installDay: this.analytics.installDay,
      tutorialDone: this.tutorialDone,
      score: Math.floor(this.score),
    });
  }

  // 统一加成入口：外观 + 研发 + 道法 + 邪道道具 + 限时加成(百分比同口径，直接相加)
  // 各玩法系统只读本方法，不再各自区分加成来源
  // 七路百分比我只做相加，不做相乘：相乘会把"外观 20% + 研发 30%"叠成 1.2×1.3，
  // 系统越多雪球越大，后期数值根本压不住。相加口径所有系统统一，后面加新来源也只多一项。
  getTotalBonus(type) {
    const fromCosmetic = this.cosmeticSys ? this.cosmeticSys.getBonus(type) : 0;
    const fromResearch = this.researchSys ? this.researchSys.getBonus(type) : 0;
    const fromRebirth = this.rebirthSys ? this.rebirthSys.getBonus(type) : 0;
    const fromVillain = this.villainSys ? this.villainSys.getModifier(type) : 0;
    const fromBuff = this.buffSys ? this.buffSys.getBonus(type) : 0;
    const fromFairy = this.fairyResearchSys ? this.fairyResearchSys.getBonus(type) : 0;
    const fromMagic = this.magicResearchSys ? this.magicResearchSys.getBonus(type) : 0;
    return fromCosmetic + fromResearch + fromRebirth + fromVillain + fromBuff + fromFairy + fromMagic;
  }

  static get Instance() { return _instance; }
  static reset() { _instance = null; }

  // 初始化猫配置与计数（对齐 InitializeCatData）
  _initializeCatData() {
    CATS.forEach((c) => {
      this._catDataMap[c.type] = c;
      this._catCounts[c.type] = 0;
    });
  }

  // 启动时触发初始事件通知 UI 刷新（对齐 Start）
  emitInitial() {
    this.events.emit('scoreChanged', this.score);
    CATS.forEach((c) => {
      const count = this._catCounts[c.type] || 0;
      this.events.emit('catPurchased', c.type, count, this._getCost(c.type));
    });
  }

  // 每帧更新（对齐 Update：tick 自动产分）
  update(dt) {
    // 仙界灵石按真实时间结算(与主世界 tick 解耦；没有仙界猫时恒为 0)
    if (this.fairySys) this.fairySys.update(dt);
    // 魔法学院魔晶(同样与主世界 tick 解耦；没有魔法猫时恒为 0)
    if (this.magicSys) this.magicSys.update(dt);
    // 仙界灵力经济：灵植生长(每秒扣灵石) / 灵蕴持续开采(每秒扣灵石) / 灵器炉次
    if (this.fairyGardenSys) this.fairyGardenSys.update(dt);
    if (this.fairyMineSys) this.fairyMineSys.update(dt);
    if (this.fairyCraftSys) this.fairyCraftSys.update(dt);
    // 魔法学院五条产线：魔药生长 / 魔矿开采 / 魔器炉次 / 试炼(即时结算，无需逐帧)
    if (this.magicGardenSys) this.magicGardenSys.update(dt);
    if (this.magicMineSys) this.magicMineSys.update(dt);
    if (this.magicCraftSys) this.magicCraftSys.update(dt);
    // 仙魔附魔炉次：三阶段推进(离线也在炼，材料不足则停在待补料)
    if (this.enchantSys) this.enchantSys.update(dt);
    this._tickTimer += dt;
    if (this._tickTimer < this.tickInterval) return;
    this._tickTimer -= this.tickInterval;

    // 自动产分：用浮点累加，避免 Math.round 把低产出(如1只猫爪 1×0.1=0.1)吞为 0。
    // score 内部为浮点；显示用 Math.round，购买比较用 >=，均自然兼容。
    // 加成已并入 getEffectiveIncomePerSecond(猫草加成 + 轮回倍率)，这里不再重复计算。
    const increment = this.getEffectiveIncomePerSecond() * this.tickInterval;
    if (increment > 0) this._addScore(increment);
    // 成就：分数里程碑(取历史最高分)
    if (this.achievementSys) this.achievementSys.recordScore(this.score);
    // 奶牛博士到来判定：累计猫草达标后自动获得(每周目重置后需重新攒够)
    this.checkDrCowArrival();
  }

  // 奶牛博士(type=9)到来：累计猫草 score 达到 ARRIVE_SCORE 且尚未拥有 → 免费赠予。
  // 他是非生产、不可购买的纯研发单位，只能通过此判定获得。返回本次是否新到来。
  checkDrCowArrival() {
    const type = RESEARCH_CONFIG.UNLOCK_TYPE;
    if (!this._catDataMap[type]) return false;
    if ((this._catCounts[type] || 0) > 0) return false;
    if (this.score < RESEARCH_CONFIG.ARRIVE_SCORE) return false;
    this.grantCat(type, 1);
    this.events.emit('drCowArrived', type);
    return true;
  }

  // 点击主猫（对齐 RegisterClick）
  // 固定基础点击值 CLICK_REWARD(1 点)，只受"点击值 +%"类加成(研发/外观/道法)影响，
  // 不随自动产分 CPS 浮动：想要点击收益变高，必须主动去升级"点击技法"等加成。
  registerClick() {
    // 全局加成：外观 + 研发(点击值 +%)
    const clickBonus = this.getTotalBonus('clickValue');
    const reward = this.clickReward * (1 + clickBonus / 100);
    this._addScore(reward);
    this.events.emit('scoreClicked', reward);
    // 埋点：累计点击次数与单次点击收益
    if (this.analytics) {
      this.analytics.track('click', { reward });
      // 首分钟漏斗 D2：首次产出(点击后分数从 0 变为正)
      if (!this._firstOutputTracked) {
        this._firstOutputTracked = true;
        this.analytics.track('first_output', { source: 'click', score: Math.floor(this.score) });
      }
    }
    // 成就：累计点击次数
    if (this.achievementSys) this.achievementSys.recordClick();
  }

  // 尝试购买猫（对齐 TryPurchaseCat；支持批量购买与购猫暴击）
  //   qty : 本次想买的只数(默认 1，对应 UI 的 1/10/100 切换)；
  //         猫草不够时自动降级为"买得起的最多只数"，连 1 只都买不起才返回 false
  //   rand: 可注入随机函数(测试用)，默认 Math.random
  // 返回 false，或本次购买结果 { bought, gained, cost, critCount, crit }
  //   bought   = 实际花钱买到的只数
  //   critCount= 按先后次序逐只判定中暴击的只数
  //   gained   = 含暴击赠品后的到手只数
  // 批量暴击逐只掷骰，不能只掷一次：只掷一次的话买 100 只要么全暴要么全不暴，
  // 体感像概率坏了；逐只判定后期望稳定，10 连中 3 只才符合"20% 暴击"的直觉。
  tryPurchaseCat(type, qty, rand) {
    const data = this._catDataMap[type];
    if (!data) return false;
    if (data.noBuy) return false; // 非购买单位(奶牛博士 type=9)：仅通过到来自动获得

    const plan = this.getBulkPurchasePlan(type, qty === undefined ? 1 : qty);
    if (plan.n <= 0) return false;

    this.score -= plan.cost;
    // 购猫暴击：逐只按先后次序独立掷骰，累加暴击赠品(赠品不额外扣猫草)
    let critCount = 0;
    for (let i = 0; i < plan.n; i++) {
      if (this.rollBuyCrit(rand).crit) critCount++;
    }
    const gained = plan.n + critCount * (BUY_CRIT.CRIT_MULT - 1);
    const newCount = (this._catCounts[type] || 0) + gained;
    this._catCounts[type] = newCount;

    this.events.emit('scoreChanged', this.score);
    this.events.emit('catPurchased', type, newCount, this._getCost(type));
    if (this.analytics) {
      this.analytics.track('cat_buy', {
        type, qty: plan.n, gained, cost: plan.cost, crit: critCount,
      });
    }
    return { bought: plan.n, gained, cost: plan.cost, critCount, crit: critCount > 0 };
  }

  // 批量购买预算：最多买 qty 只，按"逐只累加成本"计算(单价随持有数上涨)。
  // 返回 { n: 实际买得起的只数, cost: 合计花费 }；n=0 表示连 1 只都买不起。
  // 这里逐只 while 累加，没套等比求和公式：单价是 round(base×growth^(owned+n))，
  // 每只先取整再累加，用公式一次算总价会和"一只只点"的账单差几个点，测试对不上。
  getBulkPurchasePlan(type, qty) {
    const data = this._catDataMap[type];
    if (!data) return { n: 0, cost: 0 };
    let maxQty = Math.floor(qty);
    if (!isFinite(maxQty) || maxQty < 1) maxQty = 1;
    const owned = this.getCatCount(type);
    let n = 0, cost = 0;
    while (n < maxQty) {
      const unit = Math.round(data.baseCost * Math.pow(data.growth, owned + n));
      if (this.score < cost + unit) break;
      cost += unit;
      n++;
    }
    return { n, cost };
  }

  // 购猫暴击判定(单只)：与普通游戏的"暴击伤害"同理，纯概率随机，不做任何档位保底。
  // 暴击概率 = 各来源 buyCrit 之和(百分点，见 BONUS_TYPES)；
  // 概率 0 → 永不暴击(解锁「魔法界天赋」之前恒为 0)。
  rollBuyCrit(rand) {
    const r = rand === undefined ? Math.random : rand;
    const chance = Math.max(0, this.getTotalBonus('buyCrit'));
    if (chance <= 0) return { crit: false, chance: 0 };
    return { crit: r() * 100 < chance, chance };
  }

  // 直接发放猫咪(不扣分)：用于广告奖励等系统赠予。
  // 与 tryPurchaseCat 一致地 emit catPurchased，让成就/解锁门禁同步刷新。
  grantCat(type, count, source) {
    const data = this._catDataMap[type];
    if (!data) return false;
    count = count || 1;
    const newCount = (this._catCounts[type] || 0) + count;
    this._catCounts[type] = newCount;
    this.events.emit('catPurchased', type, newCount, this._getCost(type));
    if (this.analytics) {
      this.analytics.track('cat_grant', { type, count, source: source || 'system' });
    }
    this.save();
    return true;
  }

  getCatCount(type) { return this._catCounts[type] || 0; }

  // 标记某条剧情卡已看过(永久，不再弹)；key 形如 'chain:garden' / 'bag:synth'
  markStorySeen(key) {
    if (!this.storySeen) this.storySeen = {};
    if (this.storySeen[key]) return;
    this.storySeen[key] = true;
    this.save();
  }

  // 当前购买成本（对齐 GetCost）
  // 这句是早先口径，现在只剩猫爪还是 1.15；其余猫在 P0 第二轮统一到 1.20
  // （1.15 的 1 小时累计偏高；1.22/1.25 会把 5 分钟和首日压得过狠，10 亿到达时间也明显后移；1.20 取中）。
  // 所有猫统一 growth=1.15（Cookie Clicker 经典值）：指数曲线更平缓，
  // 后期靠研究所里购买的里程碑翻倍把产量拉起来，而不是单纯被成本劝退
  _getCost(type) {
    const data = this._catDataMap[type];
    if (!data) return Infinity;
    const count = this.getCatCount(type);
    return Math.round(data.baseCost * Math.pow(data.growth, count));
  }
  // 对外暴露的成本（供 UI 读取）
  getCost(type) { return this._getCost(type); }

  // 购猫前置门槛：主世界已撤（真正该卡的是外观，不是猫咪）。
  // buyReq 字段保留在 CATS 里，供双世界版本启用；主世界一律视为已解锁。
  isBuyUnlocked(type) { // eslint-disable-line no-unused-vars
    return true;
  }

  // 主世界不再展示前置提示；方法保留给双世界 UI 复用(届时按该世界规则返回文案)
  getBuyLockText(type) { // eslint-disable-line no-unused-vars
    return '';
  }

  getCatData(type) { return this._catDataMap[type] || null; }

  // 每秒总产出（对齐 GetIncomePerSecond）
  // 里程碑翻倍不再按持有数自动生效，而是玩家在研究所花猫草购买(每档 ×2，可叠加)。
  // 单只猫产量向上取整后再按持有数汇总。
  getIncomePerSecond() {
    let total = 0;
    CATS.forEach((c) => { total += this.getCatIncome(c.type); });
    return total;
  }

  // 加成后的实际每秒猫草：基础产出 × (1 + scoreRate/100) × 轮回倍率。
  // 离线领取也走这里(与加成后总产出挂钩)，不再额外乘一次轮回倍率。
  getEffectiveIncomePerSecond() {
    const base = this.getIncomePerSecond();
    const scoreBonus = this.getTotalBonus('scoreRate');
    const prestige = this.rebirthSys ? this.rebirthSys.getPrestigeMult() : 1;
    return base * (1 + scoreBonus / 100) * prestige;
  }

  // 单种猫的每秒产量（含研究所已购里程碑翻倍；向上取整）
  // countArg 可传入假设持有数（图鉴预估"再买一只"的产出），省略则用当前数量
  getCatIncome(type, countArg) {
    const c = this._catDataMap[type];
    const cnt = countArg === undefined ? (this._catCounts[type] || 0) : countArg;
    if (!c || cnt <= 0 || !(c.baseScore > 0)) return 0;
    return Math.ceil(c.baseScore * this.getCatMultiplier(type) * cnt);
  }

  // 某只猫当前已购里程碑带来的产出倍率（1 / 2 / 4 / 8 ...），由研究所等级决定
  getCatMultiplier(type) {
    return (this.researchSys && this.researchSys.getCatMultiplier)
      ? this.researchSys.getCatMultiplier(type) : 1;
  }

  // 累计猫草必须单独记：score 会被买猫扣掉，天赋点看的是"这辈子一共产出多少"。
  // 拿余额去发点会越买猫点数越少，所以这里同时喂 rebirthSys.addCatgrass。
  _addScore(amount) {
    this.score += amount;
    if (amount > 0) {
      this.runEarned += amount; // 本轮回累计产出(只增不减；购买/重生不影响)
      // 主世界累计猫草(跨周目不清零)：天赋点按它发放，转生时不重置
      if (this.rebirthSys && typeof this.rebirthSys.addCatgrass === 'function') {
        this.rebirthSys.addCatgrass(amount);
      }
    }
    this.events.emit('scoreChanged', this.score);
  }

  // --- 存档支持（对齐 GetAllCounts / SetLoadedState）---
  getAllCounts() { return this._catCounts; }

  setLoadedState(score, counts) {
    this.score = score;
    Object.keys(counts).forEach((k) => { this._catCounts[k] = counts[k]; });
  }

  // 暂停/退出时保存（对齐 OnApplicationPause/Quit）
  save() { SaveSystem.save(this); }

  // === 开发者模式(仅调试用) ===
  // 开启时给足资源并解锁全部门禁(所有门禁均以 getCatCount(type) > 0 判定)：
  //   · 分数拉满 → 任意猫咪可购买
  //   · 所有猫咪至少 10 只 → 火箭/矿洞/交易中心/乐园/探索/花园全部解锁
  //   · 矿产值与合成材料给足 → 交易订单与合成材料可见
  // 外观"自由合成"由 SynthesisSystem 在 godMode 下跳过材料校验与消耗实现。
  // 全部用 Math.max 覆盖：早期写成 +=，来回开关两次材料就翻倍，测试存档被刷脏过，
  // 后来统一成"只抬不叠"。
  setGodMode(on) {
    this.godMode = !!on;
    if (!this.godMode) return;
    if (this.score < 1e12) this.score = 1e12;
    // 累计猫草给足 → 闭关可攒到天赋点(否则会卡在"本周目还没攒够新的点数")
    if (this.rebirthSys) {
      this.rebirthSys.state.totalCatgrass = Math.max(this.rebirthSys.state.totalCatgrass || 0, 1e14);
    }
    CATS.forEach((c) => { if ((this._catCounts[c.type] || 0) < 10) this._catCounts[c.type] = 10; });
    this.tutorialDone = true;
    const { MineralSystem } = require('./MineralSystem');
    if (MineralSystem.Instance) {
      // 16 种原矿 + 16 种精炼矿材各给 1e9，并解锁离心提炼机便于验证
      MINERALS.forEach((m) => {
        MineralSystem.Instance._stock[m.type] = Math.max(MineralSystem.Instance._stock[m.type] || 0, 1e9);
        MineralSystem.Instance._refined[m.type] = Math.max(MineralSystem.Instance._refined[m.type] || 0, 1e9);
      });
      MineralSystem.Instance.refinery.unlocked = true;
    }
    // 合成材料给足(覆盖所有配方材料，便于直接验证任意外观合成)：
    //   · 16 品种作物(花园真实库存 + 外观材料镜像)
    //   · 4 族精华 + 4 个月华精华 + 星辉核心
    //   用 Math.max 覆盖而不是累加：反复开关调试不会把材料越刷越多
    if (this.cosmeticSys) {
      const mats = this.cosmeticSys.state.materials;
      const grant = (key, n) => { mats[key] = Math.max(mats[key] || 0, n); };
      GARDEN_CONFIG.SPECIES.forEach((s) => grant(s.key, 999));
      SYNTH_CONFIG.SPECIES_ESSENCES.forEach((e) => grant(e.id, 99));
      SYNTH_CONFIG.ESSENCE_TIER2.forEach((e) => grant(e.id, 99));
      grant(SYNTH_CONFIG.CORE.id, 99);
      // 每种外观道具保底 3 件入背包：便于在背包里逐个测试放置/移除/加成
      COSMETIC_ITEMS.forEach((c) => {
        const have = this.cosmeticSys.getCount(c.id);
        if (have < 3) this.cosmeticSys.addCosmetic(c.id, 3 - have);
      });
    }
    // 花园作物库存同样给足：逐品种配方判定读的是 GardenSystem.getCropCount / 材料库同名键
    const { GardenSystem } = require('./GardenSystem');
    const gs = GardenSystem.Instance || new GardenSystem(this);
    GARDEN_CONFIG.SPECIES.forEach((s) => {
      gs.state.crops[s.key] = Math.max(gs.state.crops[s.key] || 0, 999);
    });
    const seedGrant = {};
    GARDEN_CONFIG.SPECIES.forEach((s) => { seedGrant[s.key] = 20; });
    gs.addSeed(seedGrant);
    // 仙界产线：灵石管够 + 灵植产物/灵蕴矿石给足 + 灵脉全开/镐子满级
    // (Math.max 口径，反复开关调试不会越刷越多)
    const { FAIRY_GARDEN_CONFIG, FAIRY_MINE_CONFIG } = require('./config');
    if (this.fairySys) {
      this.fairySys.stones = Math.max(this.fairySys.stones || 0, 1e6);
    }
    if (this.fairyGardenSys) {
      FAIRY_GARDEN_CONFIG.SPECIES.forEach((s) => {
        this.fairyGardenSys.state.stock[s.key] = Math.max(this.fairyGardenSys.plantCount(s.key), 99);
      });
    }
    if (this.fairyMineSys) {
      FAIRY_MINE_CONFIG.VEINS.forEach((v) => {
        this.fairyMineSys.state.veins[v.id] = true;
        this.fairyMineSys.state.ores[v.ore] = Math.max(this.fairyMineSys.oreCount(v.ore), 999);
      });
      this.fairyMineSys.state.pickTier = FAIRY_MINE_CONFIG.PICK_TIERS.length;
    }
    // 魔法学院产线：魔晶管够 + 魔药产物/魔矿矿石给足 + 矿脉全开/镐子满级(同仙界口径)
    const { MAGIC_GARDEN_CONFIG, MAGIC_MINE_CONFIG } = require('./config');
    if (this.magicSys) this.magicSys.addMana(1e6);
    if (this.magicGardenSys) {
      MAGIC_GARDEN_CONFIG.SPECIES.forEach((s) => {
        this.magicGardenSys.state.stock[s.key] = Math.max(this.magicGardenSys.plantCount(s.key), 99);
      });
    }
    if (this.magicMineSys) {
      MAGIC_MINE_CONFIG.VEINS.forEach((v) => {
        this.magicMineSys.state.veins[v.id] = true;
        this.magicMineSys.state.ores[v.ore] = Math.max(this.magicMineSys.oreCount(v.ore), 999);
      });
      this.magicMineSys.state.pickTier = MAGIC_MINE_CONFIG.PICK_TIERS.length;
    }
    this.events.emit('scoreChanged', this.score);
    CATS.forEach((c) => this.events.emit('catPurchased', c.type, this._catCounts[c.type], this._getCost(c.type)));
    this.save();
  }

  // 闭关重生(家里关门装修)：选择性重启
  //   · 重置：猫草、主世界猫咪数量、矿层进度/花园田块/探索进度、研发等级、
  //           离线待领取、交易订单、仙界猫与灵石
  //   · 保留：背包材料(矿石原矿/精炼矿材/种子/作物/合成材料)、外观背包与装备、
  //           成就、签到连续、剧情记忆、广告领取记录、修为/道分支/天赋
  // 边界最容易错：矿产/花园必须走 rebirthReset，用 fullReset 会把玩家攒的矿石和种子一起清空，
  // 这个坑踩过一次，之后所有"转生保留材料"的系统都单独留了 rebirthReset。
  doRebirthReset() {
    this.score = 0;
    this._tickTimer = 0;
    this.runEarned = 0;
    CATS.forEach((c) => { this._catCounts[c.type] = 0; });
    // 矿产/花园走「rebirthReset」：清进度、保材料（旧 fullReset 会连库存一起清空）
    const { MineralSystem } = require('./MineralSystem');
    if (MineralSystem.Instance) {
      if (MineralSystem.Instance.rebirthReset) MineralSystem.Instance.rebirthReset();
      else MineralSystem.Instance.fullReset();
    }
    const { ExploreSystem } = require('./ExploreSystem');
    if (ExploreSystem.Instance) ExploreSystem.Instance.fullReset();
    const { GardenSystem } = require('./GardenSystem');
    if (GardenSystem.Instance) {
      if (GardenSystem.Instance.rebirthReset) GardenSystem.Instance.rebirthReset();
      else GardenSystem.Instance.fullReset();
    }
    if (this.researchSys) this.researchSys.fullReset();
    if (this.offlineSys) this.offlineSys.reset();
    if (this.buffSys) this.buffSys.fullReset();
    if (this.tradeSys) this.tradeSys.fullReset();
    // 仙界：本周目猫咪与灵石归零，天赋/材料按转生规则继承
    if (this.fairySys) this.fairySys.onRebirth();
    // 仙界产线：灵田当茬清空；灵蕴矿石/镐子/灵脉/灵器成品/灵识属材料或永久层，保留
    if (this.fairyGardenSys) this.fairyGardenSys.onRebirth();
    if (this.fairyMineSys) this.fairyMineSys.onRebirth();
    if (this.fairyCraftSys) this.fairyCraftSys.onRebirth();
    if (this.fairyResearchSys) this.fairyResearchSys.onRebirth();
    if (this.fairyExploreSys) this.fairyExploreSys.onRebirth();
    // 魔法学院：魔法猫与魔晶归零；研习等级跨周目保留
    if (this.magicSys) this.magicSys.onRebirth();
    if (this.magicResearchSys) this.magicResearchSys.onRebirth();
    // 魔法学院产线：魔田当茬清空；魔矿/镐子/矿脉/魔器成品/研习属材料或永久层，保留
    if (this.magicGardenSys) this.magicGardenSys.onRebirth();
    if (this.magicMineSys) this.magicMineSys.onRebirth();
    if (this.magicCraftSys) this.magicCraftSys.onRebirth();
    if (this.magicTrialSys) this.magicTrialSys.onRebirth();
    // 附魔成品属材料/永久层，保留；正在进行的三阶段炉次继续炼
    if (this.enchantSys) this.enchantSys.onRebirth();
    if (this.factionVisitSys) this.factionVisitSys.onRebirth();
    if (this.factionContractSys) this.factionContractSys.onRebirth();
    this.events.emit('scoreChanged', 0);
    CATS.forEach((c) => this.events.emit('catPurchased', c.type, 0, this._getCost(c.type)));
    if (this.rebirthSys) this.rebirthSys.save();
    this.save();
    // 开发者模式：闭关后立即补回测试资源，便于连续验证转生流程
    if (this.godMode) this.setGodMode(true);
  }

  // ---------- 重开前拦截：7 处「材料还没收完」----------
  // 只拦会因重开而作废的生产态；合成队列/离心提炼机/交易订单/棋盘层数/仙魔炼制不拦。
  // 返回 [{ key, n, text }]，同类多个格子合并为 1 条，n 按「处」计。
  getRebirthBlocks() {
    const out = [];
    const push = (key, n, text) => { if (n > 0) out.push({ key, n, text }); };
    const { GardenSystem } = require('./GardenSystem');
    const { ExploreSystem } = require('./ExploreSystem');
    const gs = GardenSystem.Instance;
    if (gs && gs.state && gs.state.plots) {
      push('garden', gs.state.plots.filter(Boolean).length, '花园当茬作物');
    }
    if (this.fairyGardenSys && this.fairyGardenSys.state && this.fairyGardenSys.state.plots) {
      push('fairyGarden', this.fairyGardenSys.state.plots.filter(Boolean).length, '仙界灵田当茬');
    }
    if (this.magicGardenSys && this.magicGardenSys.state && this.magicGardenSys.state.plots) {
      push('magicGarden', this.magicGardenSys.state.plots.filter(Boolean).length, '魔法魔田当茬');
    }
    const es = ExploreSystem.Instance;
    if (es && es.state && es.state.endAt > 0) push('explore', 1, '狸花小队未归队');
    if (this.fairyExploreSys && this.fairyExploreSys.state) {
      push('fairyExplore', Object.keys(this.fairyExploreSys.state.runs || {}).length, '仙界历练未归队');
    }
    if (this.magicTrialSys && this.magicTrialSys.state) {
      push('magicTrial', Object.keys(this.magicTrialSys.state.runs || {}).length, '魔法试炼未归队');
    }
    const off = this.offlineSys && this.offlineSys.getPending ? this.offlineSys.getPending() : null;
    if (off && off.hasPending) push('offline', 1, '离线收益未领取');
    const { MineralSystem } = require('./MineralSystem');
    const ms = MineralSystem.Instance;
    if (ms && ms.getPendingIdleInfo) {
      const idle = ms.getPendingIdleInfo();
      if (idle) push('mineIdle', 1, '矿洞挂机产出未结算');
    }
    return out;
  }

  getRebirthBlockTotal() {
    return this.getRebirthBlocks().reduce((s, b) => s + b.n, 0);
  }

  // 「取消并放弃」：把待收材料作废(重开本身也会清这些，这里提前清以便重新判定)
  cancelRebirthBlocks() {
    const { GardenSystem } = require('./GardenSystem');
    const { ExploreSystem } = require('./ExploreSystem');
    if (GardenSystem.Instance && GardenSystem.Instance.rebirthReset) GardenSystem.Instance.rebirthReset();
    if (ExploreSystem.Instance) ExploreSystem.Instance.fullReset();
    if (this.fairyGardenSys && this.fairyGardenSys.onRebirth) this.fairyGardenSys.onRebirth();
    if (this.magicGardenSys && this.magicGardenSys.onRebirth) this.magicGardenSys.onRebirth();
    if (this.fairyExploreSys && this.fairyExploreSys.onRebirth) this.fairyExploreSys.onRebirth();
    if (this.magicTrialSys && this.magicTrialSys.onRebirth) this.magicTrialSys.onRebirth();
    if (this.offlineSys) this.offlineSys.reset();
    const { MineralSystem } = require('./MineralSystem');
    if (MineralSystem.Instance && MineralSystem.Instance.discardPendingIdle) MineralSystem.Instance.discardPendingIdle();
  }

  // 彻底归零游戏（测试用重置）：分数清0、所有猫数量清0、矿产清0、清空存档、通知UI刷新
  reset() {
    this.score = 0;
    this._tickTimer = 0;
    this.runEarned = 0;
    this.tutorialDone = false; // 重置后重新触发教程
    this.godMode = false;      // 重置同时关闭开发者模式(避免门禁状态不一致)
    this.storySeen = {};       // 重置后剧情卡可重新触发
    CATS.forEach((c) => { this._catCounts[c.type] = 0; });
    SaveSystem.clear();
    // 重置矿产系统
    const { MineralSystem } = require('./MineralSystem');
    if (MineralSystem.Instance) MineralSystem.Instance.fullReset();
    // 重置探索系统
    const { ExploreSystem } = require('./ExploreSystem');
    if (ExploreSystem.Instance) ExploreSystem.Instance.fullReset();
    // 重置花园系统
    const { GardenSystem } = require('./GardenSystem');
    if (GardenSystem.Instance) GardenSystem.Instance.fullReset();
    // 重置外观系统和合成系统
    const { CosmeticSystem } = require('./CosmeticSystem');
    if (CosmeticSystem.Instance) CosmeticSystem.Instance.fullReset();
    const { SynthesisSystem } = require('./SynthesisSystem');
    if (SynthesisSystem.Instance) SynthesisSystem.Instance.fullReset();
    SynthesisSystem.reset();
    // 重新初始化外观系统(单例已被 reset 清空)
    this.cosmeticSys = new CosmeticSystem(this);
    this.synthSys = new SynthesisSystem(this);
    // 清空广告领取记录(重置后新手福利可重新领取)
    if (this.adSys) this.adSys.fullReset();
    // 清空研发等级(研究所重新解锁)
    if (this.researchSys) this.researchSys.fullReset();
    // 清空成就进度/签到连续天数/离线待领取
    if (this.achievementSys) this.achievementSys.reset();
    if (this.dailyRewardSys) this.dailyRewardSys.reset();
    // 清空铃铛币余额与签到翻倍标记
    if (this.adCoinSys) this.adCoinSys.fullReset();
    if (this.offlineSys) this.offlineSys.reset();
    // 清空修为/道分支/重生次数
    if (this.rebirthSys) this.rebirthSys.fullReset();
    // 清空限时加成
    if (this.buffSys) this.buffSys.fullReset();
    // 清空新手引导已看标记(重置后重新走一遍首次开放提示)
    if (this.guideSys) this.guideSys.fullReset();
    // 清空订阅偏好
    if (this.subscribeSys) this.subscribeSys.fullReset();
    // 清空邪道道具(反派喵相关)
    if (this.villainSys) this.villainSys.fullReset();
    // 清空乐园战绩(最高分/首通/免费次数)
    if (this.parkSys) this.parkSys.fullReset();
    // 重置交易市场订单与免费刷新次数
    if (this.tradeSys) this.tradeSys.fullReset();
    // 清空喵仙界(仙界猫/灵石/独立存档键)
    if (this.fairySys) this.fairySys.fullReset();
    // 清空仙界五条产线
    if (this.fairyGardenSys) this.fairyGardenSys.fullReset();
    if (this.fairyMineSys) this.fairyMineSys.fullReset();
    if (this.fairyCraftSys) this.fairyCraftSys.fullReset();
    if (this.fairyResearchSys) this.fairyResearchSys.fullReset();
    if (this.fairyExploreSys) this.fairyExploreSys.fullReset();
    // 清空魔法学院(魔法猫/魔晶/研习等级/独立存档键)
    if (this.magicSys) this.magicSys.fullReset();
    if (this.magicResearchSys) this.magicResearchSys.fullReset();
    // 清空魔法学院五条产线
    if (this.magicGardenSys) this.magicGardenSys.fullReset();
    if (this.magicMineSys) this.magicMineSys.fullReset();
    if (this.magicCraftSys) this.magicCraftSys.fullReset();
    if (this.magicTrialSys) this.magicTrialSys.fullReset();
    // 清空附魔炉次/成品计数 与 新势力来访待接待
    if (this.enchantSys) this.enchantSys.fullReset();
    if (this.factionVisitSys) this.factionVisitSys.fullReset();
    this.events.emit('scoreChanged', 0);
    CATS.forEach((c) => this.events.emit('catPurchased', c.type, 0, this._getCost(c.type)));
  }
}

module.exports = { GameManager };
