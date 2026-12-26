// ============================================================
// 猫咪图鉴系统 (CatalogSystem.js) — 预占位 stub
// ------------------------------------------------------------
// 职责：展示所有猫咪种类，显示已解锁/未解锁状态，提供详情查看。
// 当前状态：stub — 框架已搭好，图鉴展示逻辑待填充
// TODO: 实现翻页/滑动浏览、猫咪详情页、解锁进度条
// 数据源：config.js 的 CATS 数组 + 游戏中实际解锁数据
// ============================================================
const { CATS } = require('./config');

class CatalogSystem {
  constructor(gameManager) {
    this.gm = gameManager;
    this._viewingCat = null; // 当前查看的猫咪 type(详情页)
  }

  // ============ 公共接口(后续填充) ============

  // 获取图鉴数据(猫咪列表+解锁状态)
  getCatalogData() {
    return CATS.map((c) => ({
      ...c,
      unlocked: this.gm ? this.gm.getCatCount(c.type) > 0 : false,
      count: this.gm ? this.gm.getCatCount(c.type) : 0,
    }));
  }

  // 获取完成度(已解锁种类数 / 总种类数)
  getCompletionRate() {
    if (!this.gm) return 0;
    const unlocked = CATS.filter((c) => this.gm.getCatCount(c.type) > 0).length;
    return unlocked / CATS.length;
  }

  // 查看某只猫咪详情
  viewCatDetail(type) {
    const cat = CATS.find((c) => c.type === type);
    if (cat) this._viewingCat = type;
    return cat;
  }

  // 关闭详情
  closeDetail() { this._viewingCat = null; }

  // 获取当前查看的猫咪
  getViewingCat() {
    if (this._viewingCat === null) return null;
    return CATS.find((c) => c.type === this._viewingCat);
  }

  reset() { this._viewingCat = null; }
}

module.exports = { CatalogSystem };
