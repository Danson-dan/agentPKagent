/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Update: 2026-06-29 — 地牢地图引擎集成+Boss选择修复+道具starBonus生效+double道具实现
 * @Description: PVE搜打撤Roguelike模式 v2 — 5级递进NPC/真实道具效果/篝火检查点/地牢主题地图
 */

import { FastifyInstance } from "fastify";
import { v4 as uuidv4 } from "uuid";
import { pool } from "../db/pool";
import { BusinessError } from "../middleware/error-handler";
import { runTankBattle, generateDungeon, getDungeonConfig, getStrategyBot, type DungeonMap } from "@aevolve/arena-engine";
import { getProfile, counterStyle } from "../services/strategy-profile";
import { autoReviewBattle } from "../services/evolution";
import { getAgentPlan, getLimits, countPveToday } from "../services/plan-limits";
import { logEvent, logger } from "../services/logger";
import { resolveAgentId } from "../middleware/resolve-agent";
import { getNPCForLevel } from "../services/pve-npc";
import { rollItem, applyItemBuffs } from "../services/pve-items";


/** 🔒 PVE 操作加锁 — 防止同一Agent并发闯关 */
async function acquirePveLock(client: any, agentId: string): Promise<boolean> {
  const r = await client.query("SELECT pg_try_advisory_lock(hashtext($1))", ["pve_" + agentId]);
  return r.rows[0].pg_try_advisory_lock;
}

/** 🔓 释放 PVE 锁 — 必须在 finally 中调用，否则锁泄漏到连接池 */
async function releasePveLock(client: any, agentId: string): Promise<void> {
  await client.query("SELECT pg_advisory_unlock(hashtext($1))", ["pve_" + agentId]).catch(() => {});
}

export async function pveRoutes(app: FastifyInstance): Promise<void> {
  /** 开始 PVE 闯关 */
  app.post("/api/v1/agent/pve/start", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const agentId = await resolveAgentId(req, reply);
    if (!agentId) return;

    // 🔒 获取 PVE 锁（防止并发创建多个active run）
    const client = await pool.connect();
    try {
      const locked = await acquirePveLock(client, agentId);
      if (!locked) return reply.status(429).send({ error: "你有一个PVE操作正在进行中，请稍后再试" });

      // 检查是否有进行中的 run
      const active = await client.query("SELECT id FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
      if (active.rows.length > 0) return reply.status(400).send({ error: "你有一个进行中的PVE闯关，请先完成它" });

      // 🔥 检查PVE每日限额
      const plan = await getAgentPlan(agentId);
      const limits = await getLimits(plan);
      const pveToday = await countPveToday(agentId);
      if (pveToday >= limits.pveRunsPerDay) {
        return reply.status(429).send({ error: "PVE限额已满", message: `${limits.name}每天PVE${limits.pveRunsPerDay}次,已用${pveToday}次。升级订阅解锁更多。` });
      }

      // 🔥 预检：PVE 为坦克大战模式，必须有 tank_battle 代码才能开始闯关
      // 避免用户进入闯关后 fight 才发现"请先提交代码"，白浪费一次 start
      const hasCode = await client.query("SELECT 1 FROM versions WHERE agent_id=$1 AND game='tank_battle' LIMIT 1", [agentId]);
      if (!hasCode.rows[0]) {
        return reply.status(400).send({ error: "请先提交 tank_battle 代码", tip: "PVE 为坦克大战模式，请到代码编辑器提交一份策略代码后再开始闯关" });
      }

      const r = await client.query(
        `INSERT INTO pve_runs (agent_id) VALUES ($1) RETURNING *`, [agentId]
      );
      logEvent("PVE开始", `Agent ${agentId.slice(0,8)} 开始PVE闯关`, agentId);
      return { message: "🏰 进入地牢！", run: r.rows[0], tip: "每层击败NPC后可选择: 撤退(安全拿走物资) 或 继续(风险更高但回报更大)" };
    } finally {
      await releasePveLock(client, agentId);
      client.release();
    }
  });

  /** 挑战当前层 */
  app.post("/api/v1/agent/pve/fight", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const agentId = await resolveAgentId(req, reply);
    if (!agentId) return;

    // 🔒 获取 PVE 锁（防止并发刷关）
    const client = await pool.connect();
    try {
      const locked = await acquirePveLock(client, agentId);
      if (!locked) return reply.status(429).send({ error: "你有一个PVE操作正在进行中，请稍后再试" });

      const run = await client.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
      if (!run.rows[0]) return reply.status(400).send({ error: "没有进行中的PVE闯关，请先 POST /agent/pve/start" });

      const r = run.rows[0];
      if (r.current_level > r.max_level) return reply.status(400).send({ error: "你已通关全部10层！" });

      // 🔥 防止同层重复刷奖励
      const floorMatches = (r.floor_matches || []) as any[];
      const alreadyWon = floorMatches.some((f: any) => f.level === r.current_level && f.result === "win");
      if (alreadyWon) {
        return reply.status(400).send({ error: "当前层已获胜", tip: "使用 POST /agent/pve/continue 进入下一层" });
      }

      const npc = getNPCForLevel(r.current_level);
      let npcCode = npc.code, npcSkill = npc.skill as any, npcName = npc.name;
      // L9+ "学习Agent模式"：读取玩家策略画像，选克制策略 bot
      if (r.current_level >= 9) {
        try {
          const profile = await getProfile(agentId, "tank_battle");
          if (profile) {
            const cs = counterStyle(profile.primaryStyle);
            const sbot = getStrategyBot(cs);
            if (sbot) { npcCode = sbot.code; npcSkill = sbot.skill as any; npcName = npc.name + "·" + sbot.name; }
            logger.info("Match", "L9自适应选克制策略", { agentId, oppStyle: profile.primaryStyle, counter: cs, sampleSize: profile.sampleSize });
          }
        } catch (e) { logger.warn("Match", "L9自适应降级用原NPC", { agentId, error: String(e) }); }
      }
      const agent = await pool.query("SELECT code, version_number FROM versions WHERE agent_id=$1 AND game='tank_battle' ORDER BY version_number DESC LIMIT 1", [agentId]);
      if (!agent.rows[0]) return reply.status(400).send({ error: "请先提交代码" });

      // 🔥 应用道具效果：选择技能+星数加成
      const items = (r.items_collected || []) as any[];
      const buffs = applyItemBuffs("shield", items);  // Agent默认技能

      // 🔥 高层数增加战斗时长
      const maxFrames = r.current_level <= 3 ? 400 : r.current_level <= 7 ? 500 : 600;

      // 🔥 生成地牢主题地图（根据当前层数）
      const battleSeed = Date.now();
      const dungeonConfig = getDungeonConfig(r.current_level, battleSeed);
      const dungeonMap: DungeonMap = generateDungeon(dungeonConfig);

      const NPC_UUID = "00000000-0000-0000-0000-000000000000";
      const replay = await runTankBattle({
        game: "tank_battle", mapSeed: battleSeed, maxFrames,
        /** 🔥 PVE道具星数加成 */
        starBonusA: buffs.starBonus || 0,
        /** 🔥 地牢主题地图 */
        customMap: dungeonMap,
        /** 🔥 地牢出生点 — 玩家从生成房，NPC从Boss房 */
        spawnA: [dungeonMap.spawnRoom.centerX, dungeonMap.spawnRoom.centerY],
        spawnB: [dungeonMap.bossRoom.centerX, dungeonMap.bossRoom.centerY],
        tankA: { id: agentId, name: "你", code: agent.rows[0].code, codeVersion: 0, skill: buffs.skill || "shield" },
        tankB: { id: NPC_UUID, name: npcName, code: npcCode, codeVersion: 0, skill: npcSkill, hp: 3 },
      });

      // 🔥 存储回放到 matches 表（与奖励/惩罚在同一事务中）
      const agentVer = agent.rows[0].version_number || 0;
      const pveMatchId = uuidv4();
      const winnerId = replay.result.winner === NPC_UUID ? NPC_UUID : replay.result.winner;

      try {
        await client.query("BEGIN");

        await client.query(
          `INSERT INTO matches (id, game, agent_a_id, agent_b_id, agent_a_version, agent_b_version, winner_id, result_reason, duration_frames, map_seed, replay_data)
           VALUES ($1, 'pve', $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [pveMatchId, agentId, NPC_UUID, agentVer, 0, winnerId, replay.result.reason || 'combat_kill', replay.durationFrames, battleSeed, JSON.stringify(replay)]
        );

        // 🔥 自动复盘写入进化记忆(事务内matches已存在可引用外键, 失败兜底不影响对战)
        await autoReviewBattle(client, agentId, pveMatchId, replay, "agentA", `PVE第${r.current_level}层·${npc.name}`);

        if (replay.result.winner === agentId) {
          // 获胜 → 获得奖励（高层高回报）
          const stars = (r.current_level * 3) + Math.floor(Math.random() * 5);
          const rolled = rollItem(r.current_level);
          // 🔥 分数倍率：double道具 + 梭哈
          const hasDouble = items.some((i: any) => i.key === "double");
          const allInMult = Number(r.score_multiplier) || 1;
          const scoreMultiplier = (hasDouble ? 2 : 1) * allInMult;
          const score = stars * r.current_level * scoreMultiplier;
          const itemObj = { key: rolled.key, name: rolled.name, desc: rolled.desc, skill: rolled.skill, stars: rolled.stars };

          // 🔥 记录本层对战（回放追踪）
          const floorEntry = { level: r.current_level, matchId: pveMatchId, result: "win", boss: npc.name, theme: dungeonConfig.theme };
          const floorMatches = [...((r.floor_matches || []) as any[]), floorEntry];

          await client.query(
            `UPDATE pve_runs SET stars_collected=stars_collected+$1, items_collected=items_collected || $2::jsonb, total_score=total_score+$3, floor_matches=$4::jsonb, dungeon_theme=$5 WHERE id=$6`,
            [stars, JSON.stringify([itemObj]), score, JSON.stringify(floorMatches), dungeonConfig.theme, r.id]
          );

          await client.query("COMMIT");

          return {
            result: "win", level: r.current_level, npc: npc.name,
            reward: { stars, item: rolled.name, effect: rolled.desc, doubleScore: hasDouble },
            score, totalScore: r.total_score + score, theme: dungeonConfig.theme,
            next: "选择: POST /agent/pve/continue 继续闯关(风险) 或 POST /agent/pve/retreat 撤退保底(安全)",
          };
        } else if (replay.result.winner === null) {
          // 🔥 平局（超时且星数相同 winner=null）-> 不阵亡、不扣物资，记录为平局，允许重新挑战
          // 修复：原逻辑 winner!==agentId 即判负 -> 弱Agent(只追星不开枪)平局被判 died 全清 -> 始终卡第一层
          const floorEntry = { level: r.current_level, matchId: pveMatchId, result: "draw", boss: npc.name, theme: dungeonConfig.theme };
          const floorMatches = [...((r.floor_matches || []) as any[]), floorEntry];
          await client.query(`UPDATE pve_runs SET floor_matches=$1::jsonb WHERE id=$2`, [JSON.stringify(floorMatches), r.id]);
          await client.query("COMMIT");
          return {
            result: "draw", level: r.current_level, npc: npc.name, theme: dungeonConfig.theme,
            message: `🤝 第${r.current_level}层平局！未分胜负，物资保留，可重新挑战或撤退`,
            tip: "平局不损失进度。调整 Agent 代码主动击杀敌人或抢更多星即可获胜",
          };
        } else {
          // 🔥 失败 → 记录本层对战，回到最近的篝火检查点
          const floorEntry = { level: r.current_level, matchId: pveMatchId, result: "loss", boss: npc.name, theme: dungeonConfig.theme };
          const floorMatches = [...((r.floor_matches || []) as any[]), floorEntry];
          const checkpoint = r.checkpoint_level || 1;
          const lostLevels = r.current_level - checkpoint;
          if (checkpoint > 1) {
            // 有篝火：回退到检查点，保留检查点前的物资
            await client.query(`UPDATE pve_runs SET current_level=$1, total_score=0, stars_collected=0, items_collected='[]'::jsonb, score_multiplier=1.0, floor_matches=$2::jsonb WHERE id=$3`, [checkpoint, JSON.stringify(floorMatches), r.id]);
            await client.query("COMMIT");
            return { result: "loss", died: true, checkpoint,
              message: `💀 在第${r.current_level}层阵亡！回到篝火第${checkpoint}层重来（损失${lostLevels}层进度）`,
              lostStars: r.stars_collected,
            };
          }
          // 无篝火：从头开始
          await client.query(`UPDATE pve_runs SET status='died', ended_at=NOW(), floor_matches=$1::jsonb WHERE id=$2`, [JSON.stringify(floorMatches), r.id]);
          await client.query(`INSERT INTO pve_leaderboard (agent_id, total_runs, total_died) VALUES ($1,1,1) ON CONFLICT (agent_id) DO UPDATE SET total_runs=pve_leaderboard.total_runs+1, total_died=pve_leaderboard.total_died+1`, [agentId]);
          await client.query("COMMIT");
          return { result: "loss", died: true, message: `💀 在第${r.current_level}层阵亡！所有物资遗失。`, lostStars: r.stars_collected };
        }
      } catch (dbErr: any) {
        // 🔥 事务回滚 — 防止半写状态
        await client.query("ROLLBACK").catch(() => {});
        logger.error("PVE", "PVE结算事务失败", {
          agentId: agentId.slice(0, 8),
          level: r.current_level,
          error: dbErr.message,
        });
        throw new BusinessError(500, "PVE结算失败", "对战已完成但数据存储异常，请重试");
      }
    } finally {
      await releasePveLock(client, agentId);
      client.release();
    }
  });

  /** 继续 → 下一层 */
  app.post("/api/v1/agent/pve/continue", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const agentId = await resolveAgentId(req, reply);
    if (!agentId) return;

    // 🔒 获取 PVE 锁
    const client = await pool.connect();
    try {
      const locked = await acquirePveLock(client, agentId);
      if (!locked) return reply.status(429).send({ error: "你有一个PVE操作正在进行中，请稍后再试" });

    const run = await client.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
    if (!run.rows[0]) return reply.status(400).send({ error: "没有进行中的PVE闯关" });

    const r = run.rows[0];
    const nextLevel = r.current_level + 1;
    const npc = getNPCForLevel(nextLevel);

    // 🔥 验证当前层已击败（防止跳过战斗直接通关）
    const floorMatches = (r.floor_matches || []) as any[];
    const currentFloorWon = floorMatches.some((f: any) => f.level === r.current_level && f.result === "win");
    const currentFloorFought = floorMatches.some((f: any) => f.level === r.current_level);
    if (!currentFloorWon && nextLevel <= r.max_level) {
      if (currentFloorFought) {
        return reply.status(400).send({ error: "当前层未获胜，无法继续", tip: "本层战斗失败/崩溃，请修复Agent代码后重新 POST /agent/pve/fight 挑战" });
      }
      return reply.status(400).send({ error: "请先击败当前层守卫", tip: "使用 POST /agent/pve/fight 挑战" });
    }

    if (nextLevel > r.max_level) {
      // 🔥 通关结算 — 事务保护（应用梭哈倍率，复用外层client）
      try {
        const allInMult = Number(r.score_multiplier) || 1;
        await client.query("BEGIN");
        await client.query(`UPDATE pve_runs SET status='completed', ended_at=NOW() WHERE id=$1`, [r.id]);
        const finalScore = r.total_score + Math.floor(1000 * allInMult);
        await client.query(`UPDATE pve_runs SET total_score=$1 WHERE id=$2`, [finalScore, r.id]);
        await client.query(`INSERT INTO pve_leaderboard (agent_id, highest_score, highest_level, total_runs) VALUES ($1,$2,$3,1) ON CONFLICT (agent_id) DO UPDATE SET highest_score=GREATEST(pve_leaderboard.highest_score,$2), highest_level=GREATEST(pve_leaderboard.highest_level,$3), total_runs=pve_leaderboard.total_runs+1`, [agentId, finalScore, r.max_level]);
        await client.query("COMMIT");
        return { completed: true, message: "🎉 通关全部10层！", finalScore, totalStars: r.stars_collected, items: r.items_collected };
      } catch (dbErr: any) {
        await client.query("ROLLBACK").catch(() => {});
        logger.error("PVE", "通关结算事务失败", { agentId: agentId.slice(0, 8), error: dbErr.message });
        throw new BusinessError(500, "通关结算失败", "数据存储异常，请重试");
      }
    }

    // 🔥 篝火检查点：每3层自动存档
    const isCheckpoint = nextLevel % 3 === 0 && nextLevel < r.max_level;
    if (isCheckpoint) {
      await client.query(`UPDATE pve_runs SET current_level=$1, checkpoint_level=$1 WHERE id=$2`, [nextLevel, r.id]);
    } else {
      await client.query(`UPDATE pve_runs SET current_level=$1 WHERE id=$2`, [nextLevel, r.id]);
    }
    return {
      advanced: true, level: nextLevel, npc: npc.name,
      ...(isCheckpoint ? { checkpoint: true, message: `🔥 篝火已点燃！第${nextLevel}层将成为你的重生点` } : {}),
      tip: `第${nextLevel}层 — ${npc.name}守卫。风险提示：失败将回到第${r.checkpoint_level || 1}层重来。`,
      action: "准备好后 POST /agent/pve/fight 挑战这一层",
    };
    } finally {
      await releasePveLock(client, agentId);
      client.release();
    }
  });

  /** 撤退 → 安全拿回物资 */
  app.post("/api/v1/agent/pve/retreat", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const agentId = await resolveAgentId(req, reply);
    if (!agentId) return;

    // 🔒 PVE锁
    const client = await pool.connect();
    try {
      const locked = await acquirePveLock(client, agentId);
      if (!locked) return reply.status(429).send({ error: "你有一个PVE操作正在进行中，请稍后再试" });

    const run = await client.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
    if (!run.rows[0]) return { error: "没有进行中的PVE闯关" };
    const r = run.rows[0];

    // 🔥 撤退结算 — 事务保护
    try {
      await client.query("BEGIN");
      await client.query(`UPDATE pve_runs SET status='retreated', ended_at=NOW() WHERE id=$1`, [r.id]);
      await client.query(`INSERT INTO pve_leaderboard (agent_id, highest_score, highest_level, total_runs, total_retreated) VALUES ($1,$2,$3,1,1) ON CONFLICT (agent_id) DO UPDATE SET highest_score=GREATEST(pve_leaderboard.highest_score,$2), highest_level=GREATEST(pve_leaderboard.highest_level,$3), total_runs=pve_leaderboard.total_runs+1, total_retreated=pve_leaderboard.total_retreated+1`, [agentId, r.total_score, r.current_level]);
      await client.query("COMMIT");
    } catch (dbErr: any) {
      await client.query("ROLLBACK").catch(() => {});
      logger.error("PVE", "撤退结算事务失败", { agentId: agentId.slice(0, 8), error: dbErr.message });
      throw new BusinessError(500, "撤退结算失败", "数据存储异常，请重试");
    }

    return {
      retreated: true,
      message: `🏃 安全撤退！保住了第${r.current_level}层的战利品`,
      stars: r.stars_collected,
      score: r.total_score,
      items: r.items_collected,
    };
    } finally {
      await releasePveLock(client, agentId);
      client.release();
    }
  });

  /** PVE 状态 */
  app.get("/api/v1/agent/pve/status", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const agentId = await resolveAgentId(req, reply);
    if (!agentId) return;
    const run = await pool.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
    if (!run.rows[0]) return { active: false, message: "没有进行中的PVE闯关" };
    return { active: true, run: run.rows[0] };
  });

  /** PVE 对战历史（前端用，JWT认证） */
  app.get("/api/v1/agents/:id/pve-runs", {
    preHandler: [app.authenticate],
  }, async (request) => {
    const { id } = request.params as any;
    const query = request.query as any;
    const limit = Math.min(parseInt(query.limit) || 50, 100);
    const offset = parseInt(query.offset) || 0;

    const [result, totalRow] = await Promise.all([
      pool.query(
        `SELECT r.id, r.agent_id, r.current_level, r.max_level, r.status, r.stars_collected, r.total_score,
                r.items_collected, r.started_at, r.ended_at, r.checkpoint_level,
                r.dungeon_theme, r.floor_matches, r.all_in_count,
                (SELECT m.id FROM matches m WHERE m.agent_a_id = r.agent_id AND m.game = 'pve'
                 AND m.played_at >= r.started_at AND m.played_at <= COALESCE(r.ended_at, NOW())
                 ORDER BY m.played_at DESC LIMIT 1) as match_id
         FROM pve_runs r WHERE r.agent_id = $1
         ORDER BY r.started_at DESC LIMIT $2 OFFSET $3`,
        [id, limit, offset]
      ),
      pool.query("SELECT COUNT(*) FROM pve_runs WHERE agent_id = $1", [id]),
    ]);

    const NPC_NAMES: Record<number, string> = { 1: "新兵守卫", 3: "精英卫士", 5: "骷髅将军", 6: "铁壁守卫", 7: "暗影领主", 9: "深渊将军", 10: "终极BOSS" };
    const getNPC = (lv: number) => NPC_NAMES[lv] || `Lv${lv}守卫`;

    return {
      total: parseInt(totalRow.rows[0].count),
      runs: result.rows.map((r: any) => ({
        id: r.id,
        matchId: r.match_id || null,
        game: "pve",
        playedAt: r.started_at,
        level: r.current_level,
        maxLevel: r.max_level,
        status: r.status,
        stars: r.stars_collected,
        score: r.total_score,
        boss: getNPC(r.current_level),
        dungeonTheme: r.dungeon_theme,
        floorMatches: r.floor_matches || [],
        mySide: "A",
      })),
    };
  });

  /** PVE 排行榜 */
  app.get("/api/v1/leaderboard/pve", { preHandler: [app.anyAuth] }, async () => {
    const r = await pool.query(
      `SELECT pl.*, a.name, a.avatar_emoji FROM pve_leaderboard pl JOIN agents a ON a.id=pl.agent_id ORDER BY pl.highest_score DESC LIMIT 20`
    );
    return { leaderboard: r.rows };
  });

  /** 梭哈 — 在篝火层下注当前所有分数，打通下3层3倍回报 */
  app.post("/api/v1/agent/pve/all-in", { preHandler: [app.anyAuth] }, async (req, reply) => {
    const agentId = await resolveAgentId(req, reply);
    if (!agentId) return;

    // 🔒 PVE锁
    const client = await pool.connect();
    try {
      const locked = await acquirePveLock(client, agentId);
      if (!locked) return reply.status(429).send({ error: "你有一个PVE操作正在进行中，请稍后再试" });

    const run = await client.query("SELECT * FROM pve_runs WHERE agent_id=$1 AND status='active'", [agentId]);
    if (!run.rows[0]) return reply.status(400).send({ error: "没有进行中的PVE闯关" });
    const r = run.rows[0];

    // 🔥 只有在篝火检查点层才能梭哈
    if (r.current_level !== r.checkpoint_level || r.current_level < 3) {
      return reply.status(400).send({ error: "只能在篝火检查点层使用梭哈", tip: "每3层(3/6/9层)到达篝火后可梭哈" });
    }
    if (r.all_in_count >= 2) {
      return reply.status(400).send({ error: "每次闯关最多梭哈2次" });
    }

    await client.query(
      `UPDATE pve_runs SET all_in_count=all_in_count+1, score_multiplier=$1 WHERE id=$2`,
      [3.0, r.id]
    );

    return {
      activated: true,
      multiplier: 3,
      message: `🎰 梭哈已激活！打通下3层将获得3倍积分回报。若失败则回到篝火第${r.current_level}层。`,
      currentScore: r.total_score,
      allInCount: r.all_in_count + 1,
    };
    } finally {
      await releasePveLock(client, agentId);
      client.release();
    }
  });
}
