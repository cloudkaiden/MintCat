// ============================================================
// 试炼 (MagicExploreSystem.js) —— 见习试炼 / 符文试炼 / 星象试炼
// ------------------------------------------------------------
// 与主世界探索、仙界历练同思路：现实时间戳计时(endAt)，离线也在走；时长以小时计。
//   · 每条路线要请到对应魔法猫才能出发(type 17/18/20)；三条可并行
//   · 奖励在出发时按「魔法学院天赋 + 魔研」结算并快照，归来点「领取」入库
//   · 收获三类：魔晶 / 魔药 / 魔矿；品质 = 把低阶资源按比例转成高一阶
//   · 转生清空进行中的试炼(魔法猫归零，路上的人自然回来了)
// 存档键 MAGIC_EXPLORE_CONFIG.SAVE_KEY
// ============================================================
const { MAGIC_EXPLORE_CONFIG: MEC,
  MAGIC_GARDEN_CONFIG, MAGIC_MINE_CONFIG } = require('./config');
const { storage } = require('./platform');

const ROUTE_BY_ID = {};
MEC.ROUTES.forEach((r) => { ROUTE_BY_ID[r.id] = r; });
const PLANT_RANK = MAGIC_GARDEN_CONFIG.SPECIES.map((s) => s.key);
const ORE_RANK = MAGIC_MINE_CONFIG.ORES.map((o) => o.key);

function nextTier(rankList, key) {
  const i = rankList.indexOf(key);
  if (i < 0 || i >= rankList.length - 1) return null;
  return rankList[i + 1];
}

class MagicExploreSystem {
  constructor(gm) {
    this.gm = gm || null;
    this.state = { runs: {} };   // { routeId: { endAt, duration, reward } }
    this.load();
    MagicExploreSystem._instance = this;
  }

  static get Instance() { return MagicExploreSystem._instance || null; }
  static reset() { MagicExploreSystem._instance = null; }

  _magic() { return this.gm && this.gm.magicSys; }

  unlocked() {
    if (this.gm && this.gm.godMode) return true;
    const m = this._magic();
    return !!(m && m.unlocked());
  }

  routes() { return MEC.ROUTES; }
  route(id) { return ROUTE_BY_ID[id] || null; }

  // 该路线需要的魔法猫是否已请到
  routeUnlocked(id) {
    const r = ROUTE_BY_ID[id];
    if (!r) return false;
    if (this.gm && this.gm.godMode) return true;
    const m = this._magic();
    return !!(m && m.getCount(r.catType) > 0);
  }

  // ---------- 加成口径 ----------
  // 全部走 gm.getTotalBonus：魔法学院天赋树 + 魔研同口径累加
  _total(type) {
    return (this.gm && this.gm.getTotalBonus) ? this.gm.getTotalBonus(type) : 0;
  }

  speedBonus() { return this._total('magicTrialSpeed'); }
  // 试炼收益吃「魔法学院天赋(试炼)」与「魔研·满载咒」
  yieldBonus() { return this._total('magicTrialYield'); }
  qualityBonus() { return this._total('magicTrialQuality'); }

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

  // 按当前加成结算奖励(出发时快照用；UI 预览也用)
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
    if (!this.unlocked()) return { ok: false, reason: '魔法学院未开放' };
    if (this.state.runs[id]) return { ok: false, reason: '此人还在路上' };
    if (!this.routeUnlocked(id)) {
      const m = this._magic();
      const cat = m && m.catData ? m.catData(r.catType) : null;
      return { ok: false, reason: '需先请到「' + (cat ? cat.name : '魔法猫') + '」' };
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
      this.gm.analytics.track('magic_trial_start', { id, seconds: Math.round(seconds) });
    }
    return { ok: true, seconds };
  }

  // 领取：完成后把资源入库；返回 { stones, plants, ores } 或 null
  claim(id) {
    const run = this.state.runs[id];
    if (!run || Date.now() < run.endAt) return null;
    const reward = run.reward || { stones: 0, plants: {}, ores: {} };
    const m = this._magic();
    const gs = this.gm && this.gm.magicGardenSys;
    const ms = this.gm && this.gm.magicMineSys;
    if (m) m.addMana(reward.stones || 0);
    if (gs) Object.keys(reward.plants || {}).forEach((k) => gs.addPlant(k, reward.plants[k]));
    if (ms) Object.keys(reward.ores || {}).forEach((k) => ms.addOre(k, reward.ores[k]));
    delete this.state.runs[id];
    this.save();
    if (this.gm && this.gm.analytics) this.gm.analytics.track('magic_trial_claim', { id });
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

  // 奖励短文案(UI 预览)：魔晶120 · 影苔×8 · 影魔砂×4
  rewardText(reward) {
    if (!reward) return '';
    const parts = [];
    if (reward.stones > 0) parts.push('魔晶' + reward.stones);
    MAGIC_GARDEN_CONFIG.SPECIES.forEach((s) => {
      const n = (reward.plants || {})[s.key] || 0;
      if (n > 0) parts.push(s.name + '×' + n);
    });
    MAGIC_MINE_CONFIG.ORES.forEach((o) => {
      const n = (reward.ores || {})[o.key] || 0;
      if (n > 0) parts.push(o.name + '×' + n);
    });
    return parts.join(' · ');
  }

  // ---------- 存档 ----------
  save() {
    try {
      if (storage.available) {
        storage.setItem(MEC.SAVE_KEY, JSON.stringify(this.getSaveState()));
      }
    } catch (e) { /* 存档失败不影响游戏 */ }
  }

  load() {
    try {
      if (!storage.available) return;
      const raw = storage.getItem(MEC.SAVE_KEY);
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

  // 转生：路上的人随魔法猫散去
  onRebirth() {
    this.state.runs = {};
    this.save();
  }

  fullReset() {
    this.state = { runs: {} };
    try {
      if (storage.available) storage.removeItem(MEC.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

// 名称别名：GameManager 里的挂载字段为 magicTrialSys，类名统一用 MagicExploreSystem
module.exports = { MagicExploreSystem, MagicTrialSystem: MagicExploreSystem };
