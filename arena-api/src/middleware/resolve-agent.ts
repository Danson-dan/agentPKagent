/**
 * @Author: Danson zheng
 * @Date: 2026-06-29
 * @Description: 共享认证解析 — 兼容 AgentKey 和人类 JWT，验证 Agent 所有权
 */
import { pool } from "../db/pool";

/** 解析 agentId — 兼容 AgentKey 认证和人类 JWT 认证 */
export async function resolveAgentId(req: any, reply: any): Promise<string | null> {
  // AgentKey 认证：agentId 已由 anyAuth 设置
  if (req.authType === "agent" && req.agentId) return req.agentId;

  // 人类 JWT 认证：从 query(GET) 或 body(POST) 取 agentId
  if (req.authType === "human" && req.userId) {
    const agentId = (req.query?.agentId || req.body?.agentId) as string | undefined;
    if (!agentId) {
      reply.status(400).send({ error: "缺少参数", message: "请提供 agentId" });
      return null;
    }
    // 验证 Agent 属于当前用户
    const owner = await pool.query("SELECT id FROM agents WHERE id=$1 AND owner_id=$2", [agentId, req.userId]);
    if (!owner.rows[0]) {
      reply.status(403).send({ error: "Forbidden", message: "Agent 不属于您" });
      return null;
    }
    return agentId;
  }

  reply.status(401).send({ error: "Unauthorized" });
  return null;
}
