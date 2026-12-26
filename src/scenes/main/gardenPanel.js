// gardenPanel.js —— 由 MainScene.js 拆分而来
// 花园（园艺）：田畦几何/苗木绘制/播种条/面板与交互
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾），保持 this 语义不变。
const { GARDEN_CONFIG, LAYOUT_GARDEN, fontPx } = require('../../config');
const { fmtBtn } = require('../../format');
const { hitRect } = require('../../input');
const { FONT_TABLE } = require('../../assets');
const vp = require('../../viewport');
const mixin = {
  // 成熟可收获的格子数(入口亮点用)
  _gardenReadyCount() {
    const gs = this.gardenSys;
    let n = 0;
    for (let i = 0; i < GARDEN_CONFIG.PLOT_COUNT; i++) {
      if (gs.plotView(i) === 'ready') n++;
    }
    return n;
  },

  // ---- 等距田畦几何(下标 i = row*4+col；单元格几何中心即栽种点) ----
  _gardenCellCenter(i) {
    const g = LAYOUT_GARDEN.grid;
    const row = Math.floor(i / g.cols);
    const col = i % g.cols;
    return { x: g.cx + (col - row) * g.a, y: g.topY + (col + row + 1) * g.b };
  },

  // 菱形命中：|dx|/a + |dy|/b <= hitSlack，取归一化距离最小者
  _gardenCellAt(x, y) {
    const g = LAYOUT_GARDEN.grid;
    const slack = LAYOUT_GARDEN.hitSlack;
    let best = -1;
    let bestD = 1e9;
    for (let i = 0; i < GARDEN_CONFIG.PLOT_COUNT; i++) {
      const c = this._gardenCellCenter(i);
      const d = Math.abs(x - c.x) / g.a + Math.abs(y - c.y) / g.b;
      if (d <= slack && d < bestD) { bestD = d; best = i; }
    }
    return best;
  },

  // 绘制一格菱形(scale<1 时略缩，便于描边留白)
  _gardenDiamond(ctx, c, scale) {
    const g = LAYOUT_GARDEN.grid;
    const a = g.a * scale;
    const b = g.b * scale;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - b);
    ctx.lineTo(c.x + a, c.y);
    ctx.lineTo(c.x, c.y + b);
    ctx.lineTo(c.x - a, c.y);
    ctx.closePath();
  },

  // 绘制苗木：素材地面锚点固定在 (画布宽/2, 232px) → 设计 (中心x, 中心y-plantAnchorY)
  _drawGardenPlant(ctx, images, key, stage, c) {
    const img = images['garden/plant_' + key + '_' + stage];
    if (!img) return;
    // 前几阶段素材本体很小，按阶段额外放大，否则刚播种时几乎看不见
    const st = LAYOUT_GARDEN.plantStageScale || [1, 1, 1, 1];
    const s = LAYOUT_GARDEN.plantScale * (st[stage] || 1);
    const dw = img.width / 2 * s;              // 素材 2x → 设计折半
    const dh = img.height / 2 * s;
    ctx.drawImage(img, c.x - dw / 2, c.y - LAYOUT_GARDEN.plantAnchorY * s, dw, dh);
  },

  // 前后遮挡：按 (row+col) 升序绘制(后排先画，前排盖住后排)
  _gardenDrawOrder() {
    const g = LAYOUT_GARDEN.grid;
    const arr = [];
    for (let i = 0; i < GARDEN_CONFIG.PLOT_COUNT; i++) {
      const row = Math.floor(i / g.cols);
      const col = i % g.cols;
      arr.push({ i, depth: row + col, col });
    }
    arr.sort((p, q) => (p.depth - q.depth) || (p.col - q.col));
    return arr.map((p) => p.i);
  },

  // 当前选中的播种品种(无库存时回退到第一个可用品种)
  _gardenSelectedSeed() {
    const gs = this.gardenSys;
    const list = gs.seedList();
    if (!list.length) return null;
    if (this.gardenSeedSel && gs.seedCount(this.gardenSeedSel) > 0) return this.gardenSeedSel;
    return list[0].key;
  },

  // 种子选择条：有库存的品种 → 换行 chip，返回 [{ key, count, rect }]
  _gardenSeedChips() {
    const L = LAYOUT_GARDEN.seedBar;
    const list = this.gardenSys.seedList();
    return list.map((s, idx) => {
      const row = Math.floor(idx / L.cols);
      const col = idx % L.cols;
      return {
        key: s.key, count: s.count,
        rect: { x: L.x + col * (L.chipW + L.gap), y: L.y + row * (L.chipH + L.gap), w: L.chipW, h: L.chipH },
      };
    });
  },

  // 顶部木牌：奶油纸卡(仅下圆角) + 暖木描边，遮住背景顶部的铺贴接缝与残留像素草
  _drawGardenTopBar(ctx) {
    const W = 720;
    const H = LAYOUT_GARDEN.topBar.h;
    const R = LAYOUT_GARDEN.topBar.radius;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, H - R);
    ctx.quadraticCurveTo(W, H, W - R, H);
    ctx.lineTo(R, H);
    ctx.quadraticCurveTo(0, H, 0, H - R);
    ctx.closePath();
    if (ctx.createLinearGradient) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(255,250,238,0.98)');
      g.addColorStop(1, 'rgba(249,236,211,0.98)');
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = 'rgba(255,248,232,0.97)';
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(166,112,56,0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();
    // 下沿木条：看起来像一块木牌底边
    this._roundRect(ctx, 14, H - 17, W - 28, 7, 3.5);
    ctx.fillStyle = 'rgba(180,124,64,0.55)';
    ctx.fill();
    // 木牌下方的柔和绿荫：压住背景铺贴色块的接缝(只降对比，不挡田畦)
    if (ctx.createLinearGradient) {
      const sh = ctx.createLinearGradient(0, H, 0, 320);
      sh.addColorStop(0, 'rgba(96,128,64,0.30)');
      sh.addColorStop(1, 'rgba(96,128,64,0)');
      ctx.fillStyle = sh;
      ctx.fillRect(0, H, 720, 320 - H);
    }
  },

  // 底部种子托盘：奶油纸卡(仅上圆角) + 暖木描边，遮住田畦以下的背景空位
  _drawGardenBottomBar(ctx) {
    const L = LAYOUT_GARDEN;
    const Y = L.bottomBar.y;
    const R = L.bottomBar.radius;
    ctx.beginPath();
    ctx.moveTo(0, 1280);
    ctx.lineTo(0, Y + R);
    ctx.quadraticCurveTo(0, Y, R, Y);
    ctx.lineTo(720 - R, Y);
    ctx.quadraticCurveTo(720, Y, 720, Y + R);
    ctx.lineTo(720, 1280);
    ctx.closePath();
    if (ctx.createLinearGradient) {
      const g = ctx.createLinearGradient(0, Y, 0, 1280);
      g.addColorStop(0, 'rgba(255,250,238,0.98)');
      g.addColorStop(1, 'rgba(249,236,211,0.98)');
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = 'rgba(255,248,232,0.97)';
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(166,112,56,0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();
    // 小标题"种子篮" + 分隔线
    const p = L.bottomBar.pill;
    this._roundRect(ctx, p.x, p.y, p.w, p.h, p.radius);
    ctx.fillStyle = 'rgba(110,190,150,0.38)';
    ctx.fill();
    this._text(ctx, '🌱 种子篮', p.x + p.w / 2, p.y + p.h / 2 + 1, 16, '#4C6B2A', 'center', 'middle');
    ctx.fillStyle = 'rgba(180,124,64,0.28)';
    ctx.fillRect(40, p.y + p.h + 20, 640, 2);
  },

  _drawGardenPanel(ctx, images) {
    const L = LAYOUT_GARDEN;
    const gs = this.gardenSys;
    const now = Date.now();

    // 全屏花园背景(土壤区块已格式化，栽种点=各区块几何中心)
    if (images['garden/garden_bg']) {
      ctx.drawImage(images['garden/garden_bg'], 0, 0, 720, 1280);
    } else {
      ctx.fillStyle = '#8FBE52';
      vp.fillFull(ctx);
    }
    // 顶部木牌面板(替代原来的渐变遮罩：既要可读，也要盖住背景顶部的色块接缝)
    this._drawGardenTopBar(ctx);

    // 逐格绘制(后排→前排)
    for (const i of this._gardenDrawOrder()) {
      const c = this._gardenCellCenter(i);
      const view = gs.plotView(i, now);
      if (view === 'locked') {
        this._gardenDiamond(ctx, c, 0.86);
        ctx.fillStyle = 'rgba(38,28,14,0.44)';
        ctx.fill();
        this._text(ctx, '🔒', c.x, c.y - 2, 20, 'rgba(255,216,107,0.85)', 'center', 'middle');
        // 双轨信息：这一格哪天自然长好 + 花多少铃铛币能提前开
        const dayTxt = '第' + (gs.plotUnlockDay(i) + 1) + '天';
        const price = gs.plotCoinPrice(i);
        this._text(ctx, dayTxt, c.x, c.y - 24, 10, 'rgba(255,244,220,0.92)', 'center', 'middle');
        if (price > 0) {
          const canBuy = gs.canUnlockPlotByCoin(i).ok;
          this._text(ctx, '🪙' + price, c.x, c.y + 22, 11,
            canBuy ? '#FFE08A' : 'rgba(255,236,190,0.72)', 'center', 'middle');
        }
        continue;
      }
      if (view === 'empty') {
        // 空土壤：白色虚线菱形标出可栽种点
        this._gardenDiamond(ctx, c, 0.9);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 2;
        if (ctx.setLineDash) ctx.setLineDash([6, 6]);
        ctx.stroke();
        if (ctx.setLineDash) ctx.setLineDash([]);
        continue;
      }
      // growing / ready：按生长阶段绘制苗木(stage0 刚播种的幼苗也要画出来)
      const key = gs.plotKey(i);
      const stage = gs.plotStage(i, now);
      if (stage >= 0) this._drawGardenPlant(ctx, images, key, stage, c);
      if (view === 'growing') {
        const label = this._fmtClock(gs.plotRemaining(i, now));
        ctx.font = fontPx(13) + 'px ' + FONT_TABLE.body;
        const tw = (ctx.measureText ? ctx.measureText(label).width : 40) + 16;
        this._roundRect(ctx, c.x - tw / 2, c.y + 28, tw, 20, 10);
        ctx.fillStyle = 'rgba(50,38,20,0.70)';
        ctx.fill();
        this._text(ctx, label, c.x, c.y + 38, 13, '#FFF6E0', 'center', 'middle', FONT_TABLE.body);
      } else {
        // ready：金色脉冲菱形
        ctx.globalAlpha = 0.55 + 0.45 * Math.sin(now / 250);
        this._gardenDiamond(ctx, c, 0.94);
        ctx.strokeStyle = '#FFD24A';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // 底部种子托盘(田畦下沿以下的背景空位由它遮住)
    this._drawGardenBottomBar(ctx);

    // 标题 + 状态(深棕字压奶油木牌)
    this._text(ctx, '🌻 园艺花园', L.title.x, L.title.y, L.title.fontSize, '#5A3A18', 'center', 'middle');
    this._drawFitText(
      ctx,
      '🌱×' + gs.totalSeedCount() + ' · 第' + (gs.dayIndex() + 1) + '天 · ' +
      gs.unlockedPlotCount() + '/16格 · 图鉴 ' + gs.discoveredCount() + '/16',
      300, L.status.y, 420, L.status.fontSize, '#7A5A32', 'center'
    );
    // 铃铛币余额：开格前先让玩家看到自己有多少
    this._drawCoinBalance(ctx, 588, L.status.y, 13);
    // 产物仓：每种作物独立具名入库(薄荷草/幽蓝菇…)，不是通用代币
    const crops = gs.cropList().sort((a, b) => b.count - a.count);
    const shown = crops.slice(0, 4).map((c) => c.name + '×' + c.count).join('　');
    const cropLine = crops.length
      ? '🧺 产物仓：' + shown + (crops.length > 4 ? '　等' + crops.length + '种' : '')
      : '🧺 产物仓：暂无（收获后按品种入库）';
    this._drawFitText(ctx, cropLine, 280, 132, 460, 13, '#6B4A24', 'center');

    // 种子选择条
    const selKey = this._gardenSelectedSeed();
    const chips = this._gardenSeedChips();
    if (!chips.length) {
      this._text(ctx, '还没有种子：点击猫咪收集猫薄荷时有机会捡到种子', L.hint.x, L.seedBar.y + 28, 17, '#B8761E', 'center', 'middle');
    } else {
      chips.forEach((chip) => {
        const r = chip.rect;
        const sel = chip.key === selKey;
        this._roundRect(ctx, r.x, r.y, r.w, r.h, 10);
        ctx.fillStyle = sel ? 'rgba(255,214,74,0.92)' : 'rgba(26,44,18,0.70)';
        ctx.fill();
        ctx.strokeStyle = sel ? '#FFF6E0' : 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 2;
        ctx.stroke();
        const sp = gs.species(chip.key);
        const img = sp ? images[sp.img] : null;
        if (img) this._drawAspect(ctx, img, r.x + 4, r.y + 6, 32, r.h - 12);
        this._text(ctx, '×' + chip.count, r.x + r.w - 6, r.y + r.h / 2, L.seedBar.fontSize,
          sel ? '#3A2A08' : '#FFF6E0', 'right', 'middle');
      });
      const sp = selKey ? gs.species(selKey) : null;
      this._text(ctx, '当前选中：' + (sp ? sp.name : '—') + '　点土壤播种',
        L.status.x, L.seedBar.y - 12, 16, '#6B4A24', 'center', 'middle');
    }

    // 阵型提示(变异条件) + 产量加成说明：拆成两行，长品种名不再被屏幕左右裁切
    const act = gs.activeFormationIds();
    if (act.length) {
      const names = act.map((id) => {
        const f = GARDEN_CONFIG.FORMATIONS.find((x) => x.id === id);
        return f ? f.name : id;
      }).join('、');
      this._text(ctx, '✨ 阵型已满足 → 收获 +1，可掉高级种子',
        L.formLine.x, L.formLine.y, L.formLine.fontSize, '#B8761E', 'center', 'middle');
      this._text(ctx, names, L.formLine2.x, L.formLine2.y, L.formLine2.fontSize, '#B8761E', 'center', 'middle');
    } else {
      const all = GARDEN_CONFIG.FORMATIONS.map((f) => f.name).join(' / ');
      this._text(ctx, '轮作(换家族)+1 · 同族四连+1 = 收获加成',
        L.formLine.x, L.formLine.y, L.formLine.fontSize, '#8A7A5A', 'center', 'middle');
      this._text(ctx, '阵型：' + all, L.formLine2.x, L.formLine2.y, L.formLine2.fontSize, '#8A7A5A', 'center', 'middle');
    }

    // 全园加速 / 单株催熟：网格下沿的独立双选条(左半场景A，右半场景B，各含免费/花币两颗按钮)
    const sb = L.speedBar;
    const halfW = (sb.w - 8) / 2;
    this._drawAdChoice(ctx, { x: sb.x, y: sb.y, w: halfW, h: sb.h }, {
      scene: 'garden_speed', freeLabel: '📺 全园加速', coinLabel: '🪙10 全园加速', fontSize: sb.fontSize,
    });
    this._drawAdChoice(ctx, { x: sb.x + halfW + 8, y: sb.y, w: halfW, h: sb.h }, {
      scene: 'garden_single', freeLabel: '📺 催熟 1 株', coinLabel: '🪙6 催熟', fontSize: sb.fontSize,
    });

    // 稀有/变异种子直购：种子上方的空白带，看广告免费 / 花铃铛币直购
    const sbb = L.seedBuy;
    this._drawAdChoice(ctx, sbb, {
      scene: 'garden_seed', freeLabel: '📺 免费稀有种子', coinLabel: '🪙12 直购稀有种子', fontSize: sbb.fontSize,
    });

    // 操作说明
    this._text(ctx, '选种子 → 点土壤播种 · 成熟后点收获', L.hint.x, L.hint.y, L.hint.fontSize, '#6B4A24', 'center', 'middle');

    // 关闭按钮(96×96，离右/上边缘各 24px)
    const cb = L.closeBtn;
    this._roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 12);
    ctx.fillStyle = '#B5523F';
    ctx.fill();
    this._text(ctx, '✕', cb.x + cb.w / 2, cb.y + cb.h / 2, cb.fontSize, '#FFF6E0', 'center', 'middle');
    // 「?」教程回看：与 ✕ 同尺寸，贴在左侧
    this._drawPanelHelp(ctx, cb, { radius: 12 });
  },

  _handleGardenTouch(x, y) {
    const L = LAYOUT_GARDEN;
    const gs = this.gardenSys;
    // 「?」→ 回看园艺教程(不关闭面板)
    if (this._panelHelpTouch(x, y, L.closeBtn, 'panel:garden')) return;
    // 关闭按钮 → 落盘后关闭(视觉即可点区 96×96)
    const cb = L.closeBtn;
    if (hitRect(x, y, cb)) {
      this.gardenOpen = false;
      this.gm.save();
      return;
    }
    // 加速条 / 种子直购条：两颗按钮各自独立可点(看广告免费 / 花铃铛币)
    const sb = L.speedBar;
    const halfW = (sb.w - 8) / 2;
    const speedPick = this._hitAdChoice(x, y, { x: sb.x, y: sb.y, w: halfW, h: sb.h }, 'garden_speed');
    if (speedPick) {
      if (speedPick.side === 'free') this._gardenSpeedByAd();
      else this._gardenSpeedByCoin();
      return;
    }
    const singlePick = this._hitAdChoice(x, y, { x: sb.x + halfW + 8, y: sb.y, w: halfW, h: sb.h }, 'garden_single');
    if (singlePick) {
      if (singlePick.side === 'free') this._gardenSingleByAd();
      else this._gardenSingleByCoin();
      return;
    }
    const seedPick = this._hitAdChoice(x, y, L.seedBuy, 'garden_seed');
    if (seedPick) {
      if (seedPick.side === 'free') this._gardenSeedByAd();
      else this._gardenSeedByCoin();
      return;
    }
    // 种子选择
    for (const chip of this._gardenSeedChips()) {
      if (hitRect(x, y, chip.rect)) {
        this.gardenSeedSel = chip.key;
        const sp = gs.species(chip.key);
        this._showTip('已选「' + (sp ? sp.name : chip.key) + '」种子 ×' + chip.count);
        return;
      }
    }
    // 格子点击(菱形命中)
    const i = this._gardenCellAt(x, y);
    if (i < 0) return;
    const view = gs.plotView(i);
    if (view === 'locked') {
      // 双轨：可以等第 N 天自然长好，也可以花铃铛币提前开(两次点击确认)
      // 幂等：同一次触摸的重复 touchstart 不允许把「确认」也顶掉，避免一格被误买/重复扣币
      if (this._tapBlocked('garden:plot' + i)) return;
      // 写状态前二次校验：币是否够、是否仍为锁定格、是否超出领先自然解锁上限
      const chk = gs.canUnlockPlotByCoin(i);
      if (chk.ok) {
        if (this._plotBuyAsk === i) {
          const bought = gs.unlockPlotByCoin(i);
          this._plotBuyAsk = -1;
          if (bought && bought.ok) {
            const c = this._gardenCellCenter(i);
            this.fx.burst(c.x, c.y, {
              count: 18, colors: ['#FFE7A3', '#FFC94D', '#9BFFD9'], speed: 220,
              size: 6, life: 0.8, gravity: 200, shape: 'star',
            });
            this.fx.float('铃铛币 -' + bought.price, c.x, c.y - 10, {
              color: '#FFE7A3', size: 22, life: 0.9, rise: 40,
            });
            this._showTip('开出一块新地！现在有 ' + bought.plotCount + ' 格可以种');
          } else {
            this._showTip('铃铛币不够了，先看几段广告或明天再来');
          }
        } else {
          this._plotBuyAsk = i;
          this._showTip('再点一次，花 ' + chk.price + ' 枚铃铛币提前开放这一格');
        }
        return;
      }
      this._plotBuyAsk = -1;
      if (chk.reason === 'coins') {
        this._showTip('还差 ' + chk.need + ' 枚铃铛币即可提前开放');
      } else if (chk.reason === 'lead') {
        this._showTip('这一格今天只能先开到这里，剩下的等它自然长好');
      } else {
        this._showTip('第 ' + (gs.plotUnlockDay(i) + 1) + ' 天开放这一格；前面的格可以用铃铛币提前开');
      }
      return;
    }
    this._plotBuyAsk = -1;
    if (view === 'empty') {
      const sel = this._gardenSelectedSeed();
      if (!sel) {
        this._showTip('还没有种子：点击猫咪收集猫薄荷时可能捡到');
        return;
      }
      if (gs.plant(i, sel)) {
        const sp = gs.species(sel);
        const rot = gs.rotationReady(i, sel) ? ' · 🔄轮作 +1' : '';
        this._showTip('种下「' + (sp ? sp.name : sel) + '」，约 ' + this._fmtClock(Math.round(gs.growSeconds(sel))) + ' 后成熟' + rot);
        this.gm.save();
      }
      return;
    }
    if (view === 'growing') {
      this._showTip('生长中，还剩 ' + this._fmtClock(gs.plotRemaining(i)));
      return;
    }
    // ready → 收获：固定产出该品种同名产物(×1，轮作/阵型可加成)
    const r = gs.harvest(i);
    if (r) {
      let msg = '收获「' + r.name + '」×' + r.count + '　+' + fmtBtn(r.score) + ' 猫草';
      if (r.rotation) msg += ' · 🔄轮作 +1';
      if (r.formation) msg += ' · ✨阵型 +1';
      if (r.seedBack) msg += ' · 捡到 1 粒同种种子';
      if (r.newSeed) {
        const ns = gs.species(r.newSeed);
        msg += ' · ✨变异！获得「' + (ns ? ns.name : r.newSeed) + '」种子';
      }
      this._showTip(msg);
      this.gm.save();
    }
  },
  // ============ 铃铛币加速场景(全园 / 单株 / 种子直购) ============

  // 生长中的格子数量：0 时加速类场景应该拒绝并提示，避免白扣币
  _gardenGrowingCount() {
    const gs = this.gardenSys;
    let n = 0;
    for (let i = 0; i < 16; i++) if (gs.plotView(i) === 'growing') n++;
    return n;
  },

  // 全园加速 2 小时：看广告免费路径
  _gardenSpeedByAd() {
    if (this._tapBlocked('garden:speed:ad')) return;
    if (this._gardenGrowingCount() <= 0) { this._showTip('现在没有生长中的作物，先播种再加速'); return; }
    const ad = this._adSys();
    if (!ad) { this._showTip(this._adFailText('unavailable')); return; }
    if (this._adPlaying) { this._showTip(this._adFailText('busy')); return; }
    const chk = ad.canShowPlacement('garden_speed');
    if (chk && chk.ok === false) { this._showTip('今天的全园加速广告次数用完了'); return; }
    this._adPlaying = true;
    ad.showPlacement('garden_speed', (r) => {
      this._adPlaying = false;
      if (!r || !r.ok) { this._showTip(this._adFailText(r && r.reason)); return; }
      // 写状态前二次校验：广告期间可能刚成熟，没有可加速的就别空转
      const n = this.gardenSys.speedUpAll(2 * 3600);
      if (n <= 0) { this._showTip('作物已经成熟，不需要加速'); return; }
      this._showTip('全园 ' + n + ' 株作物加速 2 小时');
      this.fx.burst(360, 600, { count: 18, colors: ['#9BFFD9', '#FFE7A3'], speed: 220, size: 6, life: 0.7, gravity: 200, shape: 'star' });
      this.gm.save();
    });
  },

  // 全园加速 2 小时：花铃铛币路径
  _gardenSpeedByCoin() {
    if (this._tapBlocked('garden:speed:coin')) return;
    if (this._gardenGrowingCount() <= 0) { this._showTip('现在没有生长中的作物，先播种再加速'); return; }
    const ac = this.gm.adCoinSys;
    if (!ac) { this._showTip('暂时用不了铃铛币，先看广告吧'); return; }
    const chk = ac.canSpendScene('garden_speed');
    if (!chk.ok) { this._showTip(this._adChoiceTip(chk)); return; }
    const paid = ac.spendScene('garden_speed');
    if (!paid.ok) { this._showTip(this._adChoiceTip(paid)); return; }
    const n = this.gardenSys.speedUpAll(2 * 3600);
    this._showTip(n > 0 ? '全园 ' + n + ' 株作物加速 2 小时' : '作物已经成熟，不需要加速');
    this.fx.burst(360, 600, { count: 18, colors: ['#9BFFD9', '#FFE7A3'], speed: 220, size: 6, life: 0.7, gravity: 200, shape: 'star' });
    this.gm.save();
  },

  // 单株催熟(剩余时间最短的一株)：看广告免费
  _gardenSingleByAd() {
    if (this._tapBlocked('garden:single:ad')) return;
    if (this._gardenGrowingCount() <= 0) { this._showTip('现在没有生长中的作物，先播种再催熟'); return; }
    const ad = this._adSys();
    if (!ad) { this._showTip(this._adFailText('unavailable')); return; }
    if (this._adPlaying) { this._showTip(this._adFailText('busy')); return; }
    const chk = ad.canShowPlacement('garden_single');
    if (chk && chk.ok === false) { this._showTip('今天的单株催熟广告次数用完了'); return; }
    this._adPlaying = true;
    ad.showPlacement('garden_single', (r) => {
      this._adPlaying = false;
      if (!r || !r.ok) { this._showTip(this._adFailText(r && r.reason)); return; }
      const i = this.gardenSys.instantMatureFirst();
      if (i < 0) { this._showTip('作物已经成熟，不需要催熟'); return; }
      this._showTip('第 ' + (i + 1) + ' 格作物立刻成熟，去收获吧');
      const c = this._gardenCellCenter(i);
      this.fx.burst(c.x, c.y, { count: 14, colors: ['#FFE7A3', '#FFC94D'], speed: 200, size: 5, life: 0.7, gravity: 180, shape: 'star' });
      this.gm.save();
    });
  },

  // 单株催熟：花铃铛币路径
  _gardenSingleByCoin() {
    if (this._tapBlocked('garden:single:coin')) return;
    if (this._gardenGrowingCount() <= 0) { this._showTip('现在没有生长中的作物，先播种再催熟'); return; }
    const ac = this.gm.adCoinSys;
    if (!ac) { this._showTip('暂时用不了铃铛币，先看广告吧'); return; }
    const chk = ac.canSpendScene('garden_single');
    if (!chk.ok) { this._showTip(this._adChoiceTip(chk)); return; }
    const paid = ac.spendScene('garden_single');
    if (!paid.ok) { this._showTip(this._adChoiceTip(paid)); return; }
    const i = this.gardenSys.instantMatureFirst();
    if (i >= 0) {
      this._showTip('第 ' + (i + 1) + ' 格作物立刻成熟，去收获吧');
      const c = this._gardenCellCenter(i);
      this.fx.burst(c.x, c.y, { count: 14, colors: ['#FFE7A3', '#FFC94D'], speed: 200, size: 5, life: 0.7, gravity: 180, shape: 'star' });
    }
    this.gm.save();
  },

  // 稀有/变异种子直购：看广告免费
  _gardenSeedByAd() {
    if (this._tapBlocked('garden:seed:ad')) return;
    const ad = this._adSys();
    if (!ad) { this._showTip(this._adFailText('unavailable')); return; }
    if (this._adPlaying) { this._showTip(this._adFailText('busy')); return; }
    const chk = ad.canShowPlacement('garden_seed');
    if (chk && chk.ok === false) { this._showTip('今天的稀有种子广告次数用完了'); return; }
    this._adPlaying = true;
    ad.showPlacement('garden_seed', (r) => {
      this._adPlaying = false;
      if (!r || !r.ok) { this._showTip(this._adFailText(r && r.reason)); return; }
      const sp = this.gardenSys.grantRareSeed();
      if (sp) this._showTip('获得稀有种子「' + sp.name + '」×1');
      this.gardenSeedSel = sp ? sp.key : this.gardenSeedSel;
      this.gm.save();
    });
  },

  // 稀有/变异种子直购：花铃铛币路径
  _gardenSeedByCoin() {
    if (this._tapBlocked('garden:seed:coin')) return;
    const ac = this.gm.adCoinSys;
    if (!ac) { this._showTip('暂时用不了铃铛币，先看广告吧'); return; }
    const chk = ac.canSpendScene('garden_seed');
    if (!chk.ok) { this._showTip(this._adChoiceTip(chk)); return; }
    const paid = ac.spendScene('garden_seed');
    if (!paid.ok) { this._showTip(this._adChoiceTip(paid)); return; }
    const sp = this.gardenSys.grantRareSeed();
    if (sp) this._showTip('获得稀有种子「' + sp.name + '」×1');
    this.gardenSeedSel = sp ? sp.key : this.gardenSeedSel;
    this.gm.save();
  },
};

module.exports = mixin;
