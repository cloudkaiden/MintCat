// ============================================================
// 广告位双选 UI (adCoinUi.js)
// ------------------------------------------------------------
// 规则：看广告永远是免费的原始路径；铃铛币只是"不想看广告时"的替代支付。
// 每个广告按钮都拆成两个独立可点的选择：
//   左：「📺 看广告 免费领」  右：「🪙 N 直接领」
// 币不够 / 次数用完 → 右侧变暗，提示还差多少或明天再来。
// 不新增弹窗层级，就在原按钮区域解决。
// ============================================================
const { AD_COIN_CONFIG, fontPx } = require('../../config');
const { FONT_TABLE } = require('../../assets');

const GAP = 8;

const mixin = {
  // 铃铛币系统是否就绪(主场景用 this.gm，外层场景用 this._gm())
  _coinSys() {
    const gm = this.gm || (typeof this._gm === 'function' ? this._gm() : null);
    return gm ? gm.adCoinSys : null;
  },

  // 把一块按钮区域切成一左一右两个等宽按钮
  _adChoiceRects(rect) {
    const w = (rect.w - GAP) / 2;
    return {
      free: { x: rect.x, y: rect.y, w, h: rect.h },
      coin: { x: rect.x + w + GAP, y: rect.y, w, h: rect.h },
    };
  },

  // 估算一行字的宽度：中文按 1 个字号，数字/字母按 0.6 个字号，避免双选框里文字被裁掉
  _choiceTextWidth(text, size) {
    let w = 0;
    for (const ch of String(text || '')) {
      if (ch === ' ') w += size * 0.35;
      else if (/[0-9A-Za-z×]/.test(ch)) w += size * 0.6;
      else w += size * (ch.codePointAt(0) > 0xFFFF ? 1.15 : 1.0);
    }
    return w;
  },

  // 通用防溢出：把一行字压到 maxW 内(优先靠容器加宽/换行，这里只兜底极端数值)
  _fitTextFont(ctx, text, maxW, base, min, family) {
    let size = base;
    const floor = min || 11;
    const safe = Math.max(12, maxW - 10);
    // 正文字体自带数字，测量与绘制用的是同一套字体栈。
    const face = family || FONT_TABLE.body;
    while (size > floor) {
      let tw;
      if (ctx && typeof ctx.measureText === 'function') {
        ctx.font = fontPx(size) + 'px ' + face;
        tw = ctx.measureText(String(text || '')).width;
      } else {
        tw = this._choiceTextWidth(text, size);
      }
      if (tw <= safe) break;
      size--;
    }
    return size;
  },

  // 画一行不溢出的字（family 不传则用正文字体，按钮调用处传 FONT_TABLE.button）
  _drawFitText(ctx, text, x, y, maxW, base, color, align, family) {
    const face = /[0-9]/.test(String(text)) ? FONT_TABLE.number : (family || FONT_TABLE.body);
    const fs = this._fitTextFont(ctx, text, maxW, base, undefined, family);
    this._text(ctx, text, x, y, fs, color, align || 'center', 'middle', face);
    return fs;
  },

  // 在给定宽度里把字号压到能放下为止(不换行，保证两个按钮各自完整可见)
  // 优先用 canvas 实测宽度：emoji 的实际占位比估算更宽，估算法会误判导致贴边裁切
  _fitChoiceFont(ctx, text, w, base) {
    return this._fitTextFont(ctx, text, w, base, 11, FONT_TABLE.button);
  },

  // 画左右两个按钮(免费/币)，返回两者状态供触摸判定
  _drawAdChoice(ctx, rect, opt) {
    const o = opt || {};
    const sys = this._coinSys();
    const key = o.scene;
    const price = sys ? sys.scenePrice(key) : 0;
    const chk = sys && key ? sys.canSpendScene(key) : { ok: false, reason: 'noscene', need: 0, left: 0 };
    const rs = this._adChoiceRects(rect);
    const fs = o.fontSize || Math.max(14, Math.min(22, Math.floor(rect.h * 0.34)));

    // 新UI：免费领用绿色猫爪长条(btn_ad_free)，花币领用奶油长条(btn_ad_coin)
    const imgs = this._lastImages || this.images;
    const freeArt = imgs && imgs['ui/btn_ad_free'];
    const coinArt = imgs && imgs['ui/btn_ad_coin'];
    const drawPill = (img, r) => {
      if (typeof this._draw9Slice === 'function') {
        this._draw9Slice(ctx, img, r.x, r.y, r.w, r.h,
          Math.round(img.width * 0.3), Math.round(img.height * 0.42));
      } else {
        ctx.drawImage(img, r.x, r.y, r.w, r.h);
      }
    };

    // 左：看广告 免费领(底色永远亮，入口不被削弱)
    const useFreeArt = !!(freeArt && freeArt.width);
    const rawFree = o.freeLabel || '📺 看广告 免费领';
    const freeLabel = useFreeArt ? rawFree.replace('📺 ', '') : rawFree;
    const freeFs = this._fitChoiceFont(ctx, freeLabel, rs.free.w, fs);
    if (useFreeArt) {
      drawPill(freeArt, rs.free);
    } else {
      this._roundRect(ctx, rs.free.x, rs.free.y, rs.free.w, rs.free.h, 14);
      ctx.fillStyle = o.freeColor || '#3E7D3A';
      ctx.fill();
    }
    this._text(ctx, freeLabel,
      rs.free.x + rs.free.w / 2, rs.free.y + rs.free.h / 2, freeFs,
      useFreeArt ? '#3D5A34' : '#FFF6E0', 'center', 'middle', FONT_TABLE.button);

    // 右：用 N 枚铃铛币领(不够就暗下去)
    const useCoinArt = !!(coinArt && coinArt.width);
    if (useCoinArt) {
      drawPill(coinArt, rs.coin);
      if (!chk.ok) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = 'rgba(140,132,124,0.9)';
        this._roundRect(ctx, rs.coin.x, rs.coin.y, rs.coin.w, rs.coin.h, 14);
        ctx.fill();
        ctx.restore();
      }
    } else {
      this._roundRect(ctx, rs.coin.x, rs.coin.y, rs.coin.w, rs.coin.h, 14);
      ctx.fillStyle = chk.ok ? (o.coinColor || '#C98A18') : 'rgba(150,140,130,0.55)';
      ctx.fill();
    }
    const rawCoin = o.coinLabel || ('🪙' + price + ' 直接领');
    const coinLabel = useCoinArt ? rawCoin.replace('🪙', '') : rawCoin;
    const coinFs = this._fitChoiceFont(ctx, coinLabel, rs.coin.w, fs);
    this._text(ctx, coinLabel, rs.coin.x + rs.coin.w / 2, rs.coin.y + rs.coin.h / 2,
      coinFs, useCoinArt ? (chk.ok ? '#6A4A1E' : '#8A7E72') : (chk.ok ? '#FFFBF0' : '#F2EEE8'),
      'center', 'middle', FONT_TABLE.button);
    return { free: rs.free, coin: rs.coin, chk, price };
  },

  // 点到了吗？命中返回 { side:'free'|'coin', chk }
  _hitAdChoice(x, y, rect, scene) {
    const rs = this._adChoiceRects(rect);
    const sys = this._coinSys();
    const chk = sys && scene ? sys.canSpendScene(scene) : { ok: false, reason: 'noscene', need: 0 };
    if (x >= rs.free.x && x <= rs.free.x + rs.free.w && y >= rs.free.y && y <= rs.free.y + rs.free.h) {
      return { side: 'free', chk };
    }
    if (x >= rs.coin.x && x <= rs.coin.x + rs.coin.w && y >= rs.coin.y && y <= rs.coin.y + rs.coin.h) {
      return { side: 'coin', chk };
    }
    return null;
  },

  // 币不够时统一提示（只说差多少，不写换算）
  _adChoiceTip(chk, sceneName) {
    if (!chk || !chk.ok) {
      if (chk && chk.reason === 'limit') return '今天用铃铛币的次数已经用完，明天再来，或者看广告';
      if (chk && chk.need > 0) return '还差 ' + chk.need + ' 枚铃铛币，看一段广告或等明天签到';
      return '暂时用不了铃铛币，先看广告吧';
    }
    return '';
  },

  // 铃铛币余额角标(面板右上/标题旁统一用这个)
  _drawCoinBalance(ctx, x, y, size) {
    const sys = this._coinSys();
    if (!sys) return;
    this._text(ctx, '🪙 铃铛币 ×' + sys.getCoins(), x, y,
      size || 16, '#B8761E', 'center', 'middle');
  },
};

module.exports = { adCoinUiMixin: mixin, AD_COIN_NAME: AD_COIN_CONFIG.NAME };
