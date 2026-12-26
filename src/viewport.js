// viewport.js —— 运行时可视设计区（屏幕适配唯一真源）
// ------------------------------------------------------------
// 设计基准固定 720×1280(竖屏，config 里全部布局坐标以此为原点，左上角)。
// 抖音小游戏 canvas 恒为整屏：长屏(20:9/21:9)按宽铺满后可视高度超出 1280，
// 短屏/平板则不足；本模块记录"当前真正能看见的设计矩形"(左上原点)，
// 由 game.js 在启动时按 windowWidth/windowHeight 写入。
//
// 取不到真实视口时(纯 Node 回归测试)退回精确的 720×1280，
// 于是所有绘制点的计算结果与硬编码时代逐位相同，测试基线不受影响。
const DESIGN_W = 720;
const DESIGN_H = 1280;

let rect = { x: 0, y: 0, w: DESIGN_W, h: DESIGN_H };

function setViewport(winW, winH, scale, offsetY) {
  if (!(winW > 0) || !(winH > 0) || !(scale > 0)) return rect;
  rect = {
    x: 0,
    y: -(offsetY === undefined ? 0 : offsetY) / scale,
    w: winW / scale,
    h: winH / scale,
  };
  return rect;
}

function getViewport() { return rect; }

// 横向铺满可视宽(窄屏不露底色)；纵向保持传入高度
function fullW(x, w) {
  return rect.w >= DESIGN_W ? { x: rect.x, w: rect.w } : { x: x, w: w };
}

// 填充整个可视区(承接调用方已设好的 fillStyle)：背景/压暗遮罩统一走这里
function fillFull(ctx) {
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
}

// 等比裁切铺满(cover)：源图铺到可视矩形，居中不拉伸不变形
function drawCover(ctx, img, fallbackColor) {
  ctx.fillStyle = fallbackColor;
  fillFull(ctx);
  if (!img || !img.width || !img.height) return;
  const vw = rect.w, vh = rect.h;
  const s = Math.max(vw / img.width, vh / img.height);
  const dw = img.width * s, dh = img.height * s;
  ctx.drawImage(img, rect.x + (vw - dw) / 2, rect.y + (vh - dh) / 2, dw, dh);
}

// 按可视高铺满、横向可拖动的大世界背景：返回 { s, dw, dh, panMax }
//   图按高度缩放 → 高屏看得更多(上下都延伸)，宽度不足时按宽兜底
function drawWorldCover(ctx, img, fallbackColor) {
  ctx.fillStyle = fallbackColor;
  fillFull(ctx);
  if (!img || !img.width || !img.height) return { s: 1, dw: rect.w, dh: rect.h, panMax: 0 };
  let s = rect.h / img.height;
  if (img.width * s < rect.w) s = rect.w / img.width;   // 超宽屏兜底：至少铺满可见宽
  const dw = img.width * s, dh = img.height * s;
  return { s: s, dw: dw, dh: dh, panMax: Math.max(0, dw - rect.w) };
}

// 横版大世界铺满高度不变形 + 上下留缝时用图自身边缘条带延伸：
//   基准屏(9:16)无留缝 → 与旧逻辑逐位一致；
//   长屏(20:9/21:9)上/下留缝 → 顶部拿图顶端一条(多为天空/树冠)、底部拿图底端一条(多为地面)拉高补上，无缝观感。
// 参数：img 源图；dx/dy/dw/dh 图在设计坐标里的落位(通常 dy=0, dh=1280)。
function drawWorldWithBands(ctx, img, dx, dy, dw, dh) {
  ctx.drawImage(img, dx, dy, dw, dh);
  if (!img || !img.width || !img.height) return;
  const topGap = dy - rect.y;                 // 顶部留缝高(设计px)
  if (topGap > 1) {
    const sh = Math.min(64, img.height * 0.08);
    ctx.drawImage(img, 0, 0, img.width, sh, dx, dy - topGap, dw, topGap);
  }
  const bottom = rect.y + rect.h;
  const botGap = bottom - (dy + dh);           // 底部留缝高
  if (botGap > 1) {
    const sh = Math.min(64, img.height * 0.08);
    ctx.drawImage(img, 0, img.height - sh, img.width, sh, dx, dy + dh, dw, botGap);
  }
}

module.exports = { DESIGN_W, DESIGN_H, setViewport, getViewport, fullW, fillFull, drawCover, drawWorldCover, drawWorldWithBands };
