// ============================================================
// RewardFx.js —— 通用奖励演出层（纯 Canvas，无素材依赖）
// ------------------------------------------------------------
// 目标：让"获得奖励 / 解锁新东西"有明确的视觉正反馈。提供四类演出：
//   burst  粒子爆裂（星屑/圆点/彩带/尘雾）
//   ring   光圈扩散（由小到大、渐隐）
//   float  弹跳飘字（先弹一下再上飘淡出，带描边保证可读）
//   banner 横幅（缩放弹出 + 副标题，用于"连锁 ×3""第N层解锁"）
// 用法：每个场景持有一个实例，update(dt) 后 draw(ctx, FONT_TABLE.title)。
// 小游戏 Canvas 不支持滤镜/阴影，所以全部用纯几何绘制，性能可控。
// ============================================================

const { FONT_TABLE } = require('./config');

const TAU = Math.PI * 2;

function easeOutCubic(p) { return 1 - Math.pow(1 - p, 3); }

// 带过冲的缓出：0→1 时先冲过 1 再回到 1（用于"弹一下"）
function easeOutBack(p) {
  const c = 1.70158;
  const q = p - 1;
  return 1 + (c + 1) * q * q * q + c * q * q;
}

class RewardFx {
  constructor() {
    this.parts = [];    // 粒子
    this.rings = [];    // 光圈
    this.floats = [];   // 飘字
    this.banners = [];  // 横幅
  }

  get active() {
    return this.parts.length + this.rings.length + this.floats.length + this.banners.length > 0;
  }

  clear() {
    this.parts.length = 0;
    this.rings.length = 0;
    this.floats.length = 0;
    this.banners.length = 0;
  }

  // ---------- 新增演出 ----------

  // 粒子爆裂：从 (x,y) 向四周炸开
  // opt = { count, colors, color, speed, size, life, gravity, shape, lift, spread, drag }
  // shape: 'star'(四角星) | 'dot'(圆点) | 'confetti'(旋转纸片) | 'dust'(尘雾) | 'spark'(短划线)
  burst(x, y, opt) {
    const o = opt || {};
    const n = o.count == null ? 10 : o.count;
    if (n <= 0) return;
    const colors = o.colors || [o.color || '#FFD66E'];
    const speed = o.speed == null ? 160 : o.speed;
    const life = o.life == null ? 0.55 : o.life;
    const size = o.size == null ? 5 : o.size;
    const gravity = o.gravity == null ? 240 : o.gravity;
    const shape = o.shape || 'dot';
    const lift = o.lift || 0;
    const spread = o.spread == null ? TAU : o.spread; // 爆散角度范围(弧度)
    const start = o.dir == null ? 0 : o.dir;
    for (let i = 0; i < n; i++) {
      const ang = start + (spread / n) * i + (Math.random() - 0.5) * (spread / n);
      const sp = speed * (0.5 + Math.random() * 0.8);
      this.parts.push({
        x, y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - lift,
        life, max: life,
        size: size * (0.6 + Math.random() * 0.8),
        color: colors[(Math.random() * colors.length) | 0],
        shape, gravity,
        rot: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 12,
      });
    }
  }

  // 光圈扩散：从 r0 扩到 r1，亮度随进度衰减
  // opt = { color, r0, r1, life, width, fill }
  ring(x, y, opt) {
    const o = opt || {};
    const life = o.life == null ? 0.5 : o.life;
    this.rings.push({
      x, y,
      r0: o.r0 == null ? 8 : o.r0,
      r1: o.r1 == null ? 90 : o.r1,
      life, max: life,
      width: o.width == null ? 4 : o.width,
      color: o.color || 'rgba(255,231,163,0.95)',
      fill: !!o.fill,
    });
  }

  // 弹跳飘字：弹出(过冲) → 上飘 → 淡出
  // opt = { color, size, life, rise, stroke, strokeColor, iconKey, iconSize }
  // iconKey: images 清单键(如 'mine/gem_amber')，draw 时若拿到 images 会画在文字左侧
  float(text, x, y, opt) {
    const o = opt || {};
    const life = o.life == null ? 0.9 : o.life;
    const size = o.size == null ? 32 : o.size;
    this.floats.push({
      text, x, y, size,
      color: o.color || '#FFE7A3',
      stroke: o.stroke || 'rgba(52,28,8,0.88)',
      life, max: life,
      rise: o.rise == null ? 58 : o.rise,
      iconKey: o.iconKey || null,
      iconSize: o.iconSize == null ? Math.round(size * 0.95) : o.iconSize,
    });
  }

  // 横幅：缩放弹出 + 停留 + 淡出；sub 为副标题(可选)
  // opt = { color, size, life, sub, subColor, y }
  banner(text, opt) {
    const o = opt || {};
    const life = o.life == null ? 1.2 : o.life;
    this.banners.push({
      text,
      x: o.x == null ? 360 : o.x,
      y: o.y == null ? 300 : o.y,
      size: o.size == null ? 30 : o.size,
      color: o.color || '#FFE7A3',
      sub: o.sub || '',
      subColor: o.subColor || 'rgba(255,248,234,0.9)',
      life, max: life,
    });
  }

  // ---------- 更新 ----------

  update(dt) {
    if (!(dt > 0)) return;
    const damp = Math.max(0, 1 - 1.8 * dt);
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      p.vx *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.life -= dt;
      if (f.life <= 0) this.floats.splice(i, 1);
    }
    for (let i = this.banners.length - 1; i >= 0; i--) {
      const b = this.banners[i];
      b.life -= dt;
      if (b.life <= 0) this.banners.splice(i, 1);
    }
  }

  // ---------- 绘制 ----------

  draw(ctx, fontFamily, images) {
    if (!this.active) return;
    const ff = fontFamily || FONT_TABLE.title;
    // 光圈(最底)
    this.rings.forEach((r) => {
      const p = 1 - r.life / r.max;
      const e = easeOutCubic(p);
      const rad = r.r0 + (r.r1 - r.r0) * e;
      const a = Math.max(0, 1 - p) * 0.9;
      ctx.save();
      ctx.globalAlpha = a;
      if (r.fill) {
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, TAU);
        ctx.fillStyle = r.color;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, TAU);
        ctx.lineWidth = Math.max(1, r.width * (1 - p * 0.55));
        ctx.strokeStyle = r.color;
        ctx.stroke();
      }
      ctx.restore();
    });

    // 粒子
    this.parts.forEach((p) => {
      const a = Math.max(0, Math.min(1, p.life / p.max));
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.shape === 'star') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        const s = p.size;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.quadraticCurveTo(s * 0.22, -s * 0.22, s, 0);
        ctx.quadraticCurveTo(s * 0.22, s * 0.22, 0, s);
        ctx.quadraticCurveTo(-s * 0.22, s * 0.22, -s, 0);
        ctx.quadraticCurveTo(-s * 0.22, -s * 0.22, 0, -s);
        ctx.fill();
      } else if (p.shape === 'confetti') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size * 0.5, -p.size * 0.24, p.size, p.size * 0.48);
      } else if (p.shape === 'spark') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, p.size * 0.35);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      } else if (p.shape === 'dust') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.25 - a * 0.35), 0, TAU);
        ctx.globalAlpha = a * 0.55;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.6, 0, TAU);
        ctx.globalAlpha = a * 0.9;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    });

    // 飘字
    this.floats.forEach((f) => {
      const elapsed = f.max - f.life;
      const born = Math.min(1, elapsed / 0.16);
      const sc = born < 1 ? (0.55 + 0.45 * easeOutBack(born)) : 1;
      const p = f.life / f.max;
      const y = f.y - (1 - p) * f.rise;
      ctx.save();
      ctx.globalAlpha = Math.min(1, p * 2.4);
      ctx.font = f.size + 'px ' + ff;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.translate(f.x, y);
      ctx.scale(sc, sc);
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(3, f.size * 0.2);
      ctx.strokeStyle = f.stroke;
      // 图标：放在文字左侧，和文字作为一个整体居中(没有 images/图片未加载时退回纯文字)
      let tx = 0;
      const icon = f.iconKey && images ? images[f.iconKey] : null;
      if (icon) {
        const tw = ctx.measureText ? ctx.measureText(f.text).width : f.text.length * f.size * 0.6;
        const iw = f.iconSize;
        const gap = Math.max(4, Math.round(f.size * 0.16));
        const total = iw + gap + tw;
        tx = -total / 2 + iw + gap;
        ctx.drawImage(icon, -total / 2, -iw / 2, iw, iw);
      }
      ctx.strokeText(f.text, tx, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, tx, 0);
      ctx.restore();
    });

    // 横幅(最上层)
    this.banners.forEach((b) => {
      const elapsed = b.max - b.life;
      const born = Math.min(1, elapsed / 0.22);
      const sc = born < 1 ? (0.6 + 0.4 * easeOutBack(born)) : 1;
      const fadeIn = Math.min(1, b.life / 0.25);
      ctx.save();
      ctx.globalAlpha = fadeIn;
      ctx.translate(b.x, b.y);
      ctx.scale(sc, sc);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = b.size + 'px ' + ff;
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(4, b.size * 0.26);
      ctx.strokeStyle = 'rgba(40,22,10,0.9)';
      ctx.strokeText(b.text, 0, 0);
      ctx.fillStyle = b.color;
      ctx.fillText(b.text, 0, 0);
      if (b.sub) {
        ctx.font = Math.max(15, Math.round(b.size * 0.55)) + 'px ' + ff;
        ctx.lineWidth = Math.max(3, b.size * 0.18);
        ctx.strokeStyle = 'rgba(40,22,10,0.85)';
        ctx.strokeText(b.sub, 0, b.size * 1.05);
        ctx.fillStyle = b.subColor;
        ctx.fillText(b.sub, 0, b.size * 1.05);
      }
      ctx.restore();
    });
  }
}

module.exports = { RewardFx };
