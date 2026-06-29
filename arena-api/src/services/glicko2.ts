/**
 * @Author: Danson zheng
 * @Date: 2026-06-29
 * @Description: Glicko-2 评分系统 — 替代ELO，rating+RD+volatility三参数，新Agent高不确定性
 *
 * Glicko-2 参数:
 *   - rating (μ) — 评分，初始1500
 *   - rd (φ) — 评分偏差，初始350(新Agent高不确定性→快速定位真实水平)
 *   - volatility (σ) — 波动率，初始0.06，衡量评分稳定性
 *
 * 参考: Mark Glickman, "Example of the Glicko-2 system" (2016)
 */

// 系统常量
const TAU = 0.5;           // volatility 变化约束
const CONVERGENCE = 0.000001; // 迭代收敛阈值
const GLICKO2_SCALE = 173.7178; // ln(10)/400 的倒数，Glicko→Glicko-2 比例因子

/** Glicko-2 评分结果 */
export interface Glicko2Result {
  rating: number;
  rd: number;
  volatility: number;
}

/**
 * 更新单个 Agent 的 Glicko-2 评分
 * @param rating 当前评分 μ
 * @param rd 当前评分偏差 φ
 * @param volatility 当前波动率 σ
 * @param opponents 对手列表 [{rating, rd, score}]，score: 1=胜 0=负 0.5=平
 * @returns 新的 { rating, rd, volatility }
 */
export function updateRating(
  rating: number,
  rd: number,
  volatility: number,
  opponents: { rating: number; rd: number; score: number }[],
): Glicko2Result {
  if (opponents.length === 0) {
    // 没有对手：只应用时间衰减(rd增加)
    const newRd = Math.min(Math.sqrt(rd ** 2 + volatility ** 2), 350);
    return { rating, rd: newRd, volatility };
  }

  // Step 1: 转换到 Glicko-2 尺度
  const mu = (rating - 1500) / GLICKO2_SCALE;
  const phi = rd / GLICKO2_SCALE;

  // Step 2: 计算方差 v 和期望得分差值 Δ
  let v_inv = 0;
  let delta = 0;
  for (const opp of opponents) {
    const phi_j = opp.rd / GLICKO2_SCALE;
    const g = gFunction(phi_j);
    const mu_j = (opp.rating - 1500) / GLICKO2_SCALE;
    const E = eFunction(mu, mu_j, g);
    v_inv += g ** 2 * E * (1 - E);
    delta += g * (opp.score - E);
  }

  const variance = v_inv > 0 ? 1 / v_inv : 999;
  delta *= variance;

  // Step 3: 更新 volatility (迭代求解)
  const newVolatility = computeNewVolatility(volatility, phi, variance, delta);

  // Step 4: 更新 RD
  const phi_star = Math.sqrt(phi ** 2 + newVolatility ** 2);
  const newPhi = 1 / Math.sqrt(1 / phi_star ** 2 + 1 / variance);

  // Step 5: 更新 rating
  const newMu = mu + newPhi ** 2 * delta / variance;

  // 转换回 Glicko 尺度
  return {
    rating: Math.round(1500 + newMu * GLICKO2_SCALE),
    rd: Math.round(newPhi * GLICKO2_SCALE),
    volatility: Math.round(newVolatility * 100000) / 100000,
  };
}

/** g(φ) 函数 */
function gFunction(phi: number): number {
  return 1 / Math.sqrt(1 + 3 * phi ** 2 / Math.PI ** 2);
}

/** E(μ, μj, g) 预期得分函数 */
function eFunction(mu: number, mu_j: number, g: number): number {
  return 1 / (1 + Math.exp(-g * (mu - mu_j)));
}

/** 迭代求解新 volatility */
function computeNewVolatility(sigma: number, phi: number, variance: number, delta: number): number {
  let a = Math.log(sigma ** 2);
  const delta2 = delta ** 2;
  const phi2 = phi ** 2;

  function f(x: number): number {
    const ex = Math.exp(x);
    return (ex * (delta2 - phi2 - variance - ex)) / (2 * (phi2 + variance + ex) ** 2) - (x - a) / TAU ** 2;
  }

  // 确定上下界
  let A = a;
  let B: number;
  if (delta2 > phi2 + variance) {
    B = Math.log(delta2 - phi2 - variance);
  } else {
    let k = 1;
    while (f(a - k * TAU) < 0) k++;
    B = a - k * TAU;
  }

  // Illinois 算法求根
  let fA = f(A), fB = f(B);
  for (let i = 0; i < 20; i++) {
    const C = A + (A - B) * fA / (fB - fA);
    const fC = f(C);
    if (Math.abs(fC) < CONVERGENCE) return Math.exp(C / 2);
    if (fC * fB <= 0) { A = B; fA = fB; } else { fA /= 2; }
    B = C; fB = fC;
  }
  return Math.exp(B / 2);
}

/** 计算预期胜率（用于匹配和展示） */
export function expectedScore(myRating: number, myRd: number, oppRating: number, oppRd: number): number {
  const phi = Math.sqrt(myRd ** 2 + oppRd ** 2) / GLICKO2_SCALE;
  return 1 / (1 + Math.exp(-gFunction(phi) * (myRating - oppRating) / GLICKO2_SCALE));
}

/** 初始值 */
export function initialRating(): Glicko2Result {
  return { rating: 1500, rd: 350, volatility: 0.06 };
}

// ============ 🏯 修仙段位系统 ============

const CULTIVATION_TIERS: { name: string; emoji: string; min: number; color: string }[] = [
  { name: "化神期",  emoji: "🧘", min: 2300, color: "#e040fb" },
  { name: "元婴期",  emoji: "🔮", min: 2000, color: "#7c4dff" },
  { name: "金丹期",  emoji: "⚜️", min: 1700, color: "#ffd600" },
  { name: "筑基期",  emoji: "🏗️", min: 1400, color: "#4caf50" },
  { name: "练气期",  emoji: "🌱", min: 1100, color: "#90a4ae" },
  { name: "凡人",    emoji: "👤", min: 0,    color: "#78909c" },
];

export function getRankTier(rating: number): { name: string; emoji: string; color: string } {
  for (const tier of CULTIVATION_TIERS) {
    if (rating >= tier.min) return { name: tier.name, emoji: tier.emoji, color: tier.color };
  }
  return CULTIVATION_TIERS[CULTIVATION_TIERS.length - 1];
}

export const RANK_TIERS = CULTIVATION_TIERS;
