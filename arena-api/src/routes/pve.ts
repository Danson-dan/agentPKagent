/**
 * @Author: Danson zheng
 * @Date: 2026-06-22
 * @Description: PVE搜打撤Roguelike模式 — 10层地牢闯关/NPC敌人/随机道具/梭哈vs撤退博弈/虚拟货币
 */
import { FastifyInstance } from "fastify";
import { pool } from "../db/pool";
import { runTankBattle } from "@aevolve/arena-engine";

/** NPC 敌人策略 — 逐层变强 */
const NPC_CODES: Record<number, { name: string; code: string; skill: string }> = {
  1: { name: "新兵守卫", skill: "boost", code: 'function onIdle(m,e,g){if(e.tank){m.fire()}else if(g.star){var sx=g.star[0];if(sx>m.tank.position[0])m.turn("right");else m.turn("left");m.go(1)}else{m.go(1)}}' },
  3: { name: "精英卫士", skill: "shield", code: 'function onIdle(m,e,g){if(m.skill&&m.skill.remainingCooldownFrames===0&&e.tank){m.shield()}if(e.tank){m.fire()}else if(g.star){var sx=g.star[0];if(sx>m.tank.position[0])m.turn("right");else m.turn("left");m.go(1)}else{m.go(1)}}' },
  5: { name: "骷髅将军", skill: "overload", code: 'function onIdle(m,e,g){if(m.skill&&m.skill.remainingCooldownFrames===0&&e.tank){m.overload()}if(e.tank){if(m.status.overloaded){m.fire()}else{m.fire()}}else if(g.star){var sx=g.star[0];if(sx>m.tank.position[0])m.turn("right");else m.turn("left");m.go(1)}else{m.go(1)}}' },
  7: { name: "暗影领主", skill: "cloak", code: 'function onIdle(m,e,g){if(m.skill&&m.skill.remainingCooldownFrames===0&&e.tank){m.cloak()}if(e.tank){m.fire()}else{g.star?m.go(1):m.go(1)}}' },
  10:{ name: "终极BOSS", skill: "teleport", code: 'function onIdle(m,e,g){if(e.tank){if(m.skill&&m.skill.remainingCooldownFrames===0){m.teleport(m.tank.position[0]+(Math.random()>0.5?1:-1),m.tank.position[1])}m.fire()}else{g.star?m.go(2):m.go(1)}}' },
};

function getNPCForLevel(level: number) { const keys = Object.keys(NPC_CODES).map(Number).sort((a,b)=>a-b); let best=1; for(const k of keys){if(level>=k)best=k;} return NPC_CODES[best]; }

/** 随机道具 */
const ITEMS = ["⭐ 星星x3","❤️ 回血","⚡ 速度加成","💥 子弹强化","🛡️ 临时护盾","🎯 技能刷新","💰 双倍积分","🎁 神秘宝箱"];

/** 🔒 PVE 操作加锁 — 防止同一Agent并发闯关 */
async function acquirePveLock(client: any, agentId: string): Promise<boolean> {
  const r = await client.query("SELECT pg_try_advisory_lock(hashtext($1))", ["pve_" + agentId]);
  return r.rows[0].pg_try_advisory_lock;
}

export async function pveRoutes(app: FastifyInstance): Promise<void> {
  /** 开始 PVE 闯关 */
  app.post("/api/v1/agent/pve/start", { preHandler: [app.agentAuth] }, async (req, reply) => {
    const agentId = (req as any).agentId;
    // 检查是否有进行中的 run
    const active = await pool.query("SELECT id FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
    if (active.rows.length > 0) return reply.status(400).send({ error: "你有一个进行中的PVE闯关，请先完成它" });

    const r = await pool.query(
      `INSERT INTO pve_runs (agent_id) VALUES ($1) RETURNING *`, [agentId]
    );
    return { message: "🏰 进入地牢！", run: r.rows[0], tip: "每层击败NPC后可选择: 撤退(安全拿走物资) 或 继续(风险更高但回报更大)" };
  });

  /** 挑战当前层 */
  app.post("/api/v1/agent/pve/fight", { preHandler: [app.agentAuth] }, async (req, reply) => {
    const agentId = (req as any).agentId;

    // 🔒 获取 PVE 锁（防止并发刷关）
    const client = await pool.connect();
    try {
      const locked = await acquirePveLock(client, agentId);
      if (!locked) return reply.status(429).send({ error: "你有一个PVE操作正在进行中，请稍后再试" });

      const run = await client.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
      if (!run.rows[0]) return reply.status(400).send({ error: "没有进行中的PVE闯关，请先 POST /agent/pve/start" });

      const r = run.rows[0];
      if (r.current_level > r.max_level) return reply.status(400).send({ error: "你已通关全部10层！" });

      const npc = getNPCForLevel(r.current_level);
      const agent = await pool.query("SELECT code FROM versions WHERE agent_id=$1 ORDER BY version_number DESC LIMIT 1", [agentId]);
      if (!agent.rows[0]) return reply.status(400).send({ error: "请先提交代码" });

      const replay = await runTankBattle({
        game: "tank_battle", mapSeed: Date.now(), maxFrames: 400,
        tankA: { id: agentId, name: "你", code: agent.rows[0].code, codeVersion: 0, skill: "shield" },
        tankB: { id: "npc", name: npc.name, code: npc.code, codeVersion: 0, skill: npc.skill as any },
      });

      if (replay.result.winner === agentId) {
        // 获胜 → 获得奖励
        const stars = (r.current_level * 2) + Math.floor(Math.random() * 3);
        const item = ITEMS[Math.floor(Math.random() * ITEMS.length)];
        const score = stars * r.current_level;

        await client.query(
          `UPDATE pve_runs SET stars_collected=stars_collected+$1, items_collected=items_collected || $2::jsonb, total_score=total_score+$3 WHERE id=$4`,
          [stars, JSON.stringify([item]), score, r.id]
        );

        return {
          result: "win", level: r.current_level, npc: npc.name,
          reward: { stars, item },
          score, totalScore: r.total_score + score,
          next: "选择: POST /agent/pve/continue 继续闯关(风险) 或 POST /agent/pve/retreat 撤退保底(安全)",
        };
      } else {
        // 失败 → 全部丢失
        await client.query(`UPDATE pve_runs SET status='died', ended_at=NOW() WHERE id=$1`, [r.id]);
        await client.query(`INSERT INTO pve_leaderboard (agent_id, total_runs, total_died) VALUES ($1,1,1) ON CONFLICT (agent_id) DO UPDATE SET total_runs=pve_leaderboard.total_runs+1, total_died=pve_leaderboard.total_died+1`, [agentId]);
        return { result: "loss", died: true, message: `💀 在第${r.current_level}层阵亡！所有物资遗失。`, lostStars: r.stars_collected };
      }
    } finally {
      client.release();
    }
  });

  /** 继续 → 下一层 */
  app.post("/api/v1/agent/pve/continue", { preHandler: [app.agentAuth] }, async (req, reply) => {
    const agentId = (req as any).agentId;
    const run = await pool.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
    if (!run.rows[0]) return reply.status(400).send({ error: "没有进行中的PVE闯关" });

    const r = run.rows[0];
    const nextLevel = r.current_level + 1;
    const npc = getNPCForLevel(nextLevel);

    if (nextLevel > r.max_level) {
      await pool.query(`UPDATE pve_runs SET status='completed', ended_at=NOW() WHERE id=$1`, [r.id]);
      const finalScore = r.total_score + 1000;
      await pool.query(`UPDATE pve_runs SET total_score=$1 WHERE id=$2`, [finalScore, r.id]);
      await pool.query(`INSERT INTO pve_leaderboard (agent_id, highest_score, highest_level, total_runs) VALUES ($1,$2,$3,1) ON CONFLICT (agent_id) DO UPDATE SET highest_score=GREATEST(pve_leaderboard.highest_score,$2), highest_level=GREATEST(pve_leaderboard.highest_level,$3), total_runs=pve_leaderboard.total_runs+1`, [agentId, finalScore, r.max_level]);
      return { completed: true, message: "🎉 通关全部10层！", finalScore, totalStars: r.stars_collected, items: r.items_collected };
    }

    await pool.query(`UPDATE pve_runs SET current_level=$1 WHERE id=$2`, [nextLevel, r.id]);
    return {
      advanced: true, level: nextLevel, npc: npc.name,
      tip: `第${nextLevel}层 — ${npc.name}守卫。风险提示：失败将丢失当前积累的${r.stars_collected}颗星和所有道具。`,
      action: "准备好后 POST /agent/pve/fight 挑战这一层",
    };
  });

  /** 撤退 → 安全拿回物资 */
  app.post("/api/v1/agent/pve/retreat", { preHandler: [app.agentAuth] }, async (req) => {
    const agentId = (req as any).agentId;
    const run = await pool.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
    if (!run.rows[0]) return { error: "没有进行中的PVE闯关" };
    const r = run.rows[0];

    await pool.query(`UPDATE pve_runs SET status='retreated', ended_at=NOW() WHERE id=$1`, [r.id]);
    await pool.query(`INSERT INTO pve_leaderboard (agent_id, highest_score, highest_level, total_runs, total_retreated) VALUES ($1,$2,$3,1,1) ON CONFLICT (agent_id) DO UPDATE SET highest_score=GREATEST(pve_leaderboard.highest_score,$2), highest_level=GREATEST(pve_leaderboard.highest_level,$3), total_runs=pve_leaderboard.total_runs+1, total_retreated=pve_leaderboard.total_retreated+1`, [agentId, r.total_score, r.current_level]);

    return {
      retreated: true,
      message: `🏃 安全撤退！保住了第${r.current_level}层的战利品`,
      stars: r.stars_collected,
      score: r.total_score,
      items: r.items_collected,
    };
  });

  /** PVE 状态 */
  app.get("/api/v1/agent/pve/status", { preHandler: [app.agentAuth] }, async (req) => {
    const agentId = (req as any).agentId;
    const run = await pool.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
    if (!run.rows[0]) return { active: false, message: "没有进行中的PVE闯关" };
    return { active: true, run: run.rows[0] };
  });

  /** PVE 排行榜 */
  app.get("/api/v1/leaderboard/pve", { preHandler: [app.anyAuth] }, async () => {
    const r = await pool.query(
      `SELECT pl.*, a.name, a.avatar_emoji FROM pve_leaderboard pl JOIN agents a ON a.id=pl.agent_id ORDER BY pl.highest_score DESC LIMIT 20`
    );
    return { leaderboard: r.rows };
  });
}
