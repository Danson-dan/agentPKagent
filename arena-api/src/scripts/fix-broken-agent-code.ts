/**
 * @Author: Danson zheng
 * @Date: 2026-08-21
 * @Description: 存量 Agent 坏代码修复脚本。
 *
 * 背景：v0.8.17 之前，创建向导/generate-strategy 生成的模板签名全部错误——
 *   坦克模板是 onTurn(state, api) + 虚构 API（引擎沙盒要求 function onIdle，编译必失败）；
 *   棋类模板带 TypeScript 标注 + 部分签名错误（Worker 沙盒跑的是 JS，TS 标注直接 SyntaxError）。
 *   用这些模板创建的存量 Agent 全部空操作或直接判负。
 *
 * 修复策略：为受影响 Agent 新增一个版本（新版正确模板），保留旧版本历史可回滚，
 *   并把 agents.current_version 指到新版本。ELO/战绩不动。
 *
 * 识别规则（宁缺勿滥，只修 100% 确定坏掉的代码）：
 *   - tank_battle: 代码不含 "function onIdle"（沙盒硬性要求，不含必编译失败）
 *   - 棋类四款: 不含 "function onTurn" 或含 TS 类型标注（": number"/": [number" 等，JS 沙盒无法解析）
 *   - 用户手写的合法代码不受影响（含 onTurn 且无 TS 标注 → 跳过）
 *
 * 坦克模板按旧模板注释匹配原流派（击杀流→aggro / 蹲星流→camper / 拉扯流→kiter / 其余→starRush）
 *
 * 用法（需 DATABASE_URL 环境变量，生产用容器内执行）：
 *   node dist/scripts/fix-broken-agent-code.js            # 干跑：只检测 + 打印计划，不写库（默认）
 *   node dist/scripts/fix-broken-agent-code.js --apply   # 执行修复（每个 Agent 独立事务）
 */

import * as fs from "fs";
import * as path from "path";
import { Pool } from "pg";

// ============ 参数 ============
const APPLY = process.argv.includes("--apply");

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("❌ 致命错误: 未设置 DATABASE_URL 环境变量");
  process.exit(1);
}

// 棋类游戏 onTurn 参数名（与 isolated-sandbox 各游戏调用一致）
const BOARD_PARAMS: Record<string, string[]> = {
  gomoku: ["board", "color", "oppColor", "turn"],
  bomberman: ["state", "enemyState", "map", "bombs", "frame"],
  chess: ["board", "color", "oppColor", "fen", "legalMoves"],
  go: ["board", "color", "oppColor", "passCount"],
};
const TANK_STYLES = ["starRush", "aggro", "camper", "kiter"];

// ============ 加载新版模板（单一来源：generate-strategy 端点编译产物） ============
function loadTemplates(): Record<string, any> {
  const agentsJs = path.join(__dirname, "../routes/agents.js");
  const src = fs.readFileSync(agentsJs, "utf-8");
  const extract = (name: string): string | null => {
    let m = src.match(new RegExp(name + ":\\s*`([\\s\\S]*?)`\\s*,"));
    if (m) return m[1];
    m = src.match(new RegExp(name + ":[\\s\\S]*?default:\\s*`([\\s\\S]*?)`\\s*,"));
    return m ? m[1] : null;
  };
  const out: Record<string, any> = { tank: {}, board: {} };
  for (const s of TANK_STYLES) {
    const code = extract(s);
    if (!code) throw new Error(`无法从 agents.js 提取坦克模板 ${s}`);
    out.tank[s] = code;
  }
  for (const g of Object.keys(BOARD_PARAMS)) {
    const code = extract(g);
    if (!code) throw new Error(`无法从 agents.js 提取棋类模板 ${g}`);
    out.board[g] = code;
  }
  return out;
}

// ============ 引擎沙盒（用于修复前校验新模板可编译） ============
function resolveEngineDist(): string {
  try {
    return path.join(path.dirname(require.resolve("@aevolve/arena-engine/package.json")), "dist");
  } catch {
    // 本地开发回退：仓库根目录下的 arena-engine
    return path.join(__dirname, "../../../arena-engine/dist");
  }
}

// ============ 坏代码识别 ============
/** TS 类型标注特征（棋类 JS 沙盒无法解析，必失败） */
const TS_ANNOTATION = /:\s*(number|string|boolean|\[number)/;

function detectBroken(game: string, code: string): string | null {
  if (game === "tank_battle") {
    if (!code.includes("function onIdle")) {
      return "坦克代码缺少 function onIdle（沙盒硬性要求，编译必失败）";
    }
    return null;
  }
  if (BOARD_PARAMS[game]) {
    if (!code.includes("function onTurn")) return "缺少 function onTurn";
    if (TS_ANNOTATION.test(code)) return "含 TypeScript 标注，JS 沙盒无法解析";
    if (game === "bomberman" && /\bgrid\b/.test(code)) return "旧模板签名（grid/pos/enemies）";
    if (game === "chess" && /board:\s*string/.test(code)) return "旧模板签名（board: string）";
    return null;
  }
  return null; // 未知游戏不处理
}

/** 坦克按旧模板注释识别原流派，尽量保持用户当初选的风格 */
function pickTankStyle(code: string): string {
  if (code.includes("击杀流")) return "aggro";
  if (code.includes("蹲星流")) return "camper";
  if (code.includes("拉扯流")) return "kiter";
  return "starRush";
}

// ============ 主流程 ============
async function main() {
  const pool = new Pool({ connectionString: DATABASE_URL, max: 2 });
  try {
    await pool.query("SELECT 1");
    console.log("✅ 数据库连接成功");
    console.log(APPLY ? "🔧 模式: APPLY（真实写库）" : "🔍 模式: DRY-RUN（只检测不写库，加 --apply 执行）");

    // 1. 加载新模板并用真实引擎沙盒验证（修复动作的前提）
    const templates = loadTemplates();
    const engineDist = resolveEngineDist();
    const { compileAgentCode } = require(path.join(engineDist, "sandbox.js"));
    const iso = require(path.join(engineDist, "isolated-sandbox.js"));
    for (const s of TANK_STYLES) {
      const r = compileAgentCode(templates.tank[s]);
      if (!r.success) throw new Error(`新坦克模板 ${s} 沙盒编译失败: ${r.error}`);
    }
    for (const g of Object.keys(BOARD_PARAMS)) {
      const r = await iso.compileBoardAgent(templates.board[g], BOARD_PARAMS[g]);
      if (r.success) r.handle.release();
      else throw new Error(`新棋类模板 ${g} 沙盒编译失败: ${r.error}`);
    }
    console.log("✅ 新版模板全部通过引擎沙盒编译验证");

    // 2. 扫描所有 Agent 的最新版本
    const { rows: agents } = await pool.query(`
      SELECT a.id, a.name, a.game, a.elo, a.current_version, v.code, v.version_number
      FROM agents a
      LEFT JOIN LATERAL (
        SELECT code, version_number FROM versions
        WHERE agent_id = a.id ORDER BY version_number DESC LIMIT 1
      ) v ON true
      ORDER BY a.created_at
    `);
    console.log(`📋 共 ${agents.length} 个 Agent，逐个检测最新版本...`);

    const broken: any[] = [];
    let healthy = 0, noCode = 0, unknownGame = 0;
    for (const a of agents) {
      if (!a.code) { noCode++; continue; }
      if (a.game !== "tank_battle" && !BOARD_PARAMS[a.game]) {
        unknownGame++;
        console.log(`   ⏭  ${a.name} [${a.game}] 未知游戏，跳过`);
        continue;
      }
      const reason = detectBroken(a.game, a.code);
      if (!reason) { healthy++; continue; }
      const style = a.game === "tank_battle" ? pickTankStyle(a.code) : "default";
      broken.push({ ...a, reason, style });
      console.log(`   🐛 ${a.name} [${a.game} v${a.version_number}] ${reason} → 拟替换为 ${a.game === "tank_battle" ? style : "default"} 模板`);
    }
    console.log(`\n📊 检测结果: 坏代码 ${broken.length} / 健康 ${healthy} / 无代码 ${noCode} / 未知游戏 ${unknownGame}`);
    if (broken.length === 0) {
      console.log("✨ 没有需要修复的 Agent");
      return;
    }

    if (!APPLY) {
      console.log("\n⚠️ DRY-RUN 结束，未写库。确认无误后加 --apply 执行修复");
      return;
    }

    // 3. 逐个修复（每 Agent 独立事务，互不影响）
    let fixed = 0, failed = 0;
    for (const a of broken) {
      const client = await pool.connect();
      try {
        const newCode = a.game === "tank_battle" ? templates.tank[a.style] : templates.board[a.game];
        await client.query("BEGIN");
        const nextVer = await client.query(
          "SELECT COALESCE(MAX(version_number), 0) + 1 AS n FROM versions WHERE agent_id = $1",
          [a.id],
        );
        const versionNumber = nextVer.rows[0].n;
        await client.query(
          `INSERT INTO versions (agent_id, version_number, code, notes, submitted_by, branch, elo_at_submit)
           VALUES ($1, $2, $3, $4, $5, 'main', $6)`,
          [a.id, versionNumber, newCode,
            `系统修复: 旧向导模板签名错误无法运行(${a.reason})，自动替换为 v0.8.17 新版模板`,
            "WizardFix", Number(a.elo) || 1000],
        );
        await client.query(
          "UPDATE agents SET current_version = $2, updated_at = NOW() WHERE id = $1",
          [a.id, versionNumber],
        );
        await client.query("COMMIT");
        fixed++;
        console.log(`   ✅ ${a.name} v${a.version_number} → v${versionNumber}`);
      } catch (err: any) {
        await client.query("ROLLBACK");
        failed++;
        console.error(`   ❌ ${a.name} 修复失败: ${err.message}`);
      } finally {
        client.release();
      }
    }
    console.log(`\n🎉 修复完成: 成功 ${fixed} / 失败 ${failed}`);
    if (failed > 0) process.exit(1);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("❌ 脚本异常:", err);
  process.exit(1);
});
