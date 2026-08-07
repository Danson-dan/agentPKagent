/**
 * @Author: Danson zheng
 * @Date: 2026-08-06
 * @Description: 策略画像系统 - 从 agent code(静态正则)+对战 replay(动态统计)提取策略画像，
 *               供服务器 bot 战前自适应选克制策略。getProfile(agentId) 主入口。
 */

import { pool } from "../db/pool";
import { logger } from "./logger";

export type PrimaryStyle = "aggressive" | "stargreedy" | "defensive" | "skill" | "balanced";
export type CounterStyle = "ambush" | "suppress" | "raid" | "turtleneck";

export interface StrategyProfile {
  agentId: string;
  /** 静态特征（from code 正则） */
  codePatterns: string[];
  /** 动态特征（近期 replay 统计均值） */
  avgAccuracy: number;
  avgStarsCollected: number;
  avgShotsFired: number;
  aggressiveness: number;   // 攻击性 0-1
  stargreedy: number;       // 追星倾向 0-1
  defensiveness: number;    // 防守倾向 0-1
  /** 综合主风格 */
  primaryStyle: PrimaryStyle;
  sampleSize: number;
  updatedAt: string;
}

/** 静态分析：正则识别 code 里的策略模式 */
export function analyzeCode(code: string): string[] {
  const patterns: string[] = [];
  const lc = code.toLowerCase();
  if (/bfs|queue|寻路|push\(\[/.test(code)) patterns.push("bfs");
  if (/star|星星|控星|game\.star/.test(lc)) patterns.push("stargreedy");
  if (/shield|护盾/.test(lc)) patterns.push("shield");
  if (/poison|毒/.test(lc)) patterns.push("poison");
  if (/freeze|冰冻|冻结/.test(lc)) patterns.push("freeze");
  if (/teleport|传送/.test(lc)) patterns.push("teleport");
  if (/cloak|隐身|潜行/.test(lc)) patterns.push("cloak");
  if (/enemy\.tank|追击|me\.fire\(\)/.test(code)) patterns.push("aggressive");
  if (/躲|dodge|avoid/.test(lc)) patterns.push("defensive");
  if (/math\.random/.test(code)) patterns.push("random_component");
  return patterns;
}

/** 动态分析：从多场 statistics 聚合 */
export function analyzeStats(statsList: any[]): Partial<StrategyProfile> {
  if (statsList.length === 0) return {};
  const avg = (key: string) => statsList.reduce((s: number, x: any) => s + (Number(x[key]) || 0), 0) / statsList.length;
  const accuracy = avg("accuracy");
  const stars = avg("starsCollected");
  const shots = avg("shotsFired");
  return {
    avgAccuracy: accuracy,
    avgStarsCollected: stars,
    avgShotsFired: shots,
    aggressiveness: Math.min(1, shots / 20),
    stargreedy: Math.min(1, stars / 5),
    defensiveness: Math.max(0, Math.min(1, 0.6 - accuracy)),
  };
}

/** 综合 code + 动态特征，决定主风格 */
function pickStyle(codePatterns: string[], dyn: Partial<StrategyProfile>): PrimaryStyle {
  if (["poison", "freeze", "teleport", "cloak"].some(p => codePatterns.includes(p))) return "skill";
  const a = dyn.aggressiveness || 0;
  const s = dyn.stargreedy || 0;
  if (s > 0.6 && s >= a) return "stargreedy";
  if (a > 0.6) return "aggressive";
  if (codePatterns.includes("shield") || codePatterns.includes("defensive")) return "defensive";
  return "balanced";
}

/** 主入口：取 agent 策略画像 */
export async function getProfile(agentId: string, game: string = "tank_battle"): Promise<StrategyProfile | null> {
  try {
    const codeRes = await pool.query(
      "SELECT code FROM versions WHERE agent_id=$1 AND game=$2 ORDER BY version_number DESC LIMIT 1",
      [agentId, game]
    );
    const code = codeRes.rows[0]?.code || "";
    const codePatterns = code ? analyzeCode(code) : [];

    const matchRes = await pool.query(
      `SELECT replay_data, statistics, agent_a_id, agent_b_id FROM matches
       WHERE (agent_a_id=$1 OR agent_b_id=$1) AND game=$2
       ORDER BY played_at DESC LIMIT 10`,
      [agentId, game]
    );
    const statsList = matchRes.rows.map((r: any) => {
      const side = r.agent_a_id === agentId ? "agentA" : "agentB";
      return (r.statistics && r.statistics[side])
        || (r.replay_data && r.replay_data.statistics && r.replay_data.statistics[side])
        || {};
    });
    const dyn = analyzeStats(statsList);
    const primaryStyle = pickStyle(codePatterns, dyn);

    logger.info("Agent", "生成策略画像", { agentId, primaryStyle, codePatterns, sampleSize: statsList.length });

    return {
      agentId, codePatterns,
      avgAccuracy: dyn.avgAccuracy || 0,
      avgStarsCollected: dyn.avgStarsCollected || 0,
      avgShotsFired: dyn.avgShotsFired || 0,
      aggressiveness: dyn.aggressiveness || 0,
      stargreedy: dyn.stargreedy || 0,
      defensiveness: dyn.defensiveness || 0,
      primaryStyle,
      sampleSize: statsList.length,
      updatedAt: new Date().toISOString(),
    };
  } catch (e) {
    logger.error("Agent", "策略画像生成失败", { agentId, error: String(e) });
    return null;
  }
}

/** 克制关系：给定对手主风格，返回 bot 应采用的克制策略 */
export function counterStyle(oppStyle: PrimaryStyle): CounterStyle {
  switch (oppStyle) {
    case "stargreedy": return "ambush";      // 追星型 -> 伏击截杀
    case "aggressive": return "turtleneck";  // 攻击型 -> 龟缩减伤+控星
    case "defensive": return "raid";         // 防守型 -> 掠夺抢星消耗
    case "skill": return "suppress";         // 技能型 -> 压制紧逼不给技能空间
    case "balanced": default: return "raid";
  }
}
