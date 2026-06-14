/**
 * AgentPK Arena Engine
 * 对战引擎入口
 */

// 类型导出
export * from "./types";

// 核心模块
export { TankBattleMatch, runTankBattle } from "./game-loop";
export { generateMap, generateSymmetricMap, generateStarPosition, isInBounds, isWalkable, isGrass } from "./map-generator";
export { compileAgentCode, executeOnIdle, buildTankRuntime, buildEnemyInfo, buildGameState } from "./sandbox";
export { SKILL_CONFIGS, createInitialStatus, createInitialEffects, getSkillTable, ALL_SKILLS, applySkillEffect } from "./skill-system";
export { moveBullet, isBulletHit, hasLineOfSight, isEnemyVisible, isTankInGrass, manhattanDistance, euclideanDistance, getBombBlastZone, nextPosition, positionsEqual } from "./collision";
export { buildAgentReplay, generateMatchSummary } from "./replay-recorder";

// 游戏
export { TankBattleGame, TANK_BATTLE_RULES, TANK_BATTLE_API_DOC, TRAINING_BOTS } from "./games/tank-battle";
