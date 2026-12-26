// explorePanel.js —— 由 MainScene.js 拆分而来
// 探索（太空）面板
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾），保持 this 语义不变。
const { COLORS, EXPLORE_CONFIG, LAYOUT_EXPLORE } = require('../../config');
const { fmtBtn } = require('../../format');
const { hitRect } = require('../../input');
const vp = require('../../viewport');
const mixin = {
  _drawExplorePanel(ctx, images) {
    const L = LAYOUT_EXPLORE;
    const es = this.exploreSys;
    // 全屏遮罩
    ctx.fillStyle = COLORS.placeholderBg;
    vp.fillFull(ctx);
    // 卡片(panel_round)
    const c = L.card;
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
    this._text(ctx, '🧭 外出探索', 360, L.title.y, L.title.fontSize, COLORS.placeholderText, 'center', 'middle');

    // 状态与说明(按阶段切换)
    let statusLines, descLines, btnText, btnEnabled;
    if (es.isDone()) {
      const r = es.computeReward();
      statusLines = ['探索归来！狸花小队带回了物资'];
      descLines = ['· 猫薄荷 +' + fmtBtn(r.score)];
      if (r.mineral > 0) descLines.push('· 喵星矿物 +' + fmtBtn(r.mineral));
      btnText = '领取物资';
      btnEnabled = true;
    } else if (es.isActive()) {
      const r = es.computeReward();
      statusLines = ['探索中 · 剩余 ' + this._fmtDur(es.getRemaining()), '狸花小队 ×' + es.state.lihua];
      descLines = ['预计物资：猫薄荷 +' + fmtBtn(r.score)];
      if (r.mineral > 0) descLines[0] += '  喵星矿物 +' + fmtBtn(r.mineral);
      btnText = '探索中…';
      btnEnabled = false;
    } else {
      statusLines = ['狸花小队整装待发 ×' + this.gm.getCatCount(EXPLORE_CONFIG.UNLOCK_TYPE)];
      descLines = [
        '· 随机探索 10分钟 ~ 4小时',
        '· 狸花越多、探索越久，物资越丰厚',
        this.gm.getCatCount(EXPLORE_CONFIG.ASTRO_TYPE) > 0
          ? '· 宇航喵导航：有机会带回喵星矿物'
          : '· 解锁宇航喵后可带回喵星矿物',
      ];
      btnText = '开始探索';
      btnEnabled = true;
    }
    statusLines.forEach((ln, i) => {
      this._drawFitText(ctx, ln, 360, L.status.y + i * L.status.lineGap, 600, L.status.fontSize,
        COLORS.placeholderSub, 'center');
    });
    descLines.forEach((ln, i) => {
      this._drawFitText(ctx, ln, 360, L.desc.y + i * L.desc.lineGap, 600, L.desc.fontSize,
        COLORS.placeholderText, 'center');
    });

    // 行动按钮(btn_long 九宫格；禁用时灰罩)
    const ab = L.actionBtn;
    const returning = es.isActive() && !es.isDone();
    if (returning) {
      // 探索中：立即归队 → 看广告免费 / 花铃铛币，两颗按钮独立可点
      this._drawAdChoice(ctx, ab, {
        scene: 'explore_return', freeLabel: '📺 立即归队', coinLabel: '🪙15 归队', fontSize: 18,
      });
    } else {
      const disArt = !btnEnabled && images['ui/btn_long_disabled'];
      const art = disArt || images['ui/btn_long'];
      if (art && art.width) {
        this._draw9Slice(ctx, art, ab.x, ab.y, ab.w, ab.h,
          Math.round(art.width * 0.3), Math.round(art.height * 0.42));
      } else {
        this._roundRect(ctx, ab.x, ab.y, ab.w, ab.h, 14);
        ctx.fillStyle = COLORS.btnBg;
        ctx.fill();
      }
      this._text(ctx, btnText, ab.x + ab.w / 2, ab.y + ab.h / 2, ab.fontSize,
        btnEnabled ? COLORS.incomeGreen : COLORS.countInk, 'center', 'middle');
      if (!btnEnabled && !(disArt && disArt.width)) {
        this._roundRect(ctx, ab.x, ab.y, ab.w, ab.h, 14);
        ctx.fillStyle = COLORS.disabledDim;
        ctx.fill();
      }
    }

    // 关闭按钮(同占位弹窗样式)
    const cb = L.closeBtn;
    if (images['ui/icon_close']) {
      this._drawAspect(ctx, images['ui/icon_close'], cb.x + 8, cb.y + 4, cb.w - 16, cb.w - 16);
    } else {
      this._roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 12);
      ctx.fillStyle = COLORS.entryAchievement;
      ctx.fill();
      ctx.strokeStyle = COLORS.btnBorder;
      ctx.lineWidth = 2;
      ctx.stroke();
      this._text(ctx, '✕', cb.x + cb.w / 2, cb.y + cb.h / 2, cb.fontSize, COLORS.countWhite, 'center', 'middle');
    }
    // 「?」教程回看：与 ✕ 同尺寸，贴在左侧
    this._drawPanelHelp(ctx, cb, { radius: 12 });
  },

  _handleExploreTouch(x, y) {
    const L = LAYOUT_EXPLORE;
    const es = this.exploreSys;
    // 「?」→ 回看探索教程(不关闭面板)
    if (this._panelHelpTouch(x, y, L.closeBtn, 'panel:explore')) return;
    // 关闭按钮 → 落盘后关闭
    if (hitRect(x, y, L.closeBtn)) {
      this.exploreOpen = false;
      this.gm.save();
      return;
    }
    // 行动按钮
    if (hitRect(x, y, L.actionBtn)) {
      if (es.isActive() && !es.isDone()) {
        const pick = this._hitAdChoice(x, y, L.actionBtn, 'explore_return');
        if (pick) {
          if (pick.side === 'free') this._exploreReturnByAd();
          else this._exploreReturnByCoin();
        }
        return;
      }
      if (es.isDone()) {
        const r = es.claim();
        if (r) {
          this._showTip('带回 猫薄荷+' + fmtBtn(r.score) + (r.mineral > 0 ? ' 喵星矿物+' + fmtBtn(r.mineral) : ''));
          this.gm.save();
        }
      } else if (!es.isActive()) {
        if (es.start()) this.gm.save();
      }
      return;
    }
    // 面板其他区域：拦截但不响应
  },

  // 立即归队：看广告免费
  _exploreReturnByAd() {
    if (this._tapBlocked('explore:return:ad')) return;
    if (!this.exploreSys.isActive() || this.exploreSys.isDone()) { this._showTip('探索已经结束，去领取物资吧'); return; }
    const ad = this._adSys();
    if (!ad) { this._showTip(this._adFailText('unavailable')); return; }
    if (this._adPlaying) { this._showTip(this._adFailText('busy')); return; }
    const chk = ad.canShowPlacement('explore_return');
    if (chk && chk.ok === false) { this._showTip('今天的归队广告次数用完了'); return; }
    this._adPlaying = true;
    ad.showPlacement('explore_return', (r) => {
      this._adPlaying = false;
      if (!r || !r.ok) { this._showTip(this._adFailText(r && r.reason)); return; }
      this.exploreSys.finishNow();
      this._showTip('狸花小队已经归队，去领取物资吧');
      this.gm.save();
    });
  },

  // 立即归队：花铃铛币
  _exploreReturnByCoin() {
    if (this._tapBlocked('explore:return:coin')) return;
    if (!this.exploreSys.isActive() || this.exploreSys.isDone()) { this._showTip('探索已经结束，去领取物资吧'); return; }
    const ac = this.gm.adCoinSys;
    if (!ac) { this._showTip('暂时用不了铃铛币，先看广告吧'); return; }
    const chk = ac.canSpendScene('explore_return');
    if (!chk.ok) { this._showTip(this._adChoiceTip(chk)); return; }
    const paid = ac.spendScene('explore_return');
    if (!paid.ok) { this._showTip(this._adChoiceTip(paid)); return; }
    this.exploreSys.finishNow();
    this._showTip('狸花小队已经归队，去领取物资吧');
    this.gm.save();
  },
};

module.exports = mixin;
