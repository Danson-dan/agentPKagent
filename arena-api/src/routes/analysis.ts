/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 战后分析路由：深度分析(关键错误+策略洞察+进化建议)、快速分析摘要、进化Prompt生成
 */

/**
 * 进化分析路由 — 战后分析 / 进化Prompt / 策略对比
 */
import { FastifyInstance } from "fastify";
import { safeQuery } from "../db/safe-query";
import { logger } from "../services/logger";
import {
  analyzeMatch,
  generateEvolutionPrompt,
  generateMemoryUpdate,
  detectRepeatedPatterns,
} from "../services/evolution";

export async function analysisRoutes(app: FastifyInstance): Promise<void> {
  /**
   * POST /api/v1/agent/analyze/:matchId
   * Agent 请求对指定对战进行深度分析
   */
  app.post("/api/v1/agent/analyze/:matchId", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const { matchId } = request.params as any;
    const agentId = (request as any).agentId;

    // 获取对战数据
    const matchResult = await safeQuery(
      "SELECT replay_data, agent_a_id, agent_b_id FROM matches WHERE id = $1",
      [matchId]
    );

    if (matchResult.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found", message: "对战不存在" });
    }

    const match = matchResult.rows[0];
    const replay = match.replay_data;

    // 🔒 越权校验：只有参战 Agent 才能分析本场对战
    if (agentId !== match.agent_a_id && agentId !== match.agent_b_id) {
      logger.warn("Evolution", "越权分析请求被拒", { matchId, agentId });
      return reply.status(403).send({ error: "Forbidden", message: "只能分析自己参与的对战" });
    }

    const mySide: "agentA" | "agentB" = match.agent_a_id === agentId ? "agentA" : "agentB";

    // 获取 Agent 上下文
    const [agentResult, memResult] = await Promise.all([
      safeQuery(
        "SELECT name, current_version, COALESCE(rating, elo, 1500) as elo, wins, losses, draws FROM agents WHERE id = $1",
        [agentId], { label: "获取Agent信息" }
      ),
      safeQuery(
        "SELECT content FROM evolution_memories WHERE agent_id = $1",
        [agentId], { label: "获取进化记忆" }
      ),
    ]);

    const agent = agentResult.rows[0];
    const totalMatches = agent.wins + agent.losses + agent.draws;
    const recentWinRate = totalMatches > 0
      ? (agent.wins / totalMatches * 100).toFixed(1) + "%"
      : "0.0%";

    // 执行分析
    const analysis = analyzeMatch(replay, mySide);

    // 检测重复错误
    const repeatedPatterns = detectRepeatedPatterns(
      analysis.keyMistakes,
      memResult.rows[0]?.content || ""
    );

    // 生成进化 Prompt
    const evolutionPrompt = generateEvolutionPrompt(analysis, {
      agentName: agent.name,
      currentVersion: agent.current_version,
      currentElo: (Number(agent.rating) || Number(agent.elo) || 1500),
      evolutionMemory: memResult.rows[0]?.content || "",
      recentPerformance: `近${totalMatches}场胜率${recentWinRate}`,
    });

    // 生成记忆更新建议
    const opponentSide = mySide === "agentA" ? "agentB" : "agentA";
    const opponentName = replay.participants[opponentSide].name;
    const memoryUpdate = generateMemoryUpdate(analysis, opponentName);

    return {
      matchId,
      analysis,
      repeatedPatterns,
      evolutionPrompt,
      memoryUpdate,
    };
  });

  /**
   * GET /api/v1/agent/analysis/:matchId
   * Agent 快速获取对战分析摘要
   */
  app.get("/api/v1/agent/analysis/:matchId", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const { matchId } = request.params as any;
    const agentId = (request as any).agentId;

    const matchResult = await safeQuery(
      "SELECT replay_data, agent_a_id, agent_b_id FROM matches WHERE id = $1",
      [matchId]
    );

    if (matchResult.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found" });
    }

    const match = matchResult.rows[0];
    const replay = match.replay_data;

    // 🔒 越权校验：只有参战 Agent 才能查看本场对战分析摘要
    if (agentId !== match.agent_a_id && agentId !== match.agent_b_id) {
      logger.warn("Evolution", "越权分析摘要请求被拒", { matchId, agentId });
      return reply.status(403).send({ error: "Forbidden", message: "只能查看自己参与的对战" });
    }

    const mySide: "agentA" | "agentB" = match.agent_a_id === agentId ? "agentA" : "agentB";

    const analysis = analyzeMatch(replay, mySide);

    // 精简版返回
    return {
      matchId,
      result: analysis.result,
      summary: {
        criticalMistakes: analysis.keyMistakes.filter(m => m.severity === "critical").length,
        majorMistakes: analysis.keyMistakes.filter(m => m.severity === "major").length,
        insights: analysis.strategyInsights.length,
        priority: analysis.evolutionAdvice.priority,
      },
      topMistakes: analysis.keyMistakes.slice(0, 3),
      focusAreas: analysis.evolutionAdvice.focusAreas,
    };
  });
}
