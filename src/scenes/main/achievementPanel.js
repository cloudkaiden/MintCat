// achievementPanel.js —— 由 MainScene.js 拆分而来
// 成就面板
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾），保持 this 语义不变。
const { COLORS, LAYOUT_ACHIEVEMENT, FONT_TABLE } = require('../../config');
const { fmtScore } = require('../../format');
const { hitRect } = require('../../input');
const vp = require('../../viewport');
const mixin = {
  // ============ 成就面板 ============

  // 第 i 条成就整行矩形
  _achievementRowRect(i) {
    const L = LAYOUT_ACHIEVEMENT.list;
    return { x: L.x, y: L.y + i * (L.rowH + L.gap), w: L.rowW, h: L.rowH };
  },

  // 第 i 条成就右侧状态/领取按钮矩形
  _achievementBadgeRect(i) {
    const b = LAYOUT_ACHIEVEMENT.badge;
    const row = this._achievementRowRect(i);
    return { x: row.x + row.w - b.w - 12, y: row.y + (row.h - b.h) / 2, w: b.w, h: b.h };
  },

  _drawAchievementPanel(ctx, images) {
    const L = LAYOUT_ACHIEVEMENT;
    const ach = this.gm.achievementSys;
    const c = L.card;
    // 全屏遮罩 + 卡片
    ctx.fillStyle = COLORS.placeholderBg;
    vp.fillFull(ctx);
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 24);
    ctx.fillStyle = COLORS.placeholderCard;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = COLORS.btnBorder;
    ctx.stroke();
    // 标题 + 进度副标题(奖励改为在此手动领取)
    this._text(ctx, '🏆 成就', L.title.x, L.title.y, L.title.fontSize, '#5A3A1E', 'center', 'middle');
    const list = ach ? ach.getSorted() : [];
    const unlockedCount = list.filter((a) => a.unlocked).length;
    const claimCount = list.filter((a) => a.unlocked && !a.claimed).length;
    this._text(ctx, '已达成 ' + unlockedCount + '/' + list.length + ' · 待领取 ' + claimCount,
      L.subtitle.x, L.subtitle.y, L.subtitle.fontSize, '#8A6A4E', 'center', 'middle');
    // 一键领取（左上）：有待领取金色可点，否则灰显
    const ca = L.claimAll;
    this._roundRect(ctx, ca.x, ca.y, ca.w, ca.h, 12);
    ctx.fillStyle = claimCount > 0 ? '#E8A400' : 'rgba(180,165,145,0.5)';
    ctx.fill();
    this._text(ctx, '一键领取', ca.x + ca.w / 2, ca.y + ca.h / 2, ca.fontSize,
      claimCount > 0 ? '#FFF6E0' : '#F0E6D8', 'center', 'middle');
    // 关闭按钮
    const cb = L.closeBtn;
    this._text(ctx, '✕', cb.x + cb.w / 2, cb.y + cb.h / 2, cb.fontSize, '#8B6B4E', 'center', 'middle');
    // 「?」教程回看：与 ✕ 同字号、同尺寸，贴在左侧
    this._drawPanelHelp(ctx, cb, { plain: true, color: '#4E7D62' });

    list.forEach((a, i) => {
      const row = this._achievementRowRect(i);
      // 行底板(已达成=金边，未达成=灰边)
      this._roundRect(ctx, row.x, row.y, row.w, row.h, 14);
      ctx.fillStyle = a.unlocked ? 'rgba(255,248,224,0.95)' : 'rgba(236,232,222,0.9)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = a.unlocked ? '#FFB400' : 'rgba(150,140,130,0.55)';
      ctx.stroke();
      // 图标圆底 + emoji
      const ic = L.rowIcon;
      this._roundRect(ctx, row.x + ic.x, row.y + ic.y, ic.size, ic.size, 12);
      ctx.fillStyle = a.unlocked ? 'rgba(255,236,180,0.95)' : 'rgba(226,220,208,0.9)';
      ctx.fill();
      ctx.font = ic.fontSize + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = a.unlocked ? 1 : 0.55;
      ctx.fillText(a.icon, row.x + ic.x + ic.size / 2, row.y + ic.y + ic.size / 2 + 2);
      ctx.globalAlpha = 1;
      // 描述
      this._text(ctx, a.desc, row.x + L.rowDesc.x, row.y + L.rowDesc.y + 6, L.rowDesc.fontSize,
        a.unlocked ? '#5A3A1E' : '#7A6A5A', 'left', 'middle');
      // 进度 "current/target"
      this._text(ctx, a.current + '/' + a.target + ' · 奖励 ' + fmtScore(a.reward) + ' 猫草',
        row.x + L.rowProgress.x, row.y + L.rowProgress.y + 4, L.rowProgress.fontSize,
        a.unlocked ? '#3E7D3A' : '#8A6A4E', 'left', 'middle');
      // 右侧状态：已达成可领=金色「领取」；已领=灰绿「已领取」；未达成=灰「进行中」
      const b = L.badge;
      const br = this._achievementBadgeRect(i);
      const claimable = a.unlocked && !a.claimed;
      this._roundRect(ctx, br.x, br.y, br.w, br.h, 10);
      ctx.fillStyle = claimable ? '#E8A400' : (a.unlocked ? 'rgba(120,150,120,0.6)' : 'rgba(170,160,150,0.5)');
      ctx.fill();
      this._text(ctx, claimable ? '领取' : (a.unlocked ? '已领取' : '进行中'),
        br.x + br.w / 2, br.y + br.h / 2, b.fontSize, '#FFF6E0', 'center', 'middle');
    });
    this._text(ctx, '累计点击 / 解锁猫种类 / 下钻矿层 / 猫草里程碑', L.hint.x, L.hint.y, L.hint.fontSize, '#8A6A4E', 'center', 'middle');
  },

  // 成就面板点击：关闭按钮 / 行内「领取」奖励(拦截其他点击)
  _handleAchievementTouch(x, y) {
    const cb = LAYOUT_ACHIEVEMENT.closeBtn;
    // 「?」→ 回看成就教程(不关闭面板)
    if (this._panelHelpTouch(x, y, cb, 'panel:achievement')) return;
    if (hitRect(x, y, { x: cb.x, y: cb.y, w: cb.w, h: cb.h })) { this.achievementOpen = false; return; }
    const ach = this.gm.achievementSys;
    if (!ach) return;
    // 一键领取：把所有「已达成未领取」一次领完
    if (hitRect(x, y, LAYOUT_ACHIEVEMENT.claimAll)) {
      const r = ach.claimAll();
      this._showTip(r.count > 0
        ? '一键领取 ' + r.count + ' 项，获得 ' + fmtScore(r.total) + ' 猫草'
        : '暂无可领取的成就奖励');
      return;
    }
    const list = ach.getSorted();
    for (let i = 0; i < list.length; i++) {
      if (!hitRect(x, y, this._achievementBadgeRect(i))) continue;
      const a = list[i];
      if (!a.unlocked || a.claimed) return;
      const got = ach.claim(a.type);
      if (got > 0) this._showTip('领取 ' + fmtScore(got) + ' 猫草');
      return;
    }
  },
};

module.exports = mixin;
