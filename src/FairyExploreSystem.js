// ============================================================
// 仙途历练 (FairyExploreSystem.js) —— 散修云游 / 丹修历练 / 大弟子历练
// ------------------------------------------------------------
// 与主世界探索同思路：现实时间戳计时(endAt)，离线也在走；但时长以小时计。
//   · 每条路线要请到对应仙界猫才能出发(type 12/13/15)；三条可并行
//   · 奖励在出发时按「修为 + 灵识」结算并快照，归来点「领取」入库
//   · 收获三类：灵石 / 灵植 / 灵蕴；品质 = 把低阶资源按比例转成高一阶
//   · 转生清空进行中的历练(仙界猫归零，路上的人自然回来了)
// 存档键 FAIRY_EXPLORE_CONFIG.SAVE_KEY
// ============================================================
const { FAIRY_EXPLORE_CONFIG: FEC,
  FAIRY_GARDEN_CONFIG, FAIRY_MINE_CONFIG } = require('./config');
const { storage } = require('./platform');

const ROUTE_BY_ID = {};
FEC.ROUTES.forEach((r) => { ROUTE_BY_ID[r.id] = r; });
const PLANT_RANK = FAIRY_GARDEN_CONFIG.SPECIES.map((s) => s.key);
const ORE_RANK = FAIRY_MINE_CONFIG.ORES.map((o) => o.key);

function nextTier(rankList, key) {
  const i = rankList.indexOf(key);
  if (i < 0 || i >= rankList.length - 1) return null;
  return rankList[i + 1];
}

class FairyExploreSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = { runs: {} };   // { routeId: { endAt, duration, reward } }
    this.load();
    FairyExploreSystem._instance = this;
  }

  static get Instance() { return FairyExploreSystem._instance || null; }
  static reset() { FairyExploreSystem._instance = null; }

  _fairy() { return this.gm && this.gm.fairySys; }

  unlocked() {
    if (this.gm && this.gm.godMode) return true;
    const f = this._fairy();
    return !!(f && f.unlocked());
  }

  routes() { return FEC.ROUTES; }
  route(id) { return ROUTE_BY_ID[id] || null; }

  // 该路线需要的仙界猫是否已请到
  routeUnlocked(id) {
    const r = ROUTE_BY_ID[id];
    if (!r) return false;
    if (this.gm && this.gm.godMode) return true;
    const f = this._fairy();
    return !!(f && f.getCount(r.catType) > 0);
  }

  // ---------- 加成口径 ----------
  // 全部走 gm.getTotalBonus：修为天赋树 + 灵识研发同口径累加
  _total(type) {
    return (this.gm && this.gm.getTotalBonus) ? this.gm.getTotalBonus(type) : 0;
  }

  speedBonus() { return this._total('fairyExploreSpeed'); }
  // 固收探索独立于轮回倍率，吃「探索收益」与「仙界·历练」两条加成
  yieldBonus() { return this._total('fairyExploreYield') + this._total('exploreReward'); }
  qualityBonus() { return this._total('fairyExploreQuality'); }

  // 实际时长(秒)：基础小时数被速度加成缩短
  durationSeconds(id) {
    const r = ROUTE_BY_ID[id];
    if (!r) return 0;
    return r.hours * 3600 / (1 + this.speedBonus() / 100);
  }

  isActive(id) { return !!this.state.runs[id]; }

  remaining(id) {
    const run = this.state.runs[id];
    if (!run) return 0;
    return Math.max(0, Math.ceil((run.endAt - Date.now()) / 1000));
  }

  isDone(id) {
    const run = this.state.runs[id];
    return !!run && Date.now() >= run.endAt;
  }

  // 按当前修为/灵识结算奖励(出发时快照用；UI 预览也用)
  computeReward(id) {
    const r = ROUTE_BY_ID[id];
    if (!r) return { stones: 0, plants: {}, ores: {} };
    const mult = 1 + this.yieldBonus() / 100;
    const q = Math.max(0, this.qualityBonus() / 100);
    const plants = {};
    Object.keys(r.plants || {}).forEach((k) => {
      const n = Math.round(r.plants[k] * r.hours * mult);
      if (n <= 0) return;
      plants[k] = (plants[k] || 0) + n;
      const high = nextTier(PLANT_RANK, k);
      const up = high ? Math.round(n * q) : 0;
      if (up > 0) plants[high] = (plants[high] || 0) + up;
    });
    const ores = {};
    Object.keys(r.ores || {}).forEach((k) => {
      const n = Math.round(r.ores[k] * r.hours * mult);
      if (n <= 0) return;
      ores[k] = (ores[k] || 0) + n;
      const high = nextTier(ORE_RANK, k);
      const up = high ? Math.round(n * q) : 0;
      if (up > 0) ores[high] = (ores[high] || 0) + up;
    });
    const stones = Math.round(r.stonePerHour * r.hours * mult);
    return { stones, plants, ores, quality: Math.round(this.qualityBonus()) };
  }

  // 出发；返回 { ok, seconds } 或 { ok:false, reason }
  start(id) {
    const r = ROUTE_BY_ID[id];
    if (!r) return { ok: false, reason: '路线不存在' };
    if (!this.unlocked()) return { ok: false, reason: '仙界未开放' };
    if (this.state.runs[id]) return { ok: false, reason: '此人还在路上' };
    if (!this.routeUnlocked(id)) {
      const f = this._fairy();
      const cat = f && f.catData ? f.catData(r.catType) : null;
      return { ok: false, reason: '需先请到「' + (cat ? cat.name : '仙界猫') + '」' };
    }
    const seconds = this.durationSeconds(id);
    const now = Date.now();
    this.state.runs[id] = {
      endAt: now + Math.round(seconds * 1000),
      duration: seconds,
      reward: this.computeReward(id),
    };
    this.save();
    if (this.gm && this.gm.analytics) {
      this.gm.analytics.track('fairy_explore_start', { id, seconds: Math.round(seconds) });
    }
    return { ok: true, seconds };
  }

  // 领取：完成后把资源入库；返回 { stones, plants, ores } 或 null
  claim(id) {
    const run = this.state.runs[id];
    if (!run || Date.now() < run.endAt) return null;
    const reward = run.reward || { stones: 0, plants: {}, ores: {} };
    const f = this._fairy();
    const gs = this.gm && this.gm.fairyGardenSys;
    const ms = this.gm && this.gm.fairyMineSys;
    if (f) f.addStones(reward.stones || 0);
    if (gs) Object.keys(reward.plants || {}).forEach((k) => gs.addPlant(k, reward.plants[k]));
    if (ms) Object.keys(reward.ores || {}).forEach((k) => ms.addOre(k, reward.ores[k]));
    delete this.state.runs[id];
    this.save();
    if (this.gm && this.gm.analytics) this.gm.analytics.track('fairy_explore_claim', { id });
    return reward;
  }

  // 立即完成(测试/调试用)
  finishNow(id) {
    const run = this.state.runs[id];
    if (!run) return false;
    run.endAt = Date.now();
    this.save();
    return true;
  }

  // 奖励短文案(UI 预览)：灵石120 · 云露灵草×8 · 云母灵砂×4
  rewardText(reward) {
    if (!reward) return '';
    const parts = [];
    if (reward.stones > 0) parts.push('灵石' + reward.stones);
    FAIRY_GARDEN_CONFIG.SPECIES.forEach((s) => {
      const n = (reward.plants || {})[s.key] || 0;
      if (n > 0) parts.push(s.name + '×' + n);
    });
    FAIRY_MINE_CONFIG.ORES.forEach((o) => {
      const n = (reward.ores || {})[o.key] || 0;
      if (n > 0) parts.push(o.name + '×' + n);
    });
    return parts.join(' · ');
  }

  // ---------- 存档 ----------
  save() {
    try {
      if (storage.available) {
        storage.setItem(FEC.SAVE_KEY, JSON.stringify(this.getSaveState()));
      }
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(FEC.SAVE_KEY);
      if (raw) this.setLoadedState(JSON.parse(raw));
    } catch (e) { /* 损坏存档保持默认 */ }
  }

  getSaveState() { return { runs: JSON.parse(JSON.stringify(this.state.runs || {})) }; }

  setLoadedState(s) {
    if (!s || !s.runs || typeof s.runs !== 'object') return;
    Object.keys(s.runs).forEach((id) => {
      const run = s.runs[id];
      if (!ROUTE_BY_ID[id] || !run || !isFinite(run.endAt) || run.endAt <= 0) return;
      this.state.runs[id] = {
        endAt: run.endAt,
        duration: isFinite(run.duration) ? run.duration : 0,
        reward: run.reward && typeof run.reward === 'object'
          ? {
            stones: Math.max(0, Math.floor(run.reward.stones || 0)),
            plants: { ...(run.reward.plants || {}) },
            ores: { ...(run.reward.ores || {}) },
          }
          : { stones: 0, plants: {}, ores: {} },
      };
    });
  }

  // 转生：路上的人随仙界猫散去
  onRebirth() {
    this.state.runs = {};
    this.save();
  }

  fullReset() {
    this.state = { runs: {} };
    try {
      if (storage.available) storage.removeItem(FEC.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { FairyExploreSystem };
