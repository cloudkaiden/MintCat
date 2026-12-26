// ============================================================
// 喵星球乐园 (ParkSystem.js) —— 一周目最后一战：游园会
// ------------------------------------------------------------
// 乐园是"小游戏大厅"：洞洞猫(手速) / 记忆翻牌(记忆) / 星屑接接乐(反应)，
// 以及魔法学院专属的魔法转盘(完成魔法转生后开放)。
//
// 规则：
//   · 每天每种游戏首次免费；之后每次消耗 PARK_GAMES[].cost 猫草
//   · 一局固定 PARK_CONFIG.ROUND_SECONDS 秒
//   · 结算以「1 分钟资源产出」为基准，按得分折算成 40s ~ 1min20s 的时间货币，
//     再用交易系统的估值口径随机换一种已解锁资源发放
//   · 结算时额外有 PARK_CONFIG.BUFF_CHANCE 概率获得一条来访猫同款限时加成
//   · 每种游戏首次通关额外发 FIRST_CLEAR_MINERAL 原矿 + FIRST_CLEAR_SEED 种子
//   · 记录每种游戏的历史最高分与总游玩次数
// 存档键：PARK_CONFIG.SAVE_KEY (douyin_bzm_park)
// 数值：src/config.js 的 PARK_GAMES；UI 见 src/scenes/outer/parkPanel.js
// ============================================================
const { PARK_CONFIG, PARK_GAMES, CAT_VISIT_REWARDS, VISIT_REWARD_META } = require('./config');
const { storage } = require('./platform');

let _instance = null;

class ParkSystem {
  constructor(gm) {
    if (_instance) return _instance;
    _instance = this;
    this.gm = gm;
    this.state = {
      day: '',            // 免费次数所属本地日期 YYYY-MM-DD
      free: {},           // gameId -> 今日已用免费次数
      extra: 0,           // 今日加购的额外免费次数(看广告/花铃铛币，任一游戏通用)
      best: {},           // gameId -> 历史最高分
      firstClear: {},     // gameId -> true 首次通关已发
      plays: {},          // gameId -> 累计游玩次数
    };
  }

  static get Instance() { return _instance || null; }
  static reset() {
    if (_instance) _instance.fullReset();
    _instance = null;
  }

  // ============ 基础查询 ============

  game(id) { return PARK_GAMES.find((g) => g.id === id) || null; }
  games() { return PARK_GAMES; }

  // 本地日期 YYYY-MM-DD
  today(ts) {
    const d = ts ? new Date(ts) : new Date();
    const m = d.getMonth() + 1;
    const day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }

  // 跨天刷新免费次数(读档/启动后首次访问时调用)
  refresh(ts) {
    const t = this.today(ts);
    if (this.state.day === t) return false;
    this.state.day = t;
    this.state.free = {};
    this.state.extra = 0;
    this.save();
    return true;
  }

  // 今日剩余免费次数 = 每种游戏每天 1 次(按 id 计) + 加购次数(任一游戏通用)
  freeLeft(id) {
    this.refresh();
    const used = this.state.free[id] || 0;
    return Math.max(0, PARK_CONFIG.FREE_PER_GAME_DAY - used) + Math.max(0, this.state.extra || 0);
  }

  isFree(id) { return this.freeLeft(id) > 0; }

  // 加次(看广告/花铃铛币)：今日额外获得 1 次免费游玩(任一游戏通用)
  grantExtraPlay() {
    this.refresh();
    this.state.extra = Math.max(0, Math.floor(this.state.extra || 0)) + 1;
    this.save();
    return this.state.extra;
  }

  // 剩余加购次数(给 UI 展示)
  extraLeft() { this.refresh(); return Math.max(0, Math.floor(this.state.extra || 0)); }

  best(id) { return this.state.best[id] || 0; }
  isFirstClear(id) { return !!this.state.firstClear[id]; }
  plays(id) { return this.state.plays[id] || 0; }

  // 阵营/进度门控：可玩返回 null，否则返回提示文案
  gateLock(game) {
    if (!game || !game.gate) return null;
    if (game.gate === 'magic_gate') return this._basementLockText();
    if (game.gate === 'magic') {
      const rs = this.gm && this.gm.rebirthSys;
      if (rs && typeof rs.currentWorld === 'function' && rs.currentWorld() === 'magic') return null;
      return '魔法学院专属玩法，完成魔法研习后开放';
    }
    return '暂未开放';
  }

  // 秘密地下室门禁：
  //   · 一周目(还没转生过)：门锁着，提示要到下一周目才开
  //   · 第二周目起：门开了，进地下室和魔法喵对话即可解锁魔法世界
  //   · 已在魔法阵营 / 已解锁魔法世界 / 调试模式：常驻开放
  _basementLockText() {
    const { MAGIC_CONFIG } = require('./config');
    const gm = this.gm;
    if (!gm) return MAGIC_CONFIG.BASEMENT_LOCK_NEXT;
    if (gm.godMode) return null;
    const rb = gm.rebirthSys;
    if (rb && typeof rb.currentWorld === 'function' && rb.currentWorld() === 'magic') return null;
    if (rb && typeof rb.isMagicWorldUnlocked === 'function' && rb.isMagicWorldUnlocked()) return null;
    const reb = rb && typeof rb.getRebirths === 'function' ? rb.getRebirths() : 0;
    if (reb < 1) return MAGIC_CONFIG.BASEMENT_LOCK_NEXT;
    return null;
  }

  // 入场费：动态 30 秒猫草产出（每日首次免费；随玩家产出自然成长）
  entryCost() {
    const gm = this.gm;
    // 口径统一：按加成后的有效每秒产出折算入场费
    const perSec = gm ? (gm.getEffectiveIncomePerSecond ? gm.getEffectiveIncomePerSecond()
      : (gm.getIncomePerSecond ? gm.getIncomePerSecond() : 0)) : 0;
    return Math.max(1, Math.round((perSec || 0) * (PARK_CONFIG.ENTRY_SECONDS || 30)));
  }

  // 报价：给 UI 展示用
  quote(id) {
    const g = this.game(id);
    if (!g) return null;
    const free = this.isFree(id);
    const gate = this.gateLock(g);
    const gm = this.gm;
    const cost = free ? 0 : this.entryCost();
    return {
      id,
      free,
      cost,
      affordable: free || !!(gm && gm.score >= cost),
      locked: !!gate,
      lockText: gate || '',
    };
  }

  // ============ 开局 / 结算 ============

  // 开始一局：免费次数用完则扣猫草。
  // 返回 { ok:true, free, cost, game, duration } 或 { ok:false, reason, ... }
  begin(id) {
    const g = this.game(id);
    if (!g) return { ok: false, reason: 'nodef' };
    const gate = this.gateLock(g);
    if (gate) return { ok: false, reason: 'gate', text: gate };
    // 秘密地下室是魔法转生入口，不按小游戏流程开局(无论是否已解锁)
    if (g.gate) return { ok: false, reason: 'gate', text: '特殊摊位，请在入口界面操作' };
    this.refresh();

    const dailyLeft = Math.max(0, PARK_CONFIG.FREE_PER_GAME_DAY - (this.state.free[id] || 0));
    const free = dailyLeft > 0 || (this.state.extra || 0) > 0;
    const cost = free ? 0 : this.entryCost();
    const gm = this.gm;
    if (cost > 0) {
      if (!gm || gm.score < cost) return { ok: false, reason: 'poor', cost };
      gm.score -= cost;
      gm.events.emit('scoreChanged', gm.score);
    }
    if (free) {
      if (dailyLeft > 0) this.state.free[id] = (this.state.free[id] || 0) + 1;
      else this.state.extra = Math.max(0, (this.state.extra || 0) - 1);
    }
    this.save();
    return { ok: true, free, cost, game: g, duration: g.duration };
  }

  // 结算：得分 → 时间货币 → 随机资源 (+ 概率 buff) + 记录最高分/首次通关
  // 返回结果对象(供 UI 展示)
  settle(id, score) {
    const g = this.game(id);
    if (!g) return null;
    score = Math.max(0, Math.floor(score || 0));
    const first = !this.state.firstClear[id];

    // 1) 得分映射到 40s~80s 的时间货币（满分取 maxScore），再 ±jitter 浮动
    const range = PARK_CONFIG.REWARD_SECONDS || [40, 80];
    const maxScore = Math.max(1, g.maxScore || 1);
    const ratio = Math.min(1, score / maxScore);
    const jitter = Number(PARK_CONFIG.REWARD_JITTER) || 0;
    // 魔法学院机制加成「游乐园加成」：结算的时间货币按百分点放大(0 时不改变任何行为)
    const parkBonus = (this.gm && this.gm.getTotalBonus) ? Math.max(0, this.gm.getTotalBonus('parkBonus')) : 0;
    const secs = (range[0] + (range[1] - range[0]) * ratio) * (1 + (Math.random() * 2 - 1) * jitter)
      * (1 + parkBonus / 100);

    // 2) 随机资源（复用交易系统的时间货币估值与发放口径）
    const gain = this._grantRandomReward(secs);

    // 3) 概率追加一条来访猫同款限时加成
    const buff = Math.random() < (PARK_CONFIG.BUFF_CHANCE || 0) ? this._grantRandomBuff() : null;

    // 4) 首次通关额外奖励
    let firstMineral = 0;
    let firstSeed = 0;
    if (first) {
      firstMineral = PARK_CONFIG.FIRST_CLEAR_MINERAL;
      firstSeed = PARK_CONFIG.FIRST_CLEAR_SEED;
      this._grantMineral(firstMineral);
      this._grantSeed(firstSeed);
      this.state.firstClear[id] = true;
    }

    const prevBest = this.best(id);
    const isBest = score > prevBest;
    if (isBest) this.state.best[id] = score;
    this.state.plays[id] = this.plays(id) + 1;
    this.save();

    const rewards = [];
    if (gain) {
      rewards.push({
        type: 'resource', kind: gain.kind, name: gain.name, icon: gain.icon,
        amount: gain.amount, text: '· ' + gain.name + ' +' + gain.amount,
      });
    }
    if (buff) {
      rewards.push({
        type: 'buff', name: buff.name, value: buff.value, dur: buff.dur,
        text: '★ ' + buff.name + ' · ' + buff.label + ' +' + buff.value + '% · '
          + Math.round(buff.dur / 60) + '分钟',
      });
    }
    if (firstMineral > 0) {
      rewards.push({
        type: 'firstMineral', amount: firstMineral, text: '★ 首次通关原矿 +' + firstMineral,
      });
    }
    if (firstSeed > 0) {
      rewards.push({
        type: 'firstSeed', amount: firstSeed, text: '★ 首次通关种子 +' + firstSeed,
      });
    }

    return {
      gameId: id,
      name: g.name,
      score,
      secs: Math.round(secs),
      best: this.best(id),
      prevBest,
      isBest,
      first,
      rewards,
    };
  }

  // 按时间价值随机发放一份资源；交易系统不可用时兜底发猫草
  _grantRandomReward(secs) {
    const ts = this.gm && this.gm.tradeSys;
    if (ts && typeof ts.grantRandomResource === 'function') {
      const d = ts.grantRandomResource(secs);
      if (d) return d;
    }
    const gm = this.gm;
    if (!gm) return null;
    // 口径统一：兜底发猫草也按有效每秒产出折算
    const income = gm.getEffectiveIncomePerSecond ? gm.getEffectiveIncomePerSecond()
      : (gm.getIncomePerSecond ? gm.getIncomePerSecond() : 0);
    const amount = Math.max(1, Math.round(Math.max(1, income) * secs));
    gm.score += amount;
    if (gm.events) gm.events.emit('scoreChanged', gm.score);
    return { kind: 'catgrass', key: '', amount, name: '猫草', icon: '🌿' };
  }

  // 来访猫同款限时加成（scoreRate / clickValue / synthSpeed），排除一次性猫草
  // 返回 { name, kind, value, dur, label }
  _grantRandomBuff() {
    const list = [];
    Object.keys(CAT_VISIT_REWARDS).forEach((k) => {
      const c = CAT_VISIT_REWARDS[k];
      if (c && c.kind && c.kind !== 'grass') list.push(c);
    });
    if (!list.length) return null;
    const cfg = list[Math.floor(Math.random() * list.length)];
    const meta = VISIT_REWARD_META[cfg.kind];
    if (!meta || !meta.buff) return null;
    if (this.gm && this.gm.buffSys) {
      this.gm.buffSys.add(meta.buff, cfg.value, cfg.dur || 300, cfg.name, meta.label);
    }
    return { name: cfg.name, kind: cfg.kind, value: cfg.value, dur: cfg.dur || 300, label: meta.label };
  }

  _grantMineral(n) {
    const { MineralSystem } = require('./MineralSystem');
    const ms = MineralSystem.Instance;
    if (!ms) return;
    ms.grantLayerOre(n);
  }

  _grantSeed(n) {
    const { GardenSystem } = require('./GardenSystem');
    const gs = GardenSystem.Instance;
    if (gs && typeof gs.addSeed === 'function') gs.addSeed(n);
  }

  // ============ 存档 ============

  getSaveData() {
    return {
      day: this.state.day,
      free: { ...this.state.free },
      extra: Math.max(0, Math.floor(this.state.extra || 0)),
      best: { ...this.state.best },
      firstClear: { ...this.state.firstClear },
      plays: { ...this.state.plays },
    };
  }

  loadSaveData(data) {
    if (!data) return;
    this.state.day = typeof data.day === 'string' ? data.day : '';
    this.state.free = data.free && typeof data.free === 'object' ? { ...data.free } : {};
    this.state.extra = Math.max(0, Math.floor(Number(data.extra) || 0));
    this.state.best = data.best && typeof data.best === 'object' ? { ...data.best } : {};
    this.state.firstClear = data.firstClear && typeof data.firstClear === 'object' ? { ...data.firstClear } : {};
    this.state.plays = data.plays && typeof data.plays === 'object' ? { ...data.plays } : {};
  }

  load() {
    try {
      if (storage.available) {
        const raw = storage.getItem(PARK_CONFIG.SAVE_KEY);
        if (raw) this.loadSaveData(JSON.parse(raw));
      }
    } catch (e) { /* 忽略损坏数据 */ }
  }

  save() {
    try {
      if (storage.available) {
        storage.setItem(PARK_CONFIG.SAVE_KEY, JSON.stringify(this.getSaveData()));
      }
    } catch (e) { /* 忽略存储异常 */ }
  }

  fullReset() {
    this.state = { day: '', free: {}, extra: 0, best: {}, firstClear: {}, plays: {} };
    try {
      if (storage.available) storage.removeItem(PARK_CONFIG.SAVE_KEY);
    } catch (e) { /* 忽略 */ }
  }
}

module.exports = { ParkSystem };
