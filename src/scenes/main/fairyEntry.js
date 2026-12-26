// 仙界入口 (fairyEntry.js)
// ------------------------------------------------------------
// 1) 元婴喵(type=7)解锁那一刻的一次性邀请对话：
//      身份 → 好感 → 有缘 → 带你回喵仙界 → 出关后主界面出现仙门
//    对话结束不改变闭关流程：闭关按钮与原有转生确认弹窗完全照旧。
// 2) 主界面「仙界」入口按钮：首次闭关转生后出现，点击进入独立 FairyScene。
//    按钮采用仙界新皮肤(宣纸 + 淡墨边 + 朱砂印 + 淡金云纹)，与主世界木牌按钮区分。
// 3) 魔法猫咪(type=8)解锁那一刻的一次性邀请对话：告诉玩家「来喵星乐园找他的秘密地下室」。
//    魔法学院不再设主界面入口；魔法转生由乐园「秘密地下室」的传送门完成
//    (见 src/scenes/outer/parkPanel.js)。
// ============================================================
const { LAYOUT_REBIRTH_INTRO, FAIRY_CONFIG, FAIRY_COLORS: FC,
  MAGIC_CONFIG, MAGIC_COLORS: MC, LAYOUT_ENTRIES, fontPx } = require('../../config');
const { hitRect } = require('../../input');
const { FONT_TABLE } = require('../../assets');

const vp = require('../../viewport');
const INVITE_KEY = 'fairy:invite';
const MAGIC_INVITE_KEY = MAGIC_CONFIG.INVITE_FLAG || 'magic:invite';

module.exports = {

  // 元婴喵首次解锁：从 catPurchased 事件分派过来(只认 0 → >0)
  _onFairyCatUnlock(type, prev, count) {
    if (type !== FAIRY_CONFIG.UNLOCK_TYPE) return;
    if (prev > 0 || count <= 0) return;
    this._fairyInvitePending = true; // 只在"解锁那一刻"触发，老存档进场景不补弹
    this._maybeOpenFairyInvite();
  },

  // 打开一次性邀请对话：已经看过 / 还没解锁 / 有其他弹层占用时都不弹
  _maybeOpenFairyInvite() {
    if (this.fairyInvite) return;
    if (!this.gm.getCatCount(FAIRY_CONFIG.UNLOCK_TYPE)) return;
    if (this.gm.storySeen && this.gm.storySeen[INVITE_KEY]) {
      this._fairyInvitePending = false;
      return;
    }
    // 不和新手教程、解锁剧情、闭关演出抢视线；等它们结束后的下一帧再补
    if (!this.gm.tutorialDone || this.tutorial.active || this.story || this.celebrate) return;
    if (this.rebirthAnim || this.rebirthResult || this.rebirthIntro || this.rebirthAsk
      || this.rebirthOpen || this.settingsOpen || this.magicInvite || this.testOpen) return;
    this.fairyInvite = { t: 0, step: 0, lineT: 0 };
    this._fairyInvitePending = false;
    // 打开即记为已看：即使玩家立刻杀进程，也不会反复弹
    this.gm.markStorySeen(INVITE_KEY);
    if (this.gm.analytics) this.gm.analytics.track('fairy_invite_show', {});
  },

  _closeFairyInvite() {
    this.fairyInvite = null;
    this._showTip('闭店入口已解锁，先随元婴喵歇业一次吧');
  },

  _handleFairyInviteTouch(x, y) {
    const L = LAYOUT_REBIRTH_INTRO;
    const i = this.fairyInvite;
    if (!i) return;
    if (hitRect(x, y, L.skipBtn)) { this._closeFairyInvite(); return; }
    if (hitRect(x, y, L.btn)) { this._closeFairyInvite(); return; }
    if (hitRect(x, y, L.card)) {
      if (i.lineT < (FAIRY_CONFIG.INTRO_MIN_SHOW || 0)) return;
      const lines = FAIRY_CONFIG.DIALOGUE_INVITE || [];
      i.step++;
      i.lineT = 0;
      if (i.step >= lines.length) this._closeFairyInvite();
    }
  },

  // 邀请对话绘制：沿用元婴喵引路的位置，换成仙界宣纸皮肤
  _drawFairyInvite(ctx, images) {
    const L = LAYOUT_REBIRTH_INTRO;
    const lines = FAIRY_CONFIG.DIALOGUE_INVITE || [];
    const i = this.fairyInvite;
    if (!i) return;
    const idx = Math.min(i.step, Math.max(0, lines.length - 1));
    const text = lines[idx] || '';
    // 夜色压暗(偏青墨，预示仙界)
    ctx.fillStyle = 'rgba(16,26,22,0.92)';
    vp.fillFull(ctx);
    // 元婴喵立绘：缺图时 emoji 兜底
    const p = L.portrait;
    const img = images && images['cats/yuanying'];
    if (img) {
      const bob = 4 * Math.sin(i.t * 2.4);
      this._drawAspect(ctx, img, p.x, p.y + bob, p.w, p.h);
    } else {
      ctx.beginPath();
      ctx.arc(p.x + p.w / 2, p.y + p.h / 2, p.w * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(150,190,168,0.28)';
      ctx.fill();
      ctx.font = Math.floor(p.w * 0.6) + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🧘', p.x + p.w / 2, p.y + p.h / 2);
    }
    // 名字牌：点明"仙界来客"
    this._text(ctx, '元婴喵 · 喵仙界来客', L.nameTag.x, L.nameTag.y,
      L.nameTag.fontSize, '#FFEFC8', 'center', 'middle');
    // 宣纸对话栏
    const c = L.card;
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 20);
    ctx.fillStyle = FC.paperSolid;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#8A7A5E';
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = FC.goldSoft;
    this._roundRect(ctx, c.x + 7, c.y + 7, c.w - 14, c.h - 14, 15);
    ctx.stroke();
    // 左上朱砂小印「仙」
    ctx.fillStyle = FC.cinnabar;
    this._roundRect(ctx, c.x + 20, c.y + 18, 30, 30, 5);
    ctx.fill();
    this._text(ctx, '仙', c.x + 35, c.y + 34, 18, '#FFF7EE', 'center', 'middle');
    // 台词
    const T = L.text;
    ctx.font = fontPx(T.fontSize) + 'px ' + FONT_TABLE.body;
    const wrap = this._wrapText(ctx, text, T.w, T.maxLines);
    const gap = T.lineGap;
    const startY = T.y - (wrap.length - 1) * gap / 2;
    wrap.forEach((ln, k) => {
      this._text(ctx, ln, T.x, startY + k * gap, T.fontSize, FC.ink, 'center', 'middle', FONT_TABLE.body);
    });
    // 进度 + 继续提示
    this._text(ctx, '第 ' + (idx + 1) + ' / ' + lines.length + ' 句',
      L.step.x, L.step.y, L.step.fontSize, FC.inkSoft, 'center', 'middle');
    if (i.lineT >= (FAIRY_CONFIG.INTRO_MIN_SHOW || 0)) {
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(i.t * 5);
      this._text(ctx, '点击对话栏继续 ▸', L.hint.x, L.hint.y, L.hint.fontSize,
        FC.jade, 'center', 'middle');
      ctx.globalAlpha = 1;
    }
    // 跳过(右上)
    const sk = L.skipBtn;
    this._roundRect(ctx, sk.x, sk.y, sk.w, sk.h, sk.h * 0.34);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,239,200,0.7)';
    ctx.stroke();
    this._text(ctx, '跳过 ▶▶', sk.x + sk.w / 2, sk.y + sk.h / 2, sk.fontSize,
      '#FFEFC8', 'center', 'middle');
    // 确认按钮：墨绿底 + 淡金边
    const b = L.btn;
    const last = idx >= lines.length - 1;
    ctx.globalAlpha = last ? 0.85 + 0.15 * Math.sin(i.t * 4) : 0.94;
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 18);
    ctx.fillStyle = '#3E4F44';
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    ctx.strokeStyle = FC.gold;
    ctx.stroke();
    this._text(ctx, FAIRY_CONFIG.INVITE_BTN_TEXT, b.x + b.w / 2, b.y + b.h / 2,
      b.fontSize, '#FFF6E0', 'center', 'middle');
    this._text(ctx, FAIRY_CONFIG.INVITE_HINT, L.btnHint.x, L.btnHint.y,
      L.btnHint.fontSize, 'rgba(255,239,200,0.78)', 'center', 'middle');
  },

  // ============ 魔法猫咪「魔法世界邀请」对话 ============

  // 魔法猫咪(type=8)首次解锁：从 catPurchased 事件分派过来(只认 0 → >0)
  _onMagicCatUnlock(type, prev, count) {
    if (type !== MAGIC_CONFIG.UNLOCK_TYPE) return;
    if (prev > 0 || count <= 0) return;
    this._magicInvitePending = true; // 只在"解锁那一刻"触发，老存档进场景不补弹
    this._maybeOpenMagicInvite();
  },

  // 打开一次性邀请对话：已经看过 / 还没解锁 / 有其他弹层占用时都不弹
  _maybeOpenMagicInvite() {
    if (this.magicInvite) return;
    if (!this.gm.getCatCount(MAGIC_CONFIG.UNLOCK_TYPE)) return;
    if (this.gm.storySeen && this.gm.storySeen[MAGIC_INVITE_KEY]) {
      this._magicInvitePending = false;
      return;
    }
    // 两段引路一次只弹一段：仙界邀请优先结束后，魔法邀请在下一帧补上
    if (this.fairyInvite) return;
    // 不和新手教程、解锁剧情、闭关演出、调试面板抢视线
    if (!this.gm.tutorialDone || this.tutorial.active || this.story || this.celebrate) return;
    if (this.rebirthAnim || this.rebirthResult || this.rebirthIntro || this.rebirthAsk
      || this.rebirthOpen || this.settingsOpen || this.testOpen) return;
    this.magicInvite = { t: 0, step: 0, lineT: 0 };
    this._magicInvitePending = false;
    // 打开即记为已看：即使玩家立刻杀进程，也不会反复弹
    this.gm.markStorySeen(MAGIC_INVITE_KEY);
    if (this.gm.analytics) this.gm.analytics.track('magic_invite_show', {});
  },

  _closeMagicInvite() {
    this.magicInvite = null;
    this._showTip('喵星乐园已解锁 · 找「秘密地下室」推门去魔法学院');
  },

  _handleMagicInviteTouch(x, y) {
    const L = LAYOUT_REBIRTH_INTRO;
    const i = this.magicInvite;
    if (!i) return;
    if (hitRect(x, y, L.skipBtn)) { this._closeMagicInvite(); return; }
    if (hitRect(x, y, L.btn)) { this._closeMagicInvite(); return; }
    if (hitRect(x, y, L.card)) {
      if (i.lineT < (MAGIC_CONFIG.INVITE_MIN_SHOW || 0)) return;
      const lines = MAGIC_CONFIG.DIALOGUE_INVITE || [];
      i.step++;
      i.lineT = 0;
      if (i.step >= lines.length) this._closeMagicInvite();
    }
  },

  // 邀请对话绘制：沿用元婴喵引路的位置，换成魔法学院夜紫皮肤
  _drawMagicInvite(ctx, images) {
    const L = LAYOUT_REBIRTH_INTRO;
    const lines = MAGIC_CONFIG.DIALOGUE_INVITE || [];
    const i = this.magicInvite;
    if (!i) return;
    const idx = Math.min(i.step, Math.max(0, lines.length - 1));
    const text = lines[idx] || '';
    // 夜色压暗(偏紫黑，预示魔法学院)
    ctx.fillStyle = 'rgba(12,6,22,0.94)';
    vp.fillFull(ctx);
    // 魔法猫咪立绘：缺图时 emoji 兜底
    const p = L.portrait;
    const img = images && images['cats/magic_cat'];
    if (img) {
      const bob = 4 * Math.sin(i.t * 2.4);
      this._drawAspect(ctx, img, p.x, p.y + bob, p.w, p.h);
    } else {
      ctx.beginPath();
      ctx.arc(p.x + p.w / 2, p.y + p.h / 2, p.w * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = MC.glow;
      ctx.fill();
      ctx.font = Math.floor(p.w * 0.6) + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🎩', p.x + p.w / 2, p.y + p.h / 2);
    }
    // 名字牌：点明"魔法世界来客"
    this._text(ctx, '魔法猫咪 · 魔法世界来客', L.nameTag.x, L.nameTag.y,
      L.nameTag.fontSize, MC.ink, 'center', 'middle');
    // 夜紫对话栏
    const c = L.card;
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 20);
    ctx.fillStyle = MC.panelSolid;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = MC.arcane;
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = MC.goldSoft;
    this._roundRect(ctx, c.x + 7, c.y + 7, c.w - 14, c.h - 14, 15);
    ctx.stroke();
    // 左上朱砂小印「魔」
    ctx.fillStyle = MC.cinnabar;
    this._roundRect(ctx, c.x + 20, c.y + 18, 30, 30, 5);
    ctx.fill();
    this._text(ctx, '魔', c.x + 35, c.y + 34, 18, '#FFF7EE', 'center', 'middle');
    // 台词
    const T = L.text;
    ctx.font = fontPx(T.fontSize) + 'px ' + FONT_TABLE.body;
    const wrap = this._wrapText(ctx, text, T.w, T.maxLines);
    const gap = T.lineGap;
    const startY = T.y - (wrap.length - 1) * gap / 2;
    wrap.forEach((ln, k) => {
      this._text(ctx, ln, T.x, startY + k * gap, T.fontSize, MC.ink, 'center', 'middle', FONT_TABLE.body);
    });
    // 进度 + 继续提示
    this._text(ctx, '第 ' + (idx + 1) + ' / ' + lines.length + ' 句',
      L.step.x, L.step.y, L.step.fontSize, MC.inkSoft, 'center', 'middle');
    if (i.lineT >= (MAGIC_CONFIG.INVITE_MIN_SHOW || 0)) {
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(i.t * 5);
      this._text(ctx, '点击对话栏继续 ▸', L.hint.x, L.hint.y, L.hint.fontSize,
        MC.arcane, 'center', 'middle');
      ctx.globalAlpha = 1;
    }
    // 跳过(右上)
    const sk = L.skipBtn;
    this._roundRect(ctx, sk.x, sk.y, sk.w, sk.h, sk.h * 0.34);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(190,160,240,0.7)';
    ctx.stroke();
    this._text(ctx, '跳过 ▶▶', sk.x + sk.w / 2, sk.y + sk.h / 2, sk.fontSize,
      MC.ink, 'center', 'middle');
    // 确认按钮：幽紫底 + 淡金边
    const b = L.btn;
    const last = idx >= lines.length - 1;
    ctx.globalAlpha = last ? 0.85 + 0.15 * Math.sin(i.t * 4) : 0.94;
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 18);
    ctx.fillStyle = MC.btn;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    ctx.strokeStyle = MC.gold;
    ctx.stroke();
    this._text(ctx, MAGIC_CONFIG.INVITE_BTN_TEXT, b.x + b.w / 2, b.y + b.h / 2,
      b.fontSize, MC.btnText, 'center', 'middle');
    this._text(ctx, MAGIC_CONFIG.INVITE_HINT, L.btnHint.x, L.btnHint.y,
      L.btnHint.fontSize, 'rgba(190,160,240,0.78)', 'center', 'middle');
  },

  // ============ 主界面「仙界」入口 ============

  // 入口是否出现：首次闭关转生后(worldUnlocked 已含 minRebirths 门槛与 ready 状态)
  // 阵营互斥：本周目已选魔法学院时不再显示仙界入口
  _fairyEntryUnlocked() {
    const rb = this.gm.rebirthSys;
    if (!rb) return false;
    if (rb.currentWorld && rb.currentWorld() === 'magic') return false;
    return !!(rb.worldUnlocked && rb.worldUnlocked('fairy'));
  },

  // 仙界入口按钮：新皮肤 —— 宣纸底 + 淡墨边 + 朱砂「仙」印 + 淡金云纹
  _drawFairyEntryBtn(ctx) {
    const r = LAYOUT_ENTRIES.fairy;
    const pulse = 0.72 + 0.28 * Math.sin(Date.now() / 460);
    ctx.save();
    ctx.shadowColor = 'rgba(70,80,66,0.28)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = FC.paperSolid;
    this._roundRect(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = FC.border;
    this._roundRect(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.stroke();
    // 呼吸金边：提示"新世界已开"
    ctx.globalAlpha = pulse;
    ctx.lineWidth = 2;
    ctx.strokeStyle = FC.gold;
    this._roundRect(ctx, r.x + 3, r.y + 3, r.w - 6, r.h - 6, 8);
    ctx.stroke();
    ctx.globalAlpha = 1;
    // 新UI：仙门入口图标(ui/entry_fairy)；缺图回退朱砂「仙」印
    const im = this._lastImages && this._lastImages['ui/entry_fairy'];
    if (im && im.width) {
      const s = Math.min(r.w - 14, r.h - 34);
      ctx.drawImage(im, r.x + (r.w - s) / 2, r.y + 8, s, s);
    } else {
      ctx.fillStyle = FC.cinnabar;
      this._roundRect(ctx, r.x + r.w / 2 - 16, r.y + 12, 32, 32, 5);
      ctx.fill();
      this._text(ctx, '仙', r.x + r.w / 2, r.y + 29, 20, '#FFF7EE', 'center', 'middle');
    }
    // 标签
    this._text(ctx, '仙界', r.x + r.w / 2, r.y + r.h - 16, r.fontSize, FC.ink,
      'center', 'middle');
    // 右上角淡金云点
    ctx.fillStyle = FC.goldSoft;
    [0, 6, 12].forEach((dx, i) => {
      ctx.beginPath();
      ctx.arc(r.x + r.w - 14 - dx, r.y + 10 + (i % 2 ? 4 : 0), 1.6, 0, Math.PI * 2);
      ctx.fill();
    });
  },

};
