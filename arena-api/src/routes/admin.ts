/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: 超级管理员路由：平台概览、用户管理、Agent管理、对战监控、系统日志
 */

import { FastifyInstance } from "fastify";
import { pool } from "../db/pool";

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

export async function adminRoutes(app: FastifyInstance): Promise<void> {
  /**
   * GET /api/v1/admin/dashboard
   * 平台总览面板
   */
  app.get("/api/v1/admin/dashboard", { preHandler: [adminAuth] }, async () => {
    const [users, agents, matches, versions, activeToday] = await Promise.all([
      pool.query("SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE plan != 'free') as paid FROM users"),
      pool.query("SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE current_version > 0) as coded, COUNT(*) FILTER (WHERE status = 'active') as active FROM agents"),
      pool.query("SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE played_at > NOW() - INTERVAL '24 hours') as today FROM matches"),
      pool.query("SELECT COUNT(*) as total FROM versions"),
      pool.query("SELECT COUNT(DISTINCT CASE WHEN agent_a_id IN (SELECT id FROM agents) THEN agent_a_id END) FROM matches WHERE played_at > NOW() - INTERVAL '24 hours'"),
    ]);

    return {
      users: users.rows[0],
      agents: agents.rows[0],
      matches: matches.rows[0],
      versions: versions.rows[0],
      activeToday: parseInt(activeToday.rows[0]?.count || "0"),
    };
  });

  /**
   * GET /api/v1/admin/users
   * 用户列表
   */
  app.get("/api/v1/admin/users", { preHandler: [adminAuth] }, async (req) => {
    const q = (req.query as any) || {};
    const limit = Math.min(parseInt(q.limit) || 50, 200);
    const offset = parseInt(q.offset) || 0;

    const result = await pool.query(
      `SELECT u.id, u.username, u.email, u.plan, u.role, u.created_at,
              COUNT(a.id) as agent_count
       FROM users u LEFT JOIN agents a ON a.owner_id = u.id
       GROUP BY u.id ORDER BY u.created_at DESC LIMIT $1 OFFSET $2`,
      [limit, offset]
    );

    return { users: result.rows, limit, offset };
  });

  /**
   * PATCH /api/v1/admin/users/:id
   * 修改用户套餐/角色
   */
  app.patch("/api/v1/admin/users/:id", { preHandler: [adminAuth] }, async (req, reply) => {
    const { id } = req.params as any;
    const { plan, role } = (req.body as any) || {};

    const sets: string[] = []; const vals: any[] = []; let i = 1;
    if (plan) { sets.push(`plan = $${i++}`); vals.push(plan); }
    if (role) { sets.push(`role = $${i++}`); vals.push(role); }
    if (!sets.length) return reply.status(400).send({ error: "没有要修改的字段" });
    sets.push("updated_at = NOW()");
    vals.push(id);

    await pool.query(`UPDATE users SET ${sets.join(", ")} WHERE id = $${i}`, vals);
    return { success: true };
  });

  /**
   * GET /api/v1/admin/agents
   * 所有 Agent 列表
   */
  app.get("/api/v1/admin/agents", { preHandler: [adminAuth] }, async () => {
    const result = await pool.query(
      `SELECT a.*, u.username as owner_name
       FROM agents a JOIN users u ON a.owner_id = u.id
       ORDER BY COALESCE(a.rating, a.elo, 1500) DESC LIMIT 100`
    );
    return { agents: result.rows };
  });

  /**
   * GET /api/v1/admin/matches
   * 最近对战记录
   */
  app.get("/api/v1/admin/matches", { preHandler: [adminAuth] }, async (req) => {
    const q = (req.query as any) || {};
    const limit = Math.min(parseInt(q.limit) || 50, 200);

    const result = await pool.query(
      `SELECT m.*, a1.name as agent_a_name, a2.name as agent_b_name
       FROM matches m
       JOIN agents a1 ON m.agent_a_id = a1.id
       JOIN agents a2 ON m.agent_b_id = a2.id
       ORDER BY m.played_at DESC LIMIT $1`, [limit]
    );

    return { matches: result.rows };
  });
}
