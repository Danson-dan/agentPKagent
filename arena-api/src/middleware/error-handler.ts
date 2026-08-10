/**
 * @Author: Danson zheng
 * @Date: 2026-06-28
 * @Description: 全局错误处理中间件 — 统一错误格式、requestId追踪、未处理异常兜底、DB超时保护
 */

import { FastifyInstance, FastifyError } from "fastify";
import { randomBytes } from "crypto";
import { logger } from "../services/logger";

/** 标准化错误响应格式 */
interface ApiErrorResponse {
  error: string;
  message: string;
  requestId: string;
  details?: unknown;
}

/** 已知业务错误 — 对外暴露 message */
class BusinessError extends Error {
  constructor(
    public statusCode: number,
    public errorCode: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "BusinessError";
  }
}

/**
 * 注册全局错误处理
 * - onRequest: 注入 requestId
 * - setErrorHandler: 统一错误响应格式
 * - setNotFoundHandler: 404 标准化
 */
export function registerErrorHandler(app: FastifyInstance): void {
  // ── 注入 requestId ──
  app.addHook("onRequest", async (request) => {
    request.requestId =
      (request.headers["x-request-id"] as string) ||
      randomBytes(8).toString("hex");
    request.startTime = Date.now();
  });

  // ── 响应日志（记录每个请求的耗时和状态码） ──
  app.addHook("onResponse", async (request, reply) => {
    const req = request;
    const elapsed = Date.now() - (req.startTime || 0);
    if (reply.statusCode >= 400 || elapsed > 1000) {
      logger.warn("API", `请求异常或慢请求`, {
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
        elapsedMs: elapsed,
        requestId: req.requestId!,
      });
    }
  });

  // ── 全局错误处理（兜底所有未捕获异常） ──
  app.setErrorHandler(
    (error: FastifyError | BusinessError | Error, request, reply) => {
      const req = request;

      // Fastify 内置错误（校验失败、JSON解析等）
      if ("validation" in error && (error as FastifyError).validation) {
        const fe = error as FastifyError;
        const statusCode = fe.statusCode || 400;
        const body: ApiErrorResponse = {
          error: "请求参数校验失败",
          message: fe.message,
          requestId: req.requestId!,
          details: fe.validation,
        };
        logger.warn("API", "参数校验失败", {
          method: request.method,
          url: request.url,
          requestId: req.requestId!,
          validation: fe.validation,
        });
        return reply.status(statusCode).send(body);
      }

      // 速率限制错误（已由 @fastify/rate-limit 处理，这里兜底）
      if ("statusCode" in error && (error as { statusCode?: number }).statusCode === 429) {
        return reply.status(429).send({
          error: "请求过于频繁",
          message: error.message || "请稍后重试",
          requestId: req.requestId!,
        });
      }

      // 业务错误 — 已知可控
      if (error instanceof BusinessError) {
        const body: ApiErrorResponse = {
          error: error.errorCode,
          message: error.message,
          requestId: req.requestId!,
          details: error.details,
        };
        logger.warn("API", "业务错误", {
          method: request.method,
          url: request.url,
          requestId: req.requestId!,
          errorCode: error.errorCode,
          message: error.message,
        });
        return reply.status(error.statusCode).send(body);
      }

      // 🔥 未预期异常（兜底） — 数据库崩溃、代码 bug 等
      const statusCode =
        "statusCode" in error ? (error as { statusCode?: number }).statusCode || 500 : 500;
      const body: ApiErrorResponse = {
        error: "内部服务器错误",
        message:
          process.env.NODE_ENV === "production"
            ? "服务暂时不可用，请稍后重试"
            : error.message || "未知错误",
        requestId: req.requestId!,
      };

      logger.error("API", "未处理异常", {
        method: request.method,
        url: request.url,
        requestId: req.requestId!,
        errorName: error.name,
        errorMessage: error.message,
        stack: error.stack?.split("\n").slice(0, 3).join(" | "),
      });

      return reply.status(statusCode).send(body);
    },
  );

  // ── 404 标准化 ──
  app.setNotFoundHandler((request, reply) => {
    const req = request;
    return reply.status(404).send({
      error: "Not Found",
      message: `路由不存在: ${request.method} ${request.url}`,
      requestId: req.requestId!,
    });
  });
}

export { BusinessError };
