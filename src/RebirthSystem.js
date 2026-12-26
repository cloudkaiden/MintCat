// ============================================================
// 元婴重生系统 (RebirthSystem.js) —— 参考 Cookie Clicker 的"升天"式重生
// ------------------------------------------------------------
// 模型：
//   - 元婴喵(type=7)引路闭关；面板在"元婴喵 > 0 或已重生过"时可用
//   - 天赋点按「主世界累计猫草」发放(累计值跨周目不清零)：
//       基础点 = floor((累计猫草 / TALENT_POINT.DIVISOR) ^ TALENT_POINT.EXP)
//       口径统一(设计 §16/§17)：主世界与仙界共用同一个「道行池」(×1.0)，
//       魔法界独立一个「魔法池」(×1.1)；两池分开存、分开花，修为倍率相加
//       （旧档里独立的 awarded.fairy 会在读档时合并进 awarded.main）
//   - 闭关门槛 = 当前树里「前置已满足、未满级」节点的最低下一级价格(动态算)
//   - 闭关后进入天赋窗口：必须实际买掉至少一个节点，才允许开始下一周目
//   - 周目内天赋面板只读(可预览、可看成本与前置，但不能参悟)
//   - 闭关会重置本轮回进度(猫咪/猫草/矿产/花园/探索/研发)，即"家里关门装修"
//   - 天赋等级永久保留，加成与研发/外观同语义：GameManager.getTotalBonus 相加
// 存档键 REBIRTH_CONFIG.SAVE_KEY；gm.reset() 时 fullReset()
// ------------------------------------------------------------
// 这文件里我拍板的五个点，看代码前先扫一眼：
//   ① 点数按累计猫草发，跨周目不重置（不是按本周目 runEarned）
//   ② 修为倍率加法单池 1 + 0.001×(totalDao+totalMana)，封顶 1000
//   ③ 门槛 = 当前树里"前置已满足、未满级"节点的最低下一级价格（动态算）
//   ④ 周目内天赋只读，必须进天赋窗口且至少买 1 个节点才能开下一周目
//   ⑤ 节点价格跨档查 GATE_LADDER，同节点 1.3 递增，默认层数不封顶
// ------------------------------------------------------------
// ============================================================
const { REBIRTH_CONFIG, REBIRTH_WORLDS } = require('./config');
const { storage } = require('./platform');

let _instance = null;

class RebirthSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = {
      dao: 0,          // 老档/调试余额(主世界池的附加余额)；新档走 awarded/spent
      totalDao: 0,     // 历史累计获得(主世界/仙界口径)
      mana: 0,         // 老档/调试余额(魔法池的附加余额)
      totalMana: 0,    // 历史累计获得(魔法池口径)
      rebirths: 0,     // 已重生次数
      runEarned: 0,    // 本轮回累计产出(与 gm.runEarned 同步)
      totalCatgrass: 0,          // 主世界累计猫草(跨周目不清零，缺字段老档默认 0)
      awarded: { main: 0, magic: 0 },  // 各池已发放的天赋点(道行池 / 魔法池)
      spent: { main: 0, magic: 0 },    // 各池已花的天赋点
      levels: Object.create(null), // 道分支等级(全树唯一 id → 天然满足跨周目继承)
      world: null,     // 当前周目所属阵营 id(null=未选择/主世界)；转生时选定
      talentWindow: null, // 天赋窗口 {active,bought,world}：闭关后必须买掉 ≥1 节点
      magicWorldUnlocked: false, // 魔法世界是否已解锁(第二周目在喵星地下室对话后写入，永久保留)
    };
    RebirthSystem._instance = this;
    this.load();
    this._syncToGm();
  }

  static get Instance() { return RebirthSystem._instance || null; }
  static reset() { RebirthSystem._instance = null; }

  // 解锁：本周目持有元婴喵(type=7) 才能闭店；或正处于闭关后的天赋窗口
  // (窗口里猫咪已清空，但必须能参悟买点)；开发者模式始终解锁。
  // 每一周目都要重新请回元婴喵才能再次闭店，不再有「已重生过」的永久兜底。
  unlocked() {
    if (this.gm && this.gm.godMode) return true;
    if (this.isTalentWindow()) return true;
    if (!this.gm || !this.gm.getCatCount) return false;
    return this.gm.getCatCount(REBIRTH_CONFIG.UNLOCK_TYPE) > 0;
  }

  // ---- 天赋点：累计猫草 → 基础点 → 三界各自池子 ----
  // 只记账不落盘(由 save()/getSaveState 统一持久化)
  addCatgrass(amount) {
    const v = Number(amount);
    if (!isFinite(v) || v <= 0) return;
    this.state.totalCatgrass = (this.state.totalCatgrass || 0) + v;
  }

  // 基础点：只跟主世界累计猫草走，跨周目不清零
  // 指数最后取 1.2：0.5 时第 N 点要 1e11×N²，后期越攒越攒不出来；
  // 1.2 是 1e11×N^0.833，点数才跟得上门槛每档 ×3。第 1 点两边都锁在 1e11，约 12.2 小时。
  talentBase() {
    const tp = REBIRTH_CONFIG.TALENT_POINT || {};
    const grass = this.state.totalCatgrass || 0;
    if (!isFinite(grass) || grass <= 0) return 0;
    const divisor = tp.DIVISOR || 1e11;
    const exp = tp.EXP === undefined ? 0.5 : tp.EXP;
    return Math.max(0, Math.floor(Math.pow(grass / divisor, exp)));
  }

  // 阵营 → 池子键：魔法界独立一池；仙界和主世界共用同一个「道行池」
  // 设计口径：单一池 TP=floor((L/1e11)^1.2)，魔法池 ×1.1，两池相加 = 2.1×
  _poolKey(world) {
    if (world === 'magic') return 'magic';
    return 'main';
  }

  _currentPoolKey() { return this._poolKey(this.currentWorld()); }

  // 某池累计应得点数(含该界倍率)
  talentEarned(world) {
    const tp = REBIRTH_CONFIG.TALENT_POINT || {};
    const key = this._poolKey(world);
    const mult = (tp.MULT && tp.MULT[key]) || 1;
    return Math.floor(this.talentBase() * mult);
  }

  // 老档/调试余额(dao / mana)按池归属：道行池读 dao，魔法池读 mana
  _legacyBalance(key) {
    if (key === 'magic') return this.state.mana || 0;
    if (key === 'main') return this.state.dao || 0;
    return 0;
  }

  // 某池当前可用点数 = 已发放 + 老档余额 − 已花
  getTalentPoints(world) {
    const key = this._poolKey(world);
    const awarded = (this.state.awarded && this.state.awarded[key]) || 0;
    const spent = (this.state.spent && this.state.spent[key]) || 0;
    return Math.max(0, awarded + this._legacyBalance(key) - spent);
  }

  // 本次闭关可得点数 = 该池应得 − 已发放(只补差额，不会重复发)
  getGain(world) {
    const key = this._poolKey(world === undefined ? this.currentWorld() : world);
    const awarded = (this.state.awarded && this.state.awarded[key]) || 0;
    return Math.max(0, this.talentEarned(key) - awarded);
  }

  // ---- 转生门槛：当前树可买节点的最低下一级价格(前置未满足的不算) ----
  _treeNodes(treeId) {
    const w = this.worldDef(treeId);
    if (w && w.tree && w.tree.length) return w.tree;
    return REBIRTH_CONFIG.branches;
  }

  // ---- 节点价格：跨档首级取 GATE_LADDER[tier]；同节点连续升级按 LEVEL_GROWTH 递增，默认不封顶。
  //   节点也可用 prices 直接给价格表(魔法树)；层数上限 = maxLevel 配置，未写则取 LEVEL_CAP。
  //   扩档/加深只改配置数组或数值，代码不写死档数与层数。
  // 跨档价格只认 GATE_LADDER[tier]，档内才用 LEVEL_GROWTH 递增。
  // 这两层口径必须分开：混在一起算时，第 2 档节点首级会被 1.3 再叠一次，价格直接错位；
  // 分开之后扩档只改数组。prices 表是给魔法树用的，它的档位不按 3 倍走，直接给每级价格最省事。
  _nodeCostAt(b, lv) {
    if (!b || b.placeholder) return Infinity;
    if (b.prices && b.prices.length) {
      const arr = b.prices;
      if (lv < arr.length) return arr[lv];
      const ratio = arr.length > 1 ? arr[1] / arr[0] : 1;
      return Math.round(arr[arr.length - 1] * Math.pow(ratio, lv - arr.length + 1));
    }
    const ladder = REBIRTH_CONFIG.GATE_LADDER || [];
    const base = ladder[b.tier === undefined ? 0 : b.tier];
    if (!isFinite(base)) return Infinity;
    const growth = REBIRTH_CONFIG.LEVEL_GROWTH || 1.3;
    return Math.round(base * Math.pow(growth, lv));
  }

  // 默认不封顶：门槛每档 ×3，多出来的点总要有地方花，封顶后点数立刻变死钱。
  // 只有根节点这种"只开一级"的会在节点自己身上写 maxLevel，别在这里写死任何树。
  nodeMaxLevel(b) {
    if (!b || b.placeholder) return 0;
    if (b.maxLevel !== undefined) return b.maxLevel;
    const cap = REBIRTH_CONFIG.LEVEL_CAP;
    return cap === undefined ? Infinity : cap;
  }

  // 门槛取"下一级价格"而不是裸 baseCost：节点升级后会涨价，用裸价会低估真实门槛。
  // 买掉 1 点的根之后门槛会跳到 9 点，这是有意的；为了不让人周目内越点越难，购买锁进天赋窗口。
  getRebirthGate(treeId) {
    let required = Infinity;
    let cheapestNodeId = null;
    this._treeNodes(treeId).forEach((b) => {
      if (!b || b.placeholder) return;
      if (!this.prereqsMet(b.id)) return;
      if (this.getLevel(b.id) >= this.nodeMaxLevel(b)) return;
      const cost = this.getCost(b.id);
      if (cost < required) { required = cost; cheapestNodeId = b.id; }
    });
    if (!isFinite(required)) return { required: 0, cheapestNodeId: null };
    return { required, cheapestNodeId };
  }

  // 闭关后可用点 + 本次所得，仍差多少才够门槛节点(0 = 够)
  rebirthShortage(world) {
    const treeId = world === undefined ? this.currentWorld() : world;
    const key = this._poolKey(treeId);
    const need = this.getRebirthGate(treeId).required - (this.getTalentPoints(key) + this.getGain(key));
    return Math.max(0, need);
  }

  // ---- 天赋窗口：闭关后必须实际买掉 ≥1 节点，才解锁「开始下一周目」----
  isTalentWindow() { return !!(this.state.talentWindow && this.state.talentWindow.active); }
  talentWindowBought() { return !!(this.state.talentWindow && this.state.talentWindow.bought); }

  // 窗口必须逼玩家真买一次：不买就直接开下一周目的话，修为会变成只显示不花的数字。
  // 所以 bought 标记不是 UI 状态，是 canStartNextRun 的硬条件。
  openTalentWindow(world) {
    this.state.talentWindow = {
      active: true,
      bought: false,
      world: this._poolKey(world === undefined ? this.currentWorld() : world),
    };
    this.save();
    return this.state.talentWindow;
  }

  markTalentWindowBought() {
    if (this.state.talentWindow) this.state.talentWindow.bought = true;
  }

  // 允许开始下一周目：没开窗口、已买过、或树已全满(无可买节点)
  canStartNextRun() {
    if (!this.isTalentWindow()) return true;
    if (this.talentWindowBought()) return true;
    return this.getRebirthGate(this.state.talentWindow.world).required === 0;
  }

  closeTalentWindow() {
    if (!this.canStartNextRun()) return false;
    this.state.talentWindow = null;
    this.save();
    return true;
  }

  // 是否已有引路资格：本周目持有元婴喵(每一周目都要重新请回元婴喵才能闭店)
  _hasGuide() {
    if (!this.gm || !this.gm.getCatCount) return false;
    return this.gm.getCatCount(REBIRTH_CONFIG.UNLOCK_TYPE) > 0;
  }

  // 重开前拦截：会因重开而作废的生产态(花园/探索/历练/离线/挂机)
  getRebirthBlocks() {
    if (!this.gm || typeof this.gm.getRebirthBlocks !== 'function') return [];
    return this.gm.getRebirthBlocks() || [];
  }

  getRebirthBlockTotal() {
    return this.getRebirthBlocks().reduce((s, b) => s + (b.n || 0), 0);
  }

  // 是否满足闭关条件：引路资格 + 没有待收材料 + 本次有新增点数 + 够买到门槛节点
  canRebirth(worldId) {
    if (!this.gm) return false;
    if (this.isTalentWindow()) return false;       // 窗口内先买点，再开下一周目
    if (!this._hasGuide()) return false;           // 本周目没请回元婴喵不能闭店
    if (this.getRebirthBlocks().length > 0) return false; // 还有材料没收完
    const treeId = worldId === undefined ? this.currentWorld() : worldId;
    const key = this._poolKey(treeId);
    // 本周目没有新增产出也行：池里还有没花完的点数，闭店进窗口就能直接花掉
    if (this.getGain(worldId) <= 0 && this.getTalentPoints(key) <= 0) return false;
    return this.getTalentPoints(key) + this.getGain(key) >= this.getRebirthGate(treeId).required;
  }

  // 闭关不可用的原因(任何时候都返回一句可读文案)
  rebirthBlockReason(worldId) {
    if (!this.gm) return '未就绪';
    // 天赋窗口优先：此时猫咪已清空，提示要先买点而不是"缺元婴喵"
    if (this.isTalentWindow()) return '本次重开还没参悟，先花掉 1 个节点';
    if (!this._hasGuide()) return '需要元婴喵引路才能闭店';
    const blocked = this.getRebirthBlockTotal();
    if (blocked > 0) return '还有 ' + blocked + ' 处材料没收完，收完或取消后才能重开';
    const treeId = worldId === undefined ? this.currentWorld() : worldId;
    const key = this._poolKey(treeId);
    const short = this.rebirthShortage(worldId);
    if (short > 0) return '还差 ' + short + ' 点';
    if (this.getGain(worldId) <= 0 && this.getTalentPoints(key) <= 0) return '先攒一轮产出，再来闭店';
    return '暂未满足闭店条件';
  }

  // 当前阵营使用的周目货币名：魔法学院阵营 = 法力，其余 = 修为
  currencyName() { return this.currentWorld() === 'magic' ? '法力' : '修为'; }

  // 当前阵营的可用点数池：魔法 → magic，其余(主世界 / 仙界) → main(道行池)
  getDao() { return this.getTalentPoints(this.currentWorld()); }
  getTotalDao() { return this.state.totalDao; }

  // 显式取魔法池(不论阵营；供魔法学院 UI/测试使用)
  getMana() { return this.getTalentPoints('magic'); }
  getTotalMana() { return this.state.totalMana; }

  getRebirths() { return this.state.rebirths; }

  // 修为(当前可花余额) / 累计修为(只增不减：决定轮回倍率，花掉也不回退)
  getXiuwei() { return this.state.dao; }
  getTotalXiuwei() { return this.state.totalDao; }

  // 轮回倍率(Cookie Clicker prestige 口径)：每点给固定比例的永久产出加成，按累计已发放量线性叠加，花掉不回落。
  // 加法单池：仙界池与魔法池的累计量合并后只乘一层，避免两界互乘形成平方级雪球；两池计数本身仍分开存。
  // 点数本身不设上限；只有永久乘数封顶 REBIRTH_CONFIG.PRESTIGE_CAP（达到后不再增长）。
  // 两界点数合并成一层加法，不再各自相乘：相乘时仙界 × 魔法会变成平方级雪球，中后期追不上。
  // 系数从 0.01 压到 0.001，否则 100 点就 +100%；上限先 100 后 1000，×100 第 ~75 天就封顶。
  getPrestigeMult() {
    const rate = REBIRTH_CONFIG.XIUWEI_RATE || 0;
    const cap = REBIRTH_CONFIG.PRESTIGE_CAP || Infinity;
    const raw = 1 + rate * ((this.state.totalDao || 0) + (this.state.totalMana || 0));
    return Math.min(raw, cap);
  }

  // 分层明细(供界面/调试)：两池各自累计量与合并后的原始/截断倍率
  getPrestigeParts() {
    const rate = REBIRTH_CONFIG.XIUWEI_RATE || 0;
    const cap = REBIRTH_CONFIG.PRESTIGE_CAP || Infinity;
    const daoPoints = this.state.totalDao || 0;
    const magicPoints = this.state.totalMana || 0;
    const raw = 1 + rate * (daoPoints + magicPoints);
    return { daoPoints, magicPoints, raw, total: Math.min(raw, cap), capped: raw > cap };
  }

  // 修为值(仙界口径)：已投入天赋的道分支等级总和。
  // 未花掉的修为、转生前累计的修为都不计入。
  getDaoLevels() {
    let n = 0;
    Object.keys(this.state.levels).forEach((k) => { n += this.state.levels[k] || 0; });
    return n;
  }

  // 当前面板可见的天赋树：阵营有专属树(magic) → 只显示专属树；否则基础道树
  branches() { return this.visibleNodes(); }

  // ---- 转生世界(阵营)：开发后期实现，当前仅占位 ----
  // 详见 .trae/documents/转生世界前瞻计划.md
  worldList() { return REBIRTH_WORLDS.list; }

  worldDef(id) { return REBIRTH_WORLDS.list.find((w) => w.id === id) || null; }

  // 本周目所属阵营(null = 未选择)；阵营互斥的判定依据
  currentWorld() { return this.state.world || null; }

  // 阵营是否已解锁。占位阶段 status!=='ready' 恒为 false(不改变现有行为)
  //   · 仙界：首次闭店后(rebirths>=1)开放仙界入口
  //   · 魔法界：转生过(第二周目起) + 持有魔法猫咪 + 在喵星地下室对话解锁过
  worldUnlocked(id) {
    const w = this.worldDef(id);
    if (!w || w.status !== 'ready') return false;
    if (this.state.rebirths < (w.unlock.minRebirths || 0)) return false;
    if (w.unlock.requireType && (!this.gm || this.gm.getCatCount(w.unlock.requireType) <= 0)) return false;
    if (id === 'magic' && !this.isMagicWorldUnlocked()) return false;
    return true;
  }

  // 魔法世界解锁标记：第二周目在喵星乐园的秘密地下室和魔法喵对话后写入，永久保留
  isMagicWorldUnlocked() { return !!this.state.magicWorldUnlocked; }
  unlockMagicWorld() {
    if (this.state.magicWorldUnlocked) return false;
    this.state.magicWorldUnlocked = true;
    this.save();
    return true;
  }

  // 闭店去向是否可选(闭店确认弹窗三选条共用)：
  //   · 第一次闭店(还没重开过)：只能随元婴喵去喵仙界
  //   · 之后：庭院/喵仙界随便选，魔法界要已解锁(转生过 + 魔法猫咪 + 地下室对话)
  canSelectWorld(id) {
    if (this.gm && this.gm.godMode) return true;
    if (!this.unlocked()) return false; // 没有元婴喵，闭店入口本身就没开
    if ((this.state.rebirths || 0) === 0) return id === 'fairy';
    if (!id) return true;
    if (id === 'fairy') return true;
    if (id === 'magic') return this.worldUnlocked('magic');
    return false;
  }

  // 本周目是否可进行该阵营的事务(阵营互斥)：
  //   · 未选阵营时按各自解锁条件；已选阵营只放行本阵营
  //   · 魔法学院额外要求「本周目就是魔法阵营」(入口走魔法转生，不能空手推门)
  worldEnterable(id) {
    const w = this.worldDef(id);
    if (!w || w.status !== 'ready') return false;
    const cur = this.currentWorld();
    if (REBIRTH_WORLDS.EXCLUSIVE && cur && cur !== id) return false;
    if (id === 'magic') return cur === 'magic' || !!(this.gm && this.gm.godMode);
    return true;
  }

  // 转生时选定本周目阵营
  setWorld(id) {
    if (id && !this.worldDef(id)) return false;
    this.state.world = id || null;
    this.save();
    return true;
  }

  // 面板可见节点：当前阵营若有非空专属树(magic) → 只显示该树；
  // 否则(未选阵营 / 仙界占位) → 基础道树。
  visibleNodes() {
    const w = this.worldDef(this.currentWorld());
    if (w && w.tree && w.tree.length) return w.tree;
    return REBIRTH_CONFIG.branches;
  }

  // 全树查找：基础道树 + 各阵营专属树(仙界树仍为空，魔法学院树已接入)
  getNode(id) {
    const all = REBIRTH_WORLDS.list.reduce((acc, w) => acc.concat(w.tree || []), REBIRTH_CONFIG.branches);
    return all.find((b) => b.id === id) || null;
  }

  // 节点归属的阵营树(基础道树返回 null)
  _nodeWorld(id) {
    let owner = null;
    REBIRTH_WORLDS.list.forEach((w) => {
      if ((w.tree || []).some((b) => b.id === id)) owner = w.id;
    });
    return owner;
  }

  getLevel(id) { return this.state.levels[id] || 0; }

  isPlaceholder(id) { const b = this.getNode(id); return !!(b && b.placeholder); }

  isMaxed(id) {
    const b = this.getNode(id);
    return !!b && !b.placeholder && this.getLevel(id) >= this.nodeMaxLevel(b);
  }

  // 前置枝干：reqs 内全部节点都已参悟(≥1级)才算解锁
  prereqsMet(id) {
    const b = this.getNode(id);
    if (!b) return false;
    const reqs = b.reqs || [];
    return reqs.every((r) => this.getLevel(r) >= 1);
  }

  // 尚未满足的前置节点名(供提示)
  missingReqNames(id) {
    const b = this.getNode(id);
    if (!b) return [];
    return (b.reqs || []).filter((r) => this.getLevel(r) < 1)
      .map((r) => { const n = this.getNode(r); return n ? n.name : r; });
  }

  // 节点状态(供 UI 上色)：placeholder / locked(前置未满足) / maxed / ready
  nodeState(id) {
    const b = this.getNode(id);
    if (!b) return 'locked';
    if (b.placeholder) return 'placeholder';
    if (this.getLevel(id) >= this.nodeMaxLevel(b)) return 'maxed';
    if (!this.prereqsMet(id)) return 'locked';
    return 'ready';
  }

  // 下一级所需修为(占位/满级返回 Infinity)
  getCost(id) {
    const b = this.getNode(id);
    if (!b || b.placeholder) return Infinity;
    const lv = this.getLevel(id);
    if (lv >= this.nodeMaxLevel(b)) return Infinity;
    return this._nodeCostAt(b, lv);
  }

  // 周目内只读是硬规矩：面板可以预览前置和价格，但不能点。
  // 否则玩家把 1 点根买掉，下一次门槛立刻从 1 抬到 9，自己把自己卡死。
  canUpgrade(id) {
    const b = this.getNode(id);
    if (!b || b.placeholder || !this.unlocked()) return false;
    if (!this.isTalentWindow()) return false;      // 周目内只读，重开后才可参悟
    if (!this.prereqsMet(id)) return false;
    if (this.getLevel(id) >= this.nodeMaxLevel(b)) return false;
    return this.getDao() >= this.getCost(id);
  }

  // 花对应池子的点数点亮一级(魔法树 → 魔法池；其余 → 当前周目所属池)
  // 周目内只读；只有在天赋窗口里(闭关之后、开始下一周目前)才允许参悟
  // 魔法树只能在魔法周目点：它吃的是 magic 池，跑到仙界/主世界点等于偷另一池的经验。
  upgrade(id) {
    const b = this.getNode(id);
    if (!b) return { ok: false, reason: '道法节点不存在' };
    if (b.placeholder) return { ok: false, reason: '该道法尚未开放（敬请期待）' };
    if (!this.unlocked()) return { ok: false, reason: '元婴喵现世后才能参悟道法' };
    // 阵营专属树只能在所属阵营参悟(防止在仙界/主世界花修为点魔法树)
    if (this._nodeWorld(id) === 'magic' && this.currentWorld() !== 'magic') {
      return { ok: false, reason: '魔法学院天赋只能在魔法周目参悟' };
    }
    if (!this.isTalentWindow()) return { ok: false, reason: '重开后才能点' };
    if (!this.prereqsMet(id)) {
      return { ok: false, reason: '需先参悟前置：' + this.missingReqNames(id).join('、') };
    }
    const lv = this.getLevel(id);
    if (lv >= this.nodeMaxLevel(b)) return { ok: false, reason: '已达最高等级' };
    const cost = this.getCost(id);
    const key = this._nodeWorld(id) === 'magic' ? 'magic' : this._currentPoolKey();
    if (this.getTalentPoints(key) < cost) return { ok: false, reason: this.currencyName() + '不足' };
    this._spendPoints(key, cost);
    this.state.levels[id] = lv + 1;
    this.markTalentWindowBought(); // 真实购买事件 → 解锁「开始下一周目」
    if (this.gm) this.gm.events.emit('rebirthUpgraded', id, lv + 1);
    this.save();
    return { ok: true, id, level: lv + 1, branch: b };
  }

  // 扣点：先花老档/调试余额(dao/mana)，不够再从该池的「已发放」里冲抵
  _spendPoints(key, cost) {
    let rest = cost;
    if (key === 'main' || key === 'magic') {
      const field = key === 'magic' ? 'mana' : 'dao';
      const bal = this.state[field] || 0;
      const use = Math.min(bal, rest);
      this.state[field] = bal - use;
      rest -= use;
    }
    if (rest > 0) this.state.spent[key] = (this.state.spent[key] || 0) + rest;
  }

  // 某类 bonus 的天赋总加成(基础道树 + 各阵营专属树，与外观/研发同口径)
  getBonus(type) {
    let total = 0;
    const trees = REBIRTH_WORLDS.list.reduce(
      (acc, w) => acc.concat(w.tree || []), REBIRTH_CONFIG.branches.slice());
    trees.forEach((b) => {
      if (b.placeholder) return;
      const lv = this.getLevel(b.id);
      if (b.bonus === type) total += b.perLevel * lv;
      if (b.bonus2 === type) total += b.perLevel2 * lv;
    });
    return total;
  }

  // 当前生效描述(供 UI)：把 {v}/{v2} 替换为"每级加成 × 当前等级"
  effectText(b) {
    if (b.placeholder) return b.desc;
    const lv = this.getLevel(b.id);
    return b.desc
      .replace('{v}', String(b.perLevel * lv))
      .replace('{v2}', String(b.perLevel2 * lv));
  }

  // 下一级描述
  nextText(b) {
    if (b.placeholder) return b.desc;
    const lv = this.getLevel(b.id) + 1;
    return b.desc
      .replace('{v}', String(b.perLevel * lv))
      .replace('{v2}', String(b.perLevel2 * lv));
  }

  // 时间成本刻度(日/周/月/季/半年)：timeTiers 按等级取档，timeTier 固定档。
  // lv 不传时取节点当前等级(即"再买一级"对应的刻度)。
  timeTierOf(b, lv) {
    if (!b) return null;
    const T = REBIRTH_CONFIG.TIME_TIERS || {};
    const level = lv === undefined ? this.getLevel(b.id) : lv;
    if (b.timeTiers && b.timeTiers.length) {
      const i = Math.max(0, Math.min(b.timeTiers.length - 1, level));
      return T[b.timeTiers[i]] || null;
    }
    if (b.timeTier) return T[b.timeTier] || null;
    return null;
  }

  // 时间成本文案(供 UI)：如「约 1 周」；无时间刻度的节点返回 ''
  timeText(b, lv) {
    const t = this.timeTierOf(b, lv);
    return t ? t.text : '';
  }

  // 执行转生：发放天赋点 + 进入天赋窗口 + 重置本轮回(由 GameManager 落地)
  // worldId(可选)：本次转生选定的阵营；不传则沿用本周目阵营(null = 主世界)
  doRebirth(worldId) {
    if (!this.gm) return { ok: false, reason: '未就绪' };
    // 第一次闭店固定随元婴喵去喵仙界(第一周目必解锁仙界)；
    // 第一周目传了别的去向(魔法界等)直接拒绝，不偷偷改道
    const firstRun = (this.state.rebirths || 0) === 0;
    if (firstRun && worldId && worldId !== 'fairy') {
      return { ok: false, reason: '第一次闭店要随元婴喵去喵仙界' };
    }
    if (firstRun) worldId = 'fairy';
    // 魔法界硬前置：转生过 + 持有魔法猫咪 + 在喵星乐园地下室对话解锁过
    if (worldId === 'magic' && !this.worldUnlocked('magic')) {
      const w = this.worldDef('magic');
      const needCat = w && w.unlock.requireType &&
        (!this.gm.getCatCount || this.gm.getCatCount(w.unlock.requireType) <= 0);
      if (needCat) return { ok: false, reason: '需要一只魔法猫咪引路，才能去魔法世界' };
      if ((this.state.rebirths || 0) < 1) return { ok: false, reason: '再闭店重开一次，才能去魔法世界' };
      return { ok: false, reason: '先去喵星乐园的秘密地下室，和魔法喵聊聊' };
    }
    if (!this.canRebirth(worldId)) {
      return { ok: false, reason: this.rebirthBlockReason(worldId) || '无法闭店' };
    }
    // 先定阵营，再按该阵营池发放本次点数
    if (worldId !== undefined) {
      this.state.world = this.worldDef(worldId) ? worldId : null;
    } else if (!this.worldDef(this.state.world)) {
      this.state.world = null;
    }
    const key = this._poolKey(this.state.world);
    const gain = this.getGain(key);
    if (gain > 0) {
      this.state.awarded[key] = (this.state.awarded[key] || 0) + gain;
      if (key === 'magic') this.state.totalMana += gain;
      else this.state.totalDao += gain;
    }
    this.state.rebirths += 1;
    this.state.runEarned = 0;
    // 天赋等级(levels)保留 → 跨周目继承；阵营按本次选择写入。
    this.openTalentWindow(key); // 天赋窗口：必须买掉 ≥1 节点才能开下一周目
    this.gm.doRebirthReset();   // 家里关门装修：猫咪/猫草/矿产/花园/探索/研发重置
    return { ok: true, gain, points: this.getTalentPoints(key), gate: this.getRebirthGate(key) };
  }

  _earned() { return this.gm ? (this.gm.runEarned || 0) : this.state.runEarned; }

  // 把存档里的本轮回累计产出一并回填到 GameManager
  _syncToGm() { if (this.gm) this.gm.runEarned = this.state.runEarned || 0; }

  // ============ 存档 ============
  save() {
    this.state.runEarned = this._earned();
    try {
      if (storage.available) {
        storage.setItem(REBIRTH_CONFIG.SAVE_KEY, JSON.stringify(this.getSaveState()));
      }
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(REBIRTH_CONFIG.SAVE_KEY);
      if (!raw) return;
      this.setLoadedState(JSON.parse(raw));
    } catch (e) { /* 损坏存档保持默认 */ }
  }

  getSaveState() {
    this.state.runEarned = this._earned();
    return {
      dao: this.state.dao,
      totalDao: this.state.totalDao,
      mana: this.state.mana,
      totalMana: this.state.totalMana,
      rebirths: this.state.rebirths,
      runEarned: this.state.runEarned,
      totalCatgrass: this.state.totalCatgrass || 0,
      awarded: { ...(this.state.awarded || {}) },
      spent: { ...(this.state.spent || {}) },
      talentWindow: this.state.talentWindow
        ? { active: true, bought: !!this.state.talentWindow.bought, world: this.state.talentWindow.world }
        : null,
      levels: { ...this.state.levels },
      world: this.state.world || null,
      magicWorldUnlocked: !!this.state.magicWorldUnlocked,
    };
  }

  setLoadedState(s) {
    if (!s || typeof s !== 'object') return;
    const num = (v, def) => (isFinite(v) && v >= 0 ? Math.floor(v) : def);
    this.state.dao = num(parseInt(s.dao, 10), 0);
    this.state.totalDao = num(parseInt(s.totalDao, 10), 0);
    this.state.mana = num(parseInt(s.mana, 10), 0);
    this.state.totalMana = num(parseInt(s.totalMana, 10), 0);
    this.state.rebirths = num(parseInt(s.rebirths, 10), 0);
    this.state.runEarned = num(parseFloat(s.runEarned), 0);
    // 新增持久字段：老档缺字段一律默认 0 / null，不报错
    this.state.totalCatgrass = num(parseFloat(s.totalCatgrass), 0);
    const pool = (obj, k) => {
      const v = obj && typeof obj === 'object' ? parseInt(obj[k], 10) : 0;
      return isFinite(v) && v >= 0 ? v : 0;
    };
    // 老档兼容：旧版「仙界池」是独立字段，现在并入道行池(主世界 + 仙界共用)。
    // 已发放取两者较大值(同一累计猫草公式，不重复发点)；已花两边都是真花掉的点，直接相加。
    const oldAwardedMain = pool(s.awarded, 'main');
    const oldAwardedFairy = pool(s.awarded, 'fairy');
    const oldSpentMain = pool(s.spent, 'main');
    const oldSpentFairy = pool(s.spent, 'fairy');
    this.state.awarded = {
      main: Math.max(oldAwardedMain, oldAwardedFairy),
      magic: pool(s.awarded, 'magic'),
    };
    this.state.spent = {
      main: oldSpentMain + oldSpentFairy,
      magic: pool(s.spent, 'magic'),
    };
    const tw = s.talentWindow;
    this.state.talentWindow = (tw && tw.active)
      ? { active: true, bought: !!tw.bought, world: this._poolKey(tw.world) }
      : null;
    const levels = Object.create(null);
    // 已知节点 = 基础道树 + 所有阵营专属树(魔法学院树)，避免把魔法天赋当未知 id 折返
    const allBranches = REBIRTH_WORLDS.list.reduce(
      (acc, w) => acc.concat(w.tree || []), REBIRTH_CONFIG.branches.slice());
    const newIds = Object.create(null);
    allBranches.forEach((b) => { newIds[b.id] = true; });
    // 旧「道法树」节点 id 与新版完全不相交：旧等级按每级 3 修为折返，避免玩家投入白丢。
    let legacyRefund = 0;
    if (s.levels && typeof s.levels === 'object') {
      Object.keys(s.levels).forEach((k) => {
        if (newIds[k]) return;
        legacyRefund += Math.max(0, parseInt(s.levels[k], 10) || 0) * 3;
      });
      allBranches.forEach((b) => {
        if (b.placeholder) return;
        const v = parseInt(s.levels[b.id], 10);
        if (isFinite(v) && v > 0) levels[b.id] = Math.min(v, this.nodeMaxLevel(b));
      });
    }
    this.state.dao += legacyRefund;
    this.state.totalDao += legacyRefund;
    this.state.levels = levels;
    // 阵营：仅接受已知 id(兼容旧存档无该字段)
    this.state.world = this.worldDef(s.world) ? s.world : null;
    // 魔法世界解锁标记(老档无该字段默认 false，第二周目再去地下室对话解锁)
    this.state.magicWorldUnlocked = !!s.magicWorldUnlocked;
    this._syncToGm();
  }

  // 彻底重置(仅供 gm.reset 使用)：修为/重生次数/道分支/本轮回产出全部清空
  fullReset() {
    this.state = {
      dao: 0, totalDao: 0, mana: 0, totalMana: 0, rebirths: 0, runEarned: 0,
      totalCatgrass: 0,
      awarded: { main: 0, magic: 0 },
      spent: { main: 0, magic: 0 },
      levels: Object.create(null), world: null, talentWindow: null, magicWorldUnlocked: false,
    };
    if (this.gm) this.gm.runEarned = 0;
    try {
      if (storage.available) storage.removeItem(REBIRTH_CONFIG.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { RebirthSystem };
