// ============================================================
// 新手引导系统 (GuideSystem.js)
// ------------------------------------------------------------
// 目标：每个系统「第一次开放 / 第一次打开」时，用气泡 + 框体给出
//       可操作的详细说明，帮助玩家立刻知道该点什么。
// 与剧情卡(Story)分工：剧情卡负责解锁仪式感；本系统负责"怎么玩"。
// 规则：
//   - 每个引导 id 只触发一次，触发即写入存档(douyin_bzm_guides)，永不重复；
//   - 一条引导可含多页，点任意处翻页，最后一页关闭；
//   - 显示期间拦截场景输入，避免玩家边读边误点。
// 文案与布局：config.js 的 GUIDES / LAYOUT_GUIDE（改文案不用动本文件）
// ============================================================
const { GUIDES, LAYOUT_GUIDE, COLORS, DESIGN_W, DESIGN_H, fontPx } = require('./config');
const { storage } = require('./platform');
const { FONT_TABLE } = require('./assets');

const vp = require('./viewport');
const SAVE_KEY = 'douyin_bzm_guides';

class GuideSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.seen = {};   // { [guideId]: true }
    this.queue = [];  // 待展示的引导 id（先进先出）
    this.page = 0;    // 当前引导的页码(0 起)
    this.load();
    this._migrate();
    // 便于其他模块拿到当前弹层是否可见
    GuideSystem._instance = this;
  }

  static get Instance() { return GuideSystem._instance || null; }
  static reset() { GuideSystem._instance = null; }

  // === 存档 ===
  load() {
    try {
      const raw = storage.getItem(SAVE_KEY);
      const obj = raw ? JSON.parse(raw) : null;
      this.seen = obj && typeof obj === 'object' ? obj : {};
    } catch (e) {
      this.seen = {};
    }
  }

  save() {
    try { storage.setItem(SAVE_KEY, JSON.stringify(this.seen)); } catch (e) { /* 存储不可用时忽略 */ }
  }

  // 老玩家迁移：已完成教程的存档不再重复"接下来怎么玩"总览
  _migrate() {
    if (this.seen.__init) return;
    this.seen.__init = true;
    if (this.gm && this.gm.tutorialDone) this.seen.start = true;
    this.save();
  }

  fullReset() {
    this.seen = {};
    this.queue = [];
    this.page = 0;
    this._migrate();
  }

  // === 查询/触发 ===
  hasSeen(id) { return !!this.seen[id]; }

  // 触发一条引导：没看过则入队并永久标记；返回是否本次新触发
  trigger(id) {
    const def = GUIDES[id];
    if (!def || this.seen[id]) return false;
    this.seen[id] = true;
    this.save();
    this.queue.push(id);
    this.page = 0;
    return true;
  }

  // 回看一条引导：绕过 seen 一次性检查，立即展示(不影响"已看过"标记)
  // 用于每个界面右上角的「?」按钮，保证错过首次提示的玩家随时能重读教程。
  show(id) {
    const def = GUIDES[id];
    if (!def) return false;
    // 已在队列中(同一界面连点)：提到队首并回到第一页，避免重复排队
    const i = this.queue.indexOf(id);
    if (i >= 0) this.queue.splice(i, 1);
    this.queue.unshift(id);
    this.page = 0;
    return true;
  }

  // 当前展示的引导定义(无则 null)
  current() {
    const id = this.queue[0];
    if (!id) return null;
    const def = GUIDES[id];
    if (!def) { this.queue.shift(); return null; }
    return { id, def, page: Math.min(this.page, def.pages.length - 1) };
  }

  // 翻页/关闭：返回 'page' | 'done' | 'none'
  advance() {
    const cur = this.current();
    if (!cur) return 'none';
    if (this.page + 1 < cur.def.pages.length) {
      this.page += 1;
      return 'page';
    }
    this.queue.shift();
    this.page = 0;
    return 'done';
  }

  // 清空待展示队列(切场景时用；已看标记不受影响)
  clearQueue() { this.queue.length = 0; this.page = 0; }
}

// ============================================================
// 绘制：气泡框体（奶油底 + 薄荷描边 + 深色遮罩），双场景共用
// ============================================================
function cornerTo(ctx, x1, y1, x2, y2, rr) {
  if (typeof ctx.arcTo === 'function') ctx.arcTo(x1, y1, x2, y2, rr);
  else if (typeof ctx.quadraticCurveTo === 'function') ctx.quadraticCurveTo(x1, y1, x2, y2);
  else ctx.lineTo(x2, y2);
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  cornerTo(ctx, x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  cornerTo(ctx, x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  cornerTo(ctx, x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  cornerTo(ctx, x, y, x + rr, y, rr);
  ctx.closePath();
}

// 按字符宽度对中文文本折行（Canvas measureText 不可用时退化为按字数切）
function wrapLines(ctx, text, maxW) {
  const out = [];
  let line = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const test = line + ch;
    const w = ctx.measureText ? ctx.measureText(test).width : test.length * 20;
    if (w > maxW && line) {
      out.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) out.push(line);
  return out;
}

// 绘制当前引导；gs 为 GuideSystem 实例，fontFamily 为项目字体栈
function drawGuide(ctx, gs, fontFamily) {
  const cur = gs && gs.current();
  if (!cur) return;
  const def = cur.def;
  const pg = def.pages[cur.page] || def.pages[0];
  const L = LAYOUT_GUIDE;

  // 背景压暗(全部拦截层之上的模态层)
  ctx.fillStyle = COLORS.tutorialDim;
  vp.fillFull(ctx);

  // 卡片阴影
  ctx.fillStyle = 'rgba(20,12,4,0.28)';
  roundRectPath(ctx, L.card.x + 6, L.card.y + 10, L.card.w, L.card.h, 26);
  ctx.fill();

  // 卡片主体
  ctx.fillStyle = COLORS.tutorialBoxBg;
  roundRectPath(ctx, L.card.x, L.card.y, L.card.w, L.card.h, 26);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = COLORS.tutorialBoxBorder;
  ctx.stroke();

  // 顶部小气泡尖角(指向屏幕上方，提示"这是新开放的位置")
  const tipX = DESIGN_W / 2;
  ctx.beginPath();
  ctx.moveTo(tipX - 18, L.card.y);
  ctx.lineTo(tipX, L.card.y - 22);
  ctx.lineTo(tipX + 18, L.card.y);
  ctx.closePath();
  ctx.fillStyle = COLORS.tutorialBoxBg;
  ctx.fill();
  ctx.strokeStyle = COLORS.tutorialBoxBorder;
  ctx.stroke();

  // 标题
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.tutorialText;
  ctx.font = fontPx(L.title.fontSize) + 'px ' + fontFamily;
  ctx.fillText(def.title, DESIGN_W / 2, L.title.y);

  // 页码
  if (def.pages.length > 1) {
    ctx.fillStyle = COLORS.tutorialHint;
    ctx.font = fontPx(L.pager.fontSize) + 'px ' + FONT_TABLE.body;
    ctx.fillText((cur.page + 1) + ' / ' + def.pages.length, DESIGN_W / 2, L.pager.y);
  }

  // 正文：系统无衬线体(阅读用小字不用琥珀体，笔画细一点更清楚)
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = COLORS.tutorialText;
  ctx.font = fontPx(L.body.fontSize) + 'px ' + FONT_TABLE.body;
  let y = L.body.y;
  (pg.lines || []).forEach((raw) => {
    wrapLines(ctx, '· ' + raw, L.body.maxW).forEach((ln) => {
      ctx.fillText(ln, L.card.x + 34, y);
      y += L.body.lineGap;
    });
  });

  // 按钮
  const b = L.btn;
  const last = cur.page + 1 >= def.pages.length;
  ctx.fillStyle = 'rgba(110,190,150,0.95)';
  roundRectPath(ctx, b.x, b.y, b.w, b.h, b.h / 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(70,140,105,0.95)';
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFDF6';
  ctx.font = fontPx(b.fontSize) + 'px ' + FONT_TABLE.body;
  ctx.fillText(last ? '知道了' : '下一步', b.x + b.w / 2, b.y + b.h / 2);

  // 底部提示
  ctx.fillStyle = COLORS.tutorialHint;
  ctx.font = fontPx(L.hint.fontSize) + 'px ' + FONT_TABLE.body;
  ctx.fillText(L.hint.text, DESIGN_W / 2, L.hint.y);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

module.exports = { GuideSystem, drawGuide, wrapLines, SAVE_KEY };
