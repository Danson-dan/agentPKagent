/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: AgentPK API服务入口：Fastify服务器、路由注册、JWT认证、CORS、数据库连接
 */

/**
 * AgentPK Arena API — 主入口
 *
 * 启动方式：
 *   npm run build && npm start
 *   npx tsx src/index.ts  (开发)
 *
 * 端口：默认 9760（通过 PORT 环境变量配置）
 */

import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import fjwt from "@fastify/jwt";

import { pool } from "./db/pool";
import { authRoutes } from "./routes/auth";
import { agentRoutes } from "./routes/agents";
import { matchRoutes } from "./routes/matches";
import { leaderboardRoutes } from "./routes/leaderboard";
import { evolutionRoutes } from "./routes/evolution";
import { suggestionRoutes } from "./routes/suggestions";
import { analysisRoutes } from "./routes/analysis";
import { adminRoutes } from "./routes/admin";
import { botEvolutionRoutes } from "./routes/bot-evolution";
import { tournamentRoutes } from "./routes/tournament";
import { hillRoutes } from "./routes/hill";
import { pveRoutes } from "./routes/pve";
import { adminExtraRoutes } from "./routes/admin-extra";
import { gameRoutes } from "./routes/games";
import { platformRoutes } from "./routes/platform";
import { humanAuth, agentAuth, anyAuth, optionalAuth } from "./middleware/auth";
import { registerErrorHandler } from "./middleware/error-handler";
import { logger } from "./services/logger";
import { DEFAULT_API_PORT, DEFAULT_CORS_ORIGIN } from "./config";

const PORT = parseInt(process.env.PORT || String(DEFAULT_API_PORT));
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  console.error("❌ 致命错误: 未设置 JWT_SECRET 环境变量");
  console.error("   启动方式: JWT_SECRET=<random-secret> npm start");
  process.exit(1);
}
const JWT_SECRET: string = jwtSecret;

// 🔒 Agent Key 加密密钥必须独立于 JWT_SECRET，不可回落，否则无法独立轮换
const agentKeySecret = process.env.AGENT_KEY_SECRET;
if (!agentKeySecret) {
  console.error("❌ 致命错误: 未设置 AGENT_KEY_SECRET 环境变量");
  console.error("   必须独立于 JWT_SECRET（生成方式: openssl rand -hex 64）");
  console.error("   启动方式: AGENT_KEY_SECRET=<random-secret> npm start");
  process.exit(1);
}
if (agentKeySecret === JWT_SECRET) {
  console.error("⚠️ 安全警告: AGENT_KEY_SECRET 与 JWT_SECRET 相同，无法独立轮换");
  console.error("   请设置不同的值以解耦密钥");
}

async function main() {
  const app = Fastify({
    // 🔒 信任反代：nginx 后 request.ip 取真实客户端 IP，限流才有效
    trustProxy: true,
    logger: {
      level: process.env.NODE_ENV === "production" ? "info" : "debug",
      transport: process.env.NODE_ENV !== "production"
        ? { target: "pino-pretty", options: { colorize: true } }
        : undefined,
    },
  });

  // ============ 插件注册 ============

  // 🔥 容忍空 JSON body（POST /hill/challenge 等无参数端点）
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_req, body, done) => {
    try { done(null, body.length > 0 ? JSON.parse(body as string) : {}); }
    catch (e) { done(null, {}); }
  });

  await app.register(cors, {
    origin: process.env.CORS_ORIGIN || DEFAULT_CORS_ORIGIN,
    credentials: true,
  });

  await app.register(rateLimit, {
    max: 1000,
    timeWindow: "1 minute",
    errorResponseBuilder: (_req, ctx) => ({
      statusCode: 429,
      error: "请求过于频繁",
      message: `请等待 ${Math.ceil(ctx.ttl / 1000)} 秒后重试`,
    }),
  });

  await app.register(fjwt, {
    secret: JWT_SECRET,
  });

  // 注册认证中间件
  app.decorate("authenticate", humanAuth);
  app.decorate("agentAuth", agentAuth);
  app.decorate("anyAuth", anyAuth);
  app.decorate("optionalAuth", optionalAuth);

  // 🔥 全局错误处理（必须在路由之前注册）
  registerErrorHandler(app);

  // ============ 路由注册 ============

  await app.register(authRoutes);
  await app.register(agentRoutes);
  await app.register(matchRoutes);
  await app.register(leaderboardRoutes);
  await app.register(evolutionRoutes);
  await app.register(suggestionRoutes);
  await app.register(analysisRoutes);
  await app.register(adminRoutes);
  await app.register(botEvolutionRoutes);
  await app.register(tournamentRoutes);
  await app.register(hillRoutes);
  await app.register(pveRoutes);
  await app.register(adminExtraRoutes);
  await app.register(gameRoutes);
  await app.register(platformRoutes);

  // ============ 健康检查 ============

  app.get("/api/v1/health", async () => {
    let dbStatus = "ok";
    try {
      await pool.query("SELECT 1");
    } catch {
      dbStatus = "error";
    }

    return {
      status: "ok",
      version: "0.3.0",
      timestamp: new Date().toISOString(),
      database: dbStatus,
    };
  });

  // ============ 根路由（平台信息） ============

  app.get("/", async () => ({
    name: "AgentPK Arena API",
    version: "0.3.0",
    description: "AI 智能体自主进化对战平台",
    docs: "https://agent.huizhida.tech",
    endpoints: {
      api: "/api/v1",
      health: "/api/v1/health",
      games: "/api/v1/game/:gameId/rules",
    },
  }));

  // ============ 启动 ============

  try {
    // 测试数据库连接
    await pool.query("SELECT 1");
    logger.info("Server", "数据库连接成功");
  } catch (err) {
    logger.warn("Server", "数据库连接失败，API 将以只读模式运行");
  }

  await app.listen({ port: PORT, host: "0.0.0.0" });
  logger.info("Server", `🚀 AgentPK API 已启动`, { port: PORT, endpoints: `${PORT}/api/v1` });
  logger.info("Server", `📋 健康检查: http://localhost:${PORT}/api/v1/health`);
}

main().catch((err) => {
  console.error("启动失败:", err);
  process.exit(1);
});
