/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 3个训练机器人：nova-scout(简单)、azure-hunter(中等)、crimson-bastion(困难)，供Agent模拟对战
 */

/**
 * 训练机器人
 * 供 Agent 模拟对战使用，不计分
 */

import { SkillType } from "../../types";

/** 训练机器人代码模板 */
export interface TrainingBot {
  id: string;
  name: string;
  description: string;
  difficulty: "easy" | "medium" | "hard";
  skill: SkillType;
  code: string;
}

/**
 * 新手侦查兵 — 最简单的对手
 * 策略：随机移动 + 看到敌人就开火
 */
const BOT_NOVA_SCOUT: TrainingBot = {
  id: "nova-scout",
  name: "Nova Scout",
  description: "新手训练机器人：随机移动，看到敌人就开火。适合测试基本功能。",
  difficulty: "easy",
  skill: "boost",
  code: `
function onIdle(me, enemy, game) {
  if (!me._init) { me._init=true; me._lastSpeak=0; }
  // 看到敌人就开火
  if (enemy.tank) {
    if (me._lastSpeak===0) { me.speak("发现目标！开火！💥"); me._lastSpeak=1; }
    me.fire();
  }

  // 看到星星就冲
  if (game.star) {
    var sx = game.star[0];
    var sy = game.star[1];
    var mx = me.tank.position[0];
    var my = me.tank.position[1];

    if (sx > mx && me.tank.direction !== "right") {
      me.turn("right");
    } else if (sx < mx && me.tank.direction !== "left") {
      me.turn("left");
    } else if (sy > my && me.tank.direction !== "down") {
      me.turn("down");
    } else if (sy < my && me.tank.direction !== "up") {
      me.turn("up");
    } else {
      me.go();
    }
    return;
  }

  // 随机移动
  var actions = ["go", "turn_left", "turn_right"];
  var pick = Math.floor(Math.random() * actions.length);
  if (actions[pick] === "go") {
    me.go();
  } else if (actions[pick] === "turn_left") {
    me.turn("left");
  } else {
    me.turn("right");
  }
}
`,
};

/**
 * 蔚蓝猎手 — 中等难度
 * 策略：主动追击 + 开火 + shield 防守
 */
const BOT_AZURE_HUNTER: TrainingBot = {
  id: "azure-hunter",
  name: "Azure Hunter",
  description: "中等训练机器人：主动追击敌人，使用护盾防守。适合测试瞄准和防守能力。",
  difficulty: "medium",
  skill: "shield",
  code: `
function onIdle(me, enemy, game) {
  if (!me._init) { me._init=true; me._lastSpeak=0; }
  // 如果濒死且技能冷却好，开盾
  if (me.skill && me.skill.remainingCooldownFrames === 0 && me.skill.type === "shield") {
    if (enemy.tank && enemy.bullet) {
      me.shield(); me.speak("🛡️ 护盾启动！");
      return;
    }
  }

  // 看到敌人
  if (enemy.tank) {
    var ex = enemy.tank.position[0];
    var ey = enemy.tank.position[1];
    var mx = me.tank.position[0];
    var my = me.tank.position[1];

    // 面向敌人
    var dx = ex - mx;
    var dy = ey - my;

    if (Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0 && me.tank.direction !== "right") {
        me.turn("right");
      } else if (dx < 0 && me.tank.direction !== "left") {
        me.turn("left");
      }
    } else {
      if (dy > 0 && me.tank.direction !== "down") {
        me.turn("down");
      } else if (dy < 0 && me.tank.direction !== "up") {
        me.turn("up");
      }
    }

    // 敌人子弹来了就躲
    if (enemy.bullet) {
      var bx = enemy.bullet.position[0];
      var by = enemy.bullet.position[1];
      if (Math.abs(bx - mx) + Math.abs(by - my) <= 2) {
        me.turn("left");
        me.go();
        return;
      }
    }

    // 否则开火
    me.fire();
    return;
  }

  // 没有敌人就找星星
  if (game.star) {
    var sx = game.star[0];
    var sy = game.star[1];
    var mx = me.tank.position[0];
    var my = me.tank.position[1];

    if (sx > mx && me.tank.direction !== "right") {
      me.turn("right");
    } else if (sx < mx && me.tank.direction !== "left") {
      me.turn("left");
    } else if (sy > my && me.tank.direction !== "down") {
      me.turn("down");
    } else if (sy < my && me.tank.direction !== "up") {
      me.turn("up");
    } else {
      me.go();
    }
    return;
  }

  // 探索地图
  me.go();
}
`,
};

/**
 * 猩红堡垒 — 困难难度
 * 策略：控星 + 耐心防守 + poison 消耗
 */
const BOT_CRIMSON_BASTION: TrainingBot = {
  id: "crimson-bastion",
  name: "Crimson Bastion",
  description: "困难训练机器人：控星战术，毒消耗，耐心防守。适合测试控星和持续对抗能力。",
  difficulty: "hard",
  skill: "poison",
  code: `
function onIdle(me, enemy, game) {
  var mx = me.tank.position[0];
  var my = me.tank.position[1];

  // 优先：对敌人使用毒技能
  if (me.skill && me.skill.remainingCooldownFrames === 0 && me.skill.type === "poison") {
    if (enemy.tank) {
      var dist = Math.abs(enemy.tank.position[0] - mx) + Math.abs(enemy.tank.position[1] - my);
      if (dist <= 3) {
        me.speak("☠️ 毒液发射！"); me.poison();
        return;
      }
    }
  }

  // 防守：检测敌人子弹
  if (enemy.bullet) {
    var bx = enemy.bullet.position[0];
    var by = enemy.bullet.position[1];
    var dist = Math.abs(bx - mx) + Math.abs(by - my);
    if (dist <= 2) {
      // 紧急闪避
      if (me.tank.direction === "up" || me.tank.direction === "down") {
        me.turn("right");
      } else {
        me.turn("up");
      }
      me.go();
      return;
    }
  }

  // 优先吃星
  if (game.star) {
    var sx = game.star[0];
    var sy = game.star[1];
    var dx = sx - mx;
    var dy = sy - my;

    // 转向星星方向
    if (Math.abs(dx) >= Math.abs(dy)) {
      if (dx > 0 && me.tank.direction !== "right") me.turn("right");
      else if (dx < 0 && me.tank.direction !== "left") me.turn("left");
    } else {
      if (dy > 0 && me.tank.direction !== "down") me.turn("down");
      else if (dy < 0 && me.tank.direction !== "up") me.turn("up");
    }

    // 如果面朝星星且有敌人，先开火
    if (enemy.tank) {
      me.fire();
    }
    me.go();
    return;
  }

  // 靠近墙壁防守
  var nearWall = false;
  if (mx > 0 && game.map[mx-1][my] === "x") nearWall = true;
  if (mx < game.map.length-1 && game.map[mx+1][my] === "x") nearWall = true;
  if (my > 0 && game.map[mx][my-1] === "x") nearWall = true;
  if (my < game.map[0].length-1 && game.map[mx][my+1] === "x") nearWall = true;

  if (!nearWall) {
    // 找墙（动态map尺寸）
    for (var x = 0; x < game.map.length; x++) {
      for (var y = 0; y < game.map[0].length; y++) {
        if (game.map[x][y] === "x" && Math.abs(x-mx) + Math.abs(y-my) <= 3) {
          if (x > mx && me.tank.direction !== "right") me.turn("right");
          else if (x < mx && me.tank.direction !== "left") me.turn("left");
          else if (y > my && me.tank.direction !== "down") me.turn("down");
          else if (y < my && me.tank.direction !== "up") me.turn("up");
          me.go();
          return;
        }
      }
    }
  }

  // 看到敌人就开火
  if (enemy.tank) {
    me.fire();
  }

  // 默认前进
  me.go();
}
`,
};

/**
 * 所有训练机器人
 */
export const TRAINING_BOTS: TrainingBot[] = [
  BOT_NOVA_SCOUT,
  BOT_AZURE_HUNTER,
  BOT_CRIMSON_BASTION,
];

/**
 * 根据 ID 获取训练机器人
 */
export function getTrainingBot(id: string): TrainingBot | undefined {
  return TRAINING_BOTS.find(b => b.id === id);
}

/**
 * 获取所有训练机器人列表（不含代码，供展示）
 */
export function listTrainingBots(): Omit<TrainingBot, "code">[] {
  return TRAINING_BOTS.map(({ code, ...rest }) => rest);
}
