/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: PostgreSQL连接池：pg Pool配置，最大20连接，30秒超时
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

const pool = new Pool({
  connectionString: DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on("error", (err) => {
  console.error("数据库连接池错误:", err);
});

export { pool };
