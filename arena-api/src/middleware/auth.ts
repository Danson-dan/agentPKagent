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
import { createHash, createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ENC_KEY = process.env.JWT_SECRET || "aevolve-dev-key-32chr!!";
// 用 SHA-256 派生 32字节 AES-256 密钥
function getEncKey(): Buffer { return createHash("sha256").update(ENC_KEY).digest(); }

/** 加密 Agent Key（用于存储，可解密找回） */
export function encryptKey(plaintext: string): string {
  const key = getEncKey();
  const iv = randomBytes(16);
  const cipher = createCipheriv("aes-256-cbc", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return iv.toString("hex") + ":" + encrypted.toString("hex");
}

/** 解密 Agent Key */
export function decryptKey(ciphertext: string): string {
  const key = getEncKey();
  const [ivHex, encHex] = ciphertext.split(":");
  const iv = Buffer.from(ivHex, "hex");
  const encrypted = Buffer.from(encHex, "hex");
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
  } catch (err) {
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

  // 从数据库查询 Agent
  const { pool } = await import("../db/pool");
  const result = await pool.query(
    "SELECT id, owner_id, status FROM agents WHERE agent_key_hash = $1",
    [keyHash]
  );

  if (result.rows.length === 0) {
    reply.status(401).send({ error: "Unauthorized", message: "无效的 Agent Key" });
    return;
  }

  const agent = result.rows[0];
  if (agent.status === "suspended") {
    reply.status(403).send({ error: "Forbidden", message: "Agent 已被暂停" });
    return;
  }

  request.agentId = agent.id;
  request.userId = agent.owner_id;
  request.authType = "agent";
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

  reply.status(401).send({ error: "Unauthorized", message: "认证失败" });
}

/**
 * 生成 Agent Key
 */
export function generateAgentKey(agentId: string): string {
  const prefix = "atk_v1_";
  const random = Array.from({ length: 32 }, () =>
    "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"[
      Math.floor(Math.random() * 62)
    ]
  ).join("");
  return prefix + random;
}

/**
 * 对 Agent Key 进行哈希（存储用）
 */
export function hashAgentKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}
