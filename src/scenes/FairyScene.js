// 喵仙界场景 (FairyScene.js) —— 第一个转生世界
// ------------------------------------------------------------
// 隔离原则：
//   · 场景/数据/资源全部独立：图片走 fairy 子包(loadFairyAssets)，数据走 FairySystem，
//     不读写主世界的 CATS / 猫咪数量，只共用「猫草」这一种通用货币
//   · 首版只做：云海背景 + 5 只仙界猫 + 猫草/灵石 + 返回庭院
//   · 天赋树待制作；本场景不放置未完成的假入口
// 视觉：宣纸奶油底 + 淡墨细边 + 青绿山水 + 朱砂点睛 + 淡金云纹（仙界新一套按钮/UI）
// 布局/数值：config.js 的 FAIRY_LAYOUT / FAIRY_CONFIG / FAIRY_COLORS
// ============================================================
const { DESIGN_W, DESIGN_H, FAIRY_CONFIG, FAIRY_COLORS: FC, FAIRY_LAYOUT: FL,
  LAYOUT_REBIRTH_INTRO, fontPx,
  FAIRY_GARDEN_CONFIG, FAIRY_MINE_CONFIG, FAIRY_CRAFT_CONFIG,
  LAYOUT_FAIRY_GARDEN, LAYOUT_FAIRY_MINE, LAYOUT_FAIRY_CRAFT,
  LAYOUT_FAIRY_RESEARCH, LAYOUT_FAIRY_EXPLORE, AD_CONFIG } = require('../config');
const { hitRect } = require('../input');
const { fmtBtn } = require('../format');
const { FONT_TABLE, loadFairyAssets } = require('../assets');
const { FairySystem } = require('../FairySystem');

const vp = require('../viewport');
class FairyScene {
  constructor(switchScene) {
    this.switchScene = switchScene;
    this.fairySys = FairySystem.Instance || new FairySystem(null);
    this.images = {};
    this.ready = false;
    this.loading = false;
    this.loadProgress = 0;
    this.time = 0;
    this.qty = 1;
    this.tip = null;        // { text, t, max }
    this.floats = [];       // 购猫飘字 { text, x, y, t, max, color }
    this.opening = null;    // 散修喵首次开场对话 { t, step, lineT }
    this.panX = null;       // 背景横向偏移(首次就位后固定)
    this.panMax = 0;
    this.drag = null;       // { x0, pan0 }
    this.tab = null;        // 仙界面板：null | 'garden' | 'mine' | 'craft' | 'research' | 'explore'
    this.selectedSeed = FAIRY_GARDEN_CONFIG.SPECIES[0].key; // 灵植当前选中品种
    this.craftTab = 'final'; // 灵器坊分页：'final' 成品 | 'mat' 灵材 | 'common' 器胚
    this._adPlaying = false; // 广告播放中防连点
  }

  _gm() { return this.fairySys ? this.fairySys.gm : null; }
  _gardenSys() { const gm = this._gm(); return gm ? gm.fairyGardenSys : null; }
  _mineSys() { const gm = this._gm(); return gm ? gm.fairyMineSys : null; }
  _craftSys() { const gm = this._gm(); return gm ? gm.fairyCraftSys : null; }
  _researchSys() { const gm = this._gm(); return gm ? gm.fairyResearchSys : null; }
  _exploreSys() { const gm = this._gm(); return gm ? gm.fairyExploreSys : null; }
  // 图标取用：新素材没入库前先回退到旧占位图，入库后自动切新图
  _iconImg(key, fallback) {
    const a = key ? this.images[key] : null;
    if (a && a.width) return a;
    const b = fallback ? this.images[fallback] : null;
    return b && b.width ? b : null;
  }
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
    if (!cs.canUnlockAdSlot()) {
      this.tip = { text: '炉位已全部解锁', t: 2.2, max: 2.2 };
      return;
    }
    const ad = this._adSys();
    if (!ad) {
      this.tip = { text: this._adFailText('unavailable'), t: 2.4, max: 2.4 };
      return;
    }
    if (this._adPlaying) {
      this.tip = { text: this._adFailText('busy'), t: 2.2, max: 2.2 };
      return;
    }
    this._adPlaying = true;
    ad.showRewarded(AD_CONFIG.POINT_FAIRY_SLOT, (res) => {
      this._adPlaying = false;
      if (!res || !res.ok) {
        this.tip = { text: this._adFailText(res && res.reason), t: 2.6, max: 2.6 };
        return;
      }
      const r = cs.unlockAdSlot();
      if (r.ok) {
        this.tip = { text: '已解锁炉位 ' + r.maxJobs + '，现在最多同时炼 ' + r.maxJobs + ' 炉', t: 2.8, max: 2.8 };
      }
    });
  }

  enter() {
    this.time = 0;
    this.tip = null;
    this.floats = [];
    this.drag = null;
    const gm = this._gm();
    if (gm && gm.analytics) gm.analytics.track('scene_enter', { scene: 'fairy' });
    this.qty = 1;
    this.opening = null;
    this.tab = null;
    this.drag = null;
    // 从重开拦截「去处理」跳进来时，直接打开对应面板
    if (gm && gm.pendingWorldTab && gm.pendingWorldTab.scene === 'fairy') {
      this.tab = gm.pendingWorldTab.tab;
      // 图鉴点材料跳转时可指定灵器坊分页：final 成品 / mat 灵材 / common 器胚
      if (gm.pendingWorldTab.craftTab) this.craftTab = gm.pendingWorldTab.craftTab;
      gm.pendingWorldTab = null;
    }
    if (this.ready || this.loading) { this._maybeOpenOpening(); return; }
    this.loading = true;
    this.loadProgress = 0;
    loadFairyAssets((done, total) => {
      this.loadProgress = total > 0 ? done / total : 0;
    }).then((map) => {
      this.images = map || {};
      this.ready = true;
      this.loading = false;
      console.log('[fairy] 仙界资源就绪');
      this._maybeOpenOpening();
    }).catch((err) => {
      console.error('[fairy] 仙界资源加载失败，使用代码兜底:', err);
      this.ready = true;
      this.loading = false;
      this._maybeOpenOpening();
    });
  }

  exit() {
    if (this.fairySys) this.fairySys.save();
    const gm = this._gm();
    if (gm && gm.fairyGardenSys) gm.fairyGardenSys.save();
    if (gm && gm.fairyMineSys) gm.fairyMineSys.save();
    if (gm && gm.fairyCraftSys) gm.fairyCraftSys.save();
    if (gm && gm.fairyResearchSys) gm.fairyResearchSys.save();
    if (gm && gm.fairyExploreSys) gm.fairyExploreSys.save();
    this.tab = null;
    this.drag = null;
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
  draw(ctx, mainImages) {
    this._drawBackground(ctx);
    if (!this.ready) {
      this._drawLoading(ctx);
      return;
    }
    this._drawTitle(ctx);
    this._drawCurrencies(ctx);
    this._drawQty(ctx);
    this._drawCatList(ctx);
    this._drawPreview(ctx);
    this._drawInfoCard(ctx);
    this._drawExploreButton(ctx);
    this._drawEntries(ctx);
    this._drawBackButton(ctx);
    this._drawHint(ctx);
    if (this.tab) this._drawPanel(ctx);
    this._drawFloats(ctx);
    if (this.tip) this._drawTip(ctx, this.tip.text);
    if (this.opening) this._drawOpening(ctx);
  }

  _drawBackground(ctx) {
    const img = this.images['scenes/fairy_wide'];
    const V = vp.getViewport();
    ctx.fillStyle = FC.bgFallback;
    vp.fillFull(ctx);
    if (img && img.width) {
      const s = DESIGN_H / img.height;
      const dw = img.width * s;
      const dh = img.height * s;
      this.panMax = Math.max(0, (dw - DESIGN_W) / 2);
      if (this.panX === null) this.panX = 0; // 初始停在画面中央的主峰/云海
      const dx = (DESIGN_W - dw) / 2 + this.panX;
      vp.drawWorldWithBands(ctx, img, dx, 0, dw, dh);
    }
    // 顶部淡纸色渐隐 + 底部压暗，保证文字/卡片可读(覆盖到可视边缘)
    const gTop = ctx.createLinearGradient(0, V.y, 0, V.y + 220);
    gTop.addColorStop(0, 'rgba(250,247,240,0.92)');
    gTop.addColorStop(1, 'rgba(250,247,240,0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(V.x, V.y, V.w, 220);
    const gBottom = ctx.createLinearGradient(0, V.y + V.h - 260, 0, V.y + V.h);
    gBottom.addColorStop(0, 'rgba(44,52,46,0)');
    gBottom.addColorStop(1, 'rgba(44,52,46,0.38)');
    ctx.fillStyle = gBottom;
    ctx.fillRect(V.x, V.y + V.h - 260, V.w, 260);
  }

  _drawLoading(ctx) {
    const c = FL.loading;
    this._text(ctx, '云海之上，仙界门开……', c.x, c.y - 40, c.fontSize, FC.ink, 'center', 'middle');
    const w = 320, h = 10, x = c.x - w / 2, y = c.y + 14;
    ctx.fillStyle = 'rgba(120,110,94,0.18)';
    this._roundRect(ctx, x, y, w, h, h / 2);
    ctx.fill();
    const p = Math.max(0.04, this.loadProgress || 0);
    ctx.fillStyle = FC.jade;
    this._roundRect(ctx, x, y, w * p, h, h / 2);
    ctx.fill();
    this._text(ctx, '正在铺开仙界画卷 · ' + Math.round(p * 100) + '%',
      c.x, y + h + 26, 16, FC.inkSoft, 'center', 'middle');
  }

  _drawTitle(ctx) {
    const t = FL.title;
    // 新UI：卷轴横幅压底(title_banner)，淡显不抢标题
    const banner = this.images['fairyui/title_banner'];
    if (banner && banner.width) {
      const bw = 400, bh = bw * banner.height / banner.width;
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.drawImage(banner, t.x - bw / 2, t.y - bh / 2, bw, bh);
      ctx.restore();
    }
    this._text(ctx, '喵仙界', t.x, t.y, t.fontSize, FC.ink, 'center', 'middle');
    // 新UI：朱砂猫爪印(seal_cat)，缺图回退朱砂「仙」方章
    const seal = this.images['fairyui/seal_cat'];
    if (seal && seal.width) {
      ctx.drawImage(seal, t.x + 68, t.y - 18, 36, 36);
    } else {
      const sx = t.x + 78, sy = t.y - 6;
      ctx.fillStyle = FC.cinnabar;
      this._roundRect(ctx, sx, sy, 26, 26, 4);
      ctx.fill();
      this._text(ctx, '仙', sx + 13, sy + 14, 17, '#FFF7EE', 'center', 'middle');
    }
    this._text(ctx, '云海之上 · 仙界猫以灵石修行', FL.subtitle.x, FL.subtitle.y,
      FL.subtitle.fontSize, FC.inkSoft, 'center', 'middle');
  }

  _drawCurrencies(ctx) {
    const gm = this._gm();
    const grass = gm ? Math.floor(gm.score || 0) : 0;
    const stones = this.fairySys ? this.fairySys.getStones() : 0;
    this._drawCurrencyChip(ctx, FL.catgrass, '猫草', fmtBtn(grass), 'fairyui/icon_grass');
    this._drawCurrencyChip(ctx, FL.stone, '灵石', fmtBtn(stones), 'fairyui/icon_stone');
  }

  _drawCurrencyChip(ctx, r, label, value, iconKey) {
    this._chipBg(ctx, r.x, r.y, r.w, r.h, true);
    let tx = r.x + 12;
    if (iconKey) {
      const img = this.images[iconKey];
      const s = 30, iy = r.y + (r.h - s) / 2;
      if (img && img.width) {
        ctx.drawImage(img, tx, iy, s, s);
      } else {
        ctx.beginPath();
        ctx.arc(tx + s / 2, iy + s / 2, s / 2, 0, Math.PI * 2);
        ctx.fillStyle = FC.jade;
        ctx.fill();
      }
      tx += s + 7;
    }
    this._text(ctx, label, tx, r.y + r.h / 2 + 1, 15, FC.inkSoft, 'left', 'middle');
    this._text(ctx, value, r.x + r.w - 12, r.y + r.h / 2 + 1, r.fontSize,
      iconKey ? FC.stoneText : FC.ink, 'right', 'middle');
  }

  _drawQty(ctx) {
    const q = FL.buyQty;
    const opts = q.options;
    const w = (q.w - q.gap * (opts.length - 1)) / opts.length;
    opts.forEach((n, i) => {
      const x = q.x + i * (w + q.gap);
      const active = this.qty === n;
      // 新UI：选中用青玉标签(tab_on)，未选中用奶油标签(tab_off)
      const art = this.images[active ? 'fairyui/tab_on' : 'fairyui/tab_off'];
      if (art && art.width) {
        this._nineH(ctx, art, x, q.y, w, q.h, Math.round(art.width * 0.28));
        this._text(ctx, '×' + n, x + w / 2, q.y + q.h / 2 + 1, q.fontSize,
          active ? '#FFF7EE' : FC.inkSoft, 'center', 'middle');
      } else {
        this._chipBg(ctx, x, q.y, w, q.h, active);
        this._text(ctx, '×' + n, x + w / 2, q.y + q.h / 2 + 1, q.fontSize,
          active ? FC.cinnabar : FC.inkSoft, 'center', 'middle');
      }
    });
    this._text(ctx, '请猫数量', q.x + q.w + 10, q.y + q.h / 2 + 1, 14, FC.inkSoft, 'left', 'middle');
  }

  _drawCatList(ctx) {
    const L = FL.list;
    const gm = this._gm();
    const grass = gm ? Math.floor(gm.score || 0) : 0;
    FAIRY_CONFIG.CATS.forEach((cat, i) => {
      const y = L.startY + i * L.step;
      const owned = this.fairySys ? this.fairySys.getCount(cat.type) : 0;
      const cost = this.fairySys ? this.fairySys.getCost(cat.type) : cat.baseCost;
      const afford = grass >= cost;
      this._catCard(ctx, L.x, y, L.w, L.h, cat, owned, cost, afford);
    });
  }

  _catCard(ctx, x, y, w, h, cat, owned, cost, afford) {
    this._paperCard(ctx, x, y, w, h, false);
    // 左侧圆形立绘(缺图用单字水墨章)
    const c = FL.card;
    this._catMedallion(ctx, x + c.iconX, y + c.iconY, c.icon, cat);
    const tx = x + c.iconX + c.icon + 14;
    // 名称 + 持有数
    this._text(ctx, cat.name, tx, y + 24, c.nameFontSize, FC.ink, 'left', 'middle');
    this._text(ctx, '×' + owned, x + w - 12, y + 24, 17, FC.inkSoft, 'right', 'middle');
    // 产出
    const income = this.fairySys ? this.fairySys.getCatIncome(cat.type) : 0;
    this._text(ctx, '每秒 +' + fmtBtn(income) + ' 灵石', tx, y + 48,
      c.subFontSize, FC.stoneText, 'left', 'middle');
    // 请一只的猫草价
    this._text(ctx, '猫草 ' + fmtBtn(cost), x + w - 12, y + 60,
      c.subFontSize + 1, afford ? FC.ink : FC.dim, 'right', 'middle');
    if (!afford) {
      // 买不起：整张卡片压一层淡白，仍可点(点了给提示)
      ctx.fillStyle = 'rgba(250,247,240,0.45)';
      this._roundRect(ctx, x, y, w, h, 10);
      ctx.fill();
    }
  }

  _catMedallion(ctx, x, y, s, cat) {
    const cx = x + s / 2, cy = y + s / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, s / 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill();
    // 仙界圆底框(宣纸圈)：有图就垫在立绘下面，没有就用纯白圆
    const ring = this.images['fairyui/btn_round'];
    if (ring && ring.width) {
      ctx.clip();
      ctx.drawImage(ring, x, y, s, s);
    }
    const img = this.images[cat.img];
    if (img && img.width) {
      ctx.clip();
      const k = Math.max(s / img.width, s / img.height);
      const dw = img.width * k, dh = img.height * k;
      ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    } else {
      ctx.clip();
      if (ctx.createRadialGradient) {
        const g = ctx.createRadialGradient(cx - 6, cy - 8, 2, cx, cy, s / 2);
        g.addColorStop(0, 'rgba(214,232,220,0.95)');
        g.addColorStop(1, 'rgba(150,182,164,0.75)');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = 'rgba(150,182,164,0.85)';
      }
      ctx.fillRect(x, y, s, s);
      this._text(ctx, cat.glyph, cx, cy + 1, s * 0.42, '#FFF9F0', 'center', 'middle');
    }
    ctx.restore();
    // 淡墨细圈
    ctx.beginPath();
    ctx.arc(cx, cy, s / 2, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = FC.borderLight;
    ctx.stroke();
  }

  _drawPreview(ctx) {
    const r = FL.preview;
    const cat = this.fairySys ? this.fairySys.topCat() : FAIRY_CONFIG.CATS[0];
    if (!cat) return;
    const cx = r.x + r.w / 2;
    const bob = Math.sin(this.time * 1.5) * 5;
    // 云台：淡墨椭圆 + 淡金圈(用缩放圆弧画椭圆，兼容不支持 ellipse 的旧画布)
    this._ellipse(ctx, cx, r.y + r.h - 24, 116, 20, 'rgba(255,255,255,0.58)');
    this._ellipse(ctx, cx, r.y + r.h - 24, 82, 12, 'rgba(201,162,39,0.18)');
    // 立绘：优先图，缺图用单字水墨章(不挡住信息)
    const img = this.images[cat.img];
    const size = 236;
    if (img && img.width) {
      const k = Math.min(size / img.width, size / img.height);
      const dw = img.width * k, dh = img.height * k;
      const dx = cx - dw / 2, dy = r.y + r.h - 36 - dh + bob;
      ctx.save();
      ctx.shadowColor = 'rgba(90,80,66,0.22)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    } else {
      this._catMedallion(ctx, cx - size / 2, r.y + r.h - 36 - size + bob, size, cat);
    }
    this._text(ctx, '镇守云台 · ' + cat.name, cx, r.y + r.h + 2, 16, FC.ink, 'center', 'middle');
  }

  _drawInfoCard(ctx) {
    const r = FL.infoCard;
    this._inkPanel(ctx, r.x, r.y, r.w, r.h);
    const income = this.fairySys ? this.fairySys.getIncomePerSecond() : 0;
    const total = (this.fairySys ? this.fairySys.catList() : []).reduce(
      (n, c) => n + (this.fairySys.getCount(c.type) || 0), 0);
    this._text(ctx, '本周目', r.x + 18, r.y + 26, 15, FC.inkSoft, 'left', 'middle');
    this._text(ctx, fmtBtn(income) + ' 灵石 / 秒', r.x + r.w - 18, r.y + 26, 22,
      FC.stoneText, 'right', 'middle');
    this._text(ctx, '仙界猫 ' + total + ' 只', r.x + 18, r.y + 60, 16, FC.ink, 'left', 'middle');
    this._text(ctx, '天赋树 · 待开启', r.x + r.w - 18, r.y + 60, 16, FC.inkSoft, 'right', 'middle');
    // 分隔线
    ctx.beginPath();
    ctx.moveTo(r.x + 18, r.y + 82);
    ctx.lineTo(r.x + r.w - 18, r.y + 82);
    ctx.lineWidth = 1;
    ctx.strokeStyle = FC.borderLight;
    ctx.stroke();
    this._wrapText(ctx, '仙界猫用猫草请；灵石留在仙界，闭店后猫与灵石归于云海。',
      r.x + 18, r.y + 98, r.w - 36, 22, r.fontSize, FC.inkSoft, 2);
  }

  _drawBackButton(ctx) {
    const r = FL.back;
    this._chipBg(ctx, r.x, r.y, r.w, r.h, true);
    // 新UI：云门(gate) 当返回门印，缺图回退朱砂「返」章
    const gate = this.images['fairyui/gate'];
    let tx = r.x + 52;
    if (gate && gate.width) {
      const s = Math.min(r.h - 8, 46);
      ctx.drawImage(gate, r.x + 10, r.y + (r.h - s) / 2, s, s);
      tx = r.x + 10 + s + 8;
    } else {
      ctx.fillStyle = FC.cinnabar;
      this._roundRect(ctx, r.x + 14, r.y + r.h / 2 - 13, 26, 26, 5);
      ctx.fill();
      this._text(ctx, '返', r.x + 27, r.y + r.h / 2 + 1, 17, '#FFF7EE', 'center', 'middle');
    }
    this._text(ctx, '回庭院', tx, r.y + r.h / 2 + 1, r.fontSize, FC.ink, 'left', 'middle');
  }

  _drawHint(ctx) {
    this._text(ctx, '左右拖动看云海 · 点击左侧卡片请猫', FL.hint.x, FL.hint.y,
      FL.hint.fontSize, 'rgba(250,247,240,0.88)', 'center', 'middle');
  }

  // 仙途历练入口(右侧信息卡下方)：显示进行中的条数与最快归期
  _drawExploreButton(ctx) {
    const r = FL.explore;
    const es = this._exploreSys();
    this._paperCard(ctx, r.x, r.y, r.w, r.h, true);
    let running = 0;
    let minLeft = Infinity;
    let claimable = 0;
    if (es) {
      es.routes().forEach((route) => {
        if (es.isDone(route.id)) claimable += 1;
        if (es.isActive(route.id)) {
          running += 1;
          minLeft = Math.min(minLeft, es.remaining(route.id));
        }
      });
    }
    this._text(ctx, '仙途历练', r.x + 20, r.y + 34, r.fontSize, FC.ink, 'left', 'middle');
    let sub = '散修 / 丹修 / 大弟子 · 带回灵石与灵材';
    if (running > 0) {
      const hh = Math.floor(minLeft / 3600);
      const mm = Math.floor((minLeft % 3600) / 60);
      sub = running + ' 人历练中 · 最快 ' + (hh > 0 ? hh + ' 时 ' : '') + mm + ' 分归来';
    }
    this._text(ctx, sub, r.x + 20, r.y + 78, r.subFontSize, FC.inkSoft, 'left', 'middle');
    // 新UI：历练罗盘入口图标(entry_explore)，缺图回退朱砂箭头
    const exIcon = this.images['fairyui/entry_explore'];
    if (exIcon && exIcon.width) {
      const s = 64;
      ctx.drawImage(exIcon, r.x + r.w - s - 14, r.y + (r.h - s) / 2, s, s);
    } else {
      ctx.fillStyle = FC.cinnabar;
      ctx.beginPath();
      ctx.moveTo(r.x + r.w - 34, r.y + r.h / 2 - 10);
      ctx.lineTo(r.x + r.w - 22, r.y + r.h / 2);
      ctx.lineTo(r.x + r.w - 34, r.y + r.h / 2 + 10);
      ctx.closePath();
      ctx.fill();
    }
    // 可领取时右上角挂红爪印(badge_dot)
    if (claimable > 0) {
      const dot = this.images['fairyui/badge_dot'];
      if (dot && dot.width) ctx.drawImage(dot, r.x + r.w - 30, r.y + 6, 26, 26);
    }
  }

  // ============================================================
  // 仙界产线：入口(灵植 / 灵蕴 / 灵器坊) + 三块全屏面板
  //   数据全部在 FairyGardenSystem / FairyMineSystem / FairyCraftSystem，
  //   本场景只负责画与点；灵器造出后进主庭院背包，没有独立架子。
  // ============================================================
  _entryRect(i) {
    const E = FL.entries;
    const w = (E.w - E.gap * (E.items.length - 1)) / E.items.length;
    return { x: E.x + i * (w + E.gap), y: E.y, w, h: E.h };
  }

  _hitEntry(x, y) {
    const E = FL.entries;
    for (let i = 0; i < E.items.length; i++) {
      if (hitRect(x, y, this._entryRect(i))) {
        this.tab = E.items[i].id;
        return true;
      }
    }
    return false;
  }

  _drawEntries(ctx) {
    const E = FL.entries;
    E.items.forEach((it, i) => {
      const r = this._entryRect(i);
      this._paperCard(ctx, r.x, r.y, r.w, r.h, true);
      const img = this.images[it.icon];
      // 新UI：猫耳底板(entry_plate)垫在入口图标下；缺图回退旧圆形底
      const plate = this.images['fairyui/entry_plate'];
      let tx;
      if (plate && plate.width) {
        const ps = Math.min(r.h - 10, 52);
        const px = r.x + 8, py = r.y + (r.h - ps) / 2;
        ctx.drawImage(plate, px, py, ps, ps);
        if (img && img.width) {
          const s = 30;
          ctx.drawImage(img, px + (ps - s) / 2, r.y + (r.h - s) / 2, s, s);
        }
        tx = px + ps + 8;
      } else {
        const s = 34;
        const ix = r.x + 16, iy = r.y + (r.h - s) / 2;
        if (img && img.width) {
          ctx.drawImage(img, ix, iy, s, s);
        } else {
          ctx.beginPath();
          ctx.arc(ix + s / 2, iy + s / 2, s / 2, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(150,182,164,0.30)';
          ctx.fill();
        }
        tx = ix + s + 10;
      }
      this._text(ctx, it.label, tx, r.y + r.h / 2 + 1, E.fontSize, FC.ink, 'left', 'middle');
    });
  }

  _drawPanel(ctx) {
    if (this.tab === 'garden') this._drawGardenPanel(ctx);
    else if (this.tab === 'mine') this._drawMinePanel(ctx);
    else if (this.tab === 'craft') this._drawCraftPanel(ctx);
    else if (this.tab === 'research') this._drawResearchPanel(ctx);
    else if (this.tab === 'explore') this._drawExplorePanel(ctx);
  }

  _panelFrame(ctx, L, title, sub) {
    ctx.fillStyle = 'rgba(26,34,29,0.46)';
    vp.fillFull(ctx);
    const c = L.card;
    this._inkPanel(ctx, c.x, c.y, c.w, c.h);
    // 顶部题图：从新素材里取一条山水横幅，压在宣纸上做淡彩底
    const head = this.images[L.head];
    if (head && head.width) {
      const bx = c.x + 10, by = c.y + 10, bw = c.w - 20, bh = 108;
      ctx.save();
      this._roundRect(ctx, bx, by, bw, bh, 8);
      ctx.clip();
      const s = Math.max(bw / head.width, bh / head.height);
      ctx.globalAlpha = 0.55;
      ctx.drawImage(head, bx + (bw - head.width * s) / 2, by + (bh - head.height * s) / 2,
        head.width * s, head.height * s);
      ctx.restore();
      // 纸雾向下渐隐，保证标题可读
      const grd = ctx.createLinearGradient(0, by, 0, by + bh);
      grd.addColorStop(0, 'rgba(250,247,240,0.16)');
      grd.addColorStop(0.34, 'rgba(250,247,240,0.56)');
      grd.addColorStop(0.62, 'rgba(250,247,240,0.90)');
      grd.addColorStop(1, 'rgba(250,247,240,0.98)');
      ctx.fillStyle = grd;
      this._roundRect(ctx, bx, by, bw, bh, 8);
      ctx.fill();
    }
    // 左上角小印章(每个入口一枚)
    const seal = this.images[L.seal];
    if (seal && seal.width) {
      ctx.save();
      ctx.globalAlpha = 0.82;
      ctx.drawImage(seal, c.x + 30, c.y + 52, 48, 48);
      ctx.restore();
    }
    this._text(ctx, title, L.title.x, L.title.y, L.title.fontSize, FC.ink, 'center', 'middle');
    this._text(ctx, sub, L.sub.x, L.sub.y, L.sub.fontSize, FC.inkSoft, 'center', 'middle');
    const b = L.close;
    // 新UI：仙云圆钮(btn_round) + ✕；缺图回退旧胶囊按钮
    const rnd = this.images['fairyui/btn_round'];
    if (rnd && rnd.width) {
      ctx.drawImage(rnd, b.x, b.y, b.w, b.h);
      this._text(ctx, '✕', b.x + b.w / 2, b.y + b.h / 2 + 1, b.fontSize, FC.cinnabar, 'center', 'middle');
    } else {
      this._chipBg(ctx, b.x, b.y, b.w, b.h, true);
      this._text(ctx, '✕', b.x + b.w / 2, b.y + b.h / 2 + 1, b.fontSize, FC.cinnabar, 'center', 'middle');
    }
  }

  // ---------- 灵植 ----------
  _drawGardenPanel(ctx) {
    const L = LAYOUT_FAIRY_GARDEN;
    const gs = this._gardenSys();
    const stones = this.fairySys ? this.fairySys.getStones() : 0;
    this._panelFrame(ctx, L, '灵植',
      gs ? ('灵石 ' + fmtBtn(stones) + ' · 产出 +' + Math.round(gs.yieldBonus()) + '%'
        + ' · 每秒耗 ' + gs.totalUpkeep().toFixed(2)) : '系统未就绪');
    if (!gs) return;
    // 反派契约期间：灵植整条产线停产，面板顶部常驻倒计时，避免玩家以为卡住了
    const cb = this._gm() && this._gm().factionContractSys;
    if (cb && cb.blocked('fairy')) {
      const left = cb.remaining('fairy');
      const mm = Math.floor(left / 60);
      const ss = left % 60;
      const bx = 190; const by = 220; const bw = 340; const bh = 24;
      this._roundRect(ctx, bx, by, bw, bh, 12);
      ctx.fillStyle = 'rgba(176,62,52,0.92)';
      ctx.fill();
      this._text(ctx, '契约封锁 · 灵植停产 ' + mm + ':' + (ss < 10 ? '0' + ss : ss),
        bx + bw / 2, by + bh / 2 + 1, 14, '#FFF3E6', 'center', 'middle');
    }
    const P = L.plots;
    for (let i = 0; i < gs.plotCount(); i++) {
      this._drawPlotTile(ctx, P.x + i * (P.cellW + P.gap), P.y, P.cellW, P.cellH, i, gs);
    }
    const S = L.seedRow;
    // 8 个品种排成 2 列 × 4 行：主系在左列，副系在右列
    FAIRY_GARDEN_CONFIG.SPECIES.forEach((sp, i) => {
      const col = i < 4 ? 0 : 1;
      const row = i % 4;
      const x = S.x + col * (S.w + (S.colGap || 12));
      const y = S.y + row * S.step;
      this._paperCard(ctx, x, y, S.w, S.h, true);
      if (this.selectedSeed === sp.key) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = FC.gold;
        this._roundRect(ctx, x + 1, y + 1, S.w - 2, S.h - 2, 9);
        ctx.stroke();
      }
      this._text(ctx, sp.name, x + 12, y + 18, S.fontSize, FC.ink, 'left', 'middle');
      this._text(ctx, '种' + sp.plantCost + ' · 耗' + sp.upkeep + '/秒',
        x + 12, y + 40, 12, FC.inkSoft, 'left', 'middle');
      this._text(ctx, '约' + Math.round(gs.growSeconds(sp.key)) + '秒 · 产' +
        Math.max(1, Math.round(sp.yield * (1 + gs.yieldBonus() / 100))),
        x + 12, y + 58, 11, FC.stoneText, 'left', 'middle');
      const b = { x: x + S.w - L.seedBtn.w - 8, y: y + (S.h - L.seedBtn.h) / 2,
        w: L.seedBtn.w, h: L.seedBtn.h };
      this._chipBg(ctx, b.x, b.y, b.w, b.h, gs.canPlant(sp.key));
      this._text(ctx, '播种', b.x + b.w / 2, b.y + b.h / 2 + 1, L.seedBtn.fontSize,
        FC.cinnabar, 'center', 'middle');
    });
    this._text(ctx, '累计收获 ' + gs.state.totalHarvest + ' · 灵植库存 ' + gs.totalPlantCount(),
      L.total.x, L.total.y, L.total.fontSize, FC.inkSoft, 'center', 'middle');
    // 灵植库存条：8 格(4 列 × 2 行)，点一格 = 同系内 3:1 精炼为下一阶
    const ST = L.stock;
    this._paperCard(ctx, ST.x, ST.y, ST.w, ST.h, true);
    const cellW = ST.w / 4;
    const cellH = ST.h / 2;
    FAIRY_GARDEN_CONFIG.SPECIES.forEach((sp, i) => {
      const cx = ST.x + (i % 4) * cellW;
      const cy = ST.y + Math.floor(i / 4) * cellH;
      const img = this._iconImg(sp.icon, sp.fallback);
      const s = 18;
      if (img && img.width) {
        ctx.drawImage(img, cx + 8, cy + 10, s, s);
      } else {
        ctx.beginPath();
        ctx.arc(cx + 8 + s / 2, cy + 10 + s / 2, s / 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(150,182,164,0.30)';
        ctx.fill();
      }
      this._text(ctx, sp.name, cx + 30, cy + 12, 11, FC.inkSoft, 'left', 'middle');
      this._text(ctx, '×' + fmtBtn(gs.plantCount(sp.key)), cx + 30, cy + 27, 13,
        gs.plantCount(sp.key) > 0 ? FC.ink : FC.dim, 'left', 'middle');
    });
    this._text(ctx, '点灵田播种 · 每秒扣灵石，灵石耗尽停耕；库存条点一下把同系 3 株精炼为 1 株下一阶',
      L.footer.x, L.footer.y, L.footer.fontSize, FC.inkSoft, 'center', 'middle');
  }

  _drawPlotTile(ctx, x, y, w, h, i, gs) {
    const view = gs.plotView(i);
    const key = gs.plotKey(i);
    const sp = key ? gs.species(key) : null;
    const cx = x + w / 2;
    this._paperCard(ctx, x, y, w, h, true);
    if (sp) {
      const img = this._iconImg(sp.icon, sp.fallback);
      const s = 62;
      if (img && img.width) {
        ctx.drawImage(img, cx - s / 2, y + 20, s, s);
      } else {
        ctx.beginPath();
        ctx.arc(cx, y + 20 + s / 2, s / 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(150,182,164,0.30)';
        ctx.fill();
        this._text(ctx, '灵', cx, y + 20 + s / 2 + 1, 22, '#FFF9F0', 'center', 'middle');
      }
      this._text(ctx, sp.name, cx, y + 104, 14, FC.ink, 'center', 'middle');
    } else {
      this._text(ctx, '＋', cx, y + 56, 40, FC.inkSoft, 'center', 'middle');
      this._text(ctx, '灵田 ' + (i + 1), cx, y + 104, 14, FC.inkSoft, 'center', 'middle');
    }
    if (view === 'growing') {
      const p = gs.plotProgress(i);
      const bx = x + 16, bw = w - 32, by = y + 122, bh = 6;
      ctx.fillStyle = 'rgba(120,110,94,0.18)';
      this._roundRect(ctx, bx, by, bw, bh, bh / 2);
      ctx.fill();
      ctx.fillStyle = gs.plotPaused(i) ? FC.dim : FC.jade;
      this._roundRect(ctx, bx, by, Math.max(2, bw * p), bh, bh / 2);
      ctx.fill();
      if (gs.plotPaused(i)) {
        this._text(ctx, '灵石耗尽 · 停耕', cx, y + 148, 12, FC.cinnabar, 'center', 'middle');
      } else {
        this._text(ctx, gs.plotRemaining(i) + ' 秒', cx, y + 148, 13, FC.inkSoft, 'center', 'middle');
      }
    } else if (view === 'ready') {
      this._text(ctx, '可收获', cx, y + 148, 15, FC.cinnabar, 'center', 'middle');
    } else {
      this._text(ctx, '点击播种', cx, y + 148, 13, FC.inkSoft, 'center', 'middle');
    }
  }

  // ---------- 灵蕴 ----------
  _drawMinePanel(ctx) {
    const L = LAYOUT_FAIRY_MINE;
    const ms = this._mineSys();
    const stones = this.fairySys ? this.fairySys.getStones() : 0;
    this._panelFrame(ctx, L, '灵蕴',
      '灵石 ' + fmtBtn(stones) + ' · 灵蕴产出 +' + Math.round(ms ? ms.yieldBonus() : 0) + '%');
    if (!ms) return;
    // 矿石库存条(8 种：4 列 × 2 行)
    const S = L.stock;
    this._paperCard(ctx, S.x, S.y, S.w, S.h, true);
    const cellW = S.w / 4;
    const cellH = S.h / 2;
    FAIRY_MINE_CONFIG.ORES.forEach((o, i) => {
      const ox = S.x + (i % 4) * cellW + 8;
      const oy = S.y + Math.floor(i / 4) * cellH;
      const img = this._iconImg(o.icon, o.fallback);
      const s = 18;
      if (img && img.width) {
        ctx.drawImage(img, ox, oy + 10, s, s);
      } else {
        ctx.beginPath();
        ctx.arc(ox + s / 2, oy + 10 + s / 2, s / 2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(201,162,39,0.22)';
        ctx.fill();
      }
      this._text(ctx, o.name, ox + 22, oy + 12, 11, FC.inkSoft, 'left', 'middle');
      this._text(ctx, '×' + fmtBtn(ms.oreCount(o.key)), ox + 22, oy + 27, 13,
        ms.oreCount(o.key) > 0 ? FC.ink : FC.dim, 'left', 'middle');
    });
    // 灵脉列表(8 条紧凑单列)
    const V = L.veins;
    FAIRY_MINE_CONFIG.VEINS.forEach((v, i) => {
      const y = V.y + i * V.step;
      const unlocked = ms.isVeinUnlocked(v.id);
      const ore = ms.ore(v.ore);
      const active = ms.isActive(v.id);
      this._paperCard(ctx, V.x, y, V.w, V.h, true);
      this._text(ctx, v.name, V.x + 14, y + 16, 16, unlocked ? FC.ink : FC.dim, 'left', 'middle');
      const oreName = ore ? ore.name : '';
      if (unlocked) {
        this._text(ctx, oreName + ' · 每秒 +' + ms.ratePerSec(v.id).toFixed(2) + ' · 耗 ' + v.upkeep + ' 灵石/秒',
          V.x + 14, y + 36, 12, active ? FC.stoneText : FC.inkSoft, 'left', 'middle');
      } else {
        this._text(ctx, oreName + ' · 解锁后每秒 +' + ms.ratePerSec(v.id).toFixed(2),
          V.x + 14, y + 36, 12, FC.inkSoft, 'left', 'middle');
      }
      const b = { x: V.x + V.w - L.btn.w - 12, y: y + (V.h - L.btn.h) / 2, w: L.btn.w, h: L.btn.h };
      if (unlocked) {
        // 新UI：开采开关(switch)，停采时半透明
        const sw = this.images['fairyui/switch'];
        if (sw && sw.width) {
          const sh = 24, swW = Math.round(sh * sw.width / sw.height);
          ctx.save();
          ctx.globalAlpha = active ? 1 : 0.42;
          ctx.drawImage(sw, b.x - swW - 8, y + (V.h - sh) / 2, swW, sh);
          ctx.restore();
        }
        this._chipBg(ctx, b.x, b.y, b.w, b.h, true);
        this._text(ctx, active ? '停止' : '开采', b.x + b.w / 2, b.y + b.h / 2 + 1, L.btn.fontSize,
          active ? FC.inkSoft : FC.cinnabar, 'center', 'middle');
      } else {
        this._chipBg(ctx, b.x, b.y, b.w, b.h, false);
        this._text(ctx, v.unlockCost + ' 灵石', b.x + b.w / 2, b.y + b.h / 2 - 6, 12, FC.stoneText, 'center', 'middle');
        this._text(ctx, '解锁', b.x + b.w / 2, b.y + b.h / 2 + 10, 13, FC.inkSoft, 'center', 'middle');
      }
    });
    // 镐子
    const P = L.pick;
    const pick = ms.pick();
    const next = ms.nextPick();
    this._paperCard(ctx, P.x, P.y, P.w, P.h, true);
    this._text(ctx, '镐子 · ' + pick.name + '  Lv.' + pick.tier, P.x + 18, P.y + 30,
      P.fontSize, FC.ink, 'left', 'middle');
    this._text(ctx, '全局产出 ×' + pick.mult, P.x + 18, P.y + 62, 15, FC.inkSoft, 'left', 'middle');
    this._text(ctx, next ? ('升级 → ' + next.name + ' ×' + next.mult + ' · ' + next.cost + ' 灵石') : '已是最高档',
      P.x + 18, P.y + 94, 14, FC.stoneText, 'left', 'middle');
    if (next) {
      const b = { x: P.x + P.w - L.btn.w - 12, y: P.y + (P.h - L.btn.h) / 2, w: L.btn.w, h: L.btn.h };
      this._chipBg(ctx, b.x, b.y, b.w, b.h, stones >= next.cost);
      this._text(ctx, '升镐', b.x + b.w / 2, b.y + b.h / 2 + 1, L.btn.fontSize, FC.cinnabar, 'center', 'middle');
    }
    this._text(ctx, '开采中 ' + ms.activeCount() + ' 条 · 每秒总耗 ' + ms.totalUpkeep().toFixed(2) +
      ' 灵石' + (ms.isStalled() ? ' · 灵石耗尽已停采' : '') + ' · 库存条点一下 3 份精炼 1 份下一阶',
      L.footer.x, L.footer.y, L.footer.fontSize,
      ms.isStalled() ? FC.cinnabar : FC.inkSoft, 'center', 'middle');
  }

  // ---------- 灵器坊 ----------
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
    if (r.stones > 0) tokens.push('灵石' + r.stones);
    // 每行最多约 26 个汉字宽度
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
    const L = LAYOUT_FAIRY_CRAFT;
    const cs = this._craftSys();
    let sub = cs ? ('炉位 ' + cs.maxJobs() + '/' + (cs.baseJobs() + cs.adJobsMax())
      + ' · 成品 ' + cs.totalCrafted() + ' · 速度 +' + Math.round(cs.speedBonus()) + '%') : '系统未就绪';
    if (cs && cs.isBusy()) {
      const job = cs.activeJob();
      const rec = job ? cs.recipe(job.id) : null;
      sub = '炉中 ' + cs.jobsCount() + '/' + cs.maxJobs() + ' 炉 · 最近：'
        + (rec ? rec.name : '灵器') + ' ' + Math.round(cs.jobProgress() * 100) + '% · 剩 '
        + this._fmtCraftTime(cs.jobRemaining());
    }
    this._panelFrame(ctx, L, '灵器坊', sub);
    if (!cs) return;
    // 分页：成品 / 灵材 / 器胚
    const T = L.tabs;
    const tabDefs = [['final', T.items[0]], ['mat', T.items[1]], ['common', T.items[2]]];
    const tw = T.w / tabDefs.length;
    tabDefs.forEach((td, i) => {
      const r = { x: T.x + i * tw, y: T.y, w: tw - 6, h: T.h };
      const on = this.craftTab === td[0];
      this._paperCard(ctx, r.x, r.y, r.w, r.h, true);
      if (on) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = FC.gold;
        this._roundRect(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 8);
        ctx.stroke();
      }
      this._text(ctx, td[1], r.x + r.w / 2, r.y + r.h / 2 + 1, T.fontSize,
        on ? FC.cinnabar : FC.inkSoft, 'center', 'middle');
    });
    // 炉位条：4 个炉位，前 2 个免费，后 2 个看广告逐个解锁
    const SL = L.slots;
    const slotCount = cs.baseJobs() + cs.adJobsMax();
    const sgap = SL.gap || 6;
    const sw = (SL.w - sgap * (slotCount - 1)) / slotCount;
    for (let i = 0; i < slotCount; i++) {
      const sx = SL.x + i * (sw + sgap);
      const open = i < cs.maxJobs();
      this._paperCard(ctx, sx, SL.y, sw, SL.h, true);
      if (!open) {
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = FC.gold;
        this._roundRect(ctx, sx + 1, SL.y + 1, sw - 2, SL.h - 2, 8);
        ctx.stroke();
      }
      let stxt;
      if (open) stxt = '炉位' + (i + 1) + (i < cs.baseJobs() ? ' · 免费' : ' · 已解锁');
      else stxt = '炉位' + (i + 1) + ' · 看广告解锁';
      this._text(ctx, stxt, sx + sw / 2, SL.y + SL.h / 2 + 1, SL.fontSize,
        open ? FC.inkSoft : FC.cinnabar, 'center', 'middle');
    }
    const R = L.list;
    const list = this._craftList(cs);
    list.forEach((r, i) => {
      const y = R.y + i * (R.rowH + R.gap);
      const un = cs.unlockState(r.id);
      const can = cs.canCraft(r.id);
      const qi = cs.queuedIndex(r.id);
      this._paperCard(ctx, R.x, y, R.w, R.rowH, true);
      const itemDef = r.item ? cs.itemDef(r.item) : null;
      const matDef = r.kind === 'mat' ? (FAIRY_CRAFT_CONFIG.MATS.find((m) => m.key === r.id) || null) : null;
      const icon = this._iconImg(r.icon || (itemDef ? itemDef.icon : ''),
        r.fallback || (matDef && matDef.fallback) || (itemDef && itemDef.fallbackIcon));
      const ic = 40;
      const ix = R.x + 12, iy = y + 7;
      if (icon && icon.width) {
        ctx.drawImage(icon, ix, iy, ic, ic);
      } else {
        ctx.beginPath();
        ctx.arc(ix + ic / 2, iy + ic / 2, ic / 2, 0, Math.PI * 2);
        ctx.fillStyle = un.unlocked ? 'rgba(178,58,52,0.16)' : 'rgba(120,110,94,0.14)';
        ctx.fill();
        this._text(ctx, r.kind === 'mat' ? '材' : (r.kind === 'common' ? '胚' : '器'),
          ix + ic / 2, iy + ic / 2 + 1, 16, un.unlocked ? FC.cinnabar : FC.inkSoft, 'center', 'middle');
      }
      this._text(ctx, r.name, R.x + 62, y + 18, R.fontSize, un.unlocked ? FC.ink : FC.dim, 'left', 'middle');
      let tag = r.line === 'garden' ? '灵植' : '灵蕴';
      if (r.kind === 'mat') tag = 'T' + r.tier + '·' + tag;
      else if (r.kind === 'common') tag = '器胚';
      this._text(ctx, tag, R.x + R.w - L.btn.w - 24, y + 18, 12, FC.inkSoft, 'right', 'middle');
      let subText;
      if (!un.unlocked) {
        subText = '需「' + this._catName(un.needCat) + '」· ' + un.needRebirths + ' 次闭关';
      } else {
        subText = '耗时 ' + this._fmtCraftTime(cs.craftSeconds(r.id));
      }
      this._text(ctx, subText, R.x + 62, y + 39, R.subFS, un.unlocked ? FC.stoneText : FC.inkSoft, 'left', 'middle');
      const cl = this._costLines(r);
      this._text(ctx, cl[0], R.x + 62, y + 56, 11, FC.inkSoft, 'left', 'middle');
      if (cl[1]) this._text(ctx, cl[1], R.x + 62, y + 71, 11, FC.inkSoft, 'left', 'middle');
      const b = { x: R.x + R.w - L.btn.w - 12, y: y + (R.rowH - L.btn.h) / 2, w: L.btn.w, h: L.btn.h };
      const enabled = un.unlocked && can.ok;
      this._chipBg(ctx, b.x, b.y, b.w, b.h, enabled);
      let label = r.kind === 'mat' ? '炼材' : (r.kind === 'common' ? '炼胚' : '灵炼');
      if (!un.unlocked) label = '未解锁';
      else if (qi >= 0) label = '在炼';
      else if (cs.isFull()) label = '炉满';
      else if (!can.ok) label = '缺料';
      this._text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 1, L.btn.fontSize,
        enabled ? FC.cinnabar : FC.inkSoft, 'center', 'middle');
    });
    // 底部提示拆两行：定宽单行在 672 卡片内会左右出格（字体加宽后更明显）
    this._text(ctx, '开炉即扣材料与灵石 · 基础 ' + cs.baseJobs() + ' 炉 + 看广告解锁 '
      + cs.adJobsMax() + ' 炉 = ' + (cs.baseJobs() + cs.adJobsMax()) + ' 炉同时炼',
      L.footer.x, L.footer.y - 10, L.footer.fontSize, FC.inkSoft, 'center', 'middle');
    this._text(ctx, '离线也在炼；中间材与器胚继续向上合成，成品到主庭院格位装备后生效',
      L.footer.x, L.footer.y + 10, L.footer.fontSize, FC.inkSoft, 'center', 'middle');
  }

  _catName(type) {
    const f = this.fairySys;
    const c = f && f.catData ? f.catData(type) : null;
    return c ? c.name : '仙界猫';
  }

  // ---------- 灵识(仙界研发) ----------
  _drawResearchPanel(ctx) {
    const L = LAYOUT_FAIRY_RESEARCH;
    const rs = this._researchSys();
    const stones = this.fairySys ? this.fairySys.getStones() : 0;
    const rb = this.fairySys && this.fairySys.gm ? this.fairySys.gm.rebirthSys : null;
    const xiuwei = rb && rb.getTotalXiuwei ? rb.getTotalXiuwei() : 0;
    const mult = rb && rb.getPrestigeMult ? rb.getPrestigeMult() : 1;
    this._panelFrame(ctx, L, '灵识',
      '灵石 ' + fmtBtn(stones) + ' · 修为 ' + xiuwei + ' · 轮回 ×' + mult.toFixed(2) + '（灵识永久保留）');
    if (!rs) return;
    const R = L.list;
    rs.nodes().forEach((n, i) => {
      const y = R.y + i * (R.rowH + R.gap);
      const lv = rs.getLevel(n.id);
      const maxed = rs.isMaxed(n.id);
      const cost = rs.getCost(n.id);
      const can = rs.canUpgrade(n.id);
      this._paperCard(ctx, R.x, y, R.w, R.rowH, true);
      this._text(ctx, n.name, R.x + 18, y + 26, R.fontSize, FC.ink, 'left', 'middle');
      this._text(ctx, 'Lv.' + lv + ' / ' + n.maxLevel, R.x + R.w - L.btn.w - 26, y + 26,
        14, lv > 0 ? FC.cinnabar : FC.inkSoft, 'right', 'middle');
      this._text(ctx, '当前：' + rs.effectText(n), R.x + 18, y + 56, R.subFS, FC.inkSoft, 'left', 'middle');
      this._text(ctx, '下一级：' + rs.nextText(n), R.x + 18, y + 76, R.subFS, FC.inkSoft, 'left', 'middle');
      const b = { x: R.x + R.w - L.btn.w - 12, y: y + (R.rowH - L.btn.h) / 2, w: L.btn.w, h: L.btn.h };
      this._chipBg(ctx, b.x, b.y, b.w, b.h, can);
      if (maxed) {
        this._text(ctx, '圆满', b.x + b.w / 2, b.y + b.h / 2 + 1, L.btn.fontSize, FC.inkSoft, 'center', 'middle');
      } else {
        this._text(ctx, '参悟', b.x + b.w / 2, b.y + b.h / 2 - 7, L.btn.fontSize,
          can ? FC.cinnabar : FC.inkSoft, 'center', 'middle');
        this._text(ctx, fmtBtn(cost) + ' 灵石', b.x + b.w / 2, b.y + b.h / 2 + 13, 11, FC.stoneText, 'center', 'middle');
      }
    });
    this._text(ctx, '参悟消耗灵石 · 等级永久保留 · 与修为同口径直接相加',
      L.footer.x, L.footer.y, L.footer.fontSize, FC.inkSoft, 'center', 'middle');
  }

  // ---------- 仙途历练 ----------
  _fmtDuration(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (h > 0) return h + ' 时 ' + m + ' 分';
    return m + ' 分';
  }

  _drawExplorePanel(ctx) {
    const L = LAYOUT_FAIRY_EXPLORE;
    const es = this._exploreSys();
    this._panelFrame(ctx, L, '仙途历练',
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
      this._paperCard(ctx, R.x, y, R.w, R.rowH, true);
      this._text(ctx, route.name, R.x + 20, y + 32, R.fontSize, FC.ink, 'left', 'middle');
      const req = '需「' + this._catName(route.catType) + '」· ' + route.hours + ' 小时';
      this._text(ctx, open ? req : req + '（未请到）', R.x + 20, y + 66, R.subFS,
        open ? FC.inkSoft : FC.cinnabar, 'left', 'middle');
      this._text(ctx, '可带回：' + es.rewardText(reward), R.x + 20, y + 100, R.subFS,
        FC.stoneText, 'left', 'middle');
      if (active) {
        const left = es.remaining(route.id);
        this._text(ctx, done ? '已归山门，可领取' : ('路上 · 剩 ' + this._fmtDuration(left)),
          R.x + 20, y + 136, 15, done ? FC.cinnabar : FC.inkSoft, 'left', 'middle');
        // 进度条
        const run = es.state.runs[route.id];
        const total = Math.max(1, run.duration || 1);
        const p = Math.max(0, Math.min(1, 1 - left / total));
        const bx = R.x + 20, bw = R.w - 40, by = y + 164, bh = 6;
        // 新UI：祥云进度条(progress)做轨道，内芯按进度填色；缺图回退细圆角条
        const prog = this.images['fairyui/progress'];
        if (prog && prog.width) {
          const ph = 22, py = by + bh / 2 - ph / 2;
          this._nineH(ctx, prog, bx - 6, py, bw + 12, ph, Math.round(prog.width * 0.2));
          const ix = bx + 10, iw = Math.max(2, (bw - 20) * p);
          ctx.fillStyle = done ? FC.cinnabar : FC.jade;
          this._roundRect(ctx, ix, py + 7, iw, ph - 14, (ph - 14) / 2);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(120,110,94,0.18)';
          this._roundRect(ctx, bx, by, bw, bh, bh / 2);
          ctx.fill();
          ctx.fillStyle = done ? FC.cinnabar : FC.jade;
          this._roundRect(ctx, bx, by, Math.max(2, bw * p), bh, bh / 2);
          ctx.fill();
        }
      } else {
        this._text(ctx, '预计时长 ' + this._fmtDuration(es.durationSeconds(route.id)) +
          ' · 奖励出发即定(吃修为与灵识)', R.x + 20, y + 136, 14, FC.inkSoft, 'left', 'middle');
      }
      const b = { x: R.x + R.w - L.btn.w - 12, y: y + (R.rowH - L.btn.h) / 2,
        w: L.btn.w, h: L.btn.h };
      const enabled = active ? done : open;
      this._chipBg(ctx, b.x, b.y, b.w, b.h, enabled);
      let label = '出发';
      if (active) label = done ? '领取' : '路上';
      this._text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 1, L.btn.fontSize,
        enabled ? FC.cinnabar : FC.inkSoft, 'center', 'middle');
    });
    this._text(ctx, '三条历练可同时进行 · 离线也在走 · 灵石与灵材归来入库',
      L.footer.x, L.footer.y, L.footer.fontSize, FC.inkSoft, 'center', 'middle');
  }


  _handlePanelTouch(x, y) {
    if (this.tab === 'garden') this._handleGardenTouch(x, y);
    else if (this.tab === 'mine') this._handleMineTouch(x, y);
    else if (this.tab === 'craft') this._handleCraftTouch(x, y);
    else if (this.tab === 'research') this._handleResearchTouch(x, y);
    else if (this.tab === 'explore') this._handleExploreTouch(x, y);
  }

  _handleGardenTouch(x, y) {
    const L = LAYOUT_FAIRY_GARDEN;
    if (hitRect(x, y, L.close)) { this.tab = null; return; }
    const gs = this._gardenSys();
    if (!gs) return;
    const P = L.plots;
    for (let i = 0; i < gs.plotCount(); i++) {
      const r = { x: P.x + i * (P.cellW + P.gap), y: P.y, w: P.cellW, h: P.cellH };
      if (!hitRect(x, y, r)) continue;
      const view = gs.plotView(i);
      if (view === 'empty') {
        if (!gs.plant(i, this.selectedSeed)) {
          this.tip = { text: '灵石不足，付不起这株的培植费', t: 2.4, max: 2.4 };
        }
      } else if (view === 'ready') {
        const res = gs.harvest(i);
        if (res) {
          this.floats.push({ text: '+' + res.count + ' ' + res.name, x: r.x + r.w / 2, y: r.y + 4,
            t: 0, max: 1.4, color: FC.cinnabar });
        }
      } else {
        this.tip = { text: gs.plotPaused(i) ? '灵石耗尽，已停耕(补足灵石自动续长)' : '还没熟，再等等',
          t: 1.9, max: 1.9 };
      }
      return;
    }
    // 库存条：8 格(4 列 × 2 行)，点一格 = 同系内 3:1 精炼为下一阶
    const ST = L.stock;
    const cellW = ST.w / 4;
    const cellH = ST.h / 2;
    for (let i = 0; i < FAIRY_GARDEN_CONFIG.SPECIES.length; i++) {
      const sp = FAIRY_GARDEN_CONFIG.SPECIES[i];
      const cx = ST.x + (i % 4) * cellW;
      const cy = ST.y + Math.floor(i / 4) * cellH;
      if (!hitRect(x, y, { x: cx, y: cy, w: cellW, h: cellH })) continue;
      const res = gs.refinePlant(sp.key);
      this.tip = { text: res.ok
        ? ('精炼：' + res.from.name + '×' + res.spent + ' → ' + res.to.name + '×' + res.got)
        : res.reason, t: 2.2, max: 2.2 };
      if (res.ok) {
        this.floats.push({ text: '+' + res.got + ' ' + res.to.name, x: cx + cellW / 2,
          y: cy + 2, t: 0, max: 1.4, color: FC.cinnabar });
      }
      return;
    }
    const S = L.seedRow;
    FAIRY_GARDEN_CONFIG.SPECIES.forEach((sp, i) => {
      const col = i < 4 ? 0 : 1;
      const row = i % 4;
      const sx = S.x + col * (S.w + (S.colGap || 12));
      const rowY = S.y + row * S.step;
      const b = { x: sx + S.w - L.seedBtn.w - 8, y: rowY + (S.h - L.seedBtn.h) / 2,
        w: L.seedBtn.w, h: L.seedBtn.h };
      if (hitRect(x, y, b)) {
        const slot = gs.firstEmptyPlot();
        if (slot < 0) { this.tip = { text: '四块灵田都占着', t: 1.8, max: 1.8 }; return; }
        if (!gs.plant(slot, sp.key)) {
          this.tip = { text: sp.name + ' 培植费 ' + sp.plantCost + ' 灵石，灵石不足', t: 2.4, max: 2.4 };
          return;
        }
        this.selectedSeed = sp.key;
        this.tip = { text: '已播种「' + sp.name + '」· 生长中每秒耗 ' + sp.upkeep + ' 灵石',
          t: 2.2, max: 2.2 };
        return;
      }
      if (hitRect(x, y, { x: sx, y: rowY, w: S.w, h: S.h })) {
        this.selectedSeed = sp.key;
      }
    });
  }

  _handleMineTouch(x, y) {
    const L = LAYOUT_FAIRY_MINE;
    if (hitRect(x, y, L.close)) { this.tab = null; return; }
    const ms = this._mineSys();
    if (!ms) return;
    // 库存条：8 格(4 列 × 2 行)，点一格 = 同系内 3:1 精炼为下一阶
    const ST = L.stock;
    const cellW = ST.w / 4;
    const cellH = ST.h / 2;
    for (let i = 0; i < FAIRY_MINE_CONFIG.ORES.length; i++) {
      const o = FAIRY_MINE_CONFIG.ORES[i];
      const cx = ST.x + (i % 4) * cellW;
      const cy = ST.y + Math.floor(i / 4) * cellH;
      if (!hitRect(x, y, { x: cx, y: cy, w: cellW, h: cellH })) continue;
      const res = ms.refineOre(o.key);
      this.tip = { text: res.ok
        ? ('精炼：' + res.from.name + '×' + res.spent + ' → ' + res.to.name + '×' + res.got)
        : res.reason, t: 2.2, max: 2.2 };
      if (res.ok) {
        this.floats.push({ text: '+' + res.got + ' ' + res.to.name, x: cx + cellW / 2,
          y: cy + 2, t: 0, max: 1.4, color: FC.cinnabar });
      }
      return;
    }
    const V = L.veins;
    for (let i = 0; i < FAIRY_MINE_CONFIG.VEINS.length; i++) {
      const v = FAIRY_MINE_CONFIG.VEINS[i];
      const rowY = V.y + i * V.step;
      if (!hitRect(x, y, { x: V.x, y: rowY, w: V.w, h: V.h })) continue;
      if (ms.isVeinUnlocked(v.id)) {
        const b = { x: V.x + V.w - L.btn.w - 12, y: rowY + (V.h - L.btn.h) / 2,
          w: L.btn.w, h: L.btn.h };
        if (!hitRect(x, y, b)) return;   // 点灵脉本体不误触开采
        const res = ms.toggleVein(v.id);
        this.tip = res.ok
          ? { text: res.active ? ('「' + v.name + '」开始开采 · 每秒耗 ' + v.upkeep + ' 灵石')
            : ('「' + v.name + '」已停止开采'), t: 2.2, max: 2.2 }
          : { text: res.reason, t: 1.6, max: 1.6 };
      } else {
        const res = ms.unlockVein(v.id);
        this.tip = { text: res.ok ? ('解锁「' + v.name + '」') : res.reason, t: 2, max: 2 };
      }
      return;
    }
    if (hitRect(x, y, L.pick)) {
      const res = ms.upgradePick();
      this.tip = { text: res.ok ? ('镐子升到 Lv.' + res.tier) : res.reason, t: 2, max: 2 };
    }
  }

  _handleCraftTouch(x, y) {
    const L = LAYOUT_FAIRY_CRAFT;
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
        this.tip = { text: '需先请到「' + this._catName(un.needCat) + '」并 ' + un.needRebirths + ' 次闭关',
          t: 2.6, max: 2.6 };
        return;
      }
      if (cs.queuedIndex(r.id) >= 0) {
        this.tip = { text: '「' + r.name + '」正在炉中炼制', t: 2.2, max: 2.2 };
        return;
      }
      if (cs.isFull()) {
        this.tip = { text: '炉位已满(' + cs.maxJobs() + ' 炉同时炼)，等一炉出炉或看广告解锁更多炉位', t: 2.6, max: 2.6 };
        return;
      }
      const res = cs.craft(r.id);
      this.tip = { text: res.ok
        ? ('开炉：' + res.name + ' · 约 ' + this._fmtCraftTime(res.seconds))
        : res.reason, t: 2.6, max: 2.6 };
    });
  }

  _handleResearchTouch(x, y) {
    const L = LAYOUT_FAIRY_RESEARCH;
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
      this.tip = { text: res.ok ? ('参悟「' + n.name + '」→ Lv.' + res.level) : res.reason,
        t: 2.4, max: 2.4 };
      if (res.ok) {
        this.floats.push({ text: '✦ ' + rs.effectText(n), x: R.x + R.w / 2, y: rowY + 4,
          t: 0, max: 1.6, color: FC.cinnabar });
      }
    });
  }

  _handleExploreTouch(x, y) {
    const L = LAYOUT_FAIRY_EXPLORE;
    if (hitRect(x, y, L.close)) { this.tab = null; return; }
    const es = this._exploreSys();
    if (!es) return;
    const R = L.list;
    es.routes().forEach((route, i) => {
      const rowY = R.y + i * (R.rowH + R.gap);
      const b = { x: R.x + R.w - L.btn.w - 12, y: rowY + (R.rowH - L.btn.h) / 2,
        w: L.btn.w, h: L.btn.h };
      if (!hitRect(x, y, b)) return;
      if (es.isActive(route.id)) {
        if (!es.isDone(route.id)) {
          this.tip = { text: '还在路上，剩 ' + this._fmtDuration(es.remaining(route.id)), t: 2.2, max: 2.2 };
          return;
        }
        const reward = es.claim(route.id);
        if (reward) {
          this.tip = { text: '归来：' + es.rewardText(reward), t: 3.2, max: 3.2 };
          this.floats.push({ text: '✦ 灵石+' + reward.stones, x: R.x + R.w / 2, y: rowY + 4,
            t: 0, max: 1.8, color: FC.cinnabar });
        }
        return;
      }
      const res = es.start(route.id);
      this.tip = { text: res.ok ? (route.name + '出发 · 约 ' + this._fmtDuration(res.seconds) + '归来')
        : res.reason, t: 2.6, max: 2.6 };
    });
  }

  // ============================================================
  // 首次踏入仙界：散修喵的开场对话(只弹一次，逐句点击推进)
  // ============================================================
  _maybeOpenOpening() {
    if (this.opening) return;
    const gm = this._gm();
    const key = FAIRY_CONFIG.OPENING_FLAG;
    if (gm && gm.storySeen && gm.storySeen[key]) return;
    const lines = FAIRY_CONFIG.DIALOGUE_OPENING || [];
    if (!lines.length) return;
    this.opening = { t: 0, step: 0, lineT: 0 };
    // 打开即记为已看：即使玩家立刻退出，也不会重复播放
    if (gm && gm.markStorySeen) gm.markStorySeen(key);
    if (gm && gm.analytics) gm.analytics.track('fairy_opening_show', {});
  }

  _closeOpening() {
    this.opening = null;
    this.tip = { text: FAIRY_CONFIG.OPENING_HINT, t: 2.6, max: 2.6 };
  }

  _handleOpeningTouch(x, y) {
    const L = LAYOUT_REBIRTH_INTRO;
    const i = this.opening;
    if (!i) return;
    if (hitRect(x, y, L.skipBtn)) { this._closeOpening(); return; }
    if (hitRect(x, y, L.btn)) { this._closeOpening(); return; }
    if (hitRect(x, y, L.card)) {
      if (i.lineT < (FAIRY_CONFIG.INTRO_MIN_SHOW || 0)) return;
      i.step++;
      i.lineT = 0;
      if (i.step >= (FAIRY_CONFIG.DIALOGUE_OPENING || []).length) this._closeOpening();
    }
  }

  _drawOpening(ctx) {
    const L = LAYOUT_REBIRTH_INTRO;
    const i = this.opening;
    const lines = FAIRY_CONFIG.DIALOGUE_OPENING || [];
    if (!i || !lines.length) return;
    const idx = Math.min(i.step, lines.length - 1);
    // 青墨夜色压暗
    ctx.fillStyle = 'rgba(18,26,22,0.93)';
    vp.fillFull(ctx);
    // 散修喵立绘(缺图时圆光 + 表情兜底)
    const p = L.portrait;
    const img = this.images['cats/fairy/sanxiu'];
    if (img && img.width) {
      const k = Math.min(p.w / img.width, p.h / img.height);
      const w = img.width * k, h = img.height * k;
      const bob = 4 * Math.sin(i.t * 2.2);
      ctx.drawImage(img, p.x + (p.w - w) / 2, p.y + (p.h - h) / 2 + bob, w, h);
    } else {
      this._ellipse(ctx, p.x + p.w / 2, p.y + p.h / 2, p.w * 0.34, p.h * 0.3,
        'rgba(160,190,170,0.28)');
      this._text(ctx, '🧘', p.x + p.w / 2, p.y + p.h / 2, 92, '#DDE8DE', 'center', 'middle');
    }
    this._text(ctx, FAIRY_CONFIG.OPENING_NAME, L.nameTag.x, L.nameTag.y,
      L.nameTag.fontSize, '#FFEBC4', 'center', 'middle');
    // 宣纸对话栏
    const c = L.card;
    this._paperCard(ctx, c.x, c.y, c.w, c.h);
    ctx.fillStyle = FC.cinnabar;
    this._roundRect(ctx, c.x + 20, c.y + 16, 30, 30, 5);
    ctx.fill();
    this._text(ctx, '仙', c.x + 35, c.y + 32, 18, '#FFF7EE', 'center', 'middle');
    // 台词：逐字折行，行内居中
    const T = L.text;
    const maxW = c.w - 96;
    const wrap = [];
    let ln = '';
    ctx.font = fontPx(T.fontSize) + 'px ' + FONT_TABLE.title;
    for (let k = 0; k < lines[idx].length; k++) {
      const test = ln + lines[idx][k];
      if (ctx.measureText(test).width > maxW && ln) {
        wrap.push(ln);
        ln = lines[idx][k];
      } else {
        ln = test;
      }
    }
    if (ln) wrap.push(ln);
    const gap = T.lineGap;
    const startY = T.y - (wrap.length - 1) * gap / 2;
    wrap.forEach((line, k) => {
      this._text(ctx, line, c.x + c.w / 2, startY + k * gap, T.fontSize, FC.ink,
        'center', 'middle');
    });
    // 进度与继续提示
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
    // 合作按钮：仙界胶囊皮肤(淡金边 + 朱砂点)
    const b = L.btn;
    this._chipBg(ctx, b.x, b.y, b.w, b.h, true);
    this._text(ctx, FAIRY_CONFIG.OPENING_BTN_TEXT, b.x + b.w / 2, b.y + b.h / 2 + 1,
      b.fontSize, FC.ink, 'center', 'middle');
    this._text(ctx, '灵石归你 · 猫草归我', L.btnHint.x, L.btnHint.y,
      L.btnHint.fontSize, 'rgba(255,239,200,0.78)', 'center', 'middle');
  }

  _drawFloats(ctx) {
    this.floats.forEach((f) => {
      const k = f.t / f.max;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - k);
      this._text(ctx, f.text, f.x, f.y - 26 * k, 20, f.color, 'center', 'middle');
      ctx.restore();
    });
  }

  _drawTip(ctx, text) {
    const w = Math.min(560, Math.max(280, text.length * 16 + 48));
    const h = 52;
    const x = (DESIGN_W - w) / 2, y = 900;
    // 新UI：云尾气泡(bubble)做提示底，缺图回退卷轴横幅/宣纸面板
    const bubble = this.images['fairyui/bubble'];
    const banner = this.images['fairyui/title_banner'];
    if (bubble && bubble.width) {
      ctx.drawImage(bubble, x - 30, y - 26, w + 60, h + 56);
      this._text(ctx, text, x + w / 2, y + h / 2 + 1, 17, FC.ink, 'center', 'middle');
      return;
    }
    if (banner && banner.width) {
      this._nineH(ctx, banner, x - 26, y - 22, w + 52, h + 44, banner.width * 0.10);
    } else {
      this._inkPanel(ctx, x, y, w, h);
    }
    this._text(ctx, text, x + w / 2, y + h / 2 + 1, 17, FC.ink, 'center', 'middle');
  }

  // ============================================================
  // 触摸
  // ============================================================
  handleTouch(x, y) {
    if (!this.ready) return;
    if (this.opening) { this._handleOpeningTouch(x, y); return; }
    if (this.tab) { this._handlePanelTouch(x, y); return; }
    const gm = this._gm();
    if (gm && gm.guideSys && gm.guideSys.current()) {
      gm.guideSys.advance();
      return;
    }
    if (hitRect(x, y, FL.back)) {
      this._leave();
      return;
    }
    // 仙途历练入口(右侧信息卡下方)
    if (hitRect(x, y, FL.explore)) { this.tab = 'explore'; return; }
    // 仙界产线入口（灵植 / 灵蕴 / 灵器坊 / 灵识）
    if (this._hitEntry(x, y)) return;
    // 请猫数量
    const q = FL.buyQty;
    const w = (q.w - q.gap * (q.options.length - 1)) / q.options.length;
    for (let i = 0; i < q.options.length; i++) {
      const r = { x: q.x + i * (w + q.gap), y: q.y, w, h: q.h };
      if (hitRect(x, y, r)) { this.qty = q.options[i]; return; }
    }
    // 卡片请猫
    const L = FL.list;
    for (let i = 0; i < FAIRY_CONFIG.CATS.length; i++) {
      const cat = FAIRY_CONFIG.CATS[i];
      const r = { x: L.x, y: L.startY + i * L.step, w: L.w, h: L.h };
      if (hitRect(x, y, r)) { this._buy(cat, r); return; }
    }
    // 背景：按下滑动看云海
    if (!hitRect(x, y, { x: 0, y: 0, w: DESIGN_W, h: 300 })) {
      this.drag = { x0: x, pan0: this.panX || 0 };
    }
  }

  handleTouchMove(x, y) {
    if (!this.ready || !this.drag || this.opening) return;
    const d = x - this.drag.x0;
    const pan = this.drag.pan0 + d;
    this.panX = Math.max(-this.panMax, Math.min(this.panMax, pan));
  }

  handleTouchEnd() {
    this.drag = null;
  }

  _buy(cat, rect) {
    const res = this.fairySys ? this.fairySys.tryPurchaseCat(cat.type, this.qty) : false;
    if (!res) {
      this.tip = { text: '猫草不足，回庭院多种一些再来', t: 2.2, max: 2.2 };
      return;
    }
    this.floats.push({
      text: '+' + res.bought + ' 只 ' + cat.name,
      x: rect.x + rect.w / 2, y: rect.y + 6, t: 0, max: 1.4, color: FC.cinnabar,
    });
    const gm = this._gm();
    if (gm && gm.analytics) {
      gm.analytics.track('fairy_cat_buy', { type: cat.type, count: res.bought, cost: res.cost });
    }
  }

  _leave() {
    if (this.fairySys) this.fairySys.save();
    this.switchScene('MainScene');
  }

  // ============================================================
  // 仙界新皮肤：宣纸卡 / 淡墨边 / 朱砂角 / 淡金云纹
  // ============================================================
  _paperCard(ctx, x, y, w, h, small) {
    ctx.save();
    ctx.shadowColor = FC.shadow;
    ctx.shadowBlur = small ? 6 : 10;
    ctx.shadowOffsetY = small ? 2 : 4;
    ctx.fillStyle = FC.paper;
    this._roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = FC.border;
    this._roundRect(ctx, x, y, w, h, 10);
    ctx.stroke();
    // 左上角朱砂短杠 + 右上淡金云纹点
    ctx.fillStyle = FC.cinnabar;
    this._roundRect(ctx, x + 8, y + 8, 3, 16, 2);
    ctx.fill();
    ctx.fillStyle = FC.goldSoft;
    [0, 5, 10].forEach((dx, i) => {
      ctx.beginPath();
      ctx.arc(x + w - 16 + (i % 2 ? 0 : dx - 4), y + 11 + i * 2, 1.8, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // 长条胶囊按钮：两端云纹按比例固定、中段横向拉伸；缺图回退到代码画的胶囊
  _chipBg(ctx, x, y, w, h, active) {
    // 新UI：亮态 btn_long，未激活/禁用态 btn_long_secondary(缺图回退旧胶囊)
    const img = this.images[active ? 'fairyui/btn_long' : 'fairyui/btn_long_secondary']
      || this.images['fairyui/btn_long'];
    if (img && img.width) {
      this._nineH(ctx, img, x, y, w, h, Math.round(img.width * 0.28));
    } else {
      ctx.fillStyle = active ? 'rgba(255,252,245,0.96)' : 'rgba(250,247,240,0.82)';
      this._roundRect(ctx, x, y, w, h, h / 2);
      ctx.fill();
      ctx.lineWidth = active ? 1.8 : 1;
      ctx.strokeStyle = active ? FC.gold : FC.borderLight;
      this._roundRect(ctx, x, y, w, h, h / 2);
      ctx.stroke();
    }
    if (active && img && img.width) {
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = FC.gold;
      this._roundRect(ctx, x + 1, y + 1, w - 2, h - 2, h / 2 - 1);
      ctx.stroke();
    }
    if (active) {
      ctx.beginPath();
      ctx.arc(x + 12, y + h / 2, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = FC.cinnabar;
      ctx.fill();
    }
  }

  // 横向九宫格：srcCap 是源图两端装饰的像素宽，按目标高度等比缩放后固定，中段拉伸
  _nineH(ctx, img, x, y, w, h, srcCap) {
    const k = h / img.height;
    const cap = Math.min(w / 2, srcCap * k, img.width / 2);
    const capSrc = Math.min(srcCap, img.width / 2);
    ctx.drawImage(img, 0, 0, capSrc, img.height, x, y, cap, h);
    ctx.drawImage(img, img.width - capSrc, 0, capSrc, img.height, x + w - cap, y, cap, h);
    const midSrc = img.width - capSrc * 2;
    if (midSrc > 0 && w - cap * 2 > 0) {
      ctx.drawImage(img, capSrc, 0, midSrc, img.height, x + cap, y, w - cap * 2, h);
    }
  }

  _inkPanel(ctx, x, y, w, h) {
    ctx.fillStyle = FC.paper;
    this._roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = FC.border;
    this._roundRect(ctx, x, y, w, h, 12);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = FC.borderLight;
    this._roundRect(ctx, x + 5, y + 5, w - 10, h - 10, 9);
    ctx.stroke();
    // 四角云纹：小小的三段弧线，不抢正文
    const corners = [[x + 14, y + 14, 1], [x + w - 14, y + 14, -1]];
    corners.forEach(([cx, cy, dir]) => {
      ctx.beginPath();
      ctx.arc(cx, cy, 7, dir > 0 ? 0.2 : Math.PI - 0.2, dir > 0 ? Math.PI * 0.9 : Math.PI * 1.9);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = FC.goldSoft;
      ctx.stroke();
    });
  }

  _ellipse(ctx, cx, cy, rx, ry, fill) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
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

  _text(ctx, text, x, y, size, color, align, baseline) {
    ctx.fillStyle = color;
    ctx.font = fontPx(size) + 'px ' + FONT_TABLE.title;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillText(text, x, y);
  }

  _wrapText(ctx, text, x, y, maxW, lineH, size, color, maxLines) {
    ctx.fillStyle = color;
    ctx.font = fontPx(size) + 'px ' + FONT_TABLE.title;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    let line = '';
    let n = 0;
    for (let i = 0; i < text.length; i++) {
      const test = line + text[i];
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, y + n * lineH);
        n += 1;
        if (maxLines && n >= maxLines) return;
        line = text[i];
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, y + n * lineH);
  }
}

module.exports = { FairyScene };
