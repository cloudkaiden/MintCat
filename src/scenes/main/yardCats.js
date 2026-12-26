// yardCats.js —— 庭院猫咪来访 × 地面玩具互动
// ------------------------------------------------------------
// 空间规则(重要)：外观道具固定摆在格位正中(田字格的十字中心)，
//   猫咪只出现在格位的四个角(quad 四顶点，略向外偏移)，绝不与道具本身重合。
// 流程规则：
//   in   : 从角落外侧「走进来」并淡入
//   idle : 安静待在自己那个角(只做轻微呼吸浮动，不循环播动作，不自动产生收益)
//   react: 玩家点击的瞬间 → 播一段「被摸头很开心」的反馈动作 + 立刻结算奖励
//   out  : 反馈播完 → 原路离开并淡出(没被点击的猫呆满 IDLE_MAX 秒也会自行离开)
// 奖励：由 CAT_VISIT_REWARDS 按猫的角色定位决定(一次性猫草 / 限时产出·点击·合成加成)，
//   道具稀有度与专属动作只作为倍率，不改变奖励种类。
const {
  CATS, LAYOUT_COSMETIC_SLOTS, CAT_INTERACT_STYLE, SPECIAL_INTERACTIONS, INTERACT_REWARD,
  CAT_ANIM_SHEETS, CAT_VISIT_REWARDS, VISIT_REWARD_META, FONT_TABLE,
  FACTION_NPC_CONFIG, YARD_CAT_FACTION,
} = require('../../config');
const { drawFactionYardNpc } = require('./factionNpc');

const VISIT = {
  CHANCE: 0.8,     // 计时到点后真正刷猫的概率
  NEXT_MIN: 6,     // 下次判定间隔(秒，随机区间)
  NEXT_MAX: 12,
  FIRST: 4,        // 进入场景后第一次判定的等待(秒)
  IN: 0.45,        // 从角落外侧走进来
  OUT: 0.5,        // 离开(同时淡出)
  IDLE_MAX: 30,    // 无人点击时的停留上限(秒)，超时自行离开(不发奖励)
  MAX: 2,          // 同屏最多来访猫咪数
  CAT_SIZE: 70,    // 来访猫最小绘制尺寸(设计px)
  CAT_SIZE_MAX: 112,
  CORNER_K: 1.22,  // 角落锚点 = 格心 + (顶点 - 格心) × K(贴着格位四角，不向外甩太远)
  AWAY: 30,        // 走进/离开时在角落外侧的额外距离
  LEAN: 4,         // 待机/反馈时朝道具方向的倾斜角(度)，配合镜像让「目光」朝向道具
};

// ============================================================
// 反馈动作序列：每步 = { d 时长, dx/dy 位移, s 缩放, rot 角度, alpha, emoji }
// 从上一姿态平滑过渡到本步目标姿态；整段时长即点击后的反馈时长
// (后续会替换成专门的「摸头开心/躺地撒娇」动画，当前先复用性格动作)
// ============================================================
const SEQS = {
  // --- 基础动作(按猫的性格) ---
  tap: [
    { d: 0.4, dy: -6 }, { d: 0.3, dy: 0, rot: -8 }, { d: 0.3, rot: 8 },
    { d: 0.3, rot: -8 }, { d: 0.4, rot: 0, dy: -4, emoji: '✨' }, { d: 0.4, dy: 0 },
  ],
  pounce: [
    { d: 0.35, dy: 6, s: 0.92 }, { d: 0.3, dy: -40, rot: -6, s: 1.05, emoji: '💥' },
    { d: 0.25, dy: 0, s: 1 }, { d: 0.3, dy: 6, s: 0.95 }, { d: 0.35, dy: -12 }, { d: 0.3, dy: 0 },
  ],
  dance: [
    { d: 0.3, dx: -10, rot: -10, emoji: '🎵' }, { d: 0.3, dx: 10, rot: 10 },
    { d: 0.3, dx: -10, rot: -10 }, { d: 0.3, dx: 10, rot: 10 },
    { d: 0.4, dx: 0, rot: 0, dy: -8 }, { d: 0.3, dy: 0 },
  ],
  sniff: [
    { d: 0.4, dx: -20, rot: -6, dy: 4, emoji: '💭' }, { d: 0.4, dx: 20, rot: 6, dy: 4 },
    { d: 0.4, dx: 0, dy: -6 }, { d: 0.4, dy: 0 },
  ],
  float: [
    { d: 0.6, dy: -18, rot: 4, emoji: '✨' }, { d: 0.6, dy: -10, rot: -4 },
    { d: 0.6, dy: -22, rot: 4 }, { d: 0.5, dy: 0, rot: 0 },
  ],
  bow: [
    { d: 0.5, dy: 2 }, { d: 0.5, rot: 16, dy: 6, emoji: '🎀' },
    { d: 0.6, rot: 16, dy: 6 }, { d: 0.4, rot: 0, dy: 0 },
  ],
  boss: [
    { d: 0.5, dy: -4, s: 0.95 }, { d: 0.4, rot: -12, emoji: '💰' }, { d: 0.4, rot: 12 },
    { d: 0.4, rot: -12 }, { d: 0.5, dy: 0, s: 1 },
  ],
  meditate: [
    { d: 0.8, dy: -14 }, { d: 0.8, dy: -18, emoji: '🕯' }, { d: 0.8, dy: -14 }, { d: 0.6, dy: 0 },
  ],
  cast: [
    { d: 0.4, dy: -10, rot: -14, emoji: '✨' }, { d: 0.4, dy: -10, rot: 14 },
    { d: 0.4, dy: -24, rot: 14, s: 1.05 }, { d: 0.5, dy: -6, rot: 0 }, { d: 0.4, dy: 0, s: 1 },
  ],
  study: [
    { d: 0.5, dx: -12, rot: -8, emoji: '📖' }, { d: 0.5, dx: -12, rot: -8 },
    { d: 0.5, dx: 8, rot: 8 }, { d: 0.4, dx: 0, rot: 0 },
  ],

  // --- 专属整套动作(高稀有玩具 + 指定猫) ---
  throne: [ // 老板猫坐上水晶王座：跃起→端坐→挥爪撒币→落地
    { d: 0.4, dx: -14 }, { d: 0.4, dx: 0, dy: -30, s: 0.9 },
    { d: 1.2, dy: -30, s: 0.9, emoji: '👑' },
    { d: 0.4, rot: -14, dy: -30, s: 0.9, emoji: '💰' }, { d: 0.4, rot: 14, dy: -30, s: 0.9 },
    { d: 0.5, dy: 0, s: 1, rot: 0 },
  ],
  luckycat: [ // 老板猫模仿招财金喵：抬爪→摆爪→撒金币
    { d: 0.4, dy: -6, s: 0.95 }, { d: 0.35, rot: -14, emoji: '🪙' }, { d: 0.35, rot: 0 },
    { d: 0.35, rot: -14 }, { d: 0.35, rot: 0 }, { d: 0.4, dy: -10, s: 1, emoji: '💰' }, { d: 0.4, dy: 0 },
  ],
  dive: [ // 老板猫钻进聚宝盆翻找
    { d: 0.5, dx: 16, rot: 10 }, { d: 0.5, dy: 8, s: 0.9 }, { d: 0.5, dy: 14, s: 0.82, alpha: 0.85 },
    { d: 0.6, dy: 8, emoji: '💎' }, { d: 0.5, dy: 0, s: 1, rot: 0 },
  ],
  rune: [ // 魔法猫咪绕符文阵巡游
    { d: 0.5, dx: -24, rot: -10, emoji: '🔮' }, { d: 0.5, dx: 0, dy: -10 },
    { d: 0.5, dx: 24, rot: 10 }, { d: 0.5, dx: 0, dy: -10 },
    { d: 0.5, dx: -24, rot: -10 }, { d: 0.4, dx: 0, rot: 0, dy: 0 },
  ],
  alchemy: [ // 魔法猫咪点金炼化：绕石→悬停→炼成
    { d: 0.5, dx: -20, emoji: '⚗️' }, { d: 0.5, dx: 20 }, { d: 0.6, dx: 0, dy: -16 },
    { d: 0.5, dy: 0, emoji: '✨' },
  ],
  zen: [ // 元婴喵翡翠禅定：悬浮打坐
    { d: 0.7, dy: -20, emoji: '🍃' }, { d: 0.7, dy: -24 }, { d: 0.8, dy: -20 }, { d: 0.6, dy: 0 },
  ],
  stargaze: [ // 宇航猫用望远镜观星
    { d: 0.5, dx: -12, rot: -6, emoji: '🔭' }, { d: 0.8, dy: -14, rot: -6 },
    { d: 0.6, dy: -14, rot: 6 }, { d: 0.6, dy: -22, rot: 0, emoji: '🌠' }, { d: 0.5, dy: 0 },
  ],
  camp: [ // 狸花哥哥钻进星空帐篷再探头
    { d: 0.4, dx: -12 }, { d: 0.5, dx: 0, alpha: 0, s: 0.7 },
    { d: 0.5, alpha: 0 }, { d: 0.5, alpha: 1, s: 0.9, dy: -10, emoji: '⛺' }, { d: 0.4, dy: 0, s: 1 },
  ],
  garden: [ // 虎纹弟弟给花房浇水
    { d: 0.5, dx: -18, rot: -8, emoji: '💧' }, { d: 0.5, dx: 18, rot: 8 },
    { d: 0.5, dx: 0, dy: -6 }, { d: 0.5, dy: 0, emoji: '🌸' },
  ],
  tea: [ // 白猫妹妹下午茶
    { d: 0.5, dx: -14, emoji: '☕' }, { d: 0.5, dx: 14 }, { d: 0.6, dx: 0, dy: -6, emoji: '🫖' },
    { d: 0.5, dy: 0 },
  ],
  chase: [ // 猫爪追彩虹球：绕圈跑
    { d: 0.4, dx: -28, rot: -8, emoji: '🌈' }, { d: 0.4, dx: 0, dy: -14 },
    { d: 0.4, dx: 28, rot: 8 }, { d: 0.4, dx: 0, dy: -14 }, { d: 0.4, dx: -28, rot: -8 },
    { d: 0.4, dx: 0, dy: 0, rot: 0 },
  ],
};

function seqDur(seq) {
  let t = 0;
  for (let i = 0; i < seq.length; i++) t += seq[i].d;
  return t;
}

function smooth(k) { return k * k * (3 - 2 * k); }

const mixin = {
  // 帧循环：推进来访者状态 + 到点刷新 + 奖励飘字寿命
  _updateYardVisitors(dt) {
    if (!this.yardVisitors) {
      this.yardVisitors = [];
      this.yardPops = [];
      this.yardVisitT = 0;
      this.yardVisitNext = VISIT.FIRST;
    }
    // 奖励飘字
    for (let i = this.yardPops.length - 1; i >= 0; i--) {
      const p = this.yardPops[i];
      p.t += dt;
      if (p.t >= INTERACT_REWARD.FLOAT_DUR) this.yardPops.splice(i, 1);
    }
    // 阵营保底：该界解锁后的第一位访客，不等随机计时
    this._updateFactionGuarantee();
    // 阵营随机通道：与主场景猫完全独立，同屏上限 1
    this._updateFactionRandom(dt);
    // 推进来访者状态机(看教程/契约面板时冻结阵营来客，别让玩家读到一半猫走了)
    for (let i = this.yardVisitors.length - 1; i >= 0; i--) {
      const v = this.yardVisitors[i];
      if (v.faction && (this.factionTutorial || this.factionContract)) continue;
      v.t += dt;
      v.age += dt;
      if (v.phase === 'in') {
        if (v.t >= VISIT.IN) { v.phase = 'idle'; v.t = 0; }
      } else if (v.phase === 'idle') {
        // 待太久没人摸 → 自行离开(不发奖励)
        if (v.t >= VISIT.IDLE_MAX) { v.phase = 'out'; v.t = 0; }
      } else if (v.phase === 'react') {
        if (v.t >= v.reactDur) { v.phase = 'out'; v.t = 0; }
      } else if (v.t >= VISIT.OUT) {
        this.yardVisitors.splice(i, 1);
      }
    }
    // 到点刷新判定
    this.yardVisitT += dt;
    if (this.yardVisitT < this.yardVisitNext) return;
    this.yardVisitT = 0;
    this.yardVisitNext = VISIT.NEXT_MIN + Math.random() * (VISIT.NEXT_MAX - VISIT.NEXT_MIN);
    // 主场景猫自成一条通道：同屏上限只数普通来访猫，阵营来客不占它的名额
    const mainCount = this.yardVisitors.filter((v) => !v.faction).length;
    if (mainCount >= VISIT.MAX) return;
    // 测试模式：必定刷猫，且优先落在房屋门口的格位(便于验证互动动画/收益)
    const chance = this.gm.godMode ? 1 : VISIT.CHANCE;
    if (Math.random() > chance) return;
    this._spawnYardVisitor();
  },

  // 生成一只来访猫：随机「已解锁且已放玩具」的地面格 + 随机角
  _spawnYardVisitor() {
    const cs = this.gm.cosmeticSys;
    if (!cs || typeof cs.getEquippedSlots !== 'function') return;
    const slots = LAYOUT_COSMETIC_SLOTS.yard || [];
    const eq = cs.getEquippedSlots('yard') || [];
    // 阵营来客不占普通来访猫的格位：同格不同角可以并存，主场景猫频率不受影响
    const used = (this.yardVisitors || []).filter((v) => !v.faction).map((v) => v.slot);
    const free = [];
    for (let i = 0; i < slots.length; i++) {
      if (!eq[i]) continue;                       // 空格不刷猫
      if (used.indexOf(i) >= 0) continue;         // 已有猫在玩的格不重复
      if (!cs.isSlotUnlocked('yard', i)) continue;
      free.push(i);
    }
    if (!free.length) return;
    // 测试模式优先选房屋门口格位(door 标记)，方便定点验证互动
    let slot = free[Math.floor(Math.random() * free.length)];
    if (this.gm.godMode) {
      for (let i = 0; i < free.length; i++) {
        if (slots[free[i]] && slots[free[i]].door) { slot = free[i]; break; }
      }
    }
    // 可购买的猫都会来玩；不可购买单位(奶牛博士)需已拥有才来访
    // 阵营互斥：本周目已选阵营时，另一阵营的专属猫不再来访
    //   (元婴喵=仙界系、魔法猫咪=魔法系；切阵营只换"来串门的"，不删已拥有的猫)
    const yardCur = (function () {
      const rb = this.gm && this.gm.rebirthSys;
      return rb && typeof rb.currentWorld === 'function' ? rb.currentWorld() : null;
    }).call(this);
    const cats = CATS.filter((c) => {
      const f = YARD_CAT_FACTION[c.type];
      if (yardCur && f && f !== yardCur && !this.gm.godMode) return false;
      return !c.noBuy || (this.gm.getCatCount && this.gm.getCatCount(c.type) > 0);
    });
    const cat = cats[Math.floor(Math.random() * cats.length)];
    const itemId = eq[slot];
    const def = cs.getItemDef(itemId);
    // 专属反馈：仅高稀有(epic/legendary)地面玩具，且猫与道具配对
    const high = def && (def.rarity === 'epic' || def.rarity === 'legendary');
    const special = high ? SPECIAL_INTERACTIONS[cat.type + ':' + itemId] : null;
    const style = special ? special.style : (CAT_INTERACT_STYLE[cat.type] || 'tap');
    const seq = SEQS[style] || SEQS.tap;
    // 有互动帧表的猫：反馈时长 = 整套 16 帧按 fps 播一遍(动作由帧表承载，不再叠加程序化位移)
    const animCfg = CAT_ANIM_SHEETS[cat.type];
    const reactDur = animCfg ? (animCfg.cols * animCfg.rows / animCfg.fps) : seqDur(seq);
    // 同格已有阵营来客时，换一个没被占的角，避免两只重叠
    const takenCorners = (this.yardVisitors || [])
      .filter((v) => v.slot === slot).map((v) => v.corner);
    let corner = Math.floor(Math.random() * 4);
    if (takenCorners.indexOf(corner) >= 0) {
      for (let c = 0; c < 4; c++) {
        if (takenCorners.indexOf(c) < 0) { corner = c; break; }
      }
    }
    this.yardVisitors.push({
      slot,
      cat,
      itemId,
      corner,
      phase: 'in',
      t: 0,
      age: 0,
      style,
      seq,
      reactDur,
      special: special ? special.label : '',
      rewarded: false,
    });
    // 首次刷出来访猫：弹一次玩法说明(四角出现/点它才有奖励)
    if (this.gm.guideSys) this.gm.guideSys.trigger('yard');
  },

  // ---- 阵营来访：双世界解锁后的保底引路位 ----
  // 不走随机表：该界已解锁且还没领过入门样本，就把正面 NPC 直接放进庭院；
  // 两界都解锁时仙界优先，仙界领完才排魔法界。
  // 阵营互斥：本周目已选定阵营(转生 fairy/magic)时，只放行该界的来客。
  _factionWorldAllowed(w) {
    const rb = this.gm && this.gm.rebirthSys;
    if (!rb || typeof rb.currentWorld !== 'function') return true;
    const cur = rb.currentWorld();
    return !cur || cur === w; // 未选阵营(主世界周目)两界都放行
  },

  _factionPendingWorld() {
    const gm = this.gm;
    const sys = gm && gm.factionVisitSys;
    if (!sys || typeof sys.sampleClaimed !== 'function') return null;
    const order = ['fairy', 'magic'];
    for (let i = 0; i < order.length; i++) {
      const w = order[i];
      if (!this._factionWorldAllowed(w)) continue;
      const worldSys = w === 'fairy' ? gm.fairySys : gm.magicSys;
      if (!worldSys || typeof worldSys.unlocked !== 'function' || !worldSys.unlocked()) continue;
      if (sys.sampleClaimed(w)) continue;
      return w;
    }
    return null;
  },

  // 把阵营 NPC 放进庭院：只站门口格左下角(可见、离右侧入口最远)
  // 同格不同角可以和普通来访猫并存，所以不会挤掉主场景猫的格位
  _spawnFactionVisitor(npcOrWorld, opts) {
    const sys = this.gm.factionVisitSys;
    const npc = typeof npcOrWorld === 'string'
      ? (sys && sys.starterNpc ? sys.starterNpc(npcOrWorld) : null)
      : npcOrWorld;
    if (!npc) return false;
    const slots = LAYOUT_COSMETIC_SLOTS.yard || [];
    const cs = this.gm.cosmeticSys;
    let doorSlot = -1;
    for (let i = 0; i < slots.length; i++) {
      if (!slots[i].door) continue;
      if (cs && typeof cs.isSlotUnlocked === 'function' && !cs.isSlotUnlocked('yard', i)) continue;
      // 左下角已经被占(普通猫或另一位阵营客)就等，避免两只重叠
      if ((this.yardVisitors || []).some((v) => v.slot === i && v.corner === 2)) continue;
      doorSlot = i;
      break;
    }
    if (doorSlot < 0) return false;
    this.yardVisitors.push({
      slot: doorSlot,
      faction: npc,
      corner: 2, // 门口格左下角：离右侧入口按钮最远，名牌/字章不会压到 UI
      phase: 'in',
      t: 0,
      age: 0,
      style: 'idle',
      seq: null,
      reactDur: 0,
      special: '',
      rewarded: true,      // 普通来访奖励不发；阵营奖励走教程/契约
      random: !!(opts && opts.random),
      claimed: false,
    });
    return true;
  },

  // 阵营随机池：每个已解锁世界算一块权重 100(正派 50 + 反派池 50)
  // 两界都解锁 → 每界 50%；只解锁一界 → 该界独占，但总频次不变
  _factionRandomPool() {
    const gm = this.gm;
    const out = [];
    const FV = FACTION_NPC_CONFIG.VISIT || {};
    const goodShare = FV.GOOD_SHARE || 50;
    const list = FACTION_NPC_CONFIG.NPC || [];
    ['fairy', 'magic'].forEach((w) => {
      if (!this._factionWorldAllowed(w)) return;   // 阵营互斥：已选阵营只放行本界
      const ws = w === 'fairy' ? gm.fairySys : gm.magicSys;
      if (!ws || typeof ws.unlocked !== 'function' || !ws.unlocked()) return;
      const own = list.filter((n) => n.world === w);
      const good = own.filter((n) => n.kind === 'good')[0];
      if (good) out.push({ npc: good, w: goodShare });
      own.filter((n) => n.kind === 'villain').forEach((n) => {
        out.push({ npc: n, w: (n.weight || 0) * goodShare / 100 });
      });
    });
    return out;
  },

  // 按权重抽一位；rnd 可注入，便于抽样测试
  _pickFaction(pool, rnd) {
    let total = 0;
    for (let i = 0; i < pool.length; i++) total += pool[i].w;
    if (!(total > 0)) return null;
    const r = typeof rnd === 'function' ? rnd() : Math.random();
    let x = Math.min(0.999999999, Math.max(0, r)) * total;
    for (let i = 0; i < pool.length; i++) {
      x -= pool[i].w;
      if (x < 0) return pool[i].npc;
    }
    return pool[pool.length - 1].npc;
  },

  // 阵营随机通道：均 9 分钟一位(515~595 秒)，与主场景猫计时完全分开
  _updateFactionRandom(dt) {
    const FV = FACTION_NPC_CONFIG.VISIT || {};
    const mn = FV.NEXT_MIN || 515;
    const mx = FV.NEXT_MAX || 595;
    if (this.factionVisitNext === undefined) {
      this.factionVisitT = 0;
      this.factionVisitNext = mn + Math.random() * (mx - mn);
    }
    if (this.factionTutorial || this.factionContract) return;
    if (this.yardVisitors.some((v) => v.faction)) return;   // 同屏只留一位阵营来客
    if (this._factionPendingWorld()) return;                // 保底优先，避免同时来两位
    if (this.factionQueued) {
      // 门口被占时排一次队，空出来立刻落位；不从随机表里漏掉这次
      if (this._spawnFactionVisitor(this.factionQueued, { random: true })) {
        this.factionQueued = null;
        this.factionVisitT = 0;
        this.factionVisitNext = mn + Math.random() * (mx - mn);
      }
      return;
    }
    this.factionVisitT += dt;
    if (this.factionVisitT < this.factionVisitNext) return;
    this.factionVisitT = 0;
    this.factionVisitNext = mn + Math.random() * (mx - mn);
    const pool = this._factionRandomPool();
    if (!pool.length) return;
    const npc = this._pickFaction(pool, Math.random);
    if (!npc) return;
    if (!this._spawnFactionVisitor(npc, { random: true })) this.factionQueued = npc;
  },

  _updateFactionGuarantee() {
    if (this.factionTutorial || this.factionContract) return; // 面板开着不刷新的
    if (this.yardVisitors.some((v) => v.faction)) return;     // 同屏只留一位阵营来客
    const world = this._factionPendingWorld();
    if (world) this._spawnFactionVisitor(world);
  },

  // 格位某个角的站立点：格心 + (顶点 - 格心) × K，并给出向外的单位方向
  _visitorAnchor(s, corner) {
    const v = s.quad[corner % 4] || s.quad[0];
    const dx = v[0] - s.cx;
    const dy = v[1] - s.cy;
    const len = Math.hypot(dx, dy) || 1;
    return {
      x: s.cx + dx * VISIT.CORNER_K,
      y: s.cy + dy * VISIT.CORNER_K,
      ux: dx / len,
      uy: dy / len,
    };
  },

  // 评估动作序列在 t 时刻的姿态
  _evalYardPose(seq, t) {
    let prev = { dx: 0, dy: 0, s: 1, rot: 0, alpha: 1, emoji: '' };
    let acc = 0;
    for (let i = 0; i < seq.length; i++) {
      const st = seq[i];
      const cur = {
        dx: st.dx || 0, dy: st.dy || 0, s: st.s || 1,
        rot: st.rot || 0, alpha: st.alpha === undefined ? 1 : st.alpha, emoji: st.emoji || '',
      };
      if (t < acc + st.d) {
        const k = smooth(Math.max(0, Math.min(1, (t - acc) / st.d)));
        return {
          dx: prev.dx + (cur.dx - prev.dx) * k,
          dy: prev.dy + (cur.dy - prev.dy) * k,
          s: prev.s + (cur.s - prev.s) * k,
          rot: prev.rot + (cur.rot - prev.rot) * k,
          alpha: prev.alpha + (cur.alpha - prev.alpha) * k,
          emoji: cur.emoji,
        };
      }
      acc += st.d;
      prev = cur;
    }
    return prev;
  },

  // 计算一只来访猫当前的位置/尺寸/姿态(绘制与点击命中共用)
  // 位置永远贴着格位四角，不会走到道具正中
  _yardVisitorPose(v) {
    const s = LAYOUT_COSMETIC_SLOTS.yard[v.slot];
    if (!s) return null;
    const base = this._visitorAnchor(s, v.corner);
    const sz = Math.max(VISIT.CAT_SIZE, Math.min(VISIT.CAT_SIZE_MAX, s.size * 0.55));
    let x = base.x;
    let y = base.y;
    let alpha = 1;
    let pose = null;
    if (v.phase === 'in') {
      const k = Math.min(1, v.t / VISIT.IN);
      const e = smooth(k);
      x = base.x + base.ux * VISIT.AWAY * (1 - e);
      y = base.y + base.uy * VISIT.AWAY * (1 - e);
      alpha = 0.35 + 0.65 * e;
    } else if (v.phase === 'idle') {
      // 安静待着：只有轻微呼吸浮动，不播整套动作
      y += Math.sin(v.age * 2.2) * 1.5;
    } else if (v.phase === 'react') {
      if (CAT_ANIM_SHEETS[v.cat.type]) {
        // 互动帧表自带完整动作：位置固定在锚点，只做轻微弹跳感由帧本身呈现
        pose = null;
      } else {
        pose = this._evalYardPose(v.seq, v.t);
        x = base.x + pose.dx;
        y = base.y + pose.dy;
        alpha = pose.alpha;
      }
    } else {
      const k = Math.min(1, v.t / VISIT.OUT);
      const e = smooth(k);
      x = base.x + base.ux * VISIT.AWAY * e;
      y = base.y + base.uy * VISIT.AWAY * e;
      alpha = 1 - e;
    }
    return { s, from: [base.x, base.y], x, y, sz, alpha, pose, corner: v.corner };
  },

  // 点击命中：只认「安静待着、等待被摸」的猫(脚底锚点向上半个身位)
  _yardVisitorAt(x, y) {
    if (!this.yardVisitors || !this.yardVisitors.length) return null;
    const cam = this.camX || 0;
    for (let i = 0; i < this.yardVisitors.length; i++) {
      const v = this.yardVisitors[i];
      if (v.phase !== 'idle') continue;
      const p = this._yardVisitorPose(v);
      if (!p) continue;
      const sx = p.x - cam;
      const cy = p.y - p.sz / 2;
      // 热区略放宽，保证小尺寸的猫也好点
      if (Math.abs(x - sx) <= p.sz * 0.62 + 8 && Math.abs(y - cy) <= p.sz * 0.62 + 8) return v;
    }
    return null;
  },

  // 点击来访猫：进入反馈动作 + 立刻结算奖励，播完自动离开
  _tapYardVisitor(v) {
    if (!v || v.faction || v.phase !== 'idle') return null;
    v.phase = 'react';
    v.t = 0;
    v.rewarded = true;
    const reward = this._grantVisitReward(v);
    const p = this._yardVisitorPose(v);
    if (p) {
      this.yardPops.push({
        x: p.x, y: p.y - p.sz - 4, text: reward.text, t: 0, color: reward.color,
      });
    }
    if (this.gm.analytics) {
      this.gm.analytics.track('yard_interact', {
        cat: v.cat.type, item: v.itemId, kind: reward.kind,
        value: reward.value, special: v.special || 'base',
      });
    }
    return reward;
  },

  // 按猫的角色定位发奖：一次性猫草 / 限时产出·点击·合成加成
  // 道具稀有度与专属动作只做倍率(不改变奖励种类)
  _grantVisitReward(v) {
    const cfg = CAT_VISIT_REWARDS[v.cat.type] || { kind: 'grass', secs: 30 };
    const meta = VISIT_REWARD_META[cfg.kind] || VISIT_REWARD_META.grass;
    const cs = this.gm.cosmeticSys;
    const def = cs && cs.getItemDef ? cs.getItemDef(v.itemId) : null;
    const rarityMul = def ? (INTERACT_REWARD.RARITY_MUL[def.rarity] || 1) : 1;
    const mul = rarityMul * (v.special ? INTERACT_REWARD.SPECIAL_MUL : 1);
    if (cfg.kind === 'grass') {
      // 口径统一：来访猫一次性猫草也按有效每秒产出折算
      const gm = this.gm;
      const perSec = (gm.getEffectiveIncomePerSecond ? gm.getEffectiveIncomePerSecond()
        : (gm.getIncomePerSecond ? gm.getIncomePerSecond() : 0)) || 0;
      const amount = Math.max(20, Math.round(perSec * (cfg.secs || 30) * mul));
      this.gm._addScore(amount);
      return { kind: 'grass', value: amount, text: '+' + amount + ' 猫草', color: '#FFE07A' };
    }
    const value = Math.max(1, Math.round((cfg.value || 5) * mul));
    if (this.gm.buffSys) {
      this.gm.buffSys.add(meta.buff, value, cfg.dur || 300, cfg.name, meta.label);
    }
    return {
      kind: cfg.kind, value,
      text: meta.label + ' +' + value + '% · ' + Math.round((cfg.dur || 300) / 60) + '分钟',
      color: '#9CE8FF',
    };
  },

  // 绘制来访猫 + 反馈特效 + 奖励飘字(世界层，随相机平移)
  _drawYardVisitors(ctx, images) {
    if (!this.yardVisitors || !this.yardVisitors.length) return;
    const ox = -this.camX;
    this.yardVisitors.forEach((v) => {
      const p = this._yardVisitorPose(v);
      if (!p) return;
      // 阵营来客走自己的占位绘制：染色立绘 + 光晕 + 字章 + 名牌
      if (v.faction) { drawFactionYardNpc(this, ctx, v, p, images, ox); return; }
      const { x, y, sz, alpha, pose } = p;
      const sc = pose ? pose.s : 1;
      const rot = pose ? pose.rot : 0;
      ctx.save();
      // 脚下投影
      ctx.globalAlpha = alpha * 0.25;
      ctx.fillStyle = '#2A3A14';
      ctx.beginPath();
      ctx.ellipse(x + ox, y + 2, sz * 0.28 * sc, sz * 0.08 * sc, 0, 0, Math.PI * 2);
      ctx.fill();
      // 猫本体(脚底对齐锚点，支持旋转/缩放)
      ctx.globalAlpha = alpha;
      ctx.translate(x + ox, y);
      // 朝向道具：猫站在道具左侧 → 水平镜像(朝右看)；站在右侧 → 保持默认(朝左看)
      // 待机/反馈时再朝道具方向轻倾 LEAN 度，让「目光」明确落在正中道具上
      const faceRight = p.from[0] < p.s.cx;
      const lean = (v.phase === 'idle' || v.phase === 'react')
        ? (faceRight ? VISIT.LEAN : -VISIT.LEAN) : 0;
      ctx.rotate(((rot + lean) * Math.PI) / 180);
      if (faceRight) ctx.scale(-1, 1);
      const anim = CAT_ANIM_SHEETS[v.cat.type];
      const animImg = anim ? images[anim.key] : null;
      if (animImg) {
        // 4×2 动作帧表：走动用 walk 帧，点击反馈时才循环播放整套动作
        const total = anim.cols * anim.rows;
        let fi;
        if (v.phase === 'react') {
          // 整套动作播一遍，末尾定格，等 react 时长到点后离巢
          fi = Math.min(total - 1, Math.floor(v.t * anim.fps));
        } else {
          fi = anim.walk[0] || 0;
        }
        const sx = (fi % anim.cols) * anim.cell;
        const sy = Math.floor(fi / anim.cols) * anim.cell;
        ctx.drawImage(animImg, sx, sy, anim.cell, anim.cell,
          -sz * sc / 2, -sz * sc, sz * sc, sz * sc);
      } else {
        const img = images[v.cat.img];
        if (img) ctx.drawImage(img, -sz * sc / 2, -sz * sc, sz * sc, sz * sc);
      }
      ctx.restore();

      // 反馈动作里的表情符号
      if (pose && pose.emoji) {
        ctx.save();
        ctx.globalAlpha = alpha * 0.95;
        ctx.font = '20px ' + FONT_TABLE.body;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pose.emoji, x + ox, y - sz * sc - 18 - Math.sin(v.t * 5) * 3);
        ctx.restore();
      }
      // 待机提示：安静等摸时头顶手指(点它才会触发反馈与奖励)
      if (v.phase === 'idle') {
        ctx.save();
        ctx.globalAlpha = 0.7 + 0.3 * Math.sin(v.age * 4);
        ctx.font = '20px ' + FONT_TABLE.body;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('👆', x + ox, y - sz * sc - 30);
        ctx.restore();
      }
      // 被摸后的反馈：爱心/星星从头顶冒出来
      if (v.phase === 'react') {
        const k = Math.min(1, v.t / Math.max(0.2, v.reactDur));
        ctx.save();
        ctx.globalAlpha = (1 - k) * 0.9;
        ctx.font = '18px ' + FONT_TABLE.body;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('💗', x + ox - sz * 0.3, y - sz * sc - 12 - k * 26);
        ctx.fillText('✨', x + ox + sz * 0.3, y - sz * sc - 6 - k * 20);
        ctx.restore();
      }
      // 专属动作标签
      if (v.special && v.phase === 'react') {
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.font = '13px ' + FONT_TABLE.body;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#FFF4C2';
        ctx.strokeStyle = 'rgba(70,40,10,0.75)';
        ctx.lineWidth = 3;
        ctx.strokeText(v.special, x + ox, y + 16);
        ctx.fillText(v.special, x + ox, y + 16);
        ctx.restore();
      }
    });
    // 奖励飘字
    (this.yardPops || []).forEach((pp) => {
      const k = pp.t / INTERACT_REWARD.FLOAT_DUR;
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.font = 'bold 20px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = pp.color || '#FFE07A';
      ctx.strokeStyle = 'rgba(60,35,5,0.8)';
      ctx.lineWidth = 4;
      const txt = pp.text || ('+' + pp.amount);
      const yy = pp.y - k * 40;
      ctx.strokeText(txt, pp.x + ox, yy);
      ctx.fillText(txt, pp.x + ox, yy);
      ctx.restore();
    });
  },
};

module.exports = mixin;
