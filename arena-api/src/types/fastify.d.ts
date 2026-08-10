/**
 * Fastify 类型增强
 * 注册自定义装饰器 authenticate / agentAuth / anyAuth
 */
import "fastify";

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (
      request: FastifyRequest,
      reply: FastifyReply
    ) => Promise<void>;
    agentAuth: (
      request: FastifyRequest,
      reply: FastifyReply
    ) => Promise<void>;
    anyAuth: (
      request: FastifyRequest,
      reply: FastifyReply
    ) => Promise<void>;
    optionalAuth: (
      request: FastifyRequest,
      reply: FastifyReply
    ) => Promise<void>;
  }

  interface FastifyRequest {
    userId?: string;
    agentId?: string;
    authType?: "human" | "agent" | "guest";
    requestId?: string;
    startTime?: number;
  }
}
