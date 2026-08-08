/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 认证中间件：JWT人类认证、AgentKey认证、anyAuth双模认证、AgentKey生成与哈希
 */

/**
 * 认证中间件
 * - JWT 认证（人类用户）
 * - Agent Key 认证（AI Agent）
 */

import { FastifyRequest, FastifyReply } from "fastify";
import { createHash, createCipheriv, createDecipheriv, randomBytes, randomInt } from "crypto";
import { logger } from "../services/logger";

// AES 加密密钥 — 必须独立于 JWT_SECRET，不可回落，否则无法独立轮换
const AGENT_KEY_SECRET = process.env.AGENT_KEY_SECRET;
function getEncKey(): Buffer {
  if (!AGENT_KEY_SECRET) {
    throw new Error("未设置 AGENT_KEY_SECRET 环境变量（必须独立于 JWT_SECRET，不可回落）");
  }
  return createHash("sha256").update(AGENT_KEY_SECRET).digest();
}

/** 加密 Agent Key — AES-256-GCM（带认证标签） */
export function encryptKey(plaintext: string): string {
  const key = getEncKey();
  const iv = randomBytes(16);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // 格式: iv:authTag:encrypted (hex) — GCM格式含认证标签
  return iv.toString("hex") + ":" + authTag.toString("hex") + ":" + encrypted.toString("hex");
}

/** 解密 Agent Key — 兼容 CBC(旧) 和 GCM(新) */
export function decryptKey(ciphertext: string): string {
  const key = getEncKey();
  const parts = ciphertext.split(":");
  if (parts.length === 3) {
    // GCM 格式: iv:authTag:encrypted
    const iv = Buffer.from(parts[0], "hex");
    const authTag = Buffer.from(parts[1], "hex");
    const encrypted = Buffer.from(parts[2], "hex");
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  }
  // 旧 CBC 格式: iv:encrypted (向后兼容)
  const iv = Buffer.from(parts[0], "hex");
  const encrypted = Buffer.from(parts[1], "hex");
  const decipher = createDecipheriv("aes-256-cbc", key, iv);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

/**
 * JWT 认证（人类用户）
 */
export async function humanAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  try {
    await request.jwtVerify();
    request.userId = (request.user as any).id;
    request.authType = "human";
    logger.info("Auth", "JWT认证成功", { userId: request.userId });
  } catch (err) {
    logger.warn("Auth", "JWT认证失败", { error: (err as Error).message });
    reply.status(401).send({ error: "Unauthorized", message: "无效或过期的 JWT Token" });
  }
}

/**
 * Agent Key 认证（AI Agent）
 */
export async function agentAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    reply.status(401).send({ error: "Unauthorized", message: "缺少 Agent Key" });
    return;
  }

  const agentKey = authHeader.slice(7);
  const keyHash = hashAgentKey(agentKey);

  try {
    // 从数据库查询 Agent
    const { pool } = await import("../db/pool");
    const result = await pool.query(
      "SELECT id, owner_id, status FROM agents WHERE agent_key_hash = $1",
      [keyHash]
    );

    if (result.rows.length === 0) {
      // 🔒 日志只记哈希前缀（不可逆），不记 Agent Key 明文片段
      logger.warn("Auth", "Agent Key 认证失败", { keyHashPrefix: keyHash.slice(0, 8) });
      reply.status(401).send({ error: "Unauthorized", message: "无效的 Agent Key" });
      return;
    }

    const agent = result.rows[0];
    if (agent.status === "suspended") {
      logger.warn("Auth", "Agent 已暂停，拒绝访问", { agentId: agent.id });
      reply.status(403).send({ error: "Forbidden", message: "Agent 已被暂停" });
      return;
    }

    request.agentId = agent.id;
    request.userId = agent.owner_id;
    request.authType = "agent";
    logger.info("Auth", "Agent Key 认证成功", { agentId: agent.id });
  } catch (err) {
    // 🔒 DB 异常不抛未处理错误（否则被全局兜底返回 500 且记录堆栈），改返回 503 避免致命中断
    logger.error("Auth", "Agent Key 认证查询失败", { error: (err as Error).message });
    reply.status(503).send({ error: "Service Unavailable", message: "认证服务暂时不可用" });
  }
}

/**
 * 人类或 Agent 均可（用于某些读取操作）
 */
export async function anyAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    reply.status(401).send({ error: "Unauthorized" });
    return;
  }

  const token = authHeader.slice(7);

  // 先尝试 JWT
  try {
    await request.jwtVerify();
    request.userId = (request.user as any).id;
    request.authType = "human";
    return;
  } catch {
    // JWT 失败，尝试 Agent Key
  }

  // 尝试 Agent Key
  try {
    const keyHash = hashAgentKey(token);
    const { pool } = await import("../db/pool");
    const result = await pool.query(
      "SELECT id, owner_id, status FROM agents WHERE agent_key_hash = $1",
      [keyHash]
    );

    if (result.rows.length > 0 && result.rows[0].status !== "suspended") {
      request.agentId = result.rows[0].id;
      request.userId = result.rows[0].owner_id;
      request.authType = "agent";
      return;
    }
  } catch (err) {
    // 🔒 DB 异常：JWT 已失败，Agent Key 查询也失败，返回 503 避免致命中断
    logger.error("Auth", "anyAuth Agent Key 查询失败", { error: (err as Error).message });
    reply.status(503).send({ error: "Service Unavailable", message: "认证服务暂时不可用" });
    return;
  }

  reply.status(401).send({ error: "Unauthorized", message: "认证失败" });
}

/**
 * 可选认证 — 有 token 就解析，没有就当游客
 * 用于排行榜、回放、山丘状态等公开读取端点
 */
export async function optionalAuth(
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    request.authType = "guest";
    logger.info("Auth", "游客访问（无凭证）");
    return;
  }

  const token = authHeader.slice(7);

  // 先尝试 JWT
  try {
    await request.jwtVerify();
    request.userId = (request.user as any).id;
    request.authType = "human";
    return;
  } catch {
    // JWT 失败，尝试 Agent Key
  }

  // 尝试 Agent Key
  try {
    const keyHash = hashAgentKey(token);
    const { pool } = await import("../db/pool");
    const result = await pool.query(
      "SELECT id, owner_id, status FROM agents WHERE agent_key_hash = $1",
      [keyHash]
    );

    if (result.rows.length > 0 && result.rows[0].status !== "suspended") {
      request.agentId = result.rows[0].id;
      request.userId = result.rows[0].owner_id;
      request.authType = "agent";
      return;
    }
  } catch {
    // DB 或哈希失败 → 静默降级为游客，不阻断请求
  }

  // token 无效或解析失败，降级为游客（不拒绝请求）
  request.authType = "guest";
}

/**
 * 生成 Agent Key
 */
export function generateAgentKey(agentId: string): string {
  const prefix = "atk_v1_";
  const chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const random = Array.from({ length: 32 }, () => chars[randomInt(0, 62)]).join("");
  return prefix + random;
}

/**
 * 对 Agent Key 进行哈希（存储用）
 */
export function hashAgentKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}
