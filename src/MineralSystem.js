// ============================================================
// 矿产系统 (MineralSystem.js) —— 暹罗卫星「三消挖矿」玩法（矿洞重做）
// ------------------------------------------------------------
// 玩法：8列×6行棋盘，每格为 5 种元素之一（本层矿/本层宝石/下层矿/下层宝石/土）。
//   · 传统三消：交换正交相邻两格，交换后任一格形成横/纵 ≥3 连才成立，否则换回；
//     成立后消除 → 重力下落补位 → 连锁，直到盘面稳定。
//   · 盘面始终保持「无现成 ≥3 连 + 至少存在一步有效交换」，不满足时自动重排(防死局)。
//   · 形态倍率(H3/V3/L4/L5/CROSS) × 行深加成(越深越值钱) × 连锁加成 × 暹罗倍率 × 镐力。
//   · 稀有化权重 + 时间权重（停留越久土越少、下层越多）→ 见 config.js 的 MINE_MATCH_TUNING。
//   · 暹罗矿工(雇佣制)：每分钟动作 1 次，自动找一步有效交换并表演消除；
//     有 MINER_FAIL_RATE 概率"失手"（动画照演、不结算）。
// 货币口径(v2 固定材料版)：不再有通用"矿物值"。
//   · 原矿 _stock[type]  —— 16 种，消除/挂机产出；用于提炼、雇佣、镐、下钻、兑换、交易。
//   · 精炼矿材 _refined[type] —— 16 种，离心提炼机产出；外观合成唯一认可的矿物材料。
// 离心提炼机在奶牛博士研究所一次性解锁，按批次计时(离线照走)，取消 100% 返料。
// 调参：见 config.js 的 MINE_LAYERS[].match / MINE_MATCH_TUNING / MINER_HIRE / PICK_TIERS / REFINE_CONFIG。
// 暹罗猫影响：getSiamMultiplier() = 1 + 0.05×宇航猫数量，作用于每次消除结算。
// ============================================================
const {
  MINERALS, MINE_LAYERS, MINER_HIRE, MINERAL_CONFIG, PICK_TIERS, MINER_TUNING, MINE_MATCH_TUNING,
  REFINE_CONFIG, REFINED_MATERIALS, REFINED_BY_KEY, GARDEN_CONFIG,
} = require('./config');

// 棋盘临时"空洞"标记（仅在结算/重力过程中出现，不持久化）；土固定为 layer.match.dirtOut=-1
const EMPTY = -2;

let _instance = null;

class MineralSystem {
  constructor(gameManager) {
    if (_instance) return _instance;
    _instance = this;

    this.gm = gameManager; // GameManager 引用，用于兑换时加猫草、查询暹罗猫数量

    this._resetState();
    // 初始生成层0棋盘
    this.generateBoard(0);
  }

  // 重置所有运行时状态(不含存档)
  _resetState() {
    this.currentLayer = 0;
    this.maxLayerUnlocked = 0;
    this._layers = [];        // 每项 { cells: [元素ID...] }，长度 = cols×rows
    this.timeSpent = MINE_LAYERS.map(() => 0); // 每层累计停留秒数(存档持久化)
    this._exchangeCooldown = 0;
    this.pickTierLevel = 1;   // 镐力档位(1-based，对应 PICK_TIERS[level-1])
    this._tapCooldown = 0;    // 主动点击挖矿的冷却剩余秒数
    this.hiredMiners = 0;     // 已雇佣的暹罗矿工数量(每名每分钟动作1次)
    this._tapsThisMinute = 0; // 本分钟内玩家手动点击次数(受 MAX_TAPS_PER_MIN 限制)
    this._minuteAccum = 0;    // 分钟计时器(满 60 秒重置 _tapsThisMinute)
    this._digTimer = 0;       // 矿工挖矿倒计时(秒)：归零时判定一次动作，随即回满周期
    this._totalProduced = {}; // type -> 累计产出(统计用，只增不减)
    MINERALS.forEach((m) => { this._totalProduced[m.type] = 0; });
    // 原矿库存(16 种 type 各自计数)：产出时累加，提炼/雇佣/镐/下钻/兑换按层扣减。
    this._stock = {};
    MINERALS.forEach((m) => { this._stock[m.type] = 0; });
    // 精炼矿材库存(16 种，按 type 计数)：离心提炼机产出，外观合成消耗。
    this._refined = {};
    MINERALS.forEach((m) => { this._refined[m.type] = 0; });
    // 离心提炼机：unlocked 一次性解锁；job 为当前批次({ oreKey,type,layer,portions,... })
    this.refinery = { unlocked: false, job: null };
    this._meta = [];          // 每层元素映射缓存(按需构建)
    this._pendingSteps = [];  // 交换消除的动画步骤(随 swapCells 返回)
    this._minerSteps = [];    // 矿工自动动作的动画步骤(供场景 drainSteps 消费)
    this._lastMinerResult = null;
    // --- 离开挖矿界面后的挂机结算 ---
    this._mineOpen = false;     // 挖矿面板是否打开(关闭时不逐次模拟矿工，改为下次进入一次性结算)
    this._idleAnchorMs = 0;     // 上次"离开挖矿界面"的时间戳(ms)，挂机结算的锚点(存档持久化)
    this._lastIdleResult = null; // 最近一次挂机结算结果(供 UI 提示)
  }

  static get Instance() { return _instance; }
  static reset() { _instance = null; }

  // ============ 矿工数量(雇佣制) ============

  getMinerCount() { return this.hiredMiners; }
  getMaxMiners() { return MINER_HIRE.MAX_MINERS; }

  _activeMiners() { return Math.min(this.hiredMiners, MINER_HIRE.MAX_MINERS); }

  // 下一名矿工的雇佣花费(原矿数量)：随已雇数量指数增长
  getHireCost() {
    return Math.round(MINER_HIRE.BASE_COST * Math.pow(MINER_HIRE.COST_GROWTH, this.hiredMiners));
  }

  // ============ 原矿计价(雇佣/镐/下钻/交易共用) ============
  // rawAmount 按 60% 金属 / 40% 宝石 拆到指定层的两种原矿上。
  getLayerCost(layerIdx, rawAmount) {
    const idx = Math.min(Math.max(0, parseInt(layerIdx, 10) || 0), MINE_LAYERS.length - 1);
    const L = MINE_LAYERS[idx];
    const split = MINERAL_CONFIG.DESCEND_SPLIT || { metal: 0.6, gem: 0.4 };
    const raw = Math.max(0, rawAmount || 0);
    return {
      layer: idx,
      gemType: L.match.ownGem,
      metalType: L.match.ownMetal,
      gemNeed: raw > 0 ? Math.max(1, Math.round(raw * split.gem)) : 0,
      metalNeed: raw > 0 ? Math.max(1, Math.round(raw * split.metal)) : 0,
    };
  }

  canPayLayer(layerIdx, rawAmount) {
    const c = this.getLayerCost(layerIdx, rawAmount);
    return this.getStock(c.gemType) >= c.gemNeed && this.getStock(c.metalType) >= c.metalNeed;
  }

  payLayer(layerIdx, rawAmount) {
    if (!this.canPayLayer(layerIdx, rawAmount)) return false;
    const c = this.getLayerCost(layerIdx, rawAmount);
    this._stock[c.gemType] = (this._stock[c.gemType] || 0) - c.gemNeed;
    this._stock[c.metalType] = (this._stock[c.metalType] || 0) - c.metalNeed;
    return true;
  }

  // 外部奖励(探索/乐园)按当前层 60% 金属 / 40% 宝石 发原矿
  grantLayerOre(amount, layerIdx) {
    const n = Math.max(0, Math.floor(amount || 0));
    if (n <= 0) return;
    const c = this.getLayerCost(layerIdx === undefined ? this.currentLayer : layerIdx, n);
    this._stock[c.metalType] = Math.min(
      (this._stock[c.metalType] || 0) + c.metalNeed, MINERAL_CONFIG.MAX_STOCK
    );
    this._stock[c.gemType] = Math.min(
      (this._stock[c.gemType] || 0) + c.gemNeed, MINERAL_CONFIG.MAX_STOCK
    );
  }

  canHire() {
    return this.hiredMiners < MINER_HIRE.MAX_MINERS
      && this.canPayLayer(this.currentLayer, this.getHireCost());
  }

  hireMiner() {
    if (!this.canHire()) return false;
    this.payLayer(this.currentLayer, this.getHireCost());
    this.hiredMiners += 1;
    // 新矿工只增加产能，不立即挖一次(连点雇佣不会连着消)；
    // 只把倒计时收敛到新的周期内，等计时器归零时统一判定。
    const cycle = this.getDigCycle();
    if (this._digTimer <= 0) this._digTimer = cycle;
    else this._digTimer = Math.min(this._digTimer, cycle);
    if (this.gm && typeof this.gm.save === 'function') this.gm.save();
    return true;
  }

  // 矿工立即到位(看广告/花铃铛币)：不消耗矿材，直接 +1 名矿工，上限受 MAX_MINERS 限制
  instantHire() {
    if (this.hiredMiners >= MINER_HIRE.MAX_MINERS) return false;
    this.hiredMiners += 1;
    const cycle = this.getDigCycle();
    if (this._digTimer <= 0) this._digTimer = cycle;
    else this._digTimer = Math.min(this._digTimer, cycle);
    if (this.gm && typeof this.gm.save === 'function') this.gm.save();
    return true;
  }

  // 挖矿次数追加：让现有矿工立刻多动作一次；没有矿工或棋盘无解时返回 false(不吞次数)
  extraDig() {
    if (this.getMinerCount() <= 0) return false;
    const r = this.minerAction();
    if (!r) return false;
    if (this.gm && typeof this.gm.save === 'function') this.gm.save();
    return true;
  }

  // ============ 元素映射（每层 5 种元素 → 矿物 type / 产量 / 权重）============

  // 构建(并缓存)某层的元素映射表
  _layerMeta(idx) {
    if (this._meta[idx]) return this._meta[idx];
    const layer = MINE_LAYERS[idx];
    if (!layer) return null;
    const m = layer.match;
    // 元素 ID → 矿物 type 与产量倍率
    const typeById = {};
    const multById = {};
    const out = (id, type, mult) => { typeById[id] = type; multById[id] = mult; };
    out(m.ownGemOut, m.ownGem, 1);
    out(m.ownMetalOut, m.ownMetal, 1);
    if (m.deepFallback) {
      // 最深层：下层槽位取 MINERALS[14]/[15] 的倍率变体（星核神石/星核秘矿）
      out(m.deepGemOut, 14, MINE_MATCH_TUNING.DEEP_FALLBACK.GEM_MULT);
      out(m.deepMetalOut, 15, MINE_MATCH_TUNING.DEEP_FALLBACK.METAL_MULT);
    } else {
      out(m.deepGemOut, m.deepGem, 1);
      out(m.deepMetalOut, m.deepMetal, 1);
    }
    out(m.dirtOut, -1, 1); // 土：无矿种，产量 0

    const meta = { layer, match: m, typeById, multById };
    this._meta[idx] = meta;
    return meta;
  }

  // 元素 ID → 矿物 type(-1=土)
  _elemType(idx, id) {
    const meta = this._layerMeta(idx);
    if (!meta) return -1;
    return meta.typeById[id] != null ? meta.typeById[id] : -1;
  }

  // 元素单格基础产出(含最深层倍率变体)。
  // 土没有矿种 → 固定 0 产出：清掉泥土只用于开路/过场，不产生任何矿物奖励。
  _elemBase(idx, id) {
    const type = this._elemType(idx, id);
    if (type < 0) return 0;
    const mineral = MINERALS.find((x) => x.type === type);
    if (!mineral) return 0;
    const meta = this._layerMeta(idx);
    return mineral.baseOutput * (meta.multById[id] || 1);
  }

  // 元素显示信息(UI 用)：{ type, mineral, name, icon, img, mult, dirt }
  getElementInfo(idx, id) {
    const type = this._elemType(idx, id);
    if (type < 0) {
      return { type: -1, mineral: null, name: '黏土', icon: '🟫', img: 'mine/dirt', mult: 1, dirt: true };
    }
    const mineral = MINERALS.find((x) => x.type === type);
    const meta = this._layerMeta(idx);
    const mult = (meta.multById[id] || 1);
    return {
      type, mineral, name: mineral ? mineral.name : '', icon: mineral ? mineral.icon : '',
      img: mineral ? mineral.img : '', mult, dirt: false,
      deepVariant: mult > 1,
    };
  }

  // 归一化停留时间 tNorm = min(timeSpent[L]/T_FULL, 1)
  getTimeNorm(idx) {
    const tw = MINE_MATCH_TUNING.TIME_WEIGHT;
    const t = this.timeSpent[idx] || 0;
    return Math.min(t / tw.T_FULL, 1);
  }

  // 当前权重表(元素 ID → 权重)：基础稀有化权重 × 时间权重插值
  getWeights(idx) {
    const meta = this._layerMeta(idx);
    if (!meta) return {};
    const W = MINE_MATCH_TUNING.WEIGHTS;
    const tw = MINE_MATCH_TUNING.TIME_WEIGHT;
    const t = this.getTimeNorm(idx);
    const m = meta.match;
    const w = {};
    w[m.ownMetalOut] = W.ownMetal;                                   // 本层矿：不变
    w[m.ownGemOut] = W.ownGem;                                       // 本层宝石：不变
    w[m.deepMetalOut] = W.deepMetal * (1 + tw.DEEP_GROW * t);        // 下层矿：随时间渐增
    w[m.deepGemOut] = W.deepGem * (1 + tw.DEEP_GROW * t);            // 下层宝石：随时间渐增
    w[m.dirtOut] = W.dirt * (1 - tw.DIRT_DECAY * t);                 // 土：随时间渐减
    return w;
  }

  // 按权重随机取一个元素 ID
  _pickWeighted(weights) {
    let total = 0;
    const ids = Object.keys(weights);
    ids.forEach((k) => { total += weights[k]; });
    let r = Math.random() * total;
    for (let i = 0; i < ids.length; i++) {
      r -= weights[ids[i]];
      if (r <= 0) return parseInt(ids[i], 10);
    }
    return parseInt(ids[ids.length - 1], 10);
  }

  // ============ 棋盘生成 + 防死局 ============

  get cols() { return MINE_MATCH_TUNING.GRID.cols; }
  get rows() { return MINE_MATCH_TUNING.GRID.rows; }
  get boardSize() { return this.cols * this.rows; }

  // 按权重取一个"不会立刻连成 3 个"的元素(从左到右、从上到下填充时使用)
  // 纯随机会因为"金属/土权重高"而经常出现三连，验收制重试率极低；逐格避让可稳定产出稳定盘。
  _pickNoRun(weights, cells, r, c) {
    const { cols } = this;
    const ids = Object.keys(weights).map((k) => parseInt(k, 10));
    const ok = ids.filter((id) => {
      if (c >= 2 && cells[r * cols + c - 1] === id && cells[r * cols + c - 2] === id) return false;
      if (r >= 2 && cells[(r - 1) * cols + c] === id && cells[(r - 2) * cols + c] === id) return false;
      return true;
    });
    if (!ok.length) return this._pickWeighted(weights);
    const w = {};
    ok.forEach((id) => { w[id] = weights[id]; });
    return this._pickWeighted(w);
  }

  // 生成指定层棋盘：按权重填满 → 必须是「稳定盘(无现成 ≥3 连) + 至少一步有效交换」
  generateBoard(idx) {
    const layer = MINE_LAYERS[idx];
    if (!layer) return;
    const n = this.boardSize;
    const weights = this.getWeights(idx);
    const tries = Math.max(MINE_MATCH_TUNING.GENERATE.MAX_RETRY, 12);
    let cells = null;
    for (let t = 0; t < tries; t++) {
      const cc = new Array(n);
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) cc[r * this.cols + c] = this._pickNoRun(weights, cc, r, c);
      }
      if (this._hasAnyGroup(cc)) continue;
      if (!this._hasValidMove(cc, idx)) continue;
      cells = cc;
      break;
    }
    if (!cells) cells = this._fallbackBoard(idx);
    this._layers[idx] = { cells };
  }

  // 兜底模板棋盘：确定性的「稳定 + 可解」盘面(无现成 ≥3 连；交换 (0,2)↔(0,3) 即得横向 3 连)
  _fallbackBoard(idx) {
    const weights = this.getWeights(idx);
    const dirt = MINE_LAYERS[idx].match.dirtOut;
    const ids = Object.keys(weights).map((k) => parseInt(k, 10)).filter((id) => id !== dirt);
    while (ids.length < 4) ids.push(ids[0]);
    const [A, B, C, D] = ids;
    const pat = [
      [A, A, B, A, A, B, A, A],
      [C, D, C, D, C, D, C, D],
      [A, A, B, A, A, B, A, A],
      [C, D, C, D, C, D, C, D],
      [A, A, B, A, A, B, A, A],
      [C, D, C, D, C, D, C, D],
    ];
    const out = [];
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) out.push(pat[r][c]);
    }
    return out;
  }

  // 棋盘是否存在任一 ≥3 连组(含纯土组)
  _hasAnyGroup(cells) {
    return this._scanGroups(cells).length > 0;
  }

  // 传统三消的"有效交换"：交换任一正交相邻两格后，任一格形成 ≥3 连
  // fn 返回 true 时提前结束；返回是否被中断
  _forEachSwap(cells, fn) {
    const { cols, rows } = this;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (c + 1 < cols && this._swapFormsGroup(cells, r, c, r, c + 1)) {
          if (fn({ a: { r, c }, b: { r, c: c + 1 } }) === true) return true;
        }
        if (r + 1 < rows && this._swapFormsGroup(cells, r, c, r + 1, c)) {
          if (fn({ a: { r, c }, b: { r: r + 1, c } }) === true) return true;
        }
      }
    }
    return false;
  }

  // 试交换两格，判断交换后两格中是否出现 ≥3 连；判定后立即换回(不改棋盘)
  _swapFormsGroup(cells, r1, c1, r2, c2) {
    const { cols } = this;
    const k1 = r1 * cols + c1, k2 = r2 * cols + c2;
    const a = cells[k1], b = cells[k2];
    if (a === EMPTY || b === EMPTY || a === b) return false;
    cells[k1] = b; cells[k2] = a;
    const ok = this._groupAt(cells, r1, c1) || this._groupAt(cells, r2, c2);
    cells[k1] = a; cells[k2] = b;
    return ok;
  }

  // 盘面是否至少存在一步有效交换(传统三消的"可解")
  _hasValidMove(cells, idx) {
    const c = cells || this.getLayerCells(idx == null ? this.currentLayer : idx);
    return this._forEachSwap(c, () => true);
  }

  // 全部有效交换(矿工自动挖矿 / 提示 / 测试用)
  getValidMoves(idx) {
    const cells = this.getLayerCells(idx == null ? this.currentLayer : idx);
    const list = [];
    this._forEachSwap(cells, (m) => { list.push(m); });
    return list;
  }

  // 扫描全盘所有 ≥3 连组(横向 + 纵向)，返回 group 列表
  // group = { id, cells: [{r,c}], shape: 'H3'|'V3'|'L4'|'L5' }
  _scanGroups(cells) {
    const groups = [];
    const { cols, rows } = this;
    // 横向
    for (let r = 0; r < rows; r++) {
      let c = 0;
      while (c < cols) {
        const id = cells[r * cols + c];
        let e = c + 1;
        while (e < cols && cells[r * cols + e] === id) e++;
        const len = e - c;
        if (id !== EMPTY && len >= 3) {
          const gc = [];
          for (let k = c; k < e; k++) gc.push({ r, c: k });
          groups.push({ id, cells: gc, shape: len >= 5 ? 'L5' : (len === 4 ? 'L4' : 'H3') });
        }
        c = e;
      }
    }
    // 纵向
    for (let c = 0; c < cols; c++) {
      let r = 0;
      while (r < rows) {
        const id = cells[r * cols + c];
        let e = r + 1;
        while (e < rows && cells[e * cols + c] === id) e++;
        const len = e - r;
        if (id !== EMPTY && len >= 3) {
          const gc = [];
          for (let k = r; k < e; k++) gc.push({ r: k, c });
          groups.push({ id, cells: gc, shape: len >= 5 ? 'L5' : (len === 4 ? 'L4' : 'V3') });
        }
        r = e;
      }
    }
    return groups;
  }

  // 把互相重叠(交叉/共格)的同 ID 组并成一组，避免同一格被重复结算
  _mergeGroups(groups) {
    const out = (groups || []).map((g) => ({ id: g.id, shape: g.shape, cells: g.cells.slice() }));
    let merged = false;
    do {
      merged = false;
      for (let i = 0; i < out.length && !merged; i++) {
        for (let j = i + 1; j < out.length; j++) {
          if (out[i].id !== out[j].id) continue;
          const seen = {};
          out[i].cells.forEach((p) => { seen[p.r + ',' + p.c] = true; });
          if (!out[j].cells.some((p) => seen[p.r + ',' + p.c])) continue;
          out[j].cells.forEach((p) => {
            const k = p.r + ',' + p.c;
            if (!seen[k]) { seen[k] = true; out[i].cells.push({ r: p.r, c: p.c }); }
          });
          out[i].shape = 'CROSS';
          out.splice(j, 1);
          merged = true;
          break;
        }
      }
    } while (merged);
    return out;
  }

  // ============ 产出结算 ============

  // 结算单个组：返回本次原始 gain(未乘暹罗)，并按矿物 type 累计统计 / 累加矿种库存
  // gain = Σ(单格基础产出) × 连消递增倍率 × 行深加成(取组内最深格) × 连锁倍率 × 镐力/研发倍率
  settleGroup(group, chainIndex) {
    const layer = MINE_LAYERS[this.currentLayer];
    if (!layer || !group) return 0;
    const T = MINE_MATCH_TUNING;
    const comboMult = this._comboMult(group.cells.length);
    const base = this._elemBase(this.currentLayer, group.id);
    let deepestRow = 0;
    let raw = 0;
    group.cells.forEach((cell) => {
      if (cell.r > deepestRow) deepestRow = cell.r;
      raw += base;
    });
    const rowBonus = 1 + T.ROW_DEPTH.STEP * deepestRow;
    const chainMult = 1 + T.CASCADE.MULT * chainIndex;
    const type = this._elemType(this.currentLayer, group.id);
    // 镐力 × 挖矿效率研发加成；深矿(稀有矿 type>=2)额外受"稀有矿掉落"研发加成
    const cellMult = comboMult * rowBonus * chainMult * this._cellGainMult(type);
    const gain = raw * cellMult;
    if (type >= 0) {
      // 累计统计：按矿物 type 记原始产出(只增不减，供成就/统计)
      this._totalProduced[type] = (this._totalProduced[type] || 0) + raw;
      // 原矿库存：按同一口径(含倍率与暹罗倍率)累加 → 下钻/提炼可对账
      this._stock[type] = Math.min(
        (this._stock[type] || 0) + gain * this.getSiamMultiplier(),
        MINERAL_CONFIG.MAX_STOCK
      );
    }
    return gain;
  }

  // 读取某矿种当前库存(向下取整，供 UI/下钻判定)
  getStock(type) { return Math.floor(this._stock[type] || 0); }

  // 消耗某矿种库存(合成外观时扣宝石)；不足返回 false
  consumeStock(type, n) {
    n = Math.floor(n || 0);
    if (n <= 0) return true;
    if (this.getStock(type) < n) return false;
    this._stock[type] = (this._stock[type] || 0) - n;
    return true;
  }

  // 直接入库原矿(交易市场换回/奖励发放用，不经过挖矿结算)
  addStock(type, n) {
    const add = Math.floor(n || 0);
    if (add <= 0) return 0;
    this._stock[type] = (this._stock[type] || 0) + add;
    return add;
  }

  // 当前层两种矿物(本层金属 + 本层宝石)的库存/需求，供下钻按钮与判定使用
  // 返回 null 表示已在最深层；否则 { gemType, metalType, gemMineral, metalMineral,
  //   gemNeed, metalNeed, gemHave, metalHave, gemEnough, metalEnough }
  getDescendRequirement() {
    const idx = this.currentLayer;
    if (idx >= MINE_LAYERS.length - 1) return null;
    const m = MINE_LAYERS[idx].match;
    const split = MINERAL_CONFIG.DESCEND_SPLIT || { metal: 0.6, gem: 0.4 };
    const unlock = MINE_LAYERS[idx + 1].unlockCost;
    const gemMineral = MINERALS.find((x) => x.type === m.ownGem);
    const metalMineral = MINERALS.find((x) => x.type === m.ownMetal);
    const gemNeed = Math.max(1, Math.round(unlock * split.gem));
    const metalNeed = Math.max(1, Math.round(unlock * split.metal));
    const gemHave = this.getStock(m.ownGem);
    const metalHave = this.getStock(m.ownMetal);
    return {
      gemType: m.ownGem, metalType: m.ownMetal, gemMineral, metalMineral,
      gemNeed, metalNeed, gemHave, metalHave,
      gemEnough: gemHave >= gemNeed, metalEnough: metalHave >= metalNeed,
    };
  }

  // 连消递增倍率：一次消除 n 格，超出 MIN_CELLS 的部分按 1+2+3… 逐格递增奖励
  // 折算格数 = n + STEP × (n-MIN)(n-MIN+1)/2，倍率 = 折算格数 / n
  // → 消3=1.0 / 消4=1.25 / 消5=1.6 / 消6=2.0 / 消7≈2.43(交叉组按总格数计)
  _comboMult(n) {
    const C = MINE_MATCH_TUNING.COMBO || {};
    const min = C.MIN_CELLS == null ? 3 : C.MIN_CELLS;
    const step = C.STEP == null ? 1 : C.STEP;
    if (!(n > min)) return 1;
    const extra = n - min;
    const bonus = step * extra * (extra + 1) / 2;
    return (n + bonus) / n;
  }

  // 单格产出乘数：镐力 × 挖矿效率研发加成；稀有矿(type>=2)额外受"稀有矿掉落"研发加成
  // (暹罗倍率不在其中，单独在结算总额处相乘)
  _cellGainMult(type) {
    let m = this.getPickMult();
    if (this.gm && this.gm.getTotalBonus) {
      m *= 1 + this.gm.getTotalBonus('minerEfficiency') / 100;
      if (type >= 2) m *= 1 + this.gm.getTotalBonus('mineralDrop') / 100;
    }
    return m;
  }

  // 执行一组(或多组)消除：结算 → 清空 → 重力下落 + 顶部补位 → 记录动画步骤 → 返回原始 gain
  _clearAndRefill(groups, chainIndex) {
    const cells = this.getLayerCells(this.currentLayer);
    const { cols, rows } = this;
    const cleared = new Set();
    let raw = 0;
    // 按矿种拆分本次产出(UI 飘字要告诉玩家"增加了哪种矿、多少")；土 type<0 不记
    const breakdown = {};
    groups.forEach((gp) => {
      const gain = this.settleGroup(gp, chainIndex);
      raw += gain;
      const type = this._elemType(this.currentLayer, gp.id);
      if (type >= 0 && gain > 0) breakdown[type] = (breakdown[type] || 0) + gain;
      gp.cells.forEach((p) => cleared.add(p.r * cols + p.c));
    });
    // 清空
    cleared.forEach((k) => { cells[k] = EMPTY; });
    // 重力下落 + 顶部补位（同时记录每格下落行数，供场景做"落下"动画）
    const weights = this.getWeights(this.currentLayer);
    const fall = new Array(rows * cols).fill(0);
    const spawned = []; // 本次从顶部补位落下的新生格(防死局时优先动这些，视觉上像"新矿恰好落成三连")
    for (let c = 0; c < cols; c++) {
      const survivors = []; // { id, oldRow } 自顶向下，保持相对顺序
      for (let r = 0; r < rows; r++) {
        const k = r * cols + c;
        if (cells[k] !== EMPTY) { survivors.push({ id: cells[k], oldRow: r }); cells[k] = EMPTY; }
      }
      const startRow = rows - survivors.length; // 存活格从该行起向下沉到最底
      for (let i = 0; i < survivors.length; i++) {
        const nr = startRow + i;
        cells[nr * cols + c] = survivors[i].id;
        fall[nr * cols + c] = nr - survivors[i].oldRow;
      }
      const drop = startRow; // 顶部补位格整体从上方落下 drop 行
      for (let r = 0; r < startRow; r++) {
        cells[r * cols + c] = this._pickWeighted(weights);
        fall[r * cols + c] = drop;
        spawned.push({ r, c });
      }
    }
    // 记录动画步骤(场景消费：展示被消格子 + 本次 gain + 每格下落行数)
    const clearedCells = [];
    cleared.forEach((k) => { clearedCells.push({ r: Math.floor(k / cols), c: k % cols }); });
    const dirtOnly = groups.every((gp) => this._elemType(this.currentLayer, gp.id) < 0);
    this._pendingSteps.push({
      chain: chainIndex, cells: clearedCells, gain: raw, breakdown, failed: false, fall, spawned, dirtOnly,
    });
    return raw;
  }

  // 连锁：下落补位后若自动形成新组则继续消除(不消耗交换次数)，最多 CASCADE.MAX 段
  _applyCascade(fromChainIndex) {
    let chain = fromChainIndex;
    let totalRaw = 0;
    while (chain < MINE_MATCH_TUNING.CASCADE.MAX) {
      const groups = this._mergeGroups(this._scanGroups(this.getLayerCells(this.currentLayer)));
      if (groups.length === 0) break;
      chain += 1;
      totalRaw += this._clearAndRefill(groups, chain);
    }
    // 连锁结束后必须回到"稳定盘 + 至少一步有效交换"，否则自动重排
    this._ensureHasMove(this.currentLayer);
    return totalRaw;
  }

  // 盘面兜底：消除/连锁结束后必须「无现成 ≥3 连 + 至少一步有效交换」。
  // 传统三消不能靠"改 1 格硬凑三连"——那会留下已经连好的组，玩家反而没有交换可做，
  // 所以这里只在缺解时重排(保留最底行的视觉连续性)。
  _ensureHasMove(idx) {
    const i = idx == null ? this.currentLayer : idx;
    const cells = this.getLayerCells(i);
    if (!cells || cells.length !== this.boardSize) return false;
    if (!this._hasAnyGroup(cells) && this._hasValidMove(cells, i)) return true;
    return this._reshuffleKeepBottom(i);
  }

  // 单格判定：cells[r][c] 所在横/纵是否有 ≥3 连同 ID(不含空洞)
  _groupAt(cells, r, c) {
    const { cols, rows } = this;
    const id = cells[r * cols + c];
    if (id === EMPTY || id == null) return false;
    const count = (dr, dc) => {
      let n = 1;
      let rr = r + dr, cc = c + dc;
      while (rr >= 0 && rr < rows && cc >= 0 && cc < cols && cells[rr * cols + cc] === id) { n++; rr += dr; cc += dc; }
      rr = r - dr; cc = c - dc;
      while (rr >= 0 && rr < rows && cc >= 0 && cc < cols && cells[rr * cols + cc] === id) { n++; rr -= dr; cc -= dc; }
      return n;
    };
    return count(0, 1) >= 3 || count(1, 0) >= 3;
  }

  // 重洗棋盘(保留最底行不变，避免断层)：按当前权重重新填充除最底行外所有格，
  // 必须同时满足「无现成 ≥3 连 + 至少一步有效交换」；都不行则套用兜底模板覆盖全盘。
  // 返回是否已保证可解
  _reshuffleKeepBottom(idx) {
    const i = idx == null ? this.currentLayer : idx;
    const cells = this.getLayerCells(i);
    if (!cells || !cells.length) return false;
    const weights = this.getWeights(i);
    const { cols, rows } = this;
    const tries = Math.max(MINE_MATCH_TUNING.GENERATE.REGROUP_TRIES || 3, 8);
    for (let t = 0; t < tries; t++) {
      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols; c++) cells[r * cols + c] = this._pickNoRun(weights, cells, r, c);
      }
      if (!this._hasAnyGroup(cells) && this._hasValidMove(cells, i)) return true;
    }
    // 兜底模板确定稳定且可解，直接覆盖全盘(保留最底行可能残留三连，必须整盘换)
    const fb = this._fallbackBoard(i);
    for (let k = 0; k < cells.length; k++) cells[k] = fb[k];
    return !this._hasAnyGroup(cells) && this._hasValidMove(cells, i);
  }

  // 保证指定层棋盘可解(兜底闸门)：面板每次打开(退出重进)时可强制重排一遍。
  //   force=true  → 无条件重排(退出矿洞重进 → 重新排列)
  //   force=false → 仅当当前棋盘不稳定/无可交换解时才重排(异常路径的兜底)
  ensureSolvable(idx, force) {
    const i = idx == null ? this.currentLayer : idx;
    const cells = this.getLayerCells(i);
    if (!cells || cells.length !== this.boardSize) { this.generateBoard(i); return; }
    if (force) { this._reshuffleKeepBottom(i); return; }
    this._ensureHasMove(i);
  }

  // ============ 玩家交换消除(传统三消主交互) ============

  // 交换正交相邻两格：交换后任一格形成 ≥3 连才成立，否则换回(nomatch)。
  // 成立后走「消除 → 重力补位 → 连锁」管线；steps[0].swap 供场景播放交换动画。
  // 返回 { ok, gain, rawGain, groups, steps, swap, reason }
  //   reason: 'invalid'(越界/非相邻) / 'nomatch'(不能成组) / 'cooldown' / 'cap'
  swapCells(r1, c1, r2, c2) {
    const swap = { a: { r: r1, c: c1 }, b: { r: r2, c: c2 } };
    const fail = (reason) => ({ ok: false, gain: 0, rawGain: 0, groups: [], steps: [], swap, reason });
    if (this._tapCooldown > 0) return fail('cooldown');
    if (this._tapsThisMinute >= MINER_TUNING.MAX_TAPS_PER_MIN) return fail('cap');
    const { cols, rows } = this;
    if (r1 < 0 || r1 >= rows || c1 < 0 || c1 >= cols
      || r2 < 0 || r2 >= rows || c2 < 0 || c2 >= cols) return fail('invalid');
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return fail('invalid');
    const cells = this.getLayerCells(this.currentLayer);
    const k1 = r1 * cols + c1, k2 = r2 * cols + c2;
    const id1 = cells[k1], id2 = cells[k2];
    if (id1 === EMPTY || id2 === EMPTY || id1 == null || id2 == null || id1 === id2) return fail('nomatch');

    cells[k1] = id2; cells[k2] = id1; // 先交换，再看是否成组
    let groups = this._scanGroups(cells);
    if (groups.length === 0) {
      cells[k1] = id1; cells[k2] = id2; // 不成组 → 换回
      return fail('nomatch');
    }
    groups = this._mergeGroups(groups);

    this._pendingSteps = [];
    const raw = this._clearAndRefill(groups, 0);
    const cascadeRaw = this._applyCascade(0);
    const steps = this._pendingSteps;
    this._pendingSteps = [];
    if (steps.length) steps[0].swap = swap;
    const added = (raw + cascadeRaw) * this.getSiamMultiplier();
    this._tapCooldown = MINER_TUNING.TAP_COOLDOWN;
    this._tapsThisMinute += 1;
    if (this.gm && this.gm.analytics) {
      this.gm.analytics.track('mine_swap', {
        layer: this.currentLayer, gain: Math.round(added), groups: groups.length,
      });
    }
    return { ok: true, gain: added, rawGain: raw + cascadeRaw, groups, steps, swap };
  }

  getTapCooldown() { return this._tapCooldown; }
  getTapsThisMinute() { return this._tapsThisMinute; }
  getMaxTapsPerMinute() { return MINER_TUNING.MAX_TAPS_PER_MIN; }

  // ============ 矿工自动化(视觉表演 + 概率失败) ============

  // 所有矿工每秒合计动作次数(挂机收益估算用)
  getMinerDigsPerSecond() {
    return this._activeMiners() * MINER_HIRE.DIG_PER_MIN / 60;
  }

  // 矿工挖矿周期(秒)：N 名矿工合计每 60/(N×DIG_PER_MIN) 秒判定一次；无矿工返回 0
  getDigCycle() {
    const miners = this._activeMiners();
    return miners > 0 ? 60 / (miners * MINER_HIRE.DIG_PER_MIN) : 0;
  }

  // 距下一次矿工挖矿还剩多少秒(UI 倒计时)：0 = 无矿工 / 面板未打开
  getDigTimer() {
    return this._digTimer > 0 ? this._digTimer : 0;
  }

  // 矿工单次动作：从有效交换里挑一步 → 表演交换 + 消除。
  //   成功：真的交换两格，走「消除 → 重力补位 → 连锁」并结算。
  //   失手(MINER_FAIL_RATE)：改为"演一次不成组的相邻交换"(玩家一眼看出矿工换错了)，
  //     在该位置弹一句气泡文案(走神/迷路/死胡同)，棋盘换回、不结算。
  // 返回 { swap, success, gain, steps }；棋盘无有效交换时返回 null(动作顺延，不吞次数)
  minerAction() {
    const dirt = MINE_LAYERS[this.currentLayer].match.dirtOut;
    const cells = this.getLayerCells(this.currentLayer);
    // 只挑"可产出"的交换(交换后成的是纯土组则跳过，不值得矿工动作)
    const pickMoves = () => this.getValidMoves().filter((m) => this._swapYieldsNonDirt(cells, m, dirt));
    let moves = pickMoves();
    if (moves.length === 0) {
      this._reshuffleKeepBottom(); // 无可产出交换 → 重洗(内部含兜底模板，保证可解)
      moves = pickMoves();
      if (moves.length === 0) return null;
    }
    const success = Math.random() >= MINE_MATCH_TUNING.MINER_FAIL_RATE;
    this._pendingSteps = [];
    let swap = null;
    let added = 0;
    if (success) {
      swap = moves[Math.floor(Math.random() * moves.length)];
      const k1 = swap.a.r * this.cols + swap.a.c;
      const k2 = swap.b.r * this.cols + swap.b.c;
      const id1 = cells[k1];
      cells[k1] = cells[k2]; cells[k2] = id1;
      const groups = this._mergeGroups(this._scanGroups(cells));
      const raw = this._clearAndRefill(groups, 0);
      const cascadeRaw = this._applyCascade(0);
      added = (raw + cascadeRaw) * this.getSiamMultiplier();
    } else {
      // 失败：换一对"换了也成不了组"的相邻格，演完换回，弹一句气泡理由
      swap = this._pickWrongSwap();
      const bubbles = MINE_MATCH_TUNING.MINER_FAIL_BUBBLES || ['矿工走神了…'];
      const bubble = bubbles[Math.floor(Math.random() * bubbles.length)];
      this._pendingSteps.push({
        chain: 0, cells: [swap.b], gain: 0, failed: true, miner: true, swap,
        bubble, bubbleX: swap.b.c, bubbleY: swap.b.r,
      });
    }
    const steps = this._pendingSteps;
    this._pendingSteps = [];
    // 打上矿工标记(供场景把"矿工动作"与"玩家动作"区分：表演交换 + 立绘移过去)
    if (steps.length) { steps[0].miner = true; steps[0].swap = swap; }
    // 交给场景消费(挂机动画)并返回
    this._minerSteps.push(...steps);
    if (this._minerSteps.length > 12) this._minerSteps.splice(0, this._minerSteps.length - 12);
    const result = { swap, success, gain: added, steps };
    this._lastMinerResult = result;
    return result;
  }

  // 试交换后形成的组里是否有非土组(矿工只做有产出的交换)
  _swapYieldsNonDirt(cells, m, dirt) {
    const k1 = m.a.r * this.cols + m.a.c;
    const k2 = m.b.r * this.cols + m.b.c;
    const ia = cells[k1], ib = cells[k2];
    cells[k1] = ib; cells[k2] = ia;
    const ok = this._scanGroups(cells).some((g) => g.id !== dirt);
    cells[k1] = ia; cells[k2] = ib;
    return ok;
  }

  // 挑一对"明显换错"的相邻格：交换后不形成任何 ≥3 连(优先两块不同且非土)
  _pickWrongSwap() {
    const cells = this.getLayerCells(this.currentLayer);
    const { cols, rows } = this;
    const dirt = MINE_LAYERS[this.currentLayer].match.dirtOut;
    const good = [];  // 不同矿种、都非土 → 最像"换错了"
    const other = [];
    const push = (a, b) => {
      const ia = cells[a.r * cols + a.c], ib = cells[b.r * cols + b.c];
      if (ia === EMPTY || ib === EMPTY || ia === ib) return;
      if (this._swapFormsGroup(cells, a.r, a.c, b.r, b.c)) return; // 能成组就不算错
      if (ia !== dirt && ib !== dirt) good.push({ a, b }); else other.push({ a, b });
    };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (c + 1 < cols) push({ r, c }, { r, c: c + 1 });
        if (r + 1 < rows) push({ r, c }, { r: r + 1, c });
      }
    }
    const cand = good.length ? good : other;
    if (!cand.length) return { a: { r: 0, c: 0 }, b: { r: 0, c: 1 } };
    return cand[Math.floor(Math.random() * cand.length)];
  }

  // 供场景消费矿工自动动作的动画步骤
  drainSteps() {
    if (!this._minerSteps || this._minerSteps.length === 0) return [];
    const out = this._minerSteps;
    this._minerSteps = [];
    return out;
  }

  // ============ 离开挖矿界面后的挂机结算 ============
  // 口径：不在矿洞界面时不逐次模拟矿工(省算力)，下次进入面板时按矿工效率一次性结算：
  //   收益 = 在线矿工速率(getMineralPerSecond) × 离开秒数 × IDLE_EFFICIENCY(没人盯着的偷懒系数=60%)
  //          × 随机浮动(±IDLE_VARIANCE)，上限 IDLE_MAX_HOURS 小时；不足 IDLE_MIN_SECONDS 秒不结算。
  //   (后期可通过"监工"天赋提升 IDLE_EFFICIENCY)
  // 结算所得按当前层元素权重分摊进对应原矿库存，与实时挖矿口径一致。

  getOfflineEfficiency() {
    const base = MINER_TUNING.IDLE_EFFICIENCY;
    const bonus = (this.gm && this.gm.getTotalBonus) ? this.gm.getTotalBonus('offlineMine') : 0;
    return base * (1 + bonus / 100);
  }
  isMineOpen() { return this._mineOpen; }
  getLastIdleResult() { return this._lastIdleResult; }

  // 转生拦截用：离屏挂机是否有「已可结算但还没进矿洞收」的产出(只做估算，不真正结算)
  getPendingIdleInfo() {
    if (this._mineOpen) return null;
    const anchor = this._idleAnchorMs;
    if (!anchor || anchor <= 0) return null;
    const elapsed = Math.min((Date.now() - anchor) / 1000, (MINER_TUNING.IDLE_MAX_HOURS || 8) * 3600);
    if (elapsed < (MINER_TUNING.IDLE_MIN_SECONDS || 60)) return null;
    const perSec = this.getMineralPerSecond();
    if (perSec <= 0) return null;
    // 估算不带随机浮动，只用于判断「有没有待收产出」
    const gain = Math.floor(perSec * elapsed * this.getOfflineEfficiency());
    if (gain <= 0) return null;
    return { gain, seconds: Math.floor(elapsed) };
  }

  // 「取消并放弃」：丢弃当前挂机待结算产出(重开前清账)
  discardPendingIdle() { this._idleAnchorMs = Date.now(); }

  // 切换"挖矿面板是否打开"。打开时返回本次挂机结算结果(无产出/过短则返回 null)
  setMineOpen(open) {
    const o = !!open;
    if (o === this._mineOpen) return null;
    this._mineOpen = o;
    // 打开面板从完整周期起计时；关闭面板清零(关闭期间由挂机结算接管)
    this._digTimer = o ? this.getDigCycle() : 0;
    if (o) return this._settleIdle();
    this._idleAnchorMs = Date.now(); // 离开面板：记下挂机起点(下次进入据此结算)
    return null;
  }

  // 一次性结算离开期间的挂机产出
  _settleIdle() {
    const now = Date.now();
    const anchor = this._idleAnchorMs;
    this._idleAnchorMs = now;
    if (!anchor || anchor <= 0) return null;
    let elapsed = (now - anchor) / 1000;
    if (elapsed < (MINER_TUNING.IDLE_MIN_SECONDS || 60)) return null;
    elapsed = Math.min(elapsed, (MINER_TUNING.IDLE_MAX_HOURS || 8) * 3600);
    const perSec = this.getMineralPerSecond(); // 无矿工时为 0 → 不结算
    if (perSec <= 0) return null;
    const variance = 1 + (Math.random() * 2 - 1) * (MINER_TUNING.IDLE_VARIANCE || 0);
    const gain = Math.floor(perSec * elapsed * this.getOfflineEfficiency() * variance);
    if (gain <= 0) return null;
    const breakdown = this._addStockDistributed(gain);
    const res = { gain, seconds: Math.floor(elapsed), breakdown };
    this._lastIdleResult = res;
    return res;
  }

  // 把一次性结算的收益按当前层元素权重分摊进各矿种库存(土无产出，跳过)
  // 返回 { type: 数量 } 拆分，供 UI 飘字说明"这次挂机各矿种各加了多少"
  _addStockDistributed(amount) {
    const breakdown = {};
    if (amount <= 0) return breakdown;
    const idx = this.currentLayer;
    const weights = this.getWeights(idx);
    let total = 0;
    const shares = [];
    Object.keys(weights).forEach((k) => {
      const id = parseInt(k, 10);
      const type = this._elemType(idx, id);
      const base = this._elemBase(idx, id);
      if (type < 0 || base <= 0) return;
      const v = weights[k] * base;
      shares.push({ type, v });
      total += v;
    });
    if (total <= 0) return breakdown;
    shares.forEach((s) => {
      const add = amount * s.v / total;
      this._stock[s.type] = (this._stock[s.type] || 0) + add;
      breakdown[s.type] = (breakdown[s.type] || 0) + add;
    });
    return breakdown;
  }

  // ============ 每帧更新 ============

  update(dt) {
    if (!this._layers[this.currentLayer]) this.generateBoard(this.currentLayer);
    if (!(dt > 0)) return;

    // 层停留时间累加(时间权重来源)
    if (this.timeSpent[this.currentLayer] == null) this.timeSpent[this.currentLayer] = 0;
    this.timeSpent[this.currentLayer] += dt;

    // 每分钟点击上限计时：满 60 秒重置手动点击计数
    this._minuteAccum += dt;
    while (this._minuteAccum >= 60) {
      this._minuteAccum -= 60;
      this._tapsThisMinute = 0;
    }

    // 矿工挖矿：离散计时器 —— 每 getDigCycle() 秒在"计时归零"时判定一次 minerAction。
    // 不在雇佣瞬间补动作，连续点雇佣也不会连消；每帧最多判定一次，不补算漏掉的次数。
    // 面板关闭 / 无矿工时暂停(关闭面板改为下次进入一次性结算)。
    if (this._activeMiners() <= 0 || !this._mineOpen) {
      this._digTimer = 0;
    } else {
      const cycle = this.getDigCycle();
      if (this._digTimer <= 0) this._digTimer = cycle; // 刚开面板/刚雇到人：重新起计时
      this._digTimer -= dt;
      if (this._digTimer <= 0) {
        this._digTimer = cycle; // 先回满周期，再在计时器尾部判定
        this.minerAction();
      }
    }

    // 上限保护：每种原矿独立封顶
    MINERALS.forEach((m) => {
      if (this._stock[m.type] > MINERAL_CONFIG.MAX_STOCK) {
        this._stock[m.type] = MINERAL_CONFIG.MAX_STOCK;
      }
    });

    // 兑换冷却递减
    if (this._exchangeCooldown > 0) {
      this._exchangeCooldown -= dt;
      if (this._exchangeCooldown < 0) this._exchangeCooldown = 0;
    }

    // 主动点击挖矿冷却递减
    if (this._tapCooldown > 0) {
      this._tapCooldown -= dt;
      if (this._tapCooldown < 0) this._tapCooldown = 0;
    }
  }

  // ============ 下钻 ============

  // 下钻条件：本层两种矿物(金属 + 宝石)库存都达标(不再消耗通用矿物值)
  canDescend() {
    const req = this.getDescendRequirement();
    return !!req && req.gemEnough && req.metalEnough;
  }

  // 下钻：扣减本层两种矿物库存 → 进入下一层
  tryDescend() {
    if (!this.canDescend()) return false;
    const req = this.getDescendRequirement();
    this._stock[req.gemType] = (this._stock[req.gemType] || 0) - req.gemNeed;
    this._stock[req.metalType] = (this._stock[req.metalType] || 0) - req.metalNeed;
    this.currentLayer += 1;
    this.maxLayerUnlocked = Math.max(this.maxLayerUnlocked, this.currentLayer);
    this.generateBoard(this.currentLayer);
    this._digTimer = this.getDigCycle(); // 重置为一个完整周期：下钻后不会立刻抢一手
    if (this.gm && this.gm.achievementSys) {
      this.gm.achievementSys.recordLayerDescend(this.currentLayer);
    }
    if (this.gm && this.gm.analytics) {
      this.gm.analytics.track('mine_descend', { layer: this.currentLayer, miners: this.hiredMiners });
    }
    return true;
  }

  // ============ 兑换(手动+冷却) ============

  canExchange() {
    if (this._exchangeCooldown > 0) return false;
    const L = MINE_LAYERS[this.currentLayer];
    return this.getStock(L.match.ownGem) >= MINERAL_CONFIG.MIN_EXCHANGE_THRESHOLD
      || this.getStock(L.match.ownMetal) >= MINERAL_CONFIG.MIN_EXCHANGE_THRESHOLD;
  }

  exchangeAll() {
    if (!this.canExchange()) return 0;
    const L = MINE_LAYERS[this.currentLayer];
    const catgrass = this._exchangeOne(L.match.ownGem) + this._exchangeOne(L.match.ownMetal);
    if (catgrass > 0) {
      this._exchangeCooldown = MINERAL_CONFIG.EXCHANGE_INTERVAL;
      if (this.gm && this.gm.analytics) {
        this.gm.analytics.track('mine_exchange', { catgrass, layer: this.currentLayer });
      }
    }
    return catgrass;
  }

  // 单项兑换(二级面板)：汇率取该矿种所在层，冷却与其他兑换共用
  exchangeType(type) {
    if (this._exchangeCooldown > 0) return 0;
    const catgrass = this._exchangeOne(type);
    if (catgrass > 0) {
      this._exchangeCooldown = MINERAL_CONFIG.EXCHANGE_INTERVAL;
      if (this.gm && this.gm.analytics) {
        this.gm.analytics.track('mine_exchange', { catgrass, layer: this.currentLayer, type });
      }
    }
    return catgrass;
  }

  // 单项兑换的内部实现(不处理冷却)
  _exchangeOne(type) {
    const mineral = MINERALS.find((m) => m.type === type);
    if (!mineral) return 0;
    const have = this.getStock(type);
    if (have < MINERAL_CONFIG.MIN_EXCHANGE_THRESHOLD) return 0;
    const rate = (MINE_LAYERS[mineral.tier] ? MINE_LAYERS[mineral.tier].exchangeRate : 1)
      * this.getSiamMultiplier();
    const catgrass = Math.floor(have * rate);
    if (catgrass <= 0) return 0;
    this._stock[type] = (this._stock[type] || 0) - have;
    if (this.gm && this.gm._addScore) this.gm._addScore(catgrass);
    return catgrass;
  }

  getExchangeCooldown() { return this._exchangeCooldown; }

  // ============ 查询接口(供 UI 用) ============

  getCurrentLayer() { return this.currentLayer; }
  getMaxLayerUnlocked() { return this.maxLayerUnlocked; }
  getCurrentLayerData() { return MINE_LAYERS[this.currentLayer]; }
  getLayerCells(idx) { return this._layers[idx] ? this._layers[idx].cells : []; }

  // 切换矿层(矿层上拉条)：只能切到已解锁层(maxLayerUnlocked)；该层棋盘不存在则生成。
  // 返回是否切换成功(未解锁/非法层返回 false，供 UI 提示)
  setCurrentLayer(idx) {
    const i = parseInt(idx, 10);
    if (!isFinite(i) || i < 0 || i >= MINE_LAYERS.length) return false;
    if (i > this.maxLayerUnlocked) return false;
    if (i === this.currentLayer) return true;
    if (!this._layers[i] || !this._layers[i].cells || this._layers[i].cells.length !== this.boardSize) {
      this.generateBoard(i);
    }
    this.ensureSolvable(i, false); // 该层若残留死局(老存档)，重排到有解
    this.currentLayer = i;
    this._digTimer = this.getDigCycle(); // 切层后重新起计时，避免立刻抢一手
    this._minerSteps = []; // 丢弃上一层的挂机动画步骤(避免在新棋盘上闪旧格子)
    this._pendingSteps = [];
    return true;
  }

  // 棋盘某格元素 ID
  getCellAt(r, c) {
    const cells = this.getLayerCells(this.currentLayer);
    const { cols, rows } = this;
    if (r < 0 || r >= rows || c < 0 || c >= cols) return null;
    return cells[r * cols + c];
  }

  // 兼容旧 UI：返回棋盘规模(非空格数 / 总格数)
  getLayerProgress() {
    const cells = this.getLayerCells(this.currentLayer);
    if (cells.length === 0) return { remaining: 0, total: 0 };
    const remaining = cells.filter((c) => c !== MINE_LAYERS[this.currentLayer].match.dirtOut).length;
    return { remaining, total: cells.length };
  }

  // 估算每秒矿物值产出(供 OfflineSystem 用)：
  // 期望单次矿工动作收益(按当前权重/时间权重估算) × 每秒动作次数 × 挂机系数
  getMineralPerSecond() {
    const miners = this._activeMiners();
    if (miners === 0) return 0;
    const idx = this.currentLayer;
    const weights = this.getWeights(idx);
    let totalW = 0;
    let expCell = 0;
    Object.keys(weights).forEach((k) => {
      const id = parseInt(k, 10);
      const w = weights[k];
      totalW += w;
      expCell += this._elemBase(idx, id) * w;
    });
    if (totalW <= 0) return 0;
    expCell = expCell / totalW;                 // 平均单格基础产出
    const avgGroup = 3.2;                        // 平均一次消除格数(3连为主)
    const avgShape = 1.15;                       // 平均形态倍率
    const avgRow = 1 + MINE_MATCH_TUNING.ROW_DEPTH.STEP * (this.rows - 1) / 2; // 平均行深加成
    const failFactor = 1 - MINE_MATCH_TUNING.MINER_FAIL_RATE;
    let expAction = expCell * avgGroup * avgShape * avgRow * failFactor;
    expAction *= this._cellGainMult(2) * this.getSiamMultiplier();
    // 在线矿工每秒期望产出(与 minerAction 实打实的结算口径一致，不含任何折扣系数)
    return expAction * this.getMinerDigsPerSecond();
  }

  // --- 暹罗猫影响：宇航猫数量作为单次挖矿产出加成 ---
  getSiamMultiplier() {
    if (!this.gm) return 1.0;
    const astroCount = this.gm.getCatCount ? this.gm.getCatCount(4) : 0;
    return 1 + 0.05 * astroCount;
  }

  // ============ 镐力档位(用矿物值购买的成长线) ============

  getPickTier() { return PICK_TIERS[this.pickTierLevel - 1] || PICK_TIERS[0]; }
  getPickMult() { return this.getPickTier().mult; }
  getNextPickTier() { return this.pickTierLevel < PICK_TIERS.length ? PICK_TIERS[this.pickTierLevel] : null; }
  canBuyPick() {
    const n = this.getNextPickTier();
    return !!n && this.canPayLayer(this.currentLayer, n.cost);
  }

  buyPick() {
    const n = this.getNextPickTier();
    if (!n || !this.payLayer(this.currentLayer, n.cost)) return false;
    this.pickTierLevel += 1;
    if (this.gm && typeof this.gm.save === 'function') this.gm.save();
    return true;
  }

  // ============ 精炼矿材与离心提炼机 ============
  // 原矿 → 精炼矿材：一次只炼一种矿，份数 1..MAX_PORTIONS；
  // 每份消耗该矿 baseOutput × ORE_CELLS[层] 的原矿，整批再消耗 1 份低一级精炼材料作辅料。
  // 按 Date.now() 计时，离线照走；取消 100% 返还原矿与辅料。

  getRefined(type) { return Math.floor(this._refined[type] || 0); }
  getRefinedByKey(key) {
    const r = REFINED_BY_KEY[key];
    return r ? this.getRefined(r.type) : 0;
  }
  addRefined(type, n) {
    const add = Math.floor(n || 0);
    if (add <= 0) return;
    this._refined[type] = (this._refined[type] || 0) + add;
  }
  consumeRefined(type, n) {
    const need = Math.floor(n || 0);
    if (need <= 0) return true;
    if (this.getRefined(type) < need) return false;
    this._refined[type] = (this._refined[type] || 0) - need;
    return true;
  }

  _oreMineral(oreKey) {
    const r = REFINED_BY_KEY['refine_' + oreKey];
    if (!r) return null;
    return MINERALS.find((m) => m.type === r.type) || null;
  }

  // 某矿种可炼到的最高层 = max(1, 已下钻层)：解锁后 L0/L1 立即开放，更深层随下钻开放
  isRefineLayerOpen(layer) {
    return layer <= Math.max(1, this.maxLayerUnlocked);
  }

  // 一批提炼的成本与耗时。返回 null 表示矿种不存在。
  refineCost(oreKey, portions) {
    const m = this._oreMineral(oreKey);
    if (!m) return null;
    const layer = m.tier;
    const maxP = REFINE_CONFIG.MAX_PORTIONS || 99;
    let p = Math.floor(portions || 1);
    if (!isFinite(p) || p < 1) p = 1;
    if (p > maxP) p = maxP;
    const perPortion = Math.ceil(m.baseOutput * REFINE_CONFIG.ORE_CELLS[layer]);
    const auxKey = REFINE_CONFIG.AUX[layer] || null;
    const aux = auxKey ? REFINED_BY_KEY[auxKey] : null;
    const d = REFINE_CONFIG.DURATION[layer];
    return {
      oreKey, type: m.type, layer, portions: p,
      oreNeed: perPortion * p,
      perPortion,
      auxKey, auxType: aux ? aux.type : null, auxNeed: aux ? 1 : 0,
      seconds: d.base + d.per * (p - 1),
    };
  }

  // 该矿种在现有库存/辅料下最多能炼几份
  getMaxPortions(oreKey) {
    const m = this._oreMineral(oreKey);
    if (!m) return 0;
    const perPortion = Math.ceil(m.baseOutput * REFINE_CONFIG.ORE_CELLS[m.tier]);
    let max = Math.floor(this.getStock(m.type) / perPortion);
    const auxKey = REFINE_CONFIG.AUX[m.tier];
    if (auxKey) {
      const aux = REFINED_BY_KEY[auxKey];
      if (!aux) return 0;
      max = Math.min(max, this.getRefined(aux.type));
    }
    return Math.max(0, Math.min(max, REFINE_CONFIG.MAX_PORTIONS || 99));
  }

  canRefine(oreKey, portions) {
    if (!this.refinery.unlocked) return false;
    if (this.refinery.job) return false;
    const c = this.refineCost(oreKey, portions);
    if (!c) return false;
    if (!this.isRefineLayerOpen(c.layer)) return false;
    if (this.getStock(c.type) < c.oreNeed) return false;
    if (c.auxType != null && this.getRefined(c.auxType) < c.auxNeed) return false;
    return true;
  }

  // 提交一批提炼：立即扣原矿与辅料，开始倒计时
  startRefine(oreKey, portions) {
    if (!this.canRefine(oreKey, portions)) return { ok: false, reason: '材料不足或离心机忙碌' };
    const c = this.refineCost(oreKey, portions);
    this._stock[c.type] = (this._stock[c.type] || 0) - c.oreNeed;
    if (c.auxType != null) this._refined[c.auxType] = (this._refined[c.auxType] || 0) - c.auxNeed;
    const now = Date.now();
    this.refinery.job = {
      oreKey: c.oreKey, type: c.type, layer: c.layer, portions: c.portions,
      oreNeed: c.oreNeed, auxKey: c.auxKey, auxType: c.auxType, auxNeed: c.auxNeed,
      startAt: now, endAt: now + c.seconds * 1000, seconds: c.seconds,
    };
    if (this.gm && this.gm.save) this.gm.save();
    return { ok: true, job: this.refinery.job };
  }

  // 结算已完成的提炼(进入矿洞/研究所/合成页时调用)；未完成返回 null
  settleRefine() {
    const job = this.refinery.job;
    if (!job) return null;
    if (Date.now() < job.endAt) return null;
    // 魔法学院机制加成「采矿品质」：每批精炼产出按百分点放大(0 时不改变任何行为)
    const quality = (this.gm && this.gm.getTotalBonus) ? Math.max(0, this.gm.getTotalBonus('mineralQuality')) : 0;
    const out = job.portions * (1 + quality / 100);
    this.addRefined(job.type, out);
    this.refinery.job = null;
    if (this.gm && this.gm.save) this.gm.save();
    return { type: job.type, oreKey: job.oreKey, portions: out, layer: job.layer };
  }

  // 取消提炼：100% 返还原矿与辅料(已消耗的时间不退)
  cancelRefine() {
    const job = this.refinery.job;
    if (!job) return false;
    this._stock[job.type] = (this._stock[job.type] || 0) + job.oreNeed;
    if (job.auxType != null) this._refined[job.auxType] = (this._refined[job.auxType] || 0) + job.auxNeed;
    this.refinery.job = null;
    if (this.gm && this.gm.save) this.gm.save();
    return true;
  }

  getRefineRemainingMs() {
    const job = this.refinery.job;
    if (!job) return 0;
    return Math.max(0, job.endAt - Date.now());
  }

  isRefineryUnlocked() { return !!this.refinery.unlocked; }

  // 提炼机解锁成本清单(供研究所卡片)
  getRefineryUnlockCost() {
    const u = REFINE_CONFIG.UNLOCK;
    const crops = Object.keys(u.crops).map((key) => {
      const sp = GARDEN_CONFIG.SPECIES.find((s) => s.key === key);
      return { key, name: sp ? sp.name : key, icon: sp ? sp.img : '', need: u.crops[key] };
    });
    const ores = Object.keys(u.ores).map((key) => {
      const r = REFINED_BY_KEY['refine_' + key];
      return {
        key, type: r ? r.type : -1, need: u.ores[key],
        have: r ? this.getStock(r.type) : 0,
        name: r ? r.name : key, icon: r ? r.icon : '',
      };
    });
    return { catnip: u.catnip, crops, ores };
  }

  _garden() {
    const { GardenSystem } = require('./GardenSystem');
    return GardenSystem.Instance || (this.gm && this.gm.gardenSys) || null;
  }

  canUnlockRefinery() {
    if (this.refinery.unlocked) return false;
    if (!this.gm) return false;
    if (!(this.gm.godMode) && !(this.gm.getCatCount && this.gm.getCatCount(9) > 0)) return false;
    if ((this.gm.score || 0) < REFINE_CONFIG.UNLOCK.catnip) return false;
    const gs = this._garden();
    const crops = REFINE_CONFIG.UNLOCK.crops;
    for (const key in crops) {
      if (!gs || (gs.state.crops[key] || 0) < crops[key]) return false;
    }
    const ores = REFINE_CONFIG.UNLOCK.ores;
    for (const key in ores) {
      const r = REFINED_BY_KEY['refine_' + key];
      if (!r || this.getStock(r.type) < ores[key]) return false;
    }
    return true;
  }

  // 一次性解锁离心提炼机：扣猫草 + 园艺材料 + 原矿
  unlockRefinery() {
    if (!this.canUnlockRefinery()) return { ok: false, reason: '条件未满足' };
    const gs = this._garden();
    const cs = this.gm.cosmeticSys;
    this.gm.score -= REFINE_CONFIG.UNLOCK.catnip;
    if (this.gm.events) this.gm.events.emit('scoreChanged', this.gm.score);
    const crops = REFINE_CONFIG.UNLOCK.crops;
    for (const key in crops) {
      if (!this.gm.godMode) {
        gs.state.crops[key] = (gs.state.crops[key] || 0) - crops[key];
        if (cs && cs.removeMaterial) cs.removeMaterial(key, crops[key]);
      }
    }
    const ores = REFINE_CONFIG.UNLOCK.ores;
    for (const key in ores) {
      const r = REFINED_BY_KEY['refine_' + key];
      if (r && !this.gm.godMode) this._stock[r.type] = (this._stock[r.type] || 0) - ores[key];
    }
    this.refinery.unlocked = true;
    if (this.gm.save) this.gm.save();
    return { ok: true, lines: REFINE_CONFIG.DIALOGUE_UNLOCK.slice() };
  }

  // ============ 存档支持 ============

  getAllState() {
    return {
      currentLayer: this.currentLayer,
      maxLayerUnlocked: this.maxLayerUnlocked,
      timeSpent: this.timeSpent.slice(),   // 每层停留秒数(时间权重)
      totalProduced: { ...this._totalProduced },
      stock: { ...this._stock },           // 16 种原矿库存
      refined: { ...this._refined },       // 16 种精炼矿材库存
      refinery: {                          // 离心提炼机(解锁状态 + 当前批次)
        unlocked: !!this.refinery.unlocked,
        job: this.refinery.job ? { ...this.refinery.job } : null,
      },
      idleAnchorMs: this._idleAnchorMs,    // 挂机结算锚点(上次离开挖矿界面的时间戳)
      exchangeCooldown: this._exchangeCooldown,
      pickTierLevel: this.pickTierLevel,   // 镐力档位(P0)
      hiredMiners: this.hiredMiners,       // 已雇矿工数(放置玩法)
      minerCountForMigration: this._activeMiners(),
    };
  }

  setLoadedState(data) {
    if (!data) return;
    this.currentLayer = Math.min(Math.max(0, data.currentLayer || 0), MINE_LAYERS.length - 1);
    this.maxLayerUnlocked = Math.min(Math.max(0, data.maxLayerUnlocked || 0), MINE_LAYERS.length - 1);
    this._exchangeCooldown = data.exchangeCooldown || 0;
    // 镐力档位(老存档无此键 → 回退到 1 档木镐)
    const tier = parseInt(data.pickTierLevel, 10);
    this.pickTierLevel = isFinite(tier) && tier >= 1 && tier <= PICK_TIERS.length ? tier : 1;
    this._tapCooldown = 0;
    // 已雇矿工数(老存档无此键 → 用旧版矿工数迁移)
    const hired = data.hiredMiners != null ? parseInt(data.hiredMiners, 10) : (data.minerCountForMigration || 0);
    this.hiredMiners = isFinite(hired) ? Math.min(Math.max(0, hired), MINER_HIRE.MAX_MINERS) : 0;
    // 分钟计时/点击计数/挖矿倒计时均为运行时态，读档后归零
    this._tapsThisMinute = 0;
    this._minuteAccum = 0;
    this._digTimer = 0;

    // 每层停留时间(老存档缺省 → 全 0)
    this.timeSpent = MINE_LAYERS.map(() => 0);
    if (Array.isArray(data.timeSpent)) {
      MINE_LAYERS.forEach((l) => {
        const v = parseFloat(data.timeSpent[l.layer]);
        this.timeSpent[l.layer] = isFinite(v) && v > 0 ? v : 0;
      });
    }

    // 棋盘不持久化：每层按当前权重重新生成
    this._meta = [];
    this._layers = [];
    MINE_LAYERS.forEach((l) => this.generateBoard(l.layer));

    // 累计产出
    this._totalProduced = {};
    MINERALS.forEach((m) => { this._totalProduced[m.type] = 0; });
    if (data.totalProduced) {
      Object.keys(data.totalProduced).forEach((t) => {
        this._totalProduced[parseInt(t, 10)] = data.totalProduced[t] || 0;
      });
    }

    // 按矿种库存(老存档无此键 → 全 0)
    this._stock = {};
    MINERALS.forEach((m) => { this._stock[m.type] = 0; });
    if (data.stock) {
      Object.keys(data.stock).forEach((t) => {
        const v = parseFloat(data.stock[t]);
        if (isFinite(v) && v > 0) this._stock[parseInt(t, 10)] = v;
      });
    }

    // 精炼矿材(老存档无此键 → 全 0)
    this._refined = {};
    MINERALS.forEach((m) => { this._refined[m.type] = 0; });
    if (data.refined) {
      Object.keys(data.refined).forEach((t) => {
        const v = parseFloat(data.refined[t]);
        if (isFinite(v) && v > 0) this._refined[parseInt(t, 10)] = v;
      });
    }

    // 离心提炼机(老存档无此键 → 未解锁、空闲)
    const ref = data.refinery || null;
    this.refinery = {
      unlocked: !!(ref && ref.unlocked),
      job: (ref && ref.job && ref.job.endAt) ? { ...ref.job } : null,
    };

    // 老存档迁移：通用矿物值(mineralValue)按当前层汇率一次性折算成猫草补发
    const legacyValue = parseFloat(data.mineralValue);
    if (isFinite(legacyValue) && legacyValue > 0) {
      const rate = (MINE_LAYERS[this.currentLayer] || MINE_LAYERS[0]).exchangeRate;
      const catgrass = Math.floor(legacyValue * rate);
      if (catgrass > 0 && this.gm && this.gm._addScore) this.gm._addScore(catgrass);
    }

    // 挂机结算锚点：老存档无此键 → 设为当前时间(避免把"从 epoch 至今"误算成挂机时长)
    const anchor = parseInt(data.idleAnchorMs, 10);
    this._idleAnchorMs = isFinite(anchor) && anchor > 0 ? anchor : Date.now();
    this._mineOpen = false; // 读档后面板默认关闭(由场景按实际打开态同步)
    this._lastIdleResult = null;
  }

  // 完全重置(GameManager.reset 调用)
  fullReset() {
    this._resetState();
    this.generateBoard(0);
  }

  // 闭关转生：清空本周目矿层进度，但保留背包材料与提炼机解锁
  //   · 保留：原矿库存 _stock、精炼矿材 _refined、累计产出统计、提炼机 unlocked
  //   · 重置：矿层/镐力/矿工/点击计数/吸附锚点；进行中的提炼批次全额返料
  rebirthReset() {
    if (this.refinery && this.refinery.job) this.cancelRefine();
    const stock = this._stock;
    const refined = this._refined;
    const total = this._totalProduced;
    const refineryUnlocked = !!(this.refinery && this.refinery.unlocked);
    this._resetState();
    this._stock = stock || {};
    this._refined = refined || {};
    this._totalProduced = total || {};
    // 防御：老存档可能缺字段，补齐后再写回
    MINERALS.forEach((m) => {
      if (!isFinite(this._stock[m.type])) this._stock[m.type] = 0;
      if (!isFinite(this._refined[m.type])) this._refined[m.type] = 0;
    });
    this.refinery.unlocked = refineryUnlocked;
    this._idleAnchorMs = Date.now();
    this.generateBoard(0);
  }
}

// 最深层深矿变体的显示名(星核神石/星核秘矿)：仅在 UI 展示层处理，不改 MINERALS 定义。

module.exports = { MineralSystem };
