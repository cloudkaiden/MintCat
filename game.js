// 小游戏入口：薄荷猫（MintCat）—— Unity 工程原生 JS 重写
// 支持平台：抖音小游戏(tt) / 微信小游戏(wx)，差异集中在 src/platform.js
// 职责：屏幕适配(720x1280 设计分辨率, match width)、资源预加载、主循环、触摸分发、场景切换、存档时机
console.log('薄荷猫 MintCat 启动');

const { DESIGN_W, DESIGN_H } = require('./src/config');
const platform = require('./src/platform');
const { GameManager } = require('./src/GameManager');
const { MineralSystem } = require('./src/MineralSystem');
const { SaveSystem } = require('./src/SaveSystem');
const { loadBootAssets, loadMeowstarAssets, loadCloudGroup, getLoadedGroup } = require('./src/assets');
const { DownloadPanel } = require('./src/DownloadPanel');
const { makeToDesign } = require('./src/input');
const { setViewport } = require('./src/viewport');
const { MainScene } = require('./src/scenes/MainScene');
const { OuterSpaceScene } = require('./src/scenes/OuterSpaceScene');
const { FairyScene } = require('./src/scenes/FairyScene');
const { MagicScene } = require('./src/scenes/MagicScene');
const { StartScene } = require('./src/scenes/StartScene');

// 帧循环(两端均由 platform 兜底)
const raf = platform.raf;

// ---------- 屏幕适配 ----------
const sys = platform.getSystemInfoSync();
const dpr = sys.pixelRatio || 1;
const winW = sys.windowWidth;
const winH = sys.windowHeight;

// 设计坐标系 -> CSS 像素：宽度铺满（match width，对齐 Unity CanvasScaler match=0）
// 抖音小游戏 canvas 恒为整屏。长屏(20:9/21:9)按宽铺满后设计高不足，
// 视口以 720×1280 为中心向上下延伸；短屏(平板)则上下各裁等量。
// 背景按可视矩形铺满(见 viewport.js)，UI/弹窗仍固定画在 0..1280 内不受影响。
const scale = winW / DESIGN_W;
const offsetY = (winH - DESIGN_H * scale) / 2;
const offsetX = 0;
// 可视设计区 {x,y,w,h}(左上原点)：长屏向上下延伸，短屏上下各裁等量
setViewport(winW, winH, scale, offsetY);

// 主 canvas（物理像素尺寸）
const canvas = platform.createCanvas();
canvas.width = Math.round(winW * dpr);
canvas.height = Math.round(winH * dpr);
const ctx = canvas.getContext('2d');

// 每帧应用适配变换：设计坐标 -> 物理像素
// setTransform(a,0,0,d,e,f): x_phys = a*x + e, y_phys = d*y + f
function applyTransform() {
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, offsetX * dpr, offsetY * dpr);
}

// 触摸坐标(CSS 像素) -> 设计坐标
const toDesign = makeToDesign(scale, offsetX, offsetY);

// ---------- 游戏核心 ----------
const gm = new GameManager(); // 单例：构造时加载存档
const mineralSys = new MineralSystem(gm); // 矿产系统(跨场景存活)，存档在 SaveSystem.load(gm) 中一并恢复

// 启动诊断：暴露实际生效的存储后端。memory = 平台存储不可用，重开必丢档。
console.log(`[启动诊断] 存储后端=${platform.storage.backend || '未初始化'} 环境=${platform.getEnvVersion() || '未知'} 平台=${platform.name}`);

// 启动自检：道具/外观内容有没有断点(配方没登记成品、套装缺成员、外观没产出方等)。
// 只打控制台告警，不拦启动；校验规则见 src/contentIntegrity.js。
const { checkContentIntegrity } = require('./src/contentIntegrity');
const integrityErrors = checkContentIntegrity();
if (integrityErrors.length) {
  console.warn('[内容自检] 发现 ' + integrityErrors.length + ' 处断点：\n' + integrityErrors.join('\n'));
}

// 场景实例（GameManager 跨场景存活，对齐 DontDestroyOnLoad）
const scenes = {
  MainScene: null,
  OuterSpace: null,
  Fairy: null, // 喵仙界：独立场景，资源已并入 meowstar 分包，首次进入时按组加载
  Magic: null, // 魔法院：第二个转生世界，资源已并入 meowstar 分包，首次进入时按组加载
};
let currentScene = null;
let images = null;
let started = false; // 启动界面点「进入游戏」后才开始跑游戏逻辑
const downloadPanel = new DownloadPanel();

// 需要按组加载资源的场景 -> 资源分组（三组素材已随 meowstar 分包本地下发，不再联网下载）
const CLOUD_GROUP = { Fairy: 'fairy', Magic: 'magic', OuterSpace: 'outer' };
let cloudToken = 0;

// 分组资源加载编排：面板先出现(不黑屏)，加载完成后合并图片再切场景；失败停留在面板可重试/返回。
// 函数名沿用 openCloudDownload，下载面板保留作为分组加载的进度/失败过渡 UI。
function openCloudDownload(targetName, group) {
  const token = ++cloudToken;
  downloadPanel.open(group, {
    onRetry: () => openCloudDownload(targetName, group),
    onCancel: () => { cloudToken += 1; downloadPanel.close(); },
  });
  loadCloudGroup(group, (done, total) => {
    if (token === cloudToken) downloadPanel.setProgress(done, total);
  }).then((map) => {
    if (token !== cloudToken) return;
    if (images && map) Object.assign(images, map);
    downloadPanel.setReady();
    setTimeout(() => {
      if (token !== cloudToken) return;
      downloadPanel.close();
      doSwitchScene(targetName);
    }, 260);
  }).catch((err) => {
    if (token !== cloudToken) return;
    console.warn('[boot] 分组资源加载失败:', group, err);
    downloadPanel.setError(err && err.message ? err.message : '资源加载失败');
  });
}

function switchScene(name) {
  const group = CLOUD_GROUP[name];
  if (group) {
    const map = getLoadedGroup(group);
    if (!map) return openCloudDownload(name, group);
    if (images) Object.assign(images, map);
  }
  doSwitchScene(name);
}

function doSwitchScene(name) {
  if (currentScene) currentScene.exit();
  if (!scenes[name]) {
    if (name === 'OuterSpace') scenes[name] = new OuterSpaceScene(switchScene);
    else if (name === 'Fairy') scenes[name] = new FairyScene(switchScene);
    else if (name === 'Magic') scenes[name] = new MagicScene(switchScene);
    else scenes[name] = new MainScene(switchScene);
  }
  currentScene = scenes[name];
  currentScene.enter();
  // 插屏广告(低频)：场景切换时尝试一次；默认关闭时 showInterstitial 直接返回 false
  if (gm.adSys) gm.adSys.showInterstitial('scene_switch');
}

// ---------- 启动界面（防沉迷起始页）----------
// 先展示加载进度与适龄/健康忠告；资源就绪后出现「进入游戏」，点击才真正开始游戏。
const startScene = new StartScene(() => {
  if (started) return;
  started = true;
  switchScene('MainScene');
  gm.emitInitial(); // 触发初始事件通知 UI（对齐 GameManager.Start）
  lastTime = Date.now();
});
currentScene = startScene;

// ---------- 触摸 ----------
// 坐标换算后在当前场景分发：start/move/end 三段
// (外观面板的滚动列表需要 move/end：按下记起点，拖动滚动，抬手判定是否点击)
function touchPoint(res, useChanged) {
  const list = useChanged ? res.changedTouches : res.touches;
  const t = (list && list[0]) || (res.touches && res.touches[0]) || (res.changedTouches && res.changedTouches[0]);
  if (!t) return null;
  return toDesign(t.clientX, t.clientY);
}

// 平台层重复 touchstart 去重：同一点位 120ms 内重复派发只处理一次。
// 仅处理明显重复的原生事件(模拟器注入/真机抖动)，写状态动作仍由各自 400ms 短锁兜底。
let _dupTouch = { x: -1e9, y: -1e9, t: 0 };
platform.onTouchStart((res) => {
  if (!currentScene) return;
  const p = touchPoint(res, false);
  if (!p) return;
  // 云端下载面板优先吃掉触摸：下载中只能取消，失败时可重试/返回
  if (downloadPanel.active) {
    downloadPanel.handleTouch(p.x, p.y);
    return;
  }
  const now = Date.now();
  if (now - _dupTouch.t < 120 && Math.abs(p.x - _dupTouch.x) <= 3 && Math.abs(p.y - _dupTouch.y) <= 3) return;
  _dupTouch = { x: p.x, y: p.y, t: now };
  currentScene.handleTouch(p.x, p.y);
});

if (platform.has('onTouchMove')) {
  platform.onTouchMove((res) => {
    if (!currentScene || downloadPanel.active || !currentScene.handleTouchMove) return;
    const p = touchPoint(res, false);
    if (!p) return;
    currentScene.handleTouchMove(p.x, p.y);
  });
}

if (platform.has('onTouchEnd')) {
  platform.onTouchEnd((res) => {
    if (!currentScene || downloadPanel.active || !currentScene.handleTouchEnd) return;
    const p = touchPoint(res, true);
    if (!p) return;
    currentScene.handleTouchEnd(p.x, p.y);
  });
}

// ---------- 主循环 ----------
let lastTime = 0;
let _autosaveAcc = 0; // 60s 定时落盘累加器：防宿主进程被强杀时 onHide 未触发丢进度
function loop(now) {
  raf(loop);
  if (!currentScene) return;
  const t = now || Date.now();
  let dt = (t - lastTime) / 1000;
  lastTime = t;
  if (dt > 0.1) dt = 0.1; // 防止切后台回来超大步进
  if (dt < 0) dt = 0;

  // 逻辑更新（启动界面期间不推进游戏内产出，避免未进入就先结算）
  if (started) {
    gm.update(dt);
    mineralSys.update(dt); // 矿工挂机：仅当挖矿面板打开时逐次模拟(关闭时改为再次进入时一次性结算)
    _autosaveAcc += dt;
    if (_autosaveAcc >= 60) { _autosaveAcc = 0; gm.save(); }
  }
  currentScene.update(dt);
  downloadPanel.update(dt);

  // 渲染：先填黑整屏（处理 letterbox 黑边），再应用适配变换画场景
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  applyTransform();
  currentScene.draw(ctx, images);
  downloadPanel.draw(ctx);
}

// ---------- 存档时机（对齐 OnApplicationPause/Quit）----------
platform.onHide(() => {
  // 切后台视作离开挖矿面板：先记下挂机结算锚点，再存档(锚点才会写进存档)
  if (mineralSys && mineralSys.setMineOpen) mineralSys.setMineOpen(false);
  gm.save();
  // 埋点：切后台时尽力上报一次(未接通道时自动 no-op)
  if (gm.analytics) gm.analytics.flush();
});
platform.onShow(() => { lastTime = Date.now(); });

// ---------- 启动：只等首包，本地分包后台加载 ----------
// 首包 = 代码 + 主猫 + 庭院背景 + 全部 UI + 10 张列表图标(约 3.6MB)；
// 启动页/主界面只依赖首包，因此首屏不再等待 6MB 立绘与字体。
// 玩家进入主界面后，meowstar 本地分包在后台加载并合并；即便还没加载完，
// 列表图标与主界面 UI 也已就绪，不会出现「一排空按钮慢慢冒出来」。
lastTime = Date.now();
raf(loop);

loadBootAssets((done, total) => {
  startScene.setProgress(0.1 + 0.85 * (done / Math.max(1, total)));
}).then((bootImages) => {
  images = bootImages;
  startScene.setReady();
  console.log('薄荷猫首包加载完成，等待玩家点击进入');

  // 本地分包：不阻塞首屏；加载完成后把立绘/花园/外观并入同一份 images 映射
  return loadMeowstarAssets().then((extra) => {
    Object.assign(images, extra);
    console.log('薄荷猫本地分包资源合并完成');
  }).catch((err) => {
    console.warn('薄荷猫本地分包加载失败(主界面仍可用):', err);
  });
}).catch((err) => {
  console.error('薄荷猫首包加载失败，无法启动:', err);
  startScene.setProgress(0);
});
