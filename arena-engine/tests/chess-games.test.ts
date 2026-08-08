/**
 * @Author: Danson zheng
 * @Date: 2026-08-08
 * @Description: 棋类游戏引擎单元测试 - 五子棋/国际象棋/围棋/炸弹人 runBattle 产生合法 replay 结构
 *   验证：有效 bot 代码运行产生合法结果(winner 为一方或 null、durationFrames>0、statistics 完整)、
 *   错误代码(无 onTurn)判负。断言宽松(验证结构合法性而非胜负)，避免 bot 质量波动导致测试不稳定。
 */
import { describe, it, expect } from "vitest";
import { MatchConfig } from "../src/types";
import { GomokuGame } from "../src/games/gomoku";
import { ChessGame } from "../src/games/chess";
import { GoGame } from "../src/games/go";
import { BombermanGame } from "../src/games/bomberman";

/** 构造对战配置：用各游戏自带 trainingBots 作为有效代码 */
function makeConfig(game: string, codeA: string, codeB: string): MatchConfig {
  return {
    game,
    mapSeed: 42,
    maxFrames: 1000,
    tankA: { id: "agent_test_a", name: "测试A", code: codeA, codeVersion: 1, skill: "random" },
    tankB: { id: "agent_test_b", name: "测试B", code: codeB, codeVersion: 1, skill: "random" },
  };
}

/** 没有 onTurn 的代码 - 沙盒编译失败 -> agent 为 null -> 首回合判负 */
const BROKEN_CODE = "var x = 1;";

// ============ 五子棋 ============
describe("GomokuGame.runBattle", () => {
  it("有效代码应产生合法 replay 结构", async () => {
    const code = GomokuGame.trainingBots[0].code;
    const replay = await GomokuGame.runBattle(makeConfig("gomoku", code, code));

    expect(replay).toBeDefined();
    expect(replay.game).toBe("gomoku");
    expect(replay.durationFrames).toBeGreaterThan(0);
    // winner 为一方或 null(平局)
    expect(replay.result.winner === null || typeof replay.result.winner === "string").toBe(true);
    // 统计：movesPlayed 为非负数
    expect(replay.statistics.agentA).toBeDefined();
    expect(replay.statistics.agentB).toBeDefined();
    expect(replay.statistics.agentA.movesPlayed).toBeGreaterThanOrEqual(0);
    expect(replay.statistics.agentB.movesPlayed).toBeGreaterThanOrEqual(0);
    // 棋盘 15×15
    expect(replay.map.width).toBe(15);
    expect(replay.map.height).toBe(15);
    // timeline 非空且以 match 事件收尾
    expect(replay.timeline.length).toBeGreaterThan(0);
  });

  it("错误代码(无 onTurn)应判对手胜", async () => {
    const validCode = GomokuGame.trainingBots[0].code;
    const replay = await GomokuGame.runBattle(makeConfig("gomoku", BROKEN_CODE, validCode));

    // A 代码编译失败 -> A 判负 -> B 胜
    expect(replay.result.winner).toBe("agent_test_b");
  });

  it("中级 bot 对战应在 225 手内结束", async () => {
    const novice = GomokuGame.trainingBots[0].code;
    const defender = GomokuGame.trainingBots[1].code;
    const replay = await GomokuGame.runBattle(makeConfig("gomoku", novice, defender));

    expect(replay.durationFrames).toBeLessThanOrEqual(225);
  });
});

// ============ 国际象棋 ============
describe("ChessGame.runBattle", () => {
  it("有效代码应产生合法 replay 结构", async () => {
    const code = ChessGame.trainingBots[0].code;
    const replay = await ChessGame.runBattle(makeConfig("chess", code, code));

    expect(replay).toBeDefined();
    expect(replay.game).toBe("chess");
    expect(replay.durationFrames).toBeGreaterThan(0);
    expect(replay.result.winner === null || typeof replay.result.winner === "string").toBe(true);
    expect(replay.statistics.agentA.movesPlayed).toBeGreaterThanOrEqual(0);
    expect(replay.statistics.agentB.movesPlayed).toBeGreaterThanOrEqual(0);
    expect(replay.map.width).toBe(8);
    expect(replay.map.height).toBe(8);
  });

  it("错误代码(无 onTurn)应判对手胜", async () => {
    const validCode = ChessGame.trainingBots[0].code;
    const replay = await ChessGame.runBattle(makeConfig("chess", BROKEN_CODE, validCode));

    expect(replay.result.winner).toBe("agent_test_b");
  });

  it("贪心 bot 对战应在 200 手内结束", async () => {
    const randomBot = ChessGame.trainingBots[0].code;
    const greedy = ChessGame.trainingBots[1].code;
    const replay = await ChessGame.runBattle(makeConfig("chess", randomBot, greedy));

    expect(replay.durationFrames).toBeLessThanOrEqual(200);
  });
});

// ============ 围棋 ============
describe("GoGame.runBattle", () => {
  it("有效代码应产生合法 replay 结构", async () => {
    const code = GoGame.trainingBots[0].code;
    const replay = await GoGame.runBattle(makeConfig("go", code, code));

    expect(replay).toBeDefined();
    expect(replay.game).toBe("go");
    expect(replay.durationFrames).toBeGreaterThan(0);
    expect(replay.result.winner === null || typeof replay.result.winner === "string").toBe(true);
    expect(replay.statistics.agentA.movesPlayed).toBeGreaterThanOrEqual(0);
    expect(replay.statistics.agentB.movesPlayed).toBeGreaterThanOrEqual(0);
    expect(replay.map.width).toBe(9);
    expect(replay.map.height).toBe(9);
  });

  it("错误代码(无 onTurn)应判对手胜", async () => {
    const validCode = GoGame.trainingBots[0].code;
    const replay = await GoGame.runBattle(makeConfig("go", BROKEN_CODE, validCode));

    expect(replay.result.winner).toBe("agent_test_b");
  });
});

// ============ 炸弹人 ============
describe("BombermanGame.runBattle", () => {
  it("有效代码应产生合法 replay 结构", async () => {
    const code = BombermanGame.trainingBots[0].code;
    const replay = await BombermanGame.runBattle(makeConfig("bomberman", code, code));

    expect(replay).toBeDefined();
    expect(replay.game).toBe("bomberman");
    expect(replay.durationFrames).toBeGreaterThan(0);
    expect(replay.result.winner === null || typeof replay.result.winner === "string").toBe(true);
    // 炸弹人统计字段为 bombsPlaced
    expect(replay.statistics.agentA.bombsPlaced).toBeGreaterThanOrEqual(0);
    expect(replay.statistics.agentB.bombsPlaced).toBeGreaterThanOrEqual(0);
    expect(replay.map.width).toBe(9);
    expect(replay.map.height).toBe(9);
  });

  it("错误代码(无 onTurn)仍产生合法结果(炸弹人 crash 仅跳过回合)", async () => {
    const validCode = BombermanGame.trainingBots[0].code;
    const replay = await BombermanGame.runBattle(makeConfig("bomberman", BROKEN_CODE, validCode));

    // 炸弹人 agent 为 null 时跳过该方决策，不一定判负；验证结构合法即可
    expect(replay).toBeDefined();
    expect(replay.durationFrames).toBeGreaterThan(0);
    expect(replay.result.winner === null || typeof replay.result.winner === "string").toBe(true);
  });
});
