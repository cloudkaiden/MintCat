// ============================================================
// 薄荷猫 · 全局配置 (src/config.js)
// ------------------------------------------------------------
// 本文件是游戏的"控制面板"：所有可调数值集中于此。
// 想调整猫咪单价/产出、按钮尺寸/间距、颜色、位置等，只需改本文件。
// 各数值的具体位置清单见 doc/项目基线法则规定/配置说明.txt。
// ============================================================

// ------------------------------------------------------------
// 这页是我改得最多的，翻源码先看这五个决策点，细节都在对应常量旁边：
//   ① 猫咪 baseScore 两刀（×0.4 再 ×0.5），首只回本 12~20 秒 → 60~100 秒（看 CATS 上方）
//   ② 猫价成长最后定 1.20，1.15/1.20/1.22/1.25 全扫过（看 CATS 上方）
//   ③ 天赋点 floor((累计猫草/1e11)^1.2)，跨周目累计不清零（看 TALENT_POINT）
//   ④ 修为倍率 0.001、加法单池、硬上限 1000（看 XIUWEI_RATE / PRESTIGE_CAP）
//   ⑤ 铃铛币以「一次广告 10 枚」为定价锚，签到 3/6（看 AD_COIN_CONFIG）
// ------------------------------------------------------------

// ---------- 设计分辨率 ----------
// 对齐 Unity CanvasScaler：720×1280 竖屏，match=0(仅按宽度缩放铺满屏幕)。
// 修改会改变整体缩放基准，通常无需改动。
const DESIGN_W = 720;
const DESIGN_H = 1280;

// ---------- 全局字号缩放 ----------
// 设计稿 720 宽在手机上按宽度铺满(1 设计 px ≈ 0.5 CSS px)，原设计字号整体偏小。
// 所有界面文字统一走 fontPx()：改 UI_FONT_SCALE 一个数即可整体调大/调小，不用逐处改字号。
// UI_FONT_MIN 是最小字号下限，避免 12~14 号小字在真机上仍看不清。
// 注意：只作用于文字；图片/图标素材尺寸不受影响。
const UI_FONT_SCALE = 1.2;
const UI_FONT_MIN = 14;
function fontPx(size) {
  return Math.max(UI_FONT_MIN, Math.round(size * UI_FONT_SCALE));
}

// ---------- 字体表（唯一字体来源） ----------
// 包内两款字体（全部 SIL OFL-1.1），已子集化后放在 meowstar/fonts/（本地分包），运行时用 tt.loadFont 加载；
// 加载失败/低端机不支持时自动落到后面的系统字体，不会出现豆腐块。
// 所有绘制只读这张表，不要在业务代码里再写死字体名。
// 授权与子集化说明见 .dev/fonts/licenses/。
const FONT_TABLE = {
  // 嵌入字体，系统字体栈仅作加载失败时的兜底，正常加载不会出现。
  // title/button：MintRound Title（思源柔黑 Heavy 子集，粗圆标题，保留）
  // body/number：MintCute Body（猫啃网糖圆体子集，圆润可爱正文，自带数字 0-9）
  // Title 子集只收标题短文案用字，未收录的字/数字自动回退到 Body，不会出豆腐块。
  title: '"MintRound Title", "MintCute Body", "PingFang SC", "Microsoft YaHei", "Heiti SC", sans-serif',
  number: '"MintCute Body", "PingFang SC", "Microsoft YaHei", "Heiti SC", sans-serif',
  button: '"MintRound Title", "MintCute Body", "PingFang SC", "Microsoft YaHei", "Heiti SC", sans-serif',
  body: '"MintCute Body", "PingFang SC", "Microsoft YaHei", "Heiti SC", sans-serif',
};

// ---------- 颜色 ----------
// 双场景配色：
//   主场景=庭院(暖木+奶油+叶绿)，太空场景=喵星(深紫+薄荷+粉+金星)。
// 背景图资源：boot/images/courtyard(庭院，首包) / 云端 outer 分组 scenes/meowstar(太空)，均为 9:16，铺满 720×1280。
// mainBg/outerBg 仅在背景图加载失败时作为兜底色(已调成与图片主色调一致)。
const COLORS = {
  // === 背景兜底 ===
  mainBg:      '#7CB34F',                 // 庭院草坪绿(兜底色)
  outerBg:     '#16103A',                 // 喵星深紫夜空(兜底色)
  // === 庭院木牌风(主场景) ===
  btnBg:       'rgba(255,248,232,0.88)',  // 猫按钮：奶油白木牌
  btnBorder:   'rgba(124,82,40,0.65)',    // 木牌描边(暖棕)
  countInk:    '#6E4520',                 // 按钮"×数量"(木棕)
  incomeGreen: '#3E7D3A',                 // 按钮"产出/秒"(叶绿)
  costInk:     '#B0561C',                 // 按钮"花费"(焦糖棕)
  costGold:    'rgb(255,229,77)',         // 金黄(保留兼容)
  countWhite:  '#FFF7E8',                 // 深底按钮上的奶油白
  scoreWhite:  '#FFF7E8',                 // 奶油白文字(木牌/星空通用)
  scoreBoardBg:'rgba(92,58,26,0.82)',     // 左上分数木牌底板
  scoreBoardBd:'rgba(232,163,61,0.7)',    // 分数木牌金边
  popup:       '#D97A17',                 // 点击飘字(深橙金，浅绿草坪上可读)
  disabledDim: 'rgba(70,52,32,0.48)',     // 余额不足灰显遮罩(暖灰，深浅底通用)
  // 重置按钮与提示(主场景)
  resetBtnBg:   'rgba(176,74,58,0.92)',  // 重置按钮(砖红木牌)
  resetBtnText: '#FFF7E8',
  // 开发者模式按钮(重置按钮左侧，仅调试用)：关闭=深紫，开启=叶绿
  devBtnBg:     'rgba(58,36,110,0.92)',
  devBtnOnBg:   'rgba(62,125,58,0.95)',
  devBtnText:   '#FFF7E8',
  tipBg:        'rgba(74,46,20,0.86)',   // 居中提示条(深木棕)
  tipText:      '#FFD98A',               // 提示文字(奶油金)
  rocketLocked: 'rgba(28,18,8,0.55)',    // 火箭未解锁遮罩(暖黑)
  // 教程对话框(奶油底+薄荷边，延续"薄荷猫"品牌色)
  tutorialBoxBg:    'rgba(255,248,234,0.97)',
  tutorialBoxBorder:'rgba(110,190,150,0.95)',
  tutorialText:     '#33462F',
  tutorialHint:     'rgba(120,100,70,0.85)',
  tutorialArrow:    'rgba(255,248,234,0.97)',
  tutorialDim:      'rgba(20,12,4,0.42)',
  tutorialPulse:    'rgba(120,200,120,0.85)',
  // === 喵星风(太空场景) ===
  starTitle:      '#FFF3C4',              // 顶部标题(星黄白)
  starCapsuleBg:  'rgba(150,255,224,0.16)', // 星球表面胶囊(薄荷玻璃)
  starCapsuleBd:  'rgba(170,255,230,0.92)',
  starCapsuleText:'#F2FFF9',
  minePadBg:      'rgba(26,16,60,0.92)',  // 挖矿圆按钮底(深紫)
  minePadBd:      'rgba(150,255,224,0.95)', // 挖矿圆按钮薄荷环
  minePadText:    '#E8FFF6',
  rocketPadBg:    'rgba(20,12,46,0.45)',  // 火箭圆形底衬(两场景共用，星云/栅栏上衬托)
  // 矿产界面(深紫夜空+薄荷/粉/金星点缀)
  mineralBg:       'rgba(14,8,38,0.96)',    // 全屏底(深紫近黑，微微透星)
  mineralHeaderBg: 'rgba(52,30,102,0.96)',  // 顶栏(紫)
  mineralCardBg:   'rgba(255,255,255,0.07)',
  mineralCardBorder:'rgba(140,255,220,0.5)', // 薄荷描边
  mineralName:     '#FFFFFF',
  mineralValue:    'rgb(255,215,100)',       // 矿物值(金星金)
  mineralOutput:   'rgb(143,255,203)',       // 产出/信息(薄荷绿)
  mineralLocked:   'rgba(170,170,190,0.75)',
  mineralBtnBg:    'rgb(70,185,166)',        // 徽章/关闭按钮(薄荷青)
  mineralBtnText:  '#FFFFFF',
  mineralExchange: 'rgb(255,180,50)',        // 兑换按钮(金橙)
  mineralDescend:  'rgb(229,124,200)',       // 下钻按钮(星粉)
  mineralEmptyCell:'rgba(255,255,255,0.05)', // 空格子
  mineralTileFrame:'rgb(52,73,79)',          // 矿物格底衬(取素材卡片深青描边色)：无缝拼接时填掉卡片圆角缺口
  mineralDirtBase: 'rgb(121,106,84)',        // 土格底衬
  // 矿洞界面浅色像素皮肤(奶油木牌+薄荷/紫描边)：与 mineui/ 素材配套，压在深色矿洞背景上
  mineInk:         '#5B4A72',  // 奶油面板主文字(深紫墨)
  mineInkStrong:   '#3A3550',  // 按钮上的主标签(更深，压在彩色圆钮上仍可读)
  mineInkSub:      '#8C7BA3',  // 次级说明文字(灰紫)
  mineEnough:      '#2E8F6A',  // 矿物需求已满足(奶油面板上的绿)
  mineLack:        '#C4553C',  // 矿物需求不足(奶油面板上的红)
  mineValueText:   '#D98A17',  // 矿物值(焦糖金)
  mineBubbleText:  '#6B5A80',  // 矿工气泡文字
  // 占位弹窗(双场景通用：奶油"星际告示板"，深紫星空与暖木庭院中都协调)
  placeholderBg:   'rgba(12,8,24,0.72)',
  placeholderCard: 'rgb(255,246,230)',
  placeholderText: '#5A3A1C',
  placeholderSub:  '#B0561C',
  placeholderClose:'rgba(120,120,120,0.8)',
  // 主场景入口按钮(木牌三兄弟：栗棕/金棕/苔绿)
  entryBtnBg:      'rgba(80,140,220,0.85)',
  entryBtnText:    '#FFF7E8',
  entryBtnComingSoon:'rgba(255,180,80,0.9)',
  entryAchievement:  'rgba(139,90,43,0.95)',   // 成就(栗棕)
  entryDaily:        'rgba(192,138,46,0.95)',   // 签到(金棕)
  entryCatalog:      'rgba(74,125,82,0.95)',    // 图鉴(苔绿)
  // 右侧入口卡片(奶油底 + 深棕字：小字号在真机上不发糊)
  entryCardBg:     'rgba(255,250,240,0.97)',
  entryCardBorder: 'rgba(154,104,52,0.9)',
  entryLabelInk:   '#5A3A1C',
  // 奖励红点/徽标(签到、成就可领、花园成熟、探索完成、广告福利)
  badgeRed:        '#E8453C',
  badgeRedDeep:    '#B3231B',
  badgeRing:       'rgba(255,255,255,0.96)',
  badgeInk:        '#FFFFFF',
  // 顶部目标栏(奶油纸片，替代原来的深棕 toast 观感)
  goalCardBg:      'rgba(255,248,232,0.93)',
  goalCardBorder:  'rgba(166,112,56,0.8)',
  goalText:        '#5A3A1C',
  goalSub:         '#8A5A1E',
  // 旧键兼容(已由上面庭院/喵星色板取代，保留别名避免外部引用报错)
  meowStarFill:  'rgba(150,255,224,0.16)',
  meowStarStroke:'rgba(170,255,230,0.92)',
  siamFill:      'rgba(26,16,60,0.92)',
  siamStroke:    'rgba(150,255,224,0.95)',
  centerFill:    'rgba(150,255,224,0.16)',
  centerStroke:  'rgba(170,255,230,0.92)',
  centerText:    '#F2FFF9',
};

// ============================================================
// ★★★ 猫咪角色数据（核心可编辑区）★★★
// ------------------------------------------------------------
// 每只猫的经济学参数在此调整，保存后重新编译即生效。
//   baseCost : 初始单价(猫草)。第一次购买花费此值。
//   baseScore: 单个该猫每秒产出(猫草/秒)。持有 N 只则该猫贡献 baseScore×N/秒。
//   growth   : 单价随库存增长的底数。
//              第 k 次购买(已拥有 k 只时)单价 = round(baseCost × growth^k)。
//              growth>1 越买越贵；=1 单价恒定；<1 越买越便宜(不推荐)。
//   name     : 显示名(预留，当前未绘制在按钮上)。
//   img      : 原立绘，对应 meowstar/images/<img>.png(本地分包，不进首包)。
//   icon     : 列表专用 160×160 小图标，对应 boot/images/<icon>.png(首包，随主界面一起就绪)。
//   type     : 索引，请勿改动(用作存档键与代码引用)。
// ============================================================
const CATS = [
  // 角色栏显示顺序；type 为存档键(新增猫只追加 type，不改动旧 type，保证存档兼容)
  // type=5 暹罗王子绑定矿工，type=4 宇航猫解锁火箭，type=6 老板猫解锁交易中心，type=8 魔法猫咪解锁乐园
  // P0 调速(第一刀)：type=1..8 的 baseScore 先统一 ×0.4，首只回本从 12~20 秒升到 30~50 秒。
  // P0 调速(第二刀)：在 ×0.4 基础上再 ×0.5(合计 ×0.2)，首只回本落到 60~100 秒区间。
  // 成本增长提到 1.20：sim 扫描 1.15/1.18/1.20/1.22/1.25 后取的中档，
  //   30 秒/5 分钟节奏基本不变，1 小时累计和首日 CPS 明显回落，又不会把中后期拖死。
  // 猫爪(type=0)保留 baseScore=1、growth=1.15，保底教学阶段 10 次点击就能买到第一只。
  // buyReq：双世界留存的购买前置字段，主世界不校验（主世界购买/批量购买不再看前置）。
  //   字段保留不删，后续双世界版本再启用；老存档已有猫只不清零。
  { type: 0, name: '猫爪',     img: 'cats/catpaw',      icon: 'cats/icons/catpaw',      baseCost: 10,      baseScore: 1,     growth: 1.15 },
  { type: 1, name: '虎纹弟弟', img: 'cats/tiger_kid',   icon: 'cats/icons/tiger_kid',   baseCost: 60,      baseScore: 1,     growth: 1.20 },
  { type: 2, name: '白猫妹妹', img: 'cats/white_kid',   icon: 'cats/icons/white_kid',   baseCost: 300,     baseScore: 4,     growth: 1.20, buyReq: { type: 1, count: 10 } },
  { type: 3, name: '狸花哥哥', img: 'cats/lihua',       icon: 'cats/icons/lihua',       baseCost: 1600,    baseScore: 22,    growth: 1.20, buyReq: { type: 2, count: 10 } },
  { type: 4, name: '宇航猫',   img: 'cats/astro',       icon: 'cats/icons/astro',       baseCost: 8000,    baseScore: 110,   growth: 1.20, buyReq: { type: 3, count: 10 } },
  // 奶牛博士(type=9 后补猫)：非生产的"纯研发单位"(baseScore=0)，不进购买列表(noBuy)，
  // 累计猫草达到 RESEARCH_CONFIG.ARRIVE_SCORE 后自动来到庭院，点击他(研发入口=其立绘)对话并开启研究所
  { type: 9, name: '奶牛博士', img: 'cats/dr_cow',      icon: 'cats/icons/dr_cow',      baseCost: 20000,   baseScore: 0,     growth: 1.15, noBuy: true },
  { type: 5, name: '暹罗王子', img: 'cats/siam_prince', icon: 'cats/icons/siam_prince', baseCost: 45000,   baseScore: 560,   growth: 1.20, buyReq: { type: 4, count: 10 } },
  { type: 6, name: '老板猫',   img: 'cats/boss_cat',    icon: 'cats/icons/boss_cat',    baseCost: 250000,  baseScore: 2800,  growth: 1.20, buyReq: { type: 5, count: 10 } },
  // 魔法猫咪为后补猫(type=8)，但按档位显示在老板猫下一层、元婴喵之上
  { type: 8, name: '魔法猫咪', img: 'cats/magic_cat',   icon: 'cats/icons/magic_cat',   baseCost: 600000,  baseScore: 6000,  growth: 1.20, buyReq: { type: 6, count: 10 } },
  { type: 7, name: '元婴喵',   img: 'cats/yuanying',    icon: 'cats/icons/yuanying',    baseCost: 1400000, baseScore: 14400, growth: 1.20, buyReq: { type: 8, count: 10 } },
];

// 主场景来访猫的阵营归属：本周目已选定阵营时，另一阵营专属猫不再串门。
//   · 元婴喵(type 7)   = 仙界系(引路喵仙界)
//   · 魔法猫咪(type 8) = 魔法系(引路魔法学院)
// 未标阵营的猫任何周目都会来；切阵营不删已拥有的猫，只换"来串门的"。
const YARD_CAT_FACTION = { 7: 'fairy', 8: 'magic' };

// ============================================================
// ★★★ 购猫暴击（概率双倍 / 三倍 / 多倍）★★★
// ------------------------------------------------------------
// 与普通游戏里的"暴击伤害"同理：每次购买时按概率独立掷骰，掷中则这一只猫翻倍到手，
// 赠品不额外扣猫草。
//   · 暴击概率 = 各来源 buyCrit 之和（百分点，见 BONUS_TYPES）；
//     概率 0 → 永不暴击（解锁「魔法界天赋」之前恒为 0）
//   · 暴击倍率 = CRIT_MULT（默认 2 = 双倍；天赋等级提高后可调成 3、4…）
//   · 批量购买(1/10/100)：按先后次序逐只独立掷骰，各自判定，累加暴击到手只数
//     例：买 10 只、暴击率 20%，先后掷中 3 次 → 到手 10 + 3 = 13 只
const BUY_CRIT = {
  CRIT_MULT: 2,   // 暴击倍率：暴击的那一只变成 2 只（双倍）
};

// 点击价值：固定基础值 CLICK_REWARD(1 点)，只受 BONUS_TYPES 里的"点击值 +%"类加成影响
// (研发「点击技法」、外观、道法等)，不随自动产分 CPS 浮动。

// ============================================================
// ★★★ 暹罗卫星矿产数据（分层挖矿模型）★★★
// ------------------------------------------------------------
// 矿种定义：baseOutput=单次挖矿产出矿物值；exchangeRate=预留(实际按层exchangeRate兑换)
// 挖矿模型：猫矿工随机挖当前层网格中的非空矿脉格子，每挖一次产出 baseOutput 矿物值。
// 层级模型：见下方 MINE_LAYERS，每层多加一种矿种 + 随机矿脉分布。
// 暹罗猫影响：宇航猫(type=4)数量作为单次挖矿产出加成(1 + 0.05×数量)。
// ============================================================
// 矿种定义：kind='gem'(宝石) / 'metal'(金属)；tier=所在矿层(0 起，越小越浅)
// 每层固定「一种宝石 + 一种金属」成对出现：type=2L 为第 L 层宝石，type=2L+1 为第 L 层金属。
// 命名规范：前缀=猫的花色/品种(暹罗/虎斑/狸花/奶白/橘/薄荷/波斯/布偶/三花/蓝猫…)，后缀=材质(宝石名/金属名)。
// img = 图片清单键(mine/xxx，缺图时回退 icon 表情)；baseOutput=单格基础产出(各层等量)。
// 产出模型：不论挖多深，单格产出的"原矿个数"一致(宝石 3 / 金属 2)；
//   深层矿更值钱靠的是「稀有度」——精炼一份需要更多原矿(ORE_CELLS)、合成一件需要更多份数，
//   以及兑换率 exchangeRate 更高。不要再按层放大 baseOutput，否则会出现"越深数字越大"。
// 宝石侧 8 张 + 金属侧 8 张美术图均已入包(共 16 张 mine/xxx)。
const MINERALS = [
  // 第1层 · 浅紫岩层
  { type: 0,  kind: 'gem',   tier: 0, name: '虎斑大理石', img: 'mine/gem_marble',          icon: '⬜', baseOutput: 3, exchangeRate: 1 },
  { type: 1,  kind: 'metal', tier: 0, name: '暹罗碳',     img: 'mine/metal_carbon',        icon: '⚫', baseOutput: 2, exchangeRate: 1 },
  // 第2层 · 金色矿脉
  { type: 2,  kind: 'gem',   tier: 1, name: '奶白云母',   img: 'mine/gem_mica',            icon: '🪨', baseOutput: 3, exchangeRate: 3 },
  { type: 3,  kind: 'metal', tier: 1, name: '紫青异铜',   img: 'mine/metal_purple_copper', icon: '🟤', baseOutput: 2, exchangeRate: 3 },
  // 第3层 · 水晶积水洞
  { type: 4,  kind: 'gem',   tier: 2, name: '粉爪萤石',   img: 'mine/gem_fluorite',        icon: '💗', baseOutput: 3, exchangeRate: 10 },
  { type: 5,  kind: 'metal', tier: 2, name: '玄猫陨铁',   img: 'mine/metal_meteor_iron',   icon: '🪨', baseOutput: 2, exchangeRate: 10 },
  // 第4层 · 陨石坑
  { type: 6,  kind: 'gem',   tier: 3, name: '橘琥珀',     img: 'mine/gem_amber',           icon: '🟧', baseOutput: 3, exchangeRate: 30 },
  { type: 7,  kind: 'metal', tier: 3, name: '渐层银',     img: 'mine/metal_silver',        icon: '⚪', baseOutput: 2, exchangeRate: 30 },
  // 第5层 · 银月矿脉
  { type: 8,  kind: 'gem',   tier: 4, name: '薄荷晶',     img: 'mine/gem_mint',            icon: '💚', baseOutput: 3, exchangeRate: 90 },
  { type: 9,  kind: 'metal', tier: 4, name: '蓝猫水银',   img: 'mine/metal_mercury',       icon: '🔵', baseOutput: 2, exchangeRate: 90 },
  // 第6层 · 晶石洞窟
  { type: 10, kind: 'gem',   tier: 5, name: '波斯海蓝',   img: 'mine/gem_aquamarine',      icon: '💙', baseOutput: 3, exchangeRate: 260 },
  { type: 11, kind: 'metal', tier: 5, name: '渐层金',     img: 'mine/metal_gold',          icon: '🟡', baseOutput: 2, exchangeRate: 260 },
  // 第7层 · 喵星地核
  { type: 12, kind: 'gem',   tier: 6, name: '布偶水晶',   img: 'mine/gem_crystal',         icon: '🔹', baseOutput: 3, exchangeRate: 800 },
  { type: 13, kind: 'metal', tier: 6, name: '狸花曜石',   img: 'mine/metal_obsidian',      icon: '⬛', baseOutput: 2, exchangeRate: 800 },
  // 第8层 · 星核禁地
  { type: 14, kind: 'gem',   tier: 7, name: '三花玛瑙',   img: 'mine/gem_agate',           icon: '🧡', baseOutput: 3, exchangeRate: 2400 },
  { type: 15, kind: 'metal', tier: 7, name: '奶牛铋晶',   img: 'mine/metal_bismuth',       icon: '🔮', baseOutput: 2, exchangeRate: 2400 },
];

// 矿层定义：每层含可挖矿种、三消元素映射、网格尺寸、下钻成本、兑换率
// ------------------------------------------------------------
// 玩法(三消重做)：8列×6行棋盘，每格为 5 种元素之一 —— 本层矿/本层宝石/下层矿/下层宝石/土。
//   点击任意格子 → 消除该格所在行/列中与其同类型的连续 ≥3 组（可交叉），消除后重力下落补位。
// match: 三消元素映射（权重/形态等参数集中见 MINE_MATCH_TUNING）
//   ownGem/ownMetal/deepGem/deepMetal = 元素对应的矿物 type（结算用）
//   ownGemOut/ownMetalOut/deepGemOut/deepMetalOut/dirtOut = 棋盘元素 ID（棋盘逻辑只认这些 ID）
//   dirtOut=-1 表示土（无矿种，产出 0，仅占位干扰，但可参与连锁）
//   最深层(layer7)无"下层矿种" → deepFallback=true，deep 槽位结算时取 MINERALS[14]/[15] 的
//   DEEP_FALLBACK 倍率变体（星核神石/星核秘矿）
// mineralTypes: 该层累计解锁的矿物 type 列表（图鉴/展示用，保持既有语义）
// unlockCost: 从上层下钻到本层所需矿物值（层0=0起始）
// exchangeRate: 本层矿物值→猫草兑换率（深层更划算）
const MINE_LAYERS = [
  {
    layer: 0, name: '浅紫岩层', unlockCost: 0, mineralTypes: [0, 1],
    match: { ownGem: 0, ownMetal: 1, deepGem: 2, deepMetal: 3,
             ownGemOut: 2, ownMetalOut: 1, deepGemOut: 4, deepMetalOut: 3, dirtOut: -1 },
    grid: { cols: 8, rows: 6 }, exchangeRate: 1,
    bg: 'rgba(70,48,110,0.5)',
  },
  {
    layer: 1, name: '金色矿脉', unlockCost: 300, mineralTypes: [0, 1, 2, 3],
    match: { ownGem: 2, ownMetal: 3, deepGem: 4, deepMetal: 5,
             ownGemOut: 2, ownMetalOut: 1, deepGemOut: 4, deepMetalOut: 3, dirtOut: -1 },
    grid: { cols: 8, rows: 6 }, exchangeRate: 2,
    bg: 'rgba(95,40,115,0.55)',
  },
  {
    layer: 2, name: '水晶积水洞', unlockCost: 700, mineralTypes: [0, 1, 2, 3, 4, 5],
    match: { ownGem: 4, ownMetal: 5, deepGem: 6, deepMetal: 7,
             ownGemOut: 2, ownMetalOut: 1, deepGemOut: 4, deepMetalOut: 3, dirtOut: -1 },
    grid: { cols: 8, rows: 6 }, exchangeRate: 4,
    bg: 'rgba(45,25,75,0.62)',
  },
  {
    layer: 3, name: '陨石坑', unlockCost: 1500, mineralTypes: [0, 1, 2, 3, 4, 5, 6, 7],
    match: { ownGem: 6, ownMetal: 7, deepGem: 8, deepMetal: 9,
             ownGemOut: 2, ownMetalOut: 1, deepGemOut: 4, deepMetalOut: 3, dirtOut: -1 },
    grid: { cols: 8, rows: 6 }, exchangeRate: 8,
    bg: 'rgba(38,24,68,0.66)',
  },
  {
    layer: 4, name: '银月矿脉', unlockCost: 3000, mineralTypes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    match: { ownGem: 8, ownMetal: 9, deepGem: 10, deepMetal: 11,
             ownGemOut: 2, ownMetalOut: 1, deepGemOut: 4, deepMetalOut: 3, dirtOut: -1 },
    grid: { cols: 8, rows: 6 }, exchangeRate: 16,
    bg: 'rgba(32,22,62,0.7)',
  },
  {
    layer: 5, name: '晶石洞窟', unlockCost: 6000, mineralTypes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    match: { ownGem: 10, ownMetal: 11, deepGem: 12, deepMetal: 13,
             ownGemOut: 2, ownMetalOut: 1, deepGemOut: 4, deepMetalOut: 3, dirtOut: -1 },
    grid: { cols: 8, rows: 6 }, exchangeRate: 40,
    bg: 'rgba(26,20,58,0.74)',
  },
  {
    layer: 6, name: '喵星地核', unlockCost: 12000, mineralTypes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    match: { ownGem: 12, ownMetal: 13, deepGem: 14, deepMetal: 15,
             ownGemOut: 2, ownMetalOut: 1, deepGemOut: 4, deepMetalOut: 3, dirtOut: -1 },
    grid: { cols: 8, rows: 6 }, exchangeRate: 100,
    bg: 'rgba(22,18,52,0.78)',
  },
  {
    layer: 7, name: '星核禁地', unlockCost: 24000, mineralTypes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    match: { ownGem: 14, ownMetal: 15, deepFallback: true,
             ownGemOut: 2, ownMetalOut: 1, deepGemOut: 4, deepMetalOut: 3, dirtOut: -1 },
    grid: { cols: 8, rows: 6 }, exchangeRate: 250,
    bg: 'rgba(16,14,44,0.82)',
  },
];

// ============================================================
// ★★★ 精炼矿材与离心提炼（REFINE_CONFIG）★★★
// ------------------------------------------------------------
// 矿洞产出的是 16 种"原矿"(_stock)，外观配方只认 16 种"精炼矿材"(_refined)。
// 每种原矿对应 1 种同名精炼材料，key = 'refine_' + 原矿 img 短名。
// 每份精炼需求 = 该矿种 baseOutput × ORE_CELLS[层]（层越深，同样多的原矿只能提出更少份）。
// 每批提炼再额外消耗 1 份低一级精炼材料作辅料（L0 无辅料），辅料不随份数增加 →
// 一次炼满最划算，这是刻意的批量激励。
// 时长：duration = DURATION[层].base + DURATION[层].per × (份数 - 1) 秒，离线照走。
// ============================================================
const REFINED_MATERIALS = MINERALS.map((m) => {
  const short = m.img.replace('mine/', '');
  return {
    key: 'refine_' + short, short, type: m.type, tier: m.tier, kind: m.kind,
    name: m.name, icon: m.img, oreKey: short,
  };
});
const REFINED_BY_KEY = {};
REFINED_MATERIALS.forEach((r) => { REFINED_BY_KEY[r.key] = r; });

// 金属材料元数据（与 GEM_META 对称，供合成材料页引用）
const METAL_META = {};
MINERALS.forEach((m) => {
  if (m.kind !== 'metal') return;
  METAL_META[m.img.replace('mine/', '')] = {
    key: m.img.replace('mine/', ''), type: m.type, name: m.name, icon: m.img,
  };
});

const REFINE_CONFIG = {
  SAVE_KEY: 'douyin_bzm_refine',
  // 奶牛博士处一次性解锁（前置：研究所已解锁，即奶牛博士 type=9 已到庭院）
  UNLOCK: {
    catnip: 50000,
    crops: { mint: 20, wheat_tiger: 20 },                              // 园艺材料
    ores: { gem_marble: 200, metal_carbon: 200, gem_mica: 100 },       // 原矿(key=img 短名)
  },
  // 每份精炼所需原矿"格数"：份需求 = MINERALS.baseOutput × 格数
  ORE_CELLS: [6, 8, 11, 15, 20, 27, 36, 48],
  // 每层辅料：消耗 1 份上一级的精炼材料(字符串为 REFINED_MATERIALS.key)，L0 为 null
  AUX: [
    null,
    'refine_metal_carbon',        // L1：暹罗碳还原焰烧杂质
    'refine_gem_mica',            // L2：云母隔热层
    'refine_metal_meteor_iron',   // L3：陨铁坩埚
    'refine_gem_amber',           // L4：琥珀稳定能量场
    'refine_metal_mercury',       // L5：水银冷却介质
    'refine_gem_aquamarine',      // L6：海蓝引力透镜
    'refine_metal_obsidian',      // L7：曜石约束场
  ],
  // 批次时长(秒)：duration = base + per × (份数 - 1)
  DURATION: [
    { base: 30,    per: 5 },      // L0  炼满12份 85 秒
    { base: 120,   per: 20 },     // L1  5 分 40 秒
    { base: 480,   per: 60 },     // L2  19 分钟
    { base: 1200,  per: 180 },    // L3  53 分钟
    { base: 2700,  per: 360 },    // L4  1 小时 51 分
    { base: 5400,  per: 600 },    // L5  3 小时 20 分
    { base: 7200,  per: 900 },    // L6  4 小时 45 分
    { base: 10800, per: 1200 },   // L7  6 小时 40 分
  ],
  MAX_PORTIONS: 99,               // 单批最多份数(实际受原矿/辅料限制)
  // 剧情：奶牛博士解锁台词
  DIALOGUE_UNLOCK: [
    '离心提炼机！原理很简单：把矿石转晕，它就会把好东西吐出来。',
    '低速转叫分离，高速转叫——本博士的午睡闹钟。',
    '越深的矿脾气越大。暹罗碳生火、云母隔热、陨铁做锅……少一样，它就只肯给你一坨矿渣。',
  ],
  // 剧情：每层环境说明(提炼面板常驻)
  LAYER_DIALOGUE: [
    '常温常压，摇一摇就行。',
    '先点一把暹罗碳还原焰，把杂质烧掉。',
    '云母隔热层，不然离心舱会变成烤箱。',
    '陨铁坩埚才扛得住这一层的温度。',
    '橘琥珀稳住能量场，不然精炼材料会自己发光。',
    '蓝猫水银做冷却介质，转起来像一小片银河。',
    '波斯海蓝做引力透镜，把星核碎屑聚拢。',
    '狸花曜石约束场——别问，问就是本博士的博士学位。',
  ],
  // 剧情：完成台词(随机)
  DIALOGUE_DONE: [
    '出炉！这次没有炸，说明本博士的状态很好。',
    '你看，稀有矿就是这样：矿一大堆，精华就一小撮。',
    '辅料别省。省下来的那点材料，最后都会变成维修费。',
  ],
};

// 暹罗矿工·雇佣配置（放置玩法）
// 模型：玩家用"当前层两种原矿"雇佣暹罗矿工；每名矿工每分钟固定自动挖 1 次。
// 想让每分钟挖矿次数达到上限，就得不断雇佣；雇佣花费随数量指数上涨 → 想冲上限必须持续攒原矿。
const MINER_HIRE = {
  BASE_COST: 100,        // 第1名矿工雇佣花费(原矿个数，按 60/40 拆成金属/宝石)
  COST_GROWTH: 1.12,     // 第n名 = BASE_COST × 1.12^(n-1)，指数增长(产出已按层拉平，增长不宜过高)
  DIG_PER_MIN: 1,        // 每名矿工每分钟固定挖 1 次
  MAX_MINERS: 60,        // 可雇矿工上限 === 矿工自动挖矿每分钟上限(次/分)
};

// 矿产系统全局参数
const MINERAL_CONFIG = {
  EXCHANGE_INTERVAL: 5.0,    // 手动兑换冷却间隔(秒)：防止刷兑换
  MAX_STOCK: 1e12,           // 单种原矿库存上限(防浮点溢出)
  MIN_EXCHANGE_THRESHOLD: 1, // 低于此数量不可兑换
  LAYER_AUTO_REFRESH: true,  // 当前层挖空后自动重新随机生成(矿工永不闲置)
  // 下钻消耗：消耗"本层的两种原矿"(金属 + 宝石)。
  // 需求换算：本层金属需求 = 下一层解锁成本 × SPLIT.metal，宝石需求 = × SPLIT.gem
  // (两者相加 == 原 unlockCost，因此整体难度与原版持平；具体分摊比例可在此调)
  DESCEND_SPLIT: { metal: 0.6, gem: 0.4 },
};

// ============================================================
// 镐力档位（挖矿 P0 新增）：用"当前层两种原矿"购买的"看得见的成长线"
// ------------------------------------------------------------
// 参考 Idle Cave Miner 的镐子五档机制——单条升级线就能改变整体节奏。
// mult 同时作用于"主动点击挖矿"与"挂机矿工自动挖矿"的单次收益。
// ============================================================
// 镐力档位：mult 为消除产出倍率，cost 为升级花费(当前层原矿个数，60/40 拆金属/宝石)
// 注意：单格产出已按层拉平(3/2)，这里的 cost 是"原矿个数"量级，不要再写百万级数字。
const PICK_TIERS = [
  { tier: 1, name: '木镐',   mult: 1,    cost: 0 },
  { tier: 2, name: '石镐',   mult: 1.6,  cost: 300 },
  { tier: 3, name: '铜镐',   mult: 2.5,  cost: 800 },
  { tier: 4, name: '铁镐',   mult: 4,    cost: 2000 },
  { tier: 5, name: '银镐',   mult: 6.5,  cost: 5000 },
  { tier: 6, name: '金镐',   mult: 10,   cost: 11000 },
  { tier: 7, name: '水晶镐', mult: 16,   cost: 22000 },
  { tier: 8, name: '喵星镐', mult: 25,   cost: 40000 },
];

// 挖矿调参
const MINER_TUNING = {
  TAP_COOLDOWN: 0.2,        // 主动点击挖矿冷却(秒)，防连点脚本
  MAX_TAPS_PER_MIN: 30,     // 玩家手动点击每分钟上限(次)，到上限后需等下一分钟恢复
  // --- 离开挖矿界面后的"一次性挂机结算"(不在矿洞界面时不逐次模拟，下次进入时结算) ---
  IDLE_EFFICIENCY: 0.6,     // 没人盯着的效率系数(暹罗矿工偷懒)；后期可用"监工"天赋提升
  IDLE_VARIANCE: 0.1,       // 单次结算的收益浮动幅度(±10%，让每次进入的数值有小额浮动)
  IDLE_MAX_HOURS: 8,        // 最多累计结算 8 小时挂机产出
  IDLE_MIN_SECONDS: 60,     // 不足 60 秒不结算(避免频繁开关面板刷收益)
};

// ============================================================
// 三消挖矿调参（矿洞重做）——所有三消相关数值集中在此，禁止散落硬编码
// ------------------------------------------------------------
// 棋盘 8×6；每层 5 种元素（本层矿/本层宝石/下层矿/下层宝石/土），权重稀有化 + 时间权重。
// 传统三消：点选一格 → 点/拖到相邻格交换；交换后任一格形成横/纵连续 ≥3 连才成立，
//           否则换回。成立后消除 → 重力下落补位 → 连锁，直到盘面稳定。
// 盘面恒定满足「无现成 ≥3 连 + 至少一步有效交换」，不满足时自动重洗(防死局)。
// ============================================================
const MINE_MATCH_TUNING = {
  GRID: { cols: 8, rows: 6 },                                    // 棋盘尺寸(全部层统一)
  // 基础稀有化权重(土为干扰项)；越深层元素越稀有：ownMetal>ownGem>deepMetal>deepGem
  WEIGHTS: { ownMetal: 5, ownGem: 3, deepMetal: 2, deepGem: 1, dirt: 4 },
  // 时间权重：停留越久土越少、下层越多；tNorm=min(timeSpent/T_FULL,1)
  TIME_WEIGHT: { T_FULL: 600, DIRT_DECAY: 0.5, DEEP_GROW: 0.5 },
  // 连消递增：一次消除 n(≥MIN_CELLS) 格时，产出按"折算格数"计 = n + (n-MIN)(n-MIN+1)/2
  // 即第 k 个"多余格"额外加 k 点：消3=3、消4=5、消5=8、消6=12、消7=17…
  // 结算倍率 = 折算格数 / n：n=3→1.0 / 4→1.25 / 5→1.6 / 6→2.0 / 7→2.43(交叉组按总格数计)
  COMBO: { MIN_CELLS: 3, STEP: 1 },
  ROW_DEPTH: { STEP: 0.15 },                                     // rowBonus[r] = 1 + STEP × r
  CASCADE: { MULT: 0.2, MAX: 5 },                                // 连锁倍率 ×(1+MULT×chain)，最多 MAX 段
  MINER_FAIL_RATE: 0.2,                                          // 矿工自动化单次动作失败(演一次不成组的交换 + 气泡，不结算)概率
  // 矿工失手时冒出的气泡文案(在"换错的位置"弹出，让失误变得好笑而不是恼火)
  MINER_FAIL_BUBBLES: ['矿工走神了…', '矿工好像迷路了…', '矿工正在探索一条死胡同', '矿工敲到了空岩层…'],
  GENERATE: { MAX_RETRY: 10, SWAP_TRIES: 20, FALLBACK_BOARDS: 3, REGROUP_TRIES: 3 }, // 防死局：重生成上限/交换修补对数/兜底模板数/重洗尝试轮数
  // 最深层(layer7)无"下层矿种"：deep 槽位取 MINERALS[14]/[15] 的同名变体。
  // 产出按层拉平 → 倍率固定 1(这里只是换个"星核"名头，不再额外加量)。
  DEEP_FALLBACK: { METAL_MULT: 1, GEM_MULT: 1, NAME_METAL: '星核秘矿', NAME_GEM: '星核神石' },
};

// ---------- 探索系统（狸花哥哥外派找回物资）----------
// 狸花哥哥(type=3)解锁；随机探索 MIN~MAX 秒后回归
// 奖励 = 当前产出 × 折算秒数 × (1+log10(1+狸花数))：与数量/时长双正相关，
// 数量系数为对数级(千只仅约4倍)，避免后期成千上万只狸花数值爆炸
// 拥有宇航喵(type=4)后，每次探索有 MINERAL_CHANCE 概率额外带回喵星矿物值
const EXPLORE_CONFIG = {
  UNLOCK_TYPE: 3,          // 狸花哥哥解锁探索
  ASTRO_TYPE: 4,           // 宇航喵解锁喵星矿物掉落
  MIN_DURATION: 600,       // 最短10分钟(秒)
  MAX_DURATION: 14400,     // 最长4小时(秒)
  // P0 调速：不再按固定每分钟给草，改成按"回归时的当前产出"折算。
  // 这里存的是未计狸花系数的基础秒数：短途 30 秒、长途 40 秒。
  // 中期狸花系数约 3 倍，实际回归约等于 90~120 秒当前产出；长途绝对收益更高，
  // 但不会按行程长度线性放大，避免探索反超猫线。
  REWARD_SECONDS_MIN: 30,
  REWARD_SECONDS_MAX: 40,
  MINERAL_PER_MIN: 2,      // 每分钟基础矿物值
  MINERAL_CHANCE: 0.5,     // 附带矿物概率
};

// ---------- 园艺花园（虎纹弟弟解锁）----------
// 全屏花园场景 + 4×4 等距田畦(共16格)，每个土壤区块的几何中心即"栽种点"。
// 16 个品种 = 4 家族 × 4 稀有度；每品种 4 张生长阶段图 garden/plant_<key>_0..3
// (素材已剔除土壤/木箱层，只保留可栽种在土壤里的苗木)。
// 播种消耗对应品种的种子 → 按稀有度生长 GROW_SECONDS_BY_RANK[rank-1] 秒后成熟可收获。
// 收获：固定产出「同名作物」(薄荷草→薄荷草、幽蓝菇→幽蓝菇)，入合成材料库 + 猫草分
//       + 概率返还同品种种子；轮作(本格换家族)与满足阵型时产量 +1；
//       若田畦当前"阵型"满足 FORMATIONS 条件，额外概率掉落同家族 rank+1 的
//       高级种子 —— 高级种子稀有度越高越难靠其他途径获得，规模化播种的
//       阵型变异是获取高级种子的主要途径。
const GARDEN_CONFIG = {
  UNLOCK_TYPE: 1,            // 虎纹弟弟解锁花园
  PLOT_UNLOCK_DAYS: [0, 1, 3, 7, 14, 21, 30, 45, 60, 90, 120, 150, 200, 260, 330, 365],
  PLOT_COUNT: 16,
  // 铃铛币提前开田：下标=第几格(0 号格一开始就送)，价格随格数递增。
  // 只能提前、不能跳过；最多领先自然解锁 2 格(见 PLOT_COIN_LEAD_MAX)，后期再有钱也只能等。
  PLOT_COIN_PRICE: [0, 20, 30, 70, 150, 260, 400, 600, 850, 1150, 1500, 1900, 2400, 3000, 3700, 4500],
  PLOT_COIN_LEAD_MAX: 2,
  GROW_SECONDS: 300,         // 默认成熟时间(Lv1；未知品种兜底)
  // 成熟时间按稀有度递增(秒)：Lv1 5分 / Lv2 30分 / Lv3 3小时 / Lv4 12小时
  GROW_SECONDS_BY_RANK: [300, 1800, 10800, 43200],
  SEED_DROP_CHANCE: 0.03,    // 每次点击猫薄荷附带种子的概率(家族按 RARITY_WEIGHT 抽)
  HARVEST_SEED_CHANCE: 0.5,  // 收获返还同品种种子的概率
  // P0 调速：收获改成跟当前产出结算，不再固定 600。
  // 20 秒是按"整座花园一轮全收"给的预算，单格再按 16 格摊薄，避免 4 格时占掉 27% 产出。
  // HARVEST_SCORE 保留为下限：刚解锁花园、产出还很低时不会比老版本更差。
  HARVEST_SCORE: 600,        // 收获猫草下限(等效旧固定值)
  HARVEST_CPS_SECONDS: 20,   // 整座花园一轮全收≈20秒当前产出
  // 花园离线累计：一格成熟后，人不回来它也会按成熟周期继续"长下一轮"，
  // 回来一次收掉多轮(上限 4 轮，Lv1 约 20 分钟)，避免长时间离线无限积压。
  IDLE_HARVEST_MAX_ROUNDS: 4,
  RANK_MULT: [1, 2.5, 6, 13],// Lv1..Lv4 的收获倍率(稀有度越高收益越高)
  // 每品种固定产出「同名作物」(薄荷草→薄荷草、幽蓝菇→幽蓝菇)，作物 id 即品种 key。
  // 额外产量：轮作(本格上一茬是别的家族)+1；田畦满足阵型时+1。
  ROTATION_BONUS: 1,
  FORMATION_YIELD_BONUS: 1,
  RARITY_WEIGHT: [100, 40, 20, 10], // 种子掉落的家族稀有度权重(与 Lv1..Lv4 稀有度对应)
  MUTATION_CHANCE: 0.06,     // 变异基础概率(叠加外观/研发的 mutationRate 加成，见 GardenSystem.mutationChance)
  SEED_CONVERT_COST: 4,      // 种子转化：任意 4 颗种子 → 1 颗指定家族 Lv1 种子
  // 4 家族(每族 4 个品种，species 顺序即 rank1..rank4)；weight 为该族种子掉落权重
  FAMILIES: [
    { id: 'mint',  name: '薄荷·猫草系', weight: 100, species: ['mint', 'mint_silver', 'mint_moon', 'mint_star'] },
    { id: 'grain', name: '虎纹·谷物系', weight: 40,  species: ['wheat_tiger', 'rice_gold', 'wheat_glow', 'wheat_rainbow'] },
    { id: 'bloom', name: '布偶·花卉系', weight: 20,  species: ['fluff', 'fluff_pink', 'rose_dark', 'fluff_rainbow'] },
    { id: 'night', name: '黑猫·夜灵系', weight: 10,  species: ['grass_night', 'mush_blue', 'mush_star', 'ganoderma'] },
  ],
  // 16 品种(播种/图鉴/合成材料共用；img 指向成熟期苗木，供图鉴与材料图标使用)
  SPECIES: [
    { key: 'mint',          name: '薄荷草',   family: 'mint',  rank: 1, img: 'garden/plant_mint_3' },
    { key: 'mint_silver',   name: '薄荷银',   family: 'mint',  rank: 2, img: 'garden/plant_mint_silver_3' },
    { key: 'mint_moon',     name: '薄荷月光', family: 'mint',  rank: 3, img: 'garden/plant_mint_moon_3' },
    { key: 'mint_star',     name: '薄荷星辰', family: 'mint',  rank: 4, img: 'garden/plant_mint_star_3' },
    { key: 'wheat_tiger',   name: '虎纹麦',   family: 'grain', rank: 1, img: 'garden/plant_wheat_tiger_3' },
    { key: 'rice_gold',     name: '金纹稻',   family: 'grain', rank: 2, img: 'garden/plant_rice_gold_3' },
    { key: 'wheat_glow',    name: '辉光麦',   family: 'grain', rank: 3, img: 'garden/plant_wheat_glow_3' },
    { key: 'wheat_rainbow', name: '彩虹麦',   family: 'grain', rank: 4, img: 'garden/plant_wheat_rainbow_3' },
    { key: 'fluff',         name: '绒绒花',   family: 'bloom', rank: 1, img: 'garden/plant_fluff_3' },
    { key: 'fluff_pink',    name: '粉云绒绒', family: 'bloom', rank: 2, img: 'garden/plant_fluff_pink_3' },
    { key: 'rose_dark',     name: '乌云玫瑰', family: 'bloom', rank: 3, img: 'garden/plant_rose_dark_3' },
    { key: 'fluff_rainbow', name: '幻彩绒绒', family: 'bloom', rank: 4, img: 'garden/plant_fluff_rainbow_3' },
    { key: 'grass_night',   name: '夜光草',   family: 'night', rank: 1, img: 'garden/plant_grass_night_3' },
    { key: 'mush_blue',     name: '幽蓝菇',   family: 'night', rank: 2, img: 'garden/plant_mush_blue_3' },
    { key: 'mush_star',     name: '星辰伞',   family: 'night', rank: 3, img: 'garden/plant_mush_star_3' },
    { key: 'ganoderma',     name: '月华灵芝', family: 'night', rank: 4, img: 'garden/plant_ganoderma_3' },
  ],
  // 阵型：田畦下标 index = row*4+col；同一 group 内全部种满且同族 → 满足变异条件。
  // 收获时命中任一满足的阵型 → 按 chance 掉落该族 rank+1 的高级种子(基础低稀有框架，可扩展)
  FORMATIONS: [
    { id: 'row4',   name: '横排·同族四连', chance: 0.30, groups: [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11], [12, 13, 14, 15]] },
    { id: 'col4',   name: '竖排·同族四连', chance: 0.30, groups: [[0, 4, 8, 12], [1, 5, 9, 13], [2, 6, 10, 14], [3, 7, 11, 15]] },
    { id: 'diag4',  name: '斜线·同族四连', chance: 0.45, groups: [[0, 5, 10, 15], [3, 6, 9, 12]] },
    { id: 'block4', name: '田字·同族四连', chance: 0.35, groups: [[0, 1, 4, 5], [1, 2, 5, 6], [2, 3, 6, 7], [4, 5, 8, 9], [5, 6, 9, 10], [6, 7, 10, 11], [8, 9, 12, 13], [9, 10, 13, 14], [10, 11, 14, 15]] },
  ],
};

// ---------- 游戏参数 ----------
const CLICK_REWARD = 1;   // 点击主猫每次获得的猫草(与猫爪等价：1只猫爪=1次自动点击/秒)
const TICK_INTERVAL = 0.1;  // 自动产分结算间隔(秒)。每过此时间，按 当前总产出/秒 × 间隔 加分(浮点累加，低产出也能累积，不会因舍入丢失)。

// ============================================================
// ★★★ 主场景 UI 布局（设计坐标，左上角为原点，单位 px）★★★
// ------------------------------------------------------------
// 坐标系：x 向右增，y 向下增；横向 0~720，纵向 0~1280。
// 所有元素的位置/尺寸在此调整。
// ============================================================
const LAYOUT = {
  // 左上角分数标签(无图标，纯文字)
  scoreLabel: { x: 10, y: 10, iconSize: 0, fontSize: 48, gap: 12 },
  // 提示栏（原「当前目标横幅」扩充）：上行目标名、中行进度/还差多少、下行滚动叙事话语
  // 纵向落在「猫草数值(y10..58)」与「猫咪列表(y130 起)」之间的空档，横向延展到缩小后的右侧按钮左缘
  goalBar: { x: 322, y: 46, w: 270, h: 96, fontSize: 18, subFontSize: 15,
    // 叙事话语滚动条：在提示栏内部(坐标相对提示栏左上角)
    ticker: { x: 8, y: 58, w: 254, h: 28, fontSize: 13, speed: 32, hold: 1.4, staticHold: 5 } },
  // 限时加成条：贴在提示栏下方(两栏之间的空档)，最多叠 3 行小胶囊
  buffBar: { x: 330, y: 148, w: 250, rowH: 20, gap: 2, fontSize: 14 },

  // 购买数量切换条(1 / 10 / 100)：位于猫咪列表上方
  // 批量购买时按"逐只累加成本"扣费；猫草不够选中的数量时，自动买"买得起的最多只数"
  buyQty: { x: 20, y: 68, w: 300, h: 52, gap: 8, fontSize: 26, options: [1, 10, 100] },

  // ★ 猫咪购买按钮：9只猫(圆形头像+两行文字)，尺寸与间距在此调整 ★
  // 宽 300、高 68；step=78(9只：130+8×78+68=822，为列表上方的购买数量条让位)
  btn: {
    x: 20,            // 按钮区域左边距(距屏幕左侧)
    startY: 130,      // 第一个按钮顶部 y 坐标(购买数量条下方)
    step: 78,         // 相邻按钮垂直间距
    w: 300, h: 68,    // 单个按钮宽 × 高(略减高度)
    // 按钮"内部"子元素(坐标相对按钮左上角)：
    icon:  { x: 8,  y: 8,  w: 52,  h: 52 },                // 左侧：猫咪图标(保持比例居中)
    line1: { x: 68, y: 6,  w: 224, h: 30, fontSize: 22 }, // 顶行：×数量  产出/秒(金黄)
    line2: { x: 68, y: 34, w: 224, h: 28, fontSize: 22 }, // 底行：下个 成本(白)
  },

  // 主猫(点击目标)：底部居中(底边固定 y=1240，放大时同步上移 y，保证脚底踩地位置不变)
  mainCat: { x: 305, y: 1130, w: 110, h: 110 },

  // 右下火箭按钮：点击跳转太空场景。太空场景的返回火箭也复用此位置。
  rocket: { x: 600, y: 1140, w: 100, h: 100 },

  // 点击飘字 "+N"：从主猫上方上浮并淡出
  popup: { x: 285, y: 1060, w: 150, h: 40, fontSize: 28, floatHeight: 80, duration: 0.8 },

  // 主猫弹跳动画：点击瞬间放大到 scale，在 duration(秒)内回到 1.0
  mainCatBounce: { scale: 1.15, duration: 0.1 },

  // 分数显示平滑速度：数值跳变的插值速度(越大越快趋近真实值)
  scoreSmoothSpeed: 8,

  // 测试用重置按钮(主猫左侧)：点击后整个游戏归零重新开始
  resetBtn: { x: 210, y: 1160, w: 80, h: 80, fontSize: 24, text: '重置' },

  // 临时开发者模式按钮(重置按钮左侧)：开启后解锁全部功能并可自由合成外观，供测试使用
  devBtn: { x: 100, y: 1160, w: 80, h: 80, fontSize: 24, text: '调试', activeText: 'GOD' },

  // 转生测试按钮(截图按钮右侧，调试版专属)：打开转生测试面板(补资源/送引路猫/普通转生/魔法转生)
  testBtn: { x: 510, y: 1160, w: 80, h: 80, fontSize: 24, text: '转生' },

  // 截图按钮(主猫右侧)：点击后截取庭院画面(含外观挂饰/玩具)
  screenshotBtn: { x: 430, y: 1160, w: 80, h: 80, fontSize: 28 },

  // 火箭未解锁时点击火箭的居中提示(宇航猫数量=0 时火箭锁定)
  tip: { y: 540, fontSize: 32, duration: 2.0 },

  // 教程对话框：围绕主猫显示，引导新手(重置后会重新出现)
  // 对话框位于主猫正上方(主猫中心 x=360，对话框中心也=360)，底部箭头指向主猫
  // minDuration: 每条教程至少显示该秒数后才允许点击进入下一条
  tutorial: { x: 110, y: 920, w: 500, h: 140, fontSize: 28, hintSize: 18, minDuration: 1.0, arrowH: 18, pulseScale: 0.08, pulsePeriod: 1.2, tapCount: 10 },

  // 猫咪列表卷轴把手：点击可收起/展开左侧猫咪购买按钮列(收起后露出庭院)
  // y 由代码动态计算：展开时位于最后一个按钮下方，收起时吸附到列表顶部
  catListToggle: { x: 20, w: 300, h: 44, fontSize: 22 },
};

// ---------- 庭院可左右滑动的世界 ----------
// 庭院底图改为横版大图(2 倍屏宽)：在任意空白处左右拖动即可查看场景右侧。
// 按钮/列表/入口等可点击控件优先消费点击，其余区域全部可拖动(见 MainScene.handleTouch 末尾)。
const HOME_PAN = {
  WORLD_W: 1440,                 // 世界宽 = 2×屏宽(720×2)；相机上限 = WORLD_W - 720 = 720
  DRAG_SCALE: 1,                 // 手指水平位移 → 相机位移比例
};

// ---------- 庭院围栏：改为整图内建 ----------
// 底图 scenes/courtyard_wide 已换成 AI 生成的「围栏围合庭院」整图(2560×1440)：
//   后排围栏、前段双开木门、栅栏内草坪、石板小径全部画在底图里，代码不再逐块摆放围栏。
//   代码只保留「围栏挂点」：在底图围栏的格栅位置画铜挂钩并允许挂外观
//   (挂点见 LAYOUT_COSMETIC_SLOTS.wall，绘制见 homeView 的 _drawFenceHooks)。
// 坐标口径：世界层（底图按高铺满 → 世界高 1280），相机 camX ∈ [0,720]。
const FENCE_HOOK = { color: '#B98A4B', rim: 'rgba(86,58,26,0.55)', rRatio: 0.42 };

// ---------- 太空场景布局 ----------
// 太空场景的火箭直接复用主场景 LAYOUT.rocket 的位置(右下角)，点击返回主场景。
// 因此此处不再单独配置火箭位置；如需改火箭位置，改上面的 LAYOUT.rocket 即可。
// 已移除左上"返回"按钮（用户要求仅通过右下火箭返回）。
const LAYOUT_OUTER = {
  title: { y: 48, fontSize: 42, text: '喵星' },    // 顶部居中标题(在纯星空区)

  // 背景图 meowstar.png 里薄荷爪印星球的实测椭圆(设计坐标)：
  // 原图 1440×2560 等比映射到 720×1280 后，中心 (365,685)、半宽约 240、半高约 195
  meowStar: { cx: 365, cy: 685, radius: 240 },

  // 右上角"暹罗矿洞"：背景里已画好暹罗猫头星球，这里叠一枚同位置的图标按钮
  // (ui/entry_mine 就是从这张背景上裁下来的同一块，1:1 贴回原位无缝)，
  // 外加薄荷光环、上方文字标签与点击弹跳特效。unlock.type=5 需拥有暹罗王子。
  mineBtn: {
    cx: 560, cy: 455, r: 80,            // 命中圆(略大于视觉，好点)
    iconW: 160, iconH: 180,             // ui/entry_mine 素材 320×360 / 2
    ringR: 74,                          // 薄荷光环半径
    label: '暹罗矿洞', labelY: 352, fontSize: 22,
    unlock: { type: 5, tip: '暹罗矿洞还未苏醒，拥有暹罗王子后自动解锁' },
  },

  // 底部并排两枚入口卡片(奶油底+水彩图标+文字)，避开右下返回火箭(x600~700,y1140~1240)
  // unlock.type: 解锁所需猫咪 type；未解锁时点击显示 tip 文案
  entries: [
    {
      id: 'trade', label: '喵喵交易中心', icon: 'ui/entry_trade',
      x: 190, y: 940, w: 150, h: 168, iconSize: 108, fontSize: 21,
      unlock: { type: 6, tip: '交易中心还未开张，拥有老板猫后自动解锁' },
    },
    {
      id: 'paradise', label: '喵星球乐园', icon: 'ui/entry_park',
      x: 380, y: 940, w: 150, h: 168, iconSize: 108, fontSize: 21,
      unlock: { type: 8, tip: '要加入庄园，需要获得猫咪魔法师，让他将你变成猫咪' },
    },
  ],

  // 点击锁定入口/不可用按钮时的居中提示气泡(落在中央星球与底部卡片之间的空档)
  tip: { y: 620, fontSize: 24, duration: 2.0 },

  // 喵星弹窗：使用 panel_popup.png（2192×1616 ≈ 1.356:1，奶油底+薄荷粉边+底部两个粉色槽）
  // 两个槽的相对中心由像素实测：左(0.276,0.880)、右(0.671,0.880)，点击任一槽关闭
  popup: {
    card: { x: 110, y: 455, w: 500, h: 369 },
    title: { y: 510, fontSize: 34 },
    subtitle: { y: 562, fontSize: 22 },
    featureList: { y: 614, fontSize: 18, lineGap: 34 },
    // 右上角可见的关闭圆钮(占位弹窗必须有明确退出途径)；点卡片外任意处同样关闭
    closeBtn: { x: 552, y: 470, w: 48, h: 48, fontSize: 24 },
    slots: [
      { x: 186, y: 752, w: 124, h: 54, label: '知道啦' },
      { x: 384, y: 752, w: 124, h: 54, icon: 'close' },
    ],
  },
};

// ---------- 喵星球乐园（小游戏合集）布局 ----------
// 面板为整屏奶油底卷轴；2×2 摊位卡片（4 号位留给魔法学院专属玩法，默认锁定）。
const LAYOUT_PARK = {
  dim: 'rgba(8,4,22,0.78)',                 // 背后瞄星场景压暗
  sheet: { x: 20, y: 86, w: 680, h: 1108 }, // 奶油主面板
  title: { y: 136, fontSize: 34 },          // "🎡 喵星球乐园"
  subtitle: { y: 180, fontSize: 16 },       // "一周目 · 最后的游园会"
  status: { y: 214, fontSize: 15 },         // 今日免费次数 / 猫草余额
  closeBtn: { x: 632, y: 100, w: 46, h: 46, fontSize: 22 },
  cards: [
    { x: 48, y: 250, w: 304, h: 312 },
    { x: 368, y: 250, w: 304, h: 312 },
    { x: 48, y: 582, w: 304, h: 312 },
    { x: 368, y: 582, w: 304, h: 312 },
  ],
  card: {
    icon: { size: 108, dy: 88 },            // 图标中心距卡片顶 88
    nameDy: 154, nameSize: 23,
    descDy: 184, descSize: 13, descGap: 18, // 两行说明
    costDy: 228, costSize: 15,
    bestDy: 252, bestSize: 13,
    btn: { w: 150, h: 38, dy: 258, fontSize: 17 }, // 底边距卡片顶 258
  },
  footer: { y: 902, fontSize: 14 },
  // 加次条：卡片区下方独立一条，左看广告免费 +1 次 / 右花铃铛币 +1 次(任一游戏通用)
  extraBar: { x: 96, y: 918, w: 528, h: 52, fontSize: 17 },
  // 游戏内通用框架
  game: {
    title: { y: 104, fontSize: 30 },
    timer: { x: 190, y: 162, fontSize: 19 },
    score: { x: 530, y: 162, fontSize: 19 },
    exitBtn: { x: 604, y: 96, w: 56, h: 56, fontSize: 26 },
  },
  // 洞洞猫：3×3 洞口
  whack: { x: 60, y: 300, cols: 3, rows: 3, cw: 200, ch: 190, gap: 4, holeRx: 86, holeRy: 46, catSize: 116 },
  // 记忆翻牌：4×3 牌阵
  memory: { x: 45, y: 290, cols: 4, rows: 3, cw: 150, ch: 150, gap: 12 },
  // 星屑接接乐：从 y0 掉到 y1，篮子在 bottomY
  catch: { y0: 280, y1: 1064, bottomY: 1004, basketW: 132, basketH: 84, itemSize: 56 },
  // 结算卡
  result: {
    card: { x: 90, y: 300, w: 540, h: 560 },
    titleDy: 56, scoreDy: 112, bestDy: 150,
    lineStartDy: 208, lineGap: 40, lineSize: 19,
    btnRetry: { dx: 36, dy: 440, w: 204, h: 64 },
    btnBack: { dx: 300, dy: 440, w: 204, h: 64 },
  },
};

// ---------- 矿产界面布局（三消挖矿：8×6 棋盘 + 猫矿工）----------
// 浅色像素皮肤：素材见 assets/images/mineui/*（由 .dev/tools/_import_mineui.py 归一化，按下面坐标 1:1 绘制）
const LAYOUT_MINERAL = {
  // 顶部栏：panel_header 像素木牌(全宽) + 左矿工徽章 + 中标题/矿物值 + 右关闭圆钮
  header: { y: 0, h: 96 },
  headerTitle: { x: 320, y: 36, fontSize: 26 },               // "第N层 · 矿洞名"
  headerValue: { x: 320, y: 68, fontSize: 19 },               // "矿物值: N"
  headerBadge: { x: 14, y: 20, w: 56, h: 56 },                // badge_miner 猫头徽章
  headerMiners: { x: 78, y: 48, fontSize: 17 },               // 徽章右侧 "×N/上限"
  // 关闭圆钮：88×88(≥最小可点尺寸)、离右/上边缘 ≥24px(不贴进右上角，避开系统退出区)
  closeBtn: { x: 604, y: 8, w: 88, h: 88, fontSize: 48 },

  // 层信息胶囊条(棋盘上方)：胶囊_info + 层停留时间进度条(timeSpent/T_FULL，时间权重可见化)
  layerInfo: { x: 30, y: 104, w: 660, h: 46, fontSize: 16 },
  stayBar: { x: 56, y: 133, w: 496, h: 9 },                   // 停留时间进度条(右端让位给「矿层」拉手)

  // 矿层上拉条：胶囊右端的「矿层」拉手 → 上拉/点按从底部弹出矿层列表，玩家自行选挖哪层。
  // 行区域由 listX/listW/rowH/rowGap/firstRowY 推导(8 层：第N层名 + 当前/可切换/未解锁)。
  layerBar: {
    tab: { x: 560, y: 102, w: 128, h: 50, fontSize: 16 },
    sheet: { x: 24, y: 736, w: 672, h: 520 },
    handle: { x: 288, y: 746, w: 144, h: 8 },                 // 顶部抓握条(下拉收起)
    title: { x: 360, y: 800, fontSize: 24 },
    closeBtn: { x: 636, y: 776, w: 44, h: 44, fontSize: 22 },
    listX: 40, listW: 640, firstRowY: 826, rowH: 44, rowGap: 4, fontSize: 17,
  },

  // 棋盘区：8列×6行，每格 80×80(正方形)，间距 0(无缝拼接，总宽 640，水平居中 x=40)
  grid: { x: 40, y: 152, cols: 8, rows: 6, cellW: 80, cellH: 80, gap: 0 },

  // 镐力卡(棋盘下方)：card_pick(左侧自带镐图标+分隔线) + 卡内右侧升级按钮
  pickBar: { x: 30, y: 648, w: 660, h: 88, fontSize: 19 },
  pickTextX: 110,                                             // 卡内文字起始 x(躲开左侧图标+分隔线)
  pickBtn: { x: 484, y: 660, w: 190, h: 64, fontSize: 15 },   // btn_pick_upgrade

  // 矿工场景：scene_miner 岩洞背景 + miner_siam 立绘(占位) + 未雇人时的气泡提示
  scene: { x: 125, y: 744, w: 469, h: 330 },
  minerSprite: { x: 143, y: 884, w: 165, h: 170 },
  bubble: { x: 250, y: 756, w: 280, h: 160, fontSize: 17 },
  // 矿洞加速双选：立在矿工场景右侧空白处(两块竖向小卡，每块是「免费/花币」两条路径)
  coinShop: {
    x: 596, w: 108,
    hire: { y: 776, h: 136, titleFS: 15, btnH: 38, btnFont: 15 },
    dig:  { y: 920, h: 136, titleFS: 15, btnH: 38, btnFont: 15 },
  },

  // 矿物信息小面板(矿工场景下方)：下钻需求 / 雇佣花费 / 兑换率与冷却 / 下次挖矿倒计时
  // 两行内容：row1Y=下一层目标+两种矿物库存/需求；row2Y=雇佣·兑换·倒计时
  mineralInfo: {
    x: 30, y: 1076, w: 660, h: 78, fontSize: 17,
    row1Y: 1100, row2Y: 1130,
    gemChipX: 250, metalChipX: 440,   // 第一行两枚矿物缩略图的起始 x
    exchangeX: 236, digX: 470,        // 第二行「兑换」「下次挖矿」的起始 x
  },

  // 底部四按钮：下钻(btn_drill 蓝) / 雇佣(btn_hire 薄荷) / 兑换(btn_exchange 黄) / 离心提炼
  // 按钮只留单行主标签(字号大)；矿物需求/花费/倍率全部挪到上方 mineralInfo
  descendBtn:  { x: 24,  y: 1162, w: 162, h: 88, fontSize: 22 },
  hireBtn:     { x: 202, y: 1162, w: 162, h: 88, fontSize: 22 },
  exchangeBtn: { x: 380, y: 1162, w: 162, h: 88, fontSize: 22 },
  refineBtn:   { x: 558, y: 1162, w: 162, h: 88, fontSize: 21 },
};

// ---------- 兑换二级面板(按矿种兑换本层两种原矿) ----------
const LAYOUT_EXCHANGE = {
  sheet: { x: 48, y: 300, w: 672, h: 560 },
  title: { x: 384, y: 352, fontSize: 26 },
  closeBtn: { x: 620, y: 320, w: 72, h: 72, fontSize: 34 },
  rowY: [430, 560],
  row: { x: 72, w: 624, h: 108 },
  btn: { w: 176, h: 72 },
  allBtn: { x: 72, y: 692, w: 624, h: 76, fontSize: 22 },
  hint: { x: 384, y: 800, fontSize: 15 },
};

// ---------- 离心提炼面板(矿洞内 ⚗️ 入口) ----------
const LAYOUT_REFINE = {
  sheet: { x: 20, y: 110, w: 728, h: 1140 },
  title: { x: 384, y: 158, fontSize: 26 },
  closeBtn: { x: 660, y: 126, w: 68, h: 68, fontSize: 32 },
  flavor: { x: 384, y: 206, fontSize: 15 },
  jobBar: { x: 40, y: 232, w: 688, h: 86, fontSize: 16 },
  cancelBtn: { x: 520, y: 246, w: 190, h: 58, fontSize: 19 },
  grid: { x: 40, y: 340, cols: 4, rows: 4, cellW: 166, cellH: 106, gapX: 8, gapY: 8 },
  detail: { x: 40, y: 810, w: 688, h: 290 },
  portionY: 986,
  portionBtns: [
    { x: 40, w: 154, h: 62 },
    { x: 210, w: 154, h: 62 },
    { x: 380, w: 154, h: 62 },
    { x: 550, w: 178, h: 62 },
  ],
  startBtn: { x: 40, y: 1080, w: 688, h: 84, fontSize: 24 },
  hint: { x: 384, y: 1188, fontSize: 14 },
};

// ============================================================
// ★★★ 喵喵交易中心（老板猫 type=6 解锁后，从喵星球点击入口展开）★★★
// ------------------------------------------------------------
// 交易市场不再发行任何中间货币（取消「喵金币」）：
//   · 所有资源以猫草为锚点，按「获得 1 个单位大约要花多少秒」互相折算（时间货币）
//   · 市场随机挂出「付出一份资源 ↔ 换回另一份资源」的订单，换回方价值略高
//   · 偶尔刷出外观订单：价格 = 外观时间成本 × 溢价（省下制作时间，但要付高价）
//   · 免费刷新：每 1 小时恢复 1 次，最多存 5 次；每张订单还能看 1 次广告单独刷新
//   · 成交后该槽位立刻补一张新订单，不消耗刷新次数
// 实现见 src/TradeSystem.js；订单生成/折算参数在这里调整。
// ============================================================
const TRADE_CONFIG = {
  SLOTS: 4,                       // 市场同时挂出的订单数
  FREE_REFRESH_SECONDS: 3600,     // 免费刷新：每 1 小时恢复 1 次
  FREE_MAX_CHARGES: 5,            // 免费刷新最多存 5 次
  AD_PLACEMENT: 'trade_refresh',  // 看广告刷新订单的点位(每日 10 次，见 AD_CONFIG.PLACEMENTS)
  COSMETIC_CHANCE: 0.18,          // 一次刷新中出现外观订单的概率
  COSMETIC_RARITIES: ['common', 'rare', 'epic'], // 传说外观不进入订单
  // 各品质外观的「时间成本」(秒)：自己折腾出来大致要花的时间
  COSMETIC_TIME_SEC: { common: 900, rare: 3600, epic: 14400 },
  // 外观订单溢价：省了制作时间，所以价格高于材料本身的时间价值
  COSMETIC_PREMIUM: { common: [1.10, 1.35], rare: [1.20, 1.50], epic: [1.30, 1.65] },
  // 普通订单的支付时间价值区间(秒)，获得方再上浮 4%~10%
  PAY_SECONDS: [120, 2400],
  PLAYER_BONUS: [0.04, 0.10],
  // 各类资源「1 个单位」折算成多少秒
  UNIT_SECONDS: {
    ore: 1.2,                                   // 1 原矿 ≈ 1.2 秒
    refined: 90,                                // 1 精炼矿材 ≈ 提炼一份的时间
    seed: 45,                                   // 1 种子 ≈ 45 秒
    cropByRank: [120, 600, 3600, 14400],         // 作物按稀有度(一次可收多份，已折算)
    essenceMult: 3,                             // 1 品种精华 = 3 个同品种作物
  },
};

// ---------- 交易中心 overlay 布局（点击入口后全屏展开）----------
const LAYOUT_TRADE = {
  header: { y: 0, h: 110 },
  headerTitle: { x: 360, y: 32, fontSize: 30 },
  headerScore: { x: 360, y: 72, fontSize: 22 },   // "猫草: N"
  closeBtn: { x: 600, y: 16, w: 92, h: 92, fontSize: 46 },

  // 刷新条：左侧剩次/恢复倒计时，右侧免费刷新按钮
  refreshBar: { x: 40, y: 126, w: 640, h: 76 },
  refreshText: { x: 60, y: 164, fontSize: 19 },
  refreshBtn: { x: 474, y: 138, w: 188, h: 52, fontSize: 20 },

  // 订单卡：4 张竖排(坐标相对卡片左上角)
  card: { x: 40, w: 640, h: 236, gap: 12, y0: 216 },
  cardTitle: { x: 22, y: 28, fontSize: 17 },
  iconSize: 52,
  payX: 24, gainX: 300,
  nameFS: 19, amountFS: 20,
  exchangeBtn: { x: 500, y: 84, w: 120, h: 58, fontSize: 21 },
  // 单张订单的刷新：左侧看广告免费，右侧花铃铛币，两个独立可点
  adBtn: { x: 340, y: 154, w: 140, h: 40, fontSize: 16 },
  coinBtn: { x: 490, y: 154, w: 140, h: 40, fontSize: 16 },
  hintY: 196, hintFS: 15,
};

// ============================================================
// ★★★ 成就系统（预占位 — 后续填充逻辑）★★★
// ------------------------------------------------------------
// type: 成就ID；target: 目标值；reward: 奖励猫草；desc: 描述
// unlocked: true=已解锁；current: 当前进度(运行时由 AchievementSystem 维护)
// 实现见 src/AchievementSystem.js (stub)
// ============================================================
const ACHIEVEMENTS = [
  { type: 'first_click',   icon: '👆', desc: '第一次点击薄荷猫', target: 1,    reward: 100,    stat: 'totalClicks' },
  { type: 'click_100',     icon: '🖱', desc: '累计点击100次',   target: 100,   reward: 2000,   stat: 'totalClicks' },
  { type: 'click_1000',    icon: '🚀', desc: '累计点击1000次',  target: 1000,  reward: 10000,  stat: 'totalClicks' },
  { type: 'first_cat',     icon: '🐾', desc: '解锁第一只猫咪',  target: 1,     reward: 300,    stat: 'uniqueCats' },
  { type: 'all_cats',      icon: '🐈', desc: '解锁全部9种猫咪', target: 9,     reward: 10000,  stat: 'uniqueCats' },
  { type: 'first_descend', icon: '⛏', desc: '首次下钻到中层矿洞', target: 1, reward: 500, stat: 'maxLayer' },
  { type: 'deep_descend',  icon: '💎', desc: '下钻到深层矿洞',   target: 2, reward: 5000, stat: 'maxLayer' },
  { type: 'score_10k',     icon: '💯', desc: '猫草突破1万',     target: 10000, reward: 1000,   stat: 'totalScore' },
];

// ============================================================
// ★★★ 每日签到（预占位 — 后续填充逻辑）★★★
// ------------------------------------------------------------
// 连续签到奖励：day=第几天；bonusDay=特殊奖励(第7天大礼包)
// 签到只发铃铛币(数量见 AD_COIN_CONFIG.SIGNIN_BASE/SIGNIN_BONUS)，不再发猫草
// 实现见 src/DailyRewardSystem.js (stub)
// ============================================================
const DAILY_REWARDS = [
  { day: 1, desc: '签到第1天',   bonusDay: false },
  { day: 2, desc: '签到第2天',   bonusDay: false },
  { day: 3, desc: '签到第3天',   bonusDay: false },
  { day: 4, desc: '签到第4天',   bonusDay: false },
  { day: 5, desc: '签到第5天',   bonusDay: false },
  { day: 6, desc: '签到第6天',   bonusDay: false },
  { day: 7, desc: '签到第7天(双倍)', bonusDay: true },
];

// ============================================================
// ★★★ 喵星球入口说明（点击后展开，不铺在主界面上）★★★
// ------------------------------------------------------------
// 喵喵交易中心：老板猫(type=6)解锁 → 交易 overlay(见 TRADE_CONFIG)
// 喵星球乐园  ：魔法猫咪(type=8)解锁 → 魔法庄园(后续创作，本期占位弹窗)
// 暹罗矿洞    ：左下圆钮 → 矿产 overlay(见 MINE_LAYERS)
// ============================================================

// ---------- 主场景新入口按钮布局（右上竖排，上图下文大圆角按钮）----------
const LAYOUT_ENTRIES = {
  // 右侧功能胶囊列：整体缩小后更紧凑，w=108、h=88、step=96（y16 起排到 920）
  // 缩窄让出的横向空间给左侧提示栏加宽
  // 成就按钮（右上第1个）
  achievement: { x: 600, y: 16, w: 108, h: 88, fontSize: 22 },
  // 签到按钮（成就下方；未签到时闪烁）
  dailyReward: { x: 600, y: 112, w: 108, h: 88, fontSize: 22 },
  // 图鉴按钮（签到下方）
  catalog: { x: 600, y: 208, w: 108, h: 88, fontSize: 22 },
  // 花园按钮（虎纹弟弟解锁）
  garden: { x: 600, y: 304, w: 108, h: 88, fontSize: 22 },
  // 背包按钮（猫爪(type=0)解锁）
  cosmetic: { x: 600, y: 400, w: 108, h: 88, fontSize: 22,
    unlock: { type: 0, tip: '解锁猫爪后可打开背包' } },
  // 探索按钮（狸花哥哥(type=3)解锁）
  explore: { x: 600, y: 496, w: 108, h: 88, fontSize: 22 },
  // 研究所入口（奶牛博士(type=9)：累计猫草达 ARRIVE_SCORE 后自动到来；按钮 h=128 直接用其立绘"站在庭院里"）
  // labelY：两个字「研发」上移压到立绘脚部（只改位置，字号不变）
  research: { x: 600, y: 592, w: 108, h: 128, fontSize: 22, labelY: 0.70,
    unlock: { type: 9, tip: '收集 10000 猫草后，奶牛博士会来到庭院' } },
  // 离线收益条（主场景底部，未领取时闪烁）：左普通领取，右侧「看广告双倍 / 花铃铛币双倍」
  // 上移给下方白猫新手卡让位；宽度加大，避免大额收益文案溢出
  offlineClaim: { x: 100, y: 918, w: 520, h: 52, fontSize: 19, claimW: 140, gap: 8 },
  // 白猫新手卡（主界面最底部独立一块，不再挤在右侧胶囊列）
  // 结构：顶部「图标 + 标题 + 副标题」一行，下方左右两颗大按钮(看广告免费 / 花铃铛币)
  // 只在新手期显示：未解锁宇航猫且未领取过白猫福利；解锁宇航猫后自动消失。
  adWhiteCat: {
    x: 60, y: 986, w: 600, h: 136, fontSize: 26,
    icon: { x: 16, y: 12, w: 48, h: 48 },
    title: { x: 76, y: 34, fontSize: 24 },
    sub: { x: 76, y: 58, fontSize: 15 },
    coinX: 588,
    btn: { y: 76, h: 56, gap: 10, pad: 10, fontSize: 24 },
  },
  // 闭关按钮（元婴喵(type=7)解锁；重生过一次后永久可进面板）
  rebirth: { x: 600, y: 832, w: 108, h: 88, fontSize: 22,
    unlock: { type: 7, tip: '元婴喵现世后可闭店重开' } },
  // 仙界入口（首次闭关转生后出现；外观走「宣纸+淡墨」新皮肤，与主世界木牌按钮区分）
  fairy: { x: 600, y: 928, w: 108, h: 88, fontSize: 22,
    unlock: { type: 7, tip: '先随元婴喵闭店一次，方能踏入喵仙界' } },
  // 魔法学院不再设主界面入口：魔法猫咪把你引到喵星乐园的「秘密地下室」，
  // 由那里的传送门完成魔法转生（见 src/scenes/outer/parkPanel.js）
};


// ---------- 园艺花园布局（全屏花园场景 + 4×4 等距田畦）----------
// 背景 garden_bg 全屏铺满(720×1280)；田畦几何(设计坐标)：
//   index = row*4 + col，单元格中心 center(col,row) = (cx+(col-row)*a, topY+(col+row+1)*b)
//   a = 菱形半宽，b = 菱形半高；命中判定用菱形 |dx|/a + |dy|/b <= hitSlack，取最接近者
// 苗木绘制：地面锚点固定在素材 (画布宽/2, 232px)，即设计 (中心x, 中心y-plantAnchorY)
const LAYOUT_GARDEN = {
  title: { x: 360, y: 58, fontSize: 32 },
  status: { x: 360, y: 100, fontSize: 19 },
  grid: { cx: 359.5, topY: 428, a: 80, b: 48, cols: 4, rows: 4 },
  hitSlack: 1.15,
  plantAnchorY: 116,       // 苗木"地面锚点"在地面线之上的高度(设计px = 素材 232px / 2)
  plantScale: 1.1,         // 苗木绘制缩放(1 = 素材 2x→设计折半)；1.1 让成熟株高约 96px
  // 前几阶段素材本体很小(2x 内容高 48/70/96)，按阶段额外放大，保证刚播种也能看清
  plantStageScale: [1.55, 1.3, 1.12, 1.0],
  closeBtn: { x: 600, y: 24, w: 96, h: 96, fontSize: 48 }, // ≥88×88 且离右/上边缘 ≥24
  // 上下遮挡板：背景在田畦上下是重复铺贴的色块(有接缝)且残留像素草，用奶油面板盖住
  //   topBar    顶部木牌，只做下圆角，承载标题/状态/关闭钮
  //   bottomBar 底部种子托盘，只做上圆角，从田畦下沿(≈860)下方开始
  topBar: { h: 156, radius: 26 },
  bottomBar: { y: 876, radius: 30, pill: { x: 306, y: 890, w: 108, h: 32, radius: 16 } },
  hint: { x: 360, y: 1150, fontSize: 17 },
  // 阵型提示拆成两行，避免长串品种名在屏幕左右被裁掉
  formLine: { x: 360, y: 1186, fontSize: 14 },
  formLine2: { x: 360, y: 1210, fontSize: 14 },
  // 全园加速 / 单株催熟：网格下沿与种子托盘之间的独立双选条(4 颗按钮=2 个场景×2 条路径)
  speedBar: { x: 24, y: 818, w: 672, h: 52, fontSize: 16 },
  seedBuy: { x: 24, y: 1060, w: 672, h: 54, fontSize: 17 },
  // 种子选择条：有库存的品种 → 横向换行的 chip(点选后点空格播种)
  seedBar: { x: 24, y: 990, chipW: 78, chipH: 56, gap: 6, cols: 8, fontSize: 14 },
};

// ---------- 探索面板布局（panel_round 卡片 + 行动按钮 + 关闭按钮）----------
const LAYOUT_EXPLORE = {
  card: { x: 110, y: 400, w: 500, h: 420 },
  title: { y: 445, fontSize: 34 },
  status: { y: 495, fontSize: 22, lineGap: 30 },   // 状态行(最多2行)：倒计时/派出数
  desc: { y: 585, fontSize: 18, lineGap: 28 },     // 说明/预计奖励(最多3行)
  actionBtn: { x: 210, y: 668, w: 300, h: 60, fontSize: 24 },
  closeBtn: { x: 316, y: 732, w: 88, h: 88, fontSize: 44 },
};

// ---------- 占位弹窗布局 ----------
const LAYOUT_PLACEHOLDER = {
  overlay: 'fullscreen', // 全屏遮罩
  card: { x: 110, y: 440, w: 500, h: 300 },
  title: { y: 470, fontSize: 36 },
  subtitle: { y: 520, fontSize: 22 },
  featureList: { y: 570, fontSize: 18, lineGap: 36 },
  closeBtn: { x: 316, y: 652, w: 88, h: 88, fontSize: 44 },
};
// 新手教程：每步一句话，短到玩家愿意看完(不再解释系统机制)
const TUTORIAL_STEPS = [
  '点一下薄荷猫，就有猫草',
  '攒够 10 猫草，就能雇猫爪',
];

// ============================================================
// ★★★ 资源清单（首包 / 本地分包 / 按组懒加载）★★★
// ------------------------------------------------------------
// 首包 BOOT_MANIFEST：启动页 + 主界面能独立跑起来所需的最小集合。
//   主猫、庭院底图、全部 UI、10 张 160×160 猫列表图标、火箭入口。
//   路径前缀 boot/images/，由 game.js 在启动阶段加载；绝不引用三组场景资源。
// 本地分包 MEOWSTAR_MANIFEST：喵星球主场景（庭院/花园/猫立绘/动作表/外观/字体）。
//   路径前缀 meowstar/images/ + meowstar/fonts/，随 meowstar 子包一起下发；
//   启动页不等待它，进入主界面后在后台加载并合并，首屏不被 6MB 立绘拖慢。
// 分组 OUTER_ASSETS / FAIRY_ASSETS / MAGIC_ASSETS：太空矿洞、仙魔两界。
//   素材已并入 meowstar 分包（meowstar/images/ 下，key 即相对路径，不进首包）；
//   首次进入对应场景时由 assets.js 按组本地解码，不联网。
// 兼容：IMAGE_MANIFEST = BOOT + MEOWSTAR + OUTER，仅供旧代码/测试按「全部本地键」查询；
//   业务代码请使用对应的分组清单，不要拿 IMAGE_MANIFEST 做加载。
// ============================================================
const BOOT_MANIFEST = [
  // 场景：庭院竖版兜底 + 横版大世界 + 火箭入口(主界面需要，15.9KB)
  'scenes/courtyard', 'scenes/courtyard_wide', 'scenes/rocket',
  // 主猫立绘
  'cats/maincat',
  // 猫列表专用 160×160 图标(10 只，含奶牛博士研发入口)
  'cats/icons/catpaw', 'cats/icons/tiger_kid', 'cats/icons/white_kid', 'cats/icons/lihua',
  'cats/icons/astro', 'cats/icons/siam_prince', 'cats/icons/boss_cat', 'cats/icons/yuanying',
  'cats/icons/magic_cat', 'cats/icons/dr_cow',
  // UI 图标与面板
  'ui/icon_trash', 'ui/icon_gear', 'ui/icon_fish', 'ui/icon_plus', 'ui/icon_close', 'ui/icon_back', 'ui/icon_warn',
  'ui/icon_camera', 'ui/icon_handle',
  'ui/panel_popup', 'ui/panel_catalog', 'ui/panel_round', 'ui/btn_long', 'ui/btn_fishbar',
  // 右栏入口图标(研发入口用 cats/icons/dr_cow，不用立绘)
  'ui/entry_achievement', 'ui/entry_daily', 'ui/entry_catalog', 'ui/entry_explore', 'ui/entry_garden', 'ui/entry_bag',
  // 太空场景三枚入口图标
  'ui/entry_mine', 'ui/entry_trade', 'ui/entry_park',
];

const MEOWSTAR_MANIFEST = [
  // 猫咪原立绘(列表不再用它们；庭院来访/图鉴/面板用)
  'cats/catpaw', 'cats/tiger_kid', 'cats/white_kid', 'cats/lihua', 'cats/astro',
  'cats/siam_prince', 'cats/boss_cat', 'cats/yuanying', 'cats/magic_cat',
  'cats/dr_cow',
  // 庭院来访猫的互动动作帧表(4×4=16 帧、768×768，透明 PNG)
  'cats/anim/catpaw_play', 'cats/anim/tiger_kid_play', 'cats/anim/white_kid_play',
  'cats/anim/lihua_play', 'cats/anim/astro_play', 'cats/anim/dr_cow_play',
  'cats/anim/siam_prince_play', 'cats/anim/boss_cat_play', 'cats/anim/yuanying_play',
  'cats/anim/magic_cat_play',
  // 仙魔八位反派立绘(320×320 透明底，庭院来访用)
  'cats/faction/fairy_white_black', 'cats/faction/fairy_red_robe',
  'cats/faction/fairy_blue_giant', 'cats/faction/fairy_purple_smoke',
  'cats/faction/magic_black_wizard', 'cats/faction/magic_vampire',
  'cats/faction/magic_old_witch', 'cats/faction/magic_alchemist',
  // 园艺花园
  'garden/garden_bg',
  'garden/plant_mint_0', 'garden/plant_mint_1', 'garden/plant_mint_2', 'garden/plant_mint_3',
  'garden/plant_mint_silver_0', 'garden/plant_mint_silver_1', 'garden/plant_mint_silver_2', 'garden/plant_mint_silver_3',
  'garden/plant_mint_moon_0', 'garden/plant_mint_moon_1', 'garden/plant_mint_moon_2', 'garden/plant_mint_moon_3',
  'garden/plant_mint_star_0', 'garden/plant_mint_star_1', 'garden/plant_mint_star_2', 'garden/plant_mint_star_3',
  'garden/plant_wheat_tiger_0', 'garden/plant_wheat_tiger_1', 'garden/plant_wheat_tiger_2', 'garden/plant_wheat_tiger_3',
  'garden/plant_rice_gold_0', 'garden/plant_rice_gold_1', 'garden/plant_rice_gold_2', 'garden/plant_rice_gold_3',
  'garden/plant_wheat_glow_0', 'garden/plant_wheat_glow_1', 'garden/plant_wheat_glow_2', 'garden/plant_wheat_glow_3',
  'garden/plant_wheat_rainbow_0', 'garden/plant_wheat_rainbow_1', 'garden/plant_wheat_rainbow_2', 'garden/plant_wheat_rainbow_3',
  'garden/plant_fluff_0', 'garden/plant_fluff_1', 'garden/plant_fluff_2', 'garden/plant_fluff_3',
  'garden/plant_fluff_pink_0', 'garden/plant_fluff_pink_1', 'garden/plant_fluff_pink_2', 'garden/plant_fluff_pink_3',
  'garden/plant_rose_dark_0', 'garden/plant_rose_dark_1', 'garden/plant_rose_dark_2', 'garden/plant_rose_dark_3',
  'garden/plant_fluff_rainbow_0', 'garden/plant_fluff_rainbow_1', 'garden/plant_fluff_rainbow_2', 'garden/plant_fluff_rainbow_3',
  'garden/plant_grass_night_0', 'garden/plant_grass_night_1', 'garden/plant_grass_night_2', 'garden/plant_grass_night_3',
  'garden/plant_mush_blue_0', 'garden/plant_mush_blue_1', 'garden/plant_mush_blue_2', 'garden/plant_mush_blue_3',
  'garden/plant_mush_star_0', 'garden/plant_mush_star_1', 'garden/plant_mush_star_2', 'garden/plant_mush_star_3',
  'garden/plant_ganoderma_0', 'garden/plant_ganoderma_1', 'garden/plant_ganoderma_2', 'garden/plant_ganoderma_3',
  // === 外观道具 · 普通(common) ===
  'cosmetic/common/cos_paw_mint', 'cosmetic/common/cos_sunflower', 'cosmetic/common/cos_blue_bauble',
  'cosmetic/common/cos_cloud_charm', 'cosmetic/common/cos_yarn_ball', 'cosmetic/common/cos_honeycomb',
  'cosmetic/common/cos_green_roll',
  // === 外观道具 · 稀有(rare) ===
  'cosmetic/rare/cos_fish_wood', 'cosmetic/rare/cos_star_bottle', 'cosmetic/rare/cos_gold_bauble',
  'cosmetic/rare/cos_bell_orb', 'cosmetic/rare/cos_heart_paw', 'cosmetic/rare/cos_clover',
  // === 外观道具 · 史诗(epic) ===
  'cosmetic/epic/cos_cat_bomb', 'cosmetic/epic/cos_cat_wand', 'cosmetic/epic/cos_rainbow_ball',
  'cosmetic/epic/cos_cream_teacup', 'cosmetic/epic/cos_paw_pad', 'cosmetic/epic/cos_bell_cushion',
  'cosmetic/epic/cos_galaxy_orb', 'cosmetic/epic/cos_star_wand',
  // === 外观道具 · 传说(legendary) ===
  'cosmetic/legendary/cos_star_bauble', 'cosmetic/legendary/cos_cat_cake_stand', 'cosmetic/legendary/cos_pink_paw_pendant',
  'cosmetic/legendary/cos_gem_paw_disc', 'cosmetic/legendary/cos_neon_cat_frame',
  // === 套装新外观 ===
  'cosmetic/common/cos_dew_pot', 'cosmetic/rare/cos_vine_trellis',
  'cosmetic/epic/cos_butterfly_fountain', 'cosmetic/legendary/cos_glass_greenhouse',
  'cosmetic/common/cos_miner_lantern', 'cosmetic/rare/cos_brass_cart',
  'cosmetic/epic/cos_gem_display', 'cosmetic/legendary/cos_crystal_throne',
  'cosmetic/common/cos_canvas_compass', 'cosmetic/rare/cos_traveler_backpack',
  'cosmetic/epic/cos_starlit_tent', 'cosmetic/legendary/cos_balloon_basket',
  'cosmetic/common/cos_rocket_model', 'cosmetic/rare/cos_planet_chime',
  'cosmetic/epic/cos_astro_telescope', 'cosmetic/legendary/cos_galaxy_dome',
  'cosmetic/common/cos_potion_bottle', 'cosmetic/rare/cos_floating_spellbook',
  'cosmetic/epic/cos_rune_circle', 'cosmetic/legendary/cos_starry_wizard_hat',
  'cosmetic/common/cos_coin_pouch', 'cosmetic/rare/cos_gold_abacus',
  'cosmetic/epic/cos_fortune_toad', 'cosmetic/legendary/cos_treasure_basin',
  'cosmetic/epic/cos_crystal_rose', 'cosmetic/legendary/cos_jade_sanctuary',
  'cosmetic/epic/cos_stellar_compass', 'cosmetic/legendary/cos_galaxy_atlas',
  'cosmetic/epic/cos_alchemist_scale', 'cosmetic/legendary/cos_philosopher_stone',
  // 灵器(仙界套装：由主庭院现成外观升阶而来)
  'cosmetic/fairy/cos_ling_dew_pot', 'cosmetic/fairy/cos_ling_vine_trellis',
  'cosmetic/fairy/cos_ling_butterfly_fountain', 'cosmetic/fairy/cos_ling_glass_greenhouse',
  'cosmetic/fairy/cos_ling_miner_lantern', 'cosmetic/fairy/cos_ling_brass_cart',
  'cosmetic/fairy/cos_ling_gem_display', 'cosmetic/fairy/cos_ling_crystal_throne',
  // 仙魔器胚(可装备外观，主庭院背包/图鉴也要显示；缺图时回退旧占位)
  'cosmetic/fairy/cos_ling_herb_a', 'cosmetic/fairy/cos_ling_herb_b',
  'cosmetic/fairy/cos_ling_ore_a', 'cosmetic/fairy/cos_ling_ore_b',
  'cosmetic/magic/cos_mg_herb_a', 'cosmetic/magic/cos_mg_herb_b',
  'cosmetic/magic/cos_mg_ore_a', 'cosmetic/magic/cos_mg_ore_b',
  // 魔器成品(魔法学院 8 件，主庭院背包/图鉴显示)
  'magicitem/herb_pot', 'magicitem/blood_trellis',
  'magicitem/void_fountain', 'magicitem/chaos_greenhouse',
  'magicitem/dust_lantern', 'magicitem/iron_cart',
  'magicitem/crystal_display', 'magicitem/chaos_throne',
  // 仙魔附魔
  'cosmetic/enchant/cos_enf_jade_sanctuary', 'cosmetic/enchant/cos_enf_glass_greenhouse',
  'cosmetic/enchant/cos_enf_crystal_throne', 'cosmetic/enchant/cos_enf_balloon_basket',
  'cosmetic/enchant/cos_enm_starry_wizard_hat', 'cosmetic/enchant/cos_enm_rune_circle',
  'cosmetic/enchant/cos_enm_philosopher_stone', 'cosmetic/enchant/cos_enm_treasure_basin',
  // 新UI · 主场景扩展件(2026-12-24 入库；放分包避免首包超 4MB，待逐处接入绘制)
  'ui/btn_round', 'ui/btn_long_secondary', 'ui/btn_long_disabled',
  'ui/icon_minus', 'ui/icon_help', 'ui/btn_qty', 'ui/btn_qty_sel',
  'ui/btn_ad_coin', 'ui/btn_ad_free', 'ui/entry_plate',
  'ui/entry_research', 'ui/entry_rebirth', 'ui/entry_fairy',
  'ui/tab_off', 'ui/tab_on', 'ui/switch_off', 'ui/switch_on',
  'ui/badge_dot', 'ui/icon_check', 'ui/icon_lock', 'ui/bubble', 'ui/scroll_handle',
];

// 外太空(喵星球 + 8 层矿洞 + 矿物/矿洞 UI)：素材在 meowstar 分包，首次进太空场景时按组本地加载
const OUTER_ASSETS = {
  GROUP: 'outer',
  REMOTE_PREFIX: '/images/',
  REMOTE_ENABLED: true,
  MANIFEST: [
    'scenes/meowstar',
    'scenes/mine_layer1', 'scenes/mine_layer2', 'scenes/mine_layer3', 'scenes/mine_layer4',
    'scenes/mine_layer5', 'scenes/mine_layer6', 'scenes/mine_layer7', 'scenes/mine_layer8',
    'mine/gem_marble', 'mine/gem_mica', 'mine/gem_fluorite', 'mine/gem_amber',
    'mine/gem_mint', 'mine/gem_aquamarine', 'mine/gem_crystal', 'mine/gem_agate',
    'mine/metal_carbon', 'mine/metal_purple_copper', 'mine/metal_meteor_iron', 'mine/metal_silver',
    'mine/metal_mercury', 'mine/metal_gold', 'mine/metal_obsidian', 'mine/metal_bismuth',
    'mineui/panel_header', 'mineui/capsule_info', 'mineui/card_cell', 'mineui/cell_empty',
    'mineui/card_pick', 'mineui/btn_drill', 'mineui/btn_hire', 'mineui/btn_exchange',
    'mineui/btn_pick_upgrade', 'mineui/btn_round', 'mineui/badge_miner', 'mineui/bubble_hint',
    'mineui/bubble_hint_b', 'mineui/scene_miner', 'mineui/miner_siam', 'mineui/fx_hit',
  ],
};

// 兼容别名：全部图片键(首包 + 本地分包 + 云端)。业务加载请用分层清单。
const IMAGE_MANIFEST = BOOT_MANIFEST.concat(MEOWSTAR_MANIFEST).concat(OUTER_ASSETS.MANIFEST);

// ============================================================
// 远端资源下载配置 (Remote Packs，预留) —— 仙魔两界 + 外太空矿洞
// ------------------------------------------------------------
// 现状：三组素材已并入 meowstar 分包，运行时由 assets.js 按组本地加载（不走远端）。
//   以下 REMOTE_CONFIG 与 RemotePackSystem 仅作为将来拆回 CDN 时的预留能力保留。
// 原设计：首包只含 BOOT_MANIFEST，本地分包只含 MEOWSTAR_MANIFEST；其余从 CDN 按需下载。
// 远端清单 manifest.json 结构(与 RemotePackSystem 约定)：
//   { "version": "2026-11-09.1",
//     "groups": { "fairy": { "prefix": "/fairy/images/",
//                            "files": { "scenes/fairy_wide": { "ext": ".jpg", "size": 288000, "hash": "..." } } } } }
// 首次进入对应场景时才拉清单/下载；下载完成缓存到 USER_DATA_PATH/mintcat_res/<group>/，
// 下次进入先比对 manifest 的 version+每文件 hash，只拉变化部分。
// ★ 上线前必须替换 BASE_URL / MANIFEST_URL 为真实 CDN，并在抖音开放平台配置
//   downloadFile 合法域名与 request 合法域名(HTTPS + ICP 备案)。
// ============================================================
const REMOTE_CONFIG = {
  ENABLED: true,                                  // 云端资源总开关(false=只用本地，调试期可关)
  BASE_URL: 'https://cdn.example.com/mintcat',    // 占位域名：上线前替换为真实 CDN 根地址(末尾不带斜杠)
  MANIFEST_URL: 'https://cdn.example.com/mintcat/manifest.json',
  CACHE_DIR: 'mintcat_res',                       // 缓存目录(位于 tt.env.USER_DATA_PATH 下)
  TIMEOUT: 15000,                                 // 单个文件下载超时(毫秒)
  RETRY: 3,                                       // 单文件失败重试次数(不含首次)
  RETRY_DELAY: 500,                               // 重试间隔(毫秒)
  CONCURRENCY: 4,                                 // 同时下载文件数上限
  GROUPS: {
    fairy: { label: '喵仙界',   prefix: '/fairy/images/', sizeMB: 1.6 },
    magic: { label: '魔法院',   prefix: '/magic/images/', sizeMB: 3.7 },
    outer: { label: '喵星矿洞', prefix: '/images/',       sizeMB: 4.3 },
  },
};

// ============================================================
// 外观道具系统 (Cosmetic System) —— 玩法服务外观，外观是核心追求
// ------------------------------------------------------------
// 26个外观道具(挂饰/装饰品)，可通过合成/交易/探索三种途径获得；
// 玩家从背包选中后手动放置到庭院(挂饰上墙/玩具进院子)，提供各类加成；
// 品质 common/rare/epic/legendary 决定加成幅度和边框颜色。
// 梯度合成(交叉合成)：recipe 可含 ess(同族精华·由植物收获合成) + cosmetics(低阶外观) +
//           gems(宝石) + mineral(矿物值)，稀有度越高配方越贵(边际递增)，
//           形成 稀有→史诗→传说 的合成链。
// 调参指引：加成数值/配方成本/品质 在此调整。
// ============================================================

// 品质定义(边框颜色 + 加成系数)
const COSMETIC_RARITY = {
  common:    { name: '普通', color: '#C8C8C8', glow: false, mult: 1.0 },
  rare:      { name: '稀有', color: '#5B9BE0', glow: true,  mult: 1.8 },
  epic:      { name: '史诗', color: '#B05AE0', glow: true,  mult: 3.0 },
  legendary: { name: '传说', color: '#FFB400', glow: true,  mult: 5.0 },
};

// 加成类型说明:
// scoreRate       - 猫草产出速率 +% (影响 TICK 产出)
// clickValue      - 点击获得猫草 +% (影响 CLICK_REWARD)
// mutationRate    - 花园变异率 +% (绝对值叠加, 如 6%+10%=16%)
// minerEfficiency - 挖矿效率 +% (影响矿工产出)
// exploreReward   - 探索奖励 +% (影响探索收益)
// gardenGrowth    - 花园生长速度 +% (缩短生长时间)

// 16个外观道具
// category: hanging=挂饰(挂墙上) / toy=玩具(放院子) / both=通用
// slot 字段为旧版遗留(现已按 category 指派墙面/院子)，新道具统一填 'both'
const COSMETIC_ITEMS = [
  // === 普通(common) ===
  { id: 'paw_mint',    name: '薄荷爪印',   icon: 'cosmetic/common/cos_paw_mint',    rarity: 'common', slot: 'home',   category: 'hanging', bonus: { type: 'scoreRate', value: 5,  desc: '猫草产出 +5%' },
    source: 'synthesis', recipe: { ess: { ess_bloom: 1 },                mineral: 200 } },
  { id: 'sunflower',   name: '向日葵橙',   icon: 'cosmetic/common/cos_sunflower',   rarity: 'common', slot: 'garden', category: 'toy',     bonus: { type: 'gardenGrowth', value: 8,  desc: '花园生长 +8%' },
    source: 'synthesis', recipe: { ess: { ess_mint: 1 },                  mineral: 150 } },
  { id: 'blue_bauble', name: '蓝晶球',     icon: 'cosmetic/common/cos_blue_bauble', rarity: 'common', slot: 'both',   category: 'hanging', bonus: { type: 'scoreRate', value: 4,  desc: '猫草产出 +4%' },
    source: 'trade',     trade: { mineral: 300 } },
  { id: 'cloud_charm', name: '云朵挂饰',   icon: 'cosmetic/common/cos_cloud_charm', rarity: 'common', slot: 'home',   category: 'hanging', bonus: { type: 'scoreRate', value: 5,  desc: '猫草产出 +5%' },
    source: 'explore' },
  { id: 'yarn_ball',   name: '彩虹毛线球', icon: 'cosmetic/common/cos_yarn_ball',   rarity: 'common', slot: 'home',   category: 'toy',     bonus: { type: 'scoreRate', value: 6,  desc: '猫草产出 +6%' },
    source: 'explore' },
  { id: 'honeycomb',   name: '蜂巢块',     icon: 'cosmetic/common/cos_honeycomb',   rarity: 'common', slot: 'garden', category: 'toy',     bonus: { type: 'gardenGrowth', value: 6,  desc: '花园生长 +6%' },
    source: 'trade',     trade: { mineral: 400 } },
  { id: 'green_roll',  name: '青绿卷',     icon: 'cosmetic/common/cos_green_roll',  rarity: 'common', slot: 'garden', category: 'toy',     bonus: { type: 'gardenGrowth', value: 5,  desc: '花园生长 +5%' },
    source: 'trade',     trade: { mineral: 250 } },

  // === 稀有(rare) ===
  { id: 'fish_wood',   name: '鱼形木牌',   icon: 'cosmetic/rare/cos_fish_wood',   rarity: 'rare', slot: 'both',   category: 'hanging', bonus: { type: 'scoreRate', value: 8,  desc: '猫草产出 +8%' },
    source: 'trade',     trade: { mineral: 800 } },
  { id: 'star_bottle', name: '星愿瓶',     icon: 'cosmetic/rare/cos_star_bottle', rarity: 'rare', slot: 'both',   category: 'hanging', bonus: { type: 'exploreReward', value: 10, desc: '探索奖励 +10%' },
    source: 'synthesis', recipe: { ess: { ess_mint: 2 },                  mineral: 600 } },
  { id: 'gold_bauble', name: '金发条球',   icon: 'cosmetic/rare/cos_gold_bauble', rarity: 'rare', slot: 'both',   category: 'toy',     bonus: { type: 'minerEfficiency', value: 8, desc: '挖矿效率 +8%' },
    source: 'trade',     trade: { mineral: 1000 } },
  { id: 'bell_orb',    name: '铃铛珠',     icon: 'cosmetic/rare/cos_bell_orb',    rarity: 'rare', slot: 'garden', category: 'toy',     bonus: { type: 'mutationRate', value: 10, desc: '变异率 +10%' },
    source: 'synthesis', recipe: { ess: { ess_grain: 2 },                  mineral: 500 } },
  { id: 'heart_paw',   name: '心形猫爪',   icon: 'cosmetic/rare/cos_heart_paw',   rarity: 'rare', slot: 'both',   category: 'hanging', bonus: { type: 'clickValue', value: 8,  desc: '点击值 +8%' },
    source: 'trade',     trade: { mineral: 900 } },
  { id: 'clover',      name: '幸运四叶草', icon: 'cosmetic/rare/cos_clover',      rarity: 'rare', slot: 'both',   category: 'toy',     bonus: { type: 'mutationRate', value: 12, desc: '变异率 +12%' },
    source: 'explore' },

  // === 史诗(epic) ===
  { id: 'cat_bomb',    name: '猫脸炸弹',   icon: 'cosmetic/epic/cos_cat_bomb',    rarity: 'epic', slot: 'home',   category: 'toy',     bonus: { type: 'clickValue', value: 15, desc: '点击值 +15%' },
    source: 'synthesis', recipe: { ess: { ess_bloom: 2 },               mineral: 1500 } },
  { id: 'cat_wand',    name: '逗猫棒',     icon: 'cosmetic/epic/cos_cat_wand',    rarity: 'epic', slot: 'home',   category: 'toy',     bonus: { type: 'clickValue', value: 18, desc: '点击值 +18%' },
    source: 'synthesis', recipe: { ess: { ess_bloom: 1, ess_mint: 1, ess_grain: 1 }, mineral: 2000 } },
  { id: 'rainbow_ball', name: '彩虹球',     icon: 'cosmetic/epic/cos_rainbow_ball', rarity: 'epic', slot: 'both',  category: 'toy',     bonus: { type: 'scoreRate', value: 15, desc: '猫草产出 +15%' },
    source: 'synthesis', recipe: { ess: { ess_bloom: 3 },               gems: { gem_fluorite: 1 }, mineral: 3000 } },

  // === 史诗(epic) · 中稀有 —— 低阶外观 + 精华 + 宝石/矿物值 梯度合成 ===
  // recipe.cosmetics: 消耗背包中的低阶外观(可为交易/探索/合成所得)
  { id: 'cream_teacup',   name: '奶油茶杯',     icon: 'cosmetic/epic/cos_cream_teacup',   rarity: 'epic', slot: 'both', category: 'toy',
    bonus: { type: 'scoreRate', value: 16, desc: '猫草产出 +16%' },
    source: 'synthesis', recipe: { cosmetics: { honeycomb: 1 }, ess: { ess_bloom: 1, ess_mint: 1 }, mineral: 1600 } },
  { id: 'paw_pad',        name: '猫爪软垫',     icon: 'cosmetic/epic/cos_paw_pad',        rarity: 'epic', slot: 'both', category: 'toy',
    bonus: { type: 'clickValue', value: 20, desc: '点击值 +20%' },
    source: 'synthesis', recipe: { cosmetics: { heart_paw: 1 }, ess: { ess_bloom: 2 }, mats: { star_core: 2 }, mineral: 1800 } },
  { id: 'bell_cushion',   name: '铃铛软垫',     icon: 'cosmetic/epic/cos_bell_cushion',   rarity: 'epic', slot: 'both', category: 'toy',
    bonus: { type: 'gardenGrowth', value: 20, desc: '花园生长 +20%' },
    source: 'synthesis', recipe: { cosmetics: { bell_orb: 1 }, ess: { ess_grain: 2 }, mats: { star_core: 2 }, mineral: 2000 } },
  { id: 'galaxy_orb',     name: '星河水晶球',   icon: 'cosmetic/epic/cos_galaxy_orb',     rarity: 'epic', slot: 'both', category: 'hanging',
    bonus: { type: 'mutationRate', value: 18, desc: '变异率 +18%' },
    source: 'synthesis', recipe: { cosmetics: { star_bottle: 1 }, ess: { ess_mint: 2 }, mats: { star_core: 2 }, mineral: 2600 } },
  { id: 'star_wand',      name: '星星逗猫棒',   icon: 'cosmetic/epic/cos_star_wand',      rarity: 'epic', slot: 'both', category: 'toy',
    bonus: { type: 'exploreReward', value: 20, desc: '探索奖励 +20%' },
    source: 'synthesis', recipe: { cosmetics: { cat_wand: 1 }, ess: { ess_mint: 2 }, gems: { gem_fluorite: 1 }, mineral: 3000 } },

  // === 传说(legendary) · 高稀有 —— 需消耗史诗外观继续梯度合成(难度边际递增) ===
  { id: 'star_bauble',      name: '星河玻璃球', icon: 'cosmetic/legendary/cos_star_bauble',      rarity: 'legendary', slot: 'both', category: 'hanging',
    bonus: { type: 'scoreRate', value: 25, desc: '猫草产出 +25%' },
    source: 'synthesis', recipe: { cosmetics: { galaxy_orb: 1 }, mats: { star_core: 20 }, gems: { gem_fluorite: 1 }, mineral: 6000 } },
  { id: 'cat_cake_stand',   name: '猫咪蛋糕台', icon: 'cosmetic/legendary/cos_cat_cake_stand',   rarity: 'legendary', slot: 'both', category: 'toy',
    bonus: { type: 'gardenGrowth', value: 30, desc: '花园生长 +30%' },
    source: 'synthesis', recipe: { cosmetics: { bell_cushion: 1 }, mats: { star_core: 20 }, gems: { gem_amber: 1 }, mineral: 7000 } },
  { id: 'pink_paw_pendant', name: '粉晶猫爪坠', icon: 'cosmetic/legendary/cos_pink_paw_pendant', rarity: 'legendary', slot: 'both', category: 'hanging',
    bonus: { type: 'clickValue', value: 30, desc: '点击值 +30%' },
    source: 'synthesis', recipe: { cosmetics: { paw_pad: 1 }, mats: { star_core: 20 }, gems: { gem_amber: 1 }, mineral: 8000 } },
  { id: 'gem_paw_disc',     name: '宝钻猫爪盘', icon: 'cosmetic/legendary/cos_gem_paw_disc',     rarity: 'legendary', slot: 'both', category: 'hanging',
    bonus: { type: 'minerEfficiency', value: 25, desc: '挖矿效率 +25%' },
    source: 'synthesis', recipe: { cosmetics: { pink_paw_pendant: 1 }, mats: { star_core: 20 }, gems: { gem_mint: 2 }, mineral: 12000 } },
  { id: 'neon_cat_frame',   name: '霓虹猫画像', icon: 'cosmetic/legendary/cos_neon_cat_frame',   rarity: 'legendary', slot: 'both', category: 'hanging',
    bonus: { type: 'mutationRate', value: 20, desc: '变异率 +20%' },
    source: 'synthesis', recipe: { cosmetics: { star_bauble: 1 }, mats: { star_core: 20 }, gems: { gem_mint: 2 }, mineral: 15000 } },

  // ============================================================
  // ★★★ 套装外观（30件新增，对应资源线主题，图片由 seedream 生成后按 icon 路径放入）
  // 阶梯：common(单材料) → rare(双材料) → epic(低阶外观+双材料) → legendary(史诗外观+多材料)
  // ============================================================

  // === 套装 · 园艺物语（虎纹弟弟 · 花园线）===
  { id: 'dew_pot',          name: '露珠陶盆',   icon: 'cosmetic/common/cos_dew_pot',          rarity: 'common', slot: 'both', category: 'toy',
    bonus: { type: 'gardenGrowth', value: 5,  desc: '花园生长 +5%' },
    source: 'synthesis', recipe: { ess: { ess_mint: 1 }, mineral: 180 } },
  { id: 'vine_trellis',     name: '藤蔓花架',   icon: 'cosmetic/rare/cos_vine_trellis',       rarity: 'rare',   slot: 'both', category: 'hanging',
    bonus: { type: 'gardenGrowth', value: 10, desc: '花园生长 +10%' },
    source: 'synthesis', recipe: { ess: { ess_mint: 2 }, mineral: 700 } },
  { id: 'butterfly_fountain', name: '蝴蝶喷泉', icon: 'cosmetic/epic/cos_butterfly_fountain', rarity: 'epic',   slot: 'both', category: 'toy',
    bonus: { type: 'gardenGrowth', value: 18, desc: '花园生长 +18%' },
    source: 'synthesis', recipe: { cosmetics: { dew_pot: 1 }, ess: { ess_mint: 2 }, mats: { star_core: 2 }, mineral: 2200 } },
  { id: 'glass_greenhouse', name: '阳光玻璃花房', icon: 'cosmetic/legendary/cos_glass_greenhouse', rarity: 'legendary', slot: 'both', category: 'toy',
    bonus: { type: 'gardenGrowth', value: 28, desc: '花园生长 +28%' },
    source: 'synthesis', recipe: { cosmetics: { butterfly_fountain: 1 }, mats: { star_core: 20 }, gems: { gem_amber: 1 }, mineral: 9000 } },

  // === 套装 · 深海矿工（暹罗王子 · 矿产线）===
  { id: 'miner_lantern',    name: '矿工小灯',   icon: 'cosmetic/common/cos_miner_lantern',    rarity: 'common', slot: 'both', category: 'hanging',
    bonus: { type: 'minerEfficiency', value: 5,  desc: '挖矿效率 +5%' },
    source: 'synthesis', recipe: { mineral: 350 } },
  { id: 'brass_cart',       name: '黄铜矿车',   icon: 'cosmetic/rare/cos_brass_cart',         rarity: 'rare',   slot: 'both', category: 'toy',
    bonus: { type: 'minerEfficiency', value: 9,  desc: '挖矿效率 +9%' },
    source: 'synthesis', recipe: { ess: { ess_grain: 1 }, mineral: 900 } },
  { id: 'gem_display',      name: '宝石陈列架', icon: 'cosmetic/epic/cos_gem_display',        rarity: 'epic',   slot: 'both', category: 'hanging',
    bonus: { type: 'minerEfficiency', value: 18, desc: '挖矿效率 +18%' },
    source: 'synthesis', recipe: { cosmetics: { miner_lantern: 1 }, ess: { ess_grain: 2 }, mats: { star_core: 2 }, mineral: 2400 } },
  { id: 'crystal_throne',   name: '水晶王座',   icon: 'cosmetic/legendary/cos_crystal_throne', rarity: 'legendary', slot: 'both', category: 'toy',
    bonus: { type: 'minerEfficiency', value: 26, desc: '挖矿效率 +26%' },
    source: 'synthesis', recipe: { cosmetics: { gem_display: 1 }, mats: { star_core: 20 }, gems: { gem_amber: 1 }, mineral: 11000 } },

  // === 套装 · 环游探险家（狸花哥哥 · 探索线）===
  { id: 'canvas_compass',   name: '喵咪指南',   icon: 'cosmetic/common/cos_canvas_compass',   rarity: 'common', slot: 'both', category: 'hanging',
    bonus: { type: 'exploreReward', value: 6,  desc: '探索奖励 +6%' },
    source: 'synthesis', recipe: { ess: { ess_bloom: 1 }, mineral: 200 } },
  { id: 'traveler_backpack', name: '旅行背包',  icon: 'cosmetic/rare/cos_traveler_backpack',  rarity: 'rare',   slot: 'both', category: 'toy',
    bonus: { type: 'exploreReward', value: 10, desc: '探索奖励 +10%' },
    source: 'synthesis', recipe: { ess: { ess_bloom: 2 }, mineral: 650 } },
  { id: 'starlit_tent',     name: '星空帐篷',   icon: 'cosmetic/epic/cos_starlit_tent',       rarity: 'epic',   slot: 'both', category: 'toy',
    bonus: { type: 'exploreReward', value: 18, desc: '探索奖励 +18%' },
    source: 'synthesis', recipe: { cosmetics: { canvas_compass: 1 }, ess: { ess_bloom: 2 }, mats: { star_core: 2 }, mineral: 2000 } },
  { id: 'balloon_basket',   name: '热气球吊篮', icon: 'cosmetic/legendary/cos_balloon_basket', rarity: 'legendary', slot: 'both', category: 'hanging',
    bonus: { type: 'exploreReward', value: 28, desc: '探索奖励 +28%' },
    source: 'synthesis', recipe: { cosmetics: { starlit_tent: 1 }, mats: { star_core: 20 }, gems: { gem_amber: 1 }, mineral: 9500 } },

  // === 套装 · 喵星宇航（宇航猫 · 太空线）===
  { id: 'planet_chime',     name: '喵星风铃',   icon: 'cosmetic/rare/cos_planet_chime',       rarity: 'rare',   slot: 'both', category: 'hanging',
    bonus: { type: 'scoreRate', value: 9,  desc: '猫草产出 +9%' },
    source: 'synthesis', recipe: { ess: { ess_mint: 1 }, mineral: 850 } },
  { id: 'rocket_model',     name: '火箭立牌',   icon: 'cosmetic/common/cos_rocket_model',     rarity: 'common', slot: 'both', category: 'toy',
    bonus: { type: 'scoreRate', value: 5,  desc: '猫草产出 +5%' },
    source: 'synthesis', recipe: { ess: { ess_mint: 1 }, mineral: 280 } },
  { id: 'astro_telescope',  name: '天文望远镜', icon: 'cosmetic/epic/cos_astro_telescope',    rarity: 'epic',   slot: 'both', category: 'toy',
    bonus: { type: 'scoreRate', value: 16, desc: '猫草产出 +16%' },
    source: 'synthesis', recipe: { cosmetics: { planet_chime: 1 }, ess: { ess_mint: 2 }, mats: { star_core: 2 }, mineral: 2600 } },
  { id: 'galaxy_dome',      name: '星云穹顶',   icon: 'cosmetic/legendary/cos_galaxy_dome',   rarity: 'legendary', slot: 'both', category: 'hanging',
    bonus: { type: 'scoreRate', value: 27, desc: '猫草产出 +27%' },
    source: 'synthesis', recipe: { cosmetics: { astro_telescope: 1 }, mats: { star_core: 20 }, gems: { gem_mint: 2 }, mineral: 13000 } },

  // === 套装 · 魔法秘境（魔法猫咪 · 合成线）===
  { id: 'potion_bottle',    name: '魔法药水瓶', icon: 'cosmetic/common/cos_potion_bottle',    rarity: 'common', slot: 'both', category: 'hanging',
    bonus: { type: 'mutationRate', value: 6,  desc: '变异率 +6%' },
    source: 'synthesis', recipe: { ess: { ess_bloom: 1 }, mineral: 220 } },
  { id: 'floating_spellbook', name: '漂浮魔法书', icon: 'cosmetic/rare/cos_floating_spellbook', rarity: 'rare',   slot: 'both', category: 'hanging',
    bonus: { type: 'clickValue', value: 9,  desc: '点击值 +9%' },
    source: 'synthesis', recipe: { ess: { ess_grain: 2 }, mineral: 750 } },
  { id: 'rune_circle',      name: '符文魔法阵', icon: 'cosmetic/epic/cos_rune_circle',        rarity: 'epic',   slot: 'both', category: 'toy',
    bonus: { type: 'mutationRate', value: 16, desc: '变异率 +16%' },
    source: 'synthesis', recipe: { cosmetics: { potion_bottle: 1 }, ess: { ess_bloom: 1, ess_grain: 1 }, mats: { star_core: 2 }, mineral: 2400 } },
  { id: 'starry_wizard_hat', name: '星辰魔法帽', icon: 'cosmetic/legendary/cos_starry_wizard_hat', rarity: 'legendary', slot: 'both', category: 'hanging',
    bonus: { type: 'clickValue', value: 28, desc: '点击值 +28%' },
    source: 'synthesis', recipe: { cosmetics: { rune_circle: 1 }, mats: { star_core: 20 }, gems: { gem_amber: 1 }, mineral: 10000 } },

  // === 套装 · 商会珍品（老板猫 · 交易线）===
  { id: 'coin_pouch',       name: '小钱袋',     icon: 'cosmetic/common/cos_coin_pouch',       rarity: 'common', slot: 'both', category: 'hanging',
    bonus: { type: 'scoreRate', value: 4,  desc: '猫草产出 +4%' },
    source: 'synthesis', recipe: { mineral: 320 } },
  { id: 'gold_abacus',      name: '金算盘',     icon: 'cosmetic/rare/cos_gold_abacus',        rarity: 'rare',   slot: 'both', category: 'hanging',
    bonus: { type: 'clickValue', value: 8,  desc: '点击值 +8%' },
    source: 'synthesis', recipe: { mineral: 950 } },
  { id: 'fortune_toad',     name: '招财金喵',   icon: 'cosmetic/epic/cos_fortune_toad',       rarity: 'epic',   slot: 'both', category: 'toy',
    bonus: { type: 'scoreRate', value: 17, desc: '猫草产出 +17%' },
    source: 'synthesis', recipe: { cosmetics: { coin_pouch: 1 }, ess: { ess_grain: 1 }, mats: { star_core: 2 }, mineral: 2800 } },
  { id: 'treasure_basin',   name: '聚宝盆',     icon: 'cosmetic/legendary/cos_treasure_basin', rarity: 'legendary', slot: 'both', category: 'toy',
    bonus: { type: 'scoreRate', value: 30, desc: '猫草产出 +30%' },
    source: 'synthesis', recipe: { cosmetics: { fortune_toad: 1 }, mats: { star_core: 20 }, gems: { gem_mint: 2 }, mineral: 15000 } },

  // === 交叉合成（跨资源线组合）===
  { id: 'crystal_rose',     name: '水晶玫瑰',   icon: 'cosmetic/epic/cos_crystal_rose',       rarity: 'epic',   slot: 'both', category: 'hanging',
    bonus: { type: 'mutationRate', value: 15, desc: '变异率 +15%' },
    source: 'synthesis', recipe: { cosmetics: { dew_pot: 1 }, ess: { ess_mint: 2 }, mats: { star_core: 2 }, gems: { gem_fluorite: 1 }, mineral: 3200 } },
  { id: 'jade_sanctuary',   name: '翡翠仙踪',   icon: 'cosmetic/legendary/cos_jade_sanctuary', rarity: 'legendary', slot: 'both', category: 'toy',
    bonus: { type: 'gardenGrowth', value: 26, desc: '花园生长 +26%' },
    source: 'synthesis', recipe: { cosmetics: { crystal_rose: 1 }, mats: { star_core: 20 }, gems: { gem_mint: 2 }, mineral: 14000 } },
  { id: 'stellar_compass',  name: '星际罗盘',   icon: 'cosmetic/epic/cos_stellar_compass',    rarity: 'epic',   slot: 'both', category: 'hanging',
    bonus: { type: 'exploreReward', value: 16, desc: '探索奖励 +16%' },
    source: 'synthesis', recipe: { cosmetics: { canvas_compass: 1 }, ess: { ess_bloom: 2 }, mats: { star_core: 2 }, gems: { gem_fluorite: 1 }, mineral: 3000 } },
  { id: 'galaxy_atlas',     name: '银河星图',   icon: 'cosmetic/legendary/cos_galaxy_atlas',  rarity: 'legendary', slot: 'both', category: 'hanging',
    bonus: { type: 'exploreReward', value: 26, desc: '探索奖励 +26%' },
    source: 'synthesis', recipe: { cosmetics: { stellar_compass: 1 }, mats: { star_core: 20 }, gems: { gem_mint: 2 }, mineral: 13500 } },
  { id: 'alchemist_scale',  name: '炼金天平',   icon: 'cosmetic/epic/cos_alchemist_scale',    rarity: 'epic',   slot: 'both', category: 'hanging',
    bonus: { type: 'clickValue', value: 16, desc: '点击值 +16%' },
    source: 'synthesis', recipe: { cosmetics: { potion_bottle: 1 }, ess: { ess_grain: 2 }, mats: { star_core: 2 }, mineral: 2800 } },
  { id: 'philosopher_stone', name: '点金石',    icon: 'cosmetic/legendary/cos_philosopher_stone', rarity: 'legendary', slot: 'both', category: 'toy',
    bonus: { type: 'clickValue', value: 30, desc: '点击值 +30%' },
    source: 'synthesis', recipe: { cosmetics: { alchemist_scale: 1 }, mats: { star_core: 20 }, gems: { gem_mint: 2 }, mineral: 16000 } },

  // ============================================================
  // ★★★ 灵器（仙界套装 · 8 件）★★★
  // ------------------------------------------------------------
  // 来源不是普通合成，而是「灵器坊」(FairyCraftSystem)：
  //   消耗主庭院对应的「园艺物语 / 深海矿工」外观 1 件 + 灵植产物 + 灵蕴矿石 + 灵石。
  // ★ 灵器没有独立架子：和普通外观一样放回主庭院墙面/院子格位，占格生效。
  // set 字段供 CosmeticSystem 统计套装件数(见 COSMETIC_SETS)。
  // 不加 recipe.garden/mineral，因此不会出现在主世界的「合成」标签里。
  // ============================================================
  // === 灵器 · 灵植线（园艺物语升阶）===
  { id: 'ling_dew_pot', name: '灵露陶盆', icon: 'cosmetic/fairy/cos_ling_dew_pot', rarity: 'common', slot: 'both', category: 'toy',
    bonus: { type: 'gardenGrowth', value: 8, desc: '花园生长 +8%' }, set: 'ling_garden', source: 'fairy' },
  { id: 'ling_vine_trellis', name: '灵藤花架', icon: 'cosmetic/fairy/cos_ling_vine_trellis', rarity: 'rare', slot: 'both', category: 'hanging',
    bonus: { type: 'gardenGrowth', value: 14, desc: '花园生长 +14%' }, set: 'ling_garden', source: 'fairy' },
  { id: 'ling_butterfly_fountain', name: '灵蝶云泉', icon: 'cosmetic/fairy/cos_ling_butterfly_fountain', rarity: 'epic', slot: 'both', category: 'toy',
    bonus: { type: 'gardenGrowth', value: 22, desc: '花园生长 +22%' }, set: 'ling_garden', source: 'fairy' },
  { id: 'ling_glass_greenhouse', name: '太虚灵圃', icon: 'cosmetic/fairy/cos_ling_glass_greenhouse', rarity: 'legendary', slot: 'both', category: 'toy',
    bonus: { type: 'gardenGrowth', value: 34, desc: '花园生长 +34%' }, set: 'ling_garden', source: 'fairy' },

  // === 灵器 · 灵蕴线（深海矿工升阶）===
  { id: 'ling_miner_lantern', name: '灵蕴引灯', icon: 'cosmetic/fairy/cos_ling_miner_lantern', rarity: 'common', slot: 'both', category: 'hanging',
    bonus: { type: 'minerEfficiency', value: 8, desc: '挖矿效率 +8%' }, set: 'ling_mine', source: 'fairy' },
  { id: 'ling_brass_cart', name: '灵铁矿车', icon: 'cosmetic/fairy/cos_ling_brass_cart', rarity: 'rare', slot: 'both', category: 'toy',
    bonus: { type: 'minerEfficiency', value: 14, desc: '挖矿效率 +14%' }, set: 'ling_mine', source: 'fairy' },
  { id: 'ling_gem_display', name: '灵晶陈列架', icon: 'cosmetic/fairy/cos_ling_gem_display', rarity: 'epic', slot: 'both', category: 'hanging',
    bonus: { type: 'minerEfficiency', value: 22, desc: '挖矿效率 +22%' }, set: 'ling_mine', source: 'fairy' },
  { id: 'ling_crystal_throne', name: '灵晶王座', icon: 'cosmetic/fairy/cos_ling_crystal_throne', rarity: 'legendary', slot: 'both', category: 'toy',
    bonus: { type: 'minerEfficiency', value: 34, desc: '挖矿效率 +34%' }, set: 'ling_mine', source: 'fairy' },
];

// ============================================================
// ★★★ 仙魔附魔外观（8 件 · 仙化 4 + 魔化 4）★★★
// ------------------------------------------------------------
// 附魔不是独立货架：把主庭院里已有的传说外观「仙化 / 魔化」改造，
// 成品仍放回墙面/院子格位生效。数据字段：
//   · enchantOf：改造前的主世界外观 id
//   · faction  ：fairy=仙化 / magic=魔化
//   · bonus2   ：第二属性（CosmeticSystem.getBonus 会一并累加）
//   · 成品没有 recipe，因此不会出现在主世界「合成」页
// ============================================================
const ENCHANT_ITEMS = [
  // === 仙化（仙界线）===
  { id: 'enf_jade_sanctuary', name: '瑶池仙踪', icon: 'cosmetic/enchant/cos_enf_jade_sanctuary',
    rarity: 'legendary', slot: 'both', category: 'toy', faction: 'fairy', enchantOf: 'jade_sanctuary', source: 'enchant',
    bonus: { type: 'gardenGrowth', value: 68, desc: '花园生长 +68%' },
    bonus2: { type: 'lingPlantYield', value: 40, desc: '灵植产出 +40%' } },
  { id: 'enf_glass_greenhouse', name: '太虚灵圃', icon: 'cosmetic/enchant/cos_enf_glass_greenhouse',
    rarity: 'legendary', slot: 'both', category: 'toy', faction: 'fairy', enchantOf: 'glass_greenhouse', source: 'enchant',
    bonus: { type: 'gardenGrowth', value: 70, desc: '花园生长 +70%' },
    bonus2: { type: 'scoreRate', value: 22, desc: '猫草产出 +22%' } },
  { id: 'enf_crystal_throne', name: '灵霄宝座', icon: 'cosmetic/enchant/cos_enf_crystal_throne',
    rarity: 'legendary', slot: 'both', category: 'toy', faction: 'fairy', enchantOf: 'crystal_throne', source: 'enchant',
    bonus: { type: 'minerEfficiency', value: 68, desc: '挖矿效率 +68%' },
    bonus2: { type: 'lingOreYield', value: 40, desc: '灵蕴产出 +40%' } },
  { id: 'enf_balloon_basket', name: '云海仙舟', icon: 'cosmetic/enchant/cos_enf_balloon_basket',
    rarity: 'legendary', slot: 'both', category: 'hanging', faction: 'fairy', enchantOf: 'balloon_basket', source: 'enchant',
    bonus: { type: 'exploreReward', value: 66, desc: '探索奖励 +66%' },
    bonus2: { type: 'fairyExploreYield', value: 30, desc: '历练产量 +30%' } },

  // === 魔化（魔法学院线）===
  { id: 'enm_starry_wizard_hat', name: '星蚀巫冠', icon: 'cosmetic/enchant/cos_enm_starry_wizard_hat',
    rarity: 'legendary', slot: 'both', category: 'hanging', faction: 'magic', enchantOf: 'starry_wizard_hat', source: 'enchant',
    bonus: { type: 'clickValue', value: 70, desc: '点击值 +70%' },
    bonus2: { type: 'buyCrit', value: 15, desc: '购猫暴击 +15%' } },
  { id: 'enm_rune_circle', name: '深渊法阵', icon: 'cosmetic/enchant/cos_enm_rune_circle',
    rarity: 'legendary', slot: 'both', category: 'toy', faction: 'magic', enchantOf: 'rune_circle', source: 'enchant',
    bonus: { type: 'mutationRate', value: 56, desc: '变异率 +56%' },
    bonus2: { type: 'magicPlantYield', value: 35, desc: '魔药产量 +35%' } },
  { id: 'enm_philosopher_stone', name: '炼狱点金石', icon: 'cosmetic/enchant/cos_enm_philosopher_stone',
    rarity: 'legendary', slot: 'both', category: 'toy', faction: 'magic', enchantOf: 'philosopher_stone', source: 'enchant',
    bonus: { type: 'clickValue', value: 75, desc: '点击值 +75%' },
    bonus2: { type: 'synthDiscount', value: 20, desc: '合成折耗 +20%' } },
  { id: 'enm_treasure_basin', name: '虚空聚宝盆', icon: 'cosmetic/enchant/cos_enm_treasure_basin',
    rarity: 'legendary', slot: 'both', category: 'toy', faction: 'magic', enchantOf: 'treasure_basin', source: 'enchant',
    bonus: { type: 'scoreRate', value: 72, desc: '猫草产出 +72%' },
    bonus2: { type: 'parkBonus', value: 20, desc: '游乐园加成 +20%' } },
];
COSMETIC_ITEMS.push(...ENCHANT_ITEMS);

// ============================================================
// ★★★ 魔器外观（魔法学院套装 · 8 件）★★★
// ------------------------------------------------------------
// 来源不是普通合成，而是「魔器坊」(MagicCraftSystem)：
//   消耗主庭院对应的「园艺物语 / 深海矿工」外观 1 件 + 魔药产物 + 魔矿矿石 + 魔晶。
// 和灵器一样没有独立架子：放回主庭院墙面/院子格位才生效。
//   · 单件加成走魔法产线口径：魔药生长(magicPlantSpeed) / 魔矿开采(magicOreRate)
//   · 套装加成走魔法产量口径：magicPlantYield / magicOreYield
//   · source:'magic' 供内容完整性校验器确认「每件外观都有产出方」
//   · 图标暂用 magicitem/<id> 占位，缺图时各面板自动回退「?」，不阻塞显示
// ============================================================
const MAGIC_CRAFT_ITEMS = [
  // === 魔器 · 魔药线（园艺物语升阶）===
  { id: 'herb_pot', name: '影苔陶盆', icon: 'magicitem/herb_pot', rarity: 'common', slot: 'both', category: 'toy',
    bonus: { type: 'magicPlantSpeed', value: 8, desc: '魔药生长 +8%' }, set: 'magic_herb', source: 'magic' },
  { id: 'blood_trellis', name: '血铃花架', icon: 'magicitem/blood_trellis', rarity: 'rare', slot: 'both', category: 'hanging',
    bonus: { type: 'magicPlantSpeed', value: 14, desc: '魔药生长 +14%' }, set: 'magic_herb', source: 'magic' },
  { id: 'void_fountain', name: '虚空蝶泉', icon: 'magicitem/void_fountain', rarity: 'epic', slot: 'both', category: 'toy',
    bonus: { type: 'magicPlantSpeed', value: 22, desc: '魔药生长 +22%' }, set: 'magic_herb', source: 'magic' },
  { id: 'chaos_greenhouse', name: '混沌魔圃', icon: 'magicitem/chaos_greenhouse', rarity: 'legendary', slot: 'both', category: 'toy',
    bonus: { type: 'magicPlantSpeed', value: 34, desc: '魔药生长 +34%' }, set: 'magic_herb', source: 'magic' },

  // === 魔器 · 魔矿线（深海矿工升阶）===
  { id: 'dust_lantern', name: '影砂引灯', icon: 'magicitem/dust_lantern', rarity: 'common', slot: 'both', category: 'hanging',
    bonus: { type: 'magicOreRate', value: 8, desc: '魔矿开采 +8%' }, set: 'magic_mine', source: 'magic' },
  { id: 'iron_cart', name: '血铁矿车', icon: 'magicitem/iron_cart', rarity: 'rare', slot: 'both', category: 'toy',
    bonus: { type: 'magicOreRate', value: 14, desc: '魔矿开采 +14%' }, set: 'magic_mine', source: 'magic' },
  { id: 'crystal_display', name: '虚晶陈列架', icon: 'magicitem/crystal_display', rarity: 'epic', slot: 'both', category: 'hanging',
    bonus: { type: 'magicOreRate', value: 22, desc: '魔矿开采 +22%' }, set: 'magic_mine', source: 'magic' },
  { id: 'chaos_throne', name: '混沌王座', icon: 'magicitem/chaos_throne', rarity: 'legendary', slot: 'both', category: 'toy',
    bonus: { type: 'magicOreRate', value: 34, desc: '魔矿开采 +34%' }, set: 'magic_mine', source: 'magic' },
];
COSMETIC_ITEMS.push(...MAGIC_CRAFT_ITEMS);

// ============================================================
// ★★★ 仙魔普通外观胚（每界 4 件：灵植/魔药 A、B + 灵矿/魔矿 A、B）★★★
// ------------------------------------------------------------
// 来源：灵器坊 / 魔器坊的「器胚」分页，普通品质，可装备也可当材料。
// 合成链：A → B → 本界成品（B 是成品配方的必需材料之一）。
// 不进套装；图标暂用主世界同系外观占位，缺图自动回退「?」。
// ============================================================
const FORGE_COMMON_ITEMS = [
  // === 仙界器胚 ===
  { id: 'ling_herb_a', name: '灵植初胚', icon: 'cosmetic/fairy/cos_ling_herb_a', fallbackIcon: 'cosmetic/common/cos_dew_pot', rarity: 'common', slot: 'both', category: 'toy',
    bonus: { type: 'gardenGrowth', value: 6, desc: '花园生长 +6%' }, source: 'fairy' },
  { id: 'ling_herb_b', name: '灵植精胚', icon: 'cosmetic/fairy/cos_ling_herb_b', fallbackIcon: 'cosmetic/rare/cos_vine_trellis', rarity: 'common', slot: 'both', category: 'toy',
    bonus: { type: 'gardenGrowth', value: 9, desc: '花园生长 +9%' }, source: 'fairy' },
  { id: 'ling_ore_a', name: '灵矿初胚', icon: 'cosmetic/fairy/cos_ling_ore_a', fallbackIcon: 'cosmetic/common/cos_miner_lantern', rarity: 'common', slot: 'both', category: 'hanging',
    bonus: { type: 'minerEfficiency', value: 6, desc: '挖矿效率 +6%' }, source: 'fairy' },
  { id: 'ling_ore_b', name: '灵矿精胚', icon: 'cosmetic/fairy/cos_ling_ore_b', fallbackIcon: 'cosmetic/rare/cos_brass_cart', rarity: 'common', slot: 'both', category: 'hanging',
    bonus: { type: 'minerEfficiency', value: 9, desc: '挖矿效率 +9%' }, source: 'fairy' },

  // === 魔界器胚 ===
  { id: 'mg_herb_a', name: '魔药初胚', icon: 'cosmetic/magic/cos_mg_herb_a', rarity: 'common', slot: 'both', category: 'toy',
    bonus: { type: 'magicPlantSpeed', value: 6, desc: '魔药生长 +6%' }, source: 'magic' },
  { id: 'mg_herb_b', name: '魔药精胚', icon: 'cosmetic/magic/cos_mg_herb_b', rarity: 'common', slot: 'both', category: 'toy',
    bonus: { type: 'magicPlantSpeed', value: 9, desc: '魔药生长 +9%' }, source: 'magic' },
  { id: 'mg_ore_a', name: '魔矿初胚', icon: 'cosmetic/magic/cos_mg_ore_a', rarity: 'common', slot: 'both', category: 'hanging',
    bonus: { type: 'magicOreRate', value: 6, desc: '魔矿开采 +6%' }, source: 'magic' },
  { id: 'mg_ore_b', name: '魔矿精胚', icon: 'cosmetic/magic/cos_mg_ore_b', rarity: 'common', slot: 'both', category: 'hanging',
    bonus: { type: 'magicOreRate', value: 9, desc: '魔矿开采 +9%' }, source: 'magic' },
];
COSMETIC_ITEMS.push(...FORGE_COMMON_ITEMS);

// 外观背包面板布局(背包展示 + 外观合成 + 材料库存)
// 面板内不装备：外观只入背包，玩家选中后在庭院自由放置(挂饰上墙/玩具进院子)
const LAYOUT_COSMETIC = {
  // 全屏遮罩
  card: { x: 80, y: 100, w: 560, h: 1080 },
  title: { x: 360, y: 140, fontSize: 32 },
  // 分类标签(背包/合成/材料)——y下移避开关闭按钮，tabW缩短避开右侧关闭按钮
  tabs: { y: 210, h: 40, fontSize: 20, items: ['背包', '合成', '材料', '附魔'] },
  // 内容视口：背包网格与合成列表共用，超出部分滚动查看(拖动列表)
  view: { y: 270, h: 760 },
  // 滚动条(视口右侧细条，说明可滚动)
  scroll: { x: 636, w: 6, minThumb: 32 },
  // 背包网格(4列×N行，纯展示已收集外观，点击选中后放置)——随标签下移
  grid: { x: 100, y: 270, cols: 4, cellW: 110, cellH: 130, gap: 10 },
  // 合成配方列表(每行：图标+名称+材料需求+加成+合成按钮；数量多时滚动)
  // y 表示配方列表视口起点(产线栏固定在上方，不随列表滚动)
  synth: {
    x: 100, y: 448, rowW: 520, rowH: 96, gap: 10,
    iconSize: 64, nameFS: 20, matFS: 16,
    btn: { w: 96, h: 44, fontSize: 20 },   // 行内右侧"合成/升级"按钮
  },
  // 合成页产线栏(固定顶部)：标题 + 槽位卡(进行中/空闲/未解锁) + 提示行
  queue: {
    // 卡片加高：给「看广告 / 花铃铛币」两行大按钮留出整行宽度，避免挤成 10 号小字
    y: 272, titleY: 288, cardY: 300, cardH: 144, cardW: 168, gap: 8,
    hintY: 460,
  },
  // 配方列表视口(产线栏下方)
  list: { y: 480, h: 490 },
  // 材料页：顶部"种子转化"固定条 + 41 格材料网格(16 园艺 + 16 精炼 + 9 中间)
  herbs: {
    convertY: 274, btnY: 306, btnH: 42, btnGap: 8, btnW: 124,
    gridY: 368,
  },
  // 加成总览(底部，显示当前装饰提供的加成)
  bonus: { y: 1040, fontSize: 16 },
  // 底部广告按钮(背包界面下方；看广告免费获得一件外观，领取后不再显示)
  adBtn: { x: 180, y: 1060, w: 360, h: 56, fontSize: 22 },
  closeBtn: { x: 535, y: 104, w: 96, h: 96, fontSize: 48 },
  // 空背包引导：提示获取途径，四个入口可点击直达(合成 / 交易中心 / 看广告领外观 / 铃铛币直接领)
  empty: {
    textY: 368, textFS: 24,      // "背包空空如也"
    tipY: 410, tipFS: 17,        // 引导语
    linkY: 468, linkH: 48, linkGap: 12, linkFS: 19,  // 四个可点击入口
    hintY: 556, hintFS: 15,      // 底部说明
    links: [
      { id: 'synth', label: '合成',         w: 88 },
      { id: 'trade', label: '喵星交易中心', w: 146 },
      { id: 'ad',    label: '📺 看广告领外观', w: 148 },
      { id: 'ad_coin', label: '🪙8 直接领',  w: 108 },
    ],
  },
  // 拖动判定：位移超过此像素视为滚动，不触发点击
  dragSlop: 8,
};

// 外观放置位置：按底图透视画成平行四边形（4 顶点，世界坐标）
//   · 世界坐标口径：底图 2560×1440 按高铺满 → 世界高 1280，源图坐标 × 0.8889
//   · quad：四顶点顺时针；cx/cy：格位正中(道具固定摆正中)；size：道具图标基准尺寸
//   · unlock:'rebirth' = 需完成一次转生(进入二周目)才解锁
//   · 地面 yard：院内 2 格直接解锁 + 院外 2 格(二周目)；挂件只在 wall，不触发猫咪互动
//   · 墙面 wall：左侧 2 格(二周目) + 右侧 2 格直接解锁
const LAYOUT_COSMETIC_SLOTS = {
  wall: [
    // 后排围栏·左(靠房子)：二周目解锁
    { quad: [[622, 182], [686, 169], [691, 280], [624, 293]], cx: 655, cy: 231, size: 78, unlock: 'rebirth' },
    { quad: [[733, 169], [836, 151], [843, 267], [738, 280]], cx: 788, cy: 217, size: 92, unlock: 'rebirth' },
    // 后排围栏·右：直接解锁
    { quad: [[1010, 182], [1093, 169], [1099, 267], [1013, 277]], cx: 1054, cy: 224, size: 88 },
    { quad: [[1108, 218], [1173, 206], [1178, 302], [1113, 313]], cx: 1143, cy: 260, size: 80 },
  ],
  yard: [
    // 院内 2 格：直接解锁(右侧草坪，开局需向右拖动查看)
    { quad: [[1023, 298], [1097, 408], [901, 428], [827, 318]], cx: 962, cy: 363, size: 123 },
    { quad: [[978, 477], [1043, 572], [874, 589], [809, 494]], cx: 926, cy: 533, size: 108 },
    // 院外 2 格：二周目解锁(围栏外草地，靠近底部)
    { quad: [[849, 937], [944, 1076], [695, 1101], [600, 962]], cx: 772, cy: 1019, size: 156, unlock: 'rebirth' },
    { quad: [[665, 967], [766, 1116], [499, 1143], [398, 994]], cx: 582, cy: 1055, size: 168, unlock: 'rebirth' },
    // 房屋门前草坪：最早解锁的格位(door 标记)，开局即可用；测试模式 100% 刷猫互动
    // 位置在「房子台阶」与「前段围栏/大门」之间的空旷草地；格位压扁收窄，
    // 使四角锚点更聚拢，且猫咪不会顶到房屋木台或前段围栏
    { quad: [[545, 654], [594, 702], [465, 718], [416, 670]], cx: 505, cy: 686, size: 105, door: true },
  ],
};

// 装备槽位容量(与 LAYOUT_COSMETIC_SLOTS 一一对应)
// 解锁规则不再按天数：普通格直接可用，unlock:'rebirth' 的格需完成一次转生(二周目)
const COSMETIC_CONFIG = {
  MAX_EQUIP_PER_SLOT: 4,        // 兼容旧字段(实际容量以 SLOT_COUNT 为准)
  SLOT_COUNT: { wall: 4, yard: 5 },
  SAVE_KEY: 'douyin_bzm_cosmetic',
  SYNTH_UNLOCK_TYPE: 2,         // 外观合成解锁条件：拥有白猫妹妹(type=2)
};

// ============================================================
// ★★★ 仙魔附魔（外观改造 · 三阶段长线）★★★
// ------------------------------------------------------------
// 难度锚：主场景最难外观 = 传说外观（合成 12 小时 + 月华/星辉/矿层材料）。
// 附魔 = 传说外观做胚子，再叠加「6h + 10h + 12h = 28h」三段炼制，是主场景难度的 2.3 倍；
// 难度不靠堆数值，而来自：
//   ① 三阶段分别要材料，每阶段都要单独凑齐；
//   ② 材料横跨主世界（星辉核心）+ 本世界高阶灵植/魔药 + 高阶灵矿/魔矿 + 世界货币；
//   ③ 每件还要额外吃一件史诗/传说重复件当「祭品」；
//   ④ 解锁要求高周目（闭关次数）+ 本世界高阶猫。
// 一次只能附魔一件（MAX_JOBS=1），未凑齐下一阶段材料时炉子停在「待补料」。
// ============================================================
const ENCHANT_CONFIG = {
  SAVE_KEY: 'douyin_bzm_enchant',
  MAX_JOBS: 1,
  // 三段炼制基础耗时（秒）：6h / 10h / 12h，合计 28h
  STAGES: [
    { key: 'open',   name: '开灵', seconds: 21600 },
    { key: 'forge',  name: '重铸', seconds: 36000 },
    { key: 'infuse', name: '注灵', seconds: 43200 },
  ],
  FACTIONS: {
    fairy: { id: 'fairy', name: '仙化', currencyName: '灵石', color: '#4E8C6A' },
    magic: { id: 'magic', name: '魔化', currencyName: '魔晶', color: '#8A5BC0' },
  },
  // 每件：base=主世界胚子；stages=三阶段消耗（字段：mats 主世界材料 / plants 灵植或魔药 /
  //   ores 灵矿或魔矿 / cosmetics 祭品重复件 / stones 灵石或魔晶）
  RECIPES: [
    // === 仙化 ===
    { id: 'enf_jade_sanctuary', item: 'enf_jade_sanctuary', name: '瑶池仙踪', faction: 'fairy',
      base: 'jade_sanctuary', unlock: { catType: 13, rebirths: 2 },
      stages: [
        { mats: { star_core: 30 }, plants: { ling_fruit: 12 }, ores: { ore_void: 20 }, stones: 1500 },
        { mats: { star_core: 20 }, plants: { ling_bough: 24 }, ores: { ore_chaos: 36 }, cosmetics: { butterfly_fountain: 1 }, stones: 3000 },
        { mats: { star_core: 20 }, plants: { ling_fruit: 30 }, ores: { ore_void: 50 }, stones: 6000 },
      ] },
    { id: 'enf_glass_greenhouse', item: 'enf_glass_greenhouse', name: '太虚灵圃', faction: 'fairy',
      base: 'glass_greenhouse', unlock: { catType: 14, rebirths: 3 },
      stages: [
        { mats: { star_core: 30 }, plants: { ling_fruit: 15 }, ores: { ore_void: 22 }, stones: 1800 },
        { mats: { star_core: 24 }, plants: { ling_bough: 28 }, ores: { ore_chaos: 40 }, cosmetics: { butterfly_fountain: 1 }, stones: 3600 },
        { mats: { star_core: 24 }, plants: { ling_fruit: 36 }, ores: { ore_void: 56 }, stones: 7200 },
      ] },
    { id: 'enf_crystal_throne', item: 'enf_crystal_throne', name: '灵霄宝座', faction: 'fairy',
      base: 'crystal_throne', unlock: { catType: 15, rebirths: 3 },
      stages: [
        { mats: { star_core: 30 }, plants: { ling_fruit: 15 }, ores: { ore_void: 24 }, stones: 1800 },
        { mats: { star_core: 24 }, plants: { ling_bough: 28 }, ores: { ore_chaos: 42 }, cosmetics: { gem_display: 1 }, stones: 3600 },
        { mats: { star_core: 24 }, plants: { ling_fruit: 36 }, ores: { ore_void: 60 }, stones: 7200 },
      ] },
    { id: 'enf_balloon_basket', item: 'enf_balloon_basket', name: '云海仙舟', faction: 'fairy',
      base: 'balloon_basket', unlock: { catType: 16, rebirths: 4 },
      stages: [
        { mats: { star_core: 36 }, plants: { ling_fruit: 18 }, ores: { ore_void: 26 }, stones: 2400 },
        { mats: { star_core: 28 }, plants: { ling_bough: 32 }, ores: { ore_chaos: 48 }, cosmetics: { starlit_tent: 1 }, stones: 4800 },
        { mats: { star_core: 28 }, plants: { ling_fruit: 42 }, ores: { ore_void: 66 }, stones: 9000 },
      ] },

    // === 魔化 ===
    { id: 'enm_starry_wizard_hat', item: 'enm_starry_wizard_hat', name: '星蚀巫冠', faction: 'magic',
      base: 'starry_wizard_hat', unlock: { catType: 18, rebirths: 3 },
      stages: [
        { mats: { star_core: 30 }, plants: { herb_chaos: 12 }, ores: { ore_marrow: 20 }, stones: 1500 },
        { mats: { star_core: 20 }, plants: { herb_void: 24 }, ores: { ore_crystal: 36 }, cosmetics: { rune_circle: 1 }, stones: 3000 },
        { mats: { star_core: 20 }, plants: { herb_chaos: 30 }, ores: { ore_marrow: 50 }, stones: 6000 },
      ] },
    { id: 'enm_rune_circle', item: 'enm_rune_circle', name: '深渊法阵', faction: 'magic',
      base: 'rune_circle', unlock: { catType: 19, rebirths: 3 },
      stages: [
        { mats: { star_core: 30 }, plants: { herb_chaos: 15 }, ores: { ore_marrow: 22 }, stones: 1800 },
        { mats: { star_core: 24 }, plants: { herb_void: 28 }, ores: { ore_crystal: 40 }, cosmetics: { floating_spellbook: 1 }, stones: 3600 },
        { mats: { star_core: 24 }, plants: { herb_chaos: 36 }, ores: { ore_marrow: 56 }, stones: 7200 },
      ] },
    { id: 'enm_philosopher_stone', item: 'enm_philosopher_stone', name: '炼狱点金石', faction: 'magic',
      base: 'philosopher_stone', unlock: { catType: 20, rebirths: 4 },
      stages: [
        { mats: { star_core: 30 }, plants: { herb_chaos: 15 }, ores: { ore_marrow: 24 }, stones: 1800 },
        { mats: { star_core: 24 }, plants: { herb_void: 28 }, ores: { ore_crystal: 42 }, cosmetics: { alchemist_scale: 1 }, stones: 3600 },
        { mats: { star_core: 24 }, plants: { herb_chaos: 36 }, ores: { ore_marrow: 60 }, stones: 7200 },
      ] },
    { id: 'enm_treasure_basin', item: 'enm_treasure_basin', name: '虚空聚宝盆', faction: 'magic',
      base: 'treasure_basin', unlock: { catType: 21, rebirths: 5 },
      stages: [
        { mats: { star_core: 36 }, plants: { herb_chaos: 18 }, ores: { ore_marrow: 26 }, stones: 2400 },
        { mats: { star_core: 28 }, plants: { herb_void: 32 }, ores: { ore_crystal: 48 }, cosmetics: { fortune_toad: 1 }, stones: 4800 },
        { mats: { star_core: 28 }, plants: { herb_chaos: 42 }, ores: { ore_marrow: 66 }, stones: 9000 },
      ] },
  ],
};

// ============================================================
// ★★★ 新势力访问（仙/魔来客 + 反派喵）· 功能预设 ★★★
// ------------------------------------------------------------
// 用户当前只要「能跑通、可扩展」的预设，视觉与文案留到下一轮设计。
// 数据结构：
//   · faction / world：来客所属世界（fairy / magic）
//   · kind：good=正面来客（给本世界固有资源 + 正向 buff）
//           villain=反派（给资源，但附带负面 buff，例如猫草产出 -25%、花园生长 +40%）
//   · grant：一次性资源（stones/plants/ores 或 mana/herbs/ores）
//   · buffs：[{ type, value, dur, label }]，value 可正可负，统一走 BuffSystem
// 触发：由 FactionVisitSystem.roll() 按当前阵营 + 冷却 + 权重抽取，结果进 pending，
//   玩家接受后结算；拒绝则只清掉本次来访。视觉与入口等后续设计再接。
// ============================================================
const FACTION_VISIT_CONFIG = {
  SAVE_KEY: 'douyin_bzm_faction_visit',
  SPAWN_ENABLED: true,
  INTERVAL_HOURS: 4,          // 两次来访最小间隔
  MAX_PENDING: 1,
  GUESTS: [
    { id: 'guest_lingxiao', name: '凌霄仙使', world: 'fairy', kind: 'good', weight: 30,
      grant: { stones: 300, plants: { ling_dew: 6 }, ores: { ore_cloud: 4 } },
      buffs: [{ type: 'fairyPlantSpeed', value: 20, dur: 1800, label: '灵植生长' }],
      lines: ['云端来的信使，带来一袋灵石与几株灵草。'] },
    { id: 'guest_yuegong', name: '月宫猫仙', world: 'fairy', kind: 'good', weight: 20,
      grant: { stones: 240, ores: { ore_star: 3 } },
      buffs: [{ type: 'lingOreYield', value: 25, dur: 1800, label: '灵蕴产出' }],
      lines: ['月华落在灵脉上，今夜矿脉格外丰盈。'] },
    { id: 'guest_contract', name: '契灵魔喵', world: 'magic', kind: 'good', weight: 30,
      grant: { stones: 300, plants: { herb_shade: 6 }, ores: { ore_dust: 4 } },
      buffs: [{ type: 'magicPlantSpeed', value: 20, dur: 1800, label: '魔药生长' }],
      lines: ['它把魔药田的契约续了一页，药香更浓了。'] },
    { id: 'guest_eclipse', name: '星蚀女巫', world: 'magic', kind: 'good', weight: 20,
      grant: { stones: 240, ores: { ore_iron: 3 } },
      buffs: [{ type: 'magicOreRate', value: 25, dur: 1800, label: '魔矿开采' }],
      lines: ['她借走一块魔晶，还回一条更亮的矿脉。'] },
    { id: 'guest_modao', name: '魔道喵', world: 'fairy', kind: 'villain', weight: 15,
      grant: { stones: 200, ores: { ore_star: 2 } },
      buffs: [
        { type: 'scoreRate', value: -25, dur: 3600, label: '猫草产出' },
        { type: 'gardenGrowth', value: 40, dur: 3600, label: '花园生长' },
      ],
      lines: ['它丢下一袋灵石，顺手把猫草的运势借走了。'] },
    { id: 'guest_heimo', name: '黑魔法喵', world: 'magic', kind: 'villain', weight: 15,
      grant: { stones: 200, ores: { ore_iron: 2 } },
      buffs: [
        { type: 'scoreRate', value: -25, dur: 3600, label: '猫草产出' },
        { type: 'magicPlantYield', value: 35, dur: 3600, label: '魔药产量' },
      ],
      lines: ['它在契约背面添了一行小字：以猫草换药力。'] },
  ],
};

// ============================================================
// ★★★ 灵器套装（仙界产线 · 主庭院格位生效）★★★
// ------------------------------------------------------------
// 灵器没有独立架子：和普通外观一样放进主庭院「墙面 / 院子」格位才生效。
//   · 单件加成：写在 COSMETIC_ITEMS[].bonus，直接并入 CosmeticSystem.getBonus
//   · 套装加成：同 set 的灵器在已装备格位里凑够 need 件 → 追加 bonuses[].value
//   · 加成类型：lingPlantYield(灵植产出) / lingOreYield(灵蕴产出)，
//     分别由 FairyGardenSystem / FairyMineSystem 读取
// ============================================================
const COSMETIC_SETS = [
  {
    id: 'ling_garden', name: '灵植圣域', line: 'garden',
    desc: '云露灵草养出的四件灵植器，凑齐则灵田自生。',
    items: ['ling_dew_pot', 'ling_vine_trellis', 'ling_butterfly_fountain', 'ling_glass_greenhouse'],
    bonuses: [
      { need: 2, type: 'lingPlantYield', value: 12, desc: '灵植产出 +12%' },
      { need: 4, type: 'lingPlantYield', value: 30, desc: '灵植产出 +30%' },
    ],
  },
  {
    id: 'ling_mine', name: '灵蕴宝库', line: 'mine',
    desc: '星陨灵铁打出的四件灵蕴器，凑齐则矿脉自涌。',
    items: ['ling_miner_lantern', 'ling_brass_cart', 'ling_gem_display', 'ling_crystal_throne'],
    bonuses: [
      { need: 2, type: 'lingOreYield', value: 12, desc: '灵蕴产出 +12%' },
      { need: 4, type: 'lingOreYield', value: 30, desc: '灵蕴产出 +30%' },
    ],
  },
  // === 魔器套装（魔法学院产线 · 同样放回主庭院格位生效）===
  {
    id: 'magic_herb', name: '魔药秘境', line: 'garden',
    desc: '魔器坊炼出的四件魔药器，凑齐则药田自生。',
    items: ['herb_pot', 'blood_trellis', 'void_fountain', 'chaos_greenhouse'],
    bonuses: [
      { need: 2, type: 'magicPlantYield', value: 12, desc: '魔药产量 +12%' },
      { need: 4, type: 'magicPlantYield', value: 30, desc: '魔药产量 +30%' },
    ],
  },
  {
    id: 'magic_mine', name: '魔矿宝库', line: 'mine',
    desc: '魔器坊炼出的四件魔矿器，凑齐则矿脉自涌。',
    items: ['dust_lantern', 'iron_cart', 'crystal_display', 'chaos_throne'],
    bonuses: [
      { need: 2, type: 'magicOreYield', value: 12, desc: '魔矿产量 +12%' },
      { need: 4, type: 'magicOreYield', value: 30, desc: '魔矿产量 +30%' },
    ],
  },
];

// ============================================================
// ★★★ 仙界产线加成口径（第三版·修为天赋树）★★★
// ------------------------------------------------------------
// 灵植/灵蕴/灵器/历练的速度与产量不再直接读「天赋等级总和」：
// 统一由 gm.getTotalBonus(type) 汇总「修为天赋树 + 灵识研发」，
// 具体数值见 REBIRTH_CONFIG.branches 的仙界层与 FAIRY_RESEARCH_CONFIG。
// ============================================================

// ============================================================
// ★★★ 灵植（仙界花园 · 灵力经济）★★★
// ------------------------------------------------------------
// 4 块灵田 + 4 个灵植品种(rank 越高越慢、越贵、产量越高)。
// 灵力经济：播种一次性扣 plantCost；生长期间每秒扣 upkeep 灵石，
//   灵石耗尽立即停耕(进度冻结)，补足灵石后继续。
// 生长速度吃「修为 + 灵识(灵植·催生诀) + 花园生长(灵器/道法)」；
// 产量吃「修为 + 灵识(灵植·丰实诀) + lingPlantYield 套装」。
// ============================================================
const FAIRY_GARDEN_CONFIG = {
  SAVE_KEY: 'douyin_bzm_fairy_garden',
  PLOT_COUNT: 4,
  // 灵植精炼：同系内 3 株低阶 → 1 株下一阶(在库存条上点一下即可)
  REFINE_RATE: 3,
  // 两系灵植：main 主系(原有 4 阶) + sub 副系(新增 4 阶)，两系各 4 阶、同阶参数一致。
  // 副系图标先沿用主系占位，后续补图只换 icon 即可。
  SPECIES: [
    { key: 'ling_dew',    name: '云露灵草', family: 'main', rank: 1, icon: 'fairyplant/ling_dew',
      plantCost: 8,   upkeep: 0.3, grow: 45,  yield: 2 },
    { key: 'ling_frost',  name: '星霜灵花', family: 'main', rank: 2, icon: 'fairyplant/ling_frost',
      plantCost: 24,  upkeep: 0.9, grow: 90,  yield: 5 },
    { key: 'ling_bough',  name: '玄木灵枝', family: 'main', rank: 3, icon: 'fairyplant/ling_bough',
      plantCost: 70,  upkeep: 2.5, grow: 240, yield: 12 },
    { key: 'ling_fruit',  name: '太素灵果', family: 'main', rank: 4, icon: 'fairyplant/ling_fruit',
      plantCost: 200, upkeep: 6,   grow: 600, yield: 30 },
    { key: 'ling_moss',   name: '玉髓灵苔', family: 'sub',  rank: 1, icon: 'fairyplant/ling_moss',
      fallback: 'fairyplant/ling_dew',
      plantCost: 8,   upkeep: 0.3, grow: 45,  yield: 2 },
    { key: 'ling_lotus',  name: '碧波灵莲', family: 'sub',  rank: 2, icon: 'fairyplant/ling_lotus',
      fallback: 'fairyplant/ling_frost',
      plantCost: 24,  upkeep: 0.9, grow: 90,  yield: 5 },
    { key: 'ling_bamboo', name: '青筠灵竹', family: 'sub',  rank: 3, icon: 'fairyplant/ling_bamboo',
      fallback: 'fairyplant/ling_bough',
      plantCost: 70,  upkeep: 2.5, grow: 240, yield: 12 },
    { key: 'ling_peach',  name: '九霄灵桃', family: 'sub',  rank: 4, icon: 'fairyplant/ling_peach',
      fallback: 'fairyplant/ling_fruit',
      plantCost: 200, upkeep: 6,   grow: 600, yield: 30 },
  ],
};

// ============================================================
// ★★★ 灵蕴（仙界矿脉 · 灵力经济）★★★
// ------------------------------------------------------------
// 4 条灵脉，每条只出对应的一种灵矿；解锁消耗灵石。
// 开采改为「开关式持续开采」：开启后每秒扣 upkeep 灵石、产 base 矿石，
//   灵石耗尽自动停采(开关保持开启，灵石回补后继续)。
// 每秒产出 = 灵脉 base × 镐子 mult × (1 + 修为 + 灵识 + lingOreYield/100)。
// ============================================================
const FAIRY_MINE_CONFIG = {
  SAVE_KEY: 'douyin_bzm_fairy_mine',
  // 灵蕴精炼：同系内 3 份低阶矿 → 1 份下一阶(在库存条上点一下即可)
  REFINE_RATE: 3,
  // 两系灵脉：main 主系(原有 4 条) + sub 副系(新增 4 条)，各 4 阶
  VEINS: [
    { id: 'vein_cloud',  name: '云母灵脉', ore: 'ore_cloud',  base: 0.15, upkeep: 0.4, unlockCost: 0   },
    { id: 'vein_star',   name: '星陨灵脉', ore: 'ore_star',   base: 0.35, upkeep: 1.0, unlockCost: 60  },
    { id: 'vein_chaos',  name: '太初灵脉', ore: 'ore_chaos',  base: 0.8,  upkeep: 2.5, unlockCost: 240 },
    { id: 'vein_void',   name: '太虚灵脉', ore: 'ore_void',   base: 2,    upkeep: 6,   unlockCost: 900 },
    { id: 'vein_jade',   name: '青玉灵脉', ore: 'ore_jade',   base: 0.15, upkeep: 0.4, unlockCost: 0   },
    { id: 'vein_silver', name: '流银灵脉', ore: 'ore_silver', base: 0.35, upkeep: 1.0, unlockCost: 120 },
    { id: 'vein_sun',    name: '曜日灵脉', ore: 'ore_sun',    base: 0.8,  upkeep: 2.5, unlockCost: 480 },
    { id: 'vein_sky',    name: '天穹灵脉', ore: 'ore_sky',    base: 2,    upkeep: 6,   unlockCost: 1800 },
  ],
  ORES: [
    { key: 'ore_cloud',  name: '云母灵砂', family: 'main', rank: 1, icon: 'fairyore/ore_cloud' },
    { key: 'ore_star',   name: '星陨灵铁', family: 'main', rank: 2, icon: 'fairyore/ore_star' },
    { key: 'ore_chaos',  name: '太初灵晶', family: 'main', rank: 3, icon: 'fairyore/ore_chaos' },
    { key: 'ore_void',   name: '太虚灵髓', family: 'main', rank: 4, icon: 'fairyore/ore_void' },
    { key: 'ore_jade',   name: '青玉灵矿', family: 'sub',  rank: 1, icon: 'fairyore/ore_jade', fallback: 'fairyore/ore_cloud' },
    { key: 'ore_silver', name: '流银灵矿', family: 'sub',  rank: 2, icon: 'fairyore/ore_silver', fallback: 'fairyore/ore_star' },
    { key: 'ore_sun',    name: '曜日灵矿', family: 'sub',  rank: 3, icon: 'fairyore/ore_sun', fallback: 'fairyore/ore_chaos' },
    { key: 'ore_sky',    name: '天穹灵矿', family: 'sub',  rank: 4, icon: 'fairyore/ore_sky', fallback: 'fairyore/ore_void' },
  ],
  PICK_TIERS: [
    { tier: 1, name: '竹镐',     mult: 1,   cost: 0 },
    { tier: 2, name: '灵木镐',   mult: 1.6, cost: 40 },
    { tier: 3, name: '星石镐',   mult: 2.5, cost: 200 },
    { tier: 4, name: '灵铁镐',   mult: 4,   cost: 800 },
    { tier: 5, name: '太初镐',   mult: 7,   cost: 3000 },
  ],
};

// ============================================================
// ★★★ 灵器坊（仙界合成 · 8 件灵器）★★★
// ------------------------------------------------------------
// 配方三件套：主世界胚子外观 1 件(未装备的重复件) + 灵植产物 + 灵蕴矿石 + 灵石。
// 解锁：需要对应仙界猫(type 12–16)已请到 + 修为(周目)门槛。
//   · 灵植线：散修喵(12)开凡器 / 丹修喵(13)开灵器 / 天骄(14)开玄器 / 大弟子(15)开仙器
//   · 灵蕴线：同阶共用同一只猫，但配方材料不同(灵器坊里按两列并列显示)
//   · 5 阶只用到 4 阶(太初道器留作后续扩展)
// ============================================================
const FAIRY_CRAFT_CONFIG = {
  SAVE_KEY: 'douyin_bzm_fairy_craft',
  // 4 个炉位并行炼制：基础 2 炉免费，另外 2 炉看广告逐个解锁
  // 材料在开炉时扣，离线也推进
  MAX_JOBS: 4,
  BASE_JOBS: 2,
  AD_JOBS: 2,
  TIERS: [
    { tier: 1, name: '凡器' }, { tier: 2, name: '灵器' }, { tier: 3, name: '玄器' },
    { tier: 4, name: '仙器' }, { tier: 5, name: '太初道器' },
  ],
  // 炼制基础耗时(秒)，旧字段保留给未写 seconds 的配方兜底
  TIER_SECONDS: { 1: 45, 2: 120, 3: 300, 4: 720, 5: 1800 },
  // 时间锚点(秒)：中间材 T1 1天 / T2 1天 / T3 1.5天 / T4 1.5天；普通外观胚 1天；成品 1天
  // 单件成品 23 炉日；4 炉并行(2 免费 + 2 广告)关键路径 7 天；只用免费 2 炉约 11.5~12.5 天
  MAT_SECONDS: { 1: 86400, 2: 86400, 3: 129600, 4: 129600 },
  COMMON_SECONDS: 86400,
  FINAL_SECONDS: 86400,
  // 8 种中间材(灵植线 4 阶 + 灵矿线 4 阶)，只存数量，不进主世界外观背包
  MATS: [
    { key: 'ling_herb_1', name: '灵植初材', line: 'garden', tier: 1, icon: 'fairymat/ling_herb_1', fallback: 'fairyplant/ling_dew' },
    { key: 'ling_herb_2', name: '灵植灵材', line: 'garden', tier: 2, icon: 'fairymat/ling_herb_2', fallback: 'fairyplant/ling_frost' },
    { key: 'ling_herb_3', name: '灵植玄材', line: 'garden', tier: 3, icon: 'fairymat/ling_herb_3', fallback: 'fairyplant/ling_bough' },
    { key: 'ling_herb_4', name: '灵植太素材', line: 'garden', tier: 4, icon: 'fairymat/ling_herb_4', fallback: 'fairyplant/ling_fruit' },
    { key: 'ling_ore_1',  name: '灵矿初材', line: 'mine',   tier: 1, icon: 'fairymat/ling_ore_1', fallback: 'fairyore/ore_cloud' },
    { key: 'ling_ore_2',  name: '灵矿灵材', line: 'mine',   tier: 2, icon: 'fairymat/ling_ore_2', fallback: 'fairyore/ore_star' },
    { key: 'ling_ore_3',  name: '灵矿玄材', line: 'mine',   tier: 3, icon: 'fairymat/ling_ore_3', fallback: 'fairyore/ore_chaos' },
    { key: 'ling_ore_4',  name: '灵矿太虚材', line: 'mine', tier: 4, icon: 'fairymat/ling_ore_4', fallback: 'fairyore/ore_void' },
  ],
  // 中间材配方：world 里是主世界辅料(crops 作物 / mats 精华与核心 / refined 精炼矿材 type)
  // 梯度：T2 吃 2×T1，T3 吃 2×T2，T4 吃 1×T3；一件成品每线共需 T1×4、T2×2、T3×1、T4×1
  MAT_RECIPES: [
    { id: 'ling_herb_1', kind: 'mat', name: '灵植初材', line: 'garden', tier: 1, seconds: 86400,
      plants: { ling_dew: 300, ling_moss: 300 },
      world: { crops: { mint: 40, wheat_tiger: 40, fluff: 40, grass_night: 40 } }, stones: 2000 },
    { id: 'ling_herb_2', kind: 'mat', name: '灵植灵材', line: 'garden', tier: 2, seconds: 86400,
      mats: { ling_herb_1: 2 }, plants: { ling_frost: 300, ling_lotus: 300 },
      world: { mats: { essr_mint_silver: 5, essr_rice_gold: 5, essr_fluff_pink: 5, essr_mush_blue: 5 } }, stones: 5000 },
    { id: 'ling_herb_3', kind: 'mat', name: '灵植玄材', line: 'garden', tier: 3, seconds: 129600,
      mats: { ling_herb_2: 2 }, plants: { ling_bough: 200, ling_bamboo: 200 },
      world: { mats: { ess2_mint: 1, ess2_grain: 1, ess2_bloom: 1, ess2_night: 1 } }, stones: 12000 },
    { id: 'ling_herb_4', kind: 'mat', name: '灵植太素材', line: 'garden', tier: 4, seconds: 129600,
      mats: { ling_herb_3: 1 }, plants: { ling_fruit: 1000, ling_peach: 1000 },
      world: { mats: { star_core: 5 } }, stones: 30000 },

    { id: 'ling_ore_1', kind: 'mat', name: '灵矿初材', line: 'mine', tier: 1, seconds: 86400,
      ores: { ore_cloud: 400, ore_jade: 400 },
      world: { refined: { 0: 20, 1: 20 } }, stones: 2000 },
    { id: 'ling_ore_2', kind: 'mat', name: '灵矿灵材', line: 'mine', tier: 2, seconds: 86400,
      mats: { ling_ore_1: 2 }, ores: { ore_star: 1600, ore_silver: 1600 },
      world: { refined: { 4: 30, 5: 30 } }, stones: 5000 },
    { id: 'ling_ore_3', kind: 'mat', name: '灵矿玄材', line: 'mine', tier: 3, seconds: 129600,
      mats: { ling_ore_2: 2 }, ores: { ore_chaos: 6000, ore_sun: 6000 },
      world: { refined: { 8: 40, 9: 40 } }, stones: 12000 },
    { id: 'ling_ore_4', kind: 'mat', name: '灵矿太虚材', line: 'mine', tier: 4, seconds: 129600,
      mats: { ling_ore_3: 1 }, ores: { ore_void: 40000, ore_sky: 40000 },
      world: { refined: { 12: 50, 13: 50 } }, stones: 30000 },
  ],
  // 4 件普通品质仙魔外观(可装备、也可当材料)：A → B → 成品
  COMMON_RECIPES: [
    { id: 'ling_herb_a', item: 'ling_herb_a', kind: 'common', name: '灵植初胚', line: 'garden', tier: 1, seconds: 86400,
      plants: { ling_dew: 100, ling_moss: 100 },
      world: { crops: { mint: 20, wheat_tiger: 20, fluff: 20, grass_night: 20 } }, stones: 1000 },
    { id: 'ling_herb_b', item: 'ling_herb_b', kind: 'common', name: '灵植精胚', line: 'garden', tier: 2, seconds: 86400,
      cosmetics: { ling_herb_a: 1 }, plants: { ling_frost: 100, ling_lotus: 100 },
      world: { mats: { essr_mint_silver: 3, essr_rice_gold: 3, essr_fluff_pink: 3, essr_mush_blue: 3 } }, stones: 3000 },
    { id: 'ling_ore_a', item: 'ling_ore_a', kind: 'common', name: '灵矿初胚', line: 'mine', tier: 1, seconds: 86400,
      ores: { ore_cloud: 100, ore_jade: 100 },
      world: { refined: { 0: 10, 1: 10 } }, stones: 1000 },
    { id: 'ling_ore_b', item: 'ling_ore_b', kind: 'common', name: '灵矿精胚', line: 'mine', tier: 2, seconds: 86400,
      cosmetics: { ling_ore_a: 1 }, ores: { ore_star: 400, ore_silver: 400 },
      world: { refined: { 4: 15, 5: 15 } }, stones: 3000 },
  ],
  // 成品配方：统一模板，只吃本界材料与中间材，严禁主世界直料
  // T4 灵植材×1 + T4 灵矿材×1 + 普通外观 B植×1 + 普通外观 B矿×1 + 两系 r4 植物各300 + 两系 r4 矿各5000 + 灵石50000
  RECIPES: [
    // === 灵植线 ===
    { id: 'ling_dew_pot', item: 'ling_dew_pot', kind: 'final', name: '灵露陶盆', tier: 1, line: 'garden',
      icon: 'fairyitem/ling_dew_pot', unlock: { catType: 12, rebirths: 1 }, seconds: 86400,
      mats: { ling_herb_4: 1, ling_ore_4: 1 }, cosmetics: { ling_herb_b: 1, ling_ore_b: 1 },
      plants: { ling_fruit: 300, ling_peach: 300 }, ores: { ore_void: 5000, ore_sky: 5000 }, stones: 50000 },
    { id: 'ling_vine_trellis', item: 'ling_vine_trellis', kind: 'final', name: '灵藤花架', tier: 2, line: 'garden',
      icon: 'fairyitem/ling_vine_trellis', unlock: { catType: 13, rebirths: 1 }, seconds: 86400,
      mats: { ling_herb_4: 1, ling_ore_4: 1 }, cosmetics: { ling_herb_b: 1, ling_ore_b: 1 },
      plants: { ling_fruit: 300, ling_peach: 300 }, ores: { ore_void: 5000, ore_sky: 5000 }, stones: 50000 },
    { id: 'ling_butterfly_fountain', item: 'ling_butterfly_fountain', kind: 'final', name: '灵蝶云泉', tier: 3, line: 'garden',
      icon: 'fairyitem/ling_butterfly_fountain', unlock: { catType: 14, rebirths: 2 }, seconds: 86400,
      mats: { ling_herb_4: 1, ling_ore_4: 1 }, cosmetics: { ling_herb_b: 1, ling_ore_b: 1 },
      plants: { ling_fruit: 300, ling_peach: 300 }, ores: { ore_void: 5000, ore_sky: 5000 }, stones: 50000 },
    { id: 'ling_glass_greenhouse', item: 'ling_glass_greenhouse', kind: 'final', name: '太虚灵圃', tier: 4, line: 'garden',
      icon: 'fairyitem/ling_glass_greenhouse', unlock: { catType: 15, rebirths: 3 }, seconds: 86400,
      mats: { ling_herb_4: 1, ling_ore_4: 1 }, cosmetics: { ling_herb_b: 1, ling_ore_b: 1 },
      plants: { ling_fruit: 300, ling_peach: 300 }, ores: { ore_void: 5000, ore_sky: 5000 }, stones: 50000 },

    // === 灵蕴线 ===
    { id: 'ling_miner_lantern', item: 'ling_miner_lantern', kind: 'final', name: '灵蕴引灯', tier: 1, line: 'mine',
      icon: 'fairyitem/ling_miner_lantern', unlock: { catType: 12, rebirths: 1 }, seconds: 86400,
      mats: { ling_herb_4: 1, ling_ore_4: 1 }, cosmetics: { ling_herb_b: 1, ling_ore_b: 1 },
      plants: { ling_fruit: 300, ling_peach: 300 }, ores: { ore_void: 5000, ore_sky: 5000 }, stones: 50000 },
    { id: 'ling_brass_cart', item: 'ling_brass_cart', kind: 'final', name: '灵铁矿车', tier: 2, line: 'mine',
      icon: 'fairyitem/ling_brass_cart', unlock: { catType: 13, rebirths: 1 }, seconds: 86400,
      mats: { ling_herb_4: 1, ling_ore_4: 1 }, cosmetics: { ling_herb_b: 1, ling_ore_b: 1 },
      plants: { ling_fruit: 300, ling_peach: 300 }, ores: { ore_void: 5000, ore_sky: 5000 }, stones: 50000 },
    { id: 'ling_gem_display', item: 'ling_gem_display', kind: 'final', name: '灵晶陈列架', tier: 3, line: 'mine',
      icon: 'fairyitem/ling_gem_display', unlock: { catType: 14, rebirths: 2 }, seconds: 86400,
      mats: { ling_herb_4: 1, ling_ore_4: 1 }, cosmetics: { ling_herb_b: 1, ling_ore_b: 1 },
      plants: { ling_fruit: 300, ling_peach: 300 }, ores: { ore_void: 5000, ore_sky: 5000 }, stones: 50000 },
    { id: 'ling_crystal_throne', item: 'ling_crystal_throne', kind: 'final', name: '灵晶王座', tier: 4, line: 'mine',
      icon: 'fairyitem/ling_crystal_throne', unlock: { catType: 16, rebirths: 3 }, seconds: 86400,
      mats: { ling_herb_4: 1, ling_ore_4: 1 }, cosmetics: { ling_herb_b: 1, ling_ore_b: 1 },
      plants: { ling_fruit: 300, ling_peach: 300 }, ores: { ore_void: 5000, ore_sky: 5000 }, stones: 50000 },
  ],
};

// ============================================================
// ★★★ 灵识（仙界研发 · 第 4 个入口）★★★
// ------------------------------------------------------------
// 用灵石参悟的永久研发(跨周目保留，仅 gm.reset 清空)：
//   灵植催生/丰实、灵蕴探脉、灵器炉火、历练缩地/满载/寻珍。
// 价格 = baseCost × growth^当前等级；效果与修为同口径(百分比直接相加)。
// ============================================================
const FAIRY_RESEARCH_CONFIG = {
  SAVE_KEY: 'douyin_bzm_fairy_research',
  GROWTH: 2,
  NODES: [
    { id: 'plant_speed', name: '灵植 · 催生诀', bonus: 'fairyPlantSpeed', perLevel: 8,
      maxLevel: 10, baseCost: 60, desc: '灵植生长速度 +{v}%' },
    { id: 'plant_yield', name: '灵植 · 丰实诀', bonus: 'fairyPlantYield', perLevel: 6,
      maxLevel: 10, baseCost: 80, desc: '灵植产量 +{v}%' },
    { id: 'ore_rate', name: '灵蕴 · 探脉诀', bonus: 'fairyOreRate', perLevel: 8,
      maxLevel: 10, baseCost: 80, desc: '灵蕴开采速度 +{v}%' },
    { id: 'craft_speed', name: '灵器 · 炉火诀', bonus: 'fairyCraftSpeed', perLevel: 6,
      maxLevel: 10, baseCost: 120, desc: '灵器炼制速度 +{v}%' },
    { id: 'explore_speed', name: '历练 · 缩地诀', bonus: 'fairyExploreSpeed', perLevel: 6,
      maxLevel: 10, baseCost: 100, desc: '历练时长缩短 {v}%' },
    { id: 'explore_yield', name: '历练 · 满载诀', bonus: 'fairyExploreYield', perLevel: 10,
      maxLevel: 10, baseCost: 100, desc: '历练产量 +{v}%' },
    { id: 'explore_quality', name: '历练 · 寻珍诀', bonus: 'fairyExploreQuality', perLevel: 8,
      maxLevel: 10, baseCost: 150, desc: '历练品质 +{v}%' },
  ],
};

// ============================================================
// ★★★ 仙途历练（散修云游 / 丹修历练 / 大弟子历练）★★★
// ------------------------------------------------------------
// 与主世界探索同思路(现实时间戳计时、离线也在走)，但时长以「小时」计。
//   · 每条路线要请到对应仙界猫才能出发；三条可同时进行
//   · 奖励在出发时按「修为 + 灵识」结算并快照，归来点「领取」入库
//   · 品质 = 把低阶资源按比例转成高一阶(灵植/灵矿各按 rank 递进)
// ============================================================
const FAIRY_EXPLORE_CONFIG = {
  SAVE_KEY: 'douyin_bzm_fairy_explore',
  ROUTES: [
    { id: 'sanxiu', name: '散修云游', catType: 12, hours: 2, stonePerHour: 120,
      plants: { ling_dew: 4, ling_frost: 1 }, ores: {} },
    { id: 'danxiu', name: '丹修历练', catType: 13, hours: 3, stonePerHour: 280,
      plants: { ling_dew: 3, ling_frost: 3, ling_bough: 1 }, ores: {} },
    { id: 'dizi', name: '大弟子历练', catType: 15, hours: 4, stonePerHour: 520,
      plants: { ling_frost: 2, ling_bough: 2, ling_fruit: 1 },
      ores: { ore_cloud: 2, ore_star: 1.5, ore_chaos: 0.5 } },
  ],
};

// ---------- 仙界三面板布局(720×1280 设计坐标，覆盖在 FairyScene 上的全屏宣纸卡) ----------
const LAYOUT_FAIRY_GARDEN = {
  card: { x: 24, y: 120, w: 672, h: 1010 },
  head: 'fairyui/head_garden',
  seal: 'fairyui/seal_knot',
  title: { x: 360, y: 178, fontSize: 32 },
  sub: { x: 360, y: 214, fontSize: 15 },
  close: { x: 592, y: 132, w: 76, h: 76, fontSize: 32 },
  // 4 块灵田一排
  plots: { x: 60, y: 248, cellW: 138, cellH: 176, gap: 12 },
  // 灵种列表(8 品种：2 列 × 4 行)
  seedRow: { x: 48, y: 462, w: 306, h: 72, step: 80, colGap: 12, fontSize: 17 },
  seedBtn: { w: 96, h: 44, fontSize: 16 },
  // 灵植库存条(8 格：4 列 × 2 行；点一格 = 同系内 3:1 精炼为下一阶)
  stock: { x: 48, y: 786, w: 624, h: 76, fontSize: 14 },
  total: { x: 360, y: 884, fontSize: 16 },
  footer: { x: 360, y: 1096, fontSize: 14 },
};
const LAYOUT_FAIRY_MINE = {
  card: { x: 24, y: 120, w: 672, h: 1010 },
  head: 'fairyui/head_mine',
  seal: 'fairyui/seal_cinnabar',
  title: { x: 360, y: 178, fontSize: 32 },
  sub: { x: 360, y: 214, fontSize: 15 },
  close: { x: 592, y: 132, w: 76, h: 76, fontSize: 32 },
  stock: { x: 48, y: 236, w: 624, h: 76, fontSize: 14 },
  veins: { x: 48, y: 326, w: 624, h: 50, step: 56 },
  pick: { x: 48, y: 790, w: 624, h: 120, fontSize: 17 },
  btn: { w: 132, h: 46, fontSize: 17 },
  footer: { x: 360, y: 1096, fontSize: 14 },
};
const LAYOUT_FAIRY_CRAFT = {
  card: { x: 24, y: 120, w: 672, h: 1010 },
  head: 'fairyui/head_craft',
  seal: 'fairyui/seal_censer',
  title: { x: 360, y: 178, fontSize: 32 },
  sub: { x: 360, y: 214, fontSize: 15 },
  close: { x: 592, y: 132, w: 76, h: 76, fontSize: 32 },
  // 三个分页：成品(8) / 灵材(8) / 器胚(4)
  tabs: { x: 48, y: 244, w: 624, h: 34, fontSize: 15, items: ['成品', '灵材', '器胚'] },
  // 炉位条：4 个炉位，前 2 个免费，后 2 个看广告解锁
  slots: { x: 48, y: 282, w: 624, h: 34, gap: 6, fontSize: 12 },
  list: { x: 40, y: 322, w: 640, rowH: 84, gap: 4, fontSize: 17, subFS: 12 },
  btn: { w: 112, h: 44, fontSize: 15 },
  footer: { x: 360, y: 1108, fontSize: 13 },
};
const LAYOUT_FAIRY_RESEARCH = {
  card: { x: 24, y: 120, w: 672, h: 1010 },
  head: 'fairyui/head_research',
  seal: 'fairyui/seal_formation',
  title: { x: 360, y: 178, fontSize: 32 },
  sub: { x: 360, y: 214, fontSize: 15 },
  close: { x: 592, y: 132, w: 76, h: 76, fontSize: 32 },
  list: { x: 40, y: 244, w: 640, rowH: 88, gap: 10, fontSize: 18, subFS: 13 },
  btn: { w: 118, h: 50, fontSize: 17 },
  footer: { x: 360, y: 1112, fontSize: 13 },
};
const LAYOUT_FAIRY_EXPLORE = {
  card: { x: 24, y: 120, w: 672, h: 1010 },
  head: 'fairyui/head_explore',
  seal: 'fairyui/seal_mountain',
  title: { x: 360, y: 178, fontSize: 32 },
  sub: { x: 360, y: 214, fontSize: 15 },
  close: { x: 592, y: 132, w: 76, h: 76, fontSize: 32 },
  list: { x: 40, y: 248, w: 640, rowH: 208, gap: 16, fontSize: 20, subFS: 14 },
  btn: { w: 150, h: 56, fontSize: 18 },
  footer: { x: 360, y: 1108, fontSize: 13 },
};

// ============================================================
// 庭院猫咪 × 地面玩具互动
// ------------------------------------------------------------
// 空间规则(重要)：外观道具固定摆在格位正中(田字格的十字中心)，
//   猫咪只在格位的四个角(quad 四顶点)出现，绝不与道具本身重合。
// 流程规则：猫咪到角落 → 安静待着(不持续播动作) → 玩家点它 →
//   播一段「被摸头很开心」的反馈动作 → 立刻结算奖励并离开。
// · 每只猫有自己的一套反馈动作(见 yardCats.js 的 SEQS)，按性格区分：
//   猫爪轻拍 / 虎纹扑击 / 白猫转圈舞 / 狸花绕圈嗅 / 宇航漂浮 / 暹罗行礼 /
//   老板盘坐挥爪 / 元婴打坐 / 魔法施法 / 奶牛研究
// · 高稀有(epic/legendary)玩具与指定猫咪配对时，触发专属整套动作(仅 toy，挂件不互动)
const CAT_INTERACT_STYLE = {
  0: 'tap',        // 猫爪：好奇轻拍
  1: 'pounce',     // 虎纹弟弟：扑上去
  2: 'dance',      // 白猫妹妹：转圈舞
  3: 'sniff',      // 狸花哥哥：绕圈嗅
  4: 'float',      // 宇航猫：失重漂浮
  5: 'bow',        // 暹罗王子：优雅行礼
  6: 'boss',       // 老板猫：盘坐 + 挥爪
  7: 'meditate',   // 元婴喵：打坐
  8: 'cast',       // 魔法猫咪：施法
  9: 'study',      // 奶牛博士：研究
};

// 专属互动：key = `${猫type}:${道具id}`；只允许高稀有(epic/legendary)的地面玩具
// style 对应 yardCats.js 里同名动作序列；label 用于奖励飘字
const SPECIAL_INTERACTIONS = {
  '6:crystal_throne':   { style: 'throne',   label: '王座巡视' },
  '6:fortune_toad':     { style: 'luckycat', label: '招财舞' },
  '6:treasure_basin':   { style: 'dive',     label: '聚宝盆寻宝' },
  '8:rune_circle':      { style: 'rune',     label: '符文巡游' },
  '8:philosopher_stone':{ style: 'alchemy',  label: '点金炼化' },
  '7:jade_sanctuary':   { style: 'zen',      label: '翡翠禅定' },
  '4:astro_telescope':  { style: 'stargaze', label: '观星' },
  '3:starlit_tent':     { style: 'camp',     label: '星空露营' },
  '1:glass_greenhouse': { style: 'garden',   label: '花房浇水' },
  '2:cat_cake_stand':   { style: 'tea',      label: '下午茶' },
  '0:rainbow_ball':     { style: 'chase',    label: '追彩虹球' },
};

const INTERACT_REWARD = {
  RARITY_MUL: { common: 1, rare: 1.6, epic: 2.6, legendary: 4 }, // 道具稀有度对奖励的倍率
  SPECIAL_MUL: 1.5, // 触发专属动作时额外倍率
  FLOAT_DUR: 1.6,   // 奖励飘字时长(秒)
};

// 来访猫咪的互动奖励：奖励内容与猫的角色定位绑定(点它一下才发，发完即离开)
//   kind: 'grass'  一次性猫草 = 当前每秒产出 × secs(随进度自动成长)
//         'score'  限时「猫草产出 +value%」
//         'click'  限时「点击值 +value%」
//         'synth'  限时「合成耗时 -value%」(只作用于加成期间新提交的合成任务)
//   value: 百分比数值；secs: 一次性猫草的秒数；dur: 加成持续秒数
const CAT_VISIT_REWARDS = {
  0: { kind: 'grass', secs: 30,  name: '翻出的猫草', desc: '一次性猫草' },
  1: { kind: 'click', value: 10, dur: 300, name: '虎虎生风', desc: '点击值 +10%' },
  2: { kind: 'score', value: 10, dur: 300, name: '午后微醺', desc: '猫草产出 +10%' },
  3: { kind: 'score', value: 15, dur: 300, name: '野性直觉', desc: '猫草产出 +15%' },
  4: { kind: 'synth', value: 8,  dur: 300, name: '星际跃迁', desc: '合成耗时 -8%' },
  5: { kind: 'grass', secs: 120, name: '王子的赏赐', desc: '一次性猫草' },
  6: { kind: 'grass', secs: 240, name: '老板分红', desc: '一次性猫草' },
  7: { kind: 'score', value: 20, dur: 600, name: '元婴传功', desc: '猫草产出 +20%' },
  8: { kind: 'synth', value: 15, dur: 600, name: '时间魔法', desc: '合成耗时 -15%' },
  9: { kind: 'synth', value: 10, dur: 600, name: '博士优化', desc: '合成耗时 -10%' },
};

// 奖励种类 → 限时加成类型(写入 BuffSystem) / 展示用图标
const VISIT_REWARD_META = {
  grass: { icon: '🌿', buff: '', label: '猫草' },
  score: { icon: '📈', buff: 'scoreRate', label: '猫草产出' },
  click: { icon: '👆', buff: 'clickValue', label: '点击值' },
  synth: { icon: '⏳', buff: 'synthSpeed', label: '合成提速' },
};

// 庭院来访猫的分帧动画(4 列 × 4 行 = 16 帧整套互动动作 → 透明精灵表)
//   帧表原生朝左(道具在画面左侧)，猫站道具右侧时由引擎水平镜像
//   key  : 图片清单名；cell: 单格像素(压缩后整表 768×768 → 单格 192)
//   idle 用 0 帧(起始站姿)；点击后 react 按 fps 完整播一遍 16 帧
//   没有配置的猫回退到 cats/<img> 单张立绘
const CAT_ANIM_SHEETS = {
  0: { key: 'cats/anim/catpaw_play',      cols: 4, rows: 4, cell: 192, walk: [0], fps: 10 },
  1: { key: 'cats/anim/tiger_kid_play',   cols: 4, rows: 4, cell: 192, walk: [0], fps: 10 },
  2: { key: 'cats/anim/white_kid_play',   cols: 4, rows: 4, cell: 192, walk: [0], fps: 10 },
  3: { key: 'cats/anim/lihua_play',       cols: 4, rows: 4, cell: 192, walk: [0], fps: 10 },
  4: { key: 'cats/anim/astro_play',       cols: 4, rows: 4, cell: 192, walk: [0], fps: 10 },
  5: { key: 'cats/anim/siam_prince_play', cols: 4, rows: 4, cell: 192, walk: [0], fps: 10 },
  6: { key: 'cats/anim/boss_cat_play',    cols: 4, rows: 4, cell: 192, walk: [0], fps: 10 },
  7: { key: 'cats/anim/yuanying_play',    cols: 4, rows: 4, cell: 192, walk: [0], fps: 10 },
  8: { key: 'cats/anim/magic_cat_play',   cols: 4, rows: 4, cell: 192, walk: [0], fps: 10 },
  9: { key: 'cats/anim/dr_cow_play',      cols: 4, rows: 4, cell: 192, walk: [0], fps: 10 },
};

// 图鉴面板布局(猫咪/外观/园艺/矿物四类收集品总览；点击查看详情/获取方式)
const LAYOUT_CATALOG = {
  card: { x: 80, y: 100, w: 560, h: 1000 },
  title: { x: 360, y: 140, fontSize: 32 },
  // 分类标签：猫咪 / 外观 / 园艺 / 矿物 / 仙界 / 魔界
  tabs: { y: 210, h: 40, fontSize: 19, items: ['猫咪', '外观', '园艺', '矿物', '仙界', '魔界'] },
  // 内容视口：网格超出此范围时上下拖动滚动查看(卷轴式)
  view: { y: 280, h: 760 },
  // 滚动条：仅内容高于视口时显示
  scroll: { x: 626, w: 6, minThumb: 32 },
  dragSlop: 8, // 拖动判定阈值(px)：小于此位移视为点击
  // 网格：2列大卡片(图标+名称+来源/加成+合成路径)；未获得显示灰色剪影
  grid: { x: 100, y: 280, cols: 2, cellW: 250, cellH: 184, gap: 14 },
  // 底部统计
  footer: { y: 1060, fontSize: 16 },
  closeBtn: { x: 535, y: 104, w: 96, h: 96, fontSize: 48 },
  // 详情浮层(点击条目后显示大图/加成/来源/需求材料列表；材料行可点击跳转)
  detail: {
    x: 90, y: 170, w: 540, h: 900, fontSize: 18, titleFS: 28, iconSize: 112,
    rowH: 46, rowGap: 5, rowIcon: 36, listTitleY: 470, listY: 490,
  },
};

// ============================================================
// 发布工程 / 合规 / 虚拟接口配置（落地改造任务书 A/B/C/D）
// ------------------------------------------------------------
// 当前无正式主体与后台 ID：所有外部门槛统一用「ENABLED/SWITCH + 空 ID」占位，
// 拿到 AppID / 广告位 / 备案域名后只改这里，不改业务代码。
// ============================================================
// 正式版隐藏「重置/调试」按钮；本机浏览器预览 / Node 回归测试(无 tt/wx 全局对象)时自动开放。
// 当前处于测试期：临时强制开启测试模式("重置/调试/godMode"按钮在真机也可见)，便于继续测试；
// 预备上架留档版本见 tag v1.0.0-prelaunch(该版本此处为「真机隐藏」逻辑)。
const HAS_PLATFORM_API = (typeof tt !== 'undefined' && tt) || (typeof wx !== 'undefined' && wx);
// 回归测试可用 global.__ENABLE_DEV_TOOLS__ = true 显式覆盖(正式环境不会设置该字段)
const DEV_TOOLS_OVERRIDE = (typeof global !== 'undefined') && global.__ENABLE_DEV_TOOLS__ === true;
// 测试期强制开启；现在真机已进入玩家试玩，改回 false：真机/体验版不再出现调试按钮。
const FORCE_TEST_MODE = false;
const ENABLE_DEV_TOOLS = FORCE_TEST_MODE || DEV_TOOLS_OVERRIDE || !HAS_PLATFORM_API;

const AD_CONFIG_META = {
  READY: false,                   // 广告位 ID 是否已回填（回填后把 AdSystem 的 INSTANT_REWARD 改 false）
  UNIT_ID_COUNT: 8,               // 需要申请的激励视频点位数
};

// 插屏广告（低频、灰度）：默认关闭，拿到 ID 后先 3~5% 灰度
const INTERSTITIAL_CONFIG = {
  ENABLED: false,
  ID: '',                         // 抖音插屏广告位 ID
  ID_WX: '',                      // 微信插屏广告位 ID
  STARTUP_GUARD: 30,              // 启动后 30 秒内禁止
  MIN_INTERVAL: 60,               // 两次间隔 ≥60 秒
  MIN_GAP_SECONDS: 180,           // 场景切换触发的最小间隔(秒)，避免频繁弹
};

// 订阅消息（召回）：默认关闭，模板 ID 申请后填入
const SUBSCRIBE_CONFIG = {
  ENABLED: false,
  TEMPLATE_IDS: {
    garden: '',                   // 花园成熟提醒
    explore: '',                  // 探索归来提醒
    offline: '',                  // 离线收益可领提醒
    mine: '',                     // 矿洞挂机满仓提醒
  },
  SAVE_KEY: 'douyin_bzm_subscribe',
};

// 埋点上报（D1）：默认关闭；域名备案 + 白名单后填 URL
const ANALYTICS_CONFIG = {
  ENABLED: false,
  URL: '',                        // 如 'https://stat.example.com/api/bzm'
  BATCH: 20,                      // 每批最多条数
  TIMEOUT: 8000,
};

// 合规展示（B1/B2）：软著号/版本下发后只改这里
const COMPLIANCE = {
  GAME_NAME: '戳戳薄荷猫',
  GAME_VERSION: '1.0.0',
  SOFT_COPYRIGHT_NO: '待补充',    // 软著登记号
  AGE_RATING: '16+',
  AGE_TIP: '本游戏适龄提示：16 周岁以上。未成年人请在监护人陪同下合理安排游戏时间。',
  HEALTH_TIPS: [
    '抵制不良游戏，拒绝盗版游戏。',
    '注意自我保护，谨防受骗上当。',
    '适度游戏益脑，沉迷游戏伤身。',
    '合理安排时间，享受健康生活。',
  ],
  PRIVACY_TIP: '本游戏仅使用运行所必需的数据（本地存档与匿名统计），不会收集联系方式等个人敏感信息。',
};

// 好友排行（E1）：开放数据域能力，主体与开放数据域子包就绪后打开
const RANK_CONFIG = {
  ENABLED: false,
  SCORE_METRIC: 'score',          // 排行指标：庭园总评分/累计猫草
};

// 音效/BGM（F1）：默认关闭；音量与开关状态持久化
const AUDIO_CONFIG = {
  ENABLED: false,
  VOLUME: 0.6,
  SAVE_KEY: 'douyin_bzm_audio',
};

// 设置/关于面板布局（B1：健康游戏忠告 + 版本/软著 + 适龄 + 隐私 + 订阅开关）
// 入口放在左下角（正式版隐藏调试/重置按钮后此处空出，避免与右侧系统入口列冲突）
// 防沉迷（适龄提示 + 健康游戏忠告）已迁移到启动界面，本面板只保留版本/软著/隐私/订阅/分享
const LAYOUT_SETTINGS = {
  openBtn: { x: 20, y: 1160, w: 80, h: 80, fontSize: 26 },
  card: { x: 60, y: 150, w: 600, h: 624 },
  title: { x: 360, y: 196, fontSize: 30 },
  body: { x: 92, y: 232, fontSize: 17, lineGap: 26, maxW: 536 },
  subBtn: { x: 92, y: 380, w: 250, h: 56, fontSize: 18 },
  shareBtn: { x: 378, y: 380, w: 250, h: 56, fontSize: 18 },
  guideBtn: { x: 92, y: 452, w: 536, h: 56, fontSize: 18 },
  // 测试模式开关（本机调试用）：开启后主界面才出现 重置/调试/转生测试 三个入口
  devBtn: { x: 92, y: 524, w: 536, h: 56, fontSize: 18 },
  // 右上角 ✕ / ?(卡片内，与标题同排；约 0.7 倍的小圆钮)
  iconClose: { x: 600, y: 166, w: 44, h: 44, fontSize: 22 },
  closeBtn: { x: 250, y: 596, w: 220, h: 56, fontSize: 20 },
  hint: { y: 676, fontSize: 13 },
  // 字体许可署名：随包分发第三方字体时保留版权与许可声明（3 行，按 maxW 折行）
  fontCredit: { x: 92, y: 696, fontSize: 14, lineGap: 22, maxW: 536 },
};

// ---------- 转生测试面板（仅调试版可见）----------
// 一键补资源、送引路猫、触发邀请、普通转生/魔法转生、重置转生进度
const LAYOUT_TEST = {
  card: { x: 70, y: 160, w: 580, h: 800 },
  title: { x: 360, y: 208, fontSize: 28 },
  status: { x: 100, y: 250, lineGap: 26, fontSize: 15 },
  buttons: [
    { x: 100, y: 396, w: 240, h: 64, text: '补足资源', action: 'refill' },
    { x: 380, y: 396, w: 240, h: 64, text: '送引路猫', action: 'guides' },
    { x: 100, y: 476, w: 240, h: 64, text: '看魔法邀请', action: 'invite' },
    { x: 380, y: 476, w: 240, h: 64, text: '普通转生', action: 'rebirth' },
    { x: 100, y: 556, w: 240, h: 64, text: '魔法转生', action: 'magic' },
    { x: 380, y: 556, w: 240, h: 64, text: '重置转生', action: 'reset' },
    { x: 100, y: 636, w: 520, h: 64, text: '直接进入魔法学院', action: 'enter' },
  ],
  closeBtn: { x: 290, y: 726, w: 140, h: 56, fontSize: 20, text: '关闭' },
  hint: { x: 360, y: 900, fontSize: 13 },
};

// 启动界面（防沉迷起始页）：资源加载进度 + 适龄提示/健康游戏忠告 + 进入游戏
// 纯开头画面，不承载任何游戏操作；加载完成后才出现「进入游戏」按钮
const LAYOUT_START = {
  title: { x: 360, y: 318, fontSize: 58 },
  subtitle: { x: 360, y: 384, fontSize: 22 },
  mascot: { x: 360, y: 604, size: 210 },      // 中心点坐标 + 正方形边长
  bar: { x: 160, y: 758, w: 400, h: 18, radius: 9 },
  progressText: { x: 360, y: 800, fontSize: 17 },
  enterBtn: { x: 190, y: 856, w: 340, h: 92, fontSize: 32 },
  compliance: { x: 60, y: 986, w: 600, h: 258, radius: 20 },
  complianceTitle: { x: 360, y: 1022, fontSize: 20 },
  ageLine: { x: 88, y: 1060, fontSize: 16 },
  healthLine: { x: 88, y: 1096, fontSize: 14, lineGap: 24 },
  complianceFoot: { x: 360, y: 1214, fontSize: 12 },
};

// ============================================================
// 广告系统配置(纯 IAA 变现的起步实现)
// ------------------------------------------------------------
// 一次性奖励点位：播放完整激励视频后发放，领取标记持久化(仅一次)。
// 广告位 ID 在 src/AdSystem.js 内替换。
// ============================================================
const AD_CONFIG = {
  POINT_WHITE_CAT: 'newCatWhite',            // 首只猫爪后：看广告送白猫妹妹
  POINT_STARTER_COSMETIC: 'starterCosmetic', // 外观功能开启后：看广告送一件普通外观
  POINT_FAIRY_SLOT: 'fairySlot',             // 灵器坊：看广告解锁 1 个额外炉位(最多 2 个)
  POINT_MAGIC_SLOT: 'magicSlot',             // 魔器坊：看广告解锁 1 个额外炉位(最多 2 个)
  GIFT_CAT_TYPE: 2,                          // 送出的猫咪 type(2=白猫妹妹)
  GIFT_COSMETIC: 'paw_mint',                 // 送出的最普通外观(薄荷爪印/普通/产出+5%)
  INSTANT_REWARD: true,                      // 占位模式：点击领取立即发奖(不接真实广告时保持 true)
  // 每日可重复点位(标准 IAA 五件套)：每项都有每日次数上限，便于精确模拟"全额广告"收益。
  // 上架时把 AD_UNIT_IDS(抖音) / AD_UNIT_IDS_WX(微信) 换成后台申请的真实广告位 ID；未填时沿用 INSTANT_REWARD 占位发奖。
  PLACEMENTS: {
    offline_double: { name: '离线收益翻倍', dailyLimit: 3, desc: '领取离线收益时看广告，本次收益 ×2' },
    garden_speed:   { name: '花园加速',     dailyLimit: 5, desc: '立即缩短所有作物 2 小时生长时间', hours: 2 },
    garden_single:  { name: '单株催熟',     dailyLimit: 10, desc: '看广告让最早成熟的一株作物立刻成熟' },
    garden_seed:    { name: '稀有种子',     dailyLimit: 3, desc: '看广告获得 1 颗稀有/变异种子' },
    mine_hire:      { name: '矿工到位',     dailyLimit: 3, desc: '看广告免费雇 1 名矿工(不消耗矿材)' },
    mine_extra:     { name: '挖矿加次',     dailyLimit: 2, desc: '看广告让矿工立刻多挖 1 次' },
    explore_return: { name: '探索归队',     dailyLimit: 3, desc: '看广告让外出探索的猫咪立刻归队' },
    park_extra:     { name: '乐园加次',     dailyLimit: 3, desc: '当日额外获得 1 次小游戏次数' },
    daily_gift:     { name: '每日赠礼',     dailyLimit: 1, desc: '领取 1 份星辉材料赠礼', gift: { star_core: 1 } },
    free_chest:     { name: '免费宝箱',     dailyLimit: 3, desc: '随机获得猫草/精华/宝石', chest: true },
    synth_speed:    { name: '合成加速',     dailyLimit: 5, desc: '当前合成任务剩余时间 -30%(不足 60 秒直接完成)' },
    trade_refresh:  { name: '订单刷新',     dailyLimit: 10, desc: '看广告立刻换掉当前这张交易订单' },
    // 铃铛币：看一次给 10 枚，每天最多 8 次(与 AD_COIN_CONFIG.AD_DAILY_CAP 同步)
    ad_coin:        { name: '铃铛币',       dailyLimit: 8, desc: '看广告领 10 枚铃铛币，可提前开田' },
    // 签到翻倍：签到后再看一次广告，当天签到拿到的铃铛币翻倍(每天只能一次)
    signin_double:  { name: '签到翻倍',     dailyLimit: 1, desc: '看广告，当天签到领到的铃铛币翻倍' },
  },
  // 广告位 ID(按点位分别配置；留空表示走占位发奖)
  // 抖音：抖音开放平台申请的广告位 ID 填这里
  AD_UNIT_IDS: {
    offline_double: '',
    garden_speed: '',
    garden_single: '',
    garden_seed: '',
    mine_hire: '',
    mine_extra: '',
    explore_return: '',
    park_extra: '',
    daily_gift: '',
    free_chest: '',
    synth_speed: '',
    trade_refresh: '',
    newCatWhite: '',
    starterCosmetic: '',
    fairySlot: '',
    magicSlot: '',
    ad_coin: '',
    signin_double: '',
  },
  // 微信：微信小游戏流量主广告位 ID 填这里，键与 AD_UNIT_IDS 保持一致。
  // 两端广告位不可混用，AdSystem 会按当前平台自动选择对应表。
  AD_UNIT_IDS_WX: {
    offline_double: '',
    garden_speed: '',
    garden_single: '',
    garden_seed: '',
    mine_hire: '',
    mine_extra: '',
    explore_return: '',
    park_extra: '',
    daily_gift: '',
    free_chest: '',
    synth_speed: '',
    trade_refresh: '',
    newCatWhite: '',
    starterCosmetic: '',
    fairySlot: '',
    magicSlot: '',
    ad_coin: '',
    signin_double: '',
  },
  // 每日广告收益基准(供经济模型/平衡表引用，不是运行时逻辑)
  // 满广告一天可额外拿到的量：花园加速 5×2h + 每日赠礼 1 个星辉核心 + 免费宝箱 3 次
  DAILY_CAPACITY: {
    gardenSpeedHours: 10,
    starCore: 1,
    chests: 3,
    offlineDoubles: 3,
    parkExtraPlays: 3,
    synthSpeeds: 5,
  },
};

// ============================================================
// 铃铛币(万能稀有货币)配置
// ------------------------------------------------------------
// 来源：① 签到(平时 3 枚，连续第 7 天 6 枚) ② 看广告(每次 10 枚，每日最多 8 次)
//      ③ 其他系统顺带产出(后续期再接，先不做)。
// 去向：① 提前开田块(见 GARDEN_CONFIG.PLOT_COIN_PRICE) ② 加速作物 ③ 换稀有材料(后续期)
//      ④ 二周目限量换灵石(1 灵石 = 2 币，本轮只留配置，不做界面)。
// 合规：只能通过游戏内行为获得，不可购买、不可交易、不可提现；广告次数有每日上限。
// ============================================================
// 这里的价只围绕一个锚：看一次激励视频 = 10 枚。
// 签到最初按 1 枚 / 第 7 天 2 枚记过一版，7 天总共 8 枚，连一次开格的零头都不够；
// 后来抬到 3/6（7 天 24 枚），离第 2 格 30 枚只差 6 枚——再签一天或看一次广告就开得起，
// 又不会像一次广告 10 枚那样直接把免费线推过头。
// 每日 8 次 = 80 枚是上限；模型实际按每天 4 次算，上限只是给重度玩家留的余量。
const AD_COIN_CONFIG = {
  SAVE_KEY: 'douyin_bzm_adcoin',
  NAME: '铃铛币',
  SIGNIN_BASE: 3,            // 平时签到给 3 枚
  SIGNIN_BONUS: 6,           // 连续第 7 天给 6 枚
  AD_REWARD: 10,             // 看 1 次广告给 10 枚
  AD_DAILY_CAP: 8,           // 每天最多按 8 次广告发放(与 AD_CONFIG.PLACEMENTS.ad_coin 同步)
  // --- 以下为后续期(P1/P2)预留，本轮不接界面 ---
  SPEED_COST: 12,            // 全园加速 2 小时
  EXCHANGE: {
    moon: { cost: 40, dailyLimit: 2 },   // 月华
    core: { cost: 120, dailyLimit: 1 },  // 星辉核心
  },
  SPIRIT_RATE: 2,            // 二周目：1 灵石 = 2 铃铛币
  SPIRIT_DAILY_CAP: 150,     // 二周目：每天最多换 150 灵石
  // ------------------------------------------------------------
  // 支出场景定价表：一切以「看一次广告值 10 枚」为基准。
  // 低价 = 低频/低价值广告位；高价 = 省掉大段等待的关键节点。
  // limit 为每日上限(一次性入口由各自的领取标记兜住)，防止无限替代广告收入。
  // 标注「接口预留」的场景本轮只进表和系统接口，暂未接界面。
  // ------------------------------------------------------------
  SCENES: {
    // —— 已接界面 ——
    signin_double:  { price: 2,   limit: 1,   name: '签到翻倍' },
    starter_cosmetic: { price: 8, limit: 1,   name: '新手外观' },
    white_cat:      { price: 15,  limit: 1,   name: '白猫妹妹' },
    synth_speed:    { price: 5,   limit: 5,   name: '合成加速' },
    trade_refresh:  { price: 6,   limit: 10,  name: '订单刷新' },   // 界面暂未接入，接口已备
    garden_plot:    { price: 0,   limit: 0,   name: '提前开田' },    // 价格走 PLOT_COIN_PRICE
    // —— 接口预留(P1/P2 接界面) ——
    garden_speed:   { price: 10,  limit: 5,   name: '花园加速' },
    garden_single:  { price: 6,   limit: 10,  name: '单株成熟' },
    garden_seed:    { price: 12,  limit: 3,   name: '稀有种子' },
    mine_hire:      { price: 12,  limit: 3,   name: '矿工到位' },
    mine_extra:     { price: 10,  limit: 2,   name: '挖矿加次' },
    explore_return: { price: 15,  limit: 3,   name: '探索归队' },
    explore_double: { price: 20,  limit: 2,   name: '探索双倍' },
    park_extra:     { price: 16,  limit: 3,   name: '乐园加次' },
    park_double:    { price: 18,  limit: 2,   name: '乐园双倍' },
    market_missing: { price: 40,  limit: 2,   name: '月华补缺' },
    market_core:    { price: 120, limit: 1,   name: '核心补缺' },
    offline_double: { price: 20,  limit: 3,   name: '离线翻倍' },
    enchant_wait:   { price: 30,  limit: 3,   name: '炼制缩短' },
    spirit_gap:     { price: 40,  limit: 150, name: '灵石补缺' },
  },
};

// ============================================================
// ★★★ 特殊特效占位注册表 ★★★
// ------------------------------------------------------------
// 高品质(epic/legendary)外观未来将拥有「专属特效」与「跨系统联动效果」，
// 当前统一以占位形式呈现：✨ 角标 + 说明文案，不产生任何真实效果。
// 调参：后续要做真实特效时，只需在 effects 追加/修改一项真实定义，
//       并把对应道具的 special 字段指向该 id 即可(渲染与判定逻辑自动生效)。
// placeholder: true 表示尚未实现，UI 会显示「待实现」提示。
// ============================================================
const SPECIAL_EFFECTS = {
  aura:    { id: 'aura',    name: '灵光',  emoji: '✨', color: '#B05AE0', placeholder: true,
    desc: '高品质外观的专属光效(待实现)' },
  linkage: { id: 'linkage', name: '联动',  emoji: '🔗', color: '#FFB400', placeholder: true,
    desc: '与其他玩法系统联动加成(待实现)' },
};

// 未显式配置 special 的高品质外观，按稀有度回退到默认占位特效
const COSMETIC_SPECIAL_DEFAULT = { epic: 'aura', legendary: 'aura' };

// 离线收益配置(纯 IAA 放置游戏的留存补偿)
// 12 小时是按"睡一晚"定的：再长会变成离线比在线赚，玩家会故意不上线。
// 60 秒下限是防切前后台刷收益的，低于一分钟的离开直接不结算。
const OFFLINE_CONFIG = {
  MAX_HOURS: 12,      // 最多累计结算 12 小时离线收益
  MIN_SECONDS: 60,    // 离线不足 60 秒不结算(避免频繁切前后台刷收益)
};

// 合成成功庆祝强度(数据驱动，按稀有度递增：common→rare→epic→legendary)
const CELEBRATE = {
  order: ['common', 'rare', 'epic', 'legendary'],
  duration:  [1.2, 1.7, 2.4, 3.2],   // 持续秒数
  particles: [12, 20, 32, 48],       // 爆发粒子数
  rays:      [0, 8, 12, 18],         // 放射光芒条数(0=无)
  flash:     [0.0, 0.10, 0.20, 0.32],// 全屏闪光透明度
  scale:     [1.0, 1.05, 1.12, 1.22],// 卡片脉冲峰值缩放
};

// ============================================================
// ★★★ 合成材料与配方（v2 · 固定材料 + 限时队列）★★★
// ------------------------------------------------------------
// 三.5 条材料线(交叉合成)：
//   园艺材料 —— 花园 16 品种收获入库(按品种计；图标=成熟期苗木)
//   精炼矿材 —— 矿洞原矿经离心提炼机提纯(REFINED_MATERIALS，key=refine_*)
//   中间材料 —— 16 品种精华 → 4 族月华精华 → 星辉核心
//   外观材料 —— 背包里未装备的重复外观(梯度合成)
// 配方 schema(SYNTH_RECIPES)：
//   garden    [{ family, rank, n }]  园艺材料：族 + 阶 + 数量
//   mineral   { layer, portions }     精炼矿材：层 + 份数(自动展开成同层宝石/金属两种)
//   mats      { star_core, ess2_* }   中间材料(可选)
//   cosmetics { id: n }               低阶外观重复件(可选)
// 合成改为限时队列(SYNTH_CONFIG.QUEUE)，材料提交即扣，按 Date.now() 推进，离线照走。
// ============================================================
const SYNTH_CONFIG = {
  SPECIES_TO_ESSENCE: 3,     // 3 个同名作物 → 1 个该品种专属精华(薄荷草→薄荷草精华)
  // 16 种「品种精华」：每种园艺作物都有自己的一条材料线，不能互相替代。
  // 作物 id 与品种 key 相同，精华 id 为 essr_<key>，图标沿用成熟苗木。
  SPECIES_ESSENCES: GARDEN_CONFIG.SPECIES.map((s) => ({
    id: 'essr_' + s.key, name: s.name + '精华', from: s.key,
    family: s.family, rank: s.rank, icon: s.img,
    need: 3, tier: 1,
  })),
  // 第二层材料：月华精华（按家族，但必须由该族 3 个不同品种的精华按比例合成）。
  // 这样「薄荷银精华」是独立产物、不能被薄荷草精华替代，玩家需要把同族 3 个品种都种出来。
  ESSENCE_TIER2: [
    { id: 'ess2_mint',  name: '月华精华·薄荷', family: 'mint',  icon: 'garden/plant_mint_moon_3',   tier: 2, need: 5,
      fromSpecies: [{ key: 'mint', n: 2 }, { key: 'mint_silver', n: 2 }, { key: 'mint_moon', n: 1 }] },
    { id: 'ess2_grain', name: '月华精华·谷物', family: 'grain', icon: 'garden/plant_wheat_glow_3',  tier: 2, need: 5,
      fromSpecies: [{ key: 'wheat_tiger', n: 2 }, { key: 'rice_gold', n: 2 }, { key: 'wheat_glow', n: 1 }] },
    { id: 'ess2_bloom', name: '月华精华·花卉', family: 'bloom', icon: 'garden/plant_rose_dark_3',   tier: 2, need: 5,
      fromSpecies: [{ key: 'fluff', n: 2 }, { key: 'fluff_pink', n: 2 }, { key: 'rose_dark', n: 1 }] },
    { id: 'ess2_night', name: '月华精华·夜灵', family: 'night', icon: 'garden/plant_mush_star_3',  tier: 2, need: 5,
      fromSpecies: [{ key: 'grass_night', n: 2 }, { key: 'mush_blue', n: 2 }, { key: 'mush_star', n: 1 }] },
  ],
  // 第三层材料：星辉核心（任意 2 个不同族的月华精华 → 1 个）。分支配方：种哪两族都能做。
  CORE: {
    id: 'star_core', name: '星辉核心', icon: 'mine/gem_crystal', tier: 3,
    fromAnyTier2: 2, // 任意 2 个月华精华(不要求同族), 玩家可自由选择种植分支
  },
  // 经济模型(v2)：单件传说约 360 同名作物(4 月华×15 + 10 核心×30)；
  // 配方成本统一由 SYNTH_RECIPES 写死「族 + 阶 + 份数」，不在这里做全局倍率。
  LEGEND: { CORE: 10, ESSENCE2: 4, TARGET_DAYS_FULL_AD: 10 },
  // 合成时长(秒)：普通 90s / 稀有 20min / 史诗 3h / 传说 12h
  DURATION: { common: 90, rare: 1200, epic: 10800, legendary: 43200 },
  // 队列：默认 1 槽，累计完成 8 次解锁第 2 槽、24 次解锁第 3 槽；FIFO。
  QUEUE: { BASE_SLOTS: 1, MAX_SLOTS: 3, UNLOCK_AT: [8, 24] },
  // 精炼矿材份数模板(传说在 SYNTH_RECIPES 里逐件指定层)
  MINERAL_PORTIONS: { common: 2, rare: 4, epic: 8, legendary: 12 },
  MINERAL_LAYER: { common: 0, rare: 1, epic: 2 },
  // 广告加速：每次把当前任务剩余时间压到 70%；不足 60 秒直接完成
  AD_SPEED: { placement: 'synth_speed', dailyLimit: 5, factor: 0.7, instantUnder: 60 },
};

// ============================================================
// ★★★ 56 条外观配方（v2）★★★
// ------------------------------------------------------------
// garden: 族 + 阶 + 数量；mineral: 层 + 份数；mats: 中间材料；cosmetics: 吃的重复件。
// 成本模板：普通 r1×3 + L0×2；稀有 r1×3+r2×2 + L1×4 + 吃普通×1；
//          史诗 r2×2+r3×2 + L2×8 + 核心×1+本族月华×2 + 吃稀有×1；
//          传说 r3×3+r4×1 + L3-L7×12 + 核心×10+本族月华×4 + 吃史诗×1。
// 覆盖 COSMETIC_ITEMS 中的旧 recipe(旧 ess/gems/mineral 数值字段全部废弃)。
// ============================================================
const SYNTH_RECIPES = {
  // ---- 普通 13 件 · r1×3 + L0×2 ----
  paw_mint:        { garden: [{ family: 'mint',  rank: 1, n: 3 }], mineral: { layer: 0, portions: 2 } },
  sunflower:       { garden: [{ family: 'bloom', rank: 1, n: 3 }], mineral: { layer: 0, portions: 2 } },
  blue_bauble:     { garden: [{ family: 'grain', rank: 1, n: 3 }], mineral: { layer: 0, portions: 2 } },
  cloud_charm:     { garden: [{ family: 'bloom', rank: 1, n: 3 }], mineral: { layer: 0, portions: 2 } },
  yarn_ball:       { garden: [{ family: 'grain', rank: 1, n: 3 }], mineral: { layer: 0, portions: 2 } },
  honeycomb:       { garden: [{ family: 'bloom', rank: 1, n: 3 }], mineral: { layer: 0, portions: 2 } },
  green_roll:      { garden: [{ family: 'mint',  rank: 1, n: 3 }], mineral: { layer: 0, portions: 2 } },
  dew_pot:         { garden: [{ family: 'mint',  rank: 1, n: 3 }], mineral: { layer: 0, portions: 2 } },
  miner_lantern:   { garden: [{ family: 'grain', rank: 1, n: 3 }], mineral: { layer: 0, portions: 2 } },
  canvas_compass:  { garden: [{ family: 'bloom', rank: 1, n: 3 }], mineral: { layer: 0, portions: 2 } },
  coin_pouch:      { garden: [{ family: 'grain', rank: 1, n: 3 }], mineral: { layer: 0, portions: 2 } },
  potion_bottle:   { garden: [{ family: 'bloom', rank: 1, n: 3 }], mineral: { layer: 0, portions: 2 } },
  rocket_model:    { garden: [{ family: 'mint',  rank: 1, n: 3 }], mineral: { layer: 0, portions: 2 } },

  // ---- 稀有 12 件 · r1×3+r2×2 + L1×4 + 吃普通×1 ----
  fish_wood:       { garden: [{ family: 'mint',  rank: 1, n: 3 }, { family: 'mint',  rank: 2, n: 2 }], mineral: { layer: 1, portions: 4 }, cosmetics: { green_roll: 1 } },
  star_bottle:     { garden: [{ family: 'night', rank: 1, n: 3 }, { family: 'night', rank: 2, n: 2 }], mineral: { layer: 1, portions: 4 }, cosmetics: { blue_bauble: 1 } },
  gold_bauble:     { garden: [{ family: 'grain', rank: 1, n: 3 }, { family: 'grain', rank: 2, n: 2 }], mineral: { layer: 1, portions: 4 }, cosmetics: { coin_pouch: 1 } },
  bell_orb:        { garden: [{ family: 'grain', rank: 1, n: 3 }, { family: 'grain', rank: 2, n: 2 }], mineral: { layer: 1, portions: 4 }, cosmetics: { yarn_ball: 1 } },
  heart_paw:       { garden: [{ family: 'bloom', rank: 1, n: 3 }, { family: 'bloom', rank: 2, n: 2 }], mineral: { layer: 1, portions: 4 }, cosmetics: { paw_mint: 1 } },
  clover:          { garden: [{ family: 'mint',  rank: 1, n: 3 }, { family: 'mint',  rank: 2, n: 2 }], mineral: { layer: 1, portions: 4 }, cosmetics: { sunflower: 1 } },
  vine_trellis:    { garden: [{ family: 'mint',  rank: 1, n: 3 }, { family: 'mint',  rank: 2, n: 2 }], mineral: { layer: 1, portions: 4 }, cosmetics: { dew_pot: 1 } },
  brass_cart:      { garden: [{ family: 'grain', rank: 1, n: 3 }, { family: 'grain', rank: 2, n: 2 }], mineral: { layer: 1, portions: 4 }, cosmetics: { miner_lantern: 1 } },
  traveler_backpack:{ garden: [{ family: 'bloom', rank: 1, n: 3 }, { family: 'bloom', rank: 2, n: 2 }], mineral: { layer: 1, portions: 4 }, cosmetics: { canvas_compass: 1 } },
  planet_chime:    { garden: [{ family: 'mint',  rank: 1, n: 3 }, { family: 'mint',  rank: 2, n: 2 }], mineral: { layer: 1, portions: 4 }, cosmetics: { rocket_model: 1 } },
  floating_spellbook:{ garden: [{ family: 'bloom', rank: 1, n: 3 }, { family: 'bloom', rank: 2, n: 2 }], mineral: { layer: 1, portions: 4 }, cosmetics: { potion_bottle: 1 } },
  gold_abacus:     { garden: [{ family: 'grain', rank: 1, n: 3 }, { family: 'grain', rank: 2, n: 2 }], mineral: { layer: 1, portions: 4 }, cosmetics: { honeycomb: 1 } },

  // ---- 史诗 17 件 · r2×2+r3×2 + L2×8 + 核心×1+本族月华×2 + 吃稀有×1 ----
  cat_bomb:        { garden: [{ family: 'grain', rank: 2, n: 2 }, { family: 'grain', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_grain: 2 }, cosmetics: { gold_bauble: 1 } },
  cat_wand:        { garden: [{ family: 'bloom', rank: 2, n: 2 }, { family: 'bloom', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_bloom: 2 }, cosmetics: { fish_wood: 1 } },
  rainbow_ball:    { garden: [{ family: 'bloom', rank: 2, n: 2 }, { family: 'bloom', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_bloom: 2 }, cosmetics: { gold_bauble: 1 } },
  cream_teacup:    { garden: [{ family: 'bloom', rank: 2, n: 2 }, { family: 'bloom', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_bloom: 2 }, cosmetics: { bell_orb: 1 } },
  paw_pad:         { garden: [{ family: 'bloom', rank: 2, n: 2 }, { family: 'bloom', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_bloom: 2 }, cosmetics: { heart_paw: 1 } },
  bell_cushion:    { garden: [{ family: 'grain', rank: 2, n: 2 }, { family: 'grain', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_grain: 2 }, cosmetics: { bell_orb: 1 } },
  galaxy_orb:      { garden: [{ family: 'night', rank: 2, n: 2 }, { family: 'night', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_night: 2 }, cosmetics: { star_bottle: 1 } },
  star_wand:       { garden: [{ family: 'night', rank: 2, n: 2 }, { family: 'night', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_night: 2 }, cosmetics: { planet_chime: 1 } },
  starlit_tent:    { garden: [{ family: 'bloom', rank: 2, n: 2 }, { family: 'bloom', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_bloom: 2 }, cosmetics: { traveler_backpack: 1 } },
  astro_telescope: { garden: [{ family: 'mint',  rank: 2, n: 2 }, { family: 'mint',  rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_mint: 2 }, cosmetics: { planet_chime: 1 } },
  rune_circle:     { garden: [{ family: 'night', rank: 2, n: 2 }, { family: 'night', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_night: 2 }, cosmetics: { floating_spellbook: 1 } },
  butterfly_fountain:{ garden: [{ family: 'mint', rank: 2, n: 2 }, { family: 'mint', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_mint: 2 }, cosmetics: { vine_trellis: 1 } },
  gem_display:     { garden: [{ family: 'grain', rank: 2, n: 2 }, { family: 'grain', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_grain: 2 }, cosmetics: { brass_cart: 1 } },
  crystal_rose:    { garden: [{ family: 'mint',  rank: 2, n: 2 }, { family: 'mint',  rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_mint: 2 }, cosmetics: { clover: 1 } },
  stellar_compass: { garden: [{ family: 'mint',  rank: 2, n: 2 }, { family: 'mint',  rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_mint: 2 }, cosmetics: { gold_abacus: 1 } },
  alchemist_scale: { garden: [{ family: 'bloom', rank: 2, n: 2 }, { family: 'bloom', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_bloom: 2 }, cosmetics: { floating_spellbook: 1 } },
  fortune_toad:    { garden: [{ family: 'grain', rank: 2, n: 2 }, { family: 'grain', rank: 3, n: 2 }], mineral: { layer: 2, portions: 8 }, mats: { star_core: 1, ess2_grain: 2 }, cosmetics: { gold_abacus: 1 } },

  // ---- 传说 14 件 · r3×3+r4×1 + L3-L7×12 + 核心×10+本族月华×4 + 吃史诗×1 ----
  star_bauble:      { garden: [{ family: 'night', rank: 3, n: 3 }, { family: 'night', rank: 4, n: 1 }], mineral: { layer: 3, portions: 12 }, mats: { star_core: 10, ess2_night: 4 }, cosmetics: { galaxy_orb: 1 } },
  cat_cake_stand:   { garden: [{ family: 'grain', rank: 3, n: 3 }, { family: 'grain', rank: 4, n: 1 }], mineral: { layer: 3, portions: 12 }, mats: { star_core: 10, ess2_grain: 4 }, cosmetics: { cream_teacup: 1 } },
  pink_paw_pendant: { garden: [{ family: 'bloom', rank: 3, n: 3 }, { family: 'bloom', rank: 4, n: 1 }], mineral: { layer: 3, portions: 12 }, mats: { star_core: 10, ess2_bloom: 4 }, cosmetics: { paw_pad: 1 } },
  gem_paw_disc:     { garden: [{ family: 'grain', rank: 3, n: 3 }, { family: 'grain', rank: 4, n: 1 }], mineral: { layer: 3, portions: 12 }, mats: { star_core: 10, ess2_grain: 4 }, cosmetics: { gem_display: 1 } },
  neon_cat_frame:   { garden: [{ family: 'mint',  rank: 3, n: 3 }, { family: 'mint',  rank: 4, n: 1 }], mineral: { layer: 3, portions: 12 }, mats: { star_core: 10, ess2_mint: 4 }, cosmetics: { stellar_compass: 1 } },
  glass_greenhouse: { garden: [{ family: 'mint',  rank: 3, n: 3 }, { family: 'mint',  rank: 4, n: 1 }], mineral: { layer: 3, portions: 12 }, mats: { star_core: 10, ess2_mint: 4 }, cosmetics: { butterfly_fountain: 1 } },
  crystal_throne:   { garden: [{ family: 'mint',  rank: 3, n: 3 }, { family: 'mint',  rank: 4, n: 1 }], mineral: { layer: 3, portions: 12 }, mats: { star_core: 10, ess2_mint: 4 }, cosmetics: { gem_display: 1 } },
  balloon_basket:   { garden: [{ family: 'bloom', rank: 3, n: 3 }, { family: 'bloom', rank: 4, n: 1 }], mineral: { layer: 4, portions: 12 }, mats: { star_core: 10, ess2_bloom: 4 }, cosmetics: { starlit_tent: 1 } },
  galaxy_dome:      { garden: [{ family: 'mint',  rank: 3, n: 3 }, { family: 'mint',  rank: 4, n: 1 }], mineral: { layer: 4, portions: 12 }, mats: { star_core: 10, ess2_mint: 4 }, cosmetics: { astro_telescope: 1 } },
  starry_wizard_hat:{ garden: [{ family: 'night', rank: 3, n: 3 }, { family: 'night', rank: 4, n: 1 }], mineral: { layer: 4, portions: 12 }, mats: { star_core: 10, ess2_night: 4 }, cosmetics: { rune_circle: 1 } },
  treasure_basin:   { garden: [{ family: 'grain', rank: 3, n: 3 }, { family: 'grain', rank: 4, n: 1 }], mineral: { layer: 5, portions: 12 }, mats: { star_core: 10, ess2_grain: 4 }, cosmetics: { fortune_toad: 1 } },
  jade_sanctuary:   { garden: [{ family: 'mint',  rank: 3, n: 3 }, { family: 'mint',  rank: 4, n: 1 }], mineral: { layer: 6, portions: 12 }, mats: { star_core: 10, ess2_mint: 4 }, cosmetics: { crystal_rose: 1 } },
  galaxy_atlas:     { garden: [{ family: 'night', rank: 3, n: 3 }, { family: 'night', rank: 4, n: 1 }], mineral: { layer: 6, portions: 12 }, mats: { star_core: 10, ess2_night: 4 }, cosmetics: { stellar_compass: 1 } },
  philosopher_stone:{ garden: [{ family: 'grain', rank: 3, n: 3 }, { family: 'grain', rank: 4, n: 1 }], mineral: { layer: 7, portions: 12 }, mats: { star_core: 10, ess2_grain: 4 }, cosmetics: { alchemist_scale: 1 } },
};

// 用 v2 配方覆盖外观定义里的旧 recipe(旧 ess/gems/mineral 字段不再参与判定)
COSMETIC_ITEMS.forEach((it) => {
  const r = SYNTH_RECIPES[it.id];
  if (r) it.recipe = r;
});

// 宝石材料(矿洞 8 种宝石)：key = 矿物 img 短名，供配方 gems 字段与合成材料页引用
const GEM_KEYS = ['gem_marble', 'gem_mica', 'gem_fluorite', 'gem_amber',
                  'gem_mint', 'gem_aquamarine', 'gem_crystal', 'gem_agate'];
const GEM_META = {};
MINERALS.forEach((m) => {
  if (m.kind !== 'gem') return;
  const key = m.img.replace('mine/', '');
  GEM_META[key] = { key, type: m.type, name: m.name, icon: m.img };
});

// ============================================================
// ★★★ 研发系统（奶牛博士 type=9 解锁，Cookie Clicker 式永久升级）★★★
// ------------------------------------------------------------
// 参考 Cookie Clicker 的建筑升级：同种猫养到指定只数后，研究所出现一档「翻倍」，
// 花猫草买下后该猫整体产量 ×2，可叠加。与 CC 不同的是这里只保留翻倍里程碑，
// 其余自主玩法后续再设计。
//   · 解锁点 MILESTONES 比 CC 更靠前、档数更少，节奏更快
//   · 每档价格 = 该档里程碑只数下(含已购倍率)的产量 × MILESTONE_SECONDS 秒
//     × COST_GROWTH^档位，买下后约 MILESTONE_SECONDS 秒回本，档位越高回本越久
//   · 等级持久化于 SAVE_KEY，gm.reset()/闭关时清空
// ============================================================
const RESEARCH_CONFIG = {
  UNLOCK_TYPE: 9,           // 奶牛博士(type=9)解锁研究所
  ARRIVE_SCORE: 10000,      // 累计猫草达到该值后，奶牛博士自动来到庭院(免费获得，不可购买)
  SAVE_KEY: 'douyin_bzm_research',
  // 高周目似曾相识：研发成本不随周目变化(研发每周目独立、只消耗猫草，成本恒定)。
  // "高周目重研发更快"来自后期天赋树加成下猫草产出暴涨，同理可一键研发批量补齐。
  // 博士对"似曾相识"的敏感度：重生次数 ≥ HIGH_REBIRTH_MIN 时，有 HIGH_REBIRTH_CHANCE 概率突然觉得见过你。
  HIGH_REBIRTH_MIN: 1,
  HIGH_REBIRTH_CHANCE: 0.25,
  DIALOGUE_HIGH_REBIRTH: [
    '咱俩……是不是在哪儿见过？',
    '等一下，这个场景我好像经历过。连你翻白眼的样子都一模一样。',
    '奇怪，明明才刚刚开张，我却觉得咱们已经聊过很多次了。',
    '我的记性在学术界是出了名的好，好到我经常记不起自己记过什么——不过你，我确实见过。',
  ],
  // 奶牛博士台词：看上去很博学，其实"清澈的愚蠢"(进入页面/点新研发时随机播一句)
  DIALOGUE_ENTER: [
    '欢迎来到研究所！本博士上知天文下知猫草，具体知什么——咱们边做边想。',
    '做学问嘛，最重要的是：先把结论想好，再回头去找证据。',
    '根据我三百年的研究，猫草最好的吃法是……直接吃。',
    '别问为什么，问就是量子纠缠。',
    '这个实验我做过，非常成功，虽然当时忘了记录。',
    '知识就像猫薄荷，闻多了会上头。',
    '我的博士学位是荣誉的，含金量很高，主要高在"荣誉"两个字上。',
    '放心，本博士从不犯错。上次犯错，是上周目的事了。',
    '科研第一步：把猫草堆得比问题高。',
    '你来得正好，我刚好想到一个绝妙的点子——完了，又忘了。',
    '所谓研究，就是把猫草用掉，然后看起来很忙。',
    '我看过很多书，多到我不太确定有没有看过。',
  ],
  DIALOGUE_UPGRADE: [
    '突破了！虽然我也不太清楚突破了什么。',
    '数据非常完美，完美到我都不敢细看。',
    '这一步很关键，关键在哪我还在想。',
    '成功了！接下来只要让它看起来像是设计好的就行。',
    '理论上这不可能成功，所以它一定是成功了。',
    '嗯……和我预想的完全不一样，但这也是一种结果。',
    '恭喜你，你刚刚为科学贡献了一大把猫草。',
    '别急，真正的科学，是不需要重复验证的。',
    '我把这个现象命名为——"大概、也许、可能"。',
    '看，猫草变少了，说明我们的研究正在飞速进展。',
    '记录一下：结论暂缺，但信心很足。',
    '实验顺利！顺利得像是运气，而不是实力。',
  ],
  // ---- 里程碑翻倍：每种猫一条线，按持有只数逐档解锁 ----
  // 达到 MILESTONES[i] 只 → 可购买第 i+1 档(花猫草)，每档该猫产量 ×2。
  // P0 校准：实际持有猫数约 47~162 只，旧阈值 150/200 永远够不到，第 7 天研发卡在 3~5 档。
  //   sim 预演后改为 10/20/35/55/80/105：第 1 天到中段(3~5 档)，
  //   第 2~3 天主力线摸到末档，又不至于开局一天全解锁。
  MILESTONES: [10, 20, 35, 55, 80, 105],
  DOUBLE: 2,               // 每档倍率
  MILESTONE_SECONDS: 300,  // 价格 = 该档产量基准 × 300 秒(约 5 分钟回本)
  COST_GROWTH: 1.6,        // 档位越高越贵(回本时间随之变长)
  // 每种猫咪单独取名（顺序与投入无关，仅决定面板展示顺序）
  CAT_RESEARCH: [
    { type: 0, name: '猫爪磨砺',   icon: '🐾' },
    { type: 1, name: '虎纹狩猎术', icon: '🐯' },
    { type: 2, name: '白猫心法',   icon: '🤍' },
    { type: 3, name: '狸花潜行学', icon: '🐈' },
    { type: 4, name: '宇航推进学', icon: '🚀' },
    { type: 5, name: '暹罗王室课', icon: '👑' },
    { type: 6, name: '老板经济学', icon: '💼' },
    { type: 7, name: '元婴吐纳术', icon: '🧘' },
    { type: 8, name: '魔法奥义',   icon: '✨' },
  ],
};

// 研究所面板布局(全屏卡片；研究线列表用卷轴式滚动视口 list，每行图标+名称+等级+效果+成本+升级按钮)
// 底部区：左下"一键研发"按钮(高周目重研发时一键补齐) + 右下奶牛博士立绘(可点击听他胡诌) + 台词气泡
const LAYOUT_RESEARCH = {
  card: { x: 80, y: 100, w: 560, h: 1000 },
  title: { x: 260, y: 140, fontSize: 32 },
  subtitle: { x: 260, y: 178, fontSize: 16 },  // "奶牛博士实验室 · 永久升级"
  // 滚动视口：内容高 = 行数 × (rowH+gap)，超出视口 h 时用拖动滚动(右侧细滚动条)
  list: { x: 100, y: 210, w: 496, h: 600, rowW: 496, rowH: 110, gap: 10 },
  scroll: { x: 602, w: 8, minThumb: 40 },
  dragSlop: 8,
  // 行内元素(坐标相对行左上角)
  rowIcon: { x: 14, y: 27, size: 56, fontSize: 34 },
  rowName: { x: 84, y: 16, fontSize: 22 },
  rowDesc: { x: 84, y: 46, fontSize: 16 },
  rowLevel: { x: 84, y: 76, fontSize: 16 },
  upBtn: { w: 120, h: 56, fontSize: 18, r: 12 },  // 行右对齐
  closeBtn: { x: 535, y: 104, w: 96, h: 96, fontSize: 48 },
  // 底部：一键研发(左) + 立绘(右下角) + 台词气泡(立绘左侧)
  batchBtn: { x: 118, y: 966, w: 300, h: 84, fontSize: 24 },
  portrait: { x: 434, y: 818, w: 186, h: 264 },
  bubble: { x: 104, y: 824, w: 320, h: 134, fontSize: 17 },
  sayDuration: 5.0,   // 台词气泡自动消失时间(秒)
};

// ============================================================
// ★★★ 元婴重生（闭关修炼）系统 ★★★
// ------------------------------------------------------------
// 参考 Cookie Clicker 的升天(Heavenly)体系：本轮回累计产出越多，闭关凝聚的
// 「修为」越多；元婴喵(type=7)引路闭关，出关后「猫咪拥有全部重置」(家里关门
// 装修，重新开始)，但用修为点出的「天赋树」永久保留，形成长期成长曲线。
//
// 天赋树数据模型(branches 即树的节点)：
//   tier/col  —— 层级与列(0..3，可用 0.5 等半格让节点居中)，UI 按此布局并连前置线
//   reqs      —— 前置节点 id 数组(全部达到 ≥1 级才可参悟)；[] 为根节点
//   baseCost  —— 首级花费(修为)；growth —— 每级成本增长率；maxLevel —— 等级上限
//   bonus/perLevel(+可选 bonus2/perLevel2) —— 每级加成，计入 GameManager.getTotalBonus
//   placeholder: true —— 纯占位节点(显示"敬请期待"，不可参悟、无加成)
// 现有可用加成类型：scoreRate / clickValue / gardenGrowth / mutationRate /
//                  minerEfficiency / mineralDrop / exploreReward
// 调参：加节点只需在 branches 追加一项(实体)或加 placeholder:true(占位)；连线与
//       门禁由 RebirthSystem/UI 自动推导，无需改代码。
// ============================================================
const REBIRTH_CONFIG = {
  UNLOCK_TYPE: 7,          // 元婴喵引路(持有数 > 0)；重生过 1 次后永久可进面板
  SAVE_KEY: 'douyin_bzm_rebirth',
  // 天赋点：按「主世界累计猫草」发放，累计值跨周目不清零(转生保留)。
  //   TP = floor((累计猫草 / DIVISOR) ^ EXP)，只增不减；不用当轮 runEarned。
  //   三界共用同一套公式；魔法界只在折算系数上略高(MULT.magic=1.1)，不另设 base。
  //   转生门槛与本次所得都由池子在运行时推导，配置改动会自动跟随。
  //   注意：界面文案不展示本公式。
  // 指数从 0.5 提到 1.2：0.5 时第 N 点要 1e11×N²，高点数越往后越攒不出来；
  // 1.2 下只要 1e11×N^0.833，后期点数才跟得上每档 ×3 的门槛。第 1 点两种指数都锁在 1e11。
  TALENT_POINT: {
    DIVISOR: 1e11,
    EXP: 1.2,
    MULT: { main: 1, fairy: 1, magic: 1.1 },
  },
  ANIM_SECONDS: 2.6,       // 闭关(家里装修)动画时长
  CONFIRM_TIP: '闭店重置猫咪、猫草、矿层、田块、研发；材料、外观、道具、成就、天赋保留。',
  // 闭关前"元婴喵引路"对话：有序数组，逐句点击推进(右上角可跳过，或直接点"我要闭关")
  // 这是关键的一次性引导——保证玩家不会"一串文字一闪而过"就错过了转生
  INTRO_MIN_SHOW: 0.7,      // 每句最短停留(秒)，防止连点飞速划过
  DIALOGUE_INTRO: [
    '喵呜——你终于来了。我是元婴喵，这座庭院里唯一懂"修炼"的猫。',
    '你眼下的猫咪、猫草、矿产、花园……都只是这一季的热闹罢了。',
    '而闭店，就是让这一季到此为止：猫咪各自散去，猫草清仓归零。',
    '修为会跟着你走进下一个周目。猫草会散，猫咪会走，修为不会。',
    '热闹之外的东西我都替你收着：外观、背包材料、道具、成就，一样不少。',
    '等下周目重新开张，猫咪们会像回家一样熟门熟路——只有奶牛博士什么都记不住。',
    '准备好了吗？点下面的按钮，我们就闭店歇业，下一周目再见。',
  ],
  // 修为 → 轮回倍率：prestigeMult = 1 + XIUWEI_RATE × (totalDao + totalMana)
  //   加法合并单池（两界计数仍分开存，仅供界面显示），不再两界相乘。
  //   点数本身无上限；永久乘数有硬上限 PRESTIGE_CAP（达到后不再增长）。
  //   只乘自动猫草产出；离线领取已按加成后总产出结算，不再重复乘。
  // 系数从 0.01 压到 0.001：0.01 时每点 +1%，100 点就 +100%，中前期很快顶到上限；
  // 0.001 是每点 +0.1%，30 天和 365 天的曲线才拉得开。
  XIUWEI_RATE: 0.001,
  // 上限从 100 抬到 1000：×100 第 ~75 天封顶、3 年只到第 16 档，第 17 档以后够不着；
  // ×1000 封顶推到 ~第 82 天、3 年能走到第 19 档。再往上（×10000）第 1 年就把树买空。
  // 上面那句 17~18 档是 ×1000 的口径；17.3 节里第 365 天只到第 15 档，那张表是按 ×100 跑的，别混用。
  // ×100 会把第 365 天应有的倍率削成平台(第 ~75 天触顶)；×1000 让第 365 天能走到第 17~18 档。
  PRESTIGE_CAP: 1000,
  // 跨档门槛：天赋树每一档的首级价格。节点只写 tier 下标，实际价格从这里取；
  //   扩档(10+)只改这个数组，代码里不出现「六档」这类硬编码。
  // 最早只有六档 1/9/54/164/471/1438，后按每档约 3 倍续到 16 档；
  // 第 13 档开始单档等待超过 30 天，是旧 ×100 上限在第 75 天封顶造成的，抬到 ×1000 后才重新复核。
  GATE_LADDER: [1, 9, 54, 164, 471, 1438, 4314, 12942, 38826, 116478,
    349434, 1048302, 3144906, 9434718, 28304154, 84912462],
  // 同一节点连续升级：每级价格 = round(该档首级 × LEVEL_GROWTH^等级)，跨档才换 GATE_LADDER。
  LEVEL_GROWTH: 1.3,
  // 节点默认层数上限。Infinity = 不封顶；需要单级/定级的节点在自身 maxLevel 里收窄。
  // 层数默认不封顶：门槛每档 ×3，手里多出来的点总得有地方塞，封顶后点数立刻变死钱。
  // 只给 1 级的根节点在自己 maxLevel 里收窄，这里不写死任何树。
  LEVEL_CAP: Infinity,
  // 修为天赋树的「时间成本」刻度：节点向下推进按 日 → 周 → 月 → 季 → 半年 递进。
  //   days 仅用于界面提示与数值审查，不参与计算；实际成本由 GATE_LADDER[tier] 与 LEVEL_GROWTH 推导。
  TIME_TIERS: {
    day:     { days: 1,   label: '日',   text: '约 1 天' },
    week:    { days: 7,   label: '周',   text: '约 1 周' },
    month:   { days: 30,  label: '月',   text: '约 1 月' },
    quarter: { days: 90,  label: '季',   text: '约 1 季' },
    half:    { days: 180, label: '半年', text: '约半年' },
  },
  branches: [
    // ---- 中心：猫草本源（根）----
    // 至少 1 级才解锁五条方向线；根只保留一级，保证门槛从 1 直接跳到下一档 9。
    { id: 'maocao', name: '猫草本源', icon: '🌾', group: 'root', pos: { x: 360, y: 268 },
      reqs: [], tier: 0, maxLevel: 1, bonus: 'scoreRate', perLevel: 45,
      timeTiers: ['day'], desc: '总猫草获取 +{v}%' },

    // ---- 五条方向线：从中心向外发散，每条 3 个串联节点(阶段 Ⅰ→Ⅱ→Ⅲ) ----
    // 跨档门槛由 GATE_LADDER 提供（tier 下标），同一档内多节点首级价格一致，门槛在该档停留到整档买完。
    //   节点内部升级按 LEVEL_GROWTH=1.3 递增、默认不封顶；跨档才换 GATE_LADDER，不要用 1.3。
    // 园艺：花园生长/收获
    { id: 'garden_1', name: '园艺·启', icon: '🌱', group: 'garden', pos: { x: 140, y: 356 },
      reqs: ['maocao'], tier: 1, maxLevel: 1, bonus: 'gardenGrowth', perLevel: 15,
      timeTier: 'day', desc: '花园生长 +{v}%' },
    { id: 'garden_2', name: '园艺·盛', icon: '🪴', group: 'garden', pos: { x: 140, y: 444 },
      reqs: ['garden_1'], tier: 2, maxLevel: 1, bonus: 'gardenGrowth', perLevel: 25,
      timeTier: 'week', desc: '花园生长 +{v}%' },
    { id: 'garden_3', name: '园艺·丰', icon: '🌿', group: 'garden', pos: { x: 140, y: 532 },
      reqs: ['garden_2'], tier: 3, maxLevel: 1, bonus: 'gardenGrowth', perLevel: 40,
      bonus2: 'mutationRate', perLevel2: 5, timeTier: 'month',
      desc: '花园生长 +{v}%、变异率 +{v2}%' },

    // 矿物：挖矿效率/稀有矿
    { id: 'mine_1', name: '矿物·启', icon: '⛏️', group: 'mine', pos: { x: 250, y: 356 },
      reqs: ['maocao'], tier: 1, maxLevel: 1, bonus: 'minerEfficiency', perLevel: 15,
      timeTier: 'day', desc: '挖矿效率 +{v}%' },
    { id: 'mine_2', name: '矿物·盛', icon: '🪨', group: 'mine', pos: { x: 250, y: 444 },
      reqs: ['mine_1'], tier: 2, maxLevel: 1, bonus: 'minerEfficiency', perLevel: 25,
      timeTier: 'week', desc: '挖矿效率 +{v}%' },
    { id: 'mine_3', name: '矿物·丰', icon: '💎', group: 'mine', pos: { x: 250, y: 532 },
      reqs: ['mine_2'], tier: 3, maxLevel: 1, bonus: 'minerEfficiency', perLevel: 40,
      bonus2: 'mineralDrop', perLevel2: 10, timeTier: 'month',
      desc: '挖矿效率 +{v}%、稀有矿 +{v2}%' },

    // 离线猫草
    { id: 'off_grass_1', name: '离线草·启', icon: '🌙', group: 'off_grass', pos: { x: 360, y: 356 },
      reqs: ['maocao'], tier: 1, maxLevel: 1, bonus: 'offlineGrass', perLevel: 15,
      timeTier: 'day', desc: '离线猫草 +{v}%' },
    { id: 'off_grass_2', name: '离线草·盛', icon: '💤', group: 'off_grass', pos: { x: 360, y: 444 },
      reqs: ['off_grass_1'], tier: 2, maxLevel: 1, bonus: 'offlineGrass', perLevel: 25,
      timeTier: 'week', desc: '离线猫草 +{v}%' },
    { id: 'off_grass_3', name: '离线草·丰', icon: '🌃', group: 'off_grass', pos: { x: 360, y: 532 },
      reqs: ['off_grass_2'], tier: 3, maxLevel: 1, bonus: 'offlineGrass', perLevel: 40,
      timeTier: 'month', desc: '离线猫草 +{v}%' },

    // 离线园艺
    { id: 'off_garden_1', name: '离线园·启', icon: '🍃', group: 'off_garden', pos: { x: 470, y: 356 },
      reqs: ['maocao'], tier: 1, maxLevel: 1, bonus: 'offlineGarden', perLevel: 15,
      timeTier: 'day', desc: '离线园艺生长 +{v}%' },
    { id: 'off_garden_2', name: '离线园·盛', icon: '🌾', group: 'off_garden', pos: { x: 470, y: 444 },
      reqs: ['off_garden_1'], tier: 2, maxLevel: 1, bonus: 'offlineGarden', perLevel: 25,
      timeTier: 'week', desc: '离线园艺生长 +{v}%' },
    { id: 'off_garden_3', name: '离线园·丰', icon: '🌛', group: 'off_garden', pos: { x: 470, y: 532 },
      reqs: ['off_garden_2'], tier: 3, maxLevel: 1, bonus: 'offlineGarden', perLevel: 40,
      timeTier: 'month', desc: '离线园艺生长 +{v}%' },

    // 离线矿物
    { id: 'off_mine_1', name: '离线矿·启', icon: '🕳️', group: 'off_mine', pos: { x: 580, y: 356 },
      reqs: ['maocao'], tier: 1, maxLevel: 1, bonus: 'offlineMine', perLevel: 15,
      timeTier: 'day', desc: '离线挖矿 +{v}%' },
    { id: 'off_mine_2', name: '离线矿·盛', icon: '⛰️', group: 'off_mine', pos: { x: 580, y: 444 },
      reqs: ['off_mine_1'], tier: 2, maxLevel: 1, bonus: 'offlineMine', perLevel: 25,
      timeTier: 'week', desc: '离线挖矿 +{v}%' },
    { id: 'off_mine_3', name: '离线矿·丰', icon: '💠', group: 'off_mine', pos: { x: 580, y: 532 },
      reqs: ['off_mine_2'], tier: 3, maxLevel: 1, bonus: 'offlineMine', perLevel: 40,
      timeTier: 'month', desc: '离线挖矿 +{v}%' },

    // ---- 仙界层：五条方向都到阶段 Ⅰ 才解锁基础灵石 ----
    // 「抉择点」：先开灵石线还是先把表世界产量堆满，由玩家自己权衡。
    { id: 'fairy_stone', name: '仙界·灵石', icon: '🔷', group: 'fairy', pos: { x: 360, y: 612 },
      reqs: ['garden_1', 'mine_1', 'off_grass_1', 'off_garden_1', 'off_mine_1'],
      tier: 4, maxLevel: 1, bonus: 'fairyStoneRate', perLevel: 20,
      timeTier: 'month', desc: '仙界灵石产出 +{v}%' },

    // ---- 仙界对应资源加成：灵石基础解锁后才开放 ----
    // 跨档门槛取 GATE_LADDER 第 5 档；节点内部按 1.3 递增且不封顶（1438/1869/2430/3159...），跨档不混用 1.3。
    { id: 'fairy_plant', name: '灵植', icon: '🌿', group: 'fairy', pos: { x: 140, y: 692 },
      reqs: ['fairy_stone'], tier: 5,
      bonus: 'fairyPlantYield', perLevel: 8, bonus2: 'fairyPlantSpeed', perLevel2: 8,
      timeTiers: ['month', 'quarter', 'half'],
      desc: '灵植产量 +{v}%、生长 +{v2}%' },
    { id: 'fairy_ore', name: '灵蕴', icon: '🔹', group: 'fairy', pos: { x: 250, y: 692 },
      reqs: ['fairy_stone'], tier: 5,
      bonus: 'fairyOreRate', perLevel: 8,
      timeTiers: ['month', 'quarter', 'half'], desc: '灵蕴开采 +{v}%' },
    { id: 'fairy_craft', name: '灵器', icon: '⚒️', group: 'fairy', pos: { x: 360, y: 692 },
      reqs: ['fairy_stone'], tier: 5,
      bonus: 'fairyCraftSpeed', perLevel: 8,
      timeTiers: ['month', 'quarter', 'half'], desc: '灵器炼制 +{v}%' },
    { id: 'fairy_exp', name: '历练', icon: '🧭', group: 'fairy', pos: { x: 470, y: 692 },
      reqs: ['fairy_stone'], tier: 5,
      bonus: 'fairyExploreYield', perLevel: 8, bonus2: 'fairyExploreQuality', perLevel2: 4,
      timeTiers: ['month', 'quarter', 'half'],
      desc: '历练产量 +{v}%、品质 +{v2}%' },
    { id: 'explore_main', name: '探索', icon: '🗺️', group: 'fairy', pos: { x: 580, y: 692 },
      reqs: ['fairy_stone'], tier: 5,
      bonus: 'exploreReward', perLevel: 10,
      timeTiers: ['month', 'quarter', 'half'],
      desc: '探索收益 +{v}%（固收，独立于轮回倍率）' },
  ],
};

// ---------- 闭关面板布局（修为余额 + 天赋树 + 节点详情 + 闭关按钮）----------
const LAYOUT_REBIRTH = {
  card: { x: 80, y: 90, w: 560, h: 1040 },
  title: { x: 240, y: 132, fontSize: 32 },
  subtitle: { x: 240, y: 168, fontSize: 16 },
  daoLabel: { x: 240, y: 196, fontSize: 17 },
  // 天赋树：节点坐标直接写在 REBIRTH_CONFIG.branches[].pos（从中心向外发散）
  tree: { cx: 360, colGap: 128, top: 244, tierGap: 124, nodeR: 26, iconFontSize: 22, nameFontSize: 11 },
  // 选中节点详情条
  detail: { x: 100, y: 812, w: 520, h: 84, iconX: 20, iconSize: 50,
    nameX: 82, nameY: 24, descY: 54, btnW: 118, btnH: 54, btnFontSize: 18 },
  gainText: { x: 360, y: 916, fontSize: 19 },
  warn: { x: 360, y: 938, fontSize: 13 },
  btn: { x: 200, y: 958, w: 320, h: 64, fontSize: 26 },
  closeBtn: { x: 535, y: 96, w: 96, h: 96, fontSize: 48 },
  hint: { x: 360, y: 1046, fontSize: 13 },
};

// ---------- 重开前拦截弹窗（未收材料 / 未归队 / 未领取 / 未结算）----------
// 点闭关入口即拦截，不进入引路对话；同类格子合并成 1 行，N 按「处」计。
const LAYOUT_REBIRTH_BLOCK = {
  card: { x: 90, y: 296, w: 540, h: 590 },
  title: { y: 352, fontSize: 26 },
  text: { x: 360, y: 400, w: 470, fontSize: 16, lineGap: 24, maxLines: 2 },
  rowY: 470, rowGap: 40, rowH: 34, rowFont: 15,
  goBtn: { x: 120, y: 748, w: 200, h: 64, fontSize: 20, text: '🧹 去处理' },
  giveBtn: { x: 400, y: 748, w: 200, h: 64, fontSize: 19, text: '取消并放弃' },
  hint: { x: 360, y: 838, fontSize: 12 },
  // 二次确认：放弃材料会作废
  confirmCard: { x: 120, y: 380, w: 480, h: 420 },
  confirmTitle: { y: 440, fontSize: 24 },
  confirmText: { x: 360, y: 500, w: 400, fontSize: 15, lineGap: 26, maxLines: 4 },
  confirmYes: { x: 130, y: 690, w: 210, h: 66, fontSize: 20, text: '仍然放弃' },
  confirmNo: { x: 380, y: 690, w: 210, h: 66, fontSize: 20, text: '回去收菜' },
};

// ---------- 闭关动画(家里关门装修)遮罩 + 出关结果弹窗 ----------
const LAYOUT_REBIRTH_ANIM = {
  iconY: 430, iconSize: 72,
  title: { y: 526, fontSize: 34 },
  sub: { y: 578, fontSize: 20 },
  bar: { x: 210, y: 646, w: 300, h: 14, r: 7 },
  resultCard: { x: 160, y: 440, w: 400, h: 320 },
  resultTitle: { y: 500, fontSize: 28 },
  resultIcon: { y: 570, fontSize: 56 },
  resultGain: { y: 640, fontSize: 24 },
  resultDesc: { y: 682, fontSize: 17 },
  resultHint: { y: 726, fontSize: 15 },
};

// ---------- 闭关前"元婴喵引路"对话布局（立绘 + 对话框 + 跳过 + 我要闭关）----------
// 先让元婴喵把"转生是什么"讲一遍，再进入确认弹窗；避免玩家被一串文字提示晃过去
const LAYOUT_REBIRTH_INTRO = {
  dim: 'rgba(28,14,52,0.92)',          // 全屏压暗(紫色夜观感)
  portrait: { x: 250, y: 236, w: 220, h: 300 },  // 元婴喵立绘(cats/yuanying 缺图时 emoji 兜底)
  nameTag: { x: 360, y: 566, fontSize: 22, text: '元婴喵 · 引路人' },
  card: { x: 60, y: 600, w: 600, h: 300 },       // 对话栏
  text: { x: 360, y: 692, w: 520, fontSize: 22, lineGap: 34, maxLines: 5 },
  step: { x: 360, y: 862, fontSize: 15 },
  hint: { x: 360, y: 884, fontSize: 15, text: '点击对话栏继续 ▸' },
  skipBtn: { x: 556, y: 92, w: 124, h: 58, fontSize: 22, text: '跳过 ▶▶' },
  btn: { x: 190, y: 950, w: 340, h: 80, fontSize: 28, text: '我要闭店' },
  btnHint: { x: 360, y: 1060, fontSize: 14, text: '闭店后下周目重新开张 · 外观、材料、道具、成就都会继承' },
};

// ---------- 转生确认弹窗布局（转生情况 + 预览天赋树 + 确定/再想想）----------
// 对话之后弹出：明确告诉玩家"得到什么/失去什么"，可先预览天赋树，再决定是否确定闭关
const LAYOUT_REBIRTH_ASK = {
  card: { x: 120, y: 280, w: 480, h: 690 },
  title: { y: 322, fontSize: 28, text: '🏮 闭店 · 重开确认' },
  portrait: { x: 336, y: 360, w: 48, h: 72 },   // 小立绘(缺图时 emoji 兜底)
  gain: { y: 500, fontSize: 27 },
  gainSub: { y: 534, fontSize: 14, text: '本周目累计产出越多，修为越多' },
  keep: { y: 580, fontSize: 14 },
  lose: { y: 610, fontSize: 14 },
  warn: { y: 646, fontSize: 13 },
  previewBtn: { x: 170, y: 680, w: 380, h: 58, fontSize: 21, text: '🔍 预览天赋树' },
  // 下周目去向(阵营)选择条：留在庭院 / 喵仙界 / 魔法学院
  // 破解「魔法周目锁死仙界入口」：闭店时可改选去向，阵营互斥只在单周目内生效
  worlds: { label: '闭店后，下一季想去哪里', labelY: 766, labelSize: 15,
    y: 786, h: 58, w: 138, gap: 12, fontSize: 17 },
  cancelBtn: { x: 150, y: 862, w: 170, h: 66, fontSize: 22, text: '再想想' },
  okBtn: { x: 400, y: 862, w: 170, h: 66, fontSize: 22, text: '确定闭店' },
  hint: { y: 950, fontSize: 13 },
};

// ============================================================
// ★★★ 喵仙界（第一个转生世界）★★★
// ------------------------------------------------------------
// 资源隔离：仙界图片走 fairy 分组，不进首包；素材已并入 meowstar 分包。
//   首次进入仙界时由 assets.js 按组本地解码并缓存，再次进入直接复用；不联网。
// 数据隔离：仙界猫(type 12–16)不写进 CATS，不会出现在主世界购猫列；
//   灵石与仙界猫数量由 FairySystem 单独存档(douyin_bzm_fairy)，与主世界猫草/猫咪互不影响。
// 猫草仍是「请猫」的通用货币：仙界猫也用猫草购买，但产出的是灵石。
// ============================================================
const FAIRY_ASSETS = {
  GROUP: 'fairy',                  // 资源分组名：assets.js 按组懒加载 / 原 RemotePackSystem 分组名
  REMOTE_PREFIX: '/fairy/images/', // 预留 CDN 目录(BASE_URL + 前缀 + key + 扩展名)
  REMOTE_ENABLED: true,            // 预留远端开关(当前运行时走 meowstar 分包本地加载)
  // 已出图 + 待出图混排：缺图时 loadAssets 返回 null，场景用「水墨圆 + 单字」兜底
  MANIFEST: [
    'scenes/fairy_wide',      // 横版云海仙山背景(按高度铺满，可左右滑动)
    'fairyui/panel_main',     // 竖版宣纸面板(9 宫格拉伸用)
    'fairyui/title_banner',   // 卷轴标题横幅(标题底)
    'fairyui/btn_long',       // 长条胶囊按钮底板(两端云纹固定，中段拉伸)
    'fairyui/btn_round',      // 圆形空底框(猫咪头像/圆钮底)
    'fairyui/icon_grass',     // 猫草图标
    'fairyui/icon_stone',     // 灵石图标
    'cats/fairy/sanxiu',      // 散修喵
    'cats/fairy/danxiu',      // 丹修喵
    'cats/fairy/tianjiao',    // 喵之天骄
    'cats/fairy/dizi',        // 喵喵大弟子
    'cats/fairy/zhanglao',    // 喵长老
    // 仙界产线入口图标(灵植 / 灵蕴 / 灵器坊 / 灵识)
    'fairyui/entry_garden', 'fairyui/entry_mine', 'fairyui/entry_craft', 'fairyui/entry_research',
    // 灵植品种(主系 4 阶)
    'fairyplant/ling_dew', 'fairyplant/ling_frost',
    'fairyplant/ling_bough', 'fairyplant/ling_fruit',
    // 灵植品种(副系 4 阶，P1 新增)
    'fairyplant/ling_moss', 'fairyplant/ling_lotus',
    'fairyplant/ling_bamboo', 'fairyplant/ling_peach',
    // 灵蕴矿石(主系 4 阶)
    'fairyore/ore_cloud', 'fairyore/ore_star',
    'fairyore/ore_chaos', 'fairyore/ore_void',
    // 灵蕴矿石(副系 4 阶，P1 新增)
    'fairyore/ore_jade', 'fairyore/ore_silver',
    'fairyore/ore_sun', 'fairyore/ore_sky',
    // P1 中间材图标(灵植 4 阶 + 灵矿 4 阶)
    'fairymat/ling_herb_1', 'fairymat/ling_herb_2',
    'fairymat/ling_herb_3', 'fairymat/ling_herb_4',
    'fairymat/ling_ore_1', 'fairymat/ling_ore_2',
    'fairymat/ling_ore_3', 'fairymat/ling_ore_4',
    // P1 普通品质器胚图标(可装备也可当材料)
    'cosmetic/fairy/cos_ling_herb_a', 'cosmetic/fairy/cos_ling_herb_b',
    'cosmetic/fairy/cos_ling_ore_a', 'cosmetic/fairy/cos_ling_ore_b',
    // 面板题图(5 个入口各一张，顶部横幅)
    'fairyui/head_garden', 'fairyui/head_mine', 'fairyui/head_craft',
    'fairyui/head_research', 'fairyui/head_explore', 'fairyui/banner_wide',
    // 印章装饰 + 朱砂框
    'fairyui/frame_cinnabar', 'fairyui/seal_cloud', 'fairyui/seal_formation',
    'fairyui/seal_mountain', 'fairyui/seal_sword', 'fairyui/seal_censer',
    'fairyui/seal_cinnabar', 'fairyui/seal_knot', 'fairyui/icon_paw',
    // 灵器成品图标(与 COSMETIC_ITEMS id 同名，配方行/背包通用)
    'fairyitem/ling_dew_pot', 'fairyitem/ling_vine_trellis',
    'fairyitem/ling_butterfly_fountain', 'fairyitem/ling_glass_greenhouse',
    'fairyitem/ling_miner_lantern', 'fairyitem/ling_brass_cart',
    'fairyitem/ling_gem_display', 'fairyitem/ling_crystal_throne',
    // 仙界杂项装饰
    'fairydeco/pine', 'fairydeco/furnace', 'fairydeco/tassel', 'fairydeco/scroll',
    'fairydeco/branch', 'fairydeco/gourd', 'fairydeco/peach',
    // 新UI · 仙界扩展件(2026-12-24 入库，待逐处接入绘制)
    'fairyui/btn_long_secondary', 'fairyui/entry_plate', 'fairyui/entry_explore',
    'fairyui/gate', 'fairyui/seal_cat', 'fairyui/tab_off', 'fairyui/tab_on',
    'fairyui/switch', 'fairyui/progress', 'fairyui/badge_dot', 'fairyui/bubble',
  ],
};

// 仙界色板：宣纸奶油底 + 淡墨灰 + 青绿 + 朱砂点睛 + 淡金云纹(与主世界木牌区分)
const FAIRY_COLORS = {
  bgFallback: '#EDF2EA',
  paper:       'rgba(250,247,240,0.95)',
  paperSolid:  '#FAF7F0',
  ink:         '#4A443C',
  inkSoft:     '#7A7368',
  border:      'rgba(150,138,118,0.85)',
  borderLight: 'rgba(196,184,160,0.55)',
  cinnabar:    '#B44A34',
  cinnabarSoft:'rgba(180,74,52,0.16)',
  gold:        '#C9A227',
  goldSoft:    'rgba(201,162,39,0.35)',
  jade:        '#5C8C74',
  stoneText:   '#2E7D63',
  dim:         'rgba(40,36,30,0.45)',
  shadow:      'rgba(90,80,66,0.18)',
};

// 仙界场景布局(720×1280 设计坐标)
const FAIRY_LAYOUT = {
  title: { x: 360, y: 88, fontSize: 38 },
  subtitle: { x: 360, y: 122, fontSize: 15 },
  catgrass: { x: 20, y: 16, w: 186, h: 48, fontSize: 21 },
  stone: { x: 214, y: 16, w: 168, h: 48, fontSize: 21 },
  buyQty: { x: 20, y: 150, w: 292, h: 44, gap: 8, fontSize: 17, options: [1, 10, 100] },
  // 仙界猫列表(左列，沿用主世界操作习惯)：5 只
  list: { x: 20, startY: 200, step: 88, w: 340, h: 76 },
  card: { icon: 56, iconX: 10, iconY: 10, nameFontSize: 21, subFontSize: 14 },
  // 右侧云台：展示当前最强的仙界猫立绘
  preview: { x: 388, y: 214, w: 300, h: 300 },
  infoCard: { x: 380, y: 560, w: 320, h: 168, fontSize: 16 },
  // 仙途历练入口(右侧，不是底部入口之一)
  explore: { x: 380, y: 744, w: 320, h: 112, fontSize: 20, subFontSize: 14 },
  // 仙界产线四入口(灵植 / 灵蕴 / 灵器坊 / 灵识)：等分四格
  entries: { x: 20, y: 1046, w: 640, h: 68, gap: 10, fontSize: 19, items: [
    { id: 'garden',   label: '灵植',   icon: 'fairyui/entry_garden' },
    { id: 'mine',     label: '灵蕴',   icon: 'fairyui/entry_mine' },
    { id: 'craft',    label: '灵器坊', icon: 'fairyui/entry_craft' },
    { id: 'research', label: '灵识',   icon: 'fairyui/entry_research' },
  ] },
  back: { x: 520, y: 1160, w: 180, h: 64, fontSize: 22 },
  hint: { x: 360, y: 1208, fontSize: 15 },
  loading: { x: 360, y: 640, fontSize: 24 },
};

// ============================================================
// 喵仙界数据：5 只仙界猫 + 元婴喵邀请对话
// ------------------------------------------------------------
// 仙界猫 type 从 12 起(10/11 留给反派喵魔道喵/黑魔法喵)，永不重排。
// cost 用猫草；baseScore 为每秒灵石产出。数值只是首版节奏，后续按天赋树再调。
// ============================================================
// 仙界是终极资源世界：产出用来合成比主世界更稀有的道具，故单价以元婴喵(1.4M)为基准
// 再放大两个数量级 —— 最低级散修喵也要 4千万猫草，一眼看出不是一个次元。
// 灵石产出仍以 1 为基数起步，价格贵、收益慢，靠转生/天赋滚起来。
const FAIRY_CONFIG = {
  SAVE_KEY: 'douyin_bzm_fairy',
  UNLOCK_REBIRTHS: 1,        // 首次闭关转生后，主界面出现仙界入口
  UNLOCK_TYPE: 7,            // 引路人：元婴喵
  SAVE_INTERVAL: 8,          // 灵石自动落盘节流(秒)
  CATS: [
    { type: 12, name: '散修喵',     img: 'cats/fairy/sanxiu',   glyph: '散',
      baseCost: 40000000,     baseScore: 1,    growth: 1.15,
      desc: '背着竹杖与葫芦，四处采药' },
    { type: 13, name: '丹修喵',     img: 'cats/fairy/danxiu',   glyph: '丹',
      baseCost: 300000000,    baseScore: 6,    growth: 1.15,
      desc: '守着丹炉，一炉青烟换一袋灵石' },
    { type: 14, name: '喵之天骄',   img: 'cats/fairy/tianjiao', glyph: '骄',
      baseCost: 2400000000,   baseScore: 45,   growth: 1.15,
      desc: '年轻一辈里最被看好的那只' },
    { type: 15, name: '喵喵大弟子', img: 'cats/fairy/dizi',     glyph: '徒',
      baseCost: 18000000000,  baseScore: 320,  growth: 1.15,
      desc: '替师门打理上下，灵石往来最熟' },
    { type: 16, name: '喵长老',     img: 'cats/fairy/zhanglao', glyph: '老',
      baseCost: 150000000000, baseScore: 2400, growth: 1.15,
      desc: '坐镇云海，一言可定一峰收成' },
  ],
  // 元婴喵解锁那一刻的一次性邀请对话(逐句点击推进)
  INTRO_MIN_SHOW: 0.6,
  DIALOGUE_INVITE: [
    '喵呜——你终于见到我了。我是元婴喵，从喵仙界来的一只修炼猫。',
    '我在云海上修炼了几百年，见过许多猫，偏偏对你这座庭院最有好感。',
    '我瞧你和我十分有缘。若你愿意，我可以带你回喵仙界看看。',
    '只是凡身去不得。你得先随我闭店歇业一次，把这一季的牵挂放下。',
    '下一周目重新开张时，主界面上会亮起一道仙门。想回来了，随时推门就是。',
  ],
  INVITE_BTN_TEXT: '好，我记下了',
  INVITE_HINT: '闭店入口已解锁 · 首次重开后，主界面出现「仙界」入口',
  // 首次踏进仙界的一次性开场对话：散修喵闻香而来，提出用灵石换猫草的合作
  OPENING_FLAG: 'fairy:opening',   // 主存档 storySeen 键，跨转生只弹一次
  OPENING_NAME: '散修喵 · 云海散修',
  OPENING_BTN_TEXT: '好，就此合作',
  OPENING_HINT: '仙界猫要价极高 · 攒足猫草再来请',
  DIALOGUE_OPENING: [
    '喵呜——新面孔。我是散修喵，云海上下，靠采药换灵石过活。',
    '你身上这股猫草味……我在云海闻了几百年，从没闻过这么鲜的。',
    '若你愿意分我一些猫草，我便替你把仙界的人脉门路一一摸清。',
    '灵石归你，猫草归我。这买卖，你看如何？',
  ],
};

// ============================================================
// 魔法学院数据：5 只魔法猫 + 魔晶 + 魔法研习
// ------------------------------------------------------------
// 第二个转生世界。猫咪 type 从 17 起(10/11 反派喵、12–16 仙界猫已占用)，永不重排。
// 货币「魔晶」与仙界灵石、主世界猫草三套独立；魔晶只换魔法研习(机制类永久加成)。
// 数值锚：与仙界同一「单价/收益」口径(约 5000 万猫草换 1 点/秒)，不做第二个更慢的世界。
// ============================================================
const MAGIC_CONFIG = {
  SAVE_KEY: 'douyin_bzm_world_magic',
  UNLOCK_REBIRTHS: 2,        // 第 2 次转生起可走魔法转生
  UNLOCK_TYPE: 8,            // 魔法猫咪(type=8)把你变成猫，才有资格
  SAVE_INTERVAL: 8,          // 魔晶自动落盘节流(秒)
  CURRENCY_NAME: '魔晶',
  CATS: [
    { type: 17, name: '魔法学徒', glyph: '🎩', img: 'cats/magic/apprentice', baseCost: 50000000, baseScore: 1, growth: 1.15,
      desc: '帽子太大，先学会把帽子变小' },
    { type: 18, name: '小魔喵',   glyph: '🐾', img: 'cats/magic/little_cat', baseCost: 375000000, baseScore: 7, growth: 1.15,
      desc: '咒语还念不全，尾巴尖已经会发光' },
    { type: 19, name: '魔药学者', glyph: '⚗️', img: 'cats/magic/potion_scholar', baseCost: 3000000000, baseScore: 55, growth: 1.15,
      desc: '坩埚里煮的不是药，是预算' },
    { type: 20, name: '咒术师',   glyph: '🔮', img: 'cats/magic/cursemaster', baseCost: 24000000000, baseScore: 430, growth: 1.15,
      desc: '一句咒语念三遍，第三遍才收钱' },
    { type: 21, name: '魔法师',   glyph: '🧙', img: 'cats/magic/magician', baseCost: 200000000000, baseScore: 3500, growth: 1.15,
      desc: '魔法学院里唯一记得所有咒语的那只' },
  ],
  ENTRY_NAME: '魔法学院',
  WARN_TIP: '魔法转生会闭店重开：猫咪、猫草、矿层、田块、研发归零；魔晶与魔法研习保留。',
  CONFIRM_OK: '开始魔法转生',
  CONFIRM_CANCEL: '再想想',
  // 魔法猫咪(type=8)首次入手时的一次性邀请对话：把玩家引到喵星乐园的秘密地下室
  INVITE_FLAG: 'magic:invite',
  INVITE_MIN_SHOW: 0.6,
  INVITE_BTN_TEXT: '好，我去喵星乐园找你',
  INVITE_HINT: '喵星乐园已解锁 · 找「秘密地下室」摊位',
  DIALOGUE_INVITE: [
    '喵呜——终于肯买下我了？我可是从魔法世界溜出来的猫。',
    '这座庭院只教你怎么把猫草越堆越高，真正的本事在规则之外。',
    '想学魔法的话，就来喵星乐园找我。我在地下室等你，那里的传送门通向魔法学院。',
    '别急着闭店。等你下定决心跟谁走，再来推那扇门。',
  ],
  // 秘密地下室(喵星球乐园内)：魔法喵在喵星球的聚集地 + 魔法学院入口
  BASEMENT_TITLE: '秘密地下室 · 魔法喵聚集地',
  BASEMENT_SUB: '喵星球地下 · 通往魔法学院的传送门',
  BASEMENT_DESC: [
    '魔法猫们围着幽紫传送门打盹，空气里全是魔晶的味道。',
    '和魔法喵聊过之后，下次闭店重开就能选魔法世界。',
  ],
  BASEMENT_ENTER: '推门进入魔法学院',
  BASEMENT_REBIRTH: '踏入魔法世界（魔法转生）',
  BASEMENT_FAIRY_LOCK: '本周目已在喵仙界，等下次闭店重开再来',
  // 一周目地下室锁着：提示要到下一周目才开
  BASEMENT_LOCK_NEXT: '这里要到下一周目才会开启',
  // 第二周目首次进入地下室：自动对话解锁魔法世界(看完即解锁，之后不再弹)
  BASEMENT_TALK_BTN: '知道了',
  BASEMENT_UNLOCK_TIP: '魔法世界已解锁 · 下次闭店重开可选魔法学院',
  DIALOGUE_BASEMENT: [
    '（石门后飘出幽幽紫光，魔法喵们一起望了过来）',
    '魔法猫咪：你终于来啦——这扇门等了你整整一个周目。',
    '魔法猫咪：传送门已经记住你了。下次闭店重开，就能选魔法世界。',
    '魔法猫咪：回去把元婴喵请回庭院吧，闭店时记得选我们这边。',
  ],
  INTRO_MIN_SHOW: 0.6,
  OPENING_FLAG: 'magic:opening',
  OPENING_NAME: '黑魔法喵 · 魔法学院引路人',
  DIALOGUE_OPENING: [
    '喵——别紧张，我不吃猫，只吃猫草利息。',
    '仙界那群猫教你把数字变大，我教你把规则改掉。',
    '买猫暴击、矿石提纯、游戏加成、合成折耗……这些才是真正的魔法。',
    '魔晶归你，这里的一切归你。只要你肯把这一季重新洗一遍。',
  ],
};

// ============================================================
// 魔法学院资源：magic 分组（与 fairy 同机制，首次进入时按组本地加载）
// 命名与仙界一一对应：scenes/ 背景、magicui/ 界面、cats/magic/ 猫咪立绘。
// 缺图时场景自动回落到代码绘制的夜紫占位，不影响可玩性。
// ============================================================
const MAGIC_ASSETS = {
  GROUP: 'magic',
  REMOTE_PREFIX: '/magic/images/', // 预留 CDN 目录
  REMOTE_ENABLED: true,            // 预留远端开关(当前运行时走 meowstar 分包本地加载)
  MANIFEST: [
    'scenes/magic_wide',              // 横版夜之哥特尖顶学院(按高铺满，居中裁切)
    'scenes/magic',                   // 竖版哥特尖顶学院(无横版时铺满)
    'scenes/magic_mist',              // 前景雾层(亮度→透明，压在画面底部)
    'scenes/magic_basement',          // 哥特地下礼堂(喵星乐园秘密地下室底图)
    'magicui/panel_main',             // 羊皮纸大面板(九宫格拉伸，低透明度叠在夜紫底上)
    'magicui/title_banner',           // 标题横幅
    'magicui/btn_round',              // 圆形徽记底(猫咪头像/图标底)
    'magicui/icon_mana',              // 魔晶
    'magicui/icon_fali',              // 法力
    'magicui/gate',                   // 魔法学院之门(预留给转生入口装饰)
    'cats/magic/apprentice',          // 魔法学徒
    'cats/magic/little_cat',          // 小魔喵
    'cats/magic/potion_scholar',      // 魔药学者
    'cats/magic/cursemaster',         // 咒术师
    'cats/magic/magician',            // 魔法师
    // 新UI · 魔法界扩展件(2026-12-24 入库，待逐处接入绘制)
    'magicui/btn_long', 'magicui/btn_long_secondary', 'magicui/entry_plate',
    'magicui/entry_garden', 'magicui/entry_mine', 'magicui/entry_craft',
    'magicui/entry_research', 'magicui/entry_trial', 'magicui/icon_paw', 'magicui/icon_moon_cat',
    'magicui/tab_off', 'magicui/tab_on', 'magicui/switch', 'magicui/progress',
    'magicui/badge_dot', 'magicui/bubble',
    // 魔药(主系 4 阶)
    'magicplant/herb_shade', 'magicplant/herb_blood',
    'magicplant/herb_void', 'magicplant/herb_chaos',
    // 魔药(副系 4 阶，P1 新增)
    'magicplant/herb_moon', 'magicplant/herb_thorn',
    'magicplant/herb_serpent', 'magicplant/herb_demon',
    // 魔矿(主系 4 阶)
    'magicore/ore_dust', 'magicore/ore_iron',
    'magicore/ore_crystal', 'magicore/ore_marrow',
    // 魔矿(副系 4 阶，P1 新增)
    'magicore/ore_bone', 'magicore/ore_ash',
    'magicore/ore_eye', 'magicore/ore_abyss',
    // P1 中间材图标(魔药 4 阶 + 魔矿 4 阶)
    'magicmat/mg_herb_1', 'magicmat/mg_herb_2',
    'magicmat/mg_herb_3', 'magicmat/mg_herb_4',
    'magicmat/mg_ore_1', 'magicmat/mg_ore_2',
    'magicmat/mg_ore_3', 'magicmat/mg_ore_4',
    // P1 普通品质器胚图标(可装备也可当材料)
    'cosmetic/magic/cos_mg_herb_a', 'cosmetic/magic/cos_mg_herb_b',
    'cosmetic/magic/cos_mg_ore_a', 'cosmetic/magic/cos_mg_ore_b',
    // 魔器成品图标(与 COSMETIC_ITEMS id 同名，配方行/背包通用)
    'magicitem/herb_pot', 'magicitem/blood_trellis',
    'magicitem/void_fountain', 'magicitem/chaos_greenhouse',
    'magicitem/dust_lantern', 'magicitem/iron_cart',
    'magicitem/crystal_display', 'magicitem/chaos_throne',
  ],
};

// ============================================================
// ★★★ 魔药（魔法学院花园 · 法力/魔晶经济，与仙界灵植同构）★★★
// ------------------------------------------------------------
// 4 块魔田 + 4 个魔药品种(rank 越高越慢、越贵、产量越高)。
// 播种一次性扣 plantCost 魔晶；生长期间每秒扣 upkeep 魔晶，
//   魔晶耗尽立即停耕(进度冻结)，补足后继续。
// 生长速度吃「魔法学院天赋 + 魔研(魔药·催生咒)」；
// 产量吃「魔法学院天赋 + 魔研(魔药·丰盈咒)」。
// ============================================================
const MAGIC_GARDEN_CONFIG = {
  SAVE_KEY: 'douyin_bzm_magic_garden',
  PLOT_COUNT: 4,
  // 魔药精炼：同系内 3 株低阶 → 1 株下一阶
  REFINE_RATE: 3,
  // 两系魔药：main 主系(原有 4 阶) + sub 副系(新增 4 阶)，同阶参数一致；副系图标先沿用主系占位
  SPECIES: [
    { key: 'herb_shade',   name: '影苔',   family: 'main', rank: 1, icon: 'magicplant/herb_shade',
      plantCost: 8,   upkeep: 0.3, grow: 45,  yield: 2 },
    { key: 'herb_blood',   name: '血铃花', family: 'main', rank: 2, icon: 'magicplant/herb_blood',
      plantCost: 24,  upkeep: 0.9, grow: 90,  yield: 5 },
    { key: 'herb_void',    name: '虚空藤', family: 'main', rank: 3, icon: 'magicplant/herb_void',
      plantCost: 70,  upkeep: 2.5, grow: 240, yield: 12 },
    { key: 'herb_chaos',   name: '混沌果', family: 'main', rank: 4, icon: 'magicplant/herb_chaos',
      plantCost: 200, upkeep: 6,   grow: 600, yield: 30 },
    { key: 'herb_moon',    name: '月蚀草', family: 'sub',  rank: 1, icon: 'magicplant/herb_moon',
      fallback: 'magicplant/herb_shade',
      plantCost: 8,   upkeep: 0.3, grow: 45,  yield: 2 },
    { key: 'herb_thorn',   name: '荆棘花', family: 'sub',  rank: 2, icon: 'magicplant/herb_thorn',
      fallback: 'magicplant/herb_blood',
      plantCost: 24,  upkeep: 0.9, grow: 90,  yield: 5 },
    { key: 'herb_serpent', name: '蛇纹藤', family: 'sub',  rank: 3, icon: 'magicplant/herb_serpent',
      fallback: 'magicplant/herb_void',
      plantCost: 70,  upkeep: 2.5, grow: 240, yield: 12 },
    { key: 'herb_demon',   name: '魔心果', family: 'sub',  rank: 4, icon: 'magicplant/herb_demon',
      fallback: 'magicplant/herb_chaos',
      plantCost: 200, upkeep: 6,   grow: 600, yield: 30 },
  ],
};

// ============================================================
// ★★★ 魔矿（魔法学院矿脉 · 与仙界灵蕴同构）★★★
// ------------------------------------------------------------
// 4 条魔矿脉，每条只出一种魔矿；后三条用魔晶解锁。
// 开关式持续开采：开启后每秒扣 upkeep 魔晶、产 base 魔矿。
// ============================================================
const MAGIC_MINE_CONFIG = {
  SAVE_KEY: 'douyin_bzm_magic_mine',
  // 魔矿精炼：同系内 3 份低阶矿 → 1 份下一阶
  REFINE_RATE: 3,
  // 两系魔矿脉：main 主系(原有 4 条) + sub 副系(新增 4 条)，各 4 阶
  VEINS: [
    { id: 'vein_shade',  name: '影砂脉',   ore: 'ore_dust',    base: 0.15, upkeep: 0.4, unlockCost: 0   },
    { id: 'vein_blood',  name: '血铁矿脉', ore: 'ore_iron',    base: 0.35, upkeep: 1.0, unlockCost: 60  },
    { id: 'vein_void',   name: '虚空晶脉', ore: 'ore_crystal', base: 0.8,  upkeep: 2.5, unlockCost: 240 },
    { id: 'vein_chaos',  name: '混沌髓脉', ore: 'ore_marrow',  base: 2,    upkeep: 6,   unlockCost: 900 },
    { id: 'vein_bone',   name: '噬骨脉',   ore: 'ore_bone',    base: 0.15, upkeep: 0.4, unlockCost: 0   },
    { id: 'vein_ash',    name: '烬灭脉',   ore: 'ore_ash',     base: 0.35, upkeep: 1.0, unlockCost: 120 },
    { id: 'vein_eye',    name: '妖眼脉',   ore: 'ore_eye',     base: 0.8,  upkeep: 2.5, unlockCost: 480 },
    { id: 'vein_abyss',  name: '深渊脉',   ore: 'ore_abyss',   base: 2,    upkeep: 6,   unlockCost: 1800 },
  ],
  ORES: [
    { key: 'ore_dust',    name: '影魔砂',   family: 'main', rank: 1, icon: 'magicore/ore_dust' },
    { key: 'ore_iron',    name: '血魔铁',   family: 'main', rank: 2, icon: 'magicore/ore_iron' },
    { key: 'ore_crystal', name: '虚魔晶',   family: 'main', rank: 3, icon: 'magicore/ore_crystal' },
    { key: 'ore_marrow',  name: '混沌魔髓', family: 'main', rank: 4, icon: 'magicore/ore_marrow' },
    { key: 'ore_bone',    name: '噬骨魔砂', family: 'sub',  rank: 1, icon: 'magicore/ore_bone', fallback: 'magicore/ore_dust' },
    { key: 'ore_ash',     name: '烬灭魔铁', family: 'sub',  rank: 2, icon: 'magicore/ore_ash', fallback: 'magicore/ore_iron' },
    { key: 'ore_eye',     name: '妖眼魔晶', family: 'sub',  rank: 3, icon: 'magicore/ore_eye', fallback: 'magicore/ore_crystal' },
    { key: 'ore_abyss',   name: '深渊魔髓', family: 'sub',  rank: 4, icon: 'magicore/ore_abyss', fallback: 'magicore/ore_marrow' },
  ],
  PICK_TIERS: [
    { tier: 1, name: '骨镐',    mult: 1,   cost: 0 },
    { tier: 2, name: '魔木镐',  mult: 1.6, cost: 40 },
    { tier: 3, name: '星石镐',  mult: 2.5, cost: 200 },
    { tier: 4, name: '魔铁镐',  mult: 4,   cost: 800 },
    { tier: 5, name: '混沌镐',  mult: 7,   cost: 3000 },
  ],
};

// ============================================================
// ★★★ 魔器坊（魔法学院合成 · 8 件魔器，与仙界灵器坊同构）★★★
// ------------------------------------------------------------
// 配方 = 主世界胚子外观 1 件(未装备的重复件) + 魔药产物 + 魔矿矿石 + 魔晶。
// 解锁：需要对应魔法猫(type 17–21)已请到 + 转生(周目)门槛。
//   · 魔药线 / 魔矿线：同阶共用同一只猫，材料不同(魔器坊里按两列并列显示)
//   · stones 字段语义在魔法学院 = 魔晶(保留字段名以复用仙界逻辑)
// ============================================================
const MAGIC_CRAFT_CONFIG = {
  SAVE_KEY: 'douyin_bzm_magic_craft',
  // 4 个炉位并行炼制：基础 2 炉免费，另外 2 炉看广告逐个解锁
  MAX_JOBS: 4,
  BASE_JOBS: 2,
  AD_JOBS: 2,
  TIERS: [
    { tier: 1, name: '凡魔器' }, { tier: 2, name: '魔器' }, { tier: 3, name: '玄魔器' },
    { tier: 4, name: '仙魔器' }, { tier: 5, name: '太初魔器' },
  ],
  TIER_SECONDS: { 1: 45, 2: 120, 3: 300, 4: 720, 5: 1800 },
  // 时间锚点与仙界一致：中间材 T1 1天 / T2 1天 / T3 1.5天 / T4 1.5天，器胚 1天，成品 1天
  MAT_SECONDS: { 1: 86400, 2: 86400, 3: 129600, 4: 129600 },
  COMMON_SECONDS: 86400,
  FINAL_SECONDS: 86400,
  MATS: [
    { key: 'mg_herb_1', name: '魔药初材', line: 'garden', tier: 1, icon: 'magicmat/mg_herb_1', fallback: 'magicplant/herb_shade' },
    { key: 'mg_herb_2', name: '魔药灵材', line: 'garden', tier: 2, icon: 'magicmat/mg_herb_2', fallback: 'magicplant/herb_blood' },
    { key: 'mg_herb_3', name: '魔药玄材', line: 'garden', tier: 3, icon: 'magicmat/mg_herb_3', fallback: 'magicplant/herb_void' },
    { key: 'mg_herb_4', name: '魔药太素材', line: 'garden', tier: 4, icon: 'magicmat/mg_herb_4', fallback: 'magicplant/herb_chaos' },
    { key: 'mg_ore_1',  name: '魔矿初材', line: 'mine',   tier: 1, icon: 'magicmat/mg_ore_1', fallback: 'magicore/ore_dust' },
    { key: 'mg_ore_2',  name: '魔矿灵材', line: 'mine',   tier: 2, icon: 'magicmat/mg_ore_2', fallback: 'magicore/ore_iron' },
    { key: 'mg_ore_3',  name: '魔矿玄材', line: 'mine',   tier: 3, icon: 'magicmat/mg_ore_3', fallback: 'magicore/ore_crystal' },
    { key: 'mg_ore_4',  name: '魔矿太虚材', line: 'mine', tier: 4, icon: 'magicmat/mg_ore_4', fallback: 'magicore/ore_marrow' },
  ],
  MAT_RECIPES: [
    { id: 'mg_herb_1', kind: 'mat', name: '魔药初材', line: 'garden', tier: 1, seconds: 86400,
      plants: { herb_shade: 300, herb_moon: 300 },
      world: { crops: { mint: 40, wheat_tiger: 40, fluff: 40, grass_night: 40 } }, stones: 2000 },
    { id: 'mg_herb_2', kind: 'mat', name: '魔药灵材', line: 'garden', tier: 2, seconds: 86400,
      mats: { mg_herb_1: 2 }, plants: { herb_blood: 300, herb_thorn: 300 },
      world: { mats: { essr_mint_silver: 5, essr_rice_gold: 5, essr_fluff_pink: 5, essr_mush_blue: 5 } }, stones: 5000 },
    { id: 'mg_herb_3', kind: 'mat', name: '魔药玄材', line: 'garden', tier: 3, seconds: 129600,
      mats: { mg_herb_2: 2 }, plants: { herb_void: 200, herb_serpent: 200 },
      world: { mats: { ess2_mint: 1, ess2_grain: 1, ess2_bloom: 1, ess2_night: 1 } }, stones: 12000 },
    { id: 'mg_herb_4', kind: 'mat', name: '魔药太素材', line: 'garden', tier: 4, seconds: 129600,
      mats: { mg_herb_3: 1 }, plants: { herb_chaos: 1000, herb_demon: 1000 },
      world: { mats: { star_core: 5 } }, stones: 30000 },

    { id: 'mg_ore_1', kind: 'mat', name: '魔矿初材', line: 'mine', tier: 1, seconds: 86400,
      ores: { ore_dust: 400, ore_bone: 400 },
      world: { refined: { 0: 20, 1: 20 } }, stones: 2000 },
    { id: 'mg_ore_2', kind: 'mat', name: '魔矿灵材', line: 'mine', tier: 2, seconds: 86400,
      mats: { mg_ore_1: 2 }, ores: { ore_iron: 1600, ore_ash: 1600 },
      world: { refined: { 4: 30, 5: 30 } }, stones: 5000 },
    { id: 'mg_ore_3', kind: 'mat', name: '魔矿玄材', line: 'mine', tier: 3, seconds: 129600,
      mats: { mg_ore_2: 2 }, ores: { ore_crystal: 6000, ore_eye: 6000 },
      world: { refined: { 8: 40, 9: 40 } }, stones: 12000 },
    { id: 'mg_ore_4', kind: 'mat', name: '魔矿太虚材', line: 'mine', tier: 4, seconds: 129600,
      mats: { mg_ore_3: 1 }, ores: { ore_marrow: 40000, ore_abyss: 40000 },
      world: { refined: { 12: 50, 13: 50 } }, stones: 30000 },
  ],
  COMMON_RECIPES: [
    { id: 'mg_herb_a', item: 'mg_herb_a', kind: 'common', name: '魔药初胚', line: 'garden', tier: 1, seconds: 86400,
      plants: { herb_shade: 100, herb_moon: 100 },
      world: { crops: { mint: 20, wheat_tiger: 20, fluff: 20, grass_night: 20 } }, stones: 1000 },
    { id: 'mg_herb_b', item: 'mg_herb_b', kind: 'common', name: '魔药精胚', line: 'garden', tier: 2, seconds: 86400,
      cosmetics: { mg_herb_a: 1 }, plants: { herb_blood: 100, herb_thorn: 100 },
      world: { mats: { essr_mint_silver: 3, essr_rice_gold: 3, essr_fluff_pink: 3, essr_mush_blue: 3 } }, stones: 3000 },
    { id: 'mg_ore_a', item: 'mg_ore_a', kind: 'common', name: '魔矿初胚', line: 'mine', tier: 1, seconds: 86400,
      ores: { ore_dust: 100, ore_bone: 100 },
      world: { refined: { 0: 10, 1: 10 } }, stones: 1000 },
    { id: 'mg_ore_b', item: 'mg_ore_b', kind: 'common', name: '魔矿精胚', line: 'mine', tier: 2, seconds: 86400,
      cosmetics: { mg_ore_a: 1 }, ores: { ore_iron: 400, ore_ash: 400 },
      world: { refined: { 4: 15, 5: 15 } }, stones: 3000 },
  ],
  // 成品统一模板：只吃本界中间材、普通外观胚与本界两系 4 阶产物，严禁主世界直料
  RECIPES: [
    // === 魔药线 ===
    { id: 'herb_pot', item: 'herb_pot', kind: 'final', name: '影苔陶盆', tier: 1, line: 'garden',
      icon: 'magicitem/herb_pot', unlock: { catType: 17, rebirths: 2 }, seconds: 86400,
      mats: { mg_herb_4: 1, mg_ore_4: 1 }, cosmetics: { mg_herb_b: 1, mg_ore_b: 1 },
      plants: { herb_chaos: 300, herb_demon: 300 }, ores: { ore_marrow: 5000, ore_abyss: 5000 }, stones: 50000 },
    { id: 'blood_trellis', item: 'blood_trellis', kind: 'final', name: '血铃花架', tier: 2, line: 'garden',
      icon: 'magicitem/blood_trellis', unlock: { catType: 18, rebirths: 2 }, seconds: 86400,
      mats: { mg_herb_4: 1, mg_ore_4: 1 }, cosmetics: { mg_herb_b: 1, mg_ore_b: 1 },
      plants: { herb_chaos: 300, herb_demon: 300 }, ores: { ore_marrow: 5000, ore_abyss: 5000 }, stones: 50000 },
    { id: 'void_fountain', item: 'void_fountain', kind: 'final', name: '虚空蝶泉', tier: 3, line: 'garden',
      icon: 'magicitem/void_fountain', unlock: { catType: 19, rebirths: 3 }, seconds: 86400,
      mats: { mg_herb_4: 1, mg_ore_4: 1 }, cosmetics: { mg_herb_b: 1, mg_ore_b: 1 },
      plants: { herb_chaos: 300, herb_demon: 300 }, ores: { ore_marrow: 5000, ore_abyss: 5000 }, stones: 50000 },
    { id: 'chaos_greenhouse', item: 'chaos_greenhouse', kind: 'final', name: '混沌魔圃', tier: 4, line: 'garden',
      icon: 'magicitem/chaos_greenhouse', unlock: { catType: 20, rebirths: 4 }, seconds: 86400,
      mats: { mg_herb_4: 1, mg_ore_4: 1 }, cosmetics: { mg_herb_b: 1, mg_ore_b: 1 },
      plants: { herb_chaos: 300, herb_demon: 300 }, ores: { ore_marrow: 5000, ore_abyss: 5000 }, stones: 50000 },

    // === 魔矿线 ===
    { id: 'dust_lantern', item: 'dust_lantern', kind: 'final', name: '影砂引灯', tier: 1, line: 'mine',
      icon: 'magicitem/dust_lantern', unlock: { catType: 17, rebirths: 2 }, seconds: 86400,
      mats: { mg_herb_4: 1, mg_ore_4: 1 }, cosmetics: { mg_herb_b: 1, mg_ore_b: 1 },
      plants: { herb_chaos: 300, herb_demon: 300 }, ores: { ore_marrow: 5000, ore_abyss: 5000 }, stones: 50000 },
    { id: 'iron_cart', item: 'iron_cart', kind: 'final', name: '血铁矿车', tier: 2, line: 'mine',
      icon: 'magicitem/iron_cart', unlock: { catType: 18, rebirths: 2 }, seconds: 86400,
      mats: { mg_herb_4: 1, mg_ore_4: 1 }, cosmetics: { mg_herb_b: 1, mg_ore_b: 1 },
      plants: { herb_chaos: 300, herb_demon: 300 }, ores: { ore_marrow: 5000, ore_abyss: 5000 }, stones: 50000 },
    { id: 'crystal_display', item: 'crystal_display', kind: 'final', name: '虚晶陈列架', tier: 3, line: 'mine',
      icon: 'magicitem/crystal_display', unlock: { catType: 19, rebirths: 3 }, seconds: 86400,
      mats: { mg_herb_4: 1, mg_ore_4: 1 }, cosmetics: { mg_herb_b: 1, mg_ore_b: 1 },
      plants: { herb_chaos: 300, herb_demon: 300 }, ores: { ore_marrow: 5000, ore_abyss: 5000 }, stones: 50000 },
    { id: 'chaos_throne', item: 'chaos_throne', kind: 'final', name: '混沌王座', tier: 4, line: 'mine',
      icon: 'magicitem/chaos_throne', unlock: { catType: 21, rebirths: 4 }, seconds: 86400,
      mats: { mg_herb_4: 1, mg_ore_4: 1 }, cosmetics: { mg_herb_b: 1, mg_ore_b: 1 },
      plants: { herb_chaos: 300, herb_demon: 300 }, ores: { ore_marrow: 5000, ore_abyss: 5000 }, stones: 50000 },
  ],
};

// ============================================================
// ★★★ 试炼（魔法学院历练 · 与仙界历练同构）★★★
// ------------------------------------------------------------
// 现实时间戳计时(endAt)，离线也在走；时长以小时计。
//   · 每条路线要请到对应魔法猫才能出发(type 17/18/20)；三条可并行
//   · 奖励在出发时按「魔法学院天赋 + 魔研」结算并快照，归来点「领取」入库
//   · stonePerHour 语义 = 魔晶/小时(保留字段名以复用逻辑)
// ============================================================
const MAGIC_EXPLORE_CONFIG = {
  SAVE_KEY: 'douyin_bzm_magic_trial',
  ROUTES: [
    { id: 'trial_rookie', name: '学徒试炼', catType: 17, hours: 2, stonePerHour: 120,
      plants: { herb_shade: 4, herb_blood: 1 }, ores: {} },
    { id: 'trial_rune', name: '魔喵试炼', catType: 18, hours: 3, stonePerHour: 280,
      plants: { herb_shade: 3, herb_blood: 3, herb_void: 1 }, ores: {} },
    { id: 'trial_star', name: '咒术试炼', catType: 20, hours: 4, stonePerHour: 520,
      plants: { herb_blood: 2, herb_void: 2, herb_chaos: 1 },
      ores: { ore_dust: 2, ore_iron: 1.5, ore_crystal: 0.5 } },
  ],
};

// 魔法研习：用魔晶参悟的永久研发(跨周目保留，与仙界「灵识」同构，7 节点)
// 效果走 getBonus(type)，与修为/魔法学院天赋同口径(百分比直接相加)
const MAGIC_RESEARCH_CONFIG = {
  SAVE_KEY: 'douyin_bzm_magic_research',
  GROWTH: 2,                 // 每级成本翻倍(60→120→240…)
  NODES: [
    { id: 'plant_speed', name: '魔药 · 催生咒', bonus: 'magicPlantSpeed', perLevel: 8,
      maxLevel: 10, baseCost: 60, desc: '魔药生长速度 +{v}%' },
    { id: 'plant_yield', name: '魔药 · 丰盈咒', bonus: 'magicPlantYield', perLevel: 6,
      maxLevel: 10, baseCost: 80, desc: '魔药产量 +{v}%' },
    { id: 'ore_rate', name: '魔矿 · 探脉咒', bonus: 'magicOreRate', perLevel: 8,
      maxLevel: 10, baseCost: 80, desc: '魔矿开采速度 +{v}%' },
    { id: 'craft_speed', name: '魔器 · 炉火咒', bonus: 'magicCraftSpeed', perLevel: 6,
      maxLevel: 10, baseCost: 120, desc: '魔器炼制速度 +{v}%' },
    { id: 'trial_speed', name: '试炼 · 缩地咒', bonus: 'magicTrialSpeed', perLevel: 6,
      maxLevel: 10, baseCost: 100, desc: '试炼时长缩短 {v}%' },
    { id: 'trial_yield', name: '试炼 · 满载咒', bonus: 'magicTrialYield', perLevel: 10,
      maxLevel: 10, baseCost: 100, desc: '试炼产量 +{v}%' },
    { id: 'trial_quality', name: '试炼 · 寻珍咒', bonus: 'magicTrialQuality', perLevel: 8,
      maxLevel: 10, baseCost: 150, desc: '试炼品质 +{v}%' },
  ],
};

// 魔法学院场景配色：夜紫底 + 幽蓝魔光 + 淡金描边(与仙界的宣纸青绿明确区分)
const MAGIC_COLORS = {
  bgTop: '#241636', bgBottom: '#120A1E',
  panelSolid: '#2A1B40', panel: 'rgba(42,27,64,0.94)',
  border: 'rgba(190,160,240,0.55)', gold: '#E9C46A', goldSoft: 'rgba(233,196,106,0.45)',
  arcane: '#B58BFF', glow: 'rgba(181,139,255,0.28)',
  ink: '#F3EAFB', inkSoft: '#B9A8CF', jade: '#7FE3C4', cinnabar: '#E8453C',
  card: 'rgba(255,250,240,0.96)', cardInk: '#3A2A55', cardSub: '#6B5A8C',
  btn: '#5B3F8F', btnText: '#FFF4E2', btnOff: '#3A2B55', btnOffText: '#8A7CA8',
};

// 魔法学院场景布局(720×1280 设计坐标)
const MAGIC_LAYOUT = {
  title: { x: 360, y: 84, fontSize: 36 },
  subtitle: { x: 360, y: 118, fontSize: 15 },
  catgrass: { x: 20, y: 16, w: 186, h: 48, fontSize: 21 },
  mana: { x: 214, y: 16, w: 168, h: 48, fontSize: 21 },
  // 「法力」= 魔法学院专属周目资源(闭关凝聚，点法力树)，与仙界「修为」互不相通
  fali: { x: 390, y: 16, w: 200, h: 48, fontSize: 19 },
  list: { x: 20, startY: 170, step: 100, w: 680, h: 88, icon: 60 },
  // 魔研 / 试炼 两张入口卡并排(猫卡列表下方)
  researchBtn: { x: 20, y: 690, w: 330, h: 108, fontSize: 20, subFontSize: 14 },
  explore: { x: 370, y: 690, w: 330, h: 108, fontSize: 20, subFontSize: 14 },
  // 本周目概览卡(四条产线一屏看完)
  summary: { x: 20, y: 812, w: 680, h: 218, titleY: 844, rowY: 884, rowStep: 42, fontSize: 15 },
  back: { x: 520, y: 1160, w: 180, h: 64, fontSize: 22 },
  hint: { x: 360, y: 1246, fontSize: 14 },
  loading: { x: 360, y: 640, fontSize: 24 },

  // ===== 四条产线底部入口(魔药 / 魔矿 / 魔器坊 / 魔研) =====
  entries: {
    x: 20, y: 1046, w: 680, h: 68, gap: 10, fontSize: 19,
    items: [
      { id: 'garden', label: '魔药' }, { id: 'mine', label: '魔矿' },
      { id: 'craft', label: '魔器坊' }, { id: 'research', label: '魔研' },
    ],
  },
  // 魔药面板(仿 LAYOUT_FAIRY_GARDEN)
  garden: {
    card: { x: 24, y: 120, w: 672, h: 1010 },
    head: 'magicui/head_garden',
    seal: 'magicui/seal_knot',
    title: { x: 360, y: 178, fontSize: 32 },
    sub: { x: 360, y: 214, fontSize: 15 },
    close: { x: 592, y: 132, w: 76, h: 76, fontSize: 32 },
    plots: { x: 60, y: 248, cellW: 138, cellH: 176, gap: 12 },
    seedRow: { x: 48, y: 462, w: 306, h: 72, step: 80, colGap: 12, fontSize: 17 },
    seedBtn: { w: 96, h: 44, fontSize: 16 },
    stock: { x: 48, y: 786, w: 624, h: 76, fontSize: 14 },
    total: { x: 360, y: 884, fontSize: 16 },
    footer: { x: 360, y: 1096, fontSize: 14 },
  },
  // 魔矿面板(仿 LAYOUT_FAIRY_MINE)
  mine: {
    card: { x: 24, y: 120, w: 672, h: 1010 },
    head: 'magicui/head_mine',
    seal: 'magicui/seal_cinnabar',
    title: { x: 360, y: 178, fontSize: 32 },
    sub: { x: 360, y: 214, fontSize: 15 },
    close: { x: 592, y: 132, w: 76, h: 76, fontSize: 32 },
    stock: { x: 48, y: 236, w: 624, h: 76, fontSize: 14 },
    veins: { x: 48, y: 326, w: 624, h: 50, step: 56 },
    pick: { x: 48, y: 790, w: 624, h: 120, fontSize: 17 },
    btn: { w: 132, h: 46, fontSize: 17 },
    footer: { x: 360, y: 1096, fontSize: 14 },
  },
  // 魔器坊面板(仿 LAYOUT_FAIRY_CRAFT)
  craft: {
    card: { x: 24, y: 120, w: 672, h: 1010 },
    head: 'magicui/head_craft',
    seal: 'magicui/seal_censer',
    title: { x: 360, y: 178, fontSize: 32 },
    sub: { x: 360, y: 214, fontSize: 15 },
    close: { x: 592, y: 132, w: 76, h: 76, fontSize: 32 },
    tabs: { x: 48, y: 244, w: 624, h: 34, fontSize: 15, items: ['成品', '魔材', '器胚'] },
    slots: { x: 48, y: 282, w: 624, h: 34, gap: 6, fontSize: 12 },
    list: { x: 40, y: 322, w: 640, rowH: 84, gap: 4, fontSize: 17, subFS: 12 },
    btn: { w: 112, h: 44, fontSize: 15 },
    footer: { x: 360, y: 1108, fontSize: 13 },
  },
  // 魔研面板(仿 LAYOUT_FAIRY_RESEARCH)
  research: {
    card: { x: 24, y: 120, w: 672, h: 1010 },
    head: 'magicui/head_research',
    seal: 'magicui/seal_formation',
    title: { x: 360, y: 178, fontSize: 32 },
    sub: { x: 360, y: 214, fontSize: 15 },
    close: { x: 592, y: 132, w: 76, h: 76, fontSize: 32 },
    list: { x: 40, y: 244, w: 640, rowH: 88, gap: 10, fontSize: 18, subFS: 13 },
    btn: { w: 118, h: 50, fontSize: 17 },
    footer: { x: 360, y: 1112, fontSize: 13 },
  },
  // 试炼面板(仿 LAYOUT_FAIRY_EXPLORE)
  trial: {
    card: { x: 24, y: 120, w: 672, h: 1010 },
    head: 'magicui/head_explore',
    seal: 'magicui/seal_mountain',
    title: { x: 360, y: 178, fontSize: 32 },
    sub: { x: 360, y: 214, fontSize: 15 },
    close: { x: 592, y: 132, w: 76, h: 76, fontSize: 32 },
    list: { x: 40, y: 248, w: 640, rowH: 208, gap: 16, fontSize: 20, subFS: 14 },
    btn: { w: 150, h: 56, fontSize: 18 },
    footer: { x: 360, y: 1108, fontSize: 13 },
  },
};

// ============================================================
// ★★★ 魔法学院天赋树（法力 / 与仙界修为树同构）★★★
// ------------------------------------------------------------
// 仅当本周目阵营 = magic 时显示(见 RebirthSystem.visibleNodes)。
// 节点坐标沿用闭关面板树区(LAYOUT_REBIRTH.tree 的绝对坐标体系)。
// 升级消耗「法力」(魔法学院专属周目资源)，与基础道树的「修为」互不相通。
// 必须定义在 REBIRTH_WORLDS 之前(下方 list[1].tree 直接引用 branches)。
// ============================================================
const MAGIC_TREE_CONFIG = {
  branches: [
    { id: 'm_root', name: '魔源本源', icon: '🔮', group: 'root', pos: { x: 360, y: 268 },
      reqs: [], prices: [1, 6, 36], maxLevel: 3, bonus: 'magicIncome', perLevel: 15,
      timeTiers: ['day', 'week', 'month'], desc: '魔晶产出 +{v}%' },
    { id: 'm_herb', name: '魔药', icon: '🌿', group: 'magic', pos: { x: 140, y: 356 },
      reqs: ['m_root'], prices: [4, 20, 100], maxLevel: 3,
      bonus: 'magicPlantYield', perLevel: 8, bonus2: 'magicPlantSpeed', perLevel2: 8,
      timeTiers: ['day', 'week', 'month'], desc: '魔药产量 +{v}%、生长 +{v2}%' },
    { id: 'm_ore', name: '魔矿', icon: '💎', group: 'magic', pos: { x: 250, y: 356 },
      reqs: ['m_root'], prices: [4, 20, 100], maxLevel: 3,
      bonus: 'magicOreRate', perLevel: 8,
      timeTiers: ['day', 'week', 'month'], desc: '魔矿开采 +{v}%' },
    { id: 'm_craft', name: '魔器', icon: '⚒️', group: 'magic', pos: { x: 470, y: 356 },
      reqs: ['m_root'], prices: [4, 20, 100], maxLevel: 3,
      bonus: 'magicCraftSpeed', perLevel: 8,
      timeTiers: ['day', 'week', 'month'], desc: '魔器炼制 +{v}%' },
    { id: 'm_trial', name: '试炼', icon: '🧭', group: 'magic', pos: { x: 580, y: 356 },
      reqs: ['m_root'], prices: [4, 20, 100], maxLevel: 3,
      bonus: 'magicTrialYield', perLevel: 8, bonus2: 'magicTrialQuality', perLevel2: 4,
      timeTiers: ['day', 'week', 'month'], desc: '试炼产量 +{v}%、品质 +{v2}%' },

    // ---- 第二层：四条枝干都开过头才出现（同基础道树「仙界·灵石」的汇合点设计）----
    { id: 'm_core', name: '魔典之源', icon: '📕', group: 'root', pos: { x: 360, y: 444 },
      reqs: ['m_herb', 'm_ore', 'm_craft', 'm_trial'], prices: [150], maxLevel: 1,
      bonus: 'magicIncome', perLevel: 25,
      timeTier: 'quarter', desc: '魔晶产出 +{v}%' },

    // ---- 第三层：机制向四支（魔法主轴=改写规则，每支都有真实消费点）----
    { id: 'm_buy', name: '购猫魔典', icon: '🐾', group: 'magic', pos: { x: 140, y: 532 },
      reqs: ['m_core'], prices: [300, 900, 2700], maxLevel: 3,
      bonus: 'buyCrit', perLevel: 6,
      timeTiers: ['quarter', 'half', 'half'], desc: '购猫暴击率 +{v}%' },
    { id: 'm_quality', name: '深脉魔印', icon: '💠', group: 'magic', pos: { x: 250, y: 532 },
      reqs: ['m_core'], prices: [300, 900, 2700], maxLevel: 3,
      bonus: 'mineralQuality', perLevel: 12,
      timeTiers: ['quarter', 'half', 'half'], desc: '采矿品质 +{v}%' },
    { id: 'm_park', name: '乐园魔咒', icon: '🎡', group: 'magic', pos: { x: 470, y: 532 },
      reqs: ['m_core'], prices: [300, 900, 2700], maxLevel: 3,
      bonus: 'parkBonus', perLevel: 18,
      timeTiers: ['quarter', 'half', 'half'], desc: '乐园小游戏加成 +{v}%' },
    { id: 'm_synth', name: '折耗魔典', icon: '🌀', group: 'magic', pos: { x: 580, y: 532 },
      reqs: ['m_core'], prices: [300, 900, 2700], maxLevel: 3,
      bonus: 'synthDiscount', perLevel: 10,
      timeTiers: ['quarter', 'half', 'half'], desc: '合成折耗 +{v}%' },
  ],
};

// ============================================================
// ★★★ 转生世界（阵营）占位结构：仙境 / 魔法学院 ★★★
// ------------------------------------------------------------
// 开发后期实现。当前仅登记结构与解锁条件，tree/cats/items 均为空数组占位。
// 详见 .trae/documents/转生世界前瞻计划.md
//   - 每次转生二选一：本周目只能进入其中一个世界(阵营互斥 EXCLUSIVE)
//   - 两阵营天赋树相互独立，但等级永久继承(INHERIT_TALENTS)
//   - 世界猫咪 type id 从 CAT_TYPE_BASE(10) 起追加，永不重排(存档兼容)
//   - 各地树节点与 REBIRTH_CONFIG.branches 同构，可复用天赋树渲染与校验逻辑
//   - status='placeholder' 阶段一律不可进入；改 'ready' 并填 tree/cats/items 即接入
// ============================================================
const REBIRTH_WORLDS = {
  SAVE_KEY: 'douyin_bzm_world',   // 当前周目阵营 + 世界进度存档键
  CAT_TYPE_BASE: 10,              // 新世界猫咪 type id 起始(主世界现用 0..9)
  EXCLUSIVE: true,                // 阵营互斥：本周目只能进行所选阵营的事务
  INHERIT_TALENTS: true,          // 天赋等级跨周目继承，改选另一阵营也不清空
  // ------------------------------------------------------------
  // 双世界猫咪锁定方案(本轮只留配置与说明，不实现玩法逻辑)
  // 主世界保持放开：任何时间都不给 CATS 加时间门槛，现有购买/解锁行为一律不动。
  // 未来在二周目落地时按下面的口径做：
  //   · 进入某个世界(仙境/魔法学院)后，主世界其余阵营的猫咪不刷新、不可购买，避免串味。
  //   · 世界内猫咪(type >= CAT_TYPE_BASE)只在本阵营出现，离开阵营后保留已拥有、不能再买。
  //   · 解锁条件始终是「玩法进度」，不写时间阈值；每只猫的条件放在 worlds.list[i].cats 里。
  //   · 存档只记「已拥有 type 列表 + 当前阵营」，切阵营不删猫，与 INHERIT_TALENTS 一致。
  // ------------------------------------------------------------
  CAT_LOCK_PLAN: {
    enabled: false,             // 总开关：本轮关闭，主世界完全不受影响
    scope: 'inner-world',       // 只锁「二周目世界内」的猫，不锁主世界
    lockMainWorld: false,       // 明确写死：主世界不锁
    lockByTime: false,          // 明确写死：不用时间门槛，只看玩法进度
    keepOwnedOnLeave: true,     // 离开阵营后已拥有的猫保留
    filterIn: 'world',          // 世界内只能看到本阵营猫 + 继承猫
    filterOut: 'faction',       // 阵营互斥：另一阵营的猫整批隐藏
  },
  list: [
    { id: 'fairy', name: '喵仙界', icon: '☁️', status: 'ready',
      focus: 'production',       // 主轴：任何"产出"类数值(猫草/花园/矿物/探索)
      effects: ['scoreRate', 'gardenGrowth', 'mutationRate', 'minerEfficiency',
        'mineralDrop', 'exploreReward'],
      desc: '云海之上的仙界猫庭院：请仙界猫，采灵石',
      // 拥有元婴喵(type=7)即可由转生通道踏入；首次转生后主界面出现仙界入口
      unlock: { minRebirths: 1, tip: '元婴喵引路，首次闭店重开即可踏入喵仙界' },
      // 仙界天赋树待制作；仙界猫独立于 CATS，由 FairySystem 管理(type 12–16)
      tree: [], cats: FAIRY_CONFIG.CATS, items: [] },
    { id: 'magic', name: '魔法学院', icon: '🔮', status: 'ready',
      focus: 'mechanic',         // 主轴：改写"机制/规则"(暴击/品质/小游戏/折耗)
      effects: ['buyCrit', 'mineralQuality', 'parkBonus', 'synthDiscount'],
      desc: '夜紫魔光下的魔法庭院：请魔法猫，采魔晶，改写规则',
      // 第二周目(转生过 1 次)起：在喵星乐园的秘密地下室和魔法喵对话解锁魔法世界，
      // 之后闭店时可选魔法学院作为下一周目去向(还需本周目持有魔法猫咪 type=8 引路)
      unlock: { minRebirths: 1, requireType: 8, via: 'basement',
        tip: '第二周目去喵星乐园的秘密地下室探索，即可解锁魔法世界' },
      // 魔法学院专属天赋树：消耗「法力」(魔法转生后的周目资源)点，与基础道树互不相通
      tree: MAGIC_TREE_CONFIG.branches,
      cats: MAGIC_CONFIG.CATS,
      items: [{ id: 'magic_parlor', name: '魔法殿堂', icon: '🔮',
        desc: '魔法学院主厅：魔法猫与魔晶的循环' }] },
  ],
};

// ============================================================
// ★★★ 加成类型登记表 ★★★
// ------------------------------------------------------------
// 汇总口径：GameManager.getTotalBonus(type) 返回"百分点"，各来源(外观/研发/道法/
//   邪道道具)直接相加。
//   · 产出向(仙境阵营主轴)：scoreRate / clickValue / gardenGrowth / mutationRate /
//                            minerEfficiency / mineralDrop / exploreReward
//   · 机制向(魔法阵营主轴)：buyCrit(购猫暴击) / mineralQuality(采矿品质) /
//                            parkBonus(乐园小游戏) / synthDiscount(合成折耗)
// ★ 机制类当前仅登记与汇总，具体消费点(暴击判定/品质倍率/小游戏结算/合成折耗)待接。
// ============================================================
const BONUS_TYPES = {
  scoreRate: '猫草产出', clickValue: '点击收益', gardenGrowth: '花园生长',
  mutationRate: '变异率', minerEfficiency: '挖矿效率', mineralDrop: '稀有矿产出',
  exploreReward: '探索收益',
  offlineGrass: '离线猫草', offlineGarden: '离线园艺', offlineMine: '离线挖矿',
  fairyStoneRate: '仙界灵石',
  lingPlantYield: '灵植产出', lingOreYield: '灵蕴产出',
  fairyPlantSpeed: '灵植生长', fairyPlantYield: '灵植产量', fairyOreRate: '灵蕴开采',
  fairyCraftSpeed: '灵器炼制速度', fairyExploreSpeed: '历练时长',
  fairyExploreYield: '历练产量', fairyExploreQuality: '历练品质',
  buyCrit: '购猫暴击率', mineralQuality: '采矿品质倍率',
  parkBonus: '游乐园加成', synthDiscount: '合成折耗',
  magicIncome: '魔晶产出',
  magicPlantSpeed: '魔药生长', magicPlantYield: '魔药产量',
  magicOreRate: '魔矿开采', magicOreYield: '魔矿产量',
  magicCraftSpeed: '魔器炼制速度',
  magicTrialSpeed: '试炼时长', magicTrialYield: '试炼产量', magicTrialQuality: '试炼品质',
};

// ============================================================
// ★★★ 反派喵 + 邪道道具（阵营反派：魔道喵 / 黑魔法喵）★★★
// ------------------------------------------------------------
// 设定：仙境与魔法世界各自在庭院随机刷新一只反派喵 —— 仙境的「魔道喵」、
//   魔法的「黑魔法喵」。双重身份：① 喵星球上可能遭遇的敌人；
//   ② 庭院里向你兜售新天赋/道具的商人。
// 邪道道具：某方面巨大加成 + 明确负面效果，例如「花园生长 +40% / 猫草产出 -15%」。
//   数据成对声明 good/bad；净修正 = 正面 − 负面(VillainSystem.getModifier)，
//   与 getTotalBonus 同口径可直接相加。
// 猫咪 type id 从 REBIRTH_WORLDS.CAT_TYPE_BASE(10) 起预留；★它们不进 CATS 数组，
//   因此不会出现在主世界的买猫按钮里。
// 当前实现：道具拥有/卖出 + 净修正 + 存档；刷新概率、敌人遭遇、商人购买 UI 待开发
//   (VILLAIN_CONFIG.SPAWN_ENABLED=false 时不产生任何刷新)。
// ============================================================
const VILLAIN_CONFIG = {
  SAVE_KEY: 'douyin_bzm_villain',
  SPAWN_ENABLED: false,     // 占位阶段不刷新；开发后按当前阵营 + 概率刷新
  INHERIT_ON_REBIRTH: true, // 邪道道具属永久层(转生保留)，仅 gm.reset() 清空
};

const VILLAIN_CATS = [
  { id: 'modao', name: '魔道喵', icon: '👹', world: 'fairy', type: 10,
    roles: ['enemy', 'merchant'], status: 'placeholder',
    desc: '仙境阵营反派喵：喵星球上的敌人，也会在庭院兜售邪道道具' },
  { id: 'heimo', name: '黑魔法喵', icon: '🖤', world: 'magic', type: 11,
    roles: ['enemy', 'merchant'], status: 'placeholder',
    desc: '魔法阵营反派喵：喵星球上的敌人，也会在庭院兜售邪道道具' },
];

const VILLAIN_ITEMS = [
  { id: 'v_gale_seed', name: '疾风草种', icon: '🌪️', world: 'fairy', rarity: 'rare',
    good: { type: 'gardenGrowth', value: 40 }, bad: { type: 'scoreRate', value: 15 } },
  { id: 'v_deep_vein', name: '深脉符', icon: '🕳️', world: 'fairy', rarity: 'rare',
    good: { type: 'mineralDrop', value: 35 }, bad: { type: 'minerEfficiency', value: 20 } },
  { id: 'v_greed_fruit', name: '贪食之实', icon: '🍒', world: 'fairy', rarity: 'epic',
    good: { type: 'scoreRate', value: 30 }, bad: { type: 'mutationRate', value: 10 } },
  { id: 'v_twin_grimoire', name: '双生魔典', icon: '📕', world: 'magic', rarity: 'epic',
    good: { type: 'buyCrit', value: 20 }, bad: { type: 'scoreRate', value: 12 } },
  { id: 'v_pure_crucible', name: '提纯坩埚', icon: '⚗️', world: 'magic', rarity: 'rare',
    good: { type: 'mineralQuality', value: 30 }, bad: { type: 'mineralDrop', value: 15 } },
  { id: 'v_thrift_spell', name: '节约咒', icon: '🪄', world: 'magic', rarity: 'rare',
    good: { type: 'synthDiscount', value: 25 }, bad: { type: 'clickValue', value: 20 } },
];

// ============================================================
// ★★★ 阵营来访 NPC（第一层：占位 + 教程）★★★
// ------------------------------------------------------------
// 双世界（仙界 / 魔法界）的庭院会不定时来客，两个界各分正反两派：
//   仙界正面 仙修喵 / 仙界反面 魔修喵
//   魔法界正面 魔法喵 / 魔法界反面 黑魔法喵
// 本轮只做：四类占位 + 每个世界第一个保底 NPC + 点开教程 + 领一次入门样本。
//   正式刷新节奏、反面 NPC 的负面效果落到产线，都留到下一轮；
//   本轮反面猫只在教程里说明，不实装 buff / debuff。
// 占位不新增美术：复用现有猫咪立绘 + 离屏染色 + 阵营角标来区分。
//   换正式美术只改 NPC[].img / tint / halo / badge，场景绘制逻辑不动。
// 落位：主场景庭院，复用地面玩具格的四角栖息位(和普通来访猫同一套空间规则)。
// 文案：玩家可见，只说怎么玩 / 给什么 / 会失去什么，不写概率、倍率、系数。
// ============================================================
const FACTION_NPC_CONFIG = {
  // 不单独开存档键：教程进度 intro 挂在 FACTION_VISIT_CONFIG 的存档里一起读写
  // 每个世界的保底引路 NPC：该界解锁后第一次来庭院的一定是它，不等随机
  STARTER: { fairy: 'xianxiu', magic: 'mofa' },
  // 来访者分三档：正派(轻给，无代价) / 反派(给得多，但停另一种资源)
  // weight 只在「同界反派池」内比较，每界合计 100；value 是下面这套可判定口径算出来的分：
  //   价值分 = 材料分(灵石/魔晶×1 + 灵铁/魔铁×20) + 增益分(增益%×分钟÷10) − 代价分(封停%×分钟÷20)
  // 权重 = 40 × e^(−(value − 本界最低value)/450)，再本界归一。价值越高，权重越低。
  NPC: [
    // ---------- 双世界正派：阵营池内各占一半，来访只给资源与短 buff ----------
    { id: 'xianxiu', world: 'fairy', kind: 'good', name: '仙修喵',
      img: 'cats/yuanying', tint: 'rgba(92,140,116,0.46)', halo: 'rgba(92,140,116,0.42)',
      badge: '仙', badgeColor: '#5C8C74', weight: 50, value: 205, tier: 'C',
      visit: { stones: 120, plants: { ling_dew: 2 }, ores: { ore_cloud: 1 } },
      buff: { type: 'fairyStoneRate', value: 10, dur: 300, label: '灵石产出' },
      desc: '带来灵石、灵植与灵蕴，顺手给一小段灵石增产' },
    { id: 'mofa', world: 'magic', kind: 'good', name: '魔法喵',
      img: 'cats/magic_cat', tint: 'rgba(150,110,255,0.42)', halo: 'rgba(181,139,255,0.44)',
      badge: '术', badgeColor: '#7A4FB0', weight: 50, value: 205, tier: 'C',
      visit: { stones: 120, plants: { herb_shade: 2 }, ores: { ore_dust: 1 } },
      buff: { type: 'magicIncome', value: 10, dur: 300, label: '魔晶产出' },
      desc: '带来魔晶、魔药与魔矿，顺手给一小段魔晶增产' },

    // ---------- 仙界反派(魔修)：给灵石，停灵植 ----------
    { id: 'white_black', world: 'fairy', kind: 'villain', name: '白喵黑衣',
      img: 'cats/faction/fairy_white_black', halo: 'rgba(176,62,52,0.44)',
      badge: '魔', badgeColor: '#B44A34', weight: 37, value: 264, tier: 'C',
      visit: { stones: 240, ores: { ore_star: 2 } },
      effect: { buffType: 'fairyStoneRate', boost: 30, durMin: 8, stop: 'plant', stopName: '灵植' },
      desc: '灵石 +30%，灵植停 8 分钟' },
    { id: 'red_robe', world: 'fairy', kind: 'villain', name: '小体型红茶袍',
      img: 'cats/faction/fairy_red_robe', halo: 'rgba(176,62,52,0.44)',
      badge: '魔', badgeColor: '#B44A34', weight: 34, value: 310, tier: 'C',
      visit: { stones: 300, ores: { ore_star: 1 } },
      effect: { buffType: 'fairyStoneRate', boost: 40, durMin: 10, stop: 'plant', stopName: '灵植' },
      desc: '灵石 +40%，灵植停 10 分钟' },
    { id: 'purple_smoke', world: 'fairy', kind: 'villain', name: '紫烟喵',
      img: 'cats/faction/fairy_purple_smoke', halo: 'rgba(176,62,52,0.44)',
      badge: '魔', badgeColor: '#B44A34', weight: 16, value: 640, tier: 'A',
      visit: { stones: 500, ores: { ore_star: 6 } },
      effect: { buffType: 'fairyStoneRate', boost: 60, durMin: 20, stop: 'plant', stopName: '灵植' },
      desc: '灵石 +60%，灵植停 20 分钟' },
    { id: 'blue_giant', world: 'fairy', kind: 'villain', name: '英短蓝猫巨喵',
      img: 'cats/faction/fairy_blue_giant', halo: 'rgba(176,62,52,0.44)',
      badge: '魔', badgeColor: '#B44A34', weight: 13, value: 755, tier: 'A',
      visit: { stones: 600, ores: { ore_star: 4 } },
      effect: { buffType: 'fairyStoneRate', boost: 100, durMin: 15, stop: 'plant', stopName: '灵植' },
      desc: '灵石 +100%，灵植停 15 分钟' },

    // ---------- 黑魔法界反派：给魔晶，停魔药 ----------
    { id: 'black_wizard', world: 'magic', kind: 'villain', name: '黑魔法师',
      img: 'cats/faction/magic_black_wizard', halo: 'rgba(126,74,180,0.48)',
      badge: '邪', badgeColor: '#3A2458', weight: 41, value: 330, tier: 'C',
      visit: { stones: 300, ores: { ore_iron: 2 } },
      effect: { buffType: 'magicIncome', boost: 40, durMin: 10, stop: 'plant', stopName: '魔药' },
      desc: '魔晶 +40%，魔药停 10 分钟' },
    { id: 'vampire', world: 'magic', kind: 'villain', name: '吸血鬼',
      img: 'cats/faction/magic_vampire', halo: 'rgba(126,74,180,0.48)',
      badge: '邪', badgeColor: '#3A2458', weight: 34, value: 420, tier: 'B',
      visit: { stones: 360, ores: { ore_iron: 3 } },
      effect: { buffType: 'magicIncome', boost: 50, durMin: 12, stop: 'plant', stopName: '魔药' },
      desc: '魔晶 +50%，魔药停 12 分钟' },
    { id: 'old_witch', world: 'magic', kind: 'villain', name: '老魔女',
      img: 'cats/faction/magic_old_witch', halo: 'rgba(126,74,180,0.48)',
      badge: '邪', badgeColor: '#3A2458', weight: 16, value: 760, tier: 'A',
      visit: { stones: 600, ores: { ore_iron: 5 } },
      effect: { buffType: 'magicIncome', boost: 80, durMin: 20, stop: 'plant', stopName: '魔药' },
      desc: '魔晶 +80%，魔药停 20 分钟' },
    { id: 'alchemist', world: 'magic', kind: 'villain', name: '炼金师',
      img: 'cats/faction/magic_alchemist', halo: 'rgba(126,74,180,0.48)',
      badge: '邪', badgeColor: '#3A2458', weight: 9, value: 1035, tier: 'S',
      visit: { stones: 750, ores: { ore_iron: 8 } },
      effect: { buffType: 'magicIncome', boost: 100, durMin: 25, stop: 'plant', stopName: '魔药' },
      desc: '魔晶 +100%，魔药停 25 分钟' },
  ],
  // 阵营随机通道：与主场景猫完全独立，均 9 分钟一位(515~595 秒取均匀，均值 555)
  // 主场景猫的 NEXT_MIN/NEXT_MAX/CHANCE/MAX 一个数都不动，阵营来客不占它的 2 个同屏名额
  VISIT: {
    NEXT_MIN: 515, NEXT_MAX: 595, MAX: 1,
    GOOD_SHARE: 50, // 每个已解锁世界的阵营块里，正派占 50，反派池占 50
  },
  // 反派契约：同世界只挂一份；新的「增益% × 时长」更大才覆盖；离线按墙钟
  CONTRACT: {
    SAVE_KEY: 'douyin_bzm_faction_contract',
    STOP_TEXT: { fairy: '灵植', magic: '魔药' },
  },
  // 庭院来访位：尺寸沿用普通来访猫(70~112 随格位大小)，优先站房屋门口格
  YARD: {
    BADGE_K: 0.17,     // 字章半径 = 当前立绘尺寸 × 该系数
    NAME_GAP: 18,      // 名牌底边距头顶的距离
    PREFER_DOOR: true, // 保底位优先门口(door)格，开局不用拖动就能看见
  },
  // 入门样本：该界最高阶矿石，附魔外观与双世界专属陈设都要用
  SAMPLE: {
    fairy: { ore: 'ore_void', name: '太虚灵髓', count: 5 },
    magic: { ore: 'ore_marrow', name: '混沌魔髓', count: 5 },
  },
  // 教程文案：三件事固定为「会来客 / 正面给什么 / 反面拿什么」
  TUTORIAL: {
    fairy: {
      title: '仙修喵 · 云海来客',
      sub: '仙界阵营 · 庭院访客',
      blocks: [
        { title: '庭院里会来客',
          body: '往后的日子里，仙修喵和几位魔修都会不定时来到庭院。来的是谁、什么时候来，都不一定。仙修喵偶尔会带来太虚灵髓。' },
        { title: '正面阵营带什么',
          body: '仙修喵会带来灵石、灵植和灵蕴，也会留下太虚灵髓。太虚灵髓是附魔外观和仙界独有陈设要用的稀有灵材。' },
        { title: '反面阵营的代价',
          body: '几位魔修给的东西更多，但会拿走另一样。有时候，灵植会在一段时间内不再产出。' },
      ],
      sampleTitle: '入门样本',
      sampleDesc: '附魔和仙界陈设都用得上，先收下这五份。',
      claimText: '收下样本',
      doneText: '知道了',
      foot: '教程随时可以再点这位访客重看',
    },
    magic: {
      title: '魔法喵 · 学院来客',
      sub: '魔法阵营 · 庭院访客',
      blocks: [
        { title: '庭院里会来客',
          body: '往后的日子里，魔法喵和几位黑魔法师都会不定时来到庭院。来的是谁、什么时候来，都不一定。魔法喵偶尔会带来混沌魔髓。' },
        { title: '正面阵营带什么',
          body: '魔法喵会带来魔晶、魔药和魔矿，也会留下混沌魔髓。混沌魔髓是附魔外观和魔法学院独有陈设要用的稀有魔材。' },
        { title: '反面阵营的代价',
          body: '几位黑魔法师给的东西更多，但会拿走另一样。有时候，魔药会在一段时间内不再产出。' },
      ],
      sampleTitle: '入门样本',
      sampleDesc: '附魔和魔法学院陈设都用得上，先收下这五份。',
      claimText: '收下样本',
      doneText: '知道了',
      foot: '教程随时可以再点这位访客重看',
    },
  },
  // 教程面板布局(720×1280)：长句在 blockMaxW 内自动折行，按钮/样本框位置固定
  LAYOUT: {
    card: { x: 40, y: 150, w: 640, h: 900 },
    titleY: 206, subY: 240, dividerY: 268,
    blockX: 72, blockStartY: 296, blockTitleH: 28, bodyLineH: 28,
    blockGap: 14, blockMaxW: 544, maxBodyLines: 3,
    sample: { x: 64, y: 690, w: 592, h: 104 },
    button: { x: 200, y: 806, w: 320, h: 76 },
    goBtn: { x: 200, y: 902, w: 320, h: 66 },
    footY: 996,
    close: { x: 604, y: 168, w: 52, h: 52 },
  },
};

// ============================================================
// 喵星球乐园（一周目最终内容 · 小游戏合集）
// ------------------------------------------------------------
// 入口：喵星底部「喵星球乐园」卡片（需魔法猫咪 type=8）。
// 规则：每个摊位每天首次免费，之后消耗猫草；一局固定 40 秒。
// 结算：以「1 分钟资源产出」为基准，按得分折算成 40 秒 ~ 1 分 20 秒的
//       时间货币，再随机换一种已解锁资源发放；另有概率追加来访猫同款 buff。
// 扩展：往 PARK_GAMES 里加一条即上架新摊位；gate='fairy'/'magic' 的表项
//       由转生阵营门禁（当前一律显示锁定，等世界开放后再启用）。
// ============================================================
const PARK_CONFIG = {
  SAVE_KEY: 'douyin_bzm_park',
  UNLOCK_TYPE: 8,              // 魔法猫咪
  FREE_PER_GAME_DAY: 1,        // 每个摊位每天第一次免费
  ROUND_SECONDS: 40,           // 每局固定时长（秒）
  ENTRY_SECONDS: 30,           // 入场费 = 当前每秒猫草产出 × 30（动态，随进度成长）
  REWARD_SECONDS: [40, 80],    // 得分 0 → 满分：折算 40s ~ 1min20s 的资源产出
  REWARD_JITTER: 0.05,         // 结算秒数随机浮动 ±5%
  BUFF_CHANCE: 0.25,           // 额外获得一份来访猫同款限时加成的概率
  FIRST_CLEAR_MINERAL: 300,    // 首次通关额外原矿
  FIRST_CLEAR_SEED: 2,         // 首次通关额外种子
};

// maxScore：该玩法「满分」参考值，用于把得分映射到 40s~80s 的奖励区间。
// 入场费不再写死，统一由 ParkSystem.entryCost() 按 30 秒猫草产出动态计算。
const PARK_GAMES = [
  {
    id: 'whack', name: '洞洞猫', icon: 'cats/tiger_kid', tag: '手速',
    desc: ['猫猫从洞里探头，点中得分', '别敲到炸弹，连击越高分越多'],
    duration: PARK_CONFIG.ROUND_SECONDS, maxScore: 900,
  },
  {
    id: 'memory', name: '记忆翻牌', icon: 'mine/gem_amber', tag: '记忆',
    desc: ['翻开两张相同的矿晶配对', '配对越快、步数越少分越高'],
    duration: PARK_CONFIG.ROUND_SECONDS, maxScore: 900,
  },
  {
    id: 'catch', name: '星屑接接乐', icon: 'mineui/fx_hit', tag: '反应',
    desc: ['拖动猫爪接住落下的星屑', '躲开炸弹，连击有额外分'],
    duration: PARK_CONFIG.ROUND_SECONDS, maxScore: 500,
  },
  {
    id: 'magic_gate', name: '秘密地下室', icon: 'cats/magic_cat', tag: '魔法学院',
    desc: ['魔法猫咪在喵星球的聚集地', '地下深处通往魔法学院的传送门'],
    duration: 0, gate: 'magic_gate', maxScore: 0,
  },
];

// ============================================================
// ★★★ 前期解锁链（前5只猫与功能一一绑定 + 每层剧情卡）★★★
// ------------------------------------------------------------
// 顺序：猫爪→背包 / 虎纹弟弟→花园(送草种) / 白猫妹妹→合成 / 狸花哥哥→探索 / 宇航猫→喵星
// 触发：某 type 的持有数由 0 变为 >0 时弹一次剧情卡(持久化 seen，迁移/重置后不重复)
// grant: 解锁时一并发放的资源(如花园的初始草种)
// ============================================================
const UNLOCK_CHAIN = [
  { key: 'bag',     type: 0, icon: '🎒', name: '背包',
    title: '🎒 背包开启',
    story: '猫爪在院子里扒出一只旧背包，拍给你看。',
    points: ['外观与材料都收进这里', '打开背包即可查看各个道具栏'] },
  { key: 'garden',  type: 1, icon: '🌻', name: '花园',
    title: '🌻 花园开启',
    story: '虎纹弟弟叼来一株猫草，抖落出几粒最初的种子。',
    points: ['在花园播种，成熟后收获植物', '摆出特定阵型收获，有机会多拿高级种子'],
    grant: { seeds: 3 } },
  { key: 'synth',   type: 2, icon: '🧵', name: '合成',
    title: '🧵 手工台开启',
    story: '白猫妹妹愿意为你做手工，把材料变成漂亮外观。',
    points: ['先把同族植物收获合成精华材料', '再用精华+矿物/宝石合成外观道具，装点庭院'] },
  { key: 'explore', type: 3, icon: '🧭', name: '探索',
    title: '🧭 探索开启',
    story: '狸花哥哥坐不住了，想出门看看外面的世界。',
    points: ['派狸花出门探索，回来带回猫草', '拥有宇航喵后还有机会带回矿物'] },
  { key: 'space',   type: 4, icon: '🚀', name: '喵星',
    title: '🚀 喵星开启',
    story: '宇航喵修好了火箭，可以带你飞向喵星了。',
    points: ['返回主场景后可乘火箭前往喵星', '交易中心、乐园等后续开放'] },
];

// ============================================================
// ★★★ 背包道具栏（标签）锁定定义 ★★★
// ------------------------------------------------------------
// 标签顺序保持「背包 / 合成 / 材料」；未解锁时标签画 🔒 并置灰，
// 点击那一刻在面板顶部弹一次气泡说明(tip)，持久化 seen 后不再出现第二次。
// ============================================================
const COSMETIC_TABS = [
  { id: 'bag',   index: 0, label: '背包', unlockType: 0,
    tip: '🎒 背包打开啦：以后合成的外观都会收进这一栏' },
  { id: 'synth', index: 1, label: '合成', unlockType: 2,
    tip: '🧵 白猫妹妹解锁了「合成」：可在这里制作高级材料与外观' },
  { id: 'mat',   index: 2, label: '材料', unlockType: 1,
    tip: '🌿 虎纹弟弟解锁了花园：植物收获、精华、宝石都会出现在材料栏' },
  { id: 'enchant', index: 3, label: '附魔', unlockType: 12,
    tip: '✨ 仙魔附魔：把传说外观仙化/魔化，三阶段长线炼制，成品带第二属性' },
];

// ---------- 剧情卡布局（解锁功能时弹出：标题+图标+剧情+要点+继续按钮）----------
const LAYOUT_STORY = {
  card:   { x: 90, y: 320, w: 540, h: 560 },
  title:  { y: 382, fontSize: 34 },
  icon:   { y: 456, fontSize: 60 },
  story:  { y: 546, fontSize: 22 },
  points: { y: 606, fontSize: 19, lineGap: 34 },
  btn:    { x: 250, y: 782, w: 220, h: 64, fontSize: 26, text: '继续' },
};

// ============================================================
// ★★★ 新手引导（每个系统第一次开放/解锁时的气泡 + 框体） ★★★
// ------------------------------------------------------------
// 与剧情卡分工：剧情卡负责"解锁的仪式感"，本引导负责"第一次怎么玩"。
// 每个引导 = 标题 + 2~3 页要点；首次触发后写入存档(douyin_bzm_guides)，永不重复。
// 触发时机：面板首次打开 / 教程结束 / 首次来访猫 / 首次进矿洞等（见 GuideSystem 调用点）
// ============================================================
const LAYOUT_GUIDE = {
  // 文案改为每条最多两短句后，卡片同步收窄，避免大块留白
  card: { x: 64, y: 360, w: 592, h: 400 },
  title: { y: 410, fontSize: 30 },
  pager: { y: 448, fontSize: 15 },
  body: { y: 492, fontSize: 22, lineGap: 40, maxW: 520 },
  btn: { x: 242, y: 660, w: 236, h: 64, fontSize: 24 },
  hint: { y: 776, fontSize: 14, text: '点击任意处继续' },
};

const GUIDES = {
  // 教程结束后：给新玩家一张"接下来怎么玩"的总览
  start: {
    title: '🐾 接下来怎么玩',
    pages: [
      { lines: [
        '点薄荷猫就有猫草，猫草也会自己慢慢长。',
        '左侧是猫咪列表，攒够猫草就能买。',
      ] },
      { lines: [
        '每只新猫都会开启一种新玩法。',
        '不知道做什么，就看顶部「目标」。',
      ] },
    ],
  },

  // 背包 / 外观 / 合成（cosmeticOpen）
  'panel:bag': {
    title: '🎒 背包与手工台',
    pages: [
      { lines: [
        '点道具卡看加成，点「放置」再点庭院格位。',
        '挂饰挂墙、玩具摆地，摆好就生效。',
      ] },
      { lines: [
        '「合成」把 3 个同族植物做成 1 份精华。',
        '精华加矿物，能做出新外观。',
      ] },
    ],
  },

  // 花园（gardenOpen）
  'panel:garden': {
    title: '🌻 花园入门',
    pages: [
      { lines: [
        '点空地块播种，成熟后再点它收获。',
        '越稀有的种子，长得越慢。',
      ] },
      { lines: [
        '同族种满一片再收，更容易出好种子。',
        '离线的时候作物也会继续长。',
      ] },
    ],
  },

  // 探索（exploreOpen）
  'panel:explore': {
    title: '🧭 探索入门',
    pages: [
      { lines: [
        '点「出发」派猫出门，回来点「领取」。',
        '一次只能派一队，先领奖再派下一队。',
      ] },
      { lines: [
        '有了宇航喵，还可能带回矿物和外观。',
      ] },
    ],
  },

  // 研究所（researchOpen）
  'panel:research': {
    title: '🔬 研究所入门',
    pages: [
      { lines: [
        '养够数量，就能解锁这只猫的翻倍档。',
        '花猫草买下，这只猫的产量 ×2。',
      ] },
      { lines: [
        '翻倍可以叠加，先点猫群最多的那只。',
        '满足条件后，底部能解锁「离心提炼机」。',
      ] },
    ],
  },

  // 闭关/转生（rebirthOpen）
  'panel:rebirth': {
    title: '🌙 闭店与重开',
    pages: [
      { lines: [
        '闭店会结束这一周目，换来永久修为。',
        '修为点亮天赋树，以后每周目都生效。',
      ] },
      { lines: [
        '元婴喵引路后就能闭店。',
        '闭店不丢图鉴、成就和新手说明。',
      ] },
    ],
  },

  // 图鉴（catalogOpen）
  'panel:catalog': {
    title: '📖 图鉴',
    pages: [
      { lines: [
        '图鉴记录你发现过的猫、外观与植物。',
        '点卡片看来源，照着缺口去收集。',
      ] },
    ],
  },

  // 成就（achievementOpen）
  'panel:achievement': {
    title: '🏆 成就',
    pages: [
      { lines: [
        '达成条件会自动解锁成就，奖励要回来点领。',
        '有奖励可领时，右侧「成就」会亮红点。',
      ] },
    ],
  },

  // 每日签到（dailyOpen）
  'panel:daily': {
    title: '📅 签到与离线收益',
    pages: [
      { lines: [
        '每天登录都能签到，连签奖励更好。',
        '离开一阵再回来，也有离线收益可领。',
      ] },
    ],
  },

  // 来访猫（首次刷出时）
  yard: {
    title: '🐈 来访的猫咪',
    pages: [
      { lines: [
        '庭院放上玩具，猫咪会跑来围观。',
        '它停留时点中它，就能拿奖励。',
      ] },
      { lines: [
        '奖励是一次性猫草，或限时加成。',
        '限时加成在顶部，倒计时结束就失效。',
      ] },
    ],
  },

  // 矿洞（首次进入喵星场景）
  mine: {
    title: '⛏️ 矿洞入门',
    pages: [
      { lines: [
        '拖动矿石交换位置，三个同种连线就消除。',
        '一次消得越多，收获越好。',
      ] },
      { lines: [
        '越深的矿层产出越好。',
        '矿物可在矿产面板里合成。',
      ] },
    ],
  },

  // 交易中心（首次打开）
  trade: {
    title: '🐾 交易中心',
    pages: [
      { lines: [
        '订单都是换货：付一种，换回另一种。',
        '成交后空位马上挂上新订单。',
      ] },
      { lines: [
        '每小时恢复 1 次免费刷新，最多存 5 次。',
        '不想要的订单，可以看广告单独换掉。',
      ] },
    ],
  },

  // 提炼机（首次解锁）
  refinery: {
    title: '⚗️ 离心提炼机',
    pages: [
      { lines: [
        '提炼机把原矿加工成高级材料。',
        '放得越多收得越多，但要等更久。',
      ] },
      { lines: [
        '每层都要上一层的材料当辅料。',
        '解锁后到矿洞点提炼机就能用。',
      ] },
    ],
  },

  // 乐园（首次打开小游戏）
  park: {
    title: '🎡 喵星球乐园',
    pages: [
      { lines: [
        '每局 40 秒，按得分换算资源奖励。',
        '得分越高，折算的时长越长。',
      ] },
    ],
  },

  // 设置/关于（首次打开）
  settings: {
    title: '⚙️ 设置与关于',
    pages: [
      { lines: [
        '这里能看版本号和软著登记号。',
        '订阅提醒可随时开关。',
      ] },
      { lines: [
        '「重看新手说明」可以重走一遍。',
        '「分享给好友」把庭院发给朋友。',
      ] },
    ],
  },
};

// ---------- 背包顶部一次性气泡布局（标签解锁说明）----------
// 位置：面板标题(y140)与标签栏(y210)之间，避免遮挡
const LAYOUT_BAG_TIP = {
  y: 160, h: 46, fontSize: 16, maxW: 540, duration: 2.5,
};

// ---------- 合成页「合成材料」分组（3个同族植物收获 → 1个该族精华）----------
// 行几何复用 LAYOUT_COSMETIC.synth；此处仅与外观配方区分名称色/按钮色
const LAYOUT_UPGRADE = {
  nameColor: '#3E7D3A',
  btnColor: 'rgba(70,140,70,0.95)',
};

// ---------- 成就面板布局（8条成就列表：图标+描述+进度+奖励+状态）----------
const LAYOUT_ACHIEVEMENT = {
  card: { x: 80, y: 100, w: 560, h: 1000 },
  title: { x: 360, y: 142, fontSize: 32 },
  subtitle: { x: 285, y: 180, fontSize: 16 },
  list: { x: 100, y: 210, rowW: 520, rowH: 92, gap: 10 },
  rowIcon: { x: 14, y: 20, size: 52, fontSize: 30 },
  rowName: { x: 78, y: 24, fontSize: 20 },
  rowDesc: { x: 78, y: 50, fontSize: 15 },
  rowProgress: { x: 78, y: 72, fontSize: 14 },
  badge: { w: 96, h: 44, fontSize: 16 },   // 行右侧「领取 / 已领取 / 进行中」状态钮
  claimAll: { x: 100, y: 112, w: 132, h: 46, fontSize: 17 }, // 左上「一键领取」
  closeBtn: { x: 535, y: 104, w: 96, h: 96, fontSize: 48 },
  hint: { x: 360, y: 1074, fontSize: 14 },
};

// ---------- 每日签到面板布局（7日格子 + 签到按钮 + 连续天数）----------
const LAYOUT_DAILY = {
  card: { x: 90, y: 330, w: 540, h: 600 },
  title: { x: 250, y: 388, fontSize: 32 },
  subtitle: { x: 250, y: 426, fontSize: 18 },
  grid: { x: 112, y: 470, cols: 4, cellW: 118, cellH: 106, gap: 12 },
  cellDay: { y: 20, fontSize: 15 },    // 相对格子：第N天
  cellIcon: { y: 50, fontSize: 30 },   // 相对格子：奖励图标(emoji)
  cellCoin: { y: 84, fontSize: 18 },   // 相对格子：当天铃铛币数量(已签/未签都显示)
  // 签到按钮加宽到 320：双倍时要写清到手数量，两半各 156 宽才不缩字号
  btn: { x: 200, y: 768, w: 320, h: 64, fontSize: 25 },
  // 看广告领铃铛币：每天的常规来源，放在签到格与签到按钮之间
  coinAd: { x: 180, y: 714, w: 360, h: 40, fontSize: 17 },
  closeBtn: { x: 492, y: 342, w: 88, h: 88, fontSize: 44 },
  hint: { x: 360, y: 878, fontSize: 14 },
};

// ============================================================
// 面板「✕ / ?」按钮统一收缩（视觉更轻，约 0.7 倍；中心点不变）
// ------------------------------------------------------------
// 只处理 ≥60px 的整块面板关闭钮；44~56px 的小圆钮/文字按钮保持原尺寸，
// 避免点击热区接近下限后真机不好点。help 按钮由 closeBtn 推导，会自动同步。
// ============================================================
const PANEL_CLOSE_SCALE = 0.7;
const PANEL_CLOSE_MIN = 44;

function shrinkPanelClose(rect) {
  if (!rect || rect.w < 60) return;
  const w = Math.max(PANEL_CLOSE_MIN, Math.round(rect.w * PANEL_CLOSE_SCALE));
  const h = Math.max(PANEL_CLOSE_MIN, Math.round(rect.h * PANEL_CLOSE_SCALE));
  rect.x += (rect.w - w) / 2;
  rect.y += (rect.h - h) / 2;
  rect.w = w;
  rect.h = h;
  if (rect.fontSize) rect.fontSize = Math.max(14, Math.round(rect.fontSize * PANEL_CLOSE_SCALE));
}

[
  LAYOUT_GARDEN, LAYOUT_EXPLORE, LAYOUT_COSMETIC, LAYOUT_CATALOG,
  LAYOUT_RESEARCH, LAYOUT_REBIRTH, LAYOUT_ACHIEVEMENT, LAYOUT_DAILY,
  LAYOUT_MINERAL, LAYOUT_EXCHANGE, LAYOUT_REFINE, LAYOUT_TRADE,
].forEach((L) => shrinkPanelClose(L && L.closeBtn));

module.exports = {
  DESIGN_W, DESIGN_H, UI_FONT_SCALE, UI_FONT_MIN, fontPx, FONT_TABLE,
  COLORS, CATS, MINERALS, MINE_LAYERS, MINER_HIRE, MINERAL_CONFIG,
  PICK_TIERS, MINER_TUNING, MINE_MATCH_TUNING,
  REFINE_CONFIG, REFINED_MATERIALS, REFINED_BY_KEY, METAL_META,
  CLICK_REWARD, TICK_INTERVAL,
  LAYOUT, LAYOUT_OUTER, LAYOUT_MINERAL, LAYOUT_TRADE, LAYOUT_EXCHANGE, LAYOUT_REFINE,
  TRADE_CONFIG, IMAGE_MANIFEST, BOOT_MANIFEST, MEOWSTAR_MANIFEST, OUTER_ASSETS, TUTORIAL_STEPS,
  REMOTE_CONFIG,
  HOME_PAN, FENCE_HOOK,
  EXPLORE_CONFIG, LAYOUT_EXPLORE,
  GARDEN_CONFIG, LAYOUT_GARDEN,
  ACHIEVEMENTS, DAILY_REWARDS,
  LAYOUT_ENTRIES, LAYOUT_PLACEHOLDER,
  COSMETIC_RARITY, COSMETIC_ITEMS, LAYOUT_COSMETIC, LAYOUT_COSMETIC_SLOTS, COSMETIC_CONFIG,
  ENCHANT_CONFIG, FACTION_VISIT_CONFIG, FACTION_NPC_CONFIG,
  CAT_INTERACT_STYLE, SPECIAL_INTERACTIONS, INTERACT_REWARD, CAT_ANIM_SHEETS,
  CAT_VISIT_REWARDS, VISIT_REWARD_META, YARD_CAT_FACTION,
  SYNTH_CONFIG, SYNTH_RECIPES, GEM_KEYS, GEM_META,
  LAYOUT_CATALOG,
  AD_CONFIG, AD_COIN_CONFIG, CELEBRATE,
  UNLOCK_CHAIN, COSMETIC_TABS, LAYOUT_STORY, LAYOUT_BAG_TIP, LAYOUT_UPGRADE,
  GUIDES, LAYOUT_GUIDE,
  BUY_CRIT,
  RESEARCH_CONFIG, LAYOUT_RESEARCH,
  REBIRTH_CONFIG, LAYOUT_REBIRTH, LAYOUT_REBIRTH_ANIM,
  LAYOUT_REBIRTH_INTRO, LAYOUT_REBIRTH_ASK, LAYOUT_REBIRTH_BLOCK, REBIRTH_WORLDS,
  FAIRY_ASSETS, FAIRY_CONFIG, FAIRY_COLORS, FAIRY_LAYOUT, MAGIC_ASSETS,
  COSMETIC_SETS, FAIRY_GARDEN_CONFIG, FAIRY_MINE_CONFIG, FAIRY_CRAFT_CONFIG,
  FAIRY_RESEARCH_CONFIG, FAIRY_EXPLORE_CONFIG,
  LAYOUT_FAIRY_GARDEN, LAYOUT_FAIRY_MINE, LAYOUT_FAIRY_CRAFT,
  LAYOUT_FAIRY_RESEARCH, LAYOUT_FAIRY_EXPLORE,
  MAGIC_CONFIG, MAGIC_GARDEN_CONFIG, MAGIC_MINE_CONFIG, MAGIC_CRAFT_CONFIG,
  MAGIC_EXPLORE_CONFIG, MAGIC_RESEARCH_CONFIG, MAGIC_TREE_CONFIG, MAGIC_COLORS, MAGIC_LAYOUT,
  BONUS_TYPES, VILLAIN_CONFIG, VILLAIN_CATS, VILLAIN_ITEMS,
  PARK_CONFIG, PARK_GAMES, LAYOUT_PARK,
  SPECIAL_EFFECTS, COSMETIC_SPECIAL_DEFAULT, OFFLINE_CONFIG,
  LAYOUT_ACHIEVEMENT, LAYOUT_DAILY,
  // 发布工程 / 合规 / 虚拟接口（任务书 A~F）
  ENABLE_DEV_TOOLS, AD_CONFIG_META, INTERSTITIAL_CONFIG, SUBSCRIBE_CONFIG,
  ANALYTICS_CONFIG, COMPLIANCE, RANK_CONFIG, AUDIO_CONFIG, LAYOUT_SETTINGS,
  LAYOUT_TEST,
  LAYOUT_START,
};
