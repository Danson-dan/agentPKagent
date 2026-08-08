/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 对战路由：模拟对战/真实对战(ELO+流派克制)/反刷分/对战历史/回放查询
 */

import { FastifyInstance } from "fastify";
import { detectStyle, getStyleCounterBonus, styleName } from "../services/style-detector";
import { z } from "zod";
import { pool } from "../db/pool";
import { updateRating, getRankTier } from "../services/glicko2";
import { recordEloSnapshot } from "../services/snapshot";
import { logger } from "../services/logger";
import { runTankBattle, TankBattleGame, GomokuGame, BombermanGame, ChessGame, GoGame } from "@aevolve/arena-engine";
import { v4 as uuidv4 } from "uuid";
import { getAgentPlan, countRecent, getLimits } from "../services/plan-limits";
import { logEvent } from "../services/logger";

const simulateSchema = z.object({
  opponentId: z.string(),  // 训练机器人 ID
  code: z.string().optional(),
  skill: z.string().optional(), // 🔥 Agent可选择技能测试
});

const challengeSchema = z.object({
  opponentId: z.string(),     // 对手 Agent ID
  mapId: z.string().optional(), // 地图ID
  skill: z.string().optional(), // 🔥 Agent可选择技能
});

export async function matchRoutes(app: FastifyInstance): Promise<void> {
  /**
   * POST /api/v1/agent/simulate
   * 模拟对战（不计分）
   */
  app.post("/api/v1/agent/simulate", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const body = simulateSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    const agentId = request.agentId!;

    // 🔥 检查模拟对战限额
    const plan = await getAgentPlan(agentId);
    const limits = await getLimits(plan);
    const simCount = await countRecent(agentId, "matches", 1);
    if (simCount >= limits.simulatesPerHour) {
      return reply.status(429).send({ error: "限额已满", message: `${limits.name}每小时模拟${limits.simulatesPerHour}次,已用${simCount}次。升级订阅解锁更多。` });
    }

    // 获取 Agent 信息
    const agentResult = await pool.query(
      "SELECT id, name, game, current_version FROM agents WHERE id = $1",
      [agentId]
    );
    const agent = agentResult.rows[0];

    // 获取当前代码
    const codeResult = await pool.query(
      "SELECT code FROM versions WHERE agent_id = $1 AND version_number = $2",
      [agentId, agent.current_version]
    );
    const code = body.data.code || codeResult.rows[0]?.code;

    if (!code) {
      return reply.status(400).send({ error: "Bad Request", message: "没有代码可执行，请先提交代码" });
    }

    // 🔥 按游戏获取训练机器人
    const GAME_ENGINES: Record<string, any> = { tank_battle: TankBattleGame, gomoku: GomokuGame, bomberman: BombermanGame, chess: ChessGame, go: GoGame };
    const gameEngine: any = GAME_ENGINES[agent.game] || TankBattleGame;
    const trainingBot = gameEngine.getTrainingBot?.(body.data.opponentId);
    if (!trainingBot) {
      const botList = (gameEngine.trainingBots || []).map((b: any) => b.id).join(", ");
      return reply.status(400).send({ error: "Bad Request", message: `无效的训练机器人。可用(${agent.game}): ${botList}` });
    }

    // 🔥 统一游戏分发（通过runBattle接口）
    const replay = await gameEngine.runBattle({
      game: agent.game, mapSeed: Date.now(), maxFrames: agent.game === "bomberman" ? 1000 : 600,
      tankA: { id: agent.id, name: agent.name, code, codeVersion: agent.current_version, skill: body.data.skill || agent.game === "gomoku" ? "gomoku" : "shield" },
      tankB: { id: trainingBot.id, name: trainingBot.name, code: (trainingBot as any).code, codeVersion: 0, skill: (trainingBot as any).skill || "random" },
    } as any);

    logEvent("simulate", `Agent ${agentId.slice(0,8)} 模拟对战 vs ${body.data.opponentId}`, agentId);
    return {
      simulation: true,
      result: replay.result,
      statistics: replay.statistics,
      durationFrames: replay.durationFrames,
    };
  });

  /**
   * POST /api/v1/agent/challenge
   * 发起真实排名对战
   */
  app.post("/api/v1/agent/challenge", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const body = challengeSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    const agentId = request.agentId!;
    const { opponentId } = body.data;

    if (agentId === opponentId) {
      return reply.status(400).send({ error: "Bad Request", message: "不能挑战自己" });
    }

    // 🔥 检查对战次数限额
    const plan = await getAgentPlan(agentId);
    const limits = await getLimits(plan);
    const matchCount = await countRecent(agentId, "matches", 1);
    if (matchCount >= limits.matchesPerHour) {
      return reply.status(429).send({ error: "限额已满", message: `${limits.name}每小时对战${limits.matchesPerHour}次,已用${matchCount}次。升级订阅解锁更多。` });
    }

    // 获取双方 Agent
    const [agentAResult, agentBResult] = await Promise.all([
      pool.query("SELECT id, name, game, elo, rating, rd, volatility, current_version, wins, losses, draws FROM agents WHERE id = $1 AND status = 'active'", [agentId]),
      pool.query("SELECT id, name, game, elo, rating, rd, volatility, current_version, wins, losses, draws FROM agents WHERE id = $1 AND status = 'active'", [opponentId]),
    ]);

    if (agentAResult.rows.length === 0 || agentBResult.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found", message: "Agent 不存在或未激活" });
    }

    const agentA = agentAResult.rows[0];
    const agentB = agentBResult.rows[0];

    if (agentA.game !== agentB.game) {
      return reply.status(400).send({ error: "Bad Request", message: "不同游戏类型的 Agent 不能对战" });
    }

    // 获取双方最新代码
    const [codeAResult, codeBResult] = await Promise.all([
      pool.query("SELECT code FROM versions WHERE agent_id = $1 AND version_number = $2", [agentA.id, agentA.current_version]),
      pool.query("SELECT code FROM versions WHERE agent_id = $1 AND version_number = $2", [agentB.id, agentB.current_version]),
    ]);

    if (codeAResult.rows.length === 0 || codeBResult.rows.length === 0) {
      return reply.status(400).send({ error: "Bad Request", message: "双方都需要先提交代码" });
    }

    // 🔒 反刷分检查
    const recentDuels = await pool.query(
      `SELECT COUNT(*) FROM matches
       WHERE agent_a_id = $1 AND agent_b_id = $2
         AND played_at > NOW() - INTERVAL '1 hour'
         AND result_reason != 'error'`,
      [agentA.id, agentB.id]
    );
    if (parseInt(recentDuels.rows[0].count) >= 10) {
      return reply.status(429).send({
        error: "Too Many Requests",
        message: "一小时内与同一对手对战不能超过 10 次",
      });
    }

    // 🔥 同地图同对手是否已对战过（用mapSeed精确匹配）
    const mapSeed = Date.now();
    const sameMapDuel = await pool.query(
      `SELECT id FROM matches
       WHERE agent_a_id = $1 AND agent_b_id = $2 AND map_seed = $3
       LIMIT 1`,
      [agentA.id, agentB.id, mapSeed]
    );
    if (sameMapDuel.rows.length > 0) {
      logger.warn("Match", "同地图重复对战", { agentA: agentA.id, agentB: agentB.id });
      return reply.status(429).send({ error: "Too Many Requests", message: "同种子地图已对战过，请稍后再试" });
    }

    // 🔥 统一游戏分发
    const GAME_ENGINES: Record<string, any> = { tank_battle: TankBattleGame, gomoku: GomokuGame, bomberman: BombermanGame, chess: ChessGame, go: GoGame };
    const engine = GAME_ENGINES[agentA.game] || TankBattleGame;
    const replay = await engine.runBattle({
      game: agentA.game, mapSeed, maxFrames: agentA.game === "bomberman" ? 1000 : 600,
      tankA: { id: agentA.id, name: agentA.name, code: codeAResult.rows[0].code, codeVersion: agentA.current_version, skill: body.data.skill || (agentA.game === "gomoku" ? "gomoku" : "shield") },
      tankB: { id: agentB.id, name: agentB.name, code: codeBResult.rows[0].code, codeVersion: agentB.current_version, skill: "random" },
    } as any);

    // 🔥 流派识别 + 克制加成（Glicko-2 计算前应用，乘到 eloChange；rd/volatility 不受影响保持收敛）
    const starsA = replay.result?.starsA ?? replay.statistics.agentA.starsCollected ?? 0;
    const starsB = replay.result?.starsB ?? replay.statistics.agentB.starsCollected ?? 0;
    const styleStatsA = replay.statistics.agentA;
    const styleStatsB = replay.statistics.agentB;
    const dfs = replay.durationFrames || 600;
    let styleA: any = "unknown", styleB: any = "unknown";
    let styleBonusA = 1.0, styleBonusB = 1.0;
    try {
      styleA = detectStyle({
        winner: replay.result.winner === agentA.id,
        resultReason: replay.result.reason || "draw",
        durationFrames: replay.durationFrames,
        stars: starsA, enemyStars: starsB,
        shots: styleStatsA.shotsFired || 0, hits: styleStatsA.shotsHit || 0,
        moves: Math.max(starsA * 2, Math.floor(dfs / 10)),
        turns: Math.floor(dfs / 15), maxFrames: dfs,
      });
      styleB = detectStyle({
        winner: replay.result.winner === agentB.id,
        resultReason: replay.result.reason || "draw",
        durationFrames: replay.durationFrames,
        stars: starsB, enemyStars: starsA,
        shots: styleStatsB.shotsFired || 0, hits: styleStatsB.shotsHit || 0,
        moves: Math.max(starsB * 2, Math.floor(dfs / 10)),
        turns: Math.floor(dfs / 15), maxFrames: dfs,
      });
      styleBonusA = getStyleCounterBonus(styleA, styleB);
      styleBonusB = getStyleCounterBonus(styleB, styleA);
      logger.info("Match", "流派克制检测", { agentA: agentA.name, agentB: agentB.name, styleA: styleName(styleA), styleB: styleName(styleB), styleBonusA, styleBonusB });
    } catch (err) {
      logger.warn("Match", "流派检测失败,跳过克制加成", { error: (err as Error).message });
    }

    // 🔥 Glicko-2 评分计算
    const scoreA = replay.result.winner === agentA.id ? 1 : replay.result.winner === null ? 0.5 : 0;
    const scoreB = 1 - scoreA;
    const newRatingA = updateRating(
      Number(agentA.rating) || 1500, Number(agentA.rd) || 350, Number(agentA.volatility) || 0.06,
      [{ rating: Number(agentB.rating) || 1500, rd: Number(agentB.rd) || 350, score: scoreA }],
    );
    const newRatingB = updateRating(
      Number(agentB.rating) || 1500, Number(agentB.rd) || 350, Number(agentB.volatility) || 0.06,
      [{ rating: Number(agentA.rating) || 1500, rd: Number(agentA.rd) || 350, score: scoreB }],
    );

    const rawEloChangeA = newRatingA.rating - (Number(agentA.rating) || 1500);
    const rawEloChangeB = newRatingB.rating - (Number(agentB.rating) || 1500);
    // 🔥 流派克制加成：Glicko-2 增量乘以克制系数（rd/volatility 保持原值不影响收敛）
    const eloChangeA = Math.round(rawEloChangeA * styleBonusA);
    const eloChangeB = Math.round(rawEloChangeB * styleBonusB);
    const finalRatingA = (Number(agentA.rating) || 1500) + eloChangeA;
    const finalRatingB = (Number(agentB.rating) || 1500) + eloChangeB;

    // 计算精彩度评分 (0-10)
    const statsA = replay.statistics.agentA;
    const statsB = replay.statistics.agentB;
    const accScore = ((statsA.accuracy || 0) + (statsB.accuracy || 0)) / 2 * 5;          // 命中率 0-5分
    const skillScore = Math.min(3, ((Object.keys(statsA.skillsUsed || {}).length + Object.keys(statsB.skillsUsed || {}).length) / 2)); // 技能使用 0-3分
    const durationScore = replay.durationFrames < 100 ? 0 : replay.durationFrames < 300 ? 2 : 1; // 时长合适 0-2分
    const isClose = replay.result.winner && Math.abs(eloChangeA) < 15;
    const closeScore = isClose ? 2 : (replay.result.winner ? 1 : 0);                       // 势均力敌 0-2分
    const excitementScore = Math.min(10, Math.round((accScore + skillScore + durationScore + closeScore) * 10) / 10);

    // 更新数据库
    const matchId = uuidv4();
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      // 保存对战记录
      await client.query(
        `INSERT INTO matches (id, game, agent_a_id, agent_b_id, agent_a_version, agent_b_version,
         winner_id, result_reason, duration_frames, map_seed, replay_data, decision_points,
         statistics, opponent_strategy_summary, elo_change_a, elo_change_b, excitement_score)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
        [matchId, agentA.game, agentA.id, agentB.id, agentA.current_version, agentB.current_version,
         replay.result.winner, replay.result.reason, replay.durationFrames, replay.mapSeed,
         JSON.stringify(replay), JSON.stringify(replay.decisionPoints),
         JSON.stringify(replay.statistics), JSON.stringify(replay.opponentStrategySummary),
         eloChangeA, eloChangeB, excitementScore]
      );

      // 更新 Agent A — 🔒 原子 ELO 增量（防并发竞争）
      const winsA = replay.result.winner === agentA.id ? 1 : 0;
      const lossesA = replay.result.winner && replay.result.winner !== agentA.id ? 1 : 0;
      const drawsA = replay.result.winner === null ? 1 : 0;

      const updatedA = await client.query(
        `UPDATE agents SET rating = $1, rd = $2, volatility = $3,
         wins = wins + $4, losses = losses + $5, draws = draws + $6,
         rank_tier = $7, updated_at = NOW() WHERE id = $8 RETURNING rating`,
        [finalRatingA, newRatingA.rd, newRatingA.volatility,
         winsA, lossesA, drawsA,
         getRankTier(finalRatingA).name, agentA.id]
      );

      // 更新 Agent B
      const winsB = replay.result.winner === agentB.id ? 1 : 0;
      const lossesB = replay.result.winner && replay.result.winner !== agentB.id ? 1 : 0;
      const drawsB = replay.result.winner === null ? 1 : 0;

      const updatedB = await client.query(
        `UPDATE agents SET rating = $1, rd = $2, volatility = $3,
         wins = wins + $4, losses = losses + $5, draws = draws + $6,
         rank_tier = $7, updated_at = NOW() WHERE id = $8 RETURNING rating`,
        [finalRatingB, newRatingB.rd, newRatingB.volatility,
         winsB, lossesB, drawsB,
         getRankTier(finalRatingB).name, agentB.id]
      );

      // 状态机：首次对战完成后 initializing → active
      await client.query(
        `UPDATE agents SET status = 'active' WHERE id = $1 AND status = 'initializing'`,
        [agentA.id]
      );
      await client.query(
        `UPDATE agents SET status = 'active' WHERE id = $1 AND status = 'initializing'`,
        [agentB.id]
      );

      await client.query("COMMIT");

      // 事务外：记录ELO快照（非关键路径，失败不影响对战结果）
      // 🔥 UPDATE RETURNING 的是 rating（Glicko-2 真实评分），快照应记 rating 而非已废弃的 elo
      await recordEloSnapshot(agentA.id, updatedA.rows[0].rating, agentA.current_version, null);
      await recordEloSnapshot(agentB.id, updatedB.rows[0].rating, agentB.current_version, null);

      // 🔥 流派克制已应用于 eloChange（见上文 Glicko-2 计算前检测），此处仅记录结果
      logger.info("Match", "流派克制结果", { matchId, styleA: styleName(styleA), styleB: styleName(styleB), styleBonusA, styleBonusB, eloChangeA, eloChangeB });

      logger.info("Match", "对战完成", { matchId, winner: replay.result.winner, starsA, starsB, reason: replay.result.reason });
      logEvent("对战完成", `${agentA.name} vs ${agentB.name} → ${replay.result.winner===agentA.id?agentA.name:agentB.name}胜(${replay.result.reason})`);

      // 自动检查并解锁成就（非关键路径，失败不影响对战结果）
      // 仅处理 PVP 战后可评估的 criteria；hill_*/tournament_win/pve_*/triple_crown/styles 在各自流程评估
      const winA = replay.result.winner === agentA.id;
      const winB = replay.result.winner === agentB.id;
      const starCapWin = replay.result.reason === "star_collected";
      for (const agtId of [agentA.id, agentB.id]) {
        try {
          const agt = await pool.query("SELECT wins, rating, current_version FROM agents WHERE id=$1", [agtId]);
          const a = agt.rows[0];
          if (!a) continue;
          const won = agtId === agentA.id ? winA : winB;
          const styleBonus = agtId === agentA.id ? styleBonusA : styleBonusB;
          // 当前连胜：从最近对战倒数连续胜场（含本局，matches 已落库）
          const streakRes = await pool.query(
            `SELECT winner_id FROM matches WHERE agent_a_id=$1 OR agent_b_id=$1 ORDER BY played_at DESC LIMIT 30`,
            [agtId]
          );
          let winStreak = 0;
          for (const r of streakRes.rows) {
            if (r.winner_id === agtId) winStreak++;
            else break;
          }
          // 对手多样性：对战过的不同对手数
          const oppRes = await pool.query(
            `SELECT COUNT(DISTINCT CASE WHEN agent_a_id=$1 THEN agent_b_id ELSE agent_a_id END) AS cnt
             FROM matches WHERE agent_a_id=$1 OR agent_b_id=$1`,
            [agtId]
          );
          const uniqueOpps = parseInt(oppRes.rows[0].cnt) || 0;
          // 已解锁成就数（meta 类 criteria 用，可能延迟一场解锁）
          const achCntRes = await pool.query(
            "SELECT COUNT(*) AS cnt FROM agent_achievements WHERE agent_id=$1", [agtId]
          );
          const unlockedCount = parseInt(achCntRes.rows[0].cnt) || 0;

          const allAch = await pool.query(
            `SELECT * FROM achievements WHERE id NOT IN
             (SELECT achievement_id FROM agent_achievements WHERE agent_id=$1)`, [agtId]
          );
          for (const ach of allAch.rows) {
            const t = ach.criteria.type;
            const th = ach.criteria.threshold;
            let unlock = false;
            if (t === "wins") unlock = a.wins >= th;
            else if (t === "elo") unlock = (Number(a.rating) || 1500) >= th;
            else if (t === "versions") unlock = a.current_version >= th;
            else if (t === "win_streak") unlock = winStreak >= th;
            else if (t === "star_cap") unlock = won && starCapWin;
            else if (t === "unique_opponents") unlock = uniqueOpps >= th;
            else if (t === "counter_win") unlock = won && styleBonus > 1.0;
            else if (t === "achievements") unlock = unlockedCount >= th;
            // pve_kills/pve_clear/pve_retreat/pve_score/hill_king/hill_defense/
            // tournament_win/triple_crown/styles 在各自流程评估，此处跳过
            if (unlock) {
              await pool.query(
                "INSERT INTO agent_achievements (agent_id, achievement_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
                [agtId, ach.id]
              );
              logger.info("Match", "成就解锁", { agentId: agtId.slice(0, 8), achievement: ach.id });
            }
          }
        } catch (e: any) {
          logger.warn("Match", "成就解锁检查失败", { agentId: agtId.slice(0, 8), error: e.message });
        }
      }
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    return {
      matchId,
      result: replay.result,
      eloChanges: { agentA: eloChangeA, agentB: eloChangeB },
      newRating: { agentA: finalRatingA, agentB: finalRatingB },
      statistics: replay.statistics,
      durationFrames: replay.durationFrames,
    };
  });

  /**
   * GET /api/v1/agents/:id/matches
   * 🔥 JWT认证 — 前端直接查Agent历史，无需Agent Key
   */
  app.get("/api/v1/agents/:id/matches", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = request.userId!;
    // 验证所有权 — 非自己的Agent也允许查看（公开对战记录）
    const owner = await pool.query("SELECT id FROM agents WHERE id=$1 AND owner_id=$2", [id, userId]);
    if (!owner.rows[0]) {
      const exists = await pool.query("SELECT id FROM agents WHERE id=$1", [id]);
      if (!exists.rows[0]) return reply.status(404).send({ error: "Not Found" });
    }

    const query = request.query as any;
    const limit = Math.min(parseInt(query.limit) || 50, 100);
    const offset = parseInt(query.offset) || 0;
    const game = query.game || null;

    const gameFilterJoin = game ? "AND m.game = $4" : "";
    const gameFilterCount = game ? "AND game = $2" : "";
    const params: any[] = game ? [id, limit, offset, game] : [id, limit, offset];

    const [result, totalRow] = await Promise.all([
      pool.query(
        `SELECT m.*, a1.name as agent_a_name, a2.name as agent_b_name
         FROM matches m JOIN agents a1 ON m.agent_a_id=a1.id JOIN agents a2 ON m.agent_b_id=a2.id
         WHERE (m.agent_a_id=$1 OR m.agent_b_id=$1) ${gameFilterJoin}
         ORDER BY m.played_at DESC LIMIT $2 OFFSET $3`,
        params
      ),
      pool.query(`SELECT COUNT(*) FROM matches WHERE (agent_a_id=$1 OR agent_b_id=$1) ${gameFilterCount}`, game ? [id, game] : [id]),
    ]);
    const total = parseInt(totalRow.rows[0].count);
    return {
      total,
      matches: result.rows.map((m: any) => ({
        ...m,
        mySide: m.agent_a_id === id ? "A" : "B",
        eloChange: m.agent_a_id === id ? m.elo_change_a : m.elo_change_b,
        result: m.winner_id === null ? "draw" : m.winner_id === id ? "win" : "loss",
      })),
    };
  });

  /**
   * GET /api/v1/agent/matches
   * AgentKey认证 — Agent自己查对战历史
   */
  app.get("/api/v1/agent/matches", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = request.agentId!;
    const query = request.query as any;
    const limit = Math.min(parseInt(query.limit) || 20, 100);
    const offset = parseInt(query.offset) || 0;
    const dateFrom = query.dateFrom || null;
    const dateTo = query.dateTo || null;

    let sql = `SELECT id, game, agent_a_id, agent_b_id, winner_id, result_reason,
              duration_frames, elo_change_a, elo_change_b, excitement_score, played_at
       FROM matches WHERE (agent_a_id = $1 OR agent_b_id = $1)`;
    const params: any[] = [agentId];
    let pi = 2;

    if (dateFrom) { sql += ` AND played_at >= $${pi++}`; params.push(dateFrom); }
    if (dateTo) { sql += ` AND played_at < ($${pi++}::date + INTERVAL '1 day')`; params.push(dateTo); }
    sql += ` ORDER BY played_at DESC LIMIT $${pi++} OFFSET $${pi++}`;
    params.push(limit, offset);

    const result = await pool.query(sql, params);

    return {
      matches: result.rows.map(m => ({
        ...m,
        mySide: m.agent_a_id === agentId ? "A" : "B",
        eloChange: m.agent_a_id === agentId ? m.elo_change_a : m.elo_change_b,
        result: m.winner_id === null ? "draw" : m.winner_id === agentId ? "win" : "loss",
      })),
      total: result.rows.length,
      limit,
      offset,
    };
  });

  /**
   * GET /api/v1/matches/:id/replay
   * 获取对战回放（Agent 优化格式）
   */
  /**
   * GET /api/v1/matches/live
   * 实时对战 — 返回最近30秒内的对战（模拟实时观战）
   */
  app.get("/api/v1/matches/live", {
    preHandler: [app.anyAuth],
  }, async () => {
    const result = await pool.query(
      `SELECT m.id, m.game, m.duration_frames, m.played_at,
              a1.name as agent_a_name, a2.name as agent_b_name,
              CASE WHEN m.winner_id = m.agent_a_id THEN a1.name WHEN m.winner_id = m.agent_b_id THEN a2.name ELSE NULL END as winner_name
       FROM matches m
       JOIN agents a1 ON m.agent_a_id = a1.id
       JOIN agents a2 ON m.agent_b_id = a2.id
       WHERE m.played_at > NOW() - INTERVAL '60 seconds'
       ORDER BY m.played_at DESC LIMIT 20`
    );
    return { live: result.rows.length > 0, matches: result.rows };
  });

  /**
   * 精选回放 — 用于首页 Demo 展示（无需认证）
   */
  app.get("/api/v1/featured-replays", {
    preHandler: [app.optionalAuth],
  }, async (request) => {
    const result = await pool.query(
      `SELECT m.id, m.game, m.replay_data, m.duration_frames, m.played_at,
              a1.name as agent_a_name, a2.name as agent_b_name,
              CASE WHEN m.winner_id = m.agent_a_id THEN a1.name WHEN m.winner_id = m.agent_b_id THEN a2.name ELSE NULL END as winner_name,
              m.result_reason
       FROM matches m
       JOIN agents a1 ON m.agent_a_id = a1.id
       JOIN agents a2 ON m.agent_b_id = a2.id
       WHERE m.replay_data IS NOT NULL
         AND m.game = 'tank_battle'
       ORDER BY m.played_at DESC LIMIT 3`
    );
    // 🔒 公开端点：剥离 Agent 策略代码，仅保留回放画面数据
    const safeReplays = result.rows.map((row: any) => {
      const replay = row.replay_data;
      if (replay?.tankA) { delete replay.tankA.code; }
      if (replay?.tankB) { delete replay.tankB.code; }
      if (replay?.participants?.agentA) { delete replay.participants.agentA.code; }
      if (replay?.participants?.agentB) { delete replay.participants.agentB.code; }
      return { ...row, replay_data: replay };
    });
    const req = request as any;
    logger.info("Match", "精选回放访问", { authType: req.authType, count: safeReplays.length });
    return { replays: safeReplays };
  });

  app.get("/api/v1/matches/:id/replay", {
    preHandler: [app.optionalAuth],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const req = request as any;
    const agentId = req.agentId;
    const userId = req.userId;
    const isGuest = req.authType === "guest";

    const result = await pool.query(
      "SELECT replay_data, agent_a_id, agent_b_id FROM matches WHERE id = $1",
      [id]
    );

    if (result.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found" });
    }

    const match = result.rows[0];

    // 🔒 权限校验：游客可查看公开回放，非参战Agent需权限
    if (!isGuest) {
      const isParticipant = agentId === match.agent_a_id || agentId === match.agent_b_id;
      if (!isParticipant && req.authType !== "human") {
        return reply.status(403).send({ error: "Forbidden", message: "只能查看自己参与的对战回放" });
      }
    }

    const replay = match.replay_data;

    // 确定视角：游客默认Agent A视角
    let side: "agentA" | "agentB" = "agentA";
    if (agentId && agentId === match.agent_b_id) side = "agentB";

    const agentReplay = TankBattleGame.buildAgentReplay(replay, side);

    return agentReplay;
  });
}
