// dailyPanel.js —— 由 MainScene.js 拆分而来
// 每日签到 / 离线收益领取
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾），保持 this 语义不变。
const { COLORS, LAYOUT_ENTRIES, LAYOUT_DAILY, AD_COIN_CONFIG } = require('../../config');
const { fmtScore } = require('../../format');
const { hitRect } = require('../../input');
const { FONT_TABLE } = require('../../assets');
const vp = require('../../viewport');
const mixin = {
  // ============ 每日签到面板 ============

  // 第 i 个签到格子矩形(4列，共7格)
  _dailyCellRect(i) {
    const g = LAYOUT_DAILY.grid;
    const col = i % g.cols;
    const row = Math.floor(i / g.cols);
    return { x: g.x + col * (g.cellW + g.gap), y: g.y + row * (g.cellH + g.gap), w: g.cellW, h: g.cellH };
  },

  _drawDailyPanel(ctx, images) {
    const L = LAYOUT_DAILY;
    const dr = this.gm.dailyRewardSys;
    const c = L.card;
    // 遮罩 + 卡片
    ctx.fillStyle = COLORS.placeholderBg;
    vp.fillFull(ctx);
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 24);
    ctx.fillStyle = COLORS.placeholderCard;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = COLORS.btnBorder;
    ctx.stroke();
    // 标题 + 连续天数
    this._text(ctx, '📅 每日签到', L.title.x, L.title.y, L.title.fontSize, '#5A3A1E', 'center', 'middle');
    const st = dr ? dr.getStatus() : { currentStreak: 0, canSign: false, todaySigned: false };
    const ac = this.gm.adCoinSys;
    const canBoost = !!(ac && st.todaySigned && ac.canBoostSignIn());
    const sub = st.canSign
      ? (st.currentStreak > 0 ? '已连续签到 ' + st.currentStreak + ' 天，今天还可领' : '今天还没签到')
      : '已连续签到 ' + st.currentStreak + ' 天 · 今日已领';
    this._text(ctx, sub, L.subtitle.x, L.subtitle.y, L.subtitle.fontSize, '#8A6A4E', 'center', 'middle', FONT_TABLE.body);
    // 铃铛币余额：让玩家在签到面板就能看到自己的币
    if (ac) {
      this._text(ctx, '🪙 铃铛币 ×' + ac.getCoins(), 330, 452, 14, '#B8761E', 'center', 'middle', FONT_TABLE.body);
    }
    // 关闭按钮(新UI：猫耳圆钮 icon_close，缺图回退红底 ✕)
    const cb = L.closeBtn;
    if (images && images['ui/icon_close']) {
      this._drawAspect(ctx, images['ui/icon_close'], cb.x, cb.y, cb.w, cb.h);
    } else {
      this._roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 12);
      ctx.fillStyle = 'rgba(181,82,63,0.95)';
      ctx.fill();
      this._text(ctx, '✕', cb.x + cb.w / 2, cb.y + cb.h / 2, cb.fontSize, '#FFF6E0', 'center', 'middle');
    }
    // 「?」教程回看：与 ✕ 同尺寸，贴在左侧
    this._drawPanelHelp(ctx, cb, { radius: 12 });

    // 7 日格子
    const days = dr ? dr.getDayStates() : [];
    days.forEach((d, i) => {
      const rc = this._dailyCellRect(i);
      const hl = d.today;
      this._roundRect(ctx, rc.x, rc.y, rc.w, rc.h, 12);
      ctx.fillStyle = d.signed ? 'rgba(240,236,226,0.95)' : (hl ? 'rgba(255,248,214,0.98)' : 'rgba(255,250,240,0.9)');
      ctx.fill();
      ctx.lineWidth = hl ? 3 : 2;
      ctx.strokeStyle = d.signed ? 'rgba(150,140,130,0.5)' : (d.bonusDay ? '#FFB400' : (hl ? '#D97A17' : 'rgba(166,112,56,0.6)'));
      ctx.stroke();
      this._text(ctx, '第' + d.day + '天', rc.x + rc.w / 2, rc.y + L.cellDay.y, L.cellDay.fontSize, '#7A5C42', 'center', 'middle', FONT_TABLE.body);
      ctx.font = L.cellIcon.fontSize + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = d.signed ? 0.4 : 1;
      ctx.fillText(d.bonusDay ? '🎁' : '🌿', rc.x + rc.w / 2, rc.y + L.cellIcon.y);
      ctx.globalAlpha = 1;
      // 当天能拿到的铃铛币：已签到格也保留，玩家不用点开就能对比「值不值得看广告翻倍」
      if (ac) {
        const cc = ac.signInCoinsFor(d.day);
        this._text(ctx, '+' + cc + ' 铃铛', rc.x + rc.w / 2, rc.y + L.cellCoin.y, L.cellCoin.fontSize,
          d.signed ? '#9A8A7A' : (d.bonusDay ? '#D97A17' : '#B8761E'), 'center', 'middle', FONT_TABLE.body);
      }
      if (d.signed) {
        const chk = images && images['ui/icon_check'];
        if (chk && chk.width) ctx.drawImage(chk, rc.x + rc.w - 28, rc.y + 4, 22, 22);
        else this._text(ctx, '✓', rc.x + rc.w - 14, rc.y + 14, 16, '#3E7D3A', 'center', 'middle');
      }
    });

    // 看广告领铃铛币(免费路径)：每天 8 次，领完变灰
    if (ac) {
      const ca = L.coinAd;
      const left = ac.adsLeftToday();
      const adArt = left > 0 && images && images['ui/btn_ad_free'];
      if (adArt && adArt.width) {
        this._draw9Slice(ctx, adArt, ca.x, ca.y, ca.w, ca.h,
          Math.round(adArt.width * 0.3), Math.round(adArt.height * 0.42));
      } else {
        this._roundRect(ctx, ca.x, ca.y, ca.w, ca.h, 12);
        ctx.fillStyle = left > 0 ? 'rgba(66,120,160,0.92)' : 'rgba(150,140,130,0.55)';
        ctx.fill();
      }
      const label = left > 0
        ? ('看广告 铃铛币 ×' + AD_COIN_CONFIG.AD_REWARD + '（今日还剩 ' + left + ' 次）')
        : '📺 今日广告币已领完';
      this._drawFitText(ctx, label, ca.x + ca.w / 2, ca.y + ca.h / 2, ca.w - 12, ca.fontSize,
        adArt ? '#3D5A34' : '#F4FAFF', 'center', FONT_TABLE.button);
    }

    // 签到按钮(可签到时 btn_long 轻微闪烁；已签到则变成「看广告 / 花币」双选；不可签用 btn_long_disabled)
    const btn = L.btn;
    const canSign = !!st.canSign;
    if (canSign) {
      const pulse = 0.85 + 0.15 * Math.sin(Date.now() / 300);
      ctx.globalAlpha = pulse;
      if (images && images['ui/btn_long']) {
        this._draw9Slice(ctx, images['ui/btn_long'], btn.x, btn.y, btn.w, btn.h, 185, 100);
      } else {
        this._roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 14);
        ctx.fillStyle = '#3E7D3A';
        ctx.fill();
      }
      this._text(ctx, '签到领取', btn.x + btn.w / 2, btn.y + btn.h / 2, btn.fontSize, '#4A3A2A', 'center', 'middle', FONT_TABLE.button);
      ctx.globalAlpha = 1;
    } else if (canBoost) {
      // 看广告免费翻倍 / 花铃铛币直接翻倍：文案写清翻倍后的到手数量，方便和花币对比
      const doubled = ac.signInCoinsFor(st.currentStreak) * 2;
      const price = ac.scenePrice('signin_double');
      this._drawAdChoice(ctx, btn, {
        scene: 'signin_double',
        freeLabel: '📺 领 ' + doubled + ' 铃铛',
        coinLabel: '🪙' + price + ' 领 ' + doubled + ' 铃铛',
      });
    } else {
      if (images && images['ui/btn_long_disabled']) {
        this._draw9Slice(ctx, images['ui/btn_long_disabled'], btn.x, btn.y, btn.w, btn.h, 185, 100);
      } else {
        this._roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 14);
        ctx.fillStyle = 'rgba(150,140,130,0.6)';
        ctx.fill();
      }
      this._text(ctx, '今日已签到', btn.x + btn.w / 2, btn.y + btn.h / 2, btn.fontSize,
        images && images['ui/btn_long_disabled'] ? '#6A5A4A' : '#FFF6E0', 'center', 'middle', FONT_TABLE.button);
    }
    const hint = canSign ? '连续签到奖励逐日递增，第 7 天为大礼包；断签后连续天数重置'
      : (canBoost ? '看一段广告，今日签到翻倍' : '今日签到已翻倍，明天再来');
    this._text(ctx, hint, L.hint.x, L.hint.y, L.hint.fontSize, '#8A6A4E', 'center', 'middle', FONT_TABLE.body);
  },

  // 签到面板点击：签到按钮 / 关闭按钮
  _handleDailyTouch(x, y) {
    const L = LAYOUT_DAILY;
    const cb = L.closeBtn;
    // 「?」→ 回看签到/离线教程(不关闭面板)
    if (this._panelHelpTouch(x, y, cb, 'panel:daily')) return;
    if (hitRect(x, y, { x: cb.x, y: cb.y, w: cb.w, h: cb.h })) { this.dailyOpen = false; return; }
    // 看广告领铃铛币：免费获取路径，每天 8 次
    const ca = L.coinAd;
    if (hitRect(x, y, ca)) {
      const ac = this.gm.adCoinSys;
      const ad = this.gm.adSys;
      if (!ac) return;
      if (ac.adsLeftToday() <= 0) { this._showTip('今天的广告币已经领完啦，明天再来'); return; }
      if (!ad) { this._showTip('广告暂时不可用，先签到攒币吧'); return; }
      // 幂等：一次点击只拉起一次广告(模拟器/真机可能重复派发 touchstart)
      if (this._tapBlocked('daily:adcoin')) return;
      ad.showPlacement('ad_coin', (res) => {
        if (!res || !res.ok) { this._showTip('广告没看完，还能再试一次'); return; }
        const got = ac.grantAdCoins(Date.now(), res.requestId);
        // 同一次广告回调重复触发：当天额度已扣过，静默丢弃，不再飘字/提示
        if (!got.ok) { if (!got.duplicate) this._showTip('今天的广告币已经领完啦'); return; }
        const cx = ca.x + ca.w / 2;
        const cy = ca.y + ca.h / 2;
        this.fx.burst(cx, cy, {
          count: 18, colors: ['#FFE7A3', '#FFC94D', '#BFE9FF'], speed: 220,
          size: 6, life: 0.8, gravity: 200, shape: 'star',
        });
        this.fx.float('铃铛币 ×' + got.coins, cx, ca.y - 6, {
          color: '#FFE7A3', size: 26, life: 1.0, rise: 48,
        });
        this._showTip('看广告 获得铃铛币 ×' + got.coins + '，现在共有 ×' + got.total);
      });
      return;
    }
    const btn = L.btn;
    if (hitRect(x, y, btn)) {
      const dr = this.gm.dailyRewardSys;
      if (!dr) return;
      const ac = this.gm.adCoinSys;
      // 已经签过到：左边看广告免费翻倍，右边花铃铛币直接翻倍，两个都能点
      if (!dr.getStatus().canSign) {
        // 同一次触摸的第二个 touchstart：签到刚成功，禁止顺手滑入翻倍分支
        const st = this._signTap;
        if (st && Date.now() - st.t < 400 && Math.abs(x - st.x) <= 6 && Math.abs(y - st.y) <= 6) return;
        if (!ac || !ac.canBoostSignIn()) { this._showTip('今天已经签到过啦'); return; }
        const pick = this._hitAdChoice(x, y, btn, 'signin_double');
        const cx = btn.x + btn.w / 2;
        const cy = btn.y + btn.h / 2;
        const finishBoost = (got) => {
          this.fx.burst(cx, cy, {
            count: 16, colors: ['#FFE7A3', '#FFC94D', '#9BFFD9'], speed: 220,
            size: 6, life: 0.8, gravity: 200, shape: 'star',
          });
          this.fx.float('签到翻倍 铃铛币 ×' + got.coins, cx, btn.y - 12, {
            color: '#FFE7A3', size: 30, life: 1.0, rise: 56,
          });
          this._showTip('签到翻倍 获得铃铛币 ×' + got.coins + '，现在共有 ×' + got.total);
        };
        if (!pick) return;
        if (pick.side === 'coin') {
          if (this._tapBlocked('daily:boost_coin')) return;
          if (!pick.chk.ok) { this._showTip(this._adChoiceTip(pick.chk)); return; }
          const paid = ac.spendScene('signin_double');
          if (!paid.ok) { this._showTip(this._adChoiceTip(paid)); return; }
          finishBoost(ac.boostSignIn());
          return;
        }
        const ad = this.gm.adSys;
        if (!ad) { this._showTip('广告暂时不可用，先攒铃铛币吧'); return; }
        if (this._tapBlocked('daily:boost_ad')) return;
        ad.showPlacement('signin_double', (res) => {
          if (!res || !res.ok) { this._showTip('广告没看完，今天还可以再试'); return; }
          const got = ac.boostSignIn(Date.now(), res.requestId);
          if (!got.ok) { if (!got.duplicate) this._showTip('今天的翻倍已经领过啦'); return; }
          finishBoost(got);
        });
        return;
      }
      // 幂等：签到按钮一次点击只结算一次，避免重复派发连签/连翻倍
      if (this._tapBlocked('daily:sign')) return;
      const r = dr.signIn();
      if (r && r.success) {
        this._signTap = { x, y, t: Date.now() };
        // 签到成功：金屑 + 光圈 + 弹跳飘字，奖励不再只是一行提示
        const cx = btn.x + btn.w / 2;
        const cy = btn.y + btn.h / 2;
        this.fx.burst(cx, cy, {
          count: 24, colors: ['#FFE7A3', '#FFC94D', '#FFF8DC', '#9BFFD9'],
          speed: 260, size: 6, life: 0.85, gravity: 240, shape: 'star',
        });
        this.fx.burst(cx, cy, {
          count: 12, colors: ['#FFC94D', '#FF9FB2'], speed: 190, size: 6,
          life: 1.0, gravity: 150, shape: 'confetti',
        });
        this.fx.ring(cx, cy, { color: '#FFE7A3', r0: 18, r1: 180, life: 0.6, width: 5 });
        // 每次签到都明确告诉玩家拿到了多少铃铛币
        if (r.coins > 0) {
          this.fx.float('铃铛币 ×' + r.coins, cx, btn.y - 12, {
            color: '#FFC94D', size: 28, life: 1.0, rise: 48,
          });
        }
        this._showTip('今日签到 获得铃铛币 ×' + (r.coins || 0));
      } else {
        this._showTip('今天已经签到过啦');
      }
      return;
    }
  },

  // ============ 离线收益 ============

  // 是否有待领取的离线收益
  _offlinePending() {
    const os = this.gm.offlineSys;
    return !!(os && !this.tutorial.active && os.getPending().hasPending);
  },

  // 领取离线收益(猫草 + 矿工离线挖到的矿物值)。mult=2 时走看广告/铃铛币翻倍路径。
  // 写状态前重新读取 pending，动作短锁之后再点一次也不会按旧快照重复发放。
  _claimOffline(mult) {
    const os = this.gm.offlineSys;
    if (!os) return;
    const m = mult === 2 ? 2 : 1;
    const before = os.getPending();
    if (!before.hasPending) { this._showTip('离线收益已领取'); return; }
    const got = os.claimReward(m);
    const parts = [];
    if (got > 0) parts.push('+' + fmtScore(got) + ' 猫草' + (m === 2 ? '(双倍)' : ''));
    if (before.mineral > 0) parts.push('+' + fmtScore(before.mineral) + ' 矿物值');
    if (parts.length > 0) {
      const a = LAYOUT_ENTRIES.offlineClaim;
      const cx = a.x + a.w / 2;
      const cy = a.y + a.h / 2;
      this.fx.burst(cx, cy, {
        count: 22 * m, colors: ['#FFE7A3', '#FFC94D', '#9BFFD9'], speed: 240,
        size: 6, life: 0.8, gravity: 220, shape: 'star',
      });
      this.fx.ring(cx, cy, { color: '#FFE7A3', r0: 16, r1: 170, life: 0.55, width: 4 });
      this.fx.float('离线收益 ' + parts.join(' · '), 360, a.y - 16, {
        color: '#FFE7A3', size: 26, life: 1.2, rise: 50,
      });
      this._showTip('离线收益 ' + parts.join(' · '));
      if (this.gm.analytics) {
        this.gm.analytics.track('offline_claim', { minutes: before.minutes, reward: got, mineral: before.mineral, mult: m });
        if (!this.gm._firstOfflineTracked) {
          this.gm._firstOfflineTracked = true;
          this.gm.analytics.track('first_offline', { minutes: before.minutes });
        }
      }
    }
  },

  // 看广告翻倍领取：免费路径保持原始优先级，广告失败不扣任何东西
  _claimOfflineDoubleByAd() {
    if (this._tapBlocked('offline:ad')) return;
    const os = this.gm.offlineSys;
    if (!os || !os.getPending().hasPending) { this._showTip('离线收益已领取'); return; }
    const ad = this._adSys();
    if (!ad) { this._showTip(this._adFailText('unavailable')); return; }
    if (this._adPlaying) { this._showTip(this._adFailText('busy')); return; }
    const chk = ad.canShowPlacement('offline_double');
    if (chk && chk.ok === false) { this._showTip('今天的翻倍广告次数用完了'); return; }
    this._adPlaying = true;
    ad.showPlacement('offline_double', (r) => {
      this._adPlaying = false;
      if (r && r.ok) this._claimOffline(2);
      else this._showTip(this._adFailText(r && r.reason));
    });
  },

  // 花铃铛币翻倍领取：币不够只提示差额，不扣币、不领奖
  _claimOfflineDoubleByCoin() {
    if (this._tapBlocked('offline:coin')) return;
    const os = this.gm.offlineSys;
    if (!os || !os.getPending().hasPending) { this._showTip('离线收益已领取'); return; }
    const ac = this.gm.adCoinSys;
    if (!ac) { this._showTip('暂时用不了铃铛币，先看广告吧'); return; }
    const chk = ac.canSpendScene('offline_double');
    if (!chk.ok) { this._showTip(this._adChoiceTip(chk)); return; }
    const paid = ac.spendScene('offline_double');
    if (!paid.ok) { this._showTip(this._adChoiceTip(paid)); return; }
    this._claimOffline(2);
  },

  // 底部离线收益条(有待领取时闪烁)：左普通领取，右侧「看广告双倍 / 花铃铛币双倍」
  _drawOfflineClaimBtn(ctx) {
    const a = LAYOUT_ENTRIES.offlineClaim;
    const os = this.gm.offlineSys;
    const p = os ? os.getPending() : { reward: 0, minutes: 0 };
    const pulse = 1 + 0.04 * (0.5 + 0.5 * Math.sin(Date.now() / 300));
    ctx.save();
    ctx.translate(a.x + a.w / 2, a.y + a.h / 2);
    ctx.scale(pulse, pulse);
    ctx.translate(-(a.x + a.w / 2), -(a.y + a.h / 2));

    // 待领取信息单独一行，放得下大额数字(自动压字号兜底，不会横向出界)
    const info = '🌙 离线 ' + p.minutes + ' 分 · 待领 ' + fmtScore(p.reward)
      + (p.mineral > 0 ? ' +💎' + fmtScore(p.mineral) : '');
    this._drawFitText(ctx, info, a.x + a.w / 2, a.y - 22, a.w, 18, 'rgba(70,45,18,0.85)', 'center');

    // 左侧普通领取(绿色药丸)
    const claimW = a.claimW || 140;
    this._roundRect(ctx, a.x, a.y, claimW, a.h, a.h / 2);
    ctx.fillStyle = 'rgba(62,125,58,0.95)';
    ctx.fill();
    this._drawFitText(ctx, '🌙 领取', a.x + claimW / 2, a.y + a.h / 2, claimW, 20, '#FFF6E0', 'center', FONT_TABLE.button);

    // 右侧两颗独立按钮：看广告双倍 / 花铃铛币双倍(币不够自动变暗并提示差额)
    const dbl = { x: a.x + claimW + (a.gap || 8), y: a.y, w: a.w - claimW - (a.gap || 8), h: a.h };
    this._drawAdChoice(ctx, dbl, {
      scene: 'offline_double',
      freeLabel: '📺 双倍领取',
      coinLabel: '🪙' + (this.gm.adCoinSys ? this.gm.adCoinSys.scenePrice('offline_double') : 20) + ' 双倍',
      fontSize: 18,
    });
    ctx.restore();
  },
};

module.exports = mixin;
