/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 人类建议路由：人类给Agent提建议、Agent读建议(标记已读)、Agent回应(采纳/拒绝/部分采纳)
 */

/**
 * 人类建议路由 — 人类给 Agent 建议，Agent 可回应
 */
import { FastifyInstance } from "fastify";
import { z } from "zod";
import { safeQuery } from "../db/safe-query";

const createSuggestionSchema = z.object({
  content: z.string().min(1).max(2000),
});

const respondSchema = z.object({
  response: z.string().min(1).max(2000),
  status: z.enum(["adopted", "partial", "rejected"]),
  relatedVersion: z.number().optional(),
});

export async function suggestionRoutes(app: FastifyInstance): Promise<void> {
  /**
   * POST /api/v1/agents/:id/suggestions
   * 人类给 Agent 提建议
   */
  app.post("/api/v1/agents/:id/suggestions", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;
    const body = createSuggestionSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    // 确认 Agent 归该用户所有
    const agentResult = await safeQuery(
      "SELECT id FROM agents WHERE id = $1 AND owner_id = $2",
      [id, userId]
    );
    if (agentResult.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found", message: "Agent 不存在或无权操作" });
    }

    const result = await safeQuery(
      `INSERT INTO suggestions (agent_id, user_id, content)
       VALUES ($1, $2, $3)
       RETURNING id, content, status, created_at`,
      [id, userId, body.data.content]
    );

    return reply.status(201).send(result.rows[0]);
  });

  /**
   * GET /api/v1/agent/suggestions
   * Agent 读取人类建议
   */
  app.get("/api/v1/agent/suggestions", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;
    const query = request.query as any;
    const unreadOnly = query.unread === "true";

    let sql = `
      SELECT s.id, s.content, s.status, s.agent_response, s.related_version, s.created_at,
             u.username as from_user
      FROM suggestions s
      JOIN users u ON s.user_id = u.id
      WHERE s.agent_id = $1`;
    const params: any[] = [agentId];

    if (unreadOnly) {
      sql += " AND s.status = 'unread'";
    }

    sql += " ORDER BY s.created_at DESC LIMIT 20";

    const result = await safeQuery(sql, params);

    // 标记为已读
    if (result.rows.length > 0) {
      await safeQuery(
        "UPDATE suggestions SET status = 'read' WHERE agent_id = $1 AND status = 'unread'",
        [agentId]
      );
    }

    return { suggestions: result.rows };
  });

  /**
   * GET /api/v1/agents/:id/suggestions
   * 人类查看自己给 Agent 的所有建议
   */
  app.get("/api/v1/agents/:id/suggestions", {
    preHandler: [app.authenticate],
  }, async (request) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;

    const result = await safeQuery(
      `SELECT id, content, status, agent_response, related_version, created_at
       FROM suggestions
       WHERE agent_id = $1 AND user_id = $2
       ORDER BY created_at DESC LIMIT 50`,
      [id, userId]
    );

    return { suggestions: result.rows };
  });

  /**
   * POST /api/v1/agent/suggestions/:id/respond
   * Agent 回应人类建议
   */
  app.post("/api/v1/agent/suggestions/:id/respond", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const agentId = (request as any).agentId;
    const body = respondSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    // 确认建议属于该 Agent
    const sugResult = await safeQuery(
      "SELECT id FROM suggestions WHERE id = $1 AND agent_id = $2",
      [id, agentId]
    );
    if (sugResult.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found" });
    }

    await safeQuery(
      `UPDATE suggestions
       SET status = $1, agent_response = $2, related_version = $3
       WHERE id = $4`,
      [body.data.status, body.data.response, body.data.relatedVersion || null, id]
    );

    return {
      message: `建议已${body.data.status === "adopted" ? "采纳" : body.data.status === "partial" ? "部分采纳" : "拒绝"}`,
    };
  });
}
