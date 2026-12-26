// ============================================================
// 园艺花园系统 (GardenSystem.js) —— 16 品种 · 4 家族 × 4 稀有度
// ------------------------------------------------------------
// 虎纹弟弟(type=1)解锁。全屏花园场景 + 4×4 等距田畦(共16格)，每个土壤区块
// 的几何中心即"栽种点"(几何见 config.LAYOUT_GARDEN.grid)。
//   - 共享启动：解锁按"游戏天数"推进(GARDEN_CONFIG.PLOT_UNLOCK_DAYS)，首日即有1格
//   - 播种：消耗对应品种的种子({key:数量})；种子来自点击猫草(按 RARITY_WEIGHT 抽家族 Lv1)
//   - 生长：按品种稀有度 GROW_SECONDS_BY_RANK[rank-1] 秒成熟(基于时间戳，离线也生长)，
//     4 张阶段图按进度切换；稀有度越高越慢(Lv1 5分 → Lv4 12小时)
//   - 收获：固定产出该品种的「同名产物」(薄荷草→薄荷草、幽蓝菇→幽蓝菇) 入库(合成材料)
//     + 按当前产出折算的猫草分(有下限) + 概率返还同品种种子；
//     轮作(本格换家族)与满足阵型时产量 +1
//   - 阵型变异：田畦"阵型"(FORMATIONS：横/竖/斜/田字·同族四连)满足时，收获额外
//     概率掉落同家族 rank+1 的高级种子 —— 高级种子稀有度越高越难靠其他途径获取，
//     规模化播种的阵型变异是主要途径。
// 存档键 douyin_bzm_garden；首游时间戳 firstAt 一并存于此
// ------------------------------------------------------------
// 花园我拍板的几个点：
//   ① 生长全用时间戳算，不开定时器——关掉游戏也在长，离线回来直接收
//   ② 收获 = max(600, 当前CPS×20/16)×稀有度倍率（旧版固定 600，4 格时占当天产出 27%）
//   ③ 铃铛币只能提前开下一格，最多领先自然进度 2 格
//   ④ 离线最多积 4 轮，防止长时间不回来无限滚雪球
//   ⑤ 轮作/阵型各 +1，阵型命中还按概率掉 rank+1 种子
// ------------------------------------------------------------
// ============================================================
const { GARDEN_CONFIG } = require('./config');

const DAY_MS = 86400000;

// 品种索引(模块级，由 GARDEN_CONFIG.SPECIES 构建)
const SPECIES_BY_KEY = {};
GARDEN_CONFIG.SPECIES.forEach((s) => { SPECIES_BY_KEY[s.key] = s; });

class GardenSystem {
  constructor(gm) {
    this.gm = gm;
    this.state = {
      firstAt: 0,                                 // 首次游戏时间戳(天数据此计算)
      lastAt: 0,                                  // 上次存档时间戳(离线园艺加成结算用)
      seeds: {},                                  // { speciesKey: 种子数 }
      crops: {},                                  // { speciesKey: 收获数 } 合成材料库存(具名产物)
      found: {},                                  // { speciesKey: true } 图鉴：已获得过
      plots: new Array(GARDEN_CONFIG.PLOT_COUNT).fill(null), // null | { key, at }
      plotHistory: new Array(GARDEN_CONFIG.PLOT_COUNT).fill(null), // 每格上一茬家族(轮作判定)
    };
    GardenSystem._instance = this;
  }

  static get Instance() { return GardenSystem._instance || null; }
  static reset() { GardenSystem._instance = null; }

  fullReset() {
    this.state = {
      firstAt: 0, lastAt: 0, seeds: {}, crops: {}, found: {},
      plots: new Array(GARDEN_CONFIG.PLOT_COUNT).fill(null),
      plotHistory: new Array(GARDEN_CONFIG.PLOT_COUNT).fill(null),
      paidPlots: [],   // 用铃铛币提前开的格(下标)
    };
  }

  // 闭关转生：清空田块与当茬作物，保留种子/收获库存/图鉴/首游时间(按天解锁不回退)
  rebirthReset() {
    this.state.plots = new Array(GARDEN_CONFIG.PLOT_COUNT).fill(null);
    this.state.plotHistory = new Array(GARDEN_CONFIG.PLOT_COUNT).fill(null);
  }

  // ---------- 品种/家族查询 ----------
  species(key) { return SPECIES_BY_KEY[key] || null; }
  familyOf(key) {
    const sp = SPECIES_BY_KEY[key];
    if (!sp) return null;
    return GARDEN_CONFIG.FAMILIES.find((f) => f.id === sp.family) || null;
  }

  // ---------- 时间/解锁 ----------
  ensureFirstAt(now) {
    const t = now === undefined ? Date.now() : now;
    if (!this.state.firstAt) this.state.firstAt = t;
    return this.state.firstAt;
  }

  dayIndex(now) {
    if (!this.state.firstAt) return 0;
    const t = now === undefined ? Date.now() : now;
    return Math.max(0, Math.floor((t - this.state.firstAt) / DAY_MS));
  }

  unlocked() {
    if (this.gm && this.gm.godMode) return true;
    return !!(this.gm && this.gm.getCatCount(GARDEN_CONFIG.UNLOCK_TYPE) > 0);
  }

  unlockedPlotCount(now) {
    if (this.gm && this.gm.godMode) return GARDEN_CONFIG.PLOT_UNLOCK_DAYS.length;
    const day = this.dayIndex(now);
    let n = 0;
    for (const d of GARDEN_CONFIG.PLOT_UNLOCK_DAYS) if (day >= d) n++;
    // 铃铛币提前开的格：只能按顺序买，按"最远买到第几格"并进自然进度
    const paid = this.state.paidPlots || [];
    for (const i of paid) {
      if (i >= 0 && i + 1 > n) n = i + 1;
    }
    return Math.max(1, Math.min(GARDEN_CONFIG.PLOT_COUNT, n));
  }

  // 自然解锁到第几格(不把花钱买的算进去，用于判断"领先几格")
  naturalPlotCount(now) {
    if (this.gm && this.gm.godMode) return GARDEN_CONFIG.PLOT_UNLOCK_DAYS.length;
    const day = this.dayIndex(now);
    let n = 0;
    for (const d of GARDEN_CONFIG.PLOT_UNLOCK_DAYS) if (day >= d) n++;
    return Math.max(1, n);
  }

  // 某格提前解锁的价格(下标即第几格，0 号格免费)
  plotCoinPrice(i) {
    const table = GARDEN_CONFIG.PLOT_COIN_PRICE || [];
    return i >= 0 && i < table.length ? table[i] : 0;
  }

  // 铃铛币提前开田：只能开"下一格"，且最多领先自然进度 2 格。
  // 返回 { ok, reason, price, need }；reason: order(没按顺序) / lead(超前太多) / coins(币不够)
  canUnlockPlotByCoin(i, now) {
    const cur = this.unlockedPlotCount(now);
    if (i !== cur) return { ok: false, reason: 'order', price: 0, need: 0 };
    const nat = this.naturalPlotCount(now);
    const leadMax = GARDEN_CONFIG.PLOT_COIN_LEAD_MAX || 2;
    if ((cur + 1) - nat > leadMax) return { ok: false, reason: 'lead', price: 0, need: 0 };
    const price = this.plotCoinPrice(i);
    const coinSys = this.gm && this.gm.adCoinSys;
    const have = coinSys ? coinSys.getCoins() : 0;
    if (have < price) return { ok: false, reason: 'coins', price, need: price - have };
    return { ok: true, reason: '', price, need: 0 };
  }

  // 真扣币并开格：调用前先用 canUnlockPlotByCoin 判断并给确认
  unlockPlotByCoin(i, now) {
    const chk = this.canUnlockPlotByCoin(i, now);
    if (!chk.ok) return chk;
    const coinSys = this.gm && this.gm.adCoinSys;
    if (!coinSys || !coinSys.spend(chk.price)) {
      return { ok: false, reason: 'coins', price: chk.price, need: chk.price };
    }
    if (!this.state.paidPlots) this.state.paidPlots = [];
    this.state.paidPlots.push(i);
    if (this.gm && typeof this.gm.save === 'function') this.gm.save();
    return { ok: true, price: chk.price, plotCount: this.unlockedPlotCount(now) };
  }

  plotUnlockDay(i) {
    return i >= 0 && i < GARDEN_CONFIG.PLOT_UNLOCK_DAYS.length ? GARDEN_CONFIG.PLOT_UNLOCK_DAYS[i] : -1;
  }

  // 成熟时间按品种稀有度分档(Lv1 5分 / Lv2 30分 / Lv3 3小时 / Lv4 12小时)，再叠加研发/外观加速
  // 四档成熟时间（5分/30分/3小时/12小时）是按"一局能看见"排的：
  // Lv1 一局内能收一轮，Lv4 摆明是过夜作物；加速只除不加，免得研发把时间乘成负数。
  growSeconds(key) {
    const sp = SPECIES_BY_KEY[key];
    const byRank = GARDEN_CONFIG.GROW_SECONDS_BY_RANK;
    const base = sp && byRank && byRank[sp.rank - 1] ? byRank[sp.rank - 1] : GARDEN_CONFIG.GROW_SECONDS;
    const bonus = this.gm && this.gm.getTotalBonus ? this.gm.getTotalBonus('gardenGrowth') : 0;
    return base / (1 + bonus / 100);
  }

  // 外观/研发的变异率加成(绝对百分点)
  mutationBonus() {
    return this.gm && this.gm.getTotalBonus ? this.gm.getTotalBonus('mutationRate') : 0;
  }

  // ---------- 单格视图 ----------
  // 状态不靠定时器推，每次读都用 now 现算：切后台、关游戏再回来，成熟判定天然是对的，
  // 不用补一堆 setTimeout；UI 每帧调一次也不贵。
  plotView(i, now) {
    if (i >= this.unlockedPlotCount(now)) return 'locked';
    const p = this.state.plots[i];
    if (!p) return 'empty';
    const t = now === undefined ? Date.now() : now;
    return (t - p.at) / 1000 >= this.growSeconds(p.key) ? 'ready' : 'growing';
  }

  plotProgress(i, now) {
    const p = this.state.plots[i];
    if (!p) return 0;
    const t = now === undefined ? Date.now() : now;
    return Math.max(0, Math.min(1, (t - p.at) / 1000 / this.growSeconds(p.key)));
  }

  plotRemaining(i, now) {
    const p = this.state.plots[i];
    if (!p) return 0;
    const t = now === undefined ? Date.now() : now;
    return Math.max(0, Math.ceil((p.at + this.growSeconds(p.key) * 1000 - t) / 1000));
  }

  // 生长阶段 0..2(生长中) / 3(成熟)；未种植返回 -1
  plotStage(i, now) {
    const p = this.state.plots[i];
    if (!p) return -1;
    const prog = this.plotProgress(i, now);
    if (prog >= 1) return 3;
    return Math.min(2, Math.floor(prog * 3));
  }

  // ---------- 铃铛币加速(全园 / 单株) ----------
  // 全园加速：所有生长中的格子把种植时间整体前移 seconds 秒；已成熟的格子不动。
  // 返回本次实际加速到的格子数(0 表示没有可加速的作物，调用方不发奖)。
  // 已成熟的格子一律不动：加速对它们是浪费，还会把 at 改到未来，收获判定反而错乱。
  // 加速跨过成熟点时压到"刚好成熟前 1 毫秒"，让下一次收获仍按正常路径结算。
  speedUpAll(seconds) {
    const now = Date.now();
    const sec = Math.max(1, Math.floor(seconds || 0));
    let n = 0;
    for (let i = 0; i < this.state.plots.length; i++) {
      const p = this.state.plots[i];
      if (!p) continue;
      const grow = this.growSeconds(p.key);
      if ((now - p.at) / 1000 >= grow) continue; // 已成熟
      p.at -= sec * 1000;
      if ((now - p.at) / 1000 >= grow) p.at = now - Math.floor(grow * 1000) - 1;
      n++;
    }
    if (n > 0 && this.gm && this.gm.save) this.gm.save();
    return n;
  }

  // 单株催熟：把剩余时间最短的一株直接催熟；返回格子下标，-1 表示没有生长中的作物。
  instantMatureFirst() {
    const now = Date.now();
    let best = -1;
    let bestRem = Infinity;
    for (let i = 0; i < this.state.plots.length; i++) {
      if (this.plotView(i, now) !== 'growing') continue;
      const rem = this.plotRemaining(i, now);
      if (rem < bestRem) { bestRem = rem; best = i; }
    }
    if (best >= 0) {
      const p = this.state.plots[best];
      p.at = now - Math.floor(this.growSeconds(p.key) * 1000) - 1;
      if (this.gm && this.gm.save) this.gm.save();
    }
    return best;
  }

  // 稀有/变异种子直购：发 1 颗 Lv3/Lv4 种子(星砂糖/猫尾草等)，返回发放的品种定义
  grantRareSeed(r) {
    const rand = r || Math.random;
    const pool = GARDEN_CONFIG.SPECIES.filter((s) => s.rank >= 3);
    if (!pool.length) return null;
    const sp = pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
    this.state.seeds[sp.key] = (this.state.seeds[sp.key] || 0) + 1;
    if (this.gm && this.gm.save) this.gm.save();
    return sp;
  }

  // 该格当前种植的品种 key
  plotKey(i) {
    const p = this.state.plots[i];
    return p ? p.key : null;
  }

  // ---------- 阵型(变异条件) ----------
  // 返回覆盖下标 i 的、当前已满足的阵型中 prob 最高者；无则 null
  matchedFormation(i) {
    let best = null;
    for (const f of GARDEN_CONFIG.FORMATIONS) {
      for (const g of f.groups) {
        if (g.indexOf(i) < 0) continue;
        let fam = null;
        let ok = true;
        for (const c of g) {
          const p = this.state.plots[c];
          const sp = p ? SPECIES_BY_KEY[p.key] : null;
          if (!sp) { ok = false; break; }
          if (fam === null) fam = sp.family;
          else if (fam !== sp.family) { ok = false; break; }
        }
        if (ok && (!best || f.chance > best.chance)) {
          best = { id: f.id, name: f.name, chance: f.chance, family: fam, group: g };
        }
      }
    }
    return best;
  }

  // 当前所有"已满足"的阵型 id 列表(供 UI 高亮)
  activeFormationIds() {
    const ids = [];
    GARDEN_CONFIG.FORMATIONS.forEach((f) => {
      for (const g of f.groups) {
        let fam = null;
        let ok = true;
        for (const c of g) {
          const p = this.state.plots[c];
          const sp = p ? SPECIES_BY_KEY[p.key] : null;
          if (!sp) { ok = false; break; }
          if (fam === null) fam = sp.family;
          else if (fam !== sp.family) { ok = false; break; }
        }
        if (ok) { if (ids.indexOf(f.id) < 0) ids.push(f.id); break; }
      }
    });
    return ids;
  }

  // 该格若收获时的变异概率(含阵型加成与外观/研发加成)
  mutationChance(i) {
    const mf = this.matchedFormation(i);
    if (!mf) return 0;
    return GARDEN_CONFIG.MUTATION_CHANCE + mf.chance + this.mutationBonus() / 100;
  }

  // ---------- 种子 ----------
  seedCount(key) { return this.state.seeds[key] || 0; }
  totalSeedCount() {
    let n = 0;
    Object.keys(this.state.seeds).forEach((k) => { n += this.state.seeds[k]; });
    return n;
  }
  // 可播种的种子(有库存的品种)列表 [{key,name,family,rank,count}]
  seedList() {
    const out = [];
    GARDEN_CONFIG.SPECIES.forEach((s) => {
      const n = this.state.seeds[s.key] || 0;
      if (n > 0) out.push({ ...s, count: n });
    });
    return out;
  }

  // 随机掉落种子的品种：按 RARITY_WEIGHT 抽家族，取该家族 rank1
  seedDropKey(rand) {
    const r = rand === undefined ? Math.random : rand;
    const fams = GARDEN_CONFIG.FAMILIES;
    const w = GARDEN_CONFIG.RARITY_WEIGHT;
    const total = w.reduce((a, b) => a + b, 0);
    let x = r() * total;
    for (let i = 0; i < fams.length; i++) {
      x -= w[i];
      if (x < 0) return fams[i].species[0];
    }
    return fams[0].species[0];
  }

  // ---------- 播种 ----------
  // seedKey 缺省时自动挑一个有库存的种子；成功返回 true
  plant(i, seedKey) {
    if (this.plotView(i) !== 'empty') return false;
    let key = seedKey;
    if (!key) {
      const list = this.seedList();
      if (!list.length) return false;
      key = list[0].key;
    }
    if (!SPECIES_BY_KEY[key] || (this.state.seeds[key] || 0) <= 0) return false;
    this.state.seeds[key] -= 1;
    this.state.plots[i] = { key, at: Date.now() };
    this.state.found[key] = true;
    if (this.gm && this.gm.analytics) {
      this.gm.analytics.track('garden_plant', { key, plot: i });
    }
    return true;
  }

  // ---------- 收获 ----------
  // 单格收获的猫草：按当前产出折算。整座花园一轮全收≈20 秒当前产出，
  // 单格按 16 格摊薄；产出很低时走 HARVEST_SCORE 下限，避免早期比老版本更差。
  harvestScore(rank) {
    const cfg = GARDEN_CONFIG;
    // 口径统一：按加成后的有效每秒产出折算，和离线/乐园/交易保持一致
    const gm = this.gm;
    const cps = gm ? (gm.getEffectiveIncomePerSecond ? gm.getEffectiveIncomePerSecond()
      : (gm.getIncomePerSecond ? gm.getIncomePerSecond() : 0)) : 0;
    const cpsPart = Math.max(0, cps) * (cfg.HARVEST_CPS_SECONDS / cfg.PLOT_COUNT);
    const base = Math.max(cfg.HARVEST_SCORE, cpsPart);
    return Math.round(base * cfg.RANK_MULT[rank - 1]);
  }

  // 每格固定产出该品种的「同名产物」：薄荷草→薄荷草、幽蓝菇→幽蓝菇，绝不折算成通用代币。
  // 额外产量：轮作(本格上一茬不同家族)+ROTATION_BONUS；满足阵型+FORMATION_YIELD_BONUS。
  // 返回 { key, name, count, score, seedBack, newSeed, formation, rotation } 或 null
  harvest(i, rand) {
    if (this.plotView(i) !== 'ready') return null;
    const r = rand === undefined ? Math.random : rand;
    const p = this.state.plots[i];
    const sp = SPECIES_BY_KEY[p.key];
    if (!sp) { this.state.plots[i] = null; return null; }
    const fam = this.familyOf(p.key);
    const score = this.harvestScore(sp.rank);

    // 离线累计：这一格成熟后，人没回来它也会按成熟周期继续"长下一轮"，
    // 回来一次收掉多轮(上限 IDLE_HARVEST_MAX_ROUNDS 轮)，不让长时间离线白等。
    const growMs = this.growSeconds(p.key) * 1000;
    const idleRounds = Math.max(1, Math.min(
      GARDEN_CONFIG.IDLE_HARVEST_MAX_ROUNDS || 1,
      Math.floor((Date.now() - p.at) / growMs)
    ));

    // 轮作：本格上一茬是别的家族 → 额外 +1
    const lastFamily = this.state.plotHistory[i];
    const rotation = !!(lastFamily && lastFamily !== sp.family);
    // 阵型满足 → 收获额外 +1(与"掉落高级种子"并存)
    const mf = this.matchedFormation(i);
    let count = 1;
    if (rotation) count += GARDEN_CONFIG.ROTATION_BONUS || 0;
    if (mf) count += GARDEN_CONFIG.FORMATION_YIELD_BONUS || 0;
    count *= idleRounds;

    // 同名产物入库：花园本地库存 + 外观系统材料栏(供逐品种配方消耗)
    this.state.crops[p.key] = (this.state.crops[p.key] || 0) + count;
    this.syncMaterial(p.key, count);
    this.state.found[p.key] = true;
    this.state.plotHistory[i] = sp.family;

    // 返还同品种种子
    const seedBack = r() < GARDEN_CONFIG.HARVEST_SEED_CHANCE;
    if (seedBack) this.state.seeds[p.key] = (this.state.seeds[p.key] || 0) + 1;

    // 阵型变异：掉落同族 rank+1 高级种子(rank4 已满级不再变异)
    let newSeed = null;
    let formation = null;
    if (mf) {
      formation = mf.name;
      if (sp.rank < 4 && r() < this.mutationChance(i)) {
        newSeed = fam ? fam.species[sp.rank] : null;
        if (newSeed) this.state.seeds[newSeed] = (this.state.seeds[newSeed] || 0) + 1;
      }
    }

    this.state.plots[i] = null;

    if (this.gm) {
      this.gm.score += score * idleRounds;
      if (this.gm.events) this.gm.events.emit('scoreChanged', this.gm.score);
      if (this.gm.analytics) {
        this.gm.analytics.track('garden_harvest', {
          key: p.key, rank: sp.rank, count, rotation, mutation: !!newSeed,
        });
      }
    }
    return {
      key: p.key, name: sp.name, family: sp.family, rank: sp.rank, count,
      score: score * idleRounds, rounds: idleRounds,
      seedBack, newSeed, formation, rotation,
    };
  }

  // 作物同步给外观系统材料栏(合成材料)
  syncMaterial(key, n) {
    if (this.gm && this.gm.cosmeticSys && this.gm.cosmeticSys.addMaterial) {
      this.gm.cosmeticSys.addMaterial(key, n);
    }
  }

  // 某品种作物库存(合成配方按品种精确扣减用)
  getCropCount(key) { return this.state.crops[key] || 0; }

  // 已收获的具名产物清单 [{ key, name, family, rank, icon, count }](产物仓 UI 用)
  cropList() {
    const out = [];
    GARDEN_CONFIG.SPECIES.forEach((s) => {
      const n = this.state.crops[s.key] || 0;
      if (n > 0) out.push({ key: s.key, name: s.name, family: s.family, rank: s.rank, icon: s.img, count: n });
    });
    return out;
  }

  totalCropCount() {
    let n = 0;
    Object.keys(this.state.crops).forEach((k) => { n += this.state.crops[k] || 0; });
    return n;
  }

  // 该格此时播种某品种是否会触发轮作加成(换家族)
  rotationReady(i, key) {
    const sp = SPECIES_BY_KEY[key];
    const lastFamily = this.state.plotHistory[i];
    return !!(sp && lastFamily && lastFamily !== sp.family);
  }

  // 消耗指定品种作物 n 个，并同步扣减外观系统材料栏
  consumeCrop(key, n, cosmeticSys) {
    const need = Math.floor(n || 0);
    if (need <= 0) return true;
    if ((this.state.crops[key] || 0) < need) return false;
    this.state.crops[key] -= need;
    if (cosmeticSys && cosmeticSys.removeMaterial) cosmeticSys.removeMaterial(key, need);
    return true;
  }

  // 消耗指定品种种子 n 粒(交易市场支付用)
  removeSeed(key, n) {
    const need = Math.floor(n || 0);
    if (need <= 0) return true;
    if ((this.state.seeds[key] || 0) < need) return false;
    this.state.seeds[key] -= need;
    return true;
  }

  // 直接发放作物(交易市场换回用)，同步到外观系统材料栏
  addCrop(key, n) {
    const add = Math.floor(n || 0);
    if (add <= 0 || !SPECIES_BY_KEY[key]) return 0;
    this.state.crops[key] = (this.state.crops[key] || 0) + add;
    this.syncMaterial(key, add);
    if (this.gm && this.gm.save) this.gm.save();
    return add;
  }

  // 种子转化：任意 N 颗种子 → 1 颗指定家族 Lv1 种子(定向补齐某族)
  // 消耗优先从库存最多的品种扣，避免卡住玩家唯一的高级种子
  convertSeeds(familyId) {
    const fam = GARDEN_CONFIG.FAMILIES.find((f) => f.id === familyId);
    if (!fam) return { ok: false, reason: '家族不存在' };
    const cost = GARDEN_CONFIG.SEED_CONVERT_COST || 4;
    if (this.totalSeedCount() < cost) return { ok: false, reason: '种子不足' };
    const target = fam.species[0];
    let left = cost;
    this.seedList().sort((a, b) => b.count - a.count).forEach((s) => {
      if (left <= 0) return;
      const take = Math.min(left, s.count);
      this.state.seeds[s.key] -= take;
      left -= take;
    });
    this.state.seeds[target] = (this.state.seeds[target] || 0) + 1;
    if (this.gm && this.gm.save) this.gm.save();
    const sp = SPECIES_BY_KEY[target];
    return { ok: true, key: target, name: sp ? sp.name : target };
  }

  // ---------- 点击猫草掉种子(仅花园已解锁) ----------
  onCollectClick(rand) {
    if (!this.unlocked()) return null;
    const r = rand === undefined ? Math.random : rand;
    if (r() < GARDEN_CONFIG.SEED_DROP_CHANCE) {
      const key = this.seedDropKey(r);
      this.state.seeds[key] = (this.state.seeds[key] || 0) + 1;
      return key;
    }
    return null;
  }

  // ---------- 发放种子 ----------
  // n 为数字：随机(按稀有度权重)发放 n 粒 Lv1 种子；也可传 { speciesKey: 数量 }
  addSeed(n) {
    let added = 0;
    if (n && typeof n === 'object') {
      Object.keys(n).forEach((k) => {
        const c = Math.floor(n[k]);
        if (SPECIES_BY_KEY[k] && c > 0) { this.state.seeds[k] = (this.state.seeds[k] || 0) + c; added += c; }
      });
    } else {
      const c = Math.floor(n || 0);
      for (let i = 0; i < c; i++) {
        const k = this.seedDropKey();
        this.state.seeds[k] = (this.state.seeds[k] || 0) + 1;
        added++;
      }
    }
    if (added > 0 && this.gm && this.gm.save) this.gm.save();
    return added;
  }

  // ---------- 图鉴 ----------
  discovered(key) { return !!this.state.found[key]; }
  discoveredCount() {
    let n = 0;
    GARDEN_CONFIG.SPECIES.forEach((s) => { if (this.state.found[s.key]) n++; });
    return n;
  }

  // ---------- 存档 ----------
  getSaveState() {
    this.state.lastAt = Date.now();
    return {
      firstAt: this.state.firstAt,
      lastAt: this.state.lastAt,
      seeds: { ...this.state.seeds },
      crops: { ...this.state.crops },
      found: { ...this.state.found },
      plots: this.state.plots.map((p) => (p ? { key: p.key, at: p.at } : null)),
      plotHistory: this.state.plotHistory.slice(),
      paidPlots: (this.state.paidPlots || []).slice(),
    };
  }

  setLoadedState(s) {
    if (!s || typeof s !== 'object') return;
    if (isFinite(s.firstAt) && s.firstAt > 0) this.state.firstAt = s.firstAt;
    // 离线园艺：按离线时长 × 天赋加成，把田块的生长起点往前挪(只加速离线时段)
    const prevAt = isFinite(s.lastAt) && s.lastAt > 0 ? s.lastAt : 0;
    const now = Date.now();
    this.state.lastAt = now;
    // 种子：旧版为数字(普通猫草种子)，兼容迁移为该家族 Lv1
    if (typeof s.seeds === 'number') {
      const n = Math.floor(s.seeds);
      if (n > 0) this.state.seeds[GARDEN_CONFIG.FAMILIES[0].species[0]] = n;
    } else if (s.seeds && typeof s.seeds === 'object') {
      Object.keys(s.seeds).forEach((k) => {
        const n = Math.floor(s.seeds[k]);
        if (SPECIES_BY_KEY[k] && n > 0) this.state.seeds[k] = n;
      });
    }
    ['crops', 'found'].forEach((f) => {
      if (s[f] && typeof s[f] === 'object') {
        Object.keys(s[f]).forEach((k) => {
          if (SPECIES_BY_KEY[k]) {
            const n = f === 'found' ? !!s[f][k] : Math.floor(s[f][k]);
            if (n) this.state[f][k] = n;
          }
        });
      }
    });
    if (Array.isArray(s.plots)) {
      for (let i = 0; i < GARDEN_CONFIG.PLOT_COUNT; i++) {
        const p = s.plots[i];
        if (!p) continue;
        // 旧版 {at, variant}：variant 已归档，统一迁移为该家族 Lv1
        const key = SPECIES_BY_KEY[p.key] ? p.key : GARDEN_CONFIG.FAMILIES[0].species[0];
        if (isFinite(p.at) && p.at > 0) this.state.plots[i] = { key, at: p.at };
      }
    }
    // 轮作历史(旧存档无此键 → 保持 null，不影响收获)
    if (Array.isArray(s.plotHistory)) {
      for (let i = 0; i < GARDEN_CONFIG.PLOT_COUNT; i++) {
        const fam = s.plotHistory[i];
        if (GARDEN_CONFIG.FAMILIES.some((f) => f.id === fam)) this.state.plotHistory[i] = fam;
      }
    }
    // 铃铛币提前开的格(旧存档没有 → 空数组，不影响自然解锁)
    if (Array.isArray(s.paidPlots)) {
      this.state.paidPlots = s.paidPlots.filter((i) => i >= 0 && i < GARDEN_CONFIG.PLOT_COUNT);
    }
    // 离线园艺只把"离线那段时间"×加成往前挪，不是把整块地的 at 重置：
    // 把 at 直接改成 now−grow 的话，在线种的那茬也会被当成离线，白送一整轮。
    // 离线园艺加成：田块载入后再统一提前生长起点
    if (prevAt > 0 && now - prevAt > 60000) {
      const bonus = (this.gm && this.gm.getTotalBonus) ? this.gm.getTotalBonus('offlineGarden') : 0;
      if (bonus > 0) {
        const extraMs = (now - prevAt) * (bonus / 100);
        this.state.plots.forEach((p) => { if (p && p.at) p.at -= extraMs; });
      }
    }
  }
}

module.exports = { GardenSystem, SPECIES_BY_KEY };
