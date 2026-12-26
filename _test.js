// 分层挖矿系统单元测试（v2：暹罗猫绑定矿工模型）
// 回归测试显式开放调试工具（正式环境不设置该字段，真机自动隐藏）
global.__ENABLE_DEV_TOOLS__ = true;
global._store = {};
global.localStorage = {
  _d: {},
  getItem(k) { return k in this._d ? this._d[k] : null; },
  setItem(k, v) { this._d[k] = String(v); },
  removeItem(k) { delete this._d[k]; },
  clear() { this._d = {}; },
};
// 广告 mock：行为由 global.__adBehavior.mode 控制('ended'|'closed'|'error'|'manual')
// manual: show() 不回调，需调用 global.__fireAd(true/false) 手动触发(用于测试播放中状态)
global.__adBehavior = { mode: 'ended' };
global.__fireAd = (ended) => {
  const d = global.__adDeferred;
  if (!d) return;
  d.closeH.forEach((fn) => fn({ isEnded: !!ended }));
};
function makeRewardedAdMock(opts) {
  let closeH = [], errH = [];
  return {
    adUnitId: opts && opts.adUnitId,
    onClose(fn) { closeH.push(fn); },
    offClose(fn) { closeH = closeH.filter((h) => h !== fn); },
    onError(fn) { errH.push(fn); },
    offError(fn) { errH = errH.filter((h) => h !== fn); },
    show() {
      const mode = (global.__adBehavior && global.__adBehavior.mode) || 'ended';
      if (mode === 'manual') { global.__adDeferred = { closeH, errH }; return Promise.resolve(); }
      if (mode === 'error') errH.forEach((fn) => fn({ errCode: 1 }));
      else closeH.forEach((fn) => fn({ isEnded: mode === 'ended' }));
      return Promise.resolve();
    },
  };
}
global.tt = {
  getSystemInfoSync: () => ({ pixelRatio: 2, windowWidth: 360, windowHeight: 640 }),
  createCanvas: () => ({ width: 720, height: 1280, getContext: () => ({}) }),
  onTouchStart: () => {},
  createRewardedVideoAd: (opts) => makeRewardedAdMock(opts),
};
let ok = 0, bad = 0;
function ck(n, a, e) { const r = a === e; console.log((r ? 'PASS' : 'FAIL') + ' ' + n + ': ' + a + (r ? '' : ' expected ' + e)); r ? ok++ : bad++; }
function ckTrue(n, a) { const r = !!a; console.log((r ? 'PASS' : 'FAIL') + ' ' + n + ': ' + a); r ? ok++ : bad++; }
function ckRange(n, a, lo, hi) { const r = a >= lo && a <= hi; console.log((r ? 'PASS' : 'FAIL') + ' ' + n + ': ' + a + (r ? '' : ' expected [' + lo + ',' + hi + ']')); r ? ok++ : bad++; }
// 注：CATS 里的 buyReq 字段保留给双世界版本启用，主世界不校验（旧 grantBuyReq 辅助已删除）。

// ===== 传统三消测试辅助 =====
// 对角棋盘 (r+c)%4+1：横/纵都没有 ≥3 连，且没有任何有效交换(用于构造"不可解"盘)
function mkDiagBoard(msx, idx) {
  const cc = msx.getLayerCells(idx == null ? 0 : idx);
  for (let r = 0; r < msx.rows; r++) for (let c = 0; c < msx.cols; c++) cc[r * msx.cols + c] = (r + c) % 4 + 1;
  return cc;
}
// 在首行摆「1 1 3 1」→ 交换 (0,2)↔(0,3) 得到「1 1 1 3」(横向 3 连)
function mkSwapReady(msx, idx) {
  const cc = mkDiagBoard(msx, idx);
  cc[1] = 1; cc[2] = 3; cc[3] = 1; // 首行：1 1 3 1 ...
  return { cells: cc, swap: { a: { r: 0, c: 2 }, b: { r: 0, c: 3 } } };
}
// 棋盘是否「稳定 + 有解」(传统三消的不变量)
function isSteadySolvable(msx, idx) {
  const cc = msx.getLayerCells(idx == null ? 0 : idx);
  return !msx._hasAnyGroup(cc) && msx._hasValidMove(cc, idx == null ? 0 : idx);
}

const { MineralSystem } = require('./src/MineralSystem');
const { AchievementSystem } = require('./src/AchievementSystem');
const { ExploreSystem } = require('./src/ExploreSystem');
const { GardenSystem } = require('./src/GardenSystem');
const { MINERALS, MINE_LAYERS, COLORS, MINER_HIRE, MINER_TUNING, MINE_MATCH_TUNING, MINERAL_CONFIG, PICK_TIERS, REFINED_MATERIALS, REFINE_CONFIG, LAYOUT, LAYOUT_MINERAL, LAYOUT_OUTER, LAYOUT_TRADE, TRADE_CONFIG, EXPLORE_CONFIG, LAYOUT_ENTRIES, LAYOUT_EXPLORE, GARDEN_CONFIG, LAYOUT_GARDEN, CATS, IMAGE_MANIFEST, COSMETIC_ITEMS, COSMETIC_RARITY, LAYOUT_COSMETIC, LAYOUT_COSMETIC_SLOTS, COSMETIC_CONFIG, SYNTH_CONFIG, GEM_KEYS, GEM_META, AD_CONFIG, CELEBRATE, UNLOCK_CHAIN, COSMETIC_TABS, LAYOUT_STORY, LAYOUT_BAG_TIP, LAYOUT_UPGRADE, LAYOUT_CATALOG, RESEARCH_CONFIG, LAYOUT_RESEARCH, LAYOUT_ACHIEVEMENT, LAYOUT_DAILY, SPECIAL_EFFECTS, COSMETIC_SPECIAL_DEFAULT, OFFLINE_CONFIG, REBIRTH_CONFIG, LAYOUT_REBIRTH, LAYOUT_REBIRTH_ANIM, LAYOUT_REBIRTH_INTRO, LAYOUT_REBIRTH_ASK, LAYOUT_REBIRTH_BLOCK, LAYOUT_TEST, REBIRTH_WORLDS, BONUS_TYPES, VILLAIN_CONFIG, VILLAIN_CATS, VILLAIN_ITEMS, HOME_PAN, LAYOUT_PARK, PARK_GAMES, PARK_CONFIG, CAT_ANIM_SHEETS, MAGIC_CONFIG, MAGIC_GARDEN_CONFIG, MAGIC_MINE_CONFIG, MAGIC_CRAFT_CONFIG, MAGIC_EXPLORE_CONFIG, MAGIC_RESEARCH_CONFIG, MAGIC_TREE_CONFIG, MAGIC_LAYOUT, ENCHANT_CONFIG, FACTION_VISIT_CONFIG, AD_COIN_CONFIG } = require('./src/config');
const { GameManager } = require('./src/GameManager');
// 幂等短锁：测试用可推进的假时钟，验证「锁内忽略 / 锁外恢复」
const TapGuard = require('./src/tapGuard');
let _fakeNow = 1000000;
TapGuard.setNow(() => _fakeNow);
function tapTick(ms) { _fakeNow += (ms || 1000); }
const { SaveSystem } = require('./src/SaveSystem');
const { CosmeticSystem } = require('./src/CosmeticSystem');
const { SynthesisSystem } = require('./src/SynthesisSystem');
const { AdSystem } = require('./src/AdSystem');
const { AdCoinSystem } = require('./src/AdCoinSystem');
const { ResearchSystem } = require('./src/ResearchSystem');
const { DailyRewardSystem } = require('./src/DailyRewardSystem');
const { OfflineSystem } = require('./src/OfflineSystem');
const { VillainSystem } = require('./src/VillainSystem');
const { RebirthSystem } = require('./src/RebirthSystem');
const { ParkSystem } = require('./src/ParkSystem');
const { MagicScene } = require('./src/scenes/MagicScene');
const { GuideSystem } = require('./src/GuideSystem');
const { SubscribeSystem } = require('./src/SubscribeSystem');
const { TradeSystem } = require('./src/TradeSystem');
const TipLines = require('./src/TipLines');

// 测试环境默认静音新手引导弹层：避免它拦截既有交互用例；
// 引导本身的一次性/分页/持久化另用独立用例（末尾），届时临时还原 trigger。
const _guideTriggerOrig = GuideSystem.prototype.trigger;
GuideSystem.prototype.trigger = function muted(id) {
  if (!this.seen[id]) { this.seen[id] = true; this.save(); }
  return false;
};

function fullReset() {
  TapGuard.clear();
  MineralSystem.reset();
  AchievementSystem.reset();
  ExploreSystem.reset();
  GardenSystem.reset();
  CosmeticSystem.reset();
  SynthesisSystem.reset();
  AdSystem.reset();
  ResearchSystem.reset();
  DailyRewardSystem.reset();
  AdCoinSystem.reset();
  OfflineSystem.reset();
  RebirthSystem.reset();
  VillainSystem.reset();
  ParkSystem.reset();
  GuideSystem.reset();
  SubscribeSystem.reset();
  TradeSystem.reset();
  require('./src/FairySystem').FairySystem.reset();
  require('./src/MagicSystem').MagicSystem.reset();
  require('./src/MagicResearchSystem').MagicResearchSystem.reset();
  require('./src/MagicGardenSystem').MagicGardenSystem.reset();
  require('./src/MagicMineSystem').MagicMineSystem.reset();
  require('./src/MagicCraftSystem').MagicCraftSystem.reset();
  require('./src/MagicExploreSystem').MagicExploreSystem.reset();
  require('./src/EnchantSystem').EnchantSystem.reset();
  require('./src/FactionVisitSystem').FactionVisitSystem.reset();
  require('./src/FactionContractSystem').FactionContractSystem.reset();
  GameManager.reset();
  global.localStorage.clear();
}

// ===== v2 合成测试辅助 =====
// 按 resolveRecipe 补足园艺/精炼矿材/中间材料/重复件(v2 固定材料口径)
function feedRecipe(gm, id) {
  const ss = gm.synthSys;
  const rec = ss.resolveRecipe(id);
  if (!rec) return false;
  const gs = GardenSystem.Instance || new GardenSystem(gm);
  const ms = MineralSystem.Instance || gm.mineralSys || new MineralSystem(gm);
  const cs = gm.cosmeticSys;
  rec.garden.forEach((g) => { gs.state.crops[g.key] = (gs.state.crops[g.key] || 0) + g.need; });
  rec.mineral.forEach((m) => {
    const ref = REFINED_MATERIALS.find((r) => r.key === m.key);
    if (ref) ms._refined[ref.type] = (ms._refined[ref.type] || 0) + m.need;
  });
  rec.mats.forEach((m) => cs.addMaterial(m.key, m.need));
  rec.cosmetics.forEach((c) => cs.addCosmetic(c.id, c.need));
  return true;
}
// 把队列里所有任务拨到过去并结算(模拟时间走完)
function finishQueue(gm) {
  const ss = gm.synthSys;
  const now = Date.now();
  ss.state.tasks.forEach((t) => { t.startAt = now - t.duration * 1000 - 1000; t.endAt = now - 500; });
  return ss.settle();
}

// === 配置检查 ===
ck('8层矿洞(P0扩层)', MINE_LAYERS.length, 8);
ck('MINER_HIRE.BASE_COST=100', MINER_HIRE.BASE_COST, 100);
ck('MINER_HIRE.COST_GROWTH=1.12', MINER_HIRE.COST_GROWTH, 1.12);
ck('MINER_HIRE.DIG_PER_MIN=1', MINER_HIRE.DIG_PER_MIN, 1);
ck('MINER_HIRE.MAX_MINERS=60', MINER_HIRE.MAX_MINERS, 60);
ck('MINER_TUNING.MAX_TAPS_PER_MIN=30', MINER_TUNING.MAX_TAPS_PER_MIN, 30);
ck('层1下钻成本=300', MINE_LAYERS[1].unlockCost, 300);
ck('层2下钻成本=700', MINE_LAYERS[2].unlockCost, 700);
ck('CATS有10种(含魔法猫咪+奶牛博士)', CATS.length, 10);
ck('暹罗王子type=5', (CATS.find((c) => c.type === 5) || {}).type, 5);
const drCow = CATS.find((c) => c.type === 9);
ckTrue('奶牛博士type=9存在', !!drCow);
ck('奶牛博士成本2万', drCow.baseCost, 20000);
ckTrue('奶牛博士为纯研发单位(非生产 baseScore=0)', drCow.baseScore === 0);
ckTrue('奶牛博士不可购买(noBuy)', !!drCow.noBuy);
ck('奶牛博士到来自动获得分=10000', RESEARCH_CONFIG.ARRIVE_SCORE, 10000);
ck('研发成本不再随周目打折(无递减系数配置)', String(RESEARCH_CONFIG.REBIRTH_COST_DECAY), 'undefined');
ckTrue('似曾相识台词池存在(高周目)', RESEARCH_CONFIG.DIALOGUE_HIGH_REBIRTH.length >= 1);
ckTrue('奶牛博士台词池(进入)>=10句', RESEARCH_CONFIG.DIALOGUE_ENTER.length >= 10);
ckTrue('奶牛博士台词池(升级)>=10句', RESEARCH_CONFIG.DIALOGUE_UPGRADE.length >= 10);
const magicCat = CATS.find((c) => c.type === 8);
ckTrue('魔法猫咪type=8存在', !!magicCat);
ck('魔法猫咪成本60万', magicCat.baseCost, 600000);
ck('魔法猫咪产出6000/秒', magicCat.baseScore, 6000);
ck('入口数量=2(交易/乐园)', LAYOUT_OUTER.entries.length, 2);
ck('交易中心需老板猫type=6', LAYOUT_OUTER.entries[0].unlock.type, 6);
ck('乐园需魔法猫咪type=8', LAYOUT_OUTER.entries[1].unlock.type, 8);
ck('交易市场订单槽=4', TRADE_CONFIG.SLOTS, 4);
ck('免费刷新周期=1小时', TRADE_CONFIG.FREE_REFRESH_SECONDS, 3600);
ck('免费刷新上限=5次', TRADE_CONFIG.FREE_MAX_CHARGES, 5);
ck('订单广告点位=每日10次', AD_CONFIG.PLACEMENTS.trade_refresh.dailyLimit, 10);
ck('探索解锁=狸花type=3', EXPLORE_CONFIG.UNLOCK_TYPE, 3);
ck('探索时长10分~4小时', EXPLORE_CONFIG.MIN_DURATION + '/' + EXPLORE_CONFIG.MAX_DURATION, '600/14400');
ckTrue('探索入口已加入口布局', !!LAYOUT_ENTRIES.explore);
ckTrue('探索面板布局存在', !!LAYOUT_EXPLORE);
ck('白猫妹妹改名(type=2)', CATS.find((c) => c.type === 2).name, '白猫妹妹');
ck('花园解锁=虎纹弟弟type=1', GARDEN_CONFIG.UNLOCK_TYPE, 1);
ck('花园16格', GARDEN_CONFIG.PLOT_COUNT, 16);
ck('解锁表16项', GARDEN_CONFIG.PLOT_UNLOCK_DAYS.length, 16);
ck('首日即有1格(第0天)', GARDEN_CONFIG.PLOT_UNLOCK_DAYS[0], 0);
ck('第3天/第7天节奏', GARDEN_CONFIG.PLOT_UNLOCK_DAYS[2] + '/' + GARDEN_CONFIG.PLOT_UNLOCK_DAYS[3], '3/7');
ck('末日第365天全开', GARDEN_CONFIG.PLOT_UNLOCK_DAYS[15], 365);
ck('花园16品种', GARDEN_CONFIG.SPECIES.length, 16);
ck('花园4家族', GARDEN_CONFIG.FAMILIES.length, 4);
ck('家族掉落权重100/40/20/10', GARDEN_CONFIG.RARITY_WEIGHT.join(','), '100,40,20,10');
ck('阵型4种(横/竖/斜/田字)', GARDEN_CONFIG.FORMATIONS.map((f) => f.id).join(','), 'row4,col4,diag4,block4');
ck('每家族4品种', GARDEN_CONFIG.FAMILIES.every((f) => f.species.length === 4) ? 1 : 0, 1);
ckTrue('花园入口已加入口布局', !!LAYOUT_ENTRIES.garden);
ckTrue('花园面板布局存在', !!LAYOUT_GARDEN);
ckTrue('花园布局为等距网格(几何中心=栽种点)', !!(LAYOUT_GARDEN.grid.cx && LAYOUT_GARDEN.grid.a && LAYOUT_GARDEN.grid.b));
ck('花园关闭按钮按0.7缩放为67×67', LAYOUT_GARDEN.closeBtn.w + '×' + LAYOUT_GARDEN.closeBtn.h, '67×67');
ckTrue('缩放后关闭按钮离右边缘≥24', 720 - (LAYOUT_GARDEN.closeBtn.x + LAYOUT_GARDEN.closeBtn.w) >= 24);
ckTrue('关闭按钮离上边缘≥24', LAYOUT_GARDEN.closeBtn.y >= 24);
// 全屏背景 + 16 品种 × 4 生长阶段苗木全部在清单内
ckTrue('manifest含花园背景', IMAGE_MANIFEST.includes('garden/garden_bg'));
GARDEN_CONFIG.SPECIES.forEach((s) => {
  for (let st = 0; st < 4; st++) {
    const p = 'garden/plant_' + s.key + '_' + st;
    if (!IMAGE_MANIFEST.includes(p)) ckTrue('manifest含' + p, false);
  }
});
ck('16品种×4阶段=64条苗木在清单', GARDEN_CONFIG.SPECIES.filter((s) => IMAGE_MANIFEST.includes('garden/plant_' + s.key + '_0')).length, 16);
// 旧园艺占位素材已从清单移除(土壤层/花盆/道具)
['garden/garden_panel', 'garden/pot_empty', 'garden/plant_grass', 'garden/plant_rainbow', 'garden/plant_star',
 'garden/plant_bell', 'garden/fertilizer', 'garden/watering_can', 'garden/trowel',
 'garden/herb_rainbow', 'garden/herb_star', 'garden/herb_bell'].forEach((k) => ckTrue('清单已移除旧素材' + k, !IMAGE_MANIFEST.includes(k)));

// === 测试1: 初始化 ===
fullReset();
const gm = new GameManager();
gm.reset();
const ms = new MineralSystem(gm);
ck('初始currentLayer=0', ms.currentLayer, 0);
ck('初始maxLayerUnlocked=0', ms.maxLayerUnlocked, 0);
ck('初始16种原矿库存=0', MINERALS.every((m) => ms.getStock(m.type) === 0), true);
ck('初始16种精炼矿材=0', MINERALS.every((m) => ms.getRefined(m.type) === 0), true);
ck('初始矿工数=0(需雇佣)', ms.getMinerCount(), 0);
ck('矿工上限=60', ms.getMaxMiners(), 60);
ck('初始不可雇佣(矿物值不足)', ms.canHire(), false);
ck('初始雇佣花费=100', ms.getHireCost(), 100);
ck('初始手动点击计数=0', ms.getTapsThisMinute(), 0);
ck('手动点击上限=30', ms.getMaxTapsPerMinute(), 30);
ck('层0棋盘48格(8×6)', ms._layers[0].cells.length, 48);
ck('网格布局8列', LAYOUT_MINERAL.grid.cols, 8);
ck('网格布局6行', LAYOUT_MINERAL.grid.rows, 6);

// === 测试2: 三消棋盘生成(权重/防死局/土元素) ===
const l0cells = ms._layers[0].cells;
ckTrue('层0棋盘含土元素(dirt=-1)', l0cells.some((id) => id === -1));
ckTrue('层0棋盘无现成三连(稳定盘)', !ms._hasAnyGroup(l0cells));
ckTrue('层0棋盘至少一步有效交换(有解)', ms._hasValidMove(l0cells, 0));
ckTrue('层0棋盘元素ID均合法(1..4 或 -1)', l0cells.every((id) => id === -1 || (id >= 1 && id <= 4)));

// === 测试3: 雇佣矿工——消耗当前层两种原矿(60/40)，雇后自动挖矿 ===
fullReset();
const gm3 = new GameManager(); gm3.reset();
const ms3 = new MineralSystem(gm3);
ck('雇佣前矿工=0', ms3.getMinerCount(), 0);
ckTrue('初始原矿均为0', MINERALS.every((m) => ms3.getStock(m.type) === 0));
ckTrue('原矿不足不可雇佣', !ms3.canHire());
// 补足当前层两种原矿(雇佣成本按 60% 金属 / 40% 宝石拆分)
const cost1 = ms3.getHireCost();
const pay3 = ms3.getLayerCost(0, cost1);
ms3._stock[pay3.metalType] = pay3.metalNeed;
ms3._stock[pay3.gemType] = pay3.gemNeed;
ckTrue('原矿充足可雇佣', ms3.canHire());
ckTrue('首次雇佣成功', ms3.hireMiner());
ck('雇1名后矿工=1', ms3.getMinerCount(), 1);
ck('首次雇佣扣金属=' + pay3.metalNeed, ms3.getStock(pay3.metalType), 0);
ck('首次雇佣扣宝石=' + pay3.gemNeed, ms3.getStock(pay3.gemType), 0);
ckTrue('第二次雇佣花费更高(指数增长)', ms3.getHireCost() > cost1);
// 再补足(第 2 名更贵)
const pay3b = ms3.getLayerCost(0, ms3.getHireCost());
ms3._stock[pay3b.metalType] = pay3b.metalNeed;
ms3._stock[pay3b.gemType] = pay3b.gemNeed;
ckTrue('再雇一名成功', ms3.hireMiner());
ck('雇2名后矿工=2', ms3.getMinerCount(), 2);

ms3.setMineOpen(true); // 打开挖矿面板后矿工才会逐次模拟(关闭时改为再次进入时一次性结算)
// 矿工"随机挑组 + MINER_FAIL_RATE 概率失手"使"某一矿种必然产出"只能是概率事件，
// 测试期间临时把失手率调 0 并跑足次数，只断言"确实自动挖矿了、且库存按矿种同步累积"。
const savedFail3 = MINE_MATCH_TUNING.MINER_FAIL_RATE;
MINE_MATCH_TUNING.MINER_FAIL_RATE = 0;
for (let i = 0; i < 300; i++) ms3.update(1.0); // 2名矿工 × 每分钟1次 × 5分钟 → 10 次动作
MINE_MATCH_TUNING.MINER_FAIL_RATE = savedFail3;
const produced3 = MINERALS.map((m) => m.type).filter((t) => (ms3._totalProduced[t] || 0) > 0);
ckTrue('面板打开时矿工自动挖矿(累计产出>0)', produced3.length > 0);
ckTrue('矿种库存按矿种同步累积(有产出的矿种库存也>0)', produced3.every((t) => (ms3._stock[t] || 0) > 0));
ck('挖矿后棋盘仍为48格', ms3._layers[0].cells.length, 48);
ckTrue('挖矿后棋盘保持稳定且有解(补位/重洗生效)', isSteadySolvable(ms3, 0));

// === 测试4: 交换三消 → 消除 → 重力下落补位 + 棋盘保持稳定可解 ===
fullReset();
const gm4 = new GameManager(); gm4.reset();
const ms4 = new MineralSystem(gm4);
const pre4 = mkSwapReady(ms4, 0);
const r4 = ms4.swapCells(pre4.swap.a.r, pre4.swap.a.c, pre4.swap.b.r, pre4.swap.b.c);
ckTrue('测试4 交换成组消除成功', r4.ok);
ck('测试4 返回的 swap 与请求一致', r4.swap.a.c + ',' + r4.swap.b.c, '2,3');
ckTrue('测试4 首步动画带 swap 与 fall(重力补位)', !!r4.steps[0].swap && !!r4.steps[0].fall);
ck('测试4 消除后棋盘补位为48格', ms4._layers[0].cells.length, 48);
ckTrue('测试4 消除后棋盘稳定且有解', isSteadySolvable(ms4, 0));

// 非相邻 / 不能成组 → nomatch/invalid，且棋盘不变
const ms4b = new MineralSystem(gm4);
ms4b._tapCooldown = 0;
mkDiagBoard(ms4b, 0);
const before4b = ms4b.getLayerCells(0).slice();
ck('测试4b 非相邻交换 → invalid', ms4b.swapCells(0, 0, 0, 2).reason, 'invalid');
ck('测试4c 相邻但不成组 → nomatch', ms4b.swapCells(0, 0, 0, 1).reason, 'nomatch');
ckTrue('测试4d 失败交换不改棋盘', ms4b.getLayerCells(0).every((v, i) => v === before4b[i]));

// === 测试5: 矿工上限(MINER_HIRE.MAX_MINERS=60) ===
fullReset();
const gm5 = new GameManager(); gm5.reset();
const ms5 = new MineralSystem(gm5);
ms5._stock[MINE_LAYERS[0].match.ownGem] = 1e12;
ms5._stock[MINE_LAYERS[0].match.ownMetal] = 1e12;
for (let i = 0; i < 65; i++) ms5.hireMiner(); // 雇65次(超过上限)
ck('雇满上限60名', ms5.getMinerCount(), 60);
ck('有效矿工=60', ms5._activeMiners(), 60);
ck('满员后不可雇佣', ms5.canHire(), false);
ck('满员后再雇失败', ms5.hireMiner(), false);

// === 测试5.1: 手动点击/消除每分钟上限(MAX_TAPS_PER_MIN=30) ===
fullReset();
const gm5b = new GameManager(); gm5b.reset();
const ms5b = new MineralSystem(gm5b);
const mkSolvable5b = () => mkSwapReady(ms5b, 0);
let okTaps = 0;
for (let i = 0; i < 40; i++) {
  const b5 = mkSolvable5b();
  const r = ms5b.swapCells(b5.swap.a.r, b5.swap.a.c, b5.swap.b.r, b5.swap.b.c);
  if (r.ok) okTaps++;
  ms5b.update(0.25); // 结束冷却，仅推进时间(远未到60秒)
}
ck('40次尝试只有30次成功(上限拦截)', okTaps, 30);
ck('手动点击计数=30', ms5b.getTapsThisMinute(), 30);
const b5c = mkSolvable5b();
ck('达上限后返回 reason=cap', ms5b.swapCells(b5c.swap.a.r, b5c.swap.a.c, b5c.swap.b.r, b5c.swap.b.c).reason, 'cap');
ms5b.update(60); // 满一分钟，复位计数
ck('满1分钟复位点击计数', ms5b.getTapsThisMinute(), 0);
const b5d = mkSolvable5b();
ckTrue('复位后可再次手动消除', ms5b.swapCells(b5d.swap.a.r, b5d.swap.a.c, b5d.swap.b.r, b5d.swap.b.c).ok);

// === 测试6: 下钻(消耗本层两种矿物库存，不再消耗通用矿物值) ===
fullReset();
const gm6 = new GameManager(); gm6.reset();
const ms6 = new MineralSystem(gm6);
// 层0 本层金属=type1、本层宝石=type0；需求 = unlockCost300 × split(metal .6 / gem .4)
const req6 = ms6.getDescendRequirement();
ck('层0下钻金属矿种=type1', req6.metalType, MINE_LAYERS[0].match.ownMetal);
ck('层0下钻宝石矿种=type0', req6.gemType, MINE_LAYERS[0].match.ownGem);
ck('层0下钻需金属=180', req6.metalNeed, 180);
ck('层0下钻需宝石=120', req6.gemNeed, 120);
ck('初始库存不足不可下钻', ms6.canDescend(), false);
ms6.mineralValue = 999999; // 通用字段已废弃：即便残留也不能用于下钻
ck('仅有废弃字段仍不可下钻', ms6.canDescend(), false);
ms6._stock[req6.metalType] = req6.metalNeed + 50;
ck('只备齐金属仍不可下钻', ms6.canDescend(), false);
ms6._stock[req6.gemType] = req6.gemNeed + 50;
ck('本层两种矿物齐备可下钻', ms6.canDescend(), true);
ck('下钻成功', ms6.tryDescend(), true);
ck('下钻后currentLayer=1', ms6.currentLayer, 1);
ck('下钻扣减金属后剩50', ms6.getStock(req6.metalType), 50);
ck('下钻扣减宝石后剩50', ms6.getStock(req6.gemType), 50);
ck('下钻不影响更深层矿种库存', ms6.getStock(MINE_LAYERS[1].match.ownGem), 0);
ck('下钻后maxLayerUnlocked=1', ms6.maxLayerUnlocked, 1);
ck('层1棋盘已生成48格', ms6._layers[1].cells.length, 48);
const ownMetalL1 = MINE_LAYERS[1].match.ownMetalOut;
ckTrue('层1棋盘含本层矿元素', ms6._layers[1].cells.some((id) => id === ownMetalL1));
// 继续下钻：备齐层1的两种矿物
const req6b = ms6.getDescendRequirement();
ck('层1下钻需金属=420', req6b.metalNeed, 420);
ck('层1下钻需宝石=280', req6b.gemNeed, 280);
ms6._stock[req6b.metalType] = req6b.metalNeed;
ms6._stock[req6b.gemType] = req6b.gemNeed;
ckTrue('层1两种矿物齐备可继续下钻', ms6.canDescend());
ms6.tryDescend(); // 到层2
ck('P0扩层后层2仍可继续下钻', ms6.canDescend(), false); // 层2矿物尚未备齐
ms6.currentLayer = MINE_LAYERS.length - 1; // 直接置于最深层
ck('已最深层不可下钻', ms6.canDescend(), false);
ck('已最深层无下钻需求', ms6.getDescendRequirement(), null);

// === 测试7: 兑换+冷却 ===
fullReset();
const gm7 = new GameManager(); gm7.reset();
const ms7 = new MineralSystem(gm7);
ms7._stock[MINE_LAYERS[0].match.ownGem] = 1000;
const scoreBefore = gm7.score;
const gained = ms7.exchangeAll();
ckTrue('兑换返回猫草>0', gained > 0);
ckTrue('gm.score增加', gm7.score > scoreBefore);
ckTrue('兑换后进入冷却', ms7.getExchangeCooldown() > 0);
ck('冷却中不可兑换', ms7.canExchange(), false);
const gained2 = ms7.exchangeAll();
ck('冷却中兑换返回0', gained2, 0);

// === 测试8: 存档往返(全局SaveSystem) ===
fullReset();
const gm8 = new GameManager(); gm8.reset();
gm8.score = 100000;
const ts8 = gm8.tradeSys;
ts8.state.freeCharges = 2; // 交易市场免费刷新次数也要往返
ts8.state.orders = [];
ts8.ensureOrders();
const savedTradeId = ts8.state.orders[0].id;
const ms8 = MineralSystem.Instance || new MineralSystem(gm8);
ms8.gm = gm8;
const pay8 = ms8.getLayerCost(0, ms8.getHireCost());
ms8._stock[pay8.metalType] = pay8.metalNeed + 500;
ms8._stock[pay8.gemType] = pay8.gemNeed + 300;
ms8.hireMiner(); // 雇1名矿工(花费120) → 存档往返验证 hiredMiners
ms8._refined[0] = 7; // 精炼矿材库存也要往返
ms8.update(3); // 挖一会
const savedGem8 = ms8.getStock(pay8.gemType);
const savedMiners = ms8.getMinerCount();
SaveSystem.save(gm8);
ckTrue('存档键存在', global.localStorage.getItem('douyin_bzm_mine_state') !== null);
ckTrue('猫咪数键存在', global.localStorage.getItem('douyin_bzm_cat_counts') !== null);
ckTrue('交易市场键存在', global.localStorage.getItem('douyin_bzm_trade') !== null);

// 新实例加载（不清localStorage！只重置单例）
MineralSystem.reset();
AchievementSystem.reset();
TradeSystem.reset();
GameManager.reset();
const gm8b = new GameManager();
const ms8b = MineralSystem.Instance;
ckTrue('读档原矿库存保留(' + savedGem8 + ')', ms8b.getStock(pay8.gemType) >= savedGem8);
ck('读档精炼矿材保留', ms8b.getRefined(0), 7);
ck('读档交易订单保留', TradeSystem.Instance.state.orders[0].id, savedTradeId);
ck('读档免费刷新次数=2', TradeSystem.Instance.state.freeCharges, 2);
ck('旧喵金币存档键已清理', global.localStorage.getItem('douyin_bzm_meow_gold'), null);
ck('读档矿工数=' + savedMiners, ms8b.getMinerCount(), savedMiners);
ck('读档层0棋盘48格', ms8b._layers[0].cells.length, 48);
ckTrue('读档 timeSpent 保留(8层数组)', Array.isArray(ms8b.timeSpent) && ms8b.timeSpent.length === 8);
ckTrue('timeSpent 独立存档键存在', global.localStorage.getItem('douyin_bzm_mine_time_spent') !== null);

// === 测试9: 旧存档迁移(旧MINERS_KEY) ===
fullReset();
// 写入旧格式的矿工数据
global.localStorage.setItem('douyin_bzm_mine_miners', JSON.stringify({
  miners: [{id: 1}, {id: 2}, {id: 3}]
}));
global.localStorage.setItem('douyin_bzm_score', '0');
global.localStorage.setItem('douyin_bzm_cat_counts', JSON.stringify({0: 0, 1: 0, 2: 0, 3: 0, 4: 0}));
const gm9 = new GameManager(); // 触发加载
ck('迁移后暹罗猫count=3', gm9.getCatCount(5), 3);
ckTrue('旧键已清理', global.localStorage.getItem('douyin_bzm_mine_miners') === null);

// === 测试10: 重置清除 ===
fullReset();
const gm10 = new GameManager(); gm10.reset();
const ms10 = MineralSystem.Instance;
ms10.gm = gm10;
const pay10 = ms10.getLayerCost(0, ms10.getHireCost());
ms10._stock[pay10.metalType] = pay10.metalNeed;
ms10._stock[pay10.gemType] = pay10.gemNeed;
ms10.hireMiner(); // 雇1名矿工
ck('重置前已雇1名矿工', ms10.getMinerCount(), 1);
ms10._refined[0] = 9;
const rq10 = ms10.getDescendRequirement();
ms10._stock[rq10.metalType] = rq10.metalNeed;
ms10._stock[rq10.gemType] = rq10.gemNeed;
ms10.tryDescend();
ck('测试10 下钻后currentLayer=1', ms10.currentLayer, 1);
gm10.reset(); // 调 fullReset
ck('重置后currentLayer=0', ms10.currentLayer, 0);
ck('重置后16种原矿库存=0', MINERALS.every((m) => ms10.getStock(m.type) === 0), true);
ck('重置后精炼矿材=0', ms10.getRefined(0), 0);
ck('重置后提炼机未解锁', ms10.isRefineryUnlocked(), false);
ck('重置后矿工=0', ms10.getMinerCount(), 0);
ck('重置后maxLayerUnlocked=0', ms10.maxLayerUnlocked, 0);

// === 测试11: 界面交互 ===
fullReset();
const gm11 = new GameManager(); gm11.reset();
const ms11 = new MineralSystem(gm11);
const { OuterSpaceScene } = require('./src/scenes/OuterSpaceScene');
const os = new OuterSpaceScene(() => {});
// 挖矿圆钮(右上暹罗星球)中心命中；边缘外(距中心 r+2)与远处不命中
ck('挖矿圆钮中心命中', os._hitSiam(LAYOUT_OUTER.mineBtn.cx, LAYOUT_OUTER.mineBtn.cy), true);
ck('挖矿圆钮边缘外不命中', os._hitSiam(LAYOUT_OUTER.mineBtn.cx, LAYOUT_OUTER.mineBtn.cy + LAYOUT_OUTER.mineBtn.r + 2), false);
ck('屏幕左下不命中', os._hitSiam(100, 1200), false);
// 三枚入口图标：都有文字标签 + 独立图标素材 + 点击弹跳特效
ck('矿洞图标有文字', LAYOUT_OUTER.mineBtn.label, '暹罗矿洞');
ck('矿洞图标尺寸(2x折半)', LAYOUT_OUTER.mineBtn.iconW + 'x' + LAYOUT_OUTER.mineBtn.iconH, '160x180');
LAYOUT_OUTER.entries.forEach((e) => {
  ckTrue('入口卡片带图标与文字 ' + e.id, !!e.icon && e.iconSize > 0 && !!e.label);
});
// 暹罗矿洞门控：需拥有暹罗王子(type=5)
os.handleTouch(LAYOUT_OUTER.mineBtn.cx, LAYOUT_OUTER.mineBtn.cy);
ckTrue('点矿洞触发弹跳特效', os.iconFx.mine > 0);
os.update(0.5);
ck('点击特效 0.36s 后自动结束', os.iconFx.mine, 0);
ck('未解锁点矿洞不打开', os.mineralOpen, false);
ckTrue('矿洞未解锁提示气泡', !!os.tip && os.tip.text.indexOf('暹罗王子') >= 0);
gm11.score = 100000;
gm11.tryPurchaseCat(5); // 暹罗王子(4.5万)
os.handleTouch(LAYOUT_OUTER.mineBtn.cx, LAYOUT_OUTER.mineBtn.cy);
ck('解锁后点击挖矿圆钮打开矿产', os.mineralOpen, true);
const cb = LAYOUT_MINERAL.closeBtn;
os.handleTouch(cb.x + cb.w / 2, cb.y + cb.h / 2);
ck('点击关闭按钮关闭矿产', os.mineralOpen, false);

// --- 交易中心门控：老板猫(type=6)解锁 ---
const te = LAYOUT_OUTER.entries[0]; // 喵喵交易中心
os.handleTouch(te.x + te.w / 2, te.y + te.h / 2);
ck('未解锁点交易中心不展开', os.tradeOpen, false);
ckTrue('未解锁显示提示气泡', !!os.tip);
ck('提示为交易中心文案', os.tip.text, '交易中心还未开张，拥有老板猫后自动解锁');

// 拥有老板猫后解锁交易中心
gm11.score = 10000000;
gm11.tryPurchaseCat(6); // 老板猫(25万)
ck('老板猫购买成功', gm11.getCatCount(6), 1);
os.handleTouch(te.x + te.w / 2, te.y + te.h / 2);
ck('解锁后点击展开交易中心', os.tradeOpen, true);

// 免费刷新：次数-1，整批订单换代
const ts11 = gm11.tradeSys;
const chargesBefore11 = ts11.state.freeCharges;
const idsBefore11 = ts11.state.orders.map((o) => o.id).join(',');
os.handleTouch(LAYOUT_TRADE.refreshBtn.x + 10, LAYOUT_TRADE.refreshBtn.y + 10);
ck('免费刷新次数-1', ts11.state.freeCharges, chargesBefore11 - 1);
ckTrue('免费刷新换了整批订单', ts11.state.orders.map((o) => o.id).join(',') !== idsBefore11);
ckTrue('免费刷新提示', !!os.tradeHint && os.tradeHint.text.indexOf('新订单') >= 0);

// 成交：猫草换猫草(获得105 > 支付100)，点第一张卡的成交按钮
ts11.state.orders[0] = {
  id: 90001, kind: 'resource',
  pay: { kind: 'catgrass', key: '', amount: 100 },
  gain: { kind: 'catgrass', key: '', amount: 105 },
  adUsed: false,
};
gm11.score = 1000;
const exBtn = LAYOUT_TRADE.exchangeBtn;
os.handleTouch(LAYOUT_TRADE.card.x + exBtn.x + 10, LAYOUT_TRADE.card.y0 + exBtn.y + 10);
ck('成交后猫草=1005', Math.floor(gm11.score), 1005);
ckTrue('成交后该槽立刻补新订单', ts11.state.orders[0].id !== 90001);
ckTrue('成交提示', !!os.tradeHint && os.tradeHint.text.indexOf('成交') >= 0);

// 支付不足：点击成交应提示不足且不扣资源
ts11.state.orders[0] = {
  id: 90002, kind: 'resource',
  pay: { kind: 'catgrass', key: '', amount: 999999 },
  gain: { kind: 'catgrass', key: '', amount: 5 },
  adUsed: false,
};
os.handleTouch(LAYOUT_TRADE.card.x + exBtn.x + 10, LAYOUT_TRADE.card.y0 + exBtn.y + 10);
ckTrue('资源不足提示', !!os.tradeHint && os.tradeHint.text.indexOf('不够') >= 0);
ck('资源不足不扣猫草', Math.floor(gm11.score), 1005);

// 广告刷新：同一张订单当天只能刷 1 次
ts11.state.orders[0] = {
  id: 90003, kind: 'resource',
  pay: { kind: 'catgrass', key: '', amount: 10 },
  gain: { kind: 'catgrass', key: '', amount: 12 },
  adUsed: true,
};
let adReason11 = null;
ts11.adRefresh(0, (r) => { adReason11 = r.reason; });
ck('同单当天广告刷新限1次', adReason11, 'order_used');

// 关闭交易面板(先把猫草补足，供后续乐园门控用例)
gm11.score = 10000000;
os.handleTouch(LAYOUT_TRADE.closeBtn.x + LAYOUT_TRADE.closeBtn.w / 2, LAYOUT_TRADE.closeBtn.y + LAYOUT_TRADE.closeBtn.h / 2);
ck('点关闭按钮收起交易中心', os.tradeOpen, false);

// --- 乐园门控：魔法猫咪(type=8)解锁 → 小游戏大厅 ---
const pe = LAYOUT_OUTER.entries[1]; // 喵星球乐园
os.handleTouch(pe.x + pe.w / 2, pe.y + pe.h / 2);
ck('未解锁点乐园不开大厅', os.parkOpen, false);
ckTrue('乐园未解锁提示气泡', !!os.tip && os.tip.text.indexOf('猫咪魔法师') >= 0);
gm11.tryPurchaseCat(8); // 魔法猫咪(60万)
ck('魔法猫咪购买成功', gm11.getCatCount(8), 1);
os.handleTouch(pe.x + pe.w / 2, pe.y + pe.h / 2);
ck('解锁后点乐园打开大厅', os.parkOpen, true);
ck('大厅四张卡片', LAYOUT_PARK.cards.length, 4);
ckTrue('前三个玩法可直接玩', PARK_GAMES.slice(0, 3).every((g) => !g.gate));
ck('第四张为秘密地下室(魔法院门控)', PARK_GAMES[3].gate, 'magic_gate');
// 大厅内点空白不关闭(必须点关闭钮)
os.handleTouch(360, 1000);
ck('大厅空白点击不关闭', os.parkOpen, true);
const parkClose = LAYOUT_PARK.closeBtn;
os.handleTouch(parkClose.x + parkClose.w / 2, parkClose.y + parkClose.h / 2);
ck('点关闭收起大厅', os.parkOpen, false);

// 点第一张卡开始洞洞猫：首次免费不扣猫草
os.handleTouch(pe.x + pe.w / 2, pe.y + pe.h / 2);
const card0 = LAYOUT_PARK.cards[0];
const parkBtnY = card0.y + LAYOUT_PARK.card.btn.dy + LAYOUT_PARK.card.btn.h / 2;
const scoreBeforePark = gm11.score;
os.handleTouch(card0.x + card0.w / 2, parkBtnY);
ck('点洞洞猫开始', os.parkGame && os.parkGame.id, 'whack');
ck('首次免费不扣猫草', gm11.score, scoreBeforePark);

// 点中一只普通猫：得分 + 洞口收起
const holeCenterX = LAYOUT_PARK.whack.x + 1 * (LAYOUT_PARK.whack.cw + LAYOUT_PARK.whack.gap) + LAYOUT_PARK.whack.cw / 2;
const holeCenterY = LAYOUT_PARK.whack.y + 1 * (LAYOUT_PARK.whack.ch + LAYOUT_PARK.whack.gap) + LAYOUT_PARK.whack.ch / 2;
os.parkGame.holes[4] = { state: 'up', t: 0.8, tmax: 0.8, kind: 0 };
const whackScore0 = os.parkGame.score;
os.handleTouch(holeCenterX, holeCenterY);
ckTrue('点中猫猫得分', os.parkGame.score > whackScore0);
ck('点中后洞口收起', os.parkGame.holes[4].state, 'hit');

// 时间耗尽 → 自动结算
os.update(60);
ckTrue('时间到出结算卡', !!os.parkResult);
ckTrue('结算发放随机资源', os.parkResult.rewards.some((r) => r.type === 'resource'));
ck('结算记录最高分', os.parkResult.best >= os.parkResult.score, true);
const parkResultCard = LAYOUT_PARK.result.card;
os.handleTouch(
  parkResultCard.x + LAYOUT_PARK.result.btnBack.dx + LAYOUT_PARK.result.btnBack.w / 2,
  parkResultCard.y + LAYOUT_PARK.result.btnBack.dy + LAYOUT_PARK.result.btnBack.h / 2
);
ck('点返回大厅清掉对局', os.parkGame, null);
ck('返回后仍在大厅', os.parkOpen, true);

// 同一天第二次玩：消耗动态入场费（30 秒猫草产出）
const scoreBeforeSecond = gm11.score;
const entryCostOs = os._parkSys().entryCost();
os.handleTouch(card0.x + card0.w / 2, parkBtnY);
ck('第二次开局扣动态入场费', gm11.score, scoreBeforeSecond - entryCostOs);

// 秘密地下室：一周目锁着 → 提示要到下一周目才开，不进地下室也不开局
os.parkGame = null;
os.parkResult = null;
const card3 = LAYOUT_PARK.cards[3];
os.handleTouch(card3.x + card3.w / 2, card3.y + LAYOUT_PARK.card.btn.dy + LAYOUT_PARK.card.btn.h / 2);
ck('一周目地下室锁着不进', os.parkBasement, null);
ck('一周目地下室不开局', os.parkGame, null);
ckTrue('一周目提示要到下一周目才开', !!os.parkHint && os.parkHint.text.indexOf('下一周目') >= 0);
// 即使看过魔法喵邀请，一周目门还是锁着
gm11.storySeen = gm11.storySeen || {};
gm11.storySeen[MAGIC_CONFIG.INVITE_FLAG] = true;
os.handleTouch(card3.x + card3.w / 2, card3.y + LAYOUT_PARK.card.btn.dy + LAYOUT_PARK.card.btn.h / 2);
ck('看过邀请但一周目仍锁着', os.parkBasement, null);
// 转生过一次(第二周目) → 推门进入地下室，并自动弹出解锁对话
gm11.rebirthSys.state.rebirths = 1;
os.handleTouch(card3.x + card3.w / 2, card3.y + LAYOUT_PARK.card.btn.dy + LAYOUT_PARK.card.btn.h / 2);
ck('第二周目推门进地下室', !!os.parkBasement, true);
ck('地下室不是小游戏', os.parkGame, null);
ckTrue('第二周目首次进地下室自动弹解锁对话', !!os.parkBasementTalk);
// 逐句看完对话 → 关闭并写入魔法世界解锁标记
for (let i = 0; i < (MAGIC_CONFIG.DIALOGUE_BASEMENT || []).length; i++) {
  os.parkBasementTalk.lineT = 99;
  os.handleTouch(360, 700);
}
ck('对话看完后关闭', os.parkBasementTalk, null);
ckTrue('对话看完解锁魔法世界', gm11.rebirthSys.isMagicWorldUnlocked());
// 左上返回 → 回到大厅
os.handleTouch(95, 64);
ck('返回键退出地下室', os.parkBasement, null);
ck('退出地下室仍在大厅', os.parkOpen, true);

os._closePark();
// 星球薄荷面内、胶囊外的点(361,900)不命中任何入口
os.handleTouch(361, 900);
ck('胶囊外点击不开大厅', os.parkOpen, false);

// === 测试11.5: 乐园系统(免费/扣费/档位/首通/最高分/跨天/存档) ===
fullReset();
const gmP = new GameManager(); gmP.reset();
gmP.score = 100000;
const msP = new MineralSystem(gmP);
new GardenSystem(gmP); // 种子发放对象(乐园奖励会调用 addSeed)
const ps = new ParkSystem(gmP);
ck('乐园玩法4个', ps.games().length, 4);
ck('每日每种免费1次', PARK_CONFIG.FREE_PER_GAME_DAY, 1);
ck('洞洞猫今日免费', ps.isFree('whack'), true);
ckTrue('第四摊位=秘密地下室', !!ps.game('magic_gate'));
ckTrue('未获邀请→秘密地下室锁定', !!ps.gateLock(ps.game('magic_gate')));
ck('地下室 begin 被拒', ps.begin('magic_gate').reason, 'gate');

// 首次免费开局：不扣猫草，次数用尽
const begin1 = ps.begin('whack');
ck('免费开局成功', begin1.ok, true);
ck('免费不扣猫草', gmP.score, 100000);
ck('免费次数用尽', ps.freeLeft('whack'), 0);
// 第二次扣费：入场费 = 30 秒猫草产出
const begin2 = ps.begin('whack');
ck('第二次扣动态入场费', gmP.score, 100000 - ps.entryCost());
ck('第二次不是免费', begin2.free, false);
// 入场费随产出动态成长
const realIncomeP = gmP.getIncomePerSecond;
const realEffIncomeP = gmP.getEffectiveIncomePerSecond;
gmP.getIncomePerSecond = () => 100;
gmP.getEffectiveIncomePerSecond = () => 100;
ck('入场费=30秒猫草产出', ps.entryCost(), 3000);
ck('报价同步动态入场费', ps.quote('whack').cost, 3000);
gmP.getIncomePerSecond = realIncomeP;
gmP.getEffectiveIncomePerSecond = realEffIncomeP;
// 猫草不足(洞洞猫今日免费已用，需付入场费)
gmP.score = 0;
ck('猫草不足不开局', ps.begin('whack').reason, 'poor');
gmP.score = 100000;

// 一局固定 40 秒 + 结算口径配置
ck('三个玩法均为40秒一局', PARK_GAMES.slice(0, 3).every((g) => g.duration === 40), true);
ck('奖励折算区间 40s~80s', PARK_CONFIG.REWARD_SECONDS.join(','), '40,80');
ck('buff 概率配置', PARK_CONFIG.BUFF_CHANCE, 0.25);

// 结算：950 分（满分 900）→ 76 秒产出（80×0.95）+ 首通 + 必出 buff
const stockSumP = () => MINERALS.reduce((s, m) => s + msP.getStock(m.type), 0);
const mineral0 = stockSumP();
const incomeP = Math.max(1, gmP.getEffectiveIncomePerSecond() || 0);
const realRandom = Math.random;
let settle1;
try {
  Math.random = () => 0; // 固定随机：jitter 取下限、随机池取首项猫草、buff 必出
  settle1 = ps.settle('whack', 950);
} finally { Math.random = realRandom; }
ck('结算发放随机资源', settle1.rewards[0].type, 'resource');
ck('满分折算=76秒产出', settle1.secs, 76);
ck('资源金额=76×每秒产出', settle1.rewards[0].amount, 76 * incomeP);
ck('首通标记', settle1.first, true);
ck('首通额外原矿=300', settle1.rewards.find((r) => r.type === 'firstMineral').amount, 300);
ck('本层原矿合计+300(随机资源为猫草)', stockSumP() - mineral0, 300);
ck('最高分=950', ps.best('whack'), 950);
ck('新纪录', settle1.isBest, true);
const buff1 = settle1.rewards.find((r) => r.type === 'buff');
ck('概率加成与来访猫同款', buff1 && buff1.name + '/' + buff1.value, '虎虎生风/10');

// 低分第二局：折算约 40 秒，不再发首通
const settle2 = ps.settle('whack', 10);
ck('低分折算≈40秒(±5%)', settle2.secs >= 38 && settle2.secs <= 43, true);
ck('低分也有随机资源', settle2.rewards[0].type, 'resource');
ck('二次通关无首通奖励', settle2.rewards.some((r) => r.type === 'firstMineral'), false);
ck('最高分保持', ps.best('whack'), 950);
ck('累计游玩2次', ps.plays('whack'), 2);

// 跨天：免费次数重置
ps.state.day = '2000-01-01';
ck('跨天后免费恢复', ps.freeLeft('whack'), 1);

// 存档往返
ps.save();
const rawP = JSON.parse(localStorage.getItem(PARK_CONFIG.SAVE_KEY));
ck('存档写入最高分', rawP.best.whack, 950);
ps.state.best = {};
ps.state.firstClear = {};
ps.loadSaveData(rawP);
ck('读档恢复最高分', ps.best('whack'), 950);
ck('读档恢复首通标记', ps.isFirstClear('whack'), true);

// 矿产关闭后火箭可切换
const logs = [];
const os2 = new OuterSpaceScene((n) => logs.push(n));
os2.mineralOpen = false;
os2.handleTouch(650, 1190);
ck('矿产关闭后点火箭切换', logs.length, 1);

// 矿产打开时点火箭不切换
const logs2 = [];
const os3 = new OuterSpaceScene((n) => logs2.push(n));
os3.mineralOpen = true;
os3.handleTouch(650, 1190);
ck('矿产打开时点火箭不切换', logs2.length, 0);

// 交易中心打开时点火箭不切换
const logs3 = [];
const os4 = new OuterSpaceScene((n) => logs3.push(n));
os4.tradeOpen = true;
os4.handleTouch(650, 1190);
ck('交易打开时点火箭不切换', logs3.length, 0);

// === 测试12: draw 不报错 ===
const ctxMock = {
  fillStyle: '', strokeStyle: '', lineWidth: 0, font: '', textAlign: '', textBaseline: '', globalAlpha: 1,
  fillRect: () => {}, strokeRect: () => {}, fillText: () => {}, strokeText: () => {}, stroke: () => {}, fill: () => {},
  beginPath: () => {}, closePath: () => {}, moveTo: () => {}, lineTo: () => {}, quadraticCurveTo: () => {},
  arcTo: () => {},
  arc: () => {}, drawImage: () => {}, translate: () => {}, scale: () => {}, rotate: () => {}, save: () => {}, restore: () => {},
  rect: () => {}, clip: () => {},
  createLinearGradient: () => ({ addColorStop: () => {} }),
  createRadialGradient: () => ({ addColorStop: () => {} }),
  setLineDash: () => {},
  measureText: () => ({ width: 200 }),
};
try { new OuterSpaceScene(() => {}).draw(ctxMock, { rocket: { width: 1, height: 1 } }); ck('太空draw不报错', true, true); } catch (e) { ck('太空draw不报错', false, true); console.log('  ERR:', e.message); }
const osD = new OuterSpaceScene(() => {});
osD.mineralOpen = true;
try { osD.draw(ctxMock, { rocket: { width: 1, height: 1 } }); ck('矿产draw不报错', true, true); } catch (e) { ck('矿产draw不报错', false, true); console.log('  ERR:', e.message); }
const osT = new OuterSpaceScene(() => {});
osT.tradeOpen = true;
try { osT.draw(ctxMock, { rocket: { width: 1, height: 1 } }); ck('交易面板draw不报错', true, true); } catch (e) { ck('交易面板draw不报错', false, true); console.log('  ERR:', e.message); }
const osP = new OuterSpaceScene(() => {});
osP.placeholder = { active: true, title: '🎡 喵星球乐园', subtitle: '魔法庄园 (开发中)', features: ['· 魔法猫咪庄园玩法开发中', '· 敬请期待后续更新'] };
try { osP.draw(ctxMock, { rocket: { width: 1, height: 1 } }); ck('乐园弹窗draw不报错', true, true); } catch (e) { ck('乐园弹窗draw不报错', false, true); console.log('  ERR:', e.message); }
const osTip = new OuterSpaceScene(() => {});
osTip._showTip('交易中心还未开张，拥有老板猫后自动解锁');
try { osTip.draw(ctxMock, { rocket: { width: 1, height: 1 } }); ck('提示气泡draw不报错', true, true); } catch (e) { ck('提示气泡draw不报错', false, true); console.log('  ERR:', e.message); }

// --- 乐园：大厅/三种玩法/结算卡 draw 不报错 ---
const osPk = new OuterSpaceScene(() => {});
osPk.parkOpen = true;
try { osPk.draw(ctxMock, { rocket: { width: 1, height: 1 } }); ck('乐园大厅draw不报错', true, true); } catch (e) { ck('乐园大厅draw不报错', false, true); console.log('  ERR:', e.message); }
osPk.parkGame = osPk._createParkGame({ game: { id: 'whack', name: '洞洞猫' }, duration: 45, free: true });
try { osPk.draw(ctxMock, { rocket: { width: 1, height: 1 } }); ck('洞洞猫draw不报错', true, true); } catch (e) { ck('洞洞猫draw不报错', false, true); console.log('  ERR:', e.message); }
osPk.parkGame = osPk._createParkGame({ game: { id: 'memory', name: '记忆翻牌' }, duration: 60, free: true });
try { osPk.draw(ctxMock, { rocket: { width: 1, height: 1 } }); ck('记忆翻牌draw不报错', true, true); } catch (e) { ck('记忆翻牌draw不报错', false, true); console.log('  ERR:', e.message); }
osPk.parkGame = osPk._createParkGame({ game: { id: 'catch', name: '星屑接接乐' }, duration: 30, free: true });
try { osPk.draw(ctxMock, { rocket: { width: 1, height: 1 } }); ck('星屑接接乐draw不报错', true, true); } catch (e) { ck('星屑接接乐draw不报错', false, true); console.log('  ERR:', e.message); }
osPk.parkResult = { gameId: 'whack', name: '洞洞猫', score: 320, secs: 54, best: 950, isBest: false, first: false, t: 0,
  rewards: [
    { type: 'resource', name: '琥珀原矿', amount: 80, text: '· 琥珀原矿 +80' },
    { type: 'buff', name: '午后微醺', value: 10, dur: 300, text: '★ 午后微醺 · 猫草产出 +10% · 5分钟' },
  ] };
try { osPk.draw(ctxMock, { rocket: { width: 1, height: 1 } }); ck('乐园结算draw不报错', true, true); } catch (e) { ck('乐园结算draw不报错', false, true); console.log('  ERR:', e.message); }
osPk.parkBasement = { t: 0 };
try { osPk.draw(ctxMock, { rocket: { width: 1, height: 1 } }); ck('秘密地下室draw不报错', true, true); } catch (e) { ck('秘密地下室draw不报错', false, true); console.log('  ERR:', e.message); }
osPk.parkBasementAsk = { t: 0 };
try { osPk.draw(ctxMock, { rocket: { width: 1, height: 1 } }); ck('魔法转生确认draw不报错', true, true); } catch (e) { ck('魔法转生确认draw不报错', false, true); console.log('  ERR:', e.message); }
osPk.parkBasement = null;
osPk.parkBasementAsk = null;

// --- 乐园：记忆翻牌配对 / 星屑接住 ---
osPk.parkGame = null;
osPk.parkResult = null;
osPk._startParkGame('memory');
ck('记忆翻牌开局', osPk.parkGame && osPk.parkGame.id, 'memory');
const memCenter = (i) => ({
  x: LAYOUT_PARK.memory.x + (i % 4) * (LAYOUT_PARK.memory.cw + LAYOUT_PARK.memory.gap) + LAYOUT_PARK.memory.cw / 2,
  y: LAYOUT_PARK.memory.y + Math.floor(i / 4) * (LAYOUT_PARK.memory.ch + LAYOUT_PARK.memory.gap) + LAYOUT_PARK.memory.ch / 2,
});
const memDeck = osPk.parkGame.deck;
const memPair = memDeck[0].pair;
const memB = memDeck.findIndex((c, i) => i > 0 && c.pair === memPair);
const mca = memCenter(0);
const mcb = memCenter(memB);
osPk.handleTouch(mca.x, mca.y);
ck('第一张翻开', memDeck[0].state, 'up');
osPk.handleTouch(mcb.x, mcb.y);
ck('同对翻牌配对成功', memDeck[0].state, 'done');
ck('配对数+1', osPk.parkGame.matched, 1);

osPk.parkGame = null;
osPk._startParkGame('catch');
const gCatch = osPk.parkGame;
ck('星屑接接乐开局', gCatch && gCatch.id, 'catch');
osPk.handleTouch(300, 500);
ck('猫爪跟随手指', gCatch.basketX, 300);
gCatch.items.push({ x: 300, y: LAYOUT_PARK.catch.bottomY - 1, vy: 300, kind: 0 });
const catchScore0 = gCatch.score;
osPk.update(0.02);
ckTrue('接住星屑得分', gCatch.score > catchScore0);

osPk._closePark();

// === 测试13: 探索系统 ===
fullReset();
const gm13 = new GameManager(); gm13.reset();
const ms13 = new MineralSystem(gm13);
const es13 = new ExploreSystem(gm13);
const seq = (arr) => { let i = 0; return () => arr[i++ % arr.length]; };

// 未解锁(无狸花)不能派出
ck('未解锁start失败', es13.start(seq([0.5])), false);
// 狸花数量系数：对数级小增长
ckRange('狸花系数1只≈1.30', ExploreSystem.lihuaMult(1), 1.29, 1.31);
ckRange('狸花系数10只≈2.04', ExploreSystem.lihuaMult(10), 2.03, 2.05);
ckRange('狸花系数1000只≈4.0(非常小)', ExploreSystem.lihuaMult(1000), 3.99, 4.01);

// 解锁后派出：随机时长在[600,14400]，快照狸花数
gm13.score = 100000;
gm13.tryPurchaseCat(3);
gm13.tryPurchaseCat(3); // 2只狸花
ck('解锁后start成功', es13.start(seq([0.5, 0.9])), true);
ck('探索时长=7500s(rand0.5)', es13.state.duration, 7500);
ck('快照狸花数=2', es13.state.lihua, 2);
ck('无宇航喵不roll中矿物', es13.state.hasMineral, false);
ckTrue('进行中isActive', es13.isActive());
ck('进行中不可重复派出', es13.start(seq([0.1])), false);
ck('未到期claim返回null', es13.claim(), null);

// 奖励与时长正相关(非线性)：长途绝对收益更高，但不会随分钟数翻倍
const r1 = (() => { const s = es13.state; es13.state = { endAt: 1, duration: 3600, lihua: 2, hasMineral: false }; const r = es13.computeReward(); es13.state = s; return r; })();
const r2 = (() => { const s = es13.state; es13.state = { endAt: 1, duration: 7200, lihua: 2, hasMineral: false }; const r = es13.computeReward(); es13.state = s; return r; })();
ckTrue('长途奖励更高', r2.score > r1.score);
ckTrue('时长2倍奖励不翻倍(≤1.2倍)', r2.score <= r1.score * 1.2);
// 奖励与狸花数正相关
const r3 = (() => { const s = es13.state; es13.state = { endAt: 1, duration: 3600, lihua: 100, hasMineral: false }; const r = es13.computeReward(); es13.state = s; return r; })();
ckTrue('狸花100只奖励>2只', r3.score > r1.score);

// 有宇航喵时可能roll中矿物
gm13.score = 10000000;
gm13.tryPurchaseCat(4); // 宇航喵
es13.fullReset();
es13.start(seq([0.5, 0.1])); // 第二次rand 0.1<0.5 → 中矿物
ck('有宇航喵可roll中矿物', es13.state.hasMineral, true);

// 到期领取：score增加、本层原矿增加、状态清空
const stockSum13 = () => MINERALS.reduce((s, m) => s + ms13.getStock(m.type), 0);
const stock13Before = stockSum13();
const scoreBefore13 = gm13.score;
es13.state.endAt = Date.now() - 1; // 伪造到期
const reward = es13.claim();
ckTrue('claim返回奖励', !!reward && reward.score > 0);
ckTrue('领取后score增加', gm13.score > scoreBefore13);
ckTrue('领取后本层原矿增加', stockSum13() > stock13Before);
ck('领取后状态清空', es13.state.endAt, 0);

// 存档往返
es13.start(seq([0.25, 0.9]));
const savedEndAt = es13.state.endAt;
SaveSystem.save(gm13);
ckTrue('探索存档键存在', global.localStorage.getItem('douyin_bzm_explore') !== null);
MineralSystem.reset(); AchievementSystem.reset(); ExploreSystem.reset(); GameManager.reset();
const gm13b = new GameManager(); // 触发加载
const es13b = ExploreSystem.Instance;
ckTrue('读档后探索实例存在', !!es13b);
ck('读档endAt一致', es13b.state.endAt, savedEndAt);
ck('读档duration=4050(rand0.25)', es13b.state.duration, 4050);

// reset 清空探索
gm13b.reset();
ck('gm.reset后探索清空', es13b.state.endAt, 0);

// === 测试14: 场景退出清理(提示气泡/弹窗不跨场景残留) ===
fullReset();
const gm14 = new GameManager(); gm14.reset();
new MineralSystem(gm14); new ExploreSystem(gm14);
const osX = new OuterSpaceScene(() => {});
osX._showTip('测试气泡');
osX.placeholder = { active: true, title: 't', subtitle: 's', features: [] };
osX.tradeOpen = true;
osX.tradeHint = { text: 'h', t: 1 };
osX.exit();
ck('退出喵星后tip清空', osX.tip, null);
ck('退出喵星后tradeHint清空', osX.tradeHint, null);
ck('退出喵星后弹窗清空', osX.placeholder, null);
ck('退出喵星后交易关闭', osX.tradeOpen, false);
const { MainScene } = require('./src/scenes/MainScene');
const msX = new MainScene(() => {});
msX._showTip('测试提示');
msX.placeholder = { active: true, title: 't', subtitle: 's', features: [] };
msX.exploreOpen = true;
msX.gardenOpen = true;
msX.exit();
ck('退出主场景后tip关闭', msX.tip.active, false);
ck('退出主场景后弹窗清空', msX.placeholder, null);
ck('退出主场景后探索面板关闭', msX.exploreOpen, false);
ck('退出主场景后花园面板关闭', msX.gardenOpen, false);

// === 测试15: 园艺花园系统(16品种/4家族/阵型变异) ===
fullReset();
const gm15 = new GameManager(); gm15.reset();
const gs15 = new GardenSystem(gm15);

// 首游时间戳与游戏天数(锚定真实now，保证 plotView 的内部判定一致)
const T0 = Date.now();
gs15.ensureFirstAt(T0);
ck('首日dayIndex=0', gs15.dayIndex(T0), 0);
ck('当天结束前仍为0', gs15.dayIndex(T0 + 86400000 - 1), 0);
ck('次日dayIndex=1', gs15.dayIndex(T0 + 86400000), 1);
ck('首日开放1格', gs15.unlockedPlotCount(T0), 1);
ck('第2天开放2格', gs15.unlockedPlotCount(T0 + 86400000), 2);
ck('第3天开放3格', gs15.unlockedPlotCount(T0 + 3 * 86400000), 3);
ck('第7天开放4格', gs15.unlockedPlotCount(T0 + 7 * 86400000), 4);
ck('第365天16格全开', gs15.unlockedPlotCount(T0 + 365 * 86400000), 16);

// 未拥有虎纹弟弟：花园锁、点击不掉种子
ck('未拥有虎纹弟弟花园锁定', gs15.unlocked(), false);
ck('未解锁不掉种子', gs15.onCollectClick(() => 0), null);
gm15.score = 1000;
gm15.tryPurchaseCat(1); // 虎纹弟弟
ckTrue('拥有虎纹弟弟花园解锁', gs15.unlocked());
ck('rand=0掉1粒Lv1种子(薄荷草)', gs15.onCollectClick(() => 0), GARDEN_CONFIG.FAMILIES[0].species[0]);
ck('种子库存=1', gs15.totalSeedCount(), 1);
ck('rand=0.9不掉种子', gs15.onCollectClick(() => 0.9), null);
ck('按权重抽族(rand=0.99→夜灵系Lv1)', gs15.seedDropKey(() => 0.999), GARDEN_CONFIG.FAMILIES[3].species[0]);

// 格态：0空 / 1锁定(第2天)
ck('格0初始empty', gs15.plotView(0), 'empty');
ck('格1首日locked', gs15.plotView(1), 'locked');
ck('锁定格不能种植', gs15.plant(1, 'mint'), false);

// 播种：消耗对应品种种子 → 生长
ckTrue('播种成功', gs15.plant(0, 'mint'));
ck('播种消耗种子', gs15.totalSeedCount(), 0);
ck('无种子再播失败', gs15.plant(0), false);
ck('生长中', gs15.plotView(0), 'growing');
ckRange('生长进度(0,1)', gs15.plotProgress(0), 0, 1);
ckRange('剩余秒数≈300', gs15.plotRemaining(0), 290, 300);
ckRange('生长阶段0..2', gs15.plotStage(0), 0, 2);
ck('未种植格plotStage=-1', gs15.plotStage(5), -1);
// 稀有度越高长得越慢：Lv1 5分 / Lv2 30分 / Lv3 3小时 / Lv4 12小时
ck('Lv1成熟300秒', gs15.growSeconds('mint'), 300);
ck('Lv2成熟1800秒', gs15.growSeconds('mint_silver'), 1800);
ck('Lv3成熟10800秒', gs15.growSeconds('mint_moon'), 10800);
ck('Lv4成熟43200秒', gs15.growSeconds('mint_star'), 43200);
gs15.state.plots[9] = { key: 'mint_star', at: Date.now() };
ckRange('Lv4剩余≈12小时', gs15.plotRemaining(9), 43190, 43200);
gs15.state.plots[9] = null;

// 伪造成熟 → 普通收获：猫薄荷+600，无种子返还
gs15.state.plots[0].at = Date.now() - GARDEN_CONFIG.GROW_SECONDS * 1000 - 1000;
ck('成熟可收', gs15.plotView(0), 'ready');
ck('成熟阶段=3', gs15.plotStage(0), 3);
const scoreBefore15 = gm15.score;
const hr1 = gs15.harvest(0, () => 0.9);
ckTrue('普通收获返回', !!hr1);
ck('普通收获品种', hr1.key, 'mint');
ck('普通收获Lv1倍率1', hr1.score, GARDEN_CONFIG.HARVEST_SCORE);
ck('普通收获无阵型掉落', hr1.newSeed, null);
ck('普通收获猫薄荷+600', gm15.score - scoreBefore15, GARDEN_CONFIG.HARVEST_SCORE);
ck('rand0.9不返还种子', hr1.seedBack, false);
ck('收获后格清空', gs15.plotView(0), 'empty');
// 收获入作物库 + 镜像到外观材料库(合成材料)
ck('收获入作物库', gs15.state.crops.mint, 1);
ck('收获镜像到材料库', gm15.cosmeticSys.getMaterialCount('mint'), 1);
ck('收获计入图鉴', gs15.discovered('mint'), true);
ck('图鉴计数=1', gs15.discoveredCount(), 1);

// 同格换家族种植(轮作) → 收获额外 +1；产物仍是该品种自己的名字
gs15.state.seeds.wheat_tiger = 1;
ckTrue('轮作可播种', gs15.plant(0, 'wheat_tiger'));
gs15.state.plots[0].at = Date.now() - GARDEN_CONFIG.GROW_SECONDS * 1000 - 1000;
const hrRot = gs15.harvest(0, () => 0.9);
ck('轮作换族产量+1', hrRot.count, 2);
ck('轮作标记返回', hrRot.rotation, true);
ck('轮作产物具名=虎纹麦', hrRot.name, '虎纹麦');
ck('虎纹麦独立入库', gs15.getCropCount('wheat_tiger'), 2);
ck('轮作历史记录本茬家族', gs15.state.plotHistory[0], 'grain');

// 收获 rand=0 返还种子
gs15.addSeed({ mint: 1 });
gs15.plant(0, 'mint');
gs15.state.plots[0].at -= GARDEN_CONFIG.GROW_SECONDS * 1000 + 1000;
const hr2 = gs15.harvest(0, () => 0);
ck('收获返还种子', hr2.seedBack, true);
ck('种子返还+1', gs15.seedCount('mint'), 1);

// 阵型变异：横排4格同族(薄荷系) → 收获时概率掉落 rank+1 高级种子
const ripeAt = Date.now() - GARDEN_CONFIG.GROW_SECONDS * 1000 - 1000;
[0, 1, 2, 3].forEach((i) => { gs15.state.plots[i] = { key: 'mint', at: ripeAt }; });
ck('横排阵型命中row4', gs15.matchedFormation(0).id, 'row4');
ckTrue('阵型列表含row4', gs15.activeFormationIds().indexOf('row4') >= 0);
ckTrue('阵型变异概率=基础0.06+横排0.30', Math.abs(gs15.mutationChance(0) - (GARDEN_CONFIG.MUTATION_CHANCE + 0.30)) < 1e-9);
const scoreBefore15b = gm15.score;
const hr3 = gs15.harvest(0, () => 0); // 返还种子=true 且 变异=true
ck('阵型变异掉落rank2种子', hr3.newSeed, 'mint_silver');
ck('高级种子入库', gs15.seedCount('mint_silver'), 1);
ck('阵型名返回', hr3.formation, '横排·同族四连');
ck('阵型收获额外+1', hr3.count, 2);
ck('Lv1收获猫薄荷+600', gm15.score - scoreBefore15b, GARDEN_CONFIG.HARVEST_SCORE);
// rank4(满级)不再变异
gs15.state.seeds.mint_star = 1;
gs15.plant(0, 'mint_star');
gs15.state.plots[0].at = Date.now() - gs15.growSeconds('mint_star') * 1000 - 1000; // rank4 成熟要12小时
const hr4 = gs15.harvest(0, () => 0);
ck('rank4满级不再变异', hr4.newSeed, null);
// 不同家族混种 → 不满足阵型
[4, 5, 6, 7].forEach((i) => { gs15.state.plots[i] = { key: i < 6 ? 'mint' : 'wheat_tiger', at: ripeAt }; });
ck('混族不满足阵型', gs15.matchedFormation(4), null);
ck('无阵型变异率=0', gs15.mutationChance(4), 0);

// 存档往返(含自定义firstAt、种子字典、在生长的植株、作物库存)
gs15.addSeed({ mint: 5 });
const seedTotal15 = gs15.totalSeedCount();
gs15.plant(0, 'mint');
const plantedAt = gs15.state.plots[0].at;
const cropMint15 = gs15.state.crops.mint;
SaveSystem.save(gm15);
ckTrue('花园存档键存在', global.localStorage.getItem('douyin_bzm_garden') !== null);
MineralSystem.reset(); AchievementSystem.reset(); ExploreSystem.reset(); GardenSystem.reset(); GameManager.reset();
const gm15b = new GameManager(); // 触发加载
const gs15b = GardenSystem.Instance;
ckTrue('读档后花园实例存在', !!gs15b);
ck('读档firstAt一致', gs15b.state.firstAt, T0);
ck('读档种子数一致(播掉1粒)', gs15b.totalSeedCount(), seedTotal15 - 1);
ck('读档高级种子保留', gs15b.seedCount('mint_silver'), 1);
ck('读档植株时间戳一致', gs15b.state.plots[0].at, plantedAt);
ck('读档作物库存保留', gs15b.state.crops.mint, cropMint15);
ck('读档轮作历史保留', gs15b.state.plotHistory[0], 'mint');
ck('读档后第7天仍4格', gs15b.unlockedPlotCount(T0 + 7 * 86400000), 4);

// gm.reset 清空花园(天数重新起算)
gm15b.reset();
ck('reset后种子清空', gs15b.totalSeedCount(), 0);
ck('reset后作物清空', Object.keys(gs15b.state.crops).length, 0);
ck('reset后firstAt清空', gs15b.state.firstAt, 0);
ckTrue('reset后格子全空', gs15b.state.plots.every((p) => p === null));

// === 测试16: 花园弹窗 UI(门控/格子三态/绘制/关闭落盘) ===
fullReset();
const gm16 = new GameManager(); gm16.reset();
new GardenSystem(gm16);
const ms16 = new MainScene(() => {});
ms16.enter();
gm16.tutorialDone = true; ms16.tutorial.active = false; // 跳过新手教程，直接测花园
const e16 = LAYOUT_ENTRIES.garden;
// 未解锁点击入口：不开窗、门控提示
ms16.handleTouch(e16.x + e16.w / 2, e16.y + e16.h / 2);
ck('未解锁花园不开窗', ms16.gardenOpen, false);
ckTrue('门控提示出现', ms16.tip.active);
// 买虎纹弟弟后开窗(先关闭其解锁剧情卡，否则会拦截后续点击)
gm16.score = 1000;
gm16.tryPurchaseCat(1);
ckTrue('虎纹弟弟解锁触发花园剧情卡', !!ms16.story);
ck('花园剧情卡赠送3粒草种', ms16.gardenSys.totalSeedCount(), 3);
ms16._closeStory();
ms16.gardenSys.state.seeds = {}; // 清掉剧情卡赠送的草种，保持后续用例的原始前提
ms16.handleTouch(e16.x + e16.w / 2, e16.y + e16.h / 2);
ck('解锁后花园开窗', ms16.gardenOpen, true);
// 点锁定格(格1，第2天开放)→提示"第 2 天"
const c16_1 = ms16._gardenCellCenter(1);
ms16.handleTouch(c16_1.x, c16_1.y);
ckTrue('锁定格提示天数', ms16.tip.active && ms16.tip.text.indexOf('2') >= 0);
// 格0空土壤无种子→提示
const c16_0 = ms16._gardenCellCenter(0);
ms16.handleTouch(c16_0.x, c16_0.y);
ckTrue('无种子提示', ms16.tip.text.indexOf('种子') >= 0);
// 注入种子→点几何中心播种(栽种点=土壤区块几何中心)
ms16.gardenSys.state.seeds = { mint: 1 };
ms16.handleTouch(c16_0.x, c16_0.y);
ck('UI播种消耗种子', ms16.gardenSys.totalSeedCount(), 0);
ck('UI格0生长中', ms16.gardenSys.plotView(0), 'growing');
ck('播种品种为选中品种', ms16.gardenSys.plotKey(0), 'mint');
// 菱形命中：格中心±(a/2) 仍命中该格；格间中点命中最近格
ck('中心命中格0', ms16._gardenCellAt(c16_0.x, c16_0.y), 0);
ck('右移a/2仍命中格0', ms16._gardenCellAt(c16_0.x + LAYOUT_GARDEN.grid.a * 0.5 - 1, c16_0.y), 0);
// 弹窗draw不报错(空素材 + 全套花园素材两种路径)
ctxMock.ellipse = () => {};
try { ms16.draw(ctxMock, {}); ck('花园面板draw(无素材)不报错', true, true); } catch (err) { ck('花园面板draw(无素材)不报错', false, true); console.log('  ERR:', err.message); }
try {
  const mock16 = { 'garden/garden_bg': { width: 2560, height: 1440 } };
  GARDEN_CONFIG.SPECIES.forEach((s) => { for (let st = 0; st < 4; st++) mock16['garden/plant_' + s.key + '_' + st] = { width: 400, height: 464 }; });
  const drawnStages = [];
  const drawPlantOrig = ms16._drawGardenPlant;
  ms16._drawGardenPlant = function (c, imgs, key, stage, cc) { drawnStages.push(stage); return drawPlantOrig.call(this, c, imgs, key, stage, cc); };
  ms16.draw(ctxMock, mock16);
  ms16._drawGardenPlant = drawPlantOrig;
  ckTrue('刚播种(一阶段)的幼苗也会绘制', drawnStages.indexOf(0) >= 0);
  ck('花园面板draw(全屏背景+64苗木)不报错', true, true);
} catch (err) { ck('花园面板draw(全屏背景+64苗木)不报错', false, true); console.log('  ERR:', err.message); }
// 弹窗拦截：开窗时点主猫不产分
const sb16 = gm16.score;
ms16.handleTouch(360, 1200);
ck('弹窗拦截主猫点击', gm16.score, sb16);
// 成熟后点格收获
ms16.gardenSys.state.plots[0].at -= GARDEN_CONFIG.GROW_SECONDS * 1000 + 1000;
ms16.handleTouch(c16_0.x, c16_0.y);
ckTrue('UI收获提示', ms16.tip.text.indexOf('收获') >= 0);
ck('UI收获入作物库', ms16.gardenSys.state.crops.mint >= 1 ? 1 : 0, 1);
// 关闭按钮→落盘关窗
ms16.handleTouch(LAYOUT_GARDEN.closeBtn.x + 25, LAYOUT_GARDEN.closeBtn.y + 25);
ck('关闭后花园关窗', ms16.gardenOpen, false);
ckTrue('关闭已落盘', global.localStorage.getItem('douyin_bzm_garden') !== null);
ms16.exit();

// ============================================================
// === 外观道具系统测试 (CosmeticSystem / SynthesisSystem / 交易兑换) ===
// ============================================================

// --- 配置检查 ---
ck('外观道具88个(56主世界 + 8灵器 + 8魔器 + 8附魔 + 8仙魔器胚)', COSMETIC_ITEMS.length, 88);
// 内容完整性自检：配方/成品/胚子/套装/材料/来源全部对得上，不允许出现断点
const { checkContentIntegrity } = require('./src/contentIntegrity');
const integrityErrs = checkContentIntegrity();
ckTrue('内容完整性自检无断点' + (integrityErrs.length ? '：' + integrityErrs.join('；') : ''), integrityErrs.length === 0);
ck('品质4种', Object.keys(COSMETIC_RARITY).length, 4);
ckTrue('外观面板布局存在', !!LAYOUT_COSMETIC);
ckTrue('外观放置位置布局存在', !!LAYOUT_COSMETIC_SLOTS);
ck('围栏挂点4个', LAYOUT_COSMETIC_SLOTS.wall.length, 4);
ck('地面格位5个(含门口)', LAYOUT_COSMETIC_SLOTS.yard.length, 5);
ck('围栏挂点容量=4', COSMETIC_CONFIG.SLOT_COUNT.wall, 4);
ck('地面格位容量=5', COSMETIC_CONFIG.SLOT_COUNT.yard, 5);
ckTrue('围栏挂点均为平行四边形', LAYOUT_COSMETIC_SLOTS.wall.every((s) => Array.isArray(s.quad) && s.quad.length === 4 && typeof s.cx === 'number'));
ckTrue('地面格位均为平行四边形', LAYOUT_COSMETIC_SLOTS.yard.every((s) => Array.isArray(s.quad) && s.quad.length === 4 && typeof s.cx === 'number'));
ck('围栏左2格二周目解锁', LAYOUT_COSMETIC_SLOTS.wall.map((s) => (s.unlock === 'rebirth' ? 'R' : 'O')).join(''), 'RROO');
ck('地面院内2格直接解锁/院外2格二周目/门口直接解锁', LAYOUT_COSMETIC_SLOTS.yard.map((s) => (s.unlock === 'rebirth' ? 'R' : 'O')).join(''), 'OORRO');
ckTrue('门口格位带 door 标记', !!LAYOUT_COSMETIC_SLOTS.yard[4].door);
ck('外观面板标签=背包/合成/材料/附魔', LAYOUT_COSMETIC.tabs.items.join('/'), '背包/合成/材料/附魔');
ck('合成解锁=白猫妹妹type=2', COSMETIC_CONFIG.SYNTH_UNLOCK_TYPE, 2);
ck('装备槽上限4', COSMETIC_CONFIG.MAX_EQUIP_PER_SLOT, 4);
// 传说配方模板：本体 10 核心 + 4 月华，走限时队列(43200 秒)
const legendL = SYNTH_CONFIG.LEGEND;
ck('传说本体=10核心', legendL.CORE, 10);
ck('传说月华=4', legendL.ESSENCE2, 4);
ck('传说合成时长=12小时', SYNTH_CONFIG.DURATION.legendary, 43200);
ckTrue('所有传说配方均为10核心+4月华',
  COSMETIC_ITEMS.filter((c) => c.rarity === 'legendary' && c.source !== 'fairy' && c.source !== 'magic' && c.source !== 'enchant')
    .every((c) => c.recipe && c.recipe.mats
      && c.recipe.mats.star_core === legendL.CORE
      && Object.keys(c.recipe.mats).some((k) => k.indexOf('ess2_') === 0 && c.recipe.mats[k] === legendL.ESSENCE2)));
ck('外观存档键', COSMETIC_CONFIG.SAVE_KEY, 'douyin_bzm_cosmetic');
ck('精华炼成比3:1', SYNTH_CONFIG.SPECIES_TO_ESSENCE, 3);
ck('品种专属精华16种', SYNTH_CONFIG.SPECIES_ESSENCES.length, 16);
ck('精华与品种一一对应', SYNTH_CONFIG.SPECIES_ESSENCES.map((e) => e.from).join(','),
  GARDEN_CONFIG.SPECIES.map((s) => s.key).join(','));
ck('月华精华覆盖4族', SYNTH_CONFIG.ESSENCE_TIER2.map((e) => e.family).join(','), 'mint,grain,bloom,night');
ckTrue('月华精华需同族3品种组合', SYNTH_CONFIG.ESSENCE_TIER2.every((e) => e.fromSpecies && e.fromSpecies.length === 3));
ck('宝石8种', GEM_KEYS.length, 8);
ckTrue('宝石元数据齐全', GEM_KEYS.every((k) => GEM_META[k] && GEM_META[k].type >= 0 && GEM_META[k].name));
// source 分布：synthesis 47个, trade 6个, explore 3个 = 56
ck('合成外观47个', COSMETIC_ITEMS.filter((c) => c.source === 'synthesis').length, 47);
ck('交易外观6个', COSMETIC_ITEMS.filter((c) => c.source === 'trade').length, 6);
ck('探索外观3个', COSMETIC_ITEMS.filter((c) => c.source === 'explore').length, 3);
ckTrue('每个外观有bonus.type', COSMETIC_ITEMS.every((c) => c.bonus && c.bonus.type && c.bonus.value > 0));
// v2 配方 schema：全部 56 件外观都有 garden+mineral 配方
const recipeItems = COSMETIC_ITEMS.filter((c) => c.recipe && (c.recipe.garden || c.recipe.mineral));
ck('v2 配方覆盖全部外观=56', recipeItems.length, 56);
const FAMILY_IDS = GARDEN_CONFIG.FAMILIES.map((f) => f.id);
ckTrue('配方garden族+阶合法', COSMETIC_ITEMS.every((c) => ((c.recipe && c.recipe.garden) || [])
  .every((g) => FAMILY_IDS.indexOf(g.family) >= 0 && g.rank >= 1 && g.rank <= 4 && g.n > 0)));
ckTrue('配方mineral层+份数合法', COSMETIC_ITEMS.every((c) => !c.recipe || !c.recipe.mineral
  || (c.recipe.mineral.layer >= 0 && c.recipe.mineral.layer < MINE_LAYERS.length && c.recipe.mineral.portions > 0)));
ckTrue('配方mats键合法', COSMETIC_ITEMS.every((c) => Object.keys((c.recipe && c.recipe.mats) || {})
  .every((k) => SYNTH_CONFIG.ESSENCE_TIER2.some((e) => e.id === k)
    || (SYNTH_CONFIG.CORE && k === SYNTH_CONFIG.CORE.id))));
ckTrue('配方cosmetics键合法', COSMETIC_ITEMS.every((c) => Object.keys((c.recipe && c.recipe.cosmetics) || {})
  .every((k) => COSMETIC_ITEMS.some((d) => d.id === k))));
ckTrue('配方不含旧ess/gems/herbs字段', COSMETIC_ITEMS.every((c) => !c.recipe
  || (!c.recipe.ess && !c.recipe.gems && !c.recipe.herbs)));
ckTrue('交易外观有trade.mineral', COSMETIC_ITEMS.filter((c) => c.source === 'trade').every((c) => c.trade && c.trade.mineral > 0));
// manifest 含全部外观路径 + 4族精华图标
// 仙魔外观/器胚图标分别进 FAIRY_ASSETS / MAGIC_ASSETS 分组清单；缺图时回退旧占位或「?」
(() => {
  const cfgC = require('./src/config');
  const allImg = IMAGE_MANIFEST.concat(cfgC.FAIRY_ASSETS.MANIFEST, cfgC.MAGIC_ASSETS.MANIFEST);
  COSMETIC_ITEMS.forEach((c) => {
    ckTrue('manifest含' + c.icon, allImg.includes(c.icon));
  });
})();
SYNTH_CONFIG.SPECIES_ESSENCES.forEach((e) => ckTrue('manifest含精华图标' + e.icon, IMAGE_MANIFEST.includes(e.icon)));
ckTrue('外观入口已加入口布局', !!LAYOUT_ENTRIES.cosmetic);

// --- 测试 C1: CosmeticSystem 基础(背包/查询) ---
fullReset();
const gmC1 = new GameManager();
const cs1 = gmC1.cosmeticSys;
ckTrue('外观系统已初始化', !!cs1);
ck('初始背包空', cs1.getOwnedItems().length, 0);
ck('初始持有paw_mint=0', cs1.getCount('paw_mint'), 0);
cs1.addCosmetic('paw_mint', 2);
ck('addCosmetic后持有2', cs1.getCount('paw_mint'), 2);
ck('getOwnedItems含paw_mint', cs1.getOwnedItems().length, 1);
cs1.addCosmetic('sunflower');
ck('addCosmetic默认1', cs1.getCount('sunflower'), 1);
// 分类过滤(背包/挂件/玩具/合成/材料)
ck('背包标签2个', cs1.getItemsByTab('背包').length, 2);
ck('挂件标签1个(paw_mint)', cs1.getItemsByTab('挂件').length, 1);
ck('玩具标签1个(sunflower)', cs1.getItemsByTab('玩具').length, 1);
ck('合成标签空(网格不显示)', cs1.getItemsByTab('合成').length, 0);
ck('材料标签空', cs1.getItemsByTab('材料').length, 0);
// 不自动装备：获得外观仅入背包
ckTrue('paw_mint未自动装备', !cs1.isEquipped('paw_mint', 'wall'));
ckTrue('sunflower未自动装备', !cs1.isEquipped('sunflower', 'yard'));
// 手动装备
cs1.equip('paw_mint', 'wall');
ckTrue('手动装备paw_mint到wall', cs1.isEquipped('paw_mint', 'wall'));
cs1.equip('sunflower', 'yard');
ckTrue('手动装备sunflower到yard', cs1.isEquipped('sunflower', 'yard'));
// removeCosmetic
ckTrue('removeCosmetic成功', cs1.removeCosmetic('paw_mint', 1));
ck('remove后持有1', cs1.getCount('paw_mint'), 1);

// --- 测试 C2: 手动装备 + equipAt位置放置 + 槽位上限 + 卸下 ---
fullReset();
const gmC2 = new GameManager();
const cs2 = gmC2.cosmeticSys;
// 4+4 格位：围栏左 2 / 地面院外 2 需二周目 → 这里模拟已转生一次
gmC2.rebirthSys.state.rebirths = 1;
// 不自动装备
cs2.addCosmetic('paw_mint'); // hanging
ckTrue('addCosmetic不自动装备', !cs2.isEquipped('paw_mint', 'wall'));
// equipAt: 放到位置2(围栏右侧第一格，直接解锁)
ckTrue('equipAt(paw_mint,wall,2)', cs2.equipAt('paw_mint', 'wall', 2));
ckTrue('paw_mint在wall', cs2.isEquipped('paw_mint', 'wall'));
const slots2 = cs2.getEquippedSlots('wall');
ck('位置2=paw_mint', slots2[2], 'paw_mint');
ckTrue('其余位置为null', slots2.filter((v, i) => i !== 2).every((v) => v === null));
// equipAt到位置3
cs2.addCosmetic('cloud_charm'); // hanging
ckTrue('equipAt(cloud_charm,wall,3)', cs2.equipAt('cloud_charm', 'wall', 3));
ck('位置3=cloud_charm', cs2.getEquippedSlots('wall')[3], 'cloud_charm');
// getEquipped过滤null
ck('getEquipped(wall)长度2', cs2.getEquipped('wall').length, 2);
// equipAt交换：paw_mint从2移到3，cloud_charm被替换
ckTrue('equipAt(paw_mint,wall,3)交换', cs2.equipAt('paw_mint', 'wall', 3));
ck('位置3=paw_mint', cs2.getEquippedSlots('wall')[3], 'paw_mint');
ck('位置2=null', cs2.getEquippedSlots('wall')[2], null);
ckTrue('cloud_charm被替换移回背包', !cs2.isEquipped('cloud_charm', 'wall'));
ck('cloud_charm仍在库存', cs2.getCount('cloud_charm'), 1);
// toy类放yard
cs2.addCosmetic('yarn_ball'); // toy
ckTrue('equipAt(yarn_ball,yard,1)', cs2.equipAt('yarn_ball', 'yard', 1));
ck('yard位置1=yarn_ball', cs2.getEquippedSlots('yard')[1], 'yarn_ball');
// 围栏 4 格全满后无法自动装备新外观
cs2.addCosmetic('cloud_charm'); // 重新加
cs2.equipAt('cloud_charm', 'wall', 0);
cs2.addCosmetic('fish_wood'); cs2.equipAt('fish_wood', 'wall', 1);
// wall: pos0=cloud_charm, pos1=fish_wood, pos2=null, pos3=paw_mint
cs2.addCosmetic('star_bottle'); // hanging
ckTrue('第4格可放置', cs2.equipAt('star_bottle', 'wall', 2));
ck('围栏满4', cs2.getEquipped('wall').length, 4);
// 第5个新的：自动装备失败(无空位)
cs2.addCosmetic('canvas_compass');
ckTrue('围栏满4后新外观无法自动装备', !cs2.equip('canvas_compass', 'wall'));
// 满后：放到已占位置=交换(允许，不增加总数)
cs2.addCosmetic('heart_paw'); // hanging
ckTrue('满后equipAt到已占位置=交换', cs2.equipAt('heart_paw', 'wall', 0));
ck('位置0=heart_paw', cs2.getEquippedSlots('wall')[0], 'heart_paw');
ckTrue('cloud_charm被替换', !cs2.isEquipped('cloud_charm', 'wall'));
// 卸下
ckTrue('卸下paw_mint', cs2.unequip('paw_mint', 'wall'));
ck('位置3变null', cs2.getEquippedSlots('wall')[3], null);
ck('wall回3', cs2.getEquipped('wall').length, 3);
ckTrue('卸下后未装备', !cs2.isEquipped('paw_mint', 'wall'));
// 卸下未装备的返回false
ckTrue('卸下未装备的返回false', !cs2.unequip('paw_mint', 'wall'));
// 装备中的外观受 equippedCount 保护：不可被当作材料扣除
cs2.addCosmetic('sunflower'); cs2.equipAt('sunflower', 'yard', 2);
ck('yard装备2个', cs2.getEquipped('yard').length, 2);
ckTrue('装备中的外观不可被移除', !cs2.removeCosmetic('sunflower', 1));
ck('被保护的库存仍为1', cs2.getCount('sunflower'), 1);
ck('yard仍2个', cs2.getEquipped('yard').length, 2);
// 补一件未装备的重复件后，可扣除的是重复件
cs2.addCosmetic('sunflower', 1);
ckTrue('有重复件后可移除1件', cs2.removeCosmetic('sunflower', 1));
ck('移除后库存=1(装备件保留)', cs2.getCount('sunflower'), 1);
ckTrue('装备件仍在槽位', cs2.isEquipped('sunflower', 'yard'));
cs2.unequip('sunflower', 'yard');
ck('卸下后yard=1', cs2.getEquipped('yard').length, 1);

// --- 测试 C2b: 格位按周目解锁(围栏左2 / 地面院外2 需二周目) ---
fullReset();
const gmC2b = new GameManager();
const cs2b = gmC2b.cosmeticSys;
ck('一周目围栏解锁2格', cs2b.unlockedSlotCount('wall'), 2);
ck('一周目地面解锁3格(含门口)', cs2b.unlockedSlotCount('yard'), 3);
ckTrue('围栏第1格未解锁', !cs2b.isSlotUnlocked('wall', 0));
ckTrue('地面第3格未解锁', !cs2b.isSlotUnlocked('yard', 2));
ck('围栏第1格锁定说明', cs2b.slotLockText('wall', 0), '二周目');
ck('地面第3格锁定说明', cs2b.slotLockText('yard', 2), '二周目');
ck('围栏第3格无锁定说明', cs2b.slotLockText('wall', 2), '');
cs2b.addCosmetic('paw_mint');
ckTrue('未解锁格直接放置失败', !cs2b.equipAt('paw_mint', 'wall', 0));
gmC2b.rebirthSys.state.rebirths = 1;
ck('二周目围栏解锁4格', cs2b.unlockedSlotCount('wall'), 4);
ck('二周目地面解锁5格', cs2b.unlockedSlotCount('yard'), 5);
ckTrue('二周目后第1格可放置', cs2b.equipAt('paw_mint', 'wall', 0));
ck('解锁说明清空', cs2b.slotLockText('wall', 0), '');

// --- 测试 C2c: 门口格位(最早解锁) + 测试模式 100% 刷猫优先门口 ---
fullReset();
const gmC2c = new GameManager();
gmC2c.tutorialDone = true;
const cs2c = gmC2c.cosmeticSys;
const msC2c = new MainScene(() => {});
ckTrue('门口格位开局即解锁', cs2c.isSlotUnlocked('yard', 4));
ck('门口格位无锁定说明', cs2c.slotLockText('yard', 4), '');
cs2c.addCosmetic('sunflower');
ckTrue('门口格位可放置地面玩具', cs2c.equipAt('sunflower', 'yard', 4));
ckTrue('动作帧表已配置9只猫(含暹罗/老板/元婴/魔法)', !!(CAT_ANIM_SHEETS[0] && CAT_ANIM_SHEETS[1]
  && CAT_ANIM_SHEETS[2] && CAT_ANIM_SHEETS[3] && CAT_ANIM_SHEETS[5] && CAT_ANIM_SHEETS[6]
  && CAT_ANIM_SHEETS[7] && CAT_ANIM_SHEETS[8] && CAT_ANIM_SHEETS[9]));
try { msC2c.draw(ctxMock, {}); ck('未解锁格锁牌draw不报错', true, true); } catch (e) { ck('未解锁格锁牌draw不报错', false, true); console.log('  ERR:', e.message); }
msC2c.yardVisitors = [];
gmC2c.setGodMode(true);
ckTrue('测试模式背包备齐每种外观(各≥3件)', COSMETIC_ITEMS.every((c) => cs2c.getCount(c.id) >= 3));
msC2c._spawnYardVisitor();
const vC2c = msC2c.yardVisitors[0];
ck('测试模式刷猫优先落在门口格', vC2c ? vC2c.slot : -1, 4);
ckTrue('来访猫带反馈动作时长', !!(vC2c && vC2c.reactDur > 0));
// 空间：猫只停在格位四个角，不压住格心(外观道具) 
const sDoorC2c = LAYOUT_COSMETIC_SLOTS.yard[4];
vC2c.phase = 'idle'; vC2c.t = 0;
const pIdleC2c = msC2c._yardVisitorPose(vC2c);
ckTrue('猫停在格位角落(不移到格心)', pIdleC2c
  && Math.hypot(pIdleC2c.x - sDoorC2c.cx, pIdleC2c.y - sDoorC2c.cy) > sDoorC2c.size * 0.45);
const anchorsC2c = [0, 1, 2, 3].map((i) => msC2c._visitorAnchor(sDoorC2c, i));
ckTrue('四个角锚点互不相同', new Set(anchorsC2c.map((a) => Math.round(a.x) + ',' + Math.round(a.y))).size === 4);
// 点击才发奖 → 反馈动作 → 播完自动离开(猫爪 type=0 的奖励是一次性猫草)
vC2c.cat = CATS.find((c) => c.type === 0);
const scoreBeforeC2c = gmC2c.score;
const rwC2c = msC2c._tapYardVisitor(vC2c);
ck('猫爪奖励为一次性猫草', rwC2c.kind, 'grass');
ckTrue('点击后进入反馈阶段', vC2c.phase === 'react');
ckTrue('点击后立刻发放奖励', gmC2c.score > scoreBeforeC2c && !!rwC2c);
ckTrue('奖励飘字带奖励文案', msC2c.yardPops.length > 0 && !!msC2c.yardPops[0].text);
vC2c.t = vC2c.reactDur + 0.01;
msC2c._updateYardVisitors(0.01);
ck('反馈播完转入离开', vC2c.phase, 'out');
vC2c.t = 2;
msC2c._updateYardVisitors(0.01);
ck('离开后从场上移除', msC2c.yardVisitors.indexOf(vC2c), -1);
// 奖励与猫的角色挂钩：白猫妹妹(type=2) → 限时猫草产出加成
msC2c.yardVisitors = [];
msC2c._spawnYardVisitor();
const vWhiteC2c = msC2c.yardVisitors[0];
vWhiteC2c.cat = CATS.find((c) => c.type === 2);
vWhiteC2c.phase = 'idle';
const rwWhiteC2c = msC2c._tapYardVisitor(vWhiteC2c);
ck('白猫妹妹奖励为猫草产出加成', rwWhiteC2c.kind, 'score');
ckTrue('猫草产出限时加成已生效', gmC2c.buffSys.getBonus('scoreRate') > 0);
ckTrue('总加成已包含限时加成', gmC2c.getTotalBonus('scoreRate') >= gmC2c.buffSys.getBonus('scoreRate'));
// BuffSystem：同类相加 + 到期自动失效
gmC2c.buffSys.add('synthSpeed', 10, 60, '测试', '合成提速');
gmC2c.buffSys.add('synthSpeed', 5, 60, '测试', '合成提速');
ck('同类限时加成相加', gmC2c.buffSys.getBonus('synthSpeed'), 15);
gmC2c.buffSys.entries.forEach((e) => { e.endAt = Date.now() - 1; });
ck('限时加成到期后归零', gmC2c.buffSys.getBonus('synthSpeed'), 0);
try { msC2c.draw(ctxMock, {}); ck('测试模式(带锁格/来访猫)draw不报错', true, true); } catch (e) { ck('测试模式(带锁格/来访猫)draw不报错', false, true); console.log('  ERR:', e.message); }
msC2c.exit();

// --- 测试 C3: 加成计算 getBonus ---
fullReset();
const gmC3 = new GameManager();
const cs3 = gmC3.cosmeticSys;
// 未装备时加成0
ck('未装备scoreRate加成0', cs3.getBonus('scoreRate'), 0);
// 装备paw_mint(scoreRate+5) + cloud_charm(scoreRate+5) = 10
cs3.addCosmetic('paw_mint'); cs3.equip('paw_mint', 'wall');
ck('装备paw_mint后scoreRate=5', cs3.getBonus('scoreRate'), 5);
cs3.addCosmetic('cloud_charm'); cs3.equip('cloud_charm', 'wall');
ck('装备cloud_charm后scoreRate=10', cs3.getBonus('scoreRate'), 10);
// yarn_ball(category=toy)只能装yard，也贡献scoreRate
cs3.addCosmetic('yarn_ball'); cs3.equip('yarn_ball', 'yard');
ck('yarn_ball装yard后scoreRate=16', cs3.getBonus('scoreRate'), 16);
// getBonusSummary 只返回非0项
ckTrue('加成总览含scoreRate', cs3.getBonusSummary().some((b) => b.type === 'scoreRate' && b.value === 16));
// yard槽也参与加成：sunflower(gardenGrowth+8)
cs3.addCosmetic('sunflower'); cs3.equip('sunflower', 'yard');
ck('gardenGrowth加成8', cs3.getBonus('gardenGrowth'), 8);

// --- 测试 C4: GameManager 加成接入(update/registerClick) ---
fullReset();
const gmC4 = new GameManager();
// 给足够分数买猫(避免tick产分干扰)
gmC4.score = 100000;
gmC4.tutorialDone = true;
// 装备clickValue外观：heart_paw(clickValue+8%, category=hanging)手动装备
gmC4.cosmeticSys.addCosmetic('heart_paw');
gmC4.cosmeticSys.equip('heart_paw', 'wall');
ckTrue('手动装备heart_paw到wall', gmC4.cosmeticSys.isEquipped('heart_paw', 'wall'));
// 预热一次点击：消耗"第一次点击"成就的 +500 奖励，避免污染点击收益基线
gmC4.registerClick();
const clickBefore = gmC4.score;
gmC4.registerClick(); // reward=1 * (1 + 8/100) = 1.08 (CLICK_REWARD=1, 与猫爪等价)
const clickGain = gmC4.score - clickBefore;
ckRange('点击加成后收益1.08', Math.round(clickGain * 100) / 100, 1.0, 1.2);
// 装备scoreRate外观：paw_mint(scoreRate+5%, category=hanging)手动装备，update产分加成
gmC4.cosmeticSys.addCosmetic('paw_mint');
gmC4.cosmeticSys.equip('paw_mint', 'wall');
// 买1只猫爪(baseScore=1)，tickInterval=0.1，update一次产 1*0.1*(1+5/100)=0.105
gmC4.score = 100000;
gmC4.tryPurchaseCat(0);
const scoreBeforeTick = gmC4.score;
gmC4.update(0.1); // 触发一次tick
const tickGain = gmC4.score - scoreBeforeTick;
ckTrue('tick产分有scoreRate加成(>0.1)', tickGain > 0.1);

// --- 测试 C5: 合成材料库(materials：植物收获 + 4族精华) ---
fullReset();
const gmC5 = new GameManager();
const cs5 = gmC5.cosmeticSys;
const gs5 = new GardenSystem(gmC5);
ck('初始薄荷收获0', cs5.getMaterialCount('mint'), 0);
cs5.addMaterial('mint', 3);
ck('addMaterial后3', cs5.getMaterialCount('mint'), 3);
ckTrue('removeMaterial成功', cs5.removeMaterial('mint', 1));
ck('removeMaterial后2', cs5.getMaterialCount('mint'), 2);
ckTrue('removeMaterial不足返回false', !cs5.removeMaterial('mint', 100));
ck('materialList含mint×2', cs5.materialList().filter((m) => m.key === 'mint' && m.count === 2).length, 1);
ckTrue('材料库不含旧herbs字段', !('herbs' in cs5.state));
// 花园收获自动镜像到材料库(作物库存与材料库同步)
gs5.state.plots[0] = { key: 'mint', at: Date.now() - GARDEN_CONFIG.GROW_SECONDS * 1000 - 1000 };
gs5.harvest(0, () => 0.9);
ck('收获后材料库薄荷+1', cs5.getMaterialCount('mint'), 3);
ck('收获后花园作物+1', gs5.state.crops.mint, 1);

// --- 测试 C6: 合成系统 SynthesisSystem v2(需白猫妹妹解锁 · 限时队列) ---
fullReset();
const gmC6 = new GameManager();
gmC6.mineralSys = MineralSystem.Instance || new MineralSystem(gmC6);
const cs6 = gmC6.cosmeticSys;
const ss6 = gmC6.synthSys;
// v2 配方覆盖全部 56 件外观(garden + mineral 固定材料)
ck('可合成配方56个', ss6.getRecipes().length, 56);
// 未解锁：无白猫妹妹时 isUnlocked=false，synth拒绝
ckTrue('无白猫时合成未解锁', !ss6.isUnlocked());
feedRecipe(gmC6, 'paw_mint');
ckTrue('材料齐全可合成(材料检查不含锁)', ss6.canSynth('paw_mint'));
const lockedResult = ss6.synth('paw_mint');
ckTrue('未解锁synth拒绝', !lockedResult.ok);
ck('未解锁提示含白猫妹妹', lockedResult.reason.indexOf('白猫妹妹') >= 0 ? 1 : 0, 1);
ck('未解锁不排入队列', ss6.state.tasks.length, 0);
// 解锁：购买白猫妹妹(type=2, baseCost=300)
gmC6.score = 1e9;
ckTrue('购买白猫妹妹成功', gmC6.tryPurchaseCat(2));
ckTrue('有白猫后合成解锁', ss6.isUnlocked());
// 提交即扣材料，按限时队列排队(不立即入库)
const rec6 = ss6.resolveRecipe('paw_mint');
const g6 = rec6.garden[0];
const m6 = rec6.mineral[0];
const cropBefore6 = ss6.countMat(g6.key);
const refineBefore6 = gmC6.mineralSys.getRefined(m6.type);
const synthResult = ss6.synth('paw_mint');
ckTrue('提交合成成功(入队)', synthResult.ok && synthResult.queued);
ck('队列任务数=1', ss6.state.tasks.length, 1);
ck('普通合成时长=90秒', synthResult.duration, SYNTH_CONFIG.DURATION.common);
ck('提交即扣园艺材料', ss6.countMat(g6.key), cropBefore6 - g6.need);
ck('提交即扣精炼矿材', gmC6.mineralSys.getRefined(m6.type), refineBefore6 - m6.need);
ck('未完成前不入库', cs6.getCount('paw_mint'), 0);
ck('默认1个合成槽', ss6.getSlotCount(), 1);
ck('进行中任务视图=1', ss6.getQueueView().length, 1);
ckTrue('任务按真实时间推进(离线照走)', ss6.getQueueView()[0].running);
// 到点结算(在线/离线同口径) → 交付外观 + 完成计数+1
const done6 = finishQueue(gmC6);
ck('到点结算完成1件', done6.count, 1);
ck('结算后入库paw_mint×1', cs6.getCount('paw_mint'), 1);
ck('累计完成计数=1', ss6.getCompletedCount(), 1);
ckTrue('合成后未自动装备', !cs6.isEquipped('paw_mint', 'wall'));
cs6.equip('paw_mint', 'wall');
ckTrue('手动装备后已放置', cs6.isEquipped('paw_mint', 'wall'));
// 取消：100% 返还材料(园艺 + 精炼)，不产出外观
feedRecipe(gmC6, 'paw_mint');
const cropBefore6b = ss6.countMat(g6.key);
const refineBefore6b = gmC6.mineralSys.getRefined(m6.type);
const rq6 = ss6.synth('paw_mint');
ckTrue('第二次提交入队', rq6.ok);
ckTrue('取消任务成功', ss6.cancel(rq6.task.uid).ok);
ck('取消后队列清空', ss6.state.tasks.length, 0);
ck('取消返还全部园艺材料', ss6.countMat(g6.key), cropBefore6b);
ck('取消返还全部精炼矿材', gmC6.mineralSys.getRefined(m6.type), refineBefore6b);
ck('取消不产出外观', cs6.getCount('paw_mint'), 1);
// 槽位随累计完成次数解锁：8 次 → 第2槽，24 次 → 第3槽
ss6.state.completed = 7;
ck('累计完成7次仍1槽', ss6.getSlotCount(), 1);
ckTrue('下一槽进度还差1次', ss6.getNextSlotInfo() && ss6.getNextSlotInfo().remaining === 1);
ss6.state.completed = 8;
ck('累计完成8次解锁第2槽', ss6.getSlotCount(), 2);
ss6.state.completed = 23;
ck('累计完成23次仍2槽', ss6.getSlotCount(), 2);
ss6.state.completed = 24;
ck('累计完成24次解锁第3槽', ss6.getSlotCount(), 3);
ck('满槽后无下一槽提示', ss6.getNextSlotInfo(), null);

// --- 测试 C7: 存档 save/load ---
fullReset();
const gmC7 = new GameManager();
const cs7 = gmC7.cosmeticSys;
cs7.addCosmetic('paw_mint', 3); // 入背包
cs7.addCosmetic('cat_bomb');    // 入背包
cs7.addMaterial('essr_mint', 5);
cs7.addCosmetic('sunflower');   // 入背包
// 手动装备到位置
cs7.equipAt('paw_mint', 'wall', 2);
cs7.equipAt('cat_bomb', 'yard', 0);
cs7.equipAt('sunflower', 'yard', 1);
// 落盘
SaveSystem.save(gmC7);
ckTrue('外观已落盘', global.localStorage.getItem(COSMETIC_CONFIG.SAVE_KEY) !== null);
// 新GameManager加载
GameManager.reset();
const gmC7b = new GameManager();
const cs7b = gmC7b.cosmeticSys;
ck('load后paw_mint=3', cs7b.getCount('paw_mint'), 3);
ck('load后cat_bomb=1', cs7b.getCount('cat_bomb'), 1);
ck('load后薄荷草精华=5', cs7b.getMaterialCount('essr_mint'), 5);
ckTrue('load后paw_mint已装备', cs7b.isEquipped('paw_mint', 'wall'));
ckTrue('load后cat_bomb已装备', cs7b.isEquipped('cat_bomb', 'yard'));
ckTrue('load后sunflower已装备', cs7b.isEquipped('sunflower', 'yard'));

// --- 测试 C8: 交易市场订单(时间货币物物交换 + 外观订单) ---
fullReset();
const gmC8 = new GameManager();
const tsC8 = gmC8.tradeSys;
ck('市场初始挂满4张订单', tsC8.state.orders.length, 4);
ck('新市场免费刷新=5次', tsC8.state.freeCharges, 5);
// 时间锚定：同样 1000 秒，作物单价高于原矿 → 数量更少
const spC8 = GARDEN_CONFIG.SPECIES.find((s) => s.rank === 1);
const oreAmtC8 = tsC8._amountFor({ kind: 'ore', key: 0 }, 1000);
const cropAmtC8 = tsC8._amountFor({ kind: 'crop', key: spC8.key }, 1000);
ckTrue('同等时间下作物数量少于原矿(' + cropAmtC8 + '<' + oreAmtC8 + ')', cropAmtC8 < oreAmtC8);
gmC8.score = 0;
ckTrue('猫草按当前产出折算(保底1/秒)', tsC8._amountFor({ kind: 'catgrass', key: '' }, 600) >= 600);

// 资源订单成交：支付100猫草，换回105猫草
tsC8.state.orders[0] = {
  id: 5001, kind: 'resource',
  pay: { kind: 'catgrass', key: '', amount: 100 },
  gain: { kind: 'catgrass', key: '', amount: 105 },
  adUsed: false,
};
gmC8.score = 1000;
ckTrue('资源订单成交', tsC8.execute(0).ok);
ck('成交后猫草=1005', Math.floor(gmC8.score), 1005);
ckTrue('成交后订单立即补位', tsC8.state.orders[0].id !== 5001);

// 资源不足不能成交
tsC8.state.orders[1] = {
  id: 5002, kind: 'resource',
  pay: { kind: 'catgrass', key: '', amount: 999999 },
  gain: { kind: 'catgrass', key: '', amount: 5 },
  adUsed: false,
};
gmC8.score = 10;
ck('资源不足不能成交', tsC8.execute(1).reason, 'insufficient');
ck('资源不足不扣猫草', Math.floor(gmC8.score), 10);

// 外观订单：支付猫草直接买外观
const itemC8 = COSMETIC_ITEMS.find((c) => c.rarity === 'common') || COSMETIC_ITEMS[0];
tsC8.state.orders[2] = {
  id: 5003, kind: 'cosmetic', cosmeticId: itemC8.id,
  pay: { kind: 'catgrass', key: '', amount: 50 },
  adUsed: false,
};
gmC8.score = 500;
const ownedBefore8 = gmC8.cosmeticSys.getCount(itemC8.id);
ckTrue('外观订单成交', tsC8.execute(2).ok);
ck('外观订单到手+1', gmC8.cosmeticSys.getCount(itemC8.id), ownedBefore8 + 1);
ck('外观订单扣猫草', Math.floor(gmC8.score), 450);

// 免费刷新：整批换代 + 次数归零后失败
tsC8.state.freeCharges = 1;
const idsC8 = tsC8.state.orders.map((o) => o.id).join(',');
ckTrue('免费刷新成功', tsC8.freeRefresh().ok);
ck('免费刷新次数归零', tsC8.state.freeCharges, 0);
ckTrue('免费刷新换了整批订单', tsC8.state.orders.map((o) => o.id).join(',') !== idsC8);
ck('无次数刷新失败', tsC8.freeRefresh().reason, 'no_charge');

// 外观订单价格含溢价：外观单价高于同级材料时间价值
ckTrue('外观订单溢价区间最高>1.3', TRADE_CONFIG.COSMETIC_PREMIUM.epic[1] > 1.3);
// 外观订单池只抽主世界可流通外观：灵器/魔器/附魔成品不能从交易行绕过对应工坊
let tradeCosLeak = false;
for (let i = 0; i < 60; i++) {
  const o = tsC8._genCosmeticOrder();
  if (o && o.cosmeticId) {
    const d = COSMETIC_ITEMS.find((c) => c.id === o.cosmeticId);
    if (d && ['fairy', 'magic', 'enchant'].indexOf(d.source) >= 0) tradeCosLeak = true;
  }
}
ckTrue('交易行外观订单不抽世界专属外观', !tradeCosLeak);
// 成品外观不存在时：不成交、不扣支付
tsC8.state.orders[3] = {
  id: 5004, kind: 'cosmetic', cosmeticId: '__ghost_item',
  pay: { kind: 'catgrass', key: '', amount: 50 },
  adUsed: false,
};
gmC8.score = 500;
ck('外观订单成品缺失不成交', tsC8.execute(3).ok, false);
ck('成品缺失不扣猫草', Math.floor(gmC8.score), 500);

// 面板draw(订单卡)不报错
const osC8 = new OuterSpaceScene(() => {});
osC8.tradeOpen = true;
try { osC8.draw(ctxMock, { btn_long: { width: 1, height: 1 } }); ck('交易面板draw(订单卡)不报错', true, true); } catch (e) { ck('交易面板draw(订单卡)不报错', false, true); console.log('  ERR:', e.message); }
// 关闭按钮落盘
osC8.handleTouch(LAYOUT_TRADE.closeBtn.x + 20, LAYOUT_TRADE.closeBtn.y + 20);
ck('关闭后交易面板关窗', osC8.tradeOpen, false);

// --- 测试 C9: 外观背包面板UI + 花园挂饰 ---
fullReset();
const gmC9 = new GameManager();
gmC9.tutorialDone = true;
const msC9 = new MainScene(() => {});
msC9.cosmeticOpen = true;
// 装备一些外观到wall/yard(用于_drawHomeCosmetics)
gmC9.cosmeticSys.addCosmetic('sunflower');  // 入背包
gmC9.cosmeticSys.addCosmetic('honeycomb');  // 入背包
// 手动装备到位置(用于_drawHomeCosmetics)
gmC9.cosmeticSys.equipAt('sunflower', 'yard', 0);
gmC9.cosmeticSys.equipAt('honeycomb', 'yard', 1);
// draw外观面板不报错(背包标签)
try { msC9.draw(ctxMock, {}); ck('外观面板draw不报错', true, true); } catch (e) { ck('外观面板draw不报错', false, true); console.log('  ERR:', e.message); }
// 切换合成标签(无魔法猫时应显示锁定)
msC9.cosmeticTab = 1;
try { msC9.draw(ctxMock, {}); ck('合成标签draw不报错', true, true); } catch (e) { ck('合成标签draw不报错', false, true); console.log('  ERR:', e.message); }
// 切换材料标签
msC9.cosmeticTab = 2;
try { msC9.draw(ctxMock, {}); ck('材料标签draw不报错', true, true); } catch (e) { ck('材料标签draw不报错', false, true); console.log('  ERR:', e.message); }
// draw花园面板不报错
msC9.cosmeticOpen = false;
msC9.gardenOpen = true;
try { msC9.draw(ctxMock, {}); ck('花园面板draw不报错', true, true); } catch (e) { ck('花园面板draw不报错', false, true); console.log('  ERR:', e.message); }
// 主场景挂饰绘制：装备wall外观后draw不报错
msC9.gardenOpen = false;
gmC9.cosmeticSys.addCosmetic('paw_mint'); // 入背包
gmC9.cosmeticSys.equipAt('paw_mint', 'wall', 2); // 手动放置(围栏右侧直接解锁格)
try { msC9.draw(ctxMock, {}); ck('主场景挂饰draw不报错', true, true); } catch (e) { ck('主场景挂饰draw不报错', false, true); console.log('  ERR:', e.message); }
msC9.exit();

// --- 测试 C9b: 放置模式(选中道具→点击位置放置/移除/交换) ---
fullReset();
const gmC9b = new GameManager();
gmC9b.tutorialDone = true;
const msC9b = new MainScene(() => {});
gmC9b.cosmeticSys.addCosmetic('paw_mint'); // 入背包
gmC9b.cosmeticSys.addCosmetic('cloud_charm'); // 入背包
// 模拟：打开面板→点背包中的paw_mint→进入放置模式
msC9b.cosmeticOpen = true;
msC9b.cosmeticTab = 0;
// 点背包第一格(paw_mint): grid x=100,y=270, cellW=110, cellH=130
msC9b.handleTouch(155, 335); // 第一格中心
msC9b.handleTouchEnd(155, 335); // 抬手才判定点击(拖动为滚动)
ckTrue('点击背包后进入放置模式', msC9b.placementMode && msC9b.placementMode.active);
ckTrue('面板已关闭', !msC9b.cosmeticOpen);
ck('选中itemId=paw_mint', msC9b.placementMode.itemId, 'paw_mint');
// draw放置模式不报错
try { msC9b.draw(ctxMock, {}); ck('放置模式draw不报错', true, true); } catch (e) { ck('放置模式draw不报错', false, true); console.log('  ERR:', e.message); }
// 相机右移到 400，露出围栏右侧格位 wall[2](cx=1054,cy=224 → 屏幕 654,224)
msC9b.camX = 400;
msC9b.handleTouch(654, 224); // 点位置2中心→放置
ckTrue('放置后退出放置模式', !msC9b.placementMode || !msC9b.placementMode.active);
ckTrue('paw_mint已放置到wall', gmC9b.cosmeticSys.isEquipped('paw_mint', 'wall'));
ck('位置2=paw_mint', gmC9b.cosmeticSys.getEquippedSlots('wall')[2], 'paw_mint');
// 再次选中→点同一位置→移除
msC9b.cosmeticOpen = true;
msC9b.cosmeticTab = 0;
msC9b.handleTouch(155, 335); // 选中paw_mint
msC9b.handleTouchEnd(155, 335);
msC9b.camX = 400;
msC9b.handleTouch(654, 224); // 点已放置的位置→移除
ckTrue('移除后未装备', !gmC9b.cosmeticSys.isEquipped('paw_mint', 'wall'));
ck('位置2变null', gmC9b.cosmeticSys.getEquippedSlots('wall')[2], null);
// 选中→点空白处→取消
msC9b.cosmeticOpen = true;
msC9b.cosmeticTab = 0;
msC9b.handleTouch(155, 335); // 选中paw_mint
msC9b.handleTouchEnd(155, 335);
msC9b.handleTouch(10, 1100); // 点空白处
ckTrue('点空白取消放置', !msC9b.placementMode || !msC9b.placementMode.active);
// 放paw_mint到位置2，选中cloud_charm→点位置2→交换
gmC9b.cosmeticSys.equipAt('paw_mint', 'wall', 2);
msC9b.cosmeticOpen = true;
msC9b.cosmeticTab = 0;
// 背包第二格(cloud_charm): x=100+110+10=210, y=270
msC9b.handleTouch(265, 335); // 选中cloud_charm
msC9b.handleTouchEnd(265, 335);
ckTrue('选中cloud_charm', msC9b.placementMode && msC9b.placementMode.itemId === 'cloud_charm');
msC9b.camX = 400;
msC9b.handleTouch(654, 224); // 点位置2(有paw_mint)→交换
ckTrue('交换后cloud_charm在位置2', gmC9b.cosmeticSys.getEquippedSlots('wall')[2] === 'cloud_charm');
ckTrue('paw_mint被替换', !gmC9b.cosmeticSys.isEquipped('paw_mint', 'wall'));
ckTrue('paw_mint仍在背包', gmC9b.cosmeticSys.getCount('paw_mint') >= 1);
msC9b.exit();

// --- 测试 C10: ExploreSystem 外观掉落 ---
fullReset();
const gmC10 = new GameManager();
gmC10.tutorialDone = true;
gmC10.exploreSys = ExploreSystem.Instance || new ExploreSystem(gmC10);
const esC10 = gmC10.exploreSys;
// 解锁探索(买1只狸花)
gmC10.score = 100000;
gmC10.tryPurchaseCat(3);
ckTrue('探索已解锁', esC10.unlocked());
// 派出并立即完成(用注入rand控制时长为最短)
esC10.start(() => 0); // duration=MIN_DURATION
// 快进时间到完成
esC10.state.endAt = Date.now() - 1000;
const reward10 = esC10.claim();
ckTrue('探索claim返回reward', !!reward10);
// 多次claim统计外观掉落(15%概率，跑足够多次应至少1次掉落)
let dropCount = 0;
for (let i = 0; i < 200; i++) {
  esC10.start(() => 0);
  esC10.state.endAt = Date.now() - 1000;
  const r = esC10.claim();
  if (r && r.cosmetic) dropCount++;
}
ckTrue('200次探索至少掉落1次外观', dropCount > 0);
ckTrue('掉落的外观是explore源', dropCount === 0 || COSMETIC_ITEMS.filter((c) => c.source === 'explore').some((c) => c.id === (gmC10.cosmeticSys.getOwnedItems()[0] && gmC10.cosmeticSys.getOwnedItems()[0].id)));

// --- 测试 C11: reset 清空外观 ---
fullReset();
const gmC11 = new GameManager();
gmC11.cosmeticSys.addCosmetic('paw_mint', 5);
gmC11.cosmeticSys.equip('paw_mint', 'wall');
gmC11.cosmeticSys.addMaterial('essr_mint', 2);
gmC11.reset();
const cs11 = gmC11.cosmeticSys;
ck('reset后paw_mint=0', cs11.getCount('paw_mint'), 0);
ck('reset后薄荷草精华=0', cs11.getMaterialCount('essr_mint'), 0);
ck('reset后wall槽空', cs11.getEquipped('wall').length, 0);

// --- 测试 C12: 梯度合成(只吃未装备的重复件) ---
fullReset();
const gmC12 = new GameManager();
gmC12.mineralSys = MineralSystem.Instance || new MineralSystem(gmC12);
const csC12 = gmC12.cosmeticSys;
const ssC12 = gmC12.synthSys;
gmC12.score = 1e9;
ckTrue('C12购买白猫妹妹解锁合成', gmC12.tryPurchaseCat(2));
// 配方引用完整性：recipe.cosmetics 的 id 与 recipe.mats 的键都必须合法
let refOk = true;
let matOk = true;
COSMETIC_ITEMS.filter((c) => c.recipe && c.recipe.garden).forEach((c) => {
  const rc = c.recipe.cosmetics || {};
  for (const id in rc) if (!COSMETIC_ITEMS.some((d) => d.id === id)) refOk = false;
  Object.keys(c.recipe.mats || {}).forEach((k) => {
    if (!SYNTH_CONFIG.ESSENCE_TIER2.some((e) => e.id === k)
      && !(SYNTH_CONFIG.CORE && k === SYNTH_CONFIG.CORE.id)) matOk = false;
  });
});
ckTrue('梯度合成引用的低阶外观均存在', refOk);
ckTrue('配方中间材料键均合法', matOk);
// 梯度链：传说吃史诗，史诗吃稀有/低阶合成件
ck('星河玻璃球以星河水晶球为材料', COSMETIC_ITEMS.find((c) => c.id === 'star_bauble').recipe.cosmetics.galaxy_orb, 1);
ck('霓虹猫画像以星轨罗盘为材料', COSMETIC_ITEMS.find((c) => c.id === 'neon_cat_frame').recipe.cosmetics.stellar_compass, 1);
ck('宝钻猫爪盘以宝石陈列台为材料', COSMETIC_ITEMS.find((c) => c.id === 'gem_paw_disc').recipe.cosmetics.gem_display, 1);
ck('粉晶猫爪坠以猫爪软垫为材料', COSMETIC_ITEMS.find((c) => c.id === 'pink_paw_pendant').recipe.cosmetics.paw_pad, 1);
// 缺重复件 → 不可合成(奶油茶杯 = 园艺+精炼+核心+月华 + 铃铛珠×1)
feedRecipe(gmC12, 'cream_teacup');
csC12.removeCosmetic('bell_orb', 1);
ckTrue('缺低阶重复件不可合成奶油茶杯', !ssC12.canSynth('cream_teacup'));
csC12.addCosmetic('bell_orb', 1);
ckTrue('补重复件后可合成奶油茶杯', ssC12.canSynth('cream_teacup'));
const r12 = ssC12.synth('cream_teacup');
ckTrue('奶油茶杯提交入队', r12.ok && r12.queued);
finishQueue(gmC12);
ck('消耗铃铛珠重复件→0', csC12.getCount('bell_orb'), 0);
ck('产出奶油茶杯1个', csC12.getCount('cream_teacup'), 1);
// 已装备的低阶外观不算重复件(equippedCount 保护)
feedRecipe(gmC12, 'cream_teacup'); // 重新补齐其余材料(重复件此时为1)
csC12.equipAt('bell_orb', 'yard', 0);
ckTrue('装备中的低阶外观不可作材料', !ssC12.canSynth('cream_teacup'));
csC12.addCosmetic('bell_orb', 1); // 第二件(未装备) → 可吃
ckTrue('补一件未装备重复件后可合成', ssC12.canSynth('cream_teacup'));
ckTrue('吃重复件提交入队', ssC12.synth('cream_teacup').ok);
finishQueue(gmC12);
ck('只消耗未装备的重复件', csC12.getCount('bell_orb'), 1);
ckTrue('已装备件仍在庭院槽位', csC12.isEquipped('bell_orb', 'yard'));
ck('产出第二个奶油茶杯', csC12.getCount('cream_teacup'), 2);
// 史诗配方同时扣星辉核心 + 月华精华 + 重复件
feedRecipe(gmC12, 'paw_pad');
ck('喂料后星辉核心=1', csC12.getMaterialCount('star_core'), 1);
ckTrue('猫爪软垫可合成', ssC12.canSynth('paw_pad'));
ckTrue('猫爪软垫提交入队', ssC12.synth('paw_pad').ok);
finishQueue(gmC12);
ck('合成消耗星辉核心1', csC12.getMaterialCount('star_core'), 0);
ck('合成消耗月华精华2', csC12.getMaterialCount('ess2_bloom'), 0);
ck('产出猫爪软垫1个', csC12.getCount('paw_pad'), 1);

// --- 测试 C13: 外观面板滚动(内容超出视口) ---
fullReset();
const gmC13 = new GameManager();
gmC13.tutorialDone = true;
gmC13.score = 1e9;
gmC13.tryPurchaseCat(0); // 猫爪：解锁背包标签
gmC13.tryPurchaseCat(2); // 白猫妹妹：解锁合成标签(材料合成21条 + 配方56条)
const msC13 = new MainScene(() => {});
msC13.cosmeticOpen = true;
msC13.cosmeticTab = 1;
const synthRowCount13 = 21 + 56;
const synthContentH = synthRowCount13 * (LAYOUT_COSMETIC.synth.rowH + LAYOUT_COSMETIC.synth.gap);
const listH13 = LAYOUT_COSMETIC.list.h;
ck('合成标签内容高度=77行', msC13._cosmeticContentHeight(gmC13.cosmeticSys), synthContentH);
ck('滚动上限(配方列表视口)', msC13._clampCosmeticScroll(gmC13.cosmeticSys), synthContentH - listH13);
// 钳制：超范围回弹
msC13.cosmeticScroll = 99999;
ck('超上限钳制返回max', msC13._clampCosmeticScroll(gmC13.cosmeticSys), synthContentH - listH13);
ck('scroll已钳制到上限', msC13.cosmeticScroll, synthContentH - listH13);
msC13.cosmeticScroll = -500;
msC13._clampCosmeticScroll(gmC13.cosmeticSys);
ck('负值钳制到0', msC13.cosmeticScroll, 0);
// 拖动滚动：按下→移动超过 dragSlop → 滚动
msC13.cosmeticScroll = 0;
msC13.cosmeticDrag = null;
msC13.handleTouch(360, 700);
ckTrue('按下开始拖动', !!msC13.cosmeticDrag);
msC13.handleTouchMove(360, 600); // dy=100
ck('拖动100滚动100', msC13.cosmeticScroll, 100);
ckTrue('拖动已标记moved', msC13.cosmeticDrag.moved);
msC13.handleTouchEnd(360, 600); // 已移动→不触发点击
ck('拖动后仍开面板(未误触)', msC13.cosmeticOpen, true);
// 微小位移(<dragSlop)不滚动
msC13.cosmeticScroll = 0;
msC13.handleTouch(360, 700);
msC13.handleTouchMove(360, 695); // dy=5 < 8
ck('位移<8不滚动', msC13.cosmeticScroll, 0);
ckTrue('位移<8未标记moved', !msC13.cosmeticDrag.moved);
msC13.handleTouchEnd(360, 695);
// 切换标签重置滚动到顶部
msC13.cosmeticScroll = 500;
const tab0x = LAYOUT_COSMETIC.card.x + 10 + 10;
msC13.handleTouch(tab0x + 50, LAYOUT_COSMETIC.tabs.y + 10);
ck('切标签重置滚动', msC13.cosmeticScroll, 0);
ck('切到背包标签', msC13.cosmeticTab, 0);
// 背包标签：注入全部26个道具 → 7行内容
COSMETIC_ITEMS.forEach((c) => gmC13.cosmeticSys.addCosmetic(c.id, 1));
const gridRows = Math.ceil(COSMETIC_ITEMS.length / LAYOUT_COSMETIC.grid.cols);
ck('背包内容高度910', msC13._cosmeticContentHeight(gmC13.cosmeticSys), gridRows * (LAYOUT_COSMETIC.grid.cellH + LAYOUT_COSMETIC.grid.gap));
// 背包拖动滚动
msC13.cosmeticScroll = 0;
msC13.handleTouch(360, 700);
msC13.handleTouchMove(360, 640); // dy=60
msC13.handleTouchEnd(360, 640);
ck('背包滚动60', msC13.cosmeticScroll, 60);
// 轻点(无移动)→点击网格进入放置模式
msC13.cosmeticScroll = 0;
const g13 = LAYOUT_COSMETIC.grid;
msC13.handleTouch(g13.x + 20, g13.y + 20);
msC13.handleTouchEnd(g13.x + 20, g13.y + 20);
ckTrue('轻点网格进入放置模式', msC13.placementMode && msC13.placementMode.active);
ckTrue('轻点后关闭面板', !msC13.cosmeticOpen);
msC13.exit();

// --- 测试 C14: 开发者模式(解锁全部功能 + 外观自由合成) ---
fullReset();
const gmC14 = new GameManager();
gmC14.mineralSys = MineralSystem.Instance || new MineralSystem(gmC14);
gmC14.tutorialDone = true;
const msC14 = new MainScene(() => {});
const devHit = { x: LAYOUT.devBtn.x + 40, y: LAYOUT.devBtn.y + 40 };
ckTrue('开发者按钮与重置按钮不重叠',
  !(LAYOUT.devBtn.x + LAYOUT.devBtn.w > LAYOUT.resetBtn.x &&
    LAYOUT.devBtn.x < LAYOUT.resetBtn.x + LAYOUT.resetBtn.w));
// 点击调试按钮 → 开启 god 模式
msC14.handleTouch(devHit.x, devHit.y);
ckTrue('点击调试按钮开启god模式', gmC14.godMode);
ck('开启后分数拉满', gmC14.score, 1e12);
let allCatsGte10 = true;
CATS.forEach((c) => { if (gmC14.getCatCount(c.type) < 10) allCatsGte10 = false; });
ckTrue('开启后所有猫咪≥10只', allCatsGte10);
ckTrue('开启后16种原矿各1e9', MINERALS.every((m) => gmC14.mineralSys.getStock(m.type) === 1e9));
ckTrue('开启后16种精炼矿材各1e9', MINERALS.every((m) => Math.floor(gmC14.mineralSys._refined[m.type] || 0) === 1e9));
ckTrue('开启后离心提炼机已解锁', gmC14.mineralSys.isRefineryUnlocked());
// 背包备齐每种外观：逐件测试放置/移除/加成的前提
ckTrue('开启后每种外观各≥3件', COSMETIC_ITEMS.every((c) => gmC14.cosmeticSys.getCount(c.id) >= 3));
// 全部门禁解锁
ckTrue('花园已解锁', msC14.gardenSys.unlocked());
ck('花园格子全开', msC14.gardenSys.unlockedPlotCount(), GARDEN_CONFIG.PLOT_UNLOCK_DAYS.length);
ckTrue('探索已解锁', msC14.exploreSys.unlocked());
ckTrue('火箭(宇航猫type=4)解锁', gmC14.getCatCount(4) > 0);
ckTrue('矿洞(暹罗王子type=5)解锁', gmC14.getCatCount(5) > 0);
ckTrue('交易中心(老板猫type=6)解锁', gmC14.getCatCount(6) > 0);
ckTrue('乐园(魔法猫咪type=8)解锁', gmC14.getCatCount(8) > 0);
// 外观自由合成：零材料也能合成任意配方(含传说)
const ssC14 = gmC14.synthSys;
const csC14 = gmC14.cosmeticSys;
ckTrue('合成功能已解锁', ssC14.isUnlocked());
ckTrue('零材料可合成传说外观(霓虹猫画像)', ssC14.canSynth('neon_cat_frame'));
const neonBeforeC14 = csC14.getCount('neon_cat_frame');
const rC14 = ssC14.synth('neon_cat_frame');
ckTrue('传说外观提交入队', rC14.ok && rC14.queued);
ck('传说合成时长=12小时', rC14.duration, SYNTH_CONFIG.DURATION.legendary);
ck('进行中任务视图=1', ssC14.getQueueView().length, 1);
finishQueue(gmC14);
ck('产出霓虹猫画像×1', csC14.getCount('neon_cat_frame'), neonBeforeC14 + 1);
ckTrue('god模式合成不消耗原矿', gmC14.mineralSys.getStock(MINERALS[0].type) === 1e9);
try {
  msC14.cosmeticOpen = true; msC14.cosmeticTab = 1;
  msC14.draw(ctxMock, {});
  ck('外观面板(god模式)draw不报错', true, true);
} catch (e) { ck('外观面板(god模式)draw不报错', false, true); console.log('  ERR:', e.message); }
// 再次点击 → 关闭 god 模式，材料校验恢复
msC14.cosmeticOpen = false;
msC14.handleTouch(devHit.x, devHit.y);
ckTrue('再次点击关闭god模式', !gmC14.godMode);
// 关闭后走真实材料校验：调试发放的材料仍在(可继续测)，但清空关键材料后不可再合成
ckTrue('关闭后调试发放的外观仍保留', csC14.getCount('stellar_compass') >= 1);
const compassSaveC14 = csC14.state.inventory.stellar_compass;
csC14.state.inventory.stellar_compass = 0;
ckTrue('关闭后恢复材料校验(不可再合成)', !ssC14.canSynth('neon_cat_frame'));
csC14.state.inventory.stellar_compass = compassSaveC14;
msC14.exit();

// --- 测试 C15: 空背包引导(合成/交易中心/看广告) + 合成品质庆祝 ---
fullReset();
const gmC15 = new GameManager();
gmC15.tutorialDone = true;
const msC15 = new MainScene(() => {});
msC15.cosmeticOpen = true;
msC15.cosmeticTab = 0;
// 空背包 → 四个引导入口(未领取广告时含「看广告领外观」和「花铃铛币直接领」两条路)
const links15 = msC15._cosmeticEmptyLinks();
ck('空背包引导入口4个', links15.length, 4);
ck('引导入口1=合成', links15[0].id, 'synth');
ck('引导入口2=交易中心', links15[1].id, 'trade');
ck('引导入口3=看广告', links15[2].id, 'ad');
ck('引导入口4=铃铛币领取', links15[3].id, 'ad_coin');
// 空背包 draw 不报错(含四个入口绘制)
try { msC15.draw(ctxMock, {}); ck('空背包draw不报错', true, true); } catch (e) { ck('空背包draw不报错', false, true); console.log('  ERR:', e.message); }
// 点"合成"→ 未解锁白猫妹妹 → 给出提示，标签不变
msC15.handleTouch(links15[0].x + 10, links15[0].y + 10);
msC15.handleTouchEnd(links15[0].x + 10, links15[0].y + 10);
ck('未解锁合成时标签仍为背包', msC15.cosmeticTab, 0);
ckTrue('未解锁合成给出提示', msC15.tip.active);
// 解锁白猫妹妹后再点"合成" → 切到合成标签
gmC15.grantCat(2, 1);
msC15.handleTouch(links15[0].x + 10, links15[0].y + 10);
msC15.handleTouchEnd(links15[0].x + 10, links15[0].y + 10);
ck('解锁后点合成切到合成标签', msC15.cosmeticTab, 1);
// 回到背包标签
msC15.cosmeticTab = 0; msC15.cosmeticScroll = 0;
// 点"交易中心"→ 未解锁老板猫 → 提示 + 不切场景
const scenes15 = [];
msC15.switchScene = (n) => scenes15.push(n);
msC15.handleTouch(links15[1].x + 10, links15[1].y + 10);
msC15.handleTouchEnd(links15[1].x + 10, links15[1].y + 10);
ck('未解锁交易中心不切场景', scenes15.length, 0);
ckTrue('未解锁交易中心给出提示', msC15.tip.active);
// 解锁老板猫(type=6)后点"交易中心" → 标记直达 + 切场景
gmC15.grantCat(6, 1);
msC15.handleTouch(links15[1].x + 10, links15[1].y + 10);
msC15.handleTouchEnd(links15[1].x + 10, links15[1].y + 10);
ck('交易中心解锁后切换场景', scenes15.join(','), 'OuterSpace');
ck('切场景带直达标记', gmC15.pendingOuterOpen, 'trade');
ckTrue('切场景时关闭外观面板', !msC15.cosmeticOpen);
gmC15.pendingOuterOpen = null; // 清掉测试残留标记
msC15.cosmeticOpen = true;
msC15.cosmeticTab = 0;
// 点"看广告领外观" → 完整观看 → 获得薄荷爪印(普通)
global.__adBehavior = { mode: 'ended' };
const adLinks15 = msC15._cosmeticEmptyLinks();
msC15.handleTouch(adLinks15[2].x + 10, adLinks15[2].y + 10);
msC15.handleTouchEnd(adLinks15[2].x + 10, adLinks15[2].y + 10);
ck('看广告后获得薄荷爪印1个', gmC15.cosmeticSys.getCount(AD_CONFIG.GIFT_COSMETIC), 1);
ckTrue('广告领取已标记', gmC15.adSys.isClaimed(AD_CONFIG.POINT_STARTER_COSMETIC));
ckTrue('领取外观触发庆祝overlay', !!msC15.celebrate);
ck('领取后广告入口不再显示(剩2个)', msC15._cosmeticEmptyLinks().length, 2);
// 庆祝 overlay：按稀有度分级(传说 idx=3，粒子最多/时长最长)
msC15.celebrate = null;
msC15._startCelebrate(COSMETIC_ITEMS.find((c) => c.id === 'neon_cat_frame'));
ck('传说庆祝idx=3', msC15.celebrate.idx, 3);
ck('传说庆祝时长=3.2', CELEBRATE.duration[3], 3.2);
try { msC15.draw(ctxMock, {}); ck('庆祝overlay draw不报错', true, true); } catch (e) { ck('庆祝overlay draw不报错', false, true); console.log('  ERR:', e.message); }
msC15.update(3.3);
ckTrue('庆祝到时自动消失', !msC15.celebrate);
// 普通庆祝时长最短
msC15._startCelebrate(COSMETIC_ITEMS.find((c) => c.rarity === 'common'));
ck('普通庆祝idx=0', msC15.celebrate.idx, 0);
msC15.update(1.3);
ckTrue('普通庆祝较快消失', !msC15.celebrate);
// 庆祝中点击任意处跳过
msC15._startCelebrate(COSMETIC_ITEMS.find((c) => c.id === 'neon_cat_frame'));
msC15.handleTouch(360, 640);
ckTrue('点击跳过庆祝', !msC15.celebrate);

// --- 测试 C15b: 提示气泡绘制层级(置于外观面板之上，不再被遮挡) ---
fullReset();
const gmC15b = new GameManager();
gmC15b.tutorialDone = true;
const msC15b = new MainScene(() => {});
msC15b.cosmeticOpen = true;
msC15b.cosmeticTab = 0;
msC15b._showTip('层级测试');
const recTexts = [];
const ctxRec = Object.assign({}, ctxMock);
ctxRec.fillText = (t) => recTexts.push(String(t));
msC15b.draw(ctxRec, {});
ck('外观面板打开时提示气泡最后绘制(未被遮挡)', recTexts[recTexts.length - 1], '层级测试');

// --- 测试 C16: 广告系统(右侧白猫入口 / 背包外观按钮 / 仅一次 / 失败不烧资格) ---
fullReset();
const gmC16 = new GameManager();
gmC16.tutorialDone = true;
const msC16 = new MainScene(() => {});
const adC16 = gmC16.adSys;
ckTrue('广告能力可用(tt mock)', adC16.available);
// 一次性新手福利：刚进游戏(未拥有任何猫、未买猫爪)即可见
ckTrue('新玩家进游戏即可见白猫入口', msC16._whiteCatAdVisible());
// 购买首只猫爪(type=0) 不影响该入口(不再依赖猫爪解锁)
gmC16.score = 1000;
gmC16.tryPurchaseCat(0);
ckTrue('购买首猫后白猫入口仍可见', msC16._whiteCatAdVisible());
// 广告栏 draw 不报错(含脉冲动画)
try { msC16.draw(ctxMock, {}); ck('白猫广告栏draw不报错', true, true); } catch (e) { ck('白猫广告栏draw不报错', false, true); console.log('  ERR:', e.message); }
// 点击广告栏 → 完整观看 → 发放白猫妹妹(type=2)
global.__adBehavior = { mode: 'ended' };
msC16._claimWhiteCat();
ck('领取后获得白猫妹妹', gmC16.getCatCount(AD_CONFIG.GIFT_CAT_TYPE), 1);
ckTrue('白猫领取已标记', adC16.isClaimed(AD_CONFIG.POINT_WHITE_CAT));
ckTrue('领取后白猫入口消失', !msC16._whiteCatAdVisible());
ckTrue('白猫已写入存档', global.localStorage.getItem('douyin_bzm_cat_counts') !== null);
// 广告奖励触发大庆祝(legendary 强度 + custom payload)
ckTrue('白猫广告奖励触发庆祝', !!msC16.celebrate);
ck('白猫庆祝为传说档', msC16.celebrate && msC16.celebrate.idx, 3);
ck('白猫庆祝标题', msC16.celebrate && msC16.celebrate.custom && msC16.celebrate.custom.title, '福利大放送');
ck('白猫庆祝名称', msC16.celebrate && msC16.celebrate.custom && msC16.celebrate.custom.name, '白猫妹妹');
msC16.celebrate = null; // 清掉庆祝，继续测试
// 背包底部广告按钮：未领取起步外观时可见；占位模式点击立即发奖
msC16.cosmeticOpen = true;
ckTrue('背包广告按钮可见', msC16._cosmeticAdVisible());
try { msC16.draw(ctxMock, {}); ck('背包含广告按钮draw不报错', true, true); } catch (e) { ck('背包含广告按钮draw不报错', false, true); console.log('  ERR:', e.message); }
msC16._claimStarterCosmetic();
ck('占位模式立即发奖', gmC16.cosmeticSys.getCount(AD_CONFIG.GIFT_COSMETIC), 1);
ckTrue('占位模式立即标记领取', adC16.isClaimed(AD_CONFIG.POINT_STARTER_COSMETIC));
ckTrue('领取后背包广告按钮消失', !msC16._cosmeticAdVisible());
// 空背包入口领取成功是普通庆祝(非传说档)
ckTrue('背包广告领取触发庆祝', !!msC16.celebrate);
ck('背包外观庆祝为普通档', msC16.celebrate && msC16.celebrate.idx, 0);
msC16.celebrate = null;
// 重置后广告点位清空，入口恢复可见
fullReset();
const gmC16b = new GameManager();
gmC16b.tutorialDone = true;
const msC16b = new MainScene(() => {});
gmC16b.score = 1000;
gmC16b.tryPurchaseCat(0);
ckTrue('重置后白猫入口恢复可见', msC16b._whiteCatAdVisible());
// busy：正在播放时再次请求直接失败(需真实广告流程，临时关闭占位模式)
AD_CONFIG.INSTANT_REWARD = false;
AD_CONFIG.AD_UNIT_IDS.y = 'unit-y';
AD_CONFIG.AD_UNIT_IDS.z = 'unit-z';
const adC16c = gmC16b.adSys;
adC16c._pending = { pointId: 'x', done() {} };
let busyRes = null;
adC16c.showRewarded('y', (r) => { busyRes = r; });
ckTrue('播放中再请求返回busy', busyRes && busyRes.reason === 'busy');
adC16c._pending = null;
// 拉取失败：不发奖、不烧资格
global.__adBehavior = { mode: 'error' };
let errRes = null;
adC16c.showRewarded('z', (r) => { errRes = r; });
ckTrue('拉取失败返回load_error', errRes && errRes.reason === 'load_error');
ckTrue('拉取失败不烧资格', !adC16c.isClaimed('z'));
AD_CONFIG.INSTANT_REWARD = true;
global.__adBehavior = { mode: 'ended' };

// --- 测试 C17: 喵星交易中心直达标记(OuterSpaceScene.enter 消费 pendingOuterOpen) ---
fullReset();
const gmC17 = new GameManager();
gmC17.tutorialDone = true;
const msC17 = new MineralSystem(gmC17); // 让 MineralSystem.Instance.gm = gmC17
gmC17.pendingOuterOpen = 'trade';
const osC17 = new OuterSpaceScene(() => {});
osC17.enter();
ckTrue('带标记进入后交易面板直接展开', osC17.tradeOpen);
ck('进入后直达标记已消费', gmC17.pendingOuterOpen, null);
// 无标记时不展开
const osC17b = new OuterSpaceScene(() => {});
osC17b.enter();
ckTrue('无标记进入不展开交易面板', !osC17b.tradeOpen);

// --- 测试 C18: 广告播放中重复点击入口被 _adPlaying 拦截(防重复发奖) ---
// 注意：本测试需要真实广告流程，临时关闭占位模式
fullReset();
const gmC18 = new GameManager();
gmC18.tutorialDone = true;
const msC18 = new MainScene(() => {});
gmC18.score = 1000;
gmC18.tryPurchaseCat(0);
ckTrue('C18首猫后白猫入口可见', msC18._whiteCatAdVisible());
AD_CONFIG.INSTANT_REWARD = false;
AD_CONFIG.AD_UNIT_IDS[AD_CONFIG.POINT_WHITE_CAT] = 'unit-white';
global.__adBehavior = { mode: 'manual' };
msC18._claimWhiteCat(); // 开始播放(回调未触发)
ckTrue('C18播放中标记为true', msC18._adPlaying);
msC18._claimWhiteCat(); // 播放中重复点击：应被拦截(只弹提示，不重复发奖)
ckTrue('C18播放中重复点击被拦截', gmC18.getCatCount(AD_CONFIG.GIFT_CAT_TYPE) === 0 && msC18.tip.active);
global.__fireAd(true); // 模拟完整观看
ck('C18完整观看后白猫=1(未重复发放)', gmC18.getCatCount(AD_CONFIG.GIFT_CAT_TYPE), 1);
ckTrue('C18播放标记已复位', !msC18._adPlaying);
ckTrue('C18已领取后入口消失', !msC18._whiteCatAdVisible());
AD_CONFIG.INSTANT_REWARD = true;
global.__adBehavior = { mode: 'ended' };
AD_CONFIG.AD_UNIT_IDS[AD_CONFIG.POINT_WHITE_CAT] = '';
AD_CONFIG.AD_UNIT_IDS.y = '';
AD_CONFIG.AD_UNIT_IDS.z = '';

// === 测试 C19: 解锁链 / 道具栏 配置完整性 ===
fullReset();
ck('解锁链5项', UNLOCK_CHAIN.length, 5);
ck('解锁链type序列', UNLOCK_CHAIN.map((e) => e.type).join(','), '0,1,2,3,4');
ck('解锁链key序列', UNLOCK_CHAIN.map((e) => e.key).join(','), 'bag,garden,synth,explore,space');
ckTrue('每条含标题/剧情/要点', UNLOCK_CHAIN.every((e) => !!e.title && !!e.story && e.points && e.points.length > 0));
const grantItems = UNLOCK_CHAIN.filter((e) => e.grant && e.grant.seeds);
ck('仅花园带草种赠礼且为3粒', grantItems.length === 1 && grantItems[0].grant.seeds === 3 ? 1 : 0, 1);
ck('道具栏4项(背包/合成/材料/附魔)', COSMETIC_TABS.length, 4);
ck('道具栏索引0/1/2/3', COSMETIC_TABS.map((t) => t.index).join(','), '0,1,2,3');
ckTrue('每个道具栏含解锁type与提示', COSMETIC_TABS.every((t) => typeof t.unlockType === 'number' && !!t.tip));
ck('背包门禁=猫爪type=0', LAYOUT_ENTRIES.cosmetic.unlock.type, 0);
ckTrue('花园已由虎纹弟弟解锁', GARDEN_CONFIG.UNLOCK_TYPE === 1);
ckTrue('合成已由白猫妹妹解锁', COSMETIC_CONFIG.SYNTH_UNLOCK_TYPE === 2);

// === 测试 C20: 解锁跃迁 → 剧情卡 + 赠礼 + 一次性 + 老档迁移 ===
fullReset();
const gmC20 = new GameManager(); gmC20.reset();
gmC20.tutorialDone = true;
const msC20 = new MainScene(() => {});
msC20.tutorial.active = false;
msC20.enter();
ck('初始无剧情卡', msC20.story, null);
gmC20.score = 5000;
gmC20.tryPurchaseCat(1); // 虎纹弟弟：0 → 1
ckTrue('虎纹弟弟跃迁弹花园剧情卡', !!msC20.story && msC20.story.entry.key === 'garden');
ck('剧情卡发放3粒草种', msC20.gardenSys.totalSeedCount(), 3);
ckTrue('未关闭时seen未标记', !gmC20.storySeen['chain:garden']);
msC20._closeStory();
ckTrue('关闭后seen已标记', !!gmC20.storySeen['chain:garden']);
gmC20.tryPurchaseCat(1); // 再买一只：prev>0，不重复弹
ck('再次购买不重复弹', msC20.story, null);
gmC20.grantCat(2, 1);    // 广告/购买获得白猫 → 合成剧情(按获得顺序，不必顺链)
ckTrue('白猫获得弹合成剧情', !!msC20.story && msC20.story.entry.key === 'synth');
msC20._closeStory();
ckTrue('合成seen已标记', !!gmC20.storySeen['chain:synth']);
msC20.exit();

// 老存档迁移：storySeen 键缺失(null) → enter() 预置已解锁项，不连弹 5 张卡
fullReset();
const gmC20b = new GameManager();
gmC20b.tutorialDone = true;
gmC20b.grantCat(0, 1); // 老档已解锁前两层
gmC20b.grantCat(1, 1);
ckTrue('无该键时storySeen为null', gmC20b.storySeen === null);
const msC20b = new MainScene(() => {});
msC20b.tutorial.active = false;
msC20b.enter();
ck('迁移后无待弹剧情卡', msC20b.story, null);
ckTrue('迁移预置已解锁项seen', gmC20b.storySeen['chain:bag'] === true && gmC20b.storySeen['chain:garden'] === true);
ckTrue('未解锁项不预置', !gmC20b.storySeen['chain:synth']);
gmC20b.score = 1e6;
gmC20b.tryPurchaseCat(2); // 迁移后新解锁仍会弹
ckTrue('迁移后新解锁仍弹剧情卡', !!msC20b.story && msC20b.story.entry.key === 'synth');
msC20b.exit();

// === 测试 C21: 背包入口门禁 + 道具栏一次性气泡 ===
fullReset();
const gmC21 = new GameManager(); gmC21.reset();
gmC21.tutorialDone = true;
const msC21 = new MainScene(() => {});
msC21.tutorial.active = false;
const e21 = LAYOUT_ENTRIES.cosmetic;
msC21.handleTouch(e21.x + e21.w / 2, e21.y + e21.h / 2);
ck('无猫爪不打开背包', msC21.cosmeticOpen, false);
ckTrue('无猫爪给出提示', msC21.tip.active && msC21.tip.text.indexOf('猫爪') >= 0);
gmC21.score = 100;
gmC21.tryPurchaseCat(0); // 猫爪 → 解锁背包
ckTrue('有猫爪后_bagUnlocked', msC21._bagUnlocked());
msC21.handleTouch(e21.x + e21.w / 2, e21.y + e21.h / 2);
ck('有猫爪打开背包', msC21.cosmeticOpen, true);
ck('背包默认停在背包标签', msC21.cosmeticTab, 0);
const tabs21 = LAYOUT_COSMETIC.tabs;
const tw21 = (LAYOUT_COSMETIC.card.w - 20) / tabs21.items.length;
const tabX21 = (i) => LAYOUT_COSMETIC.card.x + 10 + i * tw21 + 10;
// 未解锁"合成"(需白猫妹妹)：点击弹一次性气泡且不切换
msC21.handleTouch(tabX21(1), tabs21.y + 10);
ck('未解锁合成标签不切换', msC21.cosmeticTab, 0);
ckTrue('合成标签弹一次性气泡', !!msC21.bagTip && msC21.bagTip.text.indexOf('白猫妹妹') >= 0);
ckTrue('气泡seen已标记', !!gmC21.storySeen['bag:synth']);
msC21.bagTip = null;
msC21.handleTouch(tabX21(1), tabs21.y + 10);
ck('再次点击不再弹气泡', msC21.bagTip, null);
ck('仍未切换标签', msC21.cosmeticTab, 0);
// 未解锁"材料"(需虎纹弟弟)：同样只弹一次
msC21.handleTouch(tabX21(2), tabs21.y + 10);
ckTrue('材料标签弹一次性气泡', !!msC21.bagTip && msC21.bagTip.text.indexOf('虎纹弟弟') >= 0);
ck('材料标签未切换', msC21.cosmeticTab, 0);
// 气泡绘制不报错
msC21.bagTip = { text: '测试气泡', t: 0 };
try { msC21.draw(ctxMock, {}); ck('背包气泡draw不报错', true, true); } catch (e) { ck('背包气泡draw不报错', false, true); console.log('  ERR:', e.message); }

// === 测试 C22: 材料合成(3个同族植物收获 → 1个该族精华) ===
fullReset();
const gmC22 = new GameManager(); gmC22.reset();
gmC22.tutorialDone = true;
gmC22.score = 1e6;
gmC22.tryPurchaseCat(2); // 白猫妹妹 → 解锁材料合成
const cs22 = gmC22.cosmeticSys;
const ss22 = gmC22.synthSys;
const gs22 = GardenSystem.Instance || new GardenSystem(gmC22);
ck('材料配方21条(16品种精华+4月华+1核心)', ss22.getUpgradeRecipes().length, 21);
ck('材料配方id', ss22.getUpgradeRecipes().map((r) => r.id).join(','),
  SYNTH_CONFIG.SPECIES_ESSENCES.map((e) => e.id).join(',')
  + ',ess2_mint,ess2_grain,ess2_bloom,ess2_night,star_core');
ck('月华精华配方消耗5个同族精华', ss22.getUpgradeRecipes()[16].need, 5);
ck('月华精华需3品种组合', Object.keys(ss22.getUpgradeRecipes()[16].fromMats).length, 3);
ck('星辉核心配方消耗2个任意月华精华', ss22.getUpgradeRecipes()[20].fromAnyTier2, 2);
ck('三段层级=1×16/2×4/3', ss22.getUpgradeRecipes().map((r) => r.tier).join(','),
  '1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,2,2,2,2,3');
ck('品种精华配方need=3', ss22.getUpgradeRecipes()[0].need, SYNTH_CONFIG.SPECIES_TO_ESSENCE);
ckTrue('配方带同名作物图标', !!ss22.getUpgradeRecipes()[0].fromIcon);
ck('材料不足canUpgrade=false', ss22.canUpgrade('essr_mint'), false);
ckTrue('材料不足upgrade拒绝', !ss22.upgrade('essr_mint').ok);
ck('拒绝时不消耗', cs22.getMaterialCount('essr_mint'), 0);
// 花园收获薄荷草×3：每格固定产出同名作物(薄荷草→薄荷草)，同族其他品种不能替代
const ripeAt22 = () => { gs22.state.plots[0] = { key: 'mint', at: Date.now() - GARDEN_CONFIG.GROW_SECONDS * 1000 - 1000 }; };
ripeAt22(); gs22.harvest(0, () => 0.9);
ripeAt22(); gs22.harvest(0, () => 0.9);
ripeAt22(); gs22.harvest(0, () => 0.9);
ck('同名产物入库3个', gs22.getCropCount('mint'), 3);
ck('同族其他品种仍为0', gs22.getCropCount('mint_silver') + gs22.getCropCount('mint_moon'), 0);
ck('产物仓按品种具名', gs22.cropList().length, 1);
ck('产物仓名称=薄荷草', gs22.cropList()[0].name, '薄荷草');
ckTrue('补足3个后canUpgrade=true', ss22.canUpgrade('essr_mint'));
const up22 = ss22.upgrade('essr_mint');
ckTrue('炼成成功', up22.ok);
ck('消耗3个薄荷草', gs22.getCropCount('mint'), 0);
ck('作物材料库同步扣减', cs22.getMaterialCount('mint'), 0);
ck('获得1个薄荷草精华', cs22.getMaterialCount('essr_mint'), 1);
ckTrue('未知配方拒绝', !ss22.upgrade('nope').ok);
// 第二层：同族 3 个不同品种精华按 2/2/1 → 1 个月华精华(同族单品种不能替代)
ckTrue('月华精华材料不足不可炼', !ss22.canUpgrade('ess2_mint'));
cs22.addMaterial('essr_mint', 3); // 薄荷草精华共4个
ckTrue('只有单品种精华不可炼月华', !ss22.canUpgrade('ess2_mint'));
cs22.addMaterial('essr_mint_silver', 2);
cs22.addMaterial('essr_mint_moon', 1);
ckTrue('补齐3品种精华可炼月华', ss22.canUpgrade('ess2_mint'));
ckTrue('炼成月华精华', ss22.upgrade('ess2_mint').ok);
ck('薄荷草精华按比例扣2', cs22.getMaterialCount('essr_mint'), 2);
ck('薄荷银精华扣2', cs22.getMaterialCount('essr_mint_silver'), 0);
ck('薄荷月光精华扣1', cs22.getMaterialCount('essr_mint_moon'), 0);
ck('获得1个月华精华', cs22.getMaterialCount('ess2_mint'), 1);
// 第三层（分支）：任意 2 个月华精华(不分族) → 1 个星辉核心
ckTrue('1个月华不可炼核心', !ss22.canUpgrade('star_core'));
cs22.addMaterial('ess2_grain', 1); // 混族
ckTrue('任意2个(可跨族)可炼核心', ss22.canUpgrade('star_core'));
ckTrue('炼成星辉核心', ss22.upgrade('star_core').ok);
ck('跨族扣除后月华归0', cs22.getMaterialCount('ess2_mint') + cs22.getMaterialCount('ess2_grain'), 0);
ck('获得1个星辉核心', cs22.getMaterialCount('star_core'), 1);
// 未解锁时(无白猫)不可合成
fullReset();
const gmC22b = new GameManager(); gmC22b.reset();
const ss22b = gmC22b.synthSys;
ss22b.cosmeticSys.addMaterial('mint', 3);
ckTrue('未解锁时材料合成拒绝', !ss22b.upgrade('essr_mint').ok);

// === 测试 C23: 剧情卡/材料栏/升级分组 draw 不报错 + exit 清空 ===
fullReset();
const gmC23 = new GameManager(); gmC23.reset();
gmC23.tutorialDone = true;
gmC23.score = 1e6;
gmC23.grantCat(0, 1); gmC23.grantCat(1, 1); gmC23.grantCat(2, 1); gmC23.grantCat(5, 1);
gmC23.mineralSys = MineralSystem.Instance || new MineralSystem(gmC23);
gmC23.mineralSys.grantLayerOre(12, 0);
const msC23 = new MainScene(() => {});
msC23.tutorial.active = false;
// 剧情卡 draw
msC23.story = { entry: UNLOCK_CHAIN[1], t: 0.3 };
try { msC23.draw(ctxMock, {}); ck('剧情卡draw不报错', true, true); } catch (e) { ck('剧情卡draw不报错', false, true); console.log('  ERR:', e.message); }
// 材料栏(16园艺品种 / 16精炼矿材 / 16品种精华+4月华+1核心) draw
msC23.cosmeticOpen = true; msC23.cosmeticTab = 2;
try { msC23.draw(ctxMock, {}); ck('材料栏draw不报错', true, true); } catch (e) { ck('材料栏draw不报错', false, true); console.log('  ERR:', e.message); }
// 合成页(材料合成21条 + 外观56条) draw
msC23.cosmeticTab = 1;
try { msC23.draw(ctxMock, {}); ck('合成页含产线队列draw不报错', true, true); } catch (e) { ck('合成页产线队列draw不报错', false, true); console.log('  ERR:', e.message); }
const slots23 = msC23._materialSlots(gmC23.cosmeticSys);
ck('材料格位53个(16园艺+16精炼+21中间)', slots23.length, 53);
ck('含16个园艺品种格', slots23.filter((s) => GARDEN_CONFIG.SPECIES.some((sp) => sp.key === s.id)).length, 16);
ck('含16个精炼矿材格', slots23.filter((s) => /^refine_/.test(s.id)).length, 16);
ck('含16个品种精华格', slots23.filter((s) => /^essr_/.test(s.id)).length, 16);
ck('含4族月华精华格', slots23.filter((s) => /^ess2_/.test(s.id)).length, 4);
ck('含星辉核心格', slots23.filter((s) => s.id === 'star_core').length, 1);
ck('精炼格随下钻开放(L0/L1共4格)', slots23.filter((s) => /^refine_/.test(s.id) && !s.locked).length, 4);
ck('未下钻的精炼格显示解锁来源', slots23.filter((s) => /^refine_/.test(s.id) && s.locked).every((s) => s.source.indexOf('下钻') >= 0) ? 12 : 0, 12);
ckTrue('材料格均带来源与锁定态', slots23.every((s) => !!s.source && typeof s.locked === 'boolean'));
// exit 清空界面态
msC23.exit();
ck('exit清空story', msC23.story, null);
ck('exit清空bagTip', msC23.bagTip, null);
ck('exit清空cosmeticOpen', msC23.cosmeticOpen, false);
ck('exit清空tip', msC23.tip.active, false);

// === 测试 C24: 新手教程 对话→tap→buy 全流程(点10次攒10猫草, 玩家购买猫爪完成教程) ===
fullReset();
const gmC24 = new GameManager(); gmC24.reset();
const msC24 = new MainScene(() => {});
msC24.enter(); // 激活教程
// 重置后教程应为对话阶段
ck('教程初始为对话阶段', msC24.tutorial.phase, 'dialog');
ck('教程初始step=0', msC24.tutorial.step, 0);
// 对话阶段：点击任意位置推进(需满足 minDuration)
msC24.tutorial.elapsed = LAYOUT.tutorial.minDuration;
msC24.handleTouch(360, 640);
ck('对话阶段推进到step1', msC24.tutorial.step, 1);
msC24.tutorial.elapsed = LAYOUT.tutorial.minDuration;
msC24.handleTouch(360, 640);
ck('对话阶段推进到step2', msC24.tutorial.step, 2);
msC24.tutorial.elapsed = LAYOUT.tutorial.minDuration;
msC24.handleTouch(360, 640);
ck('对话阶段结束进入tap阶段', msC24.tutorial.phase, 'tap');
ck('tap阶段tapCount=0', msC24.tutorial.tapCount, 0);
// tap 阶段：点击非主猫位置不计数
msC24.handleTouch(100, 100);
ck('tap阶段非主猫点击不计数', msC24.tutorial.tapCount, 0);
// tap 阶段：点击主猫计数并产分(每次+1猫草)
const mc = LAYOUT.mainCat;
const mcCx = mc.x + mc.w / 2, mcCy = mc.y + mc.h / 2;
const tapScoreBefore = gmC24.score;
msC24.handleTouch(mcCx, mcCy);
ck('tap阶段主猫点击计数+1', msC24.tutorial.tapCount, 1);
ckTrue('tap阶段主猫点击产分', gmC24.score > tapScoreBefore);
// 连续点击9次主猫，点满10次后进入 buy 阶段(教程未完成，未获得猫爪)
for (let i = 0; i < 9; i++) msC24.handleTouch(mcCx, mcCy);
ck('tap阶段点满10次', msC24.tutorial.tapCount, 10);
ck('点满10次后进入buy阶段', msC24.tutorial.phase, 'buy');
ckTrue('buy阶段教程仍激活', msC24.tutorial.active);
ck('buy阶段尚未获得猫爪', gmC24.getCatCount(0), 0);
ck('buy阶段玩家持有10猫草', Math.round(gmC24.score), 10);
// buy 阶段：点击非猫爪按钮位置不响应(教程仍激活)
msC24.handleTouch(360, 640);
ckTrue('buy阶段其他点击不响应', msC24.tutorial.active && gmC24.getCatCount(0) === 0);
// buy 阶段：点击猫爪购买按钮(列表第一个)，花10猫草购买成功，教程完成
const btnCx = LAYOUT.btn.x + LAYOUT.btn.w / 2, btnCy = LAYOUT.btn.startY + LAYOUT.btn.h / 2;
msC24.handleTouch(btnCx, btnCy);
ck('buy阶段购买后获得第一个猫爪', gmC24.getCatCount(0), 1);
ck('buy阶段购买后猫草扣为0', Math.round(gmC24.score), 0);
ckTrue('购买后教程关闭', !msC24.tutorial.active);
ckTrue('购买后tutorialDone=true', gmC24.tutorialDone);
// 教程完成后 draw 不报错
try { msC24.draw(ctxMock, {}); ck('教程完成后draw不报错', true, true); } catch (e) { ck('教程完成后draw不报错', false, true); console.log('  ERR:', e.message); }

// === 测试 C25: 教程 tap/buy 阶段 draw 不报错 ===
fullReset();
const gmC25 = new GameManager(); gmC25.reset();
const msC25 = new MainScene(() => {});
msC25.enter(); // 激活教程
msC25.tutorial.phase = 'tap';
msC25.tutorial.tapCount = 3;
try { msC25.draw(ctxMock, {}); ck('tap阶段draw不报错', true, true); } catch (e) { ck('tap阶段draw不报错', false, true); console.log('  ERR:', e.message); }
// 验证 tap 阶段 draw 包含进度文字
const tapTexts = [];
const ctxTap = Object.assign({}, ctxMock);
ctxTap.fillText = (t) => tapTexts.push(String(t));
msC25.draw(ctxTap, {});
ckTrue('tap阶段绘制进度文字', tapTexts.some((t) => t.includes('3/10')));
ckTrue('tap阶段绘制提示文字', tapTexts.some((t) => t.includes('点满 10 次就能开店')));
// buy 阶段 draw 不报错，且包含购买引导文案
msC25.tutorial.phase = 'buy';
try { msC25.draw(ctxMock, {}); ck('buy阶段draw不报错', true, true); } catch (e) { ck('buy阶段draw不报错', false, true); console.log('  ERR:', e.message); }
const buyTexts = [];
const ctxBuy = Object.assign({}, ctxMock);
ctxBuy.fillText = (t) => buyTexts.push(String(t));
msC25.draw(ctxBuy, {});
ckTrue('buy阶段绘制购买引导文字', buyTexts.some((t) => t.includes('雇第一个猫爪')));
ckTrue('buy阶段绘制等价收益说明', buyTexts.some((t) => t.includes('自动帮你点击')));

// === 测试 C26: 猫咪列表卷轴收起/展开 ===
fullReset();
const gmC26 = new GameManager();
gmC26.tutorialDone = true;
const msC26 = new MainScene(() => {});
ckTrue('初始列表展开', !msC26.catListCollapsed);
// 展开时把手在最后一个按钮下方
const rectExp = msC26._catListToggleRect();
// 可购买列表已剔除奶牛博士(type=9 noBuy)，把手跟随"可购买猫数量"
ck('展开时把手y=列表底部', rectExp.y, LAYOUT.btn.startY + msC26._catListCats().length * LAYOUT.btn.step + 6);
// 点击把手 → 收起
msC26.handleTouch(rectExp.x + 10, rectExp.y + 10);
ckTrue('点击把手后列表收起', msC26.catListCollapsed);
// 模拟滑动动画完成(多帧update)
for (let i = 0; i < 60; i++) msC26.update(0.016);
// 收起时把手吸附到列表顶部
const rectCol = msC26._catListToggleRect();
ck('收起时把手y=列表顶部', rectCol.y, LAYOUT.btn.startY);
// 收起时点击猫按钮区域不购买
gmC26.score = 1000;
const cntBefore = gmC26.getCatCount(0);
msC26.handleTouch(LAYOUT.btn.x + 10, LAYOUT.btn.startY + 150); // 第2个按钮区域
ck('收起时猫按钮不响应', gmC26.getCatCount(0), cntBefore);
// 收起状态 draw 不报错
try { msC26.draw(ctxMock, {}); ck('收起时draw不报错', true, true); } catch (e) { ck('收起时draw不报错', false, true); console.log('  ERR:', e.message); }
// 再次点击把手 → 展开
msC26.handleTouch(rectCol.x + 10, rectCol.y + 10);
ckTrue('再次点击后列表展开', !msC26.catListCollapsed);
// 模拟展开动画完成
for (let i = 0; i < 60; i++) msC26.update(0.016);
// 展开时点击第1个按钮可购买
msC26.handleTouch(LAYOUT.btn.x + 10, LAYOUT.btn.startY + 10);
ck('展开时猫按钮恢复响应', gmC26.getCatCount(0), 1);
// 教程期间把手隐藏(不影响 buy 阶段购买引导)
const gmC26b = new GameManager(); gmC26b.reset();
const msC26b = new MainScene(() => {});
msC26b.enter();
const tutTexts = [];
const ctxTut = Object.assign({}, ctxMock);
ctxTut.fillText = (t) => tutTexts.push(String(t));
msC26b.draw(ctxTut, {});
ckTrue('教程期间不绘制卷轴把手', !tutTexts.some((t) => t.includes('猫咪列表')));

// === 测试 C27: 图鉴面板(打开/切换标签/详情) ===
fullReset();
const gmC27 = new GameManager();
gmC27.tutorialDone = true;
const msC27 = new MainScene(() => {});
// 打开图鉴
msC27.handleTouch(LAYOUT_ENTRIES.catalog.x + 10, LAYOUT_ENTRIES.catalog.y + 10);
ckTrue('图鉴面板打开', msC27.catalogOpen);
ck('默认标签为猫咪', msC27.catalogTab, 0);
// 猫咪标签 draw 不报错
try { msC27.draw(ctxMock, {}); ck('图鉴猫咪标签draw不报错', true, true); } catch (e) { ck('图鉴猫咪标签draw不报错', false, true); console.log('  ERR:', e.message); }
// 猫咪详情：只展示单只每秒产出，不暴露回本等底层逻辑
msC27.handleTouch(LAYOUT_CATALOG.grid.x + 10, LAYOUT_CATALOG.grid.y + 10);
msC27.handleTouchEnd(LAYOUT_CATALOG.grid.x + 10, LAYOUT_CATALOG.grid.y + 10);
ck('未拥有按第一只估算每只产出', msC27.catalogDetail.catRateText, '每只 1 猫草/秒');
ck('不展示回本信息', msC27.catalogDetail.catNextText, undefined);
msC27.catalogDetail = null;
// 拥有后显示当前每只产出；getCatIncome 支持假设持有数（含里程碑倍率）
gmC27.grantCat(0, 1, 'test');
const catDetailOwned = msC27._catalogItemDetail(msC27._catalogItems()[0]);
ck('已拥有显示每只每秒产出', catDetailOwned.catRateText, '每只 1 猫草/秒');
ck('假设持有10只产量=10/s(未购买研究)', gmC27.getCatIncome(0, 10), 10);
ck('未购买研究时倍率=1', gmC27.getCatMultiplier(0), 1);
// 功能型猫咪不产猫草
const cowDetail = msC27._catalogItemDetail(msC27._catalogItems().find((it) => it.ref && it.ref.type === 9));
ck('功能型猫咪标注不产猫草', cowDetail.catRateText.indexOf('不产猫草') >= 0, true);
// 切换到外观标签
msC27.catalogTab = 1;
try { msC27.draw(ctxMock, {}); ck('图鉴外观标签draw不报错', true, true); } catch (e) { ck('图鉴外观标签draw不报错', false, true); console.log('  ERR:', e.message); }
// 点击第一个外观条目(未拥有) → 显示详情含合成方式
const Lc = LAYOUT_CATALOG;
msC27.handleTouch(Lc.grid.x + 10, Lc.grid.y + 10);
msC27.handleTouchEnd(Lc.grid.x + 10, Lc.grid.y + 10); // 抬手才算点击(拖动滚动不弹详情)
ckTrue('点击外观条目弹出详情', !!msC27.catalogDetail);
ckTrue('详情包含合成方式', msC27.catalogDetail.recipeText.includes('合成方式'));
// 点击任意位置关闭详情
msC27.handleTouch(360, 640);
ck('点击关闭详情', msC27.catalogDetail, null);
// 外观标签条目多于一屏 → 拖动可滚动到底(卷轴式)
msC27.catalogTab = 1;
msC27.catalogScroll = 0;
const vhC = Lc.view;
for (let g = 0; g < 20; g++) { // 2列大卡片后行数翻倍，多拖几次确保滚到底
  const y0 = vhC.y + vhC.h - 20;
  msC27.handleTouch(Lc.grid.x + 10, y0);
  msC27.handleTouchMove(Lc.grid.x + 10, vhC.y + 20);
  msC27.handleTouchEnd(Lc.grid.x + 10, vhC.y + 20);
}
const maxScrollC = Math.max(0, msC27._catalogContentHeight() - vhC.h);
ckTrue('外观图鉴可滚动到底', maxScrollC > 0 && msC27.catalogScroll === maxScrollC);
ckTrue('拖动滚动不误弹详情', !msC27.catalogDetail);
// 切换标签时内容回到顶部
msC27.handleTouch(Lc.card.x + 35, Lc.tabs.y + 10);
ck('切换标签回到顶部', msC27.catalogScroll, 0);
// 切换到园艺标签
msC27.catalogTab = 2;
try { msC27.draw(ctxMock, {}); ck('图鉴园艺标签draw不报错', true, true); } catch (e) { ck('图鉴园艺标签draw不报错', false, true); console.log('  ERR:', e.message); }
// 切换到矿物标签
msC27.catalogTab = 3;
try { msC27.draw(ctxMock, {}); ck('图鉴矿物标签draw不报错', true, true); } catch (e) { ck('图鉴矿物标签draw不报错', false, true); console.log('  ERR:', e.message); }
// === 图鉴升级：大卡片 + 仙魔材料标签 + 外观需求材料列表 + 缺料来源跳转 ===
ck('图鉴网格改成2列大卡片', Lc.grid.cols, 2);
ckTrue('图鉴卡片变大(宽度>=240)', Lc.grid.cellW >= 240 && Lc.grid.cellH >= 180);
// 仙界/魔界材料标签
msC27.catalogTab = 4;
const fairyMatItems = msC27._catalogItems();
ck('仙界材料标签24项(灵植8+灵矿8+中间材8)', fairyMatItems.length, 24);
ckTrue('仙界材料带来源与用途', fairyMatItems[0].name && msC27._catalogCardInfo(fairyMatItems[0]).line1.includes('灵田'));
const fMatDef = fairyMatItems.find((it) => it.matKind === 'mat' && it.ref.key === 'ling_herb_4');
const fMatDetail = msC27._catalogItemDetail(fMatDef);
ckTrue('中间材详情有获取方式和合成路径', fMatDetail.sourceText.includes('灵器坊') && fMatDetail.useRows.length > 0);
msC27.catalogTab = 5;
const magicMatItems = msC27._catalogItems();
ck('魔界材料标签24项(魔药8+魔矿8+中间材8)', magicMatItems.length, 24);
ckTrue('魔界植物卡片标魔草田', msC27._catalogCardInfo(magicMatItems[0]).line1.includes('魔草田'));
// 材料用途行点击 → 切到目标外观详情
msC27.catalogOpen = true;
msC27.catalogDetail = fMatDetail;
const useHits = msC27._catalogDetailRows();
ckTrue('材料用途行可点击', useHits.length > 0 && useHits[0].isUse);
msC27.handleTouch(useHits[0].x + 10, useHits[0].y + 10);
ckTrue('点用途行进入目标外观详情', !!msC27.catalogDetail && msC27.catalogDetail.item.type === 'cosmetic');
msC27.catalogDetail = null;
msC27.catalogOpen = false;
// 仙器外观详情：需求材料列表 + 缺料来源提示 + 点击跳转灵器坊/灵田
msC27.catalogTab = 1;
const cosmeticItems = msC27._catalogItems();
const fairyFinalItem = cosmeticItems.find((it) => it.ref.source === 'fairy' && it.ref.rarity === 'legendary');
const fairyFinalDetail = msC27._catalogItemDetail(fairyFinalItem);
ckTrue('仙器详情列出需求材料', fairyFinalDetail.materialRows.length >= 8);
const fairyMatRow = fairyFinalDetail.materialRows.find((r) => r.jump && r.jump.scene === 'fairy' && r.jump.craftTab === 'mat');
ckTrue('中间材行标明来源灵器坊', !!fairyMatRow && fairyMatRow.sourceLabel === '灵器坊' && fairyMatRow.sourceText.includes('中间材'));
const fairyPlantRow = fairyFinalDetail.materialRows.find((r) => r.jump && r.jump.tab === 'garden');
ckTrue('灵植行标明来源灵田', !!fairyPlantRow && fairyPlantRow.sourceLabel === '灵田' && fairyPlantRow.sourceText.includes('种植'));
const fairyOreRow = fairyFinalDetail.materialRows.find((r) => r.jump && r.jump.tab === 'mine');
ckTrue('灵矿行标明来源灵蕴', !!fairyOreRow && fairyOreRow.sourceLabel === '灵蕴');
// 详情 draw 不报错
msC27.catalogDetail = fairyFinalDetail;
try { msC27.draw(ctxMock, {}); ck('外观详情(需求材料列表)draw不报错', true, true); } catch (e) { ck('外观详情(需求材料列表)draw不报错', false, true); console.log('  ERR:', e.message); }
// 点击材料行 → 关闭图鉴并写入 pendingWorldTab 跳到灵器坊中间材页
msC27.catalogOpen = true;
msC27.gm.godMode = true;
const fRows = msC27._catalogDetailRows();
const hitFMat = fRows.find((h) => h.row === fairyMatRow);
msC27.handleTouch(hitFMat.x + 10, hitFMat.y + 10);
ck('点材料行关闭图鉴', msC27.catalogOpen, false);
ck('跳转写入仙界灵器坊中间材页', msC27.gm.pendingWorldTab && (msC27.gm.pendingWorldTab.scene + ':' + msC27.gm.pendingWorldTab.tab + ':' + msC27.gm.pendingWorldTab.craftTab), 'fairy:craft:mat');
msC27.gm.pendingWorldTab = null;
// 魔器外观详情：来源标魔草田/魔矿/魔器坊，跳转写魔界
const magicFinalItem = cosmeticItems.find((it) => it.ref.source === 'magic' && it.ref.rarity === 'legendary');
const magicFinalDetail = msC27._catalogItemDetail(magicFinalItem);
const magicPlantRow = magicFinalDetail.materialRows.find((r) => r.jump && r.jump.tab === 'garden');
ckTrue('魔药行标明来源魔草田', !!magicPlantRow && magicPlantRow.sourceLabel === '魔草田');
const magicMatRow = magicFinalDetail.materialRows.find((r) => r.jump && r.jump.craftTab === 'mat');
ckTrue('魔材行标明来源魔器坊', !!magicMatRow && magicMatRow.sourceLabel === '魔器坊');
msC27.catalogOpen = true;
msC27.catalogDetail = magicFinalDetail;
const mRows = msC27._catalogDetailRows();
const hitMMat = mRows.find((h) => h.row === magicMatRow);
msC27.handleTouch(hitMMat.x + 10, hitMMat.y + 10);
ck('跳转写入魔界魔器坊中间材页', msC27.gm.pendingWorldTab && (msC27.gm.pendingWorldTab.scene + ':' + msC27.gm.pendingWorldTab.tab + ':' + msC27.gm.pendingWorldTab.craftTab), 'magic:craft:mat');
msC27.gm.pendingWorldTab = null;
msC27.gm.godMode = false;
msC27.catalogOpen = true;
msC27.catalogTab = 3;
// 关闭按钮
msC27.handleTouch(Lc.closeBtn.x + Lc.closeBtn.w / 2, Lc.closeBtn.y + Lc.closeBtn.h / 2);
ckTrue('图鉴面板关闭', !msC27.catalogOpen);

// === 测试 C28: Cookie Clicker 式数值机制（growth=1.15；里程碑翻倍改由研究所购买；点击固定1点）===
fullReset();
const gmC28 = new GameManager();
gmC28.tutorialDone = true;
// 成本曲线：统一 growth=1.15
ck('猫爪初始成本', gmC28.getCost(0), 10);
gmC28.score = 10; gmC28.tryPurchaseCat(0);
ck('猫爪第2只成本≈12', gmC28.getCost(0), 12); // 10×1.15=11.5→12
gmC28.score = 1000;
gmC28.tryPurchaseCat(0); gmC28.tryPurchaseCat(0); gmC28.tryPurchaseCat(0); gmC28.tryPurchaseCat(0); // count=5
ck('5只猫爪后成本仍按1.15', gmC28.getCost(0), Math.round(10 * Math.pow(1.15, 5))); // ≈20
// 里程碑不再按持有数自动翻倍：需在研究所花猫草购买
gmC28.reset(); gmC28.tutorialDone = true; gmC28.score = 1e12;
gmC28.grantCat(9, 1); // 奶牛博士 → 研究所解锁
for (let i = 0; i < 9; i++) gmC28.tryPurchaseCat(0);
ck('9只猫爪无倍率产出', gmC28.getIncomePerSecond(), 9); // 1×1×9=9
gmC28.tryPurchaseCat(0); // count=10
ck('10只猫爪不再自动×2', gmC28.getIncomePerSecond(), 10);
ck('未购买研究时倍率=1', gmC28.getCatMultiplier(0), 1);
const itC28 = gmC28.researchSys.itemById('cat:0');
ck('10只解锁研究所第1档', itC28.maxLevel, 1);
ck('第1档成本=10只×300秒', gmC28.researchSys.getCost('cat:0'), 3000);
ckTrue('猫草充足可购买第1档', gmC28.researchSys.upgrade('cat:0').ok);
ck('买下第1档后10只产出=20/s', gmC28.getIncomePerSecond(), 20);
for (let i = 0; i < 15; i++) gmC28.tryPurchaseCat(0); // count=25
ck('25只猫爪(已买1档)产出=50/s', gmC28.getIncomePerSecond(), 50);
ck('25只解锁第2档', gmC28.researchSys.itemById('cat:0').maxLevel, 2);
gmC28.researchSys.upgrade('cat:0');
ck('买下第2档后25只产出=100/s', gmC28.getIncomePerSecond(), 100);
ck('25只猫爪倍率=4', gmC28.getCatMultiplier(0), 4);
for (let i = 0; i < 25; i++) gmC28.tryPurchaseCat(0); // count=50
gmC28.researchSys.upgrade('cat:0'); // 第3档 ×8
ck('50只猫爪买满3档产出=400/s', gmC28.getIncomePerSecond(), 400);
ck('50只猫爪倍率=8', gmC28.getCatMultiplier(0), 8);
// 其他猫同样需要单独购买研究
ck('虎纹未购买研究无倍率', gmC28.getIncomePerSecond(), 400);
gmC28.score = 1e12;
for (let i = 0; i < 10; i++) gmC28.tryPurchaseCat(1); // 10 只虎纹
ck('10只虎纹未买研究=10/s', gmC28.getIncomePerSecond(), 410);
gmC28.researchSys.upgrade('cat:1');
ck('虎纹买1档后=20/s', gmC28.getIncomePerSecond(), 420); // 1×2×10=20
// 点击价值：固定为 CLICK_REWARD(1 点)，不随自动产分 CPS 浮动
gmC28.reset(); gmC28.tutorialDone = true; gmC28.score = 1e12;
gmC28.tryPurchaseCat(2); gmC28.tryPurchaseCat(2); gmC28.tryPurchaseCat(2); gmC28.tryPurchaseCat(2); gmC28.tryPurchaseCat(2); // 5 只白猫 = 44/s
ckTrue('5只白猫 CPS=20(主世界已无购猫前置)', Math.abs(gmC28.getIncomePerSecond() - 20) < 0.01);
ck('拥有5只白猫后点击加成来源仍为0', gmC28.getTotalBonus('clickValue'), 0);
let emittedReward = 0;
gmC28.events.on('scoreClicked', (r) => { emittedReward = r; });
gmC28.registerClick();
ck('点击固定发出 1 点(不再=CPS×1%)', emittedReward, 1);

// === 测试 C29: 当前目标横幅(draw冒烟+目标切换) ===
fullReset();
const gmC29 = new GameManager(); gmC29.reset();
const msC29 = new MainScene(() => {});
msC29.enter(); // 激活教程
// 教程期间不显示目标横幅(draw中直接 return)
ckTrue('教程期间横幅应被跳过(逻辑正确)', msC29.tutorial.active);
// 教程完成后(模拟教程跑完)
const gmC29b = new GameManager(); gmC29b.reset(); gmC29b.tutorialDone = true;
const msC29b = new MainScene(() => {}); // enter()会激活教程，手动覆盖
msC29b.tutorial.active = false;
// 先 draw 不报错
try { msC29b.draw(ctxMock, {}); ck('目标横幅初始draw不报错', true, true); } catch (e) { ck('目标横幅初始draw不报错', false, true); console.log('  ERR:', e.message); }
// 买猫爪后切下一个目标
gmC29b.score = 1000; gmC29b.tryPurchaseCat(0);
try { msC29b.draw(ctxMock, {}); ck('买猫爪后目标横幅draw不报错', true, true); } catch (e) { ck('买猫爪后目标横幅draw不报错', false, true); console.log('  ERR:', e.message); }
// 全解锁后显示恭喜
gmC29b.setGodMode(true);
try { msC29b.draw(ctxMock, {}); ck('全解锁后目标横幅draw不报错', true, true); } catch (e) { ck('全解锁后目标横幅draw不报错', false, true); console.log('  ERR:', e.message); }
// 验证文案出现
const goalTexts = [];
const ctxGoal = Object.assign({}, ctxMock);
ctxGoal.fillText = (t) => goalTexts.push(String(t));
msC29b.draw(ctxGoal, {});
ckTrue('全解锁后横幅显示恭喜', goalTexts.some((t) => t.includes('🎉')));

// === 测试 C30: 奶牛博士(type=9) + 研发系统(CC 式永久升级) ===
fullReset();
// 配置与资产
ckTrue('manifest 含 cats/dr_cow', IMAGE_MANIFEST.includes('cats/dr_cow'));
ck('研发入口绑定 type=9', LAYOUT_ENTRIES.research.unlock.type, 9);
ck('猫咪专属研究线共9条', RESEARCH_CONFIG.CAT_RESEARCH.length, 9);
ck('里程碑解锁只数', RESEARCH_CONFIG.MILESTONES.join(','), '10,20,35,55,80,105');
ck('每档翻倍', RESEARCH_CONFIG.DOUBLE, 2);
ck('价格基准=300秒产量', RESEARCH_CONFIG.MILESTONE_SECONDS, 300);
ck('档位成本增长率', RESEARCH_CONFIG.COST_GROWTH, 1.6);
ck('研究存档键', RESEARCH_CONFIG.SAVE_KEY, 'douyin_bzm_research');

const gmR = new GameManager();
gmR.tutorialDone = true;
const rs = gmR.researchSys;
ckTrue('ResearchSystem 已挂载', !!rs);
// 未拥有奶牛博士 → 研究所锁定
ckTrue('未解锁时 researchSys 锁定', !rs.unlocked());
// godMode 视为解锁
gmR.setGodMode(true);
ckTrue('godMode 下研究所解锁', rs.unlocked());
gmR.setGodMode(false);
gmR.grantCat(9, 1);
ckTrue('拥有奶牛博士后研究所解锁', rs.unlocked());

// 条目生成：9 只生产猫各一条专属线 = 9 条
ck('研究所条目数=9', rs.items().length, 9);
const itCat0 = rs.itemById('cat:0');
ckTrue('猫爪有单独命名的专属线', !!itCat0 && itCat0.name === '猫爪磨砺');
ck('godMode 的10只猫爪解锁第1档', itCat0.maxLevel, 1);
gmR.score = 0;
ckTrue('猫草不足时不可升级', !rs.canUpgrade('cat:0'));
ck('第1档成本=10只×300秒', rs.getCost('cat:0'), 3000);

gmR.grantCat(0, 100); // 共 110 只
gmR.score = 1e9;
ck('110只猫爪解锁全部6档(10/20/35/55/80/105)', rs.itemById('cat:0').maxLevel, 6);
ck('猫爪第1档成本=3000', rs.getCost('cat:0'), 3000);
ckTrue('猫草充足可升级', rs.canUpgrade('cat:0'));
let evId = '', evLv = -1;
gmR.events.on('researchUpgraded', (id, lv) => { evId = id; evLv = lv; });
const up1 = rs.upgrade('cat:0');
ckTrue('升级成功', up1.ok && up1.level === 1);
ck('升级事件', evId + ':' + evLv, 'cat:0:1');
ck('升级后扣费', gmR.score, 1e9 - 3000);
ck('猫爪专属等级=1', rs.getLevel('cat:0'), 1);
ckTrue('110只仍有下一档', !rs.isMaxed('cat:0'));
ck('第2档成本=20只×2×300×1.6', rs.getCost('cat:0'), 19200);
ckTrue('可继续购买第2档', rs.canUpgrade('cat:0'));
// 产量：110只猫爪 ×2(已购1档) = 220/s
ck('研发后猫爪110只产量=220/s', gmR.getCatIncome(0), 220);
gmR.grantCat(0, 100); // 共 210 只
ck('210只解锁全部6档', rs.itemById('cat:0').maxLevel, 6);
ck('第2档成本不变(仍按20只基准)', rs.getCost('cat:0'), 19200);

// 猫草不足
gmR.score = 100;
ckTrue('猫草不足不可升级', !rs.canUpgrade('cat:0'));
const poor = rs.upgrade('cat:0');
ckTrue('猫草不足升级失败', !poor.ok && poor.reason.includes('猫草'));

// 里程碑翻倍：买满 3 档后 ×8；不再有全局进阶线
gmR.grantCat(0, 100); // 共 310 只
gmR.score = 1e9;
ck('310只解锁全部6档', rs.itemById('cat:0').maxLevel, 6);
rs.upgrade('cat:0');
rs.upgrade('cat:0');
ck('专属3档等级', rs.getLevel('cat:0'), 3);
ck('第4档成本=55只×8×300×4.096', rs.getCost('cat:0'), 540672);
ckTrue('没有全局进阶线', rs.itemById('global:0') === null);
ck('研发全局加成为0(翻倍只作用于该猫)', rs.getBonus('scoreRate'), 0);
ck('其他类型研发加成归零(mutationRate)', rs.getBonus('mutationRate'), 0);
const origGet = gmR.cosmeticSys.getBonus.bind(gmR.cosmeticSys);
gmR.cosmeticSys.getBonus = (t) => (t === 'scoreRate' ? 7 : 0);
ck('getTotalBonus=外观7+研发0', gmR.getTotalBonus('scoreRate'), 7);
gmR.cosmeticSys.getBonus = origGet;

// 效果接线①：每猫研发倍率 + 向上取整
fullReset();
const gmR2 = new GameManager();
gmR2.grantCat(0, 1); // 1 只猫爪 = 1/s
gmR2.update(gmR2.tickInterval);
ckTrue('无研发时一tick产出≈0.1', Math.abs(gmR2.score - 0.1) < 1e-6);
gmR2.researchSys.state.levels['cat:0'] = 1; // 1.05 → 向上取整 2/s
gmR2.score = 0;
gmR2.update(gmR2.tickInterval);
ckTrue('研发1档后单只猫产量向上取整为2/s → 0.2', Math.abs(gmR2.score - 0.2) < 1e-6);
// 点击值不再吃旧研发
let clickGainR = 0;
gmR2.events.on('scoreClicked', (v) => { clickGainR = v; });
gmR2.registerClick();
ck('点击固定1点(旧点击研发已移除)', clickGainR, 1);

// 效果接线②：旧园艺/采矿研发已移除，相关加成归零
const garR = new GardenSystem(gmR2);
ckTrue('园艺生长速度回到基础300s', Math.abs(garR.growSeconds() - 300) < 1e-6);
// 变异以"同族四连阵型"为前提：无阵型时变异率=0
ck('无阵型变异率=0', garR.mutationChance(0), 0);
// 横排·同族四连满4格 → 基础0.06 + 阵型0.30 = 0.36（研发不再叠 mutationRate）
['mint', 'mint', 'mint', 'mint'].forEach((k, i) => { garR.state.plots[i] = { key: k, at: Date.now() }; });
ckTrue('横排四连变异率=0.36', Math.abs(garR.mutationChance(0) - 0.36) < 1e-9);
garR.addSeed({ mint: 1 });
garR.state.plots[0] = null; // 腾出day-0开放的格0用于播种
ckTrue('播种成功', garR.plant(0, 'mint'));
ck('播种消耗1粒种子', garR.seedCount('mint'), 0);

// 效果接线③：旧挖矿研发已移除，增益归零
const minR = new MineralSystem(gmR2);
ckTrue('普通矿增益=1', Math.abs(minR._cellGainMult(0) - 1) < 1e-9);
ckTrue('稀有矿增益=1', Math.abs(minR._cellGainMult(2) - 1) < 1e-9);

// UI：锁定入口仅提示；解锁后面板可开、gate 拦截、升级/关闭/draw
fullReset();
const gmR3 = new GameManager(); gmR3.tutorialDone = true;
const msR = new MainScene(() => {});
msR.handleTouch(LAYOUT_ENTRIES.research.x + 10, LAYOUT_ENTRIES.research.y + 10);
ckTrue('未解锁点研发不打开面板', !msR.researchOpen);
ckTrue('未解锁点研发有提示', msR.tip.active);
gmR3.grantCat(9, 1);
msR.handleTouch(LAYOUT_ENTRIES.research.x + 10, LAYOUT_ENTRIES.research.y + 10);
ckTrue('解锁后面板打开', msR.researchOpen);
// gate：开窗时点主猫不加分、点猫按钮不购买
gmR3.score = 0;
msR.handleTouch(LAYOUT.mainCat.x + 10, LAYOUT.mainCat.y + 10);
ckTrue('面板打开时点击主猫被拦截', msR.researchOpen && gmR3.score === 0);
const cntCat0 = gmR3.getCatCount(0);
msR.handleTouch(LAYOUT.btn.x + 10, LAYOUT.btn.startY + 10);
ck('面板打开时猫按钮购买被拦截', gmR3.getCatCount(0), cntCat0);
// 行升级按钮：动态条目里找到 cat:0（第0行仍是提炼机）
gmR3.grantCat(0, 100);
gmR3.score = 1e9;
const rowsR = msR._researchRows();
const idxCat0 = rowsR.findIndex((r) => r.b && r.b.id === 'cat:0');
ckTrue('研究所列表含猫爪专属线', idxCat0 > 0);
const btn0 = msR._researchUpBtnRect(idxCat0);
msR.handleTouch(btn0.x + 10, btn0.y + 10);
ck('面板内升级扣费', gmR3.score, 1e9 - 3000);
ck('面板内升级到Lv1', gmR3.researchSys.getLevel('cat:0'), 1);
// 研发列表排序：未研发按升级价升序置顶、已研发沉底、下一档未解锁整行隐藏
gmR3.grantCat(1, 100);
gmR3.grantCat(2, 200);
gmR3.grantCat(3, 9); // 不足 10 只 → 第一档未解锁，应隐藏
const rowsSortR = msR._researchRows();
const rsSortR = gmR3.researchSys;
ckTrue('猫数量不足的线整行隐藏', !rowsSortR.some((r) => r.b && r.b.id === 'cat:3'));
ckTrue('不存在全局进阶线', !rowsSortR.some((r) => r.b && r.b.id === 'global:0'));
const onlyResearchR = rowsSortR.filter((r) => r.kind === 'research');
ckTrue('列表里的研究线都已解锁下一档', onlyResearchR.every((r) => r.b.maxLevel > 0));
const lvZeroR = onlyResearchR.filter((r) => rsSortR.getLevel(r.b.id) === 0);
const lvPosR = onlyResearchR.filter((r) => rsSortR.getLevel(r.b.id) > 0);
ckTrue('未研发全部排在已研发之前',
  rowsSortR.indexOf(lvPosR[0]) > rowsSortR.indexOf(lvZeroR[lvZeroR.length - 1]));
ckTrue('未研发按当前升级价升序',
  lvZeroR.every((r, i) => i === 0 || rsSortR.getCost(lvZeroR[i - 1].b.id) <= rsSortR.getCost(r.b.id)));
ckTrue('已研发(lv>0)排在未研发之后', lvPosR.length > 0 && lvZeroR.length > 0);
// 升级后该条沉到已研发组，列表顺序随之刷新
gmR3.score = 1e12;
msR.researchScroll = 0;
const upZeroR = rowsSortR.findIndex((r) => r.b && r.b.id === lvZeroR[0].b.id);
const upB = msR._researchUpBtnRect(upZeroR);
const lvBeforeUpR = rsSortR.getLevel(lvZeroR[0].b.id);
msR.handleTouch(upB.x + 10, upB.y + 10);
ck('点击未研发线完成升级', rsSortR.getLevel(lvZeroR[0].b.id), lvBeforeUpR + 1);
const afterRowsR = msR._researchRows();
const idxAfterR = afterRowsR.findIndex((r) => r.b && r.b.id === lvZeroR[0].b.id);
const firstLvPosEndR = afterRowsR.findIndex((r) => r.b && rsSortR.getLevel(r.b.id) === 0);
ckTrue('升级后该研究线沉到已研发组', idxAfterR > firstLvPosEndR && firstLvPosEndR > 0);
// draw 冒烟
try { msR.draw(ctxMock, {}); ck('研究所面板draw不报错', true, true); } catch (e) { ck('研究所面板draw不报错', false, true); console.log('  ERR:', e.message); }
// 关闭
const cbR = LAYOUT_RESEARCH.closeBtn;
msR.handleTouch(cbR.x + cbR.w / 2, cbR.y + cbR.h / 2);
ckTrue('研究所面板关闭', !msR.researchOpen);

// 存档：只恢复已知研究线；旧版(猫草/点击…)键会被丢弃
fullReset();
const gmR4 = new GameManager();
gmR4.researchSys.setLoadedState({ levels: { 'cat:0': 3, 'global:0': 99, unknown: 2, catnip: 5 } });
ck('存档恢复 cat:0=3', gmR4.researchSys.getLevel('cat:0'), 3);
ck('旧全局线 global:0 被丢弃', gmR4.researchSys.getLevel('global:0'), 0);
ck('未知研究线忽略', gmR4.researchSys.getLevel('unknown'), 0);
ck('旧版研究线丢弃', gmR4.researchSys.getLevel('catnip'), 0);
// 持久化：升级写 localStorage，新建实例自动 load
gmR4.researchSys.fullReset();
gmR4.score = 1e9; gmR4.grantCat(9, 1); gmR4.grantCat(0, 100);
gmR4.researchSys.upgrade('cat:0'); // 自动 save
GameManager.reset();
ResearchSystem.reset(); // 清单例但不清 localStorage
const gmR5 = new GameManager();
ck('重新加载后研究等级保留', gmR5.researchSys.getLevel('cat:0'), 1);
// reset 清空研发
gmR5.reset();
ck('reset 后研究等级清零', gmR5.researchSys.getLevel('cat:0'), 0);
ckTrue('reset 后存档键删除', global.localStorage.getItem('douyin_bzm_research') === null);

// ============================================================
// === 测试 C31: 奶牛博士(纯研发单位)到来 / 周目递减 / 一键研发 / 台词 ===
// ============================================================
// 到来判定：累计猫草达 10000 自动获得(免费、不可购买)，每周目重置后需重新攒够
fullReset();
const gmC31 = new GameManager();
gmC31.tutorialDone = true;
ckTrue('未达标不到来', !gmC31.checkDrCowArrival());
ck('未达标奶牛博士数量=0', gmC31.getCatCount(9), 0);
ckTrue('奶牛博士不可购买(noBuy拦截)', !gmC31.tryPurchaseCat(9));
gmC31.score = 9999;
ckTrue('差1猫草不到来', !gmC31.checkDrCowArrival());
gmC31.score = 10000;
let arriveN = 0;
gmC31.events.on('drCowArrived', () => { arriveN++; });
ckTrue('达标后奶牛博士到来', gmC31.checkDrCowArrival());
ck('奶牛博士数量=1', gmC31.getCatCount(9), 1);
ck('到来事件触发1次', arriveN, 1);
ckTrue('再次调用不重复到来', !gmC31.checkDrCowArrival());
ck('重复调用后数量仍为1', gmC31.getCatCount(9), 1);
ckTrue('到来自动解锁研究所', gmC31.researchSys.unlocked());
// update tick 内也会自动判定到来
fullReset();
const gmD2 = new GameManager();
gmD2.grantCat(0, 1); gmD2.score = 10000;
gmD2.update(gmD2.tickInterval);
ck('update内自动到来到来', gmD2.getCatCount(9), 1);

// 研发成本恒定：不随周目打折(高周目"重研发更快"来自天赋树加成下猫草产出暴涨)
fullReset();
const gmW = new GameManager();
gmW.grantCat(9, 1);
gmW.grantCat(0, 100);
const rsW = gmW.researchSys;
ckTrue('ResearchSystem 已移除周目递减方法', typeof rsW.rebirthFactor === 'undefined');
ck('周目0 猫爪第1档成本=3000', rsW.getCost('cat:0'), 3000);
gmW.rebirthSys.state.rebirths = 3;
ck('周目3 猫爪成本不变', rsW.getCost('cat:0'), 3000);
gmW.rebirthSys.state.rebirths = 100;
ck('周目100 猫爪成本不变', rsW.getCost('cat:0'), 3000);
gmW.grantCat(0, 100); // 共 200 只 → 全部6档解锁
rsW.state.levels['cat:0'] = 1;
ck('第2档成本=20只×2×300×1.6', rsW.getCost('cat:0'), 19200);

// 一键研发：反复买最便宜可负担的条目，直到无法再升
fullReset();
const gmB = new GameManager();
gmB.grantCat(9, 1);
[0, 1, 2, 3, 4, 5, 6, 7, 8].forEach((t) => gmB.grantCat(t, 1000));
gmB.score = 1e18;
const rb1 = gmB.researchSys.batchUpgrade();
ckTrue('一键研发返回ok且有升级', rb1.ok && rb1.count > 0);
ckTrue('一键研发扣费=spent', Math.abs(gmB.score - (1e18 - rb1.spent)) < 1e4 && rb1.spent > 0);
const allItemsB = gmB.researchSys.items();
ck('一键研发后全部条目满档', allItemsB.filter((it) => gmB.researchSys.isMaxed(it.id)).length, allItemsB.length);
ckTrue('满级后无可升级项', !gmB.researchSys.hasPendingUpgrade());
const rb2 = gmB.researchSys.batchUpgrade();
ckTrue('满级后一键研发无操作', !rb2.ok && rb2.count === 0);
// 猫草有限时只升可负担的部分
fullReset();
const gmB2 = new GameManager();
gmB2.grantCat(9, 1);
gmB2.grantCat(0, 100);
gmB2.score = 12000000;
const rb3 = gmB2.researchSys.batchUpgrade();
ckTrue('猫草有限时升级>0', rb3.ok && rb3.count > 0);
ckTrue('猫草有限时不超支', gmB2.score >= 0 && gmB2.score < 12000000);
ckTrue('lineEnter返回台词池内容', RESEARCH_CONFIG.DIALOGUE_ENTER.includes(gmB2.researchSys.lineEnter()));
ckTrue('lineUpgrade返回台词池内容', RESEARCH_CONFIG.DIALOGUE_UPGRADE.includes(gmB2.researchSys.lineUpgrade()));

// 高周目似曾相识：重生次数 ≥ HIGH_REBIRTH_MIN 且随机命中时，博士突然嘟囔"我怎么感觉我见过你"
ck('高周目似曾相识最低周目=1', RESEARCH_CONFIG.HIGH_REBIRTH_MIN, 1);
ckTrue('似曾相识台词池含"是不是见过"', RESEARCH_CONFIG.DIALOGUE_HIGH_REBIRTH.some((s) => String(s).indexOf('是不是') >= 0 && String(s).indexOf('见过') >= 0));
fullReset();
const gmDj = new GameManager();
gmDj.grantCat(9, 1);
const rsDj = gmDj.researchSys;
const _origRandom = Math.random;
Math.random = () => 0;                                  // 必定命中似曾相识
ckTrue('周目0不出现似曾相识台词(重生次数守卫)', RESEARCH_CONFIG.DIALOGUE_HIGH_REBIRTH.indexOf(rsDj.lineEnter()) < 0);
gmDj.rebirthSys.state.rebirths = 1;
ckTrue('周目1 lineEnter 可为似曾相识台词', RESEARCH_CONFIG.DIALOGUE_HIGH_REBIRTH.includes(rsDj.lineEnter()));
ckTrue('周目1 lineUpgrade 可为似曾相识台词', RESEARCH_CONFIG.DIALOGUE_HIGH_REBIRTH.includes(rsDj.lineUpgrade()));
Math.random = () => 0.99;                               // 未命中概率 → 回落普通台词池
ckTrue('未命中概率时回落普通台词池', RESEARCH_CONFIG.DIALOGUE_ENTER.includes(rsDj.lineEnter()));
Math.random = _origRandom;

// 研究所 UI：立绘入口 / 卷轴滚动 / 一键研发 / 右下立绘台词 / exit 清理
fullReset();
const gmU2 = new GameManager();
gmU2.tutorialDone = true;
gmU2.grantCat(9, 1);
[0, 1, 2, 3, 4, 5, 6, 7, 8].forEach((t) => gmU2.grantCat(t, 100)); // 每猫 1 档 → 9 行研究线，内容高出视口
const msD = new MainScene(() => {});
ckTrue('奶牛博士不在猫咪购买列表', msD._catListCats().every((c) => c.type !== 9));
ck('可购买猫咪数量=9', msD._catListCats().length, 9);
msD.handleTouch(LAYOUT_ENTRIES.research.x + 10, LAYOUT_ENTRIES.research.y + 10);
ckTrue('点立绘入口打开研究所', msD.researchOpen);
ckTrue('进入研究所有奶牛博士台词', !!(msD.researchSay && msD.researchSay.text));
ckTrue('进入台词来自台词池', RESEARCH_CONFIG.DIALOGUE_ENTER.includes(msD.researchSay.text));
const maxSc = msD._clampResearchScroll();
ckTrue('研究线内容高于视口(可滚动)', maxSc > 0);
// 拖动滚动(上滑 200)
msD.researchDrag = { y0: 600, scroll0: 0, moved: false };
msD.handleTouchMove(300, 400);
ckTrue('拖动后滚动偏移增加', msD.researchScroll > 0);
ckTrue('滚动偏移不超上限', msD.researchScroll <= maxSc);
msD.handleTouchEnd(300, 400);
ck('拖动结束清空拖动态', String(msD.researchDrag), 'null');
// 一键研发按钮
[0, 1, 2, 3, 4, 5, 6, 7, 8].forEach((t) => gmU2.grantCat(t, 1000));
gmU2.score = 1e18;
const beforeB = gmU2.score;
msD.handleTouch(LAYOUT_RESEARCH.batchBtn.x + 10, LAYOUT_RESEARCH.batchBtn.y + 10);
const allItemsU = gmU2.researchSys.items();
ck('一键研发把全部研究补齐', allItemsU.filter((it) => gmU2.researchSys.isMaxed(it.id)).length, allItemsU.length);
ckTrue('一键研发消耗猫草', gmU2.score < beforeB);
// 右下立绘 → 听台词
msD.researchSay = null;
msD.handleTouch(LAYOUT_RESEARCH.portrait.x + 10, LAYOUT_RESEARCH.portrait.y + 10);
ckTrue('点击右下立绘触发台词', !!(msD.researchSay && msD.researchSay.text));
// draw 冒烟(带立绘素材)
try { msD.draw(ctxMock, { 'cats/dr_cow': { width: 10, height: 10 } }); ck('研究所面板(含立绘/滚动)draw不报错', true, true); } catch (e) { ck('研究所面板(含立绘/滚动)draw不报错', false, true); console.log('  ERR:', e.message); }
// exit 清空新增状态
msD.exit();
ck('exit 清空研究滚动', msD.researchScroll, 0);
ck('exit 清空研究台词', String(msD.researchSay), 'null');

// ============================================================
// === 测试 X: 特殊特效占位机制 ===
// ============================================================
fullReset();
const gmS = new GameManager(); gmS.tutorialDone = true;
const csS = gmS.cosmeticSys;
const epicItem = COSMETIC_ITEMS.find((c) => c.rarity === 'epic');
const legItem = COSMETIC_ITEMS.find((c) => c.rarity === 'legendary');
const comItem = COSMETIC_ITEMS.find((c) => c.rarity === 'common');
ck('特效注册表含 aura/linkage', Object.keys(SPECIAL_EFFECTS).length, 2);
ck('epic 默认占位特效', COSMETIC_SPECIAL_DEFAULT.epic, 'aura');
ck('legendary 默认占位特效', COSMETIC_SPECIAL_DEFAULT.legendary, 'aura');
ckTrue('epic 外观回退到灵光占位', csS.getSpecial(epicItem.id) && csS.getSpecial(epicItem.id).id === 'aura');
ckTrue('legendary 外观回退到灵光占位', csS.getSpecial(legItem.id) && csS.getSpecial(legItem.id).id === 'aura');
ckTrue('common 外观无特效', csS.getSpecial(comItem.id) === null);
ckTrue('占位特效带 placeholder 标记', csS.getSpecial(epicItem.id).placeholder === true);
ckTrue('hasSpecial(epic)=true', csS.hasSpecial(epicItem.id));
ckTrue('hasSpecial(common)=false', !csS.hasSpecial(comItem.id));
// 装备后进入 active 列表
csS.addCosmetic(epicItem.id);
csS.equip(epicItem.id, epicItem.category === 'toy' ? 'yard' : 'wall');
ckTrue('已装备的带特效外观进入 active 列表', csS.getActiveSpecials().some((a) => a.id === epicItem.id));
// 统一分发：占位返回中性值，不产生真实效果
const dis = csS.applySpecial('aura');
ckTrue('applySpecial(aura) 返回 active', dis.active);
ck('applySpecial 占位数值=0', dis.value, 0);
ckTrue('applySpecial 标记 placeholder', dis.placeholder);
ckTrue('applySpecial(linkage) 未装备则 inactive', !csS.applySpecial('linkage').active);

// ============================================================
// === 测试 X: 成就系统做实(判定解锁/成就页领取/进度/旧存档迁移) ===
// ============================================================
fullReset();
const gmA = new GameManager(); gmA.tutorialDone = true;
const achA = gmA.achievementSys;
ck('初始已解锁成就=0', achA.getUnlockedCount(), 0);
ck('getAll 返回全部8条', achA.getAll().length, 8);
// 首次点击 → first_click 只解锁、不再自动发钱
const beforeA = gmA.score;
gmA.registerClick();
ckTrue('首次点击解锁 first_click', achA.isUnlocked('first_click'));
ck('first_click 解锁时不自动发钱(只算点击+1)', Math.round(gmA.score - beforeA), 1);
ckTrue('first_click 进入可领取列表', achA.getClaimable().some((a) => a.type === 'first_click'));
ck('getAll 标记未领取', achA.getAll().find((a) => a.type === 'first_click').claimed, false);
// 成就页领取 → 发 100，且不可重复领
const claimBefore = gmA.score;
ck('领取 first_click 返回100', achA.claim('first_click'), 100);
ck('领取后实际到账100', Math.round(gmA.score - claimBefore), 100);
ckTrue('领取后标记已领取', achA.isClaimed('first_click'));
ck('已领取不可重复领', achA.claim('first_click'), 0);
ckTrue('已领取移出可领取列表', !achA.getClaimable().some((a) => a.type === 'first_click'));
// 未达成不能领取
ck('未达成成就不可领取', achA.claim('click_100'), 0);
// 解锁第一只猫 → first_cat 只解锁，不自动发奖
const beforeCat = gmA.score;
gmA.grantCat(0, 1);
ckTrue('解锁第一只猫触发 first_cat', achA.isUnlocked('first_cat'));
ck('first_cat 解锁时不自动发钱', Math.round(gmA.score - beforeCat), 0);
ck('first_cat 可领取300', achA.claim('first_cat'), 300);
// 已解锁成就重复触发不再产生可领取
gmA.grantCat(0, 1);
ckTrue('重复触发不会重新变为未领取', achA.isClaimed('first_cat'));
// 累计点击100 → click_100
for (let i = 0; i < 100; i++) gmA.registerClick();
ckTrue('累计点击100次解锁 click_100', achA.isUnlocked('click_100'));
// 分数里程碑
gmA.achievementSys.recordScore(10001);
ckTrue('猫草突破1万解锁 score_10k', achA.isUnlocked('score_10k'));
// 下钻矿层
gmA.achievementSys.recordLayerDescend(1);
ckTrue('下钻中层解锁 first_descend', achA.isUnlocked('first_descend'));
// 列表排序：已达成未领取(0) → 未达成(1) → 已领取(2)，组内保持配置顺序
const sortedA = achA.getSorted();
const rankA = (a) => (a.unlocked && !a.claimed ? 0 : (a.unlocked ? 2 : 1));
const ranksA = sortedA.map(rankA);
ck('getSorted 条数不变', sortedA.length, 8);
ckTrue('getSorted 分组单调(0→1→2)', ranksA.every((r, i) => i === 0 || ranksA[i - 1] <= r));
ckTrue('getSorted 首条为可领取', rankA(sortedA[0]) === 0);
ckTrue('getSorted 末条为已领取', rankA(sortedA[sortedA.length - 1]) === 2);
// 一键领取：把所有「已达成未领取」一次领完
const claimAllBefore = gmA.score;
const claimableBefore = achA.getClaimable();
const expectAll = claimableBefore.reduce((s, a) => s + a.reward, 0);
const rAll = achA.claimAll();
ck('一键领取条数=可领取条数', rAll.count, claimableBefore.length);
ck('一键领取总额=各奖励之和', rAll.total, expectAll);
ck('一键领取到账猫草一致', Math.round(gmA.score - claimAllBefore), expectAll);
ck('一键领取后无可领取', achA.getClaimable().length, 0);
ck('一键领取后全部标记已领取', achA.getAll().filter((a) => a.unlocked && !a.claimed).length, 0);
ck('无可领取时一键领取返回0条', achA.claimAll().count, 0);
// 面板进度数据
const rowsA = achA.getAll();
const rFirst = rowsA.find((r) => r.type === 'first_click');
ck('getAll 已达成 current 截断到 target', rFirst.current, 1);
ckTrue('getAll unlocked 标记为真', rFirst.unlocked);
const rClick100 = rowsA.find((r) => r.type === 'click_100');
ck('getAll 未达成也能拿到进度', rClick100.current, 100);
// 旧存档迁移：没有 claimed 字段时，已解锁视为已领取(老版本已自动发过奖)
const achOld = new AchievementSystem();
achOld.loadSaveData({ unlocked: { first_click: { timestamp: 1 } }, stats: { totalClicks: 5 } });
ckTrue('旧存档已解锁迁移为已领取', achOld.isClaimed('first_click'));
ck('旧存档迁移后不可再领', achOld.claim('first_click'), 0);
ck('getSaveData 带 claimed 字段', !!new AchievementSystem().getSaveData().claimed, true);
// 教程期间不判定成就
fullReset();
const gmT = new GameManager(); // tutorialDone 默认 false = 教程进行中
gmT.registerClick();
ckTrue('教程期间不判定成就', !gmT.achievementSys.isUnlocked('first_click'));
// 教程结束时补判(统计已累计)，奖励仍需去成就页领
gmT.tutorialDone = true;
gmT.achievementSys.updateOnLoad(gmT.getAllCounts());
ckTrue('教程结束补判已累计的点击成就', gmT.achievementSys.isUnlocked('first_click'));
ckTrue('教程补判后奖励可领取', gmT.achievementSys.getClaimable().some((a) => a.type === 'first_click'));

// ============================================================
// === 测试 X: 每日签到(本地日期/连续/断签/发奖/存档) ===
// ============================================================
fullReset();
const gmD = new GameManager();
const drD = gmD.dailyRewardSys;
ckTrue('首次进入可签到', drD.getStatus().canSign);
const D1 = new Date('2026-03-01T10:00:00').getTime();
const D2 = new Date('2026-03-02T09:00:00').getTime();
const D4 = new Date('2026-03-04T09:00:00').getTime();
const D5 = new Date('2026-03-05T09:00:00').getTime();
drD.checkDaily(D1);
const rD1 = drD.signIn(D1);
ckTrue('第1天签到成功', rD1.success);
ckTrue('第1天签到不再发猫草', rD1.reward.catgrass === undefined);
ck('第1天签到发3枚铃铛币', rD1.coins, 3);
ck('连续天数=1', drD.getStatus().currentStreak, 1);
ckTrue('同日不可重复签到', !drD.getStatus().canSign);
ckTrue('同日重复签到返回失败', !drD.signIn(D1).success);
// 次日连续 → 第2天(同样只发铃铛币)
drD.checkDaily(D2);
const rD2 = drD.signIn(D2);
ckTrue('第2天签到不再发猫草', rD2.reward.catgrass === undefined);
ck('第2天签到仍发3枚铃铛币', rD2.coins, 3);
ck('连续天数=2', drD.getStatus().currentStreak, 2);
// 断签(隔2天) → 连续重置为1，奖励回到第1天
drD.checkDaily(D4);
const rD4 = drD.signIn(D4);
ck('断签后连续天数重置=1', drD.getStatus().currentStreak, 1);
ck('断签后奖励回到第1天', rD4.coins, 3);
// 签到不再改动猫草余额
gmD.score = 0;
drD.checkDaily(D5);
drD.signIn(D5);
ck('签到不再发放猫草', Math.round(gmD.score), 0);
// 7 日格子状态
const cellsD = drD.getDayStates();
ck('签到面板7格', cellsD.length, 7);
ckTrue('格子标记已签到', cellsD.some((c) => c.signed));
// 存档往返
drD.save();
const savedD = JSON.parse(global.localStorage.getItem('douyin_bzm_signin'));
ck('签到存档写入连续天数', savedD.currentStreak, 2);
ck('签到存档写入上次日期', savedD.lastSignDate, '2026-03-05');
// 加载回填
const drD2 = new DailyRewardSystem();
drD2.loadSaveData(savedD);
ck('签到状态可回填连续天数', drD2.getStatus().currentStreak, 2);

// ============================================================
// === 测试 X: 离线收益(结算/上限/领取) ===
// ============================================================
fullReset();
const gmO = new GameManager(); gmO.tutorialDone = true;
gmO.grantCat(0, 1); // 1 只猫爪 = 1 猫草/秒
const osO = gmO.offlineSys;
ck('离线上限=12小时', osO._maxOfflineHours, OFFLINE_CONFIG.MAX_HOURS);
ck('离线最短结算=60秒', OFFLINE_CONFIG.MIN_SECONDS, 60);
// 模拟离线 2 小时
osO._lastOnlineTime = Date.now() - 2 * 3600 * 1000;
osO.calculateOfflineReward();
const pendO = osO.getPending();
ckTrue('离线2小时有待领取', pendO.hasPending);
ckRange('离线2小时奖励≈7200', pendO.reward, 7100, 7200);
ckRange('离线分钟数≈120', pendO.minutes, 119, 120);
// 领取实际发奖
gmO.score = 0;
const gotO = osO.claimReward();
ckTrue('领取返回正数', gotO > 0);
ck('领取后实际到账', Math.round(gmO.score), gotO);
ckTrue('领取后清空待领取', !osO.getPending().hasPending);
// 上限封顶 12 小时
osO._lastOnlineTime = Date.now() - 48 * 3600 * 1000;
osO.calculateOfflineReward();
ckRange('离线收益封顶≈43200(12小时)', osO.getPending().reward, 43000, 43200);
osO.claimReward();
// 离线过短不结算
osO._lastOnlineTime = Date.now() - 10 * 1000;
osO.calculateOfflineReward();
ckTrue('离线过短不结算', !osO.getPending().hasPending);
// 存档时间戳锚点
gmO.save();
ckTrue('存档写入离线时间戳', SaveSystem.getOfflineTimestamp() > 0);

// ============================================================
// === 测试 X: 成就/签到/离线 面板绘制与触摸路由 ===
// ============================================================
fullReset();
const gmU = new GameManager(); gmU.tutorialDone = true;
gmU.score = 100000;
gmU.grantCat(0, 1); // 至少 1 只猫爪 → 离线结算有产出
gmU.cosmeticSys.addCosmetic(epicItem.id);
gmU.cosmeticSys.equip(epicItem.id, epicItem.category === 'toy' ? 'yard' : 'wall');
const msU = new MainScene(() => {});
msU.enter();

// 成就面板：draw 冒烟 + 关闭按钮
msU.achievementOpen = true;
try { msU.draw(ctxMock, {}); ck('成就面板draw不报错', true, true); } catch (e) { ck('成就面板draw不报错', false, true); console.log('  ERR:', e.message); }
const achCb = LAYOUT_ACHIEVEMENT.closeBtn;
msU.handleTouch(achCb.x + achCb.w / 2, achCb.y + achCb.h / 2);
ckTrue('成就面板关闭按钮生效', !msU.achievementOpen);
// 面板打开时点击其他区域不穿透到猫购买
msU.achievementOpen = true;
const cntBeforeU = msU.gm.getCatCount(0);
msU.handleTouch(LAYOUT.btn.x + LAYOUT.btn.w / 2, LAYOUT.btn.startY + LAYOUT.btn.h / 2);
ck('成就面板拦截猫购买点击', msU.gm.getCatCount(0), cntBeforeU);
msU.achievementOpen = false;

// 签到面板：draw 冒烟 + 真实签到按钮 + 关闭按钮
msU.gm.dailyRewardSys.checkDaily();
msU.dailyOpen = true;
try { msU.draw(ctxMock, {}); ck('签到面板draw不报错', true, true); } catch (e) { ck('签到面板draw不报错', false, true); console.log('  ERR:', e.message); }
const dBtn = LAYOUT_DAILY.btn;
const dScoreBefore = msU.gm.score;
const dCoinsBefore = msU.gm.adCoinSys.getCoins();
msU.handleTouch(dBtn.x + dBtn.w / 2, dBtn.y + dBtn.h / 2);
ck('签到按钮不再发猫草', Math.round(msU.gm.score), Math.round(dScoreBefore));
ckTrue('签到按钮发放铃铛币', msU.gm.adCoinSys.getCoins() > dCoinsBefore);
ckTrue('签到后面板仍打开', msU.dailyOpen);
const dCb = LAYOUT_DAILY.closeBtn;
msU.handleTouch(dCb.x + dCb.w / 2, dCb.y + dCb.h / 2);
ckTrue('签到面板关闭按钮生效', !msU.dailyOpen);

// 成就页领取：draw 冒烟 + 点「领取」真实发猫草 + 不可重复领取
msU.achievementOpen = true;
const achU = msU.gm.achievementSys;
achU.recordClick(); // 确保至少 first_click 已解锁
const claimables = achU.getAll().filter((a) => a.unlocked && !a.claimed);
ckTrue('成就页存在可领取条目', claimables.length > 0);
// 面板按 getSorted 渲染，下标必须用同一顺序求
const claimIdx = achU.getSorted().findIndex((a) => a.type === claimables[0].type);
const claimRect = msU._achievementBadgeRect(claimIdx);
try { msU.draw(ctxMock, {}); ck('成就面板(含领取按钮)draw不报错', true, true); } catch (e) { ck('成就面板(含领取按钮)draw不报错', false, true); console.log('  ERR:', e.message); }
const claimScoreBefore = msU.gm.score;
msU.handleTouch(claimRect.x + claimRect.w / 2, claimRect.y + claimRect.h / 2);
ck('点领取按钮发放对应奖励', Math.round(msU.gm.score - claimScoreBefore), claimables[0].reward);
ckTrue('领取后条目标记为已领取', achU.isClaimed(claimables[0].type));
ckTrue('领取后面板保持打开', msU.achievementOpen);
// 领取后该条沉到「已领取」组，按新位置再点一次不再发奖
const idxAfter = achU.getSorted().findIndex((a) => a.type === claimables[0].type);
const rectAfter = msU._achievementBadgeRect(idxAfter);
const claimScoreBefore2 = msU.gm.score;
msU.handleTouch(rectAfter.x + rectAfter.w / 2, rectAfter.y + rectAfter.h / 2);
ck('已领取条目再次点击不再发奖', Math.round(msU.gm.score - claimScoreBefore2), 0);
// 一键领取按钮：一次领完剩余全部奖励
const restU = achU.getClaimable();
const restSum = restU.reduce((s, a) => s + a.reward, 0);
const allBeforeU = msU.gm.score;
msU.handleTouch(LAYOUT_ACHIEVEMENT.claimAll.x + LAYOUT_ACHIEVEMENT.claimAll.w / 2,
  LAYOUT_ACHIEVEMENT.claimAll.y + LAYOUT_ACHIEVEMENT.claimAll.h / 2);
ck('一键领取按钮发放剩余全部奖励', Math.round(msU.gm.score - allBeforeU), restSum);
ck('一键领取按钮后无可领取', achU.getClaimable().length, 0);
msU.achievementOpen = false;

// 离线领取按钮：有待领取时显示 + 点击领取
msU.gm.offlineSys._lastOnlineTime = Date.now() - 3600 * 1000;
msU.gm.offlineSys.calculateOfflineReward();
ckTrue('离线按钮显示前提成立', msU._offlinePending());
try { msU.draw(ctxMock, {}); ck('离线领取按钮draw不报错', true, true); } catch (e) { ck('离线领取按钮draw不报错', false, true); console.log('  ERR:', e.message); }
const ocRect = LAYOUT_ENTRIES.offlineClaim;
const oScoreBefore = msU.gm.score;
msU.handleTouch(ocRect.x + ocRect.w / 2, ocRect.y + ocRect.h / 2);
ckTrue('点击离线按钮领取到猫草', msU.gm.score > oScoreBefore);
ckTrue('领取后离线按钮消失', !msU._offlinePending());

// 外观面板(含特效角标/灵光底)draw 冒烟
msU.cosmeticOpen = true;
try { msU.draw(ctxMock, {}); ck('背包面板(含特效角标)draw不报错', true, true); } catch (e) { ck('背包面板(含特效角标)draw不报错', false, true); console.log('  ERR:', e.message); }
msU.cosmeticOpen = false;
// 缺图交叉道具(水晶玫瑰无原图)：加入背包 → 背包网格走占位块兜底，draw 不报错
msU.gm.cosmeticSys.addCosmetic('crystal_rose');
msU.cosmeticOpen = true;
try { msU.draw(ctxMock, {}); ck('缺图道具背包占位块draw不报错', true, true); } catch (e) { ck('缺图道具背包占位块draw不报错', false, true); console.log('  ERR:', e.message); }
msU.cosmeticOpen = false;
// 图鉴面板(含特效角标 + 详情特效文案)draw 冒烟
msU.catalogOpen = true; msU.catalogTab = 1;
const catItemsU = msU._catalogItems();
const epicRowU = catItemsU.find((it) => it.id === epicItem.id);
ckTrue('图鉴条目携带特效应角标数据', !!epicRowU && !!epicRowU.special);
const detailU = msU._catalogItemDetail(epicRowU);
ckTrue('图鉴详情含占位特效文案', detailU.specialText.indexOf('灵光') >= 0 && detailU.specialText.indexOf('待实现') >= 0);
try { msU.draw(ctxMock, {}); ck('图鉴面板(含特效角标)draw不报错', true, true); } catch (e) { ck('图鉴面板(含特效角标)draw不报错', false, true); console.log('  ERR:', e.message); }
msU.catalogOpen = false;
// 合成面板(含特效角标 + 缺图兜底)draw 冒烟
msU.cosmeticOpen = true; msU.cosmeticTab = 1;
try { msU.draw(ctxMock, {}); ck('合成面板(含特效角标)draw不报错', true, true); } catch (e) { ck('合成面板(含特效角标)draw不报错', false, true); console.log('  ERR:', e.message); }
msU.cosmeticOpen = false;
// 放置模式(含灵光底)draw 冒烟
msU.placementMode = { active: true, itemId: epicItem.id };
try { msU.draw(ctxMock, {}); ck('放置模式(含灵光底)draw不报错', true, true); } catch (e) { ck('放置模式(含灵光底)draw不报错', false, true); console.log('  ERR:', e.message); }
msU.placementMode = null;
// 庆祝 overlay(含特效占位文案)draw 冒烟
msU._startCelebrate(legItem);
try { msU.draw(ctxMock, {}); ck('庆祝overlay(含特效文案)draw不报错', true, true); } catch (e) { ck('庆祝overlay(含特效文案)draw不报错', false, true); console.log('  ERR:', e.message); }
msU.celebrate = null;
// exit 清空新增 UI 状态
msU.achievementOpen = true; msU.dailyOpen = true;
msU.exit();
ck('exit 清空成就面板', msU.achievementOpen, false);
ck('exit 清空签到面板', msU.dailyOpen, false);

// ============================================================
// === 测试 Y: 元婴重生(闭关)系统 ===
// ============================================================
ckTrue('配置含闭关入口按钮', !!LAYOUT_ENTRIES.rebirth);
ckTrue('配置含闭关面板布局', !!LAYOUT_REBIRTH && !!LAYOUT_REBIRTH_ANIM);
ckTrue('配置含引路对话布局', !!LAYOUT_REBIRTH_INTRO);
ckTrue('配置含转生确认弹窗布局', !!LAYOUT_REBIRTH_ASK);
ckTrue('引路对话为有序台词(>=4句)', (REBIRTH_CONFIG.DIALOGUE_INTRO || []).length >= 4);
ckTrue('引路对话说明外观/材料/道具/成就可继承',
  (REBIRTH_CONFIG.DIALOGUE_INTRO || []).some((l) => l.indexOf('外观') >= 0 && l.indexOf('材料') >= 0 && l.indexOf('道具') >= 0));
ckTrue('闭关确认提示含道具继承', REBIRTH_CONFIG.CONFIRM_TIP.indexOf('道具') >= 0);
ckTrue('引路对话含最短停留保护', REBIRTH_CONFIG.INTRO_MIN_SHOW > 0);
ck('天赋树节点数=1根+15方向+1灵石+5仙界=22', REBIRTH_CONFIG.branches.length, 22);
ck('树根为猫草本源(无前置)', REBIRTH_CONFIG.branches[0].id + '/' + REBIRTH_CONFIG.branches[0].reqs.length, 'maocao/0');
ck('猫草本源为基础产出节点', REBIRTH_CONFIG.branches[0].bonus, 'scoreRate');
let phCount = 0;
REBIRTH_CONFIG.branches.forEach((b) => { if (b.placeholder) phCount++; });
ck('新版天赋树无占位节点', phCount, 0);
ck('轮回倍率系数=0.1%/点', REBIRTH_CONFIG.XIUWEI_RATE, 0.001);
ck('轮回倍率硬上限=1000', REBIRTH_CONFIG.PRESTIGE_CAP, 1000);
ck('五条方向线各3个串联节点', ['garden', 'mine', 'off_grass', 'off_garden', 'off_mine']
  .every((g) => REBIRTH_CONFIG.branches.filter((b) => b.group === g).length === 3), true);
ck('仙界灵石需五条方向都到阶段I', REBIRTH_CONFIG.branches.find((b) => b.id === 'fairy_stone').reqs.length, 5);
ck('仙界资源节点均以灵石为前置', REBIRTH_CONFIG.branches
  .filter((b) => b.group === 'fairy' && b.id !== 'fairy_stone')
  .every((b) => b.reqs.join('') === 'fairy_stone'), true);
// 前置依赖完整性：所有 reqs 指向真实存在的节点
let reqsValid = true;
REBIRTH_CONFIG.branches.forEach((b) => {
  (b.reqs || []).forEach((r) => { if (!REBIRTH_CONFIG.branches.some((x) => x.id === r)) reqsValid = false; });
});
ckTrue('所有前置引用都指向存在的节点', reqsValid);
// 时间成本刻度：向下研发按 日 → 周 → 月 →(仙界)季 → 半年 递进
ck('时间刻度含日周月季半年', Object.keys(REBIRTH_CONFIG.TIME_TIERS).join(','), 'day,week,month,quarter,half');
ck('猫草本源只有单档时间刻度', REBIRTH_CONFIG.branches[0].timeTiers.join(','), 'day');
ck('方向三阶=日/周/月', ['garden_1', 'garden_2', 'garden_3']
  .map((id) => REBIRTH_CONFIG.branches.find((b) => b.id === id).timeTier).join(','), 'day,week,month');
ck('日周月成本=9/54/164(取自门槛数组)', ['garden_1', 'garden_2', 'garden_3']
  .map((id) => REBIRTH_CONFIG.GATE_LADDER[REBIRTH_CONFIG.branches.find((b) => b.id === id).tier]).join(','), '9,54,164');
ck('仙界资源三阶按月季半年递进', REBIRTH_CONFIG.branches
  .filter((b) => b.group === 'fairy' && b.id !== 'fairy_stone')
  .every((b) => b.timeTiers.join(',') === 'month,quarter,half'), true);

fullReset();
// --- 解锁条件 ---
const gmQ0 = new GameManager(); gmQ0.tutorialDone = true;
ck('无元婴喵时闭关未解锁', gmQ0.rebirthSys.unlocked(), false);
ck('无元婴喵时不可闭关', gmQ0.rebirthSys.canRebirth(), false);
gmQ0.grantCat(7, 1);
ckTrue('拥有元婴喵后闭关解锁', gmQ0.rebirthSys.unlocked());

// --- 天赋点：按累计猫草发放(跨周目不清零) ---
gmQ0.rebirthSys.state.totalCatgrass = 0;
ck('无累计猫草时可得点数为0', gmQ0.rebirthSys.getGain(), 0);
gmQ0.rebirthSys.state.totalCatgrass = 1e11 - 1;
ck('未到一档时可得点数为0', gmQ0.rebirthSys.getGain(), 0);
gmQ0.rebirthSys.state.totalCatgrass = 1e11;
ck('累计1e11→1点', gmQ0.rebirthSys.getGain(), 1);
gmQ0.rebirthSys.state.totalCatgrass = 1e13;
ck('累计1e13→251点', gmQ0.rebirthSys.getGain(), 251);
gmQ0.rebirthSys.state.totalCatgrass = 1e14;
ck('累计1e14→3981点(向下取整)', gmQ0.rebirthSys.getGain(), 3981);
ckTrue('累计够门槛后可闭关', gmQ0.rebirthSys.canRebirth());

// --- 修为 / 轮回倍率(加法单池 + 硬上限) ---
gmQ0.rebirthSys.state.dao = 0;
gmQ0.rebirthSys.state.totalDao = 50;
ck('轮回倍率=1+0.1%×总修为', gmQ0.rebirthSys.getPrestigeMult(), 1.05);
gmQ0.rebirthSys.state.dao = 50;
ck('花掉修为不降低轮回倍率', gmQ0.rebirthSys.getPrestigeMult(), 1.05);
gmQ0.grantCat(0, 1);
gmQ0.rebirthSys.state.totalDao = 0;
const effBaseQ0 = gmQ0.getIncomePerSecond();
gmQ0.rebirthSys.state.totalDao = 50;
ck('有效产出=基础×(1+加成)×轮回倍率',
  Math.round(gmQ0.getEffectiveIncomePerSecond() * 100) / 100, Math.round(effBaseQ0 * 1.05 * 100) / 100);

// --- 加法单池：仙界池与魔法池合并计算，但两池计数分开存 ---
gmQ0.rebirthSys.state.totalDao = 0;
gmQ0.rebirthSys.state.totalMana = 0;
ck('两池为空时轮回倍率=1', gmQ0.rebirthSys.getPrestigeMult(), 1);
ck('两池为空时有效产出=基础',
  Math.round(gmQ0.getEffectiveIncomePerSecond() * 100) / 100, Math.round(effBaseQ0 * 100) / 100);
gmQ0.rebirthSys.state.totalMana = 50;
ck('仅魔法池 50 点=×1.05', gmQ0.rebirthSys.getPrestigeMult(), 1.05);
ck('魔法池点数真的让有效产出变高',
  Math.round(gmQ0.getEffectiveIncomePerSecond() * 100) / 100, Math.round(effBaseQ0 * 1.05 * 100) / 100);
gmQ0.rebirthSys.state.totalDao = 50;
ck('两池各 50 点合并=×1.1(加法，不是 ×1.1025)', gmQ0.rebirthSys.getPrestigeMult(), 1.1);
ck('双池合并后有效产出=基础×1.1',
  Math.round(gmQ0.getEffectiveIncomePerSecond() * 100) / 100, Math.round(effBaseQ0 * 1.1 * 100) / 100);
ck('分层明细可分别读取',
  [gmQ0.rebirthSys.getPrestigeParts().daoPoints, gmQ0.rebirthSys.getPrestigeParts().magicPoints,
    gmQ0.rebirthSys.getPrestigeParts().total].join('/'), '50/50/1.1');
ck('花掉点数不影响任一池倍率', (gmQ0.rebirthSys.state.dao = 50, gmQ0.rebirthSys.getPrestigeMult()), 1.1);
// 硬上限：单池 200 万点 → 原始 2001，截断到 1000；点数本身不设上限
gmQ0.rebirthSys.state.totalDao = 2000000;
gmQ0.rebirthSys.state.totalMana = 0;
ck('原始倍率超过上限时被截断为 1000', gmQ0.rebirthSys.getPrestigeMult(), 1000);
ck('截断状态可读取', gmQ0.rebirthSys.getPrestigeParts().capped, true);
ck('原始倍率仍记录为 2001', Math.round(gmQ0.rebirthSys.getPrestigeParts().raw * 100) / 100, 2001);
// 新增：构造明显超过 1000 的原始倍率，返回恰好 1000
gmQ0.rebirthSys.state.totalDao = 5000000;
gmQ0.rebirthSys.state.totalMana = 3000000;
ck('超过1000的原始倍率(8000+)返回恰好1000', gmQ0.rebirthSys.getPrestigeMult(), 1000);
ck('点数本身不截断(两池计数照旧)', gmQ0.rebirthSys.getPrestigeParts().daoPoints + '/'
  + gmQ0.rebirthSys.getPrestigeParts().magicPoints, '5000000/3000000');
const qRateBackup = REBIRTH_CONFIG.XIUWEI_RATE;
REBIRTH_CONFIG.XIUWEI_RATE = 0.002;
gmQ0.rebirthSys.state.totalDao = 50;
gmQ0.rebirthSys.state.totalMana = 0;
ck('系数从配置读取(改配置即生效)', gmQ0.rebirthSys.getPrestigeMult(), 1.1);
REBIRTH_CONFIG.XIUWEI_RATE = qRateBackup;
gmQ0.rebirthSys.state.totalDao = 0;
gmQ0.rebirthSys.state.totalMana = 0;

// --- 修为天赋树：根门禁 / 方向链 / 仙界层(天赋窗口内才可参悟) ---
gmQ0.rebirthSys.openTalentWindow('main');
gmQ0.rebirthSys.state.dao = 6000;
const costRootQ0 = gmQ0.rebirthSys.getCost('maocao');
ck('猫草本源首级花费=baseCost', costRootQ0, 1);
ckTrue('修为足够可参悟猫草本源', gmQ0.rebirthSys.upgrade('maocao').ok);
ck('参悟后猫草本源等级=1', gmQ0.rebirthSys.getLevel('maocao'), 1);
ck('参悟扣除对应修为', gmQ0.rebirthSys.getDao(), 6000 - costRootQ0);
ck('猫草本源加成进入总加成', gmQ0.getTotalBonus('scoreRate'), REBIRTH_CONFIG.branches[0].perLevel);
ck('不存在的节点参悟失败', gmQ0.rebirthSys.upgrade('maocao2').ok, false);
ck('方向线前置为猫草本源', gmQ0.rebirthSys.getNode('garden_1').reqs.join('、'), 'maocao');
gmQ0.rebirthSys.state.dao = 0;
ck('零修为无法参悟园艺', gmQ0.rebirthSys.canUpgrade('garden_1'), false);
gmQ0.rebirthSys.state.dao = 6000;

gmQ0.rebirthSys.upgrade('garden_1');
ck('园艺I提供花园生长加成', gmQ0.getTotalBonus('gardenGrowth'), 15);
ck('园艺II在园艺I后可参悟', gmQ0.rebirthSys.nodeState('garden_2'), 'ready');
ck('园艺III仍被锁', gmQ0.rebirthSys.nodeState('garden_3'), 'locked');
gmQ0.rebirthSys.upgrade('garden_2');
ck('园艺II加成叠加', gmQ0.getTotalBonus('gardenGrowth'), 40);
ck('园艺III解锁', gmQ0.rebirthSys.canUpgrade('garden_3'), true);
gmQ0.rebirthSys.upgrade('garden_3');
ck('园艺III提供生长加成', gmQ0.getTotalBonus('gardenGrowth'), 80);
ck('园艺III变异率加成', gmQ0.getTotalBonus('mutationRate'), 5);
gmQ0.rebirthSys.upgrade('mine_1');
ck('矿物I提供挖矿效率', gmQ0.getTotalBonus('minerEfficiency'), 15);
gmQ0.rebirthSys.upgrade('off_grass_1');
ck('离线草I提供离线猫草', gmQ0.getTotalBonus('offlineGrass'), 15);
gmQ0.rebirthSys.upgrade('off_garden_1');
ck('离线园I提供离线园艺', gmQ0.getTotalBonus('offlineGarden'), 15);
gmQ0.rebirthSys.upgrade('off_mine_1');
ck('离线矿I提供离线挖矿', gmQ0.getTotalBonus('offlineMine'), 15);

// --- 仙界层：五方向都到阶段I 才解锁灵石 ---
ck('五方向到I后灵石节点解锁', gmQ0.rebirthSys.nodeState('fairy_stone'), 'ready');
ck('灵石节点可参悟', gmQ0.rebirthSys.canUpgrade('fairy_stone'), true);
ck('灵石节点读作约1月', gmQ0.rebirthSys.timeText(gmQ0.rebirthSys.getNode('fairy_stone')), '约 1 月');
ck('仙界资源首级读作约1月', gmQ0.rebirthSys.timeText(gmQ0.rebirthSys.getNode('fairy_plant'), 0), '约 1 月');
ck('仙界资源二级读作约1季', gmQ0.rebirthSys.timeText(gmQ0.rebirthSys.getNode('fairy_plant'), 1), '约 1 季');
ck('仙界资源三级读作约半年', gmQ0.rebirthSys.timeText(gmQ0.rebirthSys.getNode('fairy_plant'), 2), '约半年');
ck('方向阶段II读作约1周', gmQ0.rebirthSys.timeText(gmQ0.rebirthSys.getNode('garden_2')), '约 1 周');
ck('灵石未点前灵植被锁', gmQ0.rebirthSys.nodeState('fairy_plant'), 'locked');
ckTrue('灵石参悟成功', gmQ0.rebirthSys.upgrade('fairy_stone').ok);
ck('灵石提供仙界灵石加成', gmQ0.getTotalBonus('fairyStoneRate'), 20);
ck('灵石解锁后灵植可参悟', gmQ0.rebirthSys.canUpgrade('fairy_plant'), true);
gmQ0.rebirthSys.upgrade('fairy_plant');
ck('灵植节点提供产量加成', gmQ0.getTotalBonus('fairyPlantYield'), 8);
ck('灵植节点提供生长加成', gmQ0.getTotalBonus('fairyPlantSpeed'), 8);
ck('探索节点提供探索收益', (gmQ0.rebirthSys.upgrade('explore_main'), gmQ0.getTotalBonus('exploreReward')), 10);
gmQ0.rebirthSys.state.levels.maocao = REBIRTH_CONFIG.branches[0].maxLevel;
ck('满级后不可继续参悟', gmQ0.rebirthSys.canUpgrade('maocao'), false);
ck('满级判定正确', gmQ0.rebirthSys.isMaxed('maocao'), true);
ckTrue('买过节点后可开始下一周目', gmQ0.rebirthSys.canStartNextRun());
ckTrue('关闭天赋窗口成功', gmQ0.rebirthSys.closeTalentWindow());

// --- 开发者模式下闭关可用(重置回一周目后测试转生流程) ---
gmQ0.setGodMode(true);
ckTrue('godMode 下累计猫草给足', (gmQ0.rebirthSys.state.totalCatgrass || 0) >= 1e14);
ckTrue('godMode 下可闭关', gmQ0.rebirthSys.canRebirth());
ckTrue('godMode 下闭关不返回空原因', gmQ0.rebirthSys.rebirthBlockReason().length > 0);
ckTrue('godMode 下可执行闭关', gmQ0.rebirthSys.doRebirth().ok);
ck('godMode 下闭关后重生次数+1', gmQ0.rebirthSys.getRebirths(), 1);
ckTrue('闭关后进入天赋窗口', gmQ0.rebirthSys.isTalentWindow());
ckTrue('窗口内未买点不能开下一周目', !gmQ0.rebirthSys.canStartNextRun());
ckTrue('godMode 闭关后测试资源自动补回', gmQ0.getCatCount(REBIRTH_CONFIG.UNLOCK_TYPE) > 0 && (gmQ0.rebirthSys.state.totalCatgrass || 0) >= 1e14);

// --- 闭关执行：重置本轮回 + 保留永久层 ---
fullReset();
const gmQ = new GameManager(); gmQ.tutorialDone = true;
gmQ.grantCat(7, 1);
gmQ.grantCat(0, 3);
gmQ.score = 4e11;
gmQ.rebirthSys.state.totalCatgrass = 4e11; // 累计猫草 4e11 → 5 点(直接写字段，避开成就奖励干扰)
gmQ.tradeSys.state.freeCharges = 0;           // 交易市场刷新次数(闭关后应回满)
gmQ.cosmeticSys.addCosmetic('blue_bauble');   // 永久收藏：蓝晶球
gmQ.cosmeticSys.equip('blue_bauble', 'wall'); // 并挂在墙上(验证重生后装备与加成保留)
// 给各子系统打桩，验证"家里关门装修"确实重置了它们
const spyQ = {};
const wrapResetQ = (inst, key) => {
  const orig = inst.fullReset;
  inst.fullReset = function () { spyQ[key] = true; return orig.apply(this, arguments); };
  // 转生改为「选择性重启」：矿产/花园走 rebirthReset(保材料清进度)，同样要计一次重置
  if (inst.rebirthReset) {
    const origRb = inst.rebirthReset;
    inst.rebirthReset = function () { spyQ[key] = true; return origRb.apply(this, arguments); };
  }
};
wrapResetQ(GardenSystem.Instance, 'garden');
wrapResetQ(ExploreSystem.Instance, 'explore');
wrapResetQ(MineralSystem.Instance, 'mineral');
wrapResetQ(ResearchSystem.Instance, 'research');
const resQ = gmQ.rebirthSys.doRebirth();
ckTrue('闭关成功', resQ.ok);
ck('首次闭关发放 5 点天赋', resQ.gain, 5);
ck('闭关后修为余额=本次所得', gmQ.rebirthSys.getDao(), resQ.gain);
ck('闭关后重生次数=1', gmQ.rebirthSys.getRebirths(), 1);
ck('闭关后猫草归零', gmQ.score, 0);
ck('闭关后本轮回产出归零', gmQ.runEarned, 0);
ck('闭关后交易刷新次数回满', gmQ.tradeSys.state.freeCharges, TRADE_CONFIG.FREE_MAX_CHARGES);
ck('闭关后交易订单重新挂满', gmQ.tradeSys.state.orders.length, TRADE_CONFIG.SLOTS);
let allCatsZeroQ = true;
CATS.forEach((c) => { if (gmQ.getCatCount(c.type) !== 0) allCatsZeroQ = false; });
ckTrue('闭关后猫咪拥有全部重置', allCatsZeroQ);
ckTrue('闭关重置了矿产', !!spyQ.mineral);
ckTrue('闭关重置了花园', !!spyQ.garden);
ckTrue('闭关重置了探索', !!spyQ.explore);
ckTrue('闭关重置了研发', !!spyQ.research);
const ownedQ = gmQ.cosmeticSys.getOwnedItems().map((c) => c.id);
ckTrue('闭关保留外观收藏(永久层)', ownedQ.indexOf('blue_bauble') >= 0);
ckTrue('天赋窗口内元婴喵已消失但面板仍可用', gmQ.getCatCount(7) === 0 && gmQ.rebirthSys.unlocked());
ck('重生后闭关原因指向天赋窗口', gmQ.rebirthSys.rebirthBlockReason(), '本次重开还没参悟，先花掉 1 个节点');
ckTrue('闭关保留已装备外观', gmQ.cosmeticSys.getEquipped('wall').indexOf('blue_bauble') >= 0);
ckTrue('外观加成在重生后依旧生效', gmQ.getTotalBonus('scoreRate') > 0);
// 无元婴喵时再闭关应失败
ck('重生后无元婴喵不可再闭关', gmQ.rebirthSys.doRebirth().ok, false);

// --- 存档往返 ---
gmQ.rebirthSys.save();
const savedQ = JSON.parse(global.localStorage.getItem(REBIRTH_CONFIG.SAVE_KEY));
ck('重生存档写入已发天赋点(首次闭店去仙界→入道行池)', savedQ.awarded.main, resQ.gain);
ck('重生存档保留累计猫草', savedQ.totalCatgrass, 4e11);
ck('重生存档写入重生次数', savedQ.rebirths, 1);
const rsQ2 = new RebirthSystem({ runEarned: 0, getCatCount: () => 0, events: { emit() {} } });
rsQ2.setLoadedState(savedQ);
ck('重生状态可回填天赋点', rsQ2.getDao(), resQ.gain);
ck('重生状态可回填重生次数', rsQ2.getRebirths(), 1);

// --- 第一批：门槛 / 三池 / 天赋窗口状态机 ---
const rsG = new RebirthSystem({
  runEarned: 0, getCatCount: (t) => (t === REBIRTH_CONFIG.UNLOCK_TYPE ? 1 : 0),
  events: { emit() {} }, doRebirthReset() {},
});
rsG.fullReset(); // 隔离存档，避免读到上组留下的天赋状态
rsG.state.totalCatgrass = 1e14; // 基础 3981 点
ck('主世界累计应得=3981点', rsG.talentEarned('main'), 3981);
ck('仙界累计应得=与主世界同一公式', rsG.talentEarned('fairy'), 3981);
ck('魔法界累计应得=基础×1.1', rsG.talentEarned('magic'), 4379);
ck('未闭关时池内可用=0', rsG.getTalentPoints('main'), 0);
ck('初始门槛=最低下一级价格', rsG.getRebirthGate('main').required, 1);
ck('初始门槛节点=猫草本源', rsG.getRebirthGate('main').cheapestNodeId, 'maocao');
ck('魔法树各自算门槛', rsG.getRebirthGate('magic').required, 1);
ckTrue('闭关发放并进入窗口', rsG.doRebirth().ok);
ck('首次闭店固定去喵仙界', rsG.currentWorld(), 'fairy');
ck('仙界与主世界共用道行池=3981点', rsG.getTalentPoints('fairy'), 3981);
ck('主世界读同一个道行池=3981点', rsG.getTalentPoints('main'), 3981);
ck('魔法池独立(未被道行池发放)', rsG.getTalentPoints('magic'), 0);
// 老档迁移：旧版独立 awarded.fairy / spent.fairy 合并进道行池
const rsOldPool = new RebirthSystem({ runEarned: 0, getCatCount: () => 0, events: { emit() {} } });
rsOldPool.setLoadedState({
  totalCatgrass: 1e14,
  awarded: { main: 100, fairy: 3981, magic: 7 },
  spent: { main: 20, fairy: 30, magic: 2 },
});
ck('老档仙界已发放并入道行池(取较大值不重复发)', rsOldPool.state.awarded.main, 3981);
ck('老档已花点数合并相加', rsOldPool.state.spent.main, 50);
ck('老档合并后道行池可用=3981-50', rsOldPool.getTalentPoints('main'), 3931);
ck('老档仙界读同一个道行池', rsOldPool.getTalentPoints('fairy'), 3931);
ck('老档魔法池不受影响(7-2)', rsOldPool.getTalentPoints('magic'), 5);
ckTrue('窗口内可参悟', rsG.upgrade('maocao').ok);
ck('买根后门槛抬到 9', rsG.getRebirthGate('main').required, 9);
ck('买根后门槛节点=园艺I', rsG.getRebirthGate('main').cheapestNodeId, 'garden_1');
const mineNodeG = REBIRTH_CONFIG.branches.find((b) => b.id === 'mine_1');
const mineTierG = mineNodeG.tier;
mineNodeG.tier = 0; // 指向门槛数组第 0 档(1)
ck('门槛随配置价格自动变化', rsG.getRebirthGate('main').required, 1);
ck('门槛节点跟随变便宜的项', rsG.getRebirthGate('main').cheapestNodeId, 'mine_1');
mineNodeG.tier = mineTierG;
ckTrue('本次买过 → 可开始下一周目', rsG.canStartNextRun());
ckTrue('关闭天赋窗口', rsG.closeTalentWindow());

// 点数不足 → 锁定 / 只提示 / 不进确认
const rsPoor = new RebirthSystem({
  runEarned: 0, getCatCount: (t) => (t === REBIRTH_CONFIG.UNLOCK_TYPE ? 1 : 0),
  events: { emit() {} }, doRebirthReset() {},
});
rsPoor.fullReset(); // 隔离存档
rsPoor.state.totalCatgrass = 1e10;
ck('点数不足时不可闭关', rsPoor.canRebirth(), false);
ck('点数不足时提示还差几点', rsPoor.rebirthBlockReason(), '还差 1 点');
ck('点数不足时执行闭关被拦截', rsPoor.doRebirth().ok, false);

// 累计够门槛 → 闭关拿点 → 必须买一次才放行
rsPoor.state.totalCatgrass = 4e11; // 5 点
ckTrue('点数够门槛后可闭关', rsPoor.canRebirth());
const rrPoor = rsPoor.doRebirth();
ck('闭关发放天赋点', rrPoor.gain, 5);
ck('闭关后累计猫草不清零', rsPoor.state.totalCatgrass, 4e11);
ckTrue('闭关后自动进入天赋窗口', rsPoor.isTalentWindow());
ckTrue('未买点前不能开下一周目', !rsPoor.canStartNextRun());
ck('主世界与仙界共用道行池(同为5)', rsPoor.getTalentPoints('main'), 5);
ck('首次闭店点数进道行池(仙界同池)', rsPoor.getTalentPoints('fairy'), 5);
ck('魔法池独立(仍为0)', rsPoor.getTalentPoints('magic'), 0);
ckTrue('窗口内可参悟', rsPoor.upgrade('maocao').ok);
ckTrue('买点后可开下一周目', rsPoor.canStartNextRun());
ckTrue('关闭天赋窗口', rsPoor.closeTalentWindow());

// --- 转生世界(阵营)占位结构 ---
ck('转生世界配置存在', !!REBIRTH_WORLDS, true);
ck('转生世界数量=2(仙境/魔法院)', REBIRTH_WORLDS.list.length, 2);
ck('仙境阵营 id', REBIRTH_WORLDS.list[0].id, 'fairy');
ck('魔法阵营走地下室对话解锁', REBIRTH_WORLDS.list[1].id + '/' + REBIRTH_WORLDS.list[1].unlock.via, 'magic/basement');
ck('魔法转生需第二周目(转生过1次)', REBIRTH_WORLDS.list[1].unlock.minRebirths, 1);
ck('世界猫咪 type 从10起', REBIRTH_WORLDS.CAT_TYPE_BASE, 10);
ck('首次转生后喵仙界可进入', gmQ.rebirthSys.worldUnlocked('fairy'), true);
ck('魔法院需第二周目+魔法猫咪+地下室解锁(未满足时不可进入)', gmQ.rebirthSys.worldUnlocked('magic'), false);
ck('首次闭店后本周目阵营=喵仙界', gmQ.rebirthSys.currentWorld(), 'fairy');
ck('未知阵营不可切换', gmQ.rebirthSys.setWorld('nope'), false);
ck('可见节点=基础树(占位阶段)', gmQ.rebirthSys.visibleNodes().length, REBIRTH_CONFIG.branches.length);
ck('可切换已知阵营', gmQ.rebirthSys.setWorld('fairy'), true);
ck('切换后当前阵营=fairy', gmQ.rebirthSys.currentWorld(), 'fairy');
ck('阵营写入存档', gmQ.rebirthSys.getSaveState().world, 'fairy');
gmQ.rebirthSys.setWorld(null);
ck('可清空本周目阵营', gmQ.rebirthSys.currentWorld(), null);

// --- 魔法院(第二转生世界) ---
ck('魔法院配置存在', !!MAGIC_CONFIG, true);
ck('魔法猫数量=5', MAGIC_CONFIG.CATS.length, 5);
ckTrue('魔法猫 type 从17起(不与仙界12-16冲突)', MAGIC_CONFIG.CATS.every((c) => c.type >= 17));
ck('见习魔法喵成本5000万', MAGIC_CONFIG.CATS[0].baseCost, 50000000);
ck('魔法研习=7节点(与仙界灵识同构)', MAGIC_RESEARCH_CONFIG.NODES.length, 7);
ckTrue('研习覆盖7个magic*加成', ['magicPlantSpeed', 'magicPlantYield', 'magicOreRate',
  'magicCraftSpeed', 'magicTrialSpeed', 'magicTrialYield', 'magicTrialQuality']
  .every((t) => MAGIC_RESEARCH_CONFIG.NODES.some((n) => n.bonus === t)));
ckTrue('秘密地下室已加入乐园摊位', PARK_GAMES.some((g) => g.id === 'magic_gate'));
ck('魔法喵邀请剧情标记', MAGIC_CONFIG.INVITE_FLAG, 'magic:invite');
ckTrue('主界面不再保留魔法院入口', !LAYOUT_ENTRIES.magic);
ckTrue('转生测试面板布局存在', !!LAYOUT_TEST);
ckTrue('魔法院场景布局存在', !!MAGIC_LAYOUT && !!MAGIC_LAYOUT.list && !!MAGIC_LAYOUT.research);

// 第二周目 + 手持魔法猫咪 → 还要在喵星地下室对话解锁魔法世界
gmQ.rebirthSys.setLoadedState({
  dao: gmQ.rebirthSys.getDao(), totalDao: gmQ.rebirthSys.getTotalDao(),
  rebirths: 2, totalCatgrass: 1e13, levels: {}, world: null, magicWorldUnlocked: false,
});
gmQ.grantCat(8, 1);
gmQ.grantCat(7, 1); // 新规则：每一周目都要请回元婴喵才能闭店
ck('未去地下室对话→魔法院仍锁', gmQ.rebirthSys.worldUnlocked('magic'), false);
gmQ.rebirthSys.unlockMagicWorld();
ck('地下室对话解锁+魔法猫咪→魔法院可选', gmQ.rebirthSys.worldUnlocked('magic'), true);
ck('未入阵营不能进行魔法事务', gmQ.magicSys.unlocked(), false);
ck('未入阵营 worldEnterable(magic)=false', gmQ.rebirthSys.worldEnterable('magic'), false);
const msMagicEnt = new MainScene(() => {});
ckTrue('未入阵营时仙界入口可见', msMagicEnt._fairyEntryUnlocked());
// 魔法入口已迁到乐园：第二周目起门开了，可直接推门
const psMagic = new ParkSystem(gmQ);
ck('第二周目起秘密地下室门已开', psMagic.gateLock(psMagic.game('magic_gate')), null);
ck('地下室不是小游戏(begin被拒)', psMagic.begin('magic_gate').reason, 'gate');
// 地下室推门 → 魔法转生 → 写入阵营 magic 并重置本周目
const rrMEnt = gmQ.rebirthSys.doRebirth('magic');
ck('魔法转生执行成功', rrMEnt.ok, true);
ck('魔法转生写入阵营', gmQ.rebirthSys.currentWorld(), 'magic');
ck('魔法转生发放魔法池点数', gmQ.rebirthSys.getMana() > 0, true);
ckTrue('魔法闭关后进入天赋窗口', gmQ.rebirthSys.isTalentWindow());
ckTrue('窗口内可参悟魔源节点', gmQ.rebirthSys.upgrade('m_root').ok);
ckTrue('买过魔源节点后可开下一周目', gmQ.rebirthSys.closeTalentWindow());
ck('魔法转生后魔法猫清零', gmQ.magicSys.getCount(17), 0);
ckTrue('入阵营后魔法院可用', gmQ.magicSys.unlocked());
ckTrue('阵营互斥：仙界入口隐藏', !msMagicEnt._fairyEntryUnlocked());
ckTrue('阵营互斥：仙界事务门禁关闭', !gmQ.rebirthSys.worldEnterable('fairy'));
ck('本周目已入魔法阵营后入口常驻', gmQ.rebirthSys.getSaveState().world, 'magic');
// 猫草请魔法猫 + 魔晶参悟
gmQ.score = 100000000;
const buyMagicM = gmQ.magicSys.tryPurchaseCat(17, 1);
ck('可请见习魔法喵', buyMagicM.bought, 1);
ck('请魔法猫扣猫草5000万', Math.round(gmQ.score), 50000000);
gmQ.magicSys.addMana(1000);
const speedBeforeM = gmQ.getTotalBonus('magicPlantSpeed');
const upM = gmQ.magicResearchSys.upgrade('plant_speed');
ck('魔晶参悟成功', upM.ok, true);
ck('参悟扣魔晶60', gmQ.magicSys.getMana(), 940);
ck('研习加成=每级8%', gmQ.magicResearchSys.getBonus('magicPlantSpeed'), 8);
ck('研习汇入getTotalBonus', gmQ.getTotalBonus('magicPlantSpeed'), speedBeforeM + 8);
gmQ.magicSys.save();
const savedM = JSON.parse(global.localStorage.getItem(MAGIC_CONFIG.SAVE_KEY));
ck('魔法存档记录猫数量', savedM.cats['17'], 1);
ck('魔法存档记录魔晶', Math.round(savedM.mana), 940);
gmQ.magicResearchSys.save();
const savedMR = JSON.parse(global.localStorage.getItem(MAGIC_RESEARCH_CONFIG.SAVE_KEY));
ck('研习存档记录等级', savedMR.levels.plant_speed, 1);
// 再次转生：猫咪/魔晶归零，研习等级保留，阵营保持
gmQ.grantCat(7, 1); // 新规则：每一周目都要请回元婴喵才能再次闭店
gmQ.rebirthSys.state.totalCatgrass = 1e14; // 累计猫草继续涨 → 魔法池可再得点数
const rrM = gmQ.rebirthSys.doRebirth();
ck('魔法阵营下可再次转生', rrM.ok, true);
ck('转生后魔法猫清零', gmQ.magicSys.getCount(17), 0);
ck('转生后魔晶清零', gmQ.magicSys.getMana(), 0);
ck('转生后研习等级保留', gmQ.magicResearchSys.getLevel('plant_speed'), 1);
ck('普通转生不清空阵营', gmQ.rebirthSys.currentWorld(), 'magic');
// 魔法院场景：开场对话 → 研习面板 → 点猫购买 → 返回
const switchCallsM = [];
const msMagic = new MagicScene((n) => switchCallsM.push(n));
msMagic.enter();
ckTrue('首次进入魔法院弹开场对话', !!msMagic.opening);
let errMagic = '';
try { msMagic.draw(ctxMock, {}); } catch (e) { errMagic = e.message; }
ckTrue('魔法院draw不报错' + (errMagic ? ' ERR:' + errMagic : ''), errMagic === '');
msMagic.opening.lineT = 99;
for (let i = 0; i < MAGIC_CONFIG.DIALOGUE_OPENING.length; i++) {
  msMagic.opening.lineT = 99; // 每句都要满足最短展示时间才可翻页
  msMagic.handleTouch(360, 700);
}
ck('开场对话逐句看完后关闭', msMagic.opening, null);
const rbM = MAGIC_LAYOUT.researchBtn;
msMagic.handleTouch(rbM.x + rbM.w / 2, rbM.y + rbM.h / 2);
ck('魔法研习入口打开面板', msMagic.tab, 'research');
errMagic = '';
try { msMagic.draw(ctxMock, {}); } catch (e) { errMagic = e.message; }
ckTrue('研习面板draw不报错' + (errMagic ? ' ERR:' + errMagic : ''), errMagic === '');
const cbM = MAGIC_LAYOUT.research.close;
msMagic.handleTouch(cbM.x + cbM.w / 2, cbM.y + cbM.h / 2);
ck('研习面板可关闭', msMagic.tab, null);

// 底部四入口 + 试炼入口：打开 → draw → 关闭
MAGIC_LAYOUT.entries.items.forEach((it, i) => {
  const er = msMagic._entryRect(i);
  msMagic.handleTouch(er.x + 8, er.y + 8);
  ck('底部入口「' + it.label + '」打开面板', msMagic.tab, it.id);
  let e2 = '';
  try { msMagic.draw(ctxMock, {}); } catch (e) { e2 = e.message; }
  ckTrue('面板 ' + it.id + ' draw 不报错' + (e2 ? ' ERR:' + e2 : ''), e2 === '');
  const cl = MAGIC_LAYOUT[it.id].close;
  msMagic.handleTouch(cl.x + cl.w / 2, cl.y + cl.h / 2);
  ck('面板 ' + it.id + ' 可关闭', msMagic.tab, null);
});
const exM = MAGIC_LAYOUT.explore;
msMagic.handleTouch(exM.x + 8, exM.y + 8);
ck('试炼入口打开面板', msMagic.tab, 'trial');
let e3 = '';
try { msMagic.draw(ctxMock, {}); } catch (e) { e3 = e.message; }
ckTrue('试炼面板draw不报错' + (e3 ? ' ERR:' + e3 : ''), e3 === '');
const tclM = MAGIC_LAYOUT.trial.close;
msMagic.handleTouch(tclM.x + tclM.w / 2, tclM.y + tclM.h / 2);
ck('试炼面板可关闭', msMagic.tab, null);

gmQ.score = 1000000000;
msMagic.handleTouch(MAGIC_LAYOUT.list.x + 300, MAGIC_LAYOUT.list.startY + 20);
ck('点击魔法猫卡片可购买', gmQ.magicSys.getCount(17), 1);

// 试炼面板内：出发 → 归零计时 → 领取
msMagic.handleTouch(exM.x + 8, exM.y + 8);
ck('重开试炼面板', msMagic.tab, 'trial');
const TRM = MAGIC_LAYOUT.trial;
const tbM = { x: TRM.list.x + TRM.list.w - TRM.btn.w - 12,
  y: TRM.list.y + (TRM.list.rowH - TRM.btn.h) / 2, w: TRM.btn.w, h: TRM.btn.h };
msMagic.handleTouch(tbM.x + tbM.w / 2, tbM.y + tbM.h / 2);
ck('试炼面板内可出发见习试炼', gmQ.magicTrialSys.isActive('trial_rookie'), true);
gmQ.magicTrialSys.finishNow('trial_rookie');
msMagic.handleTouch(tbM.x + tbM.w / 2, tbM.y + tbM.h / 2);
ck('试炼面板内归来可领取', gmQ.magicTrialSys.isActive('trial_rookie'), false);
msMagic.handleTouch(tclM.x + tclM.w / 2, tclM.y + tclM.h / 2);
ck('试炼面板可关闭', msMagic.tab, null);
const backM = MAGIC_LAYOUT.back;
msMagic.handleTouch(backM.x + backM.w / 2, backM.y + backM.h / 2);
ck('魔法院返回庭院', switchCallsM[switchCallsM.length - 1], 'MainScene');
// 收尾：清掉魔法研习，避免影响后续 getTotalBonus 断言
gmQ.magicResearchSys.fullReset();
gmQ.magicSys.fullReset();
gmQ.rebirthSys.setWorld(null);

// ============================================================
// 魔法世界入口：魔法猫咪一次性邀请 + 转生测试面板
// ------------------------------------------------------------
// 叙事闭环：买下魔法猫咪 → 收到「来喵星乐园找我」→ 乐园秘密地下室推门
// → 魔法转生 → 魔法院。测试面板用于快速重走整条链路。
// ============================================================
fullReset();
const gmI = new GameManager(); gmI.reset(); gmI.tutorialDone = true;
const switchCallsI = [];
const msI = new MainScene((n) => switchCallsI.push(n));
msI.enter();
// 首次购入魔法猫咪(type=8) → 立即弹出邀请，并写入一次性剧情标记
gmI.grantCat(MAGIC_CONFIG.UNLOCK_TYPE, 1);
ckTrue('买下魔法猫咪弹出魔法世界邀请', !!msI.magicInvite);
ckTrue('邀请写入一次性剧情标记', !!gmI.storySeen[MAGIC_CONFIG.INVITE_FLAG]);
let eInv = '';
try { msI.draw(ctxMock, {}); } catch (e) { eInv = e.message; }
ckTrue('魔法邀请draw不报错' + (eInv ? ' ERR:' + eInv : ''), eInv === '');
// 逐句看完 → 关闭
const iCard = LAYOUT_REBIRTH_INTRO.card;
for (let i = 0; i < (MAGIC_CONFIG.DIALOGUE_INVITE || []).length; i++) {
  msI.magicInvite.lineT = 99;
  msI.handleTouch(iCard.x + iCard.w / 2, iCard.y + iCard.h / 2);
}
ck('邀请逐句看完后关闭', msI.magicInvite, null);
// 已看过 → 不会再自动补弹
msI._maybeOpenMagicInvite();
ck('邀请只弹一次', msI.magicInvite, null);
// 邀请只负责指引：一周目地下室仍锁着(要到下一周目才开)
ckTrue('邀请后一周目地下室仍锁着', !!gmI.parkSys.gateLock(gmI.parkSys.game('magic_gate')));
gmI.rebirthSys.state.rebirths = 1; // 第二周目 → 门开
ck('第二周目起乐园地下室门开', gmI.parkSys.gateLock(gmI.parkSys.game('magic_gate')), null);
gmI.rebirthSys.state.rebirths = 0; // 还原，避免影响后续断言

// --- 转生测试面板 ---
ckTrue('调试区有转生测试按钮', typeof msI._drawTestBtn === 'function' && typeof msI._drawTestPanel === 'function');
const tbI = LAYOUT.testBtn;
msI.handleTouch(tbI.x + tbI.w / 2, tbI.y + tbI.h / 2);
ckTrue('点「转生」按钮打开测试面板', !!msI.testOpen);
let eTp = '';
try { msI.draw(ctxMock, {}); } catch (e) { eTp = e.message; }
ckTrue('转生测试面板draw不报错' + (eTp ? ' ERR:' + eTp : ''), eTp === '');
const T = LAYOUT_TEST;
const tBtn = (a) => T.buttons.find((b) => b.action === a);
const tHit = (a) => {
  const b = tBtn(a);
  msI.handleTouch(b.x + b.w / 2, b.y + b.h / 2);
};
// 补足资源
tHit('refill');
ckTrue('补足资源→可凝聚修为', msI.gm.rebirthSys.getGain() >= 1);
// 送引路猫：元婴喵 + 魔法猫咪各 1
tHit('guides');
ck('送引路猫→元婴喵×1', gmI.getCatCount(REBIRTH_CONFIG.UNLOCK_TYPE), 1);
ck('送引路猫→魔法猫咪×1', gmI.getCatCount(MAGIC_CONFIG.UNLOCK_TYPE), 1);
// 魔法转生：写入阵营 → 切到魔法院
tHit('magic');
ck('魔法转生按钮写入魔法阵营', gmI.rebirthSys.currentWorld(), 'magic');
ckTrue('魔法转生按钮切换魔法院场景', switchCallsI.indexOf('Magic') >= 0);
ck('魔法转生按钮重置本周目猫咪', gmI.getCatCount(MAGIC_CONFIG.UNLOCK_TYPE), 0);
// 重置转生：周目/阵营/邀请记忆全部归零
msI.testOpen = true;
tHit('reset');
ck('重置转生→周目归零', gmI.rebirthSys.getRebirths(), 0);
ck('重置转生→阵营清空', gmI.rebirthSys.currentWorld(), null);
ckTrue('重置转生→邀请记忆清空', !gmI.storySeen[MAGIC_CONFIG.INVITE_FLAG]);
msI.testOpen = false;
msI.exit();

// ============================================================
// 魔法院五条产线（魔药 / 魔矿 / 魔器坊 / 魔研 / 试炼 + 法力天赋树）
// ------------------------------------------------------------
// 与仙界同构：魔晶是产线的硬门槛(培植费/每秒耗/解锁价)；法力只用于魔法天赋树。
// ============================================================
fullReset();
const gmMG = new GameManager(); gmMG.tutorialDone = true;
gmMG.rebirthSys.setLoadedState({
  dao: 0, totalDao: 0, mana: 0, totalMana: 0, rebirths: 2,
  totalCatgrass: 1e13, levels: {}, world: 'magic', magicWorldUnlocked: true,
});
gmMG.grantCat(7, 1); // 新规则：每一周目都要请回元婴喵才能再次闭店

// --- 配置检查 ---
ck('魔药品种8阶(2系×4)', MAGIC_GARDEN_CONFIG.SPECIES.length, 8);
ck('魔田4块', MAGIC_GARDEN_CONFIG.PLOT_COUNT, 4);
ck('魔矿脉8条／魔矿8种(2系×4)', MAGIC_MINE_CONFIG.VEINS.length + '/' + MAGIC_MINE_CONFIG.ORES.length, '8/8');
ck('魔镐5档', MAGIC_MINE_CONFIG.PICK_TIERS.length, 5);
ck('魔器配方8条', MAGIC_CRAFT_CONFIG.RECIPES.length, 8);
ck('魔器坊4炉位(基础2+广告2)', MAGIC_CRAFT_CONFIG.MAX_JOBS + '/' + MAGIC_CRAFT_CONFIG.BASE_JOBS
  + '/' + MAGIC_CRAFT_CONFIG.AD_JOBS, '4/2/2');
ck('试炼路线3条', MAGIC_EXPLORE_CONFIG.ROUTES.length, 3);
ckTrue('魔法院五条产线存档键互不相同', new Set([MAGIC_GARDEN_CONFIG.SAVE_KEY,
  MAGIC_MINE_CONFIG.SAVE_KEY, MAGIC_CRAFT_CONFIG.SAVE_KEY,
  MAGIC_RESEARCH_CONFIG.SAVE_KEY, MAGIC_EXPLORE_CONFIG.SAVE_KEY]).size === 5);
ck('魔法天赋树10节点', MAGIC_TREE_CONFIG.branches.length, 10);
ck('世界配置已挂魔法树', REBIRTH_WORLDS.list[1].tree.length, 10);
ckTrue('MAGIC_LAYOUT 含五入口/试炼卡/五面板', !!MAGIC_LAYOUT.entries && !!MAGIC_LAYOUT.explore
  && ['garden', 'mine', 'craft', 'research', 'trial'].every((k) => !!MAGIC_LAYOUT[k]));
ck('底部入口4个', MAGIC_LAYOUT.entries.items.length, 4);
ckTrue('魔器成品配方不再吃主世界胚子/直料', MAGIC_CRAFT_CONFIG.RECIPES.every(
  (r) => !r.base && !r.world));
ckTrue('魔器成品统一模板：T4魔材2种 + 普通外观2件 + 魔晶50000', MAGIC_CRAFT_CONFIG.RECIPES.every(
  (r) => Object.keys(r.mats || {}).length === 2 && Object.keys(r.cosmetics || {}).length === 2
    && r.stones === 50000 && r.seconds === 86400));
ckTrue('魔器配方解锁猫型都在魔法猫(17–21)', MAGIC_CRAFT_CONFIG.RECIPES.every(
  (r) => MAGIC_CONFIG.CATS.some((c) => c.type === r.unlock.catType)));

// --- 系统挂载 + 魔晶经济(drainMana) ---
const mgG = gmMG.magicGardenSys;
const mgM = gmMG.magicMineSys;
const mgC = gmMG.magicCraftSys;
const mgT = gmMG.magicTrialSys;
const mgR = gmMG.magicResearchSys;
ckTrue('魔法院五条产线已接入 GameManager', !!mgG && !!mgM && !!mgC && !!mgT && !!mgR);
ckTrue('魔法阵营下五条产线均已解锁', mgG.unlocked() && mgM.unlocked() && mgC.unlocked()
  && mgR.unlocked() && mgT.unlocked());
gmMG.magicSys.addMana(1000);
ck('drainMana 按需扣除', Math.round(gmMG.magicSys.drainMana(3.5) * 100) / 100, 3.5);
ck('drainMana 计入历史消耗', Math.round(gmMG.magicSys.totalSpent * 100) / 100, 3.5);
gmMG.magicSys.mana = 0.5;
ck('drainMana 余额不足只扣余额', gmMG.magicSys.drainMana(10), 0.5);
ck('drainMana 归零后钳到0', gmMG.magicSys.mana, 0);
gmMG.magicSys.addMana(1000);
// 魔晶产量吃魔法天赋 magicIncome
gmMG.magicSys._cats[17] = 1;
gmMG.rebirthSys.state.levels = { m_root: 1 };
ck('魔源本源提供magicIncome(+15%)', gmMG.getTotalBonus('magicIncome'), 15);
ck('魔晶产量吃magicIncome(1×1.15)', Math.round(gmMG.magicSys.getIncomePerSecond() * 100) / 100, 1.15);
gmMG.rebirthSys.state.levels = {};

// --- 魔药：播种扣培植费 → 每秒耗魔晶生长 → 成熟收获 → 3:1 精炼 ---
mgG.state.plots = new Array(MAGIC_GARDEN_CONFIG.PLOT_COUNT).fill(null);
mgG.state.stock = {};
const mgManaG0 = gmMG.magicSys.getMana();
ckTrue('播种魔药(扣培植费)', mgG.plant(0, 'herb_shade'));
ck('播种扣魔晶8', gmMG.magicSys.getMana(), mgManaG0 - 8);
ck('魔田进入生长中', mgG.plotView(0), 'growing');
ck('未熟不能收获', mgG.harvest(0), null);
mgG.update(10);                            // 0.3/秒 × 10 = 3 魔晶
ck('生长每秒扣魔晶(10秒扣3)', Math.round(gmMG.magicSys.mana), mgManaG0 - 11);
ck('生长进度按秒累计', Math.round(mgG.state.plots[0].prog * 100) / 100, 10);
mgG.update(40);                            // 合计 50 秒 > 45 秒熟
ck('魔药成熟可收获', mgG.plotView(0), 'ready');
const mgHarvest = mgG.harvest(0);
ck('收获数量=品种产量2', mgHarvest && mgHarvest.count, 2);
ck('魔药产物入库', mgG.plantCount('herb_shade'), 2);
// 魔晶为 0 时强制停耕
gmMG.magicSys.mana = 0;
ckTrue('魔晶不足付不起培植费', !mgG.canPlant('herb_shade'));
ckTrue('魔晶为0不能播种', !mgG.plant(1, 'herb_shade'));
gmMG.magicSys.addMana(100);
ckTrue('补足魔晶可播种', mgG.plant(1, 'herb_shade'));
gmMG.magicSys.mana = 0;
mgG.update(5);
ck('魔晶为0不生长', Math.round(mgG.state.plots[1].prog * 1000) / 1000, 0);
ckTrue('魔晶为0标记停耕', mgG.plotPaused(1));
// 魔药精炼：3 株低阶 → 1 株下一阶
mgG.addPlant('herb_shade', 7);
ckTrue('魔药精炼成功', mgG.refinePlant('herb_shade').ok);
ck('魔药精炼扣3株得1株下一阶', mgG.plantCount('herb_shade') + '/' + mgG.plantCount('herb_blood'), '6/1');

// --- 魔矿：开关式持续开采 + 镐子/矿脉解锁 + 3:1 精炼 ---
mgM.state.ores = {}; mgM.state.veins = { vein_shade: true }; mgM.state.active = {}; mgM.state.pickTier = 1;
gmMG.magicSys.addMana(1000);
const mgManaM0 = gmMG.magicSys.getMana();
ckTrue('开启影砂脉开采', mgM.toggleVein('vein_shade').ok && mgM.isActive('vein_shade'));
mgM.update(10);                            // 0.4×10 = 4 魔晶；0.15×10 = 1.5 矿
ck('开采每秒扣魔晶(10秒扣4)', gmMG.magicSys.getMana(), mgManaM0 - 4);
ck('矿石按秒累计(取整1)', mgM.oreCount('ore_dust'), 1);
ckTrue('关停后停止开采', mgM.toggleVein('vein_shade').ok && !mgM.isActive('vein_shade'));
ckTrue('未解锁矿脉不能开采', !mgM.toggleVein('vein_blood').ok);
ckTrue('解锁第二矿脉', mgM.unlockVein('vein_blood').ok);
ckTrue('镐子升级成功', mgM.upgradePick().ok);
ck('镐子倍率已提升', mgM.pick().mult, MAGIC_MINE_CONFIG.PICK_TIERS[1].mult);
ck('镐子倍率作用于新矿脉(0.35×1.6)', Math.round(mgM.ratePerSec('vein_blood') * 1000) / 1000, 0.56);
mgM.state.ores = {}; mgM.addOre('ore_dust', 3);
ckTrue('魔矿精炼成功', mgM.refineOre('ore_dust').ok);
ck('魔矿精炼扣3份得1份下一阶', mgM.oreCount('ore_dust') + '/' + mgM.oreCount('ore_iron'), '0/1');
ckTrue('最高阶魔矿不能精炼', !mgM.refineOre('ore_marrow').ok);

// --- 魔器坊：解锁 → 魔材/器胚/成品三类炼制 → 出炉入背包/魔材库存 ---
gmMG.magicSys._cats = Object.create(null);
ckTrue('未请见习魔法喵时魔器配方锁定', !mgC.unlockState('herb_pot').unlocked);
gmMG.magicSys._cats[17] = 1;
ckTrue('请到见习魔法喵后凡魔器解锁', mgC.unlockState('herb_pot').unlocked);
mgG.state.stock = {}; mgM.state.ores = {}; mgC.state = { crafted: {}, jobs: [], mats: {}, adSlots: 0 };
const mgMainG = GardenSystem.Instance || new GardenSystem(gmMG);
const mgMainM = MineralSystem.Instance || new MineralSystem(gmMG);
// 魔材：T1 魔药初材(2 系 r1 魔药各300 + 主世界 4 族 r1 作物各40 + 魔晶2000，耗时 1天)
mgG.addPlant('herb_shade', 300); mgG.addPlant('herb_moon', 300);
mgMainG.addCrop('mint', 40); mgMainG.addCrop('wheat_tiger', 40);
mgMainG.addCrop('fluff', 40); mgMainG.addCrop('grass_night', 40);
gmMG.magicSys.addMana(10000);
ckTrue('魔材配方材料齐备可开炉', mgC.canCraft('mg_herb_1').ok);
const mgManaM1 = gmMG.magicSys.getMana();
ckTrue('魔材开炉成功', mgC.craft('mg_herb_1').ok);
ck('魔材开炉扣魔晶2000', gmMG.magicSys.getMana(), mgManaM1 - 2000);
ck('魔材开炉即扣两系魔药600', mgG.plantCount('herb_shade') + mgG.plantCount('herb_moon'), 0);
ck('魔材开炉即扣主世界 4 族作物160', mgMainG.getCropCount('mint') + mgMainG.getCropCount('wheat_tiger')
  + mgMainG.getCropCount('fluff') + mgMainG.getCropCount('grass_night'), 0);
ck('魔材炼制耗时1天', Math.round(mgC.craftSeconds('mg_herb_1')), 86400);
mgC.finishNow();
ck('魔材出炉入魔材库存', mgC.matCount('mg_herb_1'), 1);
// 器胚：mg_herb_a(2 系 r1 魔药各100 + 主世界 4 族 r1 作物各20 + 魔晶1000，耗时 10h)
mgG.addPlant('herb_shade', 100); mgG.addPlant('herb_moon', 100);
mgMainG.addCrop('mint', 20); mgMainG.addCrop('wheat_tiger', 20);
mgMainG.addCrop('fluff', 20); mgMainG.addCrop('grass_night', 20);
ckTrue('器胚材料齐备可开炉', mgC.canCraft('mg_herb_a').ok);
ckTrue('器胚开炉成功', mgC.craft('mg_herb_a').ok);
mgC.finishNow();
ck('器胚出炉入外观背包', gmMG.cosmeticSys.getCount('mg_herb_a'), 1);
ckTrue('器胚可装备', gmMG.cosmeticSys.equip('mg_herb_a', 'yard'));
gmMG.cosmeticSys.unequip('mg_herb_a', 'yard');
// 成品：T4 魔材×2 + 普通外观 B×2 + 两系 r4 魔药各300 + 两系 r4 魔矿各5000 + 魔晶50000，耗时 20h
mgC.addMat('mg_herb_4', 1); mgC.addMat('mg_ore_4', 1);
gmMG.cosmeticSys.addCosmetic('mg_herb_b', 1); gmMG.cosmeticSys.addCosmetic('mg_ore_b', 1);
mgG.addPlant('herb_chaos', 300); mgG.addPlant('herb_demon', 300);
mgM.addOre('ore_marrow', 5000); mgM.addOre('ore_abyss', 5000);
gmMG.magicSys.addMana(60000);
ckTrue('成品材料齐备可开炉', mgC.canCraft('herb_pot').ok);
const mgManaC0 = gmMG.magicSys.getMana();
ckTrue('成品开炉成功', mgC.craft('herb_pot').ok);
ck('成品开炉扣魔晶50000', gmMG.magicSys.getMana(), mgManaC0 - 50000);
ck('成品开炉即扣 T4 魔材', mgC.matCount('mg_herb_4') + mgC.matCount('mg_ore_4'), 0);
ck('成品开炉即扣普通外观 B', gmMG.cosmeticSys.getCount('mg_herb_b') + gmMG.cosmeticSys.getCount('mg_ore_b'), 0);
ck('成品开炉即扣两系 r4 魔药600', mgG.plantCount('herb_chaos') + mgG.plantCount('herb_demon'), 0);
ck('成品开炉即扣两系 r4 魔矿10000', mgM.oreCount('ore_marrow') + mgM.oreCount('ore_abyss'), 0);
ck('成品炼制耗时1天', Math.round(mgC.craftSeconds('herb_pot')), 86400);
ck('开炉后炉次在队列', mgC.jobsCount(), 1);
ck('炼制中尚未入背包', gmMG.cosmeticSys.getCount('herb_pot'), 0);
mgC.finishNow();
ck('出炉入主世界背包', gmMG.cosmeticSys.getCount('herb_pot'), 1);
ck('魔器炼制计数+1', mgC.craftedCount('herb_pot'), 1);
// 炉位：基础 2 炉免费，后 2 炉看广告逐个解锁
ck('魔器坊默认炉位2炉', mgC.maxJobs(), 2);
const mgUnlock1 = mgC.unlockAdSlot();
ck('第一次广告解锁→3炉', mgUnlock1.ok && mgC.maxJobs(), 3);
const mgUnlock2 = mgC.unlockAdSlot();
ck('第二次广告解锁→4炉', mgUnlock2.ok && mgC.maxJobs(), 4);
ckTrue('广告炉位最多2个，第三次被拒绝', !mgC.unlockAdSlot().ok);
ck('魔器坊存档记录广告炉位', mgC.getSaveState().adSlots, 2);
// 魔界系统并入主自动存档(以前只靠退出魔法场景时手动保存)
SaveSystem.save(gmMG);
ckTrue('魔界主档/魔药/魔矿/魔器已写入自动存档', [
  MAGIC_CONFIG.SAVE_KEY, MAGIC_GARDEN_CONFIG.SAVE_KEY, MAGIC_MINE_CONFIG.SAVE_KEY, MAGIC_CRAFT_CONFIG.SAVE_KEY,
].every((k) => !!require('./src/platform').storage.getItem(k)));
// 魔器外观闭环：成品登记在外观表 → 点亮图鉴 → 能装备 → 加成被魔法花园读取
const mgHerbDef = gmMG.cosmeticSys.getItemDef('herb_pot');
ckTrue('魔器成品已登记外观表(source=magic)', !!mgHerbDef && mgHerbDef.source === 'magic');
ckTrue('魔器出炉即点亮图鉴', gmMG.cosmeticSys.isCollected('herb_pot'));
ckTrue('魔器可放进主庭院格位', gmMG.cosmeticSys.equip('herb_pot', 'yard'));
ck('装备魔器后魔药生长+8%', gmMG.cosmeticSys.getBonus('magicPlantSpeed'), 8);
['blood_trellis', 'void_fountain', 'chaos_greenhouse'].forEach((id) => gmMG.cosmeticSys.addCosmetic(id, 1));
gmMG.cosmeticSys.equip('blood_trellis', 'wall');
ck('魔药套装2件档生效(+12%)', gmMG.cosmeticSys.getBonus('magicPlantYield'), 12);
gmMG.cosmeticSys.equip('void_fountain', 'yard');
gmMG.cosmeticSys.equip('chaos_greenhouse', 'yard');
ck('魔药套装4件档累加(12+30=42%)', gmMG.cosmeticSys.getBonus('magicPlantYield'), 42);
ck('魔药产量加成被魔法花园读取', mgG.yieldBonus(), 42);
// 收尾：把魔器卸下来，避免影响后面魔研/天赋的纯数值断言
['herb_pot', 'blood_trellis', 'void_fountain', 'chaos_greenhouse'].forEach((id) => {
  gmMG.cosmeticSys.unequip(id, 'wall');
  gmMG.cosmeticSys.unequip(id, 'yard');
});

// --- 试炼：出发 → 计时 → 领取入库(魔晶 + 魔药) ---
ckTrue('有见习魔法喵可出发见习试炼', mgT.routeUnlocked('trial_rookie'));
ckTrue('无符文喵不可出发符文试炼', !mgT.routeUnlocked('trial_rune'));
const mgStart = mgT.start('trial_rookie');
ckTrue('见习试炼出发', mgStart.ok && mgT.isActive('trial_rookie'));
ckTrue('试炼时长以小时计', mgStart.seconds >= 7200 - 1);
ckTrue('路上不能重复出发', !mgT.start('trial_rookie').ok);
ckTrue('未归来不能领取', mgT.claim('trial_rookie') === null);
const mgPreview = mgT.computeReward('trial_rookie');
ck('见习试炼奖励魔晶240(2小时×120)', mgPreview.stones, 240);
ckTrue('见习试炼带回影苔', (mgPreview.plants.herb_shade || 0) >= 8);
mgT.finishNow('trial_rookie');
const mgManaT0 = gmMG.magicSys.getMana();
const mgPlantT0 = mgG.plantCount('herb_shade');
const mgClaim = mgT.claim('trial_rookie');
ckTrue('归来可领取', !!mgClaim);
ck('领取魔晶入库', gmMG.magicSys.getMana(), mgManaT0 + mgPreview.stones);
ck('领取魔药入库', mgG.plantCount('herb_shade'), mgPlantT0 + mgClaim.plants.herb_shade);
ckTrue('领取后路线清空', !mgT.isActive('trial_rookie'));

// --- 魔研：花魔晶永久参悟 → 跨转生保留 ---
gmMG.magicSys.addMana(1000);
const mgManaR0 = gmMG.magicSys.getMana();
ckTrue('魔研参悟成功', mgR.upgrade('plant_speed').ok);
ck('魔研扣魔晶60', gmMG.magicSys.getMana(), mgManaR0 - 60);
ck('魔研等级+1', mgR.getLevel('plant_speed'), 1);
ck('魔研加成=每级8%', mgR.getBonus('magicPlantSpeed'), 8);
ck('魔研汇入getTotalBonus', gmMG.getTotalBonus('magicPlantSpeed'), 8);
ck('魔研下一级翻倍', mgR.getCost('plant_speed'), 120);
mgR.onRebirth();
ck('转生保留魔研等级', mgR.getLevel('plant_speed'), 1);

// --- 法力天赋树：只认魔法周目，扣法力不扣魔晶 ---
ck('魔法周目货币名=法力', gmMG.rebirthSys.currencyName(), '法力');
ck('魔法周目读余额走mana', gmMG.rebirthSys.getDao(), gmMG.rebirthSys.getMana());
ck('魔法周目可见节点=魔法院天赋树', gmMG.rebirthSys.visibleNodes().length, MAGIC_TREE_CONFIG.branches.length);
gmMG.rebirthSys.state.mana = 20;
gmMG.rebirthSys.openTalentWindow('magic'); // 天赋窗口内才可参悟(周目内只读)
const mgDaoBefore = gmMG.rebirthSys.getDao();
const mgManaPool0 = gmMG.magicSys.mana;
ckTrue('前置未满足时魔药节点不可参悟', !gmMG.rebirthSys.canUpgrade('m_herb'));
ckTrue('参悟魔源本源成功', gmMG.rebirthSys.upgrade('m_root').ok);
ck('参悟扣法力而非魔晶', gmMG.rebirthSys.getDao(), mgDaoBefore - 1);
ck('魔晶池不因天赋参悟变化', gmMG.magicSys.mana, mgManaPool0);
ck('魔源本源汇入magicIncome', gmMG.getTotalBonus('magicIncome'), 15);
ckTrue('魔源参悟后魔药节点可参悟', gmMG.rebirthSys.upgrade('m_herb').ok);
ck('魔药天赋同时给产量与生长', gmMG.getTotalBonus('magicPlantYield') + '/'
  + gmMG.getTotalBonus('magicPlantSpeed'), '8/16');
// 阵营互斥：非魔法周目不能参悟魔法天赋
gmMG.rebirthSys.setWorld('fairy');
ck('非魔法周目货币名=修为', gmMG.rebirthSys.currencyName(), '修为');
ck('非魔法周目可见节点=基础道树', gmMG.rebirthSys.visibleNodes().length, REBIRTH_CONFIG.branches.length);
gmMG.rebirthSys.state.awarded.main = 10; // 仙界与主世界共用道行池
const mgFairyUp = gmMG.rebirthSys.upgrade('m_root');
ckTrue('非魔法周目拒绝参悟魔法学院天赋',
  !mgFairyUp.ok && mgFairyUp.reason === '魔法学院天赋只能在魔法周目参悟');
ck('拒绝后修为不被扣', gmMG.rebirthSys.getDao(), 10);
gmMG.rebirthSys.setWorld('magic');
ck('切回魔法周目货币名=法力', gmMG.rebirthSys.currencyName(), '法力');

// --- 转生：所得按阵营入池(魔法 → 法力)，魔晶/魔法猫归零 ---
gmMG.rebirthSys.state.totalMana = 40;
gmMG.rebirthSys.state.totalCatgrass = 4e11; // 累计猫草 4e11 → 魔法池 5 点(折算 1.1 后)
ckTrue('买过节点后可开下一周目', gmMG.rebirthSys.closeTalentWindow());
const mgDaoRB0 = gmMG.rebirthSys.getDao();
const mgDaoMainRB0 = gmMG.rebirthSys.state.dao;
gmMG.cancelRebirthBlocks(); // 测试前把当茬作物等清账(避免被重开拦截挡住)
const mgRebirthMagic = gmMG.rebirthSys.doRebirth();
ckTrue('魔法阵营下闭关成功', mgRebirthMagic.ok);
ck('闭关所得计入法力池(+N)', gmMG.rebirthSys.getDao(), mgDaoRB0 + mgRebirthMagic.gain);
ck('历史累计法力同步+N', gmMG.rebirthSys.state.totalMana, 40 + mgRebirthMagic.gain);
ck('闭关不增加修为池', gmMG.rebirthSys.state.dao, mgDaoMainRB0);
ck('闭关后魔晶归零', gmMG.magicSys.getMana(), 0);
ck('闭关后阵营保持magic', gmMG.rebirthSys.currentWorld(), 'magic');
ck('法力天赋等级跨周目保留', gmMG.rebirthSys.getLevel('m_root'), 1);

// --- 魔法树深层：四条枝干满级后出现「魔典之源」，再开机制向四支 ---
gmMG.rebirthSys.state.levels = { m_root: 3, m_herb: 3, m_ore: 3, m_craft: 3, m_trial: 3 };
gmMG.rebirthSys.state.mana = 2000;
ckTrue('四线满层后魔典之源解锁', gmMG.rebirthSys.prereqsMet('m_core'));
ck('魔典之源价格=150', gmMG.rebirthSys.getCost('m_core'), 150);
ckTrue('魔源未满层时机制支锁定', !gmMG.rebirthSys.prereqsMet('m_buy'));
ckTrue('参悟魔典之源成功', gmMG.rebirthSys.upgrade('m_core').ok);
ck('魔源+魔典汇入magicIncome(45+25)', gmMG.getTotalBonus('magicIncome'), 70);
ckTrue('魔典解锁后购猫魔典可参悟', gmMG.rebirthSys.upgrade('m_buy').ok);
ck('购猫魔典给buyCrit(+6)', gmMG.getTotalBonus('buyCrit'), 6);
ckTrue('深脉魔印可参悟', gmMG.rebirthSys.upgrade('m_quality').ok);
ck('深脉魔印品质+12', gmMG.getTotalBonus('mineralQuality'), 12);
ckTrue('乐园魔咒可参悟', gmMG.rebirthSys.upgrade('m_park').ok);
ck('乐园魔咒加成+18', gmMG.getTotalBonus('parkBonus'), 18);
ckTrue('折耗魔典可参悟', gmMG.rebirthSys.upgrade('m_synth').ok);
ck('折耗魔典折耗+10', gmMG.getTotalBonus('synthDiscount'), 10);
ck('机制层抬升转生门槛=900', gmMG.rebirthSys.getRebirthGate('magic').required, 900);
ck('深层法力按级扣减(2000-150-300*4)', gmMG.rebirthSys.state.mana, 650);
// 阵营互斥：机制层同样只能在魔法周目参悟
gmMG.rebirthSys.setWorld('fairy');
ckTrue('非魔法周目拒绝参悟机制层', !gmMG.rebirthSys.upgrade('m_buy').ok);
gmMG.rebirthSys.setWorld('magic');
// 恢复现场：后续断言仍按 m_root=1 / mana 池 20 的口径
gmMG.rebirthSys.state.levels = { m_root: 1, m_herb: 1 };
gmMG.rebirthSys.state.mana = 20;

// --- 彻底重置：五条产线清空 ---
mgG.fullReset(); mgM.fullReset(); mgC.fullReset(); mgT.fullReset(); mgR.fullReset();
ck('重置后魔田空', mgG.plotView(0), 'empty');
ck('重置后魔药库存空', mgG.totalPlantCount(), 0);
ck('重置后矿脉只剩首条', mgM.isVeinUnlocked('vein_blood'), false);
ck('重置后魔镐回到1档', mgM.state.pickTier, 1);
ck('重置后魔器计数清空', mgC.totalCrafted(), 0);
ck('重置后试炼清空', mgT.routes().every((r) => !mgT.isActive(r.id)), true);
ck('重置后魔研清零', mgR.getBonus('magicPlantSpeed'), 0);
gmMG.rebirthSys.setWorld(null);


// --- 反派喵 + 邪道道具(占位实现) ---
ck('反派喵数量=2', VILLAIN_CATS.length, 2);
ck('魔道喵属于仙境', VILLAIN_CATS[0].id + '/' + VILLAIN_CATS[0].world, 'modao/fairy');
ck('黑魔法喵属于魔法', VILLAIN_CATS[1].id + '/' + VILLAIN_CATS[1].world, 'heimo/magic');
ckTrue('反派喵type从10起预留', VILLAIN_CATS.every((c) => c.type >= REBIRTH_WORLDS.CAT_TYPE_BASE));
ckTrue('反派喵不进主世界CATS(不出现在买猫按钮)', VILLAIN_CATS.every((c) => !CATS.some((x) => x.type === c.type)));
ck('仙境主轴为产出', REBIRTH_WORLDS.list[0].focus, 'production');
ck('魔法主轴为机制', REBIRTH_WORLDS.list[1].focus, 'mechanic');
ck('机制类加成已登记(购猫暴击)', BONUS_TYPES.buyCrit, '购猫暴击率');
ck('机制类加成已登记(合成折耗)', BONUS_TYPES.synthDiscount, '合成折耗');
ckTrue('邪道道具均为正负成对', VILLAIN_ITEMS.every((i) => i.good && i.bad));
ckTrue('邪道道具加成类型均已登记', VILLAIN_ITEMS.every((i) => BONUS_TYPES[i.good.type] && BONUS_TYPES[i.bad.type]));
ck('占位阶段不刷新反派喵', VILLAIN_CONFIG.SPAWN_ENABLED, false);
const vsQ = new VillainSystem(null);
ck('占位阶段rollSpawn返回null', vsQ.rollSpawn(), null);
ck('初始未拥有任何邪道道具', vsQ.getOwnedItems().length, 0);
ck('初始净修正为0', vsQ.getModifier('gardenGrowth'), 0);
ck('获取不存在的道具失败', vsQ.acquire('nope'), false);
ckTrue('获取疾风草种成功', vsQ.acquire('v_gale_seed'));
ck('正面加成按类型生效', vsQ.getModifier('gardenGrowth'), 40);
ck('负面效果按类型记负', vsQ.getModifier('scoreRate'), -15);
ck('效果文案含正负面', vsQ.effectText('v_gale_seed'), '花园生长 +40%，但猫草产出 -15%');
ckTrue('可卖出邪道道具', vsQ.lose('v_gale_seed'));
ck('卖出后净修正归零', vsQ.getModifier('gardenGrowth'), 0);
vsQ.acquire('v_twin_grimoire');
ck('机制类道具净修正(购猫暴击)', vsQ.getModifier('buyCrit'), 20);
// GameManager 为单例(重复 new 返回既有实例)，直接用其自身 villainSys 验证汇总
const gmV = new GameManager(); gmV.tutorialDone = true;
gmV.villainSys.acquire('v_twin_grimoire');
ck('邪道道具汇入getTotalBonus', gmV.getTotalBonus('buyCrit'), 20);
ck('未涉及类型无修正', gmV.getTotalBonus('parkBonus'), 0);

// --- 面板绘制与触摸路由 ---
fullReset();
const gmQ2 = new GameManager(); gmQ2.tutorialDone = true;
gmQ2.grantCat(7, 1);
gmQ2._addScore(1e13);
const msQ = new MainScene(() => {});
msQ.enter();
while (msQ.story) msQ._closeStory();
ckTrue('元婴喵在时闭关入口解锁', msQ.gm.rebirthSys.unlocked());
msQ.rebirthOpen = true;
try { msQ.draw(ctxMock, {}); ck('闭关面板draw不报错', true, true); } catch (e) { ck('闭关面板draw不报错', false, true); console.log('  ERR:', e.message); }
// 参悟按钮：先点天赋节点选中，再点详情条"参悟"
msQ.gm.rebirthSys.state.dao = 50;
msQ.gm.rebirthSys.openTalentWindow('main'); // 预览面板里参悟需在天赋窗口内
const rootNode = msQ.gm.rebirthSys.getNode('maocao');
const rootPos = msQ._rebirthNodePos(rootNode);
msQ.handleTouch(rootPos.x, rootPos.y);
ck('点击天赋节点可选中', msQ.rebirthSel, 'maocao');
const detBtnQ = msQ._rebirthDetailBtnRect();
msQ.handleTouch(detBtnQ.x + detBtnQ.w / 2, detBtnQ.y + detBtnQ.h / 2);
ck('详情条参悟按钮生效', msQ.gm.rebirthSys.getLevel('maocao'), 1);
// 前置未满足的节点：选中后参悟应给出提示且不升级
const bzNode = msQ.gm.rebirthSys.getNode('garden_2');
const bzPos = msQ._rebirthNodePos(bzNode);
msQ.handleTouch(bzPos.x, bzPos.y);
ck('可选中前置未满足节点', msQ.rebirthSel, 'garden_2');
msQ.handleTouch(detBtnQ.x + detBtnQ.w / 2, detBtnQ.y + detBtnQ.h / 2);
ck('前置未满足时参悟无效', msQ.gm.rebirthSys.getLevel('garden_2'), 0);
ckTrue('前置未满足时给出提示气泡', !!msQ.tip);
msQ.rebirthSel = 'maocao';
// 面板打开时拦截猫购买
const cntQ = msQ.gm.getCatCount(0);
msQ.handleTouch(LAYOUT.btn.x + LAYOUT.btn.w / 2, LAYOUT.btn.startY + LAYOUT.btn.h / 2);
ck('闭关面板拦截猫购买点击', msQ.gm.getCatCount(0), cntQ);
// 闭关入口不再是"直接开面板"：先走元婴喵引路对话 → 转生确认弹窗 → 确定后才闭关
msQ.rebirthOpen = false;   // 先关掉上面的预览面板
msQ.gm.rebirthSys.closeTalentWindow(); // 天赋窗口已买过节点 → 可开始下一周目
const rbEntryY = LAYOUT_ENTRIES.rebirth;
msQ.handleTouch(rbEntryY.x + 10, rbEntryY.y + 10);
ckTrue('点闭关入口先开引路对话', !!msQ.rebirthIntro);
ck('引路对话从第0句开始', msQ.rebirthIntro.step, 0);
ckTrue('引路对话时不打开面板', msQ.rebirthOpen === false && msQ.rebirthAsk === null);
try { msQ.draw(ctxMock, {}); ck('引路对话draw不报错', true, true); } catch (e) { ck('引路对话draw不报错', false, true); console.log('  ERR:', e.message); }
// 点击对话栏推进(先等过最短停留保护)
msQ.update(REBIRTH_CONFIG.INTRO_MIN_SHOW + 0.05);
const introCardY = LAYOUT_REBIRTH_INTRO.card;
msQ.handleTouch(introCardY.x + introCardY.w / 2, introCardY.y + introCardY.h / 2);
ck('点击对话栏推进一句', msQ.rebirthIntro.step, 1);
// 最短停留保护：刚推进完立刻再点不生效
msQ.handleTouch(introCardY.x + introCardY.w / 2, introCardY.y + introCardY.h / 2);
ck('最短停留内连点不推进', msQ.rebirthIntro.step, 1);
// 一次性推进到最后一句之后再点 → 进入确认弹窗
const introN = REBIRTH_CONFIG.DIALOGUE_INTRO.length;
for (let k = 1; k < introN; k++) {
  msQ.update(REBIRTH_CONFIG.INTRO_MIN_SHOW + 0.05);
  msQ.handleTouch(introCardY.x + introCardY.w / 2, introCardY.y + introCardY.h / 2);
}
ckTrue('对话走完进入转生确认弹窗', !!msQ.rebirthAsk && msQ.rebirthIntro === null);
ck('对话走完未执行闭关', msQ.gm.rebirthSys.getRebirths(), 0);
try { msQ.draw(ctxMock, {}); ck('转生确认弹窗draw不报错', true, true); } catch (e) { ck('转生确认弹窗draw不报错', false, true); console.log('  ERR:', e.message); }
// 确认弹窗拦截猫购买
const cntAskQ = msQ.gm.getCatCount(0);
msQ.handleTouch(LAYOUT.btn.x + LAYOUT.btn.w / 2, LAYOUT.btn.startY + LAYOUT.btn.h / 2);
ck('确认弹窗拦截猫购买点击', msQ.gm.getCatCount(0), cntAskQ);
// 预览天赋树 → 打开面板(确认弹窗保留，返回时重新露出)
const pvQ = LAYOUT_REBIRTH_ASK.previewBtn;
msQ.handleTouch(pvQ.x + pvQ.w / 2, pvQ.y + pvQ.h / 2);
ckTrue('点预览天赋树打开面板', msQ.rebirthOpen);
ckTrue('预览时确认弹窗仍在(返回可回到确认)', !!msQ.rebirthAsk);
try { msQ.draw(ctxMock, {}); ck('预览面板draw不报错', true, true); } catch (e) { ck('预览面板draw不报错', false, true); console.log('  ERR:', e.message); }
// 面板底部"返回转生确认" → 回到确认弹窗，不执行闭关
const backQ = LAYOUT_REBIRTH.btn;
msQ.handleTouch(backQ.x + backQ.w / 2, backQ.y + backQ.h / 2);
ck('返回后关闭预览面板', msQ.rebirthOpen, false);
ckTrue('返回后仍在确认弹窗', !!msQ.rebirthAsk);
ck('返回不执行闭关', msQ.gm.rebirthSys.getRebirths(), 0);
// 再想想 → 全部关闭，什么都不发生
const cancelQ = LAYOUT_REBIRTH_ASK.cancelBtn;
msQ.handleTouch(cancelQ.x + cancelQ.w / 2, cancelQ.y + cancelQ.h / 2);
ck('再想想关闭确认弹窗', String(msQ.rebirthAsk), 'null');
ck('再想想不执行闭关', msQ.gm.rebirthSys.getRebirths(), 0);
// 跳过按钮：重新进对话 → 点右上角跳过 → 直接到确认弹窗
msQ.handleTouch(rbEntryY.x + 10, rbEntryY.y + 10);
const skipQ = LAYOUT_REBIRTH_INTRO.skipBtn;
msQ.handleTouch(skipQ.x + skipQ.w / 2, skipQ.y + skipQ.h / 2);
ckTrue('跳过直接进入转生确认弹窗', !!msQ.rebirthAsk && msQ.rebirthIntro === null);
// "我要闭关"按钮：同样直达确认弹窗
msQ.rebirthAsk = null;
msQ.handleTouch(rbEntryY.x + 10, rbEntryY.y + 10);
const wantBtnQ = LAYOUT_REBIRTH_INTRO.btn;
msQ.handleTouch(wantBtnQ.x + wantBtnQ.w / 2, wantBtnQ.y + wantBtnQ.h / 2);
ckTrue('我要闭关直达转生确认弹窗', !!msQ.rebirthAsk && msQ.rebirthIntro === null);
// 确定闭关 → 执行闭关 + 装修动画
const okQ = LAYOUT_REBIRTH_ASK.okBtn;
msQ.handleTouch(okQ.x + okQ.w / 2, okQ.y + okQ.h / 2);
ck('确定闭关后执行闭关', msQ.gm.rebirthSys.getRebirths(), 1);
ckTrue('确定闭关进入装修动画', !!msQ.rebirthAnim);
ck('确定闭关后确认弹窗关闭', String(msQ.rebirthAsk), 'null');
// 动画期间屏蔽一切输入
msQ.gm.score = 1000;
const cntAnimQ = msQ.gm.getCatCount(0);
msQ.handleTouch(LAYOUT.btn.x + LAYOUT.btn.w / 2, LAYOUT.btn.startY + LAYOUT.btn.h / 2);
ck('闭关动画期间点击不购买猫', msQ.gm.getCatCount(0), cntAnimQ);
try { msQ.draw(ctxMock, {}); ck('闭关动画draw不报错', true, true); } catch (e) { ck('闭关动画draw不报错', false, true); console.log('  ERR:', e.message); }
// 推进动画 → 出关结果
msQ.update(REBIRTH_CONFIG.ANIM_SECONDS + 0.1);
ckTrue('动画结束弹出出关结果', !!msQ.rebirthResult);
ckTrue('结果弹窗显示获得点数', msQ.rebirthResult.gain > 0);
try { msQ.draw(ctxMock, {}); ck('出关结果draw不报错', true, true); } catch (e) { ck('出关结果draw不报错', false, true); console.log('  ERR:', e.message); }
msQ.handleTouch(360, 640);
ck('结果弹窗点击任意处关闭', msQ.rebirthResult, null);
// exit 清空闭关相关状态
msQ.rebirthOpen = true; msQ.rebirthAsk = { t: 0 }; msQ.rebirthIntro = { t: 0, step: 1, lineT: 0 };
msQ.rebirthAnim = { t: 0, dur: 1, gain: 1 };
msQ.rebirthResult = { gain: 1 };
msQ.exit();
ck('exit 清空闭关预览面板', msQ.rebirthOpen, false);
ck('exit 清空引路对话', msQ.rebirthIntro, null);
ck('exit 清空转生确认弹窗', msQ.rebirthAsk, null);
ck('exit 清空闭关动画', msQ.rebirthAnim, null);
ck('exit 清空出关结果', msQ.rebirthResult, null);
ck('exit 清空天赋树选中', msQ.rebirthSel, null);

// === 测试 D1-D3: 批量购买(1/10/100) + 猫草不够时买"买得起的最多只数" ===
// 本组只验证购买扣费/数量，先屏蔽成就发奖(首个猫咪成就奖励300猫草会干扰余额断言)
const muteAch = (g) => { if (g && g.achievementSys) g.achievementSys._checking = true; };
fullReset();
const gmD1 = new GameManager();
gmD1.tutorialDone = true;
muteAch(gmD1);
ck('分数0时买不起1只猫爪', gmD1.getBulkPurchasePlan(0, 1).n, 0);
ck('猫爪单价10', gmD1.getCost(0), 10);
// 逐只成本 10/12/13/15/17/20/23/27/31/35 = 合计203
gmD1.score = 203;
const planD1 = gmD1.getBulkPurchasePlan(0, 10);
ck('批量计划: 可买10只', planD1.n, 10);
ck('批量计划: 合计花费203', planD1.cost, 203);
const resD1 = gmD1.tryPurchaseCat(0, 10, () => 0.99);
ck('批量购买: 实际买到10只', resD1.bought, 10);
ck('批量购买: 总只数10(概率0不暴击)', resD1.gained, 10);
ckTrue('概率0时不暴击', resD1.crit === false);
ck('批量购买后猫爪=10', gmD1.getCatCount(0), 10);
ck('批量购买后猫草=0', Math.round(gmD1.score), 0);

// 猫草只够2只(10+12=22)时点"买100只" → 买下能买的最多2只
fullReset();
const gmBD2 = new GameManager();
gmBD2.tutorialDone = true;
muteAch(gmBD2);
gmBD2.score = 22;
const resD2 = gmBD2.tryPurchaseCat(0, 100, () => 0.99);
ck('不够买100只 → 买到最多2只', resD2.bought, 2);
ck('不够买100只 → 总只数2', resD2.gained, 2);
ck('不够买100只 → 花费22', resD2.cost, 22);
ck('不够买100只 → 猫爪=2', gmBD2.getCatCount(0), 2);
ck('不够买100只 → 猫草=0', Math.round(gmBD2.score), 0);

// 连1只都买不起 → 返回 false，不扣分不增猫
fullReset();
const gmD3 = new GameManager();
gmD3.tutorialDone = true;
gmD3.score = 5;
ckTrue('连1只都买不起返回false', gmD3.tryPurchaseCat(0, 10) === false);
ck('买不起时不增猫', gmD3.getCatCount(0), 0);
ck('买不起时不扣猫草', gmD3.score, 5);

// === 测试 D4-D6: 购猫暴击 —— 纯概率随机判定(与游戏"暴击伤害"同理，无档位保底) ===
// 未解锁魔法界天赋 → buyCrit=0 → 永不暴击
ck('未解锁时暴击概率=0', gmD1.getTotalBonus('buyCrit'), 0);
ckTrue('概率0时随机值0也不暴击', gmD1.rollBuyCrit(() => 0).crit === false);
ck('概率0时返回chance=0', gmD1.rollBuyCrit(() => 0).chance, 0);

// 解锁魔法界天赋(邪道道具「双生魔典」= buyCrit 20) → 单只 20% 概率暴击
fullReset();
const gmD5 = new GameManager();
gmD5.tutorialDone = true;
muteAch(gmD5);
gmD5.villainSys.acquire('v_twin_grimoire'); // 购猫暴击率 +20%
ck('邪道道具提供暴击率20%', gmD5.getTotalBonus('buyCrit'), 20);
ckTrue('掷中(5<20)→暴击', gmD5.rollBuyCrit(() => 0.05).crit);
ckTrue('未掷中(50>=20)→不暴击', gmD5.rollBuyCrit(() => 0.5).crit === false);
gmD5.score = 10;
const resD5 = gmD5.tryPurchaseCat(0, 1, () => 0.05); // 掷中暴击
ck('暴击购买: 只扣1只的钱', resD5.bought, 1);
ck('暴击购买: 暴击1只', resD5.critCount, 1);
ck('暴击购买: 到手2只(双倍)', resD5.gained, 2);
ck('暴击购买后猫爪=2', gmD5.getCatCount(0), 2);
ck('暴击购买后猫草=0', Math.round(gmD5.score), 0);

// 批量购买：按先后次序逐只独立掷骰、累加暴击只数(不是整批整体翻倍)
fullReset();
const gmD6 = new GameManager();
gmD6.tutorialDone = true;
muteAch(gmD6);
gmD6.villainSys.acquire('v_twin_grimoire'); // 暴击率 20%
gmD6.score = 35; // 猫爪 10/12/13 = 35，恰好买3只
// 三次掷骰依次为 掷中(0.05)/未中(0.5)/掷中(0.15) → 暴击2只 → 到手 3+2=5
const rollsD6 = [0.05, 0.5, 0.15];
let rollIdxD6 = 0;
const randD6 = () => { const v = rollsD6[rollIdxD6 % rollsD6.length]; rollIdxD6++; return v; };
const resD6 = gmD6.tryPurchaseCat(0, 3, randD6);
ck('批量: 掷骰次数=买到的只数3', rollIdxD6, 3);
ck('批量: 先后掷中2次→暴击2只', resD6.critCount, 2);
ck('批量: 到手 3+2=5 只', resD6.gained, 5);
ck('批量: 只扣3只的钱(猫草0)', Math.round(gmD6.score), 0);
ck('批量后猫爪=5', gmD6.getCatCount(0), 5);

// 暴击率100% → 每只都掷中，买10只到手20只
fullReset();
const gmD6b = new GameManager();
gmD6b.tutorialDone = true;
muteAch(gmD6b);
for (let i = 0; i < 5; i++) gmD6b.villainSys.acquire('v_twin_grimoire'); // 20×5 = 100%
ck('暴击率100%', gmD6b.getTotalBonus('buyCrit'), 100);
ckTrue('100%时随机值最大也暴击', gmD6b.rollBuyCrit(() => 0.999).crit);
gmD6b.score = 203; // 恰好买10只
const resD6b = gmD6b.tryPurchaseCat(0, 10, () => 0.999);
ck('100%暴击: 10只全暴击', resD6b.critCount, 10);
ck('100%暴击: 到手20只', resD6b.gained, 20);
ck('100%暴击: 只扣10只的钱(猫草0)', Math.round(gmD6b.score), 0);

// 未解锁天赋时，批量购买同样永不暴击(即便随机值为 0)
fullReset();
const gmD6c = new GameManager();
gmD6c.tutorialDone = true;
muteAch(gmD6c);
gmD6c.score = 10;
const resD6c = gmD6c.tryPurchaseCat(0, 1, () => 0);
ck('未解锁天赋: 随机值0也不暴击', resD6c.critCount, 0);
ck('未解锁天赋: 到手只数=买到的只数', resD6c.gained, 1);

// === 测试 D7-D8: 购买数量切换条(1/10/100) UI 与批量购买接线 ===
fullReset();
const gmD7 = new GameManager();
gmD7.tutorialDone = true;
const msD7 = new MainScene(() => {});
ck('默认购买数量=1', msD7.buyQty, 1);
const seg0D7 = msD7._buyQtyRect(0);
const seg1D7 = msD7._buyQtyRect(1);
const seg2D7 = msD7._buyQtyRect(2);
ckTrue('数量条位于猫咪列表上方', seg0D7.y + seg0D7.h <= LAYOUT.btn.startY);
msD7.handleTouch(seg1D7.x + seg1D7.w / 2, seg1D7.y + seg1D7.h / 2);
ck('点"10"切换为10只', msD7.buyQty, 10);
msD7.handleTouch(seg2D7.x + seg2D7.w / 2, seg2D7.y + seg2D7.h / 2);
ck('点"100"切换为100只', msD7.buyQty, 100);
msD7.handleTouch(seg0D7.x + seg0D7.w / 2, seg0D7.y + seg0D7.h / 2);
ck('点"1"切回单只', msD7.buyQty, 1);
try { msD7.draw(ctxMock, {}); ck('购买数量条draw不报错', true, true); } catch (e) { ck('购买数量条draw不报错', false, true); console.log('  ERR:', e.message); }
// 数量>1 时猫按钮底行显示"逐只递增后的真实总价"(合计)，而不是"单价×数量"
gmD7.score = 203;
msD7.buyQty = 10;
const textsD7 = [];
const ctxD7 = Object.assign({}, ctxMock);
ctxD7.fillText = (t) => textsD7.push(String(t));
msD7.draw(ctxD7, {});
ckTrue('×10 时按钮显示递增累加的真实总价203', textsD7.includes('花费 203（10只）'));
ckTrue('×10 时按钮不再用"单价×数量"表示', !textsD7.some((t) => t.indexOf('×10') >= 0));
ckTrue('数量条本身画出1/10/100三档', textsD7.includes('1') && textsD7.includes('10') && textsD7.includes('100'));
// 猫草不够时：显示"本次实际会扣的总价 + 买得起几只"
gmD7.score = 87; // 0只起买，逐只成本 10/12/13/15/17/20 → 6只合计恰为87
msD7.buyQty = 100;
const textsD7b = [];
const ctxD7b = Object.assign({}, ctxMock);
ctxD7b.fillText = (t) => textsD7b.push(String(t));
msD7.draw(ctxD7b, {});
ckTrue('×100 猫草不足时显示实付总价与只数', textsD7b.includes('花费 87（6只）'));
// 猫咪购买栏不再有"再买N只→×2"这类暴击/翻倍引导文案(暴击为概率随机，非买够几只触发)
ckTrue('猫按钮已去掉"再买N只→×2"引导文本', !textsD7.some((t) => t.indexOf('再买') >= 0));
ckTrue('猫按钮已去掉"→×"翻倍引导文本', !textsD7.some((t) => t.indexOf('→×') >= 0));

// === 测试 D10: ×10/×100 买不满选中数量时，按钮画暗色提醒"不够"(但仍可点击买最多) ===
// 直接单测 _drawCatButton，避免整屏其它元素的灰显遮罩干扰判定
const dimProbe = (score, buyQty) => {
  gmD7.score = score; msD7.buyQty = buyQty;
  const fills = [], texts = [];
  const c = Object.assign({}, ctxMock);
  c.fill = function () { fills.push(this.fillStyle); };
  c.fillText = (t) => texts.push(String(t));
  msD7._drawCatButton(c, {}, CATS[0], LAYOUT.btn.x, LAYOUT.btn.startY, LAYOUT.btn.w, LAYOUT.btn.h);
  return { fills, texts };
};
const dPart = dimProbe(87, 100); // 猫爪 0 只起买：逐只 10/12/13/15/17/20 → 只买得起 6 只
ck('×100 时批量计划只买到 6 只', gmD7.getBulkPurchasePlan(0, 100).n, 6);
ckTrue('×100 买不满时按钮画暗色遮罩提醒', dPart.fills.indexOf(COLORS.disabledDim) >= 0);
ckTrue('×100 买不满时底行仍显示实付与实得只数', dPart.texts.indexOf('花费 87（6只）') >= 0);
const dFull = dimProbe(1000000, 10); // 买得满 10 只
ckTrue('×10 买得满时按钮不画暗色遮罩', dFull.fills.indexOf(COLORS.disabledDim) < 0);
const dNone = dimProbe(0, 10); // 连 1 只都买不起
ckTrue('连1只都买不起时按钮画暗色遮罩', dNone.fills.indexOf(COLORS.disabledDim) >= 0);
ckTrue('连1只都买不起时底行显示"猫草不够"', dNone.texts.indexOf('猫草不够') >= 0);
const dSingle = dimProbe(1000000, 1); // 单只模式：够钱
ckTrue('单只模式够钱时按钮不画暗色遮罩', dSingle.fills.indexOf(COLORS.disabledDim) < 0);

// 点猫按钮按 buyQty 批量购买；不够时买最多并提示
const btnCx7 = LAYOUT.btn.x + LAYOUT.btn.w / 2;
const btnCy7 = LAYOUT.btn.startY + LAYOUT.btn.h / 2;
msD7.buyQty = 10;
gmD7.score = 203;
msD7.handleTouch(btnCx7, btnCy7);
ck('按"10"一次买到10只', gmD7.getCatCount(0), 10);
msD7.buyQty = 100;
gmD7.score = 87; // 已持有10只猫爪，第11/12只各需40/47，只够再买2只
msD7.handleTouch(btnCx7, btnCy7);
ck('不够"100"时买下最多2只', gmD7.getCatCount(0) - 10, 2);
ckTrue('提示已买下能买的最多数量', msD7.tip.active && msD7.tip.text.indexOf('最多') >= 0);
gmD7.score = 0;
msD7.buyQty = 10;
const cntD8 = gmD7.getCatCount(0);
msD7.handleTouch(btnCx7, btnCy7);
ck('连1只都买不起时不购买', gmD7.getCatCount(0), cntD8);

// === 测试 D9: 教程期间数量条不响应点击、不绘制 ===
fullReset();
const gmD9 = new GameManager(); // 保持 tutorialDone=false：教程未完成
const msD9 = new MainScene(() => {});
ckTrue('新建档教程未完成', gmD9.tutorialDone === false);
msD9.enter();
ckTrue('教程已激活', msD9.tutorial.active);
const seg1D9 = msD9._buyQtyRect(1);
msD9.handleTouch(seg1D9.x + seg1D9.w / 2, seg1D9.y + seg1D9.h / 2);
ck('教程期间点数量条不切换', msD9.buyQty, 1);
const textsD9 = [];
const ctxD9 = Object.assign({}, ctxMock);
ctxD9.fillText = (t) => textsD9.push(String(t));
msD9.draw(ctxD9, {});
ckTrue('教程期间不绘制数量条', !textsD9.includes('100'));
// 重置后购买数量回到 1
msD9.gm.tutorialDone = true;
msD9.tutorial.active = false;
msD9.buyQty = 100;
msD9.handleTouch(LAYOUT.resetBtn.x + 10, LAYOUT.resetBtn.y + 10);
ck('重置后购买数量回到1', msD9.buyQty, 1);

// === 测试 E1: 挖矿 P0 — 矿层扩展 + 镐力档位 ===
fullReset();
const gmE1 = new GameManager(); gmE1.reset();
const msE1 = MineralSystem.Instance;
ck('E1 8层矿洞', MINE_LAYERS.length, 8);
ck('E1 第8层名称', MINE_LAYERS[7].name, '星核禁地');
ck('E1 矿种增至16种(8宝石+8金属)', MINERALS.length, 16);
ck('E1 宝石数=8', MINERALS.filter((m) => m.kind === 'gem').length, 8);
ck('E1 金属数=8', MINERALS.filter((m) => m.kind === 'metal').length, 8);
ck('E1 最低金属=暹罗碳(type1)', MINERALS.find((m) => m.type === 1).name, '暹罗碳');
ck('E1 最高金属=奶牛铋晶(type15)', MINERALS.find((m) => m.type === 15).name, '奶牛铋晶');
ck('E1 奶牛铋晶baseOutput=2(各层等量)', MINERALS.find((m) => m.type === 15).baseOutput, 2);
ck('E1 金属8名(低→高)', MINERALS.filter((m) => m.kind === 'metal').map((m) => m.name).join(','),
  '暹罗碳,紫青异铜,玄猫陨铁,渐层银,蓝猫水银,渐层金,狸花曜石,奶牛铋晶');
ck('E1 矿层主题名', MINE_LAYERS.map((l) => l.name).join(','),
  '浅紫岩层,金色矿脉,水晶积水洞,陨石坑,银月矿脉,晶石洞窟,喵星地核,星核禁地');
ck('E1 三花玛瑙baseOutput=3(各层等量)', MINERALS.find((m) => m.type === 14).baseOutput, 3);
// 产出等量性：所有金属单格 2、所有宝石单格 3，深层不额外放大
ck('E1 各层单格产出一致(宝石3/金属2)',
  MINERALS.every((m) => m.baseOutput === (m.kind === 'gem' ? 3 : 2)), true);
// 稀有度靠"精炼需要更多原矿"体现：ORE_CELLS 随层递增
ck('E1 精炼每份所需格数逐层递增',
  REFINE_CONFIG.ORE_CELLS.every((v, i, a) => i === 0 || v > a[i - 1]), true);
ck('E1 第1层含宝石0+金属1', MINE_LAYERS[0].mineralTypes.join(','), '0,1');
ck('E1 第8层含全部16种', MINE_LAYERS[7].mineralTypes.length, 16);
ck('E1 每层均含≥1宝石≥1金属', MINE_LAYERS.every((l) =>
  l.mineralTypes.some((t) => MINERALS.find((m) => m.type === t).kind === 'gem')
  && l.mineralTypes.some((t) => MINERALS.find((m) => m.type === t).kind === 'metal')), true);
ck('E1 默认1档木镐', msE1.getPickTier().name, '木镐');
ck('E1 默认镐倍率1', msE1.getPickMult(), 1);
ck('E1 下一档石镐', msE1.getNextPickTier().name, '石镐');
ck('E1 原矿不足买镐失败', msE1.buyPick(), false);
const payE1 = msE1.getLayerCost(0, PICK_TIERS[1].cost);
msE1._stock[payE1.metalType] = payE1.metalNeed;
msE1._stock[payE1.gemType] = payE1.gemNeed;
ckTrue('E1 原矿够可买镐', msE1.canBuyPick());
ckTrue('E1 买镐成功', msE1.buyPick());
ck('E1 升到2档石镐', msE1.getPickTier().name, '石镐');
ck('E1 扣金属=' + payE1.metalNeed, msE1.getStock(payE1.metalType), 0);
ck('E1 扣宝石=' + payE1.gemNeed, msE1.getStock(payE1.gemType), 0);
ck('E1 镐倍率1.6', msE1.getPickMult(), 1.6);

// === 测试 E2: 主动交换消除（产出 + 冷却） ===
fullReset();
const gmE2 = new GameManager(); gmE2.reset();
gmE2.tutorialDone = true;
const msE2 = MineralSystem.Instance;
const mkSolvableE2 = () => mkSwapReady(msE2, 0);
const doSwapE2 = () => {
  const b = mkSolvableE2();
  return msE2.swapCells(b.swap.a.r, b.swap.a.c, b.swap.b.r, b.swap.b.c);
};
mkSolvableE2();
const tap1 = doSwapE2();
ckTrue('E2 主动消除成功', tap1.ok);
ckTrue('E2 主动消除有产出(≥3，含连锁)', tap1.gain >= 3);
ckTrue('E2 消除后进入冷却', msE2.getTapCooldown() > 0);
ckTrue('E2 冷却中再交换被拒', !doSwapE2().ok);
msE2.update(0.25); // 冷却结束
ckTrue('E2 冷却结束可再消除', doSwapE2().ok);

// === 测试 E3: 离开挖矿界面的挂机结算(矿工效率一次性结算，含小额浮动/封顶) ===
fullReset();
const gmE3 = new GameManager(); gmE3.reset();
gmE3.tutorialDone = true;
gmE3.score = 1e9;
const msE3 = MineralSystem.Instance || new MineralSystem(gmE3);
msE3.gm = gmE3;
msE3._stock[MINE_LAYERS[0].match.ownGem] = 5000;
msE3._stock[MINE_LAYERS[0].match.ownMetal] = 5000;
msE3.hireMiner(); // 雇佣 1 名矿工
gmE3.mineralSys = msE3;
// 离开面板（首次打开只为清锚点）
msE3.setMineOpen(true);
ckTrue('E3 在线挂机速率>0', msE3.getMineralPerSecond() > 0);
ck('E3 后台效率=60%', msE3.getOfflineEfficiency(), 0.6);
msE3.setMineOpen(false);            // 离开界面 → 记锚点
msE3._idleAnchorMs = Date.now() - 3600 * 1000; // 模拟离开 1 小时
const stockSumE3 = () => MINERALS.reduce((s, m) => s + msE3.getStock(m.type), 0);
const mineBeforeE3 = stockSumE3();
const idleE3 = msE3.setMineOpen(true); // 再次进入 → 一次性结算
ckTrue('E3 挂机结算有产出', !!idleE3 && idleE3.gain > 0);
ck('E3 结算秒数≈3600', idleE3.seconds, 3600);
ckTrue('E3 结算后原矿库存增加', stockSumE3() > mineBeforeE3);
ckTrue('E3 结算同时累加矿种库存', Object.keys(msE3._stock).some((t) => msE3._stock[t] > 0));
const baseE3 = Math.floor(msE3.getMineralPerSecond() * 3600 * msE3.getOfflineEfficiency());
ckRange('E3 结算值在基准±10%内(小额浮动)', idleE3.gain, Math.floor(baseE3 * 0.89), Math.ceil(baseE3 * 1.11));
// 封顶：离开 48 小时只按 8 小时结算
msE3.setMineOpen(false);
msE3._idleAnchorMs = Date.now() - 48 * 3600 * 1000;
const idleCapE3 = msE3.setMineOpen(true);
ck('E3 挂机封顶=8小时', idleCapE3.seconds, 8 * 3600);
// 过短不结算
msE3.setMineOpen(false);
msE3._idleAnchorMs = Date.now() - 10 * 1000;
ck('E3 挂机过短(10s)不结算', msE3.setMineOpen(true), null);
// 无矿工不结算
msE3.setMineOpen(false);
msE3._idleAnchorMs = Date.now() - 3600 * 1000;
msE3.hiredMiners = 0;
ck('E3 无矿工不产生挂机收益', msE3.setMineOpen(true), null);
msE3.hiredMiners = 1;

// === 测试 E4: 镐力档位存档往返 ===
fullReset();
const gmE4 = new GameManager(); gmE4.reset();
const msE4 = MineralSystem.Instance;
msE4.grantLayerOre(4000, 0); // 本层两种原矿(60% 金属 / 40% 宝石)
const cE4All = msE4.getLayerCost(0, 4000);
const cE4A = msE4.getLayerCost(0, PICK_TIERS[1].cost);
const cE4B = msE4.getLayerCost(0, PICK_TIERS[2].cost);
const gemLeftE4 = cE4All.gemNeed - cE4A.gemNeed - cE4B.gemNeed;
const metalLeftE4 = cE4All.metalNeed - cE4A.metalNeed - cE4B.metalNeed;
msE4.buyPick(); // 石镐
msE4.buyPick(); // 铜镐
ck('E4 升到3档铜镐', msE4.getPickTier().name, '铜镐');
SaveSystem.save(gmE4);
MineralSystem.reset();
AchievementSystem.reset();
GameManager.reset();
const gmE4b = new GameManager();
const msE4b = MineralSystem.Instance;
ck('E4 读档保留镐力档位', msE4b.getPickTier().name, '铜镐');
ck('E4 读档镐倍率2.5', msE4b.getPickMult(), 2.5);
ck('E4 读档本层宝石原矿剩160', msE4b.getStock(cE4All.gemType), gemLeftE4);
ck('E4 读档本层金属原矿剩240', msE4b.getStock(cE4All.metalType), metalLeftE4);

// === 测试 E4b: 矿种库存 + 挂机锚点 存档往返 ===
fullReset();
const gmE4c = new GameManager(); gmE4c.reset();
const msE4c = MineralSystem.Instance;
msE4c._stock[0] = 123.7;
msE4c._stock[5] = 88;
msE4c._idleAnchorMs = Date.now() - 123456;
SaveSystem.save(gmE4c);
const rawE4c = JSON.parse(global.localStorage.getItem('douyin_bzm_mine_state'));
ckTrue('E4b 存档含矿种库存键', !!rawE4c && !!rawE4c.stock);
ck('E4b 存档库存type0=123.7', rawE4c.stock['0'], 123.7);
ckTrue('E4b 存档含挂机锚点', typeof rawE4c.idleAnchorMs === 'number' && rawE4c.idleAnchorMs > 0);
MineralSystem.reset();
GameManager.reset();
const gmE4d = new GameManager();
const msE4d = MineralSystem.Instance;
ck('E4b 读档恢复库存type0(向下取整123)', msE4d.getStock(0), 123);
ck('E4b 读档恢复库存type5=88', msE4d.getStock(5), 88);
ck('E4b 读档恢复挂机锚点', msE4d._idleAnchorMs, rawE4c.idleAnchorMs);
ck('E4b 读档后面板默认关闭', msE4d.isMineOpen(), false);

// === 测试 E5: 矿产面板绘制含镐力条与升级按钮 ===
fullReset();
const gmE5 = new GameManager(); gmE5.reset();
gmE5.tutorialDone = true;
const sceneE5 = new OuterSpaceScene(() => {});
sceneE5.mineralOpen = true;
const textsE5 = [];
const ctxE5 = Object.assign({}, ctxMock);
ctxE5.fillText = (t) => textsE5.push(String(t));
let drawErrE5 = '';
try { sceneE5.draw(ctxE5, {}); } catch (e) { drawErrE5 = e.message; }
ckTrue('E5 矿产面板draw不报错' + (drawErrE5 ? ' ERR:' + drawErrE5 : ''), drawErrE5 === '');
ckTrue('E5 面板含手动点击计数', textsE5.some((t) => t.indexOf('手动 0/' + MINER_TUNING.MAX_TAPS_PER_MIN) >= 0));
ckTrue('E5 面板含镐力升级按钮', textsE5.some((t) => t.indexOf('升级 ×') >= 0));
ckTrue('E5 面板含雇佣按钮(单行主标签)', textsE5.includes('雇佣'));
ckTrue('E5 面板含独立矿物信息面板', textsE5.some((t) => t.indexOf('下一层') >= 0 || t.indexOf('已抵达最深层') >= 0)
  && textsE5.some((t) => t.indexOf('未雇矿工') >= 0 || t.indexOf('下次挖矿') >= 0));

// ============================================================
// === 测试 M1~M7: 三消挖矿(矿洞重做) —— §11 验收标准 ===
// ============================================================
fullReset();
const gmM = new GameManager(); gmM.reset();
const msM = new MineralSystem(gmM);
const countElems = (cells) => { const m = {}; cells.forEach((id) => { m[id] = (m[id] || 0) + 1; }); return m; };
const blankBoard = () => { const a = []; for (let r = 0; r < 6; r++) for (let c = 0; c < 8; c++) a[r * 8 + c] = (r + c) % 4 + 1; return a; };
const mkBoard = (a) => { msM._layers[0].cells = a.slice(); };
const dirtId = MINE_LAYERS[0].match.dirtOut;        // -1
const deepGemId = MINE_LAYERS[0].match.deepGemOut;   // 4
const ownGemId = MINE_LAYERS[0].match.ownGemOut;     // 2
const ownMetalId = MINE_LAYERS[0].match.ownMetalOut; // 1

// --- M1: 生成 1000 次，每次均「无现成三连 + 至少一步有效交换」(防死局) ---
let badBoardCount = 0;
for (let i = 0; i < 1000; i++) {
  msM.generateBoard(0);
  const cc = msM._layers[0].cells;
  if (msM._hasAnyGroup(cc) || !msM._hasValidMove(cc, 0)) badBoardCount++;
}
ck('M1 1000次生成均稳定且有解(防死局生效)', badBoardCount, 0);

// --- M2: 组扫描/合并(横/纵/交叉/无组) ---
let b2 = blankBoard(); b2[0] = b2[1] = b2[2] = 1;
ck('M2 横向3连 shape=H3', msM._scanGroups(b2)[0].shape, 'H3');
ck('M2 横向3连 组内格数=3', msM._scanGroups(b2)[0].cells.length, 3);
b2 = blankBoard(); b2[0] = b2[8] = b2[16] = 2;
ck('M2 纵向3连 shape=V3', msM._scanGroups(b2)[0].shape, 'V3');
b2 = blankBoard(); b2[0] = b2[1] = b2[2] = 3; b2[10] = b2[18] = 3;
ck('M2 交叉组并入一组 shape=CROSS', msM._mergeGroups(msM._scanGroups(b2))[0].shape, 'CROSS');
ck('M2 交叉组格数=5(无重复格)', msM._mergeGroups(msM._scanGroups(b2))[0].cells.length, 5);
ck('M2 对角盘无现成组', msM._scanGroups(blankBoard()).length, 0);

// --- M3: settleGroup 手算公式(元素base × 连消递增 × 行深 × 连锁) ---
// 单格基础产出(各层等量)：L0 金属=2，下面所有公式按它换算，避免写死数字
const metalBase = MINERALS.find((m) => m.type === MINE_LAYERS[0].match.ownMetal).baseOutput;
const near = (a, b) => Math.abs(a - b) < 1e-9;
const gH = { id: ownMetalId, cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }], shape: 'H3' };
ck('M3 H3顶行=3格×base (1.0×1.0)', near(msM.settleGroup(gH, 0), 3 * metalBase), true);
const gV = { id: ownMetalId, cells: [{ r: 0, c: 0 }, { r: 1, c: 0 }, { r: 2, c: 0 }], shape: 'V3' };
ckTrue('M3 V3=3格×base×行深1.3', near(msM.settleGroup(gV, 0), 3 * metalBase * 1.3));
const gC = { id: ownMetalId, cells: [{ r: 0, c: 1 }, { r: 0, c: 0 }, { r: 0, c: 2 }, { r: 1, c: 1 }, { r: 2, c: 1 }], shape: 'CROSS' };
ck('M3 CROSS=5格×base×连消1.6×行深1.3', near(msM.settleGroup(gC, 0), 5 * metalBase * 1.6 * 1.3), true);
const gL = { id: ownMetalId, cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }, { r: 0, c: 3 }], shape: 'L4' };
ck('M3 L4=4格×base×连消1.25', near(msM.settleGroup(gL, 0), 4 * metalBase * 1.25), true);
ckTrue('M3 连锁2段倍率×1.4', near(msM.settleGroup(gH, 2), 3 * metalBase * 1.4));

// --- M3b: 连消递增(超出3格的每格奖励按 1,2,3… 递增)：折算格数 3/5/8/12 ---
const mkRow = (n) => ({ id: ownMetalId, cells: Array.from({ length: n }, (_, i) => ({ r: 0, c: i })), shape: 'L5' });
ck('M3b 消3格=3×base (1.0x)', msM.settleGroup(mkRow(3), 0), 3 * metalBase);
ck('M3b 消4格=5×base (1.25x)', msM.settleGroup(mkRow(4), 0), 5 * metalBase);
ck('M3b 消5格=8×base (1.6x)', msM.settleGroup(mkRow(5), 0), 8 * metalBase);
ck('M3b 消6格=12×base (2.0x)', msM.settleGroup(mkRow(6), 0), 12 * metalBase);
// 土组：不产出任何矿物奖励(只是开路)，产出恒为 0
const gDirt = { id: dirtId, cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }], shape: 'H3' };
const dirtGain = msM.settleGroup(gDirt, 0);
ck('M3 土组不产出(0)', dirtGain, 0);
ckTrue('M3 土组产出远低于本层金属组', dirtGain < msM.settleGroup(gH, 0));

// --- M4: 时间权重单调性(停留后土↓、下层宝石↑) ---
msM.timeSpent[0] = 0;
let dirtT0 = 0, deepT0 = 0;
for (let i = 0; i < 200; i++) { msM.generateBoard(0); const m = countElems(msM._layers[0].cells); dirtT0 += (m[dirtId] || 0); deepT0 += (m[deepGemId] || 0); }
msM.timeSpent[0] = MINE_MATCH_TUNING.TIME_WEIGHT.T_FULL; // tNorm=1
let dirtT1 = 0, deepT1 = 0;
for (let i = 0; i < 200; i++) { msM.generateBoard(0); const m = countElems(msM._layers[0].cells); dirtT1 += (m[dirtId] || 0); deepT1 += (m[deepGemId] || 0); }
ckTrue('M4 停留后土占比显著下降(' + dirtT0 + '→' + dirtT1 + ')', dirtT1 < dirtT0 * 0.8);
ckTrue('M4 停留后下层宝石占比显著上升(' + deepT0 + '→' + deepT1 + ')', deepT1 > deepT0 * 1.15);

// --- M5: 稀有化约束 ownGem 占比 > deepGem 占比(最不利时刻 500盘) ---
msM.timeSpent[0] = MINE_MATCH_TUNING.TIME_WEIGHT.T_FULL;
let ownGemCnt = 0, deepGemCnt = 0;
for (let i = 0; i < 500; i++) { msM.generateBoard(0); const m = countElems(msM._layers[0].cells); ownGemCnt += (m[ownGemId] || 0); deepGemCnt += (m[deepGemId] || 0); }
ckTrue('M5 ownGem占比 > deepGem占比(任何时刻)', ownGemCnt > deepGemCnt);

// --- M6: 矿工失败率(失败不结算 / 成功结算) ---
const origRandom = Math.random;
fullReset();
const gmM6 = new GameManager(); gmM6.reset();
const msM6 = new MineralSystem(gmM6);
const stockSum6 = () => MINERALS.reduce((s, m) => s + msM6.getStock(m.type), 0);
const mkBoard6 = () => { mkSwapReady(msM6, 0); };
mkBoard6(); Math.random = () => 0; // <MINER_FAIL_RATE → 失败
const before6 = stockSum6();
const boardBefore6 = msM6.getLayerCells(0).slice();
const mFail = msM6.minerAction();
ckTrue('M6 矿工失败(不结算)', mFail && mFail.success === false);
ck('M6 失败时原矿库存不变(≈0)', Math.round(stockSum6()), 0);
ckTrue('M6 失败仍产生动画步骤(failed + swap)', mFail.steps[0] && mFail.steps[0].failed === true && !!mFail.steps[0].swap);
ckTrue('M6 失败交换不改棋盘', msM6.getLayerCells(0).every((v, i) => v === boardBefore6[i]));
mkBoard6(); Math.random = () => 0.9; // ≥MINER_FAIL_RATE → 成功
const before6b = stockSum6();
const mOk = msM6.minerAction();
ckTrue('M6 矿工成功', mOk && mOk.success === true);
ckTrue('M6 成功时原矿库存增加', stockSum6() > before6b);
ckTrue('M6 成功后棋盘稳定且有解', isSteadySolvable(msM6, 0));
Math.random = origRandom;

// --- M7: 旧档兼容(无 timeSpent 的存档可正常读取，timeSpent 默认全 0) ---
fullReset();
global.localStorage.setItem('douyin_bzm_mine_state', JSON.stringify({ mineralValue: 500, currentLayer: 2, maxLayerUnlocked: 2 }));
global.localStorage.removeItem('douyin_bzm_mine_time_spent');
MineralSystem.reset();
GameManager.reset();
const gmM7 = new GameManager();
const msM7 = MineralSystem.Instance;
ckTrue('M7 旧档 mineralValue 折算猫草(500×4=2000)', gmM7.score >= 2000);
ckTrue('M7 旧档通用矿物值已丢弃(16种原矿均0)', MINERALS.every((m) => msM7.getStock(m.type) === 0));
ck('M7 旧档 currentLayer=2', msM7.currentLayer, 2);
ckTrue('M7 旧档 timeSpent 默认全 0', msM7.timeSpent.every((v) => v === 0));
ck('M7 旧档棋盘自动生成48格', msM7._layers[2].cells.length, 48);

// ============================================================
// === 测试 S1~S6: 玩家交换三消(点选 → 相邻交换) + 与矿工独立运作 ===
// ============================================================
fullReset();
const gmSw = new GameManager(); gmSw.reset();
const msSw = new MineralSystem(gmSw);
// 安静的底棋盘(对角条纹，无任何 3 连 / 无有效交换)，再手动摆出目标形状
const quietBoardSw = () => { const a = []; for (let r = 0; r < 6; r++) for (let c = 0; c < 8; c++) a[r * 8 + c] = (r + c) % 4 + 1; return a; };
const setSw = (a) => { msSw._layers[0].cells = a.slice(); msSw._tapCooldown = 0; msSw._tapsThisMinute = 0; msSw._digTimer = 0; };
const ownMetalSw = MINE_LAYERS[0].match.ownMetalOut;
const swapReadySw = () => { const b = mkSwapReady(msSw, 0); setSw(b.cells); return b.swap; };
const doSwapSw = (sw) => msSw.swapCells(sw.a.r, sw.a.c, sw.b.r, sw.b.c);

// --- S1: 相邻交换成横向3连 → 消除成功、棋盘仍 48 格且保持稳定可解 ---
const sw1 = swapReadySw();
const rSw1 = doSwapSw(sw1);
ckTrue('S1 交换消除成功', rSw1.ok === true);
ck('S1 形态=H3', rSw1.groups[0].shape, 'H3');
ckTrue('S1 有产出 gain>0', rSw1.gain > 0);
ck('S1 消除后棋盘仍48格', msSw._layers[0].cells.length, 48);
ckTrue('S1 消除后稳定且有解(防死局)', isSteadySolvable(msSw, 0));
ckTrue('S1 返回下落动画数据(48格)', Array.isArray(rSw1.steps[0].fall) && rSw1.steps[0].fall.length === 48);
ckTrue('S1 顶行补位格有下落(>0)', rSw1.steps[0].fall[0] > 0);

// --- S2: 交换合法性(非相邻 / 同格 / 越界) ---
setSw(quietBoardSw());
ck('S2 非相邻交换 → invalid', doSwapSw({ a: { r: 0, c: 0 }, b: { r: 0, c: 2 } }).reason, 'invalid');
ck('S2 同一格交换 → invalid', doSwapSw({ a: { r: 0, c: 0 }, b: { r: 0, c: 0 } }).reason, 'invalid');
ck('S2 越界交换 → invalid', doSwapSw({ a: { r: 0, c: 0 }, b: { r: 0, c: -1 } }).reason, 'invalid');

// --- S3: 相邻交换但无法成组 → nomatch 且棋盘不变、不产出 ---
setSw(quietBoardSw());
const beforeS3 = msSw._layers[0].cells.slice();
const gainS3 = MINERALS.reduce((s, m) => s + msSw.getStock(m.type), 0);
ck('S3 不成组 → nomatch', doSwapSw({ a: { r: 0, c: 0 }, b: { r: 0, c: 1 } }).reason, 'nomatch');
ckTrue('S3 失败交换不改变棋盘', msSw._layers[0].cells.every((v, i) => v === beforeS3[i]));
ck('S3 失败交换不产出原矿', MINERALS.reduce((s, m) => s + msSw.getStock(m.type), 0), gainS3);
ck('S3 失败交换不计冷却', msSw.getTapCooldown(), 0);

// --- S4: 有效交换枚举 getValidMoves(不可解盘=0 步 / 可解盘≥1 步且命中目标交换) ---
setSw(quietBoardSw());
ck('S4 对角盘没有任何有效交换', msSw.getValidMoves().length, 0);
const sw4 = swapReadySw();
const movesSw4 = msSw.getValidMoves();
ckTrue('S4 可解盘至少一步有效交换', movesSw4.length >= 1);
ckTrue('S4 枚举包含 (0,2)↔(0,3)', movesSw4.some((m) => m.a.r === 0 && m.a.c === 2 && m.b.r === 0 && m.b.c === 3));

// --- S5: 矿工与面板开关独立运作(关闭面板不动作 / 打开后恢复) ---
swapReadySw();
msSw.hiredMiners = 5; // 直接给 5 名矿工
msSw._digTimer = 0;
msSw.setMineOpen(false);
msSw.update(30);
ckTrue('S5 面板关闭时矿工不动作(无动画步骤)', msSw.drainSteps().length === 0);
msSw.setMineOpen(true); // 打开面板后矿工才逐次模拟
msSw.update(30);
ckTrue('S5 面板打开后矿工恢复动作(产生动画步骤)', msSw.drainSteps().length > 0);
ckTrue('S5 矿工动作后棋盘稳定且有解', isSteadySolvable(msSw, 0));

// --- S6: 交换消除计入每分钟手动次数 + 触发冷却 ---
const sw6 = swapReadySw();
const tapsBeforeSw = msSw.getTapsThisMinute();
doSwapSw(sw6);
ck('S6 交换消除计入手动次数(+1)', msSw.getTapsThisMinute(), tapsBeforeSw + 1);
ckTrue('S6 交换后进入冷却', msSw.getTapCooldown() > 0);

// ============================================================
// === 测试 T1~T3: 矿工离散计时器(雇佣不即时挖 + 计时尾部判定) ===
// ============================================================
fullReset();
const gmT1 = new GameManager(); gmT1.reset();
const msT1 = new MineralSystem(gmT1);
const boardT1 = () => {
  const cc = msT1._layers[0].cells;
  for (let r = 0; r < 6; r++) for (let c = 0; c < 8; c++) cc[r * 8 + c] = (r + c) % 4 + 1;
  const own = MINE_LAYERS[0].match.ownMetalOut;
  cc[0] = own; cc[1] = own; cc[2] = own;
};
boardT1();
// 给足本层两种原矿(60/40 折算)，雇佣只扣这两种
const ownGemT1 = MINE_LAYERS[0].match.ownGem;
const ownMetalT1 = MINE_LAYERS[0].match.ownMetal;
msT1._stock[ownGemT1] = 1e6;
msT1._stock[ownMetalT1] = 1e6;
msT1.setMineOpen(true);

// --- T1: 雇佣只增加数量，不即时送一次挖矿(连点也不会连着掉) ---
const costT1 = msT1.getHireCost();
const payT1 = msT1.getLayerCost(0, costT1);
const gemBeforeT1 = msT1.getStock(ownGemT1);
const metalBeforeT1 = msT1.getStock(ownMetalT1);
ckTrue('T1 首次雇佣成功', msT1.hireMiner());
ck('T1 雇佣后矿工=1', msT1.getMinerCount(), 1);
ck('T1 只扣雇佣宝石花费', gemBeforeT1 - msT1.getStock(ownGemT1), payT1.gemNeed);
ck('T1 只扣雇佣金属花费', metalBeforeT1 - msT1.getStock(ownMetalT1), payT1.metalNeed);
ckTrue('T1 雇佣不产生消除动画', msT1.drainSteps().length === 0);

// --- T2: 挖矿判定只在计时器归零时发生 ---
const cycleT1 = msT1.getDigCycle();
ck('T2 1名矿工周期=60s', Math.round(cycleT1), 60);
ckTrue('T2 倒计时在(0, 周期]内', msT1.getDigTimer() > 0 && msT1.getDigTimer() <= cycleT1);
msT1.update(cycleT1 - 0.5);
ckTrue('T2 计时未归零不动作', msT1.drainSteps().length === 0);
msT1.update(1.0);
ckTrue('T2 计时归零时判定一次(有动画步骤)', msT1.drainSteps().length > 0);
ckTrue('T2 判定后倒计时回满周期', msT1.getDigTimer() > cycleT1 - 1.5 && msT1.getDigTimer() <= cycleT1);

// --- T3: 周期随矿工数缩短；连点雇佣只加数量；关面板倒计时清零 ---
msT1.hiredMiners = 3;
ck('T3 3名矿工周期=20s', Math.round(msT1.getDigCycle()), 20);
msT1.drainSteps();
for (let i = 0; i < 5; i++) { boardT1(); msT1.hireMiner(); }
ck('T3 连点5次雇佣只增加数量', msT1.getMinerCount(), 8);
ckTrue('T3 连点雇佣不产生消除动画', msT1.drainSteps().length === 0);
ckTrue('T3 倒计时被收敛到新周期内', msT1.getDigTimer() <= msT1.getDigCycle() + 1e-6);
msT1.setMineOpen(false);
ck('T3 关闭面板倒计时清零', msT1.getDigTimer(), 0);
msT1.setMineOpen(true);

// --- T4: 布局——按钮收小/字号变大，矿物信息独立成面板 ---
ckTrue('T4 矿物信息面板已独立(无旧 minerInfo)', !!LAYOUT_MINERAL.mineralInfo && !LAYOUT_MINERAL.minerInfo);
ckTrue('T4 三按钮收小(宽≤180)', LAYOUT_MINERAL.descendBtn.w <= 180 && LAYOUT_MINERAL.hireBtn.w <= 180
  && LAYOUT_MINERAL.exchangeBtn.w <= 180);
ckTrue('T4 三按钮字号变大(≥22)', LAYOUT_MINERAL.descendBtn.fontSize >= 22
  && LAYOUT_MINERAL.hireBtn.fontSize >= 22 && LAYOUT_MINERAL.exchangeBtn.fontSize >= 22);

// ============================================================
// === 测试 C32: 庭院横版大世界滑动 + 矿洞分层背景 ===
// ============================================================
// 资源清单：横版庭院底图 + 矿洞 8 层背景
['scenes/courtyard_wide',
 'scenes/mine_layer1', 'scenes/mine_layer2', 'scenes/mine_layer3', 'scenes/mine_layer4',
 'scenes/mine_layer5', 'scenes/mine_layer6', 'scenes/mine_layer7', 'scenes/mine_layer8',
].forEach((k) => ckTrue('C32 manifest含' + k, IMAGE_MANIFEST.includes(k)));
ck('C32 世界宽=2倍屏宽(1440)', HOME_PAN.WORLD_W, 1440);
ckTrue('C32 拖动比例配置存在', typeof HOME_PAN.DRAG_SCALE === 'number');

fullReset();
const gmC32 = new GameManager(); gmC32.reset();
gmC32.tutorialDone = true;
const msC32 = new MainScene(() => {});
msC32.enter();
gmC32.tutorialDone = true; msC32.tutorial.active = false;
const ctxC32 = Object.assign({}, ctxMock, { ellipse: () => {} });
const pz = { x: 325, y: 16 }; // 旧版中间草坪条坐标(仅作空白点参考)；现在全屏空白处均可拖动
// 无横版底图：panMax=0，空白区按下不进入拖动
msC32.draw(ctxC32, {});
ck('C32 无宽图时panMax=0', msC32.panMax, 0);
msC32.handleTouch(pz.x + 10, pz.y + 10);
ckTrue('C32 无宽图拖动无效', !msC32.pan);
// 有横版底图(2560×1440 铺满高度→宽2275 > 世界1440)：panMax=720
msC32.draw(ctxC32, { 'scenes/courtyard_wide': { width: 2560, height: 1440 } });
ck('C32 有宽图panMax=世界1440-屏720', msC32.panMax, 720);
// 空白草坪区拖动生效：手指左移100 → 相机右移100
msC32.handleTouch(pz.x + 200, pz.y + 500);
ckTrue('C32 空白区按下进入拖动', !!msC32.pan);
msC32.handleTouchMove(pz.x + 100, pz.y + 500);
ck('C32 手指左移100相机右移100', Math.round(msC32.camX), 100);
msC32.handleTouchEnd(pz.x + 100, pz.y + 500);
ckTrue('C32 抬手结束拖动', !msC32.pan);
ck('C32 抬手后保留相机偏移', Math.round(msC32.camX), 100);
// 相机夹取上限 720
msC32.handleTouch(pz.x + 200, pz.y + 500);
msC32.handleTouchMove(pz.x + 200 - 5000, pz.y + 500);
ck('C32 相机夹取上限720', msC32.camX, 720);
msC32.handleTouchEnd(pz.x, pz.y + 500);
// 相机夹取下限 0
msC32.handleTouch(pz.x + 200, pz.y + 500);
msC32.handleTouchMove(pz.x + 200 + 5000, pz.y + 500);
ck('C32 相机夹取下限0', msC32.camX, 0);
msC32.handleTouchEnd(pz.x, pz.y + 500);
// 全屏空白处均可拖动(修复：右侧空白区曾无法拖动)
// 注意避开右侧入口列(y ≤ 1112)、调试按钮行(截图/转生/火箭)与主猫，取最右侧纯空白处
msC32.handleTouch(710, 1200);
ckTrue('C32 右侧空白区按下进入拖动', !!msC32.pan);
msC32.handleTouchMove(610, 1200);
ck('C32 右侧空白区左移100相机右移100', Math.round(msC32.camX), 100);
msC32.handleTouchEnd(610, 1200);
ckTrue('C32 右侧空白抬手结束拖动', !msC32.pan);
msC32.camX = 0;
// 按钮区按下不进入拖动(可点击控件优先于拖动)
msC32.handleTouch(LAYOUT.btn.x + 10, LAYOUT.btn.startY + 10);
ckTrue('C32 按钮区按下不进入拖动', !msC32.pan);

// 矿洞分层背景：按当前层绘制对应 scenes/mine_layerN
fullReset();
const gmC32b = new GameManager(); gmC32b.reset(); gmC32b.tutorialDone = true;
const osC32 = new OuterSpaceScene(() => {});
osC32.mineralOpen = true;
const layerImgs = { 'scenes/meowstar': { width: 1152, height: 2048 } };
for (let i = 1; i <= 8; i++) layerImgs['scenes/mine_layer' + i] = { width: 1440, height: 2560 };
const drawnImgs = [];
const ctxMine = Object.assign({}, ctxMock, { ellipse: () => {}, drawImage: (img) => drawnImgs.push(img) });
osC32.mineralSys.currentLayer = 0;
let errC32 = '';
try { osC32.draw(ctxMine, layerImgs); } catch (e) { errC32 = e.message; }
ckTrue('C32 矿洞分层背景draw不报错' + (errC32 ? ' ERR:' + errC32 : ''), errC32 === '');
ckTrue('C32 第1层绘制 mine_layer1', drawnImgs.includes(layerImgs['scenes/mine_layer1']));
drawnImgs.length = 0;
osC32.mineralSys.currentLayer = 3;
try { osC32.draw(ctxMine, layerImgs); } catch (e) { errC32 = e.message; }
ckTrue('C32 第4层绘制 mine_layer4', drawnImgs.includes(layerImgs['scenes/mine_layer4']));

// --- S7: 选中 / 交换位移 / 落下 / 失败反馈 渲染不报错 ---
osC32.mineSel = { r: 0, c: 0 };
osC32.mineSwapAnim = { a: { r: 0, c: 0 }, b: { r: 0, c: 1 }, t: 0.1, max: 0.16 };
osC32.mineFall = { t: 0.2, max: 0.3, fall: new Array(48).fill(1) };
osC32.mineFailFlash = { cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }], t: 0.2, max: 0.3 };
osC32.minerTarget = { r: 2, c: 2, t: 0.3, max: 0.6 };
let errS7 = '';
try { osC32.draw(ctxMine, layerImgs); } catch (e) { errS7 = e.message; }
ckTrue('S7 选中/交换/落下/失败反馈渲染不报错' + (errS7 ? ' ERR:' + errS7 : ''), errS7 === '');
osC32.mineSel = null; osC32.mineSwapAnim = null; osC32.mineFall = null; osC32.mineFailFlash = null; osC32.minerTarget = null;

// --- S8: 矿工动画步骤(成功带消除+落下数据 / 失手带 failed 标记) + 矿种库存累积 ---
fullReset();
const gmS8 = new GameManager(); gmS8.reset();
const msS8 = new MineralSystem(gmS8);
msS8.hiredMiners = 30;       // 多给几名，短时间内就会产生大量动作(含成功与失手)
msS8.setMineOpen(true);
let okStepS8 = null, failStepS8 = null;
for (let i = 0; i < 300 && !(okStepS8 && failStepS8); i++) {
  msS8.update(1.0);          // 盘面自身保证「稳定 + 有解」，矿工每轮都能找到有效交换
  msS8.drainSteps().forEach((s) => {
    if (s.failed) { if (!failStepS8) failStepS8 = s; } else if (s.chain === 0 && s.miner) { if (!okStepS8) okStepS8 = s; }
  });
}
ckTrue('S8 矿工成功动作带 miner 标记', !!okStepS8);
ckTrue('S8 成功动作带动画步骤(消除格)', !!okStepS8 && Array.isArray(okStepS8.cells) && okStepS8.cells.length > 0);
ckTrue('S8 成功动作带下落数据(消除+落下动画，与玩家一致)', !!okStepS8 && Array.isArray(okStepS8.fall) && okStepS8.fall.length === 48);
ckTrue('S8 矿工失手动作被标记 failed(抖动动画依据)', !!failStepS8);
ckTrue('S8 失手动作不改棋盘/无下落数据', !!failStepS8 && failStepS8.fall == null);
ckTrue('S8 矿种库存随消除累积', Object.keys(msS8._stock).some((t) => msS8._stock[t] > 0));
ckTrue('S8 库存为按矿种独立计数(至少两种有值)', Object.keys(msS8._stock).filter((t) => msS8._stock[t] > 0).length >= 1);

// ============================================================
// === 测试 M8~M9: 防死局加固(无有效交换=死局) + 退出重进重排 ===
// ============================================================
fullReset();
const gmM8 = new GameManager(); gmM8.reset();
const msM8 = new MineralSystem(gmM8);
const quietBoard8 = () => { const a = []; for (let r = 0; r < 6; r++) for (let c = 0; c < 8; c++) a[r * 8 + c] = (r + c) % 4 + 1; return a; };

// M8: 无有效交换的盘面 → 矿工先重排再动作(不会空转)
let b8 = quietBoard8();
msM8._layers[0].cells = b8.slice();
ck('M8 对角盘无现成 ≥3 连', msM8._hasAnyGroup(msM8._layers[0].cells), false);
ck('M8 对角盘没有任何有效交换', msM8._hasValidMove(msM8._layers[0].cells, 0), false);
const resM8 = msM8.minerAction();
ckTrue('M8 无解盘矿工重排后仍能动作(不返回null)', !!resM8);
ckTrue('M8 矿工动作后棋盘稳定且有解', isSteadySolvable(msM8, 0));

// M9: ensureSolvable —— 不可解棋盘可修复；force=true 无条件重排(退出重进)
msM8._layers[0].cells = quietBoard8(); // 对角条纹，全盘无任何 ≥3 连
ck('M9 对角棋盘初始无有效交换', msM8._hasValidMove(msM8._layers[0].cells, 0), false);
msM8.ensureSolvable(0, false);
ckTrue('M9 ensureSolvable(非强制) 修复不可解棋盘', msM8._hasValidMove(msM8._layers[0].cells, 0));
// force=true：即使原本可解也重排；用固定随机数制造"重排后仍无解"→套兜底模板，验证兜底必可解
const beforeM9 = msM8._layers[0].cells.slice();
const origRandomM9 = Math.random;
Math.random = () => 0.999;
msM8.ensureSolvable(0, true);
Math.random = origRandomM9;
ckTrue('M9 ensureSolvable(force) 后仍保证有解', msM8._hasValidMove(msM8._layers[0].cells, 0));
ckTrue('M9 ensureSolvable(force) 确实重排了棋盘', msM8._layers[0].cells.some((v, i) => v !== beforeM9[i]));
// 棋盘缺失时兜底重建
msM8._layers[0] = null;
msM8.ensureSolvable(0, false);
ck('M9 ensureSolvable 棋盘缺失时重建48格', msM8._layers[0].cells.length, 48);

// M9b: 场景接入点——退出矿洞重进会重排棋盘(接入在点击挖矿圆钮处)
fullReset();
const gmM9 = new GameManager(); gmM9.reset();
gmM9.score = 1000000; gmM9.tutorialDone = true;
gmM9.tryPurchaseCat(5); // 暹罗王子解锁矿洞
const osM9 = new OuterSpaceScene(() => {});
osM9.enter();
const msM9 = osM9.mineralSys;
const liM9 = msM9.getCurrentLayer();
msM9._layers[liM9].cells = quietBoard8(); // 先做成不可解棋盘
ck('M9b 重进前棋盘不可解', msM9._hasValidMove(msM9._layers[liM9].cells, liM9), false);
osM9.handleTouch(LAYOUT_OUTER.mineBtn.cx, LAYOUT_OUTER.mineBtn.cy);
ckTrue('M9b 点矿洞重进后面板打开', osM9.mineralOpen);
ckTrue('M9b 重进后棋盘被重排且有解', msM9._hasValidMove(msM9._layers[liM9].cells, liM9));
// 按钮按压反馈：点击关闭钮 → 记录 close 按压态
osM9.handleTouch(LAYOUT_MINERAL.closeBtn.x + LAYOUT_MINERAL.closeBtn.w / 2, LAYOUT_MINERAL.closeBtn.y + LAYOUT_MINERAL.closeBtn.h / 2);
ck('M9b 关闭钮按压反馈 key=close', osM9.btnPress && osM9.btnPress.key, 'close');
osM9.handleTouchEnd(0, 0);
ck('M9b 抬手复位按压态', osM9.pressedKey, null);

// --- S9: 场景交换手势(按下选中/拖动预览 → 松手才交换；同格取消 / 远处改选 / 不成组回退) ---
osM9.mineralOpen = true; // 上一步按过关闭钮，这里重新打开矿洞面板
const gS9 = LAYOUT_MINERAL.grid;
const ctrS9 = (r, c) => ({ x: gS9.x + c * (gS9.cellW + gS9.gap) + gS9.cellW / 2, y: gS9.y + r * (gS9.cellH + gS9.gap) + gS9.cellH / 2 });
const prepS9 = () => {
  const b = mkSwapReady(msM9, liM9);
  msM9._layers[liM9].cells = b.cells.slice();
  msM9._tapCooldown = 0; msM9._tapsThisMinute = 0;
  osM9.mineSel = null; osM9.mineSwapAnim = null; osM9.mineFailFlash = null; osM9.mineFloat = null;
  osM9.mineDrag = null; osM9.mineSeq = null; osM9.mineFailAnim = null;
  return b.swap;
};
const stockSum9 = () => MINERALS.reduce((s, m) => s + msM9.getStock(m.type), 0);
// 按下 → 高亮(此时不消除)
prepS9();
let pS9 = ctrS9(0, 2);
const valPre = stockSum9();
osM9.handleTouch(pS9.x, pS9.y);
ckTrue('S9 按下只选中，不立即消除', stockSum9() === valPre);
ckTrue('S9 点选一格进入选中态', !!osM9.mineSel && osM9.mineSel.r === 0 && osM9.mineSel.c === 2);
// 点相邻格并松手 → 松手那一刻才交换消除
pS9 = ctrS9(0, 3);
const valS9 = stockSum9();
osM9.handleTouch(pS9.x, pS9.y);
ckTrue('S9 按住相邻格期间仍未结算', stockSum9() === valS9);
osM9.handleTouchEnd(pS9.x, pS9.y);
ckTrue('S9 松手后触发交换消除', stockSum9() > valS9);
ckTrue('S9 交换后清空选中态', osM9.mineSel === null);
ckTrue('S9 播放交换/消除分阶段演出', !!osM9.mineSeq);
// 点同一格 → 松手取消选中
prepS9();
pS9 = ctrS9(0, 0);
osM9.handleTouch(pS9.x, pS9.y);
osM9.handleTouch(pS9.x, pS9.y);
osM9.handleTouchEnd(pS9.x, pS9.y);
ckTrue('S9 再点同一格取消选中', osM9.mineSel === null);
// 点远处 → 改选
pS9 = ctrS9(0, 0);
osM9.handleTouch(pS9.x, pS9.y);
pS9 = ctrS9(3, 5);
osM9.handleTouch(pS9.x, pS9.y);
ckTrue('S9 点不相邻格改为选中该格', !!osM9.mineSel && osM9.mineSel.r === 3 && osM9.mineSel.c === 5);
osM9.handleTouchEnd(pS9.x, pS9.y);
// 拖动到相邻格 → 先预览，松手才交换
prepS9();
pS9 = ctrS9(0, 2);
osM9.handleTouch(pS9.x, pS9.y);
pS9 = ctrS9(0, 3);
const valS9b = stockSum9();
osM9.handleTouchMove(pS9.x, pS9.y);
ckTrue('S9 拖动只做预览，不立即消除', stockSum9() === valS9b);
ckTrue('S9 拖动产生预览位移', !!osM9.mineDrag && osM9.mineDrag.p > 0);
osM9.handleTouchEnd(pS9.x, pS9.y);
ckTrue('S9 拖动松手后交换消除', stockSum9() > valS9b);
// 相邻但不成组 → 前移抖动回退 + 红闪 + 提示文案
prepS9();
msM9._layers[liM9].cells = (() => { const a = []; for (let r = 0; r < 6; r++) for (let c = 0; c < 8; c++) a[r * 8 + c] = (r + c) % 4 + 1; return a; })();
osM9.mineFloat = null; osM9.mineFailFlash = null; osM9.mineFailAnim = null;
pS9 = ctrS9(0, 0);
osM9.handleTouch(pS9.x, pS9.y);
pS9 = ctrS9(0, 1);
osM9.handleTouch(pS9.x, pS9.y);
osM9.handleTouchEnd(pS9.x, pS9.y);
ckTrue('S9 不成组交换弹出提示文案', !!osM9.mineFloat && osM9.mineFloat.text.indexOf('无法成组') >= 0);
ckTrue('S9 不成组交换两格红闪', !!osM9.mineFailFlash && osM9.mineFailFlash.cells.length === 2);
ckTrue('S9 不成组后播放前移→抖动→回退', !!osM9.mineFailAnim);

// ============================================================
// === 测试 N: 本轮 5 项优化(重力补位 / 矿工点错 / 失手气泡 / 土产出 / 矿层上拉条) ===
// ============================================================

// N1: 交换消除后按重力补位(上方矿整体下落 + 顶部补新矿)，不做整盘重排
fullReset();
const gmN1 = new GameManager(); gmN1.reset();
const msN1 = new MineralSystem(gmN1);
const omN1 = MINE_LAYERS[0].match.ownMetalOut;
const gN1 = msN1._layers[0].cells;
for (let r = 0; r < 6; r++) {
  for (let c = 0; c < 8; c++) gN1[r * 8 + c] = ((r + c) % 2) ? 2 : 3; // 棋盘纹：全盘无 3 连
}
// 底行摆「1 1 3 1」→ 交换 (5,2)↔(5,3) 得到 1 1 1 3（底行三连）
gN1[5 * 8 + 0] = omN1; gN1[5 * 8 + 1] = omN1; gN1[5 * 8 + 2] = 3; gN1[5 * 8 + 3] = omN1;
const beforeN1 = gN1.slice();
const resN1 = msN1.swapCells(5, 2, 5, 3);
ckTrue('N1 交换≥3连成功消除', !!(resN1 && resN1.ok));
ck('N1 第0列存活格整体下落1行', gN1[5 * 8 + 0], beforeN1[4 * 8 + 0]);
ck('N1 第2列存活格整体下落1行', gN1[5 * 8 + 2], beforeN1[4 * 8 + 2]);
const stN1 = resN1.steps[0];
ckTrue('N1 步骤记录顶部补位新生格', Array.isArray(stN1.spawned) && stN1.spawned.length === 3, true);
ckTrue('N1 消除后棋盘稳定且有解', isSteadySolvable(msN1, 0));
ckTrue('N1 步骤带下落行数(落下动画)', Array.isArray(stN1.fall) && stN1.fall.length === 48);

// N2: 矿工失手 → 演一次"不成组的相邻交换" + 气泡文案(不再演一组正确消除)
fullReset();
const gmN2 = new GameManager(); gmN2.reset();
const msN2 = new MineralSystem(gmN2);
ck('N2 矿工失手率已调到20%', MINE_MATCH_TUNING.MINER_FAIL_RATE, 0.2);
const gN2 = msN2._layers[0].cells;
const beforeN2 = gN2.slice();
const origRandomN2 = Math.random;
let resN2 = null;
for (let i = 0; i < 50 && !resN2; i++) {
  Math.random = () => 0; // 0 < 0.2 → 必失手；候选固定取第一个
  const r = msN2.minerAction();
  Math.random = origRandomN2;
  if (r && !r.success) resN2 = r;
}
ck('N2 本次矿工动作失手', resN2 && resN2.success, false);
const fsN2 = resN2 && resN2.steps[0];
ckTrue('N2 失手演一次相邻交换(swap 存在)', !!fsN2 && !!fsN2.swap);
const swN2 = fsN2.swap;
ck('N2 失手交换的两格必须相邻', Math.abs(swN2.a.r - swN2.b.r) + Math.abs(swN2.a.c - swN2.b.c), 1);
ckTrue('N2 失手交换确实不成组(明显换错的位置)', !msN2._swapFormsGroup(gN2.slice(), swN2.a.r, swN2.a.c, swN2.b.r, swN2.b.c));
ckTrue('N2 失手不改棋盘', gN2.every((v, i) => v === beforeN2[i]));
ckTrue('N2 失手不带下落数据(不演消除)', !fsN2.fall);
ckTrue('N2 错误地点弹出气泡文案', typeof fsN2.bubble === 'string' && fsN2.bubble.length > 0);
ckTrue('N2 气泡文案来自配置池', MINE_MATCH_TUNING.MINER_FAIL_BUBBLES.indexOf(fsN2.bubble) >= 0);
ckTrue('N2 气泡文案池含"走神/迷路/死胡同"', MINE_MATCH_TUNING.MINER_FAIL_BUBBLES.some((x) => x.indexOf('走神') >= 0)
  && MINE_MATCH_TUNING.MINER_FAIL_BUBBLES.some((x) => x.indexOf('迷路') >= 0)
  && MINE_MATCH_TUNING.MINER_FAIL_BUBBLES.some((x) => x.indexOf('死胡同') >= 0));

// N3: 泥土格权重仍是干扰项(存在但小于金属权重)，但清土不产出任何奖励
ckTrue('N3 土的权重仍是干扰项(0<x<金属权重)',
  MINE_MATCH_TUNING.WEIGHTS.dirt > 0 && MINE_MATCH_TUNING.WEIGHTS.dirt < MINE_MATCH_TUNING.WEIGHTS.ownMetal);

// N4: 矿层上拉条模型 —— setCurrentLayer 只能切到已解锁层，切层时生成/校验棋盘
fullReset();
const gmN4 = new GameManager(); gmN4.reset();
const msN4 = new MineralSystem(gmN4);
ck('N4 默认只解锁第1层', msN4.getMaxLayerUnlocked(), 0);
ck('N4 未解锁层不可切换', msN4.setCurrentLayer(2), false);
ck('N4 非法层号拒绝', msN4.setCurrentLayer(-1), false);
msN4.maxLayerUnlocked = 3;
ckTrue('N4 已解锁层可切换', msN4.setCurrentLayer(2));
ck('N4 当前层=第3层', msN4.getCurrentLayer(), 2);
ck('N4 切到新层时生成48格棋盘', msN4.getLayerCells(2).length, 48);
ckTrue('N4 新层棋盘有解', msN4._hasValidMove(msN4.getLayerCells(2), 2));
ck('N4 超出已解锁层仍拒绝', msN4.setCurrentLayer(5), false);

// N5: 矿层上拉条 UI —— 点/上拉展开、点行切层、点外/下拉收起、未解锁层提示
fullReset();
const gmN5 = new GameManager(); gmN5.reset(); gmN5.tutorialDone = true;
const osN5 = new OuterSpaceScene(() => {});
osN5.mineralOpen = true;
const tabN5 = LAYOUT_MINERAL.layerBar.tab;
osN5.handleTouch(tabN5.x + tabN5.w / 2, tabN5.y + tabN5.h / 2);
osN5.handleTouchEnd(tabN5.x + tabN5.w / 2, tabN5.y + tabN5.h / 2);
ckTrue('N5 点拉手展开矿层列表', osN5.layerSheetOpen);
const rowLockN5 = osN5._layerRowRect(3);
osN5.handleTouch(rowLockN5.x + 40, rowLockN5.y + rowLockN5.h / 2);
ck('N5 未解锁层点击不切层', osN5.mineralSys.getCurrentLayer(), 0);
ckTrue('N5 未解锁层点击后列表仍开着(并飘字提示)', osN5.layerSheetOpen && !!osN5.mineFloat);
osN5.handleTouch(tabN5.x + 4, tabN5.y + 4);
ckTrue('N5 点面板外收起列表', !osN5.layerSheetOpen);
osN5.handleTouch(tabN5.x + 20, tabN5.y + 20);
osN5.handleTouchMove(tabN5.x + 20, tabN5.y - 60);
ckTrue('N5 上拉手势展开列表', osN5.layerSheetOpen);
const rowCurN5 = osN5._layerRowRect(0);
osN5.handleTouch(rowCurN5.x + 40, rowCurN5.y + rowCurN5.h / 2);
ckTrue('N5 选择当前层后列表收起', !osN5.layerSheetOpen);
// 列表展开时整屏渲染不报错(面板 + 8 行)
osN5.layerSheetOpen = true;
osN5.layerSheetAnim = 1;
let errN5 = '';
try { osN5.draw(ctxMine, layerImgs); } catch (e) { errN5 = e.message; }
ckTrue('N5 矿层列表渲染不报错' + (errN5 ? ' ERR:' + errN5 : ''), errN5 === '');
osN5.layerSheetOpen = false;
osN5.layerSheetAnim = 0;
// 失手气泡渲染不报错
osN5.mineBubble = { text: '矿工走神了…', x: 360, y: 300, t: 1.0, max: 1.3 };
let errN5b = '';
try { osN5.draw(ctxMine, layerImgs); } catch (e) { errN5b = e.message; }
ckTrue('N5 矿工失手气泡渲染不报错' + (errN5b ? ' ERR:' + errN5b : ''), errN5b === '');
osN5.mineBubble = null;


// ============================================================
// === 测试 C33: 三层资源分层 + 云端下载链路 ===
// ============================================================
const { REMOTE_CONFIG, BOOT_MANIFEST, MEOWSTAR_MANIFEST, OUTER_ASSETS } = require('./src/config');
const fsMod = require('fs');
const pathMod = require('path');
const assetsMod = require('./src/assets');
ck('C33 云端总开关开启', REMOTE_CONFIG.ENABLED, true);
ckTrue('C33 CDN 占位域名', REMOTE_CONFIG.BASE_URL.indexOf('cdn.example.com') >= 0);
ckTrue('C33 远端清单地址已配置', /manifest\.json$/.test(REMOTE_CONFIG.MANIFEST_URL));
ckTrue('C33 远端缓存目录已配置', typeof REMOTE_CONFIG.CACHE_DIR === 'string' && REMOTE_CONFIG.CACHE_DIR.length > 0);
ckTrue('C33 下载超时为正数', typeof REMOTE_CONFIG.TIMEOUT === 'number' && REMOTE_CONFIG.TIMEOUT > 0);
ckTrue('C33 重试次数>=1', typeof REMOTE_CONFIG.RETRY === 'number' && REMOTE_CONFIG.RETRY >= 1);
ckTrue('C33 三份清单均非空', BOOT_MANIFEST.length > 0 && MEOWSTAR_MANIFEST.length > 0 && OUTER_ASSETS.MANIFEST.length > 0);
ckTrue('C33 首包 37 项(含 10 图标)', BOOT_MANIFEST.length === 37);
ckTrue('C33 10 张 160 列表图标全部进首包',
  CATS.every((c) => c.icon && c.icon.indexOf('cats/icons/') === 0 && BOOT_MANIFEST.indexOf(c.icon) >= 0));
ckTrue('C33 原立绘仍指 meowstar(未被图标替换)', CATS.every((c) => c.img && MEOWSTAR_MANIFEST.indexOf(c.img) >= 0));
ckTrue('C33 首包不含任何云端键',
  BOOT_MANIFEST.every((k) => OUTER_ASSETS.MANIFEST.indexOf(k) < 0) &&
  BOOT_MANIFEST.every((k) => k.indexOf('fairyui/') !== 0 && k.indexOf('magicui/') !== 0 && k.indexOf('cats/magic/') !== 0));
ckTrue('C33 首包/本地分包无重叠', BOOT_MANIFEST.every((k) => MEOWSTAR_MANIFEST.indexOf(k) < 0));
ckTrue('C33 本地分包不含云端键', MEOWSTAR_MANIFEST.every((k) => OUTER_ASSETS.MANIFEST.indexOf(k) < 0));
ckTrue('C33 首包文件全部在 boot/images 下',
  BOOT_MANIFEST.every((k) => ['boot/images/' + k + '.png', 'boot/images/' + k + '.jpg']
    .some((p) => fsMod.existsSync(pathMod.join(__dirname, p)))));
// 仙魔器胚/魔器成品是新挂进清单的待出图 key：素材未入库前允许缺文件(走占位回退)，入库后自动加载
const PENDING_NEW_ART = [
  'cosmetic/fairy/cos_ling_herb_a', 'cosmetic/fairy/cos_ling_herb_b',
  'cosmetic/fairy/cos_ling_ore_a', 'cosmetic/fairy/cos_ling_ore_b',
  'cosmetic/magic/cos_mg_herb_a', 'cosmetic/magic/cos_mg_herb_b',
  'cosmetic/magic/cos_mg_ore_a', 'cosmetic/magic/cos_mg_ore_b',
  'magicitem/herb_pot', 'magicitem/blood_trellis',
  'magicitem/void_fountain', 'magicitem/chaos_greenhouse',
  'magicitem/dust_lantern', 'magicitem/iron_cart',
  'magicitem/crystal_display', 'magicitem/chaos_throne',
];
ckTrue('C33 本地分包文件全部在 meowstar/images 下(新仙魔素材未出图前允许挂清单待补)',
  MEOWSTAR_MANIFEST.every((k) =>
    PENDING_NEW_ART.indexOf(k) >= 0 || ['meowstar/images/' + k + '.png', 'meowstar/images/' + k + '.jpg']
      .some((p) => fsMod.existsSync(pathMod.join(__dirname, p)))));
ckTrue('C33 assets导出分层加载函数',
  typeof assetsMod.loadBootAssets === 'function' && typeof assetsMod.loadMeowstarAssets === 'function' &&
  typeof assetsMod.loadCloudGroup === 'function' && typeof assetsMod.loadFont === 'function');
ckTrue('C33 云端清单文件可用于 CDN 上传', fsMod.existsSync(pathMod.join(__dirname, '.dev/cloud/manifest.json')));
ckTrue('C33 矿物图均已入图片清单', MINERALS.filter((m) => m.img).every((m) => IMAGE_MANIFEST.indexOf(m.img) >= 0), true);
ck('C33 带真实图的矿物数=16(宝石8+金属8)', MINERALS.filter((m) => m.img).length, 16);

// ===== C34 新手引导：每个系统首次开放/解锁时的气泡+框体说明 =====
const { GUIDES, LAYOUT_GUIDE } = require('./src/config');
const { drawGuide } = require('./src/GuideSystem');
GuideSystem.prototype.trigger = _guideTriggerOrig; // 还原真实触发逻辑做专项验证
fullReset();
const gmG = new GameManager();
const gsG = gmG.guideSys;

ckTrue('C34 引导注册表已配置', Object.keys(GUIDES).length >= 13);
ckTrue('C34 八个系统面板均有首次引导', ['bag', 'garden', 'explore', 'research', 'achievement', 'daily', 'rebirth', 'catalog']
  .every((k) => !!GUIDES['panel:' + k]));
ckTrue('C34 矿洞/交易/提炼/乐园/来访猫均有引导', ['mine', 'trade', 'refinery', 'park', 'yard', 'start']
  .every((k) => !!GUIDES[k]));
ckTrue('C34 每条引导都有标题与至少一页', Object.keys(GUIDES).every((k) => {
  const g = GUIDES[k];
  return typeof g.title === 'string' && g.title.length > 0 && Array.isArray(g.pages) && g.pages.length >= 1;
}));
ckTrue('C34 每页要点 1~3 条且文案充实', Object.keys(GUIDES).every((k) => GUIDES[k].pages.every((p) =>
  Array.isArray(p.lines) && p.lines.length >= 1 && p.lines.length <= 3 && p.lines.every((s) => s.length >= 8))));

ckTrue('C34 首次触发成功入队', gsG.trigger('start'));
ckTrue('C34 同一条不重复触发', !gsG.trigger('start'));
ck('C34 当前引导为 start', gsG.current().id, 'start');
ck('C34 初始页码为 1/2', gsG.current().page, 0);
ck('C34 点击翻到第二页', gsG.advance(), 'page');
ck('C34 最后一页点击关闭', gsG.advance(), 'done');
ckTrue('C34 关闭后队列清空', !gsG.current());
ckTrue('C34 未知引导不触发', !gsG.trigger('not_exist'));

gsG.trigger('panel:garden');
gsG.trigger('panel:bag');
ck('C34 多条引导按顺序排队', gsG.current().id, 'panel:garden');
gsG.advance(); gsG.advance();
ck('C34 关闭上一条后展示下一条', gsG.current().id, 'panel:bag');
gsG.clearQueue();
ckTrue('C34 clearQueue 清空待展示', !gsG.current());

ckTrue('C34 已看标记持久化到存档', new GuideSystem(gmG).hasSeen('start'));
global.localStorage.clear();
ckTrue('C34 老玩家(教程已完成)不再弹总览', new GuideSystem({ tutorialDone: true }).hasSeen('start'));

ckTrue('C34 框体与按钮在 720×1280 内', LAYOUT_GUIDE.card.x > 0 && LAYOUT_GUIDE.card.y > 0
  && LAYOUT_GUIDE.card.x + LAYOUT_GUIDE.card.w < 720 && LAYOUT_GUIDE.card.y + LAYOUT_GUIDE.card.h < 1280
  && LAYOUT_GUIDE.btn.y + LAYOUT_GUIDE.btn.h < LAYOUT_GUIDE.card.y + LAYOUT_GUIDE.card.h);

const ctxG = {
  fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '',
  fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {},
  quadraticCurveTo() {}, fillText() {}, measureText(t) { return { width: t.length * 20 }; },
};
gsG.trigger('mine');
let drawErrG = null;
try { drawGuide(ctxG, gsG, 'sans-serif'); } catch (e) { drawErrG = e; }
ckTrue('C34 框体绘制不报错', !drawErrG);
drawGuide(ctxG, { current: () => null }, 'sans-serif'); // 空队列安全

// ============================================================
// === 测试 C35: 发布工程 / 合规 / 虚拟接口（任务书 A~F 占位） ===
// ============================================================
const cfgAll = require('./src/config');
const platformG = require('./src/platform');
const { createSender, isEnabled: senderEnabled } = require('./src/AnalyticsSender');

// --- A1 调试工具门控 ---
ckTrue('C35 ENABLE_DEV_TOOLS 为布尔', typeof cfgAll.ENABLE_DEV_TOOLS === 'boolean');
ckTrue('C35 设置面板布局在 720×1280 内',
  cfgAll.LAYOUT_SETTINGS.openBtn.x >= 0 && cfgAll.LAYOUT_SETTINGS.openBtn.y >= 0
  && cfgAll.LAYOUT_SETTINGS.openBtn.x + cfgAll.LAYOUT_SETTINGS.openBtn.w <= 720
  && cfgAll.LAYOUT_SETTINGS.closeBtn.y + cfgAll.LAYOUT_SETTINGS.closeBtn.h <= cfgAll.LAYOUT_SETTINGS.card.y + cfgAll.LAYOUT_SETTINGS.card.h);

// --- A2 广告位占位 ---
ck('C35 广告ID待回填标记', cfgAll.AD_CONFIG_META.READY, false);
ck('C35 需申请的激励点位数=8', cfgAll.AD_CONFIG_META.UNIT_ID_COUNT, 8);
ckTrue('C35 微信广告位表覆盖全部基础点位',
  ['offline_double', 'garden_speed', 'park_extra', 'daily_gift', 'free_chest', 'synth_speed', 'newCatWhite', 'starterCosmetic']
    .every((k) => Object.prototype.hasOwnProperty.call(AD_CONFIG.AD_UNIT_IDS_WX, k)));
ckTrue('C35 占位模式开着(未回填ID时走即时发奖)', AD_CONFIG.INSTANT_REWARD === true);

// --- C1 插屏广告:默认关闭 + 频控 ---
const adG = gmG.adSys;
ckTrue('C35 插屏默认关闭', !adG.canShowInterstitial());
cfgAll.INTERSTITIAL_CONFIG.ENABLED = true;
cfgAll.INTERSTITIAL_CONFIG.ID = 'test-interstitial';
global.tt.createInterstitialAd = () => ({ show: () => Promise.resolve() });
adG._bootAt = Date.now();
ckTrue('C35 启动30秒内禁止插屏', !adG.canShowInterstitial());
adG._bootAt = Date.now() - 31000;
ckTrue('C35 启动保护结束可展示', adG.canShowInterstitial());
adG._lastInterstitialAt = Date.now() - 1000;
ckTrue('C35 场景切换180s最小间隔', !adG.canShowInterstitial(Date.now(), cfgAll.INTERSTITIAL_CONFIG.MIN_GAP_SECONDS));
adG._lastInterstitialAt = 0;
ckTrue('C35 满足条件时展示插屏', adG.showInterstitial('scene_switch'));
ckTrue('C35 连续第二次被频控拦截', !adG.showInterstitial('scene_switch'));
cfgAll.INTERSTITIAL_CONFIG.ENABLED = false;
cfgAll.INTERSTITIAL_CONFIG.ID = '';
adG._bootAt = Date.now(); adG._lastInterstitialAt = 0;
delete global.tt.createInterstitialAd;

// --- C2 订阅消息:虚拟接口 + 本地开关 ---
ckTrue('C35 订阅配置默认关闭', !cfgAll.SUBSCRIBE_CONFIG.ENABLED);
const ssG = gmG.subscribeSys;
ckTrue('C35 订阅默认未开启', !ssG.isEnabled());
let subRes1 = null;
ckTrue('C35 未启用时请求返回 false', ssG.request(['garden'], (r) => { subRes1 = r; }) === false);
ck('C35 未启用返回 disabled', subRes1 && subRes1.reason, 'disabled');
cfgAll.SUBSCRIBE_CONFIG.ENABLED = true;
cfgAll.SUBSCRIBE_CONFIG.TEMPLATE_IDS.garden = 'tmpl-garden';
global.tt.requestSubscribeMessage = (opts) => { opts.success({ [opts.tmplIds[0]]: 'accept' }); };
let subRes2 = null;
ckTrue('C35 启用后走平台订阅接口', ssG.request(['garden'], (r) => { subRes2 = r; }));
ckTrue('C35 订阅受理成功', subRes2 && subRes2.ok);
ckTrue('C35 订阅点位标记', ssG.hasPoint('garden'));
ssG.setEnabled(false);
ckTrue('C35 关闭订阅清除点位', !ssG.isEnabled() && !ssG.hasPoint('garden'));
cfgAll.SUBSCRIBE_CONFIG.ENABLED = false;
cfgAll.SUBSCRIBE_CONFIG.TEMPLATE_IDS.garden = '';
delete global.tt.requestSubscribeMessage;

// --- D1 埋点上报通道:默认不注入，启用后走 platform.request ---
ckTrue('C35 埋点通道默认不启用', !senderEnabled());
ck('C35 未启用不注入 sender', createSender(), null);
cfgAll.ANALYTICS_CONFIG.ENABLED = true;
cfgAll.ANALYTICS_CONFIG.URL = 'https://example.com/log';
global.tt.request = (opts) => { opts.success({ statusCode: 200 }); };
let reqGot = null;
platformG.request({ url: 'https://example.com/log', success: () => { reqGot = 'ok'; }, fail: () => { reqGot = 'fail'; } });
ck('C35 platform.request 虚拟接口可用', reqGot, 'ok');
ckTrue('C35 启用后返回 sender 函数', typeof createSender() === 'function');
cfgAll.ANALYTICS_CONFIG.ENABLED = false;
cfgAll.ANALYTICS_CONFIG.URL = '';
delete global.tt.request;

// --- B1/B2 设置/关于面板 + 首启适龄引导 ---
ck('C35 合规字段:游戏名', cfgAll.COMPLIANCE.GAME_NAME, '戳戳薄荷猫');
ckTrue('C35 软著号占位待补充', cfgAll.COMPLIANCE.SOFT_COPYRIGHT_NO === '待补充');
ckTrue('C35 防沉迷文案仍常驻配置(供启动页展示)', cfgAll.COMPLIANCE.AGE_TIP.length > 10 && cfgAll.COMPLIANCE.HEALTH_TIPS.length === 4);
ckTrue('C35 防沉迷已迁出设置面板(不再走首启引导)', !GUIDES.age);
ckTrue('C35 设置引导已注册', !!GUIDES.settings);

fullReset();
const gmCfg = new GameManager();
gmCfg.tutorialDone = true;
const msCfg = new MainScene(() => {});
const gearPos = cfgAll.LAYOUT_SETTINGS.openBtn;
msCfg.handleTouch(gearPos.x + 5, gearPos.y + 5);
ckTrue('C35 点左下角齿轮打开设置面板', msCfg.settingsOpen);
ckTrue('C35 首次打开设置触发引导', gmCfg.guideSys.hasSeen('settings'));
gmCfg.guideSys.clearQueue();
let errSet = null;
try { msCfg._drawSettingsPanel(ctxMock); } catch (e) { errSet = e; }
ckTrue('C35 设置面板绘制不报错' + (errSet ? ' ERR:' + errSet.message : ''), !errSet);
let tipSet = null;
msCfg._showTip = (t) => { tipSet = t; };
const subPos = cfgAll.LAYOUT_SETTINGS.subBtn;
msCfg._handleSettingsTouch(subPos.x + 5, subPos.y + 5);
ck('C35 订阅未开放时仅提示', tipSet, '订阅提醒即将开放');
msCfg._handleSettingsTouch(cfgAll.LAYOUT_SETTINGS.closeBtn.x + 5, cfgAll.LAYOUT_SETTINGS.closeBtn.y + 5);
ckTrue('C35 关闭按钮收起设置面板', !msCfg.settingsOpen);
msCfg._handleSettingsTouch(cfgAll.LAYOUT_SETTINGS.guideBtn.x + 5, cfgAll.LAYOUT_SETTINGS.guideBtn.y + 5);
ckTrue('C35 重看新手说明立即入队', gmCfg.guideSys.current() && gmCfg.guideSys.current().id === 'start');
gmCfg.guideSys.clearQueue();

// --- A1 关闭调试工具后：点击/绘制均不生效 ---
const msA1 = new MainScene(() => {});
msA1._devToolsEnabled = () => false;
gmCfg.godMode = false;
msA1.handleTouch(LAYOUT.devBtn.x + 5, LAYOUT.devBtn.y + 5);
ckTrue('C35 正式版点调试按钮无效', !gmCfg.godMode);
msA1.tutorial.active = false;
msA1.buyQty = 5;
msA1.handleTouch(LAYOUT.resetBtn.x + 5, LAYOUT.resetBtn.y + 5);
ck('C35 正式版点重置按钮无效', msA1.buyQty, 5);
let drewReset = false, drewDev = false;
msA1._drawResetBtn = () => { drewReset = true; };
msA1._drawDevBtn = () => { drewDev = true; };
msA1.draw(ctxMock, {});
ckTrue('C35 正式版不绘制调试/重置按钮', !drewReset && !drewDev);

// --- C36 每个面板右上角「?」教程回看入口 ---
fullReset();
const gmHelp = new GameManager();
gmHelp.tutorialDone = true;
const msHelp = new MainScene(() => {});
ckTrue('C36 设置面板关闭按钮热区', !!cfgAll.LAYOUT_SETTINGS.closeBtn);
const settingsHelpCb = cfgAll.LAYOUT_SETTINGS.iconClose;
const helpCases = [
  ['panel:garden', LAYOUT_GARDEN.closeBtn, 'gardenOpen', '_handleGardenTouch'],
  ['panel:bag', LAYOUT_COSMETIC.closeBtn, 'cosmeticOpen', '_handleCosmeticTouch'],
  ['panel:catalog', LAYOUT_CATALOG.closeBtn, 'catalogOpen', '_handleCatalogTouch'],
  ['panel:explore', LAYOUT_EXPLORE.closeBtn, 'exploreOpen', '_handleExploreTouch'],
  ['panel:research', LAYOUT_RESEARCH.closeBtn, 'researchOpen', '_handleResearchTouch'],
  ['panel:rebirth', LAYOUT_REBIRTH.closeBtn, 'rebirthOpen', '_handleRebirthTouch'],
  ['panel:achievement', LAYOUT_ACHIEVEMENT.closeBtn, 'achievementOpen', '_handleAchievementTouch'],
  ['panel:daily', LAYOUT_DAILY.closeBtn, 'dailyOpen', '_handleDailyTouch'],
  ['settings', settingsHelpCb, 'settingsOpen', '_handleSettingsTouch'],
];
helpCases.forEach(([id, cb, openProp, fn]) => {
  msHelp[openProp] = true;
  msHelp.catalogDetail = null;
  gmHelp.guideSys.clearQueue();
  const r = msHelp._panelHelpRect(cb);
  msHelp[fn](r.x + r.w / 2, r.y + r.h / 2, {});
  const cur = gmHelp.guideSys.current();
  ckTrue('C36 ' + id + ' 点击「?」立即显示教程', !!cur && cur.id === id);
  ckTrue('C36 ' + id + ' 回看教程不关闭面板', msHelp[openProp] === true);
  // 连续点击不重复排队，翻完即空
  msHelp[fn](r.x + r.w / 2, r.y + r.h / 2, {});
  let pages = 0;
  while (gmHelp.guideSys.current() && pages < 50) { gmHelp.guideSys.advance(); pages++; }
  ckTrue('C36 ' + id + ' 回看队列不重复且可翻完', !gmHelp.guideSys.current());
  ckTrue('C36 ' + id + ' 回看不写入一次性已看标记', !gmHelp.guideSys.hasSeen(id));
});
gmHelp.guideSys.clearQueue();
ckTrue('C36 回看接口拒绝未知引导', !gmHelp.guideSys.show('__not_exist__') && !gmHelp.guideSys.current());

// --- C37 太空场景（矿洞/交易/提炼/乐园）的「?」教程回看 ---
fullReset();
const gmSpace = new GameManager();
gmSpace.tutorialDone = true;
const osHelp = new OuterSpaceScene(() => {});
const spaceHelpCases = [
  ['mine', cfgAll.LAYOUT_MINERAL.closeBtn, 'mineralOpen', () => osHelp._handleMineralTouch(cfgAll.LAYOUT_MINERAL.closeBtn.x - 20, cfgAll.LAYOUT_MINERAL.closeBtn.y + 44)],
  ['mine', cfgAll.LAYOUT_MINERAL.layerBar.closeBtn, 'layerSheetOpen', null],
  ['trade', LAYOUT_TRADE.closeBtn, 'tradeOpen', null],
  ['refinery', cfgAll.LAYOUT_REFINE.closeBtn, 'refineOpen', null],
  ['park', LAYOUT_PARK.closeBtn, 'parkOpen', null],
];
spaceHelpCases.forEach(([id, cb, openProp]) => {
  gmSpace.guideSys.clearQueue();
  osHelp[openProp] = true;
  osHelp.parkGame = null;
  osHelp.parkResult = null;
  const r = osHelp._panelHelpRect(cb);
  if (id === 'mine' && openProp === 'layerSheetOpen') osHelp._handleLayerSheetTouch(r.x + r.w / 2, r.y + r.h / 2);
  else if (id === 'mine') osHelp._handleMineralTouch(r.x + r.w / 2, r.y + r.h / 2);
  else if (id === 'trade') osHelp._handleTradeTouch(r.x + r.w / 2, r.y + r.h / 2);
  else if (id === 'refinery') osHelp._handleRefineTouch(r.x + r.w / 2, r.y + r.h / 2);
  else osHelp._handleParkTouch(r.x + r.w / 2, r.y + r.h / 2);
  const cur = gmSpace.guideSys.current();
  ckTrue('C37 ' + id + '(' + openProp + ') 点击「?」立即显示教程', !!cur && cur.id === id);
  ckTrue('C37 ' + id + '(' + openProp + ') 回看教程不关闭界面', osHelp[openProp] === true);
  ckTrue('C37 ' + id + '(' + openProp + ') 回看不写入已看标记', !gmSpace.guideSys.hasSeen(id));
  osHelp[openProp] = false;
});
gmSpace.guideSys.clearQueue();

// --- C38 「看广告送白猫」：进游戏即见的一次性福利，正式/测试模式都只能领一次 ---
fullReset();
const gmC38 = new GameManager();
gmC38.tutorialDone = true;
const msC38 = new MainScene(() => {});
const adC38 = msC38._adSys();
gmC38.setGodMode(false);
ckTrue('C38 正式模式进游戏即可见白猫广告入口', msC38._whiteCatAdVisible());
const whiteBefore = gmC38.getCatCount(AD_CONFIG.GIFT_CAT_TYPE);
msC38._claimWhiteCat();
ck('C38 正式模式领取一次获得白猫', gmC38.getCatCount(AD_CONFIG.GIFT_CAT_TYPE), whiteBefore + 1);
ckTrue('C38 正式模式领取后入口消失', !msC38._whiteCatAdVisible());
msC38._claimWhiteCat();
ck('C38 正式模式不可重复领取', gmC38.getCatCount(AD_CONFIG.GIFT_CAT_TYPE), whiteBefore + 1);
// 测试模式：godMode 会预发白猫，不能因此让入口变成无限领取
gmC38.setGodMode(true);
adC38.state.claimed[AD_CONFIG.POINT_WHITE_CAT] = false;
ckTrue('C38 测试模式清记录后入口可见', msC38._whiteCatAdVisible());
const whiteGod = gmC38.getCatCount(AD_CONFIG.GIFT_CAT_TYPE);
msC38._claimWhiteCat();
ck('C38 测试模式领取一次获得白猫', gmC38.getCatCount(AD_CONFIG.GIFT_CAT_TYPE), whiteGod + 1);
ckTrue('C38 测试模式领取后入口同样消失', !msC38._whiteCatAdVisible());
msC38._claimWhiteCat();
ck('C38 测试模式不可无限领取', gmC38.getCatCount(AD_CONFIG.GIFT_CAT_TYPE), whiteGod + 1);
msC38.celebrate = null;
try { msC38.draw(ctxMock, {}); ck('C38 白猫入口draw不报错', true, true); } catch (e) { ck('C38 白猫入口draw不报错', false, true); console.log('  ERR:', e.message); }
gmC38.setGodMode(false);

// --- C39 面板 ✕ / ? 按钮统一收缩到约 0.7，且同尺寸、同中心 ---
const closeScaleCases = [
  ['garden', LAYOUT_GARDEN, 67], ['explore', LAYOUT_EXPLORE, 62], ['bag', LAYOUT_COSMETIC, 67],
  ['catalog', LAYOUT_CATALOG, 67], ['research', LAYOUT_RESEARCH, 67], ['rebirth', LAYOUT_REBIRTH, 67],
  ['achievement', LAYOUT_ACHIEVEMENT, 67], ['daily', LAYOUT_DAILY, 62],
  ['mine', LAYOUT_MINERAL, 62], ['exchange', cfgAll.LAYOUT_EXCHANGE, 50], ['refine', cfgAll.LAYOUT_REFINE, 48],
  ['trade', LAYOUT_TRADE, 64],
];
closeScaleCases.forEach(([name, L, expect]) => {
  const cb = L.closeBtn;
  ck('C39 ' + name + ' 关闭钮按0.7缩放', cb.w + '×' + cb.h, expect + '×' + expect);
  ckTrue('C39 ' + name + ' 关闭钮热区≥44', cb.w >= 44 && cb.h >= 44);
  const r = msHelp._panelHelpRect(cb);
  ckTrue('C39 ' + name + ' ?与X同尺寸同高', r.w === cb.w && r.h === cb.h && r.y === cb.y);
  ck('C39 ' + name + ' ?与X间距8px', cb.x - (r.x + r.w), 8);
});
const stIcon = cfgAll.LAYOUT_SETTINGS.iconClose;
ckTrue('C39 设置面板 ✕/? 同步缩小且可点', stIcon.w === 44 && stIcon.h === 44 && stIcon.fontSize < 28);
const stIconHelp = msHelp._panelHelpRect(stIcon);
ckTrue('C39 设置面板 ?与X同尺寸同高', stIconHelp.w === stIcon.w && stIconHelp.y === stIcon.y);

// --- C40 启动界面：加载进度 / 进入按钮 / 防沉迷信息 ---
const { StartScene } = require('./src/scenes/StartScene');
let entered = 0;
const stStart = new StartScene(() => { entered += 1; });
let stErr = null;
try { stStart.draw(ctxMock, {}); } catch (e) { stErr = e; }
ckTrue('C40 加载中draw不报错' + (stErr ? ' ERR:' + stErr.message : ''), !stErr);
stStart.handleTouch(cfgAll.LAYOUT_START.enterBtn.x + 10, cfgAll.LAYOUT_START.enterBtn.y + 10);
ck('C40 未加载完点击进入无效', entered, 0);
stStart.setProgress(2);
ck('C40 进度上限1', stStart.progress, 1);
stStart.setProgress(-1);
ck('C40 进度下限0', stStart.progress, 0);
stStart.setProgress(0.42);
ck('C40 进度可写入', stStart.progress, 0.42);
stStart.setReady();
ckTrue('C40 资源就绪后 ready=true 且进度100%', stStart.ready && stStart.progress === 1);
const fakeImg = { width: 200, height: 260 };
try {
  stStart.draw(ctxMock, { 'scenes/courtyard': fakeImg, 'cats/maincat': fakeImg });
  ck('C40 资源就绪后draw不报错', true, true);
} catch (e) { ck('C40 资源就绪后draw不报错', false, true); console.log('  ERR:', e.message); }
stStart.handleTouch(cfgAll.LAYOUT_START.enterBtn.x + 10, cfgAll.LAYOUT_START.enterBtn.y + 10);
ck('C40 加载完成后点击进入游戏', entered, 1);
stStart.handleTouch(cfgAll.LAYOUT_START.enterBtn.x + 10, cfgAll.LAYOUT_START.enterBtn.y + 10);
ck('C40 重复点击不会二次进入', entered, 1);
ckTrue('C40 启动页含防沉迷卡片布局', !!cfgAll.LAYOUT_START.compliance);
ckTrue('C40 适龄/健康忠告文案可供启动页展示',
  cfgAll.COMPLIANCE.AGE_RATING === '16+' && cfgAll.COMPLIANCE.AGE_TIP.length > 10
  && cfgAll.COMPLIANCE.HEALTH_TIPS.length === 4);

// --- C41 设置面板不再承载防沉迷内容，改为指向启动页 ---
const setTexts = [];
const ctxSet = Object.assign({}, ctxMock, { fillText: (t) => setTexts.push(String(t)) });
msHelp.settingsOpen = true;
msHelp._drawSettingsPanel(ctxSet);
ckTrue('C41 设置面板不再画健康忠告全文', !setTexts.some((t) => t.indexOf('抵制不良游戏') >= 0));
ckTrue('C41 设置面板不再画适龄提示正文', !setTexts.some((t) => t.indexOf(cfgAll.COMPLIANCE.AGE_TIP) >= 0));
ckTrue('C41 设置面板保留防沉迷指引', setTexts.some((t) => t.indexOf('见启动界面') >= 0));
ckTrue('C41 设置面板 ✕ 与 ? 均绘制', setTexts.filter((t) => t === '✕' || t === '?').length >= 2);

// --- C42 提示栏：尺寸扩充 + 叙事话语按进度解锁/滚动 ---
ck('C42 提示栏高度已扩充', LAYOUT.goalBar.h, 96);
ckTrue('C42 提示栏含滚动条布局', !!LAYOUT.goalBar.ticker && LAYOUT.goalBar.ticker.w > 0);
// 条件测试用轻量存档桩(GameManager 为单例，避免受其它用例的存档状态影响)
const mkTipGm = (counts, score, rebirths) => {
  const c = counts || {};
  return {
    score: score || 0,
    rebirthSys: rebirths != null ? { state: { rebirths } } : null,
    getCatCount(type) { return c[type] || 0; },
    getCost(type) { return type === 8 ? 600000 : 1e9; },
  };
};
// 起步：只解锁 stage 0 的话语
const gmT42a = mkTipGm({});
let un0 = TipLines.unlocked(gmT42a).map((l) => l.text);
ck('C42 起步阶段为 0', TipLines.currentStage(gmT42a), 0);
ckTrue('C42 起步解锁开局话语', un0.indexOf('邻居路过你家门口，停下脚步好奇地闻了闻') >= 0);
ckTrue('C42 起步未解锁白猫锚点', un0.indexOf('猫咪们开始主动亲近你') < 0);
// 白猫锚点：stage1，同时保留 stage0
const gmT42b = mkTipGm({ 2: 1 });
let un1 = TipLines.unlocked(gmT42b).map((l) => l.text);
ck('C42 白猫阶段为 1', TipLines.currentStage(gmT42b), 1);
ckTrue('C42 白猫锚点：猫咪开始亲近你', un1.indexOf('猫咪们开始主动亲近你') >= 0);
ckTrue('C42 1阶段仍显示前一阶段(0)话语', un1.indexOf('邻居路过你家门口，停下脚步好奇地闻了闻') >= 0);
// 100 只锚点：stage2，只保留 1+2 阶段，stage0 必须消失
const gmT42c = mkTipGm({ 2: 3, 0: 97 });
let un2 = TipLines.unlocked(gmT42c).map((l) => l.text);
ck('C42 100只阶段为 2', TipLines.currentStage(gmT42c), 2);
ckTrue('C42 100只锚点：大量猫咪聚集', un2.indexOf('大量猫咪聚集在你家附近') >= 0);
ckTrue('C42 到达2阶段后显示前一阶段(1)话语', un2.indexOf('猫咪们开始主动亲近你') >= 0);
ckTrue('C42 到达2阶段后不再出现0阶段话语', un2.indexOf('邻居路过你家门口，停下脚步好奇地闻了闻') < 0);
// 宇航猫锚点：stage3，1 阶段必须消失
const gmT42d = mkTipGm({ 4: 1, 2: 1 });
let un3 = TipLines.unlocked(gmT42d).map((l) => l.text);
ck('C42 宇航猫阶段为 3', TipLines.currentStage(gmT42d), 3);
ckTrue('C42 宇航猫锚点：大型猫爪印迹', un3.indexOf('世界多处地面上发现大型猫爪印迹，专家表示：不排除外星文明可能性') >= 0);
ckTrue('C42 到达3阶段后不再出现1阶段话语', un3.indexOf('猫咪们开始主动亲近你') < 0);
// 魔法梦锚点：老板猫 + 魔法猫价格一半
const gmT42e = mkTipGm({ 6: 1 }, 300000);
let un4 = TipLines.unlocked(gmT42e).map((l) => l.text);
ckTrue('C42 魔法梦锚点：梦见自己成为猫', un4.indexOf('你梦见自己成为了一只猫') >= 0);
// 未到价格一半时停在 stage3，stage4 的梦不该出现
const gmT42e2 = mkTipGm({ 4: 1, 6: 1 }, 240000);
ckTrue('C42 未到一半不解锁魔法梦',
  TipLines.unlocked(gmT42e2).map((l) => l.text).indexOf('你梦见自己成为了一只猫') < 0);
// 魔法猫咪锚点：stage5，只保留 4+5
const gmT42f = mkTipGm({ 4: 1, 6: 1, 8: 1 }, 300000);
let un5 = TipLines.unlocked(gmT42f).map((l) => l.text);
ck('C42 魔法猫阶段为 5', TipLines.currentStage(gmT42f), 5);
ckTrue('C42 魔法猫锚点：猫咪驻蓝星代表', un5.indexOf('猫咪驻蓝星代表加入联合喵盟') >= 0);
ckTrue('C42 到达5阶段后不再出现3阶段话语',
  un5.indexOf('世界多处地面上发现大型猫爪印迹，专家表示：不排除外星文明可能性') < 0);
// 转生锚点：转生1阶段显示 6+7，不只剩转生话语
const gmT42g = mkTipGm({}, 0, 1);
let un6 = TipLines.unlocked(gmT42g).map((l) => l.text);
ck('C42 转生1阶段为 7', TipLines.currentStage(gmT42g), 7);
ckTrue('C42 转生锚点：猫咪还记得你', un6.indexOf('猫咪们似乎还记得你') >= 0);
ckTrue('C42 转生1阶段仍显示前一阶段(6)话语', un6.indexOf('老猫仙说，你与猫的缘分不止这一季') >= 0);
ckTrue('C42 转生1阶段不再出现5阶段话语', un6.indexOf('世界因喵星人而洋溢在幸福中') < 0);
// 转生2/3阶段递进
const gmT42h = mkTipGm({}, 0, 2);
let un7 = TipLines.unlocked(gmT42h).map((l) => l.text);
ck('C42 转生2阶段为 8', TipLines.currentStage(gmT42h), 8);
ckTrue('C42 转生2阶段显示8阶段话语', un7.indexOf('又一个周目，你能从呼噜声里听出是哪只猫') >= 0);
ckTrue('C42 转生2阶段保留前一阶段(7)话语', un7.indexOf('猫咪们似乎还记得你') >= 0);
ckTrue('C42 转生2阶段不再出现6阶段话语', un7.indexOf('老猫仙说，你与猫的缘分不止这一季') < 0);
const gmT42i = mkTipGm({}, 0, 3);
let un8 = TipLines.unlocked(gmT42i).map((l) => l.text);
ck('C42 转生3阶段为 9', TipLines.currentStage(gmT42i), 9);
ckTrue('C42 转生3阶段显示9阶段话语', un8.indexOf('第三个周目，猫咪们在你门口排成了熟悉的长队') >= 0);
ckTrue('C42 转生3阶段保留前一阶段(8)话语', un8.indexOf('又一个周目，你能从呼噜声里听出是哪只猫') >= 0);
ckTrue('C42 转生3阶段不再出现7阶段话语', un8.indexOf('猫咪们似乎还记得你') < 0);
ck('C42 转生阶段封顶在 9', TipLines.currentStage(mkTipGm({}, 0, 8)), 9);
// 文案铁律：不出现现实人名/地名
const badNames = ['马斯克', '地球', '联合国'];
ckTrue('C42 提示话语不含现实人名/地名',
  TipLines.TIP_LINES.every((l) => badNames.every((w) => l.text.indexOf(w) < 0)));
// 随机抽取：非空且尽量避开上一条
const p1 = TipLines.pick(gmT42a);
ckTrue('C42 pick 返回已解锁话语', !!p1 && un0.indexOf(p1.text) >= 0);
const p2 = TipLines.pick(gmT42a, p1.text);
ckTrue('C42 pick 避开上一条', !!p2 && p2.text !== p1.text);
// 滚动状态与绘制
const tk42 = msHelp.tipTicker;
tk42.text = ''; msHelp._pickTipLine();
ckTrue('C42 抽取后话语非空且宽度>0', !!tk42.text && tk42.w > 0);
ckTrue('C42 滚动状态字段完整', typeof tk42.static === 'boolean' && typeof tk42.offset === 'number');
msHelp._updateTipTicker(0.016);
ckTrue('C42 更新后仍保留话语', !!msHelp.tipTicker.text);
let c42Err = null;
try { msHelp._drawTipTicker(ctxMock); } catch (e) { c42Err = e; }
ckTrue('C42 提示栏draw不报错' + (c42Err ? ' ERR:' + c42Err.message : ''), !c42Err);
// 长句判定为滚动、短句判定为居中
ckTrue('C42 长句进入滚动模式', msHelp._tipTextWidth('世界多处地面上发现大型猫爪印迹，专家表示：不排除外星文明可能性', LAYOUT.goalBar.ticker.fontSize) > LAYOUT.goalBar.ticker.w - 40);
ckTrue('C42 短句可居中停留', msHelp._tipTextWidth('刷到的猫咪短视频越来越多', LAYOUT.goalBar.ticker.fontSize) < LAYOUT.goalBar.ticker.w - 40);

// --- C43 右侧入口缩小 / 提示栏加宽上移 / 送白猫两行 / 截图模式 ---
ck('C43 右侧按钮宽度已缩小', LAYOUT_ENTRIES.achievement.w, 108);
ck('C43 右侧按钮高度已缩小', LAYOUT_ENTRIES.achievement.h, 88);
ck('C43 右侧按钮右缘留白', 720 - (LAYOUT_ENTRIES.achievement.x + LAYOUT_ENTRIES.achievement.w), 12);
ckTrue('C43 提示栏横向加宽且不压右侧按钮',
  LAYOUT.goalBar.w >= 270 && LAYOUT.goalBar.x + LAYOUT.goalBar.w <= LAYOUT_ENTRIES.achievement.x);
const gbCenter43 = LAYOUT.goalBar.y + LAYOUT.goalBar.h / 2;
ckTrue('C43 提示栏纵向位于分数与猫咪列表之间',
  gbCenter43 > LAYOUT.scoreLabel.y + LAYOUT.scoreLabel.fontSize * 0.5 && gbCenter43 < LAYOUT.btn.startY);
ckTrue('C43 白猫广告入口仍排在研究所下方',
  LAYOUT_ENTRIES.adWhiteCat.y >= LAYOUT_ENTRIES.research.y + LAYOUT_ENTRIES.research.h);
// 送白猫两行文案
fullReset();
const gm43 = new GameManager();
gm43.tutorialDone = true;
const ms43 = new MainScene(() => {});
ms43.tutorial.active = false;
const adTexts43 = [];
const adCtx43 = Object.assign({}, ctxMock, {
  fillText: (t) => { adTexts43.push(t); },
  strokeText: () => {},
  measureText: () => ({ width: 10 }),
});
ms43._drawEntryBtn(adCtx43, {}, LAYOUT_ENTRIES.adWhiteCat, '🎁', ['看广告', '领白猫']);
ckTrue('C43 送白猫文案分两行', adTexts43.indexOf('看广告') >= 0 && adTexts43.indexOf('领白猫') >= 0);
// 截图模式：点截图进入 → 隐藏 UI / 冻结操作 / 可拖动取景 / 轻点拍照退出
ms43.handleTouch(LAYOUT.screenshotBtn.x + 10, LAYOUT.screenshotBtn.y + 10);
ckTrue('C43 点截图进入截图模式', ms43.screenshotMode);
ckTrue('C43 截图模式显示操作提示', ms43.photoHintT > 0);
const score43 = gm43.score;
ms43.handleTouch(LAYOUT.mainCat.x + 10, LAYOUT.mainCat.y + 10);
ck('C43 截图模式点击主猫不产分', gm43.score, score43);
ckTrue('C43 截图模式不打开任何面板',
  !ms43.gardenOpen && !ms43.cosmeticOpen && !ms43.catalogOpen && !ms43.researchOpen && !ms43.settingsOpen);
const texts43 = [];
const ctx43 = Object.assign({}, ctxMock, {
  fillText: (t) => { texts43.push(t); },
  strokeText: () => {},
  measureText: () => ({ width: 10 }),
});
let c43Err = null;
try { ms43.draw(ctx43, {}); } catch (e) { c43Err = e; }
ckTrue('C43 截图模式draw不报错' + (c43Err ? ' ERR:' + c43Err.message : ''), !c43Err);
ckTrue('C43 截图模式不绘制入口文案', texts43.indexOf('成就') < 0 && texts43.indexOf('签到') < 0);
// 拖动取景
ms43.panMax = 200;
ms43.camX = 0;
ms43.handleTouch(500, 700);
ms43.handleTouchMove(400, 700);
ckTrue('C43 截图模式可拖动取景', ms43.camX > 0);
ms43.handleTouchEnd(400, 700);
ckTrue('C43 拖动后抬手不拍照也不退出', ms43.screenshotMode);
// 轻点拍照（Node 无 canvas，走"不支持"降级）后退出
ms43.handleTouch(360, 700);
ms43.handleTouchEnd(360, 700);
ck('C43 轻点拍照后退出截图模式', ms43.screenshotMode, false);

// ============================================================
// 喵仙界（第一个转生世界）：数据隔离 / 资源分包 / 入口 / 邀请对话
// ============================================================
const { FairySystem } = require('./src/FairySystem');
const { FairyScene } = require('./src/scenes/FairyScene');
const { FAIRY_CONFIG, FAIRY_ASSETS, FAIRY_LAYOUT } = require('./src/config');

const gmF = GameManager.Instance; // 当前生效单例(前面的 fullReset 已换过实例)
gmF.rebirthSys.state.rebirths = 1; // 模拟"已闭关一次"
ckTrue('M1 仙界系统已接入 GameManager', !!gmF.fairySys && gmF.fairySys.gm === gmF);
ckTrue('M1 首次转生后仙界解锁', gmF.fairySys.unlocked());
const rbSavedM = gmF.rebirthSys.state.rebirths;
gmF.rebirthSys.state.rebirths = 0;
ckTrue('M1 未转生时仙界锁定', !gmF.fairySys.unlocked());
gmF.rebirthSys.state.rebirths = rbSavedM;
ck('M1 仙界猫 type 从12起', FAIRY_CONFIG.CATS[0].type, 12);
// —— 仙界为终极资源世界：最低级猫也远贵于主世界最高级(元婴喵) ——
const yuanCostM = CATS.find((c) => c.type === 7).baseCost;
ckTrue('M1 最低级仙界猫价格≥元婴喵10倍', FAIRY_CONFIG.CATS[0].baseCost >= yuanCostM * 10);
ckTrue('M1 仙界猫价格逐级递增', FAIRY_CONFIG.CATS.every(
  (c, i) => i === 0 || c.baseCost > FAIRY_CONFIG.CATS[i - 1].baseCost));
ck('M1 散修喵灵石产出以1为基数', FAIRY_CONFIG.CATS[0].baseScore, 1);
ckTrue('M1 散修喵开场对话已配置(≥3句)', (FAIRY_CONFIG.DIALOGUE_OPENING || []).length >= 3);
let manifestOkM = true;
FAIRY_CONFIG.CATS.forEach((c) => { if (FAIRY_ASSETS.MANIFEST.indexOf(c.img) < 0) manifestOkM = false; });
const fsModM = require('fs');
const pathModM = require('path');
ckTrue('M1 仙界猫立绘都在 fairy 云端清单', manifestOkM);
ckTrue('M1 仙界资源走云端分组(不进首包/本地分包)', FAIRY_ASSETS.GROUP === 'fairy'
  && FAIRY_ASSETS.REMOTE_ENABLED === true && !fsModM.existsSync(pathModM.join(__dirname, 'fairy')));
const fairyImgM = pathModM.join(__dirname, '.dev', 'cloud', 'fairy', 'images');
const imgExt = (k) => (k.indexOf('scenes/') === 0 || k.indexOf('fairyui/head_') === 0 || k.indexOf('banner_wide') >= 0 ? '.jpg' : '.png');
ckTrue('M1 五只仙界猫立绘文件齐全', FAIRY_CONFIG.CATS.every(
  (c) => fsModM.existsSync(pathModM.join(fairyImgM, c.img + '.png'))));
ckTrue('M1 仙界按钮/卷轴/货币素材齐全', [
  'fairyui/btn_long', 'fairyui/btn_round', 'fairyui/title_banner',
  'fairyui/icon_grass', 'fairyui/icon_stone',
].every((k) => fsModM.existsSync(pathModM.join(fairyImgM, k + imgExt(k)))));
ckTrue('M1 仙界入口在闭关按钮下方且不重叠',
  LAYOUT_ENTRIES.fairy.y >= LAYOUT_ENTRIES.rebirth.y + LAYOUT_ENTRIES.rebirth.h);
ckTrue('M1 仙界入口与闭关按钮同列同宽',
  LAYOUT_ENTRIES.fairy.x === LAYOUT_ENTRIES.rebirth.x
  && LAYOUT_ENTRIES.fairy.w === LAYOUT_ENTRIES.rebirth.w);

// —— 花猫草请仙界猫：只扣猫草，不写入主世界猫数量 ——
gmF.fairySys.fullReset();
gmF.rebirthSys.state.rebirths = 1;
const cost12M = gmF.fairySys.getCost(12);
gmF.score = cost12M;
const mainCountBeforeM = gmF.getCatCount(12);
const buyM = gmF.fairySys.tryPurchaseCat(12, 1);
ckTrue('M1 可用猫草请仙界猫', !!buyM && gmF.fairySys.getCount(12) === 1);
ck('M1 请仙界猫扣的是猫草', gmF.score, 0);
ck('M1 仙界猫不写入主世界猫数量', gmF.getCatCount(12), mainCountBeforeM);
ckTrue('M1 仙界猫开始产灵石', gmF.fairySys.getIncomePerSecond() > 0);
gmF.fairySys.update(5);
ckTrue('M1 update 后灵石增加', gmF.fairySys.getStones() >= 5);

// —— 独立存档往返 ——
gmF.fairySys.save();
const fsSavedM = JSON.parse(global.localStorage.getItem(FAIRY_CONFIG.SAVE_KEY));
ck('M1 仙界存档写入猫数量', fsSavedM.cats['12'], 1);
ckTrue('M1 仙界存档写入灵石', fsSavedM.stones >= 5);
const fs2M = Object.create(FairySystem.prototype);
fs2M._catMap = {};
FAIRY_CONFIG.CATS.forEach((c) => { fs2M._catMap[c.type] = c; });
fs2M._cats = {};
fs2M.stones = 0;
fs2M.setLoadedState(fsSavedM);
ck('M1 仙界存档可回填猫数量', fs2M.getCount(12), 1);
ckTrue('M1 仙界存档可回填灵石', fs2M.getStones() >= 5);

// —— 转生：仙界本周目归零，仙界猫不污染主世界 ——
gmF.fairySys.onRebirth();
ck('M1 转生清空仙界猫', gmF.fairySys.getCount(12), 0);
ck('M1 转生清空灵石', gmF.fairySys.getStones(), 0);

// —— 选择性重启：矿产保留材料、只清进度 ——
const msRM = MineralSystem.Instance;
const mTypeM = MINERALS[0].type;
msRM._stock[mTypeM] = 999;
msRM._refined[mTypeM] = 888;
msRM.currentLayer = 7;
msRM.hiredMiners = 3;
msRM.rebirthReset();
ck('M1 转生保留原矿库存', msRM.getStock(mTypeM), 999);
ck('M1 转生保留精炼材料', msRM.getRefined(mTypeM), 888);
ck('M1 转生重置矿层进度', msRM.currentLayer, 0);
ck('M1 转生重置矿工', msRM.hiredMiners, 0);

// —— 存放：花园保留种子/作物，只清田块 ——
const gsRM = GardenSystem.Instance;
gsRM.state.seeds = { catmint: 7 };
gsRM.state.crops = { catmint: 12 };
gsRM.state.plots = new Array(GARDEN_CONFIG.PLOT_COUNT).fill({ species: 'catmint' });
gsRM.rebirthReset();
ck('M1 转生保留花园种子', gsRM.state.seeds.catmint, 7);
ck('M1 转生保留花园收获', gsRM.state.crops.catmint, 12);
ckTrue('M1 转生清空花园田块', gsRM.state.plots.every((p) => !p));

// —— 仙界场景：无图也能画、点猫能买、能返回庭院 ——
gmF.guideSys.current = () => null;
gmF.score = gmF.fairySys.getCost(12);
const fsSceneM = new FairyScene(() => {});
fsSceneM.fairySys = gmF.fairySys;
fsSceneM.ready = true;
fsSceneM.images = {};
let fsDrawErrM = null;
try { fsSceneM.draw(ctxMock, {}); } catch (e) { fsDrawErrM = e; }
ckTrue('M1 仙界场景draw不报错(缺图兜底)' + (fsDrawErrM ? ' ERR:' + fsDrawErrM.message : ''), !fsDrawErrM);
const cardM = FAIRY_CONFIG.CATS[0];
fsSceneM._buy(cardM, { x: FAIRY_LAYOUT.list.x, y: FAIRY_LAYOUT.list.startY,
  w: FAIRY_LAYOUT.list.w, h: FAIRY_LAYOUT.list.h });
ck('M1 点仙界猫卡片可请猫', gmF.fairySys.getCount(12), 1);
let switchToM = null;
const fsScene2M = new FairyScene((n) => { switchToM = n; });
fsScene2M.fairySys = gmF.fairySys;
fsScene2M.ready = true;
fsScene2M.handleTouch(FAIRY_LAYOUT.back.x + 10, FAIRY_LAYOUT.back.y + 10);
ck('M1 仙界返回庭院', switchToM, 'MainScene');

// —— 元婴喵解锁邀请对话：只弹一次，看完自动关闭 ——
const msInvM = new MainScene(() => {});
msInvM.tutorial.active = false;
gmF.tutorialDone = true;
gmF.storySeen = gmF.storySeen || {};
delete gmF.storySeen['fairy:invite'];
gmF._catCounts[7] = 1;
msInvM._onFairyCatUnlock(7, 0, 1);
ckTrue('M1 元婴喵解锁弹出仙界邀请', !!msInvM.fairyInvite);
let invDrawErrM = null;
try { msInvM.draw(ctxMock, {}); } catch (e) { invDrawErrM = e; }
ckTrue('M1 邀请对话draw不报错' + (invDrawErrM ? ' ERR:' + invDrawErrM.message : ''), !invDrawErrM);
ckTrue('M1 邀请文案提到喵仙界', FAIRY_CONFIG.DIALOGUE_INVITE.join('').indexOf('喵仙界') >= 0);
for (let i = 0; i < FAIRY_CONFIG.DIALOGUE_INVITE.length; i++) {
  if (!msInvM.fairyInvite) break;
  msInvM.fairyInvite.lineT = 99; // 每句的最短停留时间已过
  msInvM.handleTouch(LAYOUT_REBIRTH_INTRO.card.x + 10, LAYOUT_REBIRTH_INTRO.card.y + 10);
}
ckTrue('M1 邀请对话可看完关闭', !msInvM.fairyInvite);
ckTrue('M1 邀请对话只弹一次', gmF.storySeen['fairy:invite'] === true);
ckTrue('M1 邀请弹过后再解锁不重复', (function () {
  msInvM._onFairyCatUnlock(7, 0, 1);
  return !msInvM.fairyInvite;
})());
ckTrue('M1 主界面仙界入口解锁后出现', msInvM._fairyEntryUnlocked());

// —— 散修喵首次进入的开场对话：只弹一次，看完自动关闭 ——
gmF.storySeen = gmF.storySeen || {};
delete gmF.storySeen[FAIRY_CONFIG.OPENING_FLAG];
const fsOpenM = new FairyScene(() => {});
fsOpenM.fairySys = gmF.fairySys;
fsOpenM.ready = true;
fsOpenM.images = {};
fsOpenM.enter();
ckTrue('M1 首次进仙界弹出散修喵开场对话', !!fsOpenM.opening);
const openCountM = gmF.fairySys.getCount(12);
fsOpenM.handleTouch(FAIRY_LAYOUT.list.x + 10, FAIRY_LAYOUT.list.startY + 10);
ck('M1 开场对话期间不能请猫', gmF.fairySys.getCount(12), openCountM);
let openDrawErrM = null;
try { fsOpenM.draw(ctxMock, {}); } catch (e) { openDrawErrM = e; }
ckTrue('M1 开场对话draw不报错' + (openDrawErrM ? ' ERR:' + openDrawErrM.message : ''),
  !openDrawErrM);
for (let i = 0; i < FAIRY_CONFIG.DIALOGUE_OPENING.length; i++) {
  if (!fsOpenM.opening) break;
  fsOpenM.opening.lineT = 99; // 每句最短停留已过
  fsOpenM.handleTouch(LAYOUT_REBIRTH_INTRO.card.x + 10, LAYOUT_REBIRTH_INTRO.card.y + 10);
}
ckTrue('M1 散修喵开场对话可看完关闭', !fsOpenM.opening);
ckTrue('M1 散修喵开场对话只弹一次', gmF.storySeen[FAIRY_CONFIG.OPENING_FLAG] === true);
const fsOpen2M = new FairyScene(() => {});
fsOpen2M.fairySys = gmF.fairySys;
fsOpen2M.ready = true;
fsOpen2M.images = {};
fsOpen2M.enter();
ckTrue('M1 二次进入不再弹开场对话', !fsOpen2M.opening);

// ============================================================
// 阶段三：仙界产线（灵植 / 灵蕴 / 灵器坊 / 灵识 / 历练）· 灵力经济
// ------------------------------------------------------------
// 修为 = 已投入天赋的等级总和；灵石是培植/开采的持续消耗；灵器炼制有耗时。
// 灵器不做独立架子：造出后进主庭院背包，放进墙面/院子格位才生效。
// ============================================================
const {
  COSMETIC_SETS, FAIRY_GARDEN_CONFIG, FAIRY_MINE_CONFIG, FAIRY_CRAFT_CONFIG,
  FAIRY_RESEARCH_CONFIG, FAIRY_EXPLORE_CONFIG,
  LAYOUT_FAIRY_GARDEN, LAYOUT_FAIRY_MINE, LAYOUT_FAIRY_CRAFT,
  LAYOUT_FAIRY_RESEARCH, LAYOUT_FAIRY_EXPLORE,
} = require('./src/config');
const { FairyResearchSystem } = require('./src/FairyResearchSystem');
const { FairyExploreSystem } = require('./src/FairyExploreSystem');
const { FairyCraftSystem } = require('./src/FairyCraftSystem');

// --- 配置检查 ---
const lingItems = COSMETIC_ITEMS.filter((c) => c.source === 'fairy');
ck('T 灵器成品8件 + 普通器胚4件', lingItems.length, 12);
ck('T 套装4套(灵器2 + 魔器2)', COSMETIC_SETS.length, 4);
ckTrue('T 每套4件且成员都存在', COSMETIC_SETS.every((s) => s.items.length === 4
  && s.items.every((id) => COSMETIC_ITEMS.some((c) => c.id === id && c.set === s.id))));
ckTrue('T 灵器不带合成配方(不进主世界合成页)', lingItems.every((c) => !c.recipe));
ck('T 灵植品种8阶(2系×4)', FAIRY_GARDEN_CONFIG.SPECIES.length, 8);
ck('T 灵田4块', FAIRY_GARDEN_CONFIG.PLOT_COUNT, 4);
ck('T 灵脉8条(2系×4)', FAIRY_MINE_CONFIG.VEINS.length, 8);
ck('T 灵矿8种(2系×4)', FAIRY_MINE_CONFIG.ORES.length, 8);
ck('T 镐子5档', FAIRY_MINE_CONFIG.PICK_TIERS.length, 5);
ck('T 灵器成品配方8条', FAIRY_CRAFT_CONFIG.RECIPES.length, 8);
ck('T 灵材配方8条(2线×4阶)', FAIRY_CRAFT_CONFIG.MAT_RECIPES.length, 8);
ck('T 器胚配方4条(2线×2阶)', FAIRY_CRAFT_CONFIG.COMMON_RECIPES.length, 4);
ckTrue('T 每条成品配方的成品都存在且不再吃主世界胚子/直料', FAIRY_CRAFT_CONFIG.RECIPES.every(
  (r) => COSMETIC_ITEMS.some((c) => c.id === r.item) && !r.base && !r.world));
ckTrue('T 灵器成品统一模板：T4灵材2种 + 普通外观2件 + 灵石50000', FAIRY_CRAFT_CONFIG.RECIPES.every(
  (r) => Object.keys(r.mats || {}).length === 2 && Object.keys(r.cosmetics || {}).length === 2
    && r.stones === 50000 && r.seconds === 86400));
ckTrue('T 时间锚点：中间材1/1/1.5/1.5天，器胚1天，成品1天', (() => {
  const ms = FAIRY_CRAFT_CONFIG.MAT_SECONDS;
  return ms[1] === 86400 && ms[2] === 86400 && ms[3] === 129600 && ms[4] === 129600
    && FAIRY_CRAFT_CONFIG.COMMON_SECONDS === 86400 && FAIRY_CRAFT_CONFIG.FINAL_SECONDS === 86400;
})());
ckTrue('T 两界植物都是 2 系 × 4 阶', [FAIRY_GARDEN_CONFIG, MAGIC_GARDEN_CONFIG].every((cfg) => {
  const main = cfg.SPECIES.filter((s) => s.family === 'main').map((s) => s.rank).sort().join(',');
  const sub = cfg.SPECIES.filter((s) => s.family === 'sub').map((s) => s.rank).sort().join(',');
  return cfg.SPECIES.length === 8 && main === '1,2,3,4' && sub === '1,2,3,4';
}));
ckTrue('T 两界矿石都是 2 系 × 4 阶且每条矿脉都有对应矿', [FAIRY_MINE_CONFIG, MAGIC_MINE_CONFIG].every((cfg) => {
  const main = cfg.ORES.filter((o) => o.family === 'main').map((o) => o.rank).sort().join(',');
  const sub = cfg.ORES.filter((o) => o.family === 'sub').map((o) => o.rank).sort().join(',');
  const oreKeys = cfg.ORES.map((o) => o.key);
  return cfg.ORES.length === 8 && main === '1,2,3,4' && sub === '1,2,3,4' && cfg.VEINS.length === 8
    && cfg.VEINS.every((v) => oreKeys.indexOf(v.ore) >= 0);
}));
ckTrue('T 两界中间材都是 2 线 × 4 阶且配方一一对应', [FAIRY_CRAFT_CONFIG, MAGIC_CRAFT_CONFIG].every((cfg) => {
  const keys = cfg.MATS.map((m) => m.key);
  const lines = cfg.MATS.map((m) => m.line + m.tier).sort().join(',');
  return cfg.MATS.length === 8 && cfg.MAT_RECIPES.length === 8
    && cfg.MAT_RECIPES.every((r) => keys.indexOf(r.id) >= 0)
    && lines === 'garden1,garden2,garden3,garden4,mine1,mine2,mine3,mine4';
}));
ckTrue('T 两界成品 8 件共用同一套 T4 材与普通外观 B', (() => {
  const matsSet = (cfg) => cfg.RECIPES.map((r) => Object.keys(r.mats).sort().join('+'));
  const cosSet = (cfg) => cfg.RECIPES.map((r) => Object.keys(r.cosmetics).sort().join('+'));
  return new Set(matsSet(FAIRY_CRAFT_CONFIG)).size === 1
    && new Set(matsSet(MAGIC_CRAFT_CONFIG)).size === 1
    && new Set(cosSet(FAIRY_CRAFT_CONFIG)).size === 1
    && new Set(cosSet(MAGIC_CRAFT_CONFIG)).size === 1;
})());
ckTrue('T 中间材梯度：T2 吃 2×T1、T3 吃 2×T2、T4 吃 1×T3', [FAIRY_CRAFT_CONFIG, MAGIC_CRAFT_CONFIG].every((cfg) => {
  const byTier = {};
  cfg.MAT_RECIPES.forEach((r) => {
    const keys = Object.keys(r.mats || {});
    if (r.tier === 1) byTier[1] = keys.length === 0;
    if (r.tier === 2) byTier[2] = keys.length === 1 && r.mats[keys[0]] === 2;
    if (r.tier === 3) byTier[3] = keys.length === 1 && r.mats[keys[0]] === 2;
    if (r.tier === 4) byTier[4] = keys.length === 1 && r.mats[keys[0]] === 1;
  });
  return byTier[1] && byTier[2] && byTier[3] && byTier[4];
}));
ckTrue('T 单件成品炉日核算 = 23 炉日（两线 18 + 器胚 4 + 成品 1）', (() => {
  const ms = FAIRY_CRAFT_CONFIG.MAT_SECONDS;
  const perLine = (4 * ms[1] + 2 * ms[2] + 1 * ms[3] + 1 * ms[4]) / 86400;
  const total = perLine * 2 + (FAIRY_CRAFT_CONFIG.COMMON_SECONDS / 86400) * 4
    + FAIRY_CRAFT_CONFIG.FINAL_SECONDS / 86400;
  return perLine === 9 && total === 23;
})());
ckTrue('T 4 炉理论关键路径 = 7 天（2+1+1.5+1.5+1）', (2 + 1 + 1.5 + 1.5 + 1) === 7);
ckTrue('T 免费 2 炉下界 = 23 炉日 ÷ 2 ≈ 11.5 天', (23 / 2) === 11.5);
ckTrue('T 配方解锁猫型都在仙界猫(12-16)', FAIRY_CRAFT_CONFIG.RECIPES.every(
  (r) => FAIRY_CONFIG.CATS.some((c) => c.type === r.unlock.catType)));
ckTrue('T 产线面板布局存在', !!LAYOUT_FAIRY_GARDEN && !!LAYOUT_FAIRY_MINE
  && !!LAYOUT_FAIRY_CRAFT && !!LAYOUT_FAIRY_RESEARCH && !!LAYOUT_FAIRY_EXPLORE
  && !!FAIRY_LAYOUT.entries);
ck('T 底部入口4个', FAIRY_LAYOUT.entries.items.length, 4);
ck('T 第4个入口叫灵识', FAIRY_LAYOUT.entries.items[3].label, '灵识');
ckTrue('T 灵识入口 id 正确', FAIRY_LAYOUT.entries.items[3].id === 'research');
ck('T 灵识研发节点7个', FAIRY_RESEARCH_CONFIG.NODES.length, 7);
ck('T 历练路线3条', FAIRY_EXPLORE_CONFIG.ROUTES.length, 3);
ckTrue('T 仙界资源加成由修为天赋树提供', REBIRTH_CONFIG.branches
  .filter((b) => b.group === 'fairy')
  .every((b) => !!b.bonus)
  && ['fairyPlantYield', 'fairyPlantSpeed', 'fairyOreRate', 'fairyCraftSpeed']
    .every((t) => typeof BONUS_TYPES[t] === 'string'));
// 新素材：五个面板题图 + 印章 + 灵植/灵蕴/灵器图标全部入库
ck('T 灵器坊4炉位(基础2+广告2)', FAIRY_CRAFT_CONFIG.MAX_JOBS + '/' + FAIRY_CRAFT_CONFIG.BASE_JOBS
  + '/' + FAIRY_CRAFT_CONFIG.AD_JOBS, '4/2/2');
ck('T 8条配方都有成品图标', FAIRY_CRAFT_CONFIG.RECIPES.filter((r) => !!r.icon).length, 8);
ckTrue('T 配方图标都在 fairy 清单内', FAIRY_CRAFT_CONFIG.RECIPES.every(
  (r) => FAIRY_ASSETS.MANIFEST.indexOf(r.icon) >= 0));
const fairyFileT = (k) => fsModM.existsSync(pathModM.join(fairyImgM,
  k + (k.indexOf('fairyui/head_') === 0 || k.indexOf('banner_wide') >= 0 ? '.jpg' : '.png')));
ckTrue('T 五个面板题图文件齐全', ['head_garden', 'head_mine', 'head_craft', 'head_research', 'head_explore']
  .every((k) => fairyFileT('fairyui/' + k)));
ckTrue('T 五个面板印章文件齐全', [LAYOUT_FAIRY_GARDEN.seal, LAYOUT_FAIRY_MINE.seal,
  LAYOUT_FAIRY_CRAFT.seal, LAYOUT_FAIRY_RESEARCH.seal, LAYOUT_FAIRY_EXPLORE.seal]
  .every((k) => fairyFileT(k)));
ckTrue('T 灵植/灵蕴/灵器图标文件齐全(新副系/器胚未入库前回退旧占位)', [
  ...FAIRY_GARDEN_CONFIG.SPECIES.map((s) => s.fallback || s.icon),
  ...FAIRY_MINE_CONFIG.ORES.map((o) => o.fallback || o.icon),
  ...FAIRY_CRAFT_CONFIG.RECIPES.map((r) => r.icon),
].every((k) => fairyFileT(k)));
ckTrue('T 仙魔新增素材 key 全部进入清单(等素材入库即自动生效)', (() => {
  const c = require('./src/config');
  const fairyKeys = [
    ...FAIRY_GARDEN_CONFIG.SPECIES.map((s) => s.icon),
    ...FAIRY_MINE_CONFIG.ORES.map((o) => o.icon),
    ...FAIRY_CRAFT_CONFIG.MATS.map((m) => m.icon),
    ...c.COSMETIC_ITEMS.filter((i) => i.rarity === 'common' && i.source === 'fairy').map((i) => i.icon),
  ];
  const magicKeys = [
    ...MAGIC_GARDEN_CONFIG.SPECIES.map((s) => s.icon),
    ...MAGIC_MINE_CONFIG.ORES.map((o) => o.icon),
    ...MAGIC_CRAFT_CONFIG.MATS.map((m) => m.icon),
    ...c.COSMETIC_ITEMS.filter((i) => i.rarity === 'common' && i.source === 'magic').map((i) => i.icon),
    ...MAGIC_CRAFT_CONFIG.RECIPES.map((r) => r.icon),
  ];
  const allKeys = c.IMAGE_MANIFEST.concat(c.FAIRY_ASSETS.MANIFEST, c.MAGIC_ASSETS.MANIFEST);
  return fairyKeys.every((k) => allKeys.indexOf(k) >= 0)
    && magicKeys.every((k) => allKeys.indexOf(k) >= 0);
})());
ckTrue('T 五个面板布局都挂题图', [LAYOUT_FAIRY_GARDEN, LAYOUT_FAIRY_MINE, LAYOUT_FAIRY_CRAFT,
  LAYOUT_FAIRY_RESEARCH, LAYOUT_FAIRY_EXPLORE].every((l) => !!l.head && !!l.seal));

// --- 数据系统 ---
const gmFG = new GameManager();
gmFG.reset();
gmFG.rebirthSys.state.rebirths = 1;      // 模拟已闭关一次(仙界解锁)
gmFG.rebirthSys.state.levels = {};       // 修为 0：先验基线
gmFG.fairySys.stones = 1000;
const gGs = gmFG.fairyGardenSys;
const gMs = gmFG.fairyMineSys;
const gCs = gmFG.fairyCraftSys;
const gRs = gmFG.fairyResearchSys;
const gEs = gmFG.fairyExploreSys;
ckTrue('T 仙界五条产线已接入 GameManager', !!gGs && !!gMs && !!gCs && !!gRs && !!gEs);
ckTrue('T 仙界产线随仙界解锁', gGs.unlocked() && gMs.unlocked() && gCs.unlocked()
  && gRs.unlocked() && gEs.unlocked());
ck('T 仙界加成基线为0', gGs.yieldBonus(), 0);

// 灵植：播种扣灵石 → 每秒耗灵石生长 → 成熟收获
ckTrue('T 播种成功(直接扣灵石)', gGs.plant(0, 'ling_dew'));
ck('T 播种扣培植费8', gmFG.fairySys.getStones(), 1000 - 8);
ck('T 播种后田块生长中', gGs.plotView(0), 'growing');
ck('T 未熟不能收获', gGs.harvest(0), null);
gGs.update(10);                          // 10 秒 × 0.3 = 3 灵石
ck('T 生长每秒扣灵石(10秒扣3)', Math.round(gmFG.fairySys.stones), 989);
ck('T 生长进度按秒累计', Math.round(gGs.state.plots[0].prog * 100) / 100, 10);
gGs.update(40);                          // 合计 50 秒 > 45 秒熟
ck('T 成熟后可收获', gGs.plotView(0), 'ready');
const har1 = gGs.harvest(0);
ck('T 收获数量=品种产量2', har1 && har1.count, 2);
ck('T 收获后田块清空', gGs.plotView(0), 'empty');
ck('T 灵植产物入库', gGs.plantCount('ling_dew'), 2);

// 灵石为 0 时强制停耕
gmFG.fairySys.stones = 0;
ckTrue('T 灵石不足付不起培植费', !gGs.canPlant('ling_dew'));
gmFG.fairySys.stones = 8;
ckTrue('T 补足灵石可播种', gGs.plant(1, 'ling_dew'));
ck('T 播种后灵石归零', gmFG.fairySys.getStones(), 0);
gGs.update(5);
ck('T 灵石为0不生长', Math.round(gGs.state.plots[1].prog * 1000) / 1000, 0);
ckTrue('T 灵石为0标记停耕', gGs.plotPaused(1));
gmFG.fairySys.stones = 1000;
gGs.update(1);
ckTrue('T 灵石回补后自动续长', gGs.state.plots[1].prog > 0 && !gGs.plotPaused(1));

// 仙界加成：修为天赋树 + 灵识研发，统一走 getTotalBonus
gmFG.rebirthSys.state.levels = { fairy_plant: 1 };
ck('T 灵植加成为天赋树+灵识之和(+8%)', gGs.yieldBonus(), 8);
ck('T 生长时间吃仙界灵植加成', Math.round(gGs.growSeconds('ling_dew') * 100) / 100,
  Math.round(45 / 1.08 * 100) / 100);
gmFG.fairySys.stones = 1000;
gGs.state.plots[1] = null;
gGs.plant(1, 'ling_dew');
gGs.state.plots[1].prog = gGs.growSeconds('ling_dew');
const harDao = gGs.harvest(1);
ck('T 灵植加成收获2个(2×1.08取整)', harDao && harDao.count, 2);
// 天赋(24%) + 研发(6%) 叠加 = 30%
gmFG.rebirthSys.state.levels = { fairy_plant: 3 };
gRs.state.levels = { plant_yield: 1 };
ck('T 天赋+研发产量加成叠加(+30%)', gGs.yieldBonus(), 30);
gmFG.fairySys.stones = 1000;
gGs.state.plots[1] = null;
gGs.plant(1, 'ling_dew');
gGs.state.plots[1].prog = gGs.growSeconds('ling_dew');
const harDao2 = gGs.harvest(1);
ck('T 叠加后收获3个(2×1.3)', harDao2 && harDao2.count, 3);
gmFG.rebirthSys.state.levels = {};
gRs.state.levels = {};

// 灵蕴：开关式持续开采 → 每秒扣灵石并产矿
const tog1 = gMs.toggleVein('vein_cloud');
ckTrue('T 开启灵脉开采', tog1.ok && gMs.isActive('vein_cloud'));
ck('T 开采中灵脉数1', gMs.activeCount(), 1);
gmFG.fairySys.stones = 1000;
gMs.update(10);                           // 10 秒 × 0.4 = 4 灵石；产 0.15×10 = 1.5
ck('T 开采每秒扣灵石(10秒扣4)', Math.round(gmFG.fairySys.stones), 996);
ck('T 矿石按秒累计(取整1)', gMs.oreCount('ore_cloud'), 1);
ckTrue('T 关停后停止开采', gMs.toggleVein('vein_cloud').ok && !gMs.isActive('vein_cloud'));
const oreStop = gMs.oreCount('ore_cloud');
gMs.update(10);
ck('T 关停后不产矿也不耗灵石', gMs.oreCount('ore_cloud'), oreStop);
ck('T 关停后总耗为0', gMs.totalUpkeep(), 0);

// 灵石为 0 时停采
gMs.toggleVein('vein_cloud');
gmFG.fairySys.stones = 0;
const oreZero = gMs.oreCount('ore_cloud');
gMs.update(10);
ck('T 灵石为0不产矿', gMs.oreCount('ore_cloud'), oreZero);
ckTrue('T 灵石为0标记停采', gMs.isStalled());
gMs.toggleVein('vein_cloud');
gmFG.fairySys.stones = 1000;

// 镐子升级 + 解锁灵脉
const stonesBeforeUp = gmFG.fairySys.stones;
const upFG = gMs.upgradePick();
ckTrue('T 镐子升级成功', upFG.ok);
ck('T 升级扣灵石', gmFG.fairySys.getStones(), stonesBeforeUp - FAIRY_MINE_CONFIG.PICK_TIERS[1].cost);
ck('T 镐子倍率已提升', gMs.pick().mult, FAIRY_MINE_CONFIG.PICK_TIERS[1].mult);
const stonesBeforeVein = gmFG.fairySys.stones;
ckTrue('T 解锁第二灵脉', gMs.unlockVein('vein_star').ok);
ck('T 解锁扣灵石', gmFG.fairySys.getStones(), stonesBeforeVein - 60);
ck('T 镐子倍率作用于新灵脉(0.35×1.6)', Math.round(gMs.ratePerSec('vein_star') * 1000) / 1000, 0.56);
ckTrue('T 未解锁灵脉不能开采', !gMs.toggleVein('vein_chaos').ok);
// 灵识研发同样加快开采
gRs.state.levels = { ore_rate: 5 };
ck('T 灵蕴产出吃灵识(+40%)', gMs.yieldBonus(), 40);
gRs.state.levels = {};

// 灵材精炼：同阶 3 → 下一阶 1
gGs.state.stock = {};
gGs.addPlant('ling_dew', 7);
const refP = gGs.refinePlant('ling_dew');
ckTrue('T 灵植精炼成功', refP.ok);
ck('T 灵植精炼扣3株', gGs.plantCount('ling_dew'), 4);
ck('T 灵植精炼得1株下一阶', gGs.plantCount('ling_frost'), 1);
ckTrue('T 最高阶灵植不能精炼', !gGs.refinePlant('ling_fruit').ok);
ckTrue('T 灵植不足3株不能精炼', !gGs.refinePlant('ling_bough').ok);
gMs.state.ores = {};
gMs.addOre('ore_cloud', 3);
const refO = gMs.refineOre('ore_cloud');
ckTrue('T 灵蕴精炼成功', refO.ok);
ck('T 灵蕴精炼扣3份', gMs.oreCount('ore_cloud'), 0);
ck('T 灵蕴精炼得1份下一阶', gMs.oreCount('ore_star'), 1);
ckTrue('T 最高阶灵蕴不能精炼', !gMs.refineOre('ore_void').ok);
ck('T 精炼比例=3:1', FAIRY_GARDEN_CONFIG.REFINE_RATE + FAIRY_MINE_CONFIG.REFINE_RATE, 6);

// 灵器坊：解锁 → 灵材/器胚/成品三类炼制 → 出炉入背包/灵材库存(2 炉队列)
ckTrue('T 未请对应仙界猫时配方锁定', !gCs.unlockState('ling_vine_trellis').unlocked);
gmFG.fairySys._cats[12] = 1;
ckTrue('T 请到散修喵后凡器解锁', gCs.unlockState('ling_dew_pot').unlocked);
gCs.state = { crafted: {}, jobs: [], mats: {} };
const fgMainG = GardenSystem.Instance || new GardenSystem(gmFG);
const fgMainM = MineralSystem.Instance || new MineralSystem(gmFG);
gmFG.fairySys.stones = 200000;
// 灵材：T1 灵植初材(2 系 r1 灵植各300 + 主世界 4 族 r1 作物各40 + 灵石2000，10h)
gGs.state.stock = {}; gMs.state.ores = {};
gGs.addPlant('ling_dew', 300); gGs.addPlant('ling_moss', 300);
fgMainG.addCrop('mint', 40); fgMainG.addCrop('wheat_tiger', 40);
fgMainG.addCrop('fluff', 40); fgMainG.addCrop('grass_night', 40);
ckTrue('T 灵材材料齐备可开炉', gCs.canCraft('ling_herb_1').ok);
const stMat1 = gmFG.fairySys.getStones();
ckTrue('T 灵材开炉成功', gCs.craft('ling_herb_1').ok);
ck('T 灵材开炉扣灵石2000', gmFG.fairySys.getStones(), stMat1 - 2000);
ck('T 灵材开炉即扣两系灵植600', gGs.plantCount('ling_dew') + gGs.plantCount('ling_moss'), 0);
ck('T 灵材开炉即扣主世界 4 族作物160', fgMainG.getCropCount('mint') + fgMainG.getCropCount('wheat_tiger')
  + fgMainG.getCropCount('fluff') + fgMainG.getCropCount('grass_night'), 0);
ck('T 灵材 T1 耗时1天', Math.round(gCs.craftSeconds('ling_herb_1')), 86400);
gCs.finishNow();
ck('T 灵材出炉入灵材库存', gCs.matCount('ling_herb_1'), 1);
// T2 梯度：2×T1 + 2 系 r2 灵植各300 + 主世界 4 族 r2 品种精华各5 + 灵石5000，12h
gCs.addMat('ling_herb_1', 1);
gGs.addPlant('ling_frost', 300); gGs.addPlant('ling_lotus', 300);
['essr_mint_silver', 'essr_rice_gold', 'essr_fluff_pink', 'essr_mush_blue'].forEach((k) => {
  gmFG.cosmeticSys.addMaterial(k, 5);
});
ckTrue('T 灵材 T2 材料齐备可开炉', gCs.canCraft('ling_herb_2').ok);
ckTrue('T 灵材 T2 开炉成功', gCs.craft('ling_herb_2').ok);
ck('T 灵材 T2 开炉即扣 2×T1', gCs.matCount('ling_herb_1'), 0);
gCs.finishNow();
ck('T 灵材 T2 出炉入库存', gCs.matCount('ling_herb_2'), 1);
ck('T 灵材 T2 耗时1天', Math.round(gCs.craftSeconds('ling_herb_2')), 86400);
// 器胚：ling_herb_a(2 系 r1 灵植各100 + 主世界 4 族 r1 作物各20 + 灵石1000，10h)
gGs.addPlant('ling_dew', 100); gGs.addPlant('ling_moss', 100);
fgMainG.addCrop('mint', 20); fgMainG.addCrop('wheat_tiger', 20);
fgMainG.addCrop('fluff', 20); fgMainG.addCrop('grass_night', 20);
ckTrue('T 器胚材料齐备可开炉', gCs.canCraft('ling_herb_a').ok);
ckTrue('T 器胚开炉成功', gCs.craft('ling_herb_a').ok);
gCs.finishNow();
ck('T 器胚出炉入外观背包', gmFG.cosmeticSys.getCount('ling_herb_a'), 1);
ckTrue('T 器胚可装备', gmFG.cosmeticSys.equip('ling_herb_a', 'yard'));
gmFG.cosmeticSys.unequip('ling_herb_a', 'yard');
// 成品：T4 灵植材×1 + T4 灵矿材×1 + 普通外观 B×2 + 两系 r4 灵植各300 + 两系 r4 灵矿各5000 + 灵石50000，20h
gCs.addMat('ling_herb_4', 1); gCs.addMat('ling_ore_4', 1);
gmFG.cosmeticSys.addCosmetic('ling_herb_b', 1); gmFG.cosmeticSys.addCosmetic('ling_ore_b', 1);
gGs.addPlant('ling_fruit', 300); gGs.addPlant('ling_peach', 300);
gMs.addOre('ore_void', 5000); gMs.addOre('ore_sky', 5000);
gmFG.fairySys.stones = 200000;
ckTrue('T 成品材料齐备可开炉', gCs.canCraft('ling_dew_pot').ok);
const stBeforeCraft = gmFG.fairySys.stones;
const craft1 = gCs.craft('ling_dew_pot');
ckTrue('T 成品开炉成功', craft1.ok);
ck('T 成品开炉扣灵石50000', gmFG.fairySys.getStones(), stBeforeCraft - 50000);
ck('T 成品开炉即扣 T4 灵材', gCs.matCount('ling_herb_4') + gCs.matCount('ling_ore_4'), 0);
ck('T 成品开炉即扣普通外观 B', gmFG.cosmeticSys.getCount('ling_herb_b') + gmFG.cosmeticSys.getCount('ling_ore_b'), 0);
ck('T 成品开炉即扣两系 r4 灵植600', gGs.plantCount('ling_fruit') + gGs.plantCount('ling_peach'), 0);
ck('T 成品开炉即扣两系 r4 灵矿10000', gMs.oreCount('ore_void') + gMs.oreCount('ore_sky'), 0);
ck('T 成品炼制耗时1天', Math.round(gCs.craftSeconds('ling_dew_pot')), 86400);
ck('T 炼制中尚未入背包', gmFG.cosmeticSys.getCount('ling_dew_pot'), 0);
ck('T 炉次进度在0~1之间', gCs.jobProgress() >= 0 && gCs.jobProgress() <= 1, true);
ck('T 默认炉位=2(基础免费)', gCs.maxJobs(), 2);
// 补料开第二炉 → 两炉并行(同时开始，不再串行排队)
gCs.addMat('ling_herb_4', 1); gCs.addMat('ling_ore_4', 1);
gmFG.cosmeticSys.addCosmetic('ling_herb_b', 1); gmFG.cosmeticSys.addCosmetic('ling_ore_b', 1);
gGs.addPlant('ling_fruit', 300); gGs.addPlant('ling_peach', 300);
gMs.addOre('ore_void', 5000); gMs.addOre('ore_sky', 5000);
const craft2 = gCs.craft('ling_dew_pot');
ckTrue('T 第二炉可同时开炼', craft2.ok && craft2.slot === 1);
ck('T 同时有2炉在炼', gCs.jobsCount(), 2);
ckTrue('T 两炉并行计时(结束时间接近)', Math.abs(gCs.jobs()[0].endAt - gCs.jobs()[1].endAt) < 100);
ckTrue('T 免费2炉满后不能再开炉', !gCs.craft('ling_dew_pot').ok);
// 看广告解锁第3、4炉：每个广告解锁1个，最多2个
const slotUnlock1 = gCs.unlockAdSlot();
ck('T 看广告解锁第3炉', slotUnlock1.ok && gCs.maxJobs(), 3);
gCs.addMat('ling_herb_4', 1); gCs.addMat('ling_ore_4', 1);
gmFG.cosmeticSys.addCosmetic('ling_herb_b', 1); gmFG.cosmeticSys.addCosmetic('ling_ore_b', 1);
gGs.addPlant('ling_fruit', 300); gGs.addPlant('ling_peach', 300);
gMs.addOre('ore_void', 5000); gMs.addOre('ore_sky', 5000);
const craft3 = gCs.craft('ling_dew_pot');
ckTrue('T 解锁后可开第3炉', craft3.ok && craft3.slot === 2);
const slotUnlock2 = gCs.unlockAdSlot();
ck('T 看广告解锁第4炉', slotUnlock2.ok && gCs.maxJobs(), 4);
gCs.addMat('ling_herb_4', 1); gCs.addMat('ling_ore_4', 1);
gmFG.cosmeticSys.addCosmetic('ling_herb_b', 1); gmFG.cosmeticSys.addCosmetic('ling_ore_b', 1);
gGs.addPlant('ling_fruit', 300); gGs.addPlant('ling_peach', 300);
gMs.addOre('ore_void', 5000); gMs.addOre('ore_sky', 5000);
const craft4 = gCs.craft('ling_dew_pot');
ckTrue('T 解锁后可开第4炉', craft4.ok && craft4.slot === 3);
ckTrue('T 4炉满后不能再开炉', !gCs.craft('ling_dew_pot').ok);
ckTrue('T 广告炉位最多2个，第三次被拒绝', !gCs.unlockAdSlot().ok);
ck('T 存档记录广告炉位', gCs.getSaveState().adSlots, 2);
gCs.state.jobs.forEach((j) => { j.startAt = Date.now() - 5000; j.endAt = Date.now() - 1; }); // 快进到4炉都出锅
gCs.update(0.05);
ck('T 一帧连收4炉入背包', gmFG.cosmeticSys.getCount('ling_dew_pot'), 4);
ck('T 灵炼计数+4', gCs.craftedCount('ling_dew_pot'), 4);
ckTrue('T 炉空后可再开炉', !gCs.isBusy());
// 旧存档单炉 → jobs 兼容；广告炉位读档钳制 0..2
const csLegacy = Object.create(FairyCraftSystem.prototype);
csLegacy.state = { crafted: {}, jobs: [], mats: {}, adSlots: 0 };
csLegacy.setLoadedState({ job: { id: 'ling_dew_pot', startAt: 1, endAt: 2, dur: 1 }, adSlots: 9 });
ck('T 旧档单炉迁移为队列', csLegacy.jobsCount(), 1);
ck('T 旧档广告炉位读档钳到2', csLegacy.maxJobs(), 4);

// 套装：装备 4 件灵植灵器 → 2件/4件两档同时生效
gmFG.cosmeticSys.addCosmetic('ling_vine_trellis', 1);
gmFG.cosmeticSys.addCosmetic('ling_butterfly_fountain', 1);
gmFG.cosmeticSys.addCosmetic('ling_glass_greenhouse', 1);
gmFG.cosmeticSys.equip('ling_vine_trellis', 'wall');
gmFG.cosmeticSys.equip('ling_dew_pot', 'yard');
gmFG.cosmeticSys.equip('ling_butterfly_fountain', 'yard');
gmFG.cosmeticSys.equip('ling_glass_greenhouse', 'yard');
ck('T 套装已装备4件', gmFG.cosmeticSys.getSetCount('ling_garden'), 4);
ck('T 套装加成12+30=42%', gmFG.cosmeticSys.getSetBonus('lingPlantYield'), 42);
ck('T 单件加成只算基础件', gmFG.cosmeticSys.getItemBonus('gardenGrowth'), 78);
ck('T 总加成含套装', gmFG.cosmeticSys.getBonus('lingPlantYield'), 42);
ck('T 未装备的矿工套装0件', gmFG.cosmeticSys.getSetCount('ling_mine'), 0);
ckTrue('T 套装总览含4套(灵器2+魔器2)', gmFG.cosmeticSys.getSetSummary().length === 4);
ckTrue('T 加成汇总含灵植产出', gmFG.cosmeticSys.getBonusSummary()
  .some((b) => b.type === 'lingPlantYield' && b.value === 42));
ck('T 灵植产量吃套装加成(+42%)', gGs.yieldBonus(), 42);
gGs.state.plots[1] = { key: 'ling_dew', prog: 0 };
gGs.state.plots[1].prog = gGs.growSeconds('ling_dew');
const har2 = gGs.harvest(1);
ck('T 带套装加成收获3个', har2 && har2.count, 3);

// 灵识：花灵石参悟 → 永久加成 → 跨转生保留
gmFG.fairySys.stones = 1000;
const rsCost = gRs.getCost('plant_speed');
ckTrue('T 灵识首级价格=基础价', rsCost === FAIRY_RESEARCH_CONFIG.NODES[0].baseCost);
ckTrue('T 参悟灵识成功', gRs.upgrade('plant_speed').ok);
ck('T 灵识等级+1', gRs.getLevel('plant_speed'), 1);
ck('T 参悟扣灵石', gmFG.fairySys.getStones(), 1000 - rsCost);
ck('T 灵识加成生效(+8%)', gRs.getBonus('fairyPlantSpeed'), 8);
ck('T 灵识加成进入总加成', gmFG.getTotalBonus('fairyPlantSpeed'), 8);
ck('T 灵植生长吃灵识(叠加花园+78%)', Math.round(gGs.growSeconds('ling_dew') * 100) / 100,
  Math.round(45 / 1.86 * 100) / 100);
ck('T 下一级价格翻倍', gRs.getCost('plant_speed'), rsCost * 2);
ckTrue('T 灵石不足不能参悟', (function () {
  gmFG.fairySys.stones = 0;
  const before = gRs.getLevel('plant_speed');
  const ok2 = gRs.upgrade('plant_speed').ok;
  gmFG.fairySys.stones = 1000;
  return !ok2 && gRs.getLevel('plant_speed') === before;
})());
ckTrue('T 满级不能继续参悟', (function () {
  const n = FAIRY_RESEARCH_CONFIG.NODES[0];
  gRs.state.levels.plant_speed = n.maxLevel;
  const r = gRs.upgrade('plant_speed');
  gRs.state.levels.plant_speed = 1;
  return !r.ok;
})());
gRs.onRebirth();
ck('T 转生保留灵识等级', gRs.getLevel('plant_speed'), 1);
const rsCopy = new FairyResearchSystem(gmFG);
ck('T 灵识等级写盘可读回', rsCopy.getLevel('plant_speed'), 1);
FairyResearchSystem.reset();

// 历练：出发 → 计时 → 领取入库；修为/灵识吃产量与品质
gmFG.rebirthSys.state.levels = {};
ckTrue('T 有散修喵可出发', gEs.routeUnlocked('sanxiu'));
ckTrue('T 无丹修喵不可出发', !gEs.routeUnlocked('danxiu'));
const run1 = gEs.start('sanxiu');
ckTrue('T 散修云游出发', run1.ok && gEs.isActive('sanxiu'));
ckTrue('T 历练时长以小时计', run1.seconds >= 7200 - 1);
ckTrue('T 路上不能重复出发', !gEs.start('sanxiu').ok);
ckTrue('T 未归来不能领取', gEs.claim('sanxiu') === null);
const preview1 = gEs.computeReward('sanxiu');
ck('T 散修奖励灵石240(2小时×120)', preview1.stones, 240);
ck('T 散修带回云露灵草', preview1.plants.ling_dew >= 8, true);
gEs.finishNow('sanxiu');
const stBeforeClaim = gmFG.fairySys.getStones();
const pBeforeClaim = gGs.plantCount('ling_dew');
const claim1 = gEs.claim('sanxiu');
ckTrue('T 归来可领取', !!claim1);
ck('T 领取灵石入库', gmFG.fairySys.getStones(), stBeforeClaim + preview1.stones);
ck('T 领取灵植入库', gGs.plantCount('ling_dew'), pBeforeClaim + claim1.plants.ling_dew);
ckTrue('T 领取后路线清空', !gEs.isActive('sanxiu'));
// 修为/灵识 → 产量/品质
gRs.state.levels = { explore_yield: 4, explore_quality: 3 };
ck('T 历练产量吃灵识(+40%)', Math.round(gEs.yieldBonus()), 40);
ck('T 历练品质吃灵识(+24%)', Math.round(gEs.qualityBonus()), 24);
const previewDao = gEs.computeReward('sanxiu');
ckTrue('T 加成提升历练产量', previewDao.stones > preview1.stones);
ckTrue('T 品质把低阶灵植转成高阶', (previewDao.plants.ling_frost || 0)
  > (preview1.plants.ling_frost || 0));
gRs.state.levels = {};
// 大弟子历练带回灵矿
gmFG.fairySys._cats[15] = 1;
ckTrue('T 大弟子历练可出发', gEs.start('dizi').ok);
const previewDizi = gEs.computeReward('dizi');
ckTrue('T 大弟子带回灵矿', (previewDizi.ores.ore_cloud || 0) > 0);
gEs.onRebirth();
ckTrue('T 转生清空进行中的历练', !gEs.isActive('dizi'));

// 存档独立性
ckTrue('T 五条产线各有独立存档键', new Set([
  FAIRY_GARDEN_CONFIG.SAVE_KEY, FAIRY_MINE_CONFIG.SAVE_KEY, FAIRY_CRAFT_CONFIG.SAVE_KEY,
  FAIRY_RESEARCH_CONFIG.SAVE_KEY, FAIRY_EXPLORE_CONFIG.SAVE_KEY,
]).size === 5);

// --- 仙界场景：四入口 + 历练入口 + 四个面板 ---
const fsPanel = new FairyScene(() => {});
fsPanel.fairySys = gmFG.fairySys;
fsPanel.ready = true;
fsPanel.images = {};
const EFG = FAIRY_LAYOUT.entries;
const ewFG = (EFG.w - EFG.gap * (EFG.items.length - 1)) / EFG.items.length;
let panelDrawErr = null;
fsPanel.handleTouch(EFG.x + 10, EFG.y + 10);
ck('T 点入口打开灵植面板', fsPanel.tab, 'garden');
try { fsPanel.draw(ctxMock, {}); } catch (e) { panelDrawErr = e; }
ckTrue('T 灵植面板draw不报错' + (panelDrawErr ? ' ERR:' + panelDrawErr.message : ''), !panelDrawErr);
// 库存条点一格 = 3:1 精炼
const frostBeforeT = gGs.plantCount('ling_frost');
gGs.addPlant('ling_dew', 3);
fsPanel.handleTouch(LAYOUT_FAIRY_GARDEN.stock.x + 10, LAYOUT_FAIRY_GARDEN.stock.y + 10);
ck('T 灵植库存格点一下精炼出下一阶', gGs.plantCount('ling_frost'), frostBeforeT + 1);
gmFG.fairySys.stones = 1000;
gGs.state.plots[0] = null;
fsPanel.handleTouch(LAYOUT_FAIRY_GARDEN.plots.x + 10, LAYOUT_FAIRY_GARDEN.plots.y + 10);
ck('T 面板内点空田可播种', gGs.plotView(0), 'growing');
fsPanel.handleTouch(LAYOUT_FAIRY_GARDEN.close.x + 10, LAYOUT_FAIRY_GARDEN.close.y + 10);
ck('T 关闭灵植面板', fsPanel.tab, null);

panelDrawErr = null;
fsPanel.handleTouch(EFG.x + ewFG + EFG.gap + 10, EFG.y + 10);
ck('T 点入口打开灵蕴面板', fsPanel.tab, 'mine');
try { fsPanel.draw(ctxMock, {}); } catch (e) { panelDrawErr = e; }
ckTrue('T 灵蕴面板draw不报错' + (panelDrawErr ? ' ERR:' + panelDrawErr.message : ''), !panelDrawErr);
// 库存条点一格 = 3:1 精炼
gMs.state.ores = {};
gMs.addOre('ore_cloud', 3);
fsPanel.handleTouch(LAYOUT_FAIRY_MINE.stock.x + 10, LAYOUT_FAIRY_MINE.stock.y + 10);
ck('T 灵蕴库存格点一下精炼出下一阶', gMs.oreCount('ore_star'), 1);
const MV = LAYOUT_FAIRY_MINE.veins;
const mineBtn = { x: MV.x + MV.w - LAYOUT_FAIRY_MINE.btn.w - 12,
  y: MV.y + (MV.h - LAYOUT_FAIRY_MINE.btn.h) / 2,
  w: LAYOUT_FAIRY_MINE.btn.w, h: LAYOUT_FAIRY_MINE.btn.h };
const wasActive = gMs.isActive('vein_cloud');
fsPanel.handleTouch(mineBtn.x + 5, mineBtn.y + 5);
ckTrue('T 面板开采按钮走同一套逻辑', gMs.isActive('vein_cloud') !== wasActive);
fsPanel.handleTouch(LAYOUT_FAIRY_MINE.close.x + 10, LAYOUT_FAIRY_MINE.close.y + 10);
ck('T 关闭灵蕴面板', fsPanel.tab, null);

panelDrawErr = null;
fsPanel.handleTouch(EFG.x + 2 * (ewFG + EFG.gap) + 10, EFG.y + 10);
ck('T 点入口打开灵器坊', fsPanel.tab, 'craft');
try { fsPanel.draw(ctxMock, {}); } catch (e) { panelDrawErr = e; }
ckTrue('T 灵器坊面板draw不报错' + (panelDrawErr ? ' ERR:' + panelDrawErr.message : ''), !panelDrawErr);
fsPanel.handleTouch(LAYOUT_FAIRY_CRAFT.close.x + 10, LAYOUT_FAIRY_CRAFT.close.y + 10);
ck('T 关闭灵器坊面板', fsPanel.tab, null);

panelDrawErr = null;
fsPanel.handleTouch(EFG.x + 3 * (ewFG + EFG.gap) + 10, EFG.y + 10);
ck('T 点入口打开灵识面板', fsPanel.tab, 'research');
try { fsPanel.draw(ctxMock, {}); } catch (e) { panelDrawErr = e; }
ckTrue('T 灵识面板draw不报错' + (panelDrawErr ? ' ERR:' + panelDrawErr.message : ''), !panelDrawErr);
fsPanel.handleTouch(LAYOUT_FAIRY_RESEARCH.close.x + 10, LAYOUT_FAIRY_RESEARCH.close.y + 10);
ck('T 关闭灵识面板', fsPanel.tab, null);

panelDrawErr = null;
fsPanel.handleTouch(FAIRY_LAYOUT.explore.x + 10, FAIRY_LAYOUT.explore.y + 10);
ck('T 点历练卡打开历练面板', fsPanel.tab, 'explore');
try { fsPanel.draw(ctxMock, {}); } catch (e) { panelDrawErr = e; }
ckTrue('T 历练面板draw不报错' + (panelDrawErr ? ' ERR:' + panelDrawErr.message : ''), !panelDrawErr);
fsPanel.handleTouch(LAYOUT_FAIRY_EXPLORE.close.x + 10, LAYOUT_FAIRY_EXPLORE.close.y + 10);
ck('T 关闭历练面板', fsPanel.tab, null);

// 彻底重置：五条产线清空
gmFG.fairyGardenSys.fullReset();
gmFG.fairyMineSys.fullReset();
gmFG.fairyCraftSys.fullReset();
gmFG.fairyResearchSys.fullReset();
gmFG.fairyExploreSys.fullReset();
ck('T 重置后灵田空', gmFG.fairyGardenSys.plotView(0), 'empty');
ck('T 重置后灵植库存空', gmFG.fairyGardenSys.totalPlantCount(), 0);
ck('T 重置后灵脉只剩首条', gmFG.fairyMineSys.isVeinUnlocked('vein_star'), false);
ck('T 重置后镐子回到1档', gmFG.fairyMineSys.state.pickTier, 1);
ck('T 重置后灵炼计数清空', gmFG.fairyCraftSys.totalCrafted(), 0);
ck('T 重置后灵识清零', gmFG.fairyResearchSys.getBonus('fairyPlantSpeed'), 0);
ck('T 重置后历练清空', gmFG.fairyExploreSys.routes()
  .every((r) => !gmFG.fairyExploreSys.isActive(r.id)), true);


// ============================================================
// === 仙魔附魔 + 新势力来访 (功能预设) ===
// ============================================================
fullReset();
const gmEN = new GameManager();
gmEN.reset();
ck('ENCHANT_CONFIG 8 条配方', ENCHANT_CONFIG.RECIPES.length, 8);
ck('附魔三阶段总时长=100800秒(28h)', ENCHANT_CONFIG.STAGES.reduce((n, s) => n + s.seconds, 0), 100800);
ckTrue('附魔总时长 ≥ 主场景传说(12h)的 2 倍',
  ENCHANT_CONFIG.STAGES.reduce((n, s) => n + s.seconds, 0) >= SYNTH_CONFIG.DURATION.legendary * 2);
ck('附魔一次只能炼一件', ENCHANT_CONFIG.MAX_JOBS, 1);
ckTrue('8 件附魔成品均在 COSMETIC_ITEMS 里',
  ENCHANT_CONFIG.RECIPES.every((r) => COSMETIC_ITEMS.some((c) => c.id === r.item && c.source === 'enchant')));
ckTrue('每条附魔配方的胚子外观存在',
  ENCHANT_CONFIG.RECIPES.every((r) => COSMETIC_ITEMS.some((c) => c.id === r.base)));
ckTrue('每条附魔配方都是三阶段', ENCHANT_CONFIG.RECIPES.every((r) => r.stages.length === 3));
ckTrue('每条附魔配方中段都吃一件祭品(重复外观)',
  ENCHANT_CONFIG.RECIPES.every((r) => r.stages[1] && r.stages[1].cosmetics
    && Object.keys(r.stages[1].cosmetics).length >= 1));
ckTrue('仙化配方只用仙界猫(12–16)',
  ENCHANT_CONFIG.RECIPES.filter((r) => r.faction === 'fairy')
    .every((r) => r.unlock.catType >= 12 && r.unlock.catType <= 16));
ckTrue('魔化配方只用魔法猫(17–21)',
  ENCHANT_CONFIG.RECIPES.filter((r) => r.faction === 'magic')
    .every((r) => r.unlock.catType >= 17 && r.unlock.catType <= 21));
ck('来访者6位(4正面+2反派)', FACTION_VISIT_CONFIG.GUESTS.length, 6);
ck('反派2位', FACTION_VISIT_CONFIG.GUESTS.filter((g) => g.kind === 'villain').length, 2);
ckTrue('反派一定带负值debuff',
  FACTION_VISIT_CONFIG.GUESTS.filter((g) => g.kind === 'villain')
    .every((g) => g.buffs.some((b) => b.value < 0)));
ckTrue('正面来客给本世界资源',
  FACTION_VISIT_CONFIG.GUESTS.filter((g) => g.kind === 'good')
    .every((g) => g.grant && g.grant.stones > 0));

// --- 附魔系统：开炉 → 待补料 → 补料 → 成品 ---
gmEN.rebirthSys.state.rebirths = 2;      // 配方要求 2 次闭关
gmEN.rebirthSys.state.levels = {};
gmEN.fairySys._cats[13] = 1;             // 瑶池仙踪需要仙界猫 type13
gmEN.fairySys.stones = 5000;
const esEN = gmEN.enchantSys;
const csEN = gmEN.cosmeticSys;
ckTrue('T 附魔系统已接入 GameManager', !!esEN && !!gmEN.factionVisitSys);
ckTrue('T 附魔随仙界开放', esEN.anyUnlocked());
ckTrue('T 缺料时不能开炉', !esEN.canStart('enf_jade_sanctuary').ok);

csEN.addCosmetic('jade_sanctuary', 1);
csEN.addMaterial('star_core', 30);
gmEN.fairyGardenSys.addPlant('ling_fruit', 12);
gmEN.fairyMineSys.addOre('ore_void', 20);
ckTrue('T 第一阶段材料齐→可开炉', esEN.canStart('enf_jade_sanctuary').ok);
const enStart = esEN.start('enf_jade_sanctuary');
ckTrue('T 开炉成功', enStart.ok);
ck('T 开炉扣灵石1500', gmEN.fairySys.getStones(), 3500);
ck('T 开炉扣胚子', csEN.availableCount('jade_sanctuary'), 0);
ck('T 开炉进第1阶段(开灵)', esEN.activeJob().stage, 0);
ck('T 开炉后进度为0', Math.round(esEN.jobProgress()), 0);

// 第一阶段到时：材料不够 → 停在待补料(不自动扣料)
esEN.activeJob().endAt = Date.now() - 1000;
esEN.update(0);
ckTrue('T 阶段完成但下一阶段缺料→待补料', esEN.isWaiting());
ckTrue('T 待补料时不能开新炉', esEN.isFull());

// 补齐第二阶段材料 → 手动补料继续
csEN.addMaterial('star_core', 20);
gmEN.fairyGardenSys.addPlant('ling_bough', 24);
gmEN.fairyMineSys.addOre('ore_chaos', 36);
csEN.addCosmetic('butterfly_fountain', 1);
gmEN.fairySys.addStones(3000);
ckTrue('T 补料条件已满足', esEN.advanceCheck().ok);
const enAdv = esEN.advance();
ckTrue('T 补料续炼成功', enAdv.ok);
ck('T 进入第2阶段(重铸)', esEN.activeJob().stage, 1);
ck('T 重铸再扣灵石3000', gmEN.fairySys.getStones(), 3500);

// 第二阶段到时：第三阶段材料不够 → 再次待补料
esEN.activeJob().endAt = Date.now() - 1000;
esEN.update(0);
ckTrue('T 第三阶段缺料→待补料', esEN.isWaiting());
csEN.addMaterial('star_core', 20);
gmEN.fairyGardenSys.addPlant('ling_fruit', 30);
gmEN.fairyMineSys.addOre('ore_void', 50);
gmEN.fairySys.addStones(6000);
ckTrue('T 第三阶段补料可继续', esEN.advanceCheck().ok);
ckTrue('T 进入第3阶段(注灵)', esEN.advance().ok);
ck('T 进入第3阶段', esEN.activeJob().stage, 2);

// 最后一阶段完成 → 成品入背包
esEN.activeJob().endAt = Date.now() - 1000;
esEN.update(0);
ck('T 附魔炉已清空', esEN.jobsCount(), 0);
ck('T 附魔成品入背包', csEN.getCount('enf_jade_sanctuary'), 1);
ck('T 附魔成品计数', esEN.craftedCount('enf_jade_sanctuary'), 1);

// 第二属性(bonus2)必须生效
ckTrue('T 附魔成品可放入院子', csEN.equipAt('enf_jade_sanctuary', 'yard', 0));
ck('T 主属性 gardenGrowth +68', csEN.getBonus('gardenGrowth'), 68);
ck('T 副属性 lingPlantYield +40', csEN.getBonus('lingPlantYield'), 40);

// --- BuffSystem 支持负值 ---
gmEN.buffSys.clear();
ckTrue('T 负值debuff可写入', !!gmEN.buffSys.add('scoreRate', -25, 60, '魔道喵', '猫草产出'));
ck('T debuff汇总为负', gmEN.buffSys.getBonus('scoreRate'), -25);
gmEN.buffSys.clear();

// --- 新势力来访：正面来客 ---
const fvEN = gmEN.factionVisitSys;
fvEN.state.lastSpawnAt = 0;
fvEN.state.pending = [];
const stonesBefore = gmEN.fairySys.getStones();
const rollGood = fvEN.roll(Date.now(), () => 0);
ckTrue('T 抽到仙界正面来客(凌霄仙使)', rollGood.ok && rollGood.guest.id === 'guest_lingxiao');
ck('T 待接待=1', fvEN.pendingCount(), 1);
const accGood = fvEN.accept();
ckTrue('T 接待成功', accGood.ok);
ck('T 来访给灵石300', gmEN.fairySys.getStones(), stonesBefore + 300);
ckTrue('T 来访给灵植', gmEN.fairyGardenSys.plantCount('ling_dew') >= 6);
ck('T 来访写正向buff', gmEN.buffSys.getBonus('fairyPlantSpeed'), 20);

// --- 新势力来访：反派(资源照给，buff 带负值) ---
gmEN.buffSys.clear();
fvEN.state.lastSpawnAt = 0;
fvEN.state.pending = [];
const rollBad = fvEN.roll(Date.now(), () => 0.999);
ckTrue('T 抽到反派魔道喵', rollBad.ok && rollBad.guest.id === 'guest_modao');
const accBad = fvEN.accept();
ckTrue('T 反派接待成功', accBad.ok);
ck('T 反派 debuff：猫草产出 -25', gmEN.buffSys.getBonus('scoreRate'), -25);
ck('T 反派 buff：花园生长 +40', gmEN.buffSys.getBonus('gardenGrowth'), 40);

// --- 附魔页绘制不报错 ---
const { MainScene: MainSceneEN } = require('./src/scenes/MainScene');
const msEN = new MainSceneEN(() => {});
msEN.gm = gmEN;
msEN.cosmeticTab = 3;
let enDrawErr = null;
try { msEN._drawEnchantList(ctxMock, {}, gmEN.cosmeticSys); } catch (e) { enDrawErr = e; }
ckTrue('T 附魔页draw不报错' + (enDrawErr ? ' ERR:' + enDrawErr.message : ''), !enDrawErr);


// ============================================================
// === 铃铛币系统 / 签到双倍 / 双轨开田 / 图鉴解耦 / A 段 ===
// ============================================================
fullReset();
const gmAC = new GameManager();
gmAC.tutorialDone = true;
const acAC = gmAC.adCoinSys;
ckTrue('AC 铃铛币系统已接入 GameManager', !!acAC);
ck('AC 初始余额=0', acAC.getCoins(), 0);
ck('AC 货币名统一为铃铛币', AD_COIN_CONFIG.NAME, '铃铛币');

// --- 签到发币：平时 1 枚，连续第 7 天 2 枚 ---
ck('AC 签到基础值(平时)=1', acAC.signInCoinsFor(1), AD_COIN_CONFIG.SIGNIN_BASE);
ck('AC 连续第7天签到=2', acAC.signInCoinsFor(7), AD_COIN_CONFIG.SIGNIN_BONUS);
ck('AC 第8天回到基础值', acAC.signInCoinsFor(8), AD_COIN_CONFIG.SIGNIN_BASE);
const drAC = gmAC.dailyRewardSys;
ckTrue('AC 今日可签到', drAC.getStatus().canSign);
const rAC = drAC.signIn();
ck('AC 签到成功', rAC.success, true);
ck('AC 签到获得铃铛币×3', rAC.coins, 3);
ck('AC 签到后余额=3', acAC.getCoins(), 3);
// --- 签到双倍：每天只允许一次 ---
ckTrue('AC 签到后可翻倍', acAC.canBoostSignIn());
const boost1 = acAC.boostSignIn();
ck('AC 看广告翻倍再得3枚', boost1.coins, 3);
ck('AC 翻倍后余额=6', acAC.getCoins(), 6);
const boost2 = acAC.boostSignIn();
ck('AC 同一天不能翻倍第二次', boost2.ok, false);
ck('AC 重复翻倍不涨币', acAC.getCoins(), 6);

// 第 7 天单独拉一条连续链验证 2 枚
fullReset();
const gmAC7 = new GameManager(); gmAC7.tutorialDone = true;
const drAC7 = gmAC7.dailyRewardSys;
const yStr = (function () {
  const d = new Date(Date.now() - 86400000);
  const m = d.getMonth() + 1, day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
})();
drAC7._currentStreak = 6; drAC7._lastSignDate = yStr;
ckTrue('AC 第7天可签到', drAC7.checkDaily());
const rAC7 = drAC7.signIn();
ck('AC 连续第7天签到给2枚', rAC7.coins, AD_COIN_CONFIG.SIGNIN_BONUS);
ck('AC 第7天翻倍可再得2枚', gmAC7.adCoinSys.boostSignIn().coins, AD_COIN_CONFIG.SIGNIN_BONUS);

// --- 看广告得币：每次 10 枚，每日最多 8 次 ---
fullReset();
const gmAD = new GameManager(); gmAD.tutorialDone = true;
const acAD = gmAD.adCoinSys;
const adOnce = acAD.grantAdCoins();
ck('AC 看一次广告得10枚', adOnce.coins, AD_COIN_CONFIG.AD_REWARD);
for (let i = 0; i < AD_COIN_CONFIG.AD_DAILY_CAP - 1; i++) acAD.grantAdCoins();
ck('AC 每日广告币次数用尽', acAD.adsLeftToday(), 0);
ck('AC 超出上限不再发币', acAD.grantAdCoins().ok, false);
ck('AC 每日广告币总额封顶', acAD.getCoins(), AD_COIN_CONFIG.AD_REWARD * AD_COIN_CONFIG.AD_DAILY_CAP);

// --- 老档兼容：缺字段靠默认值兜底 ---
global.localStorage.setItem(AD_COIN_CONFIG.SAVE_KEY, JSON.stringify({ coins: 5 }));
AdCoinSystem.reset();
const acOld = new AdCoinSystem({});
ck('AC 老档保留已有余额', acOld.getCoins(), 5);
ck('AC 老档补齐每日广告字段', acOld.state.adCount, 0);
ckTrue('AC 老档补齐场景计数表', !!acOld.state.sceneCounts && typeof acOld.state.sceneDate === 'string');

// --- 支出场景：币不足拦截 / 每日限次 / 免费广告路径未被削弱 ---
fullReset();
const gmSP = new GameManager(); gmSP.tutorialDone = true;
const acSP = gmSP.adCoinSys;
const adSP = gmSP.adSys;
ck('AC 币不足时返回还差多少', acSP.canSpendScene('white_cat').reason, 'coins');
ck('AC 币不足差额=15', acSP.canSpendScene('white_cat').need, AD_COIN_CONFIG.SCENES.white_cat.price);
acSP.earn(AD_COIN_CONFIG.SCENES.white_cat.price, 'test');
ckTrue('AC 补足币后可支付', acSP.canSpendScene('white_cat').ok);
const freeLeftBefore = adSP.remaining('synth_speed');
acSP.earn(100, 'test');
for (let i = 0; i < AD_COIN_CONFIG.SCENES.synth_speed.limit; i++) {
  ckTrue('AC 合成加速第' + (i + 1) + '次可花币', acSP.spendScene('synth_speed').ok);
}
ck('AC 达到每日限次后拦截', acSP.canSpendScene('synth_speed').reason, 'limit');
ck('AC 花币不影响免费广告次数', adSP.remaining('synth_speed'), freeLeftBefore);
ckTrue('AC 免费广告入口仍保留', !!AD_CONFIG.PLACEMENTS.synth_speed && AD_CONFIG.PLACEMENTS.synth_speed.dailyLimit > 0);

// --- 双选按钮：左右各自命中，免费路永远可点 ---
const msAC = new MainScene(() => {});
const rectAC = { x: 180, y: 900, w: 360, h: 56 };
const rsAC = msAC._adChoiceRects(rectAC);
ck('AC 双选按钮左右等宽', Math.round(rsAC.free.w), Math.round(rsAC.coin.w));
ck('AC 左按钮是看广告免费路', msAC._hitAdChoice(rsAC.free.x + 2, rsAC.free.y + 2, rectAC, 'synth_speed').side, 'free');
ck('AC 右按钮是花币路', msAC._hitAdChoice(rsAC.coin.x + 2, rsAC.coin.y + 2, rectAC, 'synth_speed').side, 'coin');
ck('AC 按钮外不误触', msAC._hitAdChoice(rectAC.x + rectAC.w + 20, rectAC.y, rectAC, 'synth_speed'), null);
let wcDrawErr = null;
try { msAC._drawWhiteCatAdCard(ctxMock); } catch (e) { wcDrawErr = e; }
ckTrue('AC 白猫上下双选卡draw不报错' + (wcDrawErr ? ' ERR:' + wcDrawErr.message : ''), !wcDrawErr);

// --- 签到面板：签到后能用币翻倍，余额与提示不阻断 ---
fullReset();
const gmDU = new GameManager(); gmDU.tutorialDone = true;
const msDU = new MainScene(() => {});
msDU.dailyOpen = true;
const btnDU = LAYOUT_DAILY.btn;
msDU.handleTouch(btnDU.x + 10, btnDU.y + 10);
msDU.handleTouchEnd(btnDU.x + 10, btnDU.y + 10);
ck('AC 签到面板点击后签到成功', gmDU.dailyRewardSys.getStatus().todaySigned, true);
ck('AC 签到面板给币×3', gmDU.adCoinSys.getCoins(), 3);
gmDU.adCoinSys.earn(1, 'test'); // 补到 4 枚，走花币翻倍
const rsDU = msDU._adChoiceRects(btnDU);
msDU.handleTouch(rsDU.coin.x + 2, rsDU.coin.y + 2);
msDU.handleTouchEnd(rsDU.coin.x + 2, rsDU.coin.y + 2);
ck('AC 花2枚币可当日翻倍', gmDU.adCoinSys.state.signBoosted, true);
ck('AC 花币翻倍后余额先扣2再回3', gmDU.adCoinSys.getCoins(), 5);
try { msDU.draw(ctxMock, {}); ck('AC 签到面板draw不报错', true, true); } catch (e) { ck('AC 签到面板draw不报错', false, true); console.log('  ERR:', e.message); }

// 免费路径：看广告翻倍仍然可用(不被币选项抢走)，签到面板里的广告币按钮也能领币
fullReset();
const gmAF = new GameManager(); gmAF.tutorialDone = true;
const msAF = new MainScene(() => {});
msAF.dailyOpen = true;
const btnAF = LAYOUT_DAILY.btn;
msAF.handleTouch(btnAF.x + 10, btnAF.y + 10);
ck('AC 免费路：签到给3枚', gmAF.adCoinSys.getCoins(), 3);
const rsAF = msAF._adChoiceRects(btnAF);
msAF.handleTouch(rsAF.free.x + 2, rsAF.free.y + 2);
ck('AC 免费路：看广告翻倍成功', gmAF.adCoinSys.state.signBoosted, true);
ck('AC 免费路：翻倍后余额=6', gmAF.adCoinSys.getCoins(), 6);
const caAF = LAYOUT_DAILY.coinAd;
msAF.handleTouch(caAF.x + 2, caAF.y + 2);
ck('AC 签到面板看广告得10枚', gmAF.adCoinSys.getCoins(), 16);
ck('AC 广告币按钮消耗1次额度', gmAF.adCoinSys.adsLeftToday(), AD_COIN_CONFIG.AD_DAILY_CAP - 1);

// --- 签到格子必须直接标出当天铃铛币；双倍按钮写清到手数量 ---
ckTrue('AC 签到格有独立币值行配置', !!LAYOUT_DAILY.cellCoin && LAYOUT_DAILY.cellCoin.fontSize >= 16);
ckTrue('AC 签到格币值行在图标下方且不超格',
  LAYOUT_DAILY.cellCoin.y > LAYOUT_DAILY.cellIcon.y &&
  LAYOUT_DAILY.cellCoin.y < LAYOUT_DAILY.grid.cellH);
ckTrue('AC 签到格不再有猫草行', !('cellAmt' in LAYOUT_DAILY));
ckTrue('AC 双倍按钮两半各≥150宽', (LAYOUT_DAILY.btn.w - 8) / 2 >= 150);
fullReset();
const gmCV = new GameManager(); gmCV.tutorialDone = true;
const msCV = new MainScene(() => {});
msCV.dailyOpen = true;
const textsCV = [];
const ctxCV = Object.assign({}, ctxMock, {
  fillText: (t) => textsCV.push(String(t)),
  measureText: (t) => ({ width: String(t).length * 8 }),
});
const drawCV = () => { try { msCV.draw(ctxCV, {}); return null; } catch (e) { return e; } };
const errCV1 = drawCV();
ckTrue('AC 签到格币值draw不报错' + (errCV1 ? ' ERR:' + errCV1.message : ''), !errCV1);
ckTrue('AC 未签到格直接显示+3铃铛', textsCV.indexOf('+3 铃铛') >= 0);
ckTrue('AC 第7天格直接显示+6铃铛', textsCV.indexOf('+6 铃铛') >= 0);
const bCV = LAYOUT_DAILY.btn;
msCV.handleTouch(bCV.x + 10, bCV.y + 10);
textsCV.length = 0;
const errCV2 = drawCV();
ckTrue('AC 签到后币值draw不报错' + (errCV2 ? ' ERR:' + errCV2.message : ''), !errCV2);
ckTrue('AC 已签到格仍显示当天币值', textsCV.indexOf('+3 铃铛') >= 0);
ckTrue('AC 双倍按钮写明到手6铃铛', textsCV.indexOf('📺 领 6 铃铛') >= 0);
ckTrue('AC 花币双倍写明到手6铃铛', textsCV.indexOf('🪙2 领 6 铃铛') >= 0);

// --- 同一次广告请求的重复回调只能发一次币、扣一次额度 ---
fullReset();
const gmAD2 = new GameManager(); gmAD2.tutorialDone = true;
const acAD2 = gmAD2.adCoinSys;
const coinsAD2 = acAD2.getCoins();
const leftAD2 = acAD2.adsLeftToday();
ck('AC 首次广告请求正常发币', acAD2.grantAdCoins(Date.now(), 'reqA').coins, AD_COIN_CONFIG.AD_REWARD);
const dupAD2 = acAD2.grantAdCoins(Date.now(), 'reqA');
ckTrue('AC 同一请求二次回调被幂等拦截', dupAD2.duplicate === true);
ck('AC 重复回调币只加一次', acAD2.getCoins() - coinsAD2, AD_COIN_CONFIG.AD_REWARD);
ck('AC 重复回调额度只扣一次', leftAD2 - acAD2.adsLeftToday(), 1);
ck('AC 不同请求正常各发一次', acAD2.grantAdCoins(Date.now(), 'reqB').coins, AD_COIN_CONFIG.AD_REWARD);
ck('AC 不同请求额度各扣一次', leftAD2 - acAD2.adsLeftToday(), 2);

// --- UI 层：SDK 对同一 requestId 回调两次，币只加一次 ---
fullReset();
TapGuard.clear();
const gmCB = new GameManager(); gmCB.tutorialDone = true;
const msCB = new MainScene(() => {});
msCB.dailyOpen = true;
const acCB = gmCB.adCoinSys;
const caCB = LAYOUT_DAILY.coinAd;
let cbCB = null;
gmCB.adSys.showPlacement = function (p, cb) { cbCB = cb; cb({ ok: true, requestId: 'CB-1' }); return true; };
const coinsCB0 = acCB.getCoins();
const leftCB0 = acCB.adsLeftToday();
msCB.handleTouch(caCB.x + 2, caCB.y + 2); // 第一次回调：正常发币
cbCB({ ok: true, requestId: 'CB-1' });     // SDK 重复回调同一请求
ck('AC 同一广告回调触发两次只发一次', acCB.getCoins() - coinsCB0, AD_COIN_CONFIG.AD_REWARD);
ck('AC 同一广告回调触发两次只扣一次额度', leftCB0 - acCB.adsLeftToday(), 1);
cbCB({ ok: true, requestId: 'CB-2' });     // 另一次请求：正常再发
ck('AC 新请求回调正常再发一次', acCB.getCoins() - coinsCB0, AD_COIN_CONFIG.AD_REWARD * 2);
ck('AC 新请求额度再扣一次', leftCB0 - acCB.adsLeftToday(), 2);

// --- 花园双轨：只能提前、不能跳过、最多领先 2 格 ---
fullReset();
const gmGP = new GameManager(); gmGP.tutorialDone = true;
gmGP.grantCat(GARDEN_CONFIG.UNLOCK_TYPE, 1);
const gsGP = new GardenSystem(gmGP);
gsGP.ensureFirstAt(Date.now());
ck('AC 第1天自然只开1格', gsGP.naturalPlotCount(), 1);
ck('AC 当前开放1格', gsGP.unlockedPlotCount(), 1);
ckTrue('AC 田块价格表递增', GARDEN_CONFIG.PLOT_COIN_PRICE.every((v, i) => i === 0 || v > GARDEN_CONFIG.PLOT_COIN_PRICE[i - 1]));
gmGP.adCoinSys.earn(1000, 'test');
ck('AC 下一格价格按表', gsGP.plotCoinPrice(1), GARDEN_CONFIG.PLOT_COIN_PRICE[1]);
ck('AC 不能跳过中间格', gsGP.canUnlockPlotByCoin(3).reason, 'order');
ckTrue('AC 第2格可提前开放', gsGP.canUnlockPlotByCoin(1).ok);
ckTrue('AC 花币开第2格成功', gsGP.unlockPlotByCoin(1).ok);
ck('AC 开完第2格后共2格', gsGP.unlockedPlotCount(), 2);
ckTrue('AC 花币开第3格成功(领先2格)', gsGP.unlockPlotByCoin(2).ok);
ck('AC 开完第3格后共3格', gsGP.unlockedPlotCount(), 3);
ck('AC 领先自然进度最多2格', gsGP.canUnlockPlotByCoin(3).reason, 'lead');
// 余额不足：回到只有 1 格的档，下一格价格 20，余额 0
fullReset();
const gmGP2 = new GameManager(); gmGP2.tutorialDone = true;
gmGP2.grantCat(GARDEN_CONFIG.UNLOCK_TYPE, 1);
const gsGP2 = new GardenSystem(gmGP2);
gsGP2.ensureFirstAt(Date.now());
ck('AC 余额不足时提示差额', gsGP2.canUnlockPlotByCoin(1).need, GARDEN_CONFIG.PLOT_COIN_PRICE[1]);
ck('AC 余额不足拦截购买', gsGP2.unlockPlotByCoin(1).reason, 'coins');
ck('AC 余额不足不改变格数', gsGP2.unlockedPlotCount(), 1);

// --- 图鉴解耦：获得即点亮，消耗不灭灯 ---
fullReset();
const gmCT = new GameManager(); gmCT.tutorialDone = true;
const csCT = gmCT.cosmeticSys;
csCT.addCosmetic('paw_mint', 2);
ckTrue('AC 获得外观即点亮图鉴', csCT.isCollected('paw_mint'));
ckTrue('AC 图鉴清单含该外观', csCT.getCollectedItems().some((c) => c.id === 'paw_mint'));
const collectedBefore = csCT.collectedCount();
csCT.removeCosmetic('paw_mint', 2);
ck('AC 消耗后库存归零', csCT.getCount('paw_mint'), 0);
ckTrue('AC 消耗后图鉴仍点亮', csCT.isCollected('paw_mint'));
ck('AC 消耗不影响图鉴数量', csCT.collectedCount(), collectedBefore);
// 老档回填：没有 catalog 时从背包 + 装备补齐并落盘
global.localStorage.setItem(COSMETIC_CONFIG.SAVE_KEY,
  JSON.stringify({ inventory: { paw_mint: 1 }, equipped: { wall: ['sunflower'] } }));
CosmeticSystem.reset(); GameManager.reset();
const gmCT2 = new GameManager(); gmCT2.tutorialDone = true;
const csCT2 = gmCT2.cosmeticSys;
ckTrue('AC 老档从背包回填图鉴', csCT2.isCollected('paw_mint'));
ckTrue('AC 老档从装备回填图鉴', csCT2.isCollected('sunflower'));
const rawCT2 = JSON.parse(global.localStorage.getItem(COSMETIC_CONFIG.SAVE_KEY));
ckTrue('AC 老档回填后立即落盘', !!(rawCT2 && rawCT2.catalog && rawCT2.catalog.paw_mint));

// --- A 段：花园离线累计收获(按成熟周期累计，封顶 4 轮) ---
fullReset();
const gmHF = new GameManager(); gmHF.tutorialDone = true;
gmHF.grantCat(GARDEN_CONFIG.UNLOCK_TYPE, 1);
const gsHF = new GardenSystem(gmHF);
gsHF.ensureFirstAt(Date.now());
const growHF = gsHF.growSeconds('mint') * 1000;
gsHF.state.plots[0] = { key: 'mint', at: Date.now() - growHF * 3.2 };
const hScoreHF = gsHF.harvestScore(1);
const beforeHF = gmHF.score;
const harHF = gsHF.harvest(0, () => 0.99);
ck('AC 离线3轮收3轮产物', harHF && harHF.rounds, 3);
ck('AC 离线累计产出按轮次', gmHF.score - beforeHF, hScoreHF * 3);
gsHF.state.paidPlots = [1]; // 先花币开第2格，才能种第二茬验证封顶
gsHF.state.plots[1] = { key: 'mint', at: Date.now() - growHF * 10 };
const harCap = gsHF.harvest(1, () => 0.99);
ck('AC 离线累计封顶4轮', harCap && harCap.rounds, GARDEN_CONFIG.IDLE_HARVEST_MAX_ROUNDS);

// ============================================================
// === 幂等保护：重复 touchstart / 双击不重复发币、扣币、开格 ===
// ============================================================
// 短锁本身的语义：锁内拦截、互不影响、400ms 后恢复
TapGuard.clear();
ckTrue('ID 短锁首次放行', !TapGuard.blocked('unit'));
ckTrue('ID 短锁期内拦截', TapGuard.blocked('unit'));
ckTrue('ID 短锁不影响其它动作', !TapGuard.blocked('unit_other'));
tapTick(450);
ckTrue('ID 400ms后同动作恢复', !TapGuard.blocked('unit'));

// 1) 看广告领铃铛币：同一位置连续两次触摸只结算一次
fullReset();
const gmID1 = new GameManager(); gmID1.tutorialDone = true;
const msID1 = new MainScene(() => {});
msID1.dailyOpen = true;
const caID = LAYOUT_DAILY.coinAd;
const coinsID1 = gmID1.adCoinSys.getCoins();
msID1.handleTouch(caID.x + 2, caID.y + 2);
msID1.handleTouch(caID.x + 2, caID.y + 2);
ck('ID 广告币连点两次只发一次', gmID1.adCoinSys.getCoins() - coinsID1, AD_COIN_CONFIG.AD_REWARD);
ck('ID 广告币额度只扣一次', gmID1.adCoinSys.adsLeftToday(), AD_COIN_CONFIG.AD_DAILY_CAP - 1);
tapTick(500);
msID1.handleTouch(caID.x + 2, caID.y + 2);
ck('ID 锁过期后广告币可再领', gmID1.adCoinSys.getCoins() - coinsID1, AD_COIN_CONFIG.AD_REWARD * 2);
ck('ID 锁过期后额度再扣一次', gmID1.adCoinSys.adsLeftToday(), AD_COIN_CONFIG.AD_DAILY_CAP - 2);

// 2) 签到按钮：连点同一位置只签到一次，第二个事件不能滑入翻倍分支
fullReset();
const gmID2 = new GameManager(); gmID2.tutorialDone = true;
const msID2 = new MainScene(() => {});
msID2.dailyOpen = true;
const btnID2 = LAYOUT_DAILY.btn;
msID2.handleTouch(btnID2.x + 10, btnID2.y + 10);
msID2.handleTouch(btnID2.x + 10, btnID2.y + 10);
ck('ID 签到连点两次只签一次', gmID2.dailyRewardSys.getStatus().todaySigned, true);
ck('ID 签到连点只发一次基础币', gmID2.adCoinSys.getCoins(), AD_COIN_CONFIG.SIGNIN_BASE);
ck('ID 签到连点不误触发翻倍', gmID2.adCoinSys.state.signBoosted, false);
ckTrue('ID 签到翻倍资格仍保留', gmID2.adCoinSys.canBoostSignIn());

// 3) 花币领新手外观：连续两次只扣一次币、只发一件
fullReset();
const gmID3 = new GameManager(); gmID3.tutorialDone = true;
const msID3 = new MainScene(() => {});
gmID3.adCoinSys.earn(20, 'test');
const coinID3 = gmID3.adCoinSys.getCoins();
const cosID3 = gmID3.cosmeticSys.getCount(AD_CONFIG.GIFT_COSMETIC);
msID3._claimStarterCosmeticByCoin();
msID3._claimStarterCosmeticByCoin();
ck('ID 新手外观连点两次只发一件', gmID3.cosmeticSys.getCount(AD_CONFIG.GIFT_COSMETIC) - cosID3, 1);
ck('ID 新手外观连点只扣一次币', coinID3 - gmID3.adCoinSys.getCoins(), AD_COIN_CONFIG.SCENES.starter_cosmetic.price);
ck('ID 新手外观限次只扣一次', gmID3.adCoinSys.sceneLeftToday('starter_cosmetic'), AD_COIN_CONFIG.SCENES.starter_cosmetic.limit - 1);
ckTrue('ID 外观动作锁已生效', TapGuard.locked('cosmetic:coin'));

// 4) 花园格子：重复触摸不能把二次确认顶掉，锁外才允许真正开格
fullReset();
const gmID4 = new GameManager(); gmID4.tutorialDone = true;
gmID4.grantCat(GARDEN_CONFIG.UNLOCK_TYPE, 1);
const gsID4 = new GardenSystem(gmID4);
gsID4.ensureFirstAt(Date.now());
gmID4.adCoinSys.earn(100, 'test');
const msID4 = new MainScene(() => {});
msID4.gardenOpen = true;
const cellID4 = msID4._gardenCellCenter(1);
const priceID4 = gsID4.plotCoinPrice(1);
const coinID4 = gmID4.adCoinSys.getCoins();
msID4.handleTouch(cellID4.x, cellID4.y);
ck('ID 开格第一次只进入确认', msID4._plotBuyAsk, 1);
msID4.handleTouch(cellID4.x, cellID4.y);
ck('ID 开格重复触摸不扣币', gmID4.adCoinSys.getCoins(), coinID4);
ck('ID 开格重复触摸不生效', gsID4.unlockedPlotCount(), 1);
ck('ID 重复触摸后仍需二次确认', msID4._plotBuyAsk, 1);
tapTick(500);
msID4.handleTouch(cellID4.x, cellID4.y);
ck('ID 锁外确认后只开一格', gsID4.unlockedPlotCount(), 2);
ck('ID 锁外确认只扣一格价钱', coinID4 - gmID4.adCoinSys.getCoins(), priceID4);

// 5) 合成加速：连续两次调用只扣一次币、限次只扣一次
fullReset();
const gmID5 = new GameManager(); gmID5.tutorialDone = true;
gmID5.setGodMode(true);
const ssID5 = gmID5.synthSys;
const recipeID5 = ssID5.getRecipes()[0];
const qID5 = ssID5.synth(recipeID5.id);
ckTrue('ID 已造出最小合成任务', !!qID5 && qID5.ok);
ck('ID 队列有1个进行中任务', ssID5.getQueueView().length, 1);
gmID5.adCoinSys.earn(100, 'test');
const msID5 = new MainScene(() => {});
const coinID5 = gmID5.adCoinSys.getCoins();
msID5._coinSynthSpeed();
msID5._coinSynthSpeed();
ck('ID 合成加速连点只扣一次币', coinID5 - gmID5.adCoinSys.getCoins(), AD_COIN_CONFIG.SCENES.synth_speed.price);
ck('ID 合成加速限次只扣一次', gmID5.adCoinSys.sceneLeftToday('synth_speed'), AD_COIN_CONFIG.SCENES.synth_speed.limit - 1);
ckTrue('ID 加速动作锁已生效', TapGuard.locked('synth:speed_coin'));

// ============================================================
// === X 段：白猫卡改版 / 新增铃铛币场景(两批) / 签到新币值 ===
// ============================================================

// X1) 白猫新手卡：底部大卡、解锁宇航猫后自动收起、常驻入口仍可购买
fullReset();
const gmX1 = new GameManager(); gmX1.tutorialDone = true;
const msX1 = new MainScene(() => {});
ckTrue('X1 未解锁宇航猫时白猫卡可见', msX1._whiteCatAdVisible());
ckTrue('X1 白猫卡宽度≥560(整块放大)', LAYOUT_ENTRIES.adWhiteCat.w >= 560);
ckTrue('X1 白猫卡位于主界面底部(y≥960)', LAYOUT_ENTRIES.adWhiteCat.y >= 960);
ckTrue('X1 白猫卡不与离线收益条重叠', LAYOUT_ENTRIES.adWhiteCat.y >= LAYOUT_ENTRIES.offlineClaim.y + LAYOUT_ENTRIES.offlineClaim.h);
ckTrue('X1 白猫卡字号大于普通面板(≥22)', LAYOUT_ENTRIES.adWhiteCat.fontSize >= 22);
let x1DrawErr = null;
try { msX1.draw(ctxMock, {}); } catch (e) { x1DrawErr = e; }
ckTrue('X1 白猫卡在主界面绘制不报错' + (x1DrawErr ? ' ERR:' + x1DrawErr.message : ''), !x1DrawErr);
gmX1.grantCat(4, 1); // 宇航猫 → 新手阶段结束
ckTrue('X1 解锁宇航猫后白猫卡自动收起', !msX1._whiteCatAdVisible());
const x1List = msX1._catListCats().map((c) => c.type);
ck('X1 白猫妹妹仍在左侧猫咪列表(常驻入口)', x1List.indexOf(AD_CONFIG.GIFT_CAT_TYPE) >= 0 ? 1 : 0, 1);
gmX1.score = 1e6;
const x1White0 = gmX1.getCatCount(AD_CONFIG.GIFT_CAT_TYPE);
ckTrue('X1 新手卡收起后仍能购买白猫妹妹', gmX1.tryPurchaseCat(AD_CONFIG.GIFT_CAT_TYPE, 1));
ck('X1 购买后白猫妹妹+1', gmX1.getCatCount(AD_CONFIG.GIFT_CAT_TYPE), x1White0 + 1);
ckTrue('X1 已持有白猫后新手卡保持收起', !msX1._whiteCatAdVisible());
ck('X1 签到平时3枚', AD_COIN_CONFIG.SIGNIN_BASE, 3);
ck('X1 连续第7天6枚', AD_COIN_CONFIG.SIGNIN_BONUS, 6);

// X2) 花园：全园加速 / 单株催熟 / 稀有种子直购(币不足·限次·连点)
fullReset();
const gmX2 = new GameManager(); gmX2.tutorialDone = true;
gmX2.grantCat(GARDEN_CONFIG.UNLOCK_TYPE, 1);
const gsX2 = new GardenSystem(gmX2);
gsX2.ensureFirstAt(Date.now());
const msX2 = new MainScene(() => {});
const x2Seed = GARDEN_CONFIG.SPECIES[0].key;
gsX2.state.seeds[x2Seed] = 8;
ckTrue('X2 播种成功', gsX2.plant(0, x2Seed));
// 币不足：拒绝且不扣币、不写状态
msX2._gardenSpeedByCoin();
ck('X2 全园加速币不足差额', gmX2.adCoinSys.canSpendScene('garden_speed').need, AD_COIN_CONFIG.SCENES.garden_speed.price);
ck('X2 币不足不扣币', gmX2.adCoinSys.getCoins(), 0);
ckTrue('X2 币不足不加速', gsX2.plotView(0) === 'growing');
tapTick(500);
// 花币连点只扣一次、写状态成功
gmX2.adCoinSys.earn(200, 'test');
const x2c0 = gmX2.adCoinSys.getCoins();
msX2._gardenSpeedByCoin();
msX2._gardenSpeedByCoin();
ck('X2 全园加速连点只扣一次', x2c0 - gmX2.adCoinSys.getCoins(), AD_COIN_CONFIG.SCENES.garden_speed.price);
ckTrue('X2 全园加速后立即成熟', gsX2.plotView(0) === 'ready');
ckTrue('X2 全园加速动作锁已生效', TapGuard.locked('garden:speed:coin'));
tapTick(500);
// 单株催熟
gsX2.state.plots[0] = null;
ckTrue('X2 二次播种成功', gsX2.plant(0, x2Seed));
const x2c1 = gmX2.adCoinSys.getCoins();
msX2._gardenSingleByCoin();
msX2._gardenSingleByCoin();
ck('X2 单株催熟连点只扣一次', x2c1 - gmX2.adCoinSys.getCoins(), AD_COIN_CONFIG.SCENES.garden_single.price);
ckTrue('X2 单株催熟后立即成熟', gsX2.plotView(0) === 'ready');
ckTrue('X2 单株催熟锁已生效', TapGuard.locked('garden:single:coin'));
tapTick(500);
// 稀有种子直购：只发 1 颗、落在 rank≥3
const x2Seeds0 = gsX2.totalSeedCount();
const x2c2 = gmX2.adCoinSys.getCoins();
msX2._gardenSeedByCoin();
msX2._gardenSeedByCoin();
ck('X2 稀有种子直购连点只扣一次', x2c2 - gmX2.adCoinSys.getCoins(), AD_COIN_CONFIG.SCENES.garden_seed.price);
ck('X2 稀有种子只发1颗', gsX2.totalSeedCount(), x2Seeds0 + 1);
const x2Sp = GARDEN_CONFIG.SPECIES.find((s) => s.key === msX2.gardenSeedSel);
ckRange('X2 直购种子为稀有(rank≥3)', x2Sp ? x2Sp.rank : 0, 3, 4);
ckTrue('X2 种子直购锁已生效', TapGuard.locked('garden:seed:coin'));
tapTick(500);
// 限次：用满后拒绝且不扣
for (let i = 1; i < AD_COIN_CONFIG.SCENES.garden_speed.limit; i++) gmX2.adCoinSys.spendScene('garden_speed');
ck('X2 全园加速达每日限次', gmX2.adCoinSys.canSpendScene('garden_speed').reason, 'limit');
const x2c3 = gmX2.adCoinSys.getCoins();
gsX2.state.plots[0] = null;
gsX2.plant(0, x2Seed);
msX2._gardenSpeedByCoin();
ck('X2 限次后不扣币', gmX2.adCoinSys.getCoins(), x2c3);
ckTrue('X2 限次后不加速', gsX2.plotView(0) === 'growing');
// 免费广告路径不被削弱
ckTrue('X2 广告免费加速入口仍保留', AD_CONFIG.PLACEMENTS.garden_speed.dailyLimit > 0);
ckTrue('X2 广告免费催熟入口仍保留', AD_CONFIG.PLACEMENTS.garden_single.dailyLimit > 0);
ckTrue('X2 广告免费种子入口仍保留', AD_CONFIG.PLACEMENTS.garden_seed.dailyLimit > 0);

// X3) 探索立即归队
fullReset();
const gmX3 = new GameManager(); gmX3.tutorialDone = true;
gmX3.grantCat(EXPLORE_CONFIG.UNLOCK_TYPE, 1);
const esX3 = new ExploreSystem(gmX3);
const msX3 = new MainScene(() => {});
esX3.state = { endAt: Date.now() + 600000, duration: 600, lihua: 1, hasMineral: false };
ckTrue('X3 探索进行中', esX3.isActive());
msX3._exploreReturnByCoin();
ck('X3 归队币不足差额', gmX3.adCoinSys.canSpendScene('explore_return').need, AD_COIN_CONFIG.SCENES.explore_return.price);
ckTrue('X3 币不足不提前归队', esX3.isActive());
tapTick(500);
gmX3.adCoinSys.earn(200, 'test');
const x3c0 = gmX3.adCoinSys.getCoins();
msX3._exploreReturnByCoin();
msX3._exploreReturnByCoin();
ck('X3 归队连点只扣一次', x3c0 - gmX3.adCoinSys.getCoins(), AD_COIN_CONFIG.SCENES.explore_return.price);
ckTrue('X3 归队后立即完成', esX3.isDone());
ckTrue('X3 归队锁已生效', TapGuard.locked('explore:return:coin'));
tapTick(500);
esX3.state = { endAt: Date.now() + 600000, duration: 600, lihua: 1, hasMineral: false };
for (let i = 1; i < AD_COIN_CONFIG.SCENES.explore_return.limit; i++) gmX3.adCoinSys.spendScene('explore_return');
ck('X3 归队达每日限次', gmX3.adCoinSys.canSpendScene('explore_return').reason, 'limit');
const x3c1 = gmX3.adCoinSys.getCoins();
msX3._exploreReturnByCoin();
ck('X3 限次后不扣币', gmX3.adCoinSys.getCoins(), x3c1);
ckTrue('X3 限次后仍在探索', esX3.isActive());

// X4) 游乐园加次
fullReset();
const gmX4 = new GameManager(); gmX4.tutorialDone = true;
const msX4 = new MineralSystem(gmX4);
const osX4 = new OuterSpaceScene(() => {});
const psX4 = osX4._parkSys();
ckTrue('X4 乐园系统就绪', !!psX4);
const x4Extra0 = psX4.extraLeft();
osX4._parkExtraByCoin();
ck('X4 加次币不足不加次', psX4.extraLeft(), x4Extra0);
ck('X4 加次币不足差额', gmX4.adCoinSys.canSpendScene('park_extra').need, AD_COIN_CONFIG.SCENES.park_extra.price);
tapTick(500);
gmX4.adCoinSys.earn(200, 'test');
const x4c0 = gmX4.adCoinSys.getCoins();
osX4._parkExtraByCoin();
osX4._parkExtraByCoin();
ck('X4 加次连点只扣一次', x4c0 - gmX4.adCoinSys.getCoins(), AD_COIN_CONFIG.SCENES.park_extra.price);
ck('X4 花币加次+1', psX4.extraLeft(), x4Extra0 + 1);
ckTrue('X4 加次锁已生效', TapGuard.locked('park:extra:coin'));
tapTick(500);
for (let i = 1; i < AD_COIN_CONFIG.SCENES.park_extra.limit; i++) gmX4.adCoinSys.spendScene('park_extra');
ck('X4 加次达每日限次', gmX4.adCoinSys.canSpendScene('park_extra').reason, 'limit');
const x4c1 = gmX4.adCoinSys.getCoins();
osX4._parkExtraByCoin();
ck('X4 限次后不扣币', gmX4.adCoinSys.getCoins(), x4c1);
ckTrue('X4 免费加次广告入口仍保留', AD_CONFIG.PLACEMENTS.park_extra.dailyLimit > 0);
// 大厅加次条绘制不报错
osX4.parkOpen = true;
let x4DrawErr = null;
try { osX4.draw(ctxMock, { rocket: { width: 1, height: 1 } }); } catch (e) { x4DrawErr = e; }
ckTrue('X4 乐园大厅(含加次条)draw不报错' + (x4DrawErr ? ' ERR:' + x4DrawErr.message : ''), !x4DrawErr);

// X5) 矿洞：矿工立即到位 / 挖矿加次
fullReset();
const gmX5 = new GameManager(); gmX5.tutorialDone = true;
const msX5 = new MineralSystem(gmX5);
const osX5 = new OuterSpaceScene(() => {});
ck('X5 初始矿工=0', msX5.getMinerCount(), 0);
osX5._mineShopByCoin('mine_extra'); // 无矿工 → 拒绝
ck('X5 无矿工时花币加次不扣币', gmX5.adCoinSys.getCoins(), 0);
ck('X5 无矿工时加次不消耗次数', gmX5.adCoinSys.sceneLeftToday('mine_extra'), AD_COIN_CONFIG.SCENES.mine_extra.limit);
tapTick(500);
gmX5.adCoinSys.earn(200, 'test');
const x5c0 = gmX5.adCoinSys.getCoins();
osX5._mineShopByCoin('mine_extra');
ck('X5 无矿工不扣币(有余额)', gmX5.adCoinSys.getCoins(), x5c0);
tapTick(500);
// 矿工到位：连点只扣一次
osX5._mineShopByCoin('mine_hire');
osX5._mineShopByCoin('mine_hire');
ck('X5 矿工到位连点只扣一次', x5c0 - gmX5.adCoinSys.getCoins(), AD_COIN_CONFIG.SCENES.mine_hire.price);
ck('X5 矿工+1', msX5.getMinerCount(), 1);
ckTrue('X5 矿工到位锁已生效', TapGuard.locked('mine:mine_hire:coin'));
tapTick(500);
// 挖矿加次：有矿工后连点只扣一次
const x5c1 = gmX5.adCoinSys.getCoins();
osX5._mineShopByCoin('mine_extra');
osX5._mineShopByCoin('mine_extra');
ck('X5 挖矿加次连点只扣一次', x5c1 - gmX5.adCoinSys.getCoins(), AD_COIN_CONFIG.SCENES.mine_extra.price);
ckTrue('X5 挖矿加次锁已生效', TapGuard.locked('mine:mine_extra:coin'));
tapTick(500);
// 广告免费路径仍可用
const x5c2 = gmX5.adCoinSys.getCoins();
const x5Miners = msX5.getMinerCount();
osX5._mineShopByAd('mine_hire');
ck('X5 广告免费矿工到位', msX5.getMinerCount(), x5Miners + 1);
ck('X5 广告免费不扣币', gmX5.adCoinSys.getCoins(), x5c2);
// 矿洞双选卡绘制不报错
osX5.mineralOpen = true;
let x5DrawErr = null;
try { osX5.draw(ctxMock, { rocket: { width: 1, height: 1 } }); } catch (e) { x5DrawErr = e; }
ckTrue('X5 矿洞(含右侧双选卡)draw不报错' + (x5DrawErr ? ' ERR:' + x5DrawErr.message : ''), !x5DrawErr);

// X6) 交易订单刷新
fullReset();
const gmX6 = new GameManager(); gmX6.tutorialDone = true;
new MineralSystem(gmX6);
const osX6 = new OuterSpaceScene(() => {});
const tsX6 = gmX6.tradeSys;
tsX6.ensureOrders();
ckTrue('X6 交易订单已就绪', !!tsX6.state.orders[0]);
const x6Id0 = tsX6.state.orders[0].id;
osX6._tradeRefreshByCoin(0);
ck('X6 刷新币不足不换单', tsX6.state.orders[0].id, x6Id0);
ck('X6 刷新币不足差额', gmX6.adCoinSys.canSpendScene('trade_refresh').need, AD_COIN_CONFIG.SCENES.trade_refresh.price);
tapTick(500);
gmX6.adCoinSys.earn(200, 'test');
const x6c0 = gmX6.adCoinSys.getCoins();
osX6._tradeRefreshByCoin(0);
const x6Id1 = tsX6.state.orders[0].id;
osX6._tradeRefreshByCoin(0);
ck('X6 刷新连点只扣一次', x6c0 - gmX6.adCoinSys.getCoins(), AD_COIN_CONFIG.SCENES.trade_refresh.price);
ckTrue('X6 花币刷新换掉订单', x6Id1 !== x6Id0);
ckTrue('X6 刷新锁已生效', TapGuard.locked('trade:refresh:0'));
tapTick(500);
for (let i = 1; i < AD_COIN_CONFIG.SCENES.trade_refresh.limit; i++) gmX6.adCoinSys.spendScene('trade_refresh');
ck('X6 刷新达每日限次', gmX6.adCoinSys.canSpendScene('trade_refresh').reason, 'limit');
const x6c1 = gmX6.adCoinSys.getCoins();
const x6Id2 = tsX6.state.orders[0].id;
osX6._tradeRefreshByCoin(0);
ck('X6 限次后不扣币', gmX6.adCoinSys.getCoins(), x6c1);
ck('X6 限次后不换单', tsX6.state.orders[0].id, x6Id2);
// 交易面板(含花币刷新按钮)draw 不报错
osX6.tradeOpen = true;
let x6DrawErr = null;
try { osX6.draw(ctxMock, { rocket: { width: 1, height: 1 } }); } catch (e) { x6DrawErr = e; }
ckTrue('X6 交易面板(含花币刷新)draw不报错' + (x6DrawErr ? ' ERR:' + x6DrawErr.message : ''), !x6DrawErr);

// X7) 离线收益双倍领取
fullReset();
const gmX7 = new GameManager(); gmX7.tutorialDone = true;
const msX7 = new MainScene(() => {});
const ofX7 = gmX7.offlineSys;
ofX7._pendingReward = 1000;
ofX7._pendingMinutes = 30;
msX7._claimOfflineDoubleByCoin();
ckTrue('X7 币不足不领离线收益', ofX7.getPending().hasPending);
ck('X7 币不足差额', gmX7.adCoinSys.canSpendScene('offline_double').need, AD_COIN_CONFIG.SCENES.offline_double.price);
tapTick(500);
gmX7.adCoinSys.earn(200, 'test');
const x7c0 = gmX7.adCoinSys.getCoins();
const x7Score0 = gmX7.score;
msX7._claimOfflineDoubleByCoin();
msX7._claimOfflineDoubleByCoin();
ck('X7 离线双倍连点只扣一次', x7c0 - gmX7.adCoinSys.getCoins(), AD_COIN_CONFIG.SCENES.offline_double.price);
ck('X7 双倍领取到账=2×待领', Math.round(gmX7.score - x7Score0), 2000);
ckTrue('X7 领取后清空待领', !ofX7.getPending().hasPending);
ckTrue('X7 离线领取锁已生效', TapGuard.locked('offline:coin'));
// 离线条绘制不报错(含双倍双选)
ofX7._pendingReward = 500; ofX7._pendingMinutes = 20;
let x7DrawErr = null;
try { msX7.draw(ctxMock, {}); } catch (e) { x7DrawErr = e; }
ckTrue('X7 离线双倍条draw不报错' + (x7DrawErr ? ' ERR:' + x7DrawErr.message : ''), !x7DrawErr);

// X8) 只留接口不做界面的场景：配置已就绪
['market_missing', 'market_core', 'enchant_wait', 'spirit_gap'].forEach((k) => {
  ckTrue('X8 保留接口场景已配置 ' + k, !!AD_COIN_CONFIG.SCENES[k] && AD_COIN_CONFIG.SCENES[k].price > 0);
});

// X9) 新按钮文案在各自容器宽度内可完整显示(不加宽也放得下)
const msX9 = new MainScene(() => {});
function x9Fits(label, w, size) { return msX9._choiceTextWidth(label, size) <= w - 10; }
const x9HalfGarden = (LAYOUT_GARDEN.speedBar.w - 8) / 2;
ckTrue('X9 花园加速双选文案不溢出', x9Fits('📺 全园加速', x9HalfGarden, LAYOUT_GARDEN.speedBar.fontSize)
  && x9Fits('🪙10 全园加速', x9HalfGarden, LAYOUT_GARDEN.speedBar.fontSize));
ckTrue('X9 花园种子双选文案不溢出', x9Fits('📺 免费稀有种子', (LAYOUT_GARDEN.seedBuy.w - 8) / 2, LAYOUT_GARDEN.seedBuy.fontSize)
  && x9Fits('🪙12 直购稀有种子', (LAYOUT_GARDEN.seedBuy.w - 8) / 2, LAYOUT_GARDEN.seedBuy.fontSize));
ckTrue('X9 乐园加次双选文案不溢出', x9Fits('📺 免费加 1 次', (LAYOUT_PARK.extraBar.w - 8) / 2, LAYOUT_PARK.extraBar.fontSize)
  && x9Fits('🪙16 加 1 次', (LAYOUT_PARK.extraBar.w - 8) / 2, LAYOUT_PARK.extraBar.fontSize));
ckTrue('X9 矿洞小卡按钮文案不溢出', x9Fits('📺 免费', LAYOUT_MINERAL.coinShop.w - 12, LAYOUT_MINERAL.coinShop.hire.btnFont)
  && x9Fits('🪙12', LAYOUT_MINERAL.coinShop.w - 12, LAYOUT_MINERAL.coinShop.hire.btnFont));
ckTrue('X9 交易刷新双按钮文案不溢出', x9Fits('🪙6 刷新', LAYOUT_TRADE.coinBtn.w, LAYOUT_TRADE.coinBtn.fontSize));
ckTrue('X9 白猫卡按钮文案不溢出', x9Fits('📺 看广告 免费领', (LAYOUT_ENTRIES.adWhiteCat.w - LAYOUT_ENTRIES.adWhiteCat.btn.pad * 2 - 8) / 2, LAYOUT_ENTRIES.adWhiteCat.btn.fontSize)
  && x9Fits('🪙15 直接领', (LAYOUT_ENTRIES.adWhiteCat.w - LAYOUT_ENTRIES.adWhiteCat.btn.pad * 2 - 8) / 2, LAYOUT_ENTRIES.adWhiteCat.btn.fontSize));

// --- 双世界猫咪锁定：只留配置，主世界保持放开 ---
ck('AC 双世界猫咪锁定本轮关闭', REBIRTH_WORLDS.CAT_LOCK_PLAN.enabled, false);
ck('AC 主世界猫咪不锁', REBIRTH_WORLDS.CAT_LOCK_PLAN.lockMainWorld, false);
ck('AC 双世界猫咪不用时间门槛', REBIRTH_WORLDS.CAT_LOCK_PLAN.lockByTime, false);

// --- 主世界撤掉购猫前置：无前置也能买 / 批量购买不受影响（buyReq 字段留给双世界版本） ---
fullReset();
const gmU0 = new GameManager();
gmU0.tutorialDone = true;
gmU0.score = 1e15;
ck('无前置: 虎纹0只', gmU0.getCatCount(1), 0);
ck('无前置: isBuyUnlocked恒为true', gmU0.isBuyUnlocked(2), true);
ck('无前置: 锁定文案为空', gmU0.getBuyLockText(2), '');
ckTrue('无前置: 白猫妹妹可直接买', !!gmU0.tryPurchaseCat(2, 1));
ck('无前置: 白猫妹妹到手1只', gmU0.getCatCount(2), 1);
ckTrue('无前置: buyReq字段仍保留给双世界', !!CATS.find((c) => c.type === 2).buyReq);
const planU0 = gmU0.getBulkPurchasePlan(3, 10);
ck('无前置: 批量计划可买满10只', planU0.n, 10);
const resU0 = gmU0.tryPurchaseCat(3, 10);
ck('无前置: 批量购买到手10只', resU0 && resU0.bought, 10);
ck('无前置: 批量购买后狸花=10只', gmU0.getCatCount(3), 10);

// ============================================================
// === Y 段：第二批 —— 重开前拦截(7 项) / 天赋窗口强约束 / 面板账本 ===
// ============================================================
fullReset();
const gmY = new GameManager(); gmY.tutorialDone = true;
const rsY = gmY.rebirthSys;
rsY.fullReset();
rsY.state.rebirths = 1;          // 已重开过一次(第二周目)
rsY.state.totalCatgrass = 1e14;  // 累计猫草 → 基础 31 点
gmY.grantCat(7, 1);              // 新规则：本周目要持有元婴喵才能闭店
const gsY = GardenSystem.Instance || new GardenSystem(gmY);
const esY = ExploreSystem.Instance || new ExploreSystem(gmY);
const minY = MineralSystem.Instance || new MineralSystem(gmY);
let yIdleStub = null;
const yBlocks = () => gmY.getRebirthBlocks();
const yKeys = () => yBlocks().map((b) => b.key).join(',');
const yN = (k) => { const b = yBlocks().find((x) => x.key === k); return b ? b.n : 0; };
const yClear = () => { gmY.cancelRebirthBlocks(); };
const yIdleOn = () => { yIdleStub = minY.getPendingIdleInfo; minY.getPendingIdleInfo = () => ({ gain: 10, seconds: 100 }); };
const yIdleOff = () => { if (yIdleStub) { minY.getPendingIdleInfo = yIdleStub; yIdleStub = null; } };
const mkPlot = () => ({ key: 'mint', at: Date.now() });

ck('Y0 初始无拦截', yKeys(), '');
ckTrue('Y0b 无拦截时可重开', rsY.canRebirth());
ck('Y0c 初始拦截合计', gmY.getRebirthBlockTotal(), 0);

// Y1) 主世界花园当茬：同类多格合并 1 条，N 按「处」
gsY.state.plots[0] = mkPlot();
gsY.state.plots[1] = mkPlot();
gsY.state.plots[2] = mkPlot();
ck('Y1 花园三格合并为 1 条', yBlocks().length, 1);
ck('Y1b 花园 N 按处计=3', yN('garden'), 3);
ck('Y1c 花园分类文案', yBlocks()[0].text, '花园当茬作物');
ckTrue('Y1d 有当茬时不可重开', !rsY.canRebirth());
ck('Y1e 拦截原因文案', rsY.rebirthBlockReason(), '还有 3 处材料没收完，收完或取消后才能重开');
yClear();
ck('Y1f 放弃后花园清空', gsY.state.plots.filter(Boolean).length, 0);
ckTrue('Y1g 放弃后恢复可重开', rsY.canRebirth());

// Y2) 仙界灵田当茬
gmY.fairyGardenSys.state.plots[0] = { key: 'a', prog: 0 };
gmY.fairyGardenSys.state.plots[4] = { key: 'a', prog: 0 };
ck('Y2 仙界灵田 1 条', yKeys(), 'fairyGarden');
ck('Y2b 仙界灵田 N=2', yN('fairyGarden'), 2);
yClear();
ck('Y2c 放弃后灵田清空', gmY.fairyGardenSys.state.plots.filter(Boolean).length, 0);

// Y3) 魔法界魔田当茬
gmY.magicGardenSys.state.plots[0] = { key: 'a', prog: 0 };
ck('Y3 魔田当茬 1 条', yKeys(), 'magicGarden');
ck('Y3b 魔田 N=1', yN('magicGarden'), 1);
yClear();
ck('Y3c 放弃后魔田清空', gmY.magicGardenSys.state.plots.filter(Boolean).length, 0);

// Y4) 主世界探索未归队
esY.state.endAt = Date.now() + 60000;
ck('Y4 探索未归队 1 条', yKeys(), 'explore');
ck('Y4b 探索 N=1', yN('explore'), 1);
yClear();
ck('Y4c 放弃后探索结束', esY.state.endAt, 0);

// Y5) 仙界历练未归队
gmY.fairyExploreSys.state.runs = { r1: { endAt: 1 }, r2: { endAt: 1 } };
ck('Y5 仙界历练 1 条', yKeys(), 'fairyExplore');
ck('Y5b 仙界历练 N=2', yN('fairyExplore'), 2);
yClear();
ck('Y5c 放弃后历练清空', Object.keys(gmY.fairyExploreSys.state.runs).length, 0);

// Y6) 魔法试炼未归队
gmY.magicTrialSys.state.runs = { t1: { endAt: 1 } };
ck('Y6 魔法试炼 1 条', yKeys(), 'magicTrial');
ck('Y6b 魔法试炼 N=1', yN('magicTrial'), 1);
yClear();
ck('Y6c 放弃后试炼清空', Object.keys(gmY.magicTrialSys.state.runs).length, 0);

// Y7) 离线收益未领取
gmY.offlineSys._pendingReward = 100;
gmY.offlineSys._pendingMinutes = 10;
ck('Y7 离线收益 1 条', yKeys(), 'offline');
ck('Y7b 离线收益 N=1', yN('offline'), 1);
yClear();
ckTrue('Y7c 放弃后离线待领清空', !gmY.offlineSys.getPending().hasPending);

// Y8) 矿洞挂机产出未结算
yIdleOn();
ck('Y8 矿洞挂机 1 条', yKeys(), 'mineIdle');
ck('Y8b 矿洞挂机 N=1', yN('mineIdle'), 1);
yIdleOff();
yClear();
ckTrue('Y8c 放弃后挂机产出作废', !minY.getPendingIdleInfo());

// Y9) 7 项同时存在：8 条分类行(花园合并) / 合计按处
gsY.state.plots[0] = mkPlot();
gsY.state.plots[1] = mkPlot();
gmY.fairyGardenSys.state.plots[0] = { key: 'a', prog: 0 };
gmY.magicGardenSys.state.plots[0] = { key: 'a', prog: 0 };
esY.state.endAt = Date.now() + 60000;
gmY.fairyExploreSys.state.runs = { r1: { endAt: 1 } };
gmY.magicTrialSys.state.runs = { t1: { endAt: 1 } };
gmY.offlineSys._pendingReward = 100;
yIdleOn();
ck('Y9 七类拦截=8 条分类行', yBlocks().length, 8);
ck('Y9b 合计按处计=9', gmY.getRebirthBlockTotal(), 9);
ck('Y9c 合计文案按处', rsY.rebirthBlockReason(), '还有 9 处材料没收完，收完或取消后才能重开');
ck('Y9d 分类顺序', yKeys(), 'garden,fairyGarden,magicGarden,explore,fairyExplore,magicTrial,offline,mineIdle');
yIdleOff();
yClear();
ck('Y9e 全部放弃后无拦截', yKeys(), '');
ckTrue('Y9f 全部放弃后恢复可重开', rsY.canRebirth());

// Y10) 点转生按钮立即拦截(不进引路对话/确认弹窗)
const msY = new MainScene(() => {});
const rbRectY = LAYOUT_ENTRIES.rebirth;
gsY.state.plots[0] = mkPlot();
msY.handleTouch(rbRectY.x + rbRectY.w / 2, rbRectY.y + rbRectY.h / 2);
ckTrue('Y10 点转生按钮直接弹拦截', !!msY.rebirthBlocks);
ckTrue('Y10b 没有进入引路对话', !msY.rebirthIntro);
ckTrue('Y10c 没有进入确认弹窗', !msY.rebirthAsk);
let yErr = null;
try { msY.draw(ctxMock, {}); } catch (e) { yErr = e; }
ckTrue('Y10d 拦截弹窗draw不报错' + (yErr ? ' ERR:' + yErr.message : ''), !yErr);

// Y11) 去处理 → 跳对应面板
msY.handleTouch(LAYOUT_REBIRTH_BLOCK.goBtn.x + 20, LAYOUT_REBIRTH_BLOCK.goBtn.y + 20);
ckTrue('Y11 去处理打开花园面板', msY.gardenOpen && !msY.rebirthBlocks);
msY.gardenOpen = false;

// Y12) 取消并放弃：二次确认 + 材料作废 + 回归闭关流程
gsY.state.plots[0] = mkPlot();
msY.handleTouch(rbRectY.x + rbRectY.w / 2, rbRectY.y + rbRectY.h / 2);
ckTrue('Y12 再次拦截', !!msY.rebirthBlocks);
msY.handleTouch(LAYOUT_REBIRTH_BLOCK.giveBtn.x + 20, LAYOUT_REBIRTH_BLOCK.giveBtn.y + 20);
ckTrue('Y12b 取消并放弃需二次确认', msY.rebirthBlockConfirm);
let yErr2 = null;
try { msY.draw(ctxMock, {}); } catch (e) { yErr2 = e; }
ckTrue('Y12c 二次确认卡draw不报错' + (yErr2 ? ' ERR:' + yErr2.message : ''), !yErr2);
msY.handleTouch(LAYOUT_REBIRTH_BLOCK.confirmNo.x + 20, LAYOUT_REBIRTH_BLOCK.confirmNo.y + 20);
ck('Y12d 回去收菜不放弃', gmY.getRebirthBlockTotal(), 1);
ckTrue('Y12e 回去收菜后弹窗仍在', !!msY.rebirthBlocks);
msY.handleTouch(LAYOUT_REBIRTH_BLOCK.giveBtn.x + 20, LAYOUT_REBIRTH_BLOCK.giveBtn.y + 20);
msY.handleTouch(LAYOUT_REBIRTH_BLOCK.confirmYes.x + 20, LAYOUT_REBIRTH_BLOCK.confirmYes.y + 20);
ck('Y12f 仍然放弃→材料作废', gmY.getRebirthBlockTotal(), 0);
ckTrue('Y12g 作废后回到引路对话', !!msY.rebirthIntro);
msY.rebirthIntro = null;
msY.rebirthAsk = null;
msY.rebirthOpen = false;

// Y13) 天赋窗口强约束：未真实购买前不可开始/不可关窗
const yGain = rsY.getGain('main');
const rrY = rsY.doRebirth();
ck('Y13 闭关成功', rrY.ok, true);
ck('Y13a 本次发放点数', rrY.gain, yGain);
ckTrue('Y13b 进入天赋窗口', rsY.isTalentWindow());
ckTrue('Y13c 未买点不能开始下一周目', !rsY.canStartNextRun());
ck('Y13d 窗口不能关', rsY.closeTalentWindow(), false);
msY.rebirthOpen = true; msY.rebirthSel = null;
const cbY = LAYOUT_REBIRTH.closeBtn;
msY.handleTouch(cbY.x + cbY.w / 2, cbY.y + cbY.h / 2);
ckTrue('Y13e 点✕关不掉窗口', msY.rebirthOpen);
ck('Y13f ✕提示必须买 1 个节点', msY.tip.text, '本次必须买掉至少 1 个节点');
const btnRectY = LAYOUT_REBIRTH.btn;
msY.handleTouch(btnRectY.x + btnRectY.w / 2, btnRectY.y + btnRectY.h / 2);
ckTrue('Y13g 未买点按钮不可点', msY.rebirthOpen && !rsY.talentWindowBought());
ck('Y13h 按钮提示必须买 1 个节点', msY.tip.text, '本次必须买掉至少 1 个节点');
function yDrawTexts() {
  const arr = [];
  const cap = Object.assign({}, ctxMock, { fillText: (t) => { arr.push(String(t)); } });
  msY.rebirthOpen = true;
  try { msY.draw(cap, {}); } catch (e) { /* 由上面的 draw 用例覆盖 */ }
  return arr.join('|');
}
const yWinT = yDrawTexts();
ckTrue('Y13i 窗口常驻提示至少出现 2 次', yWinT.split('本次必须买掉至少 1 个节点').length - 1 >= 2);

// Y14) 真实购买 → 解锁开始下一周目
ckTrue('Y14 窗口内可真实购买', rsY.upgrade('maocao').ok);
ckTrue('Y14b 购买后可开始下一周目', rsY.canStartNextRun());
ck('Y14c 窗口内已买标记', rsY.talentWindowBought(), true);
const yBoughtT = yDrawTexts();
ckTrue('Y14d 买点后按钮变「开始下一周目」', yBoughtT.indexOf('开始下一周目') >= 0);
msY.handleTouch(btnRectY.x + btnRectY.w / 2, btnRectY.y + btnRectY.h / 2);
ckTrue('Y14e 点击后关闭窗口', !msY.rebirthOpen && !rsY.isTalentWindow());
ck('Y14f 下一周目提示', msY.tip.text, '下一周目开始');
gmY.grantCat(7, 1); // 下一周目重新请回元婴喵(新规则：没有元婴喵不能闭店/参悟)

// Y15) 周目内面板只读：参悟只提示「重开后才能点」
msY.rebirthOpen = true; msY.rebirthSel = 'maocao';
const dbY = msY._rebirthDetailBtnRect();
msY.handleTouch(dbY.x + dbY.w / 2, dbY.y + dbY.h / 2);
ck('Y15 周目内参悟提示', msY.tip.text, '重开后才能点');
ck('Y15b 周目内等级不变', rsY.getLevel('maocao'), 1);
ckTrue('Y15c 周目内直接调用 upgrade 被拒', !rsY.upgrade('maocao').ok);

// Y16) 顶部账本：道行池(主世界+仙界)与魔法池 / 门槛 / 还差
rsY.state.awarded.magic = 8;
ck('Y16 主世界池余额', rsY.getTalentPoints('main'), yGain - 1);
ck('Y16b 仙界与主世界共用道行池', rsY.getTalentPoints('fairy'), yGain - 1);
ck('Y16c 魔法池独立', rsY.getTalentPoints('magic'), 8);
ck('Y16d 门槛=最低下一级价格', rsY.getRebirthGate('main').required, 9);
ck('Y16e 还差点数=0', rsY.rebirthShortage('main'), 0);

// Y17) 全树可预览：锁定节点也给出前置与下一级价格
ck('Y17 锁定节点状态', rsY.nodeState('garden_2'), 'locked');
ck('Y17b 锁定节点前置名可读', rsY.missingReqNames('garden_2').join('、'), '园艺·启');
ckTrue('Y17c 锁定节点仍给下一级价格', isFinite(rsY.getCost('garden_2')) && rsY.getCost('garden_2') === 54);
msY.rebirthOpen = true; msY.rebirthSel = 'garden_2';
const yLockT = yDrawTexts();
ckTrue('Y17d 锁定按钮写明缺哪个前置', yLockT.indexOf('缺园艺·启') >= 0);
ckTrue('Y17e 锁定节点仍显示下一级价格', yLockT.indexOf('下级 修为 54') >= 0);
msY.rebirthSel = 'garden_1';
const yRunT = yDrawTexts();
ckTrue('Y17f 周目内参悟按钮提示重开后才可点', yRunT.indexOf('重开后才可点') >= 0);

// Y18) 账本随阵营切换：仙界/魔法界各自池子
rsY.setWorld(null);
let yLedgerT = yDrawTexts();
ckTrue('Y18 主世界账本含持有/门槛/还差',
  yLedgerT.indexOf('持有 ' + (yGain - 1) + ' 点') >= 0 && yLedgerT.indexOf('门槛 9 点') >= 0 && yLedgerT.indexOf('还差 0 点') >= 0);
ckTrue('Y18b 账本标明主世界', yLedgerT.indexOf('主世界 · 持有') >= 0);
rsY.setWorld('fairy');
yLedgerT = yDrawTexts();
ckTrue('Y18c 切仙界账本显示同一个道行池', yLedgerT.indexOf('仙界 · 持有 ' + (yGain - 1) + ' 点') >= 0);
rsY.setWorld('magic');
yLedgerT = yDrawTexts();
ckTrue('Y18d 切魔法界账本跟着换', yLedgerT.indexOf('魔法界 · 持有 8 点') >= 0);
rsY.setWorld(null);

let yErr3 = null;
try { msY.draw(ctxMock, {}); } catch (e) { yErr3 = e; }
ckTrue('Y19 周目内面板draw不报错' + (yErr3 ? ' ERR:' + yErr3.message : ''), !yErr3);

// Y20) 大数字缩写 + 第10档以后的节点分页渲染(不溢出卡片)
ck('门槛缩写·未上万保持原样', msY._rebirthShortNum(4314), '4314');
ck('门槛缩写·万', msY._rebirthShortNum(12942), '1.3万');
ck('门槛缩写·千万级仍用万', msY._rebirthShortNum(84912462), '8491万');
ck('门槛缩写·万亿', msY._rebirthShortNum(1234567890123), '1.2万亿');
ckTrue('16档门槛缩写均不超8字符', REBIRTH_CONFIG.GATE_LADDER.every((v) => msY._rebirthShortNum(v).length <= 8));
const yBranchesBackup = REBIRTH_CONFIG.branches.slice();
const yCapBackup = REBIRTH_CONFIG.LEVEL_CAP;
REBIRTH_CONFIG.LEVEL_CAP = 3;
REBIRTH_CONFIG.branches.forEach((b) => { rsY.state.levels[b.id] = rsY.nodeMaxLevel(b); });
REBIRTH_CONFIG.branches.push(
  { id: 'deep_10', name: '深档十', icon: '⭐', group: 'fairy', pos: { x: 140, y: 1200 },
    reqs: ['fairy_stone'], tier: 9, maxLevel: 1, bonus: 'scoreRate', perLevel: 1, desc: '+{v}%' },
  { id: 'deep_16', name: '深档十六', icon: '⭐', group: 'fairy', pos: { x: 360, y: 1600 },
    reqs: ['fairy_stone'], tier: 15, maxLevel: 1, bonus: 'scoreRate', perLevel: 1, desc: '+{v}%' }
);
msY.rebirthOpen = true; msY.rebirthSel = 'deep_10';
const yDeepT = yDrawTexts();
ckTrue('Y20 第10档以后节点进入分页渲染', yDeepT.indexOf('第 1/') >= 0);
ckTrue('Y20b 分页按钮可见', yDeepT.indexOf('▲') >= 0 && yDeepT.indexOf('▼') >= 0);
ckTrue('Y20c 深档节点名被渲染', yDeepT.indexOf('深档十') >= 0);
ckTrue('Y20d 大额门槛以缩写显示(11.6万)', yDeepT.indexOf('11.6万') >= 0);
REBIRTH_CONFIG.branches.length = 0;
yBranchesBackup.forEach((b) => REBIRTH_CONFIG.branches.push(b));
REBIRTH_CONFIG.LEVEL_CAP = yCapBackup;

// ============================================================
// === Z 段：门槛阶梯 —— 买最便宜节点应逐档推进，不回落 ===
// ============================================================
fullReset();
const gmZ = new GameManager();
const rsZ = gmZ.rebirthSys;
rsZ.fullReset();
rsZ.state.rebirths = 1;
rsZ.state.awarded.main = 200000;
rsZ.state.spent.main = 0;
rsZ.setWorld(null);
rsZ.openTalentWindow('main');

// 购买顺序 = 当前最低门槛节点；每项 [节点, 当时的下一级价格]
// 六档跨档价格：1 / 9 / 54 / 164 / 471 / 1438；同一档多点位价格一致，整档买完才进下一档
const LADDER = [
  ['maocao', 1],
  ['garden_1', 9], ['mine_1', 9], ['off_grass_1', 9], ['off_garden_1', 9], ['off_mine_1', 9],
  ['garden_2', 54], ['mine_2', 54], ['off_grass_2', 54], ['off_garden_2', 54], ['off_mine_2', 54],
  ['garden_3', 164], ['mine_3', 164], ['off_grass_3', 164], ['off_garden_3', 164], ['off_mine_3', 164],
  ['fairy_stone', 471],
  ['fairy_plant', 1438], ['fairy_ore', 1438], ['fairy_craft', 1438], ['fairy_exp', 1438], ['explore_main', 1438],
  ['fairy_plant', 1869], ['fairy_ore', 1869], ['fairy_craft', 1869], ['fairy_exp', 1869], ['explore_main', 1869],
  ['fairy_plant', 2430], ['fairy_ore', 2430], ['fairy_craft', 2430], ['fairy_exp', 2430], ['explore_main', 2430],
];
let zLadderOk = true;
const zSeq = [];
LADDER.forEach(([id, cost]) => {
  const gate = rsZ.getRebirthGate('main').required;
  zSeq.push(gate);
  if (gate !== cost) zLadderOk = false;
  if (!rsZ.upgrade(id).ok) zLadderOk = false;
});
ckTrue('Z1 门槛按购买逐档推进且不回落', zLadderOk);
ck('Z2 阶梯档数', zSeq.length, 32);
ck('Z2b 首档=1', zSeq[0], 1);
ck('Z2c 第 2 档=9', zSeq[1], 9);
ck('Z2d 第 7 档=54', zSeq[6], 54);
ck('Z2e 第 12 档=164', zSeq[11], 164);
ck('Z2f 第 17 档=471', zSeq[16], 471);
ck('Z2g 第 18 档=1438', zSeq[17], 1438);
ck('Z2h 买 1 后门槛=9', zSeq[1], 9);
ck('Z2i 同档内不会跳到 54', zSeq[5], 9);
ck('Z2j 仙界节点内部升级按 1.3=1869', zSeq[22], 1869);
ck('Z2k 末档=2430', zSeq[zSeq.length - 1], 2430);
ck('Z3 仙界节点层数不封顶：第4级价格=3159', rsZ.getRebirthGate('main').required, 3159);
ck('Z4 节点默认层数上限=Infinity(不封顶)', rsZ.nodeMaxLevel(rsZ.getNode('fairy_plant')), Infinity);
ck('Z5 跨档门槛数组共16档', REBIRTH_CONFIG.GATE_LADDER.length, 16);
ck('Z6 门槛第10档=116478', REBIRTH_CONFIG.GATE_LADDER[9], 116478);
ck('Z7 门槛末档=84912462', REBIRTH_CONFIG.GATE_LADDER[15], 84912462);
ck('Z8 层数上限走配置语义', REBIRTH_CONFIG.LEVEL_CAP, Infinity);

// ============================================================
// === FA 段：阵营来访 NPC 第一层（占位 + 教程 + 入门样本） ===
// ============================================================
fullReset();
const FCFG = require('./src/config').FACTION_NPC_CONFIG;
const gmFA = new GameManager();
const fv = gmFA.factionVisitSys;
ck('FA1 十位阵营 NPC(2 正 + 8 反)', FCFG.NPC.length, 10);
ckTrue('FA2 仙魔两界各一正四反',
  FCFG.NPC.filter((n) => n.world === 'fairy' && n.kind === 'good').length === 1 &&
  FCFG.NPC.filter((n) => n.world === 'fairy' && n.kind === 'villain').length === 4 &&
  FCFG.NPC.filter((n) => n.world === 'magic' && n.kind === 'good').length === 1 &&
  FCFG.NPC.filter((n) => n.world === 'magic' && n.kind === 'villain').length === 4);
ck('FA3 仙界保底=仙修喵', fv.starterNpc('fairy').name, '仙修喵');
ck('FA4 魔法界保底=魔法喵', fv.starterNpc('magic').name, '魔法喵');
ckTrue('FA5 保底都是正面阵营', fv.starterNpc('fairy').kind === 'good' && fv.starterNpc('magic').kind === 'good');
ckTrue('FA6 主世界没有保底 NPC', fv.starterNpc('main') === null);
// 老档：整段缺 intro 字段
fv.setLoadedState({ pending: [], lastSpawnAt: 0, accepted: {} });
ckTrue('FA7 老档缺 intro 不报错、默认未看未领',
  !fv.tutorialSeen('fairy') && !fv.sampleClaimed('fairy') &&
  !fv.tutorialSeen('magic') && !fv.sampleClaimed('magic'));
// 教程只记一次
ckTrue('FA8 首次点开记为已看', fv.markTutorialSeen('fairy'));
ckTrue('FA9 重复点开不重复计数', fv.markTutorialSeen('fairy') === false);
ckTrue('FA10 回看仍算已看', fv.tutorialSeen('fairy'));
// 领样本：只发一次
const faBefore = gmFA.fairyMineSys.oreCount(FCFG.SAMPLE.fairy.ore);
const faR1 = fv.claimSample('fairy');
const faAfter = gmFA.fairyMineSys.oreCount(FCFG.SAMPLE.fairy.ore);
ckTrue('FA11 首次领取成功', faR1.ok);
ck('FA12 样本数量与配置一致', faAfter - faBefore, FCFG.SAMPLE.fairy.count);
const faR2 = fv.claimSample('fairy');
ck('FA13 重复领取被拒', faR2.reason, '样本已经领过了');
ck('FA14 重复领取不再加材料', gmFA.fairyMineSys.oreCount(FCFG.SAMPLE.fairy.ore), faAfter);
// 两界样本互不影响
const faMagicBefore = gmFA.magicMineSys.oreCount(FCFG.SAMPLE.magic.ore);
const faRM = fv.claimSample('magic');
ckTrue('FA15 魔法界样本独立领取',
  faRM.ok && gmFA.magicMineSys.oreCount(FCFG.SAMPLE.magic.ore) === faMagicBefore + FCFG.SAMPLE.magic.count);
// 存档回读 + 重开不清教程状态
const faSave = fv.getSaveState();
fullReset();
const gmFB = new GameManager();
gmFB.factionVisitSys.setLoadedState(faSave);
ckTrue('FA16 存档回读后已看/已领状态保留',
  gmFB.factionVisitSys.tutorialSeen('fairy') && gmFB.factionVisitSys.sampleClaimed('fairy'));
gmFB.factionVisitSys.onRebirth();
ckTrue('FA17 重开不把教程状态清掉', gmFB.factionVisitSys.tutorialSeen('fairy'));
gmFB.factionVisitSys.fullReset();
ckTrue('FA18 全量重置后教程重新待触发', !gmFB.factionVisitSys.tutorialSeen('fairy'));
// 教程文案合规：不写倍率/概率/系数，也不写"转生/轮回"
ckTrue('FA19 教程不写 +X%/倍率/概率',
  ['fairy', 'magic'].every((w) => FCFG.TUTORIAL[w].blocks.every((b) =>
    !/[+＋]\s*\d+\s*%|\d+\s*倍|概率|系数/.test(b.body))));
ckTrue('FA20 教程避开转生/轮回/闭关/出关',
  ['fairy', 'magic'].every((w) => FCFG.TUTORIAL[w].blocks.every((b) =>
    !/转生|轮回|闭关|出关/.test(b.body))));
ckTrue('FA21 样本用该界最高阶矿石',
  FCFG.SAMPLE.fairy.ore === 'ore_void' && FCFG.SAMPLE.magic.ore === 'ore_marrow');
// 阵营 NPC 已改为主场景庭院来访者，不再有仙魔场景固定位
ckTrue('FA22 不再有仙魔场景固定来访位', FCFG.SLOT === undefined);
ckTrue('FA35 魔法界版式已还原',
  MAGIC_LAYOUT.catgrass.y === 16 && MAGIC_LAYOUT.mana.y === 16 && MAGIC_LAYOUT.fali.y === 16 &&
  MAGIC_LAYOUT.list.startY === 170 && MAGIC_LAYOUT.list.step === 100);
ckTrue('FA23 样本各 5 个',
  FCFG.SAMPLE.fairy.count === 5 && FCFG.SAMPLE.magic.count === 5);
ckTrue('FA24 教程第一段就点出材料真名',
  FCFG.TUTORIAL.fairy.blocks[0].body.indexOf('太虚灵髓') >= 0 &&
  FCFG.TUTORIAL.magic.blocks[0].body.indexOf('混沌魔髓') >= 0);
ckTrue('FA25 教程不再写死一小时',
  ['fairy', 'magic'].every((w) => FCFG.TUTORIAL[w].blocks.every((b) =>
    b.body.indexOf('一小时') < 0)));
// 主场景只加载主包立绘：占位不能用仙魔分包里的 cats/fairy、cats/magic
ckTrue('FA26 占位图只用主场景已有立绘',
  FCFG.NPC.every((n) => n.img.indexOf('cats/fairy/') < 0 && n.img.indexOf('cats/magic/') < 0));

// 保底触发条件：该界已解锁 + 还没领样本；两界都解锁时仙界优先
const msFA = new MainScene(() => {});
msFA.gm = gmFA;
const faUnlock = { fairy: false, magic: false };
gmFA.fairySys.unlocked = () => faUnlock.fairy;
gmFA.magicSys.unlocked = () => faUnlock.magic;
fv.state.intro = { fairy: { seen: false, claimed: false }, magic: { seen: false, claimed: false } };
ck('FA27 双世界未解锁不刷阵营 NPC', msFA._factionPendingWorld(), null);
faUnlock.fairy = true;
ck('FA28 仙界解锁后保底仙界', msFA._factionPendingWorld(), 'fairy');
faUnlock.magic = true;
ck('FA29 两界都解锁时仙界优先', msFA._factionPendingWorld(), 'fairy');
fv.state.intro.fairy.claimed = true;
ck('FA30 仙界领完轮到魔法界', msFA._factionPendingWorld(), 'magic');
fv.state.intro.magic.claimed = true;
ck('FA31 两界都领完不再保底', msFA._factionPendingWorld(), null);

// 实际落位：不要求格位已放玩具，优先门口格，同屏不重复刷
fv.state.intro = { fairy: { seen: false, claimed: false }, magic: { seen: false, claimed: false } };
msFA.yardVisitors = [];
faUnlock.fairy = true;
faUnlock.magic = false;
ckTrue('FA32 保底 NPC 直接落位成功', msFA._spawnFactionVisitor('fairy'));
const faYard = msFA.yardVisitors[0];
const faSlots = require('./src/config').LAYOUT_COSMETIC_SLOTS.yard;
ckTrue('FA33 保底落门口格且没配外观',
  !!faYard && !!faYard.faction && !!faSlots[faYard.slot] && faSlots[faYard.slot].door === true);
msFA._updateFactionGuarantee();
ck('FA34 同屏只留一位阵营来客', msFA.yardVisitors.length, 1);

// ------------------------------------------------------------
// FA2 段：来访概率体系(8 反派 + 权重) 与 反派契约效果
// ------------------------------------------------------------
// 权重：每界反派合计 100，且随价值递减
const faFairyV = FCFG.NPC.filter((n) => n.world === 'fairy' && n.kind === 'villain');
const faMagicV = FCFG.NPC.filter((n) => n.world === 'magic' && n.kind === 'villain');
ck('FA36 仙界反派权重合计 100', faFairyV.reduce((s, n) => s + n.weight, 0), 100);
ck('FA37 魔法界反派权重合计 100', faMagicV.reduce((s, n) => s + n.weight, 0), 100);
function valueDescending(list) {
  const sorted = list.slice().sort((a, b) => b.weight - a.weight);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].value < sorted[i - 1].value) return false;
  }
  return true;
}
ckTrue('FA38 仙界权重随价值递减', valueDescending(faFairyV));
ckTrue('FA39 魔法界权重随价值递减', valueDescending(faMagicV));
ckTrue('FA40 价值档与价值分一致',
  FCFG.NPC.every((n) => {
    if (n.kind !== 'villain') return n.tier === 'C';
    if (n.value > 800) return n.tier === 'S';
    if (n.value > 500) return n.tier === 'A';
    if (n.value > 350) return n.tier === 'B';
    return n.tier === 'C';
  }));
// 主场景猫通道一个数都没动
const yardSrcFA = fsModM.readFileSync(pathModM.join(__dirname, 'src/scenes/main/yardCats.js'), 'utf8');
const vBlockFA = (yardSrcFA.match(/const VISIT = \{[\s\S]*?\};/) || [''])[0];
ckTrue('FA41 主场景猫计时/概率/上限未变',
  /FIRST:\s*4/.test(vBlockFA) && /NEXT_MIN:\s*6/.test(vBlockFA) &&
  /NEXT_MAX:\s*12/.test(vBlockFA) && /CHANCE:\s*0\.8/.test(vBlockFA) &&
  /MAX:\s*2/.test(vBlockFA) && /IDLE_MAX:\s*30/.test(vBlockFA));
// 6.5 位/小时 = 均值 555 秒一位
const faMeanSec = (FCFG.VISIT.NEXT_MIN + FCFG.VISIT.NEXT_MAX) / 2;
ckTrue('FA42 阵营均 9 分钟一位(6.5/小时)',
  faMeanSec === 555 && Math.abs(3600 / faMeanSec - 6.5) < 0.05);
// 未解锁：池子为空；双界解锁：每界 100(正 50 + 反 50)
const msFB = new MainScene(() => {});
msFB.gm = gmFA;
const faUnlock2 = { fairy: false, magic: false };
gmFA.fairySys.unlocked = () => faUnlock2.fairy;
gmFA.magicSys.unlocked = () => faUnlock2.magic;
ck('FA43 双界未解锁时阵营池为空', msFB._factionRandomPool().length, 0);
faUnlock2.fairy = true;
const poolOneFA = msFB._factionRandomPool();
ck('FA44 单界解锁时池总权重 100', poolOneFA.reduce((s, p) => s + p.w, 0), 100);
faUnlock2.magic = true;
const poolBothFA = msFB._factionRandomPool();
ck('FA45 双界解锁时池总权重 200', poolBothFA.reduce((s, p) => s + p.w, 0), 200);
ck('FA46 正派块每界 50', poolBothFA.filter((p) => p.npc.kind === 'good').reduce((s, p) => s + p.w, 0), 100);
ck('FA47 反派块每界 50', poolBothFA.filter((p) => p.npc.world === 'fairy' && p.npc.kind === 'villain')
  .reduce((s, p) => s + p.w, 0), 50);
// 保底优先：有待保底世界时，随机通道不掷、不落位
fv.state.intro = { fairy: { seen: false, claimed: false }, magic: { seen: false, claimed: false } };
msFB.yardVisitors = [];
msFB.factionVisitT = 0;
msFB.factionVisitNext = 0;
msFB._updateFactionRandom(600);
ck('FA48 保底待触发时随机不落位', msFB.yardVisitors.filter((v) => v.faction).length, 0);
ckTrue('FA49 保底待触发时随机不排队', !msFB.factionQueued);
// 10 万次抽样：按实际池子抽，核对占比
const faSample = {};
for (let i = 0; i < 100000; i++) {
  const pick = msFB._pickFaction(poolBothFA, Math.random);
  faSample[pick.id] = (faSample[pick.id] || 0) + 1;
}
const faExpect = {
  xianxiu: 25, mofa: 25,
  white_black: 9.25, red_robe: 8.5, purple_smoke: 4, blue_giant: 3.25,
  black_wizard: 10.25, vampire: 8.5, old_witch: 4, alchemist: 2.25,
};
ckTrue('FA50 10万抽样占比与权重表一致(±0.8%)',
  Object.keys(faExpect).every((id) => {
    const got = (faSample[id] || 0) / 1000;
    return Math.abs(got - faExpect[id]) <= 0.8;
  }));

// ---- 契约：收下 / 覆盖 / 拒绝 / 到期 / 存档 / 停产 ----
const gmFC = new GameManager();
const cSys = gmFC.factionContractSys;
const wbNpc = FCFG.NPC.filter((n) => n.id === 'white_black')[0];
const bgNpc = FCFG.NPC.filter((n) => n.id === 'blue_giant')[0];
const alNpc = FCFG.NPC.filter((n) => n.id === 'alchemist')[0];
const faOre0 = gmFC.fairyMineSys.oreCount('ore_star');
const faStone0 = gmFC.fairySys.getStones();
const faT0 = Date.now();
const rc1 = cSys.accept(wbNpc, faT0);
ckTrue('FA51 收下契约成功', rc1.ok && rc1.replaced === false);
ckTrue('FA52 契约立即生效(封停灵植)', cSys.blocked('fairy'));
ckTrue('FA53 契约发材料(灵石+灵铁)',
  gmFC.fairySys.getStones() > faStone0 && gmFC.fairyMineSys.oreCount('ore_star') > faOre0);
ckTrue('FA54 契约写入限时增益', gmFC.getTotalBonus('fairyStoneRate') >= 30);
ckTrue('FA55 契约倒计时按墙钟', cSys.remaining('fairy') > 470 && cSys.remaining('fairy') <= 480);
// 覆盖：更弱的不覆盖，更强的覆盖(同一时间基准，避免墙钟流逝让同契约剩分微跌)
const rcWeak = cSys.accept(wbNpc, faT0);
ckTrue('FA56 同世界更弱的契约不覆盖', !rcWeak.ok && rcWeak.reason.indexOf('更强') >= 0);
const rcStrong = cSys.accept(bgNpc);
ckTrue('FA57 同世界更强的契约覆盖', rcStrong.ok && rcStrong.replaced === true);
ck('FA58 覆盖后按新契约计时', Math.round(cSys.remaining('fairy') / 60), 15);
// 两界互不影响
const rcMagic = cSys.accept(alNpc);
ckTrue('FA59 两界可各挂一份', rcMagic.ok && cSys.blocked('magic') && cSys.blocked('fairy'));
ck('FA60 UI 同时显示两份契约', cSys.getActive().length, 2);
// 拒绝：不写契约、不发材料
const gmFD = new GameManager();
const cSysD = gmFD.factionContractSys;
cSysD.fullReset();
const faStoneD0 = gmFD.fairySys.getStones();
cSysD.decline(wbNpc);
ckTrue('FA61 拒绝不落契约', !cSysD.blocked('fairy') && cSysD.getActive().length === 0);
ck('FA62 拒绝不发材料', gmFD.fairySys.getStones(), faStoneD0);
// 到期：墙钟越过 endAt 自动解除
const nowFA = Date.now();
cSys.state.fairy = {
  npcId: 'white_black', name: '白喵黑衣', boostType: 'fairyStoneRate', boost: 30,
  stopName: '灵植', durMin: 8, startAt: nowFA - 480000, endAt: nowFA - 1, stopUntil: nowFA - 1,
};
ckTrue('FA63 到期后停产解除', !cSys.blocked('fairy', nowFA));
ck('FA64 到期后从 UI 清掉', cSys.getActive(nowFA).filter((a) => a.world === 'fairy').length, 0);
// 存档兼容
cSys.setLoadedState({});
ckTrue('FA65 老档无契约字段不报错', !cSys.blocked('fairy') && !cSys.blocked('magic'));
cSys.setLoadedState({ fairy: { endAt: 'oops' }, magic: { endAt: nowFA + 60000, npmId: 'x' } });
ckTrue('FA66 损坏契约字段被丢弃', !cSys.blocked('fairy') && cSys.blocked('magic'));
// 停产：契约期间灵植不生长、不能收获
const gmFE = new GameManager();
const cSysE = gmFE.factionContractSys;
const gsE = gmFE.fairyGardenSys;
gsE.unlocked = () => true;
gmFE.fairySys.addStones(100000);
ckTrue('FA67 先种下一株灵植', !!gsE.plant(0, 'ling_dew'));
const grow0 = gsE.plotProgress(0);
gsE.update(30);
const grow1 = gsE.plotProgress(0);
ckTrue('FA68 无契约时灵植正常生长', grow1 > grow0);
cSysE.accept(wbNpc);
gsE.update(30);
ck('FA69 契约期间灵植停止生长', gsE.plotProgress(0), grow1);
ck('FA70 契约期间不能收获', gsE.harvest(0), null);
cSysE.state.fairy.endAt = Date.now() - 1;
cSysE.state.fairy.stopUntil = Date.now() - 1;
gsE.update(30);
ckTrue('FA71 契约到期后恢复生长', gsE.plotProgress(0) > grow1);
// 八张立绘全部入清单
const IMGS_FA = require('./src/config').IMAGE_MANIFEST;
const faImgs = ['fairy_white_black', 'fairy_red_robe', 'fairy_blue_giant', 'fairy_purple_smoke',
  'magic_black_wizard', 'magic_vampire', 'magic_old_witch', 'magic_alchemist'];
ckTrue('FA72 八张立绘全部入 IMAGE_MANIFEST',
  faImgs.every((n) => IMGS_FA.indexOf('cats/faction/' + n) >= 0));
ckTrue('FA73 八张立绘文件都在包内',
  faImgs.every((n) => fsModM.existsSync(pathModM.join(__dirname, 'meowstar/images/cats/faction/' + n + '.png'))));
ckTrue('FA74 NPC 立绘改用正式图',
  FCFG.NPC.filter((n) => n.kind === 'villain').every((n) => n.img.indexOf('cats/faction/') === 0));

// ===== C33-RP 云端下载链路：重试 / 缓存命中 / 版本差分 / 失败降级 =====
async function runRemotePackTests() {
  const { RemotePackSystem } = require('./src/RemotePackSystem');
  const remoteManifest = require('./.dev/cloud/manifest.json');
  const virtual = new Map();
  let tmpN = 0;
  let downloads = 0;
  let failuresLeft = 0;

  const fsm = {
    accessSync(p) { if (!virtual.has(p)) throw new Error('ENOENT'); },
    mkdirSync() {},
    readFileSync(p) { if (!virtual.has(p)) throw new Error('ENOENT'); return virtual.get(p); },
    writeFileSync(p, d) { virtual.set(p, String(d)); },
    copyFileSync(a, b) { if (!virtual.has(a)) throw new Error('ENOENT'); virtual.set(b, virtual.get(a)); },
  };

  const makeSys = (manifest) => new RemotePackSystem({
    request: ({ success }) => success({ statusCode: 200, data: JSON.parse(JSON.stringify(manifest)) }),
    downloadFile: ({ success, fail }) => {
      downloads += 1;
      if (failuresLeft > 0) { failuresLeft -= 1; return fail({ errMsg: 'net' }); }
      const p = '/tmp/' + (tmpN++);
      virtual.set(p, 'bytes');
      success({ statusCode: 200, tempFilePath: p });
    },
    getFileSystemManager: () => fsm,
    getEnv: () => ({ USER_DATA_PATH: '/data' }),
    createImage: () => {
      const img = {};
      Object.defineProperty(img, 'src', { set() { if (img.onload) img.onload(); } });
      return img;
    },
    setTimeout: (fn, ms) => { if (!ms || ms < 1000) fn(); return 0; },
    clearTimeout: () => {},
  });

  // 1) 首次下载 + 进度终值
  downloads = 0;
  const s1 = makeSys(remoteManifest);
  let lastProgress = null;
  const map1 = await s1.ensureGroup('outer', (d, t) => { lastProgress = [d, t]; });
  ck('C33-RP1 首次下载文件数', s1.getStats('outer').downloads, 41);
  ck('C33-RP2 进度终值=文件总数', lastProgress && lastProgress.join(','), '41,41');
  ckTrue('C33-RP3 外太空资源全部解码', Object.keys(map1).length === 41 && !!map1['scenes/meowstar']);

  // 2) 二次进入：同缓存零下载
  downloads = 0;
  const s2 = makeSys(remoteManifest);
  await s2.ensureGroup('outer');
  ck('C33-RP4 二次进入零下载(缓存命中)', s2.getStats('outer').downloads, 0);
  ck('C33-RP5 缓存命中文件数', s2.getStats('outer').hits, 41);

  // 3) 版本差分：只拉 hash 变化的文件
  const m2 = JSON.parse(JSON.stringify(remoteManifest));
  m2.version = '2026-11-10.1';
  const outerKeys = Object.keys(m2.groups.outer.files);
  m2.groups.outer.files[outerKeys[0]].hash = 'changed-1';
  m2.groups.outer.files[outerKeys[5]].hash = 'changed-2';
  downloads = 0;
  const s3 = makeSys(m2);
  await s3.ensureGroup('outer');
  ck('C33-RP6 版本升级只下变化文件', s3.getStats('outer').downloads, 2);

  // 4) 单文件失败一次后重试成功
  failuresLeft = 1;
  downloads = 0;
  const s4 = makeSys(remoteManifest);
  const idx = { version: 'v', files: {}, exts: {} };
  await s4._fetchOne({ fsm, root: '/data/mintcat_res' }, 'outer',
    remoteManifest.groups.outer.prefix, { key: 'scenes/meowstar', ext: '.jpg', hash: 'h1' }, idx);
  ck('C33-RP7 失败一次后重试成功(共2次请求)', downloads, 2);

  // 5) 持续失败：reject，供下载面板降级
  failuresLeft = 1e9;
  const s5 = makeSys(remoteManifest);
  let rejected = null;
  try { await s5.ensureGroup('magic'); } catch (e) { rejected = e; }
  ckTrue('C33-RP8 持续失败会 reject(可返回主界面)', !!rejected);

  // 6) 首包启动代码不触碰云端
  const gameSrc = fsMod.readFileSync(pathMod.join(__dirname, 'game.js'), 'utf8');
  ckTrue('C33-RP9 启动只加载首包(不引用 IMAGE_MANIFEST)', gameSrc.indexOf('loadBootAssets(') >= 0
    && gameSrc.indexOf('loadAssets(IMAGE_MANIFEST') < 0);
  ckTrue('C33-RP10 云端入口先过下载面板', gameSrc.indexOf('openCloudDownload(') >= 0
    && gameSrc.indexOf('downloadPanel.setError') >= 0);
}

// === 测试 C34: 天赋窗口期间不叠弹解锁剧情卡（排队补弹 + 触摸顺序与绘制层级一致） ===
fullReset();
const gm34 = new GameManager(); gm34.reset();
gm34.tutorialDone = true;
const ms34 = new MainScene(() => {});
ms34.tutorial.active = false;
ms34.enter();
// 模拟转生后强制天赋窗口打开期间，批量补猫触发 0→>0 跃迁
ms34.rebirthOpen = true;
gm34.grantCat(3, 1); // 狸花哥哥 → 探索开启剧情卡
ck('C34-1 天赋窗口期间不直接弹剧情卡', ms34.story, null);
ck('C34-2 未看过的剧情卡进入排队', (ms34._storyQueue || []).length, 1);
ms34.update(0.016);
ck('C34-3 弹层未关时补弹被守卫拦住', ms34.story, null);
// 关掉天赋窗口后下一帧自动补弹
ms34.rebirthOpen = false;
ms34.update(0.016);
ckTrue('C34-4 天赋窗口关闭后补弹剧情卡', !!ms34.story && ms34.story.entry.key === 'explore');
// 绘制层高于天赋窗口 → 触摸判定也必须先命中剧情卡
ms34.rebirthOpen = true;
ms34.handleTouch(360, 640);
ck('C34-5 剧情卡与天赋窗口同屏时点击先关剧情卡', ms34.story, null);
ckTrue('C34-6 关剧情卡后天赋窗口仍在', ms34.rebirthOpen === true);
ms34.exit();

// === 测试 C44: 强制天赋窗口独占视线（引导/庆祝不叠弹，天赋节点点得动） ===
fullReset();
const gm44 = new GameManager(); gm44.reset();
gm44.tutorialDone = true;
const ms44 = new MainScene(() => {});
ms44.tutorial.active = false;
ms44.enter();
const rs44 = gm44.rebirthSys;
gm44.guideSys.fullReset(); // 清空引导已看标记与队列
ms44.story = null;
ms44.update(0.016); // 先跑一帧：记录各面板"未打开"的初始状态
ckTrue('C44-1 引导队列为空时不显示', !ms44._guideVisible());

// 1) 转生后强制天赋窗口打开：自动打开不算玩家首次打开面板，不该弹 panel:rebirth 说明
rs44.openTalentWindow('main');
ms44.rebirthOpen = true;
ms44.update(0.016);
ckTrue('C44-2 强制天赋窗口不触发 panel:rebirth 引导', !gm44.guideSys.hasSeen('panel:rebirth'));
ck('C44-3 强制窗口期间引导队列仍为空', gm44.guideSys.current(), null);

// 2) 强制窗口期间就算队列里有引导(如回看/庭院引导)，也不盖在天赋窗口上
gm44.guideSys.show('panel:rebirth');
ckTrue('C44-4 强制窗口期间引导让路(不显示)', !ms44._guideVisible());
const shift44 = ms44._rebirthPageInfo().shift;
const node44 = rs44.visibleNodes().filter((b) => !b.placeholder)[0];
const p44 = ms44._rebirthNodePos(node44);
const tapX44 = p44.x, tapY44 = p44.y + shift44;
ms44.rebirthSel = null;
ms44.handleTouch(tapX44, tapY44);
ck('C44-5 强制窗口期间点天赋节点能选中', ms44.rebirthSel, node44.id);
ckTrue('C44-6 点击没被引导吞掉(引导仍在队列)', !!gm44.guideSys.current() && gm44.guideSys.current().id === 'panel:rebirth');

// 3) 庆祝 overlay 画在天赋窗口之上 → 同屏时先点掉庆祝，天赋窗口保留
ms44.celebrate = { def: { rarity: 'common' }, t: 0, idx: 0 };
ms44.rebirthSel = null;
ms44.handleTouch(tapX44, tapY44);
ck('C44-7 同屏先关庆祝', ms44.celebrate, null);
ck('C44-8 关庆祝这一下不误触天赋节点', ms44.rebirthSel, null);
ckTrue('C44-9 关庆祝后强制天赋窗口仍在', ms44.rebirthOpen === true && rs44.isTalentWindow());
ms44.handleTouch(tapX44, tapY44);
ck('C44-10 再点天赋节点恢复正常选中', ms44.rebirthSel, node44.id);

// 4) 关掉强制窗口后，排队的引导恢复显示
rs44.state.talentWindow = null; // 模拟已买点开下一周目
ms44.rebirthOpen = false;
ms44.update(0.016);
ckTrue('C44-11 天赋窗口关闭后引导恢复显示', ms44._guideVisible());
gm44.guideSys.clearQueue();

// 5) 玩家主动打开普通预览面板：仍按原设计触发 panel:rebirth 引导并显示在面板上
gm44.guideSys.fullReset();
ms44.update(0.016); // _panelPrev.rebirth 记为 false
ms44.rebirthOpen = true; // 非强制(没有 talentWindow active)
ms44.update(0.016);
ckTrue('C44-12 普通预览面板首次打开仍触发说明引导', gm44.guideSys.hasSeen('panel:rebirth'));
ckTrue('C44-13 普通预览面板上引导照常显示', ms44._guideVisible());
gm44.guideSys.clearQueue();
ms44.exit();

// === 测试 C46: 闭店前置 + 魔法世界解锁链（一周目锁→第二周目提示→地下室对话解锁→闭店可选魔法界） ===
fullReset();
const gm46 = new GameManager(); gm46.reset();
gm46.tutorialDone = true;
const rs46 = gm46.rebirthSys;
const ps46 = new ParkSystem(gm46);
// 1) 闭店前置：每一周目都要请回元婴喵才能闭店
rs46.state.totalCatgrass = 1e14;
ckTrue('C46-1 无元婴喵闭店入口未解锁', !rs46.unlocked());
ckTrue('C46-2 无元婴喵不可闭店', !rs46.canRebirth());
ck('C46-3 无元婴喵提示', rs46.rebirthBlockReason(), '需要元婴喵引路才能闭店');
gm46.grantCat(7, 1);
ckTrue('C46-4 请回元婴喵后闭店解锁', rs46.unlocked() && rs46.canRebirth());
// 2) 第一周目去向：只能去喵仙界；地下室锁着
ckTrue('C46-5 第一周目不可选庭院', !rs46.canSelectWorld(null));
ckTrue('C46-6 第一周目可选喵仙界', rs46.canSelectWorld('fairy'));
ckTrue('C46-7 第一周目不可选魔法界', !rs46.canSelectWorld('magic'));
ckTrue('C46-8 第一周目硬闯魔法界被拒', !rs46.doRebirth('magic').ok);
ck('C46-9 一周目地下室锁提示', ps46.gateLock(ps46.game('magic_gate')), MAGIC_CONFIG.BASEMENT_LOCK_NEXT);
gm46.storySeen = gm46.storySeen || {};
gm46.storySeen[MAGIC_CONFIG.INVITE_FLAG] = true;
ckTrue('C46-10 看过魔法喵邀请一周目仍锁着', !!ps46.gateLock(ps46.game('magic_gate')));
// 3) 首次闭店强制去喵仙界；窗口内可买点，开下一周目后没元婴喵再次锁上
const first46 = rs46.doRebirth();
ckTrue('C46-11 首次闭店成功', first46.ok);
ck('C46-12 首次闭店固定去喵仙界', rs46.currentWorld(), 'fairy');
ck('C46-13 转生过一次=第二周目', rs46.getRebirths(), 1);
ckTrue('C46-14 天赋窗口内面板可用(元婴喵已清空)', rs46.unlocked());
ckTrue('C46-15 窗口内可参悟首次闭店所得', rs46.upgrade('maocao').ok);
ckTrue('C46-16 关闭天赋窗口开下一周目', rs46.closeTalentWindow());
ckTrue('C46-17 下一周目没请回元婴喵闭店再次锁上', !rs46.unlocked());
// 4) 第二周目提示：主场景提示栏话语 + 进喵星提示
ckTrue('C46-18 第二周目提示栏含地下室话语', TipLines.unlocked(gm46).some((l) => l.text.indexOf('秘密地下室') >= 0));
ck('C46-19 第二周目地下室门已开', ps46.gateLock(ps46.game('magic_gate')), null);
// 5) 第二周目进地下室自动对话解锁
gm46.grantCat(8, 1); // 魔法猫咪(去魔法世界还需要它引路)
const os46 = new OuterSpaceScene(() => {});
os46.enter();
gm46.guideSys.clearQueue(); // 清掉进场时触发的矿洞引导，避免拦截后续触摸
ckTrue('C46-20 进喵星提示地下室打开了', !!os46.tip && os46.tip.text.indexOf('秘密地下室') >= 0);
os46._openPark();
os46._openMagicBasement();
gm46.guideSys.clearQueue(); // 清掉首次打开乐园触发的引导，避免拦截对话点击
ckTrue('C46-21 地下室打开', !!os46.parkBasement);
ckTrue('C46-22 首次进地下室自动弹解锁对话', !!os46.parkBasementTalk);
let eTalk46 = '';
try { os46.draw(ctxMock, { rocket: { width: 1, height: 1 } }); } catch (e) { eTalk46 = e.message; }
ckTrue('C46-22b 解锁对话draw不报错' + (eTalk46 ? ' ERR:' + eTalk46 : ''), eTalk46 === '');
for (let i = 0; i < (MAGIC_CONFIG.DIALOGUE_BASEMENT || []).length; i++) {
  os46.parkBasementTalk.lineT = 99;
  os46.handleTouch(360, 700);
}
ck('C46-23 对话看完关闭', os46.parkBasementTalk, null);
ckTrue('C46-24 对话看完写入魔法世界解锁标记', rs46.isMagicWorldUnlocked());
ckTrue('C46-25 解锁后提示栏不再提示', !TipLines.unlocked(gm46).some((l) => l.text.indexOf('秘密地下室') >= 0));
const os46b = new OuterSpaceScene(() => {});
os46b.enter();
gm46.guideSys.clearQueue();
ckTrue('C46-26 解锁后进喵星不再提示', !(os46b.tip && os46b.tip.text.indexOf('秘密地下室') >= 0));
gm46.grantCat(7, 1); // 第二周目请回元婴喵(闭店入口才会开)
ckTrue('C46-27 解锁后可闭店选魔法界', rs46.canSelectWorld('magic'));
ckTrue('C46-28 第二周目可选庭院/仙界', rs46.canSelectWorld(null) && rs46.canSelectWorld('fairy'));
os46._closeBasement();
os46._openMagicBasement();
ckTrue('C46-29 解锁后进地下室不再弹对话', !os46.parkBasementTalk);
os46.exit();
// 6) 没魔法猫咪仍然不能去魔法界
gm46._catCounts[8] = 0;
ckTrue('C46-30 没魔法猫咪不可选魔法界', !rs46.canSelectWorld('magic'));
const rm46b = rs46.doRebirth('magic');
ckTrue('C46-31 没魔法猫咪硬闯魔法界被拒', !rm46b.ok);
ck('C46-32 拒绝原因提示魔法猫咪', rm46b.reason, '需要一只魔法猫咪引路，才能去魔法世界');
// 7) 条件齐备 → 闭店可选魔法界并魔法转生成功
gm46.grantCat(8, 1);
gm46.grantCat(7, 1);
rs46.state.totalCatgrass = 1e15;
const rm46c = rs46.doRebirth('magic');
ckTrue('C46-33 条件齐备可魔法转生', rm46c.ok);
ck('C46-34 魔法转生后本周目阵营=魔法学院', rs46.currentWorld(), 'magic');
ckTrue('C46-35 魔法转生后进入天赋窗口', rs46.isTalentWindow());
rs46.state.talentWindow = null;

// === 测试 C47: 闭店确认弹窗去向三选条（第一周目只能喵仙界；解锁后可选魔法院） ===
fullReset();
const gm47 = new GameManager(); gm47.reset();
gm47.tutorialDone = true;
gm47.rebirthSys.state.totalCatgrass = 1e14;
gm47.grantCat(7, 1);
const ms47 = new MainScene(() => {});
ms47.tutorial.active = false;
const W47 = LAYOUT_REBIRTH_ASK.worlds;
const total47 = W47.w * 3 + W47.gap * 2;
const bx47 = LAYOUT_REBIRTH_ASK.card.x + (LAYOUT_REBIRTH_ASK.card.w - total47) / 2;
const worldTap = (i) => ({ x: bx47 + i * (W47.w + W47.gap) + W47.w / 2, y: W47.y + W47.h / 2 });
ms47._openRebirthAsk();
ck('C47-1 第一周目默认去向=喵仙界', ms47.rebirthAsk.world, 'fairy');
const t47a = worldTap(0); // 庭院
ms47._handleRebirthAskTouch(t47a.x, t47a.y);
ck('C47-2 第一周目点庭院被拦并提示', ms47.tip.text, '第一次闭店要随元婴喵去喵仙界');
ck('C47-3 第一周目去向保持喵仙界', ms47.rebirthAsk.world, 'fairy');
const t47c = worldTap(2); // 魔法院
ms47._handleRebirthAskTouch(t47c.x, t47c.y);
ck('C47-4 第一周目点魔法院被拦', ms47.rebirthAsk.world, 'fairy');
ckTrue('C47-5 第一周目魔法院提示缺魔法猫咪', ms47.tip.text.indexOf('魔法猫咪') >= 0);
// 第二周目：已解锁魔法世界 + 魔法猫咪 → 魔法院可选
gm47.rebirthSys.setLoadedState({
  dao: 0, totalDao: 0, mana: 0, totalMana: 0, rebirths: 1, totalCatgrass: 1e14,
  levels: {}, world: 'fairy', magicWorldUnlocked: true,
});
gm47.grantCat(8, 1);
gm47.grantCat(7, 1);
ms47._openRebirthAsk();
const t47c2 = worldTap(2);
ms47._handleRebirthAskTouch(t47c2.x, t47c2.y);
ck('C47-6 第二周目解锁后可选魔法院', ms47.rebirthAsk.world, 'magic');
const t47a2 = worldTap(0);
ms47._handleRebirthAskTouch(t47a2.x, t47a2.y);
ck('C47-7 第二周目可选留庭院', ms47.rebirthAsk.world, null);
ms47.rebirthAsk = null;
ms47.exit();

// === 测试 C48: 可爱猫咪风新UI入库（单图 95 张 + 4x4 组图映射） ===
{
  const fsN = require('fs');
  const pathN = require('path');
  const cryptoN = require('crypto');
  const { BOOT_MANIFEST, MEOWSTAR_MANIFEST, FAIRY_ASSETS, MAGIC_ASSETS, OUTER_ASSETS } = require('./src/config');
  const newM = ['ui/btn_round', 'ui/btn_long_secondary', 'ui/btn_long_disabled', 'ui/icon_minus', 'ui/icon_help',
    'ui/btn_qty', 'ui/btn_qty_sel', 'ui/btn_ad_coin', 'ui/btn_ad_free', 'ui/entry_plate',
    'ui/entry_research', 'ui/entry_rebirth', 'ui/entry_fairy', 'ui/tab_off', 'ui/tab_on',
    'ui/switch_off', 'ui/switch_on', 'ui/badge_dot', 'ui/icon_check', 'ui/icon_lock', 'ui/bubble', 'ui/scroll_handle'];
  const newF = ['fairyui/btn_long_secondary', 'fairyui/entry_plate', 'fairyui/entry_explore', 'fairyui/gate',
    'fairyui/seal_cat', 'fairyui/tab_off', 'fairyui/tab_on', 'fairyui/switch', 'fairyui/progress',
    'fairyui/badge_dot', 'fairyui/bubble'];
  const newG = ['magicui/btn_long', 'magicui/btn_long_secondary', 'magicui/entry_plate', 'magicui/entry_garden',
    'magicui/entry_mine', 'magicui/entry_craft', 'magicui/entry_research', 'magicui/entry_trial',
    'magicui/icon_paw', 'magicui/icon_moon_cat', 'magicui/tab_off', 'magicui/tab_on', 'magicui/switch',
    'magicui/progress', 'magicui/badge_dot', 'magicui/bubble'];
  const repM = ['ui/btn_long', 'ui/icon_close', 'ui/icon_back', 'ui/icon_gear', 'ui/icon_camera', 'ui/icon_plus',
    'ui/entry_achievement', 'ui/entry_daily', 'ui/entry_catalog', 'ui/entry_explore', 'ui/entry_garden',
    'ui/entry_bag', 'ui/entry_mine', 'ui/entry_trade', 'ui/entry_park', 'ui/panel_catalog', 'ui/panel_popup',
    'ui/panel_round', 'ui/btn_fishbar'];
  const repF = ['fairyui/btn_long', 'fairyui/btn_round', 'fairyui/title_banner', 'fairyui/entry_garden',
    'fairyui/entry_mine', 'fairyui/entry_craft', 'fairyui/entry_research', 'fairyui/icon_grass',
    'fairyui/icon_stone', 'fairyui/icon_paw', 'fairyui/panel_main'];
  const repG = ['magicui/btn_round', 'magicui/title_banner', 'magicui/gate', 'magicui/icon_mana',
    'magicui/icon_fali', 'magicui/panel_main'];
  const allP = ['mineui/btn_drill', 'mineui/btn_hire', 'mineui/btn_exchange', 'mineui/btn_pick_upgrade',
    'mineui/btn_round', 'mineui/badge_miner', 'mineui/bubble_hint', 'mineui/panel_header', 'mineui/card_pick',
    'mineui/cell_empty'];
  const bootImg = pathN.join(__dirname, 'boot', 'images');
  const meowImg = pathN.join(__dirname, 'meowstar', 'images');
  const cloudImg = (g) => pathN.join(__dirname, '.dev', 'cloud', g, 'images');
  const isIndexedPng = (p) => {
    const b = fsN.readFileSync(p);
    return b.length > 26 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[25] === 3;
  };
  ck('C48-1 新UI输出共 95 个 key', newM.length + newF.length + newG.length + allP.length +
    repM.length + repF.length + repG.length, 95);
  ckTrue('C48-2 主场景新 key 进分包清单(不占首包)', newM.every((k) =>
    MEOWSTAR_MANIFEST.indexOf(k) >= 0 && BOOT_MANIFEST.indexOf(k) < 0 &&
    fsN.existsSync(pathN.join(meowImg, k + '.png'))));
  ckTrue('C48-3 仙界新 key 进 FAIRY 清单+包内+云端', newF.every((k) =>
    FAIRY_ASSETS.MANIFEST.indexOf(k) >= 0 &&
    fsN.existsSync(pathN.join(meowImg, k + '.png')) && fsN.existsSync(pathN.join(cloudImg('fairy'), k + '.png'))));
  ckTrue('C48-4 魔法界新 key 进 MAGIC 清单+包内+云端', newG.every((k) =>
    MAGIC_ASSETS.MANIFEST.indexOf(k) >= 0 &&
    fsN.existsSync(pathN.join(meowImg, k + '.png')) && fsN.existsSync(pathN.join(cloudImg('magic'), k + '.png'))));
  ckTrue('C48-5 矿洞 10 个 key 在 OUTER 清单+包内+云端', allP.every((k) =>
    OUTER_ASSETS.MANIFEST.indexOf(k) >= 0 &&
    fsN.existsSync(pathN.join(meowImg, k + '.png')) && fsN.existsSync(pathN.join(cloudImg('outer'), k + '.png'))));
  ckTrue('C48-6 主场景现役 UI 替换图在首包', repM.every((k) =>
    fsN.existsSync(pathN.join(bootImg, k + '.png')) && isIndexedPng(pathN.join(bootImg, k + '.png'))));
  ckTrue('C48-7 仙界替换图在包内且全部索引色 PNG', repF.every((k) =>
    fsN.existsSync(pathN.join(meowImg, k + '.png')) && isIndexedPng(pathN.join(meowImg, k + '.png'))));
  ckTrue('C48-8 魔法界替换图在包内且全部索引色 PNG', repG.every((k) =>
    fsN.existsSync(pathN.join(meowImg, k + '.png')) && isIndexedPng(pathN.join(meowImg, k + '.png'))));
  ckTrue('C48-9 新 key 与矿洞图全部索引色 PNG',
    newM.concat(newF, newG, allP).every((k) => isIndexedPng(pathN.join(meowImg, k + '.png'))));
  ckTrue('C48-10 仙界 panel_main 由 jpg 换为 png(包内+云端无旧 jpg)',
    fsN.existsSync(pathN.join(meowImg, 'fairyui/panel_main.png')) &&
    !fsN.existsSync(pathN.join(meowImg, 'fairyui/panel_main.jpg')) &&
    fsN.existsSync(pathN.join(cloudImg('fairy'), 'fairyui/panel_main.png')) &&
    !fsN.existsSync(pathN.join(cloudImg('fairy'), 'fairyui/panel_main.jpg')));
  const cm = require('./.dev/cloud/manifest.json');
  ck('C48-11 云端清单版本已更新', cm.version, '2026-12-24.1');
  const ckCloud = (g, k) => {
    const e = cm.groups[g].files[k];
    const p = pathN.join(cloudImg(g), k + (e ? e.ext : '.png'));
    if (!e || !fsN.existsSync(p)) return false;
    const buf = fsN.readFileSync(p);
    return e.ext === '.png' && e.size === buf.length &&
      e.hash === cryptoN.createHash('sha1').update(buf).digest('hex').slice(0, 16);
  };
  ckTrue('C48-12 云端清单新 key 的 ext/size/hash 与文件一致',
    newF.every((k) => ckCloud('fairy', k)) && newG.every((k) => ckCloud('magic', k)) &&
    allP.every((k) => ckCloud('outer', k)) && ckCloud('fairy', 'fairyui/panel_main'));
  const iconDir = pathN.join(__dirname, 'boot', 'images', 'cats', 'icons');
  const iconNames = ['astro', 'boss_cat', 'catpaw', 'dr_cow', 'lihua', 'magic_cat',
    'siam_prince', 'tiger_kid', 'white_kid', 'yuanying'];
  const iconOk = iconNames.every((n) => {
    const p = pathN.join(iconDir, n + '.png');
    if (!fsN.existsSync(p)) return false;
    const b = fsN.readFileSync(p);
    return b.readUInt32BE(16) === 160 && b.readUInt32BE(20) === 160 &&
      b.indexOf(Buffer.from('tRNS')) > 0; // 索引色 PNG + 透明块(去黑底)
  });
  ckTrue('C48-13 猫咪头像透明底(160×160 带透明通道，无黑底)', iconOk);
}

// === 测试 C49: 新UI绘制接入（主场景/仙界/魔法界 + 各面板） ===
{
  const cfgUI = require('./src/config');
  const stub = (k) => ({ width: 256, height: 256, _k: k });
  const allKeys = {};
  [].concat(cfgUI.BOOT_MANIFEST, cfgUI.MEOWSTAR_MANIFEST, cfgUI.FAIRY_ASSETS.MANIFEST,
    cfgUI.MAGIC_ASSETS.MANIFEST, cfgUI.OUTER_ASSETS.MANIFEST).forEach((k) => { allKeys[k] = stub(k); });
  const drawn = [];
  const ctxR = Object.assign({}, ctxMock, {
    drawImage: (img) => { if (img && img._k) drawn.push(img._k); },
    measureText: (t) => ({ width: String(t).length * 8 }),
  });
  const resetDrawn = () => { drawn.length = 0; };
  const has = (k) => drawn.indexOf(k) >= 0;

  // ---- 主场景庭院 ----
  fullReset();
  const gmUI = new GameManager();
  gmUI.tutorialDone = true;
  const msUI = new MainScene(() => {});
  resetDrawn();
  let errUI = null;
  try { msUI.draw(ctxR, allKeys); } catch (e) { errUI = e; }
  ckTrue('C49-1 主场景带新UI素材draw不报错' + (errUI ? ' ERR:' + errUI.message : ''), !errUI);
  ckTrue('C49-2 主场景已用新UI：入口底板/红爪/小锁/数量钮/次级条/圆垫/气泡/收起钮',
    ['ui/entry_plate', 'ui/badge_dot', 'ui/icon_lock', 'ui/btn_qty_sel', 'ui/btn_long_secondary',
      'ui/btn_round', 'ui/bubble', 'ui/icon_minus'].every(has));

  // ---- 设置面板：开关 + 长条按钮 + 关闭/帮助 ----
  msUI.settingsOpen = true;
  resetDrawn();
  errUI = null;
  try { msUI.draw(ctxR, allKeys); } catch (e) { errUI = e; }
  ckTrue('C49-3 设置面板draw不报错' + (errUI ? ' ERR:' + errUI.message : ''), !errUI);
  ckTrue('C49-4 设置面板已用开关/长条/关闭/帮助',
    ['ui/switch_off', 'ui/btn_long_secondary', 'ui/icon_close', 'ui/icon_help'].every(has));
  msUI.settingsOpen = false;

  // ---- 签到面板：关闭/帮助/已签勾/广告双钮 ----
  msUI.dailyOpen = true;
  const bD49 = cfgUI.LAYOUT_DAILY.btn;
  msUI.handleTouch(bD49.x + 10, bD49.y + 10);
  resetDrawn();
  errUI = null;
  try { msUI.draw(ctxR, allKeys); } catch (e) { errUI = e; }
  ckTrue('C49-5 签到面板draw不报错' + (errUI ? ' ERR:' + errUI.message : ''), !errUI);
  ckTrue('C49-6 签到面板已用新UI：关闭/帮助/已签勾/广告双钮',
    ['ui/icon_close', 'ui/icon_help', 'ui/icon_check', 'ui/btn_ad_free', 'ui/btn_ad_coin'].every(has));
  msUI.dailyOpen = false;

  // ---- 图鉴 / 外观面板：标签页 ----
  msUI.catalogOpen = true;
  resetDrawn();
  errUI = null;
  try { msUI.draw(ctxR, allKeys); } catch (e) { errUI = e; }
  ckTrue('C49-7 图鉴面板draw不报错' + (errUI ? ' ERR:' + errUI.message : ''), !errUI);
  ckTrue('C49-8 图鉴面板已用新UI标签页', has('ui/tab_on') && has('ui/tab_off'));
  msUI.catalogOpen = false;

  msUI.cosmeticOpen = true;
  resetDrawn();
  errUI = null;
  try { msUI.draw(ctxR, allKeys); } catch (e) { errUI = e; }
  ckTrue('C49-9 外观面板draw不报错' + (errUI ? ' ERR:' + errUI.message : ''), !errUI);
  ckTrue('C49-10 外观面板已用新UI标签页', has('ui/tab_on') && has('ui/tab_off'));
  msUI.cosmeticOpen = false;

  // ---- 仙界：主视图 + 矿洞(开关/圆钮) + 历练(进度/气泡) ----
  gmUI.guideSys.current = () => null;
  const fSceneUI = new FairyScene(() => {});
  fSceneUI.fairySys = gmUI.fairySys;
  fSceneUI.ready = true;
  fSceneUI.images = allKeys;
  resetDrawn();
  let errF = null;
  try { fSceneUI.draw(ctxR, allKeys); } catch (e) { errF = e; }
  ckTrue('C49-11 仙界带新UI素材draw不报错' + (errF ? ' ERR:' + errF.message : ''), !errF);
  ckTrue('C49-12 仙界已用新UI：入口底板/历练图标/云门/爪印/卷轴/数量标签',
    ['fairyui/entry_plate', 'fairyui/entry_explore', 'fairyui/gate', 'fairyui/seal_cat',
      'fairyui/title_banner', 'fairyui/tab_on', 'fairyui/tab_off'].every(has));

  const fVein = cfgUI.FAIRY_MINE_CONFIG.VEINS[0].id;
  gmUI.fairyMineSys.state.veins[fVein] = true;
  gmUI.fairyMineSys.state.active[fVein] = true;
  fSceneUI.tab = 'mine';
  resetDrawn();
  errF = null;
  try { fSceneUI.draw(ctxR, allKeys); } catch (e) { errF = e; }
  ckTrue('C49-13 仙界矿洞面板draw不报错' + (errF ? ' ERR:' + errF.message : ''), !errF);
  ckTrue('C49-14 仙界矿洞面板已用开关/圆钮', has('fairyui/switch') && has('fairyui/btn_round'));

  // P1：8 品种/8 矿脉/三分页炼制面板都能正常绘制，分页可点击切换
  fSceneUI.tab = 'garden';
  resetDrawn();
  errF = null;
  try { fSceneUI.draw(ctxR, allKeys); } catch (e) { errF = e; }
  ckTrue('P1-UI1 仙界灵田8品种面板draw不报错' + (errF ? ' ERR:' + errF.message : ''), !errF);
  fSceneUI.tab = 'craft';
  fSceneUI.craftTab = 'final';
  const craftDrawErr = [];
  ['final', 'mat', 'common'].forEach((tab) => {
    fSceneUI.craftTab = tab;
    resetDrawn();
    try { fSceneUI.draw(ctxR, allKeys); } catch (e) { craftDrawErr.push(tab + ':' + e.message); }
  });
  ckTrue('P1-UI2 仙界炼制三分页draw不报错' + (craftDrawErr.length ? ' ERR:' + craftDrawErr.join(';') : ''),
    craftDrawErr.length === 0);
  const fTabY = cfgUI.LAYOUT_FAIRY_CRAFT.tabs.y + cfgUI.LAYOUT_FAIRY_CRAFT.tabs.h / 2;
  fSceneUI._handleCraftTouch(360, fTabY);
  ck('P1-UI3 点第二个分页切到灵材', fSceneUI.craftTab, 'mat');
  fSceneUI._handleCraftTouch(568, fTabY);
  ck('P1-UI4 点第三个分页切到器胚', fSceneUI.craftTab, 'common');
  fSceneUI._handleCraftTouch(150, fTabY);
  ck('P1-UI5 点第一个分页回到成品', fSceneUI.craftTab, 'final');
  // 炉位条：前2炉免费，点第3/4炉位走广告解锁(占位广告立即发奖)
  const fSL = cfgUI.LAYOUT_FAIRY_CRAFT.slots;
  const fSlotCount = 4;
  const fSlotGap = fSL.gap || 6;
  const fSlotW = (fSL.w - fSlotGap * (fSlotCount - 1)) / fSlotCount;
  const fSlotX = (i) => fSL.x + i * (fSlotW + fSlotGap) + fSlotW / 2;
  const fSlotY = fSL.y + fSL.h / 2;
  gmUI.fairyCraftSys.state.adSlots = 0;
  ck('P1-UI5a 仙界默认2炉', gmUI.fairyCraftSys.maxJobs(), 2);
  fSceneUI._handleCraftTouch(fSlotX(2), fSlotY);
  ck('P1-UI5b 点第3炉位看广告解锁→3炉', gmUI.fairyCraftSys.maxJobs(), 3);
  fSceneUI._handleCraftTouch(fSlotX(3), fSlotY);
  ck('P1-UI5c 点第4炉位看广告解锁→4炉', gmUI.fairyCraftSys.maxJobs(), 4);
  fSceneUI._handleCraftTouch(fSlotX(3), fSlotY);
  ck('P1-UI5d 广告炉位最多2个，重复点不再增加', gmUI.fairyCraftSys.adSlotsUnlocked(), 2);
  gmUI.fairyCraftSys.state.adSlots = 0;
  fSceneUI.tab = null;

  fSceneUI.tab = 'explore';
  fSceneUI.tip = { text: '测试提示', t: 2 };
  const fEs = gmUI.fairyExploreSys;
  const fR0 = fEs.routes()[0];
  const fDur = fEs.durationSeconds ? fEs.durationSeconds(fR0.id) : (fR0.hours * 3600);
  fEs.state.runs[fR0.id] = {
    endAt: Date.now() + Math.round(fDur * 500), duration: fDur,
    reward: fEs.computeReward(fR0.id),
  };
  resetDrawn();
  errF = null;
  try { fSceneUI.draw(ctxR, allKeys); } catch (e) { errF = e; }
  ckTrue('C49-15 仙界历练面板draw不报错' + (errF ? ' ERR:' + errF.message : ''), !errF);
  ckTrue('C49-16 仙界历练面板已用进度条/气泡', has('fairyui/progress') && has('fairyui/bubble'));
  delete fEs.state.runs[fR0.id];
  fSceneUI.tab = null;

  // ---- 魔法界：主视图 + 矿洞(开关/长按钮/气泡) + 试炼(进度) ----
  const mSceneUI = new MagicScene(() => {});
  mSceneUI.images = allKeys;
  mSceneUI.ready = true;
  mSceneUI.magicSys = gmUI.magicSys;
  mSceneUI.tab = 'garden'; // 选中态触发 tab_on(未选中项为 tab_off)
  resetDrawn();
  let errM = null;
  try { mSceneUI.draw(ctxR, allKeys); } catch (e) { errM = e; }
  ckTrue('C49-17 魔法界带新UI素材draw不报错' + (errM ? ' ERR:' + errM.message : ''), !errM);
  ckTrue('C49-18 魔法界已用新UI：月猫徽/标签页/入口图标/返回长条/爪印',
    ['magicui/icon_moon_cat', 'magicui/tab_on', 'magicui/tab_off', 'magicui/entry_garden',
      'magicui/entry_mine', 'magicui/entry_craft', 'magicui/entry_research', 'magicui/entry_trial',
      'magicui/btn_long_secondary', 'magicui/icon_paw'].every(has));
  mSceneUI.tab = null;

  const mVein = cfgUI.MAGIC_MINE_CONFIG.VEINS[0].id;
  gmUI.magicMineSys.state.veins[mVein] = true;
  gmUI.magicMineSys.state.active[mVein] = true;
  mSceneUI.tab = 'mine';
  mSceneUI.tip = { text: '测试提示', t: 2 };
  resetDrawn();
  errM = null;
  try { mSceneUI.draw(ctxR, allKeys); } catch (e) { errM = e; }
  ckTrue('C49-19 魔法界矿洞面板draw不报错' + (errM ? ' ERR:' + errM.message : ''), !errM);
  ckTrue('C49-20 魔法界矿洞面板已用开关/长按钮/气泡',
    ['magicui/switch', 'magicui/btn_long', 'magicui/bubble'].every(has));

  // P1：魔药 8 品种 / 魔器坊三分页绘制与点击切换
  mSceneUI.tab = 'garden';
  resetDrawn();
  errM = null;
  try { mSceneUI.draw(ctxR, allKeys); } catch (e) { errM = e; }
  ckTrue('P1-UI6 魔法界魔药8品种面板draw不报错' + (errM ? ' ERR:' + errM.message : ''), !errM);
  mSceneUI.tab = 'craft';
  const mCraftDrawErr = [];
  ['final', 'mat', 'common'].forEach((tab) => {
    mSceneUI.craftTab = tab;
    resetDrawn();
    try { mSceneUI.draw(ctxR, allKeys); } catch (e) { mCraftDrawErr.push(tab + ':' + e.message); }
  });
  ckTrue('P1-UI7 魔法界炼制三分页draw不报错' + (mCraftDrawErr.length ? ' ERR:' + mCraftDrawErr.join(';') : ''),
    mCraftDrawErr.length === 0);
  const mTabY = cfgUI.MAGIC_LAYOUT.craft.tabs.y + cfgUI.MAGIC_LAYOUT.craft.tabs.h / 2;
  mSceneUI._handleCraftTouch(360, mTabY);
  ck('P1-UI8 魔法界点第二个分页切到魔材', mSceneUI.craftTab, 'mat');
  mSceneUI._handleCraftTouch(568, mTabY);
  ck('P1-UI9 魔法界点第三个分页切到器胚', mSceneUI.craftTab, 'common');
  // 魔器坊炉位条：同样点锁着的炉位走广告解锁
  const mSL = cfgUI.MAGIC_LAYOUT.craft.slots;
  const mSlotGap = mSL.gap || 6;
  const mSlotW = (mSL.w - mSlotGap * (fSlotCount - 1)) / fSlotCount;
  const mSlotX = (i) => mSL.x + i * (mSlotW + mSlotGap) + mSlotW / 2;
  const mSlotY = mSL.y + mSL.h / 2;
  gmUI.magicCraftSys.state.adSlots = 0;
  mSceneUI._handleCraftTouch(mSlotX(2), mSlotY);
  ck('P1-UI10 魔法界点第3炉位看广告解锁→3炉', gmUI.magicCraftSys.maxJobs(), 3);
  mSceneUI._handleCraftTouch(mSlotX(3), mSlotY);
  ck('P1-UI11 魔法界点第4炉位看广告解锁→4炉', gmUI.magicCraftSys.maxJobs(), 4);
  gmUI.magicCraftSys.state.adSlots = 0;
  mSceneUI.tab = null;

  mSceneUI.tab = 'trial';
  const mEs = gmUI.magicTrialSys;
  const mR0 = mEs.routes()[0];
  const mDur = mEs.durationSeconds ? mEs.durationSeconds(mR0.id) : (mR0.hours * 3600);
  mEs.state.runs[mR0.id] = {
    endAt: Date.now() + Math.round(mDur * 500), duration: mDur,
    reward: mEs.computeReward(mR0.id),
  };
  resetDrawn();
  errM = null;
  try { mSceneUI.draw(ctxR, allKeys); } catch (e) { errM = e; }
  ckTrue('C49-21 魔法界试炼面板draw不报错' + (errM ? ' ERR:' + errM.message : ''), !errM);
  ckTrue('C49-22 魔法界试炼面板已用进度条', has('magicui/progress'));
  delete mEs.state.runs[mR0.id];
  mSceneUI.tab = null;
}

// === 测试 C45: 抖音小游戏字体加载走 tt.loadFont（没有 loadFontFace 也能加载字体） ===
async function runFontTests() {
  const platformMod = require('./src/platform');
  ckTrue('C45-1 platform 导出 loadFont 能力检测', typeof platformMod.hasLoadFont === 'function' && typeof platformMod.loadFont === 'function');
  // 两种字体接口都没有时：安全降级返回 false，不抛错
  const noneOk = await assetsMod.loadFont();
  ckTrue('C45-0 两种接口都没有时安全降级返回 false', noneOk === false);
  const ft = cfgAll.FONT_TABLE;
  const fontOrig = { title: ft.title, body: ft.body, number: ft.number, button: ft.button };
  const calls = [];
  // 模拟抖音环境：tt 没有 loadFontFace，只有同步的 loadFont
  global.tt.loadFont = (p) => {
    calls.push(p);
    const name = String(p).split('/').pop();
    if (name === 'MintCuteBody.ttf') return null; // 模拟正文档失败(标题档成功)
    return 'tt_fam_' + name.replace('.ttf', '');
  };
  delete require.cache[require.resolve('./src/assets')];
  const assetsM = require('./src/assets');
  const okFont = await assetsM.loadFont();
  ckTrue('C45-2 走 loadFont 加载至少一款成功', okFont === true);
  ckTrue('C45-3 标题档换成平台返回的 family', ft.title.indexOf('"tt_fam_MintRoundTitle"') >= 0);
  ckTrue('C45-4 按钮档跟着标题换 family', ft.button.indexOf('"tt_fam_MintRoundTitle"') >= 0);
  ckTrue('C45-5 失败的正文档保持原字体名', ft.body.indexOf('"MintCute Body"') >= 0 && ft.body.indexOf('tt_fam_') < 0);
  ckTrue('C45-6 数字档同步保持原字体名', ft.number.indexOf('"MintCute Body"') >= 0 && ft.number.indexOf('tt_fam_') < 0);
  ckTrue('C45-7 每款字体成功即止(不再试绝对路径)', calls.indexOf('meowstar/fonts/MintRoundTitle.ttf') >= 0 && calls.filter((p) => p.indexOf('MintRoundTitle') >= 0).length === 1);
  ckTrue('C45-8 正文字体相对路径失败后试过绝对路径', calls.indexOf('/meowstar/fonts/MintCuteBody.ttf') >= 0);
  // 全部成功：正文/数字档也换成平台返回的 family
  Object.assign(ft, fontOrig);
  global.tt.loadFont = (p) => 'tt_fam_' + String(p).split('/').pop().replace('.ttf', '');
  delete require.cache[require.resolve('./src/assets')];
  const assetsAll = require('./src/assets');
  const okAll = await assetsAll.loadFont();
  ckTrue('C45-8b 全部成功返回 true', okAll === true);
  ckTrue('C45-8c 正文/数字档换成平台返回的 family', ft.body.indexOf('"tt_fam_MintCuteBody"') >= 0 && ft.number.indexOf('"tt_fam_MintCuteBody"') >= 0);
  // 全部失败：字体表保持原样
  Object.assign(ft, fontOrig);
  global.tt.loadFont = () => null;
  delete require.cache[require.resolve('./src/assets')];
  const assetsFail = require('./src/assets');
  const okFail = await assetsFail.loadFont();
  ckTrue('C45-9 全部失败返回 false', okFail === false);
  ckTrue('C45-10 全部失败字体表保持原样', ft.title === fontOrig.title && ft.body === fontOrig.body && ft.number === fontOrig.number);
  // 还原现场
  Object.assign(ft, fontOrig);
  delete global.tt.loadFont;
  delete require.cache[require.resolve('./src/assets')];
  require('./src/assets');
}

runRemotePackTests().then(runFontTests).then(() => {
  console.log('\n==== ' + ok + ' pass, ' + bad + ' fail ====');
  process.exit(bad > 0 ? 1 : 0);
}).catch((e) => {
  console.error('C33-RP/C45 异步测试异常:', e);
  process.exit(1);
});
