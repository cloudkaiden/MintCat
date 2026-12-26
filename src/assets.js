// 资源加载：首包 / 本地分包两层 + 分包内按组懒加载。
//   boot/      —— 首包，启动页与主界面必需(主猫/庭院/UI/列表图标)
//   meowstar/  —— 本地分包，喵星球主场景(立绘/动作表/花园/外观/字体)，进主界面后后台加载；
//                 仙魔两界 + 外太空三组素材也已并入该分包，首次进入对应场景时按组本地解码
// 平台差异统一走 platform.js（抖音 tt / 微信 wx），本文件不直接访问 tt。

const { REMOTE_CONFIG, BOOT_MANIFEST, MEOWSTAR_MANIFEST, FAIRY_ASSETS, MAGIC_ASSETS, OUTER_ASSETS, FONT_TABLE } = require('./config');
const platform = require('./platform');
const { RemotePackSystem } = require('./RemotePackSystem');

const BOOT_BASE = 'boot/images/';
const MEOWSTAR_BASE = 'meowstar/images/';

// 嵌入字体清单：包内只允许这两款。
// family 必须与字体内部 name 表一致。
// MintRound Title 是「思源柔黑 Resource Han Rounded CN」的子集版本；MintCute Body 是
// 「猫啃网糖圆体 MaoKen TangYuan」的子集版本：OFL-1.1 规定子集属 Modified Version，
// 两款均已按 OFL 要求改名，版权与许可字段原样保留。
// 系统字体栈写在 FONT_TABLE 里做兜底，加载失败不影响启动；字体随 meowstar 分包，不阻塞首屏。
const FONT_FACES = [
  { family: 'MintRound Title', path: 'meowstar/fonts/MintRoundTitle.ttf' },
  { family: 'MintCute Body', path: 'meowstar/fonts/MintCuteBody.ttf' },
];

// 图片扩展名探测顺序：.png（透明图/图标）优先，其次 .jpg（不透明背景大图）。
// 外部一律用「清单里的名字」引用图片，这里按后缀依次探测，命中即止。
// 注意：管线已不再产出 WebP（模拟器解码不稳定），故不再探测 .webp，避免每张图先发一次无效请求。
const IMAGE_EXTS = ['.png', '.jpg'];

// 全局共享的云端资源管理器（game.js 的下载面板与各场景共用同一份缓存）
const remotePacks = new RemotePackSystem();

// 从本地包内加载单张图片：逐个扩展名尝试；全部失败则 resolve(null)，不阻塞启动
// basePath 指向分层目录（boot/images/ 或 meowstar/images/）
function loadLocalImage(name, basePath) {
  const base = basePath || BOOT_BASE;
  return new Promise((resolve) => {
    let i = 0;
    const tryNext = () => {
      if (i >= IMAGE_EXTS.length) {
        console.warn('[assets] 图片缺失，降级处理:', name);
        return resolve(null);
      }
      const src = base + name + IMAGE_EXTS[i++];
      const img = platform.createImage();
      if (!img) return resolve(null);
      img.onload = () => resolve(img);
      img.onerror = () => tryNext();
      img.src = src;
    };
    tryNext();
  });
}

// 批量加载本地清单，返回 { name: Image|null } 映射
// 单张图片加载失败不阻塞启动：该 name 映射为 null，绘制处自行判空降级
// onProgress(done, total)：可选的加载进度回调，供启动界面绘制进度条
function loadAssets(manifest, onProgress, opts) {
  let done = 0;
  const total = manifest.length;
  const basePath = (opts && opts.basePath) || BOOT_BASE;
  const tasks = manifest.map((name) => loadLocalImage(name, basePath).then((img) => {
    done += 1;
    if (onProgress) onProgress(done, total);
    return { name, img };
  }));
  return Promise.all(tasks).then((results) => {
    const map = {};
    results.forEach((r) => { map[r.name] = r.img; });
    return map;
  });
}

// ---- 首包：启动页 + 主界面，必须在首屏之前完成 ----
function loadBootAssets(onProgress) {
  return loadAssets(BOOT_MANIFEST, onProgress, { basePath: BOOT_BASE });
}

// ---- 本地分包：喵星球主场景，分两步 ----
// 1) loadSubpackage('meowstar') 让引擎把分包准备好；
// 2) 解码 MEOWSTAR_MANIFEST 并加载字体。
// 字体随分包一起到，加载完成后 canvas 自动使用嵌入字体；未完成时用系统字体，不阻塞首屏。
let meowstarPromise = null;
let meowstarReady = null;
// 分包就绪(loadSubpackage 完成)：主场景清单与仙魔/太空分组加载都要先等它
function ensureMeowstarSubpackage() {
  if (!meowstarReady) {
    meowstarReady = platform.has('loadSubpackage')
      ? platform.loadSubpackage('meowstar').then((ok) => {
        if (ok) console.log('[assets] meowstar 子包加载完成');
        else console.warn('[assets] meowstar 子包加载失败，立绘/花园/外观将缺失');
        return ok;
      }).catch(() => false)
      : Promise.resolve(true);
  }
  return meowstarReady;
}

function loadMeowstarAssets(onProgress) {
  if (meowstarPromise) return meowstarPromise;
  meowstarPromise = ensureMeowstarSubpackage()
    .then(() => loadAssets(MEOWSTAR_MANIFEST, onProgress, { basePath: MEOWSTAR_BASE }))
    .then((map) => {
      loadFont();
      return map;
    });
  return meowstarPromise;
}

// ---- 仙魔两界 + 外太空：分包内按组本地懒加载 ----
// 以前这三组由 RemotePackSystem 从 CDN 下载；现已整体并入 meowstar 分包（目录/文件名与 key 一致），
// 首次进入对应场景时只解码该组图片并缓存，重复进入直接复用，全程无需联网。
// 保留 loadCloudGroup 旧调用名，避免外部调用方（game.js/测试）改名。
const GROUP_DEFS = { fairy: FAIRY_ASSETS, magic: MAGIC_ASSETS, outer: OUTER_ASSETS };
const groupLoaded = {};   // group -> { key: Image|null }
const groupPending = {};  // group -> Promise（并发进入同一组只加载一次）

function getLoadedGroup(group) {
  return groupLoaded[group] || null;
}

function loadLocalGroup(group, onProgress) {
  if (groupLoaded[group]) {
    if (onProgress) onProgress(1, 1);
    return Promise.resolve(groupLoaded[group]);
  }
  if (groupPending[group]) return groupPending[group];
  const def = GROUP_DEFS[group];
  if (!def) return Promise.reject(new Error('未知资源分组: ' + group));
  const p = ensureMeowstarSubpackage()
    .then(() => loadAssets(def.MANIFEST, onProgress, { basePath: MEOWSTAR_BASE }))
    .then((map) => {
      groupLoaded[group] = map;
      delete groupPending[group];
      return map;
    }, (err) => {
      delete groupPending[group];
      throw err;
    });
  groupPending[group] = p;
  return p;
}

function loadCloudGroup(group, onProgress) {
  return loadLocalGroup(group, onProgress);
}

function loadFairyAssets(onProgress) {
  return loadCloudGroup(FAIRY_ASSETS.GROUP, onProgress);
}

function loadMagicAssets(onProgress) {
  return loadCloudGroup(MAGIC_ASSETS.GROUP, onProgress);
}

function loadOuterAssets(onProgress) {
  return loadCloudGroup('outer', onProgress);
}

// 抖音小游戏没有 loadFontFace，只有同步的 tt.loadFont(path)：
// 成功返回平台生成的字体 family 值(不可控)，失败返回 null。
// 拿到返回的 family 后，把 FONT_TABLE 里写的旧字体名替换成它，所有绘制就会换上新字体。
function loadFontByLoadFont() {
  let anyOk = false;
  FONT_FACES.forEach((face) => {
    // 字体文件在 meowstar 分包里：先试相对路径，再试带前导 / 的代码包绝对路径
    let fam = platform.loadFont(face.path) || platform.loadFont('/' + face.path);
    if (!fam) {
      console.warn('[assets] 字体加载失败，降级系统字体:', face.family);
      return;
    }
    anyOk = true;
    console.log('[assets] 字体加载成功:', face.family);
    // 把字体表里引用了旧 family 名的档位统一换成平台返回的 family 名
    const oldTag = '"' + face.family + '"';
    const newTag = '"' + fam + '"';
    Object.keys(FONT_TABLE).forEach((slot) => {
      if (FONT_TABLE[slot].indexOf(oldTag) >= 0) {
        FONT_TABLE[slot] = FONT_TABLE[slot].split(oldTag).join(newTag);
      }
    });
  });
  return anyOk;
}

// 加载嵌入字体；不阻塞启动，失败则使用系统字体降级。
// 微信等平台用 loadFontFace(可显式指定 family)；抖音小游戏没有这个接口，改走同步的 loadFont。
let fontPromise = null;
function loadFont() {
  if (fontPromise) return fontPromise;
  // 抖音小游戏：没有 loadFontFace，但有 tt.loadFont
  if (!platform.has('loadFontFace')) {
    if (platform.has('loadFont')) {
      fontPromise = Promise.resolve(loadFontByLoadFont());
      return fontPromise;
    }
    console.warn('[assets] loadFontFace/loadFont 都不可用，使用系统字体降级');
    fontPromise = Promise.resolve(false);
    return fontPromise;
  }
  // 逐款加载：任一款失败只影响对应档位，FONT_TABLE 会自动落到系统字体
  const tasks = FONT_FACES.map((face) => new Promise((resolve) => {
    try {
      platform.loadFontFace({
        family: face.family,
        source: 'url("' + face.path + '")',
        success: () => { console.log('[assets] 字体加载成功:', face.family); resolve(true); },
        fail: (err) => {
          console.warn('[assets] 字体加载失败，降级系统字体:', face.family, err);
          resolve(false);
        },
      });
    } catch (e) {
      console.warn('[assets] loadFontFace 异常，降级:', face.family, e);
      resolve(false);
    }
  }));
  fontPromise = Promise.all(tasks).then((results) => results.every(Boolean));
  return fontPromise;
}

module.exports = {
  loadAssets,
  loadBootAssets,
  loadMeowstarAssets,
  loadFairyAssets,
  loadMagicAssets,
  loadOuterAssets,
  loadLocalGroup,
  getLoadedGroup,
  loadCloudGroup, // 兼容旧名：等同 loadLocalGroup
  loadFont,
  remotePacks,
  FONT_TABLE,
  BOOT_BASE,
  MEOWSTAR_BASE,
};
