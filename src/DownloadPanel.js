// 分组资源加载面板：盖在当前场景上的非黑屏遮罩。
// 显示分组名、预计体积、进度、失败原因；失败可重试或返回主界面。
// 三组素材已并入 meowstar 分包，这里展示的是「本地分组加载」的进度，不再联网下载。
// 只负责绘制与命中测试，加载本身由 assets.js 的 loadLocalGroup 完成，game.js 负责编排。
const { COLORS, FONT_TABLE, REMOTE_CONFIG } = require('./config');

const vp = require('./viewport');
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

class DownloadPanel {
  constructor() {
    this.active = false;
    this.group = '';
    this.state = 'downloading'; // downloading | error | ready
    this.done = 0;
    this.total = 0;
    this.message = '';
    this.handlers = {};
    // 720×1280 设计坐标
    this.card = { x: 70, y: 404, w: 580, h: 462 };
    this.btnRetry = { x: 118, y: 742, w: 220, h: 72 };
    this.btnBack = { x: 382, y: 742, w: 220, h: 72 };
  }

  open(group, handlers) {
    const def = REMOTE_CONFIG.GROUPS[group] || {};
    this.active = true;
    this.group = group;
    this.label = def.label || group;
    this.sizeMB = def.sizeMB || 0;
    this.state = 'downloading';
    this.done = 0;
    this.total = 0;
    this.message = '';
    this.handlers = handlers || {};
  }

  setProgress(done, total) {
    if (this.state === 'error') return;
    this.done = done || 0;
    this.total = total || 0;
    this.state = 'downloading';
  }

  setError(message) {
    this.state = 'error';
    this.message = message || '网络连接失败';
  }

  setReady() {
    this.state = 'ready';
  }

  close() {
    this.active = false;
    this.handlers = {};
  }

  update() { /* 下载进度由 setProgress 推送，无定时逻辑 */ }

  _hit(r, x, y) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  handleTouch(x, y) {
    if (!this.active) return false;
    if (this.state === 'downloading' || this.state === 'ready') {
      if (this._hit(this.btnBack, x, y) && this.handlers.onCancel) this.handlers.onCancel();
      return true;
    }
    if (this.state === 'error') {
      if (this._hit(this.btnRetry, x, y) && this.handlers.onRetry) this.handlers.onRetry();
      else if (this._hit(this.btnBack, x, y) && this.handlers.onCancel) this.handlers.onCancel();
      return true;
    }
    return true;
  }

  draw(ctx) {
    if (!this.active) return;
    const c = this.card;
    // 遮罩：压暗但不全黑，让玩家仍能看到主界面，明确不是卡死
    ctx.fillStyle = 'rgba(20,14,8,0.62)';
    vp.fillFull(ctx);

    // 卡片
    roundRect(ctx, c.x, c.y, c.w, c.h, 28);
    ctx.fillStyle = 'rgba(255,248,232,0.98)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(110,190,150,0.95)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#3E5B3A';
    ctx.font = 'bold 30px ' + FONT_TABLE.title;
    ctx.fillText('正在准备' + this.label, 360, c.y + 62);

    ctx.font = '19px ' + FONT_TABLE.body;
    ctx.fillStyle = '#5C6B4F';
    const sub = this.state === 'error'
      ? '资源加载失败，暂时无法进入'
      : '首次进入加载本地资源（约 ' + this.sizeMB + 'MB），之后进入无需再等';
    ctx.fillText(sub, 360, c.y + 108);

    // 进度条
    const bx = 120, by = c.y + 168, bw = 480, bh = 22;
    roundRect(ctx, bx, by, bw, bh, 11);
    ctx.fillStyle = '#E4E9DA';
    ctx.fill();
    const ratio = this.total > 0 ? Math.min(1, this.done / this.total) : 0;
    if (this.state === 'error') {
      roundRect(ctx, bx, by, bw, bh, 11);
      ctx.fillStyle = '#E8B0A4';
      ctx.fill();
    } else if (ratio > 0) {
      roundRect(ctx, bx, by, Math.max(16, bw * ratio), bh, 11);
      ctx.fillStyle = '#7CC49A';
      ctx.fill();
    }

    ctx.font = '20px ' + FONT_TABLE.body;
    ctx.fillStyle = '#4B5B40';
    let status;
    if (this.state === 'error') status = '错误：' + this.message;
    else if (this.state === 'ready') status = '加载完成，正在进入…';
    else if (this.total > 0) status = '正在加载 ' + this.done + ' / ' + this.total;
    else status = '正在加载资源…';
    ctx.fillText(status, 360, by + 54);

    // 提示区
    ctx.font = '17px ' + FONT_TABLE.body;
    ctx.fillStyle = '#7A6A50';
    if (this.state === 'error') {
      ctx.fillText('不影响继续玩主庭院；喵星主场景资源不受影响。', 360, c.y + 274);
      ctx.fillText('请重试，或稍后再来。', 360, c.y + 302);
    } else {
      ctx.fillText('加载期间主界面资源已就绪，不会白屏或卡死。', 360, c.y + 274);
      ctx.fillText('完成后自动进入，下次进入无需再等。', 360, c.y + 302);
    }

    // 按钮
    const drawBtn = (r, text, primary) => {
      roundRect(ctx, r.x, r.y, r.w, r.h, 20);
      ctx.fillStyle = primary ? '#5F9E76' : 'rgba(120,104,80,0.22)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = primary ? 'rgba(255,255,255,0.5)' : 'rgba(90,74,50,0.35)';
      ctx.stroke();
      ctx.fillStyle = primary ? '#FFF8E8' : '#5A4A32';
      ctx.font = 'bold 22px ' + FONT_TABLE.body;
      ctx.fillText(text, r.x + r.w / 2, r.y + r.h / 2);
    };

    if (this.state === 'error') {
      drawBtn(this.btnRetry, '重试', true);
      drawBtn(this.btnBack, '返回主界面', false);
    } else {
      drawBtn(this.btnBack, '取消并返回', false);
    }
  }
}

module.exports = { DownloadPanel };
