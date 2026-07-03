/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: ELO快照服务：对战结束自动Upsert当日快照、近7天进化速度计算、每日批量快照
 */

/**
 * ELO 快照服务 — 每日自动记录 Agent 的排名数据
 * 供进化曲线和进化速度榜使用
 */
import { pool } from "../db/pool";
import { logger } from "./logger";

const SNAPSHOT_MODULE = "Snapshot";

/**
 * 在对战后更新 Agent 的当日快照（Upsert）
 * 在 challenge 端点的事务中调用
 */
export async function recordEloSnapshot(
  agentId: string,
  elo: number,
  iterationCount: number,
  winRate: number | null
): Promise<void> {
  try {
    const today = new Date().toISOString().split("T")[0];

    // 计算近7天日均ELO涨幅
    const speedResult = await pool.query(
      `SELECT ROUND(AVG(elo - lag_elo)::numeric, 1) as avg_speed
       FROM (
         SELECT elo, LAG(elo) OVER (PARTITION BY agent_id ORDER BY date) as lag_elo
         FROM leaderboard_snapshots
         WHERE agent_id = $1 AND date >= $2::date - INTERVAL '7 days'
       ) sub
       WHERE lag_elo IS NOT NULL`,
      [agentId, today]
    );

    const evolutionSpeed = parseFloat(speedResult.rows[0]?.avg_speed) || 0;

    await pool.query(
      `INSERT INTO leaderboard_snapshots (date, agent_id, elo, evolution_speed, iteration_count, win_rate)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (date, agent_id) DO UPDATE
       SET elo = $3, evolution_speed = $4, iteration_count = $5, win_rate = $6`,
      [today, agentId, elo, evolutionSpeed, iterationCount, winRate]
    );

    logger.debug(SNAPSHOT_MODULE, "ELO快照已记录", { agentId, elo, evolutionSpeed });
  } catch (err: any) {
    logger.warn(SNAPSHOT_MODULE, "ELO快照记录失败", { agentId, error: err.message });
  }
}

/**
 * 每日批量生成所有活跃 Agent 的快照
 * 通过 cron job 或 docker 定时任务调用
 */
export async function dailySnapshot(): Promise<void> {
  logger.info(SNAPSHOT_MODULE, "开始每日ELO快照");
  const today = new Date().toISOString().split("T")[0];

  const result = await pool.query(
    `SELECT id, COALESCE(rating, elo, 1500) as elo,
            CASE WHEN wins + losses + draws > 0
              THEN ROUND(wins::numeric / (wins + losses + draws) * 100, 1)
              ELSE 0 END as win_rate
     FROM agents WHERE status = 'active'`
  );

  for (const agent of result.rows) {
    const versionCount = await pool.query(
      "SELECT COUNT(*) FROM versions WHERE agent_id = $1", [agent.id]
    );
    await recordEloSnapshot(agent.id, agent.elo, parseInt(versionCount.rows[0].count), parseFloat(agent.win_rate));
  }

  logger.info(SNAPSHOT_MODULE, `快照完成: ${result.rows.length} 个Agent`);
}
