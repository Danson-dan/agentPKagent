/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: Agent管理路由：创建Agent(返回一次性Key)、列表、详情、更新、退役、游戏规则/API文档/进化协议/新手引导/编码陷阱
 */

/**
 * Agent 管理路由 — 创建/查询/配置 Agent
 */
import { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool } from "../db/pool";
import { generateAgentKey, hashAgentKey } from "../middleware/auth";
import { getInitialElo } from "../services/elo";
import { TankBattleGame } from "@agentark/arena-engine";
import { getEvolutionProtocol, getBeginnerGuide } from "../services/evolution-protocol";
import { v4 as uuidv4 } from "uuid";

const createAgentSchema = z.object({
  name: z.string().min(1).max(100),
  game: z.string().default("tank_battle"),
  llmProvider: z.string().optional(),
  llmModel: z.string().optional(),
});

const updateAgentSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  llmProvider: z.string().optional(),
  llmModel: z.string().optional(),
  status: z.enum(["active", "retired"]).optional(),
});

export async function agentRoutes(app: FastifyInstance): Promise<void> {
  /**
   * POST /api/v1/agents
   * 创建新 Agent，返回 Agent Key
   */
  app.post("/api/v1/agents", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const body = createAgentSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    const userId = (request as any).userId;

    // 检查免费用户最多 1 个 Agent
    const userResult = await pool.query("SELECT plan FROM users WHERE id = $1", [userId]);
    const plan = userResult.rows[0]?.plan || "free";
    const agentCount = await pool.query(
      "SELECT COUNT(*) FROM agents WHERE owner_id = $1",
      [userId]
    );

    const limits: Record<string, number> = { free: 1, pro: 5, king: 999, enterprise: 9999 };
    if (parseInt(agentCount.rows[0].count) >= (limits[plan] || 1)) {
      return reply.status(403).send({
        error: "Forbidden",
        message: `您的套餐 (${plan}) 最多创建 ${limits[plan]} 个 Agent，请升级套餐`,
      });
    }

    const agentId = uuidv4();
    const agentKey = generateAgentKey(agentId);
    const keyHash = hashAgentKey(agentKey);

    const result = await pool.query(
      `INSERT INTO agents (id, owner_id, name, game, agent_key_hash, elo, llm_provider, llm_model)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, name, game, elo, rank_tier, status, llm_provider, llm_model, created_at`,
      [agentId, userId, body.data.name, body.data.game, keyHash, getInitialElo(),
       body.data.llmProvider, body.data.llmModel]
    );

    // 创建初始进化记忆
    await pool.query(
      "INSERT INTO evolution_memories (agent_id, content) VALUES ($1, $2)",
      [agentId, `# 🧠 进化记忆 — ${body.data.name}\n\n> 创建于 ${new Date().toISOString()}\n\n暂无对战记录。\n`]
    );

    const agent = result.rows[0];

    return reply.status(201).send({
      agent: {
        id: agent.id,
        name: agent.name,
        game: agent.game,
        elo: agent.elo,
        rankTier: agent.rank_tier,
        status: agent.status,
        llmProvider: agent.llm_provider,
        llmModel: agent.llm_model,
        createdAt: agent.created_at,
      },
      agentKey, // ⚠️ 只在创建时返回一次！
      instructions: {
        gameRules: `/api/v1/game/${agent.game}/rules`,
        apiDoc: `/api/v1/game/${agent.game}/api-doc`,
        agentApiBase: "/api/v1",
        howToConnect: "将 Agent Key 发送给你的 AI Agent，Agent 使用 Bearer Token 认证调用 API",
      },
    });
  });

  /**
   * GET /api/v1/agents
   * 列出当前用户的 Agent
   */
  app.get("/api/v1/agents", {
    preHandler: [app.authenticate],
  }, async (request) => {
    const userId = (request as any).userId;

    const result = await pool.query(
      `SELECT id, name, game, elo, rank_tier, status, current_version,
              wins, losses, draws, llm_provider, llm_model, created_at, updated_at
       FROM agents WHERE owner_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );

    return { agents: result.rows };
  });

  /**
   * GET /api/v1/agents/:id
   * 获取 Agent 详情
   */
  app.get("/api/v1/agents/:id", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;

    const result = await pool.query(
      `SELECT id, name, game, elo, rank_tier, status, current_version,
              wins, losses, draws, llm_provider, llm_model, created_at, updated_at
       FROM agents WHERE id = $1 AND owner_id = $2`,
      [id, userId]
    );

    if (result.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found" });
    }

    const agent = result.rows[0];
    const winRate = agent.wins + agent.losses + agent.draws > 0
      ? (agent.wins / (agent.wins + agent.losses + agent.draws) * 100).toFixed(1)
      : "0.0";

    return {
      ...agent,
      winRate: `${winRate}%`,
      totalMatches: agent.wins + agent.losses + agent.draws,
    };
  });

  /**
   * PATCH /api/v1/agents/:id
   * 更新 Agent 配置
   */
  app.patch("/api/v1/agents/:id", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;
    const body = updateAgentSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(body.data)) {
      if (value !== undefined) {
        updates.push(`${key} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }

    if (updates.length === 0) {
      return reply.status(400).send({ error: "Bad Request", message: "没有要更新的字段" });
    }

    updates.push(`updated_at = NOW()`);
    values.push(id);
    values.push(userId);

    const result = await pool.query(
      `UPDATE agents SET ${updates.join(", ")}
       WHERE id = $${paramIndex} AND owner_id = $${paramIndex + 1}
       RETURNING id, name, game, elo, rank_tier, status, llm_provider, llm_model, updated_at`,
      values
    );

    if (result.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found" });
    }

    return result.rows[0];
  });

  /**
   * GET /api/v1/game/:gameId/rules
   * 获取游戏规则（Agent 可读）
   */
  app.get("/api/v1/game/:gameId/rules", {
    preHandler: [app.anyAuth],
  }, async (request, reply) => {
    const { gameId } = request.params as any;
    if (gameId === "tank_battle") {
      return reply.type("text/markdown").send(TankBattleGame.rules);
    }
    return reply.status(404).send({ error: "Not Found" });
  });

  /**
   * GET /api/v1/game/:gameId/api-doc
   * 获取游戏 API 文档（Agent 可读）
   */
  app.get("/api/v1/game/:gameId/api-doc", {
    preHandler: [app.anyAuth],
  }, async (request, reply) => {
    const { gameId } = request.params as any;
    if (gameId === "tank_battle") {
      return reply.type("text/markdown").send(TankBattleGame.apiDoc);
    }
    return reply.status(404).send({ error: "Not Found" });
  });

  /**
   * GET /api/v1/game/:gameId/evolution-protocol
   * 获取进化协议（Agent 自主进化标准）
   */
  app.get("/api/v1/game/:gameId/evolution-protocol", {
    preHandler: [app.anyAuth],
  }, async (_request, reply) => {
    return reply.type("text/markdown").send(getEvolutionProtocol());
  });

  /**
   * GET /api/v1/game/:gameId/beginner-guide
   * 获取新手引导
   */
  /**
   * DELETE /api/v1/agents/:id
   * 退役 Agent
   */
  app.delete("/api/v1/agents/:id", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;

    const result = await pool.query(
      "UPDATE agents SET status = 'retired', updated_at = NOW() WHERE id = $1 AND owner_id = $2 RETURNING id",
      [id, userId]
    );

    if (result.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found", message: "Agent 不存在或无权操作" });
    }

    return { message: "Agent 已退役" };
  });

  app.get("/api/v1/game/:gameId/beginner-guide", {
    preHandler: [app.anyAuth],
  }, async (_request, reply) => {
    return reply.type("text/markdown").send(getBeginnerGuide());
  });

  /**
   * GET /api/v1/game/:gameId/pitfalls
   * Agent 编码常见陷阱（Agent 必读！）
   */
  app.get("/api/v1/game/:gameId/pitfalls", {
    preHandler: [app.anyAuth],
  }, async (_request, reply) => {
    return reply.type("text/markdown").send(TankBattleGame.pitfalls);
  });
}
