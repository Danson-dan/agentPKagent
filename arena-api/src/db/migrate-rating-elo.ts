/**
 * @Author: Danson zheng
 * @Date: 2026-07-03
 * @Description: rating/elo 双列统一迁移脚本 — 统一到 Glicko-2 rating 列，elo 降级为兼容字段
 *
 * 运行: npx tsx src/db/migrate-rating-elo.ts  (需设置 DATABASE_URL)
 *
 * 背景：
 *   - 旧逻辑真实对战只更新 rating（Glicko-2），elo 列从未更新（恒为初始1000）
 *   - 山丘之王只更新 elo，不更新 rating
 *   - 导致匹配/段位成就/快照全部失真（用 elo 判断，但 elo 永远≈1000）
 *   修复后：rating 为唯一真实评分，elo 同步为 rating 值作过渡兼容
 */

import { Pool } from "pg";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("❌ 致命错误: 未设置 DATABASE_URL 环境变量");
  process.exit(1);
}

async function migrate() {
  const pool = new Pool({ connectionString: DATABASE_URL });

  try {
    console.log("📦 连接数据库...");
    await pool.query("SELECT 1");
    console.log("✅ 数据库连接成功\n");

    // 1. 回填 rating：仅被山丘改过 elo（elo≠1000/1500）但 rating 仍是初始值 1500 的 Agent
    //    把山丘的 elo 调整迁移到 rating（保留历史调整）
    const r1 = await pool.query(
      `UPDATE agents SET rating = elo
       WHERE rating = 1500 AND elo IS NOT NULL AND elo NOT IN (1000, 1500)`
    );
    console.log(`✅ 步骤1 — 回填 rating（山丘 elo 迁移）: ${r1.rowCount} 行`);

    // 2. rating 为 NULL 的兜底
    const r2 = await pool.query(
      "UPDATE agents SET rating = COALESCE(rating, elo, 1500) WHERE rating IS NULL"
    );
    console.log(`✅ 步骤2 — rating NULL 兜底: ${r2.rowCount} 行`);

    // 3. 同步 elo 列到 rating 值（过渡期兼容仍在读 elo 的旧路径）
    const r3 = await pool.query(
      "UPDATE agents SET elo = rating WHERE rating IS NOT NULL AND elo IS DISTINCT FROM rating"
    );
    console.log(`✅ 步骤3 — 同步 elo ← rating（过渡兼容）: ${r3.rowCount} 行`);

    // 4. 按 rating 重算段位（rank_tier）
    const r4 = await pool.query(`
      UPDATE agents SET rank_tier = CASE
        WHEN rating >= 2300 THEN 'spiritSevering'
        WHEN rating >= 2000 THEN 'nascentSoul'
        WHEN rating >= 1700 THEN 'goldenCore'
        WHEN rating >= 1400 THEN 'foundation'
        WHEN rating >= 1100 THEN 'qiCondensation'
        ELSE 'mortal'
      END
      WHERE rating IS NOT NULL
    `);
    console.log(`✅ 步骤4 — 按 rating 重算段位: ${r4.rowCount} 行`);

    // 5. 校验：统计 rating/elo 一致性
    const check = await pool.query(
      "SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE elo = rating) as consistent FROM agents"
    );
    console.log(`\n📊 校验: ${check.rows[0].consistent}/${check.rows[0].total} Agent 的 elo 与 rating 一致`);

    console.log("\n🎉 rating/elo 统一迁移完成");
    console.log("   新代码读用 COALESCE(rating, elo, 1500)，写统一 rating");
    console.log("   elo 列保留作过渡兼容，后续可废弃");
  } catch (err) {
    console.error("❌ 迁移失败:", err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

migrate();
