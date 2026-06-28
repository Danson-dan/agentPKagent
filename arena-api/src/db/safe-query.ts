/**
 * @Author: Danson zheng
 * @Date: 2026-06-28
 * @Description: 安全数据库查询工具 — 封装 pool.query，统一错误处理、查询日志、慢查询告警
 */

import { pool } from "./pool";
import { logger } from "../services/logger";
import { BusinessError } from "../middleware/error-handler";

/** 查询选项 */
interface QueryOptions {
  /** 业务标签，用于日志 */
  label?: string;
  /** 查询超时覆盖（ms），默认用数据库全局设定 */
  timeoutMs?: number;
}

/**
 * 安全查询 — 捕获DB错误并转为业务错误
 *
 * 用法:
 *   const result = await safeQuery("SELECT ...", [param1], { label: "获取Agent" });
 *
 * 替代裸 pool.query，确保所有 DB 错误都有中文提示和 request 追踪。
 */
export async function safeQuery(
  text: string,
  params?: unknown[],
  opts?: QueryOptions,
) {
  const label = opts?.label || "DB查询";
  const startTime = Date.now();

  try {
    const result = await pool.query(text, params);
    const elapsed = Date.now() - startTime;

    // 慢查询告警（> 2秒）
    if (elapsed > 2000) {
      logger.warn("DB", `慢查询: ${label}`, {
        elapsedMs: elapsed,
        queryPreview: text.slice(0, 150),
        paramCount: params?.length || 0,
      });
    }

    return result;
  } catch (err: any) {
    const elapsed = Date.now() - startTime;
    const isTimeout =
      err.message?.includes("statement_timeout") ||
      err.message?.includes("timeout") ||
      err.code === "57014";

    logger.error("DB", `查询失败: ${label}`, {
      elapsedMs: elapsed,
      errorCode: err.code,
      errorMessage: err.message,
      queryPreview: text.slice(0, 150),
      isTimeout,
    });

    // DB 超时 → 503（服务暂时不可用）
    if (isTimeout) {
      throw new BusinessError(
        503,
        "数据库查询超时",
        "服务繁忙，请稍后重试",
        { label, elapsedMs: elapsed },
      );
    }

    // 连接耗尽 → 503
    if (
      err.message?.includes("no available connections") ||
      err.message?.includes("too many clients")
    ) {
      throw new BusinessError(
        503,
        "数据库连接池耗尽",
        "服务繁忙，请稍后重试",
        { label },
      );
    }

    // 其他 DB 错误 → 500（内部错误，不泄露 SQL 细节）
    throw new BusinessError(
      500,
      "数据库查询失败",
      process.env.NODE_ENV === "production" ? "服务暂时不可用" : `DB错误: ${err.message}`,
      { label, errorCode: err.code },
    );
  }
}

/**
 * 安全事务 — 封装 client.query 的错误处理
 *
 * 用法:
 *   await safeTransaction(async (client) => {
 *     await client.query("INSERT ...");
 *     await client.query("UPDATE ...");
 *   }, { label: "PVE结算" });
 */
export async function safeTransaction(
  fn: (client: any) => Promise<void>,
  opts?: QueryOptions,
) {
  const label = opts?.label || "DB事务";
  const client = await pool.connect();
  const startTime = Date.now();

  try {
    await client.query("BEGIN");
    await fn(client);
    await client.query("COMMIT");
  } catch (err: any) {
    await client.query("ROLLBACK").catch(() => {});

    const elapsed = Date.now() - startTime;
    logger.error("DB", `事务失败: ${label}`, {
      elapsedMs: elapsed,
      errorCode: err.code,
      errorMessage: err.message,
    });

    // 如果是 BusinessError，直接抛出
    if (err instanceof BusinessError) throw err;

    throw new BusinessError(
      500,
      "数据库事务失败",
      process.env.NODE_ENV === "production"
        ? "服务暂时不可用"
        : `事务错误: ${err.message}`,
      { label },
    );
  } finally {
    client.release();
  }
}
