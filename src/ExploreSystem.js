// ============================================================
// 探索系统 (ExploreSystem.js)
// ------------------------------------------------------------
// 狸花哥哥(type=3)解锁后，可外派猫咪外出探索：
//   - 随机探索 EXPLORE_CONFIG.MIN~MAX_DURATION 秒(10分钟~4小时)后回归
//   - 奖励猫薄荷 = 当前产出 × 折算秒数 × (1+log10(1+狸花数))
//     · 基础折算短途 30 秒、长途 40 秒；中期狸花系数约 3 倍，实际约 90~120 秒当前产出
//     · 与狸花数量正相关但对数级(千只仅约4倍)，后期数量爆炸也不失衡
//   - 拥有宇航喵(type=4)后，每次有 MINERAL_CHANCE 概率额外带回喵星矿物值
// 状态基于现实时间戳(endAt)，离线同样计时；存档键 douyin_bzm_explore
// ============================================================
const { EXPLORE_CONFIG } = require('./config');

class ExploreSystem {
  constructor(gm) {
    this.gm = gm;
    // endAt=0 表示无进行中探索；lihua=派出时狸花数量快照；hasMineral=派出时是否roll中矿物
    this.state = { endAt: 0, duration: 0, lihua: 0, hasMineral: false };
    ExploreSystem._instance = this;
  }

  static get Instance() { return ExploreSystem._instance || null; }
  static reset() { if (ExploreSystem._instance) ExploreSystem._instance.fullReset(); ExploreSystem._instance = null; }

  fullReset() { this.state = { endAt: 0, duration: 0, lihua: 0, hasMineral: false }; }

  unlocked() { return !!(this.gm && this.gm.getCatCount(EXPLORE_CONFIG.UNLOCK_TYPE) > 0); }

  _now() { return Date.now(); }
  isActive() { return this.state.endAt > 0 && this._now() < this.state.endAt; }
  isDone() { return this.state.endAt > 0 && this._now() >= this.state.endAt; }
  getRemaining() { return Math.max(0, Math.ceil((this.state.endAt - this._now()) / 1000)); }

  // 狸花数量系数：1+log10(1+N) —— 1只≈1.30，10只≈2.04，1000只≈4.0
  static lihuaMult(n) { return 1 + Math.log10(1 + Math.max(0, n)); }

  // 行程折算成"当前产出秒数"：短途 30 秒，长途 40 秒，中间按行程进度平滑过渡。
  // 乘上狸花对数系数后，中期实际约 90~120 秒；长途绝对猫草更多，但不会随时长翻倍。
  static tripRewardSeconds(duration) {
    const cfg = EXPLORE_CONFIG;
    const span = Math.max(1, cfg.MAX_DURATION - cfg.MIN_DURATION);
    const p = Math.min(1, Math.max(0, (duration - cfg.MIN_DURATION) / span));
    return cfg.REWARD_SECONDS_MIN + (cfg.REWARD_SECONDS_MAX - cfg.REWARD_SECONDS_MIN) * p;
  }

  // 派出探索；rand 可注入(测试用)，默认 Math.random
  start(rand) {
    if (!this.unlocked() || this.state.endAt > 0) return false;
    const r = rand === undefined ? Math.random : rand;
    const cfg = EXPLORE_CONFIG;
    const duration = Math.round(cfg.MIN_DURATION + r() * (cfg.MAX_DURATION - cfg.MIN_DURATION));
    const lihua = this.gm.getCatCount(cfg.UNLOCK_TYPE);
    const hasMineral = this.gm.getCatCount(cfg.ASTRO_TYPE) > 0 && r() < cfg.MINERAL_CHANCE;
    this.state = { endAt: this._now() + duration * 1000, duration, lihua, hasMineral };
    return true;
  }

  // 立即归队(看广告/花铃铛币)：把结束时间拉到当前，奖励仍按原行程计算，不额外打折
  finishNow() {
    if (!this.isActive()) return false;
    this.state.endAt = this._now();
    if (this.gm && this.gm.save) this.gm.save();
    return true;
  }

  // 当前探索的奖励(进行中=预计，完成后=应发)
  computeReward() {
    const cfg = EXPLORE_CONFIG;
    const mins = this.state.duration / 60;
    const mult = ExploreSystem.lihuaMult(this.state.lihua);
    // 口径统一：按加成后的有效每秒产出折算，和离线/乐园/交易保持一致
    const gm = this.gm;
    const cps = gm ? (gm.getEffectiveIncomePerSecond ? gm.getEffectiveIncomePerSecond()
      : (gm.getIncomePerSecond ? gm.getIncomePerSecond() : 0)) : 0;
    const secs = ExploreSystem.tripRewardSeconds(this.state.duration);
    return {
      score: Math.round(Math.max(0, cps) * secs * mult),
      mineral: this.state.hasMineral ? Math.round(mins * cfg.MINERAL_PER_MIN * mult) : 0,
    };
  }

  // 领取奖励：仅完成后有效；返回 { score, mineral, cosmetic } 或 null
  claim() {
    if (!this.isDone()) return null;
    const reward = this.computeReward();
    if (this.gm) {
      this.gm.score += reward.score;
      this.gm.events.emit('scoreChanged', this.gm.score);
    }
    if (reward.mineral > 0) {
      const { MineralSystem } = require('./MineralSystem');
      const ms = MineralSystem.Instance;
      if (ms) ms.grantLayerOre(reward.mineral);
    }
    // 外观掉落：探索完成后 15% 概率掉落一个随机外观(仅source='explore'的)
    reward.cosmetic = null;
    const r = Math.random;
    if (r() < 0.15) {
      const { COSMETIC_ITEMS } = require('./config');
      const drops = COSMETIC_ITEMS.filter((c) => c.source === 'explore');
      if (drops.length > 0 && this.gm && this.gm.cosmeticSys) {
        // 按品质权重(common 70%, rare 30%)
        const weighted = [];
        drops.forEach((c) => {
          const w = c.rarity === 'rare' ? 3 : 7;
          for (let i = 0; i < w; i++) weighted.push(c);
        });
        const drop = weighted[Math.floor(r() * weighted.length)];
        this.gm.cosmeticSys.addCosmetic(drop.id, 1);
        reward.cosmetic = drop;
      }
    }
    // 全局加成：外观 + 研发(探索奖励 +%)
    const exploreBonus = this.gm ? this.gm.getTotalBonus('exploreReward') : 0;
    if (exploreBonus > 0) {
      const bonusScore = Math.round(reward.score * exploreBonus / 100);
      if (bonusScore > 0 && this.gm) {
        this.gm.score += bonusScore;
        this.gm.events.emit('scoreChanged', this.gm.score);
        reward.score += bonusScore;
      }
    }
    this.state = { endAt: 0, duration: 0, lihua: 0, hasMineral: false };
    return reward;
  }

  // --- 存档支持 ---
  getSaveState() { return { ...this.state }; }
  setLoadedState(s) {
    if (!s || !isFinite(s.endAt) || s.endAt <= 0) return;
    this.state = {
      endAt: s.endAt,
      duration: isFinite(s.duration) ? s.duration : 0,
      lihua: isFinite(s.lihua) ? s.lihua : 0,
      hasMineral: !!s.hasMineral,
    };
  }
}

module.exports = { ExploreSystem };
