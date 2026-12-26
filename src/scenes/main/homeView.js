// homeView.js —— 由 MainScene.js 拆分而来
// 主场景可见层：庭院/围栏/主猫/分数/目标/火箭/入口按钮/猫按钮/购买条/特殊徽章
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾），保持 this 语义不变。
const { COLORS, CATS, LAYOUT, LAYOUT_ENTRIES, LAYOUT_PLACEHOLDER, AD_CONFIG, UNLOCK_CHAIN, LAYOUT_BAG_TIP, HOME_PAN, FENCE_HOOK, LAYOUT_COSMETIC_SLOTS, fontPx } = require('../../config');
const { fmtBtn } = require('../../format');
const { FONT_TABLE } = require('../../assets');
const TipLines = require('../../TipLines');
const vp = require('../../viewport');
const ROCKET_CAT_TYPE = 4; // 宇航猫：持有数 > 0 才能解锁火箭进入太空

const mixin = {
  // 火箭是否解锁：宇航猫持有数 > 0
  _rocketUnlocked() { return this.gm.getCatCount(ROCKET_CAT_TYPE) > 0; },

  // 背包是否解锁：猫爪(type=0)持有数 > 0
  _bagUnlocked() { return this.gm.godMode || this.gm.getCatCount(0) > 0; },

  // 可在左侧列表购买/展示的猫咪：剔除非购买单位(奶牛博士 type=9)
  _catListCats() { return CATS.filter((c) => !c.noBuy); },

  // 背包面板顶部一次性气泡(标签解锁说明；淡入淡出)
  _drawBagTip(ctx) {
    const L = LAYOUT_BAG_TIP;
    const t = this.bagTip.t / L.duration;
    const alpha = t < 0.75 ? 1 : Math.max(0, (1 - t) / 0.25);
    ctx.globalAlpha = alpha;
    // 字号放大后长文案可能超出气泡最大宽：按实际宽度反推可用字号，保证不出框
    let rawFS = L.fontSize;
    const maxW = L.maxW - 8;
    const maxTextW = maxW - 48;
    ctx.font = fontPx(rawFS) + 'px ' + FONT_TABLE.body;
    let textW = ctx.measureText ? ctx.measureText(this.bagTip.text).width : maxTextW;
    if (textW > maxTextW) {
      rawFS = Math.max(10, Math.floor(rawFS * maxTextW / textW));
      ctx.font = fontPx(rawFS) + 'px ' + FONT_TABLE.body;
      textW = ctx.measureText ? ctx.measureText(this.bagTip.text).width : maxTextW;
    }
    const tw = Math.min(maxW, textW + 48);
    const bx = (720 - tw) / 2;
    this._roundRect(ctx, bx, L.y, tw, L.h, 14);
    ctx.fillStyle = COLORS.tipBg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.scoreBoardBd;
    ctx.stroke();
    this._text(ctx, this.bagTip.text, 360, L.y + L.h / 2, rawFS, COLORS.tipText, 'center', 'middle');
    ctx.globalAlpha = 1;
  },

  // 绘制主猫(应用弹跳缩放，以中心为缩放原点)
  _drawMainCat(ctx, images) {
    const mc = LAYOUT.mainCat;
    const s = this._bounceScale();
    // 脚下椭圆投影(让猫"坐"在庭院草坪上，缩放时同步轻微变化)
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#2A3A14';
    ctx.beginPath();
    ctx.ellipse(mc.x + mc.w / 2, mc.y + mc.h - 5, mc.w * 0.42 * s, mc.h * 0.09 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const mcImg = images['cats/maincat'];
    if (mcImg) {
      ctx.save();
      ctx.translate(mc.x + mc.w / 2, mc.y + mc.h / 2);
      ctx.scale(s, s);
      ctx.drawImage(mcImg, -mc.w / 2, -mc.h / 2, mc.w, mc.h);
      ctx.restore();
    }
  },

  // 特殊特效角标(统一占位)：高品质外观的专属特效一律以 ✨ 角标 + 微光表示，
  // effect = CosmeticSystem.getSpecial(id)(含 emoji/color/name/placeholder)。
  // 后续实现真实特效时，只需扩展 config 的 SPECIAL_EFFECTS 注册表即可。
  _drawSpecialBadge(ctx, cx, cy, size, effect) {
    if (!effect) return;
    const r = size / 2;
    // 微光外圈
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
    ctx.fillStyle = effect.color;
    ctx.fill();
    ctx.globalAlpha = 1;
    // 本体圆
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = effect.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.stroke();
    // 图标
    ctx.font = Math.floor(size * 0.62) + 'px ' + FONT_TABLE.body;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(effect.emoji, cx, cy + 1);
  },

  // 购买数量切换条的第 i 个选项矩形(x 方向等分)
  _buyQtyRect(i) {
    const q = LAYOUT.buyQty;
    const n = q.options.length;
    const segW = (q.w - q.gap * (n - 1)) / n;
    return { x: q.x + i * (segW + q.gap), y: q.y, w: segW, h: q.h, value: q.options[i] };
  },

  // 绘制购买数量切换条(1 / 10 / 100)：切换批量购买数量，选中项绿色猫爪高亮
  _drawBuyQtyBar(ctx) {
    const q = LAYOUT.buyQty;
    const imgs = this._lastImages;
    for (let i = 0; i < q.options.length; i++) {
      const r = this._buyQtyRect(i);
      const active = this.buyQty === r.value;
      const art = imgs && (active ? imgs['ui/btn_qty_sel'] : imgs['ui/btn_qty']);
      if (art && art.width) {
        ctx.drawImage(art, r.x, r.y, r.w, r.h);
        this._text(ctx, String(r.value), r.x + r.w / 2 - 4, r.y + r.h / 2 + 1, q.fontSize,
          active ? '#FFF7EE' : COLORS.countInk, 'center', 'middle');
        continue;
      }
      this._roundRect(ctx, r.x, r.y, r.w, r.h, 12);
      ctx.fillStyle = active ? 'rgba(232,163,61,0.94)' : 'rgba(255,248,232,0.88)';
      ctx.fill();
      ctx.lineWidth = active ? 3 : 2;
      ctx.strokeStyle = active ? '#8A5A1E' : COLORS.btnBorder;
      ctx.stroke();
      this._text(ctx, String(r.value), r.x + r.w / 2, r.y + r.h / 2, q.fontSize,
        active ? '#FFFFFF' : COLORS.countInk, 'center', 'middle');
    }
  },

  // 猫咪列表卷轴把手的位置：跟随滑动动画插值(展开=列表底部，收起=列表顶部)
  _catListToggleRect() {
    const t = LAYOUT.catListToggle;
    const slide = this.catListSlide;
    const yExpanded = LAYOUT.btn.startY + this._catListCats().length * LAYOUT.btn.step + 6;
    const yCollapsed = LAYOUT.btn.startY;
    return { x: t.x, y: yExpanded + (yCollapsed - yExpanded) * slide, w: t.w, h: t.h };
  },

  // 绘制卷轴把手(木牌小条：点击收起/展开猫咪列表)
  _drawCatListToggle(ctx) {
    const r = this._catListToggleRect();
    const imgs = this._lastImages;
    const art = imgs && imgs['ui/btn_long_secondary'];
    if (art && art.width) {
      this._draw9Slice(ctx, art, r.x, r.y, r.w, r.h, Math.round(art.width * 0.3), Math.round(art.height * 0.42));
    } else {
      this._roundRect(ctx, r.x, r.y, r.w, r.h, 14);
      ctx.fillStyle = 'rgba(255,248,232,0.88)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = COLORS.btnBorder;
      ctx.stroke();
    }
    const label = this.catListCollapsed ? '展开猫咪列表' : '收起猫咪列表';
    // 新UI：展开用猫耳圆钮 icon_plus / 收起用 icon_minus(缺图回退 ▲▼ 文案)
    const ic = imgs && imgs[this.catListCollapsed ? 'ui/icon_plus' : 'ui/icon_minus'];
    if (ic && ic.width) {
      const s = Math.min(r.h - 10, 26);
      ctx.drawImage(ic, r.x + 14, r.y + (r.h - s) / 2, s, s);
      this._text(ctx, label, r.x + r.w / 2 + 10, r.y + r.h / 2, LAYOUT.catListToggle.fontSize, COLORS.countInk, 'center', 'middle');
    } else {
      const fallback = this.catListCollapsed ? '▼ 展开猫咪列表' : '▲ 收起猫咪列表';
      this._text(ctx, fallback, r.x + r.w / 2, r.y + r.h / 2, LAYOUT.catListToggle.fontSize, COLORS.countInk, 'center', 'middle');
    }
  },

  // 绘制单个猫按钮：左侧图标 + 右侧两行信息
  //   顶行：×数量  产出/秒  (该猫当前每秒总产出 = baseScore × 持有数)
  //   底行：花费 N         (批量购买时显示"逐只递增后的真实总价 + 实际买得起的只数")
  _drawCatButton(ctx, images, cat, x, y, w, h) {
    const b = LAYOUT.btn;
    const cost = this.gm.getCost(cat.type);
    const count = this.gm.getCatCount(cat.type);
    const income = this.gm.getCatIncome(cat.type); // 该猫当前每秒总产出（含研究所里程碑翻倍）

    // 可购买判定：主世界已撤掉购猫前置，只看猫草够不够（buyReq 留给双世界版本）
    let plan = null;
    let affordable = this.gm.score >= cost;
    if (this.buyQty > 1) {
      plan = this.gm.getBulkPurchasePlan(cat.type, this.buyQty);
      affordable = plan.n >= this.buyQty;
    }

    // 奶油长条底：可买用 btn_long，买不起用 btn_long_disabled(缺图回退圆角木牌+灰罩)
    const useDisabledArt = !affordable && !!(images['ui/btn_long_disabled'] && images['ui/btn_long_disabled'].width);
    const btnArt = useDisabledArt ? images['ui/btn_long_disabled'] : images['ui/btn_long'];
    if (btnArt && btnArt.width) {
      this._draw9Slice(ctx, btnArt, x, y, w, h, Math.round(btnArt.width * 0.3), Math.round(btnArt.height * 0.42));
    } else {
      this._roundRect(ctx, x, y, w, h, 14);
      ctx.fillStyle = COLORS.btnBg;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = COLORS.btnBorder;
      ctx.stroke();
    }

    // 左侧图标(保持比例居中)
    const iconImg = images[cat.icon || cat.img];
    if (iconImg) this._drawAspect(ctx, iconImg, x + b.icon.x, y + b.icon.y, b.icon.w, b.icon.h);

    // 顶行：×数量(木棕) + 产出 N/秒(叶绿)
    // 里程碑翻倍只体现在产出数字里，购买入口在研究所
    // 新UI长条右侧带鱼装饰(约占 64px)，文字容器避开装饰区并居中，避免压到鱼/猫耳
    const textW = Math.max(80, Math.min(b.line1.w, w - b.line1.x - 64));
    const cy1 = y + b.line1.y + b.line1.h / 2;
    const pCount = '×' + count + '  ';
    const pIncome = '产出 ' + fmtBtn(income) + '/秒';
    // 数量到 3 位数、产出到 B 级时整行会超宽：先按容器宽度压字号，避免压到右侧/溢出木牌
    const fs1 = this._fitTextFont(ctx, pCount + pIncome, textW, b.line1.fontSize, 14);
    ctx.font = fontPx(fs1) + 'px ' + FONT_TABLE.number;
    ctx.textBaseline = 'middle';
    const wCount = ctx.measureText(pCount).width;
    const wIncome = ctx.measureText(pIncome).width;
    const tx = x + b.line1.x + (textW - wCount - wIncome) / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.countInk;
    ctx.fillText(pCount, tx, cy1);
    ctx.fillStyle = COLORS.incomeGreen;
    ctx.fillText(pIncome, tx + wCount, cy1);

    // 底行：花费 N (焦糖棕)
    // 批量购买(1/10/100)按"逐只递增倍率"累加真实总价：第2只比第1只贵、第3只比第2只贵……
    // 因此这里显示"实际会扣掉的总价(含已买得起的只数)"，不再用"单价×数量"误导玩家。
    // 连1只都买不起时直接写"猫草不够"，避免显示一个买不到的单价数字。
    const cy2 = y + b.line2.y + b.line2.h / 2;
    let pCost = '花费 ' + fmtBtn(cost);
    if (this.buyQty > 1) {
      pCost = plan.n > 0 ? '花费 ' + fmtBtn(plan.cost) + '（' + plan.n + '只）' : '猫草不够';
    }
    // 批量总价到 2 行也放不下时，按容器宽度压字号（同样避开右侧鱼装饰）
    const fs2 = this._fitTextFont(ctx, pCost, textW, b.line2.fontSize, 14);
    ctx.font = fontPx(fs2) + 'px ' + FONT_TABLE.number;
    const wCost = ctx.measureText(pCost).width;
    const tx2 = x + b.line2.x + (textW - wCost) / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.costInk;
    ctx.fillText(pCost, tx2, cy2);

    // 不可买灰显遮罩(已用禁用态素材时不再叠加，避免糊成一团)
    if (!affordable && !useDisabledArt) {
      this._roundRect(ctx, x, y, w, h, 14);
      ctx.fillStyle = COLORS.disabledDim;
      ctx.fill();
    }
  },

  // 庭院横版大世界：按相机偏移绘制宽图；无宽图时回退旧竖版 cover(不可滑动)
  // 世界层统一按 -camX 平移；相机上限由横版底图铺满高度后的可视范围与 WORLD_W 共同决定
  _drawCourtyardWorld(ctx, images) {
    ctx.fillStyle = COLORS.mainBg;
    vp.fillFull(ctx);
    const wide = images['scenes/courtyard_wide'];
    if (wide && wide.width && wide.height) {
      const s = 1280 / wide.height;   // 按高度铺满 → 世界高固定 1280(格位/围栏挂点不偏移)
      const dw = wide.width * s;      // 铺满后的图宽(设计px，可能远大于 1440)
      // 相机上限：世界宽(2×屏宽) 与 图宽 的较小者，再减去一屏；保证不露出图外
      const worldW = Math.min(HOME_PAN.WORLD_W, dw);
      this.panMax = Math.max(0, worldW - 720);
      if (this.camX > this.panMax) this.camX = this.panMax;
      if (this.camX < 0) this.camX = 0;
      // 长屏上下超出 1280 的留缝，用底图自身顶/底边缘条带拉高补满(天空/地面无缝)
      vp.drawWorldWithBands(ctx, wide, -this.camX, 0, dw, 1280);
      return;
    }
    // 无横版底图：旧竖版 cover 兜底，禁止滑动
    this.panMax = 0;
    this.camX = 0;
    this._drawCover(ctx, images['scenes/courtyard'], COLORS.mainBg);
  },

  // 左上分数标签：无盆栽图标，直接显示粗体白字+深棕描边
  _drawScoreLabel(ctx, images, text, sl) {
    ctx.font = 'bold ' + fontPx(sl.fontSize) + 'px ' + FONT_TABLE.body;
    const ty = sl.y + sl.fontSize / 2; // 无图标时文字居中于y位置
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(74,44,18,0.85)'; // 深棕描边，保证亮草坪/暗屋顶上都清晰
    ctx.strokeText(text, sl.x, ty);
    ctx.fillStyle = COLORS.scoreWhite;
    ctx.fillText(text, sl.x, ty);
  },

  // 限时加成条：来访猫互动奖励的剩余时间(同类合并为一行)
  // 位置在目标横幅正上方，最多 3 行，超出不显示(奖励种类只有 3 种)
  _drawBuffBar(ctx) {
    const bs = this.gm.buffSys;
    const cs = this.gm.factionContractSys;
    const rows = (bs && typeof bs.getSummary === 'function') ? bs.getSummary() : [];
    const acts = (cs && typeof cs.getActive === 'function') ? cs.getActive() : [];
    if (!rows.length && !acts.length) return;
    const L = LAYOUT.buffBar;
    const meta = { scoreRate: '📈 产出', clickValue: '👆 点击', synthSpeed: '⏳ 合成' };
    rows.slice(0, 3).forEach((b, i) => {
      const y = L.y + i * (L.rowH + L.gap);
      const mm = Math.floor(b.remaining / 60);
      const ss = b.remaining % 60;
      const txt = (meta[b.type] || b.label) + ' +' + b.value + '%  '
        + mm + ':' + (ss < 10 ? '0' + ss : ss);
      this._roundRect(ctx, L.x, y, L.w, L.rowH, 10);
      ctx.fillStyle = 'rgba(30,58,84,0.72)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(140,222,255,0.55)';
      ctx.stroke();
      let fs = fontPx(L.fontSize);
      ctx.font = 'bold ' + fs + 'px ' + FONT_TABLE.body;
      const maxW = L.w - 14;
      const w = ctx.measureText ? ctx.measureText(txt).width : txt.length * fs;
      if (w > maxW) fs = Math.max(10, Math.floor(fs * maxW / w));
      ctx.font = 'bold ' + fs + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#DDF3FF';
      ctx.fillText(txt, L.x + 8, y + L.rowH / 2);
    });
    // 反派契约行：和普通 buff 分开配色，写清「提高什么 / 停掉什么 / 还剩多久」
    const startY = L.y + Math.min(rows.length, 3) * (L.rowH + L.gap);
    acts.slice(0, 2).forEach((a, i) => {
      const y = startY + i * (L.rowH + L.gap);
      const mm = Math.floor(a.remaining / 60);
      const ss = a.remaining % 60;
      const boostName = a.boostType === 'fairyStoneRate' ? '灵石' : '魔晶';
      const txt = '契约 ' + boostName + ' +' + a.boost + '% / ' + a.stopName + '停  '
        + mm + ':' + (ss < 10 ? '0' + ss : ss);
      this._roundRect(ctx, L.x, y, L.w, L.rowH, 10);
      ctx.fillStyle = a.world === 'fairy' ? 'rgba(120,40,32,0.82)' : 'rgba(64,36,96,0.84)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = a.world === 'fairy' ? 'rgba(236,150,130,0.7)' : 'rgba(196,160,255,0.7)';
      ctx.stroke();
      let fs = fontPx(L.fontSize);
      ctx.font = 'bold ' + fs + 'px ' + FONT_TABLE.body;
      const maxW = L.w - 14;
      const w = ctx.measureText ? ctx.measureText(txt).width : txt.length * fs;
      if (w > maxW) fs = Math.max(10, Math.floor(fs * maxW / w));
      ctx.font = 'bold ' + fs + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFF0EA';
      ctx.fillText(txt, L.x + 8, y + L.rowH / 2);
    });
  },

  // 当前目标横幅：纵向落在左上「分数」与左侧「猫咪列表」之间的空档，横向延展到右侧入口列左缘
  // 两条线：上行目标名，下行还差多少+预计时间；底部细进度条
  // 扩充后：最下方新增「叙事话语」滚动条(_drawTipTicker)
  _drawGoalBar(ctx) {
    const gm = this.gm;
    const L = LAYOUT.goalBar;
    // 教程期间不显示目标横幅
    if (this.tutorial.active) return;
    // 找到第一个还没达到的里程碑
    let goal = null;
    for (const chain of UNLOCK_CHAIN) {
      if (gm.getCatCount(chain.type) === 0) { goal = chain; break; }
    }
    // 卡片投影 + 奶油纸片底(与右侧入口同一材质，避免深色块压住庭院)
    this._roundRect(ctx, L.x, L.y + 3, L.w, L.h, 12);
    ctx.fillStyle = 'rgba(70,45,18,0.16)';
    ctx.fill();
    this._roundRect(ctx, L.x, L.y, L.w, L.h, 12);
    ctx.fillStyle = COLORS.goalCardBg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.goalCardBorder;
    ctx.stroke();

    // 按条宽自动缩字号，保证不溢出(深色字直接压奶油底，不走描边，真机更清晰)
    const drawFit = (text, cy, size, color) => {
      let fs = fontPx(size);
      ctx.font = 'bold ' + fs + 'px ' + FONT_TABLE.body;
      const maxW = L.w - 16;
      const w = ctx.measureText ? ctx.measureText(text).width : text.length * fs;
      if (w > maxW) fs = Math.max(11, Math.floor(fs * maxW / w));
      ctx.font = 'bold ' + fs + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(text, L.x + L.w / 2, cy);
    };

    let line1 = '🎉 全部功能已解锁';
    let line2 = '';
    let progress = 1;
    if (goal) {
      line1 = '🎯 ' + (goal.name || '目标') + (goal.icon || '');
      line2 = '继续加油';
      const targetCat = CATS.find((c) => c.type === goal.type);
      const shortNum = (n) => (n >= 1e8 ? (n / 1e8).toFixed(1) + '亿'
        : (n >= 1e4 ? (n / 1e4).toFixed(1) + '万' : String(n)));
      if (targetCat) {
        const cost = gm.getCost(goal.type);
        const have = Math.round(gm.score);
        line1 = '🎯 买 ' + targetCat.name + (goal.icon || '');
        if (have >= cost) {
          line2 = '💰 点左侧猫爪购买';
          progress = 1;
        } else {
          const diff = cost - have;
          // 口径统一：攒钱倒计时按有效每秒产出估算(与实际涨分一致)
          const income = gm.getEffectiveIncomePerSecond ? gm.getEffectiveIncomePerSecond() : gm.getIncomePerSecond();
          const waitSec = Math.ceil(diff / Math.max(1, income + 0.5));
          let waitText;
          if (waitSec <= 60) waitText = '约' + waitSec + '秒';
          else if (waitSec <= 3600) waitText = '约' + Math.ceil(waitSec / 60) + '分钟';
          else waitText = '约' + Math.ceil(waitSec / 3600) + '小时';
          line2 = '再攒 ' + shortNum(diff) + ' 猫草 · ' + waitText;
          progress = Math.min(1, have / cost);
        }
      }
    }
    drawFit(line1, L.y + 19, L.fontSize, COLORS.goalText);
    if (line2) drawFit(line2, L.y + 43, L.subFontSize, COLORS.goalSub);
    // 进度条
    const barX = L.x + 8, barY = L.y + 54, barW = L.w - 16, barH = 4;
    ctx.fillStyle = 'rgba(166,112,56,0.22)';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = '#E8A33D';
    ctx.fillRect(barX, barY, barW * Math.max(0, progress), barH);
    // 叙事话语滚动条
    this._drawTipTicker(ctx);
  },

  // 估算文本像素宽(update 阶段无 ctx 可用)：中日韩字符按字号，其余按 0.56 字号
  _tipTextWidth(text, size) {
    const fs = fontPx(size);
    let w = 0;
    for (const ch of text) {
      w += /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/.test(ch) ? fs : fs * 0.56;
    }
    return w;
  },

  // 提示栏叙事滚动：随机抽取当前进度已解锁的话语，长句从右向左滚动，短句居中停留
  _updateTipTicker(dt) {
    const tk = this.tipTicker;
    if (!tk) return;
    if (this.tutorial && this.tutorial.active) return;
    const T = LAYOUT.goalBar.ticker;
    if (!tk.text) { this._pickTipLine(); return; }
    if (tk.hold > 0) {
      tk.hold -= dt;
      if (tk.hold <= 0) this._pickTipLine();
      return;
    }
    if (tk.static) {
      tk.hold = T.staticHold;
      return;
    }
    tk.offset -= T.speed * dt;
    // 完全滚出左侧后停顿，再换下一条
    if (tk.offset < -(tk.w + 24)) tk.hold = T.hold;
  },

  // 抽取下一条话语(避开当前这条)，并设置滚动/居中状态
  _pickTipLine() {
    const tk = this.tipTicker;
    if (!tk) return;
    const T = LAYOUT.goalBar.ticker;
    const line = TipLines.pick(this.gm, tk.text);
    if (!line) { tk.text = ''; tk.hold = T.hold; return; }
    tk.text = line.text;
    tk.w = this._tipTextWidth(line.text, T.fontSize);
    const iconW = fontPx(T.fontSize) + 4;
    const clipW = T.w - 12 - iconW;
    tk.static = tk.w <= clipW;
    tk.offset = tk.static ? 0 : clipW;  // 长句从可视区右边缘进入
    tk.hold = 0;
  },

  _drawTipTicker(ctx) {
    const L = LAYOUT.goalBar, T = L.ticker;
    const tx = L.x + T.x, ty = L.y + T.y, tw = T.w, th = T.h;
    // 底部小凹槽(新UI：猫尾气泡 bubble 做底；缺图回退浅凹圆角)
    const bub = this._lastImages && this._lastImages['ui/bubble'];
    if (bub && bub.width) {
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.drawImage(bub, tx - 8, ty - 4, tw + 16, th + 8);
      ctx.restore();
    } else {
      this._roundRect(ctx, tx, ty, tw, th, 8);
      ctx.fillStyle = 'rgba(124,82,40,0.10)';
      ctx.fill();
    }
    // 左侧小报纸图标
    const fs = fontPx(T.fontSize);
    const iconW = fs + 4;
    ctx.font = fs + 'px ' + FONT_TABLE.body;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('📰', tx + 6 + iconW / 2, ty + th / 2);
    // 文字区(裁剪，超出部分不绘制)
    const clipX = tx + 6 + iconW;
    const clipW = tw - 12 - iconW;
    ctx.save();
    ctx.beginPath();
    ctx.rect(clipX, ty + 2, clipW, th - 4);
    ctx.clip();
    const tk = this.tipTicker;
    if (tk && tk.text) {
      ctx.font = 'bold ' + fs + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = COLORS.goalText;
      const x = tk.static ? clipX + (clipW - tk.w) / 2 : clipX + tk.offset;
      const cy = ty + th / 2;
      ctx.fillText(tk.text, x, cy);
    }
    ctx.restore();
  },

  // 火箭圆形底衬：新UI猫耳圆垫(btn_round)；缺图回退深色圆垫+细金环
  _drawRocketPad(ctx, rb) {
    const pad = this._lastImages && this._lastImages['ui/btn_round'];
    if (pad && pad.width) {
      ctx.drawImage(pad, rb.x - 6, rb.y - 6, rb.w + 12, rb.h + 12);
      return;
    }
    const cx = rb.x + rb.w / 2, cy = rb.y + rb.h / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, rb.w / 2 + 6, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.rocketPadBg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,214,120,0.45)';
    ctx.stroke();
  },

  // ============ 入口按钮绘制 & 占位弹窗 ============

  // 各入口是否有「可领取奖励/可操作」：为 true 时右上角画红点徽标
  // 集中在一处，新增入口只需加一行
  _entryAlertState() {
    const gm = this.gm;
    // 只标记"有奖励可领/有大事可做"的入口：红点越少越醒目
    const st = { achievement: false, daily: false, garden: false, explore: false, ad: false, rebirth: false };
    const ach = gm.achievementSys;
    if (ach && typeof ach.getClaimable === 'function') st.achievement = ach.getClaimable().length > 0;
    const daily = gm.dailyRewardSys;
    if (daily && typeof daily.getStatus === 'function') st.daily = !!daily.getStatus().canSign;
    st.garden = this.gardenSys.unlocked() && this._gardenReadyCount() > 0;
    st.explore = this.exploreSys.unlocked() && this.exploreSys.isDone();
    st.ad = this._whiteCatAdVisible();
    const rb = gm.rebirthSys;
    st.rebirth = !!(rb && rb.unlocked() && rb.canRebirth());
    return st;
  },

  // 呼吸缩放：整张卡片以中心做 1→1.05 的尺寸浮动
  // (替代原来整颗降透明度：降 alpha 会让按钮发灰、连字一起变淡)
  _drawEntryPulse(ctx, layout, active, draw, periodMs) {
    if (!active) { draw(); return; }
    const cx = layout.x + layout.w / 2;
    const cy = layout.y + layout.h / 2;
    const s = 1 + 0.05 * (0.5 + 0.5 * Math.sin(Date.now() / (periodMs || 900) * Math.PI * 2));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.translate(-cx, -cy);
    draw();
    ctx.restore();
  },

  // 奖励红点徽标：白描边红圆 + 文字，外圈扩散光环(半径随时间加大并淡出)，本体轻微心跳
  // opts: { size, text, color, halo }
  _drawEntryBadge(ctx, layout, opts) {
    const o = opts || {};
    const r = o.size || 13;
    const cx = o.cx != null ? o.cx : layout.x + layout.w - r - 6;
    const cy = o.cy != null ? o.cy : layout.y + r + 6;
    const now = Date.now();
    const color = o.color || COLORS.badgeRed;
    if (o.halo !== false) {
      const ph = (now % 1400) / 1400;
      ctx.save();
      ctx.globalAlpha = 0.42 * (1 - ph);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.3 + r * 1.25 * ph, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    }
    const s = 1 + 0.10 * (0.5 + 0.5 * Math.sin(now / 260));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    // 新UI：红色猫爪印徽标(badge_dot)；带文字(如"还差")时仍走旧圆点
    const imgs = this._lastImages;
    const paw = imgs && imgs['ui/badge_dot'];
    if (paw && paw.width && !o.text) {
      const sz = r * 3.0;
      ctx.drawImage(paw, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.arc(0, 0, r + 2.5, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.badgeRing;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    if (o.text) {
      ctx.fillStyle = COLORS.badgeInk;
      ctx.font = 'bold ' + Math.round(r * 1.1) + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(o.text, 0, 1);
    }
    ctx.restore();
  },

  // 未解锁：卡片压灰 + 居中小锁(比原来角落的小锁更醒目)
  _drawEntryLock(ctx, layout) {
    const { x, y, w, h } = layout;
    this._roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.26);
    ctx.fillStyle = COLORS.disabledDim;
    ctx.fill();
    // 新UI：猫头小锁(icon_lock)，缺图回退旧 emoji
    const imgs = this._lastImages;
    const lock = imgs && imgs['ui/icon_lock'];
    if (lock && lock.width) {
      const s = Math.min(w, h) * 0.5;
      ctx.drawImage(lock, x + w / 2 - s / 2, y + h * 0.42 - s / 2, s, s);
      return;
    }
    ctx.font = 'bold 30px ' + FONT_TABLE.body;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,236,180,0.95)';
    ctx.fillText('🔒', x + w / 2, y + h * 0.42);
  },

  // 右上入口按钮（成就/签到/图鉴/探索/花园…）—— 上图下文奶油卡片
  _drawEntryButtons(ctx, images) {
    const e = LAYOUT_ENTRIES;
    const st = this._entryAlertState();
    // 成就
    this._drawEntryPulse(ctx, e.achievement, st.achievement,
      () => this._drawEntryBtn(ctx, images, e.achievement, '🏆', '成就', null, images['ui/entry_achievement']));
    // 签到（今日可签到时整卡呼吸）
    this._drawEntryPulse(ctx, e.dailyReward, st.daily,
      () => this._drawEntryBtn(ctx, images, e.dailyReward, '📅', '签到', null, images['ui/entry_daily']), 900);
    // 图鉴
    this._drawEntryBtn(ctx, images, e.catalog, '📖', '图鉴', null, images['ui/entry_catalog']);
    // 探索（狸花哥哥解锁）
    this._drawEntryBtn(ctx, images, e.explore, '🧭', '探索', null, images['ui/entry_explore']);
    if (!this.exploreSys.unlocked()) this._drawEntryLock(ctx, e.explore);
    // 花园（虎纹弟弟解锁）
    this._drawEntryBtn(ctx, images, e.garden, '🌻', '花园', null, images['ui/entry_garden']);
    if (!this.gardenSys.unlocked()) this._drawEntryLock(ctx, e.garden);
    // 背包（猫爪解锁）
    this._drawEntryBtn(ctx, images, e.cosmetic, '🎒', '背包', null, images['ui/entry_bag']);
    if (!this._bagUnlocked()) this._drawEntryLock(ctx, e.cosmetic);
    // 研究所（新UI：猫耳底板 + 显微镜图标 entry_research；缺图回退奶牛博士立绘）
    this._drawEntryBtn(ctx, images, e.research, '🔬', '研发', null,
      images['ui/entry_research'] || images['cats/icons/dr_cow']);
    const researchSys = this.gm.researchSys;
    if (!(researchSys && researchSys.unlocked())) this._drawEntryLock(ctx, e.research);
    // 白猫新手卡(主界面最底部独立一块)：未解锁宇航猫前显示，解锁后自动消失
    // 卡内是一行「图标+标题+说明」，下方两颗大按钮：看广告免费 / 花铃铛币直接领
    if (this._whiteCatAdVisible()) {
      this._drawEntryPulse(ctx, e.adWhiteCat, true, () => this._drawWhiteCatAdCard(ctx, images), 1200);
    }
    // 闭关(元婴重生)：元婴喵 type=7 解锁；可闭关时整卡呼吸
    const rebirthSys = this.gm.rebirthSys;
    const canRebirth = !!(rebirthSys && rebirthSys.unlocked() && rebirthSys.canRebirth());
    this._drawEntryPulse(ctx, e.rebirth, canRebirth,
      () => this._drawEntryBtn(ctx, images, e.rebirth, '🧘', '闭店', null, images['ui/entry_rebirth']), 950);
    if (!(rebirthSys && rebirthSys.unlocked())) this._drawEntryLock(ctx, e.rebirth);
    // 已解锁但点数不够：锁定态 +「还差 X 点」(点击只提示，不进确认弹窗)
    if (rebirthSys && rebirthSys.unlocked() && !canRebirth && !rebirthSys.isTalentWindow()) {
      const short = rebirthSys.rebirthShortage();
      if (short > 0) {
        this._drawEntryLock(ctx, e.rebirth);
        this._text(ctx, '还差' + fmtBtn(short) + '点', e.rebirth.x + e.rebirth.w / 2,
          e.rebirth.y + e.rebirth.h * 0.66, 12, '#FFF1D6', 'center', 'middle');
      }
    }
    // 仙界入口(首次闭关转生后出现)：独立 fairy 子包 + 独立场景，采用宣纸/淡墨新皮肤
    if (this._fairyEntryUnlocked()) this._drawFairyEntryBtn(ctx);
    // 离线收益领取按钮(有待领取时显示，底部居中)
    if (this._offlinePending()) this._drawOfflineClaimBtn(ctx);

    // 奖励红点：最后统一画，避免被锁定灰罩/立绘压住
    if (st.achievement) this._drawEntryBadge(ctx, e.achievement);
    if (st.daily) this._drawEntryBadge(ctx, e.dailyReward);
    if (st.garden) this._drawEntryBadge(ctx, e.garden);
    if (st.explore) this._drawEntryBadge(ctx, e.explore);
    // 白猫卡本身就是上下两颗按钮，红点「领」会盖住上半「免费领」文字，不再叠徽标

    if (st.rebirth) this._drawEntryBadge(ctx, e.rebirth, { color: '#B05AE0' });
  },

  // 白猫新手卡(主界面最底部独立一块)：图标 + 大字号标题说明 + 两颗大按钮
  _drawWhiteCatAdCard(ctx, images) {
    const e = LAYOUT_ENTRIES.adWhiteCat;
    const ac = this.gm.adCoinSys;
    const price = ac ? ac.scenePrice('white_cat') : 15;
    this._roundRect(ctx, e.x, e.y + 4, e.w, e.h, 22);
    ctx.fillStyle = 'rgba(70,45,18,0.22)';
    ctx.fill();
    this._roundRect(ctx, e.x, e.y, e.w, e.h, 22);
    ctx.fillStyle = '#FFF9EA';
    ctx.fill();

    const ic = e.icon;
    ctx.beginPath();
    ctx.arc(e.x + ic.x + ic.w / 2, e.y + ic.y + ic.h / 2, ic.w / 2, 0, Math.PI * 2);
    ctx.fillStyle = '#FFE7B5';
    ctx.fill();
    const img = images && images['cats/icons/white_kid'];
    if (img) {
      this._drawAspect(ctx, img, e.x + ic.x + 2, e.y + ic.y + 2, ic.w - 4, ic.h - 4);
    } else {
      ctx.font = '30px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🐱', e.x + ic.x + ic.w / 2, e.y + ic.y + ic.h / 2);
    }

    const tx = e.x + e.title.x;
    const titleW = e.w - e.title.x - 70;
    this._drawFitText(ctx, '白猫妹妹 · 新手福利', tx, e.y + e.title.y, titleW, e.title.fontSize,
      '#5A3A12', 'left', FONT_TABLE.title);
    this._drawFitText(ctx, '解锁宇航猫后自动收起 · 常驻入口在左侧猫咪列表', tx, e.y + e.sub.y, titleW,
      e.sub.fontSize, 'rgba(90,58,18,0.62)', 'left');
    if (ac) {
      this._text(ctx, '🪙 ×' + ac.getCoins(), e.x + e.coinX, e.y + e.title.y, 15,
        '#B8761E', 'right', 'middle', FONT_TABLE.number);
    }
    const btn = { x: e.x + e.btn.pad, y: e.y + e.btn.y, w: e.w - e.btn.pad * 2, h: e.btn.h };
    this._drawAdChoice(ctx, btn, {
      scene: 'white_cat',
      freeLabel: '📺 看广告 免费领',
      coinLabel: '🪙' + price + ' 直接领',
      fontSize: e.btn.fontSize,
    });
  },

  // 白猫新手卡是否可见：未领取过该福利 + 尚未解锁宇航猫。
  // 解锁宇航猫后自动收起(不需要玩家手动关闭)；已经买到白猫时也收起，避免出现空卡。
  _whiteCatAdVisible() {
    const adSys = this._adSys();
    if (!adSys || adSys.isClaimed(AD_CONFIG.POINT_WHITE_CAT)) return false;
    const god = !!(this.gm && this.gm.godMode);
    if (!god && this._rocketUnlocked()) return false;
    if (this.gm.getCatCount(AD_CONFIG.GIFT_CAT_TYPE) > 0 && !god) return false;
    return true;
  },

  // 右上入口按钮：上图下文奶油卡片
  // 传入 img(立绘) 时用图片替代 emoji，立绘占上半区；传入 iconImg(方形图标) 时按图标绘制。
  // 文案一律用系统粗体 + 深棕纯色压奶油底：不再描 4px 深边(真机小字号会糊成一团)。
  _drawEntryBtn(ctx, images, layout, icon, label, img, iconImg) {
    const { x, y, w, h, fontSize } = layout;
    // label 传数组时按多行绘制(如「看广告 / 领白猫」)
    const lines = Array.isArray(label) ? label : [label];
    const multi = lines.length > 1;
    const r = Math.min(w, h) * 0.26;
    // 新UI：猫耳奶油底板(entry_plate)，缺图回退旧奶油卡+棕边
    const plate = images && images['ui/entry_plate'];
    if (plate && plate.width) {
      ctx.save();
      ctx.shadowColor = 'rgba(70,45,18,0.20)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 3;
      ctx.drawImage(plate, x - 3, y - 3, w + 6, h + 6);
      ctx.restore();
    } else {
      // 卡片投影(让白卡从草坪上"浮"起来)
      this._roundRect(ctx, x, y + 3, w, h, r);
      ctx.fillStyle = 'rgba(70,45,18,0.20)';
      ctx.fill();
      // 奶油卡面 + 棕边
      this._roundRect(ctx, x, y, w, h, r);
      ctx.fillStyle = COLORS.entryCardBg;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = COLORS.entryCardBorder;
      ctx.stroke();
    }
    const cx = x + w / 2;
    // 图标区
    if (img) {
      // 立绘(奶牛博士)：占上 62% 区域等比缩放，文字压到脚下
      this._drawAspect(ctx, img, x + 2, y + 2, w - 4, h * 0.62);
    } else if (iconImg) {
      const s = Math.min(w * 0.60, h * (multi ? 0.38 : 0.54));
      this._drawAspect(ctx, iconImg, cx - s / 2, y + h * (multi ? 0.03 : 0.05), s, s);
    } else {
      const iconSize = Math.floor(h * (multi ? 0.36 : 0.44));
      ctx.font = iconSize + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(icon, cx, y + h * (multi ? 0.22 : 0.36));
    }
    // 文案：系统粗体 + 深棕纯色，多行时底部对齐、字号略收
    const rawFs = multi ? Math.max(14, Math.round(fontSize * 0.64)) : fontSize;
    const fs = fontPx(rawFs);
    const lh = fs + 3;
    let baseY;
    if (layout.labelY != null) baseY = y + h * layout.labelY;
    else if (multi) baseY = y + h - 8 - fs / 2;
    else baseY = y + h * 0.78;
    ctx.font = 'bold ' + fs + 'px ' + FONT_TABLE.body;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = COLORS.entryLabelInk;
    for (let i = 0; i < lines.length; i++) {
      const ly = baseY - (lines.length - 1 - i) * lh;
      ctx.fillText(lines[i], cx, ly);
    }
  },

  // 占位弹窗绘制（全屏遮罩 + 卡片 + 关闭按钮）
  _drawPlaceholder(ctx, images) {
    const ph = LAYOUT_PLACEHOLDER;
    // 全屏遮罩
    ctx.fillStyle = COLORS.placeholderBg;
    vp.fillFull(ctx);
    // 卡片：panel_round 奶油圆角面板(薄荷边+四角粉方块)；素材缺失回退奶油告示板
    const c = ph.card;
    if (images['ui/panel_round']) {
      ctx.drawImage(images['ui/panel_round'], c.x, c.y, c.w, c.h);
    } else {
      this._roundRect(ctx, c.x, c.y, c.w, c.h, 24);
      ctx.fillStyle = COLORS.placeholderCard;
      ctx.fill();
      ctx.strokeStyle = COLORS.btnBorder;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    // 标题
    ctx.fillStyle = COLORS.placeholderText;
    ctx.font = fontPx(ph.title.fontSize) + 'px ' + FONT_TABLE.title;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.placeholder.title, 360, ph.title.y);
    // 副标题
    ctx.font = fontPx(ph.subtitle.fontSize) + 'px ' + FONT_TABLE.body;
    ctx.fillStyle = COLORS.placeholderSub;
    ctx.fillText(this.placeholder.subtitle, 360, ph.subtitle.y);
    // 特性列表
    ctx.font = fontPx(ph.featureList.fontSize) + 'px ' + FONT_TABLE.body;
    ctx.fillStyle = COLORS.placeholderText;
    this.placeholder.features.forEach((f, i) => {
      ctx.fillText(f, 360, ph.featureList.y + i * ph.featureList.lineGap);
    });
    // 关闭按钮（底部居中，直接用 icon_close 圆形图标；缺失回退栗棕圆牌）
    const cb = ph.closeBtn;
    if (images['ui/icon_close']) {
      this._drawAspect(ctx, images['ui/icon_close'], cb.x + 8, cb.y + 4, cb.w - 16, cb.w - 16);
    } else {
      this._roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 12);
      ctx.fillStyle = COLORS.entryAchievement;
      ctx.fill();
      ctx.strokeStyle = COLORS.btnBorder;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = COLORS.countWhite;
      ctx.font = cb.fontSize + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✕', cb.x + cb.w / 2, cb.y + cb.h / 2);
    }
  },

  // ============ 园艺花园 ============

  // 围栏挂点：底图 scenes/courtyard_wide 已画好整圈围栏，代码只补「空挂钩」提示
  //   · 4 个挂点全部在围栏上(左 2 需二周目、右 2 直接可用)，坐标见 LAYOUT_COSMETIC_SLOTS.wall
  //   · 已挂外观的格子由 _drawHomeCosmetics 覆盖绘制，这里跳过
  //   · 槽位属世界层，随相机平移；视口外跳过
  _drawFenceHooks(ctx) {
    const cam = this.camX || 0;
    const cs = this.gm.cosmeticSys;
    if (!cs || typeof cs.getEquippedSlots !== 'function') return;
    const slots = LAYOUT_COSMETIC_SLOTS.wall || [];
    const eq = cs.getEquippedSlots('wall') || [];
    for (let i = 0; i < slots.length; i++) {
      if (eq[i]) continue;
      const s = slots[i];
      const sx = s.cx - cam;
      if (sx < -40 || sx > 760) continue;
      // 挂钩挂在四边形顶边中点(围栏横杆高度)，随透视微调
      const topY = Math.min.apply(null, s.quad.map((p) => p[1]));
      this._drawFenceHook(ctx, sx, topY + 4, s.size);
    }
  },

  // 铜挂钩：挂点上方的小圆环 + 短钉，提示"这里可以挂"
  _drawFenceHook(ctx, x, y, size) {
    const r = Math.max(2.5, size * 0.075);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = FENCE_HOOK.color;
    ctx.lineWidth = Math.max(1.4, r * 0.55);
    ctx.beginPath();
    ctx.arc(x, y + r * 0.4, r, Math.PI * 0.15, Math.PI * 0.85, true);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y + r * 0.4);
    ctx.lineTo(x, y - r * 1.1);
    ctx.stroke();
    ctx.restore();
  },

  // 特殊特效"灵光"底(占位)：已装备的高品质外观周围一圈缓慢呼吸的柔光
  _drawSpecialAura(ctx, cx, cy, size, effect) {
    if (!effect) return;
    const breathe = 0.18 + 0.10 * Math.sin(Date.now() / 600);
    const r = size * 0.62;
    let grad = null;
    try { grad = ctx.createRadialGradient ? ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r) : null; }
    catch (e) { grad = null; }
    if (grad && typeof grad.addColorStop === 'function') {
      grad.addColorStop(0, effect.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = breathe;
      ctx.fillStyle = grad;
    } else {
      ctx.globalAlpha = breathe;
      ctx.fillStyle = effect.color;
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  },
};

module.exports = mixin;


