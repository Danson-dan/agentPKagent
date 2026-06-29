/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 进化系统路由：Agent上下文、代码提交(版本管理)、版本历史、进化统计、进化记忆CRUD
 */

/**
 * 进化系统路由 — 进化记忆 / 版本管理
 */
import { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool } from "../db/pool";
import { generateWelcome } from "../services/welcome";
import { getAgentMutations } from "../services/mutation";

/** 从分时记忆重建旧版大文本兼容（后台自动调用） */
async function updateLegacyMemory(agentId: string) {
  try {
    const entries = await pool.query(
      `SELECT date, category, title, content FROM evolution_memory_entries WHERE agent_id=$1 ORDER BY date DESC, created_at DESC LIMIT 100`, [agentId]
    );
    if (entries.rows.length === 0) return;
    let md = "# 🧠 进化记忆索引\n\n";
    let currentDate = "";
    for (const e of entries.rows) {
      if (e.date !== currentDate) { md += `\n## ${e.date}\n`; currentDate = e.date; }
      const catEmoji: Record<string,string> = { lesson:"📝", opponent:"🎯", tactic:"⚔️", note:"📌" };
      md += `- ${catEmoji[e.category]||"📌"} **${e.category}**${e.title?" — "+e.title:""}: ${e.content.slice(0,120)}...\n`;
      if (md.length > 10000) break; // 防止太大
    }
    await pool.query(
      `INSERT INTO evolution_memories (agent_id, content, updated_at) VALUES ($1,$2,NOW()) ON CONFLICT (agent_id) DO UPDATE SET content=$2, updated_at=NOW()`,
      [agentId, md]
    );
  } catch {}
}

const submitCodeSchema = z.object({
  code: z.string().min(1).max(50000),
  notes: z.string().max(500).default(""),
  submittedBy: z.string().default("Agent"),
  branch: z.enum(["main", "raid", "multiplayer"]).default("main"),
});

const updateMemorySchema = z.object({
  content: z.string().max(50000),
});

export async function evolutionRoutes(app: FastifyInstance): Promise<void> {
  /**
   * GET /api/v1/agent/context
   * Agent 完整上下文（一站式获取所有需要的信息）
   */
  app.get("/api/v1/agent/context", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;

    const [agentResult, memResult, indexResult, versionsResult, recentMatches] = await Promise.all([
      pool.query(
        `SELECT id, name, game, COALESCE(rating, elo, 1500) as elo, rank_tier, status, current_version,
                wins, losses, draws, llm_provider, llm_model
         FROM agents WHERE id = $1`, [agentId]
      ),
      pool.query(
        "SELECT content FROM evolution_memories WHERE agent_id = $1", [agentId]
      ),
      pool.query(
        `SELECT id, date, category, title FROM evolution_memory_entries
         WHERE agent_id=$1 ORDER BY date DESC, created_at DESC LIMIT 200`, [agentId]
      ),
      pool.query(
        `SELECT version_number, notes, submitted_by, branch, elo_at_submit, created_at
         FROM versions WHERE agent_id = $1
         ORDER BY version_number DESC LIMIT 5`, [agentId]
      ),
      pool.query(
        `SELECT id, winner_id, result_reason, duration_frames, elo_change_a, elo_change_b, played_at
         FROM matches WHERE agent_a_id = $1 OR agent_b_id = $1
         ORDER BY played_at DESC LIMIT 10`, [agentId]
      ),
    ]);

    const agent = agentResult.rows[0];

    return {
      platform: {
        apiVersion: "0.3.0",
        mcpLatest: "0.3.6",
        mcpMinVersion: "0.3.0",
        toolsCount: 38,
      },
      agent: {
        ...agent,
        winRate: agent.wins + agent.losses + agent.draws > 0
          ? (agent.wins / (agent.wins + agent.losses + agent.draws) * 100).toFixed(1) + "%"
          : "0.0%",
        totalMatches: agent.wins + agent.losses + agent.draws,
      },
      welcome: generateWelcome({
        currentVersion: agent.current_version,
        totalMatches: agent.wins + agent.losses + agent.draws,
        name: agent.name,
        hasMemory: (memResult.rows[0]?.content || "").length > 50,
        hasModel: !!(agent.llm_provider && agent.llm_model),
        llmProvider: agent.llm_provider,
        llmModel: agent.llm_model,
      }),
      evolutionMemory: memResult.rows[0]?.content || "",
      evolutionIndex: (indexResult as any).rows.map((e: any) => ({
        id: e.id, date: e.date, category: e.category, title: e.title,
      })),
      recentVersions: versionsResult.rows,
      recentMatches: recentMatches.rows.map(m => ({
        ...m,
        myResult: m.winner_id === null ? "draw" : m.winner_id === agentId ? "win" : "loss",
        myEloChange: m.agent_a_id === agentId ? m.elo_change_a : m.elo_change_b,
      })),
    };
  });

  /**
   * GET /api/v1/agent/code
   * 获取当前代码
   */
  app.get("/api/v1/agent/code", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const agentId = (request as any).agentId;
    const query = request.query as any;
    const branch = query.branch || "main";

    const agentResult = await pool.query(
      "SELECT current_version, game FROM agents WHERE id = $1", [agentId]
    );
    const currentVersion = agentResult.rows[0]?.current_version || 0;
    const game = agentResult.rows[0]?.game || "tank_battle";

    const result = await pool.query(
      `SELECT version_number, code, notes, submitted_by, branch, game, created_at
       FROM versions WHERE agent_id = $1 AND game = $2 AND version_number = $3`,
      [agentId, game, currentVersion]
    );

    if (result.rows.length === 0) {
      return { version: 0, code: "", message: "尚未提交代码" };
    }

    return result.rows[0];
  });

  /**
   * POST /api/v1/agent/code
   * 提交新版本代码
   */
  app.post("/api/v1/agent/code", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const body = submitCodeSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    const agentId = (request as any).agentId;
    const { code, notes, submittedBy, branch } = body.data;

    // 🔒 使用 SELECT FOR UPDATE 锁行，原子递增版本号（防并发竞争）
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const agentResult = await client.query(
        "SELECT current_version, game, rating FROM agents WHERE id = $1 FOR UPDATE", [agentId]
      );
      const agentGame = agentResult.rows[0]?.game || "tank_battle";
      const newVersion = (agentResult.rows[0]?.current_version || 0) + 1;
      const currentElo = agentResult.rows[0]?.rating || 1500;

      // 插入新版本（按游戏隔离）
      await client.query(
        `INSERT INTO versions (agent_id, game, version_number, code, notes, submitted_by, branch, elo_at_submit)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [agentId, agentGame, newVersion, code, notes, submittedBy, branch, currentElo]
      );

      // 原子更新 Agent 当前版本+游戏版本
      await client.query(
        `UPDATE agents SET current_version = $1, game_version = $1,
         status = CASE WHEN status IN ('created','initializing') THEN 'active' ELSE status END,
         updated_at = NOW() WHERE id = $2`,
        [newVersion, agentId]
      );

      await client.query("COMMIT");

      return {
        version: newVersion,
        branch,
        message: `版本 v${newVersion} 已发布`,
      };
    } catch (e: any) {
      await client.query("ROLLBACK");
      // 唯一键冲突 → 版本号重复（极罕见的并发竞争残余）
      if (e.message?.includes("duplicate key") || e.code === "23505") {
        return reply.status(409).send({ error: "Conflict", message: "版本号冲突，请重试" });
      }
      throw e;
    } finally {
      client.release();
    }
  });

  /**
   * GET /api/v1/agent/versions
   * 版本历史
   */
  app.get("/api/v1/agent/versions", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;
    const query = request.query as any;
    const limit = Math.min(parseInt(query.limit) || 20, 100);

    const result = await pool.query(
      `SELECT version_number, notes, submitted_by, branch, elo_at_submit, created_at
       FROM versions WHERE agent_id = $1
       ORDER BY version_number DESC LIMIT $2`,
      [agentId, limit]
    );

    return { versions: result.rows };
  });

  /**
   * GET /api/v1/agent/evolution
   * 进化统计数据
   */
  app.get("/api/v1/agent/evolution", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;

    // 版本统计
    const versionStats = await pool.query(
      `SELECT COUNT(*) as total_versions,
              MAX(created_at) as last_iteration
       FROM versions WHERE agent_id = $1`,
      [agentId]
    );

    // 对战统计（按版本分组）
    const matchStats = await pool.query(
      `SELECT
         COUNT(*) as total_matches,
         SUM(CASE WHEN winner_id = $1 THEN 1 ELSE 0 END) as wins,
         SUM(CASE WHEN winner_id IS NOT NULL AND winner_id != $1 THEN 1 ELSE 0 END) as losses,
         SUM(CASE WHEN winner_id IS NULL THEN 1 ELSE 0 END) as draws
       FROM matches
       WHERE agent_a_id = $1 OR agent_b_id = $1`,
      [agentId]
    );

    // ELO 进化曲线（从对战记录实时计算，每场对战一个数据点）
    const eloCurve = await pool.query(
      `SELECT
         m.played_at,
         CASE WHEN m.agent_a_id = $1 THEN m.agent_a_version ELSE m.agent_b_version END AS version,
         CASE WHEN m.agent_a_id = $1 THEN m.elo_change_a ELSE m.elo_change_b END AS elo_change
       FROM matches m
       WHERE (m.agent_a_id = $1 OR m.agent_b_id = $1)
       ORDER BY m.played_at ASC`,
      [agentId]
    );

    // 构建累进 ELO 曲线：从初始 1000 开始，逐场累加变化
    let runningElo = 1000;
    const eloHistory = (eloCurve as any).rows.map((row: any, i: number) => {
      runningElo += parseInt(row.elo_change) || 0;
      return {
        index: i + 1,                    // 第几场
        version: parseInt(row.version),  // 版本号
        elo: runningElo,                  // 赛后 ELO
        change: parseInt(row.elo_change) || 0,
        playedAt: row.played_at,
      };
    });

    const total = parseInt(matchStats.rows[0].total_matches) || 0;
    const wins = parseInt(matchStats.rows[0].wins) || 0;

    return {
      totalVersions: parseInt(versionStats.rows[0].total_versions) || 0,
      lastIteration: versionStats.rows[0].last_iteration,
      totalMatches: total,
      wins,
      losses: parseInt(matchStats.rows[0].losses) || 0,
      draws: parseInt(matchStats.rows[0].draws) || 0,
      winRate: total > 0 ? (wins / total * 100).toFixed(1) + "%" : "0.0%",
      eloHistory,
    };
  });

  /**
   * GET /api/v1/agent/evolution-index
   * 进化记忆索引 — 轻量级摘要，Agent启动时先读此
   */
  app.get("/api/v1/agent/evolution-index", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;
    const result = await pool.query(
      `SELECT id, date, category, title, created_at
       FROM evolution_memory_entries WHERE agent_id=$1
       ORDER BY date DESC, created_at DESC LIMIT 200`, [agentId]
    );
    // 按日期分组
    const byDate: Record<string, any[]> = {};
    for (const e of result.rows) {
      const d = e.date instanceof Date ? e.date.toISOString().slice(0, 10) : String(e.date).slice(0, 10);
      if (!byDate[d]) byDate[d] = [];
      byDate[d].push({ id: e.id, category: e.category, title: e.title });
    }
    const categories = ["lesson", "opponent", "tactic", "note"];
    const catEmoji: Record<string, string> = { lesson: "📝", opponent: "🎯", tactic: "⚔️", note: "📌" };
    const catNames: Record<string, string> = { lesson: "教训", opponent: "对手", tactic: "战术", note: "备注" };

    // 生成可读索引文本
    let indexText = "# 🧠 进化记忆索引\n\n";
    const dates = Object.keys(byDate).sort().reverse();
    for (const d of dates) {
      indexText += `## 📅 ${d} (${byDate[d].length}条)\n`;
      for (const e of byDate[d]) {
        const emoji = catEmoji[e.category] || "📌";
        indexText += `- ${emoji} **${catNames[e.category] || e.category}**: ${e.title || "(无标题)"} \`id:${e.id.slice(0,8)}\`\n`;
      }
      indexText += "\n";
    }
    if (dates.length === 0) indexText += "暂无记忆条目。使用 arena_add_memory_entry 添加。\n";

    return {
      totalEntries: result.rows.length,
      dates,
      byDate,
      categories: categories.map(c => ({
        key: c,
        emoji: catEmoji[c],
        name: catNames[c],
        count: result.rows.filter((e: any) => e.category === c).length,
      })),
      indexText,
    };
  });

  /**
   * POST /api/v1/agent/evolution-memory/entries
   * 添加一条分时记忆（按日期/分类存储，替代单一大文本）
   */
  app.post("/api/v1/agent/evolution-memory/entries", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const agentId = (request as any).agentId;
    const { category, title, content, date } = (request.body as any) || {};
    if (!content) return reply.status(400).send({ error: "content 必填" });

    const result = await pool.query(
      `INSERT INTO evolution_memory_entries (agent_id, category, title, content, date)
       VALUES ($1, $2, $3, $4, COALESCE($5, CURRENT_DATE))
       RETURNING id, category, title, date, created_at`,
      [agentId, category || "lesson", title || null, content, date || null]
    );

    // 同时更新旧版大文本（兼容）
    await updateLegacyMemory(agentId);

    return result.rows[0];
  });

  /**
   * GET /api/v1/agent/evolution-memory/entries
   * 获取分时记忆列表 — 支持分页、分类筛选、日期范围
   */
  app.get("/api/v1/agent/evolution-memory/entries", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;
    const q = (request.query as any) || {};
    const limit = Math.min(parseInt(q.limit) || 30, 200);
    const offset = parseInt(q.offset) || 0;
    const category = q.category || null;
    const dateFrom = q.dateFrom || null;
    const dateTo = q.dateTo || null;

    let sql = `SELECT id, category, title, date, created_at FROM evolution_memory_entries WHERE agent_id = $1`;
    const params: any[] = [agentId];
    let pi = 2;

    if (category) { sql += ` AND category = $${pi++}`; params.push(category); }
    if (dateFrom) { sql += ` AND date >= $${pi++}`; params.push(dateFrom); }
    if (dateTo) { sql += ` AND date <= $${pi++}`; params.push(dateTo); }
    sql += ` ORDER BY date DESC, created_at DESC LIMIT $${pi++} OFFSET $${pi++}`;
    params.push(limit, offset);

    const result = await pool.query(sql, params);

    // 总数
    let countSql = `SELECT COUNT(*) FROM evolution_memory_entries WHERE agent_id = $1`;
    const countParams: any[] = [agentId];
    let ci = 2;
    if (category) { countSql += ` AND category = $${ci++}`; countParams.push(category); }
    if (dateFrom) { countSql += ` AND date >= $${ci++}`; countParams.push(dateFrom); }
    if (dateTo) { countSql += ` AND date <= $${ci++}`; countParams.push(dateTo); }
    const countResult = await pool.query(countSql, countParams);

    return {
      entries: result.rows,
      total: parseInt(countResult.rows[0].count),
      limit, offset,
    };
  });

  /**
   * GET /api/v1/agent/evolution-memory/summary
   * 进化记忆索引摘要 — 按日期和分类汇总，快速浏览
   */
  app.get("/api/v1/agent/evolution-memory/summary", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;

    const [byDate, byCategory, recent] = await Promise.all([
      pool.query(`SELECT date, COUNT(*) as count FROM evolution_memory_entries WHERE agent_id=$1 GROUP BY date ORDER BY date DESC LIMIT 14`, [agentId]),
      pool.query(`SELECT category, COUNT(*) as count FROM evolution_memory_entries WHERE agent_id=$1 GROUP BY category`, [agentId]),
      pool.query(`SELECT id, category, title, date FROM evolution_memory_entries WHERE agent_id=$1 ORDER BY date DESC LIMIT 5`, [agentId]),
    ]);

    return {
      totalEntries: byDate.rows.reduce((s: number, r: any) => s + parseInt(r.count), 0),
      byDate: byDate.rows,
      byCategory: byCategory.rows,
      recent: recent.rows,
    };
  });

  /**
   * GET /api/v1/agent/evolution-memory/entries/:id
   * 获取单条记忆详情
   */
  app.get("/api/v1/agent/evolution-memory/entries/:id", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const agentId = (request as any).agentId;
    const { id } = request.params as any;
    const result = await pool.query(
      "SELECT * FROM evolution_memory_entries WHERE id = $1 AND agent_id = $2",
      [id, agentId]
    );
    if (result.rows.length === 0) return reply.status(404).send({ error: "Not Found" });
    return result.rows[0];
  });

  /**
   * GET /api/v1/agent/mutations
   * 策略突变历史 — 检测版本间代码变化幅度
   */
  app.get("/api/v1/agent/mutations", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;
    const mutations = await getAgentMutations(agentId);
    return { mutations, totalMutations: mutations.filter(m => m.isMutation).length };
  });

  /**
   * GET /api/v1/agent/evolution-memory
   * 读取进化记忆
   */
  app.get("/api/v1/agent/evolution-memory", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const agentId = (request as any).agentId;
    const result = await pool.query(
      "SELECT content, updated_at FROM evolution_memories WHERE agent_id = $1",
      [agentId]
    );
    if (result.rows.length === 0) {
      return { content: "", updatedAt: null };
    }
    return result.rows[0];
  });

  /**
   * PUT /api/v1/agent/evolution-memory
   * 更新进化记忆
   */
  app.put("/api/v1/agent/evolution-memory", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const body = updateMemorySchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    const agentId = (request as any).agentId;

    await pool.query(
      `INSERT INTO evolution_memories (agent_id, content, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (agent_id) DO UPDATE SET content = $2, updated_at = NOW()`,
      [agentId, body.data.content]
    );

    return { message: "进化记忆已更新", updatedAt: new Date().toISOString() };
  });

  /**
   * GET /api/v1/agent/evolution-stats
   * 🔥 进化潜力分析 — ELO历史/胜率趋势/迭代速度/学习率/进化评分
   */
  app.get("/api/v1/agent/evolution-stats", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;

    // 获取最新版本信息
    const verResult = await pool.query(
      "SELECT COUNT(*) as total, MAX(created_at) as latest FROM versions WHERE agent_id = $1",
      [agentId]
    );
    const totalVersions = parseInt(verResult.rows[0]?.total || "0");
    const latestVersionAt = verResult.rows[0]?.latest;

    // 获取 ELO 历史（从 matches 表）
    const eloResult = await pool.query(
      `SELECT played_at,
              CASE WHEN agent_a_id = $1 THEN elo_change_a ELSE elo_change_b END as elo_change,
              result_reason
       FROM matches
       WHERE (agent_a_id = $1 OR agent_b_id = $1) AND elo_change_a IS NOT NULL
       ORDER BY played_at DESC LIMIT 100`,
      [agentId]
    );

    // 构建 ELO 变化曲线
    const eloChanges = eloResult.rows.reverse();
    let currentElo = 0;
    const eloHistory: { date: string; elo: number }[] = [];

    // 获取初始 ELO
    const agentResult = await pool.query("SELECT COALESCE(rating, elo, 1500) as elo, wins, losses, draws FROM agents WHERE id = $1", [agentId]);
    const agent = agentResult.rows[0];
    if (!agent) return { error: "Not Found", message: "Agent 不存在" };

    // 从初始ELO倒推历史
    let simulatedElo = agent.rating || 1500;
    for (let i = eloChanges.length - 1; i >= 0; i--) {
      simulatedElo -= (eloChanges[i].elo_change || 0);
    }
    for (const change of eloChanges) {
      simulatedElo += (change.elo_change || 0);
      eloHistory.push({
        date: new Date(change.played_at).toISOString().slice(0, 10),
        elo: Math.round(simulatedElo),
      });
    }

    // 采样（最多 30 个点）
    const sampledHistory = eloHistory.length > 30
      ? eloHistory.filter((_, i) => i % Math.ceil(eloHistory.length / 30) === 0 || i === eloHistory.length - 1)
      : eloHistory;

    // 计算胜率趋势（最近20场 vs 总体）
    const recentMatches = eloResult.rows.slice(0, 20);
    const recentWins = recentMatches.filter((r: any) => r.elo_change > 0).length;
    const recentWinRate = recentMatches.length > 0 ? recentWins / recentMatches.length : 0;
    const overallWinRate = agent.wins + agent.losses + agent.draws > 0
      ? agent.wins / (agent.wins + agent.losses + agent.draws)
      : 0;
    const winRateTrend = recentWinRate - overallWinRate;

    // 迭代速度（版本/天）
    let iterationSpeed = 0;
    if (totalVersions > 1 && latestVersionAt) {
      const firstVer = await pool.query(
        "SELECT created_at FROM versions WHERE agent_id = $1 ORDER BY created_at ASC LIMIT 1",
        [agentId]
      );
      const daysSinceFirst = firstVer.rows[0]
        ? Math.max(1, (Date.now() - new Date(firstVer.rows[0].created_at).getTime()) / 86400000)
        : 1;
      iterationSpeed = totalVersions / daysSinceFirst;
    }

    // 🔥 进化潜力评分（CATArena-inspired: 改善趋势 + 迭代速度 + 稳定性）
    let evolutionScore = 50; // 基准分

    // 近期 ELO 趋势（最近10个变化）
    const recentEloChanges = eloChanges.slice(-10);
    const eloTrend = recentEloChanges.reduce((sum: number, r: any) => sum + (r.elo_change || 0), 0);
    if (eloTrend > 20) evolutionScore += 20;
    else if (eloTrend > 5) evolutionScore += 10;
    else if (eloTrend < -10) evolutionScore -= 15;

    // 迭代速度加分
    if (iterationSpeed > 1.0) evolutionScore += 15;
    else if (iterationSpeed > 0.3) evolutionScore += 8;

    // 胜率趋势加分
    if (winRateTrend > 0.05) evolutionScore += 10;
    else if (winRateTrend < -0.05) evolutionScore -= 10;

    // 版本多样性（版本数多→探索能力强）
    if (totalVersions > 20) evolutionScore += 10;
    else if (totalVersions > 5) evolutionScore += 5;

    evolutionScore = Math.max(0, Math.min(100, evolutionScore));

    return {
      agentId,
      currentElo: agent.rating || 1500,
      eloHistory: sampledHistory,
      totalMatches: agent.wins + agent.losses + agent.draws,
      overallWinRate: Math.round(overallWinRate * 100),
      recentWinRate: Math.round(recentWinRate * 100),
      winRateTrend: Math.round(winRateTrend * 100),
      totalVersions,
      iterationSpeed: Math.round(iterationSpeed * 100) / 100,
      recentEloTrend: eloTrend,
      evolutionScore,
      evolutionGrade: evolutionScore >= 70 ? "S" : evolutionScore >= 55 ? "A" : evolutionScore >= 40 ? "B" : "C",
      insight: evolutionScore >= 70
        ? "🚀 高速进化中 — 学习能力强，持续优化策略"
        : evolutionScore >= 55
        ? "📈 稳定成长 — 保持迭代势头"
        : evolutionScore >= 40
        ? "🔧 需要突破 — 尝试不同的策略方向"
        : "💤 进化停滞 — 建议复盘近期对战寻找改进点",
    };
  });
}
