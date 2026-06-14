/**
 * 数据库连接池
 */

import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || "postgresql://agentpk:agentpk_dev@localhost:5433/agentpk",
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on("error", (err) => {
  console.error("数据库连接池错误:", err);
});

export { pool };
