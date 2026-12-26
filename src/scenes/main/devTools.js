// devTools.js —— 由 MainScene.js 拆分而来
// 调试工具：截图 / 重置 / godMode / 转生测试面板
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾），保持 this 语义不变。
const { COLORS, LAYOUT, LAYOUT_TEST, REBIRTH_CONFIG, MAGIC_CONFIG, MAGIC_COLORS: MC, FONT_TABLE } = require('../../config');
const { fmtScore } = require('../../format');
const { hitRect } = require('../../input');
const platform = require('../../platform');

const vp = require('../../viewport');
// 「测试模式」开关持久化 key（设置面板里切换；独立于游戏存档，SaveSystem.resetAll 不会清它）
const DEV_MODE_KEY = 'douyin_bzm_dev_mode';

const mixin = {
  // 截图按钮绘制（圆角蓝底 + 相机图标 + "截图"文字）
  _drawScreenshotBtn(ctx, images) {
    const r = LAYOUT.screenshotBtn;
    this._roundRect(ctx, r.x, r.y, r.w, r.h, 14);
    ctx.fillStyle = 'rgba(80,140,220,0.92)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(60,110,180,0.85)';
    ctx.stroke();
    // 相机图标（上半部分）：优先用水彩相机素材，缺图回退 emoji
    const cam = images && images['ui/icon_camera'];
    if (cam && cam.width) {
      ctx.drawImage(cam, r.x + r.w / 2 - 16, r.y + 8, 32, 32);
    } else {
      ctx.font = '28px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('📷', r.x + r.w / 2, r.y + r.h / 2 - 10);
    }
    // 文字（下半部分）
    this._text(ctx, '截图', r.x + r.w / 2, r.y + r.h - 16, 18, '#FFFFFF', 'center', 'middle');
  },

  // 进入截图模式：隐藏全部 UI，冻结玩法操作，仅保留拖动取景 + 轻点拍照 + 长按退出
  _enterScreenshotMode() {
    this.screenshotMode = true;
    this.photoTouch = null;
    this.pan = null;
    this.photoHintT = 3; // 顶部操作提示显示 3 秒后自动淡出
  },

  // 退出截图模式：恢复常规界面与交互
  _exitScreenshotMode() {
    this.screenshotMode = false;
    this.photoTouch = null;
    this.pan = null;
    this.photoHintT = 0;
  },

  // 截图模式顶部操作提示(短暂显示后淡出，不属于常驻 UI)
  _drawPhotoHint(ctx) {
    const t = this.photoHintT;
    if (!t || t <= 0) return;
    const alpha = Math.min(1, t / 0.4);
    ctx.save();
    ctx.globalAlpha = alpha;
    const text = '拖动取景 · 轻点拍照 · 长按退出';
    const w = 440, h = 56, x = (720 - w) / 2, y = 26;
    this._roundRect(ctx, x, y, w, h, 18);
    ctx.fillStyle = 'rgba(40,30,16,0.62)';
    ctx.fill();
    this._text(ctx, text, 360, y + h / 2, 19, '#FFF6E0', 'center', 'middle');
    ctx.restore();
  },

  // 执行截图：按当前取景绘制纯净庭院画面到离屏 canvas，再触发保存/分享
  // 纯绘制内容：背景 + 已装备外观(wall/yard) + 主猫(无 UI/无锁定提示)
  _takeScreenshot() {
    // 小游戏环境用平台 createCanvas()，浏览器环境用 document.createElement('canvas')
    let offCtx = null;
    let offCanvas = null;
    try {
      offCanvas = platform.createCanvas();
      if (offCanvas) {
        offCanvas.width = 720;
        offCanvas.height = 1280;
        offCtx = offCanvas.getContext('2d');
      } else if (typeof document !== 'undefined' && document.createElement) {
        offCanvas = document.createElement('canvas');
        offCanvas.width = 720;
        offCanvas.height = 1280;
        offCtx = offCanvas.getContext('2d');
      }
    } catch (e) { /* 环境不支持时静默失败 */ }

    if (!offCtx) {
      this._showTip('当前环境不支持截图');
      return;
    }

    // 1~3. 纯净画面：背景 → 已装备外观 → 主猫(不画 UI/空挂钩等锁定标示)
    try {
      this._drawCourtyardWorld(offCtx, this._lastImages);
      this._drawHomeCosmetics(offCtx, this._lastImages);
      const mc = LAYOUT.mainCat;
      const mcImg = this._lastImages && this._lastImages.maincat;
      if (mcImg) offCtx.drawImage(mcImg, mc.x, mc.y, mc.w, mc.h);
    } catch (e) {
      this._showTip('截图失败: ' + (e.message || '未知错误'));
      return;
    }

    // 5. 触发保存/分享（小游戏平台 API，两端同名，已由 platform 统一）
    try {
      if (platform.has('saveImageToPhotosAlbum')) {
        // 将 canvas 转为临时文件后保存到相册
        const tempFilePath = offCanvas.toTempFilePath ? offCanvas.toTempFilePath({}) : null;
        if (tempFilePath) {
          platform.saveImageToPhotosAlbum({
            filePath: tempFilePath,
            success: () => this._showTip('截图已保存到相册'),
            fail: () => this._showTip('保存失败，请检查相册权限'),
          });
        } else {
          // 降级：直接分享
          platform.shareAppMessage({
            title: '我的薄荷猫家园',
            imageUrl: offCanvas.toDataURL ? offCanvas.toDataURL() : '',
          });
          this._showTip('已生成分享图');
        }
      } else {
        // 浏览器环境：下载图片
        const dataUrl = offCanvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = '薄荷猫家园_' + Date.now() + '.png';
        a.click();
        this._showTip('截图已下载');
      }
    } catch (e) {
      this._showTip('截图失败: ' + (e.message || '未知错误'));
    }
  },

  // 重置按钮绘制（圆角砖红木牌 + 垃圾桶图标 + "重置"文字）
  _drawResetBtn(ctx, images) {
    const r = LAYOUT.resetBtn;
    this._roundRect(ctx, r.x, r.y, r.w, r.h, 14);
    ctx.fillStyle = COLORS.resetBtnBg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.btnBorder;
    ctx.stroke();
    // 垃圾桶图标（上半部分）
    const ti = images['ui/icon_trash'];
    if (ti) this._drawAspect(ctx, ti, r.x + 22, r.y + 10, r.w - 44, r.h - 38);
    // 文字（下半部分）
    this._text(ctx, r.text, r.x + r.w / 2, r.y + r.h - 16, r.fontSize, COLORS.resetBtnText, 'center', 'middle');
  },

  // 开发者模式按钮（重置按钮左侧，仅调试用）
  //   关闭=深紫底+"调试"；开启=叶绿底+"GOD"，点击切换上帝模式
  _drawDevBtn(ctx) {
    const r = LAYOUT.devBtn;
    const on = !!(this.gm && this.gm.godMode);
    this._roundRect(ctx, r.x, r.y, r.w, r.h, 14);
    ctx.fillStyle = on ? COLORS.devBtnOnBg : COLORS.devBtnBg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.devBtnText;
    ctx.stroke();
    // 图标（上半部分）
    this._text(ctx, on ? '⚡' : '🛠', r.x + r.w / 2, r.y + r.h / 2 - 12, 34, COLORS.devBtnText, 'center', 'middle');
    // 文字（下半部分）
    this._text(ctx, on ? r.activeText : r.text, r.x + r.w / 2, r.y + r.h - 16, r.fontSize, COLORS.devBtnText, 'center', 'middle');
  },

  // 切换开发者模式：开启时给足资源/解锁全部门禁(教程期间该按钮与其他功能一样不可点)
  _toggleGodMode() {
    const on = !(this.gm && this.gm.godMode);
    this.gm.setGodMode(on);
    if (on) {
      this.displayed = this.gm.score; // 平滑分数直接对齐，避免从0滚动到满值
      this._showTip('开发者模式已开启：资源/材料拉满 · 外观可自由合成');
    } else {
      this._showTip('开发者模式已关闭');
    }
  },

  // ============ 测试模式总开关（设置面板里的入口） ============
  // 以前靠 config.js 的 FORCE_TEST_MODE 在编译期强制开启；现在改成存在本机的开关，
  // 真机/开发者工具里也能从「设置与关于」面板手动打开。
  // 注意：这个 key 独立于玩家存档(SaveSystem 清档不会删它)，只决定调试入口显不显示；
  //       godMode 资源拉满状态仍然只在内存里，重启游戏自动回到普通数值。
  _devModeOn() {
    if (this._devModeCache === undefined) {
      let saved = null;
      try { saved = platform.storage.getItem(DEV_MODE_KEY); } catch (e) { saved = null; }
      this._devModeCache = saved === '1';
    }
    return this._devModeCache;
  },

  _toggleDevMode() {
    const next = !this._devModeOn();
    this._devModeCache = next;
    try { platform.storage.setItem(DEV_MODE_KEY, next ? '1' : '0'); } catch (e) { /* 存储不可用时本次运行仍生效 */ }
    if (next) {
      this._showTip('测试模式已开启：主界面出现 调试/转生/重置 按钮');
    } else {
      // 关闭总开关时顺手收掉测试面板和 GOD 状态，避免入口藏了但资源还在拉满
      this.testOpen = false;
      if (this.gm && this.gm.godMode) this.gm.setGodMode(false);
      this._showTip('测试模式已关闭：调试入口已隐藏');
    }
  },

  // ============ 转生测试面板（仅调试版可见） ============
  // 用途：快速验证「第三周目买魔法喵 → 收到邀请 → 乐园秘密地下室 → 魔法转生」整条链路。

  // 「转生」按钮(深紫圆牌 + 试管图标)
  _drawTestBtn(ctx) {
    const r = LAYOUT.testBtn;
    this._roundRect(ctx, r.x, r.y, r.w, r.h, 14);
    ctx.fillStyle = 'rgba(88,52,146,0.94)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(200,170,250,0.9)';
    ctx.stroke();
    this._text(ctx, '🧪', r.x + r.w / 2, r.y + r.h / 2 - 12, 30, '#FFF4E2', 'center', 'middle');
    this._text(ctx, r.text, r.x + r.w / 2, r.y + r.h - 16, r.fontSize, '#FFF4E2', 'center', 'middle');
  },

  // 面板状态行：周目/阵营、本季产出/可凝聚、修为/法力、引路猫持有、邀请是否已读
  _testStatusLines() {
    const gm = this.gm;
    const rb = gm && gm.rebirthSys;
    const worldName = !rb ? '—'
      : rb.currentWorld() === 'magic' ? '魔法学院'
        : rb.currentWorld() === 'fairy' ? '喵仙界' : '主世界';
    const invite = !!(gm && gm.storySeen && gm.storySeen[(MAGIC_CONFIG.INVITE_FLAG || 'magic:invite')]);
    return [
      '周目 ' + (rb ? rb.getRebirths() : 0) + ' 次 · 本周目阵营：' + worldName,
      '本季产出 ' + fmtScore(Math.round(gm ? (gm.runEarned || 0) : 0))
        + ' · 可凝聚 ' + (rb ? rb.getGain() : 0),
      '修为 ' + (rb ? rb.getDao() : 0) + ' · 法力 ' + (rb ? rb.getMana() : 0),
      '元婴喵 ×' + (gm ? gm.getCatCount(REBIRTH_CONFIG.UNLOCK_TYPE) : 0)
        + ' · 魔法猫咪 ×' + (gm ? gm.getCatCount(MAGIC_CONFIG.UNLOCK_TYPE) : 0),
      '地下室邀请：' + (invite ? '已收到（乐园可推门）' : '未触发'),
    ];
  },

  _drawTestPanel(ctx) {
    const T = LAYOUT_TEST;
    const c = T.card;
    ctx.fillStyle = 'rgba(8,4,18,0.78)';
    vp.fillFull(ctx);
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 26);
    ctx.fillStyle = MC.panelSolid;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = MC.arcane;
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = MC.goldSoft;
    this._roundRect(ctx, c.x + 7, c.y + 7, c.w - 14, c.h - 14, 21);
    ctx.stroke();
    this._text(ctx, '🧪 转生测试面板', T.title.x, T.title.y, T.title.fontSize,
      MC.ink, 'center', 'middle');

    const lines = this._testStatusLines();
    lines.forEach((ln, i) => {
      this._text(ctx, ln, T.status.x, T.status.y + i * T.status.lineGap, T.status.fontSize,
        i === 0 ? MC.ink : MC.inkSoft, 'left', 'middle');
    });

    T.buttons.forEach((b) => {
      const hot = b.action === 'magic' || b.action === 'enter';
      this._roundRect(ctx, b.x, b.y + 3, b.w, b.h, 16);
      ctx.fillStyle = 'rgba(10,4,20,0.35)';
      ctx.fill();
      this._roundRect(ctx, b.x, b.y, b.w, b.h, 16);
      ctx.fillStyle = hot ? MC.btn : '#3A2B55';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = hot ? MC.gold : MC.border;
      ctx.stroke();
      this._text(ctx, b.text, b.x + b.w / 2, b.y + b.h / 2 + 1, 21,
        hot ? MC.btnText : '#E8DFF7', 'center', 'middle');
    });

    const cb = T.closeBtn;
    this._roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 16);
    ctx.fillStyle = 'rgba(120,80,160,0.35)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = MC.border;
    ctx.stroke();
    this._text(ctx, cb.text, cb.x + cb.w / 2, cb.y + cb.h / 2, cb.fontSize,
      MC.ink, 'center', 'middle');

    this._text(ctx, '调试版专用 · 改完数值可直接重走转生流程', T.hint.x, T.hint.y,
      T.hint.fontSize, 'rgba(185,168,207,0.75)', 'center', 'middle');
  },

  _handleTestPanelTouch(x, y) {
    const T = LAYOUT_TEST;
    if (hitRect(x, y, T.closeBtn)) { this.testOpen = false; return; }
    for (let i = 0; i < T.buttons.length; i++) {
      const b = T.buttons[i];
      if (hitRect(x, y, b)) { this._testAction(b.action); return; }
    }
  },

  // 转生测试动作：补齐资源/引路猫这类前置，保证每个按钮点下去都有结果
  _testAction(action) {
    const gm = this.gm;
    const rb = gm.rebirthSys;
    const ensureReady = (forMagic) => {
      if (!gm.getCatCount(REBIRTH_CONFIG.UNLOCK_TYPE)) {
        gm.grantCat(REBIRTH_CONFIG.UNLOCK_TYPE, 1, 'debug');
      }
      // 累计猫草给足 → 才有本次可得点数(只认累计，不用当轮回产出)
      if (rb) rb.state.totalCatgrass = Math.max(rb.state.totalCatgrass || 0, 1e13);
      if (forMagic && rb) {
        // 魔法世界前置：第二周目 + 魔法猫咪 + 地下室对话解锁
        if (!gm.getCatCount(MAGIC_CONFIG.UNLOCK_TYPE)) gm.grantCat(MAGIC_CONFIG.UNLOCK_TYPE, 1, 'debug');
        if (rb.getRebirths() < 1) rb.state.rebirths = 1;
        rb.unlockMagicWorld();
      }
    };

    if (action === 'refill') {
      gm.score = Math.max(gm.score, 1e12);
      if (rb) rb.state.totalCatgrass = Math.max(rb.state.totalCatgrass || 0, 1e15);
      this.displayed = gm.score;
      gm.events.emit('scoreChanged', gm.score);
      gm.save();
      this._showTip('资源已补足 · 可凝聚 ' + (rb ? rb.getGain() : 0) + ' 修为');
      return;
    }

    if (action === 'guides') {
      if (!gm.getCatCount(REBIRTH_CONFIG.UNLOCK_TYPE)) gm.grantCat(REBIRTH_CONFIG.UNLOCK_TYPE, 1, 'debug');
      if (!gm.getCatCount(MAGIC_CONFIG.UNLOCK_TYPE)) gm.grantCat(MAGIC_CONFIG.UNLOCK_TYPE, 1, 'debug');
      this._showTip('已送出元婴喵与魔法猫咪 · 邀请对话会随后弹出');
      return;
    }

    if (action === 'invite') {
      // 直接重看魔法喵的邀请(不写 storySeen，方便反复验证)
      gm.storySeen = gm.storySeen || {};
      delete gm.storySeen[(MAGIC_CONFIG.INVITE_FLAG || 'magic:invite')];
      this.testOpen = false;
      this.magicInvite = { t: 0, step: 0, lineT: 0 };
      return;
    }

    if (action === 'reset') {
      if (rb) rb.fullReset();
      if (gm.magicSys) gm.magicSys.fullReset();
      if (gm.fairySys) gm.fairySys.fullReset();
      gm.storySeen = {};
      gm.doRebirthReset();
      this.displayed = 0;
      this.testOpen = false;
      this._showTip('转生进度已重置：猫咪/猫草/阵营归零，邀请会重新弹');
      return;
    }

    // 普通转生 / 魔法转生 / 直接进入魔法学院
    ensureReady(action !== 'rebirth');
    const r = rb ? rb.doRebirth(action === 'rebirth' ? null : 'magic') : { ok: false };
    if (!r.ok) { this._showTip(r.reason || '无法转生'); return; }
    this.displayed = gm.score;
    this.testOpen = false;
    if (action === 'rebirth') {
      this._showTip('普通转生完成 · 累计 ' + rb.getRebirths() + ' 次');
    } else {
      this.switchScene('Magic');
    }
  },
};

module.exports = mixin;
