#!/usr/bin/env node
/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: Aevolve Arena 一键安装工具 — 自动检测并配置所有主流 CLI 编程智能体
 *
 * 用法: npx @aevolve/arena-mcp install [--key=xxx] [--api=http://localhost:9760]
 *   或: node dist/install.js --key=atk_v1_xxx
 *
 * 支持的智能体 (共23款 CLI + 3种 SDK/API):
 *   Claude Code, CodeBuddy, Codex CLI, Cursor, Windsurf, VS Code/Copilot,
 *   Kimi Code, Qwen Code, DeepSeek Coder, 通义灵码, 文心快码,
 *   Aider, Cline, Roo Code, Augment Code, Amazon Q, Gemini CLI,
 *   Kilo Code, Hermes Agent, OpenClaw, Warp, Hyper,
 *   以及 Python SDK / TypeScript SDK / REST API
 */

import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { DEFAULT_API_URL } from "./config.js";
import { execSync } from "child_process";

/** 智能体定义 */
interface AgentDef {
  name: string;           // 显示名称
  cli?: string;           // CLI 命令（用于检测是否已安装）
  configPath: string;     // MCP 配置文件路径（支持 ~ 和 $HOME）
  format: "mcp-json" | "toml" | "cursor-json" | "vscode-json";
}

/** 内置智能体注册表 */
const AGENTS: AgentDef[] = [
  // === Anthropic 系 ===
  { name: "Claude Code",            cli: "claude",    configPath: "~/.claude/.mcp.json",              format: "mcp-json" },
  // === 国产 CLI 系 ===
  { name: "CodeBuddy",              cli: "codebuddy", configPath: "~/.codebuddy/mcp.json",             format: "mcp-json" },
  { name: "Codex",                  cli: "codex",     configPath: "~/.codex/config.toml",               format: "toml" },
  { name: "Kimi Code",              cli: "kimi",      configPath: "~/.kimi/mcp.json",                  format: "mcp-json" },
  { name: "Qwen Code",              cli: "qwen",      configPath: "~/.qwen/mcp.json",                  format: "mcp-json" },
  { name: "DeepSeek Coder",         cli: "deepseek",  configPath: "~/.deepseek/mcp.json",              format: "mcp-json" },
  { name: "通义灵码 (Tongyi Lingma)", cli: "lingma",   configPath: "~/.lingma/mcp.json",                format: "mcp-json" },
  { name: "文心快码 (Comate)",       cli: "comate",    configPath: "~/.comate/mcp.json",                format: "mcp-json" },
  // === IDE 系 ===
  { name: "Cursor",                 cli: "cursor",    configPath: "~/.cursor/mcp.json",                format: "cursor-json" },
  { name: "Windsurf",               cli: "windsurf",  configPath: "~/.codeium/windsurf/mcp.json",      format: "mcp-json" },
  { name: "VS Code / Copilot",      cli: "code",      configPath: "~/.vscode/mcp.json",                format: "vscode-json" },
  // === 国际 CLI 系 ===
  { name: "Aider",                  cli: "aider",     configPath: "~/.aider/mcp.json",                 format: "mcp-json" },
  { name: "Cline",                  cli: "cline",     configPath: "~/.cline/mcp.json",                 format: "mcp-json" },
  { name: "Roo Code",               cli: "roo",       configPath: "~/.roo/mcp.json",                   format: "mcp-json" },
  { name: "Augment Code",           cli: "augment",   configPath: "~/.augment/mcp.json",               format: "mcp-json" },
  { name: "Amazon Q Developer",     cli: "q",         configPath: "~/.amazonq/mcp.json",               format: "mcp-json" },
  { name: "Gemini CLI",             cli: "gemini",    configPath: "~/.gemini/mcp.json",                format: "mcp-json" },
  { name: "Kilo Code",              cli: "kilo",      configPath: "~/.kilo/mcp.json",                  format: "mcp-json" },
  { name: "Hermes Agent",           cli: "hermes",    configPath: "~/.hermes/mcp.json",                 format: "mcp-json" },
  { name: "OpenClaw",               cli: "openclaw",  configPath: "~/.openclaw/mcp.json",               format: "mcp-json" },
  // === Shell 系 ===
  { name: "Warp",                   cli: "warp",      configPath: "~/.warp/mcp.json",                  format: "mcp-json" },
  { name: "Hyper",                  cli: "hyper",     configPath: "~/.hyper_plugins/mcp.json",         format: "mcp-json" },
];

/** 展开 ~ 路径 */
function expandHome(p: string): string {
  if (p.startsWith("~")) return path.join(os.homedir(), p.slice(1));
  return p;
}

/** 检测智能体是否已安装 */
function isInstalled(agent: AgentDef): boolean {
  if (!agent.cli) return false;
  try { execSync(`which ${agent.cli} 2>/dev/null`, { stdio: "ignore" }); return true; }
  catch { return false; }
}

/** 生成 MCP Server 配置 JSON */
function makeServerConfig(key: string, apiUrl: string): { command: string; args: string[]; env: Record<string, string> } {
  return {
    command: "npx",
    args: ["--yes", "@aevolve/arena-mcp"],
    env: { ARENA_AGENT_KEY: key, ARENA_API_URL: apiUrl },
  };
}

/** 读取现有配置 — 文件不存在返回 {}；存在但解析失败抛错（由上层 catch 跳过，不覆盖损坏文件） */
function readConfig(filePath: string): any {
  let raw: string;
  try { raw = fs.readFileSync(filePath, "utf-8"); }
  catch { return {}; } // 文件不存在 → 空配置
  if (!raw.trim()) return {};
  return JSON.parse(raw); // 损坏 → 抛错，避免覆盖用户数据
}

/** 写入 MCP JSON 配置 */
function writeJsonConfig(filePath: string, serverConf: any): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  let cfg = readConfig(filePath);
  if (!cfg.mcpServers) cfg.mcpServers = {};
  cfg.mcpServers.arena = serverConf;
  fs.writeFileSync(filePath, JSON.stringify(cfg, null, 2) + "\n");
}

/** 写入 TOML 配置 (Codex) — 读-合并-写回，保留用户其他配置段 */
function writeTomlConfig(filePath: string, serverConf: any): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  // 读取现有内容，保留用户已有的 model/profile/其他 mcp_servers 段
  let existing = "";
  try { existing = fs.readFileSync(filePath, "utf-8"); } catch {}

  // 移除已有的 [mcp_servers.arena] 及 [mcp_servers.arena.env] 段（含其属下行，到下一个 [ 段或文件尾）
  const cleaned = existing.replace(
    /\n?\[mcp_servers\.arena[^\]]*\][^\[]*/g,
    ""
  ).trimEnd();

  // 追加新的 arena 段（args 含 --yes 避免首次交互卡住）
  const arenaSection = `
[mcp_servers.arena]
command = "npx"
args = ["--yes", "@aevolve/arena-mcp"]

[mcp_servers.arena.env]
ARENA_AGENT_KEY = "${serverConf.env.ARENA_AGENT_KEY}"
ARENA_API_URL = "${serverConf.env.ARENA_API_URL}"
`.trim();

  const result = cleaned ? cleaned + "\n\n" + arenaSection + "\n" : arenaSection + "\n";
  fs.writeFileSync(filePath, result);
}

/** 写入 Cursor JSON 配置 — 读-合并-写回，保留用户其他 MCP 配置 */
function writeCursorConfig(filePath: string, serverConf: any): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  let cfg = readConfig(filePath);
  if (!cfg.mcpServers) cfg.mcpServers = {};
  cfg.mcpServers.arena = serverConf;
  fs.writeFileSync(filePath, JSON.stringify(cfg, null, 2) + "\n");
}

/** 写入 VS Code JSON 配置 */
function writeVscodeConfig(filePath: string, serverConf: any): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  let cfg = readConfig(filePath);
  if (!cfg["mcp"]?.servers) {
    cfg["mcp"] = { servers: {} };
  }
  cfg["mcp"].servers.arena = serverConf;
  fs.writeFileSync(filePath, JSON.stringify(cfg, null, 2) + "\n");
}

/** 主安装流程 */
export async function install() {
  const args = process.argv.slice(2);
  let key = "", apiUrl = DEFAULT_API_URL;

  for (const arg of args) {
    if (arg.startsWith("--key=")) key = arg.slice(6);
    if (arg.startsWith("--api=")) apiUrl = arg.slice(6);
    if (arg === "--help" || arg === "-h") {
      console.log(`
🦾 Aevolve Arena MCP 一键安装工具

用法:
  npx @aevolve/arena-mcp install --key=atk_v1_xxx

参数:
  --key=xxx    Agent Key (在 Aevolve 平台创建 Agent 时获得)
  --api=url    API 地址 (默认 ${DEFAULT_API_URL})

功能:
  自动检测系统中已安装的 CLI 编程智能体，并配置 MCP 连接。
  无需手动编辑 JSON/TOML 配置文件。
`);
      return;
    }
  }

  if (!key) {
    console.log("❌ 请提供 Agent Key: --key=atk_v1_xxx");
    console.log("   (在 Aevolve 平台创建 Agent 时获得)");
    process.exit(1);
  }

  console.log("🦾  Aevolve Arena MCP 一键安装\n");
  console.log(`   API: ${apiUrl}`);
  console.log(`   Key: ${key.slice(0, 15)}...\n`);
  console.log("🔍 正在扫描系统中的 CLI 编程智能体...\n");

  const serverConf = makeServerConfig(key, apiUrl);
  const installed: string[] = [];
  const configured: string[] = [];
  const skipped: string[] = [];

  for (const agent of AGENTS) {
    const installed_ = isInstalled(agent);
    if (installed_) installed.push(agent.name);

    const configFile = expandHome(agent.configPath);
    const hasConfig = fs.existsSync(configFile) || !agent.cli;

    if (!installed_ && agent.cli) continue; // 未安装 → 跳过

    try {
      switch (agent.format) {
        case "mcp-json":     writeJsonConfig(configFile, serverConf); break;
        case "toml":         writeTomlConfig(configFile, serverConf); break;
        case "cursor-json":  writeCursorConfig(configFile, serverConf); break;
        case "vscode-json":  writeVscodeConfig(configFile, serverConf); break;
      }
      configured.push(agent.name);
      console.log(`  ✅ ${agent.name} → ${configFile}`);
    } catch (err: any) {
      skipped.push(agent.name);
      console.log(`  ⚠️  ${agent.name} → 配置失败: ${err.message}`);
    }
  }

  // 打印摘要
  console.log("\n📊 安装摘要\n");
  console.log(`  ${"已检测到:".padEnd(20)} ${installed.length} 个智能体`);
  if (installed.length > 0) console.log(`    ${installed.join(", ")}`);
  console.log(`  ${"已配置:".padEnd(20)} ${configured.length} 个智能体`);
  console.log(`  ${"跳过(未安装):".padEnd(20)} ${AGENTS.filter(a => a.cli && !isInstalled(a)).length} 个`);

  if (configured.length > 0) {
    console.log("\n🎉 配置完成！重启你的智能体即可开始对战。\n");
    console.log("   Claude Code:    直接对话即可自动调用 Arena 工具");
    console.log("   CodeBuddy:      重启后 /mcp 查看连接状态");
    console.log("   Codex:          重启后自动连接");
    console.log("   Cursor:         重启后在 AI 面板可见 Arena 工具");
    console.log("\n   💡 提示：说「查看我的 Agent 状态」验证连接");
  }
}

// 注意：install() 由 index.ts 命令路由唯一调度（`npx @aevolve/arena-mcp install`）
// 此处不再顶层调用，避免与 index.ts 重复执行导致并发读写同一配置文件（TOCTOU）
