// cosmeticPanel.js —— 由 MainScene.js 拆分而来
// 外观 / 合成面板（网格/空态引导/滚动/合成列表/材料格/摆件数据）
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾），保持 this 语义不变。
const { GARDEN_CONFIG, COSMETIC_ITEMS, COSMETIC_RARITY, LAYOUT_COSMETIC, LAYOUT_COSMETIC_SLOTS, COSMETIC_CONFIG, SYNTH_CONFIG, AD_CONFIG, COSMETIC_TABS, LAYOUT_UPGRADE, MINE_LAYERS, REFINED_MATERIALS, fontPx } = require('../../config');
const { FONT_TABLE } = require('../../assets');
const { MineralSystem } = require('../../MineralSystem');
const { hitRect } = require('../../input');
const vp = require('../../viewport');
const mixin = {
  // ============ 外观系统：主场景挂饰绘制 & 外观背包面板 ============

  // 在主场景背景上绘制已放置的外观(按位置绘制)
  // wall=挂饰(挂墙上) / yard=玩具(放院子)，位置由 LAYOUT_COSMETIC_SLOTS 定义
  _drawHomeCosmetics(ctx, images) {
    const cs = this.gm.cosmeticSys;
    if (!cs) return;
    const ox = -this.camX; // 世界层随相机平移(挂饰锚定在庭院世界坐标上)
    // 挂饰按位置绘制(带特殊特效的外观先画一层灵光底，形成"占位特效"观感)
    // 格位是底图上的平行四边形：道具统一画在格位正中(cx/cy)
    cs.getEquippedSlots('wall').forEach((id, i) => {
      if (!id) return;
      if (i >= LAYOUT_COSMETIC_SLOTS.wall.length) return;
      this._drawPlacedItem(ctx, ox, LAYOUT_COSMETIC_SLOTS.wall[i], id, 'wall', i, images);
    });
    // 玩具按位置绘制
    cs.getEquippedSlots('yard').forEach((id, i) => {
      if (!id) return;
      if (i >= LAYOUT_COSMETIC_SLOTS.yard.length) return;
      this._drawPlacedItem(ctx, ox, LAYOUT_COSMETIC_SLOTS.yard[i], id, 'yard', i, images);
    });
    // 未解锁格位：常态显示锁图标 + 解锁条件(放置模式下由 _drawPlacementSlots 接管，避免重复)
    if (!(this.placementMode && this.placementMode.active)) {
      ['wall', 'yard'].forEach((slot) => {
        (LAYOUT_COSMETIC_SLOTS[slot] || []).forEach((s, i) => {
          if (cs.isSlotUnlocked(slot, i)) return;
          this._drawSlotLock(ctx, s.cx + ox, s.cy, cs.slotLockText(slot, i));
        });
      });
    }
  },

  // 未解锁格位的锁牌：深色半透明底 + 🔒 + 解锁条件文案(世界层，随相机平移)
  _drawSlotLock(ctx, x, y, text) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = 76;
    const h = 48;
    this._roundRect(ctx, x - w / 2, y - h / 2, w, h, 10);
    ctx.fillStyle = 'rgba(28,22,14,0.55)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,238,190,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // 锁图标用矢量绘制(不依赖 emoji 字体)：
    ctx.strokeStyle = '#EFE7D6';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y - 9, 6, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#EFE7D6';
    ctx.fillRect(x - 9, y - 9, 18, 13);
    ctx.fillStyle = 'rgba(28,22,14,0.85)';
    ctx.beginPath();
    ctx.arc(x, y - 3, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '12px ' + FONT_TABLE.body;
    ctx.fillStyle = '#FFE9A8';
    ctx.fillText(text, x, y + 17);
    ctx.restore();
  },

  // 绘制一件已放置外观：居中于格位，放置瞬间播放「弹出 + 金色光环 + 星屑」动画
  //   placeFx: { slot, pos, t, dur } 由放置成功时写入，update 里计时
  _drawPlacedItem(ctx, ox, s, id, slot, pos, images) {
    const cs = this.gm.cosmeticSys;
    const def = cs && cs.getItemDef ? cs.getItemDef(id) : null;
    if (!def) return;
    const fx = this.placeFx;
    const active = fx && fx.slot === slot && fx.pos === pos;
    let scale = 1;
    let alpha = 1;
    let k = -1;
    if (active) {
      k = Math.min(1, fx.t / fx.dur);
      // easeOutBack：0.35 → 1(带一点过冲回弹)
      const c1 = 1.70158;
      const c3 = c1 + 1;
      const e = 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
      scale = 0.35 + 0.65 * e;
      alpha = Math.min(1, k * 3);
    }
    const size = s.size * scale;
    const cx = s.cx + ox;
    ctx.save();
    ctx.globalAlpha = alpha;
    this._drawSpecialAura(ctx, cx, s.cy, size, cs.getSpecial(id));
    const img = images[def.icon] || (def.fallbackIcon ? images[def.fallbackIcon] : null);
    if (img) {
      ctx.drawImage(img, cx - size / 2, s.cy - size / 2, size, size);
    } else {
      // 缺图兜底：画一个带问号的浅色方块，保证新外观还没美术图时庭院里也看得见
      this._roundRect(ctx, cx - size / 2, s.cy - size / 2, size, size, 10);
      ctx.fillStyle = 'rgba(255,250,240,0.85)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(120,90,60,0.7)';
      ctx.stroke();
      ctx.fillStyle = 'rgba(120,90,60,0.85)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = Math.max(14, Math.round(size * 0.42)) + 'px ' + FONT_TABLE.body;
      ctx.fillText('?', cx, s.cy);
    }
    ctx.restore();
    // 光环 + 星屑(只在放置动画期间)
    if (k >= 0 && k < 1) {
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.85;
      ctx.strokeStyle = '#FFD75E';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, s.cy, s.size * (0.4 + k * 1.15), 0, Math.PI * 2);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '16px ' + FONT_TABLE.body;
      for (let i = 0; i < 4; i++) {
        const a = (Math.PI / 2) * i + k * 1.2;
        const rr = s.size * (0.45 + k * 0.55);
        ctx.globalAlpha = (1 - k) * 0.9;
        ctx.fillText('✨', cx + Math.cos(a) * rr, s.cy + Math.sin(a) * rr * 0.6);
      }
      ctx.restore();
    }
  },

  // 外观背包面板(全屏遮罩 + 卡片 + 背包/合成/材料 三标签 + 加成总览)
  // 背包展示已收集外观(点击选中→进入放置模式→在庭院点击位置放置)
  _drawCosmeticPanel(ctx, images) {
    const L = LAYOUT_COSMETIC;
    const cs = this.gm.cosmeticSys;
    if (!cs) return;

    // 全屏遮罩
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    vp.fillFull(ctx);

    // 卡片底板
    const c = L.card;
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 20);
    ctx.fillStyle = 'rgba(250,240,220,0.97)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(166,112,56,0.9)';
    ctx.stroke();

    // 标题
    this._text(ctx, '外观背包', L.title.x, L.title.y, L.title.fontSize, '#4A2C12', 'center', 'middle');

    // 关闭按钮
    const cb = L.closeBtn;
    this._roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 14);
    ctx.fillStyle = 'rgba(181,82,63,0.95)';
    ctx.fill();
    this._text(ctx, '✕', cb.x + cb.w / 2, cb.y + cb.h / 2, cb.fontSize, '#FFF6E0', 'center', 'middle');
    // 「?」教程回看：与 ✕ 同尺寸，贴在左侧
    this._drawPanelHelp(ctx, cb, { radius: 14 });

    // 分类标签(背包/合成/材料)：未解锁的标签画 🔒 并置灰(点击弹一次性说明气泡)
    const tabs = L.tabs;
    const tabW = (c.w - 20) / tabs.items.length;
    tabs.items.forEach((label, i) => {
      const tx = c.x + 10 + i * tabW;
      const active = i === this.cosmeticTab;
      const tabDef = COSMETIC_TABS[i] || { id: String(i), unlockType: -1 };
      const tabUnlocked = this._tabUnlocked(tabDef);
      const tabArt = images && images[active ? 'ui/tab_on' : 'ui/tab_off'];
      if (tabArt && tabArt.width) {
        ctx.save();
        if (!tabUnlocked) ctx.globalAlpha = 0.55;
        this._draw9Slice(ctx, tabArt, tx, tabs.y, tabW - 4, tabs.h,
          Math.round(tabArt.width * 0.28), Math.round(tabArt.height * 0.42));
        ctx.restore();
      } else {
        this._roundRect(ctx, tx, tabs.y, tabW - 4, tabs.h, 8);
        ctx.fillStyle = active ? 'rgba(166,112,56,0.85)'
          : (tabUnlocked ? 'rgba(220,200,170,0.7)' : 'rgba(200,190,178,0.55)');
        ctx.fill();
      }
      this._text(ctx, label, tx + (tabW - 4) / 2 - (tabUnlocked ? 0 : 8), tabs.y + tabs.h / 2, tabs.fontSize,
        tabArt ? (active ? '#FFF7EE' : '#5A3A1E') : (active ? '#FFF6E0' : (tabUnlocked ? '#5A3A1E' : '#9A8E80')),
        'center', 'middle');
      if (!tabUnlocked) {
        // 新UI：猫头小锁(icon_lock)，缺图回退 emoji
        const lockArt = images && images['ui/icon_lock'];
        if (lockArt && lockArt.width) ctx.drawImage(lockArt, tx + tabW - 30, tabs.y + (tabs.h - 20) / 2, 20, 20);
        else this._text(ctx, '🔒', tx + tabW - 20, tabs.y + tabs.h / 2, 16, '#FFD86B', 'center', 'middle');
      }
    });

    // 内容区(背包网格 / 合成配方 / 材料库存) —— 超出视口部分拖动列表滚动查看
    if (this.cosmeticTab === 1) {
      this._drawSynthList(ctx, images, cs);
    } else if (this.cosmeticTab === 2) {
      this._drawCosmeticHerbs(ctx, images, cs);
    } else if (this.cosmeticTab === 3) {
      this._drawEnchantList(ctx, images, cs);
    } else {
      this._drawCosmeticGrid(ctx, images, cs);
    }
    this._drawCosmeticScrollbar(ctx, cs);

    // 加成总览(当前庭院装饰提供的加成)
    const bonus = cs.getBonusSummary();
    if (bonus.length > 0) {
      const txt = bonus.map((b) => b.label + ' +' + b.value + '%').join('  ');
      this._drawFitText(ctx, txt, 360, L.bonus.y, L.card.w - 40, L.bonus.fontSize, '#4A2C12', 'center');
    } else {
      this._text(ctx, '从背包选中外观→放置到庭院可获得加成', 360, L.bonus.y, L.bonus.fontSize, '#8A6A4E', 'center', 'middle');
    }
    // 背包底部广告按钮：左看广告免费领，右用铃铛币直接领；领取后整块不再显示
    if (this._cosmeticAdVisible()) {
      this._drawAdChoice(ctx, L.adBtn, {
        scene: 'starter_cosmetic',
        freeLabel: '📺 看广告 领外观',
        coinLabel: '🪙' + (this.gm.adCoinSys ? this.gm.adCoinSys.scenePrice('starter_cosmetic') : 0) + ' 直接领',
      });
    }
  },

  // 背包面板底部广告按钮是否可见：未领取过起步外观点位
  _cosmeticAdVisible() {
    const adSys = this._adSys();
    return !!(adSys && !adSys.isClaimed(AD_CONFIG.POINT_STARTER_COSMETIC));
  },

  // 背包网格(4列，纯展示已收集的外观，点击选中后放置到庭院)
  _drawCosmeticGrid(ctx, images, cs) {
    const L = LAYOUT_COSMETIC;
    const items = cs.getItemsByTab('背包');
    const g = L.grid;
    const off = this.cosmeticScroll;
    ctx.save();
    ctx.beginPath();
    ctx.rect(g.x - 4, L.view.y - 4, g.cols * (g.cellW + g.gap) + 8, L.view.h + 8);
    ctx.clip();
    items.forEach((def, i) => {
      const col = i % g.cols;
      const row = Math.floor(i / g.cols);
      const x = g.x + col * (g.cellW + g.gap);
      const y = g.y + row * (g.cellH + g.gap) - off;
      // 跳过视口外的格子(仍被 clip 兜底)
      if (y + g.cellH < L.view.y || y > L.view.y + L.view.h) return;
      // 格子底板(品质边框)
      const rar = COSMETIC_RARITY[def.rarity] || COSMETIC_RARITY.common;
      this._roundRect(ctx, x, y, g.cellW, g.cellH, 10);
      ctx.fillStyle = 'rgba(255,250,240,0.9)';
      ctx.fill();
      ctx.lineWidth = rar.glow ? 3 : 2;
      ctx.strokeStyle = rar.color;
      ctx.stroke();
      // 图标(缺图时用占位块兜底，不阻塞显示)
      const img = images[def.icon] || (def.fallbackIcon ? images[def.fallbackIcon] : null);
      const iconSize = Math.min(g.cellW - 20, 70);
      if (img) {
        ctx.drawImage(img, x + (g.cellW - iconSize) / 2, y + 8, iconSize, iconSize);
      } else {
        this._roundRect(ctx, x + (g.cellW - iconSize) / 2, y + 8, iconSize, iconSize, 10);
        ctx.fillStyle = 'rgba(150,150,150,0.42)';
        ctx.fill();
        this._text(ctx, '?', x + g.cellW / 2, y + 8 + iconSize / 2, 26, 'rgba(120,120,120,0.8)', 'center', 'middle');
      }
      // 名称
      this._text(ctx, def.name, x + g.cellW / 2, y + g.cellH - 22, 14, '#4A2C12', 'center', 'middle');
      // 数量(>1时显示)
      const count = cs.getCount(def.id);
      if (count > 1) {
        this._text(ctx, '×' + count, x + g.cellW - 12, y + 12, 13, '#8A6A4E', 'right', 'top');
      }
      // 已放置到庭院的标记(挂饰上墙/玩具进院子)
      if (cs.isEquipped(def.id, 'wall') || cs.isEquipped(def.id, 'yard')) {
        ctx.fillStyle = '#3E7D3A';
        ctx.beginPath();
        ctx.arc(x + 12, y + 12, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      // 特殊特效角标(高品质外观统一占位)
      const sp = cs.getSpecial(def.id);
      if (sp) this._drawSpecialBadge(ctx, x + 14, y + g.cellH - 36, 22, sp);
    });
    ctx.restore();
    if (items.length === 0) {
      const E = L.empty;
      this._text(ctx, '背包空空如也', 360, E.textY, E.textFS, '#8A6A4E', 'center', 'middle');
      this._text(ctx, '到合成页面或喵星的交易中心获取外观吧', 360, E.tipY, E.tipFS, '#AA8A6E', 'center', 'middle');
      this._drawCosmeticEmptyLinks(ctx);
      this._text(ctx, '外观选中后可放置到庭院，提供猫草产出加成', 360, E.hintY, E.hintFS, '#AA8A6E', 'center', 'middle');
    }
  },

  // 空背包引导入口的矩形(合成/交易中心/看广告领外观)——按可用性过滤后居中排布
  // 返回 [{ id, label, x, y, w, h }]，供绘制与点击命中共用
  _cosmeticEmptyLinks() {
    const E = LAYOUT_COSMETIC.empty;
    const list = E.links.filter((lk) => {
      if (lk.id !== 'ad' && lk.id !== 'ad_coin') return true;
      // 外观福利只能领一次：领过之后「看广告」和「花铃铛币」两个入口都收起来
      const adSys = this._adSys();
      return !(adSys && adSys.isClaimed(AD_CONFIG.POINT_STARTER_COSMETIC));
    });
    const total = list.reduce((s, lk) => s + lk.w, 0) + E.linkGap * (list.length - 1);
    let x = 360 - total / 2;
    return list.map((lk) => {
      const r = { id: lk.id, label: lk.label, x, y: E.linkY, w: lk.w, h: E.linkH };
      x += lk.w + E.linkGap;
      return r;
    });
  },

  // 绘制空背包引导入口(奶油小圆角按钮，可点击直达)
  _drawCosmeticEmptyLinks(ctx) {
    const E = LAYOUT_COSMETIC.empty;
    this._cosmeticEmptyLinks().forEach((r) => {
      this._roundRect(ctx, r.x, r.y, r.w, r.h, 12);
      ctx.fillStyle = 'rgba(166,112,56,0.85)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(120,74,34,0.9)';
      ctx.stroke();
      this._text(ctx, r.label, r.x + r.w / 2, r.y + r.h / 2, E.linkFS, '#FFF6E0', 'center', 'middle');
    });
  },

  // 空背包引导入口点击：合成→切到合成页；交易中心→去喵星(未解锁则提示)；广告→领取普通外观
  _handleCosmeticEmptyLink(x, y) {
    const links = this._cosmeticEmptyLinks();
    for (let i = 0; i < links.length; i++) {
      const r = links[i];
      if (!hitRect(x, y, r)) continue;
      if (r.id === 'synth') {
        const ss = this.gm.synthSys;
        if (ss && ss.isUnlocked()) {
          this.cosmeticTab = 1;
          this.cosmeticScroll = 0;
        } else {
          this._showTip('解锁白猫妹妹后可进行外观合成');
        }
      } else if (r.id === 'trade') {
        if (this.gm.getCatCount(6) > 0) {
          // 直达喵星并自动展开交易中心：切场景后由 OuterSpaceScene.enter 消费该标记
          this.gm.pendingOuterOpen = 'trade';
          this.cosmeticOpen = false;
          this.switchScene('OuterSpace');
        } else {
          this._showTip('交易中心还未开张，拥有老板猫后自动解锁');
        }
      } else if (r.id === 'ad') {
        this._claimStarterCosmetic();
      } else if (r.id === 'ad_coin') {
        // 第二条路：不想看广告就花铃铛币，币不够只提示差多少
        this._claimStarterCosmeticByCoin();
      }
      return;
    }
  },

  // 当前标签的可滚动视口：合成页产线栏、材料页种子转化条固定在上方
  _cosmeticViewport() {
    const L = LAYOUT_COSMETIC;
    if (this.cosmeticTab === 1) return L.list;
    if (this.cosmeticTab === 2) return { y: L.herbs.gridY, h: L.view.y + L.view.h - L.herbs.gridY };
    if (this.cosmeticTab === 3) return L.list;
    return L.view;
  },

  // 内容高度(背包网格/合成列表/材料网格)与滚动上限
  _cosmeticContentHeight(cs) {
    const L = LAYOUT_COSMETIC;
    if (this.cosmeticTab === 1) {
      const n = this._synthRows().length; // 升级配方(材料) + 外观配方
      return n * (L.synth.rowH + L.synth.gap);
    }
    if (this.cosmeticTab === 3) {
      const es = this.gm.enchantSys;
      const n = es ? es.recipes().length : 0;
      return n * (L.synth.rowH + L.synth.gap);
    }
    if (this.cosmeticTab === 0) {
      const items = cs ? cs.getItemsByTab('背包') : [];
      const rows = Math.ceil(items.length / L.grid.cols);
      return rows * (L.grid.cellH + L.grid.gap);
    }
    const slots = this._materialSlots(cs);
    const rows = Math.ceil(slots.length / L.grid.cols);
    return rows * (L.grid.cellH + L.grid.gap);
  },

  // 滚动偏移钳制到有效范围
  _clampCosmeticScroll(cs) {
    const L = LAYOUT_COSMETIC;
    const max = Math.max(0, this._cosmeticContentHeight(cs) - this._cosmeticViewport().h);
    if (this.cosmeticScroll > max) this.cosmeticScroll = max;
    if (this.cosmeticScroll < 0) this.cosmeticScroll = 0;
    return max;
  },

  // 滚动条：仅内容高于视口时显示(细条 + 滑块)，提示可拖动滚动
  _drawCosmeticScrollbar(ctx, cs) {
    const L = LAYOUT_COSMETIC;
    const S = L.scroll;
    const vp = this._cosmeticViewport();
    const max = this._clampCosmeticScroll(cs);
    if (max <= 0) return;
    const contentH = max + vp.h;
    // 轨道
    ctx.fillStyle = 'rgba(150,120,90,0.22)';
    ctx.fillRect(S.x, vp.y, S.w, vp.h);
    // 滑块(新UI：猫头滚动条把手 scroll_handle，缺图回退棕色圆角条)
    const thumbH = Math.max(S.minThumb, vp.h * (vp.h / contentH));
    const thumbY = vp.y + (vp.h - thumbH) * (this.cosmeticScroll / max);
    const handle = this._lastImages && this._lastImages['ui/scroll_handle'];
    if (handle && handle.width) {
      ctx.drawImage(handle, S.x - 2, thumbY, S.w + 4, thumbH);
      return;
    }
    this._roundRect(ctx, S.x, thumbY, S.w, thumbH, S.w / 2);
    ctx.fillStyle = 'rgba(166,112,56,0.85)';
    ctx.fill();
  },

  // 打开背包/合成页时结算离线完成的合成任务(交付外观 + 庆祝)
  _settleSynthOnOpen() {
    const ss = this.gm.synthSys;
    if (!ss || !ss.settle) return;
    const res = ss.settle();
    if (!res || !res.count) return;
    const names = res.tasks.map((t) => {
      const d = COSMETIC_ITEMS.find((c) => c.id === t.itemId);
      return d ? d.name : t.itemId;
    });
    this._showTip('合成完成 ×' + res.count + '：' + names.join('、'));
    const last = res.tasks[res.tasks.length - 1];
    const def = COSMETIC_ITEMS.find((c) => c.id === last.itemId);
    if (def) this._startCelebrate(def);
  },

  // 合成页行集合：升级配方(材料)在前、外观配方在后；返回 [{ kind, def }]
  _synthRows() {
    const ss = this.gm.synthSys;
    if (!ss || !ss.isUnlocked()) return [];
    const rows = [];
    (ss.getUpgradeRecipes ? ss.getUpgradeRecipes() : []).forEach((d) => rows.push({ kind: 'upgrade', def: d }));
    ss.getRecipes().forEach((d) => rows.push({ kind: 'recipe', def: d }));
    return rows;
  },

  // 材料标签格位：16 园艺材料(逐品种) + 16 精炼矿材(逐层) + 9 中间材料
  // 每格标注来源；来源未解锁时该格显示 🔒 与解锁条件
  _materialSlots(cs) {
    const gm = this.gm;
    const gardenOk = gm.godMode || gm.getCatCount(GARDEN_CONFIG.UNLOCK_TYPE) > 0;
    const synthOk = gm.godMode || gm.getCatCount(COSMETIC_CONFIG.SYNTH_UNLOCK_TYPE) > 0;
    const mineOk = gm.godMode || gm.getCatCount(5) > 0;
    const gs = this.gardenSys;
    const ms = MineralSystem.Instance || gm.mineralSys || null;
    const maxLayer = ms ? Math.max(1, ms.maxLayerUnlocked || 0) : 0;
    const out = [];
    // 园艺材料：按家族分段，族内 rank 1→4(收获即入库，无需加工)
    GARDEN_CONFIG.FAMILIES.forEach((f) => {
      GARDEN_CONFIG.SPECIES.filter((s) => s.family === f.id).forEach((s) => {
        out.push({
          id: s.key, name: s.name, icon: s.img, emoji: null,
          count: gs ? gs.getCropCount(s.key) : 0,
          source: '花园 · ' + f.name, locked: !gardenOk,
        });
      });
    });
    // 精炼矿材：按层分段，宝石在前、金属在后；未开放层(下钻不足)置灰
    MINE_LAYERS.forEach((layer, li) => {
      const types = [layer.match.ownGem, layer.match.ownMetal];
      types.forEach((type) => {
        const ref = REFINED_MATERIALS.find((r) => r.type === type);
        if (!ref) return;
        const layerOpen = maxLayer >= li;
        out.push({
          id: ref.key, name: ref.name, icon: ref.icon, emoji: null,
          count: mineOk && layerOpen && ms ? ms.getRefined(type) : 0,
          source: !mineOk ? '矿洞 · 暹罗矿工' : (layerOpen ? '提炼 · L' + li + ' ' + layer.name : '下钻到 L' + li + ' 解锁'),
          locked: !mineOk || !layerOpen,
        });
      });
    });
    // 中间材料：16 品种精华 → 4 族月华精华 → 星辉核心(即时合成)
    SYNTH_CONFIG.SPECIES_ESSENCES.concat(SYNTH_CONFIG.ESSENCE_TIER2 || []).forEach((e) => out.push({
      id: e.id, name: e.name, icon: e.icon, emoji: null,
      count: cs ? cs.getMaterialCount(e.id) : 0,
      source: '合成 · 白猫妹妹', locked: !synthOk,
    }));
    if (SYNTH_CONFIG.CORE) {
      out.push({
        id: SYNTH_CONFIG.CORE.id, name: SYNTH_CONFIG.CORE.name,
        icon: SYNTH_CONFIG.CORE.icon, emoji: null,
        count: cs ? cs.getMaterialCount(SYNTH_CONFIG.CORE.id) : 0,
        source: '合成 · 白猫妹妹', locked: !synthOk,
      });
    }
    return out;
  },

  // 合成标签：当前材料一览 + 升级配方(材料) + 外观配方列表(配方多时拖动滚动)
  _drawSynthList(ctx, images, cs) {
    const L = LAYOUT_COSMETIC;
    const S = L.synth;
    const ss = this.gm.synthSys;
    // 未解锁：整区锁定提示
    if (!ss || !ss.isUnlocked()) {
      this._text(ctx, '🔒', 360, 470, 72, '#8A6A4E', 'center', 'middle');
      this._text(ctx, '拥有白猫妹妹后解锁外观合成', 360, 550, 24, '#4A2C12', 'center', 'middle');
      this._text(ctx, '白猫妹妹可在猫咪列表中获得', 360, 588, 18, '#8A6A4E', 'center', 'middle');
      return;
    }
    // 当前材料一览并入各升级行的"拥有/需要"计数，避免与标签栏争同一行空间
    // 产线栏固定在上方(槽位卡/广告加速/取消)，配方列表在下方滚动
    this._drawSynthQueue(ctx, images, ss);
    // 行：升级配方(材料) + 外观配方，图标 + 名称 + 需求 + 加成 + 按钮
    const rows = this._synthRows();
    const off = this.cosmeticScroll;
    const vp = L.list;
    ctx.save();
    ctx.beginPath();
    ctx.rect(S.x - 4, vp.y - 4, S.rowW + 8, vp.h + 8);
    ctx.clip();
    rows.forEach((row, i) => {
      const def = row.def;
      const isUp = row.kind === 'upgrade';
      const x = S.x;
      const y = S.y + i * (S.rowH + S.gap) - off;
      if (y + S.rowH < vp.y || y > vp.y + vp.h) return;
      const rar = isUp ? null : (COSMETIC_RARITY[def.rarity] || COSMETIC_RARITY.common);
      const can = isUp ? ss.canUpgrade(def.id) : ss.canSynth(def.id);
      // 行底板(升级行=绿边，外观行=品质边)
      this._roundRect(ctx, x, y, S.rowW, S.rowH, 10);
      ctx.fillStyle = isUp ? 'rgba(244,252,240,0.92)' : 'rgba(255,250,240,0.9)';
      ctx.fill();
      ctx.lineWidth = (rar && rar.glow) ? 3 : 2;
      ctx.strokeStyle = isUp ? 'rgba(62,125,58,0.85)' : rar.color;
      ctx.stroke();
      // 图标
      const img = images[def.icon] || (def.fallbackIcon ? images[def.fallbackIcon] : null);
      const iy = y + (S.rowH - S.iconSize) / 2;
      if (img) {
        ctx.drawImage(img, x + 10, iy, S.iconSize, S.iconSize);
      } else {
        // 缺图兜底：占位块(交叉合成道具尚无原图时不至于空白)
        this._roundRect(ctx, x + 10, iy, S.iconSize, S.iconSize, 10);
        ctx.fillStyle = 'rgba(150,150,150,0.42)';
        ctx.fill();
        this._text(ctx, '?', x + 10 + S.iconSize / 2, iy + S.iconSize / 2, 24, 'rgba(120,120,120,0.8)', 'center', 'middle');
      }
      const tx = x + 10 + S.iconSize + 12;
      // 名称
      this._text(ctx, (isUp ? '↑ ' : '') + def.name, tx, y + 24, S.nameFS,
        isUp ? LAYOUT_UPGRADE.nameColor : rar.color, 'left', 'middle');
      if (isUp) {
        // 升级行：按层级展示消耗
        //   tier1: 3 个「同名作物」→ 该品种专属精华(不可用同族其他品种替代)
        //   tier2: 同族 3 个不同品种精华按 2/2/1 → 月华精华
        //   tier3: 任意 2 个月华精华 → 星辉核心
        const need = def.need;
        const chips = [];
        let hint = '';
        if (def.fromKeys) {
          const names = [];
          def.fromKeys.forEach((x) => {
            const sp = GARDEN_CONFIG.SPECIES.find((s) => s.key === x.key);
            const nm = sp ? sp.name : x.key;
            names.push('「' + nm + '」×' + x.n);
            chips.push({ icon: sp ? sp.img : def.fromIcon, have: ss.countMat(x.key), need: x.n });
          });
          // 括号内文案要短：行高只剩单行，fontPx 最小 14px 无法再缩，长句会顶出右侧按钮
          hint = '同名产物：' + names.join(' + ') + ' → ' + def.name + '（须同品种）';
        } else if (def.fromMats) {
          Object.keys(def.fromMats).forEach((k) => {
            const meta = ss._matMeta(k);
            chips.push({ icon: meta.icon, have: cs ? cs.getMaterialCount(k) : 0, need: def.fromMats[k] });
          });
          hint = '同族 3 个不同品种精华按图例比例合成（单品种不能凑数）';
        } else if (def.fromAnyTier2) {
          const have = (SYNTH_CONFIG.ESSENCE_TIER2 || []).reduce((n, e) => n + (cs ? cs.getMaterialCount(e.id) : 0), 0);
          chips.push({ icon: def.icon, have, need });
          hint = '任意 ' + need + ' 个月华精华(不分族) → ' + def.name;
        }
        let mx = tx;
        chips.forEach((chip) => { mx = this._drawMatChip(ctx, images, mx, y + 56, chip); });
        this._text(ctx, '→ ' + def.name + ' ×1', x + S.rowW - S.btn.w - 20, y + 56, S.matFS, '#3E7D3A', 'right', 'middle');
        this._drawFitText(ctx, hint, tx, y + 80, S.rowW - (S.iconSize + 22) - 8, 14, '#8A6A4E', 'left');
      } else {
        // 外观行：园艺材料 + 精炼矿材(第一行) / 中间材料 + 重复件(第二行)，右侧时长与加成
        const rec = ss.resolveRecipe(def.id);
        const line1 = [];
        const line2 = [];
        if (rec) {
          rec.garden.forEach((g) => line1.push({ icon: g.icon, have: g.have, need: g.need }));
          rec.mineral.forEach((m) => line1.push({ icon: m.icon, have: m.have, need: m.need }));
          rec.mats.forEach((m) => line2.push({ icon: m.icon, have: m.have, need: m.need }));
          rec.cosmetics.forEach((c) => line2.push({ icon: c.icon, have: c.have, need: c.need }));
        }
        let mx = tx;
        line1.forEach((chip) => { mx = this._drawMatChip(ctx, images, mx, y + 48, chip); });
        mx = tx;
        line2.forEach((chip) => { mx = this._drawMatChip(ctx, images, mx, y + 72, chip); });
        // 时长(右上角，按钮左侧)
        this._text(ctx, '⏱ ' + this._fmtDur(ss.getDuration(def.rarity)), x + S.rowW - S.btn.w - 20, y + 20, 13, '#8A6A4E', 'right', 'middle');
        this._drawFitText(ctx, def.bonus.desc, tx, y + 20, S.rowW - S.btn.w - (S.iconSize + 22) - 78, 13, '#8A6A4E', 'left');
      }
      // 按钮(材料够=绿，不够=灰)
      const bx = x + S.rowW - S.btn.w - 10;
      const by = y + (S.rowH - S.btn.h) / 2;
      this._roundRect(ctx, bx, by, S.btn.w, S.btn.h, 10);
      ctx.fillStyle = can ? LAYOUT_UPGRADE.btnColor : 'rgba(150,140,130,0.6)';
      ctx.fill();
      this._text(ctx, isUp ? '升级' : '合成', bx + S.btn.w / 2, by + S.btn.h / 2, S.btn.fontSize, '#FFF6E0', 'center', 'middle');
      // 特殊特效角标(高品质外观统一占位；材料升级行无特效)
      if (!isUp) {
        const sp = cs.getSpecial(def.id);
        if (sp) this._drawSpecialBadge(ctx, bx - 24, y + S.rowH / 2, 22, sp);
      }
    });
    ctx.restore();
  },

  // 材料小格：图标 + 拥有/需要(够=绿、不够=红)，返回下一个格的起始 x
  // 调试模式下材料视为无限(合成不扣材料)，统一显示绿色，避免红色 0/1 误导
  _drawMatChip(ctx, images, x, cy, chip) {
    const img = chip.icon ? images[chip.icon] : null;
    if (img) { ctx.drawImage(img, x, cy - 8, 16, 16); x += 18; }
    const txt = chip.have + '/' + chip.need;
    const enough = chip.have >= chip.need || (this.gm && this.gm.godMode);
    this._text(ctx, txt, x, cy, 12, enough ? '#3E7D3A' : '#B0561C', 'left', 'middle', FONT_TABLE.body);
    // 步进按实际字宽计算(字号放大后固定系数会重叠)
    ctx.font = fontPx(12) + 'px ' + FONT_TABLE.body;
    const tw = ctx.measureText ? ctx.measureText(txt).width : txt.length * fontPx(12) * 0.6;
    return x + Math.max(22, tw) + 8;
  },

  // 秒数 → 中文时长(90秒 / 20分 / 3小时)
  _fmtDur(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    if (s < 60) return s + '秒';
    const m = Math.floor(s / 60);
    if (m < 60) return m + '分' + (s % 60 ? (s % 60) + '秒' : '');
    const h = Math.floor(m / 60);
    return h + '小时' + (m % 60 ? (m % 60) + '分' : '');
  },

  // 产线槽位卡内的按钮矩形(加速只出现在全局最早任务上)
  // 加速双选：整行宽度、上下两条，点了不容易误触
  _queueSpeedBtnRect(i) {
    const L = LAYOUT_COSMETIC;
    const Q = L.queue;
    return { x: L.synth.x + i * (Q.cardW + Q.gap) + 8, y: Q.cardY + 78, w: Q.cardW - 16, h: 28 };
  },
  _queueCoinBtnRect(i) {
    const b = this._queueSpeedBtnRect(i);
    return { x: b.x, y: b.y + b.h + 6, w: b.w, h: b.h };
  },
  // 取消缩小到卡片右上角，不和两条加速按钮抢位置
  _queueCancelBtnRect(i) {
    const L = LAYOUT_COSMETIC;
    const Q = L.queue;
    return { x: L.synth.x + i * (Q.cardW + Q.gap) + Q.cardW - 28, y: Q.cardY + 4, w: 22, h: 20 };
  },

  // 合成产线栏：标题 + 槽位卡(进行中/排队/空闲/未解锁) + 下一槽解锁进度
  _drawSynthQueue(ctx, images, ss) {
    const L = LAYOUT_COSMETIC;
    const Q = L.queue;
    const S = L.synth;
    const QCFG = SYNTH_CONFIG.QUEUE || { BASE_SLOTS: 1, MAX_SLOTS: 3, UNLOCK_AT: [8, 24] };
    const AD = SYNTH_CONFIG.AD_SPEED || {};
    const slots = ss.getSlotCount();
    const queue = ss.getQueueView();
    const done = ss.getCompletedCount();
    const nextInfo = ss.getNextSlotInfo();
    const adSys = this._adSys();
    const adRemain = (adSys && AD.placement) ? adSys.remaining(AD.placement) : 0;

    this._text(ctx, '合成产线 · 已完成 ' + done + ' 次', S.x, Q.titleY, 15, '#4A2C12', 'left', 'middle');
    this._text(ctx, '📺 加速 ' + adRemain + '/' + (AD.dailyLimit || 5), S.x + S.rowW, Q.titleY, 13, '#8A6A4E', 'right', 'middle');

    const maxSlots = QCFG.MAX_SLOTS || 3;
    for (let i = 0; i < maxSlots; i++) {
      const x = S.x + i * (Q.cardW + Q.gap);
      const y = Q.cardY;
      this._roundRect(ctx, x, y, Q.cardW, Q.cardH, 10);
      // 未解锁槽：显示累计完成进度(第 2 槽 8 次、第 3 槽 24 次)
      if (i >= slots) {
        const atList = QCFG.UNLOCK_AT || [];
        const at = atList[i - 1] == null ? 0 : atList[i - 1];
        ctx.fillStyle = 'rgba(228,222,212,0.9)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(150,140,130,0.5)';
        ctx.stroke();
        this._text(ctx, '🔒 槽 ' + (i + 1), x + Q.cardW / 2, y + 30, 16, '#8A8078', 'center', 'middle');
        this._text(ctx, '累计完成 ' + Math.min(done, at) + '/' + at + ' 次解锁', x + Q.cardW / 2, y + 58, 12, '#A09080', 'center', 'middle');
        this._text(ctx, '还剩 ' + Math.max(0, at - done) + ' 次', x + Q.cardW / 2, y + 80, 12, '#B09070', 'center', 'middle');
        continue;
      }
      const task = queue.filter((t) => t.slot === i)[0];
      // 已解锁但空闲
      if (!task) {
        ctx.fillStyle = 'rgba(244,252,240,0.9)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(62,125,58,0.6)';
        ctx.stroke();
        this._text(ctx, '槽 ' + (i + 1) + ' · 空闲', x + Q.cardW / 2, y + 36, 15, '#3E7D3A', 'center', 'middle');
        this._text(ctx, '提交配方后自动开炼', x + Q.cardW / 2, y + 62, 12, '#6A8A5E', 'center', 'middle');
        continue;
      }
      const running = task.running;
      ctx.fillStyle = 'rgba(255,250,240,0.94)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = running ? 'rgba(62,125,58,0.85)' : 'rgba(166,112,56,0.6)';
      ctx.stroke();
      this._text(ctx, '槽 ' + (i + 1) + (running ? ' · 进行中' : ' · 排队中'), x + 8, y + 14, 12, '#5A3A1E', 'left', 'middle');
      this._text(ctx, this._fmtDur(task.remainingMs / 1000), x + Q.cardW - 34, y + 14, 12, '#8A6A4E', 'right', 'middle');
      const img = images[task.icon];
      if (img) ctx.drawImage(img, x + 8, y + 24, 28, 28);
      this._text(ctx, task.name, x + (img ? 42 : 8), y + 38, 13, '#4A2C12', 'left', 'middle');
      // 进度条
      const pw = Q.cardW - 16;
      const px = x + 8;
      const py = y + 58;
      this._roundRect(ctx, px, py, pw, 8, 4);
      ctx.fillStyle = 'rgba(166,112,56,0.22)';
      ctx.fill();
      if (task.progress > 0) {
        this._roundRect(ctx, px, py, Math.max(4, pw * task.progress), 8, 4);
        ctx.fillStyle = '#3E7D3A';
        ctx.fill();
      }
      // 广告加速(只作用于全局最早的任务) / 取消(所有任务，二次确认)
      const isFront = queue.length > 0 && queue[0].uid === task.uid;
      if (isFront) {
        const b = this._queueSpeedBtnRect(i);
        this._roundRect(ctx, b.x, b.y, b.w, b.h, 8);
        ctx.fillStyle = adRemain > 0 ? '#3E7D3A' : 'rgba(150,140,130,0.6)';
        ctx.fill();
        this._text(ctx, '📺 看广告 免费加速', b.x + b.w / 2, b.y + b.h / 2, 15, '#FFF6E0', 'center', 'middle');
        // 下边：花铃铛币直接加速(币不够就暗)
        const cb2 = this._queueCoinBtnRect(i);
        const sys = this.gm.adCoinSys;
        const chk = sys ? sys.canSpendScene('synth_speed') : { ok: false };
        this._roundRect(ctx, cb2.x, cb2.y, cb2.w, cb2.h, 8);
        ctx.fillStyle = chk.ok ? '#C98A18' : 'rgba(150,140,130,0.55)';
        ctx.fill();
        this._text(ctx, '🪙5 直接加速', cb2.x + cb2.w / 2, cb2.y + cb2.h / 2, 15, '#FFFBF0', 'center', 'middle');
      }
      const c = this._queueCancelBtnRect(i);
      this._roundRect(ctx, c.x, c.y, c.w, c.h, 6);
      ctx.fillStyle = 'rgba(181,82,63,0.9)';
      ctx.fill();
      const armed = this._queueCancelArm === task.uid && Date.now() - (this._queueCancelAt || 0) < 3000;
      this._text(ctx, armed ? '确认' : '✕', c.x + c.w / 2, c.y + c.h / 2, armed ? 10 : 12, '#FFF6E0', 'center', 'middle');
    }
    const hint = nextInfo
      ? '下一槽：累计完成 ' + nextInfo.have + '/' + nextInfo.need + ' 次（还差 ' + nextInfo.remaining + ' 次）'
      : '已解锁全部槽位：离线也会继续推进，取消全额返料';
    this._text(ctx, hint, S.x, Q.hintY, 12, '#8A6A4E', 'left', 'middle');
  },

  // 产线栏点击：广告加速 / 取消(二次确认)
  _handleQueueTouch(x, y) {
    const ss = this.gm.synthSys;
    if (!ss) return false;
    const slots = ss.getSlotCount();
    const queue = ss.getQueueView();
    for (let i = 0; i < slots; i++) {
      const task = queue.filter((t) => t.slot === i)[0];
      if (!task) continue;
      if (hitRect(x, y, this._queueCancelBtnRect(i))) {
        if (this._queueCancelArm === task.uid && Date.now() - (this._queueCancelAt || 0) < 3000) {
          const res = ss.cancel(task.uid);
          this._queueCancelArm = null;
          this._showTip(res.ok ? ('已取消「' + task.name + '」，材料已全额返还') : (res.reason || '取消失败'));
        } else {
          this._queueCancelArm = task.uid;
          this._queueCancelAt = Date.now();
          this._showTip('再点一次确认取消「' + task.name + '」（材料全额返还，已耗时作废）');
        }
        return true;
      }
      const isFront = queue.length > 0 && queue[0].uid === task.uid;
      if (isFront && hitRect(x, y, this._queueSpeedBtnRect(i))) {
        this._watchSynthSpeedAd();
        return true;
      }
      if (isFront && hitRect(x, y, this._queueCoinBtnRect(i))) {
        this._coinSynthSpeed();
        return true;
      }
    }
    return false;
  },

  // 看广告加速当前合成：剩余 ×0.7，不足 60 秒直接完成
  _watchSynthSpeedAd() {
    const adSys = this._adSys();
    const AD = SYNTH_CONFIG.AD_SPEED || {};
    if (!adSys) { this._showTip(this._adFailText('unavailable')); return; }
    if (!AD.placement) { this._showTip('加速点位未配置'); return; }
    if (adSys.remaining(AD.placement) <= 0) { this._showTip('今日加速次数已用完，明天再来'); return; }
    if (this._adPlaying) { this._showTip(this._adFailText('busy')); return; }
    // 幂等：重复 touchstart 只拉起一次加速广告
    if (this._tapBlocked('synth:speed_ad')) return;
    const self = this;
    this._adPlaying = true;
    adSys.showPlacement(AD.placement, (res) => {
      self._adPlaying = false;
      if (!res || !res.ok) { self._showTip(self._adFailText(res && res.reason)); return; }
      const ss = self.gm.synthSys;
      const r = ss ? ss.speedUp() : null;
      if (r && r.ok) {
        self._showTip(r.instant ? '加速完成，已出炉！' : ('已加速：剩余时间缩短 ' + Math.round(r.deltaMs / 1000) + ' 秒'));
      } else {
        self._showTip('当前没有进行中的合成');
      }
    });
  },

  // 花铃铛币加速当前合成(不想看广告时的替代路径，效果与看广告一致)
  _coinSynthSpeed() {
    // 幂等：一次点击只扣一次币(重复 touchstart 直接忽略)
    if (this._tapBlocked('synth:speed_coin')) return;
    const sys = this.gm.adCoinSys;
    const ss = this.gm.synthSys;
    const chk = sys ? sys.canSpendScene('synth_speed') : { ok: false, reason: 'noscene' };
    if (!chk.ok) { this._showTip(this._adChoiceTip(chk)); return; }
    // 写状态前二次校验：没有进行中的任务绝不扣币
    if (!ss || !ss.getQueueView().length) { this._showTip('当前没有进行中的合成'); return; }
    const paid = sys.spendScene('synth_speed');
    if (!paid.ok) { this._showTip(this._adChoiceTip(paid)); return; }
    const r = ss ? ss.speedUp() : null;
    if (r && r.ok) {
      this._showTip(r.instant ? '已出炉！' : ('已加速：剩余时间缩短 ' + Math.round(r.deltaMs / 1000) + ' 秒'));
    } else {
      this._showTip('当前没有进行中的合成');
    }
  },

  // 配方材料需求文本(用于材料不足提示)：按 v2 配方逐条展开
  _synthNeedText(itemId) {
    const ss = this.gm.synthSys;
    const rec = ss && ss.resolveRecipe ? ss.resolveRecipe(itemId) : null;
    if (!rec) return '';
    const parts = [];
    rec.garden.forEach((g) => parts.push(g.name + '×' + g.need));
    rec.mineral.forEach((m) => parts.push(m.name + '×' + m.need));
    rec.mats.forEach((m) => parts.push(m.name + '×' + m.need));
    rec.cosmetics.forEach((c) => parts.push(c.name + '×' + c.need));
    return parts.join(' + ');
  },

  // 附魔标签：顶部炉次状态卡 + 8 条仙魔附魔配方(可滚动)
  // 每行：图标 + 名称 + 当前阶段材料(拥有/需要) + 两条加成 + 按钮(开炉/补料/炼制中)
  _drawEnchantList(ctx, images, cs) {
    const L = LAYOUT_COSMETIC;
    const S = L.synth;
    const vp = L.list;
    const es = this.gm.enchantSys;
    if (!es || !es.anyUnlocked()) {
      this._text(ctx, '🔒', 360, 470, 72, '#8A6A4E', 'center', 'middle');
      this._text(ctx, '进入仙界或魔法学院后解锁仙魔附魔', 360, 550, 22, '#4A2C12', 'center', 'middle');
      this._text(ctx, '附魔会把主世界传说外观仙化/魔化', 360, 588, 17, '#8A6A4E', 'center', 'middle');
      return;
    }

    // ---- 顶部炉次状态卡(固定，不随列表滚动) ----
    const cardY = L.queue.cardY;
    const job = es.activeJob();
    const jr = es.jobRecipe();
    this._roundRect(ctx, S.x, cardY, S.rowW, 112, 10);
    ctx.fillStyle = job ? 'rgba(247,241,249,0.95)' : 'rgba(255,250,240,0.9)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = job
      ? (job.state === 'waiting' ? 'rgba(196,85,60,0.85)' : 'rgba(110,159,176,0.85)')
      : 'rgba(166,112,56,0.5)';
    ctx.stroke();
    if (!job) {
      this._text(ctx, '附魔炉空闲 · 一次只能炼一件', S.x + 16, cardY + 30, 18, '#4A2C12', 'left', 'middle');
      this._text(ctx, '三阶段「开灵 6h → 重铸 10h → 注灵 12h」合计约 28 小时', S.x + 16, cardY + 60, 13, '#8A6A4E', 'left', 'middle');
      this._text(ctx, '材料不足会停在「待补料」，补齐后可继续', S.x + 16, cardY + 88, 13, '#8A6A4E', 'left', 'middle');
    } else {
      const pct = es.jobProgress();
      const stageName = es.stageName(job.stage);
      this._text(ctx, jr ? jr.name : job.id, S.x + 16, cardY + 28, 19, '#4A2C12', 'left', 'middle');
      const faction = jr ? es.factionDef(jr.faction) : null;
      this._text(ctx, (faction ? faction.name + ' · ' : '') + '第 ' + (job.stage + 1) + '/' + es.stageCount() + ' 阶段 · ' + stageName,
        S.x + 16, cardY + 56, 14, '#6A5240', 'left', 'middle');
      const stTxt = job.state === 'waiting' ? '待补料' : ('剩余 ' + this._fmtDur(es.jobRemaining()));
      this._text(ctx, stTxt, S.x + S.rowW - 16, cardY + 28, 15,
        job.state === 'waiting' ? '#C4553C' : '#3E7D3A', 'right', 'middle');
      // 当前阶段进度条
      const pw = S.rowW - 32;
      const px = S.x + 16;
      const py = cardY + 76;
      this._roundRect(ctx, px, py, pw, 10, 5);
      ctx.fillStyle = 'rgba(166,112,56,0.22)';
      ctx.fill();
      if (pct > 0) {
        this._roundRect(ctx, px, py, Math.max(6, pw * pct), 10, 5);
        ctx.fillStyle = job.state === 'waiting' ? '#C4553C' : '#3E7D3A';
        ctx.fill();
      }
    }

    // ---- 配方列表(可滚动) ----
    const recipes = es.recipes();
    const off = this.cosmeticScroll;
    ctx.save();
    ctx.beginPath();
    ctx.rect(S.x - 4, vp.y - 4, S.rowW + 8, vp.h + 8);
    ctx.clip();
    recipes.forEach((r, i) => {
      const x = S.x;
      const y = S.y + i * (S.rowH + S.gap) - off;
      if (y + S.rowH < vp.y || y > vp.y + vp.h) return;
      const def = es.itemDef(r.item);
      const faction = es.factionDef(r.faction) || { name: '附魔', color: '#8A6A4E' };
      const u = es.unlockState(r.id);
      const isJob = !!(job && job.id === r.id);
      const can = es.canStart(r.id);
      const rar = COSMETIC_RARITY[(def && def.rarity) || 'legendary'] || COSMETIC_RARITY.common;

      this._roundRect(ctx, x, y, S.rowW, S.rowH, 10);
      ctx.fillStyle = isJob ? 'rgba(247,241,249,0.95)' : 'rgba(255,250,240,0.9)';
      ctx.fill();
      ctx.lineWidth = rar.glow ? 3 : 2;
      ctx.strokeStyle = isJob ? faction.color : rar.color;
      ctx.stroke();

      // 图标
      const img = images[(def && def.icon) || ''];
      const iy = y + (S.rowH - S.iconSize) / 2;
      if (img) {
        ctx.drawImage(img, x + 10, iy, S.iconSize, S.iconSize);
      } else {
        this._roundRect(ctx, x + 10, iy, S.iconSize, S.iconSize, 10);
        ctx.fillStyle = 'rgba(150,150,150,0.42)';
        ctx.fill();
        this._text(ctx, '?', x + 10 + S.iconSize / 2, iy + S.iconSize / 2, 24, 'rgba(120,120,120,0.8)', 'center', 'middle');
      }

      const tx = x + 10 + S.iconSize + 12;
      // 名称 + 阵营
      this._text(ctx, (def ? def.name : r.name), tx, y + 22, S.nameFS, faction.color, 'left', 'middle');
      this._text(ctx, '⏱ ' + this._fmtDur(es.totalSeconds(r.id)), x + S.rowW - S.btn.w - 20, y + 20, 12, '#8A6A4E', 'right', 'middle');
      // 当前阶段材料(进行中的炉次显示该阶段；否则显示第一阶段)
      const stageShown = isJob ? job.stage : 0;
      const chips = this._enchantChips(r, stageShown);
      let mx = tx;
      chips.forEach((chip) => { mx = this._drawMatChip(ctx, images, mx, y + 52, chip); });
      if (isJob) {
        this._text(ctx, '第 ' + (job.stage + 1) + ' 阶段', x + S.rowW - S.btn.w - 20, y + 52, 12, faction.color, 'right', 'middle');
      }
      // 说明行：解锁门槛 / 两条加成
      let hint;
      if (!u.factionOk) {
        hint = (r.faction === 'magic' ? '魔法学院未开放' : '仙界未开放');
      } else if (!u.hasCat) {
        hint = '需先请到对应猫咪';
      } else if (!u.hasRebirths) {
        hint = '需 ' + u.needRebirths + ' 次闭关';
      } else {
        const d1 = def && def.bonus ? def.bonus.desc : '';
        const d2 = def && def.bonus2 ? def.bonus2.desc : '';
        hint = faction.name + ' · ' + d1 + (d2 ? ' / ' + d2 : '');
      }
      this._text(ctx, hint, tx, y + 76, 12, u.unlocked ? '#8A6A4E' : '#B0561C', 'left', 'middle');

      // 按钮
      const bx = x + S.rowW - S.btn.w - 10;
      const by = y + (S.rowH - S.btn.h) / 2;
      let btnTxt = '开炉';
      let btnOn = can.ok;
      if (isJob) {
        if (job.state === 'waiting') { btnTxt = '补料'; btnOn = es.advanceCheck().ok; }
        else { btnTxt = '炼制中'; btnOn = false; }
      } else if (job) { btnTxt = '排队中'; btnOn = false; }
      this._roundRect(ctx, bx, by, S.btn.w, S.btn.h, 10);
      ctx.fillStyle = btnOn ? LAYOUT_UPGRADE.btnColor : 'rgba(150,140,130,0.6)';
      ctx.fill();
      this._text(ctx, btnTxt, bx + S.btn.w / 2, by + S.btn.h / 2, S.btn.fontSize, '#FFF6E0', 'center', 'middle');
    });
    ctx.restore();
  },

  // 附魔某阶段材料 → 材料小格(带图标)
  _enchantChips(r, stage) {
    const es = this.gm.enchantSys;
    if (!es) return [];
    const gs = r.faction === 'magic' ? this.gm.magicGardenSys : this.gm.fairyGardenSys;
    const ms = r.faction === 'magic' ? this.gm.magicMineSys : this.gm.fairyMineSys;
    return es.stageNeeds(r.id, stage).map((n) => {
      let icon = null;
      if (n.kind === 'plant' && gs && gs.species) {
        const sp = gs.species(n.key);
        icon = sp ? sp.icon : null;
      } else if (n.kind === 'ore' && ms && ms.ore) {
        const ore = ms.ore(n.key);
        icon = ore ? ore.icon : null;
      } else if (n.kind === 'mat') {
        icon = 'mine/gem_crystal';
      } else if (n.kind === 'cosmetic') {
        const d = COSMETIC_ITEMS.find((c) => c.id === n.key);
        icon = d ? d.icon : null;
      }
      return { icon, have: n.have, need: n.need };
    });
  },

  // 材料标签——全部材料(16 园艺品种 / 16 精炼矿材 / 16 品种精华 + 4 月华精华 + 1 星辉核心)与各自来源
  // 顶部固定"种子转化"条：任意 N 颗种子 → 1 颗指定家族 Lv1 种子
  _drawCosmeticHerbs(ctx, images, cs) {
    const L = LAYOUT_COSMETIC;
    const H = L.herbs;
    const g = L.grid;
    const gs = this.gardenSys;
    const slots = this._materialSlots(cs);
    const seedTotal = gs ? gs.totalSeedCount() : 0;
    const cost = GARDEN_CONFIG.SEED_CONVERT_COST || 4;

    // 种子转化固定条
    this._roundRect(ctx, g.x - 4, H.convertY - 10, g.cols * (g.cellW + g.gap) - g.gap + 8, 84, 10);
    ctx.fillStyle = 'rgba(244,252,240,0.88)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(62,125,58,0.5)';
    ctx.stroke();
    this._text(ctx, '🌱 种子转化：任意 ' + cost + ' 颗 → 1 颗指定家族 Lv1 种子（当前 ' + seedTotal + ' 颗）',
      g.x + 6, H.convertY + 8, 13, '#3E7D3A', 'left', 'middle');
    GARDEN_CONFIG.FAMILIES.forEach((f, i) => {
      const b = this._seedConvertBtnRect(i);
      this._roundRect(ctx, b.x, b.y, b.w, b.h, 8);
      ctx.fillStyle = seedTotal >= cost ? 'rgba(62,125,58,0.9)' : 'rgba(150,140,130,0.6)';
      ctx.fill();
      this._text(ctx, f.name.split('·')[0] + ' Lv1', b.x + b.w / 2, b.y + b.h / 2, 13, '#FFF6E0', 'center', 'middle');
    });

    // 材料网格(3 个来源分组连续排列，可拖动滚动)
    const vp = this._cosmeticViewport();
    const off = this.cosmeticScroll;
    ctx.save();
    ctx.beginPath();
    ctx.rect(g.x - 4, vp.y - 4, g.cols * (g.cellW + g.gap) + 8, vp.h + 8);
    ctx.clip();
    slots.forEach((s, i) => {
      const col = i % g.cols;
      const row = Math.floor(i / g.cols);
      const x = g.x + col * (g.cellW + g.gap);
      const y = H.gridY + row * (g.cellH + g.gap) - off;
      if (y + g.cellH < vp.y || y > vp.y + vp.h) return;
      this._roundRect(ctx, x, y, g.cellW, g.cellH, 10);
      ctx.fillStyle = s.locked ? 'rgba(230,224,214,0.9)' : 'rgba(255,250,240,0.9)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = s.locked ? 'rgba(150,140,130,0.5)' : 'rgba(166,112,56,0.6)';
      ctx.stroke();
      // 图标(素材图；无图时用 emoji 兜底)
      const img = s.icon ? images[s.icon] : null;
      if (img) {
        const sz = Math.min(g.cellW - 20, 62);
        ctx.drawImage(img, x + (g.cellW - sz) / 2, y + 8, sz, sz);
      } else if (s.emoji) {
        ctx.font = '44px ' + FONT_TABLE.body;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(s.emoji, x + g.cellW / 2, y + 40);
      }
      // 名称
      this._text(ctx, s.name, x + g.cellW / 2, y + g.cellH - 44, 14, s.locked ? '#8A8078' : '#4A2C12', 'center', 'middle');
      // 来源(未解锁显示解锁条件)
      this._text(ctx, s.locked ? '🔒 ' + s.source : s.source, x + g.cellW / 2, y + g.cellH - 26, 11,
        s.locked ? '#B09070' : '#AA8A6E', 'center', 'middle');
      // 数量(未解锁不显示)
      if (!s.locked) this._text(ctx, '×' + s.count, x + g.cellW - 12, y + 12, 13, '#8A6A4E', 'right', 'top');
    });
    ctx.restore();
  },

  // 种子转化按钮矩形(4 家族横排)
  _seedConvertBtnRect(i) {
    const L = LAYOUT_COSMETIC;
    const H = L.herbs;
    return { x: L.grid.x + i * (H.btnW + H.btnGap), y: H.btnY, w: H.btnW, h: H.btnH };
  },

  // 种子转化点击：消耗任意 N 颗种子换 1 颗指定家族 Lv1 种子
  _handleSeedConvertTouch(x, y) {
    const gs = this.gardenSys;
    const cost = GARDEN_CONFIG.SEED_CONVERT_COST || 4;
    for (let i = 0; i < GARDEN_CONFIG.FAMILIES.length; i++) {
      if (!hitRect(x, y, this._seedConvertBtnRect(i))) continue;
      const fam = GARDEN_CONFIG.FAMILIES[i];
      if (!gs) { this._showTip('花园系统未初始化'); return true; }
      if (gs.totalSeedCount() < cost) { this._showTip('种子不足：任意 ' + cost + ' 颗种子才能转化'); return true; }
      const res = gs.convertSeeds(fam.id);
      this._showTip(res.ok ? ('获得 ' + res.name + ' ×1（消耗任意 ' + cost + ' 颗种子）') : (res.reason || '转化失败'));
      return true;
    }
    return false;
  },

  // 外观面板点击处理：背包仅查看详情、合成行点击合成、材料提示库存
  _handleCosmeticTouch(x, y, images) {
    const L = LAYOUT_COSMETIC;
    const cs = this.gm.cosmeticSys;
    // 关闭按钮
    const cb = L.closeBtn;
    // 「?」→ 回看背包/合成教程(不关闭面板)
    if (this._panelHelpTouch(x, y, cb, 'panel:bag')) return true;
    if (hitRect(x, y, { x: cb.x - 12, y: cb.y - 12, w: cb.w + 24, h: cb.h + 24 })) {
      this.cosmeticOpen = false;
      this.cosmeticDrag = null;
      return true;
    }
    // 底部广告按钮：左右两路各自可点——左边看广告，右边花铃铛币(领取后整块不再显示)
    if (this._cosmeticAdVisible() && hitRect(x, y, L.adBtn)) {
      const pick = this._hitAdChoice(x, y, L.adBtn, 'starter_cosmetic');
      if (!pick) return true;
      if (pick.side === 'coin') {
        if (!pick.chk.ok) { this._showTip(this._adChoiceTip(pick.chk)); return true; }
        this._claimStarterCosmeticByCoin();
      } else {
        this._claimStarterCosmetic();
      }
      return true;
    }
    // 分类标签(切换标签时内容回到顶部；未解锁标签只弹一次性说明气泡)
    const tabs = L.tabs;
    const tabW = (L.card.w - 20) / tabs.items.length;
    for (let i = 0; i < tabs.items.length; i++) {
      const tx = L.card.x + 10 + i * tabW;
      if (hitRect(x, y, { x: tx, y: tabs.y, w: tabW - 4, h: tabs.h })) {
        const tabDef = COSMETIC_TABS[i] || { id: String(i), unlockType: -1 };
        this._showTabTip(tabDef); // 每个标签首次点击弹一次说明(seen 后不再弹)
        if (!this._tabUnlocked(tabDef)) {
          this.cosmeticDrag = null;
          return true; // 未解锁：不切换标签，仅置灰+提示
        }
        if (this.cosmeticTab !== i) {
          this.cosmeticTab = i;
          this.cosmeticScroll = 0;
        }
        this.cosmeticDrag = null;
        return true;
      }
    }
    // 合成页产线栏(广告加速/取消)优先于滚动
    if (this.cosmeticTab === 1 && this._handleQueueTouch(x, y)) return true;
    // 材料页种子转化按钮
    if (this.cosmeticTab === 2 && this._handleSeedConvertTouch(x, y)) return true;
    // 内容区：按下即开始拖动；单击动作延后到 touchend
    // (这样拖动滚动列表不会误触发"选中放置/合成")
    const vp = this._cosmeticViewport();
    if (hitRect(x, y, { x: L.card.x, y: vp.y, w: L.card.w, h: vp.h })) {
      this._clampCosmeticScroll(cs);
      this.cosmeticDrag = { y0: y, scroll0: this.cosmeticScroll, moved: false };
      return true;
    }
    return false;
  },

  // 外观面板可滚动内容：拖动滚动(位移超过 dragSlop 即视为滚动)
  _scrollCosmeticTo(y) {
    const drag = this.cosmeticDrag;
    if (!drag) return;
    const L = LAYOUT_COSMETIC;
    const dy = drag.y0 - y;
    if (!drag.moved && Math.abs(dy) < L.dragSlop) return;
    drag.moved = true;
    this.cosmeticScroll = drag.scroll0 + dy;
    this._clampCosmeticScroll(this.gm.cosmeticSys);
  },

  // 拖动结束：未发生滚动的按下视为点击(背包选中放置 / 合成按钮)
  _handleCosmeticRelease(x, y) {
    const drag = this.cosmeticDrag;
    this.cosmeticDrag = null;
    if (!drag || drag.moved) return;
    const L = LAYOUT_COSMETIC;
    const cs = this.gm.cosmeticSys;
    // 背包点选 → 关闭面板进入放置模式
    if (this.cosmeticTab === 0) {
      const items = cs.getItemsByTab('背包');
      // 空背包：命中三个引导入口(合成 / 交易中心 / 看广告领外观)
      if (items.length === 0) {
        this._handleCosmeticEmptyLink(x, y);
        return;
      }
      const g = L.grid;
      for (let i = 0; i < items.length; i++) {
        const col = i % g.cols;
        const row = Math.floor(i / g.cols);
        const cx = g.x + col * (g.cellW + g.gap);
        const cy = g.y + row * (g.cellH + g.gap) - this.cosmeticScroll;
        if (hitRect(x, y, { x: cx, y: cy, w: g.cellW, h: g.cellH })) {
          const def = items[i];
          this.cosmeticOpen = false;
          this.placementMode = { active: true, itemId: def.id };
          this._showTip('选择放置位置（点击空白处取消）');
          return;
        }
      }
      return;
    }
    // 材料格点击 → 弹出库存/解锁提示(格位按来源标注)
    if (this.cosmeticTab === 2) {
      const g = L.grid;
      const slots = this._materialSlots(cs);
      const top = L.herbs.gridY;
      const bottom = L.view.y + L.view.h;
      for (let i = 0; i < slots.length; i++) {
        const col = i % g.cols;
        const row = Math.floor(i / g.cols);
        const cx = g.x + col * (g.cellW + g.gap);
        const cy = top + row * (g.cellH + g.gap) - this.cosmeticScroll;
        if (cy + g.cellH < top || cy > bottom) continue;
        if (!hitRect(x, y, { x: cx, y: cy, w: g.cellW, h: g.cellH })) continue;
        const s = slots[i];
        if (s.locked) {
          this._showTip(s.name + '：' + s.source + ' 后可获得');
        } else if (s.count > 0) {
          this._showTip(s.name + ' ×' + s.count + '（来源：' + s.source + '）');
        } else {
          this._showTip('暂无' + s.name + '（来源：' + s.source + '）');
        }
        return;
      }
      return;
    }
    // 合成/升级按钮 → 升级即时完成；外观配方进入限时合成队列
    if (this.cosmeticTab === 1) {
      const ss = this.gm.synthSys;
      if (!ss || !ss.isUnlocked()) return;
      const rows = this._synthRows();
      const S = L.synth;
      const vp = L.list;
      for (let i = 0; i < rows.length; i++) {
        const ry = S.y + i * (S.rowH + S.gap) - this.cosmeticScroll;
        if (ry + S.rowH < vp.y || ry > vp.y + vp.h) continue;
        const bx = S.x + S.rowW - S.btn.w - 10;
        const by = ry + (S.rowH - S.btn.h) / 2;
        if (hitRect(x, y, { x: bx, y: by, w: S.btn.w, h: S.btn.h })) {
          const row = rows[i];
          if (row.kind === 'upgrade') {
            const res = ss.upgrade(row.def.id);
            if (res.ok) this._showTip('升级成功：' + row.def.name + ' ×1');
            else this._showTip('升级失败：' + res.reason + '。需要 ' + (row.def.fromName || '同族材料') + '×' + row.def.need);
          } else {
            const def = row.def;
            const result = ss.synth(def.id);
            if (result.ok) {
              // 提交即扣材料并排队，完成后自动交付(打开面板时结算并发庆祝)
              this._showTip('已排入合成队列：' + def.name + '（' + this._fmtDur(result.duration) + '）');
            } else {
              this._showTip('合成失败：' + result.reason + '。需要 ' + this._synthNeedText(def.id));
            }
          }
          return;
        }
      }
    }
    // 附魔按钮：开炉 / 补料续炼 / 正在炼制提示
    if (this.cosmeticTab === 3) {
      const es = this.gm.enchantSys;
      if (!es || !es.anyUnlocked()) return;
      const recipes = es.recipes();
      const S = L.synth;
      const vp = L.list;
      for (let i = 0; i < recipes.length; i++) {
        const ry = S.y + i * (S.rowH + S.gap) - this.cosmeticScroll;
        if (ry + S.rowH < vp.y || ry > vp.y + vp.h) continue;
        const bx = S.x + S.rowW - S.btn.w - 10;
        const by = ry + (S.rowH - S.btn.h) / 2;
        if (!hitRect(x, y, { x: bx, y: by, w: S.btn.w, h: S.btn.h })) continue;
        const r = recipes[i];
        const job = es.activeJob();
        if (job && job.id !== r.id) {
          const jr = es.jobRecipe();
          this._showTip('附魔炉正在炼制「' + (jr ? jr.name : job.id) + '」，一次只能炼一件');
          return;
        }
        if (job && job.state === 'waiting') {
          const res = es.advance();
          this._showTip(res.ok
            ? ('已补料续炼：' + res.name + ' 第 ' + (res.stage + 1) + ' 阶段（' + this._fmtDur(res.seconds) + '）')
            : ('补料失败：' + res.reason));
          return;
        }
        if (job) {
          this._showTip('「' + (es.jobRecipe() ? es.jobRecipe().name : '') + '」炼制中 · 第 ' + (job.stage + 1) + ' 阶段，剩余 ' + this._fmtDur(es.jobRemaining()));
          return;
        }
        const res = es.start(r.id);
        if (res.ok) {
          this._showTip('已开炉：' + res.name + '（第 1 阶段 ' + this._fmtDur(res.seconds) + '，三阶段共 ' + this._fmtDur(es.totalSeconds(r.id)) + '）');
        } else {
          const miss = es.canStart(r.id).reasons.join('；');
          this._showTip('开炉失败：' + res.reason + (miss ? '（' + miss + '）' : ''));
        }
        return;
      }
      return;
    }
  },
};

module.exports = mixin;
