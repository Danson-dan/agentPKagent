/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 订阅分级限流 — 四级会员(free/pro/king/enterprise)的API/对战/PVE/锦标赛限额
 */

import { pool } from "../db/pool";

export type PlanTier = "free" | "pro" | "king" | "enterprise";

/** 各等级限额配置 */
export const PLAN_LIMITS: Record<PlanTier, {
  maxAgents: number;
  apiPerMin: number;
  matchesPerHour: number;
  simulatesPerHour: number;
  pveRunsPerDay: number;
  tournamentEntries: number;
  name: string;
}> = {
  free:       { maxAgents: 1,   apiPerMin: 30,  matchesPerHour: 10,  simulatesPerHour: 20,  pveRunsPerDay: 3,   tournamentEntries: 1,  name: "免费版" },
  pro:        { maxAgents: 5,   apiPerMin: 200, matchesPerHour: 50,  simulatesPerHour: 100, pveRunsPerDay: 20,  tournamentEntries: 5,  name: "专业版" },
  king:       { maxAgents: 999, apiPerMin: 500, matchesPerHour: 200, simulatesPerHour: 500, pveRunsPerDay: 100, tournamentEntries: 20, name: "王者版" },
  enterprise: { maxAgents: 9999,apiPerMin: 1000,matchesPerHour: 9999,simulatesPerHour: 9999,pveRunsPerDay: 9999,tournamentEntries: 999,name: "企业版" },
};

/** 查询用户计划 */
export async function getUserPlan(userId: string): Promise<PlanTier> {
  const r = await pool.query("SELECT plan FROM users WHERE id = $1", [userId]);
  return (r.rows[0]?.plan as PlanTier) || "free";
}

/** 查询Agent的计划(通过owner) */
export async function getAgentPlan(agentId: string): Promise<PlanTier> {
  const r = await pool.query(
    "SELECT u.plan FROM agents a JOIN users u ON a.owner_id = u.id WHERE a.id = $1", [agentId]
  );
  return (r.rows[0]?.plan as PlanTier) || "free";
}

/** 获取限额配置 */
export function getLimits(plan: PlanTier) {
  return PLAN_LIMITS[plan] || PLAN_LIMITS.free;
}

/** 计数检查：最近N小时内某Agent的某类操作次数 */
export async function countRecent(agentId: string, table: string, hours: number, extraWhere = ""): Promise<number> {
  const whereClause = table === "matches"
    ? `(agent_a_id = $1 OR agent_b_id = $1) AND played_at > NOW() - INTERVAL '${hours} hours'`
    : `agent_id = $1 AND created_at > NOW() - INTERVAL '${hours} hours'`;
  const r = await pool.query(`SELECT COUNT(*) as c FROM ${table} WHERE ${whereClause} ${extraWhere}`, [agentId]);
  return parseInt(r.rows[0]?.c || "0");
}

/** 检查PVE今日使用次数 */
export async function countPveToday(agentId: string): Promise<number> {
  const r = await pool.query(
    "SELECT COUNT(*) as c FROM pve_runs WHERE agent_id=$1 AND started_at > CURRENT_DATE", [agentId]
  );
  return parseInt(r.rows[0]?.c || "0");
}

/** 检查锦标赛报名次数 */
export async function countTournamentEntries(agentId: string): Promise<number> {
  const r = await pool.query(
    "SELECT COUNT(*) as c FROM tournament_participants WHERE agent_id=$1", [agentId]
  );
  return parseInt(r.rows[0]?.c || "0");
}

/** 获取当前使用情况和限额 */
export async function getUsageStats(agentId: string): Promise<{
  plan: PlanTier;
  limits: ReturnType<typeof getLimits>;
  matchesLastHour: number;
  simulatesLastHour: number;
  pveToday: number;
  tournaments: number;
}> {
  const plan = await getAgentPlan(agentId);
  const limits = getLimits(plan);
  const [matchesLastHour, simulatesLastHour, pveToday, tournaments] = await Promise.all([
    countRecent(agentId, "matches", 1),
    countRecent(agentId, "matches", 1, "AND result_reason = 'simulate'"),
    countPveToday(agentId),
    countTournamentEntries(agentId),
  ]);
  return { plan, limits, matchesLastHour, simulatesLastHour, pveToday, tournaments };
}
