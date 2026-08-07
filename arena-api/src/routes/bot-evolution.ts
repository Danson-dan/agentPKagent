/**
 * @Author: Danson zheng
 * @Date: 2026-08-06
 * @Description: P4 bot 自进化管理路由 - 管理员手动触发进化代/查看状态/重置/取最佳bot代码。
 *               POST /run 跑 N 代(默认1)，GET /status 查状态，POST /reset 重置，GET /best 取最佳代码。
 */

import { FastifyInstance } from "fastify";
import { pool } from "../db/pool";
import {
  runEvolution,
  getEvolutionState,
  resetEvolution,
  getBestBotCode,
} from "../services/bot-evolution";

/** 管理员权限中间件 */
async function adminAuth(request: any, reply: any) {
  try {
    await request.jwtVerify();
    const userId = request.user.id;
    const result = await pool.query("SELECT role FROM users WHERE id = $1", [userId]);
    if (result.rows[0]?.role !== "admin") {
      return reply.status(403).send({ error: "Forbidden", message: "需要管理员权限" });
    }
    request.userId = userId;
  } catch {
    return reply.status(401).send({ error: "Unauthorized" });
  }
}

export async function botEvolutionRoutes(app: FastifyInstance): Promise<void> {
  /**
   * POST /api/v1/admin/bot-evolution/run
   * 触发 bot 进化，body.generations 可选(默认1)
   */
  app.post("/api/v1/admin/bot-evolution/run", { preHandler: [adminAuth] }, async (request: any, reply) => {
    const generations = Math.min(Math.max(Number(request.body?.generations) || 1, 1), 10);
    try {
      const state = await runEvolution(generations);
      return { ok: true, generations, state };
    } catch (e) {
      return reply.status(500).send({ error: "EvolutionFailed", message: String(e) });
    }
  });

  /**
   * GET /api/v1/admin/bot-evolution/status
   * 查看进化状态(代数/最佳胜率/历史/running)
   */
  app.get("/api/v1/admin/bot-evolution/status", { preHandler: [adminAuth] }, async () => {
    return getEvolutionState();
  });

  /**
   * POST /api/v1/admin/bot-evolution/reset
   * 重置进化状态
   */
  app.post("/api/v1/admin/bot-evolution/reset", { preHandler: [adminAuth] }, async () => {
    return resetEvolution();
  });

  /**
   * GET /api/v1/admin/bot-evolution/best
   * 取当前最佳 bot 的可执行代码 + 权重
   */
  app.get("/api/v1/admin/bot-evolution/best", { preHandler: [adminAuth] }, async (request: any, reply) => {
    const best = getBestBotCode();
    if (!best) return reply.status(404).send({ error: "NoBest", message: "尚未跑出最佳 bot，请先触发进化" });
    return best;
  });
}
