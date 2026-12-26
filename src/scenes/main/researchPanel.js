// researchPanel.js —— 由 MainScene.js 拆分而来
// 研发面板（滚动/行/气泡/底部栏）
// 以混入方式挂到 MainScene.prototype（见 scenes/MainScene.js 末尾），保持 this 语义不变。
const { COLORS, LAYOUT_RESEARCH, fontPx } = require('../../config');
const { fmtScore } = require('../../format');
const { hitRect } = require('../../input');
const { FONT_TABLE } = require('../../assets');
const vp = require('../../viewport');
const mixin = {
  // ============ 研究所面板（奶牛博士 type=9，CC 式永久升级）============

  // 奶牛博士台词气泡：设定一句并重置计时(自动消失)
  _researchSay(text) { if (text) this.researchSay = { text, t: 0 }; },

  // 研究列表行集合：
  //   - 离心提炼机(一次性解锁) 固定在第一行；
  //   - 下一档尚未解锁(maxLevel=0)的研究线整行隐藏；
  //   - 未研发(lv=0)按当前升级价升序排在上方，已研发(lv>0)沉到下方(组内保持原顺序)。
  _researchRows() {
    const rows = [{ kind: 'refinery' }];
    const rs = this.gm.researchSys;
    if (!rs) return rows;
    const costOf = (b) => {
      const c = rs.getCost(b.id);
      return isFinite(c) ? c : Number.MAX_VALUE;
    };
    const items = rs.branches()
      .filter((b) => b.maxLevel > 0)
      .map((b, i) => ({ b, i }));
    items.sort((p, q) => {
      const gp = rs.getLevel(p.b.id) > 0 ? 1 : 0;
      const gq = rs.getLevel(q.b.id) > 0 ? 1 : 0;
      if (gp !== gq) return gp - gq;
      if (gp === 0) return (costOf(p.b) - costOf(q.b)) || (p.i - q.i);
      return p.i - q.i;
    });
    items.forEach((it) => rows.push({ kind: 'research', b: it.b }));
    return rows;
  },

  // 研究线列表内容总高(卷轴滚动用)
  _researchContentHeight() {
    const L = LAYOUT_RESEARCH.list;
    return this._researchRows().length * (L.rowH + L.gap);
  },

  // 离心提炼机行：名称/说明/成本/按钮文案
  _refineryRowInfo(rs) {
    const unlocked = rs.refineryUnlocked();
    return {
      unlocked,
      name: '⚙️ 离心提炼机',
      desc: unlocked ? '已建成：矿洞可把原矿提纯为精炼矿材' : '原矿→精炼矿材（外观合成材料）',
      detail: unlocked ? '去矿洞使用离心机' : rs.refineryCostText(),
      can: rs.canUnlockRefinery(),
      btn: unlocked ? '已拥有' : '解锁',
    };
  },

  // 滚动偏移钳制到有效范围
  _clampResearchScroll() {
    const L = LAYOUT_RESEARCH.list;
    const max = Math.max(0, this._researchContentHeight() - L.h);
    if (this.researchScroll > max) this.researchScroll = max;
    if (this.researchScroll < 0) this.researchScroll = 0;
    return max;
  },

  // 第 i 条研究线整行矩形(未滚动，布局基准)
  _researchRowRect(i) {
    const L = LAYOUT_RESEARCH.list;
    return { x: L.x, y: L.y + i * (L.rowH + L.gap), w: L.rowW, h: L.rowH };
  },

  // 第 i 条研究线在屏幕上的矩形(已减去滚动偏移)
  _researchRowRectOnScreen(i) {
    const r = this._researchRowRect(i);
    return { x: r.x, y: r.y - this.researchScroll, w: r.w, h: r.h };
  },

  // 第 i 条研究线的"升级"按钮矩形(行右侧，已减滚动偏移)
  _researchUpBtnRect(i) {
    const row = this._researchRowRectOnScreen(i);
    const b = LAYOUT_RESEARCH.upBtn;
    return { x: row.x + row.w - b.w - 14, y: row.y + (row.h - b.h) / 2, w: b.w, h: b.h, r: b.r };
  },

  // 拖动滚动研究线列表(位移超过 dragSlop 即视为滚动)
  _scrollResearchTo(y) {
    const drag = this.researchDrag;
    if (!drag) return;
    const L = LAYOUT_RESEARCH;
    const dy = drag.y0 - y;
    if (!drag.moved && Math.abs(dy) < L.dragSlop) return;
    drag.moved = true;
    this.researchScroll = drag.scroll0 + dy;
    this._clampResearchScroll();
  },

  // 滚动条(仅内容高于视口时显示)
  _drawResearchScrollbar(ctx) {
    const L = LAYOUT_RESEARCH;
    const S = L.scroll;
    const max = this._clampResearchScroll();
    if (max <= 0) return;
    const contentH = max + L.list.h;
    ctx.fillStyle = 'rgba(150,120,90,0.22)';
    ctx.fillRect(S.x, L.list.y, S.w, L.list.h);
    const thumbH = Math.max(S.minThumb, L.list.h * (L.list.h / contentH));
    const thumbY = L.list.y + (L.list.h - thumbH) * (this.researchScroll / max);
    this._roundRect(ctx, S.x, thumbY, S.w, thumbH, S.w / 2);
    ctx.fillStyle = 'rgba(166,112,56,0.85)';
    ctx.fill();
  },

  // 底部区：一键研发按钮(左) + 奶牛博士立绘(右下角) + 台词气泡(立绘左侧)
  _drawResearchFooter(ctx, images) {
    const rs = this.gm.researchSys;
    const L = LAYOUT_RESEARCH;
    // 一键研发：有可升级项时绿色高亮，否则灰显
    const bb = L.batchBtn;
    const pending = rs.hasPendingUpgrade();
    this._roundRect(ctx, bb.x, bb.y, bb.w, bb.h, 16);
    ctx.fillStyle = pending ? '#B05A18' : 'rgba(120,100,80,0.45)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = pending ? 'rgba(140,60,10,0.9)' : 'rgba(120,100,80,0.6)';
    ctx.stroke();
    this._text(ctx, '⚡ 一键研发', bb.x + bb.w / 2, bb.y + bb.h / 2 - 12, bb.fontSize, '#FFF6E0', 'center', 'middle');
    this._text(ctx, pending ? '把能升的研究一次补齐' : '暂无可升级研究',
      bb.x + bb.w / 2, bb.y + bb.h / 2 + 16, 15, pending ? '#FFE9A8' : '#E8D9C9', 'center', 'middle');
    // 奶牛博士立绘(右下角)：缺图时用圆底+emoji 兜底，不阻塞
    const p = L.portrait;
    const pImg = images && images['cats/dr_cow'];
    if (pImg) {
      this._drawAspect(ctx, pImg, p.x, p.y, p.w, p.h);
    } else {
      this._roundRect(ctx, p.x + p.w * 0.2, p.y + p.h * 0.25, p.w * 0.6, p.w * 0.6, p.w * 0.3);
      ctx.fillStyle = 'rgba(230,244,214,0.95)';
      ctx.fill();
      ctx.font = Math.floor(p.w * 0.4) + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🐮', p.x + p.w / 2, p.y + p.h * 0.25 + p.w * 0.3);
      this._text(ctx, '奶牛博士', p.x + p.w / 2, p.y + p.h * 0.82, 18, '#5A3A1E', 'center', 'middle');
    }
    // 台词气泡(立绘左侧，指向立绘)
    if (this.researchSay) this._drawResearchBubble(ctx, this.researchSay.text);
  },

  // 台词气泡：圆角框 + 向右下的小尾巴，自动换行(最多 4 行，超出加省略号)
  _drawResearchBubble(ctx, text) {
    const b = LAYOUT_RESEARCH.bubble;
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 16);
    ctx.fillStyle = 'rgba(255,252,244,0.98)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(166,112,56,0.75)';
    ctx.stroke();
    // 小尾巴(指向右侧立绘)
    ctx.beginPath();
    ctx.moveTo(b.x + b.w - 26, b.y + b.h - 6);
    ctx.lineTo(b.x + b.w + 22, b.y + b.h + 18);
    ctx.lineTo(b.x + b.w - 8, b.y + b.h + 6);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,252,244,0.98)';
    ctx.fill();
    // 文本换行
    ctx.font = fontPx(b.fontSize) + 'px ' + FONT_TABLE.body;
    const maxW = b.w - 28;
    const lines = this._wrapText(ctx, text, maxW, 4);
    const lineGap = b.fontSize + 8;
    const startY = b.y + b.h / 2 - (lines.length - 1) * lineGap / 2;
    lines.forEach((ln, i) => {
      this._text(ctx, ln, b.x + b.w / 2, startY + i * lineGap, b.fontSize, '#5A3A1E', 'center', 'middle', FONT_TABLE.body);
    });
  },

  _drawResearchPanel(ctx, images) {
    const rs = this.gm.researchSys;
    if (!rs) return;
    const L = LAYOUT_RESEARCH;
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
    // 标题 + 副标题(当前周目 / 猫草余额)
    this._text(ctx, '🔬 奶牛博士研究所', L.title.x, L.title.y, L.title.fontSize, '#5A3A1E', 'center', 'middle');
    const wk = (this.gm.rebirthSys && this.gm.rebirthSys.getRebirths) ? this.gm.rebirthSys.getRebirths() : 0;
    this._text(ctx, '第' + (wk + 1) + '周目 · 猫草 ' + fmtScore(Math.floor(this.gm.score)),
      L.subtitle.x, L.subtitle.y, L.subtitle.fontSize, '#8A6A4E', 'center', 'middle');
    // 关闭按钮
    const cb = L.closeBtn;
    this._text(ctx, '✕', cb.x + cb.w / 2, cb.y + cb.h / 2, cb.fontSize, '#8B6B4E', 'center', 'middle');
    // 「?」教程回看：与 ✕ 同字号、同尺寸，贴在左侧
    this._drawPanelHelp(ctx, cb, { plain: true, color: '#4E7D62' });

    // ---- 研究线列表：卷轴式滚动视口(裁剪 + 拖动) ----
    const v = L.list;
    this._clampResearchScroll();
    ctx.save();
    this._roundRect(ctx, v.x - 4, v.y - 4, v.w + 8, v.h + 8, 16);
    ctx.clip();
    const rows = this._researchRows();
    rows.forEach((item, i) => {
      const row = this._researchRowRectOnScreen(i);
      if (row.y + row.h < v.y - 4 || row.y > v.y + v.h + 4) return; // 视口外不绘制
      const isRefinery = item.kind === 'refinery';
      const refInfo = isRefinery ? this._refineryRowInfo(rs) : null;
      const b = isRefinery ? null : item.b;
      const lv = b ? rs.getLevel(b.id) : 0;
      const capped = !!b && lv >= b.maxLevel;
      const maxed = isRefinery ? refInfo.unlocked : capped;
      const can = b ? rs.canUpgrade(b.id) : refInfo.can;
      // 行底
      this._roundRect(ctx, row.x, row.y, row.w, row.h, 14);
      ctx.fillStyle = 'rgba(255,248,232,0.92)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(166,112,56,0.55)';
      ctx.stroke();
      // 图标圆底 + emoji
      const ic = L.rowIcon;
      this._roundRect(ctx, row.x + ic.x, row.y + ic.y, ic.size, ic.size, 12);
      ctx.fillStyle = 'rgba(230,244,214,0.95)';
      ctx.fill();
      ctx.font = ic.fontSize + 'px ' + FONT_TABLE.body;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isRefinery ? '⚙️' : b.icon, row.x + ic.x + ic.size / 2, row.y + ic.y + ic.size / 2 + 2);
      // 名称（每只猫单独取名；已解锁档位后追加 LVn）
      const rowTextW = L.rowW - L.rowName.x - L.upBtn.w - 18;
      this._drawFitText(ctx, isRefinery ? '离心提炼机' : (b.name + (lv > 0 ? ' LV' + lv : '')),
        row.x + L.rowName.x, row.y + L.rowName.y + 8, rowTextW, L.rowName.fontSize, '#5A3A1E', 'left');
      // 当前效果 / 说明
      this._drawFitText(ctx, isRefinery ? refInfo.desc : rs.effectText(b),
        row.x + L.rowDesc.x, row.y + L.rowDesc.y + 6, rowTextW, L.rowDesc.fontSize, '#3E7D3A', 'left');
      if (isRefinery) {
        this._drawFitText(ctx, refInfo.detail, row.x + L.rowLevel.x, row.y + L.rowLevel.y + 6,
          rowTextW, L.rowLevel.fontSize, '#8A6A4E', 'left');
      } else {
        // 等级 + 下一档的解锁需求（不展示叠加算法）
        const nextTxt = b.nextUnlock
          ? ('还需 ' + Math.max(1, b.nextUnlock - b.count) + ' 只猫')
          : '已达最终档';
        this._drawFitText(ctx, 'LV ' + lv + '/' + b.maxLevel + ' · ' + nextTxt,
          row.x + L.rowLevel.x, row.y + L.rowLevel.y + 6,
          rowTextW, L.rowLevel.fontSize, '#8A6A4E', 'left');
      }
      // 升级按钮
      const btn = this._researchUpBtnRect(i);
      if (maxed) {
        this._roundRect(ctx, btn.x, btn.y, btn.w, btn.h, btn.r);
        ctx.fillStyle = 'rgba(180,165,145,0.55)';
        ctx.fill();
        this._text(ctx, 'MAX', btn.x + btn.w / 2, btn.y + btn.h / 2,
          16, '#FFF6E0', 'center', 'middle');
      } else {
        this._roundRect(ctx, btn.x, btn.y, btn.w, btn.h, btn.r);
        ctx.fillStyle = can ? '#3E7D3A' : 'rgba(120,100,80,0.45)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = can ? 'rgba(46,90,42,0.9)' : 'rgba(120,100,80,0.6)';
        ctx.stroke();
        if (isRefinery) {
          this._text(ctx, '解锁', btn.x + btn.w / 2, btn.y + btn.h / 2 - 11, 18, '#FFF6E0', 'center', 'middle');
          this._text(ctx, '看材料清单', btn.x + btn.w / 2, btn.y + btn.h / 2 + 13, 13, can ? '#FFE9A8' : '#E8C9C9', 'center', 'middle');
        } else {
          const cost = rs.getCost(b.id);
          this._text(ctx, '翻倍', btn.x + btn.w / 2, btn.y + btn.h / 2 - 13, 18, '#FFF6E0', 'center', 'middle');
          this._text(ctx, '🌿' + fmtScore(cost), btn.x + btn.w / 2, btn.y + btn.h / 2 + 13, 15, can ? '#FFE9A8' : '#E8C9C9', 'center', 'middle');
        }
      }
    });
    ctx.restore();
    this._drawResearchScrollbar(ctx);
    // 底部：一键研发 + 奶牛博士立绘 + 台词气泡
    this._drawResearchFooter(ctx, images);
  },

  // 研究所面板触摸：关闭 / 一键研发 / 右下立绘(听台词) / 列表拖动滚动 / 升级按钮
  _handleResearchTouch(x, y) {
    const L = LAYOUT_RESEARCH;
    // 「?」→ 回看研究所教程(不关闭面板)
    if (this._panelHelpTouch(x, y, L.closeBtn, 'panel:research')) return;
    // 关闭(扩大热区)
    const cb = L.closeBtn;
    if (hitRect(x, y, { x: cb.x - 12, y: cb.y - 12, w: cb.w + 24, h: cb.h + 24 })) {
      this.researchOpen = false;
      this.researchDrag = null;
      return;
    }
    const rs = this.gm.researchSys;
    if (!rs) return;
    // 一键研发：补齐所有可升级研究线
    if (hitRect(x, y, L.batchBtn)) {
      const r = rs.batchUpgrade();
      if (r.ok) {
        this._showTip('一键研发：完成 ' + r.count + ' 项研究，消耗猫草 ' + fmtScore(r.spent));
        this._researchSay(rs.lineUpgrade());
      } else {
        this._showTip(r.reason || '暂时没有可以升级的研究（猫草不足或已满级）');
      }
      return;
    }
    // 右下立绘：点击听他胡诌一句
    if (hitRect(x, y, L.portrait)) {
      this._researchSay(rs.lineEnter());
      return;
    }
    // 列表视口：先判定升级按钮，否则开始拖动滚动
    const v = L.list;
    if (hitRect(x, y, { x: v.x, y: v.y, w: v.w, h: v.h })) {
      const rows = this._researchRows();
      for (let i = 0; i < rows.length; i++) {
        const btn = this._researchUpBtnRect(i);
        if (btn.y + btn.h < v.y || btn.y > v.y + v.h) continue; // 视口外的按钮不可点
        if (hitRect(x, y, btn)) {
          if (rows[i].kind === 'refinery') {
            const info = this._refineryRowInfo(rs);
            if (info.unlocked) { this._showTip('离心提炼机已建成，去矿洞使用吧'); this.researchDrag = null; return; }
            const r = rs.unlockRefinery();
            if (r.ok) {
              const ms = rs._ms();
              const u = ms ? ms.getRefineryUnlockCost() : null;
              this._researchSay((r.lines && r.lines[0]) || '离心提炼机建成，原矿可以提纯了！');
              this._showTip('已解锁离心提炼机' + (u ? '：可在矿洞提炼精炼矿材' : ''));
            } else {
              const need = rs._ms() ? rs._ms().getRefineryUnlockCost() : null;
              let txt = r.reason || '条件未满足';
              if (need) {
                txt = '材料不足：🌿' + need.catnip
                  + ' + ' + need.crops.map((c) => c.name + '×' + c.need).join('、')
                  + ' + ' + need.ores.map((o) => o.name + '×' + o.need).join('、');
              }
              this._showTip(txt);
            }
            this.researchDrag = null;
            return;
          }
          const r = rs.upgrade(rows[i].b.id);
          if (r.ok) this._researchSay(rs.lineUpgrade()); // 点新研发 → 奶牛博士随机胡诌
          else if (r.reason) this._showTip(r.reason);
          this.researchDrag = null;
          return;
        }
      }
      this._clampResearchScroll();
      this.researchDrag = { y0: y, scroll0: this.researchScroll, moved: false };
    }
  },
};

module.exports = mixin;
