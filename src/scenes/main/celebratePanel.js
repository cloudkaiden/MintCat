// celebratePanel.js —— 由 MainScene.js 拆分而来
// 庆祝动效 / 摆件放置 / 广告与赠品领取
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾），保持 this 语义不变。
const { COSMETIC_ITEMS, COSMETIC_RARITY, LAYOUT_COSMETIC_SLOTS, AD_CONFIG, CELEBRATE } = require('../../config');
const { lerp } = require('../../format');
const { hitRect } = require('../../input');
const { AdSystem } = require('../../AdSystem');
const vp = require('../../viewport');
const mixin = {
  // ============ 广告系统：新手福利点位 + 激励视频发奖 ============

  // 取广告系统单例(优先 AdSystem.Instance，其次 gm.adSys)
  _adSys() { return AdSystem.Instance || (this.gm && this.gm.adSys) || null; },

  // 广告失败文案
  _adFailText(reason) {
    if (reason === 'unavailable') return '当前环境暂不支持广告';
    if (reason === 'not_end') return '需要完整观看广告才能获得奖励';
    if (reason === 'busy') return '广告正在播放，请稍候';
    return '广告暂时无法播放，请稍后再试';
  },

  // 发外观本体(免费广告路径与铃铛币路径共用，避免两份发奖逻辑走偏)
  _grantStarterCosmetic() {
    const adSys = this._adSys();
    if (adSys && !adSys.isClaimed(AD_CONFIG.POINT_STARTER_COSMETIC)) {
      adSys.markClaimed(AD_CONFIG.POINT_STARTER_COSMETIC);
    }
    this.gm.cosmeticSys.addCosmetic(AD_CONFIG.GIFT_COSMETIC, 1);
    const def = COSMETIC_ITEMS.find((c) => c.id === AD_CONFIG.GIFT_COSMETIC);
    this._showTip('获得外观：' + ((def && def.name) || AD_CONFIG.GIFT_COSMETIC) + '，已放入背包。合成还能做出更多好看外观');
    if (def) this._startCelebrate(def);
    return def;
  },

  // 查看广告领取一件最普通的外观(空背包广告入口 / 背包底部广告按钮共用)
  _claimStarterCosmetic() {
    const adSys = this._adSys();
    if (!adSys) { this._showTip(this._adFailText('unavailable')); return; }
    if (adSys.isClaimed(AD_CONFIG.POINT_STARTER_COSMETIC)) { this._showTip('已领取过外观福利'); return; }
    if (this._adPlaying) { this._showTip(this._adFailText('busy')); return; }
    // 幂等：重复 touchstart 只拉起一次领取广告
    if (this._tapBlocked('cosmetic:ad')) return;
    const self = this;
    this._adPlaying = true;
    adSys.showRewarded(AD_CONFIG.POINT_STARTER_COSMETIC, (res) => {
      self._adPlaying = false;
      if (res && res.ok) self._grantStarterCosmetic();
      else self._showTip(self._adFailText(res && res.reason));
    });
  },

  // 用铃铛币直接领同款外观：币不够就提示差多少，免费广告入口照旧可点
  _claimStarterCosmeticByCoin() {
    const adSys = this._adSys();
    const ac = this.gm.adCoinSys;
    if (adSys && adSys.isClaimed(AD_CONFIG.POINT_STARTER_COSMETIC)) { this._showTip('已领取过外观福利'); return; }
    if (!ac) { this._showTip('暂时用不了铃铛币，先看广告吧'); return; }
    if (this._adPlaying) { this._showTip(this._adFailText('busy')); return; }
    // 幂等：一次点击只扣一次币
    if (this._tapBlocked('cosmetic:coin')) return;
    const chk = ac.canSpendScene('starter_cosmetic');
    if (!chk.ok) { this._showTip(this._adChoiceTip(chk)); return; }
    const paid = ac.spendScene('starter_cosmetic');
    if (!paid.ok) { this._showTip(this._adChoiceTip(paid)); return; }
    this._grantStarterCosmetic();
  },

  // 发白猫本体(免费广告路径与铃铛币路径共用)
  _grantWhiteCat() {
    const adSys = this._adSys();
    if (adSys && !adSys.isClaimed(AD_CONFIG.POINT_WHITE_CAT)) adSys.markClaimed(AD_CONFIG.POINT_WHITE_CAT);
    this.gm.grantCat(AD_CONFIG.GIFT_CAT_TYPE, 1);
    this._showTip('获得白猫妹妹！她已在庭院。不看广告也行——去左侧猫咪列表，花 300 猫草就能直接雇佣她。');
    // 广告奖励大场面：传说级庆祝(legendary 强度)
    this._startCelebrate({ rarity: 'legendary' }, {
      title: '福利大放送',
      icon: 'cats/white_kid',
      name: '白猫妹妹',
      rarityName: '传说',
      bonusDesc: '解锁手工台合成',
      bottomText: '她已在庭院等你！',
      color: '#FFB400',
    });
  },

  // 白猫广告福利：点击右侧"送白猫"入口后调用，看广告送白猫妹妹(一次性，领取后入口消失)
  // 占位模式下 AD_CONFIG.INSTANT_REWARD=true，showRewarded 立即回调 ok
  _claimWhiteCat() {
    const adSys = this._adSys();
    if (!adSys) { this._showTip(this._adFailText('unavailable')); return; }
    // 一次性福利：两种模式都必须拦截重复领取(测试模式需清领取记录后才能再验证)
    if (adSys.isClaimed(AD_CONFIG.POINT_WHITE_CAT)) { this._showTip('已领取过白猫福利'); return; }
    if (this._adPlaying) { this._showTip(this._adFailText('busy')); return; }
    const self = this;
    this._adPlaying = true;
    adSys.showRewarded(AD_CONFIG.POINT_WHITE_CAT, (res) => {
      self._adPlaying = false;
      if (res && res.ok) self._grantWhiteCat();
      else self._showTip(self._adFailText(res && res.reason));
    });
  },

  // 用铃铛币直接领白猫：免费广告入口照旧，币不够只说差多少
  _claimWhiteCatByCoin() {
    const adSys = this._adSys();
    const ac = this.gm.adCoinSys;
    if (adSys && adSys.isClaimed(AD_CONFIG.POINT_WHITE_CAT)) { this._showTip('已领取过白猫福利'); return; }
    if (!ac) { this._showTip('暂时用不了铃铛币，先看广告吧'); return; }
    if (this._adPlaying) { this._showTip(this._adFailText('busy')); return; }
    if (this._tapBlocked('whitecat:coin')) return;
    const chk = ac.canSpendScene('white_cat');
    if (!chk.ok) { this._showTip(this._adChoiceTip(chk)); return; }
    const paid = ac.spendScene('white_cat');
    if (!paid.ok) { this._showTip(this._adChoiceTip(paid)); return; }
    this._grantWhiteCat();
  },

  // 合成成功庆祝：按稀有度记录强度索引，由 update(dt) 计时
  // custom 可选：自定义标题/图标/名称/副标题/底部文字/颜色(用于广告奖励等)
  _startCelebrate(def, custom) {
    const idx = Math.max(0, CELEBRATE.order.indexOf(def.rarity || 'common'));
    this.celebrate = { def, t: 0, idx, custom: custom || null };
  },

  // 绘制合成成功庆祝 overlay：全屏压暗 + 品质色光芒/闪光/粒子(随稀有度增强) + 物品卡
  // custom 字段覆盖：title/icon/name/rarityName/bonusDesc/bottomText/color
  _drawCelebrate(ctx, images) {
    const cel = this.celebrate;
    const dur = CELEBRATE.duration[cel.idx] || 1.2;
    const p = Math.min(1, cel.t / dur);
    const rarKey = cel.def.rarity || 'common';
    const rar = cel.custom
      ? { name: cel.custom.rarityName, color: cel.custom.color, glow: true }
      : (COSMETIC_RARITY[rarKey] || COSMETIC_RARITY.common);
    const n = CELEBRATE.particles[cel.idx] || 12;
    const rayN = CELEBRATE.rays[cel.idx] || 0;
    const flash = CELEBRATE.flash[cel.idx] || 0;
    const peak = CELEBRATE.scale[cel.idx] || 1;
    const fade = p > 0.78 ? Math.max(0, (1 - p) / 0.22) : 1;
    const cx = 360, cy = 560;

    // 全屏压暗
    ctx.globalAlpha = 0.55 * fade;
    ctx.fillStyle = '#000000';
    vp.fillFull(ctx);
    ctx.globalAlpha = 1;

    // 品质闪光(高稀有度才有，短暂全屏染色)
    if (flash > 0) {
      const fa = flash * Math.sin(Math.min(1, p * 1.6) * Math.PI) * fade;
      if (fa > 0) {
        ctx.globalAlpha = Math.min(1, fa);
        ctx.fillStyle = rar.color;
        vp.fillFull(ctx);
        ctx.globalAlpha = 1;
      }
    }

    // 放射光芒(慢速旋转的扇形)
    if (rayN > 0) {
      const rot = p * Math.PI * 0.5;
      const len = 320 + 60 * Math.sin(p * Math.PI);
      const w = (Math.PI / rayN) * 0.5;
      ctx.globalAlpha = 0.16 * fade;
      ctx.fillStyle = rar.color;
      for (let i = 0; i < rayN; i++) {
        const ang = rot + (i / rayN) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(ang - w) * len, cy + Math.sin(ang - w) * len);
        ctx.lineTo(cx + Math.cos(ang + w) * len, cy + Math.sin(ang + w) * len);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 爆发粒子
    ctx.fillStyle = rar.color;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + cel.idx * 0.7;
      const spd = 130 + ((i * 37) % 110);
      const d = spd * Math.min(1, p / 0.7);
      const px = cx + Math.cos(ang) * d;
      const py = cy + Math.sin(ang) * d + 40 * p * p;
      const rad = Math.max(2, 9 * (1 - p) + 2);
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.globalAlpha = Math.max(0, (1 - p)) * fade;
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 物品卡片(先放大回弹，再轻微脉冲)
    const cw = 320, ch = 400;
    const pop = p < 0.25 ? lerp(0.6, 1, p / 0.25) : lerp(1, peak, Math.sin(((p - 0.25) / 0.75) * Math.PI));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);
    const x = -cw / 2, y = -ch / 2;
    this._roundRect(ctx, x, y, cw, ch, 24);
    ctx.fillStyle = 'rgba(252,244,228,0.98)';
    ctx.fill();
    ctx.lineWidth = rar.glow ? 6 : 3;
    ctx.strokeStyle = rar.color;
    ctx.stroke();
    const title = cel.custom ? cel.custom.title : '合成成功';
    this._text(ctx, title, 0, y + 46, 30, rar.color, 'center', 'middle');
    const iconKey = cel.custom ? cel.custom.icon : cel.def.icon;
    const img = images[iconKey];
    const iconSize = 150;
    if (img) ctx.drawImage(img, -iconSize / 2, y + 82, iconSize, iconSize);
    else this._text(ctx, '★', 0, y + 82 + iconSize / 2, 110, rar.color, 'center', 'middle');
    const name = cel.custom ? cel.custom.name : cel.def.name;
    this._text(ctx, name, 0, y + 268, 26, '#4A2C12', 'center', 'middle');
    this._text(ctx, rar.name, 0, y + 304, 20, rar.color, 'center', 'middle');
    const bonusDesc = cel.custom ? cel.custom.bonusDesc : (cel.def.bonus && cel.def.bonus.desc);
    if (bonusDesc) {
      this._text(ctx, bonusDesc, 0, y + 340, 18, '#8A6A4E', 'center', 'middle');
    }
    // 特殊特效(占位)：高品质外观登场一并展示特效占位说明
    if (!cel.custom && this.gm.cosmeticSys) {
      const sp = this.gm.cosmeticSys.getSpecial(cel.def.id);
      if (sp) this._text(ctx, sp.emoji + ' ' + sp.name + (sp.placeholder ? '（特效开发中）' : ''), 0, y + 372, 17, sp.color, 'center', 'middle');
    }
    ctx.restore();
    const bottomText = cel.custom ? cel.custom.bottomText : '已放入背包，可在庭院放置';
    this._text(ctx, bottomText, cx, cy + ch / 2 + 44, 18, '#FFF6E0', 'center', 'middle');
  },

  // ============ 放置模式：高亮位置 + 点击放置/移除/交换 ============
  // 格位是底图上的平行四边形(LAYOUT_COSMETIC_SLOTS[slot][i].quad)：
  //   · 描边与命中都按四边形算，不再用方形矩形
  //   · 道具统一画在格位正中(cx/cy)，玩家只需点格子

  // 四边形路径(pts 为世界坐标，ox 为相机偏移)
  _quadPath(ctx, quad, ox) {
    ctx.beginPath();
    quad.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p[0] + ox, p[1]);
      else ctx.lineTo(p[0] + ox, p[1]);
    });
    ctx.closePath();
  },

  // 点是否落在四边形内(叉积同号判定)
  _pointInQuad(x, y, quad, ox) {
    let sign = 0;
    for (let i = 0; i < quad.length; i++) {
      const a = quad[i], b = quad[(i + 1) % quad.length];
      const ax = a[0] + ox, ay = a[1], bx = b[0] + ox, by = b[1];
      const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
      if (c === 0) continue;
      const s = c > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
    }
    return true;
  },

  // 当前放置道具对应的格位列表与类别
  _placementSlots() {
    const cs = this.gm.cosmeticSys;
    const def = cs && this.placementMode ? cs.getItemDef(this.placementMode.itemId) : null;
    if (!def) return null;
    const slot = def.category === 'toy' ? 'yard' : 'wall';
    return { def, slot, positions: LAYOUT_COSMETIC_SLOTS[slot] || [] };
  },

  // 命中检测：返回格位下标(未命中 -1)
  _placementSlotAt(x, y) {
    const p = this._placementSlots();
    if (!p) return -1;
    const ox = -this.camX;
    for (let i = 0; i < p.positions.length; i++) {
      if (this._pointInQuad(x, y, p.positions[i].quad, ox)) return i;
    }
    return -1;
  },

  // 绘制可用放置位置(挂饰→围栏, 玩具→地面)
  _drawPlacementSlots(ctx, images) {
    const p = this._placementSlots();
    if (!p) { this.placementMode = null; return; }
    const { def, slot, positions } = p;
    const cs = this.gm.cosmeticSys;
    const equipped = cs.getEquippedSlots(slot);
    const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 300);
    const ox = -this.camX; // 槽位属世界层，随相机平移

    // 半透明遮罩(突出放置模式)
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    vp.fillFull(ctx);

    // 提示文字(允许拖动画面查看右侧/院内格位)
    this._text(ctx, '放置「' + def.name + '」— 点方格放置/移除，拖动空白处移动画面', 360, 96, 21, '#FFF6E0', 'center', 'middle');

    positions.forEach((s, i) => {
      const locked = !cs.isSlotUnlocked(slot, i);
      const placed = equipped[i];
      ctx.save();
      // 格位四边形描边
      ctx.globalAlpha = locked ? 0.45 : (0.6 + 0.3 * pulse);
      ctx.strokeStyle = locked ? '#9E9E9E'
        : (placed === this.placementMode.itemId ? '#FF6B6B' : (placed ? '#FFA500' : '#4CAF50'));
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      this._quadPath(ctx, s.quad, ox);
      ctx.stroke();
      // 格位四角小锚点(猫咪互动刷新点的视觉提示，仅已解锁地面格)
      if (slot === 'yard' && !locked) {
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = '#FFD98A';
        s.quad.forEach((pt) => {
          ctx.beginPath();
          ctx.arc(pt[0] + ox, pt[1], 4, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      if (locked) {
        // 未解锁格：锁 + 锁定原因(二周目/未解锁)
        this._text(ctx, '🔒', s.cx + ox, s.cy - 10, 26, '#BDBDBD', 'center', 'middle');
        this._text(ctx, cs.slotLockText(slot, i), s.cx + ox, s.cy + 14, 14, '#BDBDBD', 'center', 'middle');
      } else if (!placed) {
        // 空位: +号
        this._text(ctx, '+', s.cx + ox, s.cy, 32, '#4CAF50', 'center', 'middle');
      } else {
        // 有道具: 居中显示图标
        const placedDef = cs.getItemDef(placed);
        if (placedDef) {
          this._drawSpecialAura(ctx, s.cx + ox, s.cy, s.size, cs.getSpecial(placed));
          const img = images[placedDef.icon];
          if (img) ctx.drawImage(img, s.cx + ox - s.size / 2, s.cy - s.size / 2, s.size, s.size);
          // 自己=红✕(移除)，别人=橙⇄(交换)
          const mark = placed === this.placementMode.itemId ? '✕' : '⇄';
          const mc = placed === this.placementMode.itemId ? '#FF4444' : '#FFA500';
          this._text(ctx, mark, s.cx + ox + s.size / 2 - 4, s.cy - s.size / 2 + 6, 22, mc, 'center', 'middle');
        }
      }
      ctx.restore();
    });
  },

  // 放置模式点击处理(只在点中格位时调用)
  _handlePlacementTouch(x, y) {
    const p = this._placementSlots();
    if (!p) { this.placementMode = null; return; }
    const { def, slot, positions } = p;
    const cs = this.gm.cosmeticSys;
    const equipped = cs.getEquippedSlots(slot);
    const idx = this._placementSlotAt(x, y);
    if (idx < 0) return;
    if (!cs.isSlotUnlocked(slot, idx)) {
      this._showTip(cs.slotLockText(slot, idx) === '二周目' ? '这个位置需要进入二周目后解锁' : '这个位置尚未解锁');
      return;
    }
    if (equipped[idx] === this.placementMode.itemId) {
      // 点自己已放的位置 → 移除
      cs.unequip(this.placementMode.itemId, slot);
      this._showTip('已移除: ' + def.name);
    } else {
      // 放到该位置(空位或交换) → 播放放置动画
      if (cs.equipAt(this.placementMode.itemId, slot, idx)) {
        this.placeFx = { slot, pos: idx, t: 0, dur: 0.7 };
        this._showTip('已放置: ' + def.name + ' ' + def.bonus.desc);
      } else {
        this._showTip('放置失败');
      }
    }
    this.placementMode = null;
    this.gm.save();
  },
};

module.exports = mixin;
