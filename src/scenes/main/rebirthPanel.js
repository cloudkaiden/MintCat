// rebirthPanel.js —— 由 MainScene.js 拆分而来
// 转生（星图/详情/引导/问答/动画/结算）
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾），保持 this 语义不变。
const { COLORS, REBIRTH_CONFIG, LAYOUT_REBIRTH, LAYOUT_REBIRTH_ANIM, LAYOUT_REBIRTH_INTRO, LAYOUT_REBIRTH_ASK, LAYOUT_REBIRTH_BLOCK, fontPx } = require('../../config');
const { hitRect } = require('../../input');
const { FONT_TABLE } = require('../../assets');
const vp = require('../../viewport');
const mixin = {
  // ============ 闭关(元婴重生)面板：天赋树 ============

  // 天赋节点中心坐标：优先用配置里的绝对坐标(中心向外发散布局)，兼容旧的 tier/col
  _rebirthNodePos(b) {
    if (b.pos) return { x: b.pos.x, y: b.pos.y };
    const T = LAYOUT_REBIRTH.tree;
    return { x: T.cx + (b.col - 1.5) * T.colGap, y: T.top + b.tier * T.tierGap };
  },

  // 大数字缩写(万/亿/万亿)：门槛与价格可能到千万/亿级，直接写全数字会撑爆卡片
  _rebirthShortNum(n) {
    if (!isFinite(n)) return '∞';
    const v = Number(n);
    if (v < 1e4) return String(v);
    if (v < 1e8) return (v / 1e4).toFixed(v < 1e6 ? 1 : 0) + '万';
    if (v < 1e12) return (v / 1e8).toFixed(v < 1e10 ? 2 : 1) + '亿';
    return (v / 1e12).toFixed(1) + '万亿';
  },

  // 天赋树可视区(卡片内、详情条上方)
  _rebirthTreeView() {
    const L = LAYOUT_REBIRTH;
    const T = L.tree;
    return { x: L.card.x + 12, y: T.top - 16, w: L.card.w - 24, h: L.detail.y - 8 - (T.top - 16) };
  },

  // 分页信息：节点纵向范围超出可视区时按页滚动；只有 1 页时 shift=0(保持原坐标不变)
  _rebirthPageInfo() {
    const rs = this.gm.rebirthSys;
    const T = LAYOUT_REBIRTH.tree;
    const nodes = rs ? rs.visibleNodes() : [];
    const ys = nodes.map((b) => this._rebirthNodePos(b).y);
    if (!ys.length) return { view: this._rebirthTreeView(), pages: 1, page: 0, shift: 0, minY: 0 };
    const view = this._rebirthTreeView();
    const minY = Math.min.apply(null, ys) - T.nodeR - 40;
    const maxY = Math.max.apply(null, ys) + T.nodeR + 40;
    const pages = Math.max(1, Math.ceil((maxY - minY) / view.h));
    const page = Math.min(Math.max(0, this.rebirthPage || 0), pages - 1);
    const shift = pages > 1 ? view.y - (minY + page * view.h) : 0;
    return { view, pages, page, shift, minY };
  },

  // 翻页按钮矩形(仅多页时绘制)
  _rebirthPagerRects() {
    const pi = this._rebirthPageInfo();
    if (pi.pages <= 1) return null;
    const x = pi.view.x + pi.view.w - 38;
    const y = pi.view.y + 4;
    return {
      up: { x, y, w: 34, h: 34, r: 10 },
      down: { x, y: y + 42, w: 34, h: 34, r: 10 },
    };
  },

  // 命中某个天赋节点(节点圆 + 8px 容差)；返回节点或 null
  _rebirthHitNode(x, y) {
    const rs = this.gm.rebirthSys;
    if (!rs) return null;
    const R = LAYOUT_REBIRTH.tree.nodeR + 8;
    const shift = this._rebirthPageInfo().shift;
    const ty = y - shift;
    const nodes = rs.visibleNodes();
    for (let i = 0; i < nodes.length; i++) {
      const p = this._rebirthNodePos(nodes[i]);
      const dx = x - p.x, dy = ty - p.y;
      if (dx * dx + dy * dy <= R * R) return nodes[i];
    }
    return null;
  },

  // 详情条右侧"参悟"按钮矩形
  _rebirthDetailBtnRect() {
    const D = LAYOUT_REBIRTH.detail;
    return { x: D.x + D.w - D.btnW - 16, y: D.y + (D.h - D.btnH) / 2, w: D.btnW, h: D.btnH, r: 12 };
  },

  // 默认选中：第一个"前置已满足且未满级"的实体节点；都没有则选树根
  _defaultRebirthSel() {
    const rs = this.gm.rebirthSys;
    if (!rs) return null;
    const nodes = rs.visibleNodes();
    for (let i = 0; i < nodes.length; i++) {
      const b = nodes[i];
      if (b.placeholder) continue;
      if (rs.nodeState(b.id) === 'ready') return b.id;
    }
    return nodes.length > 0 ? nodes[0].id : null;
  },

  _drawRebirthPanel(ctx, images) {
    const rs = this.gm.rebirthSys;
    if (!rs) return;
    const L = LAYOUT_REBIRTH;
    const T = L.tree;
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
    // 标题 + 副标题 + 常驻点数账本(切换阵营/世界时账本跟着换)
    const cn = rs.currencyName();
    const win = rs.isTalentWindow();
    const worldName = rs.currentWorld() === 'magic' ? '魔法界' : (rs.currentWorld() === 'fairy' ? '仙界' : '主世界');
    this._text(ctx, win ? '🌙 天赋窗口' : '🌙 闭店整备', L.title.x, L.title.y, L.title.fontSize, '#5A3A1E', 'center', 'middle');
    this._text(ctx, win ? '本次必须买掉至少 1 个节点' : '参悟消耗' + cn + ' · 天赋永久保留',
      L.subtitle.x, L.subtitle.y, L.subtitle.fontSize, win ? '#B05A2E' : '#8A6A4E', 'center', 'middle');
    const gateInfo = rs.getRebirthGate(rs.currentWorld());
    this._text(ctx, worldName + ' · 持有 ' + rs.getDao() + ' 点 · 门槛 ' + this._rebirthShortNum(gateInfo.required) + ' 点 · 还差 ' + this._rebirthShortNum(rs.rebirthShortage()) + ' 点',
      L.daoLabel.x, L.daoLabel.y, L.daoLabel.fontSize, '#7A4FB0', 'center', 'middle');
    // 关闭按钮：天赋窗口内不可关(返回键无效)，只画淡态
    const cb = L.closeBtn;
    ctx.globalAlpha = win ? 0.3 : 1;
    this._text(ctx, '✕', cb.x + cb.w / 2, cb.y + cb.h / 2, cb.fontSize, '#8B6B4E', 'center', 'middle');
    ctx.globalAlpha = 1;
    // 「?」教程回看：与 ✕ 同字号、同尺寸，贴在左侧
    this._drawPanelHelp(ctx, cb, { plain: true, color: '#4E7D62' });

    // 树区按页滚动：纵向节点超出可视区时分页，避免只画到前几档/溢出卡片
    const pi = this._rebirthPageInfo();
    ctx.save();
    ctx.beginPath();
    ctx.rect(pi.view.x, pi.view.y, pi.view.w, pi.view.h);
    ctx.clip();
    ctx.translate(0, pi.shift);
    // ---- 前置连线(先画，压在节点下方) ----
    rs.visibleNodes().forEach((b) => {
      const p = this._rebirthNodePos(b);
      (b.reqs || []).forEach((rid) => {
        const rn = rs.getNode(rid);
        if (!rn) return;
        const rp = this._rebirthNodePos(rn);
        const lit = rs.getLevel(rid) >= 1; // 前置已参悟 → 亮线
        // 任意方向连线：两端各按节点半径内缩
        const dx = p.x - rp.x, dy = p.y - rp.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len;
        ctx.beginPath();
        ctx.moveTo(rp.x + ux * T.nodeR, rp.y + uy * T.nodeR);
        ctx.lineTo(p.x - ux * T.nodeR, p.y - uy * T.nodeR);
        ctx.lineWidth = lit ? 4 : 2;
        ctx.strokeStyle = lit ? 'rgba(122,79,176,0.9)' : 'rgba(150,135,120,0.38)';
        ctx.stroke();
      });
    });

    // ---- 天赋节点 ----
    rs.visibleNodes().forEach((b) => {
      const p = this._rebirthNodePos(b);
      const st = rs.nodeState(b.id);
      const lv = rs.getLevel(b.id);
      const can = rs.canUpgrade(b.id);
      let fill = 'rgba(176,166,156,0.6)';            // locked
      if (st === 'placeholder') fill = 'rgba(200,192,210,0.55)';
      else if (st === 'maxed') fill = '#E0A020';
      else if (st === 'ready') fill = can ? '#7A4FB0' : '#C9A0E8';
      ctx.beginPath();
      ctx.arc(p.x, p.y, T.nodeR, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = (b.id === this.rebirthSel) ? 5 : 2.5;
      ctx.strokeStyle = (b.id === this.rebirthSel) ? '#FFE9A8' : 'rgba(60,34,10,0.5)';
      ctx.stroke();
      // 可参悟时外圈呼吸提示
      if (can) {
        ctx.save();
        ctx.globalAlpha = 0.45 + 0.45 * Math.sin(Date.now() / 300);
        ctx.beginPath();
        ctx.arc(p.x, p.y, T.nodeR + 6, 0, Math.PI * 2);
        ctx.strokeStyle = '#FFE9A8';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
      // 图标(未解锁显示锁)
      ctx.font = T.iconFontSize + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = (st === 'locked' || st === 'placeholder') ? 0.72 : 1;
      ctx.fillText(st === 'locked' ? '🔒' : (st === 'placeholder' ? '❔' : b.icon), p.x, p.y + 1);
      ctx.globalAlpha = 1;
      // 左上角等级标记
      if (lv > 0) {
        this._text(ctx, 'Lv' + lv, p.x + T.nodeR - 2, p.y - T.nodeR + 2, 11, '#FFF6E0', 'center', 'middle');
      }
      // 节点名称(下方)
      this._text(ctx, b.name, p.x, p.y + T.nodeR + 15, T.nameFontSize,
        st === 'maxed' ? '#E0A020' : (st === 'locked' ? '#9A8AA8' : '#5A3A1E'), 'center', 'middle');
      // 时间成本刻度(向下研发按 日 → 周 → 月 → 季 → 半年 递进)
      if (!b.placeholder) {
        const tt = rs.timeText(b, lv);
        if (tt) {
          this._text(ctx, st === 'maxed' ? '已满' : tt, p.x, p.y + T.nodeR + 29, 9,
            st === 'maxed' ? '#C08A30' : '#A06A3E', 'center', 'middle');
        }
      }
    });
    ctx.restore();
    // ---- 多页时：页码 + 上下翻页按钮 ----
    if (pi.pages > 1) {
      const pr = this._rebirthPagerRects();
      this._text(ctx, '第 ' + (pi.page + 1) + '/' + pi.pages + ' 页', pi.view.x + 6, pi.view.y + 14, 12, '#8A6A4E', 'left', 'middle');
      [['up', '▲', pi.page > 0], ['down', '▼', pi.page < pi.pages - 1]].forEach(([k, s, on]) => {
        const r = pr[k];
        this._roundRect(ctx, r.x, r.y, r.w, r.h, r.r);
        ctx.fillStyle = on ? 'rgba(122,79,176,0.85)' : 'rgba(150,135,120,0.35)';
        ctx.fill();
        this._text(ctx, s, r.x + r.w / 2, r.y + r.h / 2, 16, '#FFF6E0', 'center', 'middle');
      });
    }

    // ---- 选中节点详情条 ----
    const D = L.detail;
    this._roundRect(ctx, D.x, D.y, D.w, D.h, 14);
    ctx.fillStyle = 'rgba(255,248,232,0.94)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(166,112,56,0.55)';
    ctx.stroke();
    const sn = this.rebirthSel ? rs.getNode(this.rebirthSel) : null;
    if (!sn) {
      this._text(ctx, '点击上方天赋节点查看详情', D.x + D.w / 2, D.y + D.h / 2, 16, '#8A6A4E', 'center', 'middle');
    } else {
      const st = rs.nodeState(sn.id);
      const lv = rs.getLevel(sn.id);
      ctx.font = D.iconSize + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sn.placeholder ? '❔' : sn.icon, D.x + D.iconX + D.iconSize / 2, D.y + D.h / 2 - 2);
      this._text(ctx, sn.name + (sn.placeholder ? '' : ('   Lv ' + lv + '/' + rs.nodeMaxLevel(sn))),
        D.x + D.nameX, D.y + D.nameY, 18, '#5A3A1E', 'left', 'middle');
      // 该节点的时间成本刻度(日/周/月/季/半年)，满级后不再显示
      if (!sn.placeholder && st !== 'maxed') {
        const snT = rs.timeText(sn, lv);
        if (snT) {
          this._text(ctx, snT, D.x + D.w - D.btnW - 32, D.y + D.nameY, 12, '#A06A3E', 'right', 'middle');
        }
      }
      this._text(ctx, sn.placeholder ? sn.desc : rs.effectText(sn),
        D.x + D.nameX, D.y + D.descY, 13, sn.placeholder ? '#9A8AA8' : '#3E7D3A', 'left', 'middle');
      // 下一级效果 + 下一级价格(全树都要能预览，信息不隐藏)
      if (!sn.placeholder && st !== 'maxed') {
        this._drawFitText(ctx, '下级 ' + cn + ' ' + this._rebirthShortNum(rs.getCost(sn.id)) + ' · ' + rs.nextText(sn),
          D.x + D.nameX, D.y + 72, D.w - D.nameX - 22, 12, '#8A6A4E', 'left');
      }
      // 参悟按钮
      const btn = this._rebirthDetailBtnRect();
      this._roundRect(ctx, btn.x, btn.y, btn.w, btn.h, btn.r);
      let btFill = 'rgba(120,100,80,0.45)';
      let btMain = '敬请期待';
      let btSub = '';
      if (st === 'locked') {
        btMain = '🔒 前置未启';
        const miss = rs.missingReqNames(sn.id) || [];
        if (miss.length) btSub = '缺' + miss[0] + (miss.length > 1 ? '等' : '');
      } else if (st === 'maxed') { btMain = '已满级'; }
      else if (st === 'ready') {
        const can = rs.canUpgrade(sn.id);
        btFill = can ? '#7A4FB0' : 'rgba(120,100,80,0.45)';
        btMain = '参悟';
        // 周目内只读：可看价格与前置，但按钮不可点
        btSub = win ? (can ? cn + ' ' + rs.getCost(sn.id) : '点数不足') : '重开后才可点';
      }
      ctx.fillStyle = btFill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(60,34,10,0.5)';
      ctx.stroke();
      this._text(ctx, btMain, btn.x + btn.w / 2, btn.y + btn.h / 2 - (btSub ? 11 : 0), D.btnFontSize, '#FFF6E0', 'center', 'middle');
      if (btSub) this._text(ctx, btSub, btn.x + btn.w / 2, btn.y + btn.h / 2 + 12, 12, (st === 'ready' && rs.canUpgrade(sn.id) ? '#FFE9A8' : '#E8C9C9'), 'center', 'middle');
    }

    // ---- 顶部账本下方的行：可得点数 / 天赋窗口常驻提示 ----
    if (win) {
      this._text(ctx, '本次必须买掉至少 1 个节点', L.gainText.x, L.gainText.y, L.gainText.fontSize, '#B05A2E', 'center', 'middle');
      this._drawFitText(ctx, '买过任意 1 个节点后「开始下一周目」才解锁 · 窗口不能关', L.warn.x, L.warn.y, L.card.w - 40, L.warn.fontSize, '#A06A3E', 'center');
    } else {
      const gain = rs.getGain();
      this._text(ctx, '重开可得' + cn + ' +' + gain, L.gainText.x, L.gainText.y, L.gainText.fontSize, gain > 0 ? '#7A4FB0' : '#8A6A4E', 'center', 'middle');
      this._drawFitText(ctx, '闭店后：猫咪/猫草/矿产/花园/研发 重置（外观·材料·道具·成就·天赋保留）', L.warn.x, L.warn.y, L.card.w - 40, L.warn.fontSize, '#A06A3E', 'center');
    }
    // ---- 底部主按钮：周目内=返回确认；天赋窗口=开始下一周目(未买点时灰) ----
    const bigBtn = L.btn;
    const canStart = win && rs.canStartNextRun();
    const bigText = win ? (canStart ? '开始下一周目' : '先买掉 1 个节点')
      : (this.rebirthAsk ? '返回闭店确认' : '前往闭店');
    this._roundRect(ctx, bigBtn.x, bigBtn.y, bigBtn.w, bigBtn.h, 16);
    ctx.fillStyle = (win && !canStart) ? 'rgba(120,100,80,0.45)' : '#7A4FB0';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(60,34,10,0.55)';
    ctx.stroke();
    this._text(ctx, bigText, bigBtn.x + bigBtn.w / 2, bigBtn.y + bigBtn.h / 2, bigBtn.fontSize, '#FFF6E0', 'center', 'middle');
    // ---- 底部提示 ----
    this._drawFitText(ctx, win ? '参悟任意节点即可解锁 · 点数与门槛见顶部账本' : '周目内面板只读 · 重开后才能在天赋窗口参悟',
      L.hint.x, L.hint.y, L.card.w - 40, L.hint.fontSize, '#8A6A4E', 'center');
  },

  // 天赋树预览面板触摸：关闭/返回(回到转生确认弹窗) / 选中节点 / 参悟
  _handleRebirthTouch(x, y) {
    const rs = this.gm.rebirthSys;
    if (!rs) { this.rebirthOpen = false; return; }
    const L = LAYOUT_REBIRTH;
    const cb = L.closeBtn;
    // 「?」→ 回看闭关/转生教程(不关闭面板)
    if (this._panelHelpTouch(x, y, cb, 'panel:rebirth')) return;
    if (hitRect(x, y, { x: cb.x, y: cb.y, w: cb.w, h: cb.h })) {
      // 天赋窗口不能关、返回键无效：必须真实买掉 ≥1 节点
      if (rs.isTalentWindow()) {
        this._showTip(rs.canStartNextRun() ? '点「开始下一周目」即可继续' : '本次必须买掉至少 1 个节点');
        return;
      }
      this.rebirthOpen = false; // 确认弹窗仍在(rebirthAsk)，返回即重新露出
      return;
    }
    // 树区分页：点到上下翻页按钮只切页，不触发节点选中
    const pr = this._rebirthPagerRects();
    if (pr) {
      const pi = this._rebirthPageInfo();
      if (hitRect(x, y, pr.up)) { if (pi.page > 0) this.rebirthPage = pi.page - 1; return; }
      if (hitRect(x, y, pr.down)) { if (pi.page < pi.pages - 1) this.rebirthPage = pi.page + 1; return; }
    }
    // 点天赋节点 → 选中
    const hitN = this._rebirthHitNode(x, y);
    if (hitN) { this.rebirthSel = hitN.id; return; }
    // 详情条"参悟"按钮
    if (this.rebirthSel && hitRect(x, y, this._rebirthDetailBtnRect())) {
      const r = rs.upgrade(this.rebirthSel);
      if (!r.ok && r.reason) this._showTip(r.reason);
      return;
    }
    // 底部主按钮：天赋窗口 → 开始下一周目(未买点前不可点)；
    // 确认弹窗预览态 → 返回露出确认弹窗；主页只读态 → 够条件就直接进闭店流程，不够就提示原因(不静默关窗)
    if (hitRect(x, y, L.btn)) {
      if (rs.isTalentWindow()) {
        if (!rs.canStartNextRun()) { this._showTip('本次必须买掉至少 1 个节点'); return; }
        rs.closeTalentWindow();
        this.rebirthOpen = false;
        this._showTip('下一周目开始');
        return;
      }
      if (this.rebirthAsk) { this.rebirthOpen = false; return; }
      if (rs.canRebirth()) {
        this.rebirthOpen = false;
        this._openRebirthIntro();
      } else {
        this._showTip(rs.rebirthBlockReason() || '先攒够本周目产出，再来闭店');
      }
    }
  },

  // ============ 重开前拦截弹窗：还有材料没收完 ============
  // 点闭关入口即触发；同类合并 1 行、N 按「处」计；不进入引路/确认弹窗。
  _drawRebirthBlocks(ctx) {
    const L = LAYOUT_REBIRTH_BLOCK;
    const rs = this.gm.rebirthSys;
    const blocks = this.rebirthBlocks || [];
    ctx.fillStyle = 'rgba(20,10,34,0.66)';
    vp.fillFull(ctx);

    if (this.rebirthBlockConfirm) {
      const c = L.confirmCard;
      this._roundRect(ctx, c.x, c.y, c.w, c.h, 24);
      ctx.fillStyle = '#FFF6E8';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#C86B5A';
      ctx.stroke();
      this._text(ctx, '放弃材料并重开？', 360, L.confirmTitle.y, L.confirmTitle.fontSize, '#8E3B2E', 'center', 'middle');
      const lines = [
        '还在收获 / 历练 / 挂机里的材料会作废，',
        '收不回来，也不会折算成猫草。',
        '确定要放弃这 ' + rs.getRebirthBlockTotal() + ' 处材料吗？',
      ];
      lines.forEach((ln, i) => {
        this._drawFitText(ctx, ln, 360, L.confirmText.y + i * L.confirmText.lineGap,
          L.confirmText.w, L.confirmText.fontSize, '#6B4A32', 'center');
      });
      this._drawBlockBtn(ctx, L.confirmYes, '#C86B5A');
      this._drawBlockBtn(ctx, L.confirmNo, '#7A4FB0');
      return;
    }

    const c = L.card;
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 24);
    ctx.fillStyle = '#FFF6E8';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#C89B4A';
    ctx.stroke();
    this._text(ctx, '🧺 还有材料没收完', 360, L.title.y, L.title.fontSize, '#8E5A2E', 'center', 'middle');
    this._drawFitText(ctx, '还有 ' + rs.getRebirthBlockTotal() + ' 处材料没收完，收完或取消后才能重开。',
      360, L.text.y, L.text.w, L.text.fontSize, '#6B4A32', 'center');

    // 分类行：点行直接跳到对应面板
    blocks.forEach((b, i) => {
      const y = L.rowY + i * L.rowGap;
      const row = { x: c.x + 40, y: y - L.rowH / 2, w: c.w - 80, h: L.rowH };
      this._roundRect(ctx, row.x, row.y, row.w, row.h, 10);
      ctx.fillStyle = 'rgba(201,155,74,0.12)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(160,106,62,0.35)';
      ctx.stroke();
      this._text(ctx, b.text, row.x + 14, y, L.rowFont, '#6B4A32', 'left', 'middle');
      this._text(ctx, b.n + ' 处', row.x + row.w - 14, y, L.rowFont, '#B05A2E', 'right', 'middle');
    });

    this._drawBlockBtn(ctx, L.goBtn, '#7A4FB0');
    this._drawBlockBtn(ctx, L.giveBtn, '#C86B5A');
    this._text(ctx, '「去处理」跳到对应面板 · 「取消并放弃」会二次确认', 360, L.hint.y, L.hint.fontSize, '#8A6A4E', 'center', 'middle');
  },

  _drawBlockBtn(ctx, b, color) {
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 16);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(60,34,10,0.5)';
    ctx.stroke();
    this._text(ctx, b.text, b.x + b.w / 2, b.y + b.h / 2, b.fontSize, '#FFF6E0', 'center', 'middle');
  },

  _handleRebirthBlocksTouch(x, y) {
    const L = LAYOUT_REBIRTH_BLOCK;
    if (this.rebirthBlockConfirm) {
      if (hitRect(x, y, L.confirmYes)) {
        // 二次确认 → 作废材料，然后回到正常闭关流程(引路对话)
        this.gm.cancelRebirthBlocks();
        this.rebirthBlocks = null;
        this.rebirthBlockConfirm = false;
        if (this.gm.rebirthSys.canRebirth()) this._openRebirthIntro();
        else this._showTip(this.gm.rebirthSys.rebirthBlockReason());
        return;
      }
      if (hitRect(x, y, L.confirmNo)) this.rebirthBlockConfirm = false;
      return;
    }
    const blocks = this.rebirthBlocks || [];
    // 点分类行 → 直接去处理该项
    for (let i = 0; i < blocks.length; i++) {
      const rowY = L.rowY + i * L.rowGap;
      if (hitRect(x, y, { x: L.card.x + 40, y: rowY - L.rowH / 2, w: L.card.w - 80, h: L.rowH })) {
        this._gotoRebirthBlock(blocks[i].key);
        return;
      }
    }
    if (hitRect(x, y, L.goBtn)) {
      if (blocks.length) this._gotoRebirthBlock(blocks[0].key);
      return;
    }
    if (hitRect(x, y, L.giveBtn)) {
      this.rebirthBlockConfirm = true;
      return;
    }
    // 点卡片外 → 关掉拦截弹窗，继续留在庭院
    if (!hitRect(x, y, L.card)) {
      this.rebirthBlocks = null;
      this.rebirthBlockConfirm = false;
    }
  },

  // 「去处理」：按拦截项跳对应面板/场景
  _gotoRebirthBlock(key) {
    this.rebirthBlocks = null; // 弹窗关闭；面板由目标场景/自身打开
    this.rebirthBlockConfirm = false;
    if (key === 'garden') { this.gardenOpen = true; return; }
    if (key === 'explore') { this.exploreOpen = true; return; }
    if (key === 'offline') { this.dailyOpen = true; return; }
    if (key === 'mineIdle') { this.switchScene('OuterSpace'); return; }
    if (key === 'fairyGarden' || key === 'fairyExplore') {
      this.gm.pendingWorldTab = { scene: 'fairy', tab: key === 'fairyGarden' ? 'garden' : 'explore' };
      this.switchScene('Fairy');
      return;
    }
    if (key === 'magicGarden' || key === 'magicTrial') {
      this.gm.pendingWorldTab = { scene: 'magic', tab: key === 'magicGarden' ? 'garden' : 'trial' };
      this.switchScene('Magic');
    }
  },

  // ============ 闭关前"元婴喵引路"对话 + 转生确认弹窗 ============

  // 打开引路对话(点闭关入口 → 先听元婴喵讲一遍"转生是什么")
  _openRebirthIntro() {
    this.rebirthOpen = false;
    this.rebirthAsk = null;
    this.rebirthIntro = { t: 0, step: 0, lineT: 0 };
  },

  // 引路对话触摸：跳过(右上角) / 我要闭关 / 点击对话栏推进(受最短停留保护)
  _handleRebirthIntroTouch(x, y) {
    const L = LAYOUT_REBIRTH_INTRO;
    const i = this.rebirthIntro;
    if (!i) return;
    if (hitRect(x, y, L.skipBtn)) { this._openRebirthAsk(); return; }
    if (hitRect(x, y, L.btn)) { this._openRebirthAsk(); return; }
    if (hitRect(x, y, L.card)) {
      if (i.lineT < (REBIRTH_CONFIG.INTRO_MIN_SHOW || 0)) return; // 连点时给每句留一点阅读时间
      const lines = REBIRTH_CONFIG.DIALOGUE_INTRO || [];
      i.step++;
      i.lineT = 0;
      if (i.step >= lines.length) this._openRebirthAsk();
    }
  },

  // 对话结束(或跳过) → 转生确认弹窗：显示"得到什么/失去什么" + 可预览天赋树 + 确定/再想想
  // world: 下季去向，默认跟随本周目阵营；第一次闭店固定随元婴喵去喵仙界
  _openRebirthAsk() {
    this.rebirthIntro = null;
    const rs = this.gm.rebirthSys;
    let world = (rs && typeof rs.currentWorld === 'function') ? rs.currentWorld() : null;
    if (rs && rs.getRebirths && rs.getRebirths() === 0) world = 'fairy';
    this.rebirthAsk = { t: 0, world };
  },

  // 闭店去向置灰时的提示文案(按未满足的原因给一句可读的话)
  _rebirthWorldTip(rs, id) {
    if (id === 'fairy') return '再请回元婴喵，才能去喵仙界闭店';
    if (id === 'magic') {
      const w = rs && rs.worldDef ? rs.worldDef('magic') : null;
      const needCat = w && w.unlock.requireType && this.gm.getCatCount(w.unlock.requireType) <= 0;
      if (needCat) return '需要一只魔法猫咪引路，才能去魔法世界';
      if (rs && rs.getRebirths && rs.getRebirths() < 1) return '再闭店重开一次，才能去魔法世界';
      if (rs && rs.isMagicWorldUnlocked && !rs.isMagicWorldUnlocked()) {
        return '第二周目去喵星乐园的秘密地下室，和魔法喵聊聊';
      }
      return '魔法世界还没解锁';
    }
    if (rs && rs.getRebirths && rs.getRebirths() === 0) return '第一次闭店要随元婴喵去喵仙界';
    return '暂时去不了这里';
  },

  // 转生确认弹窗触摸
  _handleRebirthAskTouch(x, y) {
    const L = LAYOUT_REBIRTH_ASK;
    const rs = this.gm.rebirthSys;
    if (!rs) { this.rebirthAsk = null; return; }
    const ask = this.rebirthAsk;
    // 去向三选条：庭院 / 喵仙界 / 魔法学院(未满足条件置灰，点击提示条件)
    const W = L.worlds;
    if (W && y >= W.y && y <= W.y + W.h) {
      const total = W.w * 3 + W.gap * 2;
      const bx = L.card.x + (L.card.w - total) / 2;
      const ids = [null, 'fairy', 'magic'];
      const i = Math.floor((x - bx) / (W.w + W.gap));
      if (i >= 0 && i < 3 && x >= bx && x <= bx + total) {
        const id = ids[i];
        // 可选判定统一走 canSelectWorld：第一周目只能去喵仙界；
        // 之后庭院/仙界可选，魔法界要转生过 + 魔法猫咪 + 地下室对话解锁
        const okSel = ask.world === id ||
          (typeof rs.canSelectWorld === 'function' ? rs.canSelectWorld(id) : (!id || rs.worldUnlocked(id)));
        if (okSel) ask.world = id;
        else this._showTip(this._rebirthWorldTip(rs, id));
      }
    }
    if (hitRect(x, y, L.okBtn)) {
      if (!rs.canRebirth(ask.world)) { this._showTip(rs.rebirthBlockReason(ask.world) || '暂时无法闭店'); return; }
      this._startRebirth();
      return;
    }
    if (hitRect(x, y, L.previewBtn)) {
      this.rebirthOpen = true;
      this.rebirthSel = this._defaultRebirthSel();
      return;
    }
    if (hitRect(x, y, L.cancelBtn)) {
      this.rebirthAsk = null;      // 再想想 → 收工，什么都不发生
      this.rebirthOpen = false;
    }
  },

  // 元婴喵引路对话绘制：立绘 + 名字牌 + 对话栏(逐句) + 跳过 + 我要闭关
  _drawRebirthIntro(ctx, images) {
    const L = LAYOUT_REBIRTH_INTRO;
    const lines = REBIRTH_CONFIG.DIALOGUE_INTRO || [];
    const i = this.rebirthIntro;
    const idx = Math.min(i.step, Math.max(0, lines.length - 1));
    const text = lines[idx] || '';
    // 全屏压暗
    ctx.fillStyle = L.dim;
    vp.fillFull(ctx);
    // 元婴喵立绘(缺图用 emoji + 圆底兜底，不阻塞)
    const p = L.portrait;
    const img = images && images['cats/yuanying'];
    if (img) {
      const bob = 4 * Math.sin(i.t * 2.4); // 轻微上下浮动，像在喘气
      this._drawAspect(ctx, img, p.x, p.y + bob, p.w, p.h);
    } else {
      ctx.beginPath();
      ctx.arc(p.x + p.w / 2, p.y + p.h / 2, p.w * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(120,79,176,0.35)';
      ctx.fill();
      ctx.font = Math.floor(p.w * 0.6) + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🧘', p.x + p.w / 2, p.y + p.h / 2);
    }
    // 名字牌
    const nt = L.nameTag;
    this._text(ctx, nt.text, nt.x, nt.y, nt.fontSize, '#E9D8FF', 'center', 'middle');
    // 对话栏
    const c = L.card;
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 22);
    ctx.fillStyle = 'rgba(252,246,236,0.97)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#7A4FB0';
    ctx.stroke();
    // 台词(自动换行)
    const T = L.text;
    ctx.font = fontPx(T.fontSize) + 'px ' + FONT_TABLE.body;
    const wrap = this._wrapText(ctx, text, T.w, T.maxLines);
    const gap = T.lineGap;
    const startY = T.y - (wrap.length - 1) * gap / 2;
    wrap.forEach((ln, k) => {
      this._text(ctx, ln, T.x, startY + k * gap, T.fontSize, '#4A2C12', 'center', 'middle', FONT_TABLE.body);
    });
    // 进度 + 继续提示(每句最短停留后才呼吸提示，防连点)
    this._text(ctx, '第 ' + (idx + 1) + ' / ' + lines.length + ' 句', L.step.x, L.step.y, L.step.fontSize, '#9A8AA8', 'center', 'middle');
    if (i.lineT >= (REBIRTH_CONFIG.INTRO_MIN_SHOW || 0)) {
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(i.t * 5);
      this._text(ctx, L.hint.text, L.hint.x, L.hint.y, L.hint.fontSize, '#7A5C9E', 'center', 'middle');
      ctx.globalAlpha = 1;
    }
    // 跳过按钮(右上角)
    const sk = L.skipBtn;
    this._roundRect(ctx, sk.x, sk.y, sk.w, sk.h, sk.h * 0.34);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(233,216,255,0.75)';
    ctx.stroke();
    this._text(ctx, sk.text, sk.x + sk.w / 2, sk.y + sk.h / 2, sk.fontSize, '#E9D8FF', 'center', 'middle');
    // 「我要闭关」按钮(对话看完后脉冲，提示可以出发了)
    const b = L.btn;
    const last = idx >= lines.length - 1;
    ctx.globalAlpha = last ? (0.82 + 0.18 * Math.sin(i.t * 4)) : 0.9;
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 20);
    ctx.fillStyle = '#7A4FB0';
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#FFE9A8';
    ctx.stroke();
    this._text(ctx, b.text, b.x + b.w / 2, b.y + b.h / 2, b.fontSize, '#FFF6E0', 'center', 'middle');
    this._text(ctx, L.btnHint.text, L.btnHint.x, L.btnHint.y, L.btnHint.fontSize, 'rgba(233,216,255,0.72)', 'center', 'middle');
  },

  // 转生确认弹窗绘制：本次可得修为 + 保留/重置清单 + 预览天赋树 + 确定/再想想
  _drawRebirthAsk(ctx, images) {
    const L = LAYOUT_REBIRTH_ASK;
    const rs = this.gm.rebirthSys;
    if (!rs) return;
    const c = L.card;
    ctx.fillStyle = 'rgba(20,10,34,0.62)';
    vp.fillFull(ctx);
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 24);
    ctx.fillStyle = COLORS.placeholderCard;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#7A4FB0';
    ctx.stroke();
    this._text(ctx, L.title.text, 360, L.title.y, L.title.fontSize, '#4A2C12', 'center', 'middle');
    // 元婴喵小立绘(缺图 emoji 兜底)
    const p = L.portrait;
    const img = images && images['cats/yuanying'];
    if (img) this._drawAspect(ctx, img, p.x, p.y, p.w, p.h);
    else {
      ctx.font = '54px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🧘', 360, p.y + p.h / 2);
    }
    // 本次可得点数(按所选去向阵营口径；大门槛未达时明确提示还差多少)
    const sel = this.rebirthAsk && this.rebirthAsk.world !== undefined ? this.rebirthAsk.world : null;
    const cn = sel === 'magic' ? '法力' : '修为';
    const gain = rs.getGain(sel);
    const ready = rs.canRebirth(sel);
    if (ready) {
      ctx.globalAlpha = 0.8 + 0.2 * Math.sin(this.rebirthAsk.t * 4);
      this._text(ctx, '重开后可得' + cn + ' +' + gain, 360, L.gain.y, L.gain.fontSize, '#7A4FB0', 'center', 'middle');
      ctx.globalAlpha = 1;
    } else {
      this._text(ctx, '暂不可闭店', 360, L.gain.y, L.gain.fontSize, '#9A8AA8', 'center', 'middle');
    }
    this._text(ctx, ready ? L.gainSub.text : (rs.rebirthBlockReason(sel) || L.gainSub.text),
      360, L.gainSub.y, L.gainSub.fontSize, ready ? '#8A6A4E' : '#A06A3E', 'center', 'middle');
    // 保留 / 重置清单(彩色分区，避免"一串文字"被忽略)
    this._text(ctx, '✔ 保留：' + cn + ' · 天赋 · 材料 · 道具 · 外观 · 成就', 360, L.keep.y, L.keep.fontSize, '#3E7D3A', 'center', 'middle');
    this._text(ctx, '✘ 重置：猫咪 · 猫草 · 矿层 · 田块 · 探索 · 研发', 360, L.lose.y, L.lose.fontSize, '#B0561C', 'center', 'middle');
    // 重置说明：单行长度超过卡宽会左右溢出(最小字号兜底后仍放不下)，按「；」拆两行
    String(REBIRTH_CONFIG.CONFIRM_TIP || '').split('；').forEach((line, i) => {
      this._drawFitText(ctx, line, 360, L.warn.y - 10 + i * 20, L.card.w - 40, L.warn.fontSize, '#8A6A4E', 'center');
    });
    // 预览天赋树按钮(次要样式)
    const pv = L.previewBtn;
    this._roundRect(ctx, pv.x, pv.y, pv.w, pv.h, 16);
    ctx.fillStyle = 'rgba(122,79,176,0.14)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#7A4FB0';
    ctx.stroke();
    this._text(ctx, pv.text, pv.x + pv.w / 2, pv.y + pv.h / 2, pv.fontSize, '#5A2E8A', 'center', 'middle');
    // 下周目去向三选：庭院 / 喵仙界 / 魔法学院(未达门槛半透明，点击提示)
    const W = L.worlds;
    if (W) {
      this._text(ctx, W.label, 360, W.labelY, W.labelSize, '#5A2E8A', 'center', 'middle');
      const total = W.w * 3 + W.gap * 2;
      const bx = L.card.x + (L.card.w - total) / 2;
      const items = [
        { id: null, text: '🏠 留庭院' },
        { id: 'fairy', text: '☁️ 喵仙界' },
        { id: 'magic', text: '🔮 魔法院' },
      ];
      items.forEach((it, i) => {
        const x = bx + i * (W.w + W.gap);
        const on = (this.rebirthAsk.world || null) === it.id;
        // 与触摸判定同口径：第一周目只能去喵仙界；魔法界要已解锁
        const unlocked = on || (typeof rs.canSelectWorld === 'function'
          ? rs.canSelectWorld(it.id)
          : (!it.id || this.gm.godMode || rs.worldUnlocked(it.id)));
        ctx.globalAlpha = unlocked ? 1 : 0.4;
        this._roundRect(ctx, x, W.y, W.w, W.h, 14);
        ctx.fillStyle = on ? '#7A4FB0' : 'rgba(122,79,176,0.12)';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = on ? '#FFE9A8' : '#7A4FB0';
        ctx.stroke();
        this._text(ctx, it.text, x + W.w / 2, W.y + W.h / 2, W.fontSize, on ? '#FFF6E0' : '#5A2E8A', 'center', 'middle');
        ctx.globalAlpha = 1;
      });
    }
    // 再想想(取消)
    const cc = L.cancelBtn;
    this._roundRect(ctx, cc.x, cc.y, cc.w, cc.h, 16);
    ctx.fillStyle = 'rgba(150,130,110,0.28)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(120,100,80,0.6)';
    ctx.stroke();
    this._text(ctx, cc.text, cc.x + cc.w / 2, cc.y + cc.h / 2, cc.fontSize, '#6A5238', 'center', 'middle');
    // 确定闭关(主按钮，可闭关时脉冲强调)
    const ok = L.okBtn;
    if (ready) ctx.globalAlpha = 0.85 + 0.15 * Math.sin(this.rebirthAsk.t * 4);
    this._roundRect(ctx, ok.x, ok.y, ok.w, ok.h, 16);
    ctx.fillStyle = ready ? '#7A4FB0' : 'rgba(150,130,170,0.45)';
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 4;
    ctx.strokeStyle = ready ? '#FFE9A8' : 'rgba(60,34,10,0.4)';
    ctx.stroke();
    this._text(ctx, ok.text, ok.x + ok.w / 2, ok.y + ok.h / 2, ok.fontSize, '#FFF6E0', 'center', 'middle');
    // 底部提示
    this._text(ctx, ready ? '确定后将立刻闭店，下周目从头开始' : '先攒够本周目产出，再来闭店',
      360, L.hint.y, L.hint.fontSize, '#8A6A4E', 'center', 'middle');
  },

  // 开始闭关：立即凝聚修为并重置本轮回，随后播放"家里装修"动画
  // 传入弹窗选定的去向(null=回庭院)，解魔法周目选不了仙界的死锁
  _startRebirth() {
    const rs = this.gm.rebirthSys;
    if (!rs) return;
    const ask = this.rebirthAsk;
    const sel = ask && ask.world !== undefined ? ask.world : undefined;
    const res = rs.doRebirth(sel);
    if (!res.ok) { this._showTip(res.reason || '无法闭店'); return; }
    this.rebirthOpen = false;
    this.rebirthIntro = null;
    this.rebirthAsk = null;
    this.rebirthAnim = { t: 0, dur: REBIRTH_CONFIG.ANIM_SECONDS, gain: res.gain };
    this.rebirthResult = null;
  },

  // 闭关动画：全屏遮罩 + 闭门装修意象 + 进度条
  _drawRebirthAnim(ctx) {
    const A = LAYOUT_REBIRTH_ANIM;
    const k = Math.min(1, this.rebirthAnim.t / this.rebirthAnim.dur);
    ctx.fillStyle = 'rgba(28,14,52,0.94)';
    vp.fillFull(ctx);
    // 呼吸的元婴喵图标
    const pulse = 0.85 + 0.15 * Math.sin(this.rebirthAnim.t * 6);
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.font = A.iconSize + 'px ' + FONT_TABLE.body;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🧘', 360, A.iconY);
    ctx.restore();
    this._text(ctx, '家里关门装修中…', 360, A.title.y, A.title.fontSize, '#F3E9FF', 'center', 'middle');
    this._text(ctx, '元婴喵替你收拾庭院，猫咪们先回喵星啦', 360, A.sub.y, A.sub.fontSize, '#C7B4E8', 'center', 'middle');
    // 进度条
    const b = A.bar;
    this._roundRect(ctx, b.x, b.y, b.w, b.h, b.r);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();
    this._roundRect(ctx, b.x, b.y, Math.max(b.h, b.w * k), b.h, b.r);
    ctx.fillStyle = '#B05AE0';
    ctx.fill();
  },

  // 出关结果弹窗：显示本次获得修为(点击任意处关闭)
  _drawRebirthResult(ctx) {
    const A = LAYOUT_REBIRTH_ANIM;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    vp.fillFull(ctx);
    const c = A.resultCard;
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 22);
    ctx.fillStyle = COLORS.placeholderCard;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = COLORS.btnBorder;
    ctx.stroke();
    this._text(ctx, '🎉 重新开张', 360, A.resultTitle.y, A.resultTitle.fontSize, '#5A3A1E', 'center', 'middle');
    ctx.font = A.resultIcon.fontSize + 'px ' + FONT_TABLE.body;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🧘', 360, A.resultIcon.y);
    const cn = this.gm.rebirthSys ? this.gm.rebirthSys.currencyName() : '修为';
    this._text(ctx, '凝聚' + cn + ' +' + this.rebirthResult.gain, 360, A.resultGain.y, A.resultGain.fontSize, '#7A4FB0', 'center', 'middle');
    this._text(ctx, '庭院重新开张，猫咪们像回家一样熟门熟路', 360, A.resultDesc.y, A.resultDesc.fontSize, '#8A6A4E', 'center', 'middle');
    this._text(ctx, '道法加成永久保留 · 点击任意处继续', 360, A.resultHint.y, A.resultHint.fontSize, '#A06A3E', 'center', 'middle');
  },
};

module.exports = mixin;
