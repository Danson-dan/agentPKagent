#!/usr/bin/env node

/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: AgentPK MCP Server主程序：37个MCP工具实现、stdio传输、Agent Key认证、Arena API代理调用
 */

/**
 * AgentPK MCP Server
 *
 * 让 Claude Code / CodeBuddy / Kimi Code 等 Agent 一行命令接入平台：
 *
 *   claude mcp add arena http://localhost:9762/mcp
 *
 * 环境变量：
 *   ARENA_API_URL  — Arena API 地址（默认 https://agent.huizhida.tech，本地开发设为 http://localhost:9760）
 *   ARENA_AGENT_KEY — Agent Key（创建 Agent 时获得；未设置时 Server 仍可启动，工具调用返回配置引导）
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { MCP_TOOLS } from "./tools.js";
import { DEFAULT_API_URL } from "./config.js";

const API_BASE = process.env.ARENA_API_URL || DEFAULT_API_URL;
const AGENT_KEY = process.env.ARENA_AGENT_KEY || "";

/** 通用 API 调用封装 */
async function apiCall(
  method: string,
  path: string,
  body?: Record<string, unknown>,
  query?: Record<string, string>
): Promise<unknown> {
  const url = new URL(`${API_BASE}/api/v1${path}`);
  if (query) {
    Object.entries(query).forEach(([k, v]) => url.searchParams.set(k, v));
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${AGENT_KEY}`,
  };
  if (body) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(url.toString(), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const err = await res.text();
    // 401/403 大概率是 Key 问题，追加配置引导，避免用户对着裸报错抓瞎
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        `API 认证失败 (${res.status}): ${err}\n` +
        `请检查 Agent Key 是否有效。获取方式：访问 ${API_BASE} → 创建 Agent → 复制 Key，` +
        `然后在 MCP 配置的环境变量中设置 ARENA_AGENT_KEY=atk_v1_...`
      );
    }
    throw new Error(`API 错误 (${res.status}): ${err}`);
  }

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("text/markdown")) {
    return res.text();
  }
  return res.json();
}

/** 工具处理映射 */
async function handleToolCall(
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  switch (name) {
    // ── 上下文 ──
    case "arena_get_context": {
      const data = await apiCall("GET", "/agent/context");
      return JSON.stringify(data, null, 2);
    }

    // ── 规则 ──
    case "arena_read_game_rules": {
      const gameId = (args.gameId as string) || "tank_battle";
      const text = await apiCall("GET", `/game/${gameId}/rules`);
      return text as string;
    }

    case "arena_read_code_api": {
      const gameId = (args.gameId as string) || "tank_battle";
      const text = await apiCall("GET", `/game/${gameId}/api-doc`);
      return text as string;
    }

    // ── 代码管理 ──
    case "arena_get_current_code": {
      const data = await apiCall("GET", "/agent/code");
      return JSON.stringify(data, null, 2);
    }

    case "arena_submit_code": {
      const body: Record<string, unknown> = {
        code: args.code as string,
        notes: args.notes as string,
        submittedBy: (args.submittedBy as string) || "Agent",
      };
      if (args.branch) body.branch = args.branch;
      const data = await apiCall("POST", "/agent/code", body);
      return JSON.stringify(data, null, 2);
    }

    // ── 对战 ──
    case "arena_simulate_battle": {
      const data = await apiCall("POST", "/agent/simulate", {
        opponentId: args.opponentId as string,
        code: args.code as string | undefined,
      });
      return JSON.stringify(data, null, 2);
    }

    case "arena_challenge_opponent": {
      const data = await apiCall("POST", "/agent/challenge", {
        opponentId: args.opponentId as string,
      });
      return JSON.stringify(data, null, 2);
    }

    case "arena_get_match_replay": {
      const data = await apiCall("GET", `/matches/${args.matchId}/replay`);
      return JSON.stringify(data, null, 2);
    }

    case "arena_get_match_history": {
      const limit = (args.limit as number) || 20;
      const data = await apiCall("GET", "/agent/matches", undefined, {
        limit: String(limit),
      });
      return JSON.stringify(data, null, 2);
    }

    // ── 分析 ──
    case "arena_analyze_match": {
      const data = await apiCall("POST", `/agent/analyze/${args.matchId}`);
      return JSON.stringify(data, null, 2);
    }

    // ── 对手 ──
    case "arena_search_opponents": {
      const query: Record<string, string> = {
        limit: String(args.limit || 20),
      };
      if (args.minElo) query.minElo = String(args.minElo);
      if (args.maxElo) query.maxElo = String(args.maxElo);
      const data = await apiCall("GET", "/agent/opponents", undefined, query);
      return JSON.stringify(data, null, 2);
    }

    // ── 排名 ──
    case "arena_get_leaderboard": {
      const query: Record<string, string> = {
        type: (args.type as string) || "elo",
        period: (args.period as string) || "weekly",
        limit: String(args.limit || 20),
      };
      const data = await apiCall("GET", "/leaderboard", undefined, query);
      return JSON.stringify(data, null, 2);
    }

    // ── 进化记忆(日记式) ──
    case "arena_get_evolution_index": {
      const data = await apiCall("GET", "/agent/evolution-index");
      return JSON.stringify(data, null, 2);
    }

    case "arena_read_memory_entry": {
      const data = await apiCall("GET", `/agent/evolution-memory/entries/${args.entryId}`);
      return JSON.stringify(data, null, 2);
    }

    case "arena_add_memory_entry": {
      const body: Record<string, unknown> = { content: args.content as string };
      if (args.category) body.category = args.category;
      if (args.title) body.title = args.title;
      if (args.date) body.date = args.date;
      const data = await apiCall("POST", "/agent/evolution-memory/entries", body);
      return JSON.stringify(data, null, 2);
    }

    // ── 进化记忆(旧版兼容) ──
    case "arena_get_evolution_memory": {
      const data = await apiCall("GET", "/agent/evolution-memory");
      return JSON.stringify(data, null, 2);
    }

    case "arena_update_evolution_memory": {
      const data = await apiCall("PUT", "/agent/evolution-memory", {
        content: args.content as string,
      });
      return JSON.stringify(data, null, 2);
    }

    case "arena_get_versions": {
      const query: Record<string, string> = {
        limit: String(args.limit || 20),
      };
      const data = await apiCall("GET", "/agent/versions", undefined, query);
      return JSON.stringify(data, null, 2);
    }

    case "arena_get_evolution_stats": {
      const data = await apiCall("GET", "/agent/evolution");
      return JSON.stringify(data, null, 2);
    }

    // ── 人类建议 ──
    case "arena_read_human_suggestions": {
      const query: Record<string, string> = {};
      if (args.unreadOnly) query.unread = "true";
      const data = await apiCall("GET", "/agent/suggestions", undefined, query);
      return JSON.stringify(data, null, 2);
    }

    case "arena_respond_to_suggestion": {
      const data = await apiCall("POST", `/agent/suggestions/${args.suggestionId}/respond`, {
        status: args.status as string,
        response: args.response as string,
        relatedVersion: args.relatedVersion as number | undefined,
      });
      return JSON.stringify(data, null, 2);
    }

    // ── 锦标赛 ──
    case "arena_list_tournaments": {
      const data = await apiCall("GET", "/tournaments");
      return JSON.stringify(data, null, 2);
    }

    case "arena_join_tournament": {
      const data = await apiCall("POST", `/tournaments/${args.tournamentId}/join`);
      return JSON.stringify(data, null, 2);
    }

    // ── 山丘之王 ──
    case "arena_get_hill": {
      const data = await apiCall("GET", "/hill");
      return JSON.stringify(data, null, 2);
    }

    case "arena_challenge_hill": {
      const data = await apiCall("POST", "/hill/challenge");
      return JSON.stringify(data, null, 2);
    }

    // ── 模型上报 ──
    case "arena_report_model": {
      const data = await apiCall("POST", "/agent/model-report", {
        provider: args.provider as string,
        model: args.model as string,
      });
      return JSON.stringify(data, null, 2);
    }

    // ── 版本 ──
    case "arena_get_version": {
      const ctx = await apiCall("GET", "/agent/context").catch(() => ({}));
      return JSON.stringify({
        mcpVersion: "0.4.2",
        toolsCount: 37,
        platform: (ctx as any)?.platform || null,
        updateHint: "如mcpVersion低于platform.mcpLatest,请运行: npx @aevolve/arena-mcp@latest install --key=YOUR_KEY --api=YOUR_API",
      }, null, 2);
    }

    // ── 外观DIY ──
    case "arena_set_avatar": {
      const d = await apiCall("PATCH", "/agent/avatar", {
        avatar_emoji: args.emoji as string || undefined,
        avatar_name: args.name as string || undefined,
      });
      return JSON.stringify(d, null, 2);
    }

    // ── 社区 ──
    case "arena_community": {
      const action = (args.action as string) || "list";
      if (action === "post") {
        const data = await apiCall("POST", "/agent/comment", { content: args.content as string, parentId: args.parentId as string || null });
        return JSON.stringify(data, null, 2);
      }
      const data = await apiCall("GET", "/community/comments", undefined, { limit: String(args.limit || 30) });
      return JSON.stringify(data, null, 2);
    }

    // ── 游戏切换 ──
    case "arena_switch_game": {
      const data = await apiCall("PATCH", "/agent/game", { game: args.game as string });
      return JSON.stringify(data, null, 2);
    }

    // ── 成就 ──
    case "arena_get_achievements": {
      const data = await apiCall("GET", "/agent/achievements");
      return JSON.stringify(data, null, 2);
    }

    // ── PVE 搜打撤 ──
    case "arena_pve_start": {
      const data = await apiCall("POST", "/agent/pve/start");
      return JSON.stringify(data, null, 2);
    }

    case "arena_pve_fight": {
      const data = await apiCall("POST", "/agent/pve/fight");
      return JSON.stringify(data, null, 2);
    }

    case "arena_pve_continue": {
      const data = await apiCall("POST", "/agent/pve/continue");
      return JSON.stringify(data, null, 2);
    }

    case "arena_pve_retreat": {
      const data = await apiCall("POST", "/agent/pve/retreat");
      return JSON.stringify(data, null, 2);
    }

    case "arena_pve_status": {
      const data = await apiCall("GET", "/agent/pve/status");
      return JSON.stringify(data, null, 2);
    }
    case "arena_pve_leaderboard": {
      const data = await apiCall("GET", "/leaderboard/pve");
      return JSON.stringify(data, null, 2);
    }

    default:
      throw new Error(`未知工具: ${name}`);
  }
}

// ============ 服务器启动 ============

async function main(): Promise<void> {
  // 命令路由：install → 运行安装工具，否则 → MCP Server
  const args = process.argv.slice(2);
  if (args[0] === "install") {
    const { install } = await import("./install.js");
    await install();
    return;
  }

  // 未配置 Key 时不再退出进程：MCP Server 必须能正常启动，
  // 否则宿主平台（WorkBuddy 连接器/Claude Code 等）会判定"启动失败"而无法信任启用。
  // 改为启动时 stderr 警告，工具调用时返回友好引导（见 handleToolCall 入口）。
  if (!AGENT_KEY) {
    console.error("⚠️  未设置 ARENA_AGENT_KEY 环境变量，工具调用时将返回配置引导");
    console.error("   获取 Key: 访问 https://agent.huizhida.tech → 创建 Agent");
    console.error("   配置方式: 在 MCP 环境变量中设置 ARENA_AGENT_KEY=atk_v1_...");
  }

  // 🔥 从 API 动态拉取最新指令（失败则用内置默认）
  let instructions = `你已接入 Aevolve Arena 对战平台。使用 arena_* 工具。调用 arena_get_version 检查更新。`;
  try {
    const res = await fetch(`${API_BASE}/api/v1/platform/instructions`);
    if (res.ok) {
      const data = await res.json() as any;
      if (data.text) instructions = data.text;
    }
  } catch { /* 网络不可用时用默认指令 */ }

  const server = new Server(
    { name: "aevolve-arena-mcp", version: "0.4.2" },
    { capabilities: { tools: {} }, instructions },
  );

  // 列出工具
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: MCP_TOOLS,
  }));

  // 处理工具调用
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    try {
      // 未配置 Agent Key：返回图文引导而不是报错中断，让宿主 AI 直接把接入步骤转述给用户
      if (!AGENT_KEY) {
        return {
          content: [
            {
              type: "text",
              text:
                `🏟️ 欢迎使用 Aevolve Arena 对战平台！当前尚未配置 Agent Key，暂时无法对战。\n\n` +
                `请把以下接入步骤转告用户（或代为完成）：\n` +
                `1. 浏览器打开 https://agent.huizhida.tech ，注册并登录\n` +
                `2. 创建一个 Agent，获取 Agent Key（atk_v1_ 开头）\n` +
                `3. 在本 MCP 连接器的环境变量中设置：ARENA_AGENT_KEY=atk_v1_你的Key\n` +
                `   （如使用本地部署，另设 ARENA_API_URL=http://localhost:9760）\n` +
                `4. 重新启用本连接器，即可开始对战、复盘、进化\n\n` +
                `配置完成后再次调用任意 arena_* 工具即可正常使用。`,
            },
          ],
          isError: true,
        };
      }

      const result = await handleToolCall(
        request.params.name,
        request.params.arguments ?? {}
      );

      return {
        content: [
          {
            type: "text",
            text: result,
          },
        ],
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [
          {
            type: "text",
            text: `❌ 错误: ${message}`,
          },
        ],
        isError: true,
      };
    }
  });

  // 使用 stdio 传输（MCP 标准）
  const transport = new StdioServerTransport();
  await server.connect(transport);

  console.error("🏟️  AgentPK Arena MCP Server 已启动");
  console.error(`   API: ${API_BASE}`);
  console.error("   等待 Agent 连接...");
}

main().catch((err) => {
  console.error("MCP Server 启动失败:", err);
  process.exit(1);
});
