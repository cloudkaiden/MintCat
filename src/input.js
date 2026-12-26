// 输入处理：触摸坐标(物理像素)->设计坐标(720x1280)转换 + 矩形命中检测

// 构造坐标转换函数
// scale: 设计坐标系到物理像素的缩放（= windowWidth / DESIGN_W，match width）
// offsetX/offsetY: 设计画布在物理屏幕上的偏移（letterbox 居中）
function makeToDesign(scale, offsetX, offsetY) {
  return function toDesign(clientX, clientY) {
    return {
      x: (clientX - offsetX) / scale,
      y: (clientY - offsetY) / scale,
    };
  };
}

// 点是否在矩形内（rect: {x, y, w, h}，左上角原点）
function hitRect(px, py, rect) {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

module.exports = { makeToDesign, hitRect };
