/**
 * @Author: Danson zheng
 * @Date: 2026-06-23
 * @Description: 标准化API错误响应格式 — 统一所有路由的错误返回形状
 */

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

/** 标准化错误响应构建器 */
function err(code: string, message: string, details?: unknown): ApiError {
  return { error: { code, message, ...(details ? { details } : {}) } };
}

// ── 常用错误工厂 ──

export const Errors = {
  badRequest:     (msg: string, details?: unknown) => err("BAD_REQUEST", msg, details),
  unauthorized:   (msg = "未登录或Token无效")        => err("UNAUTHORIZED", msg),
  forbidden:      (msg = "权限不足")                 => err("FORBIDDEN", msg),
  notFound:       (msg = "资源不存在")               => err("NOT_FOUND", msg),
  conflict:       (msg: string)                     => err("CONFLICT", msg),
  tooMany:        (msg = "请求过于频繁")             => err("TOO_MANY_REQUESTS", msg),
  internal:       (msg = "服务器内部错误")           => err("INTERNAL_ERROR", msg),
  validation:     (msg: string, details?: unknown)   => err("VALIDATION_ERROR", msg, details),
};
