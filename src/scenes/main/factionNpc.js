// ============================================================
// 阵营来访 NPC 占位 + 教程 (factionNpc.js)
// ------------------------------------------------------------
// 主场景庭院的来访者：状态机/栖息位由 yardCats.js 复用普通来访猫那一套，
//   这里只负责「长什么样」和「点了弹什么」。
// 占位不新增美术：
//   · 直接复用现有猫咪立绘，离屏 canvas 染一层阵营色调(source-atop，只染不透明像素)
//   · 外圈光晕 + 角标阵营字章(仙/魔/术/邪) 区分四类
//   · 离屏能力缺失(部分环境/测试)时自动退回原图 + 光晕 + 角标，不报错
// 换正式美术：只改 config 里 NPC[].img / tint / halo / badge / badgeColor。
// ============================================================
const {
  DESIGN_W, DESIGN_H, FACTION_NPC_CONFIG: FN,
  FAIRY_COLORS: FC, MAGIC_COLORS: MC, fontPx,
} = require('../../config');
const { createCanvas } = require('../../platform');
const { hitRect } = require('../../input');
const { FONT_TABLE } = require('../../assets');

const vp = require('../../viewport');
// 染色缓存：同一个 key + 颜色只离屏渲染一次，之后每帧直接 drawImage
const TINT_CACHE = Object.create(null);

function sceneSys(scene) {
  if (!scene) return null;
  const gm = typeof scene._gm === 'function' ? scene._gm() : scene.gm;
  return gm ? gm.factionVisitSys : null;
}

function starterNpc(world) {
  const id = FN.STARTER[world];
  if (!id) return null;
  for (let i = 0; i < FN.NPC.length; i++) {
    if (FN.NPC[i].id === id) return FN.NPC[i];
  }
  return null;
}

function tintedImage(img, key, color) {
  const ck = key + '|' + color;
  if (ck in TINT_CACHE) return TINT_CACHE[ck];
  let canvas = null;
  try { canvas = createCanvas(); } catch (e) { canvas = null; }
  if (!canvas && typeof document !== 'undefined' && document.createElement) {
    try { canvas = document.createElement('canvas'); } catch (e) { canvas = null; }
  }
  if (!canvas) { TINT_CACHE[ck] = null; return null; }
  try {
    canvas.width = img.width;
    canvas.height = img.height;
    const g = canvas.getContext('2d');
    if (!g) { TINT_CACHE[ck] = null; return null; }
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = color;
    g.fillRect(0, 0, canvas.width, canvas.height);
    TINT_CACHE[ck] = canvas;
    return canvas;
  } catch (e) {
    TINT_CACHE[ck] = null;
    return null;
  }
}

function roundRect(ctx, x, y, w, h, r) {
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

function text(ctx, str, x, y, size, color, align, base, family) {
  ctx.font = fontPx(size) + 'px ' + (family || FONT_TABLE.title);
  ctx.fillStyle = color;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = base || 'middle';
  ctx.fillText(str, x, y);
}

// 长句折行：超过 maxLines 时最后一行截断补省略号，保证不压到下面的按钮
function wrapLines(ctx, str, maxW, maxLines) {
  const lines = [];
  let line = '';
  for (let i = 0; i < str.length; i++) {
    const test = line + str[i];
    const w = ctx.measureText ? ctx.measureText(test).width : test.length * 19;
    if (w > maxW && line) {
      lines.push(line);
      line = str[i];
      if (maxLines && lines.length >= maxLines) {
        if (i + 1 < str.length) {
          let last = lines[maxLines - 1];
          const ell = ctx.measureText ? (t) => ctx.measureText(t).width : (t) => t.length * 19;
          while (last.length && ell(last + '…') > maxW) last = last.slice(0, -1);
          lines[maxLines - 1] = last + '…';
        }
        return lines;
      }
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// ============================================================
// 庭院来访位：占位 NPC
// 位置/尺寸/淡入淡出由 yardCats 的状态机算好(p)，这里只画人和牌子
// ============================================================
function drawFactionYardNpc(scene, ctx, v, p, images, ox) {
  const npc = v && v.faction;
  if (!npc || !p) return;
  const Y = FN.YARD || {};
  const sys = sceneSys(scene);
  const sz = p.sz;
  const sx = p.x + (ox || 0);
  const footY = p.y;
  const t = (scene.time || 0) + (v.age || 0);

  ctx.save();
  // 光晕：和普通来访猫的深色投影区分，一眼看出是「阵营来客」
  ctx.globalAlpha = p.alpha;
  if (ctx.createRadialGradient) {
    const gy = footY - sz * 0.42;
    const g = ctx.createRadialGradient(sx, gy, sz * 0.12, sx, gy, sz * 0.78);
    g.addColorStop(0, npc.halo);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, gy, sz * 0.78, 0, Math.PI * 2);
    ctx.fill();
  }
  // 脚下投影
  ctx.globalAlpha = p.alpha * 0.22;
  ctx.fillStyle = '#2A3A14';
  ctx.beginPath();
  ctx.ellipse(sx, footY + 2, sz * 0.3, sz * 0.08, 0, 0, Math.PI * 2);
  ctx.fill();

  // 立绘：等比缩放进 sz 方框；染色失败退回原图；素材缺失时退到字章
  ctx.globalAlpha = p.alpha;
  const img = images && images[npc.img];
  const src = img ? ((npc.tint && tintedImage(img, npc.img, npc.tint)) || img) : null;
  if (src) {
    const k = Math.min(sz / src.width, sz / src.height);
    const dw = src.width * k;
    const dh = src.height * k;
    ctx.drawImage(src, sx - dw / 2, footY - dh, dw, dh);
  } else {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = fontPx(sz * 0.4) + 'px ' + FONT_TABLE.title;
    ctx.fillStyle = '#FFF6E0';
    ctx.fillText(npc.badge, sx, footY - sz * 0.45);
  }

  // 右上角阵营字章
  const br = Math.max(9, sz * (Y.BADGE_K || 0.17));
  const bx = sx + sz * 0.36;
  const by = footY - sz * 0.72;
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.fillStyle = npc.badgeColor;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#FFF6E0';
  ctx.stroke();
  text(ctx, npc.badge, bx, by + 1, br * 0.95, '#FFF6E0', 'center', 'middle');

  // 没领样本时，字章上挂一个感叹号，提示这里可以点
  if (sys && !sys.sampleClaimed(npc.world)) {
    const px = bx + br * 0.95;
    const py = by - br * 0.95 + Math.sin(t * 4) * 2;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(8, br * 0.8), 0, Math.PI * 2);
    ctx.fillStyle = '#E9C46A';
    ctx.fill();
    text(ctx, '!', px, py + 1, Math.max(10, br), '#3A2A12', 'center', 'middle');
  }

  // 名牌：跟普通来访猫一样在头顶上方，用深底+阵营描边保证草地背景上可读
  const label = npc.name;
  const fs = 13;
  ctx.font = fontPx(fs) + 'px ' + FONT_TABLE.title;
  const tw = ctx.measureText ? ctx.measureText(label).width : label.length * fs;
  const pw = tw + 20;
  const ph = 22;
  const px = sx - pw / 2;
  const py = footY - sz - (Y.NAME_GAP || 18) - ph;
  ctx.fillStyle = 'rgba(20,16,26,0.82)';
  roundRect(ctx, px, py, pw, ph, 11);
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = npc.badgeColor;
  roundRect(ctx, px, py, pw, ph, 11);
  ctx.stroke();
  text(ctx, label, px + pw / 2, py + ph / 2 + 1, fs, '#FFF6E0', 'center', 'middle');
  ctx.restore();
}

// ============================================================
// 教程面板
// ============================================================
function palette(world) {
  if (world === 'magic') {
    return {
      card: MC.panelSolid, ink: MC.ink, soft: MC.inkSoft, accent: MC.arcane,
      border: MC.border, softBg: 'rgba(181,139,255,0.14)', btn: MC.btn, btnText: MC.btnText,
    };
  }
  return {
    card: FC.paperSolid, ink: FC.ink, soft: FC.inkSoft, accent: FC.jade,
    border: FC.border, softBg: 'rgba(201,162,39,0.12)', btn: FC.cinnabar, btnText: '#FFF7EE',
  };
}

function drawFactionTutorial(scene, ctx) {
  const box = scene.factionTutorial;
  if (!box) return;
  const world = box.world;
  const cfg = FN.TUTORIAL[world];
  const sample = FN.SAMPLE[world];
  const L = FN.LAYOUT;
  const sys = sceneSys(scene);
  if (!cfg || !sample || !L) return;
  const P = palette(world);
  const card = L.card;
  const claimed = !!(sys && sys.sampleClaimed(world));

  ctx.fillStyle = 'rgba(10,8,6,0.64)';
  vp.fillFull(ctx);

  ctx.fillStyle = P.card;
  roundRect(ctx, card.x, card.y, card.w, card.h, 26);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = P.border;
  roundRect(ctx, card.x, card.y, card.w, card.h, 26);
  ctx.stroke();

  text(ctx, cfg.title, 360, L.titleY, 27, P.ink, 'center', 'middle');
  text(ctx, cfg.sub, 360, L.subY, 15, P.soft, 'center', 'middle');

  ctx.beginPath();
  ctx.moveTo(card.x + 40, L.dividerY);
  ctx.lineTo(card.x + card.w - 40, L.dividerY);
  ctx.lineWidth = 1;
  ctx.strokeStyle = P.border;
  ctx.stroke();

  // 三段说明：标题 + 自动折行正文
  let y = L.blockStartY;
  cfg.blocks.forEach((b) => {
    ctx.fillStyle = P.accent;
    roundRect(ctx, card.x + 34, y + 2, 6, 20, 3);
    ctx.fill();
    text(ctx, b.title, L.blockX, y + 12, 19, P.ink, 'left', 'middle');
    const lines = wrapLines(ctx, b.body, L.blockMaxW - 16, L.maxBodyLines);
    ctx.font = fontPx(18) + 'px ' + FONT_TABLE.body;
    ctx.fillStyle = P.soft;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lines.forEach((ln, k) => {
      ctx.fillText(ln, L.blockX, y + L.blockTitleH + 2 + k * L.bodyLineH);
    });
    y += L.blockTitleH + lines.length * L.bodyLineH + L.blockGap;
  });

  // 入门样本框
  const s = L.sample;
  ctx.fillStyle = P.softBg;
  roundRect(ctx, s.x, s.y, s.w, s.h, 16);
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = P.border;
  roundRect(ctx, s.x, s.y, s.w, s.h, 16);
  ctx.stroke();
  text(ctx, cfg.sampleTitle + ' · ' + sample.name + ' ×' + sample.count,
    s.x + 24, s.y + 34, 19, P.accent, 'left', 'middle');
  text(ctx, claimed ? ('已收下 · ' + sample.name + ' ×' + sample.count) : cfg.sampleDesc,
    s.x + 24, s.y + 72, 15, claimed ? P.accent : P.soft, 'left', 'middle');

  // 按钮：未领取=收下样本，已领取=知道了(关闭)
  const btn = L.button;
  ctx.fillStyle = P.btn;
  roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 14);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = P.border;
  roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 14);
  ctx.stroke();
  text(ctx, claimed ? cfg.doneText : cfg.claimText,
    btn.x + btn.w / 2, btn.y + btn.h / 2 + 1, 21, P.btnText, 'center', 'middle');

  // 已收下样本 → 追加「前往」按钮：把玩家直接带到这一阵营真正玩起来的地方
  if (claimed && L.goBtn) {
    const g = L.goBtn;
    ctx.fillStyle = 'rgba(122,79,176,0.16)';
    roundRect(ctx, g.x, g.y, g.w, g.h, 14);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = P.accent;
    roundRect(ctx, g.x, g.y, g.w, g.h, 14);
    ctx.stroke();
    text(ctx, world === 'fairy' ? '☁️ 去喵仙界看看' : '🔮 去魔法学院看看',
      g.x + g.w / 2, g.y + g.h / 2 + 1, 19, P.accent, 'center', 'middle');
  }

  text(ctx, cfg.foot, 360, L.footY, 14, P.soft, 'center', 'middle');

  // 右上角关闭
  const c = L.close;
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  roundRect(ctx, c.x, c.y, c.w, c.h, c.h / 2);
  ctx.fill();
  text(ctx, '×', c.x + c.w / 2, c.y + c.h / 2 + 1, 26, P.soft, 'center', 'middle');
}

// ============================================================
// 交互
// ============================================================
function openFactionTutorial(scene, world) {
  const sys = sceneSys(scene);
  if (!sys || !starterNpc(world)) return false;
  scene.factionTutorial = { world };
  sys.markTutorialSeen(world);
  return true;
}

function handleFactionTutorialTouch(scene, x, y) {
  const box = scene.factionTutorial;
  if (!box) return false;
  const world = box.world;
  const L = FN.LAYOUT;
  const sys = sceneSys(scene);

  if (hitRect(x, y, L.button)) {
    if (!sys) { scene.factionTutorial = null; return true; }
    if (sys.sampleClaimed(world)) { scene.factionTutorial = null; return true; }
    const res = sys.claimSample(world);
    if (!res.ok) {
      const msg = res.reason || '现在还不能领取';
      if (typeof scene._showTip === 'function') scene._showTip(msg);
      else scene.tip = { text: msg, t: 2, max: 2 };
    }
    // 成功不额外飘字：面板里的样本框当场变成"已收下"，比飘字更稳
    return true;
  }

  // 「前往」：把玩家送到这一阵营真正玩起来的地方
  if (L.goBtn && hitRect(x, y, L.goBtn) && sys && sys.sampleClaimed(world)) {
    scene.factionTutorial = null;
    const gm = scene.gm;
    const rb = gm && gm.rebirthSys;
    const cur = rb && typeof rb.currentWorld === 'function' ? rb.currentWorld() : null;
    if (world === 'fairy') {
      // 仙门是否开放由主页入口同一套判定把关，未达标时只提示不硬跳
      if (typeof scene._fairyEntryUnlocked === 'function' && !scene._fairyEntryUnlocked()) {
        if (typeof scene._showTip === 'function') scene._showTip('去庭前瞧瞧仙门，它会告诉你还差什么');
        return true;
      }
      scene.switchScene('Fairy');
    } else if (cur === 'magic' || (gm && gm.godMode)) {
      scene.switchScene('Magic');
    } else {
      // 非魔法周目：学院之门藏在喵星乐园的地下室，带玩家直达
      if (gm) gm.pendingOuterOpen = 'basement';
      scene.switchScene('OuterSpace');
    }
    return true;
  }

  // 点关闭、或点卡片外面，都收起教程；点卡片内部只吞事件
  if (hitRect(x, y, L.close) || !hitRect(x, y, L.card)) {
    scene.factionTutorial = null;
  }
  return true;
}

// ============================================================
// 反派契约面板：先看效果，再决定收不收
// ============================================================
const ORE_NAME = {
  ore_cloud: '云母灵砂', ore_star: '星陨灵铁', ore_void: '太虚灵髓',
  ore_dust: '影魔砂', ore_iron: '血魔铁', ore_marrow: '混沌魔髓',
};
const PLANT_NAME = { ling_dew: '云露灵草', herb_shade: '影苔' };

function grantText(npc) {
  const g = (npc && npc.visit) || {};
  const parts = [];
  const cur = npc.world === 'fairy' ? '灵石' : '魔晶';
  if (g.stones) parts.push(cur + ' ×' + g.stones);
  Object.keys(g.plants || {}).forEach((k) => {
    parts.push((PLANT_NAME[k] || '灵植') + ' ×' + g.plants[k]);
  });
  Object.keys(g.ores || {}).forEach((k) => {
    parts.push((ORE_NAME[k] || '灵材') + ' ×' + g.ores[k]);
  });
  return parts.join(' · ');
}

function drawFactionContract(scene, ctx) {
  const box = scene.factionContract;
  if (!box || !box.npc) return;
  const npc = box.npc;
  const ef = npc.effect || {};
  const world = npc.world;
  const L = FN.LAYOUT;
  const P = palette(world);

  ctx.fillStyle = 'rgba(10,8,6,0.66)';
  vp.fillFull(ctx);

  const card = L.card;
  ctx.fillStyle = P.card;
  roundRect(ctx, card.x, card.y, card.w, card.h, 26);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = npc.badgeColor || P.border;
  roundRect(ctx, card.x, card.y, card.w, card.h, 26);
  ctx.stroke();

  text(ctx, npc.name + ' · 契约', 360, 206, 27, P.ink, 'center', 'middle');
  text(ctx, world === 'fairy' ? '仙界魔修 · 庭院来客' : '黑魔法界 · 庭院来客',
    360, 240, 15, P.soft, 'center', 'middle');
  ctx.beginPath();
  ctx.moveTo(card.x + 40, 268);
  ctx.lineTo(card.x + card.w - 40, 268);
  ctx.lineWidth = 1;
  ctx.strokeStyle = P.border;
  ctx.stroke();

  const rows = [
    { k: '给你', v: grantText(npc) },
    { k: '提高', v: (world === 'fairy' ? '灵石' : '魔晶') + '产出 +' + ef.boost + '%' },
    { k: '停掉', v: (ef.stopName || '次级资源') + '：期间不生长、不能收获' },
    { k: '持续', v: ef.durMin + ' 分钟（到期自动恢复）' },
  ];
  let y = 300;
  rows.forEach((r) => {
    ctx.fillStyle = P.softBg;
    roundRect(ctx, card.x + 36, y, card.w - 72, 86, 14);
    ctx.fill();
    text(ctx, r.k, card.x + 60, y + 24, 15, P.accent, 'left', 'middle');
    const lines = wrapLines(ctx, r.v, card.w - 140, 2);
    ctx.font = fontPx(19) + 'px ' + FONT_TABLE.body;
    ctx.fillStyle = P.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lines.forEach((ln, i) => { ctx.fillText(ln, card.x + 60, y + 44 + i * 24); });
    y += 96;
  });

  // 风险提示：把「停产」讲清楚，避免玩家以为游戏坏了
  ctx.fillStyle = 'rgba(176,62,52,0.12)';
  roundRect(ctx, card.x + 36, 690, card.w - 72, 54, 12);
  ctx.fill();
  const warn = '契约期间' + (ef.stopName || '次级资源') + '产出归零；到期自动恢复，不会永久损失。';
  text(ctx, warn, 360, 717, 15, npc.badgeColor || P.accent, 'center', 'middle');

  // 两个按钮：收下 / 拒绝
  const b1 = { x: 96, y: 790, w: 236, h: 78 };
  const b2 = { x: 388, y: 790, w: 236, h: 78 };
  ctx.fillStyle = npc.badgeColor || P.btn;
  roundRect(ctx, b1.x, b1.y, b1.w, b1.h, 14);
  ctx.fill();
  text(ctx, '收下', b1.x + b1.w / 2, b1.y + b1.h / 2 + 1, 22, '#FFF6E8', 'center', 'middle');

  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  roundRect(ctx, b2.x, b2.y, b2.w, b2.h, 14);
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = P.border;
  roundRect(ctx, b2.x, b2.y, b2.w, b2.h, 14);
  ctx.stroke();
  text(ctx, '拒绝', b2.x + b2.w / 2, b2.y + b2.h / 2 + 1, 22, P.soft, 'center', 'middle');

  text(ctx, '拒绝则他直接离开，不给材料，也不落效果', 360, 900, 14, P.soft, 'center', 'middle');
}

function openFactionContract(scene, visitor) {
  if (!visitor || !visitor.faction || visitor.faction.kind !== 'villain') return false;
  scene.factionContract = { world: visitor.faction.world, npc: visitor.faction, visitor };
  return true;
}

function tip(scene, msg) {
  if (typeof scene._showTip === 'function') scene._showTip(msg);
  else scene.tip = { text: msg, t: 2, max: 2 };
}

function closeContract(scene, accepted) {
  const box = scene.factionContract;
  if (!box) return;
  const v = box.visitor;
  scene.factionContract = null;
  if (v) { v.t = 0; v.phase = 'out'; }
  return accepted;
}

function handleFactionContractTouch(scene, x, y) {
  const box = scene.factionContract;
  if (!box || !box.npc) return false;
  const npc = box.npc;
  const L = FN.LAYOUT;
  const cs = scene._gm && scene._gm() ? scene._gm().factionContractSys : null;
  const b1 = { x: 96, y: 790, w: 236, h: 78 };
  const b2 = { x: 388, y: 790, w: 236, h: 78 };

  if (hitRect(x, y, b1)) {
    const res = cs ? cs.accept(npc) : { ok: false, reason: '契约系统未就绪' };
    if (res.ok) {
      tip(scene, '契约生效：' + (npc.world === 'fairy' ? '灵石' : '魔晶') + ' +' + npc.effect.boost
        + '% · ' + npc.effect.stopName + '停产 ' + npc.effect.durMin + ' 分钟');
    } else {
      tip(scene, res.reason || '已有更强的契约在生效');
    }
    closeContract(scene, true);
    return true;
  }
  if (hitRect(x, y, b2) || !hitRect(x, y, L.card)) {
    if (cs && typeof cs.decline === 'function') cs.decline(npc);
    closeContract(scene, false);
    return true;
  }
  return true;
}

module.exports = {
  drawFactionYardNpc,
  drawFactionTutorial,
  openFactionTutorial,
  handleFactionTutorialTouch,
  drawFactionContract,
  openFactionContract,
  handleFactionContractTouch,
};
