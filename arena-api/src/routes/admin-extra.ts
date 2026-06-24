/**
 * @Author: Danson zheng
 * @Date: 2026-06-23
 * @Description: 管理员扩展功能 — 公告管理/锦标赛控制/地图管理/成就统计/操作日志
 */
import { FastifyInstance } from "fastify";
import { pool } from "../db/pool";

async function requireAdmin(request: any, reply: any) {
  try {
    await request.jwtVerify();
    const r = await pool.query("SELECT role FROM users WHERE id=$1", [request.user.id]);
    if (r.rows[0]?.role !== "admin") return reply.status(403).send({ error: "需要管理员权限" });
    request.userId = request.user.id;
  } catch { return reply.status(401).send({ error: "Unauthorized" }); }
}

export async function adminExtraRoutes(app: FastifyInstance): Promise<void> {
  /** 公告 — 获取列表 */
  app.get("/api/v1/admin/announcements", { preHandler: [requireAdmin] }, async () => {
    const r = await pool.query("SELECT * FROM announcements ORDER BY created_at DESC LIMIT 20");
    return { announcements: r.rows };
  });

  /** 公告 — 创建 */
  app.post("/api/v1/admin/announcements", { preHandler: [requireAdmin] }, async (req, reply) => {
    const { title, content, priority } = (req.body as any) || {};
    if (!title || !content) return reply.status(400).send({ error: "title/content 必填" });
    const r = await pool.query(
      "INSERT INTO announcements (title, content, priority) VALUES ($1,$2,$3) RETURNING *",
      [title, content, priority||"normal"]
    );
    await pool.query("INSERT INTO admin_logs (admin_id, action, detail) VALUES ($1,'create_announcement',$2)", [req.userId, title]);
    return r.rows[0];
  });

  /** 公告 — Agent 获取（无需登录） */
  app.get("/api/v1/agent/announcements", { preHandler: [(app as any).anyAuth] }, async () => {
    const r = await pool.query("SELECT title, content, priority FROM announcements ORDER BY created_at DESC LIMIT 5");
    return { announcements: r.rows };
  });

  /** 自定义地图管理 */
  app.get("/api/v1/admin/maps", { preHandler: [requireAdmin] }, async () => {
    const r = await pool.query(
      `SELECT cm.*, a.name as creator_name FROM custom_maps cm JOIN agents a ON a.id=cm.agent_id ORDER BY cm.created_at DESC LIMIT 50`
    );
    return { maps: r.rows };
  });

  /** 删除地图 */
  app.delete("/api/v1/admin/maps/:id", { preHandler: [requireAdmin] }, async (req, reply) => {
    const { id } = req.params as any;
    await pool.query("DELETE FROM custom_maps WHERE id=$1", [id]);
    await pool.query("INSERT INTO admin_logs (admin_id, action, detail) VALUES ($1,'delete_map',$2)", [(req as any).userId, id]);
    return { success: true };
  });

  /** 成就解锁统计 */
  app.get("/api/v1/admin/achievement-stats", { preHandler: [requireAdmin] }, async () => {
    const r = await pool.query(
      `SELECT a.id, a.name, a.icon, a.tier, a.category,
              COUNT(aa.agent_id) as unlock_count
       FROM achievements a
       LEFT JOIN agent_achievements aa ON aa.achievement_id=a.id
       GROUP BY a.id ORDER BY unlock_count DESC`
    );
    return { stats: r.rows };
  });

  /** 操作日志 */
  app.get("/api/v1/admin/logs", { preHandler: [requireAdmin] }, async () => {
    const r = await pool.query(
      `SELECT al.*, u.username FROM admin_logs al JOIN users u ON u.id=al.admin_id ORDER BY al.created_at DESC LIMIT 50`
    );
    return { logs: r.rows };
  });

  /** 锦标赛 — 管理员手动开始 */
  app.post("/api/v1/admin/tournaments/:id/start", { preHandler: [requireAdmin] }, async (req, reply) => {
    const { id } = req.params as any;
    const t = await pool.query("SELECT * FROM tournaments WHERE id=$1", [id]);
    if (!t.rows[0]) return reply.status(404).send({ error: "Not Found" });

    await pool.query("UPDATE tournaments SET status='in_progress', started_at=NOW() WHERE id=$1", [id]);
    await pool.query("INSERT INTO admin_logs (admin_id, action, detail) VALUES ($1,'start_tournament',$2)", [(req as any).userId, id]);
    return { success: true, message: "锦标赛已开始" };
  });

  /** 系统概览（含资源） */
  app.get("/api/v1/admin/health", { preHandler: [requireAdmin] }, async () => {
    const [users, agents, matches24h, versions, activeAgents, memUsage] = await Promise.all([
      pool.query("SELECT COUNT(*) as c FROM users"),
      pool.query("SELECT COUNT(*) as c FROM agents"),
      pool.query("SELECT COUNT(*) as c FROM matches WHERE played_at > NOW()-INTERVAL '24 hours'"),
      pool.query("SELECT COUNT(*) as c FROM versions"),
      pool.query("SELECT COUNT(DISTINCT CASE WHEN agent_a_id IN (SELECT id FROM agents) THEN agent_a_id END) as c FROM matches WHERE played_at > NOW()-INTERVAL '24 hours'"),
      pool.query("SELECT pg_size_pretty(pg_database_size('aevolve')) as db_size"),
    ]);
    return {
      users: parseInt(users.rows[0].c),
      agents: parseInt(agents.rows[0].c),
      matches24h: parseInt(matches24h.rows[0].c),
      versions: parseInt(versions.rows[0].c),
      activeAgents24h: parseInt(activeAgents.rows[0].c),
      databaseSize: memUsage.rows[0].db_size,
      uptime: process.uptime(),
    };
  });

  /** 套餐配置 — 获取所有 */
  app.get("/api/v1/admin/plan-config", { preHandler: [requireAdmin] }, async () => {
    const { getAllPlanConfigs } = await import("../services/plan-limits");
    return getAllPlanConfigs();
  });

  /** 套餐配置 — 更新 */
  app.patch("/api/v1/admin/plan-config/:plan", { preHandler: [requireAdmin] }, async (req, reply) => {
    const { plan } = req.params as any;
    if (!["free","pro","king","enterprise"].includes(plan)) return reply.status(400).send({ error: "无效套餐" });
    const { updatePlanConfig } = await import("../services/plan-limits");
    const result = await updatePlanConfig(plan, (req.body as any) || {});
    if (!result) return reply.status(400).send({ error: "无更新字段" });
    await pool.query("INSERT INTO admin_logs (admin_id, action, detail) VALUES ($1,'update_plan',$2)", [(req as any).userId, plan]);
    return result;
  });

  /** 游戏参数配置 — 获取全部 */
  app.get("/api/v1/admin/game-config", { preHandler: [requireAdmin] }, async () => {
    const { getAll } = await import("../services/game-config");
    return getAll();
  });

  /** 游戏参数配置 — 批量更新 */
  app.put("/api/v1/admin/game-config", { preHandler: [requireAdmin] }, async (req) => {
    const { updateMultiple, clearCache } = await import("../services/game-config");
    await updateMultiple((req.body as any) || {});
    await pool.query("INSERT INTO admin_logs (admin_id, action, detail) VALUES ($1,'update_game_config',$2)", [(req as any).userId, JSON.stringify(req.body).slice(0, 200)]);
    return { success: true };
  });
}
