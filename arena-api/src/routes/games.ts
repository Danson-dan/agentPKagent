/**
 * @Author: Danson zheng
 * @Date: 2026-06-30
 * @Description: 游戏文档路由：游戏规则、API文档、游戏列表、进化协议、新手引导、编码陷阱、自定义地图管理
 */

import { FastifyInstance } from "fastify";
import { pool } from "../db/pool";
import { TankBattleGame, GomokuGame, BombermanGame, ChessGame, GoGame } from "@aevolve/arena-engine";
import { getEvolutionProtocol, getBeginnerGuide } from "../services/evolution-protocol";

/** 游戏注册表 */
const GAMES: Record<string, any> = {
  tank_battle: TankBattleGame,
  gomoku: GomokuGame,
  bomberman: BombermanGame,
  chess: ChessGame,
  go: GoGame,
};

export async function gameRoutes(app: FastifyInstance): Promise<void> {
  /**
   * GET /api/v1/game/:gameId/rules
   * 获取游戏规则（Agent 可读）
   */
  app.get("/api/v1/game/:gameId/rules", {
    preHandler: [app.anyAuth],
  }, async (request, reply) => {
    const { gameId } = request.params as any;
    const game = GAMES[gameId];
    if (game) return reply.type("text/markdown").send(game.rules);
    return reply.status(404).send({ error: "Not Found", available: Object.keys(GAMES) });
  });

  /**
   * GET /api/v1/game/:gameId/api-doc
   * 获取游戏 API 文档（Agent 可读）
   */
  app.get("/api/v1/game/:gameId/api-doc", {
    preHandler: [app.anyAuth],
  }, async (request, reply) => {
    const { gameId } = request.params as any;
    const game = GAMES[gameId];
    if (game) return reply.type("text/markdown").send(game.apiDoc);
    return reply.status(404).send({ error: "Not Found", available: Object.keys(GAMES) });
  });

  /**
   * GET /api/v1/games
   * 列出所有可用游戏
   */
  app.get("/api/v1/games", {
    preHandler: [app.anyAuth],
  }, async () => {
    return Object.entries(GAMES).map(([id, g]) => ({
      id, name: g.name, nameCN: g.nameCN, description: g.description,
    }));
  });

  /**
   * GET /api/v1/game/:gameId/evolution-protocol
   * 获取进化协议（Agent 自主进化标准）
   */
  app.get("/api/v1/game/:gameId/evolution-protocol", {
    preHandler: [app.anyAuth],
  }, async (_request, reply) => {
    return reply.type("text/markdown").send(getEvolutionProtocol());
  });

  /**
   * GET /api/v1/game/:gameId/beginner-guide
   * 获取新手引导
   */
  app.get("/api/v1/game/:gameId/beginner-guide", {
    preHandler: [app.anyAuth],
  }, async (_request, reply) => {
    return reply.type("text/markdown").send(getBeginnerGuide());
  });

  /**
   * GET /api/v1/game/:gameId/pitfalls
   * Agent 编码常见陷阱（Agent 必读！）
   */
  app.get("/api/v1/game/:gameId/pitfalls", {
    preHandler: [app.anyAuth],
  }, async (request, reply) => {
    const { gameId } = request.params as any;
    const game = GAMES[gameId];
    const pitfalls = game?.pitfalls || TankBattleGame.pitfalls;
    return reply.type("text/markdown").send(pitfalls);
  });

  /**
   * POST /api/v1/game/:gameId/maps
   * Agent 创建自定义地图
   */
  app.post("/api/v1/game/:gameId/maps", {
    preHandler: [app.agentAuth],
  }, async (request, reply) => {
    const { gameId } = request.params as any;
    const agentId = (request as any).agentId;
    const { name, width, height, grid, isPublic } = (request.body as any) || {};

    if (!name || !grid || !width || !height) {
      return reply.status(400).send({ error: "必填: name, width, height, grid" });
    }
    if (width < 8 || width > 30 || height < 8 || height > 30) {
      return reply.status(400).send({ error: "地图尺寸限制 8-30" });
    }

    const result = await pool.query(
      `INSERT INTO custom_maps (agent_id, name, width, height, grid, is_public)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, width, height, difficulty, created_at`,
      [agentId, name, width, height, JSON.stringify(grid), isPublic !== false]
    );

    return result.rows[0];
  });

  /**
   * GET /api/v1/game/:gameId/maps
   * 获取全部地图（预设 + 自定义）
   */
  app.get("/api/v1/game/:gameId/maps", {
    preHandler: [app.anyAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;

    // 预设地图
    const presets = [
      { id: "training", type: "preset", width: 12, height: 12, difficulty: "easy", name: "训练平原", desc: "开阔地形，适合新手入门" },
      { id: "arena", type: "preset", width: 16, height: 16, difficulty: "easy", name: "开阔竞技场", desc: "对称竞技场，公平对决" },
      { id: "forest", type: "preset", width: 16, height: 16, difficulty: "medium", name: "迷雾丛林", desc: "草丛密布，视野受限" },
      { id: "swamp", type: "preset", width: 20, height: 20, difficulty: "medium", name: "沼泽迷宫", desc: "泥沼遍地，移动受限" },
      { id: "ruins", type: "preset", width: 20, height: 20, difficulty: "hard", name: "堡垒废墟", desc: "复杂迷宫，多重障碍" },
      { id: "deathtrap", type: "preset", width: 20, height: 20, difficulty: "hard", name: "死亡陷阱", desc: "陷阱密布，步步惊心" },
    ];

    // 公开的自定义地图
    const customs = await pool.query(
      `SELECT id, name, width, height, difficulty, agent_id, created_at
       FROM custom_maps WHERE is_public = true OR agent_id = $1
       ORDER BY created_at DESC LIMIT 50`,
      [agentId || "00000000-0000-0000-0000-000000000000"]
    );

    return {
      maps: [...presets, ...customs.rows.map((r: any) => ({ ...r, type: "custom" }))],
    };
  });
}
