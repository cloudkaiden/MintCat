// ============================================================
// 太空场景 (OuterSpaceScene.js)
// ------------------------------------------------------------
// 内容：深蓝太空背景 + 中央喵星球 + 三枚入口图标
//       · 右上暹罗猫头星球 → 矿产 overlay(暹罗王子 type=5 解锁)
//       · 底部喵喵交易中心(老板猫 type=6 解锁) → 交易 overlay
//       · 底部喵星球乐园(魔法猫咪 type=8 解锁) → 小游戏大厅(见 outer/parkPanel.js)
//       右下火箭 → 返回主场景
// 原则：所有面板"点击入口后再展开"，不直接铺在喵星球界面上。
// 矿产系统：见 src/MineralSystem.js，数据/布局在 config.js 调整。
// 布局与颜色可在 src/config.js 的 LAYOUT_OUTER / LAYOUT_TRADE / LAYOUT_MINERAL / COLORS 中调整。
// ============================================================
const { COLORS, LAYOUT_OUTER, LAYOUT, LAYOUT_MINERAL, LAYOUT_TRADE, LAYOUT_EXCHANGE, LAYOUT_REFINE,
  TRADE_CONFIG, MINERALS, MINE_LAYERS, MINE_MATCH_TUNING, DESIGN_W, DESIGN_H, COSMETIC_ITEMS, COSMETIC_RARITY,
  REFINE_CONFIG, REFINED_MATERIALS, REFINED_BY_KEY, fontPx } = require('../config');
const { hitRect } = require('../input');
const { fmtBtn } = require('../format');
const { FONT_TABLE } = require('../assets');
const { MineralSystem } = require('../MineralSystem');
const { SaveSystem } = require('../SaveSystem');
const { RewardFx } = require('../RewardFx');
const { drawGuide } = require('../GuideSystem');

// 棋盘格素材的"实体区"源矩形 [x, y, w, h]（单位：素材像素，mineui 素材为 176×176）。
// 素材卡片本体四周自带透明留白，只有把这部分精确铺满整格才能做到无缝拼接；
// 若重新导出/替换 mineui/card_cell.png、cell_empty.png，需同步更新这两个数值。
const MINE_TILE_SRC = {
  card: [1, 1, 174, 174],    // card_cell：奶油卡片实体(含描边)
  dirt: [1, 3, 174, 170],    // cell_empty：土块(焦糖圆角块)
};
// 底部按钮素材的"实体区"源矩形 [x, y, w, h]（单位：素材像素，三张按钮图为 420×224）。
// 牌面在画布中垂直居中、上下留透明余量；按实体区拉伸铺满按钮矩形，牌面才能正好落在按钮内。
// 若替换 mineui/btn_*.png，需同步更新这三个数值。
const MINE_PLATE_SRC = {
  'mineui/btn_drill':    [0, 41, 420, 142],
  'mineui/btn_hire':     [0, 52, 420, 120],
  'mineui/btn_exchange': [0, 53, 420, 117],
};
// 按钮单行主标签直接用牌面中央(大字号 + 奶油描边，压过猫爪徽记)
// 横条素材(capsule_info / card_pick)的"实体区"源矩形 [x, y, w, h]。
// 条体满幅导出，直接用整张图铺满横条矩形即可让文字落在条内。
const MINE_BAR_SRC = {
  'mineui/capsule_info': [0, 0, 1320, 88],
  'mineui/card_pick':    [0, 0, 1320, 192],
};

// 太空场景三枚入口图标的点击特效时长(秒)：弹跳 + 扩散环
const ICON_FX_DURATION = 0.36;

// 矿物需求数值的紧凑格式：≥1000 用 K/M，且只在 <10 时保留一位小数。
// 矿物信息面板一行要放下「两种矿物图标 + 拥有/需求」，比 src/format.js 的 fmtBtn 更短
// (如 1.2K / 120K / 12M)，否则两枚需求条会超出面板宽度。
function fmtCompact(n) {
  const v = Math.floor(n || 0);
  if (v >= 1000000) { const m = v / 1000000; return (m < 10 ? m.toFixed(1) : String(Math.round(m))) + 'M'; }
  if (v >= 1000) { const k = v / 1000; return (k < 10 ? k.toFixed(1) : String(Math.round(k))) + 'K'; }
  return String(v);
}

class OuterSpaceScene {
  constructor(switchScene) {
    this.switchScene = switchScene;
    // 获取矿产系统单例(game.js 已初始化)
    this.mineralSys = MineralSystem.Instance || new MineralSystem(null);
    this.mineralOpen = false; // 矿产界面是否打开
    this.tradeOpen = false;   // 交易中心界面是否打开
    this.placeholder = null;  // 乐园占位弹窗
    this.tip = null;         // 锁定/不可用提示气泡 { text, t }
    this.tradeHint = null;    // 交易面板内"即将开放"提示 { text, t }
    this.mineFloat = null;   // 主动挖矿的飘字反馈 { text, x, y, t, max }
    this.mineFx = null;      // 主动挖矿的 fx_hit 星爆反馈 { x, y, t, max }
    this.mineAnimT = 0;      // 矿工立绘摆动用的累计时间
    // 三消动画态
    this.mineClearAnim = null;   // 本次消除组动画 { cells:[{r,c}], t, max }
    this.mineShake = null;       // 无效交换抖动 { r, c, t, max }
    this.mineFlashes = [];       // 连锁/矿工动作的瞬时闪光 [{ cells:[{r,c}], t, max, miss }]
    this.minerTarget = null;     // 矿工动作时立绘短暂移动到目标组 { r, c, t, max }
    // 玩家交换三消态(手势：按下选中/拖动预览 → 松手才结算交换)
    this.mineSel = null;         // 当前选中的格子 { r, c }
    this.mineSwapAnim = null;    // 交换位移动画 { a:{r,c}, b:{r,c}, t, max }(矿工动作使用)
    this.mineFailFlash = null;   // 交换无效/矿工失手的红闪 { cells:[{r,c}], t, max, delay }
    this.mineFall = null;        // 消除后的落下动画 { t, max, fall:[每格下落行数] }(矿工动作使用)
    // 玩家手势：按住只预览，松手那一刻才真正交换/消除
    this.mineDrag = null;        // { anchor, cur, dir, p, moved, x0, y0 }
    // 松手后的分阶段演出：交换对穿 → 消除爆裂 → 重力落下(数据已结算，这里只放动画)
    this.mineSeq = null;         // { t, swapDur, popDur, fallDur, steps, gain, boardBefore, boardAfterSwap, finalBoard }
    // 交换失败演出：先滑出 → 抖动 → 回退到原位（全程锁输入，数据未改变）
    this.mineFailAnim = null;    // { a, b, t, max }
    // 奖励演出层(粒子/光圈/弹跳飘字/横幅)：三消与按钮领奖共用
    this.fx = new RewardFx();
    // 按钮按压反馈：{ key, t, max }，t 越接近 max 表示"按得越深"，绘制时缩放+高亮
    this.btnPress = null;
    this.pressedKey = null;      // 当前手指按住中的按钮 key(按住期间持续反馈)
    // 矿层上拉条(底部弹出的矿层列表)：0=收起 1=展开；drag=上拉/下拉手势
    this.layerSheetOpen = false;
    this.layerSheetAnim = 0;
    this.layerSheetDrag = null;  // { y0, moved, mode: 'open'|'close' }
    // 矿工失手气泡：在"点错的位置"弹出文案 { text, x, y, t, max }
    this.mineBubble = null;
    // 太空场景三枚入口图标(矿洞/交易/乐园)的点击特效计时，秒；0 表示无特效
    this.iconFx = { mine: 0, trade: 0, park: 0 };
    // 喵星球乐园(小游戏大厅)：parkGame 为进行中的玩法，parkResult 为结算卡
    this.parkOpen = false;
    this.parkGame = null;
    this.parkResult = null;
    this.parkHint = null;   // 大厅提示气泡 { text, t }
    this.parkAnimT = 0;
    // 秘密地下室(乐园第 4 摊位)：魔法喵聚集地 / 魔法学院传送门
    this.parkBasement = null;      // 地下室界面 { t } | null
    this.parkBasementAsk = null;   // 魔法转生确认 { t } | null
    // 兑换二级面板(按矿种兑换本层两种原矿)
    this.exchangeOpen = false;
    // 离心提炼面板：选中的矿种 key(gem_*/metal_*)、份数、完成提示
    this.refineOpen = false;
    this.refineSel = null;
    this.refinePortions = 1;
    this.refineHint = null;   // { text, t }
    this._panelPrev = {};   // 面板开合埋点：上一帧的打开状态
  }

  enter() {
    const _gmEnter = this._gm();
    if (_gmEnter && _gmEnter.analytics) _gmEnter.analytics.track('scene_enter', { scene: 'outer' });
    // 主场景"外观背包空态→喵星交易中心"入口带来的直达标记：进入后直接展开交易面板
    const gm = this._gm();
    if (gm && gm.pendingOuterOpen === 'trade') {
      gm.pendingOuterOpen = null;
      this.tradeOpen = true;
      if (gm.guideSys) gm.guideSys.trigger('trade');
    } else if (gm && gm.pendingOuterOpen === 'basement') {
      // 魔法来客教程面板「前往」直达：展开乐园摊位并打开地下室门
      gm.pendingOuterOpen = null;
      if (typeof this._openPark === 'function') this._openPark();
      if (typeof this._openMagicBasement === 'function') this._openMagicBasement();
    }
    // 首次进入喵星：矿洞三消玩法说明
    if (gm && gm.guideSys) gm.guideSys.trigger('mine');
    // 第二周目：提醒玩家喵星乐园的秘密地下室已经打开(解锁魔法世界前，每次进喵星都提一句)
    const rbTip = gm && gm.rebirthSys;
    if (rbTip && typeof rbTip.isMagicWorldUnlocked === 'function' && !rbTip.isMagicWorldUnlocked()
      && rbTip.getRebirths() >= 1 && rbTip.currentWorld() !== 'magic') {
      this._showTip('喵星乐园的秘密地下室打开了 · 去和魔法喵聊聊');
    }
    this.iconFx = { mine: 0, trade: 0, park: 0 };
  }
  // 退出场景时清掉一切界面态：面板/弹窗/提示气泡。
  // tip 倒计时依赖 update(dt)，退出后不再推进，不清会原样残留到下次进入
  exit() {
    const _gmExit = this._gm();
    if (_gmExit && _gmExit.analytics) _gmExit.analytics.track('scene_exit', { scene: 'outer' });
    this.mineralOpen = false;
    this.tradeOpen = false;
    this.exchangeOpen = false;
    this.refineOpen = false;
    this.refineSel = null;
    this.refinePortions = 1;
    this.refineHint = null;
    this.placeholder = null;
    this.tip = null;
    this.tradeHint = null;
    this.mineFloat = null;
    this.mineFx = null;
    this.mineClearAnim = null;
    this.mineShake = null;
    this.mineFlashes = [];
    this.minerTarget = null;
    this.mineSel = null;
    this.mineSwapAnim = null;
    this.mineFailFlash = null;
    this.mineFall = null;
    this.mineDrag = null;
    this.mineSeq = null;
    this.mineFailAnim = null;
    this.fx.clear();
    this.layerSheetOpen = false;
    this.layerSheetAnim = 0;
    this.layerSheetDrag = null;
    this.mineBubble = null;
    this.btnPress = null;
    this.pressedKey = null;
    this.iconFx = { mine: 0, trade: 0, park: 0 };
    this.parkOpen = false;
    this.parkGame = null;
    this.parkResult = null;
    this.parkHint = null;
    this.parkBasement = null;
    this.parkBasementAsk = null;
    this.parkBasementTalk = null;
    // 离开场景 → 矿洞面板视为关闭(挂机结算从此刻起算)
    if (this.mineralSys && this.mineralSys.setMineOpen) this.mineralSys.setMineOpen(false);
  }

  // 喵星球各 overlay 的开合埋点(单点检测，避免散落在每个按钮分支)
  _trackPanels() {
    const gm = this._gm();
    const a = gm && gm.analytics;
    if (!a) return;
    const map = {
      mine: 'mineralOpen', trade: 'tradeOpen', park: 'parkOpen', mine_layers: 'layerSheetOpen',
    };
    Object.keys(map).forEach((name) => {
      const open = !!this[map[name]];
      const prev = !!this._panelPrev[name];
      if (open === prev) return;
      this._panelPrev[name] = open;
      a.track(open ? 'system_open' : 'system_close', { system: name });
    });
  }

  // 提示气泡倒计时(由 game.js 主循环驱动)
  update(dt) {
    this._trackPanels();
    this.mineAnimT += dt;
    // 入口图标点击特效计时
    if (this.iconFx) {
      Object.keys(this.iconFx).forEach((k) => {
        if (this.iconFx[k] > 0) this.iconFx[k] = Math.max(0, this.iconFx[k] - dt);
      });
    }
    // 乐园打开时：只推进小游戏逻辑(矿洞/交易均已关闭)
    if (this.parkOpen) {
      this._updatePark(dt);
      return;
    }
    if (this.tip) {
      this.tip.t -= dt;
      if (this.tip.t <= 0) this.tip = null;
    }
    if (this.tradeHint) {
      this.tradeHint.t -= dt;
      if (this.tradeHint.t <= 0) this.tradeHint = null;
    }
    // 提炼提示倒计时 + 提炼完成结算(面板打开时按帧检查)
    if (this.refineHint) {
      this.refineHint.t -= dt;
      if (this.refineHint.t <= 0) this.refineHint = null;
    }
    if (this.refineOpen && this.mineralSys && this.mineralSys.settleRefine) {
      const done = this.mineralSys.settleRefine();
      if (done) {
        const ref = REFINED_BY_KEY['refine_' + done.oreKey];
        const line = REFINE_CONFIG.DIALOGUE_DONE[Math.floor(Math.random() * REFINE_CONFIG.DIALOGUE_DONE.length)];
        this.refineHint = { text: (ref ? ref.name : '') + ' ×' + done.portions + ' 入库！' + line, t: 3.2 };
        const gm = this.mineralSys.gm;
        if (gm) SaveSystem.save(gm);
      }
    }
    if (this.mineFloat) {
      this.mineFloat.t -= dt;
      if (this.mineFloat.t <= 0) this.mineFloat = null;
    }
    if (this.mineBubble) {
      this.mineBubble.t -= dt;
      if (this.mineBubble.t <= 0) this.mineBubble = null;
    }
    // 矿层列表的上拉/下拉动画(0↔1)
    if (this.layerSheetAnim !== (this.layerSheetOpen ? 1 : 0)) {
      const target = this.layerSheetOpen ? 1 : 0;
      const step = dt * 6;
      this.layerSheetAnim = this.layerSheetAnim < target
        ? Math.min(target, this.layerSheetAnim + step)
        : Math.max(target, this.layerSheetAnim - step);
    }
    if (this.mineFx) {
      this.mineFx.t -= dt;
      if (this.mineFx.t <= 0) this.mineFx = null;
    }
    // 三消动画推进
    if (this.mineClearAnim) {
      this.mineClearAnim.t -= dt;
      if (this.mineClearAnim.t <= 0) this.mineClearAnim = null;
    }
    if (this.mineShake) {
      this.mineShake.t -= dt;
      if (this.mineShake.t <= 0) this.mineShake = null;
    }
    if (this.minerTarget) {
      this.minerTarget.t -= dt;
      if (this.minerTarget.t <= 0) this.minerTarget = null;
    }
    if (this.mineFailFlash) {
      if (this.mineFailFlash.delay > 0) this.mineFailFlash.delay -= dt;
      else this.mineFailFlash.t -= dt;
      if (this.mineFailFlash.t <= 0) this.mineFailFlash = null;
    }
    if (this.mineSwapAnim) {
      this.mineSwapAnim.t -= dt;
      if (this.mineSwapAnim.t <= 0) this.mineSwapAnim = null;
    }
    if (this.mineFall) {
      this.mineFall.t -= dt;
      if (this.mineFall.t <= 0) this.mineFall = null;
    }
    // 松手后的分阶段演出 + 失败回退演出
    this._updateMineSeq(dt);
    if (this.mineFailAnim) {
      this.mineFailAnim.t -= dt;
      if (this.mineFailAnim.t <= 0) this.mineFailAnim = null;
    }
    // 奖励演出层(粒子/光圈/飘字/横幅)
    this.fx.update(dt);
    // 按钮按压反馈回弹
    if (this.btnPress) {
      this.btnPress.t -= dt;
      if (this.btnPress.t <= 0) this.btnPress = null;
    }
    // 面板关闭(异常路径)时清掉选中态
    if (!this.mineralOpen) { this.mineSel = null; this.mineDrag = null; }
    if (this.mineFlashes.length) {
      this.mineFlashes.forEach((f) => {
        if (f.delay > 0) f.delay -= dt;
        else f.t -= dt;
      });
      this.mineFlashes = this.mineFlashes.filter((f) => f.t > 0);
    }
    // 消费矿工自动动作产生的动画步骤(挂机消除表演)：与玩家消除走同一套动画
    //   成功 → 主消组播"消除+落下"动效，连锁组播闪光；失败 → 抖动 + 红闪(概率选错)
    //   玩家自己的一手演出期间先不消费，避免两套动画叠在同一块棋盘上
    if (this.mineralSys && typeof this.mineralSys.drainSteps === 'function' && !this._mineBusy()) {
      const g = LAYOUT_MINERAL.grid;
      this.mineralSys.drainSteps().forEach((s) => {
        const cells = s.cells || [];
        if (!cells.length) return;
        const p0 = cells[0];
        const cx = g.x + p0.c * (g.cellW + g.gap) + g.cellW / 2;
        const cy = g.y + p0.r * (g.cellH + g.gap) + g.cellH / 2;
        // 矿工要动棋盘了 → 玩家的选中格作废
        this.mineSel = null;
        // 交换位移(成功=真的交换过去；失败=演一次换错再弹回)
        if (s.swap && s.chain === 0) this.mineSwapAnim = { a: s.swap.a, b: s.swap.b, t: 0.16, max: 0.16 };
        if (s.failed) {
          // 矿工失手：在"换错的位置"抖一下 + 红闪 + 弹一句气泡(走神/迷路/死胡同)
          this.mineShake = { r: p0.r, c: p0.c, t: 0.4, max: 0.4 };
          this.mineFailFlash = { cells: cells.map((p) => ({ r: p.r, c: p.c })), t: 0.4, max: 0.4 };
          this.mineBubble = {
            text: s.bubble || '矿工走神了…',
            x: cx, y: cy - 34, t: 1.3, max: 1.3,
          };
        } else if (s.chain === 0) {
          // 主消组：消除缩放淡出 + 落下补位 + 星爆 + 少量金色碎屑
          this.mineClearAnim = { cells, t: 0.2, max: 0.2 };
          if (s.fall) this.mineFall = { t: 0.3, max: 0.3, fall: s.fall };
          this.mineFx = { x: cx, y: cy, t: 0.45, max: 0.45 };
          cells.forEach((p) => {
            const c = this._mineCellCenter(p.r, p.c);
            this.fx.burst(c.x, c.y, {
              count: 3, colors: ['#FFE7A3', '#FFF8DC'], speed: 110, size: 4,
              life: 0.4, gravity: 200, shape: 'star',
            });
          });
        } else {
          // 连锁组：闪光
          this.mineFlashes.push({ cells, t: 0.35, max: 0.35 });
        }
        if (s.miner) this.minerTarget = { r: p0.r, c: p0.c, t: 0.6, max: 0.6 };
      });
    }
    // 面板开/关状态同步：单例维护"是否在挖矿界面"，关闭时按挂机口径结算
    if (this.mineralSys && typeof this.mineralSys.isMineOpen === 'function') {
      if (this.mineralSys.isMineOpen() !== this.mineralOpen) {
        const idle = this.mineralSys.setMineOpen(this.mineralOpen);
        if (idle && idle.gain > 0) this._showIdleFloat(idle.gain, idle.breakdown);
      }
    }
  }

  // 挂机结算飘字提示(进入矿洞面板时展示离开期间矿工的产出)
  // 不写笼统的"矿工挂机 +N"，而是按矿种逐条飘"图标 + 矿名 + 数量"。
  _showIdleFloat(gain, breakdown) {
    const g = LAYOUT_MINERAL.grid;
    const cx = DESIGN_W / 2;
    const cy = g.y + (g.rows * (g.cellH + g.gap)) / 2 - 20;
    const list = Object.keys(breakdown || {})
      .map((t) => ({ type: parseInt(t, 10), gain: breakdown[t] }))
      .filter((e) => Math.round(e.gain) >= 1)
      .sort((a, b) => b.gain - a.gain)
      .slice(0, 3);
    if (!list.length) {
      this.mineFloat = {
        text: '矿工挂机 +' + fmtBtn(gain), x: cx, y: cy, t: 1.4, max: 1.4,
      };
      return;
    }
    this.fx.banner('矿工挂机收益', {
      x: cx, y: g.y + 150, color: '#FFE7A3', size: 26, life: 1.6,
      sub: '离开期间共带回 ' + fmtBtn(gain) + ' 个原矿', subColor: 'rgba(255,248,234,0.9)',
    });
    const lineH = 40;
    list.forEach((e, i) => {
      const m = MINERALS.find((x) => x.type === e.type);
      const dy = list.length <= 1 ? 0 : (i - (list.length - 1) / 2) * lineH;
      this.fx.float((m ? m.name : '原矿') + ' +' + fmtBtn(Math.round(e.gain)), cx, cy + dy, {
        color: COLORS.mineralOutput, size: 30, life: 1.5, rise: 46,
        iconKey: m ? m.img : null, iconSize: 28,
      });
    });
  }

  // 玩家一手交换的演出/回退是否正在进行（期间锁住棋盘输入，防止连点打断）
  _mineBusy() {
    return !!(this.mineSeq || this.mineFailAnim || this.mineSwapAnim);
  }

  // 松手后的分阶段演出：①交换对穿(0.16s) ②消除爆裂(0.22s) ③重力落下(0.3s)
  // 数据在 swapCells 内已一次性结算，这里只按阶段切换"显示用的棋盘快照"
  _updateMineSeq(dt) {
    const s = this.mineSeq;
    if (!s) return;
    s.t += dt;
    const swapEnd = s.swapDur;
    const popEnd = swapEnd + s.popDur;
    const total = popEnd + s.fallDur;
    if (!s.popped && s.t >= swapEnd) {
      s.popped = true;
      this._minePopFx(s);
    }
    if (!s.fell && s.t >= popEnd) {
      s.fell = true;
      for (let i = 1; i < s.steps.length; i++) {
        this.mineFlashes.push({
          cells: s.steps[i].cells, t: 0.4, max: 0.4, delay: 0.1 * (i - 1),
        });
      }
      if (s.steps.length > 1) {
        const g = LAYOUT_MINERAL.grid;
        this.fx.banner('连锁 ×' + s.steps.length, {
          x: DESIGN_W / 2, y: g.y + 206, color: '#9BFFD9', size: 28, life: 1.0,
          sub: '消除越多，产出越高', subColor: 'rgba(255,248,234,0.9)',
        });
        // 第一波已在消除阶段飘过数字；连锁只飘"新增"部分，避免同一个总量飘两次。
        // 泥土本身零产出：第一波没有数字，连锁带出的矿物数字就落在这里，归属清晰。
        const cc = s.steps[1].cells;
        if (cc.length) {
          let x = 0, y = 0;
          cc.forEach((p) => { const q = this._mineCellCenter(p.r, p.c); x += q.x; y += q.y; });
          this._mineGainFloats(s, 1, s.steps.length - 1, x / cc.length, y / cc.length, {
            prefix: '连锁 ', size: 28, life: 0.95, rise: 56, color: '#9BFFD9',
          });
        }
      }
    }
    if (s.t >= total) this.mineSeq = null;
  }

  // 某一波消除折算到"实际入袋"的产出(总 gain 已含暹罗倍率，按 rawGain 比例摊到每波)
  _mineSeqGain(s, fromIdx) {
    if (!s || !s.steps.length) return 0;
    const k = s.rawGain > 0 ? s.gain / s.rawGain : 1;
    let sum = 0;
    for (let i = Math.max(0, fromIdx); i < s.steps.length; i++) sum += (s.steps[i].gain || 0) * k;
    return sum;
  }

  // 按矿种拆分数值飘字：图标 + 矿名 + 数量（例：🟧 橘琥珀 +12），
  // 让玩家一眼看出"这次到底多了哪种矿"，而不是笼统的一个"原矿 +N"。
  // s: mineSeq；fromIdx..toIdx: 累计哪几波(0=第一波，1..=连锁)；cx/cy: 飘字落点(多矿种时纵向错开)
  _mineGainFloats(s, fromIdx, toIdx, cx, cy, opt) {
    const o = opt || {};
    if (!s || !s.steps || !s.steps.length) return;
    const k = s.rawGain > 0 ? s.gain / s.rawGain : 1;
    const sumByType = {};
    const from = Math.max(0, fromIdx);
    const to = Math.min(s.steps.length - 1, toIdx == null ? s.steps.length - 1 : toIdx);
    for (let i = from; i <= to; i++) {
      const b = s.steps[i].breakdown || {};
      Object.keys(b).forEach((t) => { sumByType[t] = (sumByType[t] || 0) + b[t] * k; });
    }
    // 只保留四舍五入后 ≥1 的矿种；数量多时最多展示 3 条(避免糊屏)，多余的并入"等"
    const list = Object.keys(sumByType)
      .map((t) => ({ type: parseInt(t, 10), gain: sumByType[t] }))
      .filter((e) => Math.round(e.gain) >= 1)
      .sort((a, b) => b.gain - a.gain)
      .slice(0, 3);
    if (!list.length) return;
    const size = o.size == null ? 30 : o.size;
    const lineH = size + Math.round(size * 0.35);
    list.forEach((e, i) => {
      const m = MINERALS.find((x) => x.type === e.type);
      const dy = list.length <= 1 ? 0 : (i - (list.length - 1) / 2) * lineH;
      this.fx.float((o.prefix || '') + (m ? m.name : '原矿') + ' +' + fmtBtn(Math.round(e.gain)),
        cx, cy + dy, {
          color: o.color || COLORS.mineralOutput,
          size, life: o.life == null ? 1.0 : o.life,
          rise: o.rise == null ? 62 : o.rise,
          iconKey: m ? m.img : null,
          iconSize: Math.round(size * 0.95),
        });
    });
  }

  // 消除瞬间的正反馈：金屑粒子 + 光圈 + 弹跳飘字；纯泥土则只冒灰色尘雾、不显示任何数字
  _minePopFx(s) {
    const cells = (s.steps[0] && s.steps[0].cells) || [];
    if (!cells.length) return;
    let cx = 0, cy = 0;
    cells.forEach((p) => {
      const c = this._mineCellCenter(p.r, p.c);
      cx += c.x; cy += c.y;
    });
    cx /= cells.length; cy /= cells.length;
    // 纯泥土消除：本身零产出，只冒尘雾；若连锁顺带带出矿物，数字会在落下阶段单独飘出
    if (s.dirtOnly) {
      cells.forEach((p) => {
        const c = this._mineCellCenter(p.r, p.c);
        this.fx.burst(c.x, c.y, {
          count: 6, colors: ['#C9A882', '#A98962', '#E2CCA9'], speed: 78,
          size: 6, life: 0.5, gravity: 110, shape: 'dust',
        });
      });
      this.fx.ring(cx, cy, { color: 'rgba(201,174,146,0.8)', r0: 14, r1: 84, life: 0.42, width: 3 });
      this.fx.float('泥土清空', cx, cy, { color: '#D8C2A6', size: 26, life: 0.8, rise: 40 });
      return;
    }
    if (s.gain <= 0) return;
    // 有产出：每格金屑 + 组中心双光圈 + 大号弹跳数字
    const gold = ['#FFE7A3', '#FFC94D', '#FFF8DC', '#9BFFD9'];
    cells.forEach((p) => {
      const c = this._mineCellCenter(p.r, p.c);
      this.fx.burst(c.x, c.y, {
        count: 8, colors: gold, speed: 200, size: 6, life: 0.62,
        gravity: 260, shape: 'star',
      });
    });
    this.fx.ring(cx, cy, { color: '#FFE7A3', r0: 26, r1: 168, life: 0.5, width: 6 });
    this.fx.ring(cx, cy, { color: 'rgba(155,255,217,0.95)', r0: 10, r1: 104, life: 0.38, width: 3 });
    // 只飘这一波(第一波)的产出，按矿种分别飘"图标 + 矿名 + 数量";
    // 连锁的新增产出由 _updateMineSeq 在落下阶段单独飘，不会重复计数。
    this._mineGainFloats(s, 0, 0, cx, cy, { size: 32, life: 1.0, rise: 64 });
    // 4 格以上额外弹一条横幅，把"多消 = 高收益"讲清楚
    if (cells.length >= 4) {
      this.fx.banner(cells.length >= 5 ? '超能消除！' : '四连消！', {
        x: DESIGN_W / 2, y: LAYOUT_MINERAL.grid.y + 190,
        color: '#FFC94D', size: 30, life: 0.9,
        sub: cells.length + ' 格 · 连消加成', subColor: '#FFF8DC',
      });
    }
  }

  // 取 GameManager(单例；极端早期可能为 null，调用方需判空)
  _gm() { return this.mineralSys ? this.mineralSys.gm : null; }

  draw(ctx, images) {
    this._lastImages = images; // 供 _drawPanelHelp 等无 images 入参的绘制方法取新UI素材
    // 1. 喵星背景图(9:16 cover 铺满：紫金星云+薄荷粉星球)；缺失时深紫兜底
    this._drawCover(ctx, images['scenes/meowstar'], COLORS.outerBg);

    // 2. 顶部居中标题 "喵星"(星黄白，在纯星空区)
    const t = LAYOUT_OUTER.title;
    this._text(ctx, t.text, DESIGN_W / 2, t.y, t.fontSize, COLORS.starTitle, 'center', 'top');

    // 3. 右上"暹罗矿洞"星球图标(挖矿入口)
    this._drawMinePad(ctx, images);

    // 4. 底部交易中心/乐园入口卡片(按猫咪持有数显示解锁态)
    this._drawEntries(ctx, images);

    // 5. 右下角返回火箭(圆形深色底衬+金环，在星云上可辨)
    const r = LAYOUT.rocket;
    const rc = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    ctx.beginPath();
    ctx.arc(rc.x, rc.y, r.w / 2 + 6, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.rocketPadBg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,214,120,0.45)';
    ctx.stroke();
    if (images['scenes/rocket']) {
      ctx.drawImage(images['scenes/rocket'], r.x, r.y, r.w, r.h);
    } else {
      this._text(ctx, '返回', r.x + r.w / 2, r.y + r.h / 2, 20, COLORS.starTitle, 'center', 'middle', FONT_TABLE.button);
    }

    // 6. 锁定/不可用提示气泡
    if (this.tip) this._drawTip(ctx, this.tip.text);

    // 7. 全屏 overlay(点击入口后展开；乐园 > 矿产 > 交易 > 弹窗)
    if (this.parkOpen) {
      this._drawPark(ctx, images);
    } else if (this.mineralOpen) {
      this._drawMineralOverlay(ctx, images);
    } else if (this.tradeOpen) {
      this._drawTradeOverlay(ctx, images);
    }
    if (!this.parkOpen && this.placeholder && this.placeholder.active) {
      this._drawPlaceholder(ctx, images);
    }

    // 8. 新手引导(首次进矿洞/交易/乐园的玩法说明)：最上层，阅读期间独占输入
    const gmGuide = this._gm();
    if (gmGuide && gmGuide.guideSys && gmGuide.guideSys.current()) {
      drawGuide(ctx, gmGuide.guideSys, FONT_TABLE.title);
    }
  }

  // 背景图 cover 铺满整个可视区；img 缺失时仅绘制兜底色
  _drawCover(ctx, img, fallbackColor) {
    vp.drawCover(ctx, img, fallbackColor);
  }

  // 右上"暹罗矿洞"：背景里已画好暹罗猫头星球，这里叠一枚同位置的图标(裁自同一张背景，
  // 1:1 贴回原位无缝) + 薄荷光环 + 上方文字标签；点击做弹跳+扩散环特效。
  // 未解锁(无暹罗王子)时图标变暗、光环转灰并挂锁标。
  _drawMinePad(ctx, images) {
    const b = LAYOUT_OUTER.mineBtn;
    const gm = this._gm();
    const unlocked = !!(gm && gm.getCatCount(b.unlock.type) > 0);
    const fx = this._iconFx('mine');                 // 1 → 0 的点击倒计时比例
    const pulse = 0.5 + 0.5 * Math.sin(this.mineAnimT * 2.4);
    const cx = b.cx, cy = b.cy;

    // 星球图标(点击时弹跳放大；未解锁半透明)
    const pop = 1 + 0.12 * Math.sin(fx * Math.PI);
    const iw = b.iconW * pop, ih = b.iconH * pop;
    if (images['ui/entry_mine']) {
      if (!unlocked) ctx.globalAlpha = 0.5;
      ctx.drawImage(images['ui/entry_mine'], cx - iw / 2, cy - ih / 2, iw, ih);
      ctx.globalAlpha = 1;
    } else if (images['cats/siam_prince']) {
      const s = b.ringR * 1.4;
      ctx.drawImage(images['cats/siam_prince'], cx - s / 2, cy - s / 2, s, s);
    } else {
      this._text(ctx, '⛏', cx, cy, 44, COLORS.minePadText, 'center', 'middle');
    }

    // 呼吸光晕 + 薄荷光环：必须画在图标之后 —— 图标是一整块矩形星空，
    // 先画(无论填充还是描边)都会被它整块盖住
    const glow = unlocked ? 0.10 + 0.08 * pulse : 0.0;
    if (glow > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, b.ringR + 8, 0, Math.PI * 2);
      ctx.lineWidth = 18;
      ctx.strokeStyle = 'rgba(150,255,224,' + (glow * 0.5).toFixed(3) + ')';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, b.ringR + 16, 0, Math.PI * 2);
      ctx.lineWidth = 12;
      ctx.strokeStyle = 'rgba(150,255,224,' + (glow * 0.3).toFixed(3) + ')';
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, b.ringR, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = unlocked ? COLORS.minePadBd : 'rgba(150,140,180,0.55)';
    if (unlocked) ctx.globalAlpha = 0.6 + 0.4 * pulse;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 上方文字标签
    this._drawIconLabel(ctx, b.label, cx, b.labelY, b.fontSize, unlocked);

    // 点击特效：扩散环
    this._drawIconRingFx(ctx, cx, cy, b.ringR, fx);

    // 未解锁锁标
    if (!unlocked) {
      this._text(ctx, '🔒', cx + b.ringR - 6, cy - b.ringR + 4, 22, '#FFD86B', 'center', 'middle');
    }

    // 有矿工在工作时的小亮点
    const miners = this.mineralSys ? this.mineralSys.getMinerCount() : 0;
    if (miners > 0) {
      ctx.beginPath();
      ctx.arc(cx + b.ringR - 10, cy - b.ringR + 10, 10, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.mineralDescend;
      ctx.fill();
      this._text(ctx, String(Math.min(miners, 99)), cx + b.ringR - 10, cy - b.ringR + 11, 12, '#FFFFFF', 'center', 'middle');
    }
  }

  // 图标上方的文字标签：深紫半透明胶囊 + 薄荷字(解锁) / 灰字(未解锁)
  _drawIconLabel(ctx, text, cx, cy, fontSize, unlocked) {
    ctx.font = fontPx(fontSize) + 'px ' + FONT_TABLE.title;
    const tw = ctx.measureText ? ctx.measureText(text).width : fontSize * text.length;
    const w = tw + 30, h = fontSize + 16;
    this._roundRect(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
    ctx.fillStyle = 'rgba(24,14,52,0.72)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = unlocked ? 'rgba(150,255,224,0.75)' : 'rgba(150,140,180,0.5)';
    ctx.stroke();
    this._text(ctx, text, cx, cy + 1, fontSize,
      unlocked ? COLORS.starCapsuleText : 'rgba(200,196,220,0.9)', 'center', 'middle');
  }

  // 圆形图标的点击扩散环
  _drawIconRingFx(ctx, cx, cy, r, fx) {
    if (fx <= 0) return;
    const k = 1 - fx;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 4 + k * 36, 0, Math.PI * 2);
    ctx.lineWidth = 3 * fx + 0.5;
    ctx.strokeStyle = 'rgba(200,255,235,' + (0.9 * fx).toFixed(3) + ')';
    ctx.stroke();
  }

  // 点击特效计时：1 → 0 的剩余比例(0 表示无特效)
  _playIconFx(id) {
    if (this.iconFx) this.iconFx[id] = ICON_FX_DURATION;
  }
  _iconFx(id) {
    const v = this.iconFx ? this.iconFx[id] : 0;
    return v > 0 ? v / ICON_FX_DURATION : 0;
  }

  // 挖矿圆钮命中检测：点击是否落在圆内
  _hitSiam(x, y) {
    const b = LAYOUT_OUTER.mineBtn;
    const dx = x - b.cx, dy = y - b.cy;
    return dx * dx + dy * dy <= b.r * b.r;
  }

  // 入口是否已解锁(对应猫咪持有数>0；gm 未就绪视为未解锁)
  // 例外：本周目已是魔法阵营时，主世界猫咪被清空，但乐园/秘密地下室必须常驻可进
  _entryUnlocked(entry) {
    if (entry.id === 'paradise') {
      const gm = this._gm();
      const rb = gm && gm.rebirthSys;
      if (rb && typeof rb.currentWorld === 'function' && rb.currentWorld() === 'magic') return true;
    }
    const gm = this._gm();
    return !!(gm && gm.getCatCount(entry.unlock.type) > 0);
  }

  // 底部两枚入口卡片：奶油圆角底 + 水彩图标 + 文字(与主场景右上入口按钮同一套外观)；
  // 未解锁置灰 + 🔒。点击时卡片弹跳 + 金色描边扩散。
  _drawEntries(ctx, images) {
    LAYOUT_OUTER.entries.forEach((e) => {
      const unlocked = this._entryUnlocked(e);
      const cx = e.x + e.w / 2;
      const fx = this._iconFx(e.id);
      const pop = 1 + 0.10 * Math.sin(fx * Math.PI);
      const rad = Math.min(e.w, e.h) * 0.28;

      ctx.save();
      if (pop !== 1) {
        const my = e.y + e.h / 2;
        ctx.translate(cx, my);
        ctx.scale(pop, pop);
        ctx.translate(-cx, -my);
      }

      // 卡片底
      this._roundRect(ctx, e.x, e.y, e.w, e.h, rad);
      ctx.fillStyle = 'rgba(255,246,224,0.94)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(166,112,56,0.85)';
      ctx.stroke();

      // 图标
      const img = images[e.icon];
      if (img) {
        this._drawAspect(ctx, img, cx - e.iconSize / 2, e.y + 16, e.iconSize, e.iconSize);
      } else {
        this._text(ctx, e.id === 'trade' ? '🏪' : '🎡', cx, e.y + 16 + e.iconSize / 2, 54,
          COLORS.countInk, 'center', 'middle');
      }

      // 文字(深棕 + 浅描边，奶油底上更清晰)
      const ly = e.y + e.h - 26;
      ctx.font = 'bold ' + fontPx(e.fontSize) + 'px ' + FONT_TABLE.title;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,250,238,0.9)';
      ctx.strokeText(e.label, cx, ly);
      ctx.fillStyle = COLORS.countInk;
      ctx.fillText(e.label, cx, ly);
      ctx.restore();

      // 未解锁：灰罩 + 锁标(不参与弹跳，角标始终贴边)
      if (!unlocked) {
        this._roundRect(ctx, e.x, e.y, e.w, e.h, rad);
        ctx.fillStyle = COLORS.disabledDim;
        ctx.fill();
        this._text(ctx, '🔒', e.x + e.w - 22, e.y + 22, 26, '#FFD86B', 'center', 'middle');
      }

      // 点击特效：金色圆角描边向外扩散
      if (fx > 0) {
        const k = 1 - fx;
        const pad = 4 + k * 20;
        this._roundRect(ctx, e.x - pad, e.y - pad, e.w + pad * 2, e.h + pad * 2, rad + pad);
        ctx.lineWidth = 3 * fx + 0.5;
        ctx.strokeStyle = 'rgba(255,226,150,' + (0.9 * fx).toFixed(3) + ')';
        ctx.stroke();
      }
    });
  }

  // 居中提示气泡(自动按长度折成1~2行)
  _showTip(text) {
    this.tip = { text, t: LAYOUT_OUTER.tip.duration };
  }

  _drawTip(ctx, text) {
    const cfg = LAYOUT_OUTER.tip;
    const maxLen = 16;
    const lines = text.length > maxLen ? [text.slice(0, maxLen), text.slice(maxLen)] : [text];
    const lh = cfg.fontSize + 10;
    const padX = 28, padY = 18;
    const w = 600, h = lines.length * lh + padY * 2;
    const x = (DESIGN_W - w) / 2, y = cfg.y;
    this._roundRect(ctx, x, y, w, h, 18);
    ctx.fillStyle = 'rgba(30,20,58,0.92)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(140,255,220,0.55)';
    ctx.stroke();
    const startY = y + padY + lh / 2;
    lines.forEach((ln, i) => {
      this._text(ctx, ln, DESIGN_W / 2, startY + i * lh, cfg.fontSize, COLORS.scoreWhite, 'center', 'middle');
    });
  }

  // 九宫格拉伸绘制(与 MainScene 同实现：bx/by 为源图边框厚度)
  _draw9Slice(ctx, img, x, y, w, h, bx, by) {
    const iw = img.width, ih = img.height;
    if (!iw || !ih) return;
    if (by === undefined) by = bx;
    const btX = Math.max(2, Math.min(Math.round(bx * w / iw), Math.floor(w / 2)));
    const btY = Math.max(2, Math.min(Math.round(by * h / ih), Math.floor(h / 2)));
    ctx.drawImage(img, 0, 0, bx, by, x, y, btX, btY);
    ctx.drawImage(img, iw - bx, 0, bx, by, x + w - btX, y, btX, btY);
    ctx.drawImage(img, 0, ih - by, bx, by, x, y + h - btY, btX, btY);
    ctx.drawImage(img, iw - bx, ih - by, bx, by, x + w - btX, y + h - btY, btX, btY);
    ctx.drawImage(img, bx, 0, iw - 2 * bx, by, x + btX, y, w - 2 * btX, btY);
    ctx.drawImage(img, bx, ih - by, iw - 2 * bx, by, x + btX, y + h - btY, w - 2 * btX, btY);
    ctx.drawImage(img, 0, by, bx, ih - 2 * by, x, y + btY, btX, h - 2 * btY);
    ctx.drawImage(img, iw - bx, by, bx, ih - 2 * by, x + w - btX, y + btY, btX, h - 2 * btY);
    ctx.drawImage(img, bx, by, iw - 2 * bx, ih - 2 * by, x + btX, y + btY, w - 2 * btX, h - 2 * btY);
  }

  // ============ 矿产 overlay 绘制(分层挖矿：网格+猫矿工) ============
  // 皮肤：云端 outer 分组 mineui/* 浅色像素素材；任一素材缺失都回退旧版深紫玻璃绘制，保证可玩
  _drawMineralOverlay(ctx, images) {
    const L = LAYOUT_MINERAL;
    const ms = this.mineralSys;
    const layerData = ms.getCurrentLayerData();
    const layerIdx = ms.getCurrentLayer();

    // 1. 全屏背景：沿用按层矿洞背景图(scenes/mine_layerN)，缺失回退纯色
    const layerBg = images['scenes/mine_layer' + (layerIdx + 1)];
    if (layerBg && layerBg.width) {
      this._drawCover(ctx, layerBg, COLORS.mineralBg);
    } else {
      ctx.fillStyle = COLORS.mineralBg;
      vp.fillFull(ctx);
      if (layerData && layerData.bg) {
        ctx.fillStyle = layerData.bg;
        ctx.fillRect(0, L.header.h, DESIGN_W, DESIGN_H - L.header.h);
      }
    }

    // 2. 顶部栏(像素木牌 + 矿工徽章 + 关闭圆钮)
    this._drawMineHeader(ctx, images, layerIdx, layerData);
    // 3. 层信息胶囊条(棋盘规模 / 兑换率 / 层停留时间进度条)
    this._drawLayerCapsule(ctx, images, layerData);
    // 4. 三消棋盘(8×6)
    this._drawMineGrid(ctx, images);
    // 5. 镐力卡 + 升级按钮(交换消除 → 产出 × 镐力倍率)
    this._drawPickCard(ctx, images);
    // 6. 矿工场景(岩洞背景 + 暹罗矿工立绘 + 未雇人时的气泡)
    this._drawMinerScene(ctx, images);
    // 7. 矿物信息小面板(下钻需求 / 雇佣花费 / 兑换率与冷却 / 下次挖矿倒计时)
    this._drawMineralInfo(ctx, images);
    // 8. 底部三按钮(下钻 / 雇佣矿工 / 兑换)
    this._drawMineButtons(ctx, images);
    // 8.5 矿洞加速双选(矿工立即到位 / 挖矿加次)，立在矿工场景右侧空白处
    this._drawMineCoinShop(ctx);
    // 9. 矿层上拉条列表(展开时盖住下半屏)
    this._drawLayerSheet(ctx, images);
    // 10. 主动挖矿反馈(fx_hit 星爆 + 飘字 + 矿工失手气泡，最上层不被遮挡)
    this._drawMineFx(ctx, images);
    this._drawMineFloat(ctx);
    this._drawMineBubble(ctx);
    // 10.5 奖励演出层：三消金屑/光圈/弹跳飘字/连锁横幅，以及按钮领奖爆裂
    // 传入 images 让飘字能在文字左侧画出"这次加的是哪种矿"的图标
    this.fx.draw(ctx, FONT_TABLE.title, images);
    // 11. 二级面板(兑换 / 离心提炼)，盖在最上层
    if (this.exchangeOpen) this._drawExchangeOverlay(ctx, images);
    if (this.refineOpen) this._drawRefineOverlay(ctx, images);
  }

  // 取图素材(统一判空：images 可能未就绪、某些图加载失败)
  _img(images, key) {
    const im = images ? images[key] : null;
    return im && im.width ? im : null;
  }

  // 通用横条：优先像素素材(mineui/*)按矩形绘制(有实体区源矩形则按源矩形铺满)；缺失回退深紫玻璃圆角条。
  // 返回是否用到了素材(调用方据此选文字颜色：素材浅底用深墨，回退深底用亮色)
  _drawBar(ctx, images, assetKey, r) {
    const img = this._img(images, assetKey);
    if (img) {
      const src = MINE_BAR_SRC[assetKey];
      if (src) ctx.drawImage(img, src[0], src[1], src[2], src[3], r.x, r.y, r.w, r.h);
      else ctx.drawImage(img, r.x, r.y, r.w, r.h);
      return true;
    }
    this._roundRect(ctx, r.x, r.y, r.w, r.h, Math.min(14, r.h / 2));
    ctx.fillStyle = 'rgba(28,16,58,0.62)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(140,255,220,0.4)';
    ctx.stroke();
    return false;
  }

  // 顶部栏：panel_header 全宽木牌 + 左侧猫头徽章(矿工数) + 居中标题/矿物值 + 右侧关闭圆钮
  _drawMineHeader(ctx, images, layerIdx, layerData) {
    const L = LAYOUT_MINERAL;
    const ms = this.mineralSys;
    const bar = this._img(images, 'mineui/panel_header');
    if (bar) {
      ctx.drawImage(bar, 0, L.header.y, DESIGN_W, L.header.h);
    } else {
      ctx.fillStyle = COLORS.mineralHeaderBg;
      ctx.fillRect(0, L.header.y, DESIGN_W, L.header.h);
    }
    const titleColor = bar ? COLORS.mineInk : COLORS.scoreWhite;
    this._text(ctx, '第' + (layerIdx + 1) + '层 · ' + (layerData ? layerData.name : '矿洞'),
      L.headerTitle.x, L.headerTitle.y, L.headerTitle.fontSize, titleColor, 'center', 'middle');
    // 顶部货币：本层两种原矿(宝石 / 金属)库存，不再显示通用矿物值
    const ownGem = MINE_LAYERS[layerIdx] ? MINE_LAYERS[layerIdx].match.ownGem : 0;
    const ownMetal = MINE_LAYERS[layerIdx] ? MINE_LAYERS[layerIdx].match.ownMetal : 0;
    this._text(ctx, '💎 ' + fmtCompact(ms.getStock(ownGem)) + '   ·   ⛏ ' + fmtCompact(ms.getStock(ownMetal)),
      L.headerValue.x, L.headerValue.y, L.headerValue.fontSize,
      bar ? COLORS.mineValueText : COLORS.mineralValue, 'center', 'middle');

    // 左：猫头徽章 + "×N/上限"
    const bd = L.headerBadge;
    const badge = this._img(images, 'mineui/badge_miner');
    if (badge) ctx.drawImage(badge, bd.x, bd.y, bd.w, bd.h);
    this._text(ctx, '×' + ms.getMinerCount() + '/' + ms.getMaxMiners(),
      L.headerMiners.x, L.headerMiners.y, L.headerMiners.fontSize,
      bar ? COLORS.mineInk : COLORS.mineralOutput, 'left', 'middle');

    // 右：关闭圆钮(btn_round 猫耳圆钮 → icon_close → 纯色圆)；带按压缩放反馈
    const cb = L.closeBtn;
    const closeImg = this._img(images, 'mineui/btn_round');
    const csc = this._btnScale('close');
    const ccx = cb.x + cb.w / 2, ccy = cb.y + cb.h / 2;
    ctx.save();
    if (csc < 1) { ctx.translate(ccx, ccy); ctx.scale(csc, csc); ctx.translate(-ccx, -ccy); }
    if (closeImg) {
      ctx.drawImage(closeImg, cb.x, cb.y, cb.w, cb.h);
    } else if (images['ui/icon_close']) {
      this._drawAspect(ctx, images['ui/icon_close'], cb.x + 4, cb.y + 4, cb.w - 8, cb.h - 8);
    } else {
      this._roundRect(ctx, cb.x, cb.y, cb.w, cb.h, cb.w / 2);
      ctx.fillStyle = COLORS.mineralBtnBg;
      ctx.fill();
    }
    this._text(ctx, '✕', cb.x + cb.w / 2, cb.y + cb.h / 2 + 1, cb.fontSize,
      closeImg ? COLORS.mineInk : COLORS.mineralBtnText, 'center', 'middle');
    if (csc < 1) {
      ctx.beginPath();
      ctx.arc(ccx, ccy, cb.w / 2, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,236,170,0.8)';
      ctx.stroke();
    }
    ctx.restore();
    // 「?」教程回看：与关闭圆钮同尺寸，贴在左侧
    this._drawPanelHelp(ctx, cb, { radius: cb.w / 2 });
  }

  // 层信息胶囊条：棋盘规模 + 兑换率 + 层停留时间进度条(时间权重可见化反馈)
  _drawLayerCapsule(ctx, images, layerData) {
    const L = LAYOUT_MINERAL;
    const ms = this.mineralSys;
    const li = L.layerInfo;
    const onArt = this._drawBar(ctx, images, 'mineui/capsule_info', li);
    const g = MINE_MATCH_TUNING.GRID;
    const tNorm = ms.getTimeNorm ? ms.getTimeNorm(ms.getCurrentLayer()) : 0;
    const secs = Math.round(ms.timeSpent ? ms.timeSpent[ms.getCurrentLayer()] : 0);
    this._text(ctx, '棋盘 ' + g.cols + '×' + g.rows + '  ·  兑换率 ×' + (layerData ? layerData.exchangeRate : 1)
      + '  ·  已停留 ' + secs + 's',
      li.x + li.w / 2, li.y + 15, li.fontSize,
      onArt ? COLORS.mineInk : COLORS.placeholderSub, 'center', 'middle');

    // 停留时间进度条：timeSpent / T_FULL(满=时间权重的土/下层调整达到上限)
    const sb = L.stayBar;
    this._roundRect(ctx, sb.x, sb.y, sb.w, sb.h, sb.h / 2);
    ctx.fillStyle = onArt ? 'rgba(91,74,114,0.22)' : 'rgba(255,255,255,0.12)';
    ctx.fill();
    const w = Math.max(0, Math.min(1, tNorm)) * sb.w;
    if (w > 1) {
      this._roundRect(ctx, sb.x, sb.y, w, sb.h, sb.h / 2);
      ctx.fillStyle = onArt ? COLORS.mineValueText : COLORS.mineralValue;
      ctx.fill();
    }

    // 右端「矿层」拉手：上拉(或点按)弹出矿层列表，玩家可自行选挖哪一层
    const tab = L.layerBar.tab;
    const open = this.layerSheetOpen;
    this._roundRect(ctx, tab.x, tab.y, tab.w, tab.h, tab.h / 2);
    ctx.fillStyle = open ? 'rgba(140,255,220,0.92)' : 'rgba(36,22,58,0.82)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = open ? 'rgba(58,53,80,0.5)' : COLORS.mineralCardBorder;
    ctx.stroke();
    this._text(ctx, open ? '矿层 ▼' : '矿层 ▲', tab.x + tab.w / 2, tab.y + tab.h / 2,
      tab.fontSize, open ? COLORS.mineInkStrong : '#EAF8F0', 'center', 'middle');
  }

  // 镐力卡：card_pick(左侧自带镐图标+分隔线) + 卡内右侧升级按钮
  _drawPickCard(ctx, images) {
    const L = LAYOUT_MINERAL;
    const ms = this.mineralSys;
    const pb = L.pickBar;
    const onArt = this._drawBar(ctx, images, 'mineui/card_pick', pb);

    const cur = ms.getPickTier();
    const cd = ms.getTapCooldown();
    const atCap = ms.getTapsThisMinute() >= ms.getMaxTapsPerMinute();
    const hint = cd > 0
      ? '冷却 ' + cd.toFixed(1) + 's'
      : atCap
        ? '本分钟已满，稍后恢复'
        : '手动 ' + ms.getTapsThisMinute() + '/' + ms.getMaxTapsPerMinute();
    this._text(ctx, '镐力 ×' + cur.mult + '   ·   ' + hint,
      pb.x + L.pickTextX, pb.y + pb.h / 2, pb.fontSize,
      onArt ? COLORS.mineInk : COLORS.mineralOutput, 'left', 'middle');

    // 升级按钮(卡内右侧)：显示下一档倍率与花费；不可买时压暗
    const bb = L.pickBtn;
    const next = ms.getNextPickTier();
    const btnImg = this._img(images, 'mineui/btn_pick_upgrade');
    const sc = this._btnScale('pick');
    const bcx = bb.x + bb.w / 2, bcy = bb.y + bb.h / 2;
    ctx.save();
    if (sc < 1) { ctx.translate(bcx, bcy); ctx.scale(sc, sc); ctx.translate(-bcx, -bcy); }
    if (btnImg) {
      ctx.globalAlpha = next && ms.canBuyPick() ? 1 : 0.55;
      ctx.drawImage(btnImg, bb.x, bb.y, bb.w, bb.h);
      ctx.globalAlpha = 1;
    } else {
      this._roundRect(ctx, bb.x, bb.y, bb.w, bb.h, 12);
      ctx.fillStyle = next && ms.canBuyPick() ? COLORS.mineralExchange : COLORS.disabledDim;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = COLORS.mineralCardBorder;
      ctx.stroke();
    }
    if (sc < 1) {
      this._roundRect(ctx, bb.x, bb.y, bb.w, bb.h, 12);
      ctx.fillStyle = 'rgba(20,12,40,0.16)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,236,170,0.8)';
      ctx.stroke();
    }
    const ink = btnImg ? COLORS.mineInk : COLORS.mineralBtnText;
    this._text(ctx, next ? '升级 ×' + next.mult : '已是最高档',
      bb.x + bb.w / 2, bb.y + bb.h / 2 - 11, bb.fontSize, ink, 'center', 'middle');
    const pickCost = next ? ms.getLayerCost(ms.getCurrentLayer(), next.cost) : null;
    this._text(ctx, pickCost ? fmtCompact(pickCost.gemNeed) + '💎/' + fmtCompact(pickCost.metalNeed) + '⛏' : '—',
      bb.x + bb.w / 2, bb.y + bb.h / 2 + 12, bb.fontSize - 3,
      btnImg ? COLORS.mineInkSub : COLORS.mineralBtnText, 'center', 'middle');
    ctx.restore();
  }

  // 矿工场景：scene_miner 岩洞背景 + miner_siam 立绘(占位，等序列帧) + 未雇人时的气泡提示
  _drawMinerScene(ctx, images) {
    const L = LAYOUT_MINERAL;
    const s = L.scene;
    const bg = this._img(images, 'mineui/scene_miner');
    if (bg) ctx.drawImage(bg, s.x, s.y, s.w, s.h);

    const m = L.minerSprite;
    const sprite = this._img(images, 'mineui/miner_siam');
    if (sprite) {
      const acting = !!this.minerTarget; // 矿工正在消除：摆动更剧烈，衔接"敲击"表演
      const bob = Math.sin(this.mineAnimT * (acting ? 6 : 2.4)) * (acting ? 6 : 3);
      if (acting) {
        const rot = Math.sin(this.mineAnimT * 12) * 0.06;
        ctx.save();
        ctx.translate(m.x + m.w / 2, m.y + m.h / 2 + bob);
        ctx.rotate(rot);
        ctx.drawImage(sprite, -m.w / 2, -m.h / 2, m.w, m.h);
        ctx.restore();
      } else {
        ctx.drawImage(sprite, m.x, m.y + bob, m.w, m.h);
      }
    }

    // 玩法引导气泡：暹罗矿工随时说清"交换三消"规则(有/无矿工各一套说法)
    if (this.mineralSys.getMinerCount() === 0) {
      this._drawBubble(ctx, images, '换相邻两格凑 3 连', '横竖都行·越多越值钱！');
    } else {
      this._drawBubble(ctx, images, '换相邻两格凑 3 连', '矿工会替你挖·越深越值钱');
    }
  }

  // 矿工气泡(bubble_hint 素材，尾巴朝左下指向矿工)；两行文字
  _drawBubble(ctx, images, line1, line2) {
    const b = LAYOUT_MINERAL.bubble;
    const img = this._img(images, 'mineui/bubble_hint');
    if (img) {
      ctx.drawImage(img, b.x, b.y, b.w, b.h);
    } else {
      this._roundRect(ctx, b.x, b.y, b.w, b.h - 24, 18);
      ctx.fillStyle = 'rgba(255,248,234,0.96)';
      ctx.fill();
    }
    const cx = b.x + b.w / 2;
    this._text(ctx, line1, cx, b.y + b.h / 2 - 15, b.fontSize, COLORS.mineBubbleText, 'center', 'middle');
    this._text(ctx, line2, cx, b.y + b.h / 2 + 11, b.fontSize, COLORS.mineBubbleText, 'center', 'middle');
  }

  // 主动挖矿命中特效：fx_hit 星爆由小放大并淡出
  _drawMineFx(ctx, images) {
    const f = this.mineFx;
    if (!f || f.t <= 0) return;
    const img = this._img(images, 'mineui/fx_hit');
    if (!img) return;
    const p = Math.max(0, Math.min(1, f.t / (f.max || 0.45)));
    const s = 64 * (0.55 + (1 - p) * 0.75);
    ctx.globalAlpha = p;
    ctx.drawImage(img, f.x - s / 2, f.y - s / 2, s, s);
    ctx.globalAlpha = 1;
  }

  // 矿物信息小面板(场景下方)：第一行「下一层 + 两种矿物拥有/需求」，第二行「雇佣·兑换·下次挖矿」
  _drawMineralInfo(ctx, images) {
    const L = LAYOUT_MINERAL;
    const ms = this.mineralSys;
    const r = L.mineralInfo;
    const onArt = this._drawBar(ctx, images, 'mineui/capsule_info', r);
    const ink = onArt ? COLORS.mineInk : COLORS.placeholderSub;
    const sub = onArt ? COLORS.mineInkSub : COLORS.placeholderSub;

    // 第一行：下钻目标 + 本层宝石/金属的库存/需求(足够绿、不足红)
    const req = ms.getDescendRequirement();
    if (req) {
      const nextLayer = MINE_LAYERS[ms.getCurrentLayer() + 1];
      this._text(ctx, '下一层 ' + (nextLayer ? nextLayer.name : ''), r.x + 22, r.row1Y,
        r.fontSize, sub, 'left', 'middle');
      this._drawNeedChip(ctx, images, req.gemMineral, req.gemHave, req.gemNeed, req.gemEnough, r.gemChipX, r.row1Y);
      this._drawNeedChip(ctx, images, req.metalMineral, req.metalHave, req.metalNeed, req.metalEnough, r.metalChipX, r.row1Y);
    } else {
      this._text(ctx, '已抵达最深层，无处可下钻', r.x + r.w / 2, r.row1Y, r.fontSize,
        sub, 'center', 'middle');
    }

    // 第二行：雇佣花费 · 兑换倍率/冷却 · 下次矿工挖矿倒计时
    const miners = ms.getMinerCount();
    const full = miners >= ms.getMaxMiners();
    const hireCost = ms.getLayerCost(ms.getCurrentLayer(), ms.getHireCost());
    this._text(ctx, full ? '雇佣 已满' : '雇佣 ' + fmtCompact(hireCost.gemNeed) + '💎/' + fmtCompact(hireCost.metalNeed) + '⛏',
      r.x + 22, r.row2Y, r.fontSize - 3, ink, 'left', 'middle');

    const cd = ms.getExchangeCooldown();
    const rate = ms.getCurrentLayerData() ? ms.getCurrentLayerData().exchangeRate : 1;
    this._text(ctx, cd > 0 ? '兑换冷却 ' + cd.toFixed(1) + 's' : '兑换 ×' + rate,
      r.exchangeX, r.row2Y, r.fontSize - 2, ink, 'left', 'middle');

    this._text(ctx, miners <= 0 ? '未雇矿工' : '下次挖矿 ' + Math.ceil(ms.getDigTimer()) + 's',
      r.digX, r.row2Y, r.fontSize - 2, ink, 'left', 'middle');
  }

  // 需求小条：矿物缩略图 + 拥有/需求(足够=绿，不足=红)
  _drawNeedChip(ctx, images, mineral, have, need, enough, x, cy) {
    const size = 22;
    const im = mineral ? this._img(images, mineral.img) : null;
    if (im) ctx.drawImage(im, x, cy - size / 2, size, size);
    this._text(ctx, fmtCompact(have) + '/' + fmtCompact(need), x + (im ? size + 5 : 0), cy,
      15, enough ? COLORS.mineEnough : COLORS.mineLack, 'left', 'middle');
  }

  // 飘字反馈：弹一下(过冲) → 向上飘 → 淡出，带描边保证压在矿物上也读得清
  _drawMineFloat(ctx) {
    const f = this.mineFloat;
    if (!f || f.t <= 0) return;
    const max = f.max || 0.9;
    const p = Math.max(0, Math.min(1, f.t / max));
    const born = Math.min(1, (max - f.t) / 0.14);
    const c = 1.70158;
    const q = born - 1;
    const sc = born < 1 ? 0.62 + 0.38 * (1 + (c + 1) * q * q * q + c * q * q) : 1;
    const size = f.size || 30;
    ctx.save();
    ctx.globalAlpha = Math.min(1, p * 2.2);
    ctx.font = fontPx(size) + 'px ' + FONT_TABLE.title;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.translate(f.x, f.y - (1 - p) * 44);
    ctx.scale(sc, sc);
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, fontPx(size) * 0.2);
    ctx.strokeStyle = 'rgba(52,30,10,0.85)';
    ctx.strokeText(f.text, 0, 0);
    ctx.fillStyle = f.color || COLORS.mineralOutput;
    ctx.fillText(f.text, 0, 0);
    ctx.restore();
  }

  // 矿工失手气泡：在"点错的位置"上方弹出(小尾巴朝下)，带弹跳出场的缩放与淡出
  _drawMineBubble(ctx) {
    const b = this.mineBubble;
    if (!b || b.t <= 0) return;
    const p = Math.max(0, Math.min(1, b.t / (b.max || 1.3)));
    const appear = Math.min(1, (1 - p) * 6);            // 前段弹出
    const scale = 0.72 + 0.28 * appear + Math.sin(appear * Math.PI) * 0.07;
    ctx.save();
    ctx.globalAlpha = Math.min(1, p * 3);
    ctx.font = fontPx(17) + 'px ' + FONT_TABLE.title;
    const tw = ctx.measureText ? ctx.measureText(b.text).width : b.text.length * fontPx(17);
    const w = Math.min(320, Math.max(148, tw + 34));
    const h = 44;
    const x = Math.max(8, Math.min(DESIGN_W - w - 8, b.x - w / 2));
    const y = Math.max(120, Math.min(DESIGN_H - 160, b.y - h));
    ctx.translate(b.x, y + h);
    ctx.scale(scale, scale);
    ctx.translate(-b.x, -(y + h));
    // 小尾巴指向被敲的格子
    const tailX = Math.max(x + 14, Math.min(x + w - 14, b.x));
    ctx.beginPath();
    ctx.moveTo(tailX - 9, y + h - 1);
    ctx.lineTo(tailX, y + h + 11);
    ctx.lineTo(tailX + 9, y + h - 1);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,248,234,0.97)';
    ctx.fill();
    this._roundRect(ctx, x, y, w, h, 14);
    ctx.fillStyle = 'rgba(255,248,234,0.97)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(140,255,220,0.8)';
    ctx.stroke();
    this._text(ctx, b.text, x + w / 2, y + h / 2, 17, COLORS.mineBubbleText, 'center', 'middle');
    ctx.restore();
  }

  // 矿层列表行矩形(上拉条)
  _layerRowRect(i) {
    const B = LAYOUT_MINERAL.layerBar;
    return { x: B.listX, y: B.firstRowY + i * (B.rowH + B.rowGap), w: B.listW, h: B.rowH };
  }

  // 矿层上拉条：从底部滑出的矿层列表(当前/已解锁/未解锁)，点一行切到该层
  _drawLayerSheet(ctx, images) {
    const B = LAYOUT_MINERAL.layerBar;
    const p = Math.max(0, Math.min(1, this.layerSheetAnim || 0));
    if (p <= 0.001) return;
    const ms = this.mineralSys;
    const sh = B.sheet;
    // 背景压暗(面板升起前先渐显)
    ctx.fillStyle = 'rgba(10,6,22,' + (0.5 * p).toFixed(3) + ')';
    vp.fillFull(ctx);

    ctx.save();
    ctx.translate(0, sh.h * (1 - p));
    // 面板
    this._roundRect(ctx, sh.x, sh.y, sh.w, sh.h, 26);
    ctx.fillStyle = 'rgba(34,22,56,0.97)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.mineralCardBorder;
    ctx.stroke();
    // 顶部抓握条(下拉收起)
    this._roundRect(ctx, B.handle.x, B.handle.y, B.handle.w, B.handle.h, B.handle.h / 2);
    ctx.fillStyle = 'rgba(255,248,234,0.42)';
    ctx.fill();

    this._text(ctx, '选择矿层', B.title.x, B.title.y, B.title.fontSize, COLORS.starTitle, 'center', 'middle');
    const cb = B.closeBtn;
    this._roundRect(ctx, cb.x, cb.y, cb.w, cb.h, cb.w / 2);
    ctx.fillStyle = 'rgba(255,248,234,0.16)';
    ctx.fill();
    this._text(ctx, '✕', cb.x + cb.w / 2, cb.y + cb.h / 2 + 1, cb.fontSize, '#FFFFFF', 'center', 'middle');
    // 「?」教程回看：与 ✕ 同尺寸，贴在左侧
    this._drawPanelHelp(ctx, cb, { radius: cb.w / 2 });

    const maxUnlocked = ms.getMaxLayerUnlocked();
    const cur = ms.getCurrentLayer();
    for (let i = 0; i < MINE_LAYERS.length; i++) {
      const r = this._layerRowRect(i);
      const unlocked = i <= maxUnlocked;
      const isCur = i === cur;
      ctx.save();
      this._roundRect(ctx, r.x, r.y, r.w, r.h, 12);
      ctx.fillStyle = isCur
        ? 'rgba(140,255,220,0.22)'
        : (unlocked ? 'rgba(255,248,234,0.09)' : 'rgba(255,248,234,0.04)');
      ctx.fill();
      if (isCur) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(140,255,220,0.9)';
        ctx.stroke();
      }
      ctx.globalAlpha = unlocked ? 1 : 0.5;
      this._text(ctx, '第' + (i + 1) + '层 · ' + MINE_LAYERS[i].name,
        r.x + 18, r.y + r.h / 2, B.fontSize, isCur ? '#EAF8F0' : '#F2E9DA', 'left', 'middle');
      const status = isCur ? '挖掘中' : (unlocked ? '可切换' : '未解锁');
      this._text(ctx, status, r.x + r.w - 18, r.y + r.h / 2, B.fontSize - 2,
        isCur ? '#9BFFD9' : (unlocked ? 'rgba(230,222,240,0.75)' : 'rgba(200,190,210,0.6)'),
        'right', 'middle');
      ctx.restore();
    }
    this._text(ctx, '已解锁 ' + (maxUnlocked + 1) + '/' + MINE_LAYERS.length + ' 层 · 继续下钻开放更深矿层',
      sh.x + sh.w / 2, sh.y + sh.h - 18, 14, 'rgba(200,190,210,0.75)', 'center', 'middle');
    ctx.restore();
  }

  // ============ 兑换二级面板(按矿种) ============
  _exchangeRowRect(i) {
    const L = LAYOUT_EXCHANGE;
    return { x: L.row.x, y: L.rowY[i], w: L.row.w, h: L.row.h };
  }

  _exchangeBtnRect(i) {
    const L = LAYOUT_EXCHANGE;
    const row = this._exchangeRowRect(i);
    return { x: row.x + row.w - L.btn.w - 16, y: row.y + (row.h - L.btn.h) / 2, w: L.btn.w, h: L.btn.h };
  }

  _exchangeTypes() {
    const layer = this.mineralSys.getCurrentLayerData();
    return layer ? [layer.match.ownGem, layer.match.ownMetal] : [];
  }

  // 矿种 type → 原矿短名(gem_* / metal_*)，用于拼 refine_ key
  _oreKeyOfType(type) {
    const r = REFINED_MATERIALS.find((x) => x.type === type);
    return r ? r.short : '';
  }

  _drawExchangeOverlay(ctx, images) {
    const L = LAYOUT_EXCHANGE;
    const ms = this.mineralSys;
    const layer = ms.getCurrentLayerData();
    ctx.fillStyle = 'rgba(10,6,22,0.62)';
    vp.fillFull(ctx);
    this._roundRect(ctx, L.sheet.x, L.sheet.y, L.sheet.w, L.sheet.h, 24);
    ctx.fillStyle = 'rgba(34,22,56,0.97)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.mineralCardBorder;
    ctx.stroke();

    this._text(ctx, '兑换 · 第' + (ms.getCurrentLayer() + 1) + '层', L.title.x, L.title.y, L.title.fontSize, COLORS.starTitle, 'center', 'middle');
    const cb = L.closeBtn;
    this._roundRect(ctx, cb.x, cb.y, cb.w, cb.h, cb.w / 2);
    ctx.fillStyle = 'rgba(255,248,234,0.16)';
    ctx.fill();
    this._text(ctx, '✕', cb.x + cb.w / 2, cb.y + cb.h / 2 + 1, cb.fontSize, '#FFFFFF', 'center', 'middle');

    const rate = (layer ? layer.exchangeRate : 1) * ms.getSiamMultiplier();
    const cd = ms.getExchangeCooldown();
    this._exchangeTypes().forEach((type, i) => {
      const m = MINERALS.find((x) => x.type === type);
      const row = this._exchangeRowRect(i);
      this._roundRect(ctx, row.x, row.y, row.w, row.h, 14);
      ctx.fillStyle = 'rgba(255,248,234,0.10)';
      ctx.fill();
      if (m) {
        const im = this._img(images, m.img);
        if (im) ctx.drawImage(im, row.x + 14, row.y + 18, 64, 64);
        this._text(ctx, m.name, row.x + 92, row.y + 36, 19, '#F2E9DA', 'left', 'middle');
        this._text(ctx, '持有 ' + fmtCompact(ms.getStock(type)) + '  ·  汇率 ×' + rate.toFixed(1),
          row.x + 92, row.y + 70, 15, 'rgba(210,200,225,0.85)', 'left', 'middle');
      }
      const btn = this._exchangeBtnRect(i);
      const can = ms.getStock(type) > 0 && cd <= 0;
      this._roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 12);
      ctx.fillStyle = can ? COLORS.mineralExchange : COLORS.disabledDim;
      ctx.fill();
      this._text(ctx, '兑换', btn.x + btn.w / 2, btn.y + btn.h / 2, 20, '#FFFFFF', 'center', 'middle');
    });

    const ab = L.allBtn;
    const canAll = ms.canExchange();
    this._roundRect(ctx, ab.x, ab.y, ab.w, ab.h, 14);
    ctx.fillStyle = canAll ? COLORS.mineralExchange : COLORS.disabledDim;
    ctx.fill();
    this._text(ctx, '全部兑换本层两种原矿', ab.x + ab.w / 2, ab.y + ab.h / 2, ab.fontSize, '#FFFFFF', 'center', 'middle');

    const hint = cd > 0 ? '兑换冷却 ' + cd.toFixed(1) + 's' : '兑换所得直接折算成猫草';
    this._text(ctx, hint, L.hint.x, L.hint.y, L.hint.fontSize, 'rgba(210,200,225,0.85)', 'center', 'middle');
  }

  _handleExchangeTouch(x, y) {
    const L = LAYOUT_EXCHANGE;
    const ms = this.mineralSys;
    if (hitRect(x, y, L.closeBtn)) { this.exchangeOpen = false; return; }
    if (!hitRect(x, y, L.sheet)) { this.exchangeOpen = false; return; }
    const types = this._exchangeTypes();
    for (let i = 0; i < types.length; i++) {
      if (!hitRect(x, y, this._exchangeBtnRect(i))) continue;
      const got = ms.exchangeType(types[i]);
      if (got > 0) {
        this.tradeHint = null;
        this._buttonFloat('+' + fmtCompact(got) + ' 🌿', this._exchangeBtnRect(i));
        const gm = ms.gm;
        if (gm) SaveSystem.save(gm);
      } else {
        this._buttonFloat(ms.getExchangeCooldown() > 0 ? '冷却中…' : '该矿种不足', this._exchangeBtnRect(i));
      }
      return;
    }
    if (hitRect(x, y, L.allBtn)) {
      const got = ms.exchangeAll();
      if (got > 0) {
        this._buttonFloat('+' + fmtCompact(got) + ' 🌿', L.allBtn);
        const gm = ms.gm;
        if (gm) SaveSystem.save(gm);
      } else {
        this._buttonFloat(ms.getExchangeCooldown() > 0 ? '冷却中…' : '本层原矿不足', L.allBtn);
      }
    }
  }

  // ============ 离心提炼面板 ============
  _fmtDuration(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = s % 60;
    if (h > 0) return h + '时' + (m > 0 ? m + '分' : '');
    if (m > 0) return m + '分' + (ss > 0 ? ss + '秒' : '');
    return ss + '秒';
  }

  _refineCellRect(i) {
    const g = LAYOUT_REFINE.grid;
    const col = i % g.cols;
    const row = Math.floor(i / g.cols);
    return {
      x: g.x + col * (g.cellW + g.gapX),
      y: g.y + row * (g.cellH + g.gapY),
      w: g.cellW, h: g.cellH,
    };
  }

  _refinePortionRect(i) {
    const L = LAYOUT_REFINE;
    const b = L.portionBtns[i];
    return { x: b.x, y: L.portionY, w: b.w, h: b.h };
  }

  _drawRefineOverlay(ctx, images) {
    const L = LAYOUT_REFINE;
    const ms = this.mineralSys;
    ctx.fillStyle = 'rgba(10,6,22,0.66)';
    vp.fillFull(ctx);
    this._roundRect(ctx, L.sheet.x, L.sheet.y, L.sheet.w, L.sheet.h, 26);
    ctx.fillStyle = 'rgba(28,20,48,0.98)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.mineralCardBorder;
    ctx.stroke();

    this._text(ctx, '⚙️ 离心提炼机', L.title.x, L.title.y, L.title.fontSize, COLORS.starTitle, 'center', 'middle');
    const cb = L.closeBtn;
    this._roundRect(ctx, cb.x, cb.y, cb.w, cb.h, cb.w / 2);
    ctx.fillStyle = 'rgba(255,248,234,0.16)';
    ctx.fill();
    this._text(ctx, '✕', cb.x + cb.w / 2, cb.y + cb.h / 2 + 1, cb.fontSize, '#FFFFFF', 'center', 'middle');
    // 「?」教程回看：与 ✕ 同尺寸，贴在左侧
    this._drawPanelHelp(ctx, cb, { radius: cb.w / 2 });

    const sel = this.refineSel ? REFINED_BY_KEY[this.refineSel] : null;
    const flavorLayer = sel ? sel.tier : ms.getCurrentLayer();
    const flavor = (REFINE_CONFIG.LAYER_DIALOGUE || [])[flavorLayer] || '';
    this._text(ctx, '奶牛博士：' + flavor, L.flavor.x, L.flavor.y, L.flavor.fontSize, 'rgba(200,190,215,0.9)', 'center', 'middle');

    // 批次状态条
    const jb = L.jobBar;
    const job = ms.refinery.job;
    this._roundRect(ctx, jb.x, jb.y, jb.w, jb.h, 14);
    ctx.fillStyle = 'rgba(255,248,234,0.10)';
    ctx.fill();
    if (job) {
      const remainMs = Math.max(0, job.endAt - Date.now());
      const totalMs = Math.max(1, job.endAt - job.startAt);
      const p = Math.max(0, Math.min(1, 1 - remainMs / totalMs));
      const ref = REFINED_BY_KEY['refine_' + job.oreKey];
      this._text(ctx, '提炼中：' + (ref ? ref.name : '') + ' ×' + job.portions + '  ·  剩余 ' + this._fmtDuration(remainMs / 1000),
        jb.x + 18, jb.y + 30, jb.fontSize, '#F2E9DA', 'left', 'middle');
      const barX = jb.x + 18, barY = jb.y + 56, barW = jb.w - 230;
      this._roundRect(ctx, barX, barY, barW, 12, 6);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fill();
      if (p > 0) {
        this._roundRect(ctx, barX, barY, barW * p, 12, 6);
        ctx.fillStyle = 'rgba(140,255,220,0.9)';
        ctx.fill();
      }
      const cn = L.cancelBtn;
      this._roundRect(ctx, cn.x, cn.y, cn.w, cn.h, 12);
      ctx.fillStyle = 'rgba(217,122,23,0.88)';
      ctx.fill();
      this._text(ctx, '取消 · 全额返还', cn.x + cn.w / 2, cn.y + cn.h / 2, cn.fontSize, '#FFF6E0', 'center', 'middle');
    } else {
      this._text(ctx, '空闲：选择矿种与份数，点「开始提炼」', jb.x + 18, jb.y + jb.h / 2, jb.fontSize, 'rgba(200,190,215,0.9)', 'left', 'middle');
    }

    // 16 种精炼矿材网格
    REFINED_MATERIALS.forEach((ref, i) => {
      const cell = this._refineCellRect(i);
      const open = ms.isRefineLayerOpen(ref.tier);
      const selected = ref.key === this.refineSel;
      this._roundRect(ctx, cell.x, cell.y, cell.w, cell.h, 12);
      ctx.fillStyle = selected ? 'rgba(140,255,220,0.20)' : 'rgba(255,248,234,0.07)';
      ctx.fill();
      if (selected) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(140,255,220,0.9)';
        ctx.stroke();
      }
      ctx.globalAlpha = open ? 1 : 0.4;
      const im = this._img(images, ref.icon);
      if (im) ctx.drawImage(im, cell.x + 10, cell.y + 34, 38, 38);
      else this._text(ctx, '◆', cell.x + 29, cell.y + 53, 24, '#EAF8F0', 'center', 'middle');
      this._text(ctx, ref.name, cell.x + 54, cell.y + 40, 14, '#F2E9DA', 'left', 'middle');
      this._text(ctx, 'L' + ref.tier + ' · ×' + ms.getRefined(ref.type), cell.x + 54, cell.y + 64, 13,
        'rgba(200,190,215,0.85)', 'left', 'middle');
      if (!open) this._text(ctx, '🔒 第' + (ref.tier + 1) + '层未解锁', cell.x + 54, cell.y + 84, 12,
        'rgba(230,190,160,0.9)', 'left', 'middle');
      ctx.globalAlpha = 1;
    });

    // 选中矿种详情
    const d = L.detail;
    this._roundRect(ctx, d.x, d.y, d.w, d.h, 14);
    ctx.fillStyle = 'rgba(255,248,234,0.08)';
    ctx.fill();
    const cost = sel ? ms.refineCost(sel.short, this.refinePortions) : null;
    if (sel && cost) {
      this._text(ctx, '选中：' + sel.name + '（第' + (sel.tier + 1) + '层·' + (sel.kind === 'metal' ? '金属' : '宝石') + '）',
        d.x + 16, d.y + 30, 18, '#EAF8F0', 'left', 'middle');
      this._text(ctx, '每份原矿 ' + fmtCompact(cost.perPortion) + ' 个  ·  本批 ' + fmtCompact(cost.oreNeed)
        + '  （持有 ' + fmtCompact(ms.getStock(sel.type)) + '）',
        d.x + 16, d.y + 66, 15, 'rgba(210,200,225,0.9)', 'left', 'middle');
      if (cost.auxKey) {
        const aux = REFINED_BY_KEY[cost.auxKey];
        this._text(ctx, '辅料：' + (aux ? aux.name : cost.auxKey) + ' ×' + cost.auxNeed
          + '  （持有 ' + ms.getRefined(cost.auxType) + '，每批固定）',
          d.x + 16, d.y + 98, 15, 'rgba(210,200,225,0.9)', 'left', 'middle');
      } else {
        this._text(ctx, '辅料：无（最浅层，常温常压即可）', d.x + 16, d.y + 98, 15, 'rgba(210,200,225,0.9)', 'left', 'middle');
      }
      this._text(ctx, '预计耗时 ' + this._fmtDuration(cost.seconds) + '  ·  该矿最多可炼 ' + ms.getMaxPortions(sel.short) + ' 份',
        d.x + 16, d.y + 132, 15, 'rgba(210,200,225,0.9)', 'left', 'middle');
      if (!ms.isRefineLayerOpen(sel.tier)) {
        this._text(ctx, '需先下钻到第' + (sel.tier + 1) + '层才能提炼这种矿物', d.x + 16, d.y + 166, 15, '#E8B090', 'left', 'middle');
      }
    } else {
      this._text(ctx, '点击上方矿材选择要提炼的矿物', d.x + d.w / 2, d.y + d.h / 2, 17, 'rgba(200,190,215,0.85)', 'center', 'middle');
    }

    // 份数按钮：1 / 5 / 10 / 最大
    const maxP = sel ? ms.getMaxPortions(sel.short) : 0;
    const pLabels = ['1', '5', '10', '最大 ' + maxP];
    [1, 5, 10, Math.max(1, maxP)].forEach((p, i) => {
      const r = this._refinePortionRect(i);
      const active = this.refinePortions === p;
      const enabled = p <= maxP;
      this._roundRect(ctx, r.x, r.y, r.w, r.h, 12);
      ctx.fillStyle = active ? 'rgba(140,255,220,0.26)' : 'rgba(255,248,234,0.08)';
      ctx.fill();
      ctx.globalAlpha = enabled ? 1 : 0.4;
      this._text(ctx, pLabels[i], r.x + r.w / 2, r.y + r.h / 2, 19,
        active ? '#EAF8F0' : 'rgba(230,222,240,0.9)', 'center', 'middle');
      ctx.globalAlpha = 1;
    });

    // 开始按钮
    const sb = L.startBtn;
    const can = sel && ms.canRefine(sel.short, this.refinePortions);
    this._roundRect(ctx, sb.x, sb.y, sb.w, sb.h, 16);
    ctx.fillStyle = can ? '#3E7D3A' : COLORS.disabledDim;
    ctx.fill();
    let label = '开始提炼';
    if (job) label = '离心机忙碌中';
    else if (sel) label += '  ·  ' + this._fmtDuration((cost ? cost.seconds : 0));
    this._text(ctx, label, sb.x + sb.w / 2, sb.y + sb.h / 2, sb.fontSize,
      can ? '#FFF6E0' : 'rgba(240,230,215,0.6)', 'center', 'middle');

    // 提示
    if (this.refineHint) {
      this._text(ctx, this.refineHint.text, L.hint.x, L.hint.y, L.hint.fontSize, '#FFE9A8', 'center', 'middle');
    } else {
      this._text(ctx, '取消提炼 100% 返还材料；离线期间提炼照常推进',
        L.hint.x, L.hint.y, L.hint.fontSize, 'rgba(200,190,215,0.75)', 'center', 'middle');
    }
  }

  _handleRefineTouch(x, y) {
    const L = LAYOUT_REFINE;
    const ms = this.mineralSys;
    // 「?」→ 回看提炼教程(不关闭面板)
    if (this._panelHelpTouch(x, y, L.closeBtn, 'refinery')) return;
    if (hitRect(x, y, L.closeBtn) || !hitRect(x, y, L.sheet)) {
      this.refineOpen = false;
      return;
    }
    // 取消提炼
    if (ms.refinery.job && hitRect(x, y, L.cancelBtn)) {
      ms.cancelRefine();
      this.refineHint = { text: '已取消，原矿与辅料已全部返还', t: 2.2 };
      const gm = ms.gm;
      if (gm) SaveSystem.save(gm);
      return;
    }
    // 矿材格子
    for (let i = 0; i < REFINED_MATERIALS.length; i++) {
      if (!hitRect(x, y, this._refineCellRect(i))) continue;
      const ref = REFINED_MATERIALS[i];
      if (!ms.isRefineLayerOpen(ref.tier)) {
        this.refineHint = { text: '第' + (ref.tier + 1) + '层尚未解锁，继续下钻吧', t: 2.2 };
        return;
      }
      this.refineSel = ref.key;
      this.refinePortions = 1;
      return;
    }
    // 份数按钮
    const maxP = this.refineSel ? ms.getMaxPortions(REFINED_BY_KEY[this.refineSel].short) : 0;
    const options = [1, 5, 10, Math.max(1, maxP)];
    for (let i = 0; i < options.length; i++) {
      if (!hitRect(x, y, this._refinePortionRect(i))) continue;
      if (options[i] > maxP) {
        this.refineHint = { text: '材料不足，做不到这么多份', t: 2.0 };
        return;
      }
      this.refinePortions = options[i];
      return;
    }
    // 开始提炼
    if (hitRect(x, y, L.startBtn)) {
      if (ms.refinery.job) {
        this.refineHint = { text: '离心机正在运转，等这批出炉吧', t: 2.2 };
        return;
      }
      if (!this.refineSel) {
        this.refineHint = { text: '先选一种矿物', t: 2.0 };
        return;
      }
      const ref = REFINED_BY_KEY[this.refineSel];
      const r = ms.startRefine(ref.short, this.refinePortions);
      if (r.ok) {
        this.refineHint = { text: '开始提炼：' + ref.name + ' ×' + this.refinePortions
          + '，预计 ' + this._fmtDuration(r.job.seconds), t: 2.6 };
        this.refinePortions = 1;
        const gm = ms.gm;
        if (gm) SaveSystem.save(gm);
      } else {
        this.refineHint = { text: r.reason || '材料不足', t: 2.2 };
      }
      return;
    }
  }

  // 命中检测：返回被点击的棋盘坐标 { r, c }(未点中网格返回 null)
  _hitMineCell(x, y) {
    const g = LAYOUT_MINERAL.grid;
    for (let r = 0; r < g.rows; r++) {
      for (let c = 0; c < g.cols; c++) {
        const cx = g.x + c * (g.cellW + g.gap);
        const cy = g.y + r * (g.cellH + g.gap);
        if (x >= cx && x <= cx + g.cellW && y >= cy && y <= cy + g.cellH) {
          return { r, c };
        }
      }
    }
    return null;
  }

  // 绘制三消棋盘：48 格全量绘制(贴图) + 分阶段演出/闪光/抖动/回退叠加层
  _drawMineGrid(ctx, images) {
    const L = LAYOUT_MINERAL;
    const g = L.grid;
    const ms = this.mineralSys;
    const idx = ms.getCurrentLayer();
    const liveCells = ms.getLayerCells(idx);

    // ---------- 玩家松手后的分阶段演出：切换显示用的棋盘快照 ----------
    const seq = this.mineSeq;
    let cells = liveCells;
    let seqSwapP = -1;    // 交换对穿进度(0→1)
    let clearProg = -1;   // 消除爆裂进度(0→1)
    let seqFallP = 1;     // 下落进度(1→0，格子从上方落回)
    let seqClearCells = null;
    if (seq) {
      const swapEnd = seq.swapDur;
      const popEnd = swapEnd + seq.popDur;
      if (seq.t < swapEnd) {
        cells = seq.boardBefore;
        seqSwapP = Math.min(1, seq.t / swapEnd);
      } else if (seq.t < popEnd) {
        cells = seq.boardAfterSwap;
        clearProg = Math.min(1, (seq.t - swapEnd) / seq.popDur);
        seqClearCells = seq.steps[0] ? seq.steps[0].cells : null;
      } else {
        cells = seq.finalBoard;
        seqFallP = 1 - Math.min(1, (seq.t - popEnd) / seq.fallDur);
      }
    }

    const clearSet = {};
    if (seqClearCells) {
      seqClearCells.forEach((p) => { clearSet[p.r + ',' + p.c] = true; });
    } else if (this.mineClearAnim) {
      // 矿工动作的消除动画
      clearProg = 1 - Math.max(0, Math.min(1, this.mineClearAnim.t / (this.mineClearAnim.max || 0.22)));
      this.mineClearAnim.cells.forEach((p) => { clearSet[p.r + ',' + p.c] = true; });
    }
    // 连锁/矿工动作的闪光叠加(带 delay 的到点才亮)
    const flashMap = {};
    this.mineFlashes.forEach((f) => {
      if (f.delay > 0) return;
      const a = Math.max(0, f.t / (f.max || 0.35));
      f.cells.forEach((p) => { flashMap[p.r + ',' + p.c] = Math.max(flashMap[p.r + ',' + p.c] || 0, a); });
    });
    // 选中格高亮(等待与相邻格交换)
    const sel = this.mineSel;
    // 交换位移动画：两格互相对穿(进度 p：0=原位 → 1=到位)
    const swapA = this.mineSwapAnim;
    let swapP = swapA ? 1 - Math.max(0, Math.min(1, swapA.t / (swapA.max || 0.16))) : 0;
    if (seqSwapP >= 0) swapP = seqSwapP;
    // 交换无效/失手红闪
    const failMap = {};
    if (this.mineFailFlash && !(this.mineFailFlash.delay > 0)) {
      const a = Math.max(0, this.mineFailFlash.t / (this.mineFailFlash.max || 0.3));
      this.mineFailFlash.cells.forEach((p) => { failMap[p.r + ',' + p.c] = a; });
    }
    // 消除后的落下动画：每格按其下落行数从上方滑入(p 由 1→0)
    let fallArr = this.mineFall ? this.mineFall.fall : null;
    let fallP = this.mineFall ? Math.max(0, Math.min(1, this.mineFall.t / (this.mineFall.max || 0.3))) : 0;
    if (seq && seq.fell) {
      fallArr = seq.steps[0] ? seq.steps[0].fall : null;
      fallP = seqFallP;
    }
    const sh = this.mineShake;
    // 拖拽预览：按住并把手指移到相邻格时，两块矿物各走一半(松手才真正交换)
    const drag = this.mineDrag;
    let dragDX = 0, dragDY = 0;
    if (drag && drag.dir && drag.p > 0) {
      dragDX = drag.dir.dc * (g.cellW + g.gap) * drag.p;
      dragDY = drag.dir.dr * (g.cellH + g.gap) * drag.p;
    }
    // 交换失败回退：前移(0~0.13s) → 抖动(0.13~0.32s) → 回退(0.32~0.52s)
    const fa = this.mineFailAnim;
    let faMove = 0, faShake = 0;
    if (fa) {
      const el = fa.max - fa.t;
      if (el < 0.13) {
        const q = el / 0.13;
        faMove = 1 - Math.pow(1 - q, 3);
      } else if (el < 0.32) {
        faMove = 1;
        const q = (el - 0.13) / 0.19;
        faShake = Math.sin(el * 62) * 6 * (1 - q * 0.6);
      } else {
        const q = Math.max(0, Math.min(1, (el - 0.32) / 0.20));
        const e = q * q * (3 - 2 * q); // smoothstep 回退
        faMove = 1 - e + Math.sin(q * Math.PI) * 0.10; // 末尾轻微过冲，像被弹回去
      }
    }

    for (let r = 0; r < g.rows; r++) {
      for (let c = 0; c < g.cols; c++) {
        const id = cells[r * g.cols + c];
        let x = g.x + c * (g.cellW + g.gap);
        let y = g.y + r * (g.cellH + g.gap);
        const key = r + ',' + c;
        let scale = 1, alpha = 1;
        if (clearProg >= 0 && clearSet[key]) {
          // 先鼓一下再缩没：视觉上像"被敲碎"，比单纯缩小更有打击感
          const bulge = Math.sin(Math.min(1, clearProg / 0.45) * Math.PI / 2) * 0.16;
          scale = 1 + bulge - 0.72 * Math.max(0, clearProg - 0.35) / 0.65;
          alpha = 1 - Math.max(0, clearProg - 0.45) / 0.55;
        }
        // 选中格：抬起 + 放大(等待交换)
        const isSel = sel && sel.r === r && sel.c === c;
        if (isSel) { scale = Math.max(scale, 1.12); y -= 6; }
        // 交换位移：a 格的矿物滑向 b 格，b 格的滑向 a 格
        if (seqSwapP >= 0 && seqSwapP < 1) {
          // 快照尚未交换：原位内容正向滑出(0=原位 → 1=对面)
          const dx = (seq.b.c - seq.a.c) * (g.cellW + g.gap) * seqSwapP;
          const dy = (seq.b.r - seq.a.r) * (g.cellH + g.gap) * seqSwapP;
          if (r === seq.a.r && c === seq.a.c) { x += dx; y += dy; scale = Math.max(scale, 1.08); }
          else if (r === seq.b.r && c === seq.b.c) { x -= dx; y -= dy; scale = Math.max(scale, 1.08); }
        } else if (swapA && swapP < 1) {
          // 数据已交换(矿工动作)：把对面内容反向滑回，视觉上仍是"两块对穿"
          const dx = (swapA.b.c - swapA.a.c) * (g.cellW + g.gap) * (1 - swapP);
          const dy = (swapA.b.r - swapA.a.r) * (g.cellH + g.gap) * (1 - swapP);
          if (r === swapA.a.r && c === swapA.a.c) { x += dx; y += dy; scale = Math.max(scale, 1.08); }
          else if (r === swapA.b.r && c === swapA.b.c) { x -= dx; y -= dy; scale = Math.max(scale, 1.08); }
        }
        // 拖拽预览位移
        if (dragDX !== 0 || dragDY !== 0) {
          if (drag.anchor.r === r && drag.anchor.c === c) { x += dragDX; y += dragDY; scale = Math.max(scale, 1.06); }
          else if (drag.cur && drag.cur.r === r && drag.cur.c === c) { x -= dragDX; y -= dragDY; scale = Math.max(scale, 1.02); }
        }
        // 失败回退位移：两块一起滑出去、抖一下、再滑回原位
        if (fa) {
          const fdx = (fa.b.c - fa.a.c) * (g.cellW + g.gap) * faMove;
          const fdy = (fa.b.r - fa.a.r) * (g.cellH + g.gap) * faMove;
          if (r === fa.a.r && c === fa.a.c) { x += fdx + faShake; y += fdy; }
          else if (r === fa.b.r && c === fa.b.c) { x -= fdx - faShake; y -= fdy; }
        }
        // 落下偏移(从上方滑入)
        if (fallArr) {
          const d = fallArr[r * g.cols + c] || 0;
          if (d > 0) y -= d * (g.cellH + g.gap) * fallP;
        }
        if (sh && sh.r === r && sh.c === c) x += Math.sin(sh.t * 60) * 6; // 无效交换抖动
        this._drawMineCell(ctx, idx, id, x, y, g.cellW, g.cellH, images, scale, alpha);
        // 选中描边(金发光)
        if (isSel) {
          ctx.save();
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(255,236,170,0.95)';
          this._roundRect(ctx, x, y, g.cellW, g.cellH, 10);
          ctx.stroke();
          ctx.restore();
        }
        // 交换无效红闪
        if (failMap[key]) {
          ctx.save();
          ctx.globalAlpha = failMap[key] * 0.6;
          this._roundRect(ctx, x, y, g.cellW, g.cellH, 10);
          ctx.fillStyle = '#E05A6B';
          ctx.fill();
          ctx.restore();
        }
        if (flashMap[key]) {
          const a = flashMap[key];
          const fx = this._img(images, 'mineui/fx_hit');
          const s = g.cellW * (1.0 + (1 - a) * 0.4);
          ctx.globalAlpha = a;
          if (fx) ctx.drawImage(fx, x + g.cellW / 2 - s / 2, y + g.cellH / 2 - s / 2, s, s);
          else { ctx.fillStyle = 'rgba(255,236,170,0.9)'; ctx.fillRect(x, y, g.cellW, g.cellH); }
          ctx.globalAlpha = 1;
        }
      }
    }
    // 矿工动作目标高亮 + 徽记(挂机表演：立绘移到目标组)
    if (this.minerTarget) {
      const t = this.minerTarget;
      const tx = g.x + t.c * (g.cellW + g.gap);
      const ty = g.y + t.r * (g.cellH + g.gap);
      const p = Math.max(0, Math.min(1, t.t / (t.max || 0.6)));
      ctx.globalAlpha = 0.85 * p;
      this._drawMinerOnCell(ctx, ms.getMinerCount(), tx, ty, g.cellW, g.cellH, images);
      ctx.globalAlpha = 1;
    }
  }

  // 绘制单个棋盘格子：矿物元素图；土用程序化黏土块兜底(如有 mine/dirt 贴图则优先)
  // scale/alpha 供消除动画缩放淡出
  _drawMineCell(ctx, idx, id, x, y, w, h, images, scale, alpha) {
    const ms = this.mineralSys;
    const info = ms.getElementInfo(idx, id);
    const s = scale == null ? 1 : scale;
    const a = alpha == null ? 1 : alpha;
    ctx.save();
    ctx.globalAlpha = a;
    let dw = w * s, dh = h * s;
    x = x + (w - dw) / 2; y = y + (h - dh) / 2; w = dw; h = dh;

    const dirt = info.dirt;
    const cellImg = this._img(images, dirt ? 'mineui/cell_empty' : 'mineui/card_cell');
    // 无缝拼接：素材卡片本体四周自带透明留白(整张铺进格子会露出明显空隙)。
    // 先铺满整格实心底(填掉卡片圆角的缺口)，再把素材"实体区"精确铺满整格 → 相邻格严丝合缝。
    ctx.fillStyle = dirt ? COLORS.mineralDirtBase : COLORS.mineralTileFrame;
    ctx.fillRect(x, y, w, h);
    if (cellImg) {
      const src = dirt ? MINE_TILE_SRC.dirt : MINE_TILE_SRC.card;
      ctx.drawImage(cellImg, src[0], src[1], src[2], src[3], x, y, w, h);
    } else if (!dirt) {
      ctx.fillStyle = COLORS.mineralCardBg;
      ctx.fillRect(x, y, w, h);
      ctx.lineWidth = 2;
      ctx.strokeStyle = COLORS.mineralCardBorder;
      ctx.strokeRect(x, y, w, h);
    }
    // 立体浮雕边框：上/左高光 + 下/右阴影 → 相邻格的高光/阴影自然拼成接缝，格块像凸起的宝石砖
    this._bevelCell(ctx, x, y, w, h);
    const icoSize = w * 0.66;
    const icoX = x + (w - icoSize) / 2, icoY = y + (h - icoSize) / 2;
    if (dirt) {
      // 土格整格就是泥土贴图(cell_empty)本身，不再叠加土块图标：
      // 仅在贴图缺失时才用程序化黏土块兜底，免得格面被一层褐色方块盖住。
      if (!cellImg) {
        this._roundRect(ctx, x, y, w, h, 6);
        ctx.fillStyle = '#8A6B4F'; ctx.fill();
        this._roundRect(ctx, x, y, w, h * 0.32, 6);
        ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
      }
    } else {
      const icoImg = images && info.img ? images[info.img] : null;
      if (icoImg && icoImg.width) {
        ctx.drawImage(icoImg, icoX, icoY, icoSize, icoSize);
      } else {
        this._text(ctx, info.icon, x + w / 2, y + h / 2, w * 0.5, COLORS.mineInk, 'center', 'middle');
      }
      // 最深层深矿变体(星核神石/秘矿)：叠加发光色调
      if (info.deepVariant) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        this._roundRect(ctx, icoX, icoY, icoSize, icoSize, icoSize / 2);
        ctx.fillStyle = 'rgba(255,214,110,0.35)'; ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // 棋盘格的立体浮雕边框：上/左高光 + 下/右阴影。
  // 相邻格的高光边与阴影边在接缝处自然拼成一条双色缝 → 既无缝又立体，且不会像整圈描边那样重叠加粗。
  _bevelCell(ctx, x, y, w, h) {
    const inset = Math.max(1.5, w * 0.028);
    const lw = Math.max(1.5, w * 0.032);
    ctx.save();
    ctx.lineCap = 'butt';
    ctx.lineWidth = lw;
    // 上/左：高光边
    ctx.beginPath();
    ctx.moveTo(x, y + inset);
    ctx.lineTo(x + w, y + inset);
    ctx.moveTo(x + inset, y);
    ctx.lineTo(x + inset, y + h);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.stroke();
    // 下/右：阴影边
    ctx.beginPath();
    ctx.moveTo(x, y + h - inset);
    ctx.lineTo(x + w, y + h - inset);
    ctx.moveTo(x + w - inset, y);
    ctx.lineTo(x + w - inset, y + h);
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.stroke();
    ctx.restore();
  }

  // 在格子上画猫矿工徽记(badge_miner，左上角；多矿工同格显示数字)
  _drawMinerOnCell(ctx, count, x, y, w, h, images) {
    const bd = this._img(images, 'mineui/badge_miner');
    const s = 26, bx = x + 1, by = y + 1;
    if (bd) {
      ctx.drawImage(bd, bx, by, s, s);
    } else {
      ctx.beginPath();
      ctx.arc(bx + s / 2, by + s / 2, s / 2, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.mineralExchange;
      ctx.fill();
      this._text(ctx, '🐱', bx + s / 2, by + s / 2 + 1, 15, '#FFFFFF', 'center', 'middle');
    }
    if (count > 1) {
      this._text(ctx, String(count), bx + s - 4, by + s - 4, 12, '#FFFFFF', 'center', 'middle');
    }
  }

  // 底部四按钮：下钻 / 雇佣 / 兑换(本层两矿) / 离心提炼
  _drawMineButtons(ctx, images) {
    const L = LAYOUT_MINERAL;
    const ms = this.mineralSys;
    this._drawMineButton(ctx, images, 'mineui/btn_drill', L.descendBtn, '下钻', ms.canDescend(), 'descend');
    this._drawMineButton(ctx, images, 'mineui/btn_hire', L.hireBtn, '雇佣', ms.canHire(), 'hire');
    this._drawMineButton(ctx, images, 'mineui/btn_exchange', L.exchangeBtn, '兑换', ms.canExchange(), 'exchange');
    this._drawMineButton(ctx, images, 'mineui/btn_hire', L.refineBtn, '提炼', ms.isRefineryUnlocked(), 'refine');
  }

  // 矿洞加速双选：两块竖向小卡，每块都是「看广告免费 / 花铃铛币」两条独立路径
  _drawMineCoinShop(ctx) {
    const cs = LAYOUT_MINERAL.coinShop;
    const gm = this._gm();
    const ms = this.mineralSys;
    const ac = gm ? gm.adCoinSys : null;
    const ad = gm ? gm.adSys : null;
    const canHireMore = ms.getMinerCount() < ms.getMaxMiners();
    const hasMiner = ms.getMinerCount() > 0;
    const cards = [
      { r: { x: cs.x, y: cs.hire.y, w: cs.w, h: cs.hire.h }, title: '矿工到位',
        scene: 'mine_hire', ok: canHireMore, cfg: cs.hire },
      { r: { x: cs.x, y: cs.dig.y, w: cs.w, h: cs.dig.h }, title: '挖矿加次',
        scene: 'mine_extra', ok: hasMiner, cfg: cs.dig },
    ];
    for (const c of cards) {
      const r = c.r;
      this._roundRect(ctx, r.x, r.y + 3, r.w, r.h, 14);
      ctx.fillStyle = 'rgba(40,28,12,0.30)';
      ctx.fill();
      this._roundRect(ctx, r.x, r.y, r.w, r.h, 14);
      ctx.fillStyle = '#FFF6E2';
      ctx.fill();
      this._text(ctx, c.title, r.x + r.w / 2, r.y + 16, c.cfg.titleFS, '#6B4A24', 'center', 'middle');

      const bx = r.x + 6;
      const bw = r.w - 12;
      const freeY = r.y + 30;
      const coinY = r.y + 74;
      const adChk = ad ? ad.canShowPlacement(c.scene) : { ok: false };
      const adOk = c.ok && (!adChk || adChk.ok !== false);
      const price = ac ? ac.scenePrice(c.scene) : 12;
      const coinChk = ac ? ac.canSpendScene(c.scene) : { ok: false };
      const coinOk = c.ok && coinChk.ok;

      this._roundRect(ctx, bx, freeY, bw, c.cfg.btnH, 10);
      ctx.fillStyle = adOk ? '#3E7D3A' : 'rgba(150,140,130,0.55)';
      ctx.fill();
      this._text(ctx, '📺 免费', bx + bw / 2, freeY + c.cfg.btnH / 2, c.cfg.btnFont,
        adOk ? '#FFF6E0' : 'rgba(245,240,230,0.8)', 'center', 'middle');

      this._roundRect(ctx, bx, coinY, bw, c.cfg.btnH, 10);
      ctx.fillStyle = coinOk ? '#C98A18' : 'rgba(150,140,130,0.55)';
      ctx.fill();
      this._text(ctx, '🪙' + price, bx + bw / 2, coinY + c.cfg.btnH / 2, c.cfg.btnFont,
        coinOk ? '#FFFBF0' : 'rgba(245,240,230,0.8)', 'center', 'middle');
    }
  }

  // 矿工立即到位 / 挖矿加次：看广告免费
  _mineShopByAd(scene) {
    if (this._tapBlocked('mine:' + scene + ':ad')) return;
    const gm = this._gm();
    const ms = this.mineralSys;
    if (scene === 'mine_hire' && ms.getMinerCount() >= ms.getMaxMiners()) {
      this._buttonFloat('矿工已满', LAYOUT_MINERAL.hireBtn);
      return;
    }
    if (scene === 'mine_extra' && ms.getMinerCount() <= 0) {
      this._buttonFloat('先雇一名矿工', LAYOUT_MINERAL.hireBtn);
      return;
    }
    const ad = gm.adSys;
    if (!ad) { this._buttonFloat('广告暂时不可用', LAYOUT_MINERAL.hireBtn); return; }
    if (this._adPlaying) { this._buttonFloat('广告还在播，稍等一下', LAYOUT_MINERAL.hireBtn); return; }
    const chk = ad.canShowPlacement(scene);
    if (chk && chk.ok === false) { this._buttonFloat('今天的广告次数用完了', LAYOUT_MINERAL.hireBtn); return; }
    this._adPlaying = true;
    ad.showPlacement(scene, (r) => {
      this._adPlaying = false;
      if (!r || !r.ok) { this._buttonFloat('广告没看完，这次没有加成', LAYOUT_MINERAL.hireBtn); return; }
      if (scene === 'mine_hire') {
        if (!ms.instantHire()) { this._buttonFloat('矿工已满', LAYOUT_MINERAL.hireBtn); return; }
        this._buttonFloat('新矿工到位！', LAYOUT_MINERAL.hireBtn, true);
      } else {
        if (!ms.extraDig()) { this._buttonFloat('棋盘暂时没有可挖的组合', LAYOUT_MINERAL.hireBtn); return; }
        this._buttonFloat('矿工多挖了一次！', LAYOUT_MINERAL.hireBtn, true);
      }
      gm.save();
    });
  }

  // 矿工立即到位 / 挖矿加次：花铃铛币
  _mineShopByCoin(scene) {
    if (this._tapBlocked('mine:' + scene + ':coin')) return;
    const gm = this._gm();
    const ms = this.mineralSys;
    if (scene === 'mine_hire' && ms.getMinerCount() >= ms.getMaxMiners()) {
      this._buttonFloat('矿工已满', LAYOUT_MINERAL.hireBtn);
      return;
    }
    if (scene === 'mine_extra' && ms.getMinerCount() <= 0) {
      this._buttonFloat('先雇一名矿工', LAYOUT_MINERAL.hireBtn);
      return;
    }
    const ac = gm.adCoinSys;
    if (!ac) { this._buttonFloat('暂时用不了铃铛币', LAYOUT_MINERAL.hireBtn); return; }
    const chk = ac.canSpendScene(scene);
    if (!chk.ok) {
      const tip = chk.reason === 'limit' ? '今天的次数用完了'
        : '还差 ' + Math.max(0, (chk.need || 0) - (chk.left || 0)) + ' 枚铃铛币';
      this._buttonFloat(tip, LAYOUT_MINERAL.hireBtn);
      return;
    }
    const paid = ac.spendScene(scene);
    if (!paid.ok) { this._buttonFloat('铃铛币不足', LAYOUT_MINERAL.hireBtn); return; }
    if (scene === 'mine_hire') {
      if (!ms.instantHire()) { this._buttonFloat('矿工已满', LAYOUT_MINERAL.hireBtn); return; }
      this._buttonFloat('新矿工到位！', LAYOUT_MINERAL.hireBtn, true);
    } else {
      if (!ms.extraDig()) { this._buttonFloat('棋盘暂时没有可挖的组合', LAYOUT_MINERAL.hireBtn); return; }
      this._buttonFloat('矿工多挖了一次！', LAYOUT_MINERAL.hireBtn, true);
    }
    gm.save();
  }


  // 记录一次按钮按压反馈(key: close/pick/hire/descend/exchange)；update 中按 t 回弹
  _pressButton(key) {
    this.pressedKey = key;
    this.btnPress = { key, t: 0.18, max: 0.18 };
  }

  // 按钮当前缩放：按住中 0.93；松手后随 btnPress 计时从 0.93 回到 1(明显"弹一下")
  _btnScale(key) {
    let s = this.pressedKey === key ? 0.93 : 1;
    if (this.btnPress && this.btnPress.key === key) {
      const p = Math.max(0, Math.min(1, this.btnPress.t / (this.btnPress.max || 0.18)));
      s = Math.min(s, 1 - 0.07 * p);
    }
    return s;
  }

  // 单枚按钮：像素素材按"实体区"铺满按钮矩形 + 居中单行大字
  // (牌面中央自带猫爪徽记，文字加奶油描边，压上去仍清晰)；缺图回退旧版实心圆角按钮
  // assetKey：mineui 素材键(用于取图与源矩形)；pressKey：按压反馈键(close/pick/hire/descend/exchange)
  _drawMineButton(ctx, images, assetKey, r, label, enabled, pressKey) {
    const img = this._img(images, assetKey);
    const sc = this._btnScale(pressKey);
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    ctx.save();
    if (sc < 1) { ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy); }
    if (img) {
      const src = MINE_PLATE_SRC[assetKey];
      ctx.globalAlpha = enabled ? 1 : 0.55;
      if (src) ctx.drawImage(img, src[0], src[1], src[2], src[3], r.x, r.y, r.w, r.h);
      else ctx.drawImage(img, r.x, r.y, r.w, r.h);
      ctx.globalAlpha = 1;
    } else {
      this._roundRect(ctx, r.x, r.y, r.w, r.h, 14);
      ctx.fillStyle = enabled ? COLORS.mineralExchange : COLORS.disabledDim;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = COLORS.mineralCardBorder;
      ctx.stroke();
    }
    if (sc < 1) { // 按压中：叠一层压暗 + 金环，强化点击反馈
      this._roundRect(ctx, r.x, r.y, r.w, r.h, 14);
      ctx.fillStyle = 'rgba(20,12,40,0.16)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,236,170,0.75)';
      ctx.stroke();
    }
    if (img) { // 奶油描边：单行大字压在中央猫爪徽记上也读得清
      ctx.font = fontPx(r.fontSize) + 'px ' + FONT_TABLE.title;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,247,226,0.95)';
      ctx.strokeText(label, cx, cy);
    }
    this._text(ctx, label, cx, cy, r.fontSize,
      img ? (enabled ? COLORS.mineInkStrong : COLORS.mineInkSub) : COLORS.mineralBtnText, 'center', 'middle');
    ctx.restore();
  }

  // ============ 交易中心 overlay（点击"喵喵交易中心"后全屏展开）============
  // 市场不再发行中间货币：订单都是「付出一份资源 ↔ 换回另一份资源」的物物交换，
  // 偶尔出现外观订单(用资源直接买外观，价格含时间溢价)。
  // 订单生成/折算见 src/TradeSystem.js，参数见 config.TRADE_CONFIG。
  _drawTradeOverlay(ctx, images) {
    const L = LAYOUT_TRADE;
    const gm = this._gm();
    const ts = gm && gm.tradeSys;
    const views = ts ? ts.view() : [];
    const score = gm ? gm.score : 0;

    // 全屏深紫底
    ctx.fillStyle = COLORS.mineralBg;
    vp.fillFull(ctx);

    // 顶部栏
    ctx.fillStyle = COLORS.mineralHeaderBg;
    ctx.fillRect(0, L.header.y, DESIGN_W, L.header.h);
    this._text(ctx, '🏛 喵喵交易中心', L.headerTitle.x, L.headerTitle.y, L.headerTitle.fontSize, COLORS.scoreWhite, 'center', 'top');
    this._text(ctx, '🌿 猫草 ' + fmtBtn(Math.floor(score)),
      L.headerScore.x, L.headerScore.y, L.headerScore.fontSize, COLORS.mineralValue, 'center', 'top');

    // 关闭按钮
    const cb = L.closeBtn;
    if (images['ui/icon_close']) {
      this._drawAspect(ctx, images['ui/icon_close'], cb.x + 4, cb.y + 4, cb.w - 8, cb.h - 8);
    } else {
      this._roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 12);
      ctx.fillStyle = 'rgba(26,16,60,0.6)';
      ctx.fill();
      this._text(ctx, '✕', cb.x + cb.w / 2, cb.y + cb.h / 2, cb.fontSize, COLORS.mineralBtnText, 'center', 'middle');
    }
    // 「?」教程回看：与 ✕ 同尺寸，贴在左侧
    this._drawPanelHelp(ctx, cb, { radius: 12 });

    // 刷新条：左侧剩次数/恢复倒计时，右侧免费刷新按钮
    const rb = L.refreshBar;
    this._roundRect(ctx, rb.x, rb.y, rb.w, rb.h, 14);
    ctx.fillStyle = 'rgba(255,246,224,0.10)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,236,170,0.28)';
    ctx.stroke();

    const charges = ts ? ts.state.freeCharges : 0;
    const maxCharges = TRADE_CONFIG.FREE_MAX_CHARGES;
    const nextSec = ts ? ts.nextFreeSeconds() : 0;
    const restoreText = charges >= maxCharges ? '已存满' : (this._fmtCountdown(nextSec) + ' 后恢复');
    this._text(ctx, '🔄 免费刷新 ' + charges + '/' + maxCharges + '  ·  ' + restoreText,
      L.refreshText.x, L.refreshText.y, L.refreshText.fontSize, COLORS.scoreWhite, 'left', 'middle');

    const rbtn = L.refreshBtn;
    const canFree = charges > 0;
    if (images['ui/btn_long']) {
      this._draw9Slice(ctx, images['ui/btn_long'], rbtn.x, rbtn.y, rbtn.w, rbtn.h, 185, 100);
      this._text(ctx, '刷新全部订单', rbtn.x + rbtn.w / 2, rbtn.y + rbtn.h / 2, rbtn.fontSize,
        canFree ? COLORS.countInk : COLORS.costInk, 'center', 'middle');
    } else {
      this._roundRect(ctx, rbtn.x, rbtn.y, rbtn.w, rbtn.h, 12);
      ctx.fillStyle = canFree ? COLORS.mineralExchange : 'rgba(120,100,70,0.45)';
      ctx.fill();
      this._text(ctx, '刷新全部订单', rbtn.x + rbtn.w / 2, rbtn.y + rbtn.h / 2, rbtn.fontSize, '#FFFFFF', 'center', 'middle');
    }

    // 订单卡
    for (let i = 0; i < views.length; i++) this._drawTradeCard(ctx, images, views[i], i);

    // 面板底部提示
    if (this.tradeHint) {
      this._text(ctx, this.tradeHint.text, DESIGN_W / 2, 1232, 19, COLORS.mineralValue, 'center', 'middle');
    }
  }

  // 单张订单卡：左「支付」→ 右「获得」，右下成交，右上广告刷新
  _drawTradeCard(ctx, images, v, i) {
    const L = LAYOUT_TRADE;
    const C = L.card;
    const x = C.x;
    const y = C.y0 + i * (C.h + C.gap);
    const o = v.order;
    const isCos = o.kind === 'cosmetic';
    const cosItem = isCos ? COSMETIC_ITEMS.find((c) => c.id === o.cosmeticId) : null;
    const rar = cosItem ? (COSMETIC_RARITY[cosItem.rarity] || COSMETIC_RARITY.common) : null;

    // 卡片底板
    this._roundRect(ctx, x, y, C.w, C.h, 16);
    ctx.fillStyle = isCos ? 'rgba(74,44,110,0.92)' : 'rgba(38,26,82,0.92)';
    ctx.fill();
    ctx.lineWidth = isCos ? 2.5 : 1.5;
    ctx.strokeStyle = isCos ? 'rgba(246,196,120,0.9)' : 'rgba(150,170,255,0.32)';
    ctx.stroke();

    // 订单标签
    const tag = isCos ? ('外观订单 · ' + (rar ? rar.name : '稀有')) : '以物易物';
    this._text(ctx, tag, x + L.cardTitle.x, y + L.cardTitle.y, L.cardTitle.fontSize,
      isCos ? '#FFD98A' : COLORS.mineralOutput, 'left', 'middle');

    // 支付 → 获得
    this._drawTradeRes(ctx, images, v.pay, x + L.payX, y + 56);
    this._text(ctx, '→', x + 284, y + 84, 30, COLORS.mineralValue, 'center', 'middle');
    if (isCos && cosItem) {
      this._drawTradeCosmetic(ctx, images, cosItem, x + L.gainX, y + 56);
    } else {
      this._drawTradeRes(ctx, images, v.gain, x + L.gainX, y + 56);
    }

    // 底部说明
    let foot = isCos ? '省下制作时间，价格含溢价' : '换回的资源按猫草时间价值折算';
    if (!v.canPay) foot = '手上的「' + v.pay.name + '」不够，先攒一攒';
    this._text(ctx, foot, x + L.cardTitle.x, y + L.hintY, L.hintFS,
      v.canPay ? COLORS.mineralValue : COLORS.costInk, 'left', 'middle');

    // 成交按钮
    const eb = L.exchangeBtn;
    const bx = x + eb.x;
    const by = y + eb.y;
    this._roundRect(ctx, bx, by, eb.w, eb.h, 12);
    ctx.fillStyle = v.canPay ? COLORS.mineralExchange : 'rgba(120,100,70,0.45)';
    ctx.fill();
    this._text(ctx, v.canPay ? '成交' : '资源不足', bx + eb.w / 2, by + eb.h / 2, eb.fontSize, '#FFFFFF', 'center', 'middle');

    // 广告刷新按钮(每张订单每天 1 次，受全市场每日额度限制)
    const ab = L.adBtn;
    const ax = x + ab.x;
    const ay = y + ab.y;
    const adUsable = !v.adUsed && v.adLeft > 0;
    const cb = L.coinBtn;
    const coinChk = this._gm().adCoinSys ? this._gm().adCoinSys.canSpendScene('trade_refresh') : { ok: false };
    // 花铃铛币刷新按钮：与广告刷新并列，两个独立可点；币不够变暗
    const coinPrice = this._gm().adCoinSys ? this._gm().adCoinSys.scenePrice('trade_refresh') : 6;
    this._roundRect(ctx, x + cb.x, y + cb.y, cb.w, cb.h, 10);
    ctx.fillStyle = coinChk.ok ? 'rgba(201,138,24,0.95)' : 'rgba(120,108,92,0.55)';
    ctx.fill();
    this._text(ctx, '🪙' + coinPrice + ' 刷新', x + cb.x + cb.w / 2, y + cb.y + cb.h / 2,
      cb.fontSize, coinChk.ok ? '#FFFBF0' : 'rgba(245,240,230,0.75)', 'center', 'middle');
    this._roundRect(ctx, ax, ay, ab.w, ab.h, 10);
    ctx.fillStyle = adUsable ? 'rgba(246,196,120,0.92)' : 'rgba(120,108,92,0.55)';
    ctx.fill();
    let adText = '📺 刷新';
    if (v.adUsed) adText = '今日已刷';
    else if (v.adLeft <= 0) adText = '广告次数用完';
    this._text(ctx, adText, ax + ab.w / 2, ay + ab.h / 2, ab.fontSize,
      adUsable ? '#4A2C0A' : 'rgba(255,246,224,0.7)', 'center', 'middle');
  }

  // 订单里的资源块(图标 + 名称 + 数量)
  _drawTradeRes(ctx, images, res, bx, by) {
    if (!res) return;
    const L = LAYOUT_TRADE;
    const size = L.iconSize;
    const img = res.iconImg ? images[res.iconImg] : null;
    if (img) {
      this._drawAspect(ctx, img, bx, by, size, size);
    } else {
      ctx.beginPath();
      ctx.arc(bx + size / 2, by + size / 2, size / 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,246,224,0.16)';
      ctx.fill();
      this._text(ctx, res.icon || '🌿', bx + size / 2, by + size / 2, 28, '#FFF6E0', 'center', 'middle');
    }
    this._text(ctx, res.name, bx + size + 12, by + 12, L.nameFS, COLORS.scoreWhite, 'left', 'middle');
    this._text(ctx, '×' + fmtCompact(res.amount), bx + size + 12, by + 38, L.amountFS, '#FFD98A', 'left', 'middle');
  }

  // 订单里的外观块(图标 + 名称 + 品质)
  _drawTradeCosmetic(ctx, images, item, bx, by) {
    const L = LAYOUT_TRADE;
    const size = L.iconSize;
    const rar = COSMETIC_RARITY[item.rarity] || COSMETIC_RARITY.common;
    const img = images[item.icon];
    if (img) {
      this._drawAspect(ctx, img, bx, by, size, size);
    } else {
      ctx.beginPath();
      ctx.arc(bx + size / 2, by + size / 2, size / 2, 0, Math.PI * 2);
      ctx.fillStyle = rar.color;
      ctx.fill();
    }
    this._text(ctx, item.name, bx + size + 12, by + 12, L.nameFS, COLORS.scoreWhite, 'left', 'middle');
    this._text(ctx, '[' + rar.name + ']', bx + size + 12, by + 38, 14, rar.color, 'left', 'middle');
  }

  // 倒计时文案：≥1 小时显示 h:mm:ss，否则 m:ss
  _fmtCountdown(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const ss = (r < 10 ? '0' : '') + r;
    if (h > 0) return h + ':' + (m < 10 ? '0' + m : m) + ':' + ss;
    return m + ':' + ss;
  }

  _handleTradeTouch(x, y) {
    const L = LAYOUT_TRADE;
    const gm = this._gm();
    const ts = gm && gm.tradeSys;
    // 「?」→ 回看交易中心教程(不关闭面板)
    if (this._panelHelpTouch(x, y, L.closeBtn, 'trade')) return;
    // 关闭按钮 → 落盘后关闭
    if (hitRect(x, y, L.closeBtn)) {
      this.tradeOpen = false;
      if (gm) SaveSystem.save(gm);
      return;
    }
    if (!ts) return;

    // 免费刷新：消耗 1 次，重挂全部订单
    if (hitRect(x, y, L.refreshBtn)) {
      const r = ts.freeRefresh();
      this.tradeHint = r.ok
        ? { text: '市场换了一批新订单', t: 1.6 }
        : { text: '免费刷新次数用完了，等一会儿再来', t: 1.8 };
      return;
    }

    // 订单卡：成交 / 广告刷新
    const views = ts.view();
    for (let i = 0; i < views.length; i++) {
      const v = views[i];
      const C = L.card;
      const cx = C.x;
      const cy = C.y0 + i * (C.h + C.gap);

      const eb = L.exchangeBtn;
      if (hitRect(x, y, { x: cx + eb.x, y: cy + eb.y, w: eb.w, h: eb.h })) {
        const gainName = v.order.kind === 'cosmetic' && v.gain && v.gain.name
          ? v.gain.name : (v.gain ? v.gain.name : '');
        const r = ts.execute(i);
        if (r.ok) {
          this.tradeHint = { text: '成交！换到「' + (gainName || '货物') + '」', t: 2.0 };
        } else if (r.reason === 'insufficient') {
          this.tradeHint = { text: '手上的「' + v.pay.name + '」不够，先攒一攒', t: 1.8 };
        }
        return;
      }

      const cb = L.coinBtn;
      if (hitRect(x, y, { x: cx + cb.x, y: cy + cb.y, w: cb.w, h: cb.h })) {
        this._tradeRefreshByCoin(i);
        return;
      }
      const ab = L.adBtn;
      if (hitRect(x, y, { x: cx + ab.x, y: cy + ab.y, w: ab.w, h: ab.h })) {
        ts.adRefresh(i, (r) => {
          if (r && r.ok) this.tradeHint = { text: '这张订单已经换掉了', t: 1.8 };
          else this.tradeHint = { text: this._tradeAdFailReason(r && r.reason), t: 1.8 };
        });
        return;
      }
    }
  }

  // 花铃铛币刷新单张订单：币不够只提示差额；写状态前二次校验订单仍存在
  _tradeRefreshByCoin(i) {
    if (this._tapBlocked('trade:refresh:' + i)) return;
    const gm = this._gm();
    const ts = gm.tradeSys;
    if (!ts || !ts.state.orders[i]) { this.tradeHint = { text: '这张订单已经不存在了', t: 1.5 }; return; }
    const ac = gm.adCoinSys;
    if (!ac) { this.tradeHint = { text: '暂时用不了铃铛币，先看广告吧', t: 1.8 }; return; }
    const chk = ac.canSpendScene('trade_refresh');
    if (!chk.ok) {
      const tip = chk.reason === 'limit' ? '今天的铃铛币刷新次数用完了'
        : '还差 ' + Math.max(0, (chk.need || 0) - (chk.left || 0)) + ' 枚铃铛币';
      this.tradeHint = { text: tip, t: 1.8 };
      return;
    }
    const paid = ac.spendScene('trade_refresh');
    if (!paid.ok) { this.tradeHint = { text: '铃铛币不足，刷新没有扣费', t: 1.8 }; return; }
    if (!ts.refreshOrder(i)) { this.tradeHint = { text: '这张订单已经不存在了', t: 1.5 }; return; }
    this.tradeHint = { text: '花 ' + ac.scenePrice('trade_refresh') + ' 枚铃铛币换掉了这张订单', t: 1.8 };
    gm.save();
  }

  // 广告刷新失败的玩家视角提示
  _tradeAdFailReason(reason) {
    if (reason === 'order_used') return '这张订单今天已经用广告刷新过了';
    if (reason === 'daily_limit') return '今天的广告刷新次数用完了';
    if (reason === 'unavailable' || reason === 'no_ad') return '广告暂时不可用，稍后再试';
    return '广告没有看完，订单没有刷新';
  }

  // ============ 触摸处理 ============
  handleTouch(x, y) {
    // 新手引导：点任意处翻页/关闭，阅读期间独占触摸
    const gmGuide = this._gm();
    if (gmGuide && gmGuide.guideSys && gmGuide.guideSys.current()) {
      gmGuide.guideSys.advance();
      this._guideBlockEnd = true;
      return;
    }
    // 乐园(小游戏大厅/对局/结算)打开时：独占触摸
    if (this.parkOpen) {
      this._handleParkTouch(x, y);
      return;
    }

    // 占位弹窗打开时：有明确退出途径 —— 右上关闭圆钮 / 底部两槽("知道啦"/✕) / 点卡片外任意处
    if (this.placeholder && this.placeholder.active) {
      const P = LAYOUT_OUTER.popup;
      const onCloseBtn = P.closeBtn && hitRect(x, y, P.closeBtn);
      const onSlot = P.slots.some((s) => hitRect(x, y, s));
      const inCard = hitRect(x, y, P.card);
      if (onCloseBtn || onSlot || !inCard) this.placeholder = null;
      return;
    }

    // 交易中心打开时：只响应面板内点击(关闭/兑换/占位提示)
    if (this.tradeOpen) {
      this._handleTradeTouch(x, y);
      return;
    }

    // 矿产界面打开时：只响应关闭、卡片动作、兑换
    if (this.mineralOpen) {
      this._handleMineralTouch(x, y);
      return;
    }

    // 正常太空场景交互
    // 火箭 → 返回主场景
    if (hitRect(x, y, LAYOUT.rocket)) { this.switchScene('MainScene'); return; }
    // 暹罗卫星 → 矿产界面(需拥有暹罗王子，未解锁仅提示)
    if (this._hitSiam(x, y)) {
      this._playIconFx('mine');
      const gm = this._gm();
      if (gm && gm.getCatCount(LAYOUT_OUTER.mineBtn.unlock.type) > 0) {
        this.mineralOpen = true;
        // 退出矿洞重进 → 重新排列棋盘(并保证可解)，兜住任何残留死局
        if (this.mineralSys && this.mineralSys.ensureSolvable) {
          this.mineralSys.ensureSolvable(this.mineralSys.getCurrentLayer(), true);
        }
        // 打开面板：一次性结算离开期间的挂机产出(按矿工效率)
        if (this.mineralSys && this.mineralSys.setMineOpen) {
          const idle = this.mineralSys.setMineOpen(true);
          if (idle && idle.gain > 0) this._showIdleFloat(idle.gain);
        }
      } else {
        this._showTip(LAYOUT_OUTER.mineBtn.unlock.tip);
      }
      return;
    }
    // 底部入口卡片：未解锁→提示气泡；交易中心→展开面板；乐园→占位弹窗
    this._handleEntryTouch(x, y);
  }

  // 底部入口卡片的触摸检测(绝对坐标矩形)
  _handleEntryTouch(x, y) {
    LAYOUT_OUTER.entries.forEach((e) => {
      if (!hitRect(x, y, { x: e.x, y: e.y, w: e.w, h: e.h })) return;
      this._playIconFx(e.id);
      // 未解锁：仅提示，不展开
      if (!this._entryUnlocked(e)) {
        this._showTip(e.unlock.tip);
        return;
      }
      if (e.id === 'trade') {
        this.tradeOpen = true;
        const g = this._gm();
        if (g && g.guideSys) g.guideSys.trigger('trade');
      } else if (e.id === 'paradise') {
        // 喵星球乐园：小游戏大厅(洞洞猫/记忆翻牌/星屑接接乐/秘密地下室)
        this._openPark();
      }
    });
  }

  // ============ 占位弹窗绘制(panel_popup 像素弹窗框：奶油底+薄荷粉边+星球火箭) ============
  _drawPlaceholder(ctx, images) {
    const P = LAYOUT_OUTER.popup;
    ctx.fillStyle = COLORS.placeholderBg;
    vp.fillFull(ctx);
    // 弹窗框图片
    const c = P.card;
    if (images['ui/panel_popup']) {
      ctx.drawImage(images['ui/panel_popup'], c.x, c.y, c.w, c.h);
    } else {
      this._roundRect(ctx, c.x, c.y, c.w, c.h, 24);
      ctx.fillStyle = 'rgba(36,22,78,0.97)';
      ctx.fill();
      ctx.strokeStyle = COLORS.mineralOutput;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    const darkMode = !images['ui/panel_popup'];
    ctx.font = fontPx(P.title.fontSize) + 'px ' + FONT_TABLE.title;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = darkMode ? COLORS.starTitle : COLORS.placeholderText;
    ctx.fillText(this.placeholder.title, DESIGN_W / 2, P.title.y);
    ctx.font = fontPx(P.subtitle.fontSize) + 'px ' + FONT_TABLE.title;
    ctx.fillStyle = darkMode ? COLORS.placeholderSub : COLORS.placeholderSub;
    ctx.fillText(this.placeholder.subtitle, DESIGN_W / 2, P.subtitle.y);
    ctx.font = fontPx(P.featureList.fontSize) + 'px ' + FONT_TABLE.title;
    ctx.fillStyle = darkMode ? COLORS.minePadText : COLORS.countInk;
    this.placeholder.features.forEach((f, i) => {
      ctx.fillText(f, DESIGN_W / 2, P.featureList.y + i * P.featureList.lineGap);
    });
    // 右上角关闭圆钮(与卡片底部的粉色槽互补：给玩家一个一眼可见的退出途径)
    if (P.closeBtn) {
      const cb = P.closeBtn;
      const ccx = cb.x + cb.w / 2, ccy = cb.y + cb.h / 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(ccx, ccy, cb.w / 2, 0, Math.PI * 2);
      ctx.fillStyle = darkMode ? 'rgba(255,248,234,0.14)' : 'rgba(255,255,255,0.26)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = darkMode ? COLORS.mineralCardBorder : 'rgba(255,255,255,0.85)';
      ctx.stroke();
      this._text(ctx, '✕', ccx, ccy + 1, cb.fontSize,
        darkMode ? COLORS.starTitle : '#FFFFFF', 'center', 'middle');
      ctx.restore();
    }
    // 底部两个粉色槽：左"知道啦"、右"✕"，白字
    P.slots.forEach((s) => {
      if (s.label) {
        this._text(ctx, s.label, s.x + s.w / 2, s.y + s.h / 2, 22, '#FFFFFF', 'center', 'middle');
      } else {
        this._text(ctx, '✕', s.x + s.w / 2, s.y + s.h / 2, 28, '#FFFFFF', 'center', 'middle');
      }
    });
  }

  _handleMineralTouch(x, y) {
    const L = LAYOUT_MINERAL;
    const ms = this.mineralSys;

    // 提炼面板 / 兑换二级面板打开时：独占触摸
    if (this.refineOpen) { this._handleRefineTouch(x, y); return; }
    if (this.exchangeOpen) { this._handleExchangeTouch(x, y); return; }

    // 矿层列表展开(或收起动画中)时：只响应列表自身(行选择 / 关闭 / 点外部收起)
    if (this.layerSheetOpen || this.layerSheetAnim > 0.02) {
      this._handleLayerSheetTouch(x, y);
      return;
    }

    // 「矿层」拉手：按住可上拉展开，点按也可展开
    if (hitRect(x, y, L.layerBar.tab)) {
      this.layerSheetDrag = { y0: y, moved: false, mode: 'open' };
      return;
    }
    // 「?」→ 回看矿洞教程(不关闭面板)
    if (this._panelHelpTouch(x, y, L.closeBtn, 'mine')) return;
    // 关闭按钮
    if (hitRect(x, y, { x: L.closeBtn.x, y: L.closeBtn.y, w: L.closeBtn.w, h: L.closeBtn.h })) {
      this._pressButton('close');
      this.mineralOpen = false;
      this.mineSel = null;
      this.mineDrag = null;
      this.mineSeq = null;
      this.mineFailAnim = null;
      this.fx.clear();
      this.layerSheetOpen = false;
      this.layerSheetAnim = 0;
      this.layerSheetDrag = null;
      // 关闭面板：记下挂机结算锚点(必须在存档之前，锚点才会被写进存档)
      if (ms.setMineOpen) ms.setMineOpen(false);
      // 矿产改动(兑换/下钻)影响全局存档，直接保存整个游戏
      if (this.mineralSys.gm) {
        SaveSystem.save(this.mineralSys.gm);
      }
      return;
    }

    // 棋盘交互：交换三消 —— 按下只选中/预览，松手那一刻才交换并消除
    const cell = this._hitMineCell(x, y);
    if (cell) {
      if (this._mineBusy()) return;       // 演出/回退动画播放中，忽略新触点
      this._beginMineDrag(cell, x, y);
      return;
    }
    this.mineSel = null;                   // 点棋盘外 → 取消选中
    this.mineDrag = null;

    // 升级镐力按钮：成功/失败都给按压 + 飘字反馈
    if (hitRect(x, y, L.pickBtn)) {
      this._pressButton('pick');
      if (ms.canBuyPick()) {
        ms.buyPick();
        if (this.mineralSys.gm) SaveSystem.save(this.mineralSys.gm);
        this._buttonFloat('镐力提升！', L.pickBtn, true);
      } else {
        this._buttonFloat(ms.getNextPickTier() ? '原矿不足' : '已是最高档', L.pickBtn);
      }
      return;
    }

    // 矿洞加速双选(右侧小卡)：两条路径各自可点
    const cs = L.coinShop;
    const freeHire = { x: cs.x + 6, y: cs.hire.y + 30, w: cs.w - 12, h: cs.hire.btnH };
    const coinHire = { x: cs.x + 6, y: cs.hire.y + 74, w: cs.w - 12, h: cs.hire.btnH };
    const freeDig = { x: cs.x + 6, y: cs.dig.y + 30, w: cs.w - 12, h: cs.dig.btnH };
    const coinDig = { x: cs.x + 6, y: cs.dig.y + 74, w: cs.w - 12, h: cs.dig.btnH };
    if (hitRect(x, y, freeHire)) { this._mineShopByAd('mine_hire'); return; }
    if (hitRect(x, y, coinHire)) { this._mineShopByCoin('mine_hire'); return; }
    if (hitRect(x, y, freeDig)) { this._mineShopByAd('mine_extra'); return; }
    if (hitRect(x, y, coinDig)) { this._mineShopByCoin('mine_extra'); return; }

    // 雇佣矿工按钮(中间)：扣本层两种原矿雇一名(只增加产能，挖矿等计时器归零时统一判定)，成功即存档
    if (hitRect(x, y, L.hireBtn)) {
      this._pressButton('hire');
      if (ms.canHire()) {
        ms.hireMiner();
        if (this.mineralSys.gm) SaveSystem.save(this.mineralSys.gm);
        this._buttonFloat('新矿工上岗！', L.hireBtn, true);
      } else {
        this._buttonFloat(ms.getMinerCount() >= ms.getMaxMiners() ? '矿工已满' : '原矿不足', L.hireBtn);
      }
      return;
    }

    // 下钻按钮
    if (hitRect(x, y, L.descendBtn)) {
      this._pressButton('descend');
      this.mineSel = null;
      this.mineDrag = null;
      const beforeLayer = ms.getCurrentLayer();
      if (!ms.tryDescend()) {
        const deepest = ms.getCurrentLayer() >= MINE_LAYERS.length - 1;
        this._buttonFloat(deepest ? '已是深层' : '本层矿物不足', L.descendBtn);
      } else if (ms.getCurrentLayer() !== beforeLayer) {
        this._celebrateLayer(ms.getCurrentLayer());
      }
      return;
    }

    // 兑换按钮 → 打开二级面板(本层宝石/金属各一行，可单项兑换或全部兑换)
    if (hitRect(x, y, L.exchangeBtn)) {
      this._pressButton('exchange');
      this.exchangeOpen = true;
      return;
    }

    // 提炼按钮 → 离心提炼面板(未解锁时提示去研究所)
    if (hitRect(x, y, L.refineBtn)) {
      this._pressButton('refine');
      if (!ms.isRefineryUnlocked()) {
        this._buttonFloat('先在奶牛博士研究所解锁离心提炼机', L.refineBtn);
        return;
      }
      ms.settleRefine();
      this.refineOpen = true;
      const L2 = MINE_LAYERS[ms.getCurrentLayer()];
      if (!this.refineSel) this.refineSel = REFINED_BY_KEY['refine_' + this._oreKeyOfType(L2.match.ownGem)].key;
      return;
    }
  }

  // 按钮上方飘字反馈(命中在按钮顶部，向上飘出)
  // good=true 时额外爆一圈金屑，把"操作成功"和"操作失败"在视觉上明确区分开
  _buttonFloat(text, r, good) {
    const cx = r.x + r.w / 2;
    const cy = r.y - 8;
    this.mineFloat = {
      text, x: cx, y: cy, t: 0.85, max: 0.85,
      color: good ? '#FFE7A3' : '#D8C2A6',
    };
    if (good) {
      this.fx.burst(cx, r.y + r.h / 2, {
        count: 12, colors: ['#FFE7A3', '#FFC94D', '#FFF8DC'], speed: 170,
        size: 5, life: 0.55, gravity: 220, shape: 'star',
      });
      this.fx.ring(cx, r.y + r.h / 2, { color: 'rgba(255,231,163,0.95)', r0: 14, r1: 92, life: 0.4, width: 3 });
    }
  }

  // 下钻到达新矿层：正反馈演出(放大光圈 + 金屑 + 横幅)
  _celebrateLayer(idx) {
    const def = MINE_LAYERS[idx];
    const g = LAYOUT_MINERAL.grid;
    const cx = DESIGN_W / 2;
    const cy = g.y + (g.rows * (g.cellH + g.gap)) / 2;
    this.fx.burst(cx, cy, {
      count: 36, colors: ['#FFE7A3', '#FFC94D', '#9BFFD9', '#FFFFFF'],
      speed: 330, size: 7, life: 0.95, gravity: 300, shape: 'star',
    });
    this.fx.burst(cx, cy, {
      count: 18, colors: ['#9BFFD9', '#FFE7A3'], speed: 220, size: 6,
      life: 1.1, gravity: 180, shape: 'confetti',
    });
    this.fx.ring(cx, cy, { color: '#FFE7A3', r0: 30, r1: 340, life: 0.85, width: 8 });
    this.fx.ring(cx, cy, { color: '#9BFFD9', r0: 12, r1: 220, life: 0.65, width: 4 });
    this.fx.banner('第 ' + (idx + 1) + ' 层 · ' + (def ? def.name : '新矿层'), {
      x: cx, y: cy - 46, color: '#FFE7A3', size: 34, life: 1.4,
      sub: '新矿层已解锁', subColor: '#9BFFD9',
    });
  }

  // ============ 矿层上拉条交互 ============

  _openLayerSheet() {
    this.layerSheetOpen = true;
    // 展开列表时清掉棋盘选中，避免换层后误交换
    this.mineSel = null;
    this.mineDrag = null;
  }

  _closeLayerSheet() {
    this.layerSheetOpen = false;
  }

  // 矿层列表内的触摸：行选择 / 关闭钮 / 点面板外收起 / 顶部把手下拉收起
  _handleLayerSheetTouch(x, y) {
    const B = LAYOUT_MINERAL.layerBar;
    const ms = this.mineralSys;
    const sh = B.sheet;
    // 「?」→ 回看矿洞教程(不收起矿层列表；须先于顶部把手命中区)
    if (this._panelHelpTouch(x, y, B.closeBtn, 'mine')) return;
    // 顶部把手区域：按住可下拉收起(点按也可收起)
    if (x >= sh.x && x <= sh.x + sh.w && y >= sh.y - 6 && y <= sh.y + 58) {
      this.layerSheetDrag = { y0: y, moved: false, mode: 'close' };
      return;
    }
    if (hitRect(x, y, B.closeBtn)) { this._closeLayerSheet(); return; }
    if (!hitRect(x, y, sh)) { this._closeLayerSheet(); return; } // 点面板外收起
    for (let i = 0; i < MINE_LAYERS.length; i++) {
      if (!hitRect(x, y, this._layerRowRect(i))) continue;
      if (!ms.setCurrentLayer(i)) {
        const r = this._layerRowRect(i);
        this._buttonFloat('继续下钻才能解锁这一层', r);
        return;
      }
      this._closeLayerSheet();
      return;
    }
  }

  // ============ 交换三消手势(起始在 _handleMineralTouch 的棋盘分支) ============
  // 规则：按下只是"拿起/选中"，拖动只做预览位移，**松手那一刻**才真正判定交换与消除。
  //   空手按下         → 选中该格
  //   已选 A，按下 B    → A 与 B 相邻则抬起即交换；不相邻则改选 B
  //   按住 A 拖到 B     → 预览两块矿各滑一半；松手在 B 上则交换
  //   再点一次 A        → 抬起取消选中

  // 按下棋盘格：建立本次手势(不结算)
  _beginMineDrag(cell, x, y) {
    const sel = this.mineSel;
    const same = sel && sel.r === cell.r && sel.c === cell.c;
    const adj = sel && !same && (Math.abs(sel.r - cell.r) + Math.abs(sel.c - cell.c) === 1);
    if (adj) {
      // 已选中 A，这一下落在相邻的 B：抬起时按 A↔B 交换(拖到别处则不交换)
      this.mineSel = { r: sel.r, c: sel.c }; // 按住期间保持 A 的高亮，松手才结算
      this.mineDrag = {
        anchor: { r: sel.r, c: sel.c }, cur: { r: cell.r, c: cell.c },
        dir: { dr: cell.r - sel.r, dc: cell.c - sel.c }, p: 0,
        moved: false, x0: x, y0: y,
      };
      return;
    }
    if (same) {
      // 再点一次已选中的格：抬起取消选中
      this.mineDrag = {
        anchor: { r: cell.r, c: cell.c }, cur: { r: cell.r, c: cell.c },
        dir: null, p: 0, moved: false, x0: x, y0: y, cancelOnUp: true,
      };
      return;
    }
    // 空手/改选：直接选中该格，并允许按住拖到相邻格
    this.mineSel = { r: cell.r, c: cell.c };
    this.mineDrag = {
      anchor: { r: cell.r, c: cell.c }, cur: { r: cell.r, c: cell.c },
      dir: null, p: 0, moved: false, x0: x, y0: y,
    };
  }

  // 松手结算：只有"落点与起点相邻"才交换
  _endMineDrag() {
    const d = this.mineDrag;
    this.mineDrag = null;
    if (!d || !this.mineralOpen) return;
    if (this._mineBusy()) return;
    if (d.cancelOnUp) { this.mineSel = null; return; }
    const cur = d.cur || d.anchor;
    const adj = Math.abs(cur.r - d.anchor.r) + Math.abs(cur.c - d.anchor.c) === 1;
    if (adj) { this._trySwap(d.anchor, cur); return; }
    // 没有形成相邻交换：保留原选中，方便玩家继续操作
    this.mineSel = { r: d.anchor.r, c: d.anchor.c };
  }

  // 执行一次相邻交换(松手后才调用)：成功=分阶段演出 + 结算；失败=前移/抖动/回退
  _trySwap(a, b) {
    this.mineSel = null;
    this.mineDrag = null;
    const ms = this.mineralSys;
    const idx = ms.getCurrentLayer();
    // 交换前快照：演出第一阶段用它(此时棋盘数据已被 swapCells 改写)
    const boardBefore = ms.getLayerCells(idx).slice();
    const res = ms.swapCells(a.r, a.c, b.r, b.c);
    const c = this._mineCellCenter(b.r, b.c);
    if (!res.ok) { this._applySwapResult(res, c.x, c.y); return; }
    // 交换后、消除前的棋盘：把两格内容对调即可还原"刚换完还没爆"的画面
    const boardAfterSwap = boardBefore.slice();
    const k1 = a.r * ms.cols + a.c;
    const k2 = b.r * ms.cols + b.c;
    const tmp = boardAfterSwap[k1];
    boardAfterSwap[k1] = boardAfterSwap[k2];
    boardAfterSwap[k2] = tmp;
    const st0 = res.steps && res.steps[0];
    this.mineSeq = {
      t: 0,
      swapDur: 0.16, popDur: 0.22, fallDur: 0.3,
      a: res.swap.a, b: res.swap.b,
      steps: res.steps || [],
      gain: res.gain || 0,
      dirtOnly: !!(st0 && st0.dirtOnly),
      boardBefore, boardAfterSwap,
      finalBoard: ms.getLayerCells(idx).slice(),
      popped: false, fell: false,
    };
  }

  // 手指移动：只做拖拽预览(不结算)，松手时才交换
  handleTouchMove(x, y) {
    // 引导阅读期间屏蔽拖动
    const gmGuideMove = this._gm();
    if (gmGuideMove && gmGuideMove.guideSys && gmGuideMove.guideSys.current()) return;
    if (this.parkOpen) { this._handleParkMove(x, y); return; }
    if (!this.mineralOpen) return;
    const d = this.layerSheetDrag;
    if (d) {
      d.moved = true;
      if (d.mode === 'open' && d.y0 - y >= 24) {
        this.layerSheetDrag = null;
        this._openLayerSheet();
      } else if (d.mode === 'close' && y - d.y0 >= 24) {
        this.layerSheetDrag = null;
        this._closeLayerSheet();
      }
      return;
    }
    const drag = this.mineDrag;
    if (!drag || this._mineBusy()) return;
    if (Math.abs(x - drag.x0) + Math.abs(y - drag.y0) > 8) drag.moved = true;
    const cell = this._hitMineCell(x, y);
    // 手指滑出棋盘：撤销预览并把落点清空，松手时不会因为"最后一格"误交换
    if (!cell) { drag.dir = null; drag.p = 0; drag.cur = null; return; }
    const adj = Math.abs(cell.r - drag.anchor.r) + Math.abs(cell.c - drag.anchor.c) === 1;
    if (!adj) { drag.dir = null; drag.p = 0; drag.cur = cell; return; }
    drag.cur = cell;
    drag.dir = { dr: cell.r - drag.anchor.r, dc: cell.c - drag.anchor.c };
    // 预览进度：手指相对起点格中心的位移 / 一格步长(0=没动，1=完全到位)
    const g = LAYOUT_MINERAL.grid;
    const a = this._mineCellCenter(drag.anchor.r, drag.anchor.c);
    const sx = drag.dir.dc ? (x - a.x) / (g.cellW + g.gap) : 0;
    const sy = drag.dir.dr ? (y - a.y) / (g.cellH + g.gap) : 0;
    drag.p = Math.max(0, Math.min(1, Math.abs(sx + sy)));
  }

  // 手指抬起：矿层拉手点按判定 + 三消松手结算
  handleTouchEnd(x, y) {
    // 引导阅读期间屏蔽抬手结算
    const gmGuideEnd = this._gm();
    if (this._guideBlockEnd || (gmGuideEnd && gmGuideEnd.guideSys && gmGuideEnd.guideSys.current())) {
      this._guideBlockEnd = false;
      return;
    }
    if (this.parkOpen) { this._handleParkEnd(x, y); return; }
    this.pressedKey = null; // 松开 → 按钮按压态复位(交给 btnPress 回弹动画收尾)
    // 矿层拉手：没拉动就是点按 → 展开/收起列表
    const d = this.layerSheetDrag;
    this.layerSheetDrag = null;
    if (this.mineralOpen && d && !d.moved) {
      if (d.mode === 'open') this._openLayerSheet();
      else this._closeLayerSheet();
      return;
    }
    // 三消：松手那一刻才交换/消除
    this._endMineDrag(x, y);
  }

  // 处理交换结果：成功走分阶段演出(mineSeq)；失败给红闪 + 抖动 + 回退 + 提示
  _applySwapResult(res, cx, cy) {
    if (res.ok) return; // 成功路径已由 _trySwap 建立 mineSeq
    if (res.reason === 'cap') {
      this.mineFloat = { text: '本分钟已达上限', x: cx, y: cy, t: 0.6, max: 0.6, color: '#F0C58A' };
      return;
    }
    if (res.reason === 'cooldown') {
      this.mineFloat = { text: '冷却中…', x: cx, y: cy, t: 0.5, max: 0.5, color: '#D8C2A6' };
      return;
    }
    this._swapFail(res.swap, res.reason);
  }

  // 交换无效反馈：先滑出去 → 原地抖动 → 弹回原位(负反馈三连)，配套红闪与提示
  _swapFail(swap, reason) {
    if (swap) {
      // 回退演出总时长 0.52s：0~0.13 前移、0.13~0.32 抖动、0.32~0.52 回退
      this.mineFailAnim = { a: { r: swap.a.r, c: swap.a.c }, b: { r: swap.b.r, c: swap.b.c }, t: 0.52, max: 0.52 };
      this.mineFailFlash = { cells: [swap.a, swap.b], t: 0.26, max: 0.26, delay: 0.13 };
      this.mineShake = { r: swap.b.r, c: swap.b.c, t: 0.2, max: 0.2 };
      const ac = this._mineCellCenter(swap.a.r, swap.a.c);
      const bc = this._mineCellCenter(swap.b.r, swap.b.c);
      this.fx.burst((ac.x + bc.x) / 2, (ac.y + bc.y) / 2, {
        count: 6, colors: ['#E05A6B', '#C4545F'], speed: 90, size: 4,
        life: 0.35, gravity: 180, shape: 'dot',
      });
    }
    const g = LAYOUT_MINERAL.grid;
    const b = swap ? swap.b : { r: 0, c: 0 };
    this.mineFloat = {
      text: reason === 'invalid' ? '只能和相邻的格子交换' : '无法成组，换个位置试试',
      x: g.x + b.c * (g.cellW + g.gap) + g.cellW / 2,
      y: g.y + b.r * (g.cellH + g.gap) + g.cellH / 2,
      t: 0.7, max: 0.7, color: '#FFB3B8',
    };
  }

  // 棋盘格子中心(设计坐标)
  _mineCellCenter(r, c) {
    const g = LAYOUT_MINERAL.grid;
    return {
      x: g.x + c * (g.cellW + g.gap) + g.cellW / 2,
      y: g.y + r * (g.cellH + g.gap) + g.cellH / 2,
    };
  }

  // 圆角矩形路径
  _roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // 统一文本绘制
  _text(ctx, text, x, y, size, color, align, baseline) {
    ctx.fillStyle = color;
    ctx.font = fontPx(size) + 'px ' + FONT_TABLE.title;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillText(text, x, y);
  }

  // ---------- 面板「?」教程回看按钮(与关闭按钮同尺寸，贴在左侧) ----------
  _panelHelpRect(cb, gap) {
    const g = gap == null ? 8 : gap;
    return { x: cb.x - cb.w - g, y: cb.y, w: cb.w, h: cb.h };
  }

  _drawPanelHelp(ctx, cb, opts) {
    const o = opts || {};
    const r = o.rect || this._panelHelpRect(cb, o.gap);
    const fs = o.fontSize || cb.fontSize || Math.round(Math.min(cb.w, cb.h) * 0.5);
    // 新UI：猫耳圆钮「?」图标(icon_help)，缺图回退旧的圆角绿块
    const imgs = o.images || this._lastImages;
    const helpImg = imgs && imgs['ui/icon_help'];
    if (helpImg && helpImg.width) {
      ctx.drawImage(helpImg, r.x, r.y, r.w, r.h);
      return r;
    }
    this._roundRect(ctx, r.x, r.y, r.w, r.h, o.radius == null ? 12 : o.radius);
    ctx.fillStyle = o.fill || 'rgba(110,178,140,0.95)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = o.borderColor || 'rgba(62,118,88,0.95)';
    ctx.stroke();
    this._text(ctx, '?', r.x + r.w / 2, r.y + r.h / 2, fs, o.color || '#FFF6E0', 'center', 'middle');
    return r;
  }

  // 点击「?」→ 立即回放对应教程(不占用一次性 seen 标记)
  _panelHelpTouch(x, y, cb, guideId) {
    const r = this._panelHelpRect(cb);
    if (!hitRect(x, y, r)) return false;
    const gm = this._gm();
    if (gm && gm.guideSys) gm.guideSys.show(guideId);
    return true;
  }

  // contain 模式绘制图片(保持比例居中)
  _drawAspect(ctx, img, x, y, w, h) {
    const iw = img.width, ih = img.height;
    if (!iw || !ih) { ctx.drawImage(img, x, y, w, h); return; }
    const sr = iw / ih, dr = w / h;
    let dw = w, dh = h, dx = x, dy = y;
    if (sr > dr) { dh = w / sr; dy = y + (h - dh) / 2; }
    else { dw = h * sr; dx = x + (w - dw) / 2; }
    ctx.drawImage(img, dx, dy, dw, dh);
  }
}

// 功能域混入：乐园小游戏大厅(大厅/三种玩法/结算)
Object.assign(OuterSpaceScene.prototype, require('./outer/parkPanel'));

// 复用主场景的「看广告免费 / 花铃铛币」双选控件 + 400ms 动作短锁
const adCoinUiMixin = require('./main/adCoinUi').adCoinUiMixin;
const tapGuard = require('../tapGuard');
const vp = require('../viewport');
Object.assign(OuterSpaceScene.prototype, adCoinUiMixin);
OuterSpaceScene.prototype._tapBlocked = function (key, ms) {
  return tapGuard.blocked(key, ms);
};

module.exports = { OuterSpaceScene };
