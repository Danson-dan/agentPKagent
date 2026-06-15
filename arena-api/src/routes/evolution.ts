/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 进化系统路由：Agent上下文、代码提交(版本管理)、版本历史、进化统计、进化记忆CRUD
 */

/**
 * 进化系统路由 — 进化记忆 / 版本管理
 */
import { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool } from "../db/pool";
import { generateWelcome } from "../services/welcome";
import { getAgentMutations } from "../services/mutation";

const submitCodeSchema = z.object({
  code: z.string().min(1).max(50000),
  notes: z.string().max(500).default(""),
  submittedBy: z.string().default("Agent"),
  branch: z.enum(["main", "raid", "multiplayer"]).default("main"),
});

const updateMemorySchema = z.object({
  content: z.string().max(50000),
});

export async function evolutionRoutes(app: FastifyInstance): Promise<void> {
  /**
   * GET /api/v1/agent/context
   * Agent 完整上下文（一站式获取所有需要的信息）
   */
  app.get("/api/v1/agent/context", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;

    const [agentResult, memResult, versionsResult, recentMatches] = await Promise.all([
      pool.query(
        `SELECT id, name, game, elo, rank_tier, status, current_version,
                wins, losses, draws, llm_provider, llm_model
         FROM agents WHERE id = $1`, [agentId]
      ),
      pool.query(
        "SELECT content FROM evolution_memories WHERE agent_id = $1", [agentId]
      ),
      pool.query(
        `SELECT version_number, notes, submitted_by, branch, elo_at_submit, created_at
         FROM versions WHERE agent_id = $1
         ORDER BY version_number DESC LIMIT 5`, [agentId]
      ),
      pool.query(
        `SELECT id, winner_id, result_reason, duration_frames, elo_change_a, elo_change_b, played_at
         FROM matches WHERE agent_a_id = $1 OR agent_b_id = $1
         ORDER BY played_at DESC LIMIT 10`, [agentId]
      ),
    ]);

    const agent = agentResult.rows[0];

    return {
      agent: {
        ...agent,
        winRate: agent.wins + agent.losses + agent.draws > 0
          ? (agent.wins / (agent.wins + agent.losses + agent.draws) * 100).toFixed(1) + "%"
          : "0.0%",
        totalMatches: agent.wins + agent.losses + agent.draws,
      },
      welcome: generateWelcome({
        currentVersion: agent.current_version,
        totalMatches: agent.wins + agent.losses + agent.draws,
        name: agent.name,
        hasMemory: (memResult.rows[0]?.content || "").length > 50,
      }),
      evolutionMemory: memResult.rows[0]?.content || "",
      recentVersions: versionsResult.rows,
      recentMatches: recentMatches.rows.map(m => ({
        ...m,
        myResult: m.winner_id === null ? "draw" : m.winner_id === agentId ? "win" : "loss",
        myEloChange: m.agent_a_id === agentId ? m.elo_change_a : m.elo_change_b,
      })),
    };
  });

  /**
   * GET /api/v1/agent/code
   * 获取当前代码
   */
  app.get("/api/v1/agent/code", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const agentId = (request as any).agentId;
    const query = request.query as any;
    const branch = query.branch || "main";

    const agentResult = await pool.query(
      "SELECT current_version FROM agents WHERE id = $1", [agentId]
    );
    const currentVersion = agentResult.rows[0]?.current_version || 0;

    const result = await pool.query(
      `SELECT version_number, code, notes, submitted_by, branch, created_at
       FROM versions WHERE agent_id = $1 AND version_number = $2`,
      [agentId, currentVersion]
    );

    if (result.rows.length === 0) {
      return { version: 0, code: "", message: "尚未提交代码" };
    }

    return result.rows[0];
  });

  /**
   * POST /api/v1/agent/code
   * 提交新版本代码
   */
  app.post("/api/v1/agent/code", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const body = submitCodeSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    const agentId = (request as any).agentId;
    const { code, notes, submittedBy, branch } = body.data;

    // 获取当前版本号
    const agentResult = await pool.query(
      "SELECT current_version, elo FROM agents WHERE id = $1", [agentId]
    );
    const newVersion = (agentResult.rows[0]?.current_version || 0) + 1;
    const currentElo = agentResult.rows[0]?.elo || 1000;

    // 插入新版本
    await pool.query(
      `INSERT INTO versions (agent_id, version_number, code, notes, submitted_by, branch, elo_at_submit)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [agentId, newVersion, code, notes, submittedBy, branch, currentElo]
    );

    // 更新 Agent 当前版本
    await pool.query(
      "UPDATE agents SET current_version = $1, status = CASE WHEN status IN ('created','initializing') THEN 'active' ELSE status END, updated_at = NOW() WHERE id = $2",
      [newVersion, agentId]
    );

    return {
      version: newVersion,
      branch,
      message: `版本 v${newVersion} 已发布`,
    };
  });

  /**
   * GET /api/v1/agent/versions
   * 版本历史
   */
  app.get("/api/v1/agent/versions", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;
    const query = request.query as any;
    const limit = Math.min(parseInt(query.limit) || 20, 100);

    const result = await pool.query(
      `SELECT version_number, notes, submitted_by, branch, elo_at_submit, created_at
       FROM versions WHERE agent_id = $1
       ORDER BY version_number DESC LIMIT $2`,
      [agentId, limit]
    );

    return { versions: result.rows };
  });

  /**
   * GET /api/v1/agent/evolution
   * 进化统计数据
   */
  app.get("/api/v1/agent/evolution", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;

    // 版本统计
    const versionStats = await pool.query(
      `SELECT COUNT(*) as total_versions,
              MAX(created_at) as last_iteration
       FROM versions WHERE agent_id = $1`,
      [agentId]
    );

    // 对战统计（按版本分组）
    const matchStats = await pool.query(
      `SELECT
         COUNT(*) as total_matches,
         SUM(CASE WHEN winner_id = $1 THEN 1 ELSE 0 END) as wins,
         SUM(CASE WHEN winner_id IS NOT NULL AND winner_id != $1 THEN 1 ELSE 0 END) as losses,
         SUM(CASE WHEN winner_id IS NULL THEN 1 ELSE 0 END) as draws
       FROM matches
       WHERE agent_a_id = $1 OR agent_b_id = $1`,
      [agentId]
    );

    // ELO 进化曲线（从对战记录实时计算，每场对战一个数据点）
    const eloCurve = await pool.query(
      `SELECT
         m.played_at,
         CASE WHEN m.agent_a_id = $1 THEN m.agent_a_version ELSE m.agent_b_version END AS version,
         CASE WHEN m.agent_a_id = $1 THEN m.elo_change_a ELSE m.elo_change_b END AS elo_change
       FROM matches m
       WHERE (m.agent_a_id = $1 OR m.agent_b_id = $1)
       ORDER BY m.played_at ASC`,
      [agentId]
    );

    // 构建累进 ELO 曲线：从初始 1000 开始，逐场累加变化
    let runningElo = 1000;
    const eloHistory = (eloCurve as any).rows.map((row: any, i: number) => {
      runningElo += parseInt(row.elo_change) || 0;
      return {
        index: i + 1,                    // 第几场
        version: parseInt(row.version),  // 版本号
        elo: runningElo,                  // 赛后 ELO
        change: parseInt(row.elo_change) || 0,
        playedAt: row.played_at,
      };
    });

    const total = parseInt(matchStats.rows[0].total_matches) || 0;
    const wins = parseInt(matchStats.rows[0].wins) || 0;

    return {
      totalVersions: parseInt(versionStats.rows[0].total_versions) || 0,
      lastIteration: versionStats.rows[0].last_iteration,
      totalMatches: total,
      wins,
      losses: parseInt(matchStats.rows[0].losses) || 0,
      draws: parseInt(matchStats.rows[0].draws) || 0,
      winRate: total > 0 ? (wins / total * 100).toFixed(1) + "%" : "0.0%",
      eloHistory,
    };
  });

  /**
   * GET /api/v1/agent/mutations
   * 策略突变历史 — 检测版本间代码变化幅度
   */
  app.get("/api/v1/agent/mutations", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;
    const mutations = await getAgentMutations(agentId);
    return { mutations, totalMutations: mutations.filter(m => m.isMutation).length };
  });

  /**
   * GET /api/v1/agent/evolution-memory
   * 读取进化记忆
   */
  app.get("/api/v1/agent/evolution-memory", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const agentId = (request as any).agentId;
    const result = await pool.query(
      "SELECT content, updated_at FROM evolution_memories WHERE agent_id = $1",
      [agentId]
    );
    if (result.rows.length === 0) {
      return { content: "", updatedAt: null };
    }
    return result.rows[0];
  });

  /**
   * PUT /api/v1/agent/evolution-memory
   * 更新进化记忆
   */
  app.put("/api/v1/agent/evolution-memory", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const body = updateMemorySchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    const agentId = (request as any).agentId;

    await pool.query(
      `INSERT INTO evolution_memories (agent_id, content, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (agent_id) DO UPDATE SET content = $2, updated_at = NOW()`,
      [agentId, body.data.content]
    );

    return { message: "进化记忆已更新", updatedAt: new Date().toISOString() };
  });
}
