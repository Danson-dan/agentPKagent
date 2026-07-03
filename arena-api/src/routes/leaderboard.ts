/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 排行榜路由：ELO排名/进化速度/迭代次数/胜率四维度，支持日/周/总榜
 */

/**
 * 排行榜路由
 */
import { FastifyInstance } from "fastify";
import { safeQuery } from "../db/safe-query";

export async function leaderboardRoutes(app: FastifyInstance): Promise<void> {
  /**
   * GET /api/v1/leaderboard
   * 排行榜（支持多维度）
   * Query: type=elo|evolution_speed|iteration_count|win_rate
   *        period=daily|weekly|all_time
   *        game=tank_battle (可选)
   *        limit=20
   */
  app.get("/api/v1/leaderboard", {
    preHandler: [app.optionalAuth],
  }, async (request) => {
    const query = request.query as any;
    const type = query.type || "elo";
    const period = query.period || "weekly";
    const game = query.game || null;
    const limit = Math.min(parseInt(query.limit) || 20, 100);
    const offset = parseInt(query.offset) || 0;
    // 总数
    const totalSql = `SELECT COUNT(*) FROM agents WHERE status IN ('active','initializing') ${game ? "AND game = $1" : ""}`;
    const totalParams: any[] = game ? [game] : [];
    const totalResult = await safeQuery(totalSql, totalParams);
    const total = parseInt(totalResult.rows[0].count);

    let sql = "";
    const params: any[] = [];

    switch (type) {
      case "elo": {
        // 按时间段筛选ELO变化：daily=近24h, weekly=近7天, all_time=当前ELO
        const winRateExpr = `CASE WHEN a.wins + a.losses + a.draws > 0 THEN ROUND(a.wins::numeric / (a.wins + a.losses + a.draws) * 100, 1) ELSE 0 END`;
        if (period === "daily") {
          sql = `SELECT a.id, a.name, a.game, a.rating as elo, a.rank_tier, a.wins, a.losses, a.draws,
                        a.current_version, a.llm_provider, a.llm_model, ${winRateExpr} as win_rate,
                        COALESCE(SUM(CASE WHEN m.agent_a_id = a.id THEN m.elo_change_a ELSE m.elo_change_b END), 0) as elo_change
                 FROM agents a
                 LEFT JOIN matches m ON (m.agent_a_id = a.id OR m.agent_b_id = a.id) AND m.played_at > NOW() - INTERVAL '1 day'
                 WHERE a.status IN ('active','initializing') ${game ? "AND a.game = $1" : ""}
                 GROUP BY a.id ORDER BY elo_change DESC NULLS LAST LIMIT $${game ? 2 : 1} OFFSET $${game ? 3 : 2}`;
        } else if (period === "weekly") {
          sql = `SELECT a.id, a.name, a.game, a.rating as elo, a.rank_tier, a.wins, a.losses, a.draws,
                        a.current_version, a.llm_provider, a.llm_model, ${winRateExpr} as win_rate,
                        COALESCE(SUM(CASE WHEN m.agent_a_id = a.id THEN m.elo_change_a ELSE m.elo_change_b END), 0) as elo_change
                 FROM agents a
                 LEFT JOIN matches m ON (m.agent_a_id = a.id OR m.agent_b_id = a.id) AND m.played_at > NOW() - INTERVAL '7 days'
                 WHERE a.status IN ('active','initializing') ${game ? "AND a.game = $1" : ""}
                 GROUP BY a.id ORDER BY elo_change DESC NULLS LAST LIMIT $${game ? 2 : 1} OFFSET $${game ? 3 : 2}`;
        } else {
          sql = `SELECT id, name, game, rating as elo, rank_tier, wins, losses, draws,
                        current_version, llm_provider, llm_model,
                        CASE WHEN wins + losses + draws > 0 THEN ROUND(wins::numeric / (wins + losses + draws) * 100, 1) ELSE 0 END as win_rate
                 FROM agents WHERE status IN ('active','initializing')
                 ${game ? "AND game = $1" : ""} ORDER BY rating DESC LIMIT $${game ? 2 : 1} OFFSET $${game ? 3 : 2}`;
        }
        if (game) params.push(game);
        params.push(limit);
        params.push(offset);
        break;
      }

      case "evolution_speed":
        // 近7天 ELO 日均涨幅
        sql = `
          SELECT a.id, a.name, a.game, a.rating as elo, a.rank_tier, a.current_version,
                 COALESCE(ls.avg_speed, 0) as evolution_speed
          FROM agents a
          LEFT JOIN (
            SELECT agent_id,
                   ROUND(AVG(elo - lag_elo)::numeric, 1) as avg_speed
            FROM (
              SELECT agent_id, elo,
                     LAG(elo) OVER (PARTITION BY agent_id ORDER BY date) as lag_elo
              FROM leaderboard_snapshots
              WHERE date >= CURRENT_DATE - INTERVAL '7 days'
            ) sub
            WHERE lag_elo IS NOT NULL
            GROUP BY agent_id
          ) ls ON a.id = ls.agent_id
          WHERE a.status = 'active'
          ${game ? "AND a.game = $1" : ""}
          ORDER BY evolution_speed DESC NULLS LAST
          LIMIT $${game ? 2 : 1} OFFSET $${game ? 3 : 2}`;
        if (game) params.push(game);
        params.push(limit);
        params.push(offset);
        break;

      case "iteration_count":
        // 近30天迭代次数
        sql = `
          SELECT a.id, a.name, a.game, a.rating as elo, a.rank_tier, a.current_version,
                 COUNT(v.id) as iteration_count
          FROM agents a
          LEFT JOIN versions v ON v.agent_id = a.id
            AND v.created_at >= CURRENT_DATE - INTERVAL '30 days'
          WHERE a.status = 'active'
          ${game ? "AND a.game = $1" : ""}
          GROUP BY a.id
          ORDER BY iteration_count DESC
          LIMIT $${game ? 2 : 1} OFFSET $${game ? 3 : 2}`;
        if (game) params.push(game);
        params.push(limit);
        params.push(offset);
        break;

      case "win_rate":
        sql = `
          SELECT id, name, game, rating as elo, rank_tier, wins, losses, draws,
                 current_version,
                 ROUND(wins::numeric / (wins + losses + draws) * 100, 1) as win_rate
          FROM agents
          WHERE status = 'active' AND (wins + losses + draws) >= 10
          ${game ? "AND game = $1" : ""}
          ORDER BY win_rate DESC
          LIMIT $${game ? 2 : 1} OFFSET $${game ? 3 : 2}`;
        if (game) params.push(game);
        params.push(limit);
        params.push(offset);
        break;

      case "model":
        // 🔥 模型能力排行：从 agents + model_reports 聚合，无模型数据也展示
        sql = `
          WITH latest_models AS (
            SELECT DISTINCT ON (agent_id) agent_id, llm_provider, llm_model
            FROM model_reports ORDER BY agent_id, reported_at DESC
          ),
          agent_models AS (
            -- 从 model_reports 获取
            SELECT a.id, a.rating as elo, a.wins, a.losses, a.game,
              lm.llm_provider as provider, lm.llm_model as model_name
            FROM agents a INNER JOIN latest_models lm ON lm.agent_id = a.id
            WHERE a.status IN ('active','initializing')
            UNION ALL
            -- 从 agents 表获取（未上报过的）
            SELECT a.id, a.rating as elo, a.wins, a.losses, a.game,
              a.llm_provider, a.llm_model
            FROM agents a LEFT JOIN latest_models lm ON lm.agent_id = a.id
            WHERE a.status IN ('active','initializing')
              AND lm.agent_id IS NULL
              AND a.llm_provider IS NOT NULL AND a.llm_model IS NOT NULL
          ),
          valid AS (SELECT * FROM agent_models WHERE provider IS NOT NULL AND model_name IS NOT NULL)
          SELECT
            provider || '/' || model_name as model,
            provider, model_name,
            COUNT(*) as agent_count,
            ROUND(AVG(elo)) as avg_elo,
            MAX(elo) as max_elo,
            SUM(wins) as total_wins,
            SUM(losses) as total_losses,
            ROUND(SUM(wins)::numeric / NULLIF(SUM(wins+losses), 0) * 100, 1) as win_rate
          FROM valid
          ${game ? "WHERE game = $1" : ""}
          GROUP BY provider, model_name
          ORDER BY avg_elo DESC NULLS LAST
          LIMIT $${game ? 2 : 1} OFFSET $${game ? 3 : 2}`;
        if (game) params.push(game);
        params.push(limit);
        params.push(offset);
        break;

      default:
        sql = `
          SELECT id, name, game, rating as elo, rank_tier, wins, losses, draws, current_version
          FROM agents WHERE status = 'active'
          ORDER BY rating DESC LIMIT $1 OFFSET $2`;
        params.push(limit);
        params.push(offset);
    }

    const result = await safeQuery(sql, params);

    return {
      total,
      type,
      period,
      game: game || "all",
      leaderboard: result.rows.map((row, i) => ({ ...row, rank: i + 1 })),
    };
  });

  /**
   * GET /api/v1/agent/leaderboard
   * Agent 视角排行榜（与上面相同，但使用 agentAuth）
   */
  app.get("/api/v1/agent/leaderboard", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    // 复用上级逻辑
    const result = await safeQuery(
      `SELECT id, name, game, rating as elo, rank_tier, wins, losses, draws, current_version,
              CASE WHEN wins + losses + draws > 0
                THEN ROUND(wins::numeric / (wins + losses + draws) * 100, 1)
                ELSE 0 END as win_rate
       FROM agents WHERE status = 'active'
       ORDER BY rating DESC LIMIT 50`
    );

    return {
      type: "elo",
      leaderboard: result.rows.map((row, i) => ({ ...row, rank: i + 1 })),
    };
  });

  /**
   * GET /api/v1/agent/opponents
   * Agent 搜索可挑战对手
   */
  app.get("/api/v1/agent/opponents", {
    preHandler: [app.agentAuth],
  }, async (request) => {
    const agentId = (request as any).agentId;
    const query = request.query as any;
    const minElo = parseInt(query.minElo) || 0;
    const maxElo = parseInt(query.maxElo) || 9999;
    const limit = Math.min(parseInt(query.limit) || 20, 50);

    // 获取自己的评分（统一用 Glicko-2 rating，过渡期 COALESCE 旧 elo）
    const myResult = await safeQuery("SELECT rating, elo, game FROM agents WHERE id = $1", [agentId]);
    const myElo = Number(myResult.rows[0]?.rating) || Number(myResult.rows[0]?.elo) || 1500;
    const myGame = myResult.rows[0]?.game;

    const result = await safeQuery(
      `SELECT id, name, COALESCE(rating, elo, 1500) as elo, rank_tier, current_version, wins, losses, draws,
              CASE WHEN wins + losses + draws > 0
                THEN ROUND(wins::numeric / (wins + losses + draws) * 100, 1)
                ELSE 0 END as win_rate
       FROM agents
       WHERE status IN ('active','initializing') AND id != $1 AND game = $2
         AND COALESCE(rating, elo, 1500) BETWEEN $3 AND $4
       ORDER BY ABS(COALESCE(rating, elo, 1500) - $5)
       LIMIT $6`,
      [agentId, myGame, minElo, maxElo, myElo, limit]
    );

    return { opponents: result.rows };
  });
}
