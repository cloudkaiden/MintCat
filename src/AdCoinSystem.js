// ============================================================
// 铃铛币系统 (AdCoinSystem.js) —— 万能稀有货币
// ------------------------------------------------------------
// 定位：同一件事要么等时间、要么花币提前；币只买时间，不买强度。
// 来源：
//   · 签到：平时 3 枚，连续第 7 天 6 枚(由 DailyRewardSystem 签到后调用)
//   · 看广告：每次 10 枚，每天最多 8 次(点位 ad_coin，上限由 AdSystem 管)
// 去向(本轮只开第一项)：
//   · 提前开田块(价格见 GARDEN_CONFIG.PLOT_COIN_PRICE)
//   · 加速作物 / 换稀有材料 / 二周目换灵石(仅配置预留，后续期接)
// 合规：只能游戏内获得，不可购买、不可交易、不可提现。
// 存档键：douyin_bzm_adcoin；老档缺字段用 Object.assign(默认值, 旧档) 兜底，不丢数据。
// ------------------------------------------------------------
// 这文件我踩过/拍过的四个点：
//   ① 签到 7 天一轮：平时 3 枚、第 7 天 6 枚（早期设计稿是 1/2）
//   ② 看广告一次 10 枚，每日 8 次；系统侧再兜一次上限，不信调用方
//   ③ 所有发奖接口都收 requestId 去重——广告回调重入会把一次奖励发两遍
//   ④ 币只替代时间，永远保留"看广告"这条免费路，不隐藏、不弱化
// ------------------------------------------------------------
// ============================================================
const { AD_COIN_CONFIG } = require('./config');
const { storage } = require('./platform');

let _instance = null;

function _dateStr(ts) {
  const d = ts ? new Date(ts) : new Date();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
}

class AdCoinSystem {
  constructor(gm) {
    if (_instance) return _instance;
    _instance = this;
    this.gm = gm || null;
    this.state = this._defaults();
    this.load();
  }

  static get Instance() { return _instance; }
  static reset() { _instance = null; }

  // 默认存档结构(新增字段都放这里，老档读进来靠 Object.assign 补齐)
  _defaults() {
    return {
      coins: 0,
      earnedTotal: 0,        // 累计获得(埋点/账单用，不影响玩法)
      firstAt: 0,            // 首次进入时间(按天发放口径与签到/花园一致)
      signDate: '',          // 今天签到发币的日期(YYYY-MM-DD)
      signBase: 0,           // 今天签到发了几枚(翻倍时再发同样多)
      signBoosted: false,    // 今天是否已经用广告翻倍
      signBoostIds: [],      // 已发过翻倍奖励的广告 requestId(幂等，防重复回调)
      adDate: '',            // 广告计数所属日期
      adCount: 0,            // 今天已领过几次广告币
      adGrantIds: [],        // 已发过广告币的 requestId(幂等，防重复回调)
      sceneDate: '',         // 支出计数所属日期
      sceneCounts: {},       // { 场景key: 今天已用币替代几次 }
    };
  }

  // ---------- 存档 ----------
  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(AD_COIN_CONFIG.SAVE_KEY);
      if (raw) this.state = Object.assign(this._defaults(), JSON.parse(raw) || {});
    } catch (e) { /* 忽略损坏数据 */ }
  }

  save() {
    try {
      if (storage.available) {
        storage.setItem(AD_COIN_CONFIG.SAVE_KEY, JSON.stringify(this.state));
      }
    } catch (e) { /* 忽略存储异常 */ }
  }

  fullReset() {
    this.state = this._defaults();
    try {
      if (storage.available) storage.removeItem(AD_COIN_CONFIG.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }

  // ---------- 余额 ----------
  getCoins() { return Math.max(0, Math.floor(this.state.coins || 0)); }
  hasCoins(n) { return this.getCoins() >= Math.floor(n || 0); }

  // 记一笔收入(统一走这里，方便以后加埋点)
  earn(n, source) {
    const c = Math.max(0, Math.floor(n || 0));
    if (c <= 0) return 0;
    this.state.coins = this.getCoins() + c;
    this.state.earnedTotal = Math.max(0, Math.floor(this.state.earnedTotal || 0)) + c;
    if (this.gm && this.gm.analytics && this.gm.analytics.track) {
      this.gm.analytics.track('adcoin_earn', { coins: c, source: source || 'unknown' });
    }
    this.save();
    return c;
  }

  // 花钱：余额不够返回 false，调用方先判断再给提示
  spend(n) {
    const c = Math.max(0, Math.floor(n || 0));
    if (c <= 0) return true;
    if (this.getCoins() < c) return false;
    this.state.coins = this.getCoins() - c;
    if (this.gm && this.gm.analytics && this.gm.analytics.track) {
      this.gm.analytics.track('adcoin_spend', { coins: c });
    }
    this.save();
    return true;
  }

  // ---------- 来源 ① 签到 ----------
  // 连续天数决定基础值：平时 3 枚，7 天一轮的第 7 天 6 枚
  // 签到币最后定 3 / 6：早期稿按 1 / 2 算过，7 天总共才 8 枚，连一次开格的零头都不够；
  // 抬到 3/6 后 7 天共 24 枚，离第 2 格 30 枚差 6 枚；再签一天或看一次广告就够，免费线不至于完全摸不到。
  signInCoinsFor(streak) {
    const cycleDay = ((Math.max(1, streak || 1) - 1) % 7) + 1;
    return cycleDay === 7 ? AD_COIN_CONFIG.SIGNIN_BONUS : AD_COIN_CONFIG.SIGNIN_BASE;
  }

  // 签到成功后调用：发基础币并记下当天发放量(供广告翻倍)
  grantSignInCoins(streak, ts) {
    const base = this.signInCoinsFor(streak);
    const today = _dateStr(ts);
    if (this.state.signDate !== today) {
      this.state.signDate = today;
      this.state.signBase = 0;
      this.state.signBoosted = false;
      this.state.signBoostIds = [];
    }
    this.state.signBase = base;
    this.earn(base, 'signin');
    return { coins: base, total: this.getCoins() };
  }

  // 今天签到后是否还能用广告翻倍(每天只允许一次)
  canBoostSignIn(ts) {
    return this.state.signDate === _dateStr(ts) && !this.state.signBoosted && this.state.signBase > 0;
  }

  // 看广告翻倍：再发一次「今天签到拿到的数量」，每天只能一次
  // requestId 幂等：同一次广告回调重复触发也只发一次
  // requestId 不是装饰：广告 SDK 的成功回调重入时，没有去重会把签到翻倍发两次。
  // 数组留 20 条，够覆盖当天所有翻倍回调，又不会把存档撑大。
  boostSignIn(ts, requestId) {
    if (!this.canBoostSignIn(ts)) return { ok: false, coins: 0, total: this.getCoins() };
    if (!this.state.signBoostIds) this.state.signBoostIds = [];
    if (requestId && this.state.signBoostIds.indexOf(requestId) >= 0) {
      return { ok: false, duplicate: true, coins: 0, total: this.getCoins() };
    }
    const extra = this.state.signBase;
    this.state.signBoosted = true;
    if (requestId) {
      this.state.signBoostIds.push(requestId);
      if (this.state.signBoostIds.length > 20) this.state.signBoostIds.shift();
    }
    this.earn(extra, 'signin_boost');
    return { ok: true, coins: extra, total: this.getCoins() };
  }

  // ---------- 来源 ② 看广告 ----------
  // 今日还能领几次广告币(与 AdSystem 点位上限互补：这里做系统侧兜底)
  adsLeftToday(ts) {
    const today = _dateStr(ts);
    const used = this.state.adDate === today ? this.state.adCount : 0;
    return Math.max(0, AD_COIN_CONFIG.AD_DAILY_CAP - used);
  }

  // 广告看完后发币(调用方已经确认播放完成)
  // requestId 幂等：SDK 重复回调时币只加一次、额度只扣一次
  // 这里的 8 次是系统侧兜底：发奖只认"播放完成"回调，不认按钮禁用状态，
  // UI 挡不住回调重入，所以 AdSystem 那层之外这里必须自己再数一次。
  grantAdCoins(ts, requestId) {
    const today = _dateStr(ts);
    if (this.state.adDate !== today) {
      this.state.adDate = today;
      this.state.adCount = 0;
      this.state.adGrantIds = [];
    }
    if (!this.state.adGrantIds) this.state.adGrantIds = [];
    if (requestId && this.state.adGrantIds.indexOf(requestId) >= 0) {
      return { ok: false, duplicate: true, coins: 0, total: this.getCoins(), left: this.adsLeftToday(ts) };
    }
    if (this.state.adCount >= AD_COIN_CONFIG.AD_DAILY_CAP) {
      return { ok: false, coins: 0, total: this.getCoins(), left: 0 };
    }
    this.state.adCount++;
    if (requestId) {
      this.state.adGrantIds.push(requestId);
      if (this.state.adGrantIds.length > 40) this.state.adGrantIds.shift();
    }
    const n = this.earn(AD_COIN_CONFIG.AD_REWARD, 'ad');
    return { ok: true, coins: n, total: this.getCoins(), left: this.adsLeftToday(ts) };
  }

  // ---------- 支出场景(看广告 / 花铃铛币 二选一) ----------
  // 定价表在 AD_COIN_CONFIG.SCENES；免费路径(看广告)永远保留，币只是替代支付
  sceneDef(key) { return (AD_COIN_CONFIG.SCENES || {})[key] || null; }

  scenePrice(key) {
    const def = this.sceneDef(key);
    return def ? Math.max(0, Math.floor(def.price || 0)) : 0;
  }

  _usedToday(key, ts) {
    const today = _dateStr(ts);
    if (this.state.sceneDate !== today) return 0;
    return Math.max(0, Math.floor((this.state.sceneCounts || {})[key] || 0));
  }

  // 今天还能用币替代几次(上限到了就只剩看广告那条免费路)
  sceneLeftToday(key, ts) {
    const def = this.sceneDef(key);
    if (!def) return 0;
    return Math.max(0, (def.limit || 0) - this._usedToday(key, ts));
  }

  // 是否可用币替代：返回 { ok, price, need, left }
  canSpendScene(key, ts) {
    const def = this.sceneDef(key);
    if (!def) return { ok: false, reason: 'noscene', price: 0, need: 0, left: 0 };
    const left = this.sceneLeftToday(key, ts);
    if (left <= 0) return { ok: false, reason: 'limit', price: def.price, need: 0, left: 0 };
    const price = Math.max(0, Math.floor(def.price || 0));
    const need = Math.max(0, price - this.getCoins());
    if (need > 0) return { ok: false, reason: 'coins', price, need, left };
    return { ok: true, reason: '', price, need: 0, left };
  }

  // 扣币使用某场景(调用方确认广告那一路不走了，或玩家主动选币)
  // 币只是"不想看广告时的替代支付"：免费那条路永远在，这里只扣币、不碰广告次数；
  // 每个场景还有每日 limit，不然高价节点会被币无限替代，广告收入直接归零。
  spendScene(key, ts) {
    const chk = this.canSpendScene(key, ts);
    if (!chk.ok) return chk;
    const today = _dateStr(ts);
    if (this.state.sceneDate !== today) {
      this.state.sceneDate = today;
      this.state.sceneCounts = {};
    }
    if (!this.spend(chk.price)) return { ok: false, reason: 'coins', price: chk.price, need: chk.price, left: chk.left };
    this.state.sceneCounts[key] = (this.state.sceneCounts[key] || 0) + 1;
    this.save();
    return { ok: true, price: chk.price, total: this.getCoins(), left: chk.left - 1 };
  }
}

module.exports = { AdCoinSystem, KEY_ADCOIN: AD_COIN_CONFIG.SAVE_KEY };
