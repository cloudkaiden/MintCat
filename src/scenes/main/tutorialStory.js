// tutorialStory.js —— 由 MainScene.js 拆分而来
// 新手教程 / 解锁剧情
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾），保持 this 语义不变。
const { COLORS, CATS, LAYOUT, TUTORIAL_STEPS, UNLOCK_CHAIN, LAYOUT_STORY, FONT_TABLE } = require('../../config');
const vp = require('../../viewport');
const mixin = {
  // ============ 解锁链剧情卡 ============

  // 某条解锁链项是否已达成解锁条件
  _storyUnlocked(entry) { return this.gm.godMode || this.gm.getCatCount(entry.type) > 0; },

  // 当前是否有独占视线的模态弹层(闭关演出/天赋窗口/转生确认/邀请对话/调试面板/阵营弹窗)
  // 这些弹层打开期间不弹解锁剧情卡，排队等它们结束后再补弹
  _storyBlocked() {
    return !!(this.celebrate
      || this.rebirthAnim || this.rebirthResult || this.rebirthBlocks
      || this.rebirthIntro || this.rebirthOpen || this.rebirthAsk
      || this.magicInvite || this.fairyInvite || this.testOpen
      || this.factionTutorial || this.factionContract);
  },

  // 弹出剧情卡(并发放解锁附赠资源，如花园初始草种)；已看过则跳过
  // 庆祝期间不弹(避免遮挡)，存入 _pendingStory 待庆祝结束后补弹
  _triggerStory(entry) {
    if (!entry) return;
    const key = 'chain:' + entry.key;
    if (this.gm.storySeen && this.gm.storySeen[key]) return;
    if (this.celebrate) { this._pendingStory = entry; return; }
    // 模态弹层期间不抢视线：排队，等 update 里 _flushStoryQueue 补弹
    // (转生后强制天赋窗口打开时批量补猫会触发解锁剧情，直接弹会被天赋窗口压住又点不掉)
    if (this._storyBlocked()) {
      if (!this._storyQueue) this._storyQueue = [];
      if (this._storyQueue.indexOf(entry) < 0) this._storyQueue.push(entry);
      return;
    }
    this.story = { entry, t: 0 };
    const grant = entry.grant;
    if (grant && grant.seeds && this.gardenSys) this.gardenSys.addSeed(grant.seeds);
    // 解锁演出：图标位置炸开金屑 + 光圈 + 横幅(卡片自身的弹出/扫光在 _drawStory)
    const cx = 360;
    const cy = LAYOUT_STORY.icon.y;
    this.fx.burst(cx, cy, {
      count: 28, colors: ['#FFE7A3', '#FFC94D', '#FFF8DC', '#9BFFD9'],
      speed: 280, size: 7, life: 0.9, gravity: 240, shape: 'star',
    });
    this.fx.burst(cx, cy, {
      count: 14, colors: ['#FFC94D', '#FF9FB2', '#9BFFD9'], speed: 200,
      size: 6, life: 1.1, gravity: 160, shape: 'confetti',
    });
    this.fx.ring(cx, cy, { color: '#FFE7A3', r0: 20, r1: 230, life: 0.7, width: 6 });
  },

  // 关闭剧情卡并标记已看过(切场景中断则不标记，下次进入补弹)
  _closeStory() {
    const s = this.story;
    this.story = null;
    if (s && s.entry) this.gm.markStorySeen('chain:' + s.entry.key);
  },

  // 延迟补弹：模态弹层(天赋窗口等)关闭后，把排队的解锁剧情卡依次弹出
  _flushStoryQueue() {
    if (!this._storyQueue || !this._storyQueue.length) return;
    if (this._storyBlocked()) return;
    const e = this._storyQueue.shift();
    this._triggerStory(e);
  },

  // 补弹：找第一条"已解锁且未看过"的解锁链剧情卡(覆盖切场景中断)
  _maybeShowPendingStory() {
    if (this.story || this.celebrate) return;
    for (let i = 0; i < UNLOCK_CHAIN.length; i++) {
      const e = UNLOCK_CHAIN[i];
      const key = 'chain:' + e.key;
      if (this.gm.storySeen && this.gm.storySeen[key]) continue;
      if (this._storyUnlocked(e)) { this._triggerStory(e); return; }
    }
  },

  // 道具栏(标签)是否解锁
  _tabUnlocked(tabDef) {
    if (tabDef.id === 'enchant') {
      // 仙魔互斥：只要有任一界开放即可，不能只看某一只猫
      const es = this.gm.enchantSys;
      return this.gm.godMode || !!(es && es.anyUnlocked());
    }
    return this.gm.godMode || this.gm.getCatCount(tabDef.unlockType) > 0;
  },

  // 标签一次性气泡：同一标签只弹一次(seen 后仅置灰，不再提示)
  _showTabTip(tabDef) {
    if (!tabDef || !tabDef.tip) return;
    const key = 'bag:' + tabDef.id;
    if (this.gm.storySeen && this.gm.storySeen[key]) return;
    this.bagTip = { text: tabDef.tip, t: 0 };
    this.gm.markStorySeen(key);
  },

  // 教程推进：对话阶段点击对话框且 elapsed>=minDuration 时进入下一步；
  // 对话结束后进入 tap 阶段(箭头高亮指向主猫，点击10次攒够10猫草)
  // tap 点满后进入 buy 阶段(箭头高亮指向猫爪购买按钮，玩家花10猫草购买后教程完成)
  _advanceTutorial() {
    this.tutorial.step++;
    // 首分钟漏斗 D2：教程每推进一步都记一次(后台看玩家卡在第几步)
    if (this.gm.analytics) this.gm.analytics.track('tutorial_step', { step: this.tutorial.step });
    if (this.tutorial.step >= TUTORIAL_STEPS.length) {
      this.tutorial.phase = 'tap';
      this.tutorial.tapCount = 0;
    } else {
      this.tutorial.elapsed = 0; // 新一步重新计时
    }
  },

  // 教程完成：玩家在购买阶段用攒下的10猫草买到第一个猫爪后调用，标记 tutorialDone
  _completeTutorial() {
    this.gm.tutorialDone = true;
    // 教程期间不判定成就：这里补判一次，把已累计的点击/猫咪直接记为已达成(奖励仍需去成就页领)
    if (this.gm.achievementSys) this.gm.achievementSys.updateOnLoad(this.gm.getAllCounts());
    this.gm.save();
    this.tutorial.active = false;
    // 首分钟漏斗 D2：教程完成(与 session_start 的 tutorialDone 对齐)
    if (this.gm.analytics) this.gm.analytics.track('tutorial_done', {});
    // 教程结束：弹一次总览，告诉玩家接下来可以做什么
    if (this.gm.guideSys) this.gm.guideSys.trigger('start');
  },

  // 解锁链剧情卡：标题 + 图标 + 剧情 + 要点 + 「继续」按钮
  // 演出：光芒旋转 → 卡片弹性放大 → 扫光 + 彩带 + 图标闪光环（让"解锁新东西"有获得感）
  _drawStory(ctx, images) {
    const S = LAYOUT_STORY;
    const e = this.story.entry;
    const t = this.story.t || 0;
    const appear = Math.min(1, t / 0.4);
    const back = 1.70158;
    const q = appear - 1;
    const sc = appear < 1 ? 0.74 + 0.26 * (1 + (back + 1) * q * q * q + back * q * q) : 1;
    // 全屏压暗
    ctx.fillStyle = 'rgba(20,12,4,0.55)';
    vp.fillFull(ctx);
    const c = S.card;
    const cx = c.x + c.w / 2;
    // 卡片背后的旋转光芒(从图标位置向外发散)
    this._drawCelebrateRays(ctx, cx, S.icon.y, Math.max(c.w, c.h) * 0.9, t, 'rgba(255,214,120,1)');
    // 彩带飘落
    this._drawConfetti(ctx, t, appear, 18);
    // 卡片整体弹性放大进场
    const cy = c.y + c.h / 2;
    ctx.save();
    ctx.globalAlpha = appear;
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);
    ctx.translate(-cx, -cy);
    // 卡片(panel_round 素材缺失时回退圆角矩形)
    if (images && images['ui/panel_round']) {
      ctx.drawImage(images['ui/panel_round'], c.x, c.y, c.w, c.h);
    } else {
      this._roundRect(ctx, c.x, c.y, c.w, c.h, 28);
      ctx.fillStyle = COLORS.placeholderCard;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = COLORS.tutorialBoxBorder;
      ctx.stroke();
    }
    // 卡片过光(前 0.9 秒扫过一遍)
    this._drawCardShine(ctx, c, Math.min(1, t / 0.9), 28);
    // 标题
    this._text(ctx, e.title, cx, S.title.y, S.title.fontSize, '#7A4A18', 'center', 'middle');
    // 图标(大号 emoji)：弹跳 + 外圈闪光
    const iconPop = Math.min(1, t / 0.55);
    const iq = iconPop - 1;
    const isc = iconPop < 1 ? 0.5 + 0.5 * (1 + (back + 1) * iq * iq * iq + back * iq * iq) : 1;
    this._drawSparkleRing(ctx, cx, S.icon.y, 58 + Math.sin(t * 3) * 4, t, '#FFE7A3');
    ctx.save();
    ctx.translate(cx, S.icon.y + Math.sin(t * 4) * 3);
    ctx.scale(isc, isc);
    ctx.font = S.icon.fontSize + 'px ' + FONT_TABLE.body;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(e.icon, 0, 0);
    ctx.restore();
    // 剧情文案
    this._text(ctx, e.story, cx, S.story.y, S.story.fontSize, '#5A3A1C', 'center', 'middle');
    // 要点(逐行)
    (e.points || []).forEach((p, i) => {
      this._text(ctx, '· ' + p, cx, S.points.y + i * S.points.lineGap, S.points.fontSize, '#3E7D3A', 'center', 'middle');
    });
    // 「继续」按钮(呼吸高亮)
    const b = S.btn;
    const pulse = 0.85 + 0.15 * Math.sin(t * 4);
    ctx.globalAlpha = appear * pulse;
    this._roundRect(ctx, b.x, b.y, b.w, b.h, b.h * 0.32);
    ctx.fillStyle = 'rgba(110,190,150,0.95)';
    ctx.fill();
    ctx.globalAlpha = appear;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(74,120,90,0.85)';
    ctx.stroke();
    this._text(ctx, b.text, b.x + b.w / 2, b.y + b.h / 2, b.fontSize, '#FFF7E8', 'center', 'middle');
    ctx.restore();
  },

  // 教程绘制：对话阶段=对话框+箭头+脉冲；tap阶段=大箭头指向主猫+进度计数
  // 教程期间主猫在此末尾绘制(穿透压暗层)+低频缩放脉冲+外围光晕环，引导新手点击
  _drawTutorial(ctx, images) {
    const t = LAYOUT.tutorial;
    const mc = LAYOUT.mainCat;
    const mcImg = images['cats/maincat'];

    // ===== tap 阶段：大箭头高亮指向主猫，显示点击进度 =====
    if (this.tutorial.phase === 'tap') {
      ctx.fillStyle = COLORS.tutorialDim;
      vp.fillFull(ctx);
      const pulse = Math.sin(this.tutorial.elapsed * 2 * Math.PI / t.pulsePeriod);
      if (mcImg) {
        const s = 1 + t.pulseScale * pulse;
        ctx.save();
        ctx.translate(mc.x + mc.w / 2, mc.y + mc.h / 2);
        ctx.scale(s, s);
        ctx.drawImage(mcImg, -mc.w / 2, -mc.h / 2, mc.w, mc.h);
        ctx.restore();
      }
      ctx.strokeStyle = COLORS.tutorialPulse;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(mc.x + mc.w / 2, mc.y + mc.h / 2, mc.w / 2 + 10 + (pulse + 1) * 5, 0, 2 * Math.PI);
      ctx.stroke();
      // 大箭头从上方指向主猫
      const ax = mc.x + mc.w / 2;
      const ay = mc.y - 30;
      ctx.fillStyle = COLORS.tutorialArrow;
      ctx.beginPath();
      ctx.moveTo(ax - 36, ay - 70);
      ctx.lineTo(ax + 36, ay - 70);
      ctx.lineTo(ax, ay);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,220,100,0.9)';
      ctx.stroke();
      // 进度文字
      this._text(ctx, '点击薄荷猫 ' + this.tutorial.tapCount + '/' + t.tapCount, ax, ay - 100, t.fontSize + 4, '#FFE8B0', 'center', 'middle');
      this._text(ctx, '点满 10 次就能开店', ax, ay - 40, t.hintSize + 2, 'rgba(255,248,234,0.85)', 'center', 'middle');
      return;
    }

    // ===== buy 阶段：箭头指向猫爪购买按钮，高亮脉冲引导玩家花10猫草雇佣 =====
    if (this.tutorial.phase === 'buy') {
      ctx.fillStyle = COLORS.tutorialDim;
      vp.fillFull(ctx);
      const pulse = Math.sin(this.tutorial.elapsed * 2 * Math.PI / t.pulsePeriod);
      // 重新绘制第一个猫按钮(穿透压暗层)
      const btn = { x: LAYOUT.btn.x, y: LAYOUT.btn.startY, w: LAYOUT.btn.w, h: LAYOUT.btn.h };
      this._drawCatButton(ctx, images, CATS[0], btn.x, btn.y, btn.w, btn.h);
      // 脉冲边框
      ctx.strokeStyle = COLORS.tutorialPulse;
      ctx.lineWidth = 4;
      this._roundRect(ctx, btn.x - 6, btn.y - 6, btn.w + 12, btn.h + 12, 14);
      ctx.stroke();
      // 大箭头从右方指向按钮
      const ax = btn.x + btn.w + 30;
      const ay = btn.y + btn.h / 2;
      ctx.fillStyle = COLORS.tutorialArrow;
      ctx.beginPath();
      ctx.moveTo(ax + 70, ay - 36);
      ctx.lineTo(ax + 70, ay + 36);
      ctx.lineTo(ax, ay);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,220,100,0.9)';
      ctx.stroke();
      // 引导文案
      this._text(ctx, '点这里，雇第一个猫爪', ax + 80, ay - 12, t.fontSize + 2, '#FFE8B0', 'center', 'middle');
      this._text(ctx, '猫爪会自动帮你点击', ax + 80, ay + 26, t.hintSize + 2, 'rgba(255,248,234,0.85)', 'center', 'middle');
      return;
    }

    // ===== 对话阶段 =====
    // 1. 全屏压暗(半透明，主猫等仍朦胧可见)
    ctx.fillStyle = COLORS.tutorialDim;
    vp.fillFull(ctx);
    // 2. 对话框圆角矩形
    this._roundRect(ctx, t.x, t.y, t.w, t.h, 16);
    ctx.fillStyle = COLORS.tutorialBoxBg;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = COLORS.tutorialBoxBorder;
    ctx.stroke();
    // 3. 底部箭头(指向主猫，cx 与主猫中心对齐=360)
    const cx = t.x + t.w / 2;
    const ay = t.y + t.h;
    ctx.beginPath();
    ctx.moveTo(cx - 16, ay);
    ctx.lineTo(cx + 16, ay);
    ctx.lineTo(cx, ay + t.arrowH);
    ctx.closePath();
    ctx.fillStyle = COLORS.tutorialArrow;
    ctx.fill();
    // 4. 教程正文(居中)
    const text = TUTORIAL_STEPS[this.tutorial.step] || '';
    this._text(ctx, text, cx, t.y + t.h / 2 - 8, t.fontSize, COLORS.tutorialText, 'center', 'middle');
    // 5. "点击屏幕继续"提示(底部居中) —— 提示用户点任意位置即可推进
    this._text(ctx, '点击屏幕继续', t.x + t.w / 2, t.y + t.h - 8, t.hintSize, COLORS.tutorialHint, 'center', 'bottom');
    // 6. 主猫(穿透压暗层，低频缩放脉冲 + 外围光晕环，引导新手点击)
    const pulse = Math.sin(this.tutorial.elapsed * 2 * Math.PI / t.pulsePeriod); // -1~1
    if (mcImg) {
      const s = 1 + t.pulseScale * pulse;
      ctx.save();
      ctx.translate(mc.x + mc.w / 2, mc.y + mc.h / 2);
      ctx.scale(s, s);
      ctx.drawImage(mcImg, -mc.w / 2, -mc.h / 2, mc.w, mc.h);
      ctx.restore();
    }
    // 外围脉冲光晕环(半径随脉冲呼吸)
    ctx.strokeStyle = COLORS.tutorialPulse;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(mc.x + mc.w / 2, mc.y + mc.h / 2, mc.w / 2 + 10 + (pulse + 1) * 5, 0, 2 * Math.PI);
    ctx.stroke();

  },
};

module.exports = mixin;
