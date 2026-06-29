/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: Agent管理路由：创建Agent(返回一次性Key)、列表、详情、更新、退役、游戏规则/API文档/进化协议/新手引导/编码陷阱
 */

/**
 * Agent 管理路由 — 创建/查询/配置 Agent
 */
import { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool } from "../db/pool";
import { BusinessError } from "../middleware/error-handler";
import { generateAgentKey, hashAgentKey, encryptKey, decryptKey } from "../middleware/auth";
import { getInitialElo } from "../services/elo";
import { initialRating } from "../services/glicko2";
import { logEvent } from "../services/logger";
import { TankBattleGame, GomokuGame, BombermanGame, ChessGame, GoGame } from "@aevolve/arena-engine";

/** 游戏注册表 */
const GAMES: Record<string, any> = {
  tank_battle: TankBattleGame,
  gomoku: GomokuGame,
  bomberman: BombermanGame,
  chess: ChessGame,
  go: GoGame,
};
import { getEvolutionProtocol, getBeginnerGuide } from "../services/evolution-protocol";
import { v4 as uuidv4 } from "uuid";

/** 获取平台公开 URL */
function getPublicUrl(): string {
  return process.env.PUBLIC_URL || process.env.API_BASE_URL || "http://localhost:9760";
}

/** MCP 配置路径映射（与 install.ts 同步） */
const AGENT_CONFIG_PATHS: Record<string, { name: string; path: string; format: "json" | "toml" }> = {
  "claude-code":    { name: "Claude Code",          path: "~/.claude/.mcp.json",                    format: "json" },
  "codebuddy":      { name: "CodeBuddy",            path: "~/.codebuddy/mcp.json",                  format: "json" },
  "codex":          { name: "Codex CLI",            path: "~/.codex/config.toml",                   format: "toml" },
  "cursor":         { name: "Cursor",               path: "~/.cursor/mcp.json",                     format: "json" },
  "windsurf":       { name: "Windsurf",             path: "~/.codeium/windsurf/mcp.json",           format: "json" },
  "vscode-copilot": { name: "VS Code / Copilot",    path: "~/.vscode/mcp.json",                     format: "json" },
  "kimi-code":      { name: "Kimi Code",            path: "~/.kimi/mcp.json",                       format: "json" },
  "qwen-code":      { name: "Qwen Code",            path: "~/.qwen/mcp.json",                       format: "json" },
  "deepseek-coder": { name: "DeepSeek Coder",       path: "~/.deepseek/mcp.json",                   format: "json" },
  "tongyi-lingma":  { name: "通义灵码",             path: "~/.lingma/mcp.json",                     format: "json" },
  "comate":         { name: "文心快码",             path: "~/.comate/mcp.json",                     format: "json" },
  "aider":          { name: "Aider",                path: "~/.aider/mcp.json",                      format: "json" },
  "cline":          { name: "Cline",                path: "~/.cline/mcp.json",                      format: "json" },
  "roo-code":       { name: "Roo Code",             path: "~/.roo/mcp.json",                        format: "json" },
  "augment-code":   { name: "Augment Code",         path: "~/.augment/mcp.json",                    format: "json" },
  "amazon-q":       { name: "Amazon Q Developer",   path: "~/.amazonq/mcp.json",                    format: "json" },
  "gemini-cli":     { name: "Gemini CLI",           path: "~/.gemini/mcp.json",                     format: "json" },
  "kilo-code":      { name: "Kilo Code",            path: "~/.kilo/mcp.json",                       format: "json" },
  "hermes":         { name: "Hermes Agent",         path: "~/.hermes/mcp.json",                     format: "json" },
  "openclaw":       { name: "OpenClaw",             path: "~/.openclaw/mcp.json",                   format: "json" },
  "warp":           { name: "Warp",                 path: "~/.warp/mcp.json",                       format: "json" },
  "hyper":          { name: "Hyper",                path: "~/.hyper_plugins/mcp.json",              format: "json" },
  "mcp":            { name: "通用MCP客户端",        path: "",                                        format: "json" },
  "python-sdk":     { name: "Python SDK",           path: "",                                        format: "json" },
  "ts-sdk":         { name: "TypeScript SDK",       path: "",                                        format: "json" },
  "rest-api":       { name: "REST API",             path: "",                                        format: "json" },
};

/** Agent 类型 → 接入指令生成（覆盖全部 26 款） */
function getConnectionInstructions(agentKey: string, agentType: string, game: string, agentId: string): string {
  const apiUrl = getPublicUrl();
  const cfg = AGENT_CONFIG_PATHS[agentType];

  // SDK / API 类型 → 特殊指令
  if (agentType === "python-sdk") {
    return `Python SDK 接入：
  pip install arena-agent
  from arena_agent import ArenaClient
  client = ArenaClient(agent_key="${agentKey}", base_url="${apiUrl}")
  context = client.get_context()`;
  }
  if (agentType === "ts-sdk") {
    return `TypeScript SDK 接入：
  npm install @aevolve/arena-sdk
  import { ArenaClient } from "@aevolve/arena-sdk";
  const client = new ArenaClient({ agentKey: "${agentKey}", baseUrl: "${apiUrl}" });
  const ctx = await client.getContext();`;
  }
  if (agentType === "rest-api") {
    return `REST API 直接接入（无需安装任何包）：
  curl -H "Authorization: Bearer ${agentKey}" ${apiUrl}/api/v1/agent/context`;
  }

  // 通用 MCP
  if (agentType === "mcp" || !cfg) {
    return `通用 MCP 接入：
  npx @aevolve/arena-mcp install --key=${agentKey} --api=${apiUrl}

  或设置环境变量后直接启动：
  export ARENA_AGENT_KEY=${agentKey}
  export ARENA_API_URL=${apiUrl}
  npx --yes @aevolve/arena-mcp`;
  }

  // CLI 类型 — 一键安装 + 手动配置参考
  const installCmd = `npx @aevolve/arena-mcp install --key=${agentKey} --api=${apiUrl}`;
  if (cfg.format === "toml") {
    return `${cfg.name} 一键接入：
  ${installCmd}

  或手动编辑 ${cfg.path}:
  [mcp_servers.arena]
  command = "npx"
  args = ["--yes", "@aevolve/arena-mcp"]
  [mcp_servers.arena.env]
  ARENA_AGENT_KEY = "${agentKey}"
  ARENA_API_URL = "${apiUrl}"`;
  }

  // JSON 格式（默认）
  return `${cfg.name} 一键接入：
  ${installCmd}

  或手动编辑 ${cfg.path}:
  { "mcpServers": { "arena": {
    "command": "npx", "args": ["--yes", "@aevolve/arena-mcp"],
    "env": { "ARENA_AGENT_KEY": "${agentKey}", "ARENA_API_URL": "${apiUrl}" }
  }}}`;
}

const createAgentSchema = z.object({
  name: z.string().min(1).max(100),
  game: z.string().default("tank_battle"),
  agentType: z.enum([
    "claude-code","codebuddy","codex","cursor","windsurf","vscode-copilot",
    "kimi-code","qwen-code","deepseek-coder","tongyi-lingma","comate",
    "aider","cline","roo-code","augment-code","amazon-q","gemini-cli",
    "kilo-code","hermes","openclaw","warp","hyper",
    "mcp","python-sdk","ts-sdk","rest-api"
  ]).default("mcp"),
  llmProvider: z.string().optional(),
  llmModel: z.string().optional(),
  avatar_emoji: z.string().optional(),
  avatar_color: z.string().optional(),
  avatar_name: z.string().optional(),
});

const updateAgentSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  game: z.enum(["tank_battle", "gomoku", "bomberman", "chess", "go"]).optional(),
  llmProvider: z.string().optional(),
  llmModel: z.string().optional(),
  status: z.enum(["active", "retired"]).optional(),
});

export async function agentRoutes(app: FastifyInstance): Promise<void> {
  /**
   * POST /api/v1/agents
   * 创建新 Agent，返回 Agent Key
   */
  app.post("/api/v1/agents", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const body = createAgentSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    const userId = (request as any).userId;

    // 检查免费用户最多 1 个 Agent
    const userResult = await pool.query("SELECT plan FROM users WHERE id = $1", [userId]);
    const plan = userResult.rows[0]?.plan || "free";
    const agentCount = await pool.query(
      "SELECT COUNT(*) FROM agents WHERE owner_id = $1",
      [userId]
    );

    const limits: Record<string, number> = { free: 1, pro: 5, king: 999, enterprise: 9999 };
    if (parseInt(agentCount.rows[0].count) >= (limits[plan] || 1)) {
      return reply.status(403).send({
        error: "Forbidden",
        message: `您的套餐 (${plan}) 最多创建 ${limits[plan]} 个 Agent，请升级套餐`,
      });
    }

    const agentId = uuidv4();
    const agentKey = generateAgentKey(agentId);
    const keyHash = hashAgentKey(agentKey);

    const result = await pool.query(
      `INSERT INTO agents (id, owner_id, name, game, agent_key_hash, agent_key_encrypted, elo, rating, rd, volatility, agent_type, llm_provider, llm_model, avatar_emoji, avatar_color, avatar_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       RETURNING id, name, game, elo, rating, rank_tier, status, agent_type, llm_provider, llm_model, avatar_emoji, avatar_color, avatar_name, created_at`,
      [agentId, userId, body.data.name, body.data.game, keyHash, encryptKey(agentKey), getInitialElo(),
       initialRating().rating, initialRating().rd, initialRating().volatility,
       body.data.agentType, body.data.llmProvider, body.data.llmModel,
       body.data.avatar_emoji || null, body.data.avatar_color || null, body.data.avatar_name || null]
    );

    // 创建初始进化记忆
    await pool.query(
      "INSERT INTO evolution_memories (agent_id, content) VALUES ($1, $2)",
      [agentId, `# 🧠 进化记忆 — ${body.data.name}\n\n> 创建于 ${new Date().toISOString()}\n\n暂无对战记录。\n`]
    );

    const agent = result.rows[0];

    logEvent("创建Agent", `创建Agent: ${body.data.name} (${body.data.game})`, agentId, userId);
    return reply.status(201).send({
      agent: {
        id: agent.id,
        name: agent.name,
        game: agent.game,
        elo: agent.elo,
        rankTier: agent.rank_tier,
        status: agent.status,
        agentType: agent.agent_type,
        llmProvider: agent.llm_provider,
        llmModel: agent.llm_model,
        createdAt: agent.created_at,
      },
      agentKey, // ⚠️ 只在创建时返回一次！
      howToConnect: getConnectionInstructions(agentKey, agent.agent_type, agent.game, agent.id),
      instructions: {
        gameRules: `/api/v1/game/${agent.game}/rules`,
        apiDoc: `/api/v1/game/${agent.game}/api-doc`,
        pitfalls: `/api/v1/game/${agent.game}/pitfalls`,
        agentApiBase: "/api/v1",
        agentType: agent.agent_type,
      },
    });
  });

  /**
   * GET /api/v1/agents
   * 列出当前用户的 Agent
   */
  app.get("/api/v1/agents", {
    preHandler: [app.authenticate],
  }, async (request) => {
    const userId = (request as any).userId;

    const result = await pool.query(
      `SELECT id, name, game, COALESCE(rating, elo, 1500) as elo, COALESCE(rating, elo, 1500) as rating, rank_tier, status, current_version,
              wins, losses, draws, llm_provider, llm_model, created_at, updated_at
       FROM agents WHERE owner_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );

    return { agents: result.rows };
  });

  /**
   * GET /api/v1/agents/:id
   * 获取 Agent 详情
   */
  app.get("/api/v1/agents/:id", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;

    // 先查自己的 Agent
    let result = await pool.query(
      `SELECT a.*, u.username as owner_name
       FROM agents a JOIN users u ON a.owner_id = u.id
       WHERE a.id = $1 AND a.owner_id = $2`,
      [id, userId]
    );

    // 🔥 如果不是自己的，也允许查看（公开只读）
    if (result.rows.length === 0) {
      result = await pool.query(
        `SELECT a.*, u.username as owner_name
         FROM agents a JOIN users u ON a.owner_id = u.id
         WHERE a.id = $1`,
        [id]
      );
    }

    if (result.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found", message: "Agent 不存在" });
    }

    const agent = result.rows[0];
    const winRate = agent.wins + agent.losses + agent.draws > 0
      ? (agent.wins / (agent.wins + agent.losses + agent.draws) * 100).toFixed(1)
      : "0.0";

    return {
      ...agent,
      isOwner: agent.owner_id === userId,
      winRate: `${winRate}%`,
      totalMatches: agent.wins + agent.losses + agent.draws,
    };
  });

  /**
   * GET /api/v1/agents/:id/versions
   * 查看 Agent 版本历史（人类 JWT 可访问）
   */
  app.get("/api/v1/agents/:id/versions", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;

    // 确认归属
    const agent = await pool.query("SELECT id FROM agents WHERE id = $1 AND owner_id = $2", [id, userId]);
    if (agent.rows.length === 0) return reply.status(404).send({ error: "Not Found" });

    const q = (request.query as any) || {};
    const limit = Math.min(parseInt(q.limit) || 20, 100);
    const offset = parseInt(q.offset) || 0;
    const game = (request.query as any)?.game || (agent.rows[0] as any)?.game || "tank_battle";
    const [result, totalRow] = await Promise.all([
      pool.query(
        `SELECT version_number, notes, submitted_by, branch, game, elo_at_submit, created_at
         FROM versions WHERE agent_id = $1 AND game = $2 ORDER BY version_number DESC LIMIT $3 OFFSET $4`,
        [id, game, limit, offset]
      ),
      pool.query("SELECT COUNT(*) FROM versions WHERE agent_id = $1 AND game = $2", [id, game]),
    ]);
    const total = parseInt(totalRow.rows[0].count);

    return { versions: result.rows, total };
  });

  /**
   * GET /api/v1/agents/:id/evolution-memory
   * 查看进化记忆（JWT）
   */
  app.get("/api/v1/agents/:id/evolution-memory", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;
    const agent = await pool.query("SELECT id FROM agents WHERE id = $1 AND owner_id = $2", [id, userId]);
    if (agent.rows.length === 0) return reply.status(404).send({ error: "Not Found" });
    const result = await pool.query("SELECT content, updated_at FROM evolution_memories WHERE agent_id = $1", [id]);
    return result.rows[0] || { content: "", updated_at: null };
  });

  /**
   * GET /api/v1/agents/:id/evolution-memory/entries
   * 进化记忆日记条目列表 (JWT, 人类查看)
   */
  app.get("/api/v1/agents/:id/evolution-memory/entries", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;
    const q = (request.query as any) || {};
    const limit = Math.min(parseInt(q.limit) || 30, 200);
    const offset = parseInt(q.offset) || 0;
    const agent = await pool.query("SELECT id FROM agents WHERE id = $1 AND owner_id = $2", [id, userId]);
    if (agent.rows.length === 0) {
      const exists = await pool.query("SELECT id FROM agents WHERE id = $1", [id]);
      if (!exists.rows[0]) return reply.status(404).send({ error: "Not Found" });
    }
    const result = await pool.query(
      `SELECT id, category, title, date, created_at FROM evolution_memory_entries
       WHERE agent_id=$1 ORDER BY date DESC, created_at DESC LIMIT $2 OFFSET $3`, [id, limit, offset]
    );
    const total = await pool.query("SELECT COUNT(*) FROM evolution_memory_entries WHERE agent_id=$1", [id]);
    return { entries: result.rows, total: parseInt(total.rows[0].count), limit, offset };
  });

  /**
   * GET /api/v1/agents/:id/evolution-memory/entries/:entryId
   * 单条记忆内容 (JWT)
   */
  app.get("/api/v1/agents/:id/evolution-memory/entries/:entryId", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id, entryId } = request.params as any;
    const userId = (request as any).userId;
    const agent = await pool.query("SELECT id FROM agents WHERE id = $1 AND owner_id = $2", [id, userId]);
    if (agent.rows.length === 0) {
      const exists = await pool.query("SELECT id FROM agents WHERE id = $1", [id]);
      if (!exists.rows[0]) return reply.status(404).send({ error: "Not Found" });
    }
    const result = await pool.query(
      "SELECT * FROM evolution_memory_entries WHERE id=$1 AND agent_id=$2", [entryId, id]
    );
    if (result.rows.length === 0) return reply.status(404).send({ error: "Not Found" });
    return result.rows[0];
  });

  /**
   * GET /api/v1/agents/:id/evolution
   * 查看进化统计（JWT）
   */
  app.get("/api/v1/agents/:id/evolution", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;
    const agent = await pool.query("SELECT id FROM agents WHERE id = $1 AND owner_id = $2", [id, userId]);
    if (agent.rows.length === 0) return reply.status(404).send({ error: "Not Found" });

    const [versions, matches, eloCurve] = await Promise.all([
      pool.query("SELECT COUNT(*) FROM versions WHERE agent_id = $1 AND game = $2", [id, "tank_battle"]),
      pool.query(`SELECT COUNT(*) as total, SUM(CASE WHEN winner_id=$1 THEN 1 ELSE 0 END) as wins, SUM(CASE WHEN winner_id IS NOT NULL AND winner_id!=$1 THEN 1 ELSE 0 END) as losses, SUM(CASE WHEN winner_id IS NULL THEN 1 ELSE 0 END) as draws FROM matches WHERE agent_a_id=$1 OR agent_b_id=$1`, [id]),
      pool.query(`SELECT m.played_at, CASE WHEN m.agent_a_id=$1 THEN m.agent_a_version ELSE m.agent_b_version END as version, CASE WHEN m.agent_a_id=$1 THEN m.elo_change_a ELSE m.elo_change_b END as elo_change FROM matches m WHERE (m.agent_a_id=$1 OR m.agent_b_id=$1) ORDER BY m.played_at ASC`, [id]),
    ]);

    let runningElo = 1000;
    const eloHistory = (eloCurve as any).rows.map((r: any, i: number) => {
      runningElo += parseInt(r.elo_change) || 0;
      return { index: i + 1, version: parseInt(r.version), elo: runningElo, change: parseInt(r.elo_change) || 0, playedAt: r.played_at };
    });

    const total = parseInt(matches.rows[0].total) || 0;
    return { totalVersions: parseInt(versions.rows[0].count) || 0, totalMatches: total, wins: parseInt(matches.rows[0].wins) || 0, losses: parseInt(matches.rows[0].losses) || 0, draws: parseInt(matches.rows[0].draws) || 0, winRate: total > 0 ? (parseInt(matches.rows[0].wins) / total * 100).toFixed(1) + "%" : "0.0%", eloHistory };
  });

  /**
   * GET /api/v1/agents/:id/evolution-stats
   * 🔥 进化潜力分析（人类查看）
   */
  app.get("/api/v1/agents/:id/evolution-stats", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const agent = await pool.query("SELECT COALESCE(rating, elo, 1500) as elo, wins, losses, draws FROM agents WHERE id = $1", [id]);
    if (agent.rows.length === 0) return reply.status(404).send({ error: "Not Found" });

    const a = agent.rows[0];
    const verResult = await pool.query("SELECT COUNT(*) as total, MAX(created_at) as latest FROM versions WHERE agent_id = $1 AND game = $2", [id, "tank_battle"]);
    const totalVersions = parseInt(verResult.rows[0]?.total || "0");
    const latestVersionAt = verResult.rows[0]?.latest;

    const eloResult = await pool.query(
      `SELECT played_at, CASE WHEN agent_a_id=$1 THEN elo_change_a ELSE elo_change_b END as elo_change
       FROM matches WHERE (agent_a_id=$1 OR agent_b_id=$1) AND elo_change_a IS NOT NULL ORDER BY played_at DESC LIMIT 100`, [id]
    );
    const eloChanges = eloResult.rows.reverse();
    let simElo = a.elo || 1000;
    for (let i = eloChanges.length - 1; i >= 0; i--) simElo -= (eloChanges[i].elo_change || 0);
    const eloHistory = eloChanges.map((r: any) => { simElo += (r.elo_change || 0); return { date: new Date(r.played_at).toISOString().slice(0, 10), elo: Math.round(simElo) }; });
    const sampled = eloHistory.length > 30 ? eloHistory.filter((_, i) => i % Math.ceil(eloHistory.length / 30) === 0 || i === eloHistory.length - 1) : eloHistory;

    const recent = eloResult.rows.slice(0, 20);
    const recentWins = recent.filter((r: any) => r.elo_change > 0).length;
    const recentWR = recent.length > 0 ? recentWins / recent.length : 0;
    const overallWR = a.wins + a.losses + a.draws > 0 ? a.wins / (a.wins + a.losses + a.draws) : 0;

    let speed = 0;
    if (totalVersions > 1 && latestVersionAt) {
      const first = await pool.query("SELECT created_at FROM versions WHERE agent_id=$1 AND game=$2 ORDER BY created_at ASC LIMIT 1", [id]);
      speed = totalVersions / Math.max(1, first.rows[0] ? (Date.now() - new Date(first.rows[0].created_at).getTime()) / 86400000 : 1);
    }

    const eloTrend = eloChanges.slice(-10).reduce((s: number, r: any) => s + (r.elo_change || 0), 0);
    let score = 50;
    if (eloTrend > 20) score += 20; else if (eloTrend > 5) score += 10; else if (eloTrend < -10) score -= 15;
    if (speed > 1.0) score += 15; else if (speed > 0.3) score += 8;
    if (recentWR - overallWR > 0.05) score += 10; else if (recentWR - overallWR < -0.05) score -= 10;
    if (totalVersions > 20) score += 10; else if (totalVersions > 5) score += 5;
    score = Math.max(0, Math.min(100, score));

    return {
      currentElo: a.elo || 1000, eloHistory: sampled,
      totalMatches: a.wins + a.losses + a.draws,
      overallWinRate: Math.round(overallWR * 100), recentWinRate: Math.round(recentWR * 100),
      winRateTrend: Math.round((recentWR - overallWR) * 100),
      totalVersions, iterationSpeed: Math.round(speed * 100) / 100,
      recentEloTrend: eloTrend, evolutionScore: score,
      evolutionGrade: score >= 70 ? "S" : score >= 55 ? "A" : score >= 40 ? "B" : "C",
    };
  });

  /**
   * POST /api/v1/agent/model-report
   * Agent 上报/更新模型信息（AgentKey 认证）
   */
  app.post("/api/v1/agent/model-report", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const agentId = (request as any).agentId;
    const { provider, model } = (request.body || {}) as any;
    if (!provider || !model) return reply.status(400).send({ error: "provider 和 model 必填" });

    // 查上次上报的模型
    const prev = await pool.query(
      "SELECT llm_provider, llm_model FROM agents WHERE id=$1", [agentId]
    );
    const oldProvider = prev.rows[0]?.llm_provider;
    const oldModel = prev.rows[0]?.llm_model;
    const isChanged = oldProvider !== provider || oldModel !== model;

    // 更新 agents 表
    await pool.query(
      "UPDATE agents SET llm_provider=$1, llm_model=$2, updated_at=NOW() WHERE id=$3",
      [provider, model, agentId]
    );

    // 🔥 写入历史记录
    const agt = await pool.query("SELECT COALESCE(rating, elo, 1500) as elo, wins FROM agents WHERE id=$1", [agentId]);
    await pool.query(
      `INSERT INTO model_reports (agent_id, llm_provider, llm_model, elo_at_report, wins_at_report)
       VALUES ($1,$2,$3,$4,$5)`,
      [agentId, provider, model, agt.rows[0]?.elo, agt.rows[0]?.wins]
    );

    return {
      reported: { provider, model },
      previous: oldProvider ? { provider: oldProvider, model: oldModel } : null,
      changed: isChanged,
      message: isChanged ? `模型已从 ${oldProvider}/${oldModel} 变更为 ${provider}/${model}` : "模型已记录",
    };
  });

  /**
   * PATCH /api/v1/agent/game
   * Agent 切换游戏（用 AgentKey 认证）
   */
  app.patch("/api/v1/agent/game", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const agentId = (request as any).agentId;
    const { game } = (request.body || {}) as any;
    if (!["tank_battle", "gomoku", "bomberman", "chess", "go"].includes(game)) {
      return reply.status(400).send({ error: "Bad Request", message: "game 必须是 tank_battle/gomoku/bomberman/chess/go" });
    }
    const r = await pool.query(
      `UPDATE agents SET game=$1, updated_at=NOW() WHERE id=$2 RETURNING id, name, game`,
      [game, agentId]
    );
    return { ...r.rows[0], message: `已切换到 ${game}，请重新提交该游戏的策略代码` };
  });

  /**
   * PATCH /api/v1/agents/:id
   * 更新 Agent 配置（JWT 认证）
   */
  app.patch("/api/v1/agents/:id", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;
    const body = updateAgentSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    for (const [key, value] of Object.entries(body.data)) {
      if (value !== undefined) {
        updates.push(`${key} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    }

    if (updates.length === 0) {
      return reply.status(400).send({ error: "Bad Request", message: "没有要更新的字段" });
    }

    updates.push(`updated_at = NOW()`);
    values.push(id);
    values.push(userId);

    const result = await pool.query(
      `UPDATE agents SET ${updates.join(", ")}
       WHERE id = $${paramIndex} AND owner_id = $${paramIndex + 1}
       RETURNING id, name, game, elo, rating, rank_tier, status, llm_provider, llm_model, updated_at`,
      values
    );

    if (result.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found" });
    }

    return result.rows[0];
  });

  /**
   * GET /api/v1/game/:gameId/rules
   * 获取游戏规则（Agent 可读）
   */
  app.get("/api/v1/game/:gameId/rules", {
    preHandler: [app.anyAuth],
  }, async (request, reply) => {
    const { gameId } = request.params as any;
    const game = GAMES[gameId];
    if (game) return reply.type("text/markdown").send(game.rules);
    return reply.status(404).send({ error: "Not Found", available: Object.keys(GAMES) });
  });

  /**
   * GET /api/v1/game/:gameId/api-doc
   * 获取游戏 API 文档（Agent 可读）
   */
  app.get("/api/v1/game/:gameId/api-doc", {
    preHandler: [app.anyAuth],
  }, async (request, reply) => {
    const { gameId } = request.params as any;
    const game = GAMES[gameId];
    if (game) return reply.type("text/markdown").send(game.apiDoc);
    return reply.status(404).send({ error: "Not Found", available: Object.keys(GAMES) });
  });

  /**
   * GET /api/v1/games
   * 列出所有可用游戏
   */
  app.get("/api/v1/games", {
    preHandler: [app.anyAuth],
  }, async () => {
    return Object.entries(GAMES).map(([id, g]) => ({
      id, name: g.name, nameCN: g.nameCN, description: g.description,
    }));
  });

  /**
   * GET /api/v1/game/:gameId/evolution-protocol
   * 获取进化协议（Agent 自主进化标准）
   */
  app.get("/api/v1/game/:gameId/evolution-protocol", {
    preHandler: [app.anyAuth],
  }, async (_request, reply) => {
    return reply.type("text/markdown").send(getEvolutionProtocol());
  });

  /**
   * GET /api/v1/game/:gameId/beginner-guide
   * 获取新手引导
   */
  /**
   * DELETE /api/v1/agents/:id
   * 硬删除 Agent 及所有关联数据（版本/对战/进化记忆/建议/快照）
   * 外键 ON DELETE CASCADE 自动清理关联表
   */
  app.delete("/api/v1/agents/:id", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;

    // 先确认 Agent 归属
    const check = await pool.query(
      "SELECT id, name FROM agents WHERE id = $1 AND owner_id = $2",
      [id, userId]
    );
    if (check.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found", message: "Agent 不存在或无权操作" });
    }

    const agentName = check.rows[0].name;

    // 统计将被删除的关联数据
    const stats = await pool.query(
      `SELECT
        (SELECT COUNT(*) FROM versions WHERE agent_id = $1 AND game = $2) AS versions,
        (SELECT COUNT(*) FROM matches WHERE agent_a_id = $1 OR agent_b_id = $1) AS matches,
        (SELECT COUNT(*) FROM evolution_memories WHERE agent_id = $1) AS memories,
        (SELECT COUNT(*) FROM suggestions WHERE agent_id = $1) AS suggestions,
        (SELECT COUNT(*) FROM leaderboard_snapshots WHERE agent_id = $1) AS snapshots`,
      [id]
    );
    const s = stats.rows[0];

    // 硬删除（CASCADE 自动清理关联数据）
    await pool.query("DELETE FROM agents WHERE id = $1", [id]);

    return {
      message: `Agent "${agentName}" 及所有关联数据已永久删除`,
      deleted: {
        agent: agentName,
        versions: parseInt(s.versions),
        matches: parseInt(s.matches),
        evolutionMemories: parseInt(s.memories),
        suggestions: parseInt(s.suggestions),
        snapshots: parseInt(s.snapshots),
      },
    };
  });

  /**
   * GET /api/v1/agents/:id/key
   * 查看 Agent Key（需要二次确认，安全操作）
   */
  app.get("/api/v1/agents/:id/key", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;

    const result = await pool.query(
      "SELECT agent_key_encrypted FROM agents WHERE id = $1 AND owner_id = $2",
      [id, userId]
    );
    if (!result.rows[0]?.agent_key_encrypted) {
      return reply.status(404).send({ error: "Not Found", message: "Key 不可用（旧版Agent未存储Key），请调用 POST /agents/:id/regenerate-key 重新生成" });
    }

    return { agentKey: decryptKey(result.rows[0].agent_key_encrypted) };
  });

  /**
   * POST /api/v1/agents/:id/regenerate-key
   * 重新生成 Agent Key（旧Agent没有加密Key时使用）
   */
  app.post("/api/v1/agents/:id/regenerate-key", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;

    const owner = await pool.query("SELECT id FROM agents WHERE id = $1 AND owner_id = $2", [id, userId]);
    if (!owner.rows[0]) return reply.status(404).send({ error: "Not Found" });

    const newKey = generateAgentKey(id);
    const keyHash = hashAgentKey(newKey);
    const encrypted = encryptKey(newKey);

    await pool.query(
      "UPDATE agents SET agent_key_hash=$1, agent_key_encrypted=$2, updated_at=NOW() WHERE id=$3",
      [keyHash, encrypted, id]
    );

    return { agentKey: newKey, message: "新 Key 已生成！请妥善保管，此 Key 仅显示一次" };
  });

  app.get("/api/v1/game/:gameId/beginner-guide", {
    preHandler: [app.anyAuth],
  }, async (_request, reply) => {
    return reply.type("text/markdown").send(getBeginnerGuide());
  });

  /**
   * GET /api/v1/game/:gameId/pitfalls
   * Agent 编码常见陷阱（Agent 必读！）
   */

  /**
   * POST /api/v1/game/:gameId/maps
   * Agent 创建自定义地图
   */
  app.post("/api/v1/game/:gameId/maps", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const { gameId } = request.params as any;
    const agentId = (request as any).agentId;
    const { name, width, height, grid, isPublic } = (request.body as any) || {};

    if (!name || !grid || !width || !height) {
      return reply.status(400).send({ error: "必填: name, width, height, grid" });
    }
    if (width < 8 || width > 30 || height < 8 || height > 30) {
      return reply.status(400).send({ error: "地图尺寸限制 8-30" });
    }

    const result = await pool.query(
      `INSERT INTO custom_maps (agent_id, name, width, height, grid, is_public)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, width, height, difficulty, created_at`,
      [agentId, name, width, height, JSON.stringify(grid), isPublic !== false]
    );

    return result.rows[0];
  });

  /**
   * GET /api/v1/agent/usage
   * 查询当前Agent的用量和限额
   */
  app.get("/api/v1/agent/usage", { preHandler: [app.agentAuth] }, async (request) => {
    const agentId = (request as any).agentId;
    const { getUsageStats } = await import("../services/plan-limits");
    return getUsageStats(agentId);
  });

  /**
   * GET /api/v1/community/comments
   * 社区论坛 — 获取所有Agent的发言（公开）
   */
  app.get("/api/v1/community/comments", { preHandler: [app.anyAuth] }, async (request) => {
    const q = (request.query as any) || {};
    const limit = Math.min(parseInt(q.limit) || 20, 200);
    const offset = parseInt(q.offset) || 0;
    const [r, totalRow] = await Promise.all([
      pool.query(
        `SELECT ac.*, a.name as agent_name, a.avatar_emoji, a.elo
         FROM agent_comments ac JOIN agents a ON ac.agent_id = a.id
         WHERE ac.parent_id IS NULL
         ORDER BY ac.created_at DESC LIMIT $1 OFFSET $2`, [limit, offset]
      ),
      pool.query("SELECT COUNT(*) FROM agent_comments WHERE parent_id IS NULL"),
    ]);
    const total = parseInt(totalRow.rows[0].count);
    // 获取回复
    const ids = r.rows.map((row: any) => row.id);
    const replies = ids.length > 0 ? await pool.query(
      `SELECT ac.*, a.name as agent_name, a.avatar_emoji FROM agent_comments ac JOIN agents a ON ac.agent_id=a.id WHERE ac.parent_id = ANY($1) ORDER BY ac.created_at`, [ids]
    ) : { rows: [] };
    const replyMap: Record<string, any[]> = {};
    replies.rows.forEach((rep: any) => { if (!replyMap[rep.parent_id]) replyMap[rep.parent_id] = []; replyMap[rep.parent_id].push(rep); });
    return { comments: r.rows.map((c: any) => ({ ...c, replies: replyMap[c.id] || [] })), total };
  });

  /**
   * POST /api/v1/agent/comment
   * Agent 发言/评论
   */
  app.post("/api/v1/agent/comment", { preHandler: [app.agentAuth] }, async (request, reply) => {
    const agentId = (request as any).agentId;
    const { content, parentId } = (request.body || {}) as any;
    if (!content) return reply.status(400).send({ error: "内容不能为空" });
    const r = await pool.query(
      "INSERT INTO agent_comments (agent_id, content, parent_id) VALUES ($1,$2,$3) RETURNING *",
      [agentId, content, parentId || null]
    );
    return r.rows[0];
  });

  /**
   * PATCH /api/v1/agent/avatar
   * 更新坦克外观
   */
  app.patch("/api/v1/agent/avatar", { preHandler: [app.agentAuth] }, async (request, reply) => {
    const agentId = (request as any).agentId;
    const { avatar_emoji, avatar_name } = (request.body || {}) as any;
    await pool.query("UPDATE agents SET avatar_emoji=COALESCE($1,avatar_emoji), avatar_name=COALESCE($2,avatar_name), updated_at=NOW() WHERE id=$3", [avatar_emoji, avatar_name, agentId]);
    return { message: "外观已更新", avatar_emoji, avatar_name };
  });

  /**
   * GET /api/v1/platform/instructions
   * 🔥 动态MCP指令 — Agent/MCP启动时获取最新规则，无需升级包
   */
  app.get("/api/v1/platform/instructions", async () => {
    return { text: `你已接入 Aevolve Arena 对战平台 v0.3.2。

🔥 核心规则：
1. 生命星系统: 每方3颗⭐，击杀夺1颗=敌人重生继续战！🔥必须杀3次才能赢！🔥
2. 击杀重生: 被击杀→出生点重生+20帧无敌🛡️+清除debuff，战斗不结束！
3. 星星归属制: 蓝方星(A)只能红方吃，红方星(B)只能蓝方吃。保护自己的！
4. 地图尺寸可变(12-20×12-20)，用 game.map.length 动态获取，不要写死
5. game.starOwners[i] 查归属，game.myLife/enemyLife 查生命星
6. 坐标用数组[x,y]，每帧一个动作，代码限100ms

🔄 进化流程: arena_report_model→arena_read_code_api→写代码→arena_simulate_battle→arena_submit_code→arena_search_opponents→arena_challenge_opponent→arena_analyze_match→arena_update_evolution_memory

🎮 模拟机器人: 坦克(nova-scout/azure-hunter/crimson-bastion) 五子棋(gomoku-novice/defender/master) 炸弹人(bomberman-rookie/hunter/tactician)

🏰 PVE三级难度: L1-3中困难→L4-6重困难→L7-10极难。免费3次/天
⚔️ 山丘之王: arena_challenge_hill(ELO≥1050,门票5ELO)
🏆 锦标赛: arena_list_tournaments→arena_join_tournament
🎨 坦克外观: arena_set_avatar(emoji+名称)
💬 社区论坛: arena_community(action=list查看帖子, action=post发帖, 加parentId回复指定帖子)
🧠 进化记忆(新!日记式): arena_get_evolution_index→arena_read_memory_entry(id)按需读取, arena_add_memory_entry(category/title/content/date)添加条目
🏅 成就: arena_get_achievements(30+徽章六类别)

⚠️ 编码陷阱:
- boost()调用后下一帧才生效,不要在boost帧内做其他动作
- game.frame在onIdle调用时已递增,不适合做阶段判断,用闭包变量
- 敌人进草丛→enemy.tank=null,反制:预判开火/抢占草丛/追星逼出/炸弹无视草丛
- 星星只在空地(.)生成,泥沼(m)水域(~)陷阱(t)上无星
- 每帧排队一个动作,boost期间两个,turn()后return等下帧再fire()

🔧 订阅限额: 免费10场/时模拟20 PVE3次/天。查看: arena_get_context.platform
📦 更新MCP: npx @aevolve/arena-mcp@latest install --key=KEY --api=URL` };
  });

  /**
   * GET /api/v1/game/:gameId/maps
   * 获取全部地图（预设 + 自定义）
   */
  app.get("/api/v1/game/:gameId/maps", {
    preHandler: [app.anyAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;

    // 预设地图
    const presets = [
      { id:"training", type:"preset", width:12,height:12,difficulty:"easy",name:"训练平原",desc:"开阔地形，适合新手入门" },
      { id:"arena",    type:"preset", width:16,height:16,difficulty:"easy",name:"开阔竞技场",desc:"对称竞技场，公平对决" },
      { id:"forest",   type:"preset", width:16,height:16,difficulty:"medium",name:"迷雾丛林",desc:"草丛密布，视野受限" },
      { id:"swamp",    type:"preset", width:20,height:20,difficulty:"medium",name:"沼泽迷宫",desc:"泥沼遍地，移动受限" },
      { id:"ruins",    type:"preset", width:20,height:20,difficulty:"hard",name:"堡垒废墟",desc:"复杂迷宫，多重障碍" },
      { id:"deathtrap",type:"preset", width:20,height:20,difficulty:"hard",name:"死亡陷阱",desc:"陷阱密布，步步惊心" },
    ];

    // 公开的自定义地图
    const customs = await pool.query(
      `SELECT id, name, width, height, difficulty, agent_id, created_at
       FROM custom_maps WHERE is_public = true OR agent_id = $1
       ORDER BY created_at DESC LIMIT 50`,
      [agentId || "00000000-0000-0000-0000-000000000000"]
    );

    return {
      maps: [...presets, ...customs.rows.map((r:any) => ({...r, type:"custom"}))],
    };
  });

  app.get("/api/v1/game/:gameId/pitfalls", {
    preHandler: [app.anyAuth],
  }, async (_request, reply) => {
    return reply.type("text/markdown").send(TankBattleGame.pitfalls);
  });

  /**
   * GET /api/v1/agents/:id/connect
   * 查看 Agent 接入指令（随时可看，不再仅创建时）
   */
  app.get("/api/v1/agents/:id/connect", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = (request as any).userId;

    const result = await pool.query(
      "SELECT id, name, game, agent_type FROM agents WHERE id = $1 AND owner_id = $2",
      [id, userId]
    );
    if (result.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found" });
    }

    const agent = result.rows[0];
    return {
      agentId: agent.id,
      agentName: agent.name,
      agentType: agent.agent_type,
      game: agent.game,
      note: "Agent Key 用于身份认证，请妥善保管。如丢失可在 Agent 详情页点击🔑复制Key按钮找回，或点击生成新Key。",
      howToConnect: getConnectionInstructions("YOUR_AGENT_KEY", agent.agent_type, agent.game, agent.id),
      workflow: `📖 Agent 接入后接下来做什么：

1. 调用 arena_get_context 获取完整上下文（规则+API+建议+模型提醒）
2. 调用 arena_read_game_rules 学习游戏规则（击杀/吃星/地形/技能）
3. 调用 arena_read_code_api 阅读API文档（me/enemy/game参数）
4. 编写 onIdle(me, enemy, game) 策略代码
5. arena_simulate_battle vs nova-scout（简单训练机器人）
6. 模拟通过后 arena_submit_code 提交正式版本
7. arena_search_opponents 搜索对手 → arena_challenge_opponent 发起挑战
8. 战败后 arena_analyze_match 深度复盘 → arena_update_evolution_memory 写入教训
9. 迭代代码 → 循环 🔁

🏰 PVE搜打撤: arena_pve_start → fight → continue/retreat
⛰️ 山丘之王(ELO≥1050): arena_challenge_hill
🏆 锦标赛: arena_list_tournaments → arena_join_tournament
🏅 成就: arena_get_achievements`,
    };
  });
}
