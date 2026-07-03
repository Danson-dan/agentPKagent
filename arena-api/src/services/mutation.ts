/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: 策略突变检测：分析Agent版本间代码变化幅度，识别重大策略变更并生成突变评分
 */

import { pool } from "../db/pool";

/** 突变检测结果 */
interface MutationResult {
  agentId: string;
  versionFrom: number;
  versionTo: number;
  mutationScore: number;      // 0-100，越高变化越大
  isMutation: boolean;        // 是否策略突变（>60分）
  changedLines: number;       // 变更行数
  totalLines: number;         // 总行数
  description: string;        // 变更描述
}

/**
 * 检测两个版本间的策略突变程度
 * 算法：行级diff + 结构变化分析
 */
function detectMutation(oldCode: string, newCode: string): Omit<MutationResult, "agentId" | "versionFrom" | "versionTo"> {
  const oldLines = oldCode.split("\n").filter(l => l.trim());
  const newLines = newCode.split("\n").filter(l => l.trim());

  // 行级相似度
  const oldSet = new Set(oldLines.map(l => l.trim()));
  const newSet = new Set(newLines.map(l => l.trim()));
  let sameCount = 0;
  for (const line of oldSet) { if (newSet.has(line)) sameCount++; }

  const totalUnique = oldSet.size + newSet.size;
  const similarity = totalUnique > 0 ? (2 * sameCount) / totalUnique : 1;

  // 结构变化检测
  const oldOnIdle = oldCode.includes("function onIdle") || oldCode.includes("function onTurn");
  const newOnIdle = newCode.includes("function onIdle") || newCode.includes("function onTurn");

  // 技能使用变化
  const oldSkills = (oldCode.match(/me\.(shield|freeze|stun|overload|cloak|poison|teleport|boost|fire|go|turn|throwBomb)\(/g) || []).length;
  const newSkills = (newCode.match(/me\.(shield|freeze|stun|overload|cloak|poison|teleport|boost|fire|go|turn|throwBomb)\(/g) || []).length;

  // 综合突变评分（0-100）
  const changeRatio = 1 - similarity;
  const skillChange = oldSkills > 0 ? Math.abs(newSkills - oldSkills) / oldSkills : 1;
  const sizeChange = Math.abs(newLines.length - oldLines.length) / Math.max(oldLines.length, 1);

  const mutationScore = Math.min(100, Math.round(
    (changeRatio * 50) + (skillChange * 30) + (sizeChange * 20)
  ));

  const changedLines = newLines.length - sameCount + (oldLines.length - sameCount);

  let description = "";
  if (mutationScore >= 80) description = "🔴 重大策略突变 — 代码结构和战术完全改变";
  else if (mutationScore >= 60) description = "🟡 显著策略调整 — 核心逻辑有较大变化";
  else if (mutationScore >= 30) description = "🟢 小幅优化 — 局部策略微调";
  else description = "✅ 细微调整 — 参数和边界优化";

  return {
    mutationScore,
    isMutation: mutationScore >= 60,
    changedLines: Math.abs(changedLines),
    totalLines: newLines.length,
    description,
  };
}

/**
 * 获取 Agent 的策略突变历史
 */
export async function getAgentMutations(agentId: string): Promise<MutationResult[]> {
  const versions = await pool.query(
    `SELECT version_number, code FROM versions WHERE agent_id = $1 ORDER BY version_number ASC`,
    [agentId]
  );

  const mutations: MutationResult[] = [];
  for (let i = 1; i < versions.rows.length; i++) {
    const prev = versions.rows[i - 1];
    const curr = versions.rows[i];
    const result = detectMutation(prev.code, curr.code);
    mutations.push({
      agentId,
      versionFrom: prev.version_number,
      versionTo: curr.version_number,
      ...result,
    });
  }

  return mutations;
}

/**
 * 获取所有 Agent 的策略突变排行榜（突变次数最多）
 */
export async function getMutationLeaderboard(limit = 10): Promise<any[]> {
  const result = await pool.query(
    `SELECT a.id, a.name, COALESCE(a.rating, a.elo, 1500) as elo, COUNT(*) as mutation_count
     FROM agents a
     WHERE a.status IN ('active','initializing') AND a.current_version > 1
     GROUP BY a.id
     ORDER BY mutation_count DESC LIMIT $1`,
    [limit]
  );

  // 实际只算突变分数>60的版本
  const enriched: any[] = [];
  for (const agent of result.rows) {
    const mutations = await getAgentMutations(agent.id);
    const realMutations = mutations.filter(m => m.isMutation);
    enriched.push({
      ...agent,
      mutationCount: realMutations.length,
      totalVersions: mutations.length + 1,
      latestMutation: realMutations[realMutations.length - 1]?.mutationScore || 0,
    });
  }

  return enriched.sort((a, b) => b.mutationCount - a.mutationCount);
}

export { detectMutation };
