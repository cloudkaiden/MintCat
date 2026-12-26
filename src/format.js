// 数字格式化：对齐 Unity CatButton.cs / ScoreDisplay.cs 的 FormatNumber

// CatButton.FormatNumber：≥1T→F1+T，≥1B→F1+B，≥1M→F1+M，≥1K→F1+K，否则原数
function fmtBtn(n) {
  if (n >= 1e12) return (n / 1e12).toFixed(1) + 'T';
  if (n >= 1e9) return (n / 1e9).toFixed(1) + 'B';
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
  return Math.floor(n).toString();
}

// ScoreDisplay.FormatNumber：≥1T→F2+T，≥1B→F2+B，≥1M→F2+M，≥10K→F1+K，否则原数
function fmtScore(n) {
  if (n >= 1e12) return (n / 1e12).toFixed(2) + 'T';
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1000000) return (n / 1000000).toFixed(2) + 'M';
  if (n >= 10000) return (n / 1000).toFixed(1) + 'K';
  return Math.floor(n).toString();
}

// 线性插值（对齐 Mathf.Lerp）
function lerp(a, b, t) {
  return a + (b - a) * t;
}

module.exports = { fmtBtn, fmtScore, lerp };
