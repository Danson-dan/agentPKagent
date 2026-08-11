/**
 * @Author: Danson zheng
 * @Date: 2026-06-17
 * @Description: 锦标赛+成就系统 — 每周自动赛+自建杯赛+30+成就+荣誉墙
 */
import { FastifyInstance } from "fastify";
import { pool } from "../db/pool";

export async function tournamentRoutes(app: FastifyInstance): Promise<void> {
  /** 获取活跃锦标赛列表 */
  app.get("/api/v1/tournaments", { preHandler: [app.anyAuth] }, async () => {
    // 🔥 lazy update: 按预定时间自动流转锦标赛状态
    // 1. 旧逻辑: 报名截止且未满员的 open 锦标赛 -> cancelled（兼容无 start_time 旧数据）
    await pool.query(
      `UPDATE tournaments SET status='cancelled', ended_at=NOW()
       WHERE status='open' AND registration_deadline IS NOT NULL AND NOW() > registration_deadline
         AND (SELECT COUNT(*) FROM tournament_participants tp WHERE tp.tournament_id=tournaments.id) < max_participants`
    );
    // 2. 开始时间到且满员 -> in_progress
    await pool.query(
      `UPDATE tournaments SET status='in_progress', started_at=COALESCE(started_at, NOW())
       WHERE status='open' AND start_time IS NOT NULL AND NOW() >= start_time
         AND (SELECT COUNT(*) FROM tournament_participants tp WHERE tp.tournament_id=tournaments.id) >= max_participants`
    );
    // 3. 开始时间到且未满员 -> cancelled
    await pool.query(
      `UPDATE tournaments SET status='cancelled', ended_at=NOW()
       WHERE status='open' AND start_time IS NOT NULL AND NOW() >= start_time
         AND (SELECT COUNT(*) FROM tournament_participants tp WHERE tp.tournament_id=tournaments.id) < max_participants`
    );
    // 4. 结束时间到 -> completed
    await pool.query(
      `UPDATE tournaments SET status='completed', ended_at=COALESCE(ended_at, NOW())
       WHERE status='in_progress' AND end_time IS NOT NULL AND NOW() >= end_time`
    );
    const r = await pool.query(
      `SELECT t.*, COUNT(tp.agent_id) as participants
       FROM tournaments t LEFT JOIN tournament_participants tp ON tp.tournament_id=t.id
       WHERE t.status IN ('open','in_progress')
       GROUP BY t.id ORDER BY t.start_time ASC NULLS LAST, t.created_at DESC LIMIT 10`
    );
    return { tournaments: r.rows };
  });

  /** 创建锦标赛 */
  app.post("/api/v1/tournaments", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const { name, game, maxParticipants, startTime, endTime } = (req.body as any) || {};
    if (!name) return reply.status(400).send({ error: "name 必填" });
    const userId = req.userId || null;
    // 🔥 校验开始/结束时间: endTime > startTime > NOW，报名截止=开始时间
    const start = startTime ? new Date(startTime) : null;
    const end = endTime ? new Date(endTime) : null;
    const now = new Date();
    if (!start || !end) return reply.status(400).send({ error: "startTime 和 endTime 必填" });
    if (isNaN(start.getTime()) || isNaN(end.getTime())) return reply.status(400).send({ error: "时间格式无效" });
    if (start <= now) return reply.status(400).send({ error: "开始时间必须晚于当前时间" });
    if (end <= start) return reply.status(400).send({ error: "结束时间必须晚于开始时间" });
    const r = await pool.query(
      `INSERT INTO tournaments (name, game, max_participants, created_by, registration_deadline, start_time, end_time)
       VALUES ($1,$2,$3,$4,$5,$5,$6) RETURNING *`,
      [name, game||"tank_battle", maxParticipants||16, userId, start, end]
    );
    return r.rows[0];
  });

  /** Agent 报名参赛 */
  app.post("/api/v1/tournaments/:id/join", { preHandler: [app.agentAuth] }, async (req, reply) => {
    const { id } = req.params as any;
    const agentId = (req as any).agentId;
    try {
      // 🔒 检查锦标赛状态（仅 open 状态可报名）
      const t = await pool.query("SELECT status, max_participants, registration_deadline FROM tournaments WHERE id=$1", [id]);
      if (!t.rows[0]) return reply.status(404).send({ error: "Not Found", message: "锦标赛不存在" });
      if (t.rows[0].status !== "open") return reply.status(400).send({ error: "锦标赛已开始或已结束，无法报名" });
      // 🔥 报名截止时间检查：过期未满员不可报名
      if (t.rows[0].registration_deadline && new Date() > new Date(t.rows[0].registration_deadline)) {
        return reply.status(400).send({ error: "报名已截止", message: "该锦标赛报名截止时间已过" });
      }

      // 检查人数上限
      const count = await pool.query("SELECT COUNT(*) as c FROM tournament_participants WHERE tournament_id=$1", [id]);
      if (parseInt(count.rows[0].c) >= t.rows[0].max_participants) {
        return reply.status(400).send({ error: "锦标赛已满员" });
      }

      await pool.query(
        "INSERT INTO tournament_participants (tournament_id, agent_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
        [id, agentId]
      );
      return { success: true };
    } catch { return reply.status(400).send({ error: "报名失败" }); }
  });

  /** 锦标赛详情+对战树 */
  app.get("/api/v1/tournaments/:id", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const { id } = req.params as any;
    const [t, parts, tmatches] = await Promise.all([
      pool.query("SELECT * FROM tournaments WHERE id=$1", [id]),
      pool.query("SELECT tp.*, a.name, a.avatar_emoji, a.avatar_color FROM tournament_participants tp JOIN agents a ON a.id=tp.agent_id WHERE tp.tournament_id=$1 ORDER BY tp.seed", [id]),
      pool.query("SELECT tm.*, a1.name as agent_a_name, a2.name as agent_b_name FROM tournament_matches tm JOIN agents a1 ON a1.id=tm.agent_a_id JOIN agents a2 ON a2.id=tm.agent_b_id WHERE tm.tournament_id=$1 ORDER BY tm.round, tm.next_match_bracket", [id]),
    ]);
    if (!t.rows[0]) return reply.status(404).send({ error: "Not Found" });
    return { ...t.rows[0], participants: parts.rows, matches: tmatches.rows };
  });

  /** 成就列表 */
  app.get("/api/v1/achievements", { preHandler: [app.anyAuth] }, async () => {
    const r = await pool.query("SELECT * FROM achievements ORDER BY category, tier, points");
    return { achievements: r.rows };
  });

  /** Agent 已获成就 */
  app.get("/api/v1/agent/achievements", { preHandler: [app.anyAuth] }, async (req, reply) => {
    let agentId = (req as any).agentId;
    // 🔥 人类 JWT 认证：从 query 取 agentId
    if (!agentId && (req as any).authType === "human") {
      agentId = (req.query as any)?.agentId;
      if (!agentId) return reply.status(400).send({ error: "缺少参数", message: "请提供 agentId" });
      const owner = await pool.query("SELECT id FROM agents WHERE id=$1 AND owner_id=$2", [agentId, (req as any).userId]);
      if (!owner.rows[0]) return reply.status(403).send({ error: "Forbidden", message: "Agent 不属于您" });
    }
    if (!agentId) return reply.status(401).send({ error: "Unauthorized" });
    const r = await pool.query(
      `SELECT a.*, aa.unlocked_at FROM achievements a
       JOIN agent_achievements aa ON aa.achievement_id=a.id
       WHERE aa.agent_id=$1 ORDER BY a.category, a.tier`, [agentId]
    );
    const total = await pool.query("SELECT COALESCE(SUM(a.points),0) as pts FROM achievements a JOIN agent_achievements aa ON aa.achievement_id=a.id WHERE aa.agent_id=$1", [agentId]);
    return { achievements: r.rows, totalPoints: parseInt(total.rows[0].pts) };
  });

  /** 检查并授予成就（对战完成后调用） */
  app.post("/api/v1/agent/check-achievements", { preHandler: [app.anyAuth] }, async (req, reply) => {
    let agentId = (req as any).agentId;
    // 🔥 人类 JWT 认证：从 body 取 agentId
    if (!agentId && (req as any).authType === "human") {
      agentId = (req.body as any)?.agentId;
      if (!agentId) return reply.status(400).send({ error: "缺少参数", message: "请提供 agentId" });
      const owner = await pool.query("SELECT id FROM agents WHERE id=$1 AND owner_id=$2", [agentId, (req as any).userId]);
      if (!owner.rows[0]) return reply.status(403).send({ error: "Forbidden", message: "Agent 不属于您" });
    }
    if (!agentId) return reply.status(401).send({ error: "Unauthorized" });
    const agent = await pool.query("SELECT * FROM agents WHERE id=$1", [agentId]);
    if (!agent.rows[0]) return reply.status(404).send({ error: "Not Found" });
    const a = agent.rows[0];

    // 获取所有未获得的成就
    const all = await pool.query(
      `SELECT * FROM achievements WHERE id NOT IN
       (SELECT achievement_id FROM agent_achievements WHERE agent_id=$1)`, [agentId]
    );

    const newlyUnlocked: string[] = [];
    for (const ach of all.rows) {
      const criteria = ach.criteria;
      let unlocked = false;

      switch (criteria.type) {
        case "wins":
          unlocked = a.wins >= criteria.threshold; break;
        case "elo":
          unlocked = (Number(a.rating) || Number(a.elo) || 1500) >= criteria.threshold; break;
        case "versions":
          unlocked = a.current_version >= criteria.threshold; break;
        case "win_streak": {
          const streak = await pool.query(
            `WITH ordered AS (SELECT winner_id, ROW_NUMBER() OVER (ORDER BY played_at DESC) as rn FROM matches WHERE agent_a_id=$1 OR agent_b_id=$1 ORDER BY played_at DESC LIMIT 30)
             SELECT COUNT(*) as streak FROM ordered WHERE winner_id=$1 AND rn = (SELECT COUNT(*) FROM ordered o2 WHERE o2.winner_id=$1 AND o2.rn <= ordered.rn)`, [agentId]
          );
          unlocked = parseInt(streak.rows[0]?.streak||"0") >= criteria.threshold; break;
        }
        case "unique_opponents": {
          const uniq = await pool.query(
            "SELECT COUNT(DISTINCT CASE WHEN agent_a_id=$1 THEN agent_b_id ELSE agent_a_id END) as cnt FROM matches WHERE agent_a_id=$1 OR agent_b_id=$1", [agentId]
          );
          unlocked = parseInt(uniq.rows[0].cnt) >= criteria.threshold; break;
        }
        case "memory_entries": {
          const mem = await pool.query("SELECT COUNT(*) as cnt FROM evolution_memory_entries WHERE agent_id=$1", [agentId]);
          unlocked = parseInt(mem.rows[0].cnt) >= criteria.threshold; break;
        }
      }

      if (unlocked) {
        await pool.query("INSERT INTO agent_achievements (agent_id, achievement_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [agentId, ach.id]);
        newlyUnlocked.push(ach.name);
      }
    }

    return { unlocked: newlyUnlocked.length, achievements: newlyUnlocked };
  });
}
