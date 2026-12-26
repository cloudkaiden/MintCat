// ============================================================
// 主场景 (MainScene.js) —— 对齐 Unity SampleScene
// ------------------------------------------------------------
// 本文件只保留「生命周期 / 输入分发 / 帧循环」：constructor、enter、exit、update、draw、
// handleTouch / handleTouchMove / handleTouchEnd 及少数跨域协调辅助方法。
// 具体功能域已拆到同目录 ./main/*，在文件末尾以混入方式挂到 MainScene.prototype：
//   drawUtils        通用绘制/文本工具      homeView        庭院/围栏/主猫/分数/入口按钮
//   tutorialStory    新手教程/解锁剧情/成就弹窗  devTools     截图/重置/godMode
//   gardenPanel      花园(园艺)            dailyPanel      每日签到/离线收益
//   achievementPanel 成就面板              explorePanel    探索(太空)
//   catalogPanel     图鉴                  researchPanel   研发面板
//   rebirthPanel     转生                  cosmeticPanel   外观/合成
//   celebratePanel   庆祝动效/摆件放置/广告领奖
// 绘制顺序：背景 → 分数 → 猫按钮 → 主猫 → 重置按钮 → 火箭 → 飘字 → 提示 → 弹窗/面板(最上层)。
// 教程：首次进入或重置后(tutorialDone=false)启动，3条文案依次弹出，
//       期间禁用其他交互，每条至少停留 minDuration 秒才可点击进入下一条。
// 调参指引：位置/尺寸/颜色/文案 在 src/config.js 调整。
// ============================================================

const { COLORS, LAYOUT, LAYOUT_ENTRIES, LAYOUT_PLACEHOLDER, CELEBRATE, UNLOCK_CHAIN, LAYOUT_BAG_TIP, LAYOUT_RESEARCH, HOME_PAN, fontPx, ENABLE_DEV_TOOLS, LAYOUT_SETTINGS } = require('../config');
const { fmtScore, lerp } = require('../format');
const { hitRect } = require('../input');
const { GameManager } = require('../GameManager');
const { ExploreSystem } = require('../ExploreSystem');
const { GardenSystem } = require('../GardenSystem');
const { RewardFx } = require('../RewardFx');
const { FONT_TABLE } = require('../assets');
const { drawGuide } = require('../GuideSystem');
const platform = require('../platform');
const tapGuard = require('../tapGuard');
const {
  drawFactionTutorial, openFactionTutorial, handleFactionTutorialTouch,
  drawFactionContract, openFactionContract, handleFactionContractTouch,
} = require('./main/factionNpc');

class MainScene {
  constructor(switchScene) {
    this.switchScene = switchScene; // (sceneName) => void
    this.gm = GameManager.Instance;
    this.displayed = this.gm.score;   // 平滑显示分数
    this.bounceT = -1;                // 弹跳计时，-1 表示未激活
    this.popup = { active: false, amount: 0, t: 0 }; // 飘字状态
    this.tip = { active: false, text: '', t: 0 };     // 居中提示状态
    // 提示栏叙事滚动：当前话语 + 滚动/停留状态
    this.tipTicker = { text: '', offset: 0, w: 0, static: false, hold: 0 };
    this.tutorial = { active: false, step: 0, elapsed: 0, phase: 'dialog', tapCount: 0, buyGuided: false }; // 教程状态
    this.placeholder = null; // 占位弹窗：{ title, subtitle, features: [], active }
    this.exploreOpen = false; // 探索面板是否打开
    this.exploreSys = ExploreSystem.Instance || new ExploreSystem(this.gm);
    this.gardenOpen = false;   // 花园面板是否打开
    this.gardenSeedSel = null; // 花园当前选中的播种品种(species key)
    this.gardenSys = GardenSystem.Instance || new GardenSystem(this.gm);
    this.cosmeticOpen = false; // 外观面板是否打开
    this.cosmeticTab = 0;      // 外观面板当前分类(0=背包 1=合成 2=材料)
    this.cosmeticScroll = 0;   // 外观面板内容滚动偏移(背包网格/合成列表共用)
    this.cosmeticDrag = null;  // 拖动状态 { y0, scroll0, moved }：区分滚动与点击
    this.placementMode = null; // 放置模式: { active, itemId } 玩家从背包选中外观后进入
    this.placeFx = null;       // 放置动画: { slot, pos, t, dur } 放置成功后弹出+光环
    this.catalogOpen = false;  // 图鉴面板是否打开
    this.catalogTab = 0;       // 图鉴当前标签 0=猫咪 1=外观 2=园艺 3=矿物
    this.catalogScroll = 0;    // 图鉴网格滚动偏移(卷轴式)
    this.catalogDrag = null;   // 图鉴拖动状态 { y0, scroll0, moved }
    this.catalogDetail = null; // 图鉴详情弹层 { item } | null
    this.researchOpen = false; // 研究所面板是否打开(奶牛博士 type=9 解锁)
    this.researchScroll = 0;   // 研究所研究线列表滚动偏移(卷轴式)
    this.researchDrag = null;  // 研究所列表拖动状态 { y0, scroll0, moved }
    this.researchSay = null;   // 奶牛博士台词气泡 { text, t } | null
    this._unsubArrive = null;  // 奶牛博士到来事件解绑句柄
    this.achievementOpen = false; // 成就面板是否打开
    this.dailyOpen = false;       // 每日签到面板是否打开
    this.settingsOpen = false;    // 设置/关于面板是否打开
    this.rebirthOpen = false;     // 天赋树"预览"面板是否打开(纯预览/可参悟，由转生确认弹窗进入)
    this.rebirthIntro = null;     // 闭关前元婴喵引路对话: { t, step, lineT } | null
    this.rebirthAsk = null;       // 转生确认弹窗: { t } | null
    this.magicInvite = null;      // 魔法猫咪解锁时的魔法世界邀请对话: { t, step, lineT } | null
    this._magicInvitePending = false; // 解锁那一刻被其他弹层挡住时，等视线空出来补弹
    this.fairyInvite = null;      // 元婴喵解锁时的仙界邀请对话: { t, step, lineT } | null
    this._fairyInvitePending = false; // 解锁那一刻被其他弹层挡住时，等视线空出来补弹
    this.rebirthAnim = null;      // 闭关动画(家里装修): { t, dur, gain } | null
    this.rebirthResult = null;    // 出关结果弹窗: { gain } | null
    this.rebirthSel = null;       // 天赋树当前选中的节点 id
    this.rebirthBlocks = null;    // 重开前拦截弹窗: [{ key, n, text }] | null
    this.rebirthBlockConfirm = false; // 拦截弹窗的"取消并放弃"二次确认态
    this.rebirthBlockSel = null;  // 当前点选的处理项 key(去处理优先跳它)
    this.celebrate = null;     // 合成成功庆祝 overlay: { def, t, rarity, idx }
    this.story = null;         // 剧情卡(解锁链): { entry, t } | null
    this.bagTip = null;        // 背包面板顶部一次性气泡: { text, t } | null
    this._chainPrev = {};      // 解锁链各 type 的"上一帧计数"，用于 0→>0 跃迁判定
    // 奖励演出层(粒子/光圈/飘字/横幅)：签到、离线收益、解锁、成就等发奖时刻共用
    this.fx = new RewardFx();
    this._unsubCat = null;
    this._adPlaying = false;   // 激励视频播放中(期间屏蔽广告入口重复点击，防重复发奖)
    this.catListCollapsed = false; // 猫咪列表卷轴状态：false=展开，true=收起(露出庭院)
    this.catListSlide = 0;         // 卷轴滑动进度 0=完全展开 1=完全收起(动画插值)
    // 庭院横版大世界相机：camX 为世界水平偏移(0=最左)；世界层(背景/围栏/外观)按 -camX 绘制
    this.camX = 0;                 // 当前相机偏移(设计px)，范围 [0, panMax]
    this.panMax = 0;               // 相机上限，由横版底图存在时设置(draw 中计算)
    this.pan = null;               // 拖动状态 { x0, cam0 }：手势起点/起点相机位置
    // 庭院猫咪来访：只与地面已放置的玩具互动（见 ./main/yardCats.js）
    this.yardVisitors = [];        // [{ slot, cat, corner, phase, t }]
    this.yardPops = [];            // 点击互动猫的资源飘字 [{ x, y, amount, t }]
    this.yardVisitT = 0;           // 距离下次刷新判定的累计秒
    this.yardVisitNext = 6;        // 下次刷新判定的间隔(秒)
    this.factionTutorial = null;   // 阵营来访教程 { world }，只在本场景弹
    this.factionContract = null;   // 反派来访契约面板 { world, npc, visitor }
    this.buyQty = 1;               // 购买数量(1/10/100)：点猫按钮时按此数量批量购买
    this._pendingStory = null; // 庆祝期间触发的剧情卡(庆祝结束后补弹)
    this._unsub = null;
    this._panelPrev = {}; // 面板开合埋点：上一帧的打开状态
    // 截图模式：隐藏全部 UI 并冻结操作，只允许拖动取景 / 轻点拍照 / 长按退出
    this.screenshotMode = false;
    this.photoTouch = null;  // { x0, t0, moved }
    this.photoHintT = 0;     // 操作提示剩余显示时间(秒)
  }

  enter() {
    if (this.gm.analytics) this.gm.analytics.track('scene_enter', { scene: 'main' });
    // 监听点击事件以触发弹跳与飘字；同时小概率附带猫草种子(花园已解锁时)
    this._unsub = this.gm.events.on('scoreClicked', (amt) => {
      this.bounceT = 0;
      this.popup = { active: true, amount: amt, t: 0 };
      if (this.gardenSys.onCollectClick()) {
        this._showTip('收集猫薄荷时意外发现 1 粒猫草种子！');
      }
    });
    this.displayed = this.gm.score;
    // 解锁链跃迁监听：记录各 type 当前计数，购买/赠予后由 0 变 >0 时弹剧情卡
    this._chainPrev = {};
    UNLOCK_CHAIN.forEach((e) => { this._chainPrev[e.type] = this.gm.getCatCount(e.type); });
    this._unsubCat = this.gm.events.on('catPurchased', (type, count) => {
      const prev = this._chainPrev[type] || 0;
      this._chainPrev[type] = count;
      if (prev > 0 || count <= 0) return;         // 只认 0 → >0 的首次跃迁
      const entry = UNLOCK_CHAIN.find((e) => e.type === type);
      if (entry) this._triggerStory(entry);
      // 元婴喵(type=7)不在解锁链里：单独触发一次「仙界邀请」对话
      this._onFairyCatUnlock(type, prev, count);
      // 魔法猫咪(type=8)：单独触发一次「魔法世界邀请」对话(引向喵星乐园的秘密地下室)
      this._onMagicCatUnlock(type, prev, count);
    });
    // 奶牛博士到来(累计猫草达标) → 庭院提示，指引玩家点他(研发入口)对话
    this._unsubArrive = this.gm.events.on('drCowArrived', () => {
      this._showTip('🐮 奶牛博士来到庭院啦！点击他的立绘开始研发');
    });
    // 老存档迁移：存档中没有 story_seen 键时，把当前已解锁的项全部预置为已看，避免连弹
    if (this.gm.storySeen === null) {
      this.gm.storySeen = {};
      UNLOCK_CHAIN.forEach((e) => {
        if (this._storyUnlocked(e)) this.gm.storySeen['chain:' + e.key] = true;
      });
      this.gm.save();
    }
    // 首次进入或重置后(tutorialDone=false)启动教程；否则关闭
    if (!this.gm.tutorialDone) {
      this.tutorial = { active: true, step: 0, elapsed: 0, phase: 'dialog', tapCount: 0, buyGuided: false };
    } else {
      this.tutorial.active = false;
    }
    // 签到：每次进入主场景按本地日期重算"今日可签到"(跨天也能刷新)
    if (this.gm.dailyRewardSys) this.gm.dailyRewardSys.checkDaily();
    // 防沉迷（适龄提示/健康游戏忠告）已在启动界面展示，不再重复弹引导
    // 补弹：上一场景切换打断、尚未看过的解锁剧情卡
    this._maybeShowPendingStory();
  }

  exit() {
    if (this.gm.analytics) this.gm.analytics.track('scene_exit', { scene: 'main' });
    if (this._unsub) this._unsub();
    this._unsub = null;
    if (this._unsubCat) this._unsubCat();
    this._unsubCat = null;
    if (this._unsubArrive) this._unsubArrive();
    this._unsubArrive = null;
    // 清掉界面态：提示气泡/弹窗/面板不随切场景残留(倒计时在退出期间不推进)
    this.tip.active = false;
    this.placeholder = null;
    this.exploreOpen = false;
    this.gardenOpen = false;
    this.cosmeticOpen = false;
    this.cosmeticScroll = 0;
    this.cosmeticDrag = null;
    this.pan = null; // 切场景时清掉拖动态，避免残留手势影响下次进入
    this.placementMode = null;
    this.placeFx = null;
    this.catalogOpen = false;
    this.catalogScroll = 0;
    this.catalogDrag = null;
    this.catalogDetail = null;
    this.researchOpen = false;
    this.researchScroll = 0;
    this.researchDrag = null;
    this.researchSay = null;
    this.achievementOpen = false;
    this.dailyOpen = false;
    this.settingsOpen = false;
    this.rebirthOpen = false;
    this.rebirthIntro = null;
    this.rebirthAsk = null;
    this.magicInvite = null;
    this._magicInvitePending = false;
    this.fairyInvite = null;
    this.testOpen = false;
    this.rebirthAnim = null;
    this.rebirthResult = null;
    this.rebirthSel = null;
    this.rebirthBlocks = null;
    this.rebirthBlockConfirm = false;
    this.rebirthBlockSel = null;
    this.celebrate = null;
    // 剧情卡/标签气泡：未 seen 的剧情卡会在下次 enter() 由 _maybeShowPendingStory 补弹
    this.story = null;
    this._storyQueue = null;   // 排队的解锁剧情卡同样交由 enter() 的补弹兜底
    this.bagTip = null;
    this.fx.clear();
  }

  // 调试工具入口是否可用：只在显式开启(测试模式/调试开关)时出现。
  // 真机预览/体验版同样隐藏——调试/重置按钮属于底层开发入口，不该出现在玩家屏幕上。
  // 抽成方法便于回归测试断言「关闭时点击无效」。
  // 调试工具总开关：编译期 DEV_TOOLS_OVERRIDE / 无 tt 平台（浏览器&Node 回归）自动开放；
  // 真机默认关闭，但可在「设置 → 测试模式」里持久化手动打开（_devModeOn 定义在 main/devTools.js）。
  _devToolsEnabled() {
    if (ENABLE_DEV_TOOLS) return true;
    return typeof this._devModeOn === 'function' && this._devModeOn();
  }

  // 面板开合埋点：主场景各系统面板的布尔状态在 update 里做跃迁检测，
  // 避免在每个入口按钮里散落埋点调用(新增面板只需往 map 加一项)。
  _trackPanels() {
    const map = {
      garden: 'gardenOpen', bag: 'cosmeticOpen', catalog: 'catalogOpen',
      explore: 'exploreOpen', research: 'researchOpen', achievement: 'achievementOpen',
      daily: 'dailyOpen', rebirth: 'rebirthOpen', settings: 'settingsOpen',
    };
    Object.keys(map).forEach((name) => {
      const open = !!this[map[name]];
      const prev = !!this._panelPrev[name];
      if (open === prev) return;
      this._panelPrev[name] = open;
      // 首次打开某系统面板：弹一次详细玩法说明(每个系统仅一次)
      // 强制天赋窗口是闭关流程自动打开的，不算玩家主动打开面板：不触发说明引导
      // (否则引导会立刻盖在强制天赋窗口上，天赋节点点不了，说明也被白白消耗掉)
      if (open && this.gm.guideSys) {
        const rs = this.gm.rebirthSys;
        const forcedTalent = name === 'rebirth' && rs && rs.isTalentWindow && rs.isTalentWindow();
        if (!forcedTalent) this.gm.guideSys.trigger('panel:' + name);
      }
      const a = this.gm.analytics;
      if (a) a.track(open ? 'system_open' : 'system_close', { system: name });
    });
  }

  update(dt) {
    this._trackPanels();
    // 截图模式的顶部操作提示倒计时
    if (this.photoHintT > 0) this.photoHintT = Math.max(0, this.photoHintT - dt);
    // 分数平滑插值
    if (this.displayed !== this.gm.score) {
      this.displayed = lerp(this.displayed, this.gm.score, Math.min(1, dt * LAYOUT.scoreSmoothSpeed));
      if (Math.abs(this.displayed - this.gm.score) < 0.5) this.displayed = this.gm.score;
    }
    // 主猫弹跳
    if (this.bounceT >= 0) {
      this.bounceT += dt;
      if (this.bounceT >= LAYOUT.mainCatBounce.duration) this.bounceT = -1;
    }
    // 飘字
    if (this.popup.active) {
      this.popup.t += dt;
      if (this.popup.t >= LAYOUT.popup.duration) this.popup.active = false;
    }
    // 居中提示
    if (this.tip.active) {
      this.tip.t += dt;
      if (this.tip.t >= LAYOUT.tip.duration) this.tip.active = false;
    }
    // 提示栏叙事滚动(按当前进度随机抽取已解锁话语)
    this._updateTipTicker(dt);
    // 教程计时(用于 minDuration 判定)
    if (this.tutorial.active) this.tutorial.elapsed += dt;
    // 合成成功庆祝 overlay 计时(按稀有度决定时长)
    if (this.celebrate) {
      this.celebrate.t += dt;
      const dur = CELEBRATE.duration[this.celebrate.idx] || 1.2;
      if (this.celebrate.t >= dur) {
        this.celebrate = null;
        if (this._pendingStory) {
          this._triggerStory(this._pendingStory);
          this._pendingStory = null;
        }
      }
    }
    // 剧情卡计时(仅用于呼吸动效，不自动关闭)
    if (this.story) this.story.t += dt;
    // 排队中的解锁剧情卡：等天赋窗口/闭关演出/邀请对话等模态弹层结束后再补弹
    if (!this.story) this._flushStoryQueue();
    // 奖励演出层(粒子/光圈/飘字/横幅)
    this.fx.update(dt);
    // 放置动画(弹出 + 光环)
    if (this.placeFx) {
      this.placeFx.t += dt;
      if (this.placeFx.t >= this.placeFx.dur) this.placeFx = null;
    }
    // 庭院猫咪来访(仅地面玩具互动)
    this._updateYardVisitors(dt);
    // 背包顶部一次性气泡计时
    if (this.bagTip) {
      this.bagTip.t += dt;
      if (this.bagTip.t >= LAYOUT_BAG_TIP.duration) this.bagTip = null;
    }
    // 奶牛博士台词气泡计时：超时自动消失
    if (this.researchSay) {
      this.researchSay.t += dt;
      if (this.researchSay.t >= LAYOUT_RESEARCH.sayDuration) this.researchSay = null;
    }
    // 闭关动画计时：走完切换到"出关结果"弹窗
    if (this.rebirthAnim) {
      this.rebirthAnim.t += dt;
      if (this.rebirthAnim.t >= this.rebirthAnim.dur) {
        this.rebirthResult = { gain: this.rebirthAnim.gain };
        this.rebirthAnim = null;
      }
    }
    // 元婴喵引路对话/转生确认弹窗计时：驱动呼吸高亮与"每句最短停留"保护
    if (this.rebirthIntro) { this.rebirthIntro.t += dt; this.rebirthIntro.lineT += dt; }
    if (this.rebirthAsk) this.rebirthAsk.t += dt;
    if (this.magicInvite) { this.magicInvite.t += dt; this.magicInvite.lineT += dt; }
    else if (this._magicInvitePending) this._maybeOpenMagicInvite();
    if (this.fairyInvite) { this.fairyInvite.t += dt; this.fairyInvite.lineT += dt; }
    else if (this._fairyInvitePending) this._maybeOpenFairyInvite();
    // 猫咪列表卷轴滑动动画：slide 向目标值平滑插值(约0.3秒完成)
    const slideTarget = this.catListCollapsed ? 1 : 0;
    if (this.catListSlide !== slideTarget) {
      const k = Math.min(1, dt * 8); // 平滑系数：越大越快
      this.catListSlide += (slideTarget - this.catListSlide) * k;
      if (Math.abs(this.catListSlide - slideTarget) < 0.01) this.catListSlide = slideTarget;
    }
    // 广告福利不再自动弹出：白猫由右侧常驻入口领取，外观由背包底部按钮领取
  }

  _bounceScale() {
    if (this.bounceT < 0) return 1;
    const dur = LAYOUT.mainCatBounce.duration;
    const t = Math.min(this.bounceT / dur, 1);
    return lerp(LAYOUT.mainCatBounce.scale, 1, t);
  }

  // 触发居中提示
  _showTip(text) { this.tip = { active: true, text, t: 0 }; }

  // 正派来客(样本已领)的逐次来访：给资源 + 一小段主资源增产，然后离开
  _claimGoodFactionVisit(v) {
    if (!v || !v.faction || v.claimed) return;
    const npc = v.faction;
    const gm = this.gm;
    const res = gm.factionVisitSys ? gm.factionVisitSys.grantVisit(npc) : null;
    if (npc.buff && gm.buffSys) {
      gm.buffSys.add(npc.buff.type, npc.buff.value, npc.buff.dur, npc.name, npc.buff.label);
    }
    v.claimed = true;
    v.t = 0;
    v.phase = 'out';
    const cur = npc.world === 'fairy' ? '灵石' : '魔晶';
    const stones = (res && res.stones) || 0;
    this._showTip(npc.name + '：' + cur + ' +' + stones
      + (npc.buff ? ' · ' + npc.buff.label + ' +' + npc.buff.value + '%' : ''));
  }

  // 幂等短锁：同一动作 400ms 内重复触发(双击/误触/重复 touchstart)直接忽略
  _tapBlocked(key, ms) { return tapGuard.blocked(key, ms); }

  // 新手引导是否应当显示：有排队内容，且没有教程/剧情/庆祝/弹窗占用视线
  _guideVisible() {
    const gs = this.gm.guideSys;
    if (!gs || !gs.current()) return false;
    // 强制天赋窗口(闭关后必须买掉 1 个节点才能开下一周目)独占视线：
    // 引导一律让路，等窗口关掉再显示，避免别的界面叠在天赋窗口上点不了
    const rs = this.gm.rebirthSys;
    const forcedTalent = this.rebirthOpen && rs && rs.isTalentWindow && rs.isTalentWindow();
    return !this.tutorial.active && !this.story && !this.celebrate
      && !this.rebirthAnim && !this.rebirthResult && !this.rebirthIntro && !this.rebirthAsk
      && !forcedTalent
      && !this.rebirthBlocks
      && !this.magicInvite
      && !this.fairyInvite
      && !this.testOpen
      && !this.factionTutorial && !this.factionContract
      && !(this.placeholder && this.placeholder.active);
  }

  // 引导层输入：点任意处翻页，最后一页关闭(点按钮或空白均可)
  _guideTap() {
    const gs = this.gm.guideSys;
    if (!gs) return;
    if (gs.advance() === 'done' && this.gm.analytics) {
      this.gm.analytics.track('guide_done', { total: Object.keys(gs.seen).length });
    }
  }

  // 购买结果反馈：暴击优先提示(金色大字)，其次提示"猫草不够，已按最多能买几只买"
  _onCatPurchased(res) {
    if (res.crit) {
      this._showTip('✨ 购猫暴击 ' + res.critCount + ' 次！' + res.bought + ' 只到手 ' + res.gained + ' 只');
    } else if (res.crit === false && res.bought < this.buyQty) {
      this._showTip('猫草不够，已买最多 ' + res.bought + ' 只');
    }
  }

  draw(ctx, images) {
    this._lastImages = images; // 缓存素材供截图使用
    // 庭院横版大世界背景(可左右滑动)：有横版底图时按相机偏移绘制，缺失回退旧 cover 铺满
    this._drawCourtyardWorld(ctx, images);

    // 世界层装饰(先于 UI 绘制，避免挂件/挂钩盖在猫咪列表上)
    // 围栏本身画在底图里，这里只补空挂钩提示；挂饰从外观系统读取
    // 截图模式不画挂钩(空位提示)，保证画面里没有任何"锁定/可放置"标示
    if (!this.screenshotMode) this._drawFenceHooks(ctx);
    this._drawHomeCosmetics(ctx, images);
    // 来访猫咪(压在玩具之上，与地面外观同一世界层)
    this._drawYardVisitors(ctx, images);

    // ---- 截图模式：只保留庭院世界 + 主猫，隐藏一切 UI 并冻结其他操作 ----
    if (this.screenshotMode) {
      this._drawMainCat(ctx, images);
      this._drawPhotoHint(ctx);
      return;
    }

    // 分数标签（左上，猫草盆栽图标在上 + "猫草 N"文字在下）
    const sl = LAYOUT.scoreLabel;
    const scoreText = '猫草 ' + fmtScore(Math.round(this.displayed));
    this._drawScoreLabel(ctx, images, scoreText, sl);

    // 当前目标横幅(每 2-3 分钟给一个新里程碑，让玩家永远知道下一步做什么)
    this._drawGoalBar(ctx);
    // 限时加成条(来访猫互动奖励的倒计时展示)
    this._drawBuffBar(ctx);

    // 猫咪购买按钮列表(卷轴动画：收起时整体向上滑出+渐隐，展开时滑回，非闪现)
    const slide = this.catListSlide;
    // 购买数量切换条(1/10/100，位于列表上方)：教程期间隐藏，收起时随列表渐隐
    if (!this.tutorial.active) {
      ctx.globalAlpha = 1 - slide;
      this._drawBuyQtyBar(ctx);
      ctx.globalAlpha = 1;
    }
    if (slide < 1) {
      this._catListCats().forEach((cat, i) => {
        // 卷帘式收拢：越靠下的按钮位移越大，向列表顶部收拢叠在一起
        const collapseDist = i * LAYOUT.btn.step;
        const by = LAYOUT.btn.startY + i * LAYOUT.btn.step - slide * collapseDist - slide * LAYOUT.btn.h;
        ctx.globalAlpha = 1 - slide; // 渐隐
        this._drawCatButton(ctx, images, cat, LAYOUT.btn.x, by, LAYOUT.btn.w, LAYOUT.btn.h);
        ctx.globalAlpha = 1;
      });
    }
    // 卷轴把手(教程期间隐藏，避免干扰购买引导)
    if (!this.tutorial.active) this._drawCatListToggle(ctx);

    // 主猫(点击目标)：教程期间延后到 _drawTutorial 末尾绘制(穿透压暗层 + 低频脉冲引导)
    if (!this.tutorial.active) this._drawMainCat(ctx, images);

    // 重置/调试按钮（测试用）：正式版由 ENABLE_DEV_TOOLS 关闭，避免测试残留入口
    if (this._devToolsEnabled()) {
      this._drawResetBtn(ctx, images);
      this._drawDevBtn(ctx);
      this._drawTestBtn(ctx);
    }

    // 设置/关于入口（左下角，常驻）
    this._drawSettingsBtn(ctx, images);

    // 截图按钮（主猫右侧，点击截取庭院画面含外观）
    this._drawScreenshotBtn(ctx, images);

    // 火箭按钮（右下，圆形深色底衬+金环，使其在庭院栅栏上清晰可辨）
    const rb = LAYOUT.rocket;
    this._drawRocketPad(ctx, rb);
    if (images['scenes/rocket']) ctx.drawImage(images['scenes/rocket'], rb.x, rb.y, rb.w, rb.h);
    if (!this._rocketUnlocked()) {
      ctx.fillStyle = COLORS.rocketLocked;
      ctx.beginPath();
      ctx.arc(rb.x + rb.w / 2, rb.y + rb.h / 2, rb.w / 2 + 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 飘字（主猫上方上飘淡出）
    if (this.popup.active) {
      const p = LAYOUT.popup;
      const t = this.popup.t / p.duration;
      const yOff = lerp(0, p.floatHeight, t);
      const alpha = Math.max(0, lerp(1, 0, t));
      ctx.globalAlpha = alpha;
      this._text(ctx, '+' + this.popup.amount, p.x + p.w / 2, p.y - yOff, p.fontSize, COLORS.popup, 'center', 'top');
      ctx.globalAlpha = 1;
    }

    // 居中提示已移至本方法末尾绘制(在所有面板之上，避免被外观/合成成功反馈遮挡)

    // 右上入口按钮(成就/签到/图鉴)
    if (!this.tutorial.active) this._drawEntryButtons(ctx, images);

    // 放置模式：高亮可用位置(在入口按钮之后、教程之前)
    if (this.placementMode && this.placementMode.active) this._drawPlacementSlots(ctx, images);

    // 教程对话框(最上层)
    if (this.tutorial.active) this._drawTutorial(ctx, images);

    // 占位弹窗(最上层，覆盖教程)
    if (this.placeholder && this.placeholder.active) this._drawPlaceholder(ctx, images);

    // 探索面板(最上层，覆盖教程与占位弹窗)
    if (this.exploreOpen) this._drawExplorePanel(ctx, images);

    // 花园面板(最上层)
    if (this.gardenOpen) this._drawGardenPanel(ctx, images);

    // 外观面板(最上层)
    if (this.cosmeticOpen) this._drawCosmeticPanel(ctx, images);
    // 背包面板顶部一次性气泡(标签解锁说明；标签栏上方)
    if (this.cosmeticOpen && this.bagTip) this._drawBagTip(ctx);

    // 图鉴面板(最上层)
    if (this.catalogOpen) this._drawCatalogPanel(ctx, images);

    // 研究所面板(最上层)
    if (this.researchOpen) this._drawResearchPanel(ctx, images);

    // 成就面板(最上层)
    if (this.achievementOpen) this._drawAchievementPanel(ctx, images);

    // 每日签到面板(最上层)
    if (this.dailyOpen) this._drawDailyPanel(ctx, images);

    // 设置/关于面板(最上层)
    if (this.settingsOpen) this._drawSettingsPanel(ctx);

    // 元婴喵引路对话 / 转生确认弹窗(先画，天赋树预览面板随后盖在其上，返回时确认弹窗重新露出)
    if (this.rebirthBlocks) this._drawRebirthBlocks(ctx, images);
    if (this.rebirthIntro) this._drawRebirthIntro(ctx, images);
    if (this.rebirthAsk) this._drawRebirthAsk(ctx, images);
    if (this.magicInvite) this._drawMagicInvite(ctx, images);
    if (this.fairyInvite) this._drawFairyInvite(ctx, images);
    // 转生测试面板(调试版)：盖在常规界面之上
    if (this.testOpen) this._drawTestPanel(ctx);

    // 闭关(元婴重生)天赋树预览面板(最上层)
    if (this.rebirthOpen) this._drawRebirthPanel(ctx, images);

    // 阵营来访教程(盖在庭院与所有面板之上；居中提示仍更靠上，领取失败看得见)
    if (this.factionTutorial) drawFactionTutorial(this, ctx);

    // 反派契约面板(先看效果再决定收不收)
    if (this.factionContract) drawFactionContract(this, ctx);

    // 居中提示(置于所有面板之上：合成成功/失败、锁定提示都能被看见)
    if (this.tip.active) {
      const tp = LAYOUT.tip;
      const t = this.tip.t / tp.duration;
      const alpha = t < 0.8 ? 1 : Math.max(0, (1 - t) / 0.2);
      ctx.globalAlpha = alpha;
      // 字号放大后长提示可能超出屏幕：按实际宽度反推可用字号(上限 700)
      let rawFS = tp.fontSize;
      const maxTextW = 640;
      ctx.font = fontPx(rawFS) + 'px ' + FONT_TABLE.title;
      let textW = ctx.measureText ? ctx.measureText(this.tip.text).width : maxTextW;
      if (textW > maxTextW) {
        rawFS = Math.max(10, Math.floor(rawFS * maxTextW / textW));
        ctx.font = fontPx(rawFS) + 'px ' + FONT_TABLE.title;
        textW = ctx.measureText ? ctx.measureText(this.tip.text).width : maxTextW;
      }
      const tw = Math.min(700, textW + 60);
      const bh = fontPx(rawFS) + 40;
      // 新UI：猫尾对话气泡(bubble)，缺图回退深色圆角条
      const bubble = images && images['ui/bubble'];
      if (bubble && bubble.width) {
        ctx.drawImage(bubble, (720 - tw) / 2 - 18, tp.y - 14, tw + 36, bh + 30);
        this._text(ctx, this.tip.text, 360, tp.y + bh / 2, rawFS, '#4A3A2A', 'center', 'middle');
      } else {
        this._roundRect(ctx, (720 - tw) / 2, tp.y, tw, bh, 16);
        ctx.fillStyle = COLORS.tipBg;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = COLORS.scoreBoardBd;
        ctx.stroke();
        this._text(ctx, this.tip.text, 360, tp.y + bh / 2, rawFS, COLORS.tipText, 'center', 'middle');
      }
      ctx.globalAlpha = 1;
    }

    // 合成成功庆祝 overlay(最上层，按稀有度分级华丽度)
    if (this.celebrate) this._drawCelebrate(ctx, images);

    // 解锁链剧情卡(最高层，点击任意处关闭)
    if (this.story) this._drawStory(ctx, images);

    // 闭关动画(家里关门装修) / 出关结果弹窗(比剧情卡更上层，闭关期间独占视线)
    if (this.rebirthAnim) this._drawRebirthAnim(ctx);
    if (this.rebirthResult) this._drawRebirthResult(ctx);

    // 奖励演出层(金屑/光圈/弹跳飘字/横幅)：盖在最上层，保证发奖反馈不被卡片遮挡
    this.fx.draw(ctx, FONT_TABLE.title, images);

    // 新手引导(气泡+框体)：排在所有内容之上，阅读期间独占输入
    if (this._guideVisible()) drawGuide(ctx, this.gm.guideSys, FONT_TABLE.title);
  }

  // 触摸处理（x,y 为设计坐标）
  handleTouch(x, y) {
    const gm = this.gm;
    // ---- 截图模式：冻结一切玩法操作，只记录取景拖动起点(抬手时判定拍照/退出) ----
    if (this.screenshotMode) {
      this.photoTouch = { x0: x, t0: Date.now(), moved: false };
      if (this.panMax > 0) this.pan = { x0: x, cam0: this.camX };
      return;
    }
    // 新手引导：点任意处翻页/关闭，本帧其它交互全部拦截
    if (this._guideVisible()) { this._guideTap(); this._guideBlockEnd = true; return; }
    // 教程期间：对话阶段点击屏幕任意位置(满足 minDuration)推进；
    // tap 阶段仅主猫点击计数(正常产分攒猫草)；buy 阶段仅放行猫爪购买按钮；其他点击不响应
    if (this.tutorial.active) {
      // tap 阶段：仅主猫点击计数(正常产分，攒10猫草)，点满后进入 buy 阶段
      if (this.tutorial.phase === 'tap') {
        if (hitRect(x, y, LAYOUT.mainCat)) {
          this.tutorial.tapCount++;
          gm.registerClick();
          if (this.tutorial.tapCount >= LAYOUT.tutorial.tapCount) {
            this.tutorial.phase = 'buy'; // 攒够10猫草 -> 高亮猫爪购买按钮
            this.tutorial.elapsed = 0;
          }
        }
        return;
      }
      // buy 阶段：仅放行猫爪购买按钮(列表第一个)，玩家自己花10猫草购买后教程完成
      if (this.tutorial.phase === 'buy') {
        if (hitRect(x, y, { x: LAYOUT.btn.x, y: LAYOUT.btn.startY, w: LAYOUT.btn.w, h: LAYOUT.btn.h })) {
          if (gm.tryPurchaseCat(0, 1)) this._completeTutorial();
        }
        return;
      }
      if (this.tutorial.elapsed >= LAYOUT.tutorial.minDuration) {
        this._advanceTutorial();
      }
      return;
    }
    // ---- 阵营来访教程：模态，只响应领取 / 关闭 ----
    if (this.factionTutorial) { handleFactionTutorialTouch(this, x, y); return; }
    // ---- 反派契约面板：模态，只响应 收下 / 拒绝 ----
    if (this.factionContract) { handleFactionContractTouch(this, x, y); return; }
    // ---- 闭关动画进行中：屏蔽一切输入(家里装修，等待出关) ----
    if (this.rebirthAnim) return;
    // ---- 出关结果弹窗：点击任意处关闭；闭关后若进入天赋窗口，自动打开天赋面板 ----
    if (this.rebirthResult) {
      this.rebirthResult = null;
      if (gm.rebirthSys && gm.rebirthSys.isTalentWindow()) {
        this.rebirthOpen = true;
        this.rebirthSel = null;
      }
      return;
    }
    // ---- 剧情卡：绘制层高于各面板/天赋窗口，触摸判定也必须对齐(否则看得见点不掉) ----
    if (this.story) {
      this._closeStory();
      return;
    }
    // ---- 合成成功庆祝 overlay：画在天赋窗口之上，触摸判定同样要先于天赋窗口(否则看得见点不掉) ----
    if (this.celebrate) {
      this.celebrate = null;
      return;
    }
    // ---- 重开前拦截弹窗(未收材料)：只响应行/两个按钮(先于引路对话拦截) ----
    if (this.rebirthBlocks) {
      this._handleRebirthBlocksTouch(x, y);
      return;
    }
    // ---- 元婴喵引路对话：只响应"跳过 / 我要闭关 / 点击对话栏推进" ----
    if (this.rebirthIntro) {
      this._handleRebirthIntroTouch(x, y);
      return;
    }
    // ---- 天赋树预览面板(盖在转生确认弹窗上，故必须先于它拦截) ----
    if (this.rebirthOpen) {
      this._handleRebirthTouch(x, y);
      return;
    }
    // ---- 转生确认弹窗：只响应"确定闭关 / 预览天赋树 / 再想想"(早于一切入口与猫按钮) ----
    if (this.rebirthAsk) {
      this._handleRebirthAskTouch(x, y);
      return;
    }
    // ---- 转生测试面板：独占输入，只响应面板内按钮 ----
    if (this.testOpen) {
      this._handleTestPanelTouch(x, y);
      return;
    }
    // ---- 魔法猫咪「魔法世界邀请」对话：只响应"跳过 / 记下了 / 点对话栏推进" ----
    if (this.magicInvite) {
      this._handleMagicInviteTouch(x, y);
      return;
    }
    // ---- 元婴喵「仙界邀请」对话：只响应"跳过 / 记下了 / 点对话栏推进" ----
    if (this.fairyInvite) {
      this._handleFairyInviteTouch(x, y);
      return;
    }
    // ---- 剧情卡：点击任意处关闭(已在上方模态层之后判定，见上面的剧情卡分支) ----
    // ---- 放置模式：点格位放置/移除；点空白处则改为拖动庭院(院内格位在屏幕右侧需拖动查看) ----
    if (this.placementMode && this.placementMode.active) {
      if (this._placementSlotAt(x, y) >= 0) {
        this._handlePlacementTouch(x, y);
        return;
      }
      if (this.panMax > 0) {
        this.pan = { x0: x, cam0: this.camX };
        return;
      }
      this.placementMode = null;
      return;
    }
    // ---- 探索面板打开时：只响应行动按钮/关闭(拦截一切其他点击) ----
    if (this.exploreOpen) {
      this._handleExploreTouch(x, y);
      return;
    }
    // ---- 花园面板打开时：只响应格子/关闭(拦截一切其他点击) ----
    if (this.gardenOpen) {
      this._handleGardenTouch(x, y);
      return;
    }
    // ---- 外观面板打开时：只响应网格/标签/关闭(拦截一切其他点击) ----
    if (this.cosmeticOpen) {
      this._handleCosmeticTouch(x, y);
      return;
    }
    // ---- 图鉴面板打开时：只响应标签/网格/详情/关闭(拦截一切其他点击) ----
    if (this.catalogOpen) {
      this._handleCatalogTouch(x, y);
      return;
    }
    // ---- 研究所面板打开时：只响应升级按钮/关闭(拦截一切其他点击) ----
    if (this.researchOpen) {
      this._handleResearchTouch(x, y);
      return;
    }
    // ---- 成就面板打开时：只响应关闭(拦截一切其他点击) ----
    if (this.achievementOpen) {
      this._handleAchievementTouch(x, y);
      return;
    }
    // ---- 签到面板打开时：只响应签到/关闭(拦截一切其他点击) ----
    if (this.dailyOpen) {
      this._handleDailyTouch(x, y);
      return;
    }
    // ---- 设置/关于面板打开时：只响应面板内按钮(拦截一切其他点击) ----
    if (this.settingsOpen) {
      this._handleSettingsTouch(x, y);
      return;
    }
    // ---- 来访猫咪互动：点「安静待着」的猫 → 反馈动作 + 发奖 + 离开(早于庭院拖动) ----
    const yardVisitor = this._yardVisitorAt(x, y);
    if (yardVisitor) {
      if (yardVisitor.faction) {
        // 阵营来客：正派走教程/逐次来访奖励，反派先出契约面板
        yardVisitor.t = 0;
        if (yardVisitor.faction.kind === 'villain') {
          openFactionContract(this, yardVisitor);
        } else {
          // 首次点开=教程+领样本；之后点开仍出面板(带"前往"按钮)，同时结算本次来访小礼
          if (gm.factionVisitSys && gm.factionVisitSys.sampleClaimed(yardVisitor.faction.world)) {
            this._claimGoodFactionVisit(yardVisitor);
          }
          openFactionTutorial(this, yardVisitor.faction.world);
        }
      } else {
        this._tapYardVisitor(yardVisitor);
      }
      return;
    }
    // 主猫点击
    if (hitRect(x, y, LAYOUT.mainCat)) { gm.registerClick(); return; }
    // 截图按钮 -> 进入截图模式(隐藏全部 UI，可拖动取景后轻点拍照)
    if (hitRect(x, y, LAYOUT.screenshotBtn)) {
      this._enterScreenshotMode();
      return;
    }
    // 设置/关于按钮(左下角) -> 版本/软著/适龄/健康忠告/订阅开关
    if (hitRect(x, y, LAYOUT_SETTINGS.openBtn)) {
      this.settingsOpen = true;
      if (this.gm.guideSys) this.gm.guideSys.trigger('settings');
      return;
    }
    // 重置按钮 -> 归零整个游戏并重新启动教程(仅调试版显示)
    if (this._devToolsEnabled() && hitRect(x, y, LAYOUT.resetBtn)) {
      gm.reset();
      this.displayed = 0;
      this.catListCollapsed = false; // 重置后列表恢复展开
      this.catListSlide = 0;
      this.buyQty = 1;               // 重置后购买数量回到 1
      this.factionTutorial = null;   // 重开不保留阵营教程面板
      this.factionContract = null;   // 重开不保留契约面板
      this.yardVisitors = (this.yardVisitors || []).filter((v) => !v.faction);
      this.tutorial = { active: true, step: 0, elapsed: 0, phase: 'dialog', tapCount: 0, buyGuided: false }; // 重置后重新教程
      return;
    }
    // 开发者模式按钮 -> 切换上帝模式(仅调试版显示)
    if (this._devToolsEnabled() && hitRect(x, y, LAYOUT.devBtn)) {
      this._toggleGodMode();
      return;
    }
    // 转生测试按钮 -> 打开转生测试面板(仅调试版显示)
    if (this._devToolsEnabled() && hitRect(x, y, LAYOUT.testBtn)) {
      this.testOpen = true;
      return;
    }
    // 购买数量切换条(1/10/100)：切换"点一次买几只"(列表收起/滑动中不响应)
    if (this.catListSlide < 0.5) {
      for (let i = 0; i < LAYOUT.buyQty.options.length; i++) {
        const r = this._buyQtyRect(i);
        if (hitRect(x, y, r)) {
          this.buyQty = r.value;
          return;
        }
      }
    }
    // 猫咪列表卷轴把手 -> 收起/展开列表(收起后可观赏庭院)
    if (hitRect(x, y, this._catListToggleRect())) {
      this.catListCollapsed = !this.catListCollapsed;
      return;
    }
    // 猫按钮(列表收起或滑动动画进行中不响应；位置与 draw 的卷帘动画一致)
    // 按 buyQty 批量购买；猫草不够选中的数量时自动买"买得起的最多只数"
    if (this.catListSlide < 0.5) {
      const slide = this.catListSlide;
      const list = this._catListCats();
      for (let i = 0; i < list.length; i++) {
        const collapseDist = i * LAYOUT.btn.step;
        const by = LAYOUT.btn.startY + i * LAYOUT.btn.step - slide * collapseDist - slide * LAYOUT.btn.h;
        if (hitRect(x, y, { x: LAYOUT.btn.x, y: by, w: LAYOUT.btn.w, h: LAYOUT.btn.h })) {
          const res = gm.tryPurchaseCat(list[i].type, this.buyQty);
          if (res) this._onCatPurchased(res);
          return;
        }
      }
    }
    // 火箭按钮 -> 宇航猫解锁后进入太空；否则提示
    if (hitRect(x, y, LAYOUT.rocket)) {
      if (this._rocketUnlocked()) {
        this.switchScene('OuterSpace');
      } else {
        this._showTip('解锁太空猫可进入喵星');
      }
      return;
    }

    // ---- 占位弹窗：关闭按钮 ----
    if (this.placeholder && this.placeholder.active) {
      const ph = LAYOUT_PLACEHOLDER;
      const cb = ph.closeBtn;
      if (hitRect(x, y, { x: cb.x, y: cb.y, w: cb.w, h: cb.h })) {
        this.placeholder = null;
      }
      return; // 占位弹窗拦截所有其他点击
    }

    // ---- 离线收益领取条(底部)：普通领取 / 看广告双倍 / 花铃铛币双倍 ----
    if (this._offlinePending() && hitRect(x, y, LAYOUT_ENTRIES.offlineClaim)) {
      const a = LAYOUT_ENTRIES.offlineClaim;
      const claimW = a.claimW || 140;
      if (x <= a.x + claimW) {
        this._claimOffline();
        return;
      }
      const dbl = { x: a.x + claimW + 8, y: a.y, w: a.w - claimW - 8, h: a.h };
      const pick = this._hitAdChoice(x, y, dbl, 'offline_double');
      if (pick) {
        if (pick.side === 'free') this._claimOfflineDoubleByAd();
        else this._claimOfflineDoubleByCoin();
        return;
      }
    }
    // ---- 右上入口按钮：成就 / 签到 / 图鉴 / 探索 ----
    const entries = LAYOUT_ENTRIES;
    if (hitRect(x, y, entries.achievement)) {
      this.achievementOpen = true;
      return;
    }
    if (hitRect(x, y, entries.dailyReward)) {
      this.dailyOpen = true;
      return;
    }
    if (hitRect(x, y, entries.catalog)) {
      this._openCatalogPanel();
      return;
    }
    // 探索：狸花哥哥(type=3)解锁
    if (hitRect(x, y, entries.explore)) {
      if (this.exploreSys.unlocked()) {
        this.exploreOpen = true;
      } else {
        this._showTip('解锁狸花哥哥后可派猫咪外出探索');
      }
      return;
    }
    // 花园：虎纹弟弟(type=1)解锁
    if (hitRect(x, y, entries.garden)) {
      if (this.gardenSys.unlocked()) {
        this.gardenOpen = true;
        this.gardenSeedSel = null;   // 打开时自动选中有库存的种子
      } else {
        this._showTip('解锁虎纹弟弟后可打理园艺花园');
      }
      return;
    }
    // 背包：猫爪(type=0)解锁；未解锁仅提示
    if (hitRect(x, y, entries.cosmetic)) {
      if (this._bagUnlocked()) {
        this.cosmeticOpen = true;
        this.cosmeticScroll = 0;
        this.cosmeticDrag = null;
        this._settleSynthOnOpen();   // 结算离线完成的合成队列
      } else {
        this._showTip((entries.cosmetic.unlock && entries.cosmetic.unlock.tip) || '解锁猫爪后可打开背包');
      }
      return;
    }
    // 研究所：奶牛博士(type=9)解锁；未解锁仅提示
    if (hitRect(x, y, entries.research)) {
      const rs = this.gm.researchSys;
      if (rs && rs.unlocked()) {
        this.researchOpen = true;
        this.researchScroll = 0;
        this.researchDrag = null;
        this._researchSay(rs.lineEnter()); // 进入研究所即与奶牛博士对话(随机胡诌一句)
      } else {
        this._showTip((entries.research.unlock && entries.research.unlock.tip) || '雇佣奶牛博士后可建立研究所');
      }
      return;
    }
    // 白猫新手卡(主界面最底部)：左「看广告免费领」/ 右「花铃铛币直接领」，两颗按钮各自独立可点
    if (this._whiteCatAdVisible()) {
      const wc = entries.adWhiteCat;
      const btn = { x: wc.x + wc.btn.pad, y: wc.y + wc.btn.y, w: wc.w - wc.btn.pad * 2, h: wc.btn.h };
      const pick = this._hitAdChoice(x, y, btn, 'white_cat');
      if (pick) {
        if (pick.side === 'free') this._claimWhiteCat();
        else this._claimWhiteCatByCoin();
        return;
      }
    }
    // 闭关(元婴重生)：元婴喵(type=7)解锁；未解锁仅提示。
    // 解锁后先进"元婴喵引路"对话(可跳过) → 转生确认弹窗 → 确定后才闭关
    if (hitRect(x, y, entries.rebirth)) {
      const rb = this.gm.rebirthSys;
      if (rb && rb.unlocked()) {
        // 天赋窗口内：点入口直接回到天赋面板(必须买掉 1 个节点才能开下一周目)
        if (rb.isTalentWindow()) {
          this.rebirthOpen = true;
          this.rebirthSel = null;
          return;
        }
        // 有未收材料 → 点入口即拦截，不进入引路对话/确认弹窗
        const blocks = this.gm.getRebirthBlocks ? this.gm.getRebirthBlocks() : [];
        if (blocks.length > 0) {
          this.rebirthBlocks = blocks;
          this.rebirthBlockConfirm = false;
          this.rebirthBlockSel = blocks[0].key;
          return;
        }
        // 点数不够(或本周目没有新增点数)：直接开只读面板，可看账本/全树/还差多少，不进确认弹窗
        if (!rb.canRebirth()) {
          this.rebirthOpen = true;
          this.rebirthSel = this._defaultRebirthSel();
          return;
        }
        this._openRebirthIntro();
      } else {
        this._showTip((entries.rebirth.unlock && entries.rebirth.unlock.tip) || '元婴喵现世后可闭店重开');
      }
      return;
    }
    // 仙界入口：首次闭关转生后出现；进入独立场景(资源在 fairy 子包，不占主包)
    if (hitRect(x, y, entries.fairy)) {
      if (this._fairyEntryUnlocked()) this.switchScene('Fairy');
      else this._showTip((entries.fairy.unlock && entries.fairy.unlock.tip) || '先随元婴喵闭店一次，方能踏入喵仙界');
      return;
    }
    // ---- 庭院滑动兜底：凡未被上方任何控件消费的区域，按下都可横向拖动 ----
    // 之前只在中间一条窄草坪(PAN_ZONE)生效，左右两侧/底部空白处拖动会没反应。
    if (this.panMax > 0) {
      this.pan = { x0: x, cam0: this.camX };
    }
  }

  // 拖动中：处理外观面板 / 研究所列表的滚动(其余交互均在 touchstart 完成)
  handleTouchMove(x, y) {
    // ---- 截图模式：只允许左右拖动取景，其余交互全部冻结 ----
    if (this.screenshotMode) {
      if (this.pan) {
        this.camX = this.pan.cam0 - (x - this.pan.x0) * HOME_PAN.DRAG_SCALE;
        this.camX = Math.max(0, Math.min(this.panMax, this.camX));
        if (this.photoTouch && Math.abs(x - this.photoTouch.x0) > 6) this.photoTouch.moved = true;
      }
      return;
    }
    // 引导阅读期间屏蔽所有拖动/滚动
    if (this._guideVisible()) return;
    if (this.fairyInvite) return;
    // 庭院滑动：按手指水平位移更新相机，并夹取到 [0, panMax]
    if (this.pan) {
      this.camX = this.pan.cam0 - (x - this.pan.x0) * HOME_PAN.DRAG_SCALE;
      if (this.camX > this.panMax) this.camX = this.panMax;
      if (this.camX < 0) this.camX = 0;
      return;
    }
    if (this.researchOpen) {
      this._scrollResearchTo(y);
      return;
    }
    if (this.catalogOpen) {
      this._scrollCatalogTo(y);
      return;
    }
    if (!this.cosmeticOpen) return;
    this._scrollCosmeticTo(y);
  }

  // 抬手：外观面板区分"滚动"与"点击"(背包选中放置 / 行内合成按钮)
  handleTouchEnd(x, y) {
    // ---- 截图模式：轻点=按当前取景拍照并退出；长按(≥0.7s)=直接退出 ----
    if (this.screenshotMode) {
      this.pan = null;
      const pt = this.photoTouch;
      this.photoTouch = null;
      if (!pt || pt.moved) return;
      if (Date.now() - pt.t0 >= 700) { this._exitScreenshotMode(); return; }
      this._takeScreenshot();
      this._exitScreenshotMode();
      return;
    }
    // 引导阅读期间屏蔽抬手结算(吞掉这次点击的抬手，避免误触面板)
    if (this._guideBlockEnd || this._guideVisible()) { this._guideBlockEnd = false; return; }
    const pan = this.pan;
    this.pan = null; // 庭院滑动结束(相机偏移保留)
    // 放置模式下的"轻点空白处"= 取消放置(拖动过画面则保留放置模式)
    if (pan && this.placementMode && this.placementMode.active && Math.abs(x - pan.x0) < 8) {
      this.placementMode = null;
      this._showTip('已取消放置');
    }
    if (this.catalogOpen) {
      this._handleCatalogRelease(x, y);
    } else {
      this.catalogDrag = null;
    }
    if (this.cosmeticOpen) {
      this._handleCosmeticRelease(x, y);
    } else {
      this.cosmeticDrag = null;
    }
    this.researchDrag = null; // 研究所列表拖动结束(滚动偏移保留)
  }

}


// 各功能域拆到 ./main/*，混入原型挂回（保持 this 语义与绘制/交互行为不变）
Object.assign(MainScene.prototype,
  require('./main/drawUtils'),
  require('./main/homeView'),
  require('./main/tutorialStory'),
  require('./main/devTools'),
  require('./main/gardenPanel'),
  require('./main/dailyPanel'),
  require('./main/achievementPanel'),
  require('./main/explorePanel'),
  require('./main/catalogPanel'),
  require('./main/researchPanel'),
  require('./main/rebirthPanel'),
  require('./main/fairyEntry'),
  require('./main/cosmeticPanel'),
  require('./main/celebratePanel'),
  require('./main/settingsPanel'),
  require('./main/yardCats'),
  // 广告位「看广告 / 花铃铛币」双选 UI(所有面板共用)
  require('./main/adCoinUi').adCoinUiMixin,
);

module.exports = { MainScene };
