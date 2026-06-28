/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Update: 2026-06-28 — 加 statement_timeout 防慢查询阻塞连接池
 * @Description: PostgreSQL连接池：pg Pool配置，最大20连接，查询10秒超时，连接5秒超时
 */

/**
 * 数据库连接池
 */

import { Pool } from "pg";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("❌ 致命错误: 未设置 DATABASE_URL 环境变量");
  console.error("   格式: postgresql://user:password@host:port/database");
  process.exit(1);
}

const DB_STATEMENT_TIMEOUT_MS = parseInt(
  process.env.DB_STATEMENT_TIMEOUT_MS || "10000",
);

const pool = new Pool({
  connectionString: DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

// 🔥 每个新连接自动设置查询超时（10秒），防止慢查询永久占用连接
pool.on("connect", async (client) => {
  try {
    await client.query(`SET statement_timeout = '${DB_STATEMENT_TIMEOUT_MS}ms'`);
    await client.query("SET idle_in_transaction_session_timeout = '30s'");
  } catch (err) {
    console.error("设置连接参数失败:", err);
  }
});

pool.on("error", (err) => {
  console.error("数据库连接池错误:", err);
});

// 🔥 连接池健康检查：每30秒检测一次，告警过载
setInterval(() => {
  const stats = {
    total: pool.totalCount,
    idle: pool.idleCount,
    waiting: pool.waitingCount,
  };
  if (stats.waiting > 10) {
    console.warn("⚠️ 数据库连接池过载", stats);
  }
}, 30000);

export { pool };
