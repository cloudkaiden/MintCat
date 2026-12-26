// 启动界面（防沉迷起始页）
// ------------------------------------------------------------
// 职责：资源加载进度条 → 加载完成后出现「进入游戏」按钮 → 交给 MainScene。
// 合规：适龄提示与健康游戏忠告常驻本页（原设置面板内的防沉迷内容已迁移到这里）。
// 本页不承载任何游戏操作，也不读写存档。
const { COMPLIANCE, LAYOUT_START, fontPx } = require('../config');
const { FONT_TABLE } = require('../assets');
const { hitRect } = require('../input');
const { wrapLines } = require('../GuideSystem');

const vp = require('../viewport');
class StartScene {
  constructor(onStart) {
    this.onStart = onStart;
    this.t = 0;
    this.progress = 0;     // 0~1
    this.ready = false;    // 资源是否已全部加载
    this._entered = false; // 防止重复触发
  }

  enter() {}

  exit() {}

  update(dt) { this.t += dt; }

  setProgress(p) {
    const v = Number(p);
    if (!isFinite(v)) return;
    this.progress = Math.max(0, Math.min(1, v));
  }

  setReady() {
    this.progress = 1;
    this.ready = true;
  }

  handleTouch(x, y) {
    if (!this.ready || this._entered) return;
    if (!hitRect(x, y, LAYOUT_START.enterBtn)) return;
    this._entered = true;
    if (this.onStart) this.onStart();
  }

  _text(ctx, text, x, y, size, color, align, baseline) {
    ctx.fillStyle = color;
    ctx.font = fontPx(size) + 'px ' + FONT_TABLE.title;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = baseline || 'middle';
    ctx.fillText(text, x, y);
  }

  _roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  _drawBg(ctx, images) {
    const bg = images && images['scenes/courtyard'];
    vp.drawCover(ctx, bg, '#13251C');
    ctx.fillStyle = 'rgba(10,22,16,0.62)';
    vp.fillFull(ctx);
  }

  _drawMascot(ctx, images) {
    const img = images && images['cats/maincat'];
    if (!img || !img.width) return;
    const { x, y, size } = LAYOUT_START.mascot;
    const s = Math.min(size / img.width, size / img.height);
    const dw = img.width * s, dh = img.height * s;
    ctx.drawImage(img, x - dw / 2, y - dh / 2, dw, dh);
  }

  _drawProgress(ctx) {
    const L = LAYOUT_START;
    const b = L.bar;
    const p = Math.max(0, Math.min(1, this.progress));
    this._roundRect(ctx, b.x, b.y, b.w, b.h, b.radius);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();
    if (p > 0) {
      this._roundRect(ctx, b.x, b.y, Math.max(b.h, b.w * p), b.h, b.radius);
      ctx.fillStyle = this.ready ? '#8FE3B0' : '#F4D98B';
      ctx.fill();
    }
    const label = this.ready ? '资源加载完成' : ('资源加载中… ' + Math.round(p * 100) + '%');
    this._text(ctx, label, L.progressText.x, L.progressText.y, L.progressText.fontSize,
      this.ready ? '#CFF6DE' : 'rgba(255,250,235,0.9)');
  }

  _drawEnterBtn(ctx) {
    const b = LAYOUT_START.enterBtn;
    if (!this.ready) {
      // 加载中：按钮位保留占位，不响应点击
      this._roundRect(ctx, b.x, b.y, b.w, b.h, 24);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fill();
      this._text(ctx, '加载中…', b.x + b.w / 2, b.y + b.h / 2, 24, 'rgba(255,250,235,0.55)');
      return;
    }
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 3);
    ctx.save();
    ctx.shadowColor = 'rgba(120,230,170,' + (0.35 + 0.3 * pulse).toFixed(3) + ')';
    ctx.shadowBlur = 18 + 10 * pulse;
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 24);
    ctx.fillStyle = '#3E9B6B';
    ctx.fill();
    ctx.restore();
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 24);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(210,255,228,0.9)';
    ctx.stroke();
    this._text(ctx, '进入游戏', b.x + b.w / 2, b.y + b.h / 2, b.fontSize, '#FFFDF4');
  }

  _drawCompliance(ctx) {
    const L = LAYOUT_START;
    const c = L.compliance;
    this._roundRect(ctx, c.x, c.y, c.w, c.h, c.radius);
    ctx.fillStyle = 'rgba(255,250,240,0.94)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(110,178,140,0.85)';
    ctx.stroke();

    this._text(ctx, '适龄提示 · 健康游戏忠告', L.complianceTitle.x, L.complianceTitle.y,
      L.complianceTitle.fontSize, '#3E7D3A');

    // 适龄提示（超宽时自动折行）
    ctx.font = fontPx(L.ageLine.fontSize) + 'px ' + FONT_TABLE.title;
    ctx.fillStyle = '#B5523F';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const ageText = COMPLIANCE.AGE_RATING + '　' + COMPLIANCE.AGE_TIP;
    wrapLines(ctx, ageText, 536).forEach((ln, i) => {
      ctx.fillText(ln, L.ageLine.x, L.ageLine.y + i * 20);
    });

    COMPLIANCE.HEALTH_TIPS.forEach((t, i) => {
      this._text(ctx, '· ' + t, L.healthLine.x, L.healthLine.y + i * L.healthLine.lineGap,
        L.healthLine.fontSize, '#4A3A2A', 'left', 'middle');
    });

    this._text(ctx, '未成年人请在监护人陪同下合理安排游戏时间 · 游戏内无充值入口',
      L.complianceFoot.x, L.complianceFoot.y, L.complianceFoot.fontSize, '#8A6A4E');
  }

  draw(ctx, images) {
    const L = LAYOUT_START;
    this._drawBg(ctx, images);
    this._drawMascot(ctx, images);

    // 标题（带轻微投影，避免纯色背景下发虚）
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;
    this._text(ctx, '戳戳薄荷猫', L.title.x, L.title.y, L.title.fontSize, '#FFFDF4');
    ctx.restore();
    this._text(ctx, '戳一戳，养一整庭院的猫咪', L.subtitle.x, L.subtitle.y, L.subtitle.fontSize,
      'rgba(255,250,235,0.92)');

    this._drawProgress(ctx);
    this._drawEnterBtn(ctx);
    this._drawCompliance(ctx);
  }
}

module.exports = { StartScene };
