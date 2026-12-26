// settingsPanel.js —— 设置/关于面板（任务书 B1/B2/C2/C3）
// ------------------------------------------------------------
// 内容：版本 + 软著登记号占位 + 适龄提示 + 隐私说明 + 健康游戏忠告全文；
//       订阅提醒开关（默认关闭，模板 ID 就绪后自动生效）、分享入口、重看新手说明。
// 合规：游戏内不出现任何充值/提现入口；订阅必须用户主动点击。
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾）。
const { COLORS, COMPLIANCE, SUBSCRIBE_CONFIG, LAYOUT_SETTINGS, fontPx } = require('../../config');
const { FONT_TABLE } = require('../../assets');
const { wrapLines } = require('../../GuideSystem');
const { hitRect } = require('../../input');
const platform = require('../../platform');

const vp = require('../../viewport');
const mixin = {
  // 折行文本：返回绘制结束后的 y(便于顺序排版)
  _settingsWrap(ctx, text, x, y, size, lineGap, maxW, color) {
    ctx.font = fontPx(size) + 'px ' + FONT_TABLE.body;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let yy = y;
    wrapLines(ctx, text, maxW).forEach((ln) => {
      ctx.fillText(ln, x, yy);
      yy += lineGap;
    });
    return yy;
  },

  _drawSettingsBtn(ctx, images) {
    const b = LAYOUT_SETTINGS.openBtn;
    const img = images && images['ui/icon_gear'];
    if (img && img.width) {
      // 新UI：齿轮图标本身即猫耳圆钮，直接整颗铺满，不再套深紫方底
      ctx.drawImage(img, b.x, b.y, b.w, b.h);
      return;
    }
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 16);
    ctx.fillStyle = 'rgba(58,36,110,0.86)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,214,120,0.55)';
    ctx.stroke();
    ctx.font = b.fontSize + 'px ' + FONT_TABLE.body;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚙', b.x + b.w / 2, b.y + b.h / 2 + 2);
  },

  _drawSettingsPanel(ctx) {
    const L = LAYOUT_SETTINGS;
    const c = L.card;
    const bd = L.body;

    // 遮罩 + 卡片
    ctx.fillStyle = COLORS.placeholderBg;
    vp.fillFull(ctx);
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 24);
    ctx.fillStyle = COLORS.placeholderCard;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = COLORS.btnBorder;
    ctx.stroke();

    // 标题 + 关闭
    this._text(ctx, '⚙️ 设置与关于', L.title.x, L.title.y, L.title.fontSize, '#5A3A1E', 'center', 'middle');
    const cb = L.closeBtn;
    const xb = L.iconClose;
    const imgs = this._lastImages || {};
    // 新UI：长条按钮统一走 btn_long / btn_long_secondary 九宫格，缺图回退纯色圆角
    const pill = (key, r) => {
      const img = imgs[key];
      if (img && img.width) {
        this._draw9Slice(ctx, img, r.x, r.y, r.w, r.h,
          Math.round(img.width * 0.3), Math.round(img.height * 0.42));
        return true;
      }
      return false;
    };
    const closeArt = imgs['ui/icon_close'];
    if (closeArt && closeArt.width) {
      this._drawAspect(ctx, closeArt, xb.x, xb.y, xb.w, xb.h);
    } else {
      this._roundRect(ctx, xb.x, xb.y, xb.w, xb.h, 12);
      ctx.fillStyle = 'rgba(181,82,63,0.95)';
      ctx.fill();
      this._text(ctx, '✕', xb.x + xb.w / 2, xb.y + xb.h / 2, xb.fontSize, '#FFF6E0', 'center', 'middle');
    }
    // 「?」教程回看：与 ✕ 同尺寸，贴在左侧
    this._drawPanelHelp(ctx, xb, { radius: 12, fontSize: xb.fontSize });

    // ---- 游戏信息（B1）----
    let y = bd.y;
    y = this._settingsWrap(ctx, '游戏名称：' + COMPLIANCE.GAME_NAME + '　版本：' + COMPLIANCE.GAME_VERSION,
      bd.x, y, 17, 26, bd.maxW, '#4A3A2A');
    y = this._settingsWrap(ctx, '软件著作权登记号：' + COMPLIANCE.SOFT_COPYRIGHT_NO,
      bd.x, y, 17, 26, bd.maxW, '#4A3A2A');
    y = this._settingsWrap(ctx, '隐私说明：' + COMPLIANCE.PRIVACY_TIP,
      bd.x, y + 4, 14, 22, bd.maxW, '#8A6A4E');
    // 防沉迷内容已迁移到启动界面，这里只留一行指引
    this._settingsWrap(ctx, '适龄提示与「健康游戏忠告」：见启动界面',
      bd.x, y + 6, 14, 22, bd.maxW, '#3E7D3A');

    // ---- 订阅提醒开关（C2：用户主动开启，随时可关）----
    const sub = L.subBtn;
    const ss = this.gm.subscribeSys;
    const subOn = !!(ss && ss.isEnabled());
    const subReady = !!SUBSCRIBE_CONFIG.ENABLED;
    if (pill('ui/btn_long_secondary', sub)) {
      this._text(ctx, subReady ? ('🔔 订阅提醒：' + (subOn ? '已开启' : '未开启')) : '🔔 订阅提醒（即将开放）',
        sub.x + 18, sub.y + sub.h / 2, sub.fontSize, subReady ? '#4A3A2A' : '#9A8E80', 'left', 'middle');
      // 新UI：鱼形开关(switch_on/off) 贴在按钮右侧表示当前订阅状态
      const sw = imgs[subOn ? 'ui/switch_on' : 'ui/switch_off'];
      if (sw && sw.width) {
        const swW = Math.round(sub.h * 1.35), swH = sub.h - 14;
        ctx.save();
        if (!subReady) ctx.globalAlpha = 0.45;
        ctx.drawImage(sw, sub.x + sub.w - swW - 8, sub.y + 7, swW, swH);
        ctx.restore();
      }
    } else {
      this._roundRect(ctx, sub.x, sub.y, sub.w, sub.h, 14);
      ctx.fillStyle = subReady ? (subOn ? 'rgba(62,125,58,0.95)' : 'rgba(217,122,23,0.95)') : 'rgba(150,140,130,0.65)';
      ctx.fill();
      this._text(ctx, subReady ? ('🔔 订阅提醒：' + (subOn ? '已开启' : '未开启')) : '🔔 订阅提醒（即将开放）',
        sub.x + sub.w / 2, sub.y + sub.h / 2, sub.fontSize, '#FFF6E0', 'center', 'middle');
    }

    // ---- 分享入口（C3：不自动分享、不诱导第三方）----
    const sb = L.shareBtn;
    if (pill('ui/btn_long_secondary', sb)) {
      this._text(ctx, '📤 分享给好友', sb.x + sb.w / 2, sb.y + sb.h / 2, sb.fontSize, '#4A3A2A', 'center', 'middle');
    } else {
      this._roundRect(ctx, sb.x, sb.y, sb.w, sb.h, 14);
      ctx.fillStyle = 'rgba(110,190,150,0.95)';
      ctx.fill();
      this._text(ctx, '📤 分享给好友', sb.x + sb.w / 2, sb.y + sb.h / 2, sb.fontSize, '#FFFDF6', 'center', 'middle');
    }

    // ---- 重看新手说明 ----
    const gb = L.guideBtn;
    if (pill('ui/btn_long_secondary', gb)) {
      this._text(ctx, '📖 重看新手说明', gb.x + gb.w / 2, gb.y + gb.h / 2, gb.fontSize, '#4A3A2A', 'center', 'middle');
    } else {
      this._roundRect(ctx, gb.x, gb.y, gb.w, gb.h, 14);
      ctx.fillStyle = 'rgba(90,70,150,0.9)';
      ctx.fill();
      this._text(ctx, '📖 重看新手说明', gb.x + gb.w / 2, gb.y + gb.h / 2, gb.fontSize, '#FFF6E0', 'center', 'middle');
    }

    // ---- 测试模式开关（本机持久化；开启后主界面才出现 重置/调试GOD/转生测试 入口）----
    const db = L.devBtn;
    const devOn = this._devModeOn();
    if (pill(devOn ? 'ui/btn_long' : 'ui/btn_long_secondary', db)) {
      this._text(ctx, devOn ? '🧪 测试模式：已开启（点按关闭）' : '🧪 测试模式：关闭（点按开启）',
        db.x + db.w / 2, db.y + db.h / 2, db.fontSize, devOn ? '#2E5A2C' : '#4A3A2A', 'center', 'middle');
    } else {
      this._roundRect(ctx, db.x, db.y, db.w, db.h, 14);
      ctx.fillStyle = devOn ? 'rgba(62,125,58,0.95)' : 'rgba(70,62,102,0.9)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = devOn ? 'rgba(150,230,150,0.8)' : 'rgba(150,140,190,0.55)';
      this._roundRect(ctx, db.x, db.y, db.w, db.h, 14);
      ctx.stroke();
      this._text(ctx, devOn ? '🧪 测试模式：已开启（点按关闭）' : '🧪 测试模式：关闭（点按开启）',
        db.x + db.w / 2, db.y + db.h / 2, db.fontSize, devOn ? '#DFF5D8' : '#C9BEE8', 'center', 'middle');
    }

    // ---- 返回 ----
    if (pill('ui/btn_long', cb)) {
      this._text(ctx, '返回游戏', cb.x + cb.w / 2, cb.y + cb.h / 2, cb.fontSize, '#4A3A2A', 'center', 'middle', FONT_TABLE.button);
    } else {
      this._roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 14);
      ctx.fillStyle = 'rgba(166,112,56,0.92)';
      ctx.fill();
      this._text(ctx, '返回游戏', cb.x + cb.w / 2, cb.y + cb.h / 2, cb.fontSize, '#FFF6E0', 'center', 'middle', FONT_TABLE.button);
    }

    // 底部说明（合规口径：无充值入口）
    this._text(ctx, '游戏内无充值入口 · 仅通过观看广告获得少量加速',
      L.title.x, L.hint.y, L.hint.fontSize, '#8A6A4E', 'center', 'middle');

    // ---- 字体许可署名 ----
    // 随包分发第三方字体需保留版权与许可声明；按 maxW 折行，保持与上方说明同字号。
    const fc = L.fontCredit;
    let fy = this._settingsWrap(ctx, '字体：思源柔黑 Resource Han Rounded 子集版',
      fc.x, fc.y, fc.fontSize, fc.lineGap, fc.maxW, '#8A6A4E');
    fy = this._settingsWrap(ctx, '字体：猫啃网糖圆体 MaoKen TangYuan 子集版',
      fc.x, fy, fc.fontSize, fc.lineGap, fc.maxW, '#8A6A4E');
    this._settingsWrap(ctx, '两款均为 SIL OFL 1.1，许可全文见随包 OFL.txt',
      fc.x, fy, fc.fontSize, fc.lineGap, fc.maxW, '#8A6A4E');
  },

  _handleSettingsTouch(x, y) {
    const L = LAYOUT_SETTINGS;
    const xb = L.iconClose;
    // 「?」→ 回看设置说明(不关闭面板)
    if (this._panelHelpTouch(x, y, xb, 'settings')) return;
    // 关闭：✕ 或 返回游戏
    if (hitRect(x, y, xb) || hitRect(x, y, L.closeBtn)) {
      this.settingsOpen = false;
      return;
    }
    // 订阅开关（未开放时仅提示，不拉起任何平台授权框）
    if (hitRect(x, y, L.subBtn)) {
      const ss = this.gm.subscribeSys;
      if (!SUBSCRIBE_CONFIG.ENABLED || !ss) {
        this._showTip('订阅提醒即将开放');
        return;
      }
      const next = !ss.isEnabled();
      ss.setEnabled(next, (res) => {
        if (res && res.ok) this._showTip(next ? '订阅已开启，成熟/归来时会提醒你' : '已关闭订阅提醒');
        else this._showTip(next ? '未完成订阅授权' : '已关闭订阅提醒');
      });
      return;
    }
    // 分享
    if (hitRect(x, y, L.shareBtn)) {
      if (platform.has('shareAppMessage')) {
        platform.shareAppMessage({ title: '我在戳戳薄荷猫养了一庭院猫咪，来一起戳一戳！' });
        this._showTip('已唤起分享');
      } else {
        this._showTip('当前环境不支持分享');
      }
      return;
    }
    // 重看新手说明：清空已看标记并立即展示总览
    if (hitRect(x, y, L.guideBtn)) {
      const gs = this.gm.guideSys;
      if (gs) {
        gs.seen = { __init: true };
        gs.queue.length = 0;
        gs.page = 0;
        gs.save();
        gs.trigger('start');
      }
      this.settingsOpen = false;
      return;
    }
    // 测试模式开关：翻转并持久化到本机（主界面调试/转生/重置入口即时显隐）
    if (hitRect(x, y, L.devBtn)) {
      this._toggleDevMode();
      return;
    }
  },
};

module.exports = mixin;
