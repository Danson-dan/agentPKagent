/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 数据库迁移脚本：读取schema.sql自动建表，支持开发和生产环境
 */

/**
 * 数据库迁移脚本
 * 运行: npx tsx src/db/migrate.ts
 */

import { readFileSync } from "fs";
import { join } from "path";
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
    console.log("✅ 数据库连接成功");

    const schemaPath = join(__dirname, "schema.sql");
    const schema = readFileSync(schemaPath, "utf-8");

    console.log("🔧 执行数据库迁移...");
    await pool.query(schema);
    console.log("✅ 数据库迁移完成");

    // 检查表是否创建成功
    const { rows } = await pool.query(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name
    `);
    console.log(`📋 已创建 ${rows.length} 张表:`);
    rows.forEach(r => console.log(`   - ${r.table_name}`));
  } catch (err) {
    console.error("❌ 迁移失败:", err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

migrate();
