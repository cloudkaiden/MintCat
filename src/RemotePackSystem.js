// ============================================================
// RemotePackSystem —— 云端资源分组下载 / 缓存 / 版本差分 / 重试
// ------------------------------------------------------------
// 只负责「把一组的图片文件弄到本地缓存并解码成 Image 映射」，不关心 UI。
//   · 清单：远端 manifest.json（也缓存到本地，断网时用上次清单 + 已缓存文件）
//   · 差分：清单里每个文件带 hash；与本地 index.json 里上次下载的 hash 比对，
//           只下载新增/变化的文件，版本升级不整包重下。
//   · 缓存：USER_DATA_PATH/mintcat_res/<group>/<key><ext>，命中直接解码。
//   · 重试：单文件失败重试 REMOTE_CONFIG.RETRY 次；整组仍失败则 reject，
//           由调用方显示下载面板（重试 / 返回主界面），不阻塞主世界。
// 依赖可注入（见 constructor），便于 Node 测试无 tt 环境跑完整流程。
// ============================================================
const { REMOTE_CONFIG, FAIRY_ASSETS, MAGIC_ASSETS, OUTER_ASSETS } = require('./config');
const platform = require('./platform');

const IMAGE_EXTS = ['.png', '.jpg'];

// 各分组的静态后备清单：远端 manifest 拉不到时仍知道该下哪些 key
const GROUP_ASSETS = {
  fairy: FAIRY_ASSETS,
  magic: MAGIC_ASSETS,
  outer: OUTER_ASSETS,
};

function defaultDeps() {
  return {
    request: platform.request,
    downloadFile: platform.downloadFile,
    getFileSystemManager: platform.getFileSystemManager,
    getEnv: platform.getEnv,
    createImage: platform.createImage,
    platform,
    setTimeout: (typeof setTimeout === 'function' ? setTimeout : null),
    clearTimeout: (typeof clearTimeout === 'function' ? clearTimeout : null),
    now: Date.now,
  };
}

function silent(fn, fallback) {
  try { return fn(); } catch (e) { return fallback; }
}

class RemotePackSystem {
  constructor(deps) {
    this.deps = Object.assign(defaultDeps(), deps || {});
    this._manifest = null;        // { version, groups, source }
    this._manifestPromise = null;
    this._indexes = {};           // group -> { version, files:{key:hash}, exts:{key:ext} }
    this._images = {};            // group -> { key: Image|null }
    this._pending = {};           // group -> Promise
    this._stats = {};             // group -> { downloads, hits, version, source }
  }

  // ---------- 对外 ----------

  isReady(group) { return !!this._images[group]; }

  getImages(group) { return this._images[group] || null; }

  getStats(group) {
    return this._stats[group] || { downloads: 0, hits: 0, version: null, source: null };
  }

  // 确保某组资源可用；返回 Promise<{key: Image|null}>
  // onProgress(done, total)：已处理文件数 / 总文件数（含缓存命中）
  ensureGroup(group, onProgress) {
    if (!REMOTE_CONFIG.ENABLED) {
      return Promise.reject(this._err(group, 'disabled', '云端资源已关闭'));
    }
    if (this._images[group]) {
      if (onProgress) onProgress(1, 1);
      return Promise.resolve(this._images[group]);
    }
    if (this._pending[group]) return this._pending[group];

    const track = (promise) => {
      this._pending[group] = promise;
      const clear = () => { if (this._pending[group] === promise) delete this._pending[group]; };
      promise.then(clear, clear);
      return promise;
    };

    return track(this._downloadGroup(group, onProgress));
  }

  // ---------- 主流程 ----------

  _downloadGroup(group, onProgress) {
    const def = GROUP_ASSETS[group];
    if (!def) return Promise.reject(this._err(group, 'no_group', '未知资源分组: ' + group));

    const staticKeys = def.MANIFEST || [];
    const prefix = (REMOTE_CONFIG.GROUPS[group] && REMOTE_CONFIG.GROUPS[group].prefix) || def.REMOTE_PREFIX || '/images/';
    const env = this._env();
    const stats = { downloads: 0, hits: 0, version: null, source: null };
    this._stats[group] = stats;

    return this._loadManifest()
      .then((mf) => {
        stats.version = mf.version;
        stats.source = mf.source;
        const remoteGroup = (mf.groups && mf.groups[group]) || null;
        const remoteFiles = (remoteGroup && remoteGroup.files) || {};
        const remotePrefix = (remoteGroup && remoteGroup.prefix) || prefix;

        // 静态 key 为准，远端只补元数据；远端多出来的 key 也纳入(方便后加资源)
        const keys = staticKeys.slice();
        Object.keys(remoteFiles).forEach((k) => { if (keys.indexOf(k) < 0) keys.push(k); });

        const index = this._readIndex(group, env);
        const total = keys.length;
        let done = 0;
        const tick = () => { if (onProgress) onProgress(done, total); };

        // 找出需要下载的文件
        const jobs = [];
        keys.forEach((key) => {
          const meta = remoteFiles[key] || {};
          const hash = meta.hash || '';
          const ext = meta.ext || '';
          const local = this._findLocal(env, group, key, ext);
          const prevHash = index.files[key] || '';
          const cached = !!local && (!hash || prevHash === hash);
          if (cached) {
            index.exts[key] = local.ext;
            done += 1;
            stats.hits += 1;
          } else {
            jobs.push({ key, hash, ext });
          }
        });
        tick();

        return this._runJobs(jobs, REMOTE_CONFIG.CONCURRENCY || 4, (job) => this._fetchOne(env, group, remotePrefix, job, index)
          .then(() => {
            done += 1;
            stats.downloads += 1;
            tick();
          }))
          .then(() => {
            this._writeIndex(env, group, mf.version, index);
            return this._decodeAll(env, group, keys, index);
          })
          .then((map) => {
            this._images[group] = map;
            if (onProgress) onProgress(total, total);
            return map;
          });
      });
  }

  // 下载单个文件（带重试 + 扩展名探测），成功后写 index
  _fetchOne(env, group, prefix, job, index) {
    const exts = job.ext ? [job.ext] : IMAGE_EXTS;
    let attempt = 0;
    const maxAttempt = (REMOTE_CONFIG.RETRY || 0) + 1;

    const tryExt = (ei) => {
      if (ei >= exts.length) return Promise.reject(new Error('no ext'));
      const ext = exts[ei];
      const url = REMOTE_CONFIG.BASE_URL + prefix + job.key + ext;
      return this._download(url, env, group, job.key, ext)
        .then((local) => {
          if (!local) throw new Error('download failed');
          index.files[job.key] = job.hash || '';
          index.exts[job.key] = ext;
          return local;
        })
        .catch((e) => {
          if (ei + 1 < exts.length) return tryExt(ei + 1);
          throw e;
        });
    };

    const run = () => tryExt(0).catch((e) => {
      if (attempt >= maxAttempt - 1) throw e;
      attempt += 1;
      return this._delay(REMOTE_CONFIG.RETRY_DELAY || 0).then(run);
    });
    return run();
  }

  // 单次下载并落盘；成功 resolve 本地路径，失败 resolve null
  _download(url, env, group, key, ext) {
    return new Promise((resolve) => {
      if (!this.deps.downloadFile) return resolve(null);
      const timeout = REMOTE_CONFIG.TIMEOUT || 15000;
      let settled = false;
      let timer = null;
      const done = (v) => {
        if (settled) return;
        settled = true;
        if (timer && this.deps.clearTimeout) this.deps.clearTimeout(timer);
        resolve(v);
      };

      if (this.deps.setTimeout) timer = this.deps.setTimeout(() => done(null), timeout);

      try {
        this.deps.downloadFile({
          url,
          success: (res) => {
            if (!res || res.statusCode !== 200 || !res.tempFilePath) return done(null);
            if (!env) return done(res.tempFilePath);
            const local = this._groupDir(env, group) + '/' + key + ext;
            try {
              const slash = local.lastIndexOf('/');
              if (slash > 0) silent(() => env.fsm.mkdirSync(local.slice(0, slash), true));
              env.fsm.copyFileSync(res.tempFilePath, local);
              done(local);
            } catch (e) {
              console.warn('[remote] 缓存写入失败，改用临时文件:', key, e);
              done(res.tempFilePath);
            }
          },
          fail: (err) => {
            console.warn('[remote] 下载失败:', url, err && err.errMsg ? err.errMsg : err);
            done(null);
          },
        });
      } catch (e) {
        done(null);
      }
    });
  }

  // ---------- 清单 ----------

  _loadManifest() {
    if (this._manifest) return Promise.resolve(this._manifest);
    if (this._manifestPromise) return this._manifestPromise;

    const env = this._env();
    const url = REMOTE_CONFIG.MANIFEST_URL;
    const p = new Promise((resolve) => {
      const finish = (mf) => {
        this._manifest = mf;
        resolve(mf);
      };
      const fallback = () => {
        const cached = this._readCachedManifest(env);
        if (cached) {
          console.warn('[remote] 清单拉取失败，使用上次缓存清单');
          return finish(Object.assign({ source: 'cache' }, cached));
        }
        console.warn('[remote] 清单拉取失败，使用内置文件清单(无 hash，全部重下)');
        return finish({ version: 'static', source: 'static', groups: this._staticGroups() });
      };
      if (!this.deps.request) return fallback();
      try {
        this.deps.request({
          url,
          method: 'GET',
          dataType: 'json',
          timeout: REMOTE_CONFIG.TIMEOUT || 15000,
          success: (res) => {
            if (!res || res.statusCode !== 200 || !res.data) return fallback();
            let data = res.data;
            if (typeof data === 'string') {
              try { data = JSON.parse(data); } catch (e) { return fallback(); }
            }
            if (!data || !data.groups) return fallback();
            if (data.version === undefined) data.version = '1';
            this._writeCachedManifest(env, data);
            console.log('[remote] 清单就绪 version=' + data.version);
            finish(Object.assign({ source: 'remote' }, data));
          },
          fail: fallback,
        });
      } catch (e) {
        fallback();
      }
    });
    this._manifestPromise = p;
    return p;
  }

  _staticGroups() {
    const groups = {};
    Object.keys(GROUP_ASSETS).forEach((g) => {
      const files = {};
      (GROUP_ASSETS[g].MANIFEST || []).forEach((k) => { files[k] = {}; });
      groups[g] = { prefix: GROUP_ASSETS[g].REMOTE_PREFIX, files };
    });
    return groups;
  }

  // ---------- 缓存 / 文件系统 ----------

  _env() {
    const env = this.deps.getEnv ? this.deps.getEnv() : null;
    const fsm = this.deps.getFileSystemManager ? this.deps.getFileSystemManager() : null;
    if (!env || !env.USER_DATA_PATH || !fsm) return null;
    return { fsm, root: env.USER_DATA_PATH + '/' + REMOTE_CONFIG.CACHE_DIR };
  }

  _groupDir(env, group) { return env.root + '/' + group; }

  _filePath(env, group, key, ext) { return this._groupDir(env, group) + '/' + key + ext; }

  _exists(env, path) {
    if (!env) return false;
    try { env.fsm.accessSync(path); return true; } catch (e) { return false; }
  }

  _findLocal(env, group, key, ext) {
    if (!env) return null;
    const exts = ext ? [ext] : IMAGE_EXTS;
    for (let i = 0; i < exts.length; i++) {
      const p = this._filePath(env, group, key, exts[i]);
      if (this._exists(env, p)) return { path: p, ext: exts[i] };
    }
    return null;
  }

  _readIndex(group, env) {
    if (this._indexes[group]) return this._indexes[group];
    let idx = { version: null, files: {}, exts: {} };
    if (env) {
      const raw = silent(() => env.fsm.readFileSync(this._groupDir(env, group) + '/index.json', 'utf8'), null);
      if (raw) {
        try {
          const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (parsed && parsed.files) idx = { version: parsed.version || null, files: parsed.files, exts: parsed.exts || {} };
        } catch (e) { /* 损坏则重建 */ }
      }
    }
    this._indexes[group] = idx;
    return idx;
  }

  _writeIndex(env, group, version, index) {
    index.version = version;
    this._indexes[group] = index;
    if (!env) return;
    try {
      const dir = this._groupDir(env, group);
      silent(() => env.fsm.mkdirSync(dir, true));
      env.fsm.writeFileSync(dir + '/index.json', JSON.stringify({ version, files: index.files, exts: index.exts }), 'utf8');
    } catch (e) {
      console.warn('[remote] index 写入失败:', e);
    }
  }

  _readCachedManifest(env) {
    if (!env) return null;
    const raw = silent(() => env.fsm.readFileSync(env.root + '/manifest.json', 'utf8'), null);
    if (!raw) return null;
    try { return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return null; }
  }

  _writeCachedManifest(env, data) {
    if (!env) return;
    try {
      silent(() => env.fsm.mkdirSync(env.root, true));
      env.fsm.writeFileSync(env.root + '/manifest.json', JSON.stringify(data), 'utf8');
    } catch (e) { /* 缓存清单失败不影响本次下载 */ }
  }

  // ---------- 解码 ----------

  _decodeAll(env, group, keys, index) {
    const tasks = keys.map((key) => {
      const ext = index.exts[key] || '';
      const local = this._findLocal(env, group, key, ext);
      if (!local) return Promise.resolve({ key, img: null });
      return this._decode(local.path).then((img) => ({ key, img }));
    });
    return Promise.all(tasks).then((list) => {
      const map = {};
      list.forEach((r) => { map[r.key] = r.img; });
      return map;
    });
  }

  _decode(path) {
    return new Promise((resolve) => {
      if (!this.deps.createImage) return resolve(null);
      const img = silent(() => this.deps.createImage());
      if (!img) return resolve(null);
      let settled = false;
      const done = (v) => { if (!settled) { settled = true; resolve(v); } };
      img.onload = () => done(img);
      img.onerror = () => done(null);
      try { img.src = path; } catch (e) { done(null); }
    });
  }

  // ---------- 工具 ----------

  _runJobs(jobs, limit, worker) {
    if (!jobs.length) return Promise.resolve();
    const n = Math.max(1, Math.min(limit || 1, jobs.length));
    let cursor = 0;
    let firstError = null;
    const next = () => {
      if (firstError) return Promise.resolve();
      if (cursor >= jobs.length) return Promise.resolve();
      const job = jobs[cursor++];
      return worker(job)
        .catch((e) => { if (!firstError) firstError = e; })
        .then(next);
    };
    const runners = [];
    for (let i = 0; i < n; i++) runners.push(next());
    return Promise.all(runners).then(() => {
      if (firstError) throw firstError;
    });
  }

  _delay(ms) {
    return new Promise((resolve) => {
      if (this.deps.setTimeout) this.deps.setTimeout(resolve, ms);
      else resolve();
    });
  }

  _err(group, code, message) {
    const e = new Error(message || code);
    e.group = group;
    e.code = code;
    return e;
  }
}

module.exports = { RemotePackSystem, GROUP_ASSETS };
