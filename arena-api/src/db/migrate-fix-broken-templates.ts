/**
 * @Author: Danson zheng
 * @Date: 2026-08-21
 * @Description: 存量 Agent 坏模板修复脚本。
 *
 * 背景（v0.8.17 向导模板修复的配套）：v0.8.3~v0.8.16 期间向导/API 生成的坦克模板
 * 是 onTurn(state, api) + 虚构 api.moveToward/patrol/fire（引擎要求 function onIdle，
 * 编译必失败），棋类模板带 TypeScript 标注（引擎沙盒执行纯 JS 无法解析）——
 * 用这些模板创建的存量 Agent 全部空操作/崩溃。本脚本把这类坏代码替换为 v0.8.17 正确模板。
 *
 * 识别规则（宁缺勿滥，只修"确定是坏模板产物"的代码）：
 *   - 坦克：compileAgentCode 编译失败 + 含旧模板特征
 *     （api.moveToward / onTurn(state: TankState / onTurn(state, api)）
 *   - 棋类：onTurn 参数名与引擎实际签名不符（旧模板参数全错）
 *   - 其余代码（编译通过的用户代码/进化产物）一律不动
 *
 * 修复方式：为受影响 Agent 新增一个版本（notes 标注 system-fix，保留历史可回滚），
 *   并更新 current_version / game_version 指向新版本。ELO/战绩不受影响。
 *
 * 用法（需 DATABASE_URL 环境变量；生产请在 aevolve-api 容器内执行）：
 *   npx tsx src/db/migrate-fix-broken-templates.ts          # 干跑：只检测 + 打印计划，不写库
 *   npx tsx src/db/migrate-fix-broken-templates.ts --apply  # 执行修复
 */

import { Pool } from "pg";
import { compileAgentCode } from "@aevolve/arena-engine";
import { STRATEGY_TEMPLATES } from "../templates";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("❌ 致命错误: 未设置 DATABASE_URL 环境变量");
  process.exit(1);
}

const APPLY = process.argv.includes("--apply");

// 棋类引擎期望的 onTurn 参数名（与 engine 各游戏 compileBoardAgent 一致）
const BOARD_PARAMS: Record<string, string[]> = {
  gomoku: ["board", "color", "oppColor", "turn"],
  chess: ["board", "color", "oppColor", "fen", "legalMoves"],
  go: ["board", "color", "oppColor", "passCount"],
  bomberman: ["state", "enemyState", "map", "bombs", "frame"],
};

/** 坦克旧模板特征（向导版带 TankState 标注，API 版是裸 onTurn(state, api)） */
function isBrokenTankTemplate(code: string): boolean {
  const hasMarkers =
    code.includes("api.moveToward") ||
    /function\s+onTurn\s*\(\s*state\s*:\s*TankState/.test(code) ||
    /function\s+onTurn\s*\(\s*state\s*,\s*api\s*\)/.test(code);
  return hasMarkers && !compileAgentCode(code).success;
}

/** 提取 onTurn 声明的参数名列表（去 TS 标注），提取失败返回 null */
function extractOnTurnParams(code: string): string[] | null {
  const m = code.match(/function\s+onTurn\s*\(([^)]*)\)/);
  if (!m) return null;
  return m[1]
    .split(",")
    .map((p) => p.trim().split(":")[0].trim())
    .filter(Boolean);
}

/** 棋类：无 onTurn / 参数名与引擎不符 / 带 TS 类型标注（引擎沙盒执行纯 JS，标注即语法错误）=> 坏模板产物 */
function isBrokenBoardTemplate(game: string, code: string): boolean {
  // 参数列表内出现冒号 = TS 类型标注（合法 JS 参数名不可能含冒号）
  const decl = code.match(/function\s+onTurn\s*\(([^)]*)\)/);
  if (!decl) return true;
  if (decl[1].includes(":")) return true;
  const params = extractOnTurnParams(code);
  const expected = BOARD_PARAMS[game];
  if (!expected) return false; // 未收录的游戏不处理
  return JSON.stringify(params) !== JSON.stringify(expected);
}

/** 根据旧模板注释推断坦克流派，保持用户当初的选择；推断不出默认 starRush
 *  向导旧模板用中文注释（击杀流/蹲星流/拉扯流/吃星流），API 旧模板用英文（Aggro/Camper/Kiter） */
function guessTankStyle(code: string): string {
  if (code.includes("击杀流") || code.includes("Aggro")) return "aggro";
  if (code.includes("蹲星流") || code.includes("Camper")) return "camper";
  if (code.includes("拉扯流") || code.includes("Kiter")) return "kiter";
  return "starRush";
}

async function main() {
  const pool = new Pool({ connectionString: DATABASE_URL });
  try {
    await pool.query("SELECT 1");
    console.log(`📦 数据库连接成功（模式: ${APPLY ? "APPLY 真实写库" : "DRY-RUN 只检测"}）\n`);

    // 1. 预检：新模板自身必须能通过引擎沙盒编译（防止拿坏模板去修坏模板）
    for (const [style, code] of Object.entries(STRATEGY_TEMPLATES.tank_battle)) {
      const r = compileAgentCode(code);
      if (!r.success) throw new Error(`新坦克模板 ${style} 编译失败: ${r.error}`);
    }
    console.log("✅ 新坦克模板全部通过沙盒编译预检\n");

    // 2. 拉取所有 Agent 及其最新版本代码
    const { rows } = await pool.query(`
      SELECT a.id, a.name, a.game, a.current_version,
             COALESCE(a.rating, a.elo, 1500)::int AS elo,
             v.code, v.version_number
      FROM agents a
      LEFT JOIN LATERAL (
        SELECT code, version_number FROM versions
        WHERE agent_id = a.id ORDER BY version_number DESC LIMIT 1
      ) v ON true
      ORDER BY a.name
    `);
    console.log(`📋 共 ${rows.length} 个 Agent，开始检测最新版本代码...\n`);

    interface FixPlan {
      agentId: string;
      name: string;
      game: string;
      oldVersion: number;
      elo: number;
      newCode: string;
      reason: string;
    }
    const plans: FixPlan[] = [];

    for (const row of rows) {
      const { id, name, game, code, version_number, elo } = row;
      if (!code) continue; // 无版本代码的 Agent（如 MCP 实时接入型）跳过

      let broken = false;
      let newCode = "";
      let reason = "";

      if (game === "tank_battle") {
        if (isBrokenTankTemplate(code)) {
          broken = true;
          const style = guessTankStyle(code);
          newCode = STRATEGY_TEMPLATES.tank_battle[style];
          reason = `旧 onTurn 模板无法编译，替换为 onIdle ${style} 模板`;
        }
      } else if (BOARD_PARAMS[game]) {
        if (isBrokenBoardTemplate(game, code)) {
          broken = true;
          newCode = STRATEGY_TEMPLATES[game]?.default ?? "";
          reason = `onTurn 签名与引擎不符，替换为 ${game} 正确模板`;
        }
      }

      if (!broken || !newCode) continue;
      plans.push({ agentId: id, name, game, oldVersion: version_number || 0, elo, newCode, reason });
      console.log(`  🔧 ${name} [${game}] v${version_number || 0}: ${reason}`);
    }

    console.log(`\n📊 检测结果: ${plans.length} 个 Agent 需要修复`);
    if (plans.length === 0) {
      console.log("✨ 无需修复");
      return;
    }
    if (!APPLY) {
      console.log("\n⚠️ 当前为 DRY-RUN，未写库。确认无误后加 --apply 执行");
      return;
    }

    // 3. 执行修复：每个 Agent 独立事务（新增版本 + 原子切换 current_version）
    let fixed = 0;
    for (const p of plans) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const newVersion = p.oldVersion + 1;
        await client.query(
          `INSERT INTO versions (agent_id, game, version_number, code, notes, submitted_by, branch, elo_at_submit)
           VALUES ($1, $2, $3, $4, $5, 'system-fix', 'main', $6)`,
          [p.agentId, p.game, newVersion, p.newCode, `存量坏模板修复: ${p.reason}`, p.elo]
        );
        await client.query(
          `UPDATE agents SET current_version = $1, game_version = $1, updated_at = NOW() WHERE id = $2`,
          [newVersion, p.agentId]
        );
        await client.query("COMMIT");
        fixed++;
        console.log(`  ✅ ${p.name}: v${p.oldVersion} → v${newVersion}`);
      } catch (err: any) {
        await client.query("ROLLBACK");
        console.error(`  ❌ ${p.name} 修复失败（已回滚）: ${err.message}`);
      } finally {
        client.release();
      }
    }

    console.log(`\n🎉 完成: ${fixed}/${plans.length} 个 Agent 已修复（旧版本保留，可回滚）`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("❌ 脚本异常:", err);
  process.exit(1);
});
