/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 认证路由：用户注册(Zod校验)、登录(JWT签发)、获取当前用户信息
 */

/**
 * 认证路由 — 用户注册/登录
 */
import { FastifyInstance } from "fastify";
import { z } from "zod";
import { safeQuery } from "../db/safe-query";
import bcrypt from "bcryptjs";
import { logEvent } from "../services/logger";

const registerSchema = z.object({
  username: z.string().min(2).max(50),
  email: z.string().email().max(255),
  password: z.string().min(8, "密码至少8位").max(100)
    .refine(p => /[A-Z]/.test(p), "密码需包含至少一个大写字母")
    .refine(p => /[a-z]/.test(p), "密码需包含至少一个小写字母")
    .refine(p => /[0-9]/.test(p), "密码需包含至少一个数字"),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

export async function authRoutes(app: FastifyInstance): Promise<void> {
  /**
   * POST /api/v1/auth/register
   * 注册新用户
   */
  app.post("/api/v1/auth/register", {
    // 🔒 注册独立限流：防用户名/邮箱枚举与批量注册
    config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const body = registerSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    const { username, email, password } = body.data;

    // 检查重复
    const existing = await safeQuery(
      "SELECT id FROM users WHERE email = $1 OR username = $2",
      [email, username]
    );
    if (existing.rows.length > 0) {
      // 🔒 防枚举：不明确告知是用户名还是邮箱已存在
      return reply.status(409).send({ error: "Conflict", message: "注册失败，请更换用户名或邮箱后重试" });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const result = await safeQuery(
      `INSERT INTO users (username, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, username, email, plan, created_at`,
      [username, email, passwordHash]
    );

    const user = result.rows[0];
    const token = app.jwt.sign({ id: user.id, username: user.username }, { expiresIn: "7d" });
    logEvent("用户注册", `新用户注册: ${username} (${email})`, undefined, user.id);

    return reply.status(201).send({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        plan: user.plan,
        createdAt: user.created_at,
      },
      token,
    });
  });

  /**
   * POST /api/v1/auth/login
   * 用户登录
   */
  app.post("/api/v1/auth/login", {
    // 🔒 登录独立限流：防暴力破解（bcrypt cost 12 仍可分布式打）
    config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const body = loginSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ error: "Bad Request", details: body.error.issues });
    }

    const { email, password } = body.data;

    const result = await safeQuery(
      "SELECT id, username, email, password_hash, plan FROM users WHERE email = $1",
      [email]
    );

    if (result.rows.length === 0) {
      return reply.status(401).send({ error: "Unauthorized", message: "邮箱或密码错误" });
    }

    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return reply.status(401).send({ error: "Unauthorized", message: "邮箱或密码错误" });
    }

    const token = app.jwt.sign({ id: user.id, username: user.username }, { expiresIn: "7d" });
    logEvent("用户登录", `用户登录: ${user.username}`, undefined, user.id);

    return {
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        plan: user.plan,
      },
      token,
    };
  });

  /**
   * GET /api/v1/auth/me
   * 获取当前用户信息
   */
  app.get("/api/v1/auth/me", {
    preHandler: [app.authenticate],
  }, async (request) => {
    const result = await safeQuery(
      `SELECT id, username, email, avatar_url, plan, role, token_balance, created_at
       FROM users WHERE id = $1`,
      [(request as any).userId]
    );

    if (result.rows.length === 0) {
      return { error: "Not Found" };
    }

    const user = result.rows[0];

    // 统计 Agent 数量
    const agentCount = await safeQuery(
      "SELECT COUNT(*) FROM agents WHERE owner_id = $1",
      [user.id]
    );

    return {
      ...user,
      agentCount: parseInt(agentCount.rows[0].count),
    };
  });
}
