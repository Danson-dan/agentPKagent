/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 坦克大战引擎单元测试：沙盒编译、对战执行、技能使用、错误处理、地图生成
 */

/**
 * 坦克大战对战引擎测试
 */
import { describe, it, expect } from "vitest";
import { TankBattleMatch } from "../src/game-loop";
import { MatchConfig, SkillType } from "../src/types";
import { TRAINING_BOTS } from "../src/games/tank-battle/training-bots";
import { compileAgentCode } from "../src/sandbox";
import { generateMap } from "../src/map-generator";

/** 简单的测试 Agent 代码 — 看到敌人开火，没敌人朝星星走 */
const SIMPLE_AGENT_CODE = `
function onIdle(me, enemy, game) {
  if (enemy.tank) {
    // 面向敌人
    var ex = enemy.tank.position[0];
    var ey = enemy.tank.position[1];
    var mx = me.tank.position[0];
    var my = me.tank.position[1];

    if (ex > mx && me.tank.direction !== "right") {
      me.turn("right");
    } else if (ex < mx && me.tank.direction !== "left") {
      me.turn("left");
    } else if (ey > my && me.tank.direction !== "down") {
      me.turn("down");
    } else if (ey < my && me.tank.direction !== "up") {
      me.turn("up");
    } else {
      me.fire();
    }
    return;
  }

  if (game.star) {
    var sx = game.star[0];
    var sy = game.star[1];
    var mx = me.tank.position[0];
    var my = me.tank.position[1];

    if (sx > mx && me.tank.direction !== "right") me.turn("right");
    else if (sx < mx && me.tank.direction !== "left") me.turn("left");
    else if (sy > my && me.tank.direction !== "down") me.turn("down");
    else if (sy < my && me.tank.direction !== "up") me.turn("up");
    else me.go();
    return;
  }

  me.go();
}
`;

/** 包含技能使用的 Agent 代码 */
const SKILL_AGENT_CODE = `
function onIdle(me, enemy, game) {
  // 先开盾
  if (me.skill && me.skill.remainingCooldownFrames === 0 && me.skill.type === "shield") {
    if (!me.status.shield && enemy.tank) {
      me.shield();
      return;
    }
  }

  // 有敌人子弹就躲
  if (enemy.bullet) {
    me.turn("left");
    me.go();
    return;
  }

  if (enemy.tank) {
    var ex = enemy.tank.position[0];
    var mx = me.tank.position[0];
    var my = me.tank.position[1];

    if (ex > mx && me.tank.direction !== "right") me.turn("right");
    else if (ex < mx && me.tank.direction !== "left") me.turn("left");
    else me.fire();
    return;
  }

  if (game.star) {
    var sx = game.star[0];
    var my2 = me.tank.position[1];
    if (sx > me.tank.position[0] && me.tank.direction !== "right") me.turn("right");
    else if (sx < me.tank.position[0] && me.tank.direction !== "left") me.turn("left");
    else me.go();
    return;
  }

  me.go();
}
`;

/** 包含运行时错误的 Agent 代码 */
const BROKEN_AGENT_CODE = `
function onIdle(me, enemy, game) {
  // 在 JavaScript 中，position 是数组 [x, y]，不是对象
  // 访问不存在的属性不会报错，所以改成故意引用未定义变量
  var z = nonexistentVariable;
  me.fire();
}
`;

describe("TankBattleMatch", () => {
  const makeConfig = (codeA: string, codeB: string): MatchConfig => ({
    game: "tank_battle",
    mapSeed: 42,
    maxFrames: 600,
    tankA: {
      id: "tank_test_a",
      name: "测试坦克A",
      code: codeA,
      codeVersion: 1,
      skill: "shield",
    },
    tankB: {
      id: "tank_test_b",
      name: "测试坦克B",
      code: codeB,
      codeVersion: 1,
      skill: "random",
    },
  });

  it("应该能编译有效的 Agent 代码", () => {
    const result = compileAgentCode(SIMPLE_AGENT_CODE);
    expect(result.success).toBe(true);
  });

  it("应该拒绝没有 onIdle 的代码", () => {
    const result = compileAgentCode("var x = 1;");
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.errorType).toBe("parse");
    }
  });

  it("应该拒绝包含 fetch 的代码", () => {
    const result = compileAgentCode("fetch('http://evil.com'); function onIdle(m,e,g) {}");
    expect(result.success).toBe(false);
  });

  it("应该能运行完整的坦克对战并产生结果", async () => {
    const config = makeConfig(SIMPLE_AGENT_CODE, TRAINING_BOTS[0].code);
    const match = new TankBattleMatch(config);
    const replay = await match.run();

    expect(replay).toBeDefined();
    expect(replay.durationFrames).toBeGreaterThan(0);
    expect(replay.result).toBeDefined();
    expect(replay.timeline.length).toBeGreaterThan(0);
    expect(replay.timeline[0].event).toBe("match_start");
    expect(replay.timeline[replay.timeline.length - 1].event).toBe("match_end");
  });

  it("应该在 600 帧内结束对战", async () => {
    const config = makeConfig(SIMPLE_AGENT_CODE, TRAINING_BOTS[0].code);
    const match = new TankBattleMatch(config);
    const replay = await match.run();

    expect(replay.durationFrames).toBeLessThanOrEqual(600);
  });

  it("错误代码应该导致对手获胜", async () => {
    const config = makeConfig(BROKEN_AGENT_CODE, TRAINING_BOTS[0].code);
    const match = new TankBattleMatch(config);
    const replay = await match.run();

    // 坦克 A 代码有 bug 应该输
    expect(replay.result.winner).toBe(config.tankB.id);
    expect(replay.result.reason).toBe("error");
  });

  it("技能代码不应该崩溃", async () => {
    const config = makeConfig(SKILL_AGENT_CODE, TRAINING_BOTS[0].code);
    const match = new TankBattleMatch(config);
    const replay = await match.run();

    // 不管输赢，技能代码不应该导致崩溃
    expect(replay.result.reason).not.toBe("error");
    expect(replay.result.reason).not.toBe("timeout");
  });

  it("两个相同代码对战应该产生合法结果", async () => {
    const config = makeConfig(SIMPLE_AGENT_CODE, SIMPLE_AGENT_CODE);
    const match = new TankBattleMatch(config);
    const replay = await match.run();

    expect(replay.result).toBeDefined();
    // 统计应该被计算
    expect(replay.statistics.agentA).toBeDefined();
    expect(replay.statistics.agentB).toBeDefined();
  });
});

describe("MapGenerator", () => {
  it("应该生成 10×10 地图", () => {
    const map = generateMap(42);
    expect(map.width).toBe(10);
    expect(map.height).toBe(10);
    expect(map.grid.length).toBe(10);
    expect(map.grid[0].length).toBe(10);
  });

  it("相同种子应该生成相同地图", () => {
    const map1 = generateMap(12345);
    const map2 = generateMap(12345);
    for (let x = 0; x < 10; x++) {
      for (let y = 0; y < 10; y++) {
        expect(map1.grid[x][y]).toBe(map2.grid[x][y]);
      }
    }
  });
});
