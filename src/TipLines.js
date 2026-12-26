// 提示栏叙事话语（宣传栏）
// ------------------------------------------------------------
// 按玩家进度「层层递进」解锁：stage 越大越靠后。
// stage 与锚点（用户指定）：
//   0 起步(还没养猫) / 1 白猫妹妹(type=2) / 2 猫咪总数≥100 /
//   3 宇航猫(type=4) / 4 老板猫(type=6) 且猫草≥魔法猫价格一半 /
//   5 魔法猫咪(type=8) / 6 元婴喵(type=7) /
//   7 转生1阶段 / 8 转生2阶段 / 9 转生3阶段（按转生次数）
// 显示规则（用户要求）：
//   - 只显示「当前阶段」与「前一阶段」的话语，更早阶段的不会再出现；
//   - 转生后同理：转生1阶段显示 stage6+7，转生2阶段显示 7+8，转生3阶段显示 8+9；
//   - 转生代表已走完一整个周目，因此转生后主世界的旧阶段视为已达成（不会只剩转生话语）。
// 文案要求：不出现现实人名/地名（马斯克→马老板、地球→蓝星），也不暴露任何数值/底层规则。
const { CATS } = require('./config');

const MAIN_MAX_STAGE = 6;   // 主世界最高阶段(元婴喵)
const REBIRTH_BASE = 7;     // 转生1阶段
const REBIRTH_MAX = 3;      // 最多细分到转生3阶段

function count(gm, type) {
  return (gm && gm.getCatCount) ? (gm.getCatCount(type) || 0) : 0;
}
function has(gm, type) { return count(gm, type) > 0; }
function totalCats(gm) {
  return CATS.reduce((sum, c) => sum + count(gm, c.type), 0);
}
function score(gm) { return (gm && gm.score) || 0; }
function costOf(gm, type) {
  return (gm && gm.getCost) ? gm.getCost(type) : Infinity;
}
function rebirths(gm) {
  const rs = gm && gm.rebirthSys;
  return (rs && rs.state && rs.state.rebirths) || 0;
}

// 条件函数书写顺序：stage 递增；同一 stage 内可任意排列
const TIP_LINES = [
  // ---------- 0 起步：还没养猫 ----------
  { stage: 0, text: '邻居路过你家门口，停下脚步好奇地闻了闻', req: () => true },
  { stage: 0, text: '家里的薄荷香开始吸引附近的小猫咪', req: () => true },
  { stage: 0, text: '晚上做了个梦，梦见来到一个神秘的猫咪国度', req: () => true },
  { stage: 0, text: '刷到的猫咪短视频越来越多', req: () => true },
  { stage: 0, text: '巷口的猫开始在你家门口排队', req: () => true },
  { stage: 0, text: '你的购物车悄悄被猫罐头塞满', req: () => true },

  // ---------- 1 白猫妹妹：猫咪开始亲近你 ----------
  { stage: 1, text: '猫咪们开始主动亲近你', req: (gm) => has(gm, 2) },
  { stage: 1, text: '你家的薄荷香味开始在猫咪社交圈里传开', req: (gm) => has(gm, 2) },
  { stage: 1, text: '小区里的人们因为猫咪而感到幸福', req: (gm) => has(gm, 2) },
  { stage: 1, text: '新闻：与猫咪玩耍代替玩手机成为时代新风尚', req: (gm) => has(gm, 2) },
  { stage: 1, text: '你好像能听懂猫咪说话了，不知道为什么', req: (gm) => has(gm, 2) },
  { stage: 1, text: '快递小哥说，最近的包裹总带着一股薄荷味', req: (gm) => has(gm, 2) },
  { stage: 1, text: '你的手机相册已经被猫咪照片占满', req: (gm) => has(gm, 2) },

  // ---------- 2 猫咪总数达到 100 ----------
  { stage: 2, text: '大量猫咪聚集在你家附近', req: (gm) => totalCats(gm) >= 100 },
  { stage: 2, text: '记者采访百岁老人：猫咪是我最好的朋友', req: (gm) => totalCats(gm) >= 100 },
  { stage: 2, text: '马老板宣布研发喵星飞船', req: (gm) => totalCats(gm) >= 100 },
  { stage: 2, text: '物业贴出通知：不要随便接受猫咪的投喂', req: (gm) => totalCats(gm) >= 100 },
  { stage: 2, text: '附近的小学作文题目：《我喜欢的猫》', req: (gm) => totalCats(gm) >= 100 },
  { stage: 2, text: '有猫在你家屋顶开起了「喵喵会议」', req: (gm) => totalCats(gm) >= 100 },
  { stage: 2, text: '市里的咖啡馆纷纷推出「薄荷猫特调」', req: (gm) => totalCats(gm) >= 100 },

  // ---------- 3 宇航猫：猫爪印与外星文明 ----------
  { stage: 3, text: '世界多处地面上发现大型猫爪印迹，专家表示：不排除外星文明可能性', req: (gm) => has(gm, 4) },
  { stage: 3, text: '喵星球猫咪大使正接受电视台采访', req: (gm) => has(gm, 4) },
  { stage: 3, text: '专家表明：研究证实宇宙是猫爪的形状', req: (gm) => has(gm, 4) },
  { stage: 3, text: '天文台连夜改口：蓝星的月亮上好像有猫耳', req: (gm) => has(gm, 4) },
  { stage: 3, text: '宇航员表示：在轨道上听到了一声很轻的「喵」', req: (gm) => has(gm, 4) },
  { stage: 3, text: '喵星使馆在蓝星挂牌，门口排起长队', req: (gm) => has(gm, 4) },

  // ---------- 4 老板猫 + 攒到魔法猫价格一半 ----------
  { stage: 4, text: '你梦见自己成为了一只猫', req: (gm) => has(gm, 6) && score(gm) >= costOf(gm, 8) * 0.5 },
  { stage: 4, text: '《你其实是一只猫》登顶畅销书销冠', req: (gm) => has(gm, 6) && score(gm) >= costOf(gm, 8) * 0.5 },
  { stage: 4, text: '马老板宣布：仓库里的货以后只换不卖', req: (gm) => has(gm, 6) && score(gm) >= costOf(gm, 8) * 0.5 },
  { stage: 4, text: '经济学家困惑：猫草怎么成了万物标价的尺子', req: (gm) => has(gm, 6) && score(gm) >= costOf(gm, 8) * 0.5 },
  { stage: 4, text: '猫咪开始出现在各大公司的董事会上', req: (gm) => has(gm, 6) && score(gm) >= costOf(gm, 8) * 0.5 },

  // ---------- 5 魔法猫咪 ----------
  { stage: 5, text: '猫咪驻蓝星代表加入联合喵盟', req: (gm) => has(gm, 8) },
  { stage: 5, text: '世界因喵星人而洋溢在幸福中', req: (gm) => has(gm, 8) },
  { stage: 5, text: '城市上空飘起了会发光的猫毛', req: (gm) => has(gm, 8) },
  { stage: 5, text: '天气预报新增一项：今日局部地区有猫雨', req: (gm) => has(gm, 8) },
  { stage: 5, text: '有猫咪在广场上表演凭空变出小鱼干', req: (gm) => has(gm, 8) },

  // ---------- 6 元婴喵：缘分不止这一世 ----------
  { stage: 6, text: '老猫仙说，你与猫的缘分不止这一季', req: (gm) => has(gm, 7) },
  { stage: 6, text: '你家的院子成了猫咪们口中的「圣地」', req: (gm) => has(gm, 7) },
  { stage: 6, text: '有人说，月圆之夜能看见猫咪化作人形', req: (gm) => has(gm, 7) },

  // ---------- 7 转生1阶段：带着记忆回来 ----------
  { stage: 7, text: '猫咪们似乎还记得你', req: (gm) => rebirths(gm) > 0 },
  { stage: 7, text: '门口的薄荷又长高了', req: (gm) => rebirths(gm) > 0 },
  { stage: 7, text: '猫咪们看你的眼神，像是在说「有些眼熟」', req: (gm) => rebirths(gm) > 0 },
  { stage: 7, text: '重新开张后，你决定把院子修得更大一些', req: (gm) => rebirths(gm) > 0 },
  { stage: 7, text: '新来的小猫径直走进院子，像回自己家一样', req: (gm) => rebirths(gm) > 0 },
  { stage: 7, text: '你总觉得这些猫，好像在哪儿见过', req: (gm) => rebirths(gm) > 0 },
  // 第二周目：喵星乐园的秘密地下室打开了(还没去和魔法喵聊过时提示，解锁后消失)
  { stage: 7, text: '喵星乐园的秘密地下室好像打开了，有只魔法喵在等人', req: (gm) => {
    const rs = gm && gm.rebirthSys;
    return rebirths(gm) > 0 && !!(rs && rs.isMagicWorldUnlocked && !rs.isMagicWorldUnlocked());
  } },

  // ---------- 8 转生2阶段 ----------
  { stage: 8, text: '又一个周目，你能从呼噜声里听出是哪只猫', req: (gm) => rebirths(gm) >= 2 },
  { stage: 8, text: '猫咪们开始默契地帮你打理院子', req: (gm) => rebirths(gm) >= 2 },
  { stage: 8, text: '邻居说，这些猫好像认识你很久很久了', req: (gm) => rebirths(gm) >= 2 },
  { stage: 8, text: '你梦里的猫咪国度，比上一个周目清楚了许多', req: (gm) => rebirths(gm) >= 2 },
  { stage: 8, text: '有猫叼来一件旧物，你说不上名字，却觉得眼熟', req: (gm) => rebirths(gm) >= 2 },

  // ---------- 9 转生3阶段 ----------
  { stage: 9, text: '第三个周目，猫咪们在你门口排成了熟悉的长队', req: (gm) => rebirths(gm) >= 3 },
  { stage: 9, text: '薄荷好像记得每一只来过的猫', req: (gm) => rebirths(gm) >= 3 },
  { stage: 9, text: '你终于想起，那个梦是从什么时候开始的', req: (gm) => rebirths(gm) >= 3 },
  { stage: 9, text: '猫群里闪过一个像人形的影子，再看时什么都没有', req: (gm) => rebirths(gm) >= 3 },
  { stage: 9, text: '有人说，这座院子已经陪你开张过好几回', req: (gm) => rebirths(gm) >= 3 },

  // ---------- 系统解锁的插曲（按各自门槛） ----------
  { stage: 1, text: '你家后院冒出了第一株薄荷', req: (gm) => has(gm, 1) },
  { stage: 4, text: '院子地下传来叮叮当当的挖矿声', req: (gm) => has(gm, 5) },
  { stage: 4, text: '喵星交易中心的霓虹灯亮了起来', req: (gm) => has(gm, 6) },
  { stage: 4, text: '奶牛博士在门口挂上了研究所的牌子', req: (gm) => has(gm, 9) },
  { stage: 5, text: '星空乐园的摩天轮开始转动', req: (gm) => has(gm, 8) },
];

// 单条话语是否"活跃"。已转生 = 走完过一整周目，主世界旧阶段一律视为达成，
// 这样转生1阶段能同时看到 stage6 与 stage7，而不是只剩转生话语。
function lineActive(line, gm, reborn) {
  if (reborn && line.stage <= MAIN_MAX_STAGE) return true;
  try { return !!line.req(gm); } catch (e) { return false; }
}

// 当前所处阶段：未转生取主世界最高达成的 stage；转生后按转生次数进入 7/8/9
function currentStage(gm) {
  const reb = rebirths(gm);
  if (reb > 0) return REBIRTH_BASE + Math.min(reb, REBIRTH_MAX) - 1;
  let stage = 0;
  TIP_LINES.forEach((line) => {
    if (line.stage <= MAIN_MAX_STAGE && line.stage > stage && lineActive(line, gm, false)) {
      stage = line.stage;
    }
  });
  return stage;
}

// 当前进度可见的话语：只保留「当前阶段」与「前一阶段」
function unlocked(gm) {
  const stage = currentStage(gm);
  const prev = stage > 0 ? stage - 1 : 0;
  const reborn = rebirths(gm) > 0;
  return TIP_LINES.filter((line) => {
    if (line.stage !== stage && line.stage !== prev) return false;
    return lineActive(line, gm, reborn);
  });
}

// 随机抽一条（尽量避开上一条，避免连续重复）
function pick(gm, excludeText) {
  const pool = unlocked(gm);
  if (!pool.length) return null;
  const candidates = pool.length > 1
    ? pool.filter((l) => l.text !== excludeText)
    : pool;
  return candidates[Math.floor(Math.random() * candidates.length)] || pool[0];
}

module.exports = { TIP_LINES, currentStage, unlocked, pick };
