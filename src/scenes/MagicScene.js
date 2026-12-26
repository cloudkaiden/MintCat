// ============================================================
// 魔法学院场景 (MagicScene.js) —— 第二个转生世界
// ------------------------------------------------------------
// 结构与仙界(FairyScene)同构：请魔法猫 → 产魔晶 → 四产线(魔药/魔矿/魔器坊/魔研)
//   + 试炼(历练) → 闭关凝聚「法力」点魔法学院专属天赋树。
// 隔离原则：
//   · 数据全部走 MagicSystem / MagicGardenSystem / MagicMineSystem /
//     MagicCraftSystem / MagicResearchSystem / MagicExploreSystem，不读写主世界与仙界数据；
//     只共用「猫草」这一种通用货币
//   · 美术走独立子包 magic/（loadMagicAssets，首进按需下载）；缺图/未就绪时
//     自动回落到 emoji + 代码绘制的夜紫占位，保证任何时候都能玩
//   · 猫咪立绘/货币图标/面板底纹/标题横幅已接入，产线素材(魔药·魔矿·魔器)待出图后按同一 key 补
// 视觉：夜紫底 + 幽蓝魔光 + 淡金描边(与仙界的宣纸青绿明确区分)
// 布局/数值：config.js 的 MAGIC_LAYOUT / MAGIC_CONFIG / MAGIC_*_CONFIG / MAGIC_COLORS
// ============================================================
const {
  DESIGN_W, DESIGN_H, MAGIC_CONFIG, MAGIC_COLORS: MC, MAGIC_LAYOUT: ML, fontPx, AD_CONFIG,
  MAGIC_CRAFT_CONFIG,
} = require('../config');
const { hitRect } = require('../input');
const { fmtBtn } = require('../format');
const { FONT_TABLE, loadMagicAssets } = require('../assets');
const { MagicSystem } = require('../MagicSystem');

const vp = require('../viewport');
// 代码占位图标(美术资源到位后换成 magicplant/、magicore/、magicitem/ 的图)
const PLANT_GLYPH = {
  herb_shade: '🪴', herb_blood: '🌺', herb_void: '🌌', herb_chaos: '🍇',
  herb_moon: '🌙', herb_thorn: '🥀', herb_serpent: '🐍', herb_demon: '💀',
};
const ORE_GLYPH = {
  ore_dust: '🪨', ore_iron: '⛓️', ore_crystal: '💠', ore_marrow: '🟣',
  ore_bone: '🦴', ore_ash: '🔥', ore_eye: '👁️', ore_abyss: '🕳️',
};
const ITEM_GLYPH = {
  herb_pot: '🪴', blood_trellis: '🌺', void_fountain: '💧', chaos_greenhouse: '🌿',
  dust_lantern: '🏮', iron_cart: '🛒', crystal_display: '💠', chaos_throne: '👑',
  mg_herb_a: '🌱', mg_herb_b: '🌿', mg_ore_a: '🪨', mg_ore_b: '⛓️',
};
const ENTRY_GLYPH = { garden: '🪴', mine: '⛏️', craft: '⚒️', research: '📖' };
const TRIAL_GLYPH = { trial_rookie: '🧭', trial_rune: '🪄', trial_star: '🔭' };

class MagicScene {
  constructor(switchScene) {
    this.switchScene = switchScene;
    this.magicSys = MagicSystem.Instance || new MagicSystem(null);
    this.images = {};
    this.ready = false;
    this.loading = false;
    this.loadProgress = 0;
    this.time = 0;
    this.qty = 1;
    this.tip = null;      // { text, t, max }
    this.floats = [];     // 购猫/收获/参悟飘字 { text, x, y, t, max, color }
    this.tab = null;      // null | 'garden' | 'mine' | 'craft' | 'research' | 'trial'
    this.opening = null;  // 黑魔法喵首次开场对话 { t, step, lineT }
    this.selectedSeed = null; // 魔药当前选中品种(key)
    this.craftTab = 'final';  // 魔器坊分页：'final' 成品 | 'mat' 魔材 | 'common' 器胚
    this._adPlaying = false;  // 广告播放中防连点
  }

  _gm() { return this.magicSys ? this.magicSys.gm : null; }
  _gardenSys() { const gm = this._gm(); return gm ? gm.magicGardenSys : null; }
  _mineSys() { const gm = this._gm(); return gm ? gm.magicMineSys : null; }
  _craftSys() { const gm = this._gm(); return gm ? gm.magicCraftSys : null; }
  _researchSys() { const gm = this._gm(); return gm ? gm.magicResearchSys : null; }
  _trialSys() { const gm = this._gm(); return gm ? gm.magicTrialSys : null; }
  _rebirth() { const gm = this._gm(); return gm ? gm.rebirthSys : null; }
  _adSys() {
    const gm = this._gm();
    if (gm && gm.adSys) return gm.adSys;
    try { return require('../AdSystem').AdSystem.Instance || null; } catch (e) { return null; }
  }
  _adFailText(reason) {
    if (reason === 'unavailable') return '当前环境暂不支持广告';
    if (reason === 'not_end') return '需要完整观看广告才能解锁炉位';
    if (reason === 'busy') return '广告正在播放，请稍候';
    if (reason === 'no_unit_id') return '广告位还没配置好，稍后再试';
    return '广告暂时无法播放，请稍后再试';
  }
  // 看广告解锁下一个额外炉位(最多 2 个，前面 2 个免费)
  _unlockCraftSlot(cs) {
    if (!cs) return;
    if (!cs.canUnlockAdSlot()) { this._showTip('炉位已全部解锁'); return; }
    const ad = this._adSys();
    if (!ad) { this._showTip(this._adFailText('unavailable')); return; }
    if (this._adPlaying) { this._showTip(this._adFailText('busy')); return; }
    this._adPlaying = true;
    ad.showRewarded(AD_CONFIG.POINT_MAGIC_SLOT, (res) => {
      this._adPlaying = false;
      if (!res || !res.ok) { this._showTip(this._adFailText(res && res.reason)); return; }
      const r = cs.unlockAdSlot();
      if (r.ok) this._showTip('已解锁炉位 ' + r.maxJobs + '，现在最多同时炼 ' + r.maxJobs + ' 炉');
    });
  }

  // 图片取用：未就绪/缺图一律返回 null，绘制处走代码兜底；传 fallback 时先回退旧占位图
  _img(key, fallback) {
    let im = key && this.images ? this.images[key] : null;
    if ((!im || !im.width) && fallback && this.images) im = this.images[fallback];
    return im && im.width ? im : null;
  }

  // 首次进入时按需下载 magic 子包；失败只降级不阻塞
  _loadAssets() {
    if (this.ready || this.loading) return;
    this.loading = true;
    this.loadProgress = 0;
    loadMagicAssets((done, total) => {
      this.loadProgress = total > 0 ? done / total : 0;
    }).then((map) => {
      this.images = map || {};
      this.ready = true;
      this.loading = false;
      console.log('[magic] 魔法学院资源就绪');
    }).catch((err) => {
      console.error('[magic] 魔法学院资源加载失败，使用代码兜底:', err);
      this.ready = true;
      this.loading = false;
    });
  }

  enter() {
    this.time = 0;
    this.tip = null;
    this.floats = [];
    this.tab = null;
    this.qty = 1;
    this.opening = null;
    // 从重开拦截「去处理」跳进来时，直接打开对应面板
    {
      const gm0 = this._gm();
      if (gm0 && gm0.pendingWorldTab && gm0.pendingWorldTab.scene === 'magic') {
        this.tab = gm0.pendingWorldTab.tab;
        // 图鉴点材料跳转时可指定魔器坊分页：final 成品 / mat 魔材 / common 器胚
        if (gm0.pendingWorldTab.craftTab) this.craftTab = gm0.pendingWorldTab.craftTab;
        gm0.pendingWorldTab = null;
      }
    }
    this._loadAssets();
    const gs = this._gardenSys();
    this.selectedSeed = gs && gs.list().length ? gs.list()[0].key : null;
    const gm = this._gm();
    if (gm && gm.analytics) gm.analytics.track('scene_enter', { scene: 'magic' });
    this._maybeOpenOpening();
  }

  exit() {
    if (this.magicSys) this.magicSys.save();
    const gm = this._gm();
    if (!gm) return;
    if (gm.magicGardenSys) gm.magicGardenSys.save();
    if (gm.magicMineSys) gm.magicMineSys.save();
    if (gm.magicCraftSys) gm.magicCraftSys.save();
    if (gm.magicResearchSys) gm.magicResearchSys.save();
    if (gm.magicTrialSys) gm.magicTrialSys.save();
    this.tab = null;
    this.tip = null;
    this.floats = [];
    this.opening = null;
  }

  update(dt) {
    this.time += dt;
    if (this.opening) {
      this.opening.t += dt;
      this.opening.lineT += dt;
    }
    if (this.tip) {
      this.tip.t -= dt;
      if (this.tip.t <= 0) this.tip = null;
    }
    this.floats.forEach((f) => { f.t += dt; });
    this.floats = this.floats.filter((f) => f.t < f.max);
  }

  // ============================================================
  // 绘制
  // ============================================================
  draw(ctx, images) {
    this._drawBackground(ctx);
    this._drawAcademyAmbience(ctx);
    this._drawTitle(ctx);
    this._drawCurrencies(ctx);
    this._drawCatList(ctx);
    this._drawResearchEntry(ctx);
    this._drawSummary(ctx);
    this._drawEntries(ctx);
    this._drawBack(ctx);
    this._drawHint(ctx);
    if (this.tab) this._drawPanel(ctx);
    this._drawFloats(ctx);
    if (this.tip) this._drawTip(ctx, this.tip.text);
    if (this.opening) this._drawOpening(ctx, images);
  }

  _drawBackground(ctx) {
    const wide = this._img('scenes/magic_wide');
    const vert = this._img('scenes/magic');
    const V = vp.getViewport();
    if (wide) {
      // 横版大世界：按高度铺满，居中(魔法学院主楼在中景偏左，右侧留给夜雾)
      const s = DESIGN_H / wide.height;
      const dw = wide.width * s;
      vp.drawWorldWithBands(ctx, wide, (DESIGN_W - dw) / 2, 0, dw, DESIGN_H);
    } else if (vert) {
      // 竖版兜底：等比裁切铺满可视区
      vp.drawCover(ctx, vert, MC.bgTop);
    } else {
      // 代码兜底：夜紫渐变 + 呼吸魔光 + 地面法阵
      const g = ctx.createLinearGradient(0, V.y, 0, V.y + V.h);
      g.addColorStop(0, MC.bgTop);
      g.addColorStop(1, MC.bgBottom);
      ctx.fillStyle = g;
      vp.fillFull(ctx);
      const now = Date.now() / 1000;
      const cx = DESIGN_W / 2;
      ctx.save();
      ctx.globalAlpha = 0.55 + 0.15 * Math.sin(now * 0.8);
      const halo = ctx.createRadialGradient(cx, 420, 40, cx, 420, 420);
      halo.addColorStop(0, MC.glow);
      halo.addColorStop(1, 'rgba(181,139,255,0)');
      ctx.fillStyle = halo;
      vp.fillFull(ctx);
      ctx.restore();
      // 法阵圆环(标题下方，静态装饰)
      ctx.strokeStyle = 'rgba(181,139,255,0.28)';
      ctx.lineWidth = 2;
      [120, 160, 200].forEach((r, i) => {
        ctx.beginPath();
        ctx.arc(cx, 470, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = i % 2 ? 1 : 2;
      });
      // 四角符文点
      ctx.fillStyle = 'rgba(233,196,106,0.5)';
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI / 4) * i + now * 0.15;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 200, 470 + Math.sin(a) * 200, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 顶部/底部压暗，保证文字与卡片可读
    const gTop = ctx.createLinearGradient(0, 0, 0, 150);
    gTop.addColorStop(0, 'rgba(18,10,30,0.92)');
    gTop.addColorStop(1, 'rgba(18,10,30,0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, DESIGN_W, 150);
    const gBot = ctx.createLinearGradient(0, DESIGN_H - 220, 0, DESIGN_H);
    gBot.addColorStop(0, 'rgba(18,10,30,0)');
    gBot.addColorStop(1, 'rgba(18,10,30,0.9)');
    ctx.fillStyle = gBot;
    ctx.fillRect(0, DESIGN_H - 220, DESIGN_W, 220);
    // 前景雾层(魔法子包)：压在最前，雾带+栏杆/药瓶/蜡烛盖住画面下沿
    const mist = this._img('scenes/magic_mist');
    if (mist) {
      const mh = DESIGN_W * mist.height / mist.width;
      ctx.drawImage(mist, 0, DESIGN_H - mh, DESIGN_W, mh);
    }
  }

  // 学院氛围叠加：哥特尖拱石肋 + 三点烛光 + 标题两侧浮空小蜡烛 + 漂浮星尘
  // 全部低透明度，画在所有 UI 之下，只负责"魔法学院"的空气感
  _drawAcademyAmbience(ctx) {
    const now = Date.now() / 1000;
    // 哥特尖拱：与新背景的尖顶建筑同构，三道嵌套淡紫石肋，顶点收尖(非圆拱)
    ctx.save();
    ctx.lineCap = 'round';
    [[148, 118], [206, 58], [264, 6]].forEach((k, i) => {
      const hw = k[0], apexY = k[1], baseY = 344;
      const ctrlY = baseY - (baseY - apexY) * 0.62;
      ctx.beginPath();
      ctx.moveTo(360 - hw, baseY);
      ctx.quadraticCurveTo(360 - hw * 0.55, ctrlY, 360, apexY);
      ctx.quadraticCurveTo(360 + hw * 0.55, ctrlY, 360 + hw, baseY);
      ctx.lineWidth = i % 2 ? 1.5 : 2;
      ctx.strokeStyle = 'rgba(181,139,255,' + (0.10 - i * 0.025) + ')';
      ctx.stroke();
    });
    // 尖顶正中一道竖向石肋，把"尖"点出来
    ctx.beginPath();
    ctx.moveTo(360, 6);
    ctx.lineTo(360, 58);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(233,196,106,0.10)';
    ctx.stroke();
    ctx.restore();
    // 烛光暖斑：两侧 + 底部
    [[110, 150, 130], [610, 150, 130], [360, 1130, 190]].forEach((c) => {
      const g = ctx.createRadialGradient(c[0], c[1], 4, c[0], c[1], c[2]);
      g.addColorStop(0, 'rgba(255,214,140,0.10)');
      g.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.fillStyle = g;
      ctx.fillRect(c[0] - c[2], c[1] - c[2], c[2] * 2, c[2] * 2);
    });
    // 标题两侧的浮空小蜡烛(学院礼堂标志)
    [[160, 92], [560, 92]].forEach((c, i) => {
      const cx = c[0], cy = c[1] + 4 * Math.sin(now * 1.2 + i * 2);
      const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 40);
      glow.addColorStop(0, 'rgba(255,214,140,0.26)');
      glow.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - 42, cy - 42, 84, 84);
      ctx.fillStyle = 'rgba(250,242,222,0.88)';
      this._roundRect(ctx, cx - 4, cy - 2, 8, 22, 3);
      ctx.fill();
      const fl = 1 + 0.12 * Math.sin(now * 6 + i);
      ctx.beginPath();
      ctx.moveTo(cx, cy - 19 * fl);
      ctx.quadraticCurveTo(cx + 4, cy - 10, cx, cy - 5);
      ctx.quadraticCurveTo(cx - 4, cy - 10, cx, cy - 19 * fl);
      ctx.fillStyle = 'rgba(255,196,104,0.88)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy - 10, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,250,232,0.92)';
      ctx.fill();
    });
    // 漂浮星尘
    for (let i = 0; i < 20; i++) {
      const px = (i * 149 + now * (12 + (i % 3) * 5)) % DESIGN_W;
      const py = 120 + ((i * 197 + now * (8 + (i % 4) * 4)) % 1060);
      ctx.globalAlpha = 0.10 + 0.14 * (0.5 + 0.5 * Math.sin(now * 1.8 + i));
      ctx.beginPath();
      ctx.arc(px, py, 1 + (i % 3) * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,248,226,0.9)';
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawTitle(ctx) {
    const t = ML.title;
    // 羊皮纸横幅作为标题垫底：压到低透明度，只留下暖色光晕与星角装饰，夜紫底上仍可读
    const banner = this._img('magicui/title_banner');
    if (banner) {
      const bw = 470, bh = bw * banner.height / banner.width;
      ctx.save();
      ctx.globalAlpha = 0.34;
      ctx.drawImage(banner, t.x - bw / 2, t.y - bh / 2 - 2, bw, bh);
      ctx.restore();
    }
    this._text(ctx, '魔法学院', t.x, t.y, t.fontSize, MC.ink, 'center', 'middle', FONT_TABLE.title);
    // 新UI：月牙猫徽记(icon_moon_cat)压在标题右侧；缺图回退淡金符印「魔」
    const moon = this._img('magicui/icon_moon_cat');
    if (moon) {
      ctx.drawImage(moon, t.x + 66, t.y - 26, 52, 52);
    } else {
      const sx = t.x + 82, sy = t.y - 14;
      ctx.fillStyle = MC.cinnabar;
      this._roundRect(ctx, sx, sy, 28, 28, 5);
      ctx.fill();
      this._text(ctx, '魔', sx + 14, sy + 15, 17, '#FFF7EE', 'center', 'middle');
    }
    this._text(ctx, '夜紫殿堂 · 魔法猫以魔晶改写规则', ML.subtitle.x, ML.subtitle.y,
      ML.subtitle.fontSize, MC.inkSoft, 'center', 'middle');
  }

  _drawCurrencies(ctx) {
    const gm = this._gm();
    const grass = gm ? Math.floor(gm.score || 0) : 0;
    const mana = this.magicSys ? this.magicSys.getMana() : 0;
    const rb = this._rebirth();
    const fali = rb && rb.getMana ? rb.getMana() : 0;
    this._chip(ctx, ML.catgrass, '猫草', fmtBtn(grass), '🌿', null);
    this._chip(ctx, ML.mana, MAGIC_CONFIG.CURRENCY_NAME, fmtBtn(mana), '💎', 'magicui/icon_mana');
    this._chip(ctx, ML.fali, '法力', fmtBtn(fali), '✨', 'magicui/icon_fali');
  }

  _chip(ctx, r, label, value, glyph, iconKey) {
    ctx.fillStyle = 'rgba(255,250,240,0.92)';
    this._roundRect(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = MC.goldSoft;
    ctx.stroke();
    const icon = iconKey ? this._img(iconKey) : null;
    if (icon) {
      const s = 32;
      ctx.drawImage(icon, r.x + 8, r.y + (r.h - s) / 2, s, s);
    } else {
      this._text(ctx, glyph, r.x + 14, r.y + r.h / 2 + 1, 18, MC.cardInk, 'left', 'middle');
    }
    this._text(ctx, label, r.x + 40, r.y + r.h / 2 + 1, 14, MC.cardSub, 'left', 'middle');
    this._text(ctx, value, r.x + r.w - 12, r.y + r.h / 2 + 1, r.fontSize, MC.cardInk, 'right', 'middle');
  }

  _drawCatList(ctx) {
    const L = ML.list;
    const gm = this._gm();
    const grass = gm ? Math.floor(gm.score || 0) : 0;
    MAGIC_CONFIG.CATS.forEach((cat, i) => {
      const y = L.startY + i * L.step;
      const owned = this.magicSys ? this.magicSys.getCount(cat.type) : 0;
      const cost = this.magicSys ? this.magicSys.getCost(cat.type) : cat.baseCost;
      this._catCard(ctx, L.x, y, L.w, L.h, cat, owned, cost, grass >= cost);
    });
  }

  _catCard(ctx, x, y, w, h, cat, owned, cost, afford) {
    // 卡片底
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = MC.card;
    this._roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 2;
    ctx.strokeStyle = afford ? MC.gold : 'rgba(90,70,120,0.55)';
    this._roundRect(ctx, x, y, w, h, 14);
    ctx.stroke();
    // 左侧魔光圆章(emoji 兜底)
    const icon = ML.list.icon;
    const ix = x + 12, iy = y + (h - icon) / 2;
    const halo = ctx.createRadialGradient(ix + icon / 2, iy + icon / 2, 4, ix + icon / 2, iy + icon / 2, icon / 2 + 6);
    halo.addColorStop(0, 'rgba(181,139,255,0.45)');
    halo.addColorStop(1, 'rgba(181,139,255,0)');
    ctx.fillStyle = halo;
    this._roundRect(ctx, ix - 6, iy - 6, icon + 12, icon + 12, icon / 2 + 6);
    ctx.fill();
    const catImg = this._img(cat.img);
    if (catImg) {
      ctx.save();
      this._roundRect(ctx, ix, iy, icon, icon, 12);
      ctx.clip();
      ctx.drawImage(catImg, ix, iy, icon, icon);
      ctx.restore();
      // 圆角裁切后再补一圈细边，让立绘与卡片分层
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = MC.goldSoft;
      this._roundRect(ctx, ix, iy, icon, icon, 12);
      ctx.stroke();
    } else {
      this._text(ctx, cat.glyph, ix + icon / 2, iy + icon / 2, icon * 0.72, MC.cardInk, 'center', 'middle');
    }
    // 文本区
    const tx = ix + icon + 14;
    this._text(ctx, cat.name, tx, y + 26, 22, MC.cardInk, 'left', 'middle');
    this._text(ctx, '×' + owned, x + w - 14, y + 26, 17, MC.cardSub, 'right', 'middle');
    const income = this.magicSys ? this.magicSys.getCatIncome(cat.type) : 0;
    this._text(ctx, '产出 ' + fmtBtn(income) + ' ' + MAGIC_CONFIG.CURRENCY_NAME + '/秒',
      tx, y + 54, 15, MC.cardSub, 'left', 'middle');
    // 价格(右下)
    this._text(ctx, fmtBtn(cost), x + w - 14, y + 66, 20,
      afford ? '#8A4A12' : 'rgba(90,70,120,0.7)', 'right', 'middle');
    this._text(ctx, '猫草', x + w - 14, y + 44, 13, MC.cardSub, 'right', 'middle');
    // 可买提示：左下细字
    if (afford) {
      const pulse = 0.75 + 0.25 * Math.sin(Date.now() / 300 + cat.type);
      ctx.globalAlpha = pulse;
      this._text(ctx, '点击请猫', tx, y + h - 14, 13, '#7A4FB0', 'left', 'middle');
      ctx.globalAlpha = 1;
    }
  }

  // ---------- 魔研 / 试炼 两张入口卡 ----------
  _drawResearchEntry(ctx) {
    const rs = this._researchSys();
    const r = ML.researchBtn;
    let sub = '用魔晶参悟：催生 / 探脉 / 炉火 / 试炼';
    if (rs) {
      const lv = rs.nodes().reduce((s, n) => s + rs.getLevel(n.id), 0);
      const max = rs.nodes().reduce((s, n) => s + n.maxLevel, 0);
      sub = '已参悟 ' + lv + ' / ' + max + ' 级 · 永久保留';
    }
    this._entryCard(ctx, r, '📖', '魔法研习', sub, 'magicui/entry_research');

    const es = this._trialSys();
    const e = ML.explore;
    let sub2 = '三条试炼 · 魔晶与魔材一起带回';
    let claimable = 0;
    if (es) {
      const active = es.routes().filter((rt) => es.isActive(rt.id)).length;
      const done = es.routes().filter((rt) => es.isDone(rt.id)).length;
      claimable = done;
      sub2 = active > 0 ? ('在途 ' + active + ' 条 · 可领取 ' + done + ' 条') : '产量 +'
        + Math.round(es.yieldBonus()) + '% · 品质 +' + Math.round(es.qualityBonus()) + '%';
    }
    this._entryCard(ctx, e, '🧭', '试炼', sub2, 'magicui/entry_trial', claimable > 0);
  }

  _entryCard(ctx, r, glyph, title, sub, iconKey, badge) {
    // 新UI：浅紫长条(btn_long_secondary) + 猫耳底板(entry_plate) + 入口图标；缺图回退旧深紫卡
    const bg = this._img('magicui/btn_long_secondary');
    const plate = this._img('magicui/entry_plate');
    const icon = iconKey ? this._img(iconKey) : null;
    if (bg) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      this._nineSlice(ctx, bg, r.x, r.y, r.w, r.h, Math.round(bg.width * 0.3), Math.round(bg.height * 0.42));
      ctx.restore();
      let tx = r.x + 62;
      if (plate) {
        const ps = Math.min(r.h - 14, 64);
        const px = r.x + 14, py = r.y + (r.h - ps) / 2;
        ctx.drawImage(plate, px, py, ps, ps);
        if (icon) ctx.drawImage(icon, px + (ps - 34) / 2, r.y + (r.h - 34) / 2, 34, 34);
        tx = px + ps + 10;
      } else if (icon) {
        ctx.drawImage(icon, r.x + 16, r.y + (r.h - 40) / 2, 40, 40);
      }
      this._text(ctx, title, tx, r.y + 42, r.fontSize, MC.cardInk, 'left', 'middle');
      this._text(ctx, sub, tx, r.y + 76, r.subFontSize, 'rgba(90,70,120,0.78)', 'left', 'middle');
      if (badge) {
        const dot = this._img('magicui/badge_dot');
        if (dot) ctx.drawImage(dot, r.x + r.w - 30, r.y + 6, 26, 26);
      }
      return;
    }
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = MC.btn;
    this._roundRect(ctx, r.x, r.y, r.w, r.h, 16);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = MC.gold;
    this._roundRect(ctx, r.x, r.y, r.w, r.h, 16);
    ctx.stroke();
    this._text(ctx, glyph, r.x + 34, r.y + r.h / 2, 34, MC.btnText, 'center', 'middle');
    this._text(ctx, title, r.x + 62, r.y + 42, r.fontSize, MC.btnText, 'left', 'middle');
    this._text(ctx, sub, r.x + 62, r.y + 76, r.subFontSize,
      'rgba(255,244,226,0.72)', 'left', 'middle');
  }

  // ---------- 本周目概览 ----------
  _drawSummary(ctx) {
    const S = ML.summary;
    this._rowCard(ctx, S.x, S.y, S.w, S.h);
    // 新UI：云朵爪印(icon_paw)做标题徽记；缺图回退纯文字
    const paw = this._img('magicui/icon_paw');
    if (paw) {
      ctx.drawImage(paw, S.x + 14, S.titleY - 13, 26, 26);
      this._text(ctx, '本周目概览', S.x + 46, S.titleY, 18, MC.gold, 'left', 'middle');
    } else {
      this._text(ctx, '本周目概览', S.x + 20, S.titleY, 18, MC.gold, 'left', 'middle');
    }
    const gs = this._gardenSys();
    const ms = this._mineSys();
    const cs = this._craftSys();
    const es = this._trialSys();
    const rows = [];
    if (gs) {
      const growing = gs.list().filter((sp, i) => gs.plotView(i) !== 'empty').length;
      rows.push(['🪴', '魔药园 · 库存 ' + fmtBtn(gs.totalPlantCount()) + ' · 生长中 '
        + growing + ' / ' + gs.plotCount() + ' · 每秒耗 ' + gs.totalUpkeep().toFixed(2) + ' 魔晶']);
    } else rows.push(['🪴', '魔药园 · 系统未就绪']);
    if (ms) {
      rows.push(['⛏️', '魔矿 · 矿石 ' + fmtBtn(ms.totalOreCount()) + ' · 开采 '
        + ms.activeCount() + ' 条 · 每秒耗 ' + ms.totalUpkeep().toFixed(2) + ' 魔晶'
        + (ms.isStalled() ? ' · 魔晶耗尽' : '')]);
    } else rows.push(['⛏️', '魔矿 · 系统未就绪']);
    if (cs) {
      const job = cs.activeJob();
      const rec = job ? cs.recipe(job.id) : null;
      const text = job
        ? ('炉中 ' + (rec ? rec.name : '魔器') + ' ' + Math.round(cs.jobProgress() * 100) + '%'
          + (cs.jobsCount() > 1 ? ' · 另排队 ' + (cs.jobsCount() - 1) + ' 炉' : ''))
        : '空闲';
      rows.push(['⚒️', '魔器坊 · ' + text + ' · 成品 ' + cs.totalCrafted()]);
    } else rows.push(['⚒️', '魔器坊 · 系统未就绪']);
    if (es) {
      const active = es.routes().filter((rt) => es.isActive(rt.id)).length;
      const done = es.routes().filter((rt) => es.isDone(rt.id)).length;
      rows.push(['🧭', '试炼 · 在途 ' + active + ' 条 · 可领取 ' + done + ' 条']);
    } else rows.push(['🧭', '试炼 · 系统未就绪']);
    rows.forEach((row, i) => {
      const y = S.rowY + i * S.rowStep;
      this._text(ctx, row[0], S.x + 22, y, 18, MC.ink, 'left', 'middle');
      this._text(ctx, row[1], S.x + 52, y, S.fontSize, MC.inkSoft, 'left', 'middle');
    });
  }

  // ---------- 底部四入口 ----------
  _entryRect(i) {
    const E = ML.entries;
    const w = (E.w - E.gap * (E.items.length - 1)) / E.items.length;
    return { x: E.x + i * (w + E.gap), y: E.y, w, h: E.h };
  }

  _hitEntry(x, y) {
    const E = ML.entries;
    for (let i = 0; i < E.items.length; i++) {
      if (hitRect(x, y, this._entryRect(i))) {
        this.tab = E.items[i].id;
        return true;
      }
    }
    return false;
  }

  _drawEntries(ctx) {
    const E = ML.entries;
    const ICONS = { garden: 'magicui/entry_garden', mine: 'magicui/entry_mine', craft: 'magicui/entry_craft', research: 'magicui/entry_research' };
    E.items.forEach((it, i) => {
      const r = this._entryRect(i);
      const active = this.tab === it.id;
      // 新UI：激活 tab_on(夜紫) / 未激活 tab_off(奶油)，配入口图标；缺图回退旧行卡
      const tab = this._img(active ? 'magicui/tab_on' : 'magicui/tab_off');
      const icon = this._img(ICONS[it.id]);
      if (tab) {
        this._nineSlice(ctx, tab, r.x, r.y, r.w, r.h,
          Math.round(tab.width * 0.28), Math.round(tab.height * 0.42));
        if (icon) ctx.drawImage(icon, r.x + 10, r.y + (r.h - 34) / 2, 34, 34);
        this._text(ctx, it.label, r.x + 50, r.y + r.h / 2 + 1, E.fontSize,
          active ? MC.btnText : MC.cardInk, 'left', 'middle');
        return;
      }
      this._rowCard(ctx, r.x, r.y, r.w, r.h, active);
      if (icon) ctx.drawImage(icon, r.x + 12, r.y + (r.h - 34) / 2, 34, 34);
      else this._text(ctx, ENTRY_GLYPH[it.id] || '✦', r.x + 30, r.y + r.h / 2, 26, MC.ink, 'center', 'middle');
      this._text(ctx, it.label, r.x + 56, r.y + r.h / 2 + 1, E.fontSize, MC.ink, 'left', 'middle');
    });
  }

  // ---------- 返回 / 提示 ----------
  _drawBack(ctx) {
    const b = ML.back;
    // 新UI：浅紫长条(btn_long_secondary)；缺图回退奶油圆角
    const art = this._img('magicui/btn_long_secondary');
    if (art) {
      this._nineSlice(ctx, art, b.x, b.y, b.w, b.h,
        Math.round(art.width * 0.3), Math.round(art.height * 0.42));
      this._text(ctx, '返回庭院', b.x + b.w / 2, b.y + b.h / 2, b.fontSize, MC.cardInk, 'center', 'middle', FONT_TABLE.button);
      return;
    }
    ctx.fillStyle = 'rgba(255,250,240,0.94)';
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 14);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = MC.goldSoft;
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 14);
    ctx.stroke();
    this._text(ctx, '返回庭院', b.x + b.w / 2, b.y + b.h / 2, b.fontSize, MC.cardInk, 'center', 'middle', FONT_TABLE.button);
  }

  _drawHint(ctx) {
    this._text(ctx, '魔法猫吃猫草产魔晶 · 魔药/魔矿耗魔晶运转 · 魔器与试炼把材料变成战力',
      ML.hint.x, ML.hint.y, ML.hint.fontSize, 'rgba(243,234,251,0.62)', 'center', 'middle');
  }

  // ============================================================
  // 五块面板
  // ============================================================
  _drawPanel(ctx) {
    if (this.tab === 'garden') this._drawGardenPanel(ctx);
    else if (this.tab === 'mine') this._drawMinePanel(ctx);
    else if (this.tab === 'craft') this._drawCraftPanel(ctx);
    else if (this.tab === 'research') this._drawResearchPanel(ctx);
    else if (this.tab === 'trial') this._drawTrialPanel(ctx);
    // 面板统一学院风外框：内侧淡金细线 + 四角折线角饰 + 角星
    this._drawAcademyPanelFrame(ctx);
  }

  // 学院风面板外框：内侧淡金细线 + 四角折线角饰 + 角星 + 顶边符文点
  // 贴着卡片最外沿画，避开标题/副标题与右上关闭钮，只做"精装魔典"的框感
  _drawAcademyPanelFrame(ctx) {
    const MAP = {
      garden: ML.garden, mine: ML.mine, craft: ML.craft,
      research: ML.research, trial: ML.trial,
    };
    const L = MAP[this.tab];
    if (!L) return;
    const c = L.card, inset = 8, corner = 30;
    const x0 = c.x + inset, y0 = c.y + inset;
    const x1 = c.x + c.w - inset, y1 = c.y + c.h - inset;
    ctx.save();
    // 内侧细线
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(233,196,106,0.16)';
    this._roundRect(ctx, x0, y0, x1 - x0, y1 - y0, 16);
    ctx.stroke();
    // 四角折线 + 角星
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(233,196,106,0.42)';
    [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]].forEach((k) => {
      ctx.beginPath();
      ctx.moveTo(k[0] + k[2] * corner, k[1]);
      ctx.lineTo(k[0], k[1]);
      ctx.lineTo(k[0], k[1] + k[3] * corner);
      ctx.stroke();
      this._text(ctx, '✦', k[0] + k[2] * 13, k[1] + k[3] * 13, 10,
        'rgba(255,244,214,0.45)', 'center', 'middle');
    });
    // 顶边三枚符文点(标题上方)
    for (let i = -1; i <= 1; i++) {
      this._text(ctx, i === 0 ? '◇' : '·', c.x + c.w / 2 + i * 96, c.y + inset + 1,
        i === 0 ? 12 : 10, 'rgba(233,196,106,0.32)', 'center', 'middle');
    }
    ctx.restore();
  }

  _panelFrame(ctx, L, title, sub) {
    ctx.fillStyle = 'rgba(10,6,18,0.78)';
    vp.fillFull(ctx);
    const c = L.card;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 20;
    ctx.fillStyle = MC.panelSolid;
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 20);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = MC.border;
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 20);
    ctx.stroke();
    // 羊皮纸底纹：九宫格拉伸后压暗(0.22)叠在夜紫底上，保留四角月牙与淡金星角
    const panelImg = this._img('magicui/panel_main');
    if (panelImg) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      this._nineSlice(ctx, panelImg, c.x, c.y, c.w, c.h, 170, 190);
      ctx.restore();
    }
    // 顶部符文带(代码占位：一词条 + 一排符文点)
    const bx = c.x + 14, by = c.y + 12, bw = c.w - 28, bh = 96;
    ctx.fillStyle = 'rgba(181,139,255,0.14)';
    this._roundRect(ctx, bx, by, bw, bh, 12);
    ctx.fill();
    ctx.fillStyle = 'rgba(233,196,106,0.55)';
    for (let i = 0; i < 7; i++) {
      const gx = bx + 26 + i * ((bw - 52) / 6);
      this._text(ctx, i % 2 ? '◇' : '✦', gx, by + bh - 16, 14, 'rgba(233,196,106,0.55)', 'center', 'middle');
    }
    this._text(ctx, title, L.title.x, L.title.y, L.title.fontSize, MC.ink, 'center', 'middle', FONT_TABLE.title);
    this._text(ctx, sub, L.sub.x, L.sub.y, L.sub.fontSize, MC.inkSoft, 'center', 'middle');
    // 关闭(新UI：夜紫猫耳圆钮 btn_round + ✕；缺图回退奶油圆角)
    const b = L.close;
    const rnd = this._img('magicui/btn_round');
    if (rnd) {
      ctx.drawImage(rnd, b.x, b.y, b.w, b.h);
      this._text(ctx, '✕', b.x + b.w / 2, b.y + b.h / 2 + 1, b.fontSize, MC.cinnabar, 'center', 'middle');
      return;
    }
    ctx.fillStyle = 'rgba(255,250,240,0.92)';
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = MC.goldSoft;
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.stroke();
    this._text(ctx, '✕', b.x + b.w / 2, b.y + b.h / 2 + 1, b.fontSize, MC.cinnabar, 'center', 'middle');
  }

  _mana() { return this.magicSys ? this.magicSys.getMana() : 0; }

  // ---------- 魔药园 ----------
  _drawGardenPanel(ctx) {
    const L = ML.garden;
    const gs = this._gardenSys();
    const sub = gs
      ? ('魔晶 ' + fmtBtn(this._mana()) + ' · 产量 +' + Math.round(gs.yieldBonus()) + '% · 每秒耗 '
        + gs.totalUpkeep().toFixed(2))
      : '系统未就绪';
    this._panelFrame(ctx, L, '魔药园', sub);
    if (!gs) return;
    // 反派契约期间：魔药整条产线停产，面板顶部常驻倒计时
    const cb = this._gm() && this._gm().factionContractSys;
    if (cb && cb.blocked('magic')) {
      const left = cb.remaining('magic');
      const mm = Math.floor(left / 60);
      const ss = left % 60;
      const bx = 190; const by = 220; const bw = 340; const bh = 24;
      this._roundRect(ctx, bx, by, bw, bh, 12);
      ctx.fillStyle = 'rgba(126,74,180,0.94)';
      ctx.fill();
      this._text(ctx, '契约封锁 · 魔药停产 ' + mm + ':' + (ss < 10 ? '0' + ss : ss),
        bx + bw / 2, by + bh / 2 + 1, 14, '#F6EEFF', 'center', 'middle');
    }
    const P = L.plots;
    for (let i = 0; i < gs.plotCount(); i++) {
      this._drawPlotTile(ctx, P.x + i * (P.cellW + P.gap), P.y, P.cellW, P.cellH, i, gs);
    }
    const S = L.seedRow;
    // 8 个品种排成 2 列 × 4 行：主系在左列，副系在右列
    gs.list().forEach((sp, i) => {
      const col = i < 4 ? 0 : 1;
      const row = i % 4;
      const x = S.x + col * (S.w + (S.colGap || 12));
      const y = S.y + row * S.step;
      this._rowCard(ctx, x, y, S.w, S.h, this.selectedSeed === sp.key);
      this._text(ctx, (PLANT_GLYPH[sp.key] || '🌿') + ' ' + sp.name, x + 10, y + 18, S.fontSize,
        MC.ink, 'left', 'middle');
      this._text(ctx, '种' + sp.plantCost + ' · 耗' + sp.upkeep + '/秒',
        x + 10, y + 40, 12, MC.inkSoft, 'left', 'middle');
      this._text(ctx, '约' + Math.round(gs.growSeconds(sp.key)) + '秒 · 产'
        + Math.max(1, Math.round(sp.yield * (1 + gs.yieldBonus() / 100))),
        x + 10, y + 58, 11, MC.gold, 'left', 'middle');
      const b = { x: x + S.w - L.seedBtn.w - 8, y: y + (S.h - L.seedBtn.h) / 2,
        w: L.seedBtn.w, h: L.seedBtn.h };
      this._button(ctx, b, gs.canPlant(sp.key) ? '播种' : '不足', gs.canPlant(sp.key));
    });
    // 库存条：8 格(4 列 × 2 行)，点一格 = 同系内 3:1 精炼成下一阶
    const ST = L.stock;
    this._rowCard(ctx, ST.x, ST.y, ST.w, ST.h);
    const cellW = ST.w / 4;
    const cellH = ST.h / 2;
    gs.list().forEach((sp, i) => {
      const cx = ST.x + (i % 4) * cellW;
      const cy = ST.y + Math.floor(i / 4) * cellH;
      this._medallion(ctx, cx + 16, cy + 19, 20, PLANT_GLYPH[sp.key] || '🌿');
      this._text(ctx, sp.name, cx + 32, cy + 12, 11, MC.inkSoft, 'left', 'middle');
      this._text(ctx, '×' + fmtBtn(gs.plantCount(sp.key)), cx + 32, cy + 27, 13,
        gs.plantCount(sp.key) > 0 ? MC.ink : MC.inkSoft, 'left', 'middle');
    });
    this._text(ctx, '累计收获 ' + gs.state.totalHarvest + ' · 魔药库存 ' + gs.totalPlantCount(),
      L.total.x, L.total.y, L.total.fontSize, MC.inkSoft, 'center', 'middle');
    this._text(ctx, '点魔田播种 · 每秒扣魔晶，魔晶耗尽停耕；库存条点一下把同系 3 株精炼为 1 株下一阶',
      L.footer.x, L.footer.y, L.footer.fontSize, MC.inkSoft, 'center', 'middle');
  }

  _drawPlotTile(ctx, x, y, w, h, i, gs) {
    const view = gs.plotView(i);
    const key = gs.plotKey(i);
    const sp = key ? gs.species(key) : null;
    const cx = x + w / 2;
    this._rowCard(ctx, x, y, w, h);
    if (sp) {
      this._medallion(ctx, cx, y + 52, 62, PLANT_GLYPH[sp.key] || '🌿');
      this._text(ctx, sp.name, cx, y + 104, 14, MC.ink, 'center', 'middle');
    } else {
      this._text(ctx, '＋', cx, y + 56, 40, MC.inkSoft, 'center', 'middle');
      this._text(ctx, '魔田 ' + (i + 1), cx, y + 104, 14, MC.inkSoft, 'center', 'middle');
    }
    if (view === 'growing') {
      const p = gs.plotProgress(i);
      const bx = x + 16, bw = w - 32, by = y + 124, bh = 6;
      ctx.fillStyle = 'rgba(10,6,18,0.45)';
      this._roundRect(ctx, bx, by, bw, bh, bh / 2);
      ctx.fill();
      ctx.fillStyle = gs.plotPaused(i) ? MC.inkSoft : MC.jade;
      this._roundRect(ctx, bx, by, Math.max(2, bw * p), bh, bh / 2);
      ctx.fill();
      if (gs.plotPaused(i)) {
        this._text(ctx, '魔晶耗尽 · 停耕', cx, y + 150, 12, MC.cinnabar, 'center', 'middle');
      } else {
        this._text(ctx, gs.plotRemaining(i) + ' 秒', cx, y + 150, 13, MC.inkSoft, 'center', 'middle');
      }
    } else if (view === 'ready') {
      this._text(ctx, '可收获', cx, y + 150, 15, MC.jade, 'center', 'middle');
    } else {
      this._text(ctx, '点击播种', cx, y + 150, 13, MC.inkSoft, 'center', 'middle');
    }
  }

  // ---------- 魔矿 ----------
  _drawMinePanel(ctx) {
    const L = ML.mine;
    const ms = this._mineSys();
    this._panelFrame(ctx, L, '魔矿脉',
      '魔晶 ' + fmtBtn(this._mana()) + ' · 开采 +' + Math.round(ms ? ms.yieldBonus() : 0) + '%');
    if (!ms) return;
    const S = L.stock;
    this._rowCard(ctx, S.x, S.y, S.w, S.h);
    const cellW = S.w / 4;
    const cellH = S.h / 2;
    ms.ores().forEach((o, i) => {
      const cx = S.x + (i % 4) * cellW;
      const cy = S.y + Math.floor(i / 4) * cellH;
      this._medallion(ctx, cx + 16, cy + 19, 20, ORE_GLYPH[o.key] || '🪨');
      this._text(ctx, o.name, cx + 32, cy + 12, 11, MC.inkSoft, 'left', 'middle');
      this._text(ctx, '×' + fmtBtn(ms.oreCount(o.key)), cx + 32, cy + 27, 13,
        ms.oreCount(o.key) > 0 ? MC.ink : MC.inkSoft, 'left', 'middle');
    });
    const V = L.veins;
    ms.veins().forEach((v, i) => {
      const y = V.y + i * V.step;
      const unlocked = ms.isVeinUnlocked(v.id);
      const ore = ms.ore(v.ore);
      const active = ms.isActive(v.id);
      this._rowCard(ctx, V.x, y, V.w, V.h, active);
      this._text(ctx, v.name, V.x + 14, y + 16, 16, unlocked ? MC.ink : MC.inkSoft, 'left', 'middle');
      const oreName = ore ? ore.name : v.ore;
      if (unlocked) {
        this._text(ctx, oreName + ' · 每秒 +' + ms.ratePerSec(v.id).toFixed(2) + ' · 耗 ' + v.upkeep + ' 魔晶/秒',
          V.x + 14, y + 36, 12, active ? MC.jade : MC.inkSoft, 'left', 'middle');
      } else {
        this._text(ctx, oreName + ' · 解锁后每秒 +' + ms.ratePerSec(v.id).toFixed(2),
          V.x + 14, y + 36, 12, MC.inkSoft, 'left', 'middle');
      }
      const b = { x: V.x + V.w - L.btn.w - 12, y: y + (V.h - L.btn.h) / 2, w: L.btn.w, h: L.btn.h };
      if (unlocked) {
        // 新UI：开采开关(switch)，停采时半透明
        const sw = this._img('magicui/switch');
        if (sw) {
          const sh = 24, swW = Math.round(sh * sw.width / sw.height);
          ctx.save();
          ctx.globalAlpha = active ? 1 : 0.42;
          ctx.drawImage(sw, b.x - swW - 8, y + (V.h - sh) / 2, swW, sh);
          ctx.restore();
        }
        this._button(ctx, b, active ? '停止' : '开采', true);
      } else {
        this._button(ctx, b, '解锁 ' + v.unlockCost, this._mana() >= v.unlockCost);
      }
    });
    const P = L.pick;
    const pick = ms.pick();
    const next = ms.nextPick();
    this._rowCard(ctx, P.x, P.y, P.w, P.h);
    this._text(ctx, '镐子 · ' + pick.name + '  Lv.' + pick.tier, P.x + 18, P.y + 30,
      P.fontSize, MC.ink, 'left', 'middle');
    this._text(ctx, '全局产出 ×' + pick.mult, P.x + 18, P.y + 62, 15, MC.inkSoft, 'left', 'middle');
    this._text(ctx, next ? ('升级 → ' + next.name + ' ×' + next.mult + ' · ' + next.cost + ' 魔晶')
      : '已是最高档', P.x + 18, P.y + 94, 14, MC.gold, 'left', 'middle');
    if (next) {
      const b = { x: P.x + P.w - L.btn.w - 12, y: P.y + (P.h - L.btn.h) / 2, w: L.btn.w, h: L.btn.h };
      this._button(ctx, b, '升镐', this._mana() >= next.cost);
    }
    this._text(ctx, '开采中 ' + ms.activeCount() + ' 条 · 每秒总耗 ' + ms.totalUpkeep().toFixed(2)
      + ' 魔晶' + (ms.isStalled() ? ' · 魔晶耗尽已停采' : '') + ' · 库存条点一下 3 份精炼 1 份下一阶',
      L.footer.x, L.footer.y, L.footer.fontSize,
      ms.isStalled() ? MC.cinnabar : MC.inkSoft, 'center', 'middle');
  }

  // ---------- 魔器坊 ----------
  _craftList(cs) {
    if (this.craftTab === 'mat') return cs.matRecipes();
    if (this.craftTab === 'common') return cs.commonRecipes();
    return cs.recipes();
  }

  // 把秒数格式化成玩家看得懂的时间(天/时/分)
  _fmtCraftTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return d + ' 天 ' + h + ' 时';
    if (h > 0) return h + ' 时 ' + m + ' 分';
    return m + ' 分';
  }

  // 配方消耗拆成短词，再自动折成两行，避免长文案冲出卡片
  _costLines(r) {
    const cs = this._craftSys();
    const gs = this._gardenSys();
    const ms = this._mineSys();
    const tokens = [];
    Object.keys(r.mats || {}).forEach((k) => {
      const md = cs ? cs.matDef(k) : null;
      tokens.push((md ? md.name : k) + '×' + r.mats[k]);
    });
    Object.keys(r.cosmetics || {}).forEach((k) => {
      const cd = cs ? cs.itemDef(k) : null;
      tokens.push((cd ? cd.name : k) + '×' + r.cosmetics[k]);
    });
    Object.keys(r.plants || {}).forEach((k) => {
      const sp = gs && gs.species ? gs.species(k) : null;
      tokens.push((sp ? sp.name : k) + '×' + r.plants[k]);
    });
    Object.keys(r.ores || {}).forEach((k) => {
      const o = ms && ms.ore ? ms.ore(k) : null;
      tokens.push((o ? o.name : k) + '×' + r.ores[k]);
    });
    const w = r.world || {};
    Object.keys(w.crops || {}).forEach((k) => {
      tokens.push((cs ? cs._worldLabel('crop', k) : k) + '×' + w.crops[k]);
    });
    Object.keys(w.mats || {}).forEach((k) => {
      tokens.push((cs ? cs._worldLabel('mat', k) : k) + '×' + w.mats[k]);
    });
    Object.keys(w.refined || {}).forEach((k) => {
      tokens.push((cs ? cs._worldLabel('refined', k) : k) + '×' + w.refined[k]);
    });
    if (r.stones > 0) tokens.push(MAGIC_CONFIG.CURRENCY_NAME + r.stones);
    const lines = [''];
    tokens.forEach((t) => {
      const cur = lines[lines.length - 1];
      const next = cur ? cur + ' ' + t : t;
      if (next.length > 26 && cur) lines.push(t);
      else lines[lines.length - 1] = next;
    });
    if (lines.length > 2) {
      const rest = lines.slice(1).join(' ');
      lines.length = 1;
      lines.push(rest.length > 28 ? rest.slice(0, 27) + '…' : rest);
    }
    return [lines[0] || '', lines[1] || ''];
  }

  _drawCraftPanel(ctx) {
    const L = ML.craft;
    const cs = this._craftSys();
    let sub = cs ? ('炉位 ' + cs.maxJobs() + '/' + (cs.baseJobs() + cs.adJobsMax())
      + ' · 成品 ' + cs.totalCrafted() + ' · 速度 +' + Math.round(cs.speedBonus()) + '%')
      : '系统未就绪';
    if (cs && cs.isBusy()) {
      const job = cs.activeJob();
      const rec = job ? cs.recipe(job.id) : null;
      sub = '炉中 ' + cs.jobsCount() + '/' + cs.maxJobs() + ' 炉 · 最近：'
        + (rec ? rec.name : '魔器') + ' ' + Math.round(cs.jobProgress() * 100)
        + '% · 剩 ' + this._fmtCraftTime(cs.jobRemaining());
    }
    this._panelFrame(ctx, L, '魔器坊', sub);
    if (!cs) return;
    // 分页：成品 / 魔材 / 器胚
    const T = L.tabs;
    const tabDefs = [['final', T.items[0]], ['mat', T.items[1]], ['common', T.items[2]]];
    const tw = T.w / tabDefs.length;
    tabDefs.forEach((td, i) => {
      const r = { x: T.x + i * tw, y: T.y, w: tw - 6, h: T.h };
      const on = this.craftTab === td[0];
      this._rowCard(ctx, r.x, r.y, r.w, r.h, on);
      this._text(ctx, td[1], r.x + r.w / 2, r.y + r.h / 2 + 1, T.fontSize,
        on ? MC.gold : MC.inkSoft, 'center', 'middle');
    });
    // 炉位条：4 个炉位，前 2 个免费，后 2 个看广告逐个解锁
    const SL = L.slots;
    const slotCount = cs.baseJobs() + cs.adJobsMax();
    const sgap = SL.gap || 6;
    const sw = (SL.w - sgap * (slotCount - 1)) / slotCount;
    for (let i = 0; i < slotCount; i++) {
      const sx = SL.x + i * (sw + sgap);
      const open = i < cs.maxJobs();
      this._rowCard(ctx, sx, SL.y, sw, SL.h, !open);
      let stxt;
      if (open) stxt = '炉位' + (i + 1) + (i < cs.baseJobs() ? ' · 免费' : ' · 已解锁');
      else stxt = '炉位' + (i + 1) + ' · 看广告解锁';
      this._text(ctx, stxt, sx + sw / 2, SL.y + SL.h / 2 + 1, SL.fontSize,
        open ? MC.inkSoft : MC.gold, 'center', 'middle');
    }
    const R = L.list;
    const list = this._craftList(cs);
    list.forEach((r, i) => {
      const y = R.y + i * (R.rowH + R.gap);
      const un = cs.unlockState(r.id);
      const can = cs.canCraft(r.id);
      const qi = cs.queuedIndex(r.id);
      this._rowCard(ctx, R.x, y, R.w, R.rowH, un.unlocked);
      const itemDef = r.item ? cs.itemDef(r.item) : null;
      const iconKey = r.icon || (itemDef ? itemDef.icon : '');
      const matDef = r.kind === 'mat' ? (MAGIC_CRAFT_CONFIG.MATS.find((m) => m.key === r.id) || null) : null;
      const fallbackKey = r.fallback || (matDef && matDef.fallback) || (itemDef && itemDef.fallbackIcon);
      const img = iconKey ? this._img(iconKey, fallbackKey) : null;
      const ic = 40;
      const ix = R.x + 12, iy = y + 7;
      if (img) {
        ctx.drawImage(img, ix, iy, ic, ic);
      } else {
        this._medallion(ctx, ix + ic / 2, iy + ic / 2, ic,
          ITEM_GLYPH[r.id] || (r.kind === 'mat' ? '材' : (r.kind === 'common' ? '胚' : '⚒️')));
      }
      this._text(ctx, r.name, R.x + 62, y + 18, R.fontSize, un.unlocked ? MC.ink : MC.inkSoft,
        'left', 'middle');
      let tag = r.line === 'garden' ? '魔药' : '魔矿';
      if (r.kind === 'mat') tag = 'T' + r.tier + '·' + tag;
      else if (r.kind === 'common') tag = '器胚';
      this._text(ctx, tag, R.x + R.w - L.btn.w - 24, y + 18, 12, MC.inkSoft, 'right', 'middle');
      let subText;
      if (!un.unlocked) {
        subText = '需「' + this._catName(un.needCat) + '」· ' + un.needRebirths + ' 次闭关';
      } else {
        subText = '耗时 ' + this._fmtCraftTime(cs.craftSeconds(r.id));
      }
      this._text(ctx, subText, R.x + 62, y + 39, R.subFS, un.unlocked ? MC.gold : MC.inkSoft, 'left', 'middle');
      const cl = this._costLines(r);
      this._text(ctx, cl[0], R.x + 62, y + 56, 11, MC.inkSoft, 'left', 'middle');
      if (cl[1]) this._text(ctx, cl[1], R.x + 62, y + 71, 11, MC.inkSoft, 'left', 'middle');
      const b = { x: R.x + R.w - L.btn.w - 12, y: y + (R.rowH - L.btn.h) / 2,
        w: L.btn.w, h: L.btn.h };
      let label = r.kind === 'mat' ? '炼材' : (r.kind === 'common' ? '炼胚' : '炼制');
      if (!un.unlocked) label = '未解锁';
      else if (qi >= 0) label = '在炼';
      else if (cs.isFull()) label = '炉满';
      else if (!can.ok) label = '缺料';
      this._button(ctx, b, label, un.unlocked && can.ok);
    });
    // 底部提示拆两行：定宽单行在 672 卡片内会左右出格（字体加宽后更明显）
    this._text(ctx, '开炉即扣材料与魔晶 · 基础 ' + cs.baseJobs() + ' 炉 + 看广告解锁 '
      + cs.adJobsMax() + ' 炉 = ' + (cs.baseJobs() + cs.adJobsMax()) + ' 炉同时炼',
      L.footer.x, L.footer.y - 10, L.footer.fontSize, MC.inkSoft, 'center', 'middle');
    this._text(ctx, '离线也在炼；魔材与器胚继续向上合成，成品到主庭院格位装备后生效',
      L.footer.x, L.footer.y + 10, L.footer.fontSize, MC.inkSoft, 'center', 'middle');
  }

  _catName(type) {
    const m = this.magicSys;
    const c = m && m.catData ? m.catData(type) : null;
    return c ? c.name : '魔法猫';
  }

  // ---------- 魔法研习 ----------
  _drawResearchPanel(ctx) {
    const L = ML.research;
    const rs = this._researchSys();
    const lv = rs ? rs.nodes().reduce((s, n) => s + rs.getLevel(n.id), 0) : 0;
    const max = rs ? rs.nodes().reduce((s, n) => s + n.maxLevel, 0) : 0;
    this._panelFrame(ctx, L, '魔法研习',
      '魔晶 ' + fmtBtn(this._mana()) + ' · 已参悟 ' + lv + ' / ' + max + ' 级（永久保留）');
    if (!rs) return;
    const R = L.list;
    rs.nodes().forEach((n, i) => {
      const y = R.y + i * (R.rowH + R.gap);
      const lvv = rs.getLevel(n.id);
      const maxed = rs.isMaxed(n.id);
      const cost = rs.getCost(n.id);
      const can = rs.canUpgrade(n.id);
      this._rowCard(ctx, R.x, y, R.w, R.rowH, lvv > 0);
      this._text(ctx, n.name, R.x + 18, y + 26, R.fontSize, MC.ink, 'left', 'middle');
      this._text(ctx, 'Lv.' + lvv + ' / ' + n.maxLevel, R.x + R.w - L.btn.w - 26, y + 26,
        14, lvv > 0 ? MC.gold : MC.inkSoft, 'right', 'middle');
      this._text(ctx, '当前：' + (lvv > 0 ? rs.effectText(n.id) : '尚未参悟'), R.x + 18, y + 54,
        R.subFS, lvv > 0 ? MC.jade : MC.inkSoft, 'left', 'middle');
      this._text(ctx, '下一级：' + (maxed ? '已满级' : rs.nextText(n.id)), R.x + 18, y + 74,
        R.subFS, MC.inkSoft, 'left', 'middle');
      const b = { x: R.x + R.w - L.btn.w - 12, y: y + (R.rowH - L.btn.h) / 2,
        w: L.btn.w, h: L.btn.h };
      this._button(ctx, b, maxed ? '圆满' : (fmtBtn(cost) + ' 参悟'), can);
    });
    this._text(ctx, '参悟消耗魔晶 · 等级永久保留 · 与法力树同口径直接相加',
      L.footer.x, L.footer.y, L.footer.fontSize, MC.inkSoft, 'center', 'middle');
  }

  // ---------- 试炼 ----------
  _fmtDuration(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const hh = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (hh > 0) return hh + ' 时 ' + m + ' 分';
    return m + ' 分';
  }

  _drawTrialPanel(ctx) {
    const L = ML.trial;
    const es = this._trialSys();
    this._panelFrame(ctx, L, '试炼',
      es ? ('产量 +' + Math.round(es.yieldBonus()) + '% · 品质 +' + Math.round(es.qualityBonus()) + '%')
        : '系统未就绪');
    if (!es) return;
    const R = L.list;
    es.routes().forEach((route, i) => {
      const y = R.y + i * (R.rowH + R.gap);
      const active = es.isActive(route.id);
      const done = es.isDone(route.id);
      const open = es.routeUnlocked(route.id);
      const reward = active ? es.state.runs[route.id].reward : es.computeReward(route.id);
      this._rowCard(ctx, R.x, y, R.w, R.rowH, active);
      this._text(ctx, (TRIAL_GLYPH[route.id] || '🧭') + ' ' + route.name, R.x + 20, y + 32,
        R.fontSize, MC.ink, 'left', 'middle');
      const req = '需「' + this._catName(route.catType) + '」· ' + route.hours + ' 小时';
      this._text(ctx, open ? req : req + '（未请到）', R.x + 20, y + 66, R.subFS,
        open ? MC.inkSoft : MC.cinnabar, 'left', 'middle');
      this._text(ctx, '可带回：' + es.rewardText(reward), R.x + 20, y + 100, R.subFS,
        MC.jade, 'left', 'middle');
      if (active) {
        const left = es.remaining(route.id);
        this._text(ctx, done ? '已归，可领取' : ('路上 · 剩 ' + this._fmtDuration(left)),
          R.x + 20, y + 136, 15, done ? MC.gold : MC.inkSoft, 'left', 'middle');
        const run = es.state.runs[route.id];
        const total = Math.max(1, run.duration || 1);
        const p = Math.max(0, Math.min(1, 1 - left / total));
        const bx = R.x + 20, bw = R.w - 40, by = y + 164, bh = 6;
        // 新UI：星轨进度条(magicui/progress)做轨道，内芯按进度填色；缺图回退细圆角条
        const prog = this._img('magicui/progress');
        if (prog) {
          const ph = 22, py = by + bh / 2 - ph / 2;
          this._nineSlice(ctx, prog, bx - 6, py, bw + 12, ph,
            Math.round(prog.width * 0.22), Math.round(prog.height * 0.45));
          const ix = bx + 10, iw = Math.max(2, (bw - 20) * p);
          ctx.fillStyle = done ? MC.gold : MC.jade;
          this._roundRect(ctx, ix, py + 7, iw, ph - 14, (ph - 14) / 2);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(10,6,18,0.45)';
          this._roundRect(ctx, bx, by, bw, bh, bh / 2);
          ctx.fill();
          ctx.fillStyle = done ? MC.gold : MC.jade;
          this._roundRect(ctx, bx, by, Math.max(2, bw * p), bh, bh / 2);
          ctx.fill();
        }
      } else {
        this._text(ctx, '预计时长 ' + this._fmtDuration(es.durationSeconds(route.id))
          + ' · 奖励出发即定(吃法力树与魔研)', R.x + 20, y + 136, 14, MC.inkSoft, 'left', 'middle');
      }
      const b = { x: R.x + R.w - L.btn.w - 12, y: y + (R.rowH - L.btn.h) / 2,
        w: L.btn.w, h: L.btn.h };
      const enabled = active ? done : open;
      this._button(ctx, b, active ? (done ? '领取' : '路上') : '出发', enabled);
    });
    this._text(ctx, '三条试炼可同时进行 · 离线也在走 · 魔晶与魔材归来入库',
      L.footer.x, L.footer.y, L.footer.fontSize, MC.inkSoft, 'center', 'middle');
  }

  // ============================================================
  // 交互
  // ============================================================
  handleTouch(x, y) {
    if (this.opening) { this._handleOpeningTouch(x, y); return; }
    if (this.tab) { this._handlePanelTouch(x, y); return; }
    if (hitRect(x, y, ML.back)) { this.switchScene('MainScene'); return; }
    if (hitRect(x, y, ML.researchBtn)) { this.tab = 'research'; return; }
    if (hitRect(x, y, ML.explore)) { this.tab = 'trial'; return; }
    if (this._hitEntry(x, y)) return;
    // 猫咪卡片整卡点击 = 请 1 只
    const L = ML.list;
    MAGIC_CONFIG.CATS.forEach((cat, i) => {
      if (!hitRect(x, y, { x: L.x, y: L.startY + i * L.step, w: L.w, h: L.h })) return;
      const res = this.magicSys ? this.magicSys.tryPurchaseCat(cat.type, 1) : false;
      if (!res) { this._showTip('猫草不够，先回庭院攒一攒'); return; }
      this.floats.push({
        text: cat.name + ' ×' + res.bought, x: L.x + 200, y: L.startY + i * L.step + 10, t: 0, max: 1.1,
      });
      if (this._gm() && this._gm().analytics) this._gm().analytics.track('magic_cat_buy', { type: cat.type, cost: res.cost });
    });
  }

  _handlePanelTouch(x, y) {
    if (this.tab === 'garden') this._handleGardenTouch(x, y);
    else if (this.tab === 'mine') this._handleMineTouch(x, y);
    else if (this.tab === 'craft') this._handleCraftTouch(x, y);
    else if (this.tab === 'research') this._handleResearchTouch(x, y);
    else if (this.tab === 'trial') this._handleTrialTouch(x, y);
  }

  _handleGardenTouch(x, y) {
    const L = ML.garden;
    if (hitRect(x, y, L.close)) { this.tab = null; return; }
    const gs = this._gardenSys();
    if (!gs) return;
    const P = L.plots;
    for (let i = 0; i < gs.plotCount(); i++) {
      const r = { x: P.x + i * (P.cellW + P.gap), y: P.y, w: P.cellW, h: P.cellH };
      if (!hitRect(x, y, r)) continue;
      const view = gs.plotView(i);
      if (view === 'empty') {
        if (!gs.plant(i, this.selectedSeed)) this._showTip('魔晶不足，付不起这株的培育费');
      } else if (view === 'ready') {
        const res = gs.harvest(i);
        if (res) {
          this.floats.push({ text: '+' + res.count + ' ' + res.name, x: r.x + r.w / 2, y: r.y + 4,
            t: 0, max: 1.4, color: MC.jade });
        }
      } else {
        this._showTip(gs.plotPaused(i) ? '魔晶耗尽，已停耕(补足魔晶自动续长)' : '还没熟，再等等');
      }
      return;
    }
    // 库存条：8 格(4 列 × 2 行)，点一格 = 同系内 3:1 精炼为下一阶
    const ST = L.stock;
    const cellW = ST.w / 4;
    const cellH = ST.h / 2;
    for (let i = 0; i < gs.list().length; i++) {
      const sp = gs.list()[i];
      const cx = ST.x + (i % 4) * cellW;
      const cy = ST.y + Math.floor(i / 4) * cellH;
      if (!hitRect(x, y, { x: cx, y: cy, w: cellW, h: cellH })) continue;
      const res = gs.refinePlant(sp.key);
      this._showTip(res.ok
        ? ('精炼：' + res.from.name + '×' + res.spent + ' → ' + res.to.name + '×' + res.got)
        : res.reason);
      if (res.ok) {
        this.floats.push({ text: '+' + res.got + ' ' + res.to.name, x: cx + cellW / 2,
          y: cy + 2, t: 0, max: 1.4, color: MC.gold });
      }
      return;
    }
    const S = L.seedRow;
    gs.list().forEach((sp, i) => {
      const col = i < 4 ? 0 : 1;
      const row = i % 4;
      const sx = S.x + col * (S.w + (S.colGap || 12));
      const rowY = S.y + row * S.step;
      const b = { x: sx + S.w - L.seedBtn.w - 8, y: rowY + (S.h - L.seedBtn.h) / 2,
        w: L.seedBtn.w, h: L.seedBtn.h };
      if (hitRect(x, y, b)) {
        const slot = gs.firstEmptyPlot();
        if (slot < 0) { this._showTip('四块魔田都占着'); return; }
        if (!gs.plant(slot, sp.key)) {
          this._showTip(sp.name + ' 培育费 ' + sp.plantCost + ' 魔晶，魔晶不足');
          return;
        }
        this.selectedSeed = sp.key;
        this._showTip('已播种「' + sp.name + '」· 生长中每秒耗 ' + sp.upkeep + ' 魔晶');
        return;
      }
      if (hitRect(x, y, { x: sx, y: rowY, w: S.w, h: S.h })) this.selectedSeed = sp.key;
    });
  }

  _handleMineTouch(x, y) {
    const L = ML.mine;
    if (hitRect(x, y, L.close)) { this.tab = null; return; }
    const ms = this._mineSys();
    if (!ms) return;
    const ST = L.stock;
    const cellW = ST.w / 4;
    const cellH = ST.h / 2;
    for (let i = 0; i < ms.ores().length; i++) {
      const o = ms.ores()[i];
      const cx = ST.x + (i % 4) * cellW;
      const cy = ST.y + Math.floor(i / 4) * cellH;
      if (!hitRect(x, y, { x: cx, y: cy, w: cellW, h: cellH })) continue;
      const res = ms.refineOre(o.key);
      this._showTip(res.ok
        ? ('精炼：' + res.from.name + '×' + res.spent + ' → ' + res.to.name + '×' + res.got)
        : res.reason);
      if (res.ok) {
        this.floats.push({ text: '+' + res.got + ' ' + res.to.name, x: cx + cellW / 2,
          y: cy + 2, t: 0, max: 1.4, color: MC.gold });
      }
      return;
    }
    const V = L.veins;
    for (let i = 0; i < ms.veins().length; i++) {
      const v = ms.veins()[i];
      const rowY = V.y + i * V.step;
      if (!hitRect(x, y, { x: V.x, y: rowY, w: V.w, h: V.h })) continue;
      if (ms.isVeinUnlocked(v.id)) {
        const b = { x: V.x + V.w - L.btn.w - 12, y: rowY + (V.h - L.btn.h) / 2,
          w: L.btn.w, h: L.btn.h };
        if (!hitRect(x, y, b)) return;   // 点矿脉本体不误触开采
        const res = ms.toggleVein(v.id);
        this._showTip(res.ok
          ? (res.active ? ('「' + v.name + '」开始开采 · 每秒耗 ' + v.upkeep + ' 魔晶')
            : ('「' + v.name + '」已停止开采'))
          : res.reason);
      } else {
        const res = ms.unlockVein(v.id);
        this._showTip(res.ok ? ('解锁「' + v.name + '」') : res.reason);
      }
      return;
    }
    if (hitRect(x, y, L.pick)) {
      const res = ms.upgradePick();
      this._showTip(res.ok ? ('镐子升到 Lv.' + res.tier) : res.reason);
    }
  }

  _handleCraftTouch(x, y) {
    const L = ML.craft;
    if (hitRect(x, y, L.close)) { this.tab = null; return; }
    const cs = this._craftSys();
    if (!cs) return;
    // 分页切换
    const T = L.tabs;
    if (hitRect(x, y, { x: T.x, y: T.y, w: T.w, h: T.h })) {
      const idx = Math.floor((x - T.x) / (T.w / 3));
      this.craftTab = ['final', 'mat', 'common'][Math.max(0, Math.min(2, idx))];
      return;
    }
    // 炉位条：点锁着的炉位 → 看广告解锁
    const SL = L.slots;
    if (hitRect(x, y, { x: SL.x, y: SL.y, w: SL.w, h: SL.h })) {
      const slotCount = cs.baseJobs() + cs.adJobsMax();
      const sgap = SL.gap || 6;
      const sw = (SL.w - sgap * (slotCount - 1)) / slotCount;
      const idx = Math.floor((x - SL.x) / (sw + sgap));
      const slotNo = Math.max(0, Math.min(slotCount - 1, idx));
      if (slotNo >= cs.maxJobs()) this._unlockCraftSlot(cs);
      return;
    }
    const R = L.list;
    this._craftList(cs).forEach((r, i) => {
      const rowY = R.y + i * (R.rowH + R.gap);
      const b = { x: R.x + R.w - L.btn.w - 12, y: rowY + (R.rowH - L.btn.h) / 2,
        w: L.btn.w, h: L.btn.h };
      if (!hitRect(x, y, b)) return;
      const un = cs.unlockState(r.id);
      if (!un.unlocked) {
        this._showTip('需先请到「' + this._catName(un.needCat) + '」并 ' + un.needRebirths + ' 次闭关');
        return;
      }
      if (cs.queuedIndex(r.id) >= 0) { this._showTip('「' + r.name + '」正在炉中炼制'); return; }
      if (cs.isFull()) { this._showTip('炉位已满(' + cs.maxJobs() + ' 炉同时炼)，等一炉出炉或看广告解锁更多炉位'); return; }
      const res = cs.craft(r.id);
      this._showTip(res.ok
        ? ('开炉：' + res.name + ' · 约 ' + this._fmtCraftTime(res.seconds))
        : res.reason);
    });
  }

  _handleResearchTouch(x, y) {
    const L = ML.research;
    if (hitRect(x, y, L.close)) { this.tab = null; return; }
    const rs = this._researchSys();
    if (!rs) return;
    const R = L.list;
    rs.nodes().forEach((n, i) => {
      const rowY = R.y + i * (R.rowH + R.gap);
      const b = { x: R.x + R.w - L.btn.w - 12, y: rowY + (R.rowH - L.btn.h) / 2,
        w: L.btn.w, h: L.btn.h };
      if (!hitRect(x, y, b)) return;
      const res = rs.upgrade(n.id);
      this._showTip(res.ok ? ('参悟「' + n.name + '」→ Lv.' + res.level) : res.reason);
      if (res.ok) {
        this.floats.push({ text: '✦ ' + rs.effectText(n.id), x: R.x + R.w / 2, y: rowY + 4,
          t: 0, max: 1.6, color: MC.gold });
      }
    });
  }

  _handleTrialTouch(x, y) {
    const L = ML.trial;
    if (hitRect(x, y, L.close)) { this.tab = null; return; }
    const es = this._trialSys();
    if (!es) return;
    const R = L.list;
    es.routes().forEach((route, i) => {
      const rowY = R.y + i * (R.rowH + R.gap);
      const b = { x: R.x + R.w - L.btn.w - 12, y: rowY + (R.rowH - L.btn.h) / 2,
        w: L.btn.w, h: L.btn.h };
      if (!hitRect(x, y, b)) return;
      if (es.isActive(route.id)) {
        if (!es.isDone(route.id)) {
          this._showTip('还在路上，剩 ' + this._fmtDuration(es.remaining(route.id)));
          return;
        }
        const reward = es.claim(route.id);
        if (reward) {
          this._showTip('归来：' + es.rewardText(reward));
          this.floats.push({ text: '✦ 魔晶+' + reward.stones, x: R.x + R.w / 2, y: rowY + 4,
            t: 0, max: 1.8, color: MC.gold });
        }
        return;
      }
      const res = es.start(route.id);
      this._showTip(res.ok ? (route.name + '出发 · 约 ' + this._fmtDuration(res.seconds) + '归来')
        : res.reason);
    });
  }

  _handleOpeningTouch(x, y) {
    const o = this.opening;
    if (!o) return;
    const lines = MAGIC_CONFIG.DIALOGUE_OPENING || [];
    if (o.lineT < (MAGIC_CONFIG.INTRO_MIN_SHOW || 0)) return;
    o.step++;
    o.lineT = 0;
    if (o.step >= lines.length) {
      this.opening = null;
      const gm = this._gm();
      if (gm) gm.markStorySeen(MAGIC_CONFIG.OPENING_FLAG);
    }
  }

  _maybeOpenOpening() {
    const gm = this._gm();
    if (!gm) return;
    if (gm.storySeen && gm.storySeen[MAGIC_CONFIG.OPENING_FLAG]) return;
    this.opening = { t: 0, step: 0, lineT: 0 };
  }

  _showTip(text) { this.tip = { text, t: 2.2, max: 2.2 }; }

  // ============================================================
  // 绘制基础工具
  // ============================================================
  _drawFloats(ctx) {
    this.floats.forEach((f) => {
      const k = f.t / f.max;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - k);
      this._text(ctx, f.text, f.x, f.y - 30 * k, 20, f.color || MC.jade, 'center', 'middle');
      ctx.restore();
    });
  }

  _drawTip(ctx, text) {
    const y = 1130;
    ctx.font = fontPx(18) + 'px ' + FONT_TABLE.body;
    const w = Math.min(660, ctx.measureText(text).width + 48);
    // 新UI：猫尾气泡(bubble)做提示底，缺图回退夜紫圆角条
    const bubble = this._img('magicui/bubble');
    if (bubble) {
      ctx.drawImage(bubble, DESIGN_W / 2 - w / 2 - 22, y - 42, w + 44, 84);
      this._text(ctx, text, DESIGN_W / 2, y + 1, 18, MC.cardInk, 'center', 'middle');
      return;
    }
    ctx.fillStyle = 'rgba(18,10,30,0.92)';
    this._roundRect(ctx, DESIGN_W / 2 - w / 2, y - 26, w, 52, 26);
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(233,196,106,0.7)';
    ctx.stroke();
    this._text(ctx, text, DESIGN_W / 2, y + 1, 18, '#FFF4E2', 'center', 'middle');
  }

  _drawOpening(ctx, images) {
    const lines = MAGIC_CONFIG.DIALOGUE_OPENING || [];
    const o = this.opening;
    if (!o) return;
    const idx = Math.min(o.step, Math.max(0, lines.length - 1));
    ctx.fillStyle = 'rgba(10,6,18,0.92)';
    vp.fillFull(ctx);
    // 黑魔法喵立绘：缺图用 emoji 圆底
    const px = 360, py = 360, pr = 150;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(181,139,255,0.22)';
    ctx.fill();
    // 引路人立绘：有图用见习魔法喵，缺图退回黑心 emoji
    const guide = this._img(MAGIC_CONFIG.CATS[0].img);
    const bob = 4 * Math.sin(o.t * 2.2);
    if (guide) {
      ctx.drawImage(guide, px - pr, py - pr + bob, pr * 2, pr * 2);
    } else {
      this._text(ctx, '🖤', px, py + bob, 110, MC.ink, 'center', 'middle');
    }
    this._text(ctx, MAGIC_CONFIG.OPENING_NAME, 360, 540, 24, MC.gold, 'center', 'middle');
    // 对话栏
    const c = { x: 56, y: 620, w: 608, h: 260 };
    ctx.fillStyle = MC.card;
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 20);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#7A4FB0';
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 20);
    ctx.stroke();
    ctx.font = fontPx(22) + 'px ' + FONT_TABLE.body;
    const wrap = this._wrapText(ctx, lines[idx] || '', 520, 4);
    const gap = 36;
    const startY = c.y + c.h / 2 - (wrap.length - 1) * gap / 2;
    wrap.forEach((ln, k) => {
      this._text(ctx, ln, 360, startY + k * gap, 22, MC.cardInk, 'center', 'middle');
    });
    this._text(ctx, '第 ' + (idx + 1) + ' / ' + lines.length + ' 句', 360, c.y + c.h + 36, 15,
      MC.inkSoft, 'center', 'middle');
    if (o.lineT >= (MAGIC_CONFIG.INTRO_MIN_SHOW || 0)) {
      const pulse = 0.6 + 0.4 * Math.sin(o.t * 5);
      ctx.globalAlpha = pulse;
      this._text(ctx, '点击对话栏继续 ▸', 360, c.y + c.h + 66, 16, MC.jade, 'center', 'middle');
      ctx.globalAlpha = 1;
    }
  }

  // 深色半透明卡片(面板内行)
  _rowCard(ctx, x, y, w, h, active) {
    ctx.fillStyle = 'rgba(255,250,240,0.10)';
    this._roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.lineWidth = active ? 2 : 1.4;
    ctx.strokeStyle = active ? MC.gold : 'rgba(190,160,240,0.30)';
    this._roundRect(ctx, x, y, w, h, 12);
    ctx.stroke();
  }

  // 按钮：新UI 可用用 btn_long(奶油猫耳条) / 不可用 btn_long_secondary(浅紫条)；缺图回退旧深紫按钮
  _button(ctx, r, label, enabled) {
    const art = this._img(enabled ? 'magicui/btn_long' : 'magicui/btn_long_secondary');
    if (art) {
      this._nineSlice(ctx, art, r.x, r.y, r.w, r.h,
        Math.round(art.width * 0.3), Math.round(art.height * 0.42));
      this._text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 1, 17,
        enabled ? MC.cardInk : 'rgba(90,70,120,0.72)', 'center', 'middle');
      return;
    }
    ctx.fillStyle = enabled ? MC.btn : MC.btnOff;
    this._roundRect(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = enabled ? MC.gold : 'rgba(190,160,240,0.22)';
    this._roundRect(ctx, r.x, r.y, r.w, r.h, 10);
    ctx.stroke();
    this._text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 1, 17,
      enabled ? MC.btnText : MC.btnOffText, 'center', 'middle');
  }

  // 圆形魔光徽记(图标占位)
  _medallion(ctx, cx, cy, size, glyph) {
    // 圆形徽记底：羊皮纸圆钮(缺图时退回纯代码圆底)
    const ring = this._img('magicui/btn_round');
    if (ring) {
      const d = size + 8;
      ctx.drawImage(ring, cx - d / 2, cy - d / 2, d, d);
      this._text(ctx, glyph, cx, cy + 1, size * 0.58, MC.cardInk, 'center', 'middle');
      return;
    }
    const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, size / 2 + 4);
    halo.addColorStop(0, 'rgba(181,139,255,0.42)');
    halo.addColorStop(1, 'rgba(181,139,255,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2 + 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(181,139,255,0.16)';
    ctx.fill();
    this._text(ctx, glyph, cx, cy + 1, size * 0.62, MC.ink, 'center', 'middle');
  }

  _text(ctx, text, x, y, size, color, align, base, family) {
    ctx.font = fontPx(size) + 'px ' + (family || FONT_TABLE.body);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = base || 'middle';
    ctx.fillText(text, x, y);
  }

  // 九宫格拉伸：四角/四边按 inset 固定，中间横向纵向拉伸(面板皮)
  _nineSlice(ctx, img, x, y, w, h, insetX, insetY) {
    const iw = img.width, ih = img.height;
    const ix = Math.max(1, Math.min(insetX, iw / 2 - 1));
    const iy = Math.max(1, Math.min(insetY, ih / 2 - 1));
    const dx = Math.min(ix * (w / iw), w / 2);
    const dy = Math.min(iy * (h / ih), h / 2);
    const sx = [0, ix, iw - ix], sw = [ix, iw - ix * 2, ix];
    const sy = [0, iy, ih - iy], sh = [iy, ih - iy * 2, iy];
    const tx2 = [x, x + dx, x + w - dx], tw = [dx, w - dx * 2, dx];
    const ty2 = [y, y + dy, y + h - dy], th = [dy, h - dy * 2, dy];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (sw[c] <= 0 || sh[r] <= 0) continue;
        ctx.drawImage(img, sx[c], sy[r], sw[c], sh[r], tx2[c], ty2[r], tw[c], th[r]);
      }
    }
  }

  _roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  _wrapText(ctx, text, maxW, maxLines) {
    const out = [];
    let line = '';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ctx.measureText(line + ch).width > maxW) {
        out.push(line);
        line = ch;
        if (out.length >= maxLines) break;
      } else {
        line += ch;
      }
    }
    if (line && out.length < maxLines) out.push(line);
    return out;
  }
}

module.exports = { MagicScene };
