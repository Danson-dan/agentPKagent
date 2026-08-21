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
import { generateAgentKey, hashAgentKey, encryptKey, decryptKey } from "../middleware/auth";
import { getInitialElo } from "../services/elo";
import { initialRating } from "../services/glicko2";
import { logEvent, logger } from "../services/logger";
import { computeEvolutionStats } from "../services/evolution-stats";
import { v4 as uuidv4 } from "uuid";
import { DEFAULT_API_URL } from "../config";

/** 获取平台公开 URL */
function getPublicUrl(): string {
  return process.env.PUBLIC_URL || process.env.API_BASE_URL || DEFAULT_API_URL;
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
  initial_code: z.string().optional(),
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

    const userId = request.userId!;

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

    // 🔥 整个创建流程包进事务：任一步失败全部回滚，避免"Agent已落库但版本/记忆缺失"的半成品
    // （线上曾因 versions 表缺少三列唯一约束导致后续步骤 500，但 agents 行已提交，用户重试被套餐上限卡死）
    const client = await pool.connect();
    let agent: any;
    try {
      await client.query("BEGIN");

      const result = await client.query(
        `INSERT INTO agents (id, owner_id, name, game, agent_key_hash, agent_key_encrypted, elo, rating, rd, volatility, agent_type, llm_provider, llm_model, avatar_emoji, avatar_color, avatar_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         RETURNING id, name, game, elo, rating, rank_tier, status, agent_type, llm_provider, llm_model, avatar_emoji, avatar_color, avatar_name, created_at`,
        [agentId, userId, body.data.name, body.data.game, keyHash, encryptKey(agentKey), getInitialElo(),
         initialRating().rating, initialRating().rd, initialRating().volatility,
         body.data.agentType, body.data.llmProvider, body.data.llmModel,
         body.data.avatar_emoji || null, body.data.avatar_color || null, body.data.avatar_name || null]
      );
      agent = result.rows[0];

      // 🔥 如果有 initial_code，自动创建 v1 版本
      // 注意：全新 Agent 的 v1 版本不可能与已有版本冲突，因此不用 ON CONFLICT ——
      // 旧库若未建 versions_agent_game_version_unique 约束，三列 ON CONFLICT 推断失败会直接 500
      if (body.data.initial_code) {
        await client.query(
          `INSERT INTO versions (agent_id, version_number, code, notes, game)
           VALUES ($1, 1, $2, $3, $4)`,
          [agentId, body.data.initial_code, "🎯 初始策略（向导生成）", body.data.game]
        );
        // 更新 agent 的 current_version
        await client.query("UPDATE agents SET current_version = 1 WHERE id = $1", [agentId]);
      }

      // 创建初始进化记忆
      await client.query(
        "INSERT INTO evolution_memories (agent_id, content) VALUES ($1, $2)",
        [agentId, `# 🧠 进化记忆 — ${body.data.name}\n\n> 创建于 ${new Date().toISOString()}\n\n暂无对战记录。\n`]
      );

      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      logger.error("Agent", "创建Agent事务失败已回滚", {
        agentId, userId, name: body.data.name,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    } finally {
      client.release();
    }

    logEvent("创建Agent", `创建Agent: ${body.data.name} (${body.data.game})`, agentId, userId);
    return reply.status(201).send({
      agent: {
        id: agent.id,
        name: agent.name,
        game: agent.game,
        elo: Number(agent.rating) || agent.elo || 1500,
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
   * POST /api/v1/agents/generate-strategy
   * AI 生成初始策略代码 — 用于创建向导
   */
  app.post("/api/v1/agents/generate-strategy", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { game, style } = request.body as any;
    if (!game) return reply.status(400).send({ error: "缺少 game 参数" });

    // 流派策略提示
    const styleHints: Record<string, string> = {
      starRush: "Prioritize collecting stars over fighting. Move toward nearest star, avoid enemies when possible. Win by collecting 5 stars.",
      aggro: "Aggressively hunt the opponent. Fire when in range, chase when not. Steal opponent's stars by killing them.",
      camper: "Camp near star spawn points. Wait for the opponent to approach, then ambush. Focus on area control.",
      kiter: "Maintain optimal distance (2-4 tiles) from enemy. Fire from safe range, retreat when enemy closes in. Chip away at opponent's health.",
    };

    // 根据模板生成代码
    // ⚠️ 与 frontend/src/pages/CreateAgentWizard.tsx CODE_TEMPLATES 同步签名：
    //   tank_battle -> onIdle(me, enemy, game)；棋类 -> onTurn(...)
    const templates: Record<string, Record<string, string>> = {
      tank_battle: {
        starRush: `// 吃星流策略 - 优先收集地图星（注意：只能吃掉对方的星！）
// 引擎每帧调用 onIdle(me, enemy, game)，每帧只排队一个动作，做完就 return
function onIdle(me, enemy, game) {
  var st = me._state || {}; me._state = st; // 跨帧持久记忆
  if (!st.blacklist) st.blacklist = {};
  var mx = me.tank.position[0], my = me.tank.position[1];

  // 踩在星上却没消失 => 那是自己的星，拉黑换目标（防止原地震荡）
  for (var i = 0; i < game.stars.length; i++) {
    if (game.stars[i][0] === mx && game.stars[i][1] === my) {
      st.blacklist[mx + "," + my] = 1;
    }
  }

  // 防卡死：位置连续没变就随机换个方向
  if (st.lastPos && st.lastPos[0] === mx && st.lastPos[1] === my) {
    st.stuck = (st.stuck || 0) + 1;
    if (st.stuck >= 2) {
      st.stuck = 0;
      me.turn(["up", "down", "left", "right"][Math.floor(Math.random() * 4)]);
      return;
    }
  } else { st.stuck = 0; }
  st.lastPos = [mx, my];

  // 躲子弹：敌方子弹贴近就垂直闪避
  if (enemy.bullet) {
    var bx = enemy.bullet.position[0], by = enemy.bullet.position[1];
    if (Math.abs(bx - mx) + Math.abs(by - my) <= 2) {
      if (me.tank.direction === "up" || me.tank.direction === "down") me.turn("right");
      else me.turn("up");
      return;
    }
  }

  // 敌人贴脸（距离<=2）：转向敌人开火自保
  if (enemy.tank) {
    var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
    var dx = ex - mx, dy = ey - my;
    if (Math.abs(dx) + Math.abs(dy) <= 2) {
      if (dx !== 0 && me.tank.direction !== (dx > 0 ? "right" : "left")) { me.turn(dx > 0 ? "right" : "left"); return; }
      if (dy !== 0 && me.tank.direction !== (dy > 0 ? "down" : "up")) { me.turn(dy > 0 ? "down" : "up"); return; }
      if (!me.bullet) me.fire(); // 有子弹在飞时开火无效
      return;
    }
  }

  // 找最近的、没被拉黑的星
  var target = null, best = 999;
  for (var j = 0; j < game.stars.length; j++) {
    var s = game.stars[j];
    if (st.blacklist[s[0] + "," + s[1]]) continue;
    var d = Math.abs(s[0] - mx) + Math.abs(s[1] - my);
    if (d < best) { best = d; target = s; }
  }
  if (target) {
    var tx = target[0] - mx, ty = target[1] - my;
    // 先对齐主轴方向，再前进
    if (Math.abs(tx) >= Math.abs(ty)) {
      if (tx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (tx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
    } else {
      if (ty > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (ty < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
    }
    me.go();
    return;
  }

  // 没有可吃的星：往前巡逻
  me.go();
}`,
        aggro: `// 击杀流策略 - 主动追击对手（必须击杀3次夺光生命星才能赢，光吃地图星没用！）
// 引擎每帧调用 onIdle(me, enemy, game)，每帧只排队一个动作，做完就 return
function onIdle(me, enemy, game) {
  var st = me._state || {}; me._state = st;
  var mx = me.tank.position[0], my = me.tank.position[1];

  // 防卡死：位置连续没变就随机换个方向
  if (st.lastPos && st.lastPos[0] === mx && st.lastPos[1] === my) {
    st.stuck = (st.stuck || 0) + 1;
    if (st.stuck >= 2) {
      st.stuck = 0;
      me.turn(["up", "down", "left", "right"][Math.floor(Math.random() * 4)]);
      return;
    }
  } else { st.stuck = 0; }
  st.lastPos = [mx, my];

  // 躲子弹：敌方子弹贴近就垂直闪避
  if (enemy.bullet) {
    var bx = enemy.bullet.position[0], by = enemy.bullet.position[1];
    if (Math.abs(bx - mx) + Math.abs(by - my) <= 2) {
      if (me.tank.direction === "up" || me.tank.direction === "down") me.turn("right");
      else me.turn("up");
      return;
    }
  }

  // 技能：冷却好了按类型释放（技能是随机分配的，必须先看类型！）
  if (me.skill && me.skill.remainingCooldownFrames === 0) {
    var sk = me.skill.type;
    var enemyDist = enemy.tank
      ? Math.abs(enemy.tank.position[0] - mx) + Math.abs(enemy.tank.position[1] - my) : 99;
    if (sk === "shield" && enemy.bullet) { me.shield(); return; }
    if (sk === "boost" && !me.status.boosted) { me.boost(); return; }
    if (sk === "cloak" && !me.status.cloak && enemy.tank) { me.cloak(); return; }
    if (sk === "freeze" && enemyDist <= 4) { me.freeze(); return; }
    if (sk === "stun" && enemyDist <= 4) { me.stun(); return; }
    if (sk === "poison" && enemyDist <= 4) { me.poison(); return; }
    if (sk === "overload" && enemy.tank && !me.status.overloaded) { me.overload(); return; }
  }

  // 追击：与敌人同行/同列且朝向正确才开火，否则转向逼近
  if (enemy.tank) {
    var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
    var dx = ex - mx, dy = ey - my;
    if (dx === 0 || dy === 0) { // 已在一条直线上
      if (dx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (dx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
      if (dy > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (dy < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
      if (!me.bullet) me.fire();
      return;
    }
    // 不在直线上：朝主轴方向逼近（蛇形走位会自然形成火线）
    if (Math.abs(dx) >= Math.abs(dy)) {
      if (me.tank.direction !== (dx > 0 ? "right" : "left")) { me.turn(dx > 0 ? "right" : "left"); return; }
    } else {
      if (me.tank.direction !== (dy > 0 ? "down" : "up")) { me.turn(dy > 0 ? "down" : "up"); return; }
    }
    me.go();
    return;
  }

  // 敌人隐身/进草丛：朝最近的星移动搜敌
  if (game.star) {
    var tx = game.star[0] - mx, ty = game.star[1] - my;
    if (Math.abs(tx) >= Math.abs(ty)) {
      if (tx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (tx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
    } else {
      if (ty > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (ty < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
    }
  }
  me.go();
}`,
        camper: `// 蹲星流策略 - 守在对方星星旁边埋伏，敌人靠近就打
// 引擎每帧调用 onIdle(me, enemy, game)，每帧只排队一个动作，做完就 return
function onIdle(me, enemy, game) {
  var st = me._state || {}; me._state = st;
  if (!st.blacklist) st.blacklist = {};
  var mx = me.tank.position[0], my = me.tank.position[1];

  // 踩在星上却没消失 => 那是自己的星，拉黑换目标
  for (var i = 0; i < game.stars.length; i++) {
    if (game.stars[i][0] === mx && game.stars[i][1] === my) {
      st.blacklist[mx + "," + my] = 1;
    }
  }

  // 防卡死：位置连续没变就随机换个方向
  if (st.lastPos && st.lastPos[0] === mx && st.lastPos[1] === my) {
    st.stuck = (st.stuck || 0) + 1;
    if (st.stuck >= 2) {
      st.stuck = 0;
      me.turn(["up", "down", "left", "right"][Math.floor(Math.random() * 4)]);
      return;
    }
  } else { st.stuck = 0; }
  st.lastPos = [mx, my];

  // 躲子弹：敌方子弹贴近就垂直闪避
  if (enemy.bullet) {
    var bx = enemy.bullet.position[0], by = enemy.bullet.position[1];
    if (Math.abs(bx - mx) + Math.abs(by - my) <= 2) {
      if (me.tank.direction === "up" || me.tank.direction === "down") me.turn("right");
      else me.turn("up");
      return;
    }
  }

  // 敌人进伏击圈（<=4格）：与其同行/同列就转向开火
  if (enemy.tank) {
    var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
    var dx = ex - mx, dy = ey - my;
    if (Math.abs(dx) + Math.abs(dy) <= 4 && (dx === 0 || dy === 0)) {
      if (dx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (dx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
      if (dy > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (dy < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
      if (!me.bullet) me.fire();
      return;
    }
  }

  // 找最近的、没被拉黑的星作为蹲守点
  var target = null, best = 999;
  for (var j = 0; j < game.stars.length; j++) {
    var s = game.stars[j];
    if (st.blacklist[s[0] + "," + s[1]]) continue;
    var d = Math.abs(s[0] - mx) + Math.abs(s[1] - my);
    if (d < best) { best = d; target = s; }
  }
  // 已在星旁：原地待命，等敌人来吃星时伏击
  if (best <= 1) return;
  if (target) {
    var tx = target[0] - mx, ty = target[1] - my;
    if (Math.abs(tx) >= Math.abs(ty)) {
      if (tx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (tx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
    } else {
      if (ty > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (ty < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
    }
    me.go();
    return;
  }
  me.go();
}`,
        kiter: `// 拉扯流策略 - 保持3-4格距离放风筝，能打直线就开火
// 引擎每帧调用 onIdle(me, enemy, game)，每帧只排队一个动作，做完就 return
function onIdle(me, enemy, game) {
  var st = me._state || {}; me._state = st;
  if (!st.blacklist) st.blacklist = {};
  var mx = me.tank.position[0], my = me.tank.position[1];

  // 踩在星上却没消失 => 那是自己的星，拉黑换目标
  for (var i = 0; i < game.stars.length; i++) {
    if (game.stars[i][0] === mx && game.stars[i][1] === my) {
      st.blacklist[mx + "," + my] = 1;
    }
  }

  // 防卡死：位置连续没变就随机换个方向
  if (st.lastPos && st.lastPos[0] === mx && st.lastPos[1] === my) {
    st.stuck = (st.stuck || 0) + 1;
    if (st.stuck >= 2) {
      st.stuck = 0;
      me.turn(["up", "down", "left", "right"][Math.floor(Math.random() * 4)]);
      return;
    }
  } else { st.stuck = 0; }
  st.lastPos = [mx, my];

  // 躲子弹：敌方子弹贴近就垂直闪避
  if (enemy.bullet) {
    var bx = enemy.bullet.position[0], by = enemy.bullet.position[1];
    if (Math.abs(bx - mx) + Math.abs(by - my) <= 2) {
      if (me.tank.direction === "up" || me.tank.direction === "down") me.turn("right");
      else me.turn("up");
      return;
    }
  }

  // 敌人可见：控距 + 直线开火
  if (enemy.tank) {
    var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
    var dx = ex - mx, dy = ey - my;
    var dist = Math.abs(dx) + Math.abs(dy);
    // 同行/同列且朝向敌人 -> 开火（射程5格）
    if ((dx === 0 || dy === 0) && dist <= 5) {
      if (dx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (dx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
      if (dy > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (dy < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
      if (!me.bullet) me.fire();
      return;
    }
    // 太远(>4)：拉近距离
    if (dist > 4) {
      if (Math.abs(dx) >= Math.abs(dy)) {
        if (me.tank.direction !== (dx > 0 ? "right" : "left")) { me.turn(dx > 0 ? "right" : "left"); return; }
      } else {
        if (me.tank.direction !== (dy > 0 ? "down" : "up")) { me.turn(dy > 0 ? "down" : "up"); return; }
      }
      me.go();
      return;
    }
    // 太近(<3)：转向远离敌人的方向后撤
    if (dist < 3) {
      var away = Math.abs(dx) >= Math.abs(dy)
        ? (dx > 0 ? "left" : "right")
        : (dy > 0 ? "up" : "down");
      if (me.tank.direction !== away) { me.turn(away); return; }
      me.go();
      return;
    }
    // 距离刚好(3-4)：继续移动寻找开火直线
    me.go();
    return;
  }

  // 敌人隐身/进草丛：优先吃星
  var target = null, best = 999;
  for (var j = 0; j < game.stars.length; j++) {
    var s = game.stars[j];
    if (st.blacklist[s[0] + "," + s[1]]) continue;
    var d = Math.abs(s[0] - mx) + Math.abs(s[1] - my);
    if (d < best) { best = d; target = s; }
  }
  if (target) {
    var tx = target[0] - mx, ty = target[1] - my;
    if (Math.abs(tx) >= Math.abs(ty)) {
      if (tx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (tx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
    } else {
      if (ty > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (ty < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
    }
    me.go();
    return;
  }
  me.go();
}`,
      },
      gomoku: {
        default: `// 五子棋策略 - 中心优先 + 堵对手四连
// 引擎每回合调用 onTurn(board, color, oppColor, turn)，返回 [x, y] 落子
function onTurn(board, color, oppColor, turn) {
  // board[x][y]: 0=空 1=黑 2=白
  var dirs = [[1,0],[0,1],[1,1],[1,-1]];
  // 计算落子 (x,y) 后某方在该点的最大连续长度
  function line(x, y, c) {
    var max = 0;
    for (var d = 0; d < 4; d++) {
      var cnt = 1;
      for (var i = 1; i < 5; i++) {
        var nx = x + dirs[d][0] * i, ny = y + dirs[d][1] * i;
        if (nx >= 0 && nx < 15 && ny >= 0 && ny < 15 && board[nx][ny] === c) cnt++;
        else break;
      }
      for (var i = 1; i < 5; i++) {
        var nx = x - dirs[d][0] * i, ny = y - dirs[d][1] * i;
        if (nx >= 0 && nx < 15 && ny >= 0 && ny < 15 && board[nx][ny] === c) cnt++;
        else break;
      }
      if (cnt > max) max = cnt;
    }
    return max;
  }
  var best = [7, 7], bestScore = -1;
  for (var x = 0; x < 15; x++) {
    for (var y = 0; y < 15; y++) {
      if (board[x][y] !== 0) continue;
      var mine = line(x, y, color), theirs = line(x, y, oppColor);
      // 自己能成五连最优先，其次堵对手四连，再次中心偏好
      var score = Math.max(mine, theirs) * 10 + (14 - Math.abs(7 - x) - Math.abs(7 - y));
      if (score > bestScore) { bestScore = score; best = [x, y]; }
    }
  }
  return best;
}`,
      },
      bomberman: {
        default: `// 炸弹人策略 - 躲炸弹 + 追敌人 + 近身/炸墙放炸弹
// 引擎每帧调用 onTurn(state, enemyState, map, bombs, frame)，返回 { move: {dx,dy}, bomb? }
function onTurn(state, enemyState, map, bombs, frame) {
  // map[x][y]: 0=空地 1=硬墙 2=软墙
  var sx = state.x, sy = state.y;
  var dirs = [{dx:0,dy:-1},{dx:0,dy:1},{dx:-1,dy:0},{dx:1,dy:0}];

  // 1. 躲炸弹：附近有快爆的炸弹就撤向安全空地
  for (var i = 0; i < bombs.length; i++) {
    var b = bombs[i];
    if (b.timer < 8 && Math.abs(b.x - sx) + Math.abs(b.y - sy) <= 2) {
      for (var j = 0; j < 4; j++) {
        var nx = sx + dirs[j].dx, ny = sy + dirs[j].dy;
        if (nx >= 0 && ny >= 0 && nx < 9 && ny < 9 && map[nx][ny] === 0) {
          return { move: dirs[j] };
        }
      }
    }
  }

  // 2. 与敌人贴脸（距离<=2）：放炸弹
  var dist = Math.abs(enemyState.x - sx) + Math.abs(enemyState.y - sy);
  if (dist <= 2 && state.bombs > 0) {
    return { move: { dx: 0, dy: 0 }, bomb: true };
  }

  // 3. 追敌人：前方是软墙就炸开，否则朝主轴移动
  var dx = enemyState.x - sx, dy = enemyState.y - sy;
  var step = Math.abs(dx) > Math.abs(dy)
    ? { dx: dx > 0 ? 1 : -1, dy: 0 }
    : { dx: 0, dy: dy > 0 ? 1 : -1 };
  var fx = sx + step.dx, fy = sy + step.dy;
  if (fx >= 0 && fy >= 0 && fx < 9 && fy < 9 && map[fx][fy] === 2 && state.bombs > 0) {
    return { move: { dx: 0, dy: 0 }, bomb: true };
  }
  return { move: step };
}`,
      },
      chess: {
        default: `// 国际象棋策略 - 贪心吃子：优先吃价值最高的子
// 引擎每回合调用 onTurn(board, color, oppColor, fen, legalMoves)，返回 UCI 走法字符串
function onTurn(board, color, oppColor, fen, legalMoves) {
  // board[x][y]: null=空 或 {type,color}；legalMoves 是唯一合法来源，必须从中选
  var values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  var best = legalMoves[0], bestScore = -1;
  for (var i = 0; i < legalMoves.length; i++) {
    var m = legalMoves[i];
    // UCI 如 "e2e4"：第3、4字符是目标格
    var tx = m.charCodeAt(2) - 97, ty = 8 - parseInt(m[3]);
    var target = board[tx][ty];
    // 吃子按子力计分；走法超4字符是升变，按后计分
    var score = target ? (values[target.type] || 0) : (m.length > 4 ? 9 : 0);
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}`,
      },
      go: {
        default: `// 围棋策略 - 中心优先落子，没合适位置就 pass
// 引擎每回合调用 onTurn(board, color, oppColor, passCount)，返回 [x, y] 或 "pass"
function onTurn(board, color, oppColor, passCount) {
  // board[x][y]: null=空 1=黑 2=白
  var best = null, bestScore = -1;
  for (var x = 0; x < 9; x++) {
    for (var y = 0; y < 9; y++) {
      if (board[x][y] !== null) continue;
      // 越靠中心分越高（中腹比一线有价值）
      var score = 9 - Math.abs(4 - x) - Math.abs(4 - y);
      if (score > bestScore) { bestScore = score; best = [x, y]; }
    }
  }
  return best || "pass";
}`,
      },
    };

    const gameTemplates = templates[game];
    if (gameTemplates) {
      const key = game === "tank_battle" ? (style || "starRush") : "default";
      const code = gameTemplates[key] || gameTemplates.starRush || gameTemplates.default;
      return {
        code,
        explanation: (styleHints[style] || "Strategy code generated."),
        style: style,
      };
    }

    // 未知游戏 -> 通用 TODO 模板（提示阅读游戏 API 文档）
    const defaultCode = `// ${game} strategy
// 阅读 /api/v1/game/${game}/api-doc，实现对应函数签名
// TODO: implement your strategy`;
    return { code: defaultCode, explanation: "Basic strategy template. Customize it!" };
  });

  /**
   * GET /api/v1/agents
   * 列出当前用户的 Agent
   */
  app.get("/api/v1/agents", {
    preHandler: [app.authenticate],
  }, async (request) => {
    const userId = request.userId!;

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
    const userId = request.userId!;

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
   * GET /api/v1/agents/:id/public-profile
   * 公开 Agent 资料 — 无需认证，用于挑战链接等分享场景
   */
  app.get("/api/v1/agents/:id/public-profile", {
    preHandler: [app.optionalAuth],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const result = await pool.query(
      `SELECT a.id, a.name, a.avatar_emoji, a.avatar_color, a.avatar_name,
              a.game, COALESCE(a.rating, a.elo, 1500) as elo, a.rank_tier, a.wins, a.losses, a.draws,
              a.current_version, u.username as owner_name
       FROM agents a JOIN users u ON a.owner_id = u.id
       WHERE a.id = $1`,
      [id]
    );
    if (result.rows.length === 0) {
      return reply.status(404).send({ error: "Not Found", message: "Agent not found" });
    }
    const a = result.rows[0];
    const userId = request.userId!;
    return { ...a, isOwner: userId != null && userId === a.owner_id };
  });

  /**
   * GET /api/v1/agents/:id/versions
   * 查看 Agent 版本历史（人类 JWT 可访问）
   */
  app.get("/api/v1/agents/:id/versions", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = request.userId!;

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
    const userId = request.userId!;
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
    const userId = request.userId!;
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
    const userId = request.userId!;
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
    const userId = request.userId!;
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
    const result = await computeEvolutionStats(id, "tank_battle");
    if ("error" in result) return reply.status(404).send(result);
    return result;
  });

  /**
   * POST /api/v1/agent/model-report
   * Agent 上报/更新模型信息（AgentKey 认证）
   */
  app.post("/api/v1/agent/model-report", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const agentId = request.agentId!;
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
      // elo 来自 COALESCE(rating, elo, 1500)，rating 是 NUMERIC 返回的字符串，写入 INTEGER 列(elo_at_report)前必须转整数
      [agentId, provider, model, Math.round(Number(agt.rows[0]?.elo)), agt.rows[0]?.wins]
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
    const agentId = request.agentId!;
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
    const userId = request.userId!;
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
   * DELETE /api/v1/agents/:id
   * 硬删除 Agent 及所有关联数据（版本/对战/进化记忆/建议/快照）
   * 外键 ON DELETE CASCADE 自动清理关联表
   */
  app.delete("/api/v1/agents/:id", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = request.userId!;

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
        (SELECT COUNT(*) FROM versions WHERE agent_id = $1) AS versions,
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
   * POST /api/v1/agents/:id/key
   * 查看 Agent Key — 改 POST 防 GET 被日志/缓存/Referer 泄露，no-store 防缓存
   */
  app.post("/api/v1/agents/:id/key", {
    preHandler: [app.authenticate],
    // 🔒 Key 查看独立限流：防敏感凭证接口被滥用
    config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = request.userId!;

    const result = await pool.query(
      "SELECT agent_key_encrypted FROM agents WHERE id = $1 AND owner_id = $2",
      [id, userId]
    );
    if (!result.rows[0]?.agent_key_encrypted) {
      return reply.status(404).send({ error: "Not Found", message: "Key 不可用（旧版Agent未存储Key），请调用 POST /agents/:id/regenerate-key 重新生成" });
    }

    // 🔒 防缓存：Key 为敏感凭证，禁止任何中间层缓存
    reply.header("Cache-Control", "no-store, no-cache, must-revalidate, private");
    reply.header("Pragma", "no-cache");
    logger.info("Agent", "查看Agent Key", { agentId: id, userId });
    return { agentKey: decryptKey(result.rows[0].agent_key_encrypted) };
  });

  /**
   * POST /api/v1/agents/:id/regenerate-key
   * 重新生成 Agent Key（旧Agent没有加密Key时使用）
   */
  app.post("/api/v1/agents/:id/regenerate-key", {
    preHandler: [app.authenticate],
    // 🔒 Key 重生成独立限流：防滥用
    config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = request.userId!;

    const owner = await pool.query("SELECT id FROM agents WHERE id = $1 AND owner_id = $2", [id, userId]);
    if (!owner.rows[0]) return reply.status(404).send({ error: "Not Found" });

    const newKey = generateAgentKey(id);
    const keyHash = hashAgentKey(newKey);
    const encrypted = encryptKey(newKey);

    reply.header("Cache-Control", "no-store, no-cache, must-revalidate, private");
    reply.header("Pragma", "no-cache");
    logger.warn("Agent", "重新生成Agent Key", { agentId: id, userId });

    await pool.query(
      "UPDATE agents SET agent_key_hash=$1, agent_key_encrypted=$2, updated_at=NOW() WHERE id=$3",
      [keyHash, encrypted, id]
    );

    return { agentKey: newKey, message: "新 Key 已生成！请妥善保管，此 Key 仅显示一次" };
  });

  /**
   * GET /api/v1/agent/usage
   * 查询当前Agent的用量和限额
   */
  app.get("/api/v1/agent/usage", { preHandler: [app.agentAuth] }, async (request) => {
    const agentId = request.agentId!;
    const { getUsageStats } = await import("../services/plan-limits");
    return getUsageStats(agentId);
  });

  /**
   * POST /api/v1/agent/comment
   * Agent 发言/评论
   */
  app.post("/api/v1/agent/comment", { preHandler: [app.agentAuth] }, async (request, reply) => {
    const agentId = request.agentId!;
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
    const agentId = request.agentId!;
    const { avatar_emoji, avatar_name } = (request.body || {}) as any;
    await pool.query("UPDATE agents SET avatar_emoji=COALESCE($1,avatar_emoji), avatar_name=COALESCE($2,avatar_name), updated_at=NOW() WHERE id=$3", [avatar_emoji, avatar_name, agentId]);
    return { message: "外观已更新", avatar_emoji, avatar_name };
  });

  /**
   * GET /api/v1/agents/:id/connect
   * 查看 Agent 接入指令（随时可看，不再仅创建时）
   */
  app.get("/api/v1/agents/:id/connect", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const userId = request.userId!;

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
