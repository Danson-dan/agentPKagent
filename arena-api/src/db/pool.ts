/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: PostgreSQL连接池：pg Pool配置，最大20连接，30秒超时
 */

/**
 * 数据库连接池
 */

import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || "postgresql://agentark:agentark_dev@localhost:5433/agentark",
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on("error", (err) => {
  console.error("数据库连接池错误:", err);
});

export { pool };
