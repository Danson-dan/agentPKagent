/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: ELO排名计算：K因子(新手40/常规20)、胜负/平局ELO变化、段位判定(青铜~王者)
 */

/**
 * ELO 排名计算
 */

import { getInt } from "./game-config";

const INITIAL_ELO = 1000;

/**
 * 计算 ELO 变化
 * @param winnerElo 胜者 ELO
 * @param loserElo 败者 ELO
 * @param kFactor K 因子（新 Agent 40，常规 20）
 * @returns [胜者变化量, 败者变化量]
 */
export function calculateEloChange(
  winnerElo: number,
  loserElo: number,
  kFactor: number = 20
): [number, number] {
  const expectedWinner = 1 / (1 + Math.pow(10, (loserElo - winnerElo) / 400));
  const change = Math.round(kFactor * (1 - expectedWinner));
  return [change, -change];
}

/**
 * 计算平局 ELO 变化
 */
export function calculateDrawEloChange(
  eloA: number,
  eloB: number,
  kFactor: number = 20
): [number, number] {
  const expectedA = 1 / (1 + Math.pow(10, (eloB - eloA) / 400));
  const changeA = Math.round(kFactor * (0.5 - expectedA));
  return [changeA, -changeA];
}

/**
 * 获取 K 因子
 * 前 20 场使用 K=40，之后 K=20
 */
export async function getKFactorAsync(matchesPlayed: number): Promise<number> {
  const kNew = await getInt("k_factor_new", 40);
  const kNormal = await getInt("k_factor_normal", 20);
  return matchesPlayed < 20 ? kNew : kNormal;
}

// 同步版本(向后兼容)
export function getKFactor(matchesPlayed: number): number {
  return matchesPlayed < 20 ? 40 : 20;
}

/**
 * 计算初始 ELO
 */
export function getInitialElo(): number {
  return INITIAL_ELO;
}

/**
 * 根据 ELO 确定段位
 */
export function getRankTier(elo: number): string {
  if (elo >= 2000) return "king";      // 👑 王者
  if (elo >= 1700) return "diamond";   // 💎 钻石
  if (elo >= 1450) return "platinum";  // 🥇 铂金
  if (elo >= 1250) return "gold";      // 🥈 黄金
  if (elo >= 1100) return "silver";    // 🥉 白银
  return "bronze";                     // 🗿 青铜
}

/** 段位升级所需ELO */
export const RANK_THRESHOLDS: Record<string, { min: number; next: string; nextMin: number }> = {
  bronze:   { min: 0,    next: "白银", nextMin: 1100 },
  silver:   { min: 1100, next: "黄金", nextMin: 1250 },
  gold:     { min: 1250, next: "铂金", nextMin: 1450 },
  platinum: { min: 1450, next: "钻石", nextMin: 1700 },
  diamond:  { min: 1700, next: "王者", nextMin: 2000 },
  king:     { min: 2000, next: "巅峰", nextMin: 9999 },
};

/**
 * 段位显示名称
 */
export function getRankTierDisplay(tier: string): string {
  const map: Record<string, string> = {
    king: "👑 王者",
    diamond: "💎 钻石",
    platinum: "🥇 铂金",
    gold: "🥈 黄金",
    silver: "🥉 白银",
    bronze: "🗿 青铜",
  };
  return map[tier] || tier;
}
