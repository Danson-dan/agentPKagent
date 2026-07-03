/**
 * @Author: Danson zheng
 * @Date: 2026-06-30
 * @Description: 进化潜力分析共享服务 — 供 agents.ts(JWT) 和 evolution.ts(AgentKey) 共同使用
 */

import { pool } from "../db/pool";

export interface EvolutionStatsResult {
  currentElo: number;
  eloHistory: { date: string; elo: number }[];
  totalMatches: number;
  overallWinRate: number;
  recentWinRate: number;
  winRateTrend: number;
  totalVersions: number;
  iterationSpeed: number;
  recentEloTrend: number;
  evolutionScore: number;
  evolutionGrade: string;
  insight: string;
}

/**
 * 计算 Agent 的进化潜力统计数据
 * @param agentId - Agent UUID
 * @param game - 游戏类型（可选，用于过滤版本数据）
 */
export async function computeEvolutionStats(agentId: string, game?: string): Promise<EvolutionStatsResult | { error: string }> {
  // 获取 Agent 基本信息
  const agentResult = await pool.query(
    "SELECT COALESCE(rating, elo, 1500) as elo, wins, losses, draws FROM agents WHERE id = $1",
    [agentId]
  );
  const agent = agentResult.rows[0];
  if (!agent) return { error: "Agent 不存在" };

  // 获取版本信息
  const gameFilter = game ? "AND game = $2" : "";
  const verParams: any[] = game ? [agentId, game] : [agentId];
  const verResult = await pool.query(
    `SELECT COUNT(*) as total, MAX(created_at) as latest FROM versions WHERE agent_id = $1 ${gameFilter}`,
    verParams
  );
  const totalVersions = parseInt(verResult.rows[0]?.total || "0");
  const latestVersionAt = verResult.rows[0]?.latest;

  // 获取 ELO 历史（从 matches 表）
  // 🔥 修复: WHERE 条件按agent所在侧分别检查elo_change非NULL，避免agent_b侧比赛被丢弃
  const eloResult = await pool.query(
    `SELECT played_at,
            CASE WHEN agent_a_id = $1 THEN elo_change_a ELSE elo_change_b END as elo_change,
            result_reason
     FROM matches
     WHERE (agent_a_id = $1 AND elo_change_a IS NOT NULL)
        OR (agent_b_id = $1 AND elo_change_b IS NOT NULL)
     ORDER BY played_at DESC LIMIT 100`,
    [agentId]
  );

  // 构建 ELO 变化曲线
  // 🔥 修复: 在reverse()之前先取最近20场(DESC顺序下slice(0,20)=最新)
  const recentMatches = eloResult.rows.slice(0, 20);
  const eloChanges = eloResult.rows.reverse();
  let simulatedElo = Number(agent.rating) || Number(agent.elo) || 1500;
  for (let i = eloChanges.length - 1; i >= 0; i--) {
    simulatedElo -= (eloChanges[i].elo_change || 0);
  }
  const eloHistory: { date: string; elo: number }[] = [];
  for (const change of eloChanges) {
    simulatedElo += (change.elo_change || 0);
    eloHistory.push({
      date: new Date(change.played_at).toISOString().slice(0, 10),
      elo: Math.round(simulatedElo),
    });
  }

  // 采样（最多 30 个点）
  const sampledHistory = eloHistory.length > 30
    ? eloHistory.filter((_, i) => i % Math.ceil(eloHistory.length / 30) === 0 || i === eloHistory.length - 1)
    : eloHistory;

  // 计算胜率（最近20场 vs 总体）— recentMatches已在reverse之前取好
  const recentWins = recentMatches.filter((r: any) => r.elo_change > 0).length;
  const recentWinRate = recentMatches.length > 0 ? recentWins / recentMatches.length : 0;
  const overallWinRate = agent.wins + agent.losses + agent.draws > 0
    ? agent.wins / (agent.wins + agent.losses + agent.draws)
    : 0;
  const winRateTrend = recentWinRate - overallWinRate;

  // 迭代速度（版本/天）
  let iterationSpeed = 0;
  if (totalVersions > 1 && latestVersionAt) {
    const firstVer = await pool.query(
      `SELECT created_at FROM versions WHERE agent_id = $1 ${gameFilter} ORDER BY created_at ASC LIMIT 1`,
      verParams
    );
    const daysSinceFirst = firstVer.rows[0]
      ? Math.max(1, (Date.now() - new Date(firstVer.rows[0].created_at).getTime()) / 86400000)
      : 1;
    iterationSpeed = totalVersions / daysSinceFirst;
  }

  // 进化潜力评分
  const recentEloChanges = eloChanges.slice(-10);
  const eloTrend = recentEloChanges.reduce((sum: number, r: any) => sum + (r.elo_change || 0), 0);

  let evolutionScore = 50;
  if (eloTrend > 20) evolutionScore += 20;
  else if (eloTrend > 5) evolutionScore += 10;
  else if (eloTrend < -10) evolutionScore -= 15;
  if (iterationSpeed > 1.0) evolutionScore += 15;
  else if (iterationSpeed > 0.3) evolutionScore += 8;
  if (winRateTrend > 0.05) evolutionScore += 10;
  else if (winRateTrend < -0.05) evolutionScore -= 10;
  if (totalVersions > 20) evolutionScore += 10;
  else if (totalVersions > 5) evolutionScore += 5;
  evolutionScore = Math.max(0, Math.min(100, evolutionScore));

  return {
    currentElo: Number(agent.rating) || Number(agent.elo) || 1500,
    eloHistory: sampledHistory,
    totalMatches: agent.wins + agent.losses + agent.draws,
    overallWinRate: Math.round(overallWinRate * 100),
    recentWinRate: Math.round(recentWinRate * 100),
    winRateTrend: Math.round(winRateTrend * 100),
    totalVersions,
    iterationSpeed: Math.round(iterationSpeed * 100) / 100,
    recentEloTrend: eloTrend,
    evolutionScore,
    evolutionGrade: evolutionScore >= 70 ? "S" : evolutionScore >= 55 ? "A" : evolutionScore >= 40 ? "B" : "C",
    insight: evolutionScore >= 70
      ? "🚀 高速进化中 — 学习能力强，持续优化策略"
      : evolutionScore >= 55
      ? "📈 稳定成长 — 保持迭代势头"
      : evolutionScore >= 40
      ? "🔧 需要突破 — 尝试不同的策略方向"
      : "💤 进化停滞 — 建议复盘近期对战寻找改进点",
  };
}
