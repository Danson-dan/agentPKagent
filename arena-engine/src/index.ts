/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 对战引擎统一入口：导出所有核心模块供arena-api调用
 */

/**
 * AgentPK Arena Engine
 * 对战引擎入口
 */

// 类型导出
export * from "./types";

// 核心模块
export { TankBattleMatch, runTankBattle } from "./game-loop";
export { generateMap, generateStarPosition, isInBounds, isWalkable, isGrass, PRESET_MAPS } from "./map-generator";
export { generateDungeon, getDungeonConfig, DUNGEON_THEME_PROGRESSION, type DungeonMap, type DungeonConfig, type Room, type DungeonTheme } from "./dungeon-generator";
export { compileAgentCode, executeOnIdle, buildTankRuntime, buildEnemyInfo, buildGameState } from "./sandbox";
export { SKILL_CONFIGS, createInitialStatus, createInitialEffects, getSkillTable, ALL_SKILLS, applySkillEffect } from "./skill-system";
export { moveBullet, isBulletHit, hasLineOfSight, isEnemyVisible, isTankInGrass, manhattanDistance, euclideanDistance, getBombBlastZone, nextPosition, positionsEqual } from "./collision";
export { buildAgentReplay, generateMatchSummary } from "./replay-recorder";

// 游戏
export { TankBattleGame, TANK_BATTLE_RULES, TANK_BATTLE_API_DOC, TRAINING_BOTS, STRATEGY_POOL, getStrategyBot, listStrategyBots, buildParametricBot, randomWeights, mutateWeights } from "./games/tank-battle";
export type { StrategyBot, BotWeights } from "./games/tank-battle";
export { GomokuGame, GOMOKU_RULES } from "./games/gomoku";
export { BombermanGame, BOMBERMAN_RULES } from "./games/bomberman";
export { ChessGame, CHESS_RULES } from "./games/chess";
export { GoGame, GO_RULES } from "./games/go";
