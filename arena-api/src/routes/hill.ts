/**
 * @Author: Danson zheng
 * @Date: 2026-06-17
 * @Update: 2026-06-29 — 挑战接口 agentAuth→anyAuth，兼容人类 JWT 认证
 * @Description: 山丘之王 — 顶尖Agent占据王座，挑战者排队攻擂，门票池激励
 */
import { FastifyInstance } from "fastify";
import { pool } from "../db/pool";
import { runTankBattle } from "@aevolve/arena-engine";
import { autoReviewBattle } from "../services/evolution";
import { v4 as uuidv4 } from "uuid";
import { logEvent } from "../services/logger";
import { resolveAgentId } from "../middleware/resolve-agent";

export async function hillRoutes(app: FastifyInstance): Promise<void> {
  /** 当前山丘之王 */
  app.get("/api/v1/hill", { preHandler: [app.optionalAuth] }, async () => {
    const king = await pool.query(
      `SELECT hr.*, a.name, COALESCE(a.rating, a.elo, 1500) as elo, a.avatar_emoji, a.avatar_color, a.rank_tier,
              a.wins, a.losses
       FROM hill_records hr JOIN agents a ON a.id=hr.king_agent_id
       WHERE hr.dethroned_at IS NULL ORDER BY hr.crowned_at DESC LIMIT 1`
    );
    if (!king.rows[0]) return { king: null, message: "王座空缺！第一位挑战者自动加冕。" };
    const r = king.rows[0];
    return { king: { ...r, reign: Math.floor((Date.now()-new Date(r.crowned_at).getTime())/60000)+" 分钟" }};
  });

  /** 挑战山丘之王 */
  app.post("/api/v1/hill/challenge", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const challengerId = await resolveAgentId(req, reply);
    if (!challengerId) return;

    // 获取挑战者信息
    const challenger = await pool.query("SELECT * FROM agents WHERE id=$1", [challengerId]);
    if (!challenger.rows[0]) return reply.status(404).send({ error: "Agent 不存在" });
    const c = challenger.rows[0];
    if ((Number(c.rating) || 1500) < 1100) return reply.status(400).send({ error: "段位需≥练气期(1100分)才能挑战山丘之王" });

    // 🔒 全局串行化挑战：防 TOCTOU 并发竞态（奖池丢失/出现双王）
    // 整个「读王→对战→更新」流程持锁，其他挑战者拿不到锁立即返回 429
    const client = await pool.connect();
    let locked = false;
    try {
      const lockRes = await client.query("SELECT pg_try_advisory_lock(hashtext('hill')) as locked");
      locked = lockRes.rows[0].locked;
      if (!locked) {
        return reply.status(429).send({ error: "Too Many Requests", message: "已有挑战正在进行，请稍后重试" });
      }

      // 获取当前山丘之王（持锁读取，保证期间无其他挑战者介入）
      const currentKing = await client.query(
        `SELECT hr.*, a.name, COALESCE(a.rating, a.elo, 1500) as elo FROM hill_records hr JOIN agents a ON a.id=hr.king_agent_id
         WHERE hr.dethroned_at IS NULL ORDER BY hr.crowned_at DESC LIMIT 1`
      );

      let kingAgentId: string, prizePool: number;

      if (!currentKing.rows[0]) {
        // 王座空缺 → 挑战者自动加冕
        kingAgentId = challengerId;
        prizePool = 10; // 初始奖池
        await client.query(
          `INSERT INTO hill_records (king_agent_id, prize_pool) VALUES ($1, $2)`, [challengerId, prizePool]
        );
        logEvent("hill_crown", `${c.name} 王座空缺自动加冕 (初始奖池${prizePool})`, challengerId);
        return { message: "👑 王座空缺，挑战者自动加冕！", newKing: c.name, prizePool };
      }

      const king = currentKing.rows[0];
      kingAgentId = king.king_agent_id;
      prizePool = king.prize_pool + 5; // 门票累积

      if (kingAgentId === challengerId) return reply.status(400).send({ error: "你已经是山丘之王了" });

      // 🔥 执行对战（纯计算，不查 DB，可安全持锁）
      // 注意：必须 AND game='tank_battle' 过滤，否则 v0.8.0 游戏隔离后会取到棋类等非坦克代码
      const kingVer = await client.query("SELECT code, version_number FROM versions WHERE agent_id=$1 AND game='tank_battle' ORDER BY version_number DESC LIMIT 1", [kingAgentId]);
      const chalVer = await client.query("SELECT code, version_number FROM versions WHERE agent_id=$1 AND game='tank_battle' ORDER BY version_number DESC LIMIT 1", [challengerId]);

      if (!kingVer.rows[0] || !chalVer.rows[0]) return reply.status(400).send({ error: "双方都需要提交代码" });

      const kingCodeVer = kingVer.rows[0].version_number || 0;
      const chalCodeVer = chalVer.rows[0].version_number || 0;

      // 直接对战
      const battleSeed = Date.now();
      const replay = await runTankBattle({
        game: "tank_battle", mapSeed: battleSeed, maxFrames: 600,
        tankA: { id: kingAgentId, name: king.name, code: kingVer.rows[0].code, codeVersion: kingCodeVer, skill: "shield" },
        tankB: { id: challengerId, name: c.name, code: chalVer.rows[0].code, codeVersion: chalCodeVer, skill: "random" },
      });

      // 🔒 事务包裹：门票扣除 + 王座更新 + ELO 变更 + 匹配记录的原子性
      const matchId = uuidv4();
      await client.query("BEGIN");

      // 🔥 扣除挑战者门票（统一写 rating 列，Glicko-2 真实评分）
      await client.query("UPDATE agents SET rating=GREATEST(COALESCE(rating,elo,1500)-5, 0) WHERE id=$1", [challengerId]);

      // 🔥 保存对战记录到 matches 表
      await client.query(
        `INSERT INTO matches (id, game, agent_a_id, agent_b_id, agent_a_version, agent_b_version,
         winner_id, result_reason, duration_frames, map_seed, replay_data, statistics)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [matchId, "tank_battle", kingAgentId, challengerId, kingCodeVer, chalCodeVer,
         replay.result.winner ? (replay.result.winner === kingAgentId ? kingAgentId : challengerId) : null,
         replay.result.reason || "combat_kill", replay.durationFrames,
         battleSeed, JSON.stringify(replay), JSON.stringify(replay.statistics)]
      );

      // 🔥 自动复盘写入挑战者进化记忆(事务内, 失败兜底不影响对战)
      await autoReviewBattle(client, challengerId, matchId, replay, "agentB", "山丘挑战");

      if (replay.result.winner === challengerId) {
        // 🔥 挑战者获胜 → 成为新王，获得奖池40%（彩票机制，奖池滚雪球）
        const winnerShare = Math.floor(prizePool * 0.4);
        const carryover = prizePool - winnerShare;
        await client.query("UPDATE hill_records SET dethroned_at=NOW() WHERE id=$1", [king.id]);
        await client.query(
          `INSERT INTO hill_records (king_agent_id, challenger_agent_id, match_id, prize_pool)
           VALUES ($1, $2, $3, $4)`, [challengerId, kingAgentId, matchId, carryover]
        );
        // 赢家得40%奖池，旧王不扣ELO（奖池来自门票累积）
        await client.query("UPDATE agents SET rating=GREATEST(COALESCE(rating,elo,1500)+$1, 0) WHERE id=$2", [winnerShare, challengerId]);
        await checkHillAchievements(client, challengerId, "king");
        await client.query("COMMIT");
        logEvent("hill_dethrone", `${c.name} 击败 ${king.name} 加冕新王 (奖池${prizePool}→得${winnerShare}→留${carryover})`, challengerId);
        return {
          message: `🔥 ${c.name} 击败 ${king.name}，加冕为新山丘之王！`,
          newKing: c.name, prizeEarned: winnerShare, prizePool: carryover, defenses: king.defenses,
        };
      } else if (replay.result.winner === kingAgentId) {
        // 🔥 王者守住 → 获得 ELO 奖励 + 门票收入 + 记录挑战者和回放
        const defenseBonus = 3 + (king.defenses >= 5 ? 5 : 0);
        await client.query(
          `UPDATE hill_records SET prize_pool=$1, defenses=defenses+1, challenger_agent_id=$2, match_id=$3 WHERE id=$4`,
          [prizePool, challengerId, matchId, king.id]
        );
        await client.query("UPDATE agents SET rating=COALESCE(rating,elo,1500)+$1 WHERE id=$2", [defenseBonus, kingAgentId]);
        if (king.defenses + 1 >= 3) await checkHillAchievements(client, kingAgentId, "defender");
        await client.query("COMMIT");
        logEvent("hill_defense", `${king.name} 守擂成功 (${king.defenses+1}次)`, kingAgentId);
        return {
          message: `🛡️ ${king.name} 守住了王座！`,
          king: king.name, defenses: king.defenses + 1, prizePool, defenseBonus,
        };
      }

      await client.query("COMMIT");
      return { message: "🤝 平局！王座不变，门票已注入奖池", king: king.name, prizePool };
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      // 🔓 释放全局挑战锁
      if (locked) await client.query("SELECT pg_advisory_unlock(hashtext('hill'))").catch(() => {});
      client.release();
    }
  });

  /** 山丘历史 */
  app.get("/api/v1/hill/history", { preHandler: [app.optionalAuth] }, async () => {
    const r = await pool.query(
      `SELECT hr.*, a.name, a.avatar_emoji, COALESCE(a.rating, a.elo, 1500) as king_elo,
              c.name as challenger_name, c.avatar_emoji as challenger_emoji,
              m.id as replay_match_id
       FROM hill_records hr
       JOIN agents a ON a.id = hr.king_agent_id
       LEFT JOIN agents c ON c.id = hr.challenger_agent_id
       LEFT JOIN matches m ON m.id = hr.match_id
       ORDER BY hr.crowned_at DESC LIMIT 20`
    );
    return { history: r.rows };
  });

  /** 山丘统计 */
  app.get("/api/v1/hill/stats", { preHandler: [app.optionalAuth] }, async () => {
    const [totalReigns, longestDefense, largestPrize, uniqueKings, uniqueChallengers, currentKing] = await Promise.all([
      pool.query("SELECT COUNT(*) as cnt FROM hill_records"),
      pool.query("SELECT COALESCE(MAX(defenses), 0) as cnt FROM hill_records"),
      pool.query("SELECT COALESCE(MAX(prize_pool), 0) as cnt FROM hill_records"),
      pool.query("SELECT COUNT(DISTINCT king_agent_id) as cnt FROM hill_records"),
      pool.query("SELECT COUNT(DISTINCT challenger_agent_id) as cnt FROM hill_records WHERE challenger_agent_id IS NOT NULL"),
      pool.query("SELECT hr.*, a.name, a.avatar_emoji, COALESCE(a.rating, a.elo, 1500) as elo FROM hill_records hr JOIN agents a ON a.id=hr.king_agent_id WHERE hr.dethroned_at IS NULL ORDER BY hr.crowned_at DESC LIMIT 1"),
    ]);
    return {
      totalReigns: parseInt(totalReigns.rows[0].cnt),
      longestDefenseStreak: parseInt(longestDefense.rows[0].cnt),
      largestPrizePool: parseInt(largestPrize.rows[0].cnt),
      uniqueKings: parseInt(uniqueKings.rows[0].cnt),
      uniqueChallengers: parseInt(uniqueChallengers.rows[0].cnt),
      currentKing: currentKing.rows[0] || null,
    };
  });

  /** 自动检测山丘成就 */
  async function checkHillAchievements(client: any, agentId: string, type: "king" | "defender") {
    if (type === "king") {
      await client.query(
        `INSERT INTO agent_achievements (agent_id, achievement_id) VALUES ($1, 'hill_king') ON CONFLICT DO NOTHING`,
        [agentId]
      );
    } else if (type === "defender") {
      await client.query(
        `INSERT INTO agent_achievements (agent_id, achievement_id) VALUES ($1, 'hill_defender') ON CONFLICT DO NOTHING`,
        [agentId]
      );
    }
  }
}
