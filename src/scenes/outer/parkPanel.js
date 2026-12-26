// ============================================================
// 喵星球乐园面板 (parkPanel.js)
// ------------------------------------------------------------
// 混入 OuterSpaceScene.prototype。乐园是"小游戏大厅"：
//   · 洞洞猫(手速)   45s，3×3 洞口，猫猫探头点中得分，炸弹扣分
//   · 记忆翻牌(记忆) 60s，6 对矿晶，翻牌配对，越快分越高
//   · 星屑接接乐(反应) 30s，拖动猫爪接星屑，躲炸弹
//   · 魔法转盘(魔法学院) 完成魔法转生后开放(占位)
// 每天每种游戏首次免费，之后消耗猫草；奖励按分数档位复合发放。
// 数据：src/config.js 的 PARK_GAMES / LAYOUT_PARK / PARK_CONFIG
// 存档与发奖：src/ParkSystem.js
// 场景状态：this.parkOpen / parkGame / parkResult / parkHint
//           parkBasement(秘密地下室界面) / parkBasementAsk(魔法转生确认)
// ============================================================
const { LAYOUT_PARK, PARK_GAMES, PARK_CONFIG, DESIGN_W, DESIGN_H, MINERALS, fontPx,
  MAGIC_CONFIG, MAGIC_COLORS: MC, LAYOUT_REBIRTH_ASK } = require('../../config');
const { FONT_TABLE, loadMagicAssets } = require('../../assets');
const { hitRect } = require('../../input');
const { fmtBtn } = require('../../format');

const vp = require('../../viewport');
// 乐园专用配色(奶油底 + 焦糖棕 + 薄荷绿，与矿洞浅色皮肤一致)
const PK = {
  sheet: '#FFF6E0',
  sheetEdge: 'rgba(166,112,56,0.9)',
  card: '#FFFBEF',
  cardEdge: 'rgba(196,140,80,0.85)',
  ink: '#6E4520',
  sub: '#B0561C',
  muted: '#9A7B5C',
  green: '#3E7D3A',
  btn: '#FFB35C',
  btnEdge: '#C47A28',
  shadow: 'rgba(150,100,50,0.20)',
  hole: 'rgba(64,40,24,0.82)',
  holeEdge: 'rgba(255,226,180,0.35)',
};

// 记忆翻牌的 6 对矿晶(取前 6 种宝石；缺图时用图标文字兜底)
const MEMORY_GEMS = MINERALS.filter((m) => m.kind === 'gem').slice(0, 6);

const PARK_CATCH = LAYOUT_PARK.catch;

// 秘密地下室：返回按钮(左上) + 主操作按钮(底部)
const BS_BACK = { x: 20, y: 36, w: 150, h: 56 };
const BS_MAIN = { x: 110, y: 934, w: 500, h: 96 };
// 第二周目解锁对话：对话卡 + 推进按钮
const BS_TALK_CARD = { x: 70, y: 620, w: 580, h: 260 };
const BS_TALK_BTN = { x: 230, y: 928, w: 260, h: 76 };

module.exports = {
  // ============ 开关 ============

  _openPark() {
    this.parkOpen = true;
    // 首次打开乐园：小游戏大厅玩法说明
    const g = this._gm && this._gm();
    if (g && g.guideSys) g.guideSys.trigger('park');
    this.parkGame = null;
    this.parkResult = null;
    this.parkHint = null;
    this.parkBasement = null;
    this.parkBasementAsk = null;
    this.parkBasementTalk = null;
    this.mineralOpen = false;
    this.tradeOpen = false;
    this.placeholder = null;
    const ps = this._parkSys();
    if (ps) ps.refresh();
  },

  _closePark() {
    this.parkOpen = false;
    this.parkGame = null;
    this.parkResult = null;
    this.parkHint = null;
    this.parkBasement = null;
    this.parkBasementAsk = null;
    this.parkBasementTalk = null;
  },

  _parkSys() {
    const { ParkSystem } = require('../../ParkSystem');
    if (ParkSystem.Instance) {
      if (!ParkSystem.Instance.gm) ParkSystem.Instance.gm = this._gm();
      return ParkSystem.Instance;
    }
    const gm = this._gm();
    return gm ? new ParkSystem(gm) : null;
  },

  _showParkHint(text) {
    this.parkHint = { text, t: 1.8 };
  },

  // ============ 更新 ============

  _updatePark(dt) {
    this.parkAnimT = (this.parkAnimT || 0) + dt;
    if (this.parkHint) {
      this.parkHint.t -= dt;
      if (this.parkHint.t <= 0) this.parkHint = null;
    }
    // 秘密地下室：只推进呼吸动效、确认弹窗与解锁对话计时
    if (this.parkBasement) {
      this.parkBasement.t += dt;
      if (this.parkBasementAsk) this.parkBasementAsk.t += dt;
      if (this.parkBasementTalk) {
        this.parkBasementTalk.t += dt;
        this.parkBasementTalk.lineT += dt;
      }
      return;
    }
    if (this.parkResult) return; // 结算卡期间暂停玩法
    const g = this.parkGame;
    if (!g) return;
    g.t += dt;
    if (g.t >= g.dur) {
      g.t = g.dur;
      this._finishParkGame();
      return;
    }
    if (g.id === 'whack') this._updateWhack(g, dt);
    else if (g.id === 'memory') this._updateMemory(g, dt);
    else if (g.id === 'catch') this._updateCatch(g, dt);
  },

  // ============ 开局 / 结算 ============

  _startParkGame(id) {
    const ps = this._parkSys();
    if (!ps) return;
    const res = ps.begin(id);
    if (!res.ok) {
      if (res.reason === 'poor') this._showParkHint('猫草不足，需要 ' + fmtBtn(res.cost));
      else if (res.reason === 'gate') this._showParkHint(res.text);
      else this._showParkHint('这个玩法还没开放');
      return;
    }
    this.parkResult = null;
    this.parkGame = this._createParkGame(res);
  },

  _createParkGame(res) {
    const base = {
      id: res.game.id,
      name: res.game.name,
      t: 0,
      dur: res.duration,
      free: res.free,
      score: 0,
      over: false,
      fx: [],
    };
    if (res.game.id === 'whack') {
      base.holes = [];
      for (let i = 0; i < 9; i++) base.holes.push({ state: 'idle', t: 0, tmax: 1, kind: 0 });
      base.combo = 0;
      base.hits = 0;
      base.spawnT = 0.45;
    } else if (res.game.id === 'memory') {
      const deck = [];
      MEMORY_GEMS.forEach((m, i) => {
        deck.push({ pair: i, img: m.img, icon: m.icon });
        deck.push({ pair: i, img: m.img, icon: m.icon });
      });
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp;
      }
      base.deck = deck.map((c) => ({ pair: c.pair, img: c.img, icon: c.icon, state: 'down' }));
      base.first = null;
      base.lockT = 0;
      base.moves = 0;
      base.matched = 0;
      base.pairs = MEMORY_GEMS.length;
      base.score = 200; // 完成基础分；每对 +100，通关再按剩余时间加成
    } else if (res.game.id === 'catch') {
      base.basketX = DESIGN_W / 2;
      base.items = [];
      base.spawnT = 0.55;
      base.combo = 0;
      base.shake = 0;
    }
    return base;
  },

  _finishParkGame() {
    const g = this.parkGame;
    if (!g || g.over) return;
    g.over = true;
    const ps = this._parkSys();
    const r = ps ? ps.settle(g.id, Math.round(g.score)) : null;
    if (r) r.t = 0;
    this.parkResult = r;
  },

  // ============ 触摸 ============

  _handleParkTouch(x, y) {
    const L = LAYOUT_PARK;
    if (this.parkBasement) { this._handleBasementTouch(x, y); return; }
    if (this.parkResult) { this._handleParkResultTouch(x, y); return; }
    if (this.parkGame) { this._handleParkGameTouch(x, y); return; }

    // 「?」→ 回看乐园教程(不关闭大厅)
    if (this._panelHelpTouch(x, y, L.closeBtn, 'park')) return;
    if (hitRect(x, y, L.closeBtn)) { this._closePark(); return; }

    // 加次条：左看广告免费 +1 次 / 右花铃铛币 +1 次
    const extraPick = this._hitAdChoice(x, y, L.extraBar, 'park_extra');
    if (extraPick) {
      if (extraPick.side === 'free') this._parkExtraByAd();
      else this._parkExtraByCoin();
      return;
    }

    PARK_GAMES.forEach((g, i) => {
      const c = L.cards[i];
      if (!c) return;
      const bx = c.x + (c.w - L.card.btn.w) / 2;
      const by = c.y + L.card.btn.dy;
      if (hitRect(x, y, { x: bx, y: by, w: L.card.btn.w, h: L.card.btn.h }) || hitRect(x, y, c)) {
        // 秘密地下室不是小游戏：点开进入魔法喵聚集地 / 魔法学院传送门
        if (g.gate === 'magic_gate') this._openMagicBasement();
        else this._startParkGame(g.id);
      }
    });
  },

  _handleParkMove(x, y) {
    if (!this.parkOpen || this.parkResult || this.parkBasement) return;
    const g = this.parkGame;
    if (g && g.id === 'catch') this._moveBasket(g, x);
  },

  _handleParkEnd(x, y) {
    // 本组小游戏均为点按/拖动即时响应，抬手无需额外处理
  },

  // 游戏内点击：退出按钮优先，其余分发到具体玩法
  _handleParkGameTouch(x, y) {
    const g = this.parkGame;
    if (!g) return;
    const E = LAYOUT_PARK.game.exitBtn;
    // 「?」→ 回看乐园教程(不退出对局)
    if (this._panelHelpTouch(x, y, E, 'park')) return;
    if (hitRect(x, y, E)) { this._finishParkGame(); return; }
    if (g.id === 'whack') this._touchWhack(g, x, y);
    else if (g.id === 'memory') this._touchMemory(g, x, y);
    else if (g.id === 'catch') this._moveBasket(g, x);
  },

  _handleParkResultTouch(x, y) {
    const R = LAYOUT_PARK.result;
    const c = R.card;
    const retry = { x: c.x + R.btnRetry.dx, y: c.y + R.btnRetry.dy, w: R.btnRetry.w, h: R.btnRetry.h };
    const back = { x: c.x + R.btnBack.dx, y: c.y + R.btnBack.dy, w: R.btnBack.w, h: R.btnBack.h };
    if (hitRect(x, y, retry)) {
      const id = this.parkResult ? this.parkResult.gameId : null;
      this.parkResult = null;
      this.parkGame = null;
      if (id) this._startParkGame(id);
      return;
    }
    if (hitRect(x, y, back) || !hitRect(x, y, c)) {
      this.parkResult = null;
      this.parkGame = null;
    }
  },

  // ============ 玩法 1：洞洞猫(手速) ============

  _updateWhack(g, dt) {
    g.holes.forEach((h) => {
      if (h.state === 'up') {
        h.t -= dt;
        if (h.t <= 0) {
          if (h.kind !== 1) g.combo = 0; // 漏掉猫猫 → 断连击
          h.state = 'down';
          h.t = 0.12;
        }
      } else if (h.state === 'down' || h.state === 'hit') {
        h.t -= dt;
        if (h.t <= 0) { h.state = 'idle'; h.t = 0; }
      }
    });

    g.spawnT -= dt;
    if (g.spawnT <= 0) {
      const active = g.holes.filter((h) => h.state !== 'idle').length;
      if (active < 2) {
        const idle = [];
        g.holes.forEach((h, i) => { if (h.state === 'idle') idle.push(i); });
        if (idle.length) {
          const idx = idle[Math.floor(Math.random() * idle.length)];
          const r = Math.random();
          const kind = r < 0.14 ? 1 : (r < 0.24 ? 2 : 0); // 14% 炸弹 / 10% 金猫 / 其余普通猫
          const upTime = 0.85 + Math.random() * 0.30;
          g.holes[idx] = { state: 'up', t: upTime, tmax: upTime, kind };
          g.spawnT = 0.40 + Math.random() * 0.25;
        } else {
          g.spawnT = 0.2;
        }
      } else {
        g.spawnT = 0.12;
      }
    }

    // 飘字衰减
    g.fx.forEach((f) => { f.t -= dt; });
    g.fx = g.fx.filter((f) => f.t > 0);
  },

  _touchWhack(g, x, y) {
    const W = LAYOUT_PARK.whack;
    const col = Math.floor((x - W.x) / (W.cw + W.gap));
    const row = Math.floor((y - W.y) / (W.ch + W.gap));
    if (col < 0 || col >= W.cols || row < 0 || row >= W.rows) return;
    const hx = W.x + col * (W.cw + W.gap) + W.cw / 2;
    const hy = W.y + row * (W.ch + W.gap) + W.ch / 2;
    // 必须落在洞口范围内：点卡片边缘算落空
    const nx = (x - hx) / (W.cw * 0.42);
    const ny = (y - hy) / (W.ch * 0.42);
    if (nx * nx + ny * ny > 1) return;

    const h = g.holes[row * W.cols + col];
    if (!h || h.state !== 'up') return;

    if (h.kind === 1) {
      g.score = Math.max(0, g.score - 50);
      g.combo = 0;
      g.fx.push({ x: hx, y: hy - 40, t: 0.7, max: 0.7, text: '-50', bad: true });
      h.state = 'hit'; h.t = 0.18;
      return;
    }
    g.combo++;
    g.hits++;
    const gain = (h.kind === 2 ? 35 : 10) + Math.min(g.combo, 8);
    g.score += gain;
    g.fx.push({ x: hx, y: hy - 40, t: 0.7, max: 0.7, text: '+' + gain, bad: false });
    h.state = 'hit'; h.t = 0.18;
  },

  // ============ 玩法 2：记忆翻牌(记忆) ============

  _updateMemory(g, dt) {
    if (g.lockT > 0) {
      g.lockT -= dt;
      if (g.lockT <= 0) {
        g.deck.forEach((c) => { if (c.state === 'up') c.state = 'down'; });
        g.first = null;
      }
    }
  },

  _touchMemory(g, x, y) {
    if (g.lockT > 0) return;
    const M = LAYOUT_PARK.memory;
    const col = Math.floor((x - M.x) / (M.cw + M.gap));
    const row = Math.floor((y - M.y) / (M.ch + M.gap));
    if (col < 0 || col >= M.cols || row < 0 || row >= M.rows) return;
    const i = row * M.cols + col;
    const c = g.deck[i];
    if (!c || c.state !== 'down') return;
    c.state = 'up';

    if (g.first === null) { g.first = i; return; }
    if (g.first === i) return;

    const a = g.deck[g.first];
    const b = c;
    g.moves++;
    if (a && a.pair === b.pair) {
      a.state = 'done';
      b.state = 'done';
      g.matched++;
      g.score += 100;
      g.first = null;
      if (g.matched >= g.pairs) {
        const left = Math.max(0, g.dur - g.t);
        g.score += Math.round(left * 8);
        this._finishParkGame();
      }
    } else {
      g.first = null;
      g.lockT = 0.55;
      g.score = Math.max(0, g.score - 40); // 配错扣分，避免乱翻也能拿高档
    }
  },

  // ============ 玩法 3：星屑接接乐(反应) ============

  _moveBasket(g, x) {
    const half = PARK_CATCH.basketW / 2;
    g.basketX = Math.max(60 + half, Math.min(DESIGN_W - 60 - half, x));
  },

  _updateCatch(g, dt) {
    const C = PARK_CATCH;
    g.spawnT -= dt;
    if (g.spawnT <= 0) {
      const kind = Math.random() < 0.16 ? 1 : 0;
      g.items.push({
        x: 80 + Math.random() * (DESIGN_W - 160),
        y: C.y0,
        vy: 300 + Math.random() * 130,
        kind,
      });
      g.spawnT = Math.max(0.30, 0.60 - g.t * 0.008) + Math.random() * 0.14;
    }

    const keep = [];
    g.items.forEach((it) => {
      it.y += it.vy * dt;
      if (it.y >= C.bottomY) {
        const caught = Math.abs(it.x - g.basketX) <= C.basketW / 2 + 14;
        if (caught) {
          if (it.kind === 1) {
            g.score = Math.max(0, g.score - 40);
            g.combo = 0;
            g.shake = 0.3;
            g.fx.push({ x: it.x, y: C.bottomY - 50, t: 0.7, max: 0.7, text: '-40', bad: true });
          } else {
            g.combo++;
            const gain = 7 + Math.min(g.combo, 5);
            g.score += gain;
            g.fx.push({ x: it.x, y: C.bottomY - 50, t: 0.6, max: 0.6, text: '+' + gain, bad: false });
          }
        } else if (it.kind === 0) {
          g.combo = 0;
        }
        return;
      }
      if (it.y <= C.y1) keep.push(it);
    });
    g.items = keep;

    if (g.shake > 0) g.shake -= dt;
    g.fx.forEach((f) => { f.t -= dt; });
    g.fx = g.fx.filter((f) => f.t > 0);
  },

  // ============ 绘制 ============

  _drawPark(ctx, images) {
    if (this.parkBasement) {
      this._drawParkBasement(ctx, images);
      if (this.parkHint) this._drawParkHint(ctx, this.parkHint.text);
      return;
    }
    if (this.parkGame) {
      this._drawParkGame(ctx, images);
    } else {
      this._drawParkHub(ctx, images);
    }
    if (this.parkResult) this._drawParkResult(ctx, images);
    if (this.parkHint) this._drawParkHint(ctx, this.parkHint.text);
  },

  // 奶油主面板底(大厅与玩法共用)
  _drawParkSheet(ctx) {
    const L = LAYOUT_PARK;
    ctx.fillStyle = L.dim;
    vp.fillFull(ctx);
    this._roundRect(ctx, L.sheet.x, L.sheet.y, L.sheet.w, L.sheet.h, 30);
    ctx.fillStyle = PK.sheet;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = PK.sheetEdge;
    ctx.stroke();
    // 顶部薄荷色装饰条
    this._roundRect(ctx, L.sheet.x + 18, L.sheet.y + 14, L.sheet.w - 36, 6, 3);
    ctx.fillStyle = 'rgba(143,255,203,0.75)';
    ctx.fill();
  },

  _drawParkCloseBtn(ctx) {
    const b = LAYOUT_PARK.closeBtn;
    this._roundRect(ctx, b.x, b.y + 3, b.w, b.h, b.w / 2);
    ctx.fillStyle = 'rgba(120,80,40,0.25)';
    ctx.fill();
    this._roundRect(ctx, b.x, b.y, b.w, b.h, b.w / 2);
    ctx.fillStyle = '#E5817F';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(140,56,56,0.7)';
    ctx.stroke();
    this._text(ctx, '✕', b.x + b.w / 2, b.y + b.h / 2 + 1, b.fontSize, '#FFFFFF', 'center', 'middle');
    // 「?」教程回看：与 ✕ 同尺寸，贴在左侧
    this._drawPanelHelp(ctx, b, { radius: b.w / 2 });
  },

  // ---------- 大厅 ----------

  _drawParkHub(ctx, images) {
    const L = LAYOUT_PARK;
    this._drawParkSheet(ctx);
    this._text(ctx, '🎡 喵星球乐园', DESIGN_W / 2, L.title.y, L.title.fontSize, PK.ink, 'center', 'middle');
    this._text(ctx, '一周目 · 最后的游园会', DESIGN_W / 2, L.subtitle.y, L.subtitle.fontSize, PK.sub, 'center', 'middle');

    const ps = this._parkSys();
    const gm = this._gm();
    let freeTotal = 0;
    if (ps) {
      PARK_GAMES.forEach((g) => { if (!ps.gateLock(g)) freeTotal += ps.freeLeft(g.id); });
    }
    const grass = gm ? fmtBtn(Math.floor(gm.score)) : '0';
    this._text(ctx, '今日免费 ' + freeTotal + ' 次 · 猫草 ' + grass,
      DESIGN_W / 2, L.status.y, L.status.fontSize, PK.muted, 'center', 'middle');

    this._drawParkCloseBtn(ctx);

    PARK_GAMES.forEach((g, i) => {
      const c = L.cards[i];
      if (c) this._drawParkCard(ctx, images, g, c);
    });

    this._text(ctx, '每天每种游戏首次免费 · 成绩越高奖励越丰厚',
      DESIGN_W / 2, L.footer.y, L.footer.fontSize, PK.muted, 'center', 'middle');

    // 加次条：左看广告免费 +1 次 / 右花铃铛币 +1 次(任一游戏通用)
    this._drawAdChoice(ctx, L.extraBar, {
      scene: 'park_extra', freeLabel: '📺 免费加 1 次', coinLabel: '🪙16 加 1 次', fontSize: L.extraBar.fontSize,
    });

    // 规则说明条(填补下方留白，同时把奖励口径讲清楚)
    const ix = L.sheet.x + 28, iw = L.sheet.w - 56, iy = 986, ih = 152;
    this._roundRect(ctx, ix, iy, iw, ih, 18);
    ctx.fillStyle = 'rgba(166,112,56,0.10)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(166,112,56,0.28)';
    ctx.stroke();
    const rules = [
      '· 每局 40 秒，入场费为 30 秒猫草产出（每日首次免费）',
      '· 按得分折算 40 秒 ~ 1 分 20 秒的随机资源产出',
      '· 有几率获得来访猫同款限时加成',
      '· 每种首次通关 +' + PARK_CONFIG.FIRST_CLEAR_MINERAL +
        ' 原矿、+' + PARK_CONFIG.FIRST_CLEAR_SEED + ' 种子',
    ];
    rules.forEach((t, i) => {
      this._drawFitText(ctx, t, ix + 20, iy + 30 + i * 36, iw - 40, 16, PK.ink, 'left');
    });
  },

  _drawParkCard(ctx, images, game, c) {
    const L = LAYOUT_PARK;
    const ps = this._parkSys();
    const isGate = game.gate === 'magic_gate';
    const q = ps
      ? ps.quote(game.id)
      : { free: true, cost: 0, affordable: true, locked: false, lockText: '' };
    const locked = q.locked;

    // 立体底：暗色投影 + 奶油牌面
    this._roundRect(ctx, c.x, c.y + 5, c.w, c.h, 22);
    ctx.fillStyle = PK.shadow;
    ctx.fill();
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 22);
    ctx.fillStyle = locked ? '#F1E6D6' : PK.card;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = locked ? 'rgba(150,120,90,0.45)' : PK.cardEdge;
    ctx.stroke();

    const cx = c.x + c.w / 2;

    // 图标圆底 + 素材
    const iy = c.y + L.card.icon.dy;
    const ir = L.card.icon.size / 2;
    ctx.beginPath();
    ctx.arc(cx, iy, ir + 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,231,190,0.9)';
    ctx.fill();
    const img = images[game.icon];
    if (img) {
      this._drawAspect(ctx, img, cx - ir, iy - ir, L.card.icon.size, L.card.icon.size);
    } else {
      const glyph = game.id === 'whack' ? '🔨' : game.id === 'memory' ? '🃏'
        : game.id === 'catch' ? '⭐' : isGate ? '🔮' : '🎡';
      this._text(ctx, glyph, cx, iy, 54, PK.ink, 'center', 'middle');
    }

    this._text(ctx, game.name, cx, c.y + L.card.nameDy, L.card.nameSize, PK.ink, 'center', 'middle');
    game.desc.forEach((d, i) => {
      this._text(ctx, d, cx, c.y + L.card.descDy + i * L.card.descGap, L.card.descSize, PK.muted, 'center', 'middle');
    });

    // 价格行(秘密地下室不收费：显示门禁状态)
    if (isGate) {
      this._text(ctx, locked ? '🔒 ' + (q.lockText || '未开放') : '🎩 传送门已就绪',
        cx, c.y + L.card.costDy, L.card.costSize, locked ? PK.muted : PK.sub, 'center', 'middle');
    } else if (locked) {
      this._text(ctx, '🔒 ' + game.tag, cx, c.y + L.card.costDy, L.card.costSize, PK.muted, 'center', 'middle');
    } else if (q.free) {
      this._text(ctx, '今日免费', cx, c.y + L.card.costDy, L.card.costSize, PK.green, 'center', 'middle');
    } else {
      this._text(ctx, '🍃 ' + fmtBtn(q.cost), cx, c.y + L.card.costDy, L.card.costSize,
        q.affordable ? PK.ink : '#C05A3A', 'center', 'middle');
    }

    // 最高分(秘密地下室改为门后世界的说明)
    const best = ps ? ps.best(game.id) : 0;
    this._text(ctx, isGate ? (locked ? '再闭店重开一次，这扇门才会打开' : '推门前往魔法学院')
      : (best > 0 ? '最高 ' + best : '尚未挑战'),
      cx, c.y + L.card.bestDy, L.card.bestSize, PK.muted, 'center', 'middle');

    // 开始按钮
    const b = { x: cx - L.card.btn.w / 2, y: c.y + L.card.btn.dy, w: L.card.btn.w, h: L.card.btn.h };
    this._roundRect(ctx, b.x, b.y + 3, b.w, b.h, 14);
    ctx.fillStyle = 'rgba(120,80,40,0.22)';
    ctx.fill();
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 14);
    ctx.fillStyle = locked ? '#DDD0BE' : PK.btn;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = locked ? 'rgba(150,120,90,0.5)' : PK.btnEdge;
    ctx.stroke();
    this._text(ctx, locked ? '未开放' : (isGate ? '推门' : '开始'), b.x + b.w / 2, b.y + b.h / 2 + 1,
      L.card.btn.fontSize, locked ? '#9A7B5C' : '#FFFFFF', 'center', 'middle');
  },

  // ---------- 游戏通用框架 ----------

  _drawParkGame(ctx, images) {
    const L = LAYOUT_PARK;
    const g = this.parkGame;
    this._drawParkSheet(ctx);

    const G = L.game;
    this._text(ctx, g.name, DESIGN_W / 2, G.title.y, G.title.fontSize, PK.ink, 'center', 'middle');

    const left = Math.max(0, Math.ceil(g.dur - g.t));
    this._text(ctx, '剩余 ' + left + 's', G.timer.x, G.timer.y, G.timer.fontSize, PK.sub, 'center', 'middle');
    this._text(ctx, '得分 ' + Math.floor(g.score), G.score.x, G.score.y, G.score.fontSize, PK.green, 'center', 'middle');

    // 时间进度条
    const bx = 60, by = 188, bw = DESIGN_W - 120, bh = 10;
    this._roundRect(ctx, bx, by, bw, bh, bh / 2);
    ctx.fillStyle = 'rgba(166,112,56,0.18)';
    ctx.fill();
    const p = Math.max(0, Math.min(1, 1 - g.t / g.dur));
    if (p > 0) {
      this._roundRect(ctx, bx, by, Math.max(bh, bw * p), bh, bh / 2);
      ctx.fillStyle = 'rgba(143,220,180,0.95)';
      ctx.fill();
    }

    // 退出按钮
    const E = G.exitBtn;
    this._roundRect(ctx, E.x, E.y + 3, E.w, E.h, E.w / 2);
    ctx.fillStyle = 'rgba(120,80,40,0.25)';
    ctx.fill();
    this._roundRect(ctx, E.x, E.y, E.w, E.h, E.w / 2);
    ctx.fillStyle = '#E5817F';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(140,56,56,0.7)';
    ctx.stroke();
    this._text(ctx, '✕', E.x + E.w / 2, E.y + E.h / 2 + 1, E.fontSize, '#FFFFFF', 'center', 'middle');
    // 「?」教程回看：与 ✕ 同尺寸，贴在左侧
    this._drawPanelHelp(ctx, E, { radius: E.w / 2 });

    if (g.id === 'whack') this._drawWhack(ctx, images, g);
    else if (g.id === 'memory') this._drawMemory(ctx, images, g);
    else if (g.id === 'catch') this._drawCatch(ctx, images, g);

    // 连击提示(手速/反应)
    if ((g.id === 'whack' || g.id === 'catch') && g.combo >= 3) {
      this._text(ctx, '连击 ×' + g.combo, DESIGN_W / 2, 224, 18, '#E5817F', 'center', 'middle');
    }
  },

  _drawFloatFx(ctx, list) {
    list.forEach((f) => {
      const k = Math.max(0, f.t / f.max);
      ctx.globalAlpha = Math.min(1, k * 1.6);
      this._text(ctx, f.text, f.x, f.y - (1 - k) * 34, 26, f.bad ? '#D05252' : '#3E7D3A', 'center', 'middle');
      ctx.globalAlpha = 1;
    });
  },

  _drawWhack(ctx, images, g) {
    const W = LAYOUT_PARK.whack;
    const catImg = images['cats/tiger_kid'];
    const goldImg = images['cats/white_kid'];

    for (let r = 0; r < W.rows; r++) {
      for (let c = 0; c < W.cols; c++) {
        const hx = W.x + c * (W.cw + W.gap) + W.cw / 2;
        const hy = W.y + r * (W.ch + W.gap) + W.ch / 2;
        // 洞口(圆角暗槽 + 内圈)
        this._roundRect(ctx, hx - W.holeRx, hy - W.holeRy, W.holeRx * 2, W.holeRy * 2, W.holeRy);
        ctx.fillStyle = PK.hole;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = PK.holeEdge;
        ctx.stroke();
        this._roundRect(ctx, hx - W.holeRx + 7, hy - W.holeRy + 5, W.holeRx * 2 - 14, W.holeRy * 2 - 10, W.holeRy - 4);
        ctx.fillStyle = 'rgba(34,20,12,0.6)';
        ctx.fill();

        const h = g.holes[r * W.cols + c];
        if (!h || h.state === 'idle') continue;
        // 探头/缩回：up 时 phase 0→1 升起；hit/down 时反向
        let phase = 1;
        if (h.state === 'down' || h.state === 'hit') phase = Math.max(0, h.t / 0.18);
        else phase = Math.min(1, (h.tmax - h.t) / 0.14);
        const size = W.catSize;
        const cy = hy - size * 0.30 * phase;

        ctx.save();
        ctx.globalAlpha = Math.max(0.15, phase);
        if (h.kind === 1) {
          ctx.beginPath();
          ctx.arc(hx, cy, size * 0.36, 0, Math.PI * 2);
          ctx.fillStyle = '#4A3A36';
          ctx.fill();
          this._text(ctx, '💣', hx, cy, size * 0.62, '#FFFFFF', 'center', 'middle');
        } else if (h.kind === 2 && goldImg) {
          this._drawAspect(ctx, goldImg, hx - size / 2, cy - size / 2, size, size);
        } else if (catImg) {
          this._drawAspect(ctx, catImg, hx - size / 2, cy - size / 2, size, size);
        } else {
          this._text(ctx, h.kind === 2 ? '🌟' : '🐱', hx, cy, size * 0.7, PK.ink, 'center', 'middle');
        }
        ctx.restore();

        // 金猫光环
        if (h.kind === 2 && h.state === 'up') {
          ctx.beginPath();
          ctx.arc(hx, cy, size * 0.6, 0, Math.PI * 2);
          ctx.lineWidth = 4;
          ctx.strokeStyle = 'rgba(255,214,107,0.8)';
          ctx.stroke();
        }
      }
    }

    this._drawFloatFx(ctx, g.fx);
    this._text(ctx, '点中探头的猫猫 · 金猫更高分 · 别碰炸弹',
      DESIGN_W / 2, 930, 16, PK.muted, 'center', 'middle');
  },

  _drawMemory(ctx, images, g) {
    const M = LAYOUT_PARK.memory;
    for (let r = 0; r < M.rows; r++) {
      for (let c = 0; c < M.cols; c++) {
        const i = r * M.cols + c;
        const card = g.deck[i];
        if (!card) continue;
        const x = M.x + c * (M.cw + M.gap);
        const y = M.y + r * (M.ch + M.gap);
        const up = card.state === 'up' || card.state === 'done';
        const done = card.state === 'done';

        this._roundRect(ctx, x, y + 4, M.cw, M.ch, 16);
        ctx.fillStyle = PK.shadow;
        ctx.fill();
        this._roundRect(ctx, x, y, M.cw, M.ch, 16);
        ctx.fillStyle = up ? '#FFFFFF' : PK.btn;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = done ? 'rgba(62,125,58,0.85)' : (up ? PK.cardEdge : PK.btnEdge);
        ctx.stroke();

        if (up) {
          const img = images[card.img];
          const pad = 22;
          if (img) this._drawAspect(ctx, img, x + pad, y + pad, M.cw - pad * 2, M.ch - pad * 2);
          else this._text(ctx, card.icon || '💎', x + M.cw / 2, y + M.ch / 2, 52, PK.ink, 'center', 'middle');
          if (done) {
            this._text(ctx, '✓', x + M.cw - 18, y + 18, 22, '#3E7D3A', 'center', 'middle');
          }
        } else {
          this._text(ctx, '?', x + M.cw / 2, y + M.ch / 2 + 2, 52, '#FFFFFF', 'center', 'middle');
        }
      }
    }
    const left = Math.max(0, g.pairs - g.matched);
    this._text(ctx, '剩余 ' + left + ' 对 · 翻牌 ' + g.moves + ' 次',
      DESIGN_W / 2, 250, 16, PK.muted, 'center', 'middle');
    this._text(ctx, '翻开两张相同的矿晶配对 · 全部配完按剩余时间加分',
      DESIGN_W / 2, 830, 15, PK.muted, 'center', 'middle');
  },

  _drawCatch(ctx, images, g) {
    const C = PARK_CATCH;
    const starImg = images['mineui/fx_hit'];
    const pawImg = images['cats/catpaw'];

    // 星屑下落区
    this._roundRect(ctx, 60, C.y0 - 10, DESIGN_W - 120, C.y1 - C.y0 + 10, 20);
    ctx.fillStyle = 'rgba(120,90,180,0.08)';
    ctx.fill();

    // 抖动反馈
    ctx.save();
    if (g.shake > 0) {
      const dx = Math.sin(g.shake * 60) * 6;
      ctx.translate(dx, 0);
    }

    g.items.forEach((it) => {
      if (it.kind === 1) {
        ctx.beginPath();
        ctx.arc(it.x, it.y, C.itemSize * 0.38, 0, Math.PI * 2);
        ctx.fillStyle = '#4A3A36';
        ctx.fill();
        this._text(ctx, '💣', it.x, it.y, C.itemSize * 0.66, '#FFFFFF', 'center', 'middle');
      } else if (starImg) {
        this._drawAspect(ctx, starImg, it.x - C.itemSize / 2, it.y - C.itemSize / 2, C.itemSize, C.itemSize);
      } else {
        this._text(ctx, '⭐', it.x, it.y, C.itemSize, '#FFFFFF', 'center', 'middle');
      }
    });

    // 猫爪篮子
    const bxc = g.basketX;
    const byc = C.bottomY;
    ctx.beginPath();
    ctx.arc(bxc, byc, C.basketW / 2 + 6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,231,190,0.75)';
    ctx.fill();
    if (pawImg) {
      this._drawAspect(ctx, pawImg, bxc - C.basketW / 2, byc - C.basketH / 2, C.basketW, C.basketH);
    } else {
      this._roundRect(ctx, bxc - C.basketW / 2, byc - C.basketH / 2, C.basketW, C.basketH, 18);
      ctx.fillStyle = '#FFB35C';
      ctx.fill();
      this._text(ctx, '🐾', bxc, byc, 42, '#FFFFFF', 'center', 'middle');
    }
    ctx.restore();

    this._text(ctx, '拖动猫爪接住星屑 · 别碰炸弹', DESIGN_W / 2, C.bottomY + 62, 16, PK.muted, 'center', 'middle');
    this._drawFloatFx(ctx, g.fx);
  },

  // ---------- 结算卡 ----------

  _drawParkResult(ctx, images) {
    const R = LAYOUT_PARK.result;
    const c = R.card;
    const r = this.parkResult;
    if (!r) return;

    // 半透明遮罩 + 奶油卡
    ctx.fillStyle = 'rgba(20,12,6,0.45)';
    vp.fillFull(ctx);
    this._roundRect(ctx, c.x, c.y + 6, c.w, c.h, 26);
    ctx.fillStyle = PK.shadow;
    ctx.fill();
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 26);
    ctx.fillStyle = PK.card;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = PK.cardEdge;
    ctx.stroke();

    const cx = c.x + c.w / 2;
    this._text(ctx, r.isBest ? '🎉 新纪录！' : '🎡 本局结束',
      cx, c.y + R.titleDy, 30, PK.ink, 'center', 'middle');
    this._text(ctx, r.name + ' · 得分 ' + r.score,
      cx, c.y + R.scoreDy, 22, PK.green, 'center', 'middle');
    this._text(ctx, '历史最高 ' + r.best,
      cx, c.y + R.bestDy, 16, PK.muted, 'center', 'middle');

    // 奖励明细：资源 / 限时加成 / 首通奖励（文本由 ParkSystem.settle 生成）
    if (!r.rewards.length) {
      this._text(ctx, '本局没有奖励，再试一次吧', cx, c.y + R.lineStartDy, R.lineSize, PK.muted, 'center', 'middle');
    } else {
      const color = { resource: PK.ink, buff: '#2E7EA6', firstMineral: '#B8860B', firstSeed: PK.green };
      r.rewards.forEach((it, i) => {
        this._text(ctx, it.text || '', c.x + 46, c.y + R.lineStartDy + i * R.lineGap, R.lineSize,
          color[it.type] || PK.ink, 'left', 'middle');
      });
    }

    // 两个按钮
    const mkBtn = (b, text, fill, edge) => {
      const x = c.x + b.dx, y = c.y + b.dy;
      this._roundRect(ctx, x, y + 3, b.w, b.h, 16);
      ctx.fillStyle = 'rgba(120,80,40,0.22)';
      ctx.fill();
      this._roundRect(ctx, x, y, b.w, b.h, 16);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = edge;
      ctx.stroke();
      this._text(ctx, text, x + b.w / 2, y + b.h / 2 + 1, 22, '#FFFFFF', 'center', 'middle');
    };
    mkBtn(R.btnRetry, '再来一局', PK.btn, PK.btnEdge);
    mkBtn(R.btnBack, '返回大厅', '#8FC7B0', 'rgba(50,120,95,0.85)');
  },

  _drawParkHint(ctx, text) {
    // 按放大后的真实字宽撑开气泡(固定系数会把中文估窄)
    ctx.font = fontPx(20) + 'px ' + FONT_TABLE.button;
    const tw = ctx.measureText ? ctx.measureText(text).width : text.length * fontPx(20);
    const w = Math.min(620, tw + 40);
    const h = 64;
    const x = (DESIGN_W - w) / 2;
    const y = 1088;
    this._roundRect(ctx, x, y, w, h, 18);
    ctx.fillStyle = 'rgba(50,32,18,0.92)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,226,150,0.6)';
    ctx.stroke();
    this._text(ctx, text, DESIGN_W / 2, y + h / 2 + 1, 20, '#FFF3D6', 'center', 'middle', FONT_TABLE.button);
  },

  // ============ 秘密地下室 · 魔法世界入口 ============
  // 乐园第 4 摊位：推门后是魔法喵在喵星球的聚集地，深处即魔法学院传送门。
  // 魔法转生在这里完成(主界面不再有魔法学院入口)。

  _openMagicBasement() {
    const ps = this._parkSys();
    if (ps) {
      const gate = ps.gateLock(ps.game('magic_gate'));
      if (gate) { this._showParkHint(gate); return; }
    }
    this.parkGame = null;
    this.parkResult = null;
    this.parkBasementAsk = null;
    this.parkBasementTalk = null;
    // 地下室底图在魔法子包里：进来就异步加载，加载完自动换成美术底图，缺图期间走代码绘制
    this.parkBasement = { t: 0, images: null, loading: true };
    loadMagicAssets().then((map) => {
      if (this.parkBasement) {
        this.parkBasement.images = map || {};
        this.parkBasement.loading = false;
      }
    }).catch((err) => {
      console.warn('[basement] 地下室底图加载失败，使用代码兜底:', err);
      if (this.parkBasement) this.parkBasement.loading = false;
    });
    // 第二周目首次进来：自动触发解锁对话(看完才解锁魔法世界)
    const gm = this._gm();
    const rb = gm && gm.rebirthSys;
    if (rb && typeof rb.isMagicWorldUnlocked === 'function' && !rb.isMagicWorldUnlocked()
      && rb.currentWorld() !== 'magic' && rb.getRebirths() >= 1) {
      this._startBasementTalk();
    }
  },

  _closeBasement() {
    this.parkBasement = null;
    this.parkBasementAsk = null;
    this.parkBasementTalk = null;
  },

  // 开启地下室解锁对话(第二周目进入即自动弹)
  _startBasementTalk() {
    this.parkBasementTalk = { t: 0, step: 0, lineT: 0 };
  },

  // 对话推进：点对话栏或按钮翻到下一句；最后一句点完写入魔法世界解锁标记
  _handleBasementTalkTouch(x, y) {
    const talk = this.parkBasementTalk;
    if (!talk) return;
    const lines = MAGIC_CONFIG.DIALOGUE_BASEMENT || [];
    const hitCard = hitRect(x, y, BS_TALK_CARD);
    const hitBtn = hitRect(x, y, BS_TALK_BTN);
    if (!hitCard && !hitBtn) return; // 点别处不推进，避免误触
    if (talk.lineT < (MAGIC_CONFIG.INTRO_MIN_SHOW || 0)) return; // 每句留一点阅读时间
    talk.step += 1;
    talk.lineT = 0;
    if (talk.step >= lines.length) this._finishBasementTalk();
  },

  _finishBasementTalk() {
    this.parkBasementTalk = null;
    const gm = this._gm();
    const rb = gm && gm.rebirthSys;
    if (rb && typeof rb.unlockMagicWorld === 'function') rb.unlockMagicWorld();
    this._showParkHint(MAGIC_CONFIG.BASEMENT_UNLOCK_TIP);
  },

  _handleBasementTouch(x, y) {
    if (this.parkBasementTalk) { this._handleBasementTalkTouch(x, y); return; }
    if (this.parkBasementAsk) { this._handleBasementAskTouch(x, y); return; }
    if (hitRect(x, y, BS_BACK)) { this._closeBasement(); return; }
    if (hitRect(x, y, BS_MAIN)) { this._basementPrimaryAction(); return; }
  },

  // 主按钮：已入魔法阵营→进魔法学院；已选仙界→互斥提示；未解锁→先对话解锁；未选→魔法转生确认
  _basementPrimaryAction() {
    const gm = this._gm();
    const rb = gm && gm.rebirthSys;
    if (!rb) return;
    const cur = rb.currentWorld();
    if (cur === 'magic') {
      this._closePark();
      this.switchScene('Magic');
      return;
    }
    if (cur === 'fairy') { this._showParkHint(MAGIC_CONFIG.BASEMENT_FAIRY_LOCK); return; }
    // 还没和魔法喵聊过：先对话解锁魔法世界(第二周目起才有的机会)
    if (typeof rb.isMagicWorldUnlocked === 'function' && !rb.isMagicWorldUnlocked()) {
      if (rb.getRebirths() < 1) { this._showParkHint(MAGIC_CONFIG.BASEMENT_LOCK_NEXT); return; }
      this._startBasementTalk();
      return;
    }
    const w = rb.worldDef ? rb.worldDef('magic') : null;
    const needRebirths = w ? Math.max(0, (w.unlock.minRebirths || 0) - rb.getRebirths()) : 0;
    const needCat = !!w && w.unlock.requireType && gm.getCatCount(w.unlock.requireType) <= 0;
    if (needRebirths > 0) {
      this._showParkHint('再闭店重开 ' + needRebirths + ' 次，这扇门才会真正打开');
      return;
    }
    if (needCat) { this._showParkHint('门需要一只魔法猫咪，先回庭院买下他'); return; }
    if (!rb.canRebirth('magic')) { this._showParkHint(rb.rebirthBlockReason('magic') || '暂时无法魔法转生'); return; }
    this.parkBasementAsk = { t: 0 };
  },

  // 魔法转生确认：确定 → doRebirth('magic') → 进魔法学院；取消 → 回地下室
  _handleBasementAskTouch(x, y) {
    const L = LAYOUT_REBIRTH_ASK;
    const gm = this._gm();
    const rb = gm && gm.rebirthSys;
    if (hitRect(x, y, L.cancelBtn)) { this.parkBasementAsk = null; return; }
    if (!hitRect(x, y, L.okBtn)) return;
    if (!rb || !rb.canRebirth('magic')) {
      this._showParkHint(rb ? (rb.rebirthBlockReason('magic') || '暂时无法魔法转生') : '未就绪');
      return;
    }
    const res = rb.doRebirth('magic');
    if (!res.ok) { this._showParkHint(res.reason || '无法魔法转生'); return; }
    this.parkBasementAsk = null;
    if (gm.analytics) gm.analytics.track('magic_rebirth', { gain: res.gain, via: 'basement' });
    this._closePark();
    this.switchScene('Magic');
  },

  // 地下室全景：夜紫岩壁 + 幽紫传送门 + 打盹的魔法猫 + 主操作按钮
  _drawParkBasement(ctx, images) {
    const t = this.parkBasement ? this.parkBasement.t : 0;
    // 优先用美术底图(魔法子包里的哥特地下礼堂)；缺图时回落到代码绘制的夜色 + 学院风装修
    const art = (this.parkBasement && this.parkBasement.images) || null;
    const bg = art && art['scenes/magic_basement'];
    if (bg && bg.width && bg.height) {
      const s = Math.max(DESIGN_W / bg.width, DESIGN_H / bg.height);
      const dw = bg.width * s, dh = bg.height * s;
      ctx.drawImage(bg, (DESIGN_W - dw) / 2, (DESIGN_H - dh) / 2, dw, dh);
      // 顶部压暗：标题压在星光穹顶上也要看得清
      const gt = ctx.createLinearGradient(0, 0, 0, 232);
      gt.addColorStop(0, 'rgba(14,8,26,0.66)');
      gt.addColorStop(1, 'rgba(14,8,26,0)');
      ctx.fillStyle = gt;
      ctx.fillRect(0, 0, DESIGN_W, 232);
    } else {
      // 底层夜色
      ctx.fillStyle = '#0B0616';
      vp.fillFull(ctx);
      // 顶部岩壁与地面
      ctx.fillStyle = 'rgba(60,38,100,0.30)';
      ctx.fillRect(0, 0, DESIGN_W, 250);
      ctx.fillStyle = 'rgba(32,18,56,0.55)';
      ctx.fillRect(0, 860, DESIGN_W, DESIGN_H - 860);
      // 学院风装修(哥特拱肋/花窗/书架/浮空蜡烛/院徽/星尘)，全部压在最底层
      this._drawBasementAcademy(ctx, t);
    }

    this._text(ctx, MAGIC_CONFIG.BASEMENT_TITLE, 360, 96, 30, MC.ink, 'center', 'middle');
    this._text(ctx, MAGIC_CONFIG.BASEMENT_SUB, 360, 136, 15, MC.inkSoft, 'center', 'middle');
    (MAGIC_CONFIG.BASEMENT_DESC || []).forEach((ln, i) => {
      this._text(ctx, ln, 360, 182 + i * 26, 15, 'rgba(220,205,245,0.82)', 'center', 'middle');
    });

    // 幽紫传送门：正对底图门洞(中心 y≈631)，光环压在门洞里
    const px = 360, py = 631, pr = 116;
    [1, 0.74, 0.5].forEach((k) => {
      ctx.beginPath();
      ctx.arc(px, py, pr * k, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(181,139,255,' + (0.07 + 0.05 * k) + ')';
      ctx.fill();
    });
    // 门内漩涡
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(px, py, 22 + i * 17 + Math.sin(t * 1.2 + i) * 4, 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(181,139,255,' + (0.55 - i * 0.09) + ')';
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = MC.arcane;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, pr + 12, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = MC.goldSoft;
    ctx.stroke();
    // 旋转符文
    for (let i = 0; i < 8; i++) {
      const a = t * 0.4 + i * Math.PI / 4;
      const rx = px + Math.cos(a) * (pr + 26);
      const ry = py + Math.sin(a) * (pr + 26);
      this._text(ctx, '✦', rx, ry, 14,
        'rgba(233,196,106,' + (0.5 + 0.3 * Math.sin(t * 2 + i)) + ')', 'center', 'middle');
    }
    this._text(ctx, '魔法学院', px, py - 4, 26, MC.ink, 'center', 'middle');
    this._text(ctx, '传 送 门', px, py + 26, 12, 'rgba(220,205,245,0.72)', 'center', 'middle');

    // 打盹的魔法猫(3 只，缺图时 emoji 兜底)：守在门洞前的石地上
    const art2 = (this.parkBasement && this.parkBasement.images) || null;
    const cast = art2
      ? [art2['cats/magic/apprentice'], art2['cats/magic/little_cat'], art2['cats/magic/potion_scholar']]
      : [null, null, null];
    const cxList = [170, 360, 550];
    cxList.forEach((cx, i) => {
      const bob = 3 * Math.sin(t * 1.6 + i * 1.4);
      const w = i === 1 ? 112 : 96;
      const y = 776 + (i === 1 ? 0 : 12) + bob;
      const portrait = cast[i];
      if (portrait && portrait.width) this._drawAspect(ctx, portrait, cx - w / 2, y, w, w * 1.1);
      else this._text(ctx, '🎩', cx, y + w * 0.55, w * 0.6, MC.ink, 'center', 'middle');
    });
    this._text(ctx, '魔法喵们守在传送门前打盹', 360, 902, 13,
      'rgba(220,205,245,0.78)', 'center', 'middle');

    // 主操作按钮
    const gm = this._gm();
    const rb = gm && gm.rebirthSys;
    const cur = rb ? rb.currentWorld() : null;
    const magicUnlocked = !!(rb && rb.isMagicWorldUnlocked && rb.isMagicWorldUnlocked());
    let label = MAGIC_CONFIG.BASEMENT_REBIRTH;
    let enabled = !!(rb && magicUnlocked && rb.worldUnlocked && rb.worldUnlocked('magic') && rb.canRebirth('magic'));
    let sub = '本周目闭店重开 · 从魔法学院开始';
    if (cur === 'magic') {
      label = MAGIC_CONFIG.BASEMENT_ENTER;
      enabled = true;
      sub = '推门即回到魔法学院';
    } else if (cur === 'fairy') {
      label = '本周目已在喵仙界';
      enabled = false;
      sub = MAGIC_CONFIG.BASEMENT_FAIRY_LOCK;
    } else if (!magicUnlocked) {
      // 第二周目首次进来：先和魔法喵对话，听完解锁魔法世界
      label = '和魔法猫咪聊聊';
      enabled = true;
      sub = '听完地下室的事，就能解锁魔法世界';
    }
    const b = BS_MAIN;
    ctx.globalAlpha = enabled ? 0.88 + 0.12 * Math.sin(t * 4) : 1;
    this._roundRect(ctx, b.x, b.y + 4, b.w, b.h, 22);
    ctx.fillStyle = 'rgba(6,2,14,0.5)';
    ctx.fill();
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 22);
    ctx.fillStyle = enabled ? MC.btn : MC.btnOff;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    ctx.strokeStyle = enabled ? MC.gold : 'rgba(190,160,240,0.3)';
    ctx.stroke();
    this._text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 - 10, 26,
      enabled ? MC.btnText : MC.btnOffText, 'center', 'middle');
    this._text(ctx, sub, b.x + b.w / 2, b.y + b.h / 2 + 22, 14,
      enabled ? 'rgba(255,244,226,0.82)' : MC.btnOffText, 'center', 'middle');

    // 返回乐园(左上)
    const back = BS_BACK;
    this._roundRect(ctx, back.x, back.y, back.w, back.h, back.h / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(190,160,240,0.65)';
    ctx.stroke();
    this._text(ctx, '‹ 返回乐园', back.x + back.w / 2, back.y + back.h / 2 + 1, 19,
      MC.ink, 'center', 'middle', FONT_TABLE.button);

    // 魔法转生确认弹窗(最上层)
    if (this.parkBasementAsk) this._drawBasementAsk(ctx, gm);
    // 第二周目解锁对话(盖在最上层)
    if (this.parkBasementTalk) this._drawBasementTalk(ctx);
  },

  // 地下室解锁对话：夜紫卡片 + 逐句推进 + 最后一句按钮「知道了」
  _drawBasementTalk(ctx) {
    const talk = this.parkBasementTalk;
    if (!talk) return;
    const lines = MAGIC_CONFIG.DIALOGUE_BASEMENT || [];
    const idx = Math.min(talk.step, Math.max(0, lines.length - 1));
    const last = idx >= lines.length - 1;
    ctx.fillStyle = 'rgba(5,2,12,0.74)';
    vp.fillFull(ctx);
    // 名字牌
    this._text(ctx, '魔法猫咪 · 地下室的守门人', 360, BS_TALK_CARD.y - 34, 20, MC.ink, 'center', 'middle');
    // 对话卡
    const c = BS_TALK_CARD;
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 20);
    ctx.fillStyle = MC.panelSolid;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = MC.arcane;
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = MC.goldSoft;
    this._roundRect(ctx, c.x + 7, c.y + 7, c.w - 14, c.h - 14, 15);
    ctx.stroke();
    // 台词(按宽度折行，最多 4 行)
    const wrapped = this._wrapParkText(ctx, lines[idx] || '', c.w - 72, 4);
    wrapped.forEach((ln, k) => {
      this._text(ctx, ln, 360, c.y + 74 + k * 34, 20, MC.ink, 'center', 'middle', FONT_TABLE.body);
    });
    // 进度
    this._text(ctx, '第 ' + (idx + 1) + ' / ' + lines.length + ' 句', 360, c.y + c.h - 34, 14, MC.inkSoft, 'center', 'middle');
    // 推进按钮
    const b = BS_TALK_BTN;
    ctx.globalAlpha = 0.86 + 0.14 * Math.sin(talk.t * 4);
    this._roundRect(ctx, b.x, b.y, b.w, b.h, 18);
    ctx.fillStyle = MC.btn;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    ctx.strokeStyle = MC.gold;
    ctx.stroke();
    this._text(ctx, last ? MAGIC_CONFIG.BASEMENT_TALK_BTN : '继续',
      b.x + b.w / 2, b.y + b.h / 2 + 1, 24, MC.btnText, 'center', 'middle');
    this._text(ctx, '点击对话栏或按钮继续', 360, b.y + b.h + 26, 14, MC.inkSoft, 'center', 'middle');
  },

  // 学院风装修：把地下室画成「哥特地下礼堂」
  //   尖拱拱肋/石肋撑纵深 + 两侧尖顶花窗(暖奶油光) + 两侧书架
  //   + 浮空蜡烛(暖光晕) + 地面石缝与地面法阵 + 院徽 + 漂浮星尘
  // 全部低透明度，只做氛围：传送门/猫咪/按钮仍是第一视觉
  _drawBasementAcademy(ctx, t) {
    // 1) 尖拱拱肋：两道嵌套尖拱(顶点收尖) + 沿拱线垂下的石肋
    ctx.save();
    ctx.lineCap = 'round';
    const BZ = (u) => { // u=0 起拱点(左) → u=1 尖顶，二次贝塞尔取点
      const P0 = [64, 340], P1 = [196, 226], P2 = [360, 26];
      return [
        (1 - u) * (1 - u) * P0[0] + 2 * u * (1 - u) * P1[0] + u * u * P2[0],
        (1 - u) * (1 - u) * P0[1] + 2 * u * (1 - u) * P1[1] + u * u * P2[1],
      ];
    };
    [[64, 26, 4, 'rgba(172,140,236,0.20)'], [116, 78, 1.5, 'rgba(160,128,225,0.09)']]
      .forEach((a) => {
        const halfW = 360 - a[0], apexY = a[1], baseY = 340;
        const ctrlY = 226 + (a[1] - 26) * 0.5;
        ctx.beginPath();
        ctx.moveTo(360 - halfW, baseY);
        ctx.quadraticCurveTo(360 - halfW * 0.545, ctrlY, 360, apexY);
        ctx.quadraticCurveTo(360 + halfW * 0.545, ctrlY, 360 + halfW, baseY);
        ctx.lineWidth = a[2];
        ctx.strokeStyle = a[3];
        ctx.stroke();
      });
    // 沿拱线的竖向石肋(左右对称 + 尖顶正中一根)
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(168,136,232,0.14)';
    [0.2, 0.44, 0.66, 0.86].forEach((u) => {
      const p = BZ(u);
      ctx.beginPath();
      ctx.moveTo(p[0], p[1] + 2);
      ctx.lineTo(p[0], p[1] + 44);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(720 - p[0], p[1] + 2);
      ctx.lineTo(720 - p[0], p[1] + 44);
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.moveTo(360, 28);
    ctx.lineTo(360, 92);
    ctx.stroke();
    ctx.restore();

    // 2) 两侧尖顶花窗：暖奶油窗光 + 十字窗格 + 窗内小星
    [[62, 268], [658, 268]].forEach((w) => {
      const wx = w[0] - 34, wy = w[1], ww = 68, wh = 118;
      const springY = wy + wh - 54;   // 起拱(直边转尖顶)位置
      const glow = ctx.createRadialGradient(w[0], wy + 54, 6, w[0], wy + 54, 92);
      glow.addColorStop(0, 'rgba(255,238,190,0.28)');
      glow.addColorStop(1, 'rgba(255,238,190,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(wx - 40, wy - 40, ww + 80, wh + 80);
      ctx.beginPath();
      ctx.moveTo(wx, wy + wh);
      ctx.lineTo(wx, springY);
      ctx.quadraticCurveTo(wx + 4, wy + 14, w[0], wy);          // 左尖
      ctx.quadraticCurveTo(wx + ww - 4, wy + 14, wx + ww, springY); // 右尖
      ctx.lineTo(wx + ww, wy + wh);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,240,196,0.15)';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(233,196,106,0.30)';
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(233,196,106,0.18)';
      ctx.beginPath();
      ctx.moveTo(w[0], wy + 14);
      ctx.lineTo(w[0], wy + wh);
      ctx.moveTo(wx + 8, springY + 10);
      ctx.lineTo(wx + ww - 8, springY + 10);
      ctx.stroke();
      this._text(ctx, '✦', w[0], wy + 58, 14, 'rgba(255,244,210,0.45)', 'center', 'middle');
    });

    // 3) 学院院徽：淡金圆牌 + 弯月 + 星点（压在标题上方的拱顶正中）
    ctx.beginPath();
    ctx.arc(360, 54, 22, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(26,14,44,0.90)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(233,196,106,0.50)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(357, 52, 9, Math.PI * 0.35, Math.PI * 1.85);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(233,196,106,0.75)';
    ctx.stroke();
    this._text(ctx, '✦', 368, 63, 9, 'rgba(255,246,220,0.85)', 'center', 'middle');

    // 4) 两侧书架：三层，低饱和书脊(紫/薄荷/淡金/朱砂)，不抢猫的颜色
    const BOOK = ['rgba(181,139,255,0.30)', 'rgba(110,190,150,0.26)',
      'rgba(233,196,106,0.26)', 'rgba(196,85,60,0.22)'];
    [[14, 600], [628, 600]].forEach((s) => {
      const sx = s[0], sy = s[1], sw = 78, sh = 232;
      ctx.fillStyle = 'rgba(46,28,74,0.70)';
      this._roundRect(ctx, sx, sy, sw, sh, 8);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(233,196,106,0.20)';
      this._roundRect(ctx, sx, sy, sw, sh, 8);
      ctx.stroke();
      [62, 130, 198].forEach((dy, row) => {
        ctx.fillStyle = 'rgba(16,8,28,0.55)';
        ctx.fillRect(sx + 6, sy + dy, sw - 12, 5);
        for (let i = 0; i < 4; i++) {
          const bw = 8 + ((i * 5 + row * 3) % 6);
          const bh = 26 + ((i * 7 + row * 5) % 16);
          const bx = sx + 12 + i * ((sw - 24) / 4);
          ctx.fillStyle = BOOK[(i + row) % 4];
          ctx.fillRect(bx, sy + dy - bh, bw, bh);
        }
      });
    });

    // 5) 浮空蜡烛：礼堂标志，暖光晕 + 呼吸火苗
    [[120, 372], [600, 372], [300, 250], [420, 250]].forEach((c, i) => {
      const cx = c[0], cy = c[1] + 5 * Math.sin(t * 1.3 + i * 1.7);
      const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 46);
      glow.addColorStop(0, 'rgba(255,214,140,0.30)');
      glow.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - 50, cy - 52, 100, 104);
      ctx.fillStyle = 'rgba(250,242,222,0.85)';
      this._roundRect(ctx, cx - 5, cy - 4, 10, 26, 4);
      ctx.fill();
      const fl = 1 + 0.12 * Math.sin(t * 6 + i);
      ctx.beginPath();
      ctx.moveTo(cx, cy - 24 * fl);
      ctx.quadraticCurveTo(cx + 5, cy - 12, cx, cy - 7);
      ctx.quadraticCurveTo(cx - 5, cy - 12, cx, cy - 24 * fl);
      ctx.fillStyle = 'rgba(255,196,104,0.88)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy - 13, 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,250,232,0.92)';
      ctx.fill();
    });

    // 6) 地面法阵(猫咪脚下) + 地面石缝，托住底部按钮
    ctx.save();
    ctx.strokeStyle = 'rgba(181,139,255,0.13)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(360, 796, 178, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(233,196,106,0.10)';
    ctx.beginPath();
    ctx.arc(360, 796, 150, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6 + t * 0.08;
      ctx.beginPath();
      ctx.arc(360 + Math.cos(a) * 178, 796 + Math.sin(a) * 178, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(233,196,106,0.16)';
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(150,120,210,0.10)';
    ctx.lineWidth = 1.5;
    [900, 980, 1060, 1140, 1220].forEach((y, i) => {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(DESIGN_W, y);
      ctx.stroke();
      for (let x = (i % 2) * 60; x < DESIGN_W; x += 120) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, Math.min(y + 80, DESIGN_H));
        ctx.stroke();
      }
    });
    ctx.restore();

    // 7) 漂浮星尘：让静态地下礼堂"活"起来
    for (let i = 0; i < 16; i++) {
      const px = (i * 137 + t * (14 + (i % 3) * 6)) % DESIGN_W;
      const py = 230 + ((i * 211 + t * (9 + (i % 4) * 5)) % 900);
      ctx.globalAlpha = 0.16 + 0.20 * (0.5 + 0.5 * Math.sin(t * 2 + i));
      ctx.beginPath();
      ctx.arc(px, py, 1 + (i % 3) * 0.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,248,226,0.9)';
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  },

  // 简易按宽度换行(外场景没有通用换行工具，这里自带一份)
  _wrapParkText(ctx, text, maxW, maxLines) {
    const lines = [];
    let cur = '';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const test = cur + ch;
      const w = ctx.measureText ? ctx.measureText(test).width : test.length * 14;
      if (w > maxW && cur) {
        lines.push(cur);
        cur = ch;
        if (lines.length >= maxLines) return lines;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines.slice(0, maxLines);
  },

  // 魔法转生确认卡：夜紫 + 得/失清单 + 开始/再想想
  _drawBasementAsk(ctx, gm) {
    const L = LAYOUT_REBIRTH_ASK;
    const c = L.card;
    const rb = gm && gm.rebirthSys;
    const t = this.parkBasementAsk ? this.parkBasementAsk.t : 0;
    const gain = rb ? rb.getGain('magic') : 0;
    const ready = !!(rb && rb.canRebirth('magic'));
    ctx.fillStyle = 'rgba(5,2,12,0.82)';
    vp.fillFull(ctx);
    this._roundRect(ctx, c.x, c.y, c.w, c.h, 24);
    ctx.fillStyle = MC.panelSolid;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = MC.arcane;
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = MC.goldSoft;
    this._roundRect(ctx, c.x + 7, c.y + 7, c.w - 14, c.h - 14, 19);
    ctx.stroke();
    this._text(ctx, '🔮 魔法转生 · 踏入魔法学院', 360, L.title.y, L.title.fontSize,
      MC.ink, 'center', 'middle');
    this._text(ctx, '🖤', 360,
      L.portrait.y + L.portrait.h / 2 + 2 * Math.sin(t * 2.4), 54, MC.ink, 'center', 'middle');
    if (ready) {
      ctx.globalAlpha = 0.8 + 0.2 * Math.sin(t * 4);
      this._text(ctx, '重开后可得法力 +' + gain, 360, L.gain.y, L.gain.fontSize,
        MC.arcane, 'center', 'middle');
      ctx.globalAlpha = 1;
    } else {
      this._text(ctx, '暂不可魔法转生', 360, L.gain.y, L.gain.fontSize,
        MC.inkSoft, 'center', 'middle');
    }
    this._text(ctx, ready ? '本周目改走魔法阵营，所得按「法力」入池'
      : (rb ? rb.rebirthBlockReason() : ''), 360, L.gainSub.y, L.gainSub.fontSize,
    ready ? MC.inkSoft : '#E8B27A', 'center', 'middle');
    this._text(ctx, '✔ 保留：法力 · 魔法天赋 · 魔晶研习 · 材料 · 外观 · 成就',
      360, L.keep.y, L.keep.fontSize, MC.jade, 'center', 'middle');
    this._text(ctx, '✘ 重置：猫咪 · 猫草 · 矿层 · 田块 · 研发',
      360, L.lose.y, L.lose.fontSize, '#E8A07A', 'center', 'middle');
    // 警告：按宽度折两行
    ctx.font = fontPx(L.warn.fontSize) + 'px ' + FONT_TABLE.body;
    const warn = this._wrapParkText(ctx, MAGIC_CONFIG.WARN_TIP, 460, 2);
    warn.forEach((ln, i) => {
      this._text(ctx, ln, 360, L.warn.y - 8 + i * 18, L.warn.fontSize,
        MC.inkSoft, 'center', 'middle', FONT_TABLE.body);
    });
    // 机制说明条
    const pv = L.previewBtn;
    ctx.fillStyle = 'rgba(181,139,255,0.12)';
    this._roundRect(ctx, pv.x, pv.y, pv.w, pv.h, 16);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = MC.border;
    this._roundRect(ctx, pv.x, pv.y, pv.w, pv.h, 16);
    ctx.stroke();
    this._text(ctx, '魔晶 → 魔法研习：永久改写规则',
      pv.x + pv.w / 2, pv.y + pv.h / 2, pv.fontSize, MC.inkSoft, 'center', 'middle');
    // 再想想
    const cc = L.cancelBtn;
    ctx.fillStyle = MC.btnOff;
    this._roundRect(ctx, cc.x, cc.y, cc.w, cc.h, 16);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(190,160,240,0.45)';
    this._roundRect(ctx, cc.x, cc.y, cc.w, cc.h, 16);
    ctx.stroke();
    this._text(ctx, MAGIC_CONFIG.CONFIRM_CANCEL, cc.x + cc.w / 2, cc.y + cc.h / 2,
      cc.fontSize, MC.btnOffText, 'center', 'middle');
    // 开始魔法转生
    const ok = L.okBtn;
    if (ready) ctx.globalAlpha = 0.85 + 0.15 * Math.sin(t * 4);
    ctx.fillStyle = ready ? MC.btn : MC.btnOff;
    this._roundRect(ctx, ok.x, ok.y, ok.w, ok.h, 16);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 3;
    ctx.strokeStyle = ready ? MC.gold : 'rgba(190,160,240,0.25)';
    this._roundRect(ctx, ok.x, ok.y, ok.w, ok.h, 16);
    ctx.stroke();
    this._text(ctx, MAGIC_CONFIG.CONFIRM_OK, ok.x + ok.w / 2, ok.y + ok.h / 2,
      ok.fontSize, ready ? MC.btnText : MC.btnOffText, 'center', 'middle');
    this._text(ctx, ready ? '确定后立刻闭店，下一季从魔法学院开始' : '先攒够本季产出，再来魔法转生',
      360, L.hint.y, L.hint.fontSize, MC.inkSoft, 'center', 'middle');
  },

  // ============ 乐园加次(看广告免费 / 花铃铛币) ============

  _parkAdSys() {
    const gm = this._gm && this._gm();
    return gm ? gm.adSys : null;
  },

  _parkCoinTip(chk) {
    if (chk && chk.reason === 'limit') return '今天的加次次数用完了';
    const need = chk && chk.need ? chk.need : 0;
    const left = chk && chk.left ? chk.left : 0;
    return '还差 ' + Math.max(0, need - left) + ' 枚铃铛币';
  },

  _parkExtraByAd() {
    if (this._tapBlocked('park:extra:ad')) return;
    const ad = this._parkAdSys();
    if (!ad) { this._showParkHint('广告暂时不可用'); return; }
    if (this._adPlaying) { this._showParkHint('广告还在播，稍等一下'); return; }
    const chk = ad.canShowPlacement('park_extra');
    if (chk && chk.ok === false) { this._showParkHint('今天的加次广告次数用完了'); return; }
    this._adPlaying = true;
    ad.showPlacement('park_extra', (r) => {
      this._adPlaying = false;
      if (!r || !r.ok) { this._showParkHint('广告没看完，这次没有加次'); return; }
      const ps = this._parkSys();
      const left = ps ? ps.grantExtraPlay() : 0;
      this._showParkHint('已加 1 次免费游玩，今日共 ' + left + ' 次加次');
      this._gm().save();
    });
  },

  _parkExtraByCoin() {
    if (this._tapBlocked('park:extra:coin')) return;
    const gm = this._gm();
    const ac = gm ? gm.adCoinSys : null;
    if (!ac) { this._showParkHint('暂时用不了铃铛币，先看广告吧'); return; }
    const chk = ac.canSpendScene('park_extra');
    if (!chk.ok) { this._showParkHint(this._parkCoinTip(chk)); return; }
    const paid = ac.spendScene('park_extra');
    if (!paid.ok) { this._showParkHint(this._parkCoinTip(paid)); return; }
    const ps = this._parkSys();
    const left = ps ? ps.grantExtraPlay() : 0;
    this._showParkHint('已加 1 次免费游玩，今日共 ' + left + ' 次加次');
    gm.save();
  },
};
