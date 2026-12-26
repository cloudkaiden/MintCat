// ============================================================
// 交易市场系统 (TradeSystem.js)
// ------------------------------------------------------------
// 喵喵交易中心重做：不再发行「喵金币」这类中间货币，取消断头币。
// 全部资源以猫草为锚点，用「时间货币」互相折算：
//   · 每种资源按“获得 1 个单位大约要花多少秒”定价（见 config.TRADE_CONFIG.UNIT_SECONDS）
//   · 猫草按玩家当前每秒产出折算，所以价格会随进度自然成长
//   · 市场随机挂出「给出一份资源 ↔ 换回另一份资源」的订单，获得方价值略高（订单划算）
//   · 偶尔刷出外观订单：价格 = 该外观的时间成本 × 溢价（省制作时间，但要付高价）
//   · 每 1 小时恢复 1 次免费刷新（最多存 5 次）；每张订单还能看 1 次广告单独刷新
//   · 成交后该槽位立刻补一张新订单，不消耗刷新次数
// 存档键 douyin_bzm_trade（订单 / 免费刷新次数 / 广告刷新记录）
// ============================================================
const {
  MINERALS, REFINED_MATERIALS, GARDEN_CONFIG, SYNTH_CONFIG, COSMETIC_ITEMS,
  TRADE_CONFIG,
} = require('./config');
const { storage } = require('./platform');

const SAVE_KEY = 'douyin_bzm_trade';
const DAY_MS = 86400000;

function _dateKey(now) {
  const d = new Date(now === undefined ? Date.now() : now);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
}

function _randRange(range) {
  const lo = range && range[0] != null ? range[0] : 0;
  const hi = range && range[1] != null ? range[1] : lo;
  return lo + Math.random() * (hi - lo);
}

class TradeSystem {
  constructor(gm) {
    this.gm = gm;
    this.state = this._defaultState();
    this._defs = {}; // 资源展示信息缓存
    TradeSystem._instance = this;
  }

  static get Instance() { return TradeSystem._instance || null; }
  static reset() { TradeSystem._instance = null; }

  _defaultState() {
    return {
      v: 1,
      orders: [],
      freeCharges: TRADE_CONFIG.FREE_MAX_CHARGES,
      freeAt: Date.now(),
      adDate: '',
      nextId: 1,
    };
  }

  fullReset() {
    this.state = this._defaultState();
    this.ensureOrders();
    this.save();
  }

  // ============ 存档 ============
  load() {
    try {
      if (storage.available) {
        const raw = storage.getItem(SAVE_KEY);
        if (raw) {
          const data = JSON.parse(raw);
          if (data && typeof data === 'object') {
            this.state.orders = Array.isArray(data.orders) ? data.orders.filter(Boolean) : [];
            if (isFinite(data.freeCharges)) this.state.freeCharges = Math.max(0, Math.min(TRADE_CONFIG.FREE_MAX_CHARGES, Math.floor(data.freeCharges)));
            if (isFinite(data.freeAt)) this.state.freeAt = data.freeAt;
            if (typeof data.adDate === 'string') this.state.adDate = data.adDate;
            if (isFinite(data.nextId)) this.state.nextId = Math.max(1, Math.floor(data.nextId));
          }
        }
      }
    } catch (e) { /* 存档损坏则用默认市场 */ }
    this._checkDaily();
    this._regen();
    this.ensureOrders();
    return this.state;
  }

  save() {
    try {
      if (storage.available) storage.setItem(SAVE_KEY, JSON.stringify(this.state));
    } catch (e) { /* 忽略 */ }
  }

  // ============ 订单槽位 ============
  ensureOrders(now) {
    const n = TRADE_CONFIG.SLOTS;
    while (this.state.orders.length < n) {
      const order = this._generateOrder(now);
      if (!order) break;
      this.state.orders.push(order);
    }
    if (this.state.orders.length > n) this.state.orders.length = n;
    return this.state.orders;
  }

  // 免费刷新：消耗 1 次，重挂全部订单
  freeRefresh(now) {
    this._regen(now);
    if (this.state.freeCharges <= 0) return { ok: false, reason: 'no_charge' };
    this.state.freeCharges -= 1;
    this._refillAll(now);
    this.save();
    return { ok: true };
  }

  _refillAll(now) {
    const t = now === undefined ? Date.now() : now;
    this.state.orders = [];
    for (let i = 0; i < TRADE_CONFIG.SLOTS; i++) {
      const o = this._generateOrder(t);
      if (!o) break;
      this.state.orders.push(o);
    }
    this.ensureOrders(t);
  }

  // 广告刷新单张订单：返回结果；真实广告异步，结果通过 cb 回传
  adRefresh(index, cb) {
    const done = cb || function () {};
    const order = this.state.orders[index];
    if (!order) { done({ ok: false, reason: 'empty' }); return false; }
    this._checkDaily();
    if (order.adUsed) { done({ ok: false, reason: 'order_used' }); return false; }
    const ad = this.gm && this.gm.adSys;
    if (!ad) { done({ ok: false, reason: 'unavailable' }); return false; }
    const check = ad.canShowPlacement(TRADE_CONFIG.AD_PLACEMENT);
    if (!check.ok) { done({ ok: false, reason: check.reason }); return false; }
    return ad.showPlacement(TRADE_CONFIG.AD_PLACEMENT, (r) => {
      if (!r || !r.ok) { done({ ok: false, reason: (r && r.reason) || 'fail' }); return; }
      order.adUsed = true;
      this.state.orders[index] = this._generateOrder();
      this.save();
      done({ ok: true });
    });
  }

  // 花铃铛币刷新单张订单(由 UI 先完成扣币再调用；这里只负责换新订单)
  refreshOrder(index) {
    if (!this.state.orders[index]) return false;
    const o = this._generateOrder();
    if (!o) return false;
    this.state.orders[index] = o;
    this.save();
    return true;
  }

  // ============ 成交 ============
  execute(index) {
    const order = this.state.orders[index];
    if (!order) return { ok: false, reason: 'empty' };
    if (!this._canPay(order.pay)) return { ok: false, reason: 'insufficient' };
    if (order.kind === 'cosmetic' && !(this.gm && this.gm.cosmeticSys)) {
      return { ok: false, reason: 'no_cosmetic' };
    }
    // 外观订单先确认成品还登记在配置里，再扣东西(避免扣完才发现发不出去)
    const cosItem = order.kind === 'cosmetic'
      ? COSMETIC_ITEMS.find((c) => c.id === order.cosmeticId) : null;
    if (order.kind === 'cosmetic' && !cosItem) return { ok: false, reason: 'no_cosmetic' };
    this._pay(order.pay);
    if (order.kind === 'cosmetic') {
      this.gm.cosmeticSys.addCosmetic(cosItem.id, 1);
    } else {
      this._grant(order.gain);
    }
    this.state.orders[index] = this._generateOrder();
    this.ensureOrders();
    this.save();
    if (this.gm && this.gm.save) this.gm.save();
    if (this.gm && this.gm.events) this.gm.events.emit('tradeCompleted', order);
    return { ok: true, order };
  }

  // ============ 免费刷新恢复 ============
  _regen(now) {
    const max = TRADE_CONFIG.FREE_MAX_CHARGES;
    const t = now === undefined ? Date.now() : now;
    const span = TRADE_CONFIG.FREE_REFRESH_SECONDS * 1000;
    if (this.state.freeCharges >= max) { this.state.freeAt = t; return; }
    const last = this.state.freeAt || t;
    let elapsed = t - last;
    if (elapsed < 0) { this.state.freeAt = t; return; } // 设备时间回拨：直接重置锚点
    const n = Math.floor(elapsed / span);
    if (n <= 0) return;
    this.state.freeCharges = Math.min(max, this.state.freeCharges + n);
    this.state.freeAt = this.state.freeCharges >= max ? t : last + n * span;
  }

  // 距下一次免费刷新恢复的秒数(已满返回 0)
  nextFreeSeconds(now) {
    const t = now === undefined ? Date.now() : now;
    if (this.state.freeCharges >= TRADE_CONFIG.FREE_MAX_CHARGES) return 0;
    const left = TRADE_CONFIG.FREE_REFRESH_SECONDS * 1000 - (t - (this.state.freeAt || t));
    return Math.max(0, Math.ceil(left / 1000));
  }

  // 广告刷新今日剩余次数(由 AdSystem 的每日点位额度统一管理)
  adLeftToday() {
    const ad = this.gm && this.gm.adSys;
    return ad ? ad.remaining(TRADE_CONFIG.AD_PLACEMENT) : 0;
  }

  _checkDaily(now) {
    const today = _dateKey(now);
    if (this.state.adDate === today) return;
    this.state.adDate = today;
    this.state.orders.forEach((o) => { if (o) o.adUsed = false; });
  }

  // ============ 订单生成 ============
  _newId() {
    const id = this.state.nextId;
    this.state.nextId += 1;
    return id;
  }

  _generateOrder(now) {
    const pool = this._buildPool();
    if (!pool.length) return null;
    if (Math.random() < TRADE_CONFIG.COSMETIC_CHANCE) {
      const o = this._genCosmeticOrder(now);
      if (o) return o;
    }
    return this._genResourceOrder(pool, now);
  }

  // 资源池：猫草 + 已解锁矿层的原矿 + 已解锁的精炼矿材 + 花园的种子/作物/精华
  // 每项 { kind, key, weight }
  _buildPool() {
    const out = [];
    const seen = {};
    const push = (kind, key, weight) => {
      const id = kind + ':' + key;
      if (seen[id]) return;
      seen[id] = true;
      out.push({ kind, key, weight: weight || 1 });
    };
    push('catgrass', '', 4);

    // 原矿：始终保留最浅层两种，其余按已下钻层开放
    MINERALS.forEach((m) => {
      if (m.tier === 0 || m.tier <= this._maxMineLayer()) push('ore', m.type, 1);
    });

    // 精炼矿材：离心提炼机解锁后才进入市场
    const ms = this._mineral();
    if (ms && ms.refinery && ms.refinery.unlocked) {
      REFINED_MATERIALS.forEach((r) => {
        if (ms.isRefineLayerOpen && ms.isRefineLayerOpen(r.tier)) push('refined', r.type, 1);
      });
    }

    // 花园：解锁后才出现种子/作物/精华
    const gs = this._garden();
    if (gs && gs.unlocked()) {
      GARDEN_CONFIG.SPECIES.forEach((s) => {
        if (s.rank === 1) push('seed', s.key, 1);
      });
      Object.keys(gs.state.seeds || {}).forEach((k) => {
        if ((gs.state.seeds[k] || 0) > 0) push('seed', k, 1);
      });
      Object.keys(gs.state.crops || {}).forEach((k) => {
        if ((gs.state.crops[k] || 0) > 0) push('crop', k, 1);
      });
      const cs = this.gm && this.gm.cosmeticSys;
      if (cs) {
        Object.keys(cs.state.materials || {}).forEach((k) => {
          if (k.indexOf('essr_') === 0 && (cs.state.materials[k] || 0) > 0) push('essence', k, 1);
        });
      }
    }
    return out;
  }

  _pick(list, exclude) {
    const arr = exclude
      ? list.filter((r) => !(r.kind === exclude.kind && String(r.key) === String(exclude.key)))
      : list;
    if (!arr.length) return null;
    let total = 0;
    arr.forEach((r) => { total += r.weight || 1; });
    let v = Math.random() * total;
    for (let i = 0; i < arr.length; i++) {
      v -= arr[i].weight || 1;
      if (v <= 0) return arr[i];
    }
    return arr[arr.length - 1];
  }

  _genResourceOrder(pool, now) {
    const paySec = _randRange(TRADE_CONFIG.PAY_SECONDS);
    const gainSec = paySec * (1 + _randRange(TRADE_CONFIG.PLAYER_BONUS));
    // 只在「当前付得起」的资源里挑支付项，避免整版订单都成交不了
    const affordable = pool.filter((r) => this._owned(r) >= this._amountFor(r, paySec));
    const pay = this._pick(affordable.length ? affordable : [{ kind: 'catgrass', key: '', weight: 1 }]);
    let gain = this._pick(pool, pay);
    if (!gain) gain = this._pick(pool);
    if (!gain) return null;
    if (gain.kind === pay.kind && String(gain.key) === String(pay.key)) return null;

    return {
      id: this._newId(),
      kind: 'resource',
      pay: { kind: pay.kind, key: pay.key, amount: this._amountFor(pay, paySec) },
      gain: { kind: gain.kind, key: gain.key, amount: this._amountFor(gain, gainSec) },
      adUsed: false,
      createdAt: now === undefined ? Date.now() : now,
    };
  }

  _genCosmeticOrder(now) {
    const cs = this.gm && this.gm.cosmeticSys;
    const rarities = TRADE_CONFIG.COSMETIC_RARITIES || [];
    // 只抽主世界可流通的外观：仙界灵器 / 魔法魔器 / 附魔成品都有自己的产出工坊，
    // 直接从交易行买到会绕过对应世界的解锁门槛，所以从池子里排除。
    const lockedSources = ['fairy', 'magic', 'enchant'];
    const all = COSMETIC_ITEMS.filter((c) => rarities.indexOf(c.rarity) >= 0
      && lockedSources.indexOf(c.source) < 0);
    if (!all.length) return null;
    const missing = all.filter((c) => !(cs && cs.getCount(c.id) > 0));
    const list = missing.length ? missing : all;
    const item = list[Math.floor(Math.random() * list.length)];
    const premium = _randRange(TRADE_CONFIG.COSMETIC_PREMIUM[item.rarity] || [1.1, 1.3]);
    const paySec = (TRADE_CONFIG.COSMETIC_TIME_SEC[item.rarity] || 900) * premium;

    // 支付方：优先选玩家当前付得起的资源；都不够时退回猫草(可刷掉重来)
    const pool = this._buildPool();
    const payPool = pool.filter((r) => this._owned(r) >= this._amountFor(r, paySec));
    const pay = this._pick(payPool.length ? payPool : [{ kind: 'catgrass', key: '', weight: 1 }]);
    if (!pay) return null;
    return {
      id: this._newId(),
      kind: 'cosmetic',
      cosmeticId: item.id,
      pay: { kind: pay.kind, key: pay.key, amount: this._amountFor(pay, paySec) },
      adUsed: false,
      createdAt: now === undefined ? Date.now() : now,
    };
  }

  // ============ 时间货币折算 ============
  // 猫草：秒数 × 当前每秒产出；其他资源：秒数 ÷ 单位时间成本
  _amountFor(res, sec) {
    const s = Math.max(1, sec || 0);
    if (res.kind === 'catgrass') return Math.max(1, Math.round(s * this._income()));
    const unit = this._unitSec(res);
    return Math.max(1, Math.round(s / Math.max(1, unit)));
  }

  _income() {
    // 口径统一：按加成后的有效每秒产出折算(含外观/天赋/轮回倍率)，不再只读裸猫产
    const gm = this.gm;
    const v = gm ? (gm.getEffectiveIncomePerSecond ? gm.getEffectiveIncomePerSecond()
      : (gm.getIncomePerSecond ? gm.getIncomePerSecond() : 0)) : 0;
    return Math.max(1, v || 0);
  }

  _unitSec(res) {
    const U = TRADE_CONFIG.UNIT_SECONDS || {};
    if (res.kind === 'ore') return U.ore || 1.2;
    if (res.kind === 'refined') return U.refined || 90;
    if (res.kind === 'seed') return U.seed || 45;
    if (res.kind === 'crop') {
      const sp = this._species(res.key);
      const arr = U.cropByRank || [120, 600, 3600, 14400];
      return arr[(sp ? sp.rank : 1) - 1] || arr[0];
    }
    if (res.kind === 'essence') {
      const ess = (SYNTH_CONFIG.SPECIES_ESSENCES || []).find((e) => e.id === res.key);
      const sp = ess ? this._species(ess.from) : null;
      const cropSec = (U.cropByRank || [120])[(sp ? sp.rank : 1) - 1] || 120;
      return cropSec * (U.essenceMult || 3);
    }
    return 1;
  }

  // ============ 资源展示信息(供 UI) ============
  describe(res) {
    if (!res) return null;
    const id = res.kind + ':' + res.key;
    if (!this._defs[id]) {
      let name = '';
      let icon = '';
      let iconImg = '';
      let kindName = '';
      if (res.kind === 'catgrass') { name = '猫草'; icon = '🌿'; kindName = '猫草'; }
      else if (res.kind === 'ore') {
        const m = MINERALS.find((x) => x.type === Number(res.key));
        name = m ? m.name : '原矿'; icon = m ? m.icon : '🪨'; iconImg = m ? m.img : ''; kindName = '原矿';
      } else if (res.kind === 'refined') {
        const r = REFINED_MATERIALS.find((x) => x.type === Number(res.key));
        const m = r ? MINERALS.find((x) => x.type === r.type) : null;
        name = r ? ('精炼' + r.name) : '精炼矿材'; icon = m ? m.icon : '💠'; iconImg = r ? r.icon : ''; kindName = '精炼矿材';
      } else if (res.kind === 'seed') {
        const sp = this._species(res.key);
        name = sp ? (sp.name + '种子') : '种子'; icon = '🌱'; iconImg = sp ? sp.img : ''; kindName = '种子';
      } else if (res.kind === 'crop') {
        const sp = this._species(res.key);
        name = sp ? sp.name : '作物'; icon = '🌾'; iconImg = sp ? sp.img : ''; kindName = '作物';
      } else if (res.kind === 'essence') {
        const e = (SYNTH_CONFIG.SPECIES_ESSENCES || []).find((x) => x.id === res.key);
        name = e ? e.name : '精华'; icon = '✨'; iconImg = e ? e.icon : ''; kindName = '精华';
      }
      this._defs[id] = { name, icon, iconImg, kindName };
    }
    const d = this._defs[id];
    return { kind: res.kind, key: res.key, amount: res.amount, name: d.name, icon: d.icon, iconImg: d.iconImg, kindName: d.kindName };
  }

  // ============ 库存读写 ============
  _species(key) { return GARDEN_CONFIG.SPECIES.find((s) => s.key === key) || null; }
  _mineral() { const { MineralSystem } = require('./MineralSystem'); return MineralSystem.Instance; }
  _garden() { const { GardenSystem } = require('./GardenSystem'); return GardenSystem.Instance; }
  _maxMineLayer() { const ms = this._mineral(); return ms ? Math.max(0, ms.maxLayerUnlocked || 0) : 0; }

  _owned(res) {
    if (!res) return 0;
    if (res.kind === 'catgrass') return Math.floor((this.gm && this.gm.score) || 0);
    if (res.kind === 'ore') { const ms = this._mineral(); return ms ? ms.getStock(Number(res.key)) : 0; }
    if (res.kind === 'refined') { const ms = this._mineral(); return ms ? ms.getRefined(Number(res.key)) : 0; }
    if (res.kind === 'seed') {
      const gs = this._garden();
      return gs ? (gs.state.seeds[res.key] || 0) : 0;
    }
    if (res.kind === 'crop') {
      const gs = this._garden();
      return gs ? gs.getCropCount(res.key) : 0;
    }
    if (res.kind === 'essence') {
      const cs = this.gm && this.gm.cosmeticSys;
      return cs ? cs.getMaterialCount(res.key) : 0;
    }
    return 0;
  }

  _canPay(pay) { return this._owned(pay) >= Math.max(0, pay.amount || 0); }

  _pay(pay) {
    const n = Math.max(0, pay.amount || 0);
    if (n <= 0) return;
    if (pay.kind === 'catgrass') {
      this.gm.score = Math.max(0, this.gm.score - n);
      if (this.gm.events) this.gm.events.emit('scoreChanged', this.gm.score);
    } else if (pay.kind === 'ore') {
      const ms = this._mineral(); if (ms) ms.consumeStock(Number(pay.key), n);
    } else if (pay.kind === 'refined') {
      const ms = this._mineral(); if (ms) ms.consumeRefined(Number(pay.key), n);
    } else if (pay.kind === 'seed') {
      const gs = this._garden();
      if (gs) gs.removeSeed(pay.key, n);
    } else if (pay.kind === 'crop') {
      const gs = this._garden();
      if (gs) gs.consumeCrop(pay.key, n, this.gm && this.gm.cosmeticSys);
    } else if (pay.kind === 'essence') {
      const cs = this.gm && this.gm.cosmeticSys;
      if (cs) cs.removeMaterial(pay.key, n);
    }
  }

  _grant(gain) {
    if (!gain) return;
    const n = Math.max(0, gain.amount || 0);
    if (n <= 0) return;
    if (gain.kind === 'catgrass') {
      this.gm.score += n;
      if (this.gm.events) this.gm.events.emit('scoreChanged', this.gm.score);
    } else if (gain.kind === 'ore') {
      const ms = this._mineral(); if (ms) ms.addStock(Number(gain.key), n);
    } else if (gain.kind === 'refined') {
      const ms = this._mineral(); if (ms) ms.addRefined(Number(gain.key), n);
    } else if (gain.kind === 'seed') {
      const gs = this._garden(); if (gs) gs.addSeed({ [gain.key]: n });
    } else if (gain.kind === 'crop') {
      const gs = this._garden(); if (gs) gs.addCrop(gain.key, n);
    } else if (gain.kind === 'essence') {
      const cs = this.gm && this.gm.cosmeticSys;
      if (cs) cs.addMaterial(gain.key, n);
    }
  }

  // 供乐园等其他系统调用：按时间价值随机换一份已解锁资源并直接发放
  // 返回 describe() 结构（含 name/icon/amount），未发放成功返回 null
  grantRandomResource(sec) {
    const pool = this._buildPool();
    if (!pool.length) return null;
    const res = this._pick(pool);
    if (!res) return null;
    const amount = this._amountFor(res, sec);
    this._grant({ kind: res.kind, key: res.key, amount });
    return this.describe({ kind: res.kind, key: res.key, amount });
  }

  // 面板用：当前订单 + 可读信息
  view(now) {
    this._regen(now);
    this._checkDaily(now);
    this.ensureOrders(now);
    const t = now === undefined ? Date.now() : now;
    return this.state.orders.map((o, i) => ({
      index: i,
      order: o,
      pay: this.describe(o.pay),
      gain: o.kind === 'cosmetic'
        ? (COSMETIC_ITEMS.find((c) => c.id === o.cosmeticId) || null)
        : this.describe(o.gain),
      canPay: this._canPay(o.pay),
      adUsed: !!o.adUsed,
      adLeft: this.adLeftToday(),
    }));
  }
}

module.exports = { TradeSystem };
