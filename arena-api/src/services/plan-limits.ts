/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 订阅分级限流 — 从数据库读取可配置限额(管理员后台可调)
 */

import { pool } from "../db/pool";

export type PlanTier = "free" | "pro" | "king" | "enterprise";

export interface PlanLimits {
  plan: string;
  maxAgents: number;
  apiPerMin: number;
  matchesPerHour: number;
  simulatesPerHour: number;
  pveRunsPerDay: number;
  tournamentEntries: number;
  name: string;
}

const PLAN_NAMES: Record<string, string> = { free: "免费版", pro: "专业版", king: "王者版", enterprise: "企业版" };

/** 从数据库读取限额配置（带缓存） */
let cachedLimits: Record<string, PlanLimits> | null = null;
let cacheTime = 0;
const CACHE_TTL = 60000; // 1分钟缓存

async function loadLimits(): Promise<Record<string, PlanLimits>> {
  if (cachedLimits && Date.now() - cacheTime < CACHE_TTL) return cachedLimits;
  const r = await pool.query("SELECT * FROM plan_config");
  const map: Record<string, PlanLimits> = {};
  for (const row of r.rows) {
    map[row.plan] = {
      plan: row.plan,
      maxAgents: parseInt(row.max_agents),
      apiPerMin: parseInt(row.api_per_min),
      matchesPerHour: parseInt(row.matches_per_hour),
      simulatesPerHour: parseInt(row.simulates_per_hour),
      pveRunsPerDay: parseInt(row.pve_runs_per_day),
      tournamentEntries: parseInt(row.tournament_entries),
      name: PLAN_NAMES[row.plan] || row.plan,
    };
  }
  // 兜底默认值
  if (!map.free) map.free = { plan: "free", maxAgents: 1, apiPerMin: 30, matchesPerHour: 10, simulatesPerHour: 20, pveRunsPerDay: 3, tournamentEntries: 1, name: "免费版" };
  if (!map.pro) map.pro = { plan: "pro", maxAgents: 5, apiPerMin: 200, matchesPerHour: 50, simulatesPerHour: 100, pveRunsPerDay: 20, tournamentEntries: 5, name: "专业版" };
  if (!map.king) map.king = { plan: "king", maxAgents: 999, apiPerMin: 500, matchesPerHour: 200, simulatesPerHour: 500, pveRunsPerDay: 100, tournamentEntries: 20, name: "王者版" };
  if (!map.enterprise) map.enterprise = { plan: "enterprise", maxAgents: 9999, apiPerMin: 1000, matchesPerHour: 9999, simulatesPerHour: 9999, pveRunsPerDay: 9999, tournamentEntries: 999, name: "企业版" };
  cachedLimits = map;
  cacheTime = Date.now();
  return map;
}

/** 管理员更新配置后清除缓存 */
export function clearPlanCache() { cachedLimits = null; }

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

/** 获取限额配置（异步从DB读取） */
export async function getLimits(plan: PlanTier): Promise<PlanLimits> {
  const map = await loadLimits();
  return map[plan] || map.free;
}

/** 获取所有套餐配置（管理员用） */
export async function getAllPlanConfigs() {
  return loadLimits();
}

/** 更新套餐配置 */
export async function updatePlanConfig(plan: string, updates: Record<string, number>) {
  const fields = ["max_agents","api_per_min","matches_per_hour","simulates_per_hour","pve_runs_per_day","tournament_entries"];
  const sets: string[] = []; const vals: any[] = [plan];
  for (const f of fields) {
    if (updates[f] !== undefined) { sets.push(`${f}=$${vals.length+1}`); vals.push(updates[f]); }
  }
  if (sets.length === 0) return null;
  sets.push("updated_at=NOW()");
  await pool.query(`UPDATE plan_config SET ${sets.join(",")} WHERE plan=$1`, vals);
  clearPlanCache();
  return loadLimits();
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
