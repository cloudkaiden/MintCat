// drawUtils.js —— 由 MainScene.js 拆分而来
// 通用绘制/文本工具（无业务依赖，各域共用）
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾），保持 this 语义不变。
const { FONT_TABLE } = require('../../assets');
const { fontPx } = require('../../config');
const { hitRect } = require('../../input');
const vp = require('../../viewport');
const mixin = {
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
  },

  // contain 模式绘制图片
  _drawAspect(ctx, img, x, y, w, h) {
    const iw = img.width, ih = img.height;
    if (!iw || !ih) { ctx.drawImage(img, x, y, w, h); return; }
    const sr = iw / ih, dr = w / h;
    let dw = w, dh = h, dx = x, dy = y;
    if (sr > dr) { dh = w / sr; dy = y + (h - dh) / 2; }
    else { dw = h * sr; dx = x + (w - dw) / 2; }
    ctx.drawImage(img, dx, dy, dw, dh);
  },

  // 九宫格拉伸绘制(圆角边框素材不变形)：bx/by=源图固定边框厚度(水平/垂直可不同)
  _draw9Slice(ctx, img, x, y, w, h, bx, by) {
    const iw = img.width, ih = img.height;
    if (!iw || !ih) return;
    if (by === undefined) by = bx;
    // 统一整数边距，保证各切片严格相接(避免亚像素缝隙透出底色)
    const btX = Math.max(2, Math.min(Math.round(bx * w / iw), Math.floor(w / 2)));
    const btY = Math.max(2, Math.min(Math.round(by * h / ih), Math.floor(h / 2)));
    // 四角
    ctx.drawImage(img, 0, 0, bx, by, x, y, btX, btY);
    ctx.drawImage(img, iw - bx, 0, bx, by, x + w - btX, y, btX, btY);
    ctx.drawImage(img, 0, ih - by, bx, by, x, y + h - btY, btX, btY);
    ctx.drawImage(img, iw - bx, ih - by, bx, by, x + w - btX, y + h - btY, btX, btY);
    // 上下边(横向拉伸)
    ctx.drawImage(img, bx, 0, iw - 2 * bx, by, x + btX, y, w - 2 * btX, btY);
    ctx.drawImage(img, bx, ih - by, iw - 2 * bx, by, x + btX, y + h - btY, w - 2 * btX, btY);
    // 左右边(纵向拉伸)
    ctx.drawImage(img, 0, by, bx, ih - 2 * by, x, y + btY, btX, h - 2 * btY);
    ctx.drawImage(img, iw - bx, by, bx, ih - 2 * by, x + w - btX, y + btY, btX, h - 2 * btY);
    // 中心(双向拉伸)
    ctx.drawImage(img, bx, by, iw - 2 * bx, ih - 2 * by, x + btX, y + btY, w - 2 * btX, h - 2 * btY);
  },

  // ============ 解锁/获奖庆祝(纯几何，不依赖素材) ============

  // 中心旋转光芒：模拟聚光灯，用于剧情卡/成就弹窗背后
  _drawCelebrateRays(ctx, cx, cy, radius, t, color) {
    const rays = 12;
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = color || 'rgba(255,214,120,1)';
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + t * 0.35;
      const w = 0.09;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a - w) * radius, cy + Math.sin(a - w) * radius);
      ctx.lineTo(cx + Math.cos(a + w) * radius, cy + Math.sin(a + w) * radius);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  },

  // 彩带飘落：按索引取固定伪随机相位，t 增长时缓慢下坠并轻微摆动
  _drawConfetti(ctx, t, alpha, n) {
    const N = n || 16;
    const cols = ['#FFC94D', '#9BFFD9', '#FF9FB2', '#FFF8DC'];
    ctx.save();
    ctx.globalAlpha = 0.85 * (alpha == null ? 1 : alpha);
    for (let i = 0; i < N; i++) {
      const seed = ((i * 9301 + 49297) % 233280) / 233280;
      const seed2 = ((i * 233 + 7919) % 997) / 997;
      const x = ((seed * 720 + t * (28 + seed2 * 46)) % 780) - 30;
      const y = ((seed2 * 1200 + t * (85 + seed * 70)) % 1340) - 30;
      const wob = Math.sin(t * 3 + seed * 6.28) * 14;
      const rot = t * (2.2 + seed * 3) + seed * 6.28;
      ctx.save();
      ctx.translate(x + wob, y);
      ctx.rotate(rot);
      ctx.fillStyle = cols[i % cols.length];
      ctx.fillRect(-6, -2.5, 12, 5);
      ctx.restore();
    }
    ctx.restore();
  },

  // 环形闪光点：围绕中心的一圈星点，明暗交替(用于卡片/图标周围)
  _drawSparkleRing(ctx, cx, cy, radius, t, color) {
    const N = 8;
    ctx.save();
    ctx.fillStyle = color || '#FFF3C4';
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + t * 0.6;
      const pulse = 0.35 + 0.65 * Math.abs(Math.sin(t * 3 + i * 1.7));
      const r = radius * (0.92 + 0.08 * Math.sin(t * 2 + i));
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      const s = 3 + pulse * 5;
      ctx.globalAlpha = 0.95 * pulse;
      ctx.beginPath();
      ctx.moveTo(x, y - s);
      ctx.quadraticCurveTo(x + s * 0.25, y - s * 0.25, x + s, y);
      ctx.quadraticCurveTo(x + s * 0.25, y + s * 0.25, x, y + s);
      ctx.quadraticCurveTo(x - s * 0.25, y + s * 0.25, x - s, y);
      ctx.quadraticCurveTo(x - s * 0.25, y - s * 0.25, x, y - s);
      ctx.fill();
    }
    ctx.restore();
  },

  // 卡片过光：一条斜向高光从左扫到右(0~1 进度)
  _drawCardShine(ctx, rect, progress, radius) {
    if (progress <= 0 || progress >= 1) return;
    ctx.save();
    this._roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius == null ? 24 : radius);
    ctx.clip();
    const bandW = rect.w * 0.34;
    const x = rect.x - bandW + (rect.w + bandW * 2) * progress;
    const grad = ctx.createLinearGradient(x, rect.y, x + bandW, rect.y + rect.h);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, 'rgba(255,244,206,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, rect.y, bandW, rect.h);
    ctx.restore();
  },

  _text(ctx, text, x, y, size, color, align, baseline, family) {
    // 字体档位由调用方传入（FONT_TABLE.title/button/body/number），未传则用 title。
    // 两款 MintRound 子集都已剔除 0-9，含数字时浏览器按 font-family 栈自动逐字回退 Noto 渲染数字，
    // 所以这里不需要再按是否含数字切换字体。
    const face = family || FONT_TABLE.title;
    ctx.fillStyle = color;
    ctx.font = fontPx(size) + 'px ' + face;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillText(text, x, y);
  },

  // ============ 面板「?」教程按钮 ============

  // 与关闭按钮同尺寸，默认紧贴其左侧(超出屏幕时可传 rect 单独指定)
  _panelHelpRect(cb, gap) {
    const g = gap == null ? 8 : gap;
    return { x: cb.x - cb.w - g, y: cb.y, w: cb.w, h: cb.h };
  },

  // 绘制「?」教程按钮：rect/圆角/字号与关闭按钮一致；plain=true 时只画字形(同纯文字 ✕)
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
    if (o.plain) {
      this._text(ctx, '?', r.x + r.w / 2, r.y + r.h / 2, fs, o.color || '#8B6B4E', 'center', 'middle');
    } else {
      this._roundRect(ctx, r.x, r.y, r.w, r.h, o.radius == null ? 12 : o.radius);
      ctx.fillStyle = o.fill || 'rgba(110,178,140,0.95)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = o.borderColor || 'rgba(62,118,88,0.95)';
      ctx.stroke();
      this._text(ctx, '?', r.x + r.w / 2, r.y + r.h / 2, fs, o.color || '#FFF6E0', 'center', 'middle');
    }
    return r;
  },

  // 点击「?」→ 立即回放该界面对应的教程(不消耗一次性 seen 标记)
  _panelHelpTouch(x, y, cb, guideId) {
    const r = this._panelHelpRect(cb);
    if (!hitRect(x, y, r)) return false;
    if (this.gm && this.gm.guideSys) this.gm.guideSys.show(guideId);
    return true;
  },

  // 背景图 cover 铺满整个可视区(长屏延伸/短屏裁切自适应)；img 缺失时仅绘制兜底色
  _drawCover(ctx, img, fallbackColor) {
    vp.drawCover(ctx, img, fallbackColor);
  },

  // ============ 探索面板（狸花哥哥外派找回物资）============

  // 秒 → "h小时mm分" / "m分ss秒"
  _fmtDur(sec) {
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h > 0 ? h + '小时' + String(m).padStart(2, '0') + '分' : m + '分' + String(s).padStart(2, '0') + '秒';
  },

  _fmtClock(sec) {
    if (sec >= 3600) { // 高级品种成熟要数小时，按"X小时Y分"显示，避免 720:00 这种读不出来的格式
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      return h + '小时' + (m > 0 ? m + '分' : '');
    }
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  },

  // 简易按宽度换行(中英混排都按字符累加)
  _wrapText(ctx, text, maxW, maxLines) {
    const lines = [];
    let cur = '';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const test = cur + ch;
      const w = ctx.measureText ? ctx.measureText(test).width : test.length * 14;
      if (w > maxW && cur) {
        lines.push(cur);
        cur = ch;
        if (lines.length >= maxLines) return lines;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines.slice(0, maxLines);
  },
};

module.exports = mixin;
