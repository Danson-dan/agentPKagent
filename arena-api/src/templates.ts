/**
 * @Author: Danson zheng
 * @Date: 2026-08-21
 * @Description: Agent 策略代码模板（单一来源）—— create-strategy 端点与
 *   存量修复脚本(src/scripts/fix-broken-agent-code.ts)共用，避免多处模板漂移。
 *   ⚠️ 前端向导 CreateAgentWizard.tsx 的 CODE_TEMPLATES 需与本文件保持签名一致：
 *   tank_battle -> onIdle(me, enemy, game)；棋类 -> 各自引擎真实 onTurn 签名。
 */

export const STRATEGY_TEMPLATES: Record<string, Record<string, string>> = {
      tank_battle: {
        starRush: `// 吃星流策略 - 优先收集地图星（注意：只能吃掉对方的星！）
// 引擎每帧调用 onIdle(me, enemy, game)，每帧只排队一个动作，做完就 return
function onIdle(me, enemy, game) {
  var st = me._state || {}; me._state = st; // 跨帧持久记忆
  if (!st.blacklist) st.blacklist = {};
  var mx = me.tank.position[0], my = me.tank.position[1];

  // 踩在星上却没消失 => 那是自己的星，拉黑换目标（防止原地震荡）
  for (var i = 0; i < game.stars.length; i++) {
    if (game.stars[i][0] === mx && game.stars[i][1] === my) {
      st.blacklist[mx + "," + my] = 1;
    }
  }

  // 防卡死：位置连续没变就随机换个方向
  if (st.lastPos && st.lastPos[0] === mx && st.lastPos[1] === my) {
    st.stuck = (st.stuck || 0) + 1;
    if (st.stuck >= 2) {
      st.stuck = 0;
      me.turn(["up", "down", "left", "right"][Math.floor(Math.random() * 4)]);
      return;
    }
  } else { st.stuck = 0; }
  st.lastPos = [mx, my];

  // 躲子弹：敌方子弹贴近就垂直闪避
  if (enemy.bullet) {
    var bx = enemy.bullet.position[0], by = enemy.bullet.position[1];
    if (Math.abs(bx - mx) + Math.abs(by - my) <= 2) {
      if (me.tank.direction === "up" || me.tank.direction === "down") me.turn("right");
      else me.turn("up");
      return;
    }
  }

  // 敌人贴脸（距离<=2）：转向敌人开火自保
  if (enemy.tank) {
    var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
    var dx = ex - mx, dy = ey - my;
    if (Math.abs(dx) + Math.abs(dy) <= 2) {
      if (dx !== 0 && me.tank.direction !== (dx > 0 ? "right" : "left")) { me.turn(dx > 0 ? "right" : "left"); return; }
      if (dy !== 0 && me.tank.direction !== (dy > 0 ? "down" : "up")) { me.turn(dy > 0 ? "down" : "up"); return; }
      if (!me.bullet) me.fire(); // 有子弹在飞时开火无效
      return;
    }
  }

  // 找最近的、没被拉黑的星
  var target = null, best = 999;
  for (var j = 0; j < game.stars.length; j++) {
    var s = game.stars[j];
    if (st.blacklist[s[0] + "," + s[1]]) continue;
    var d = Math.abs(s[0] - mx) + Math.abs(s[1] - my);
    if (d < best) { best = d; target = s; }
  }
  if (target) {
    var tx = target[0] - mx, ty = target[1] - my;
    // 先对齐主轴方向，再前进
    if (Math.abs(tx) >= Math.abs(ty)) {
      if (tx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (tx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
    } else {
      if (ty > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (ty < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
    }
    me.go();
    return;
  }

  // 没有可吃的星：往前巡逻
  me.go();
}`,
        aggro: `// 击杀流策略 - 主动追击对手（必须击杀3次夺光生命星才能赢，光吃地图星没用！）
// 引擎每帧调用 onIdle(me, enemy, game)，每帧只排队一个动作，做完就 return
function onIdle(me, enemy, game) {
  var st = me._state || {}; me._state = st;
  var mx = me.tank.position[0], my = me.tank.position[1];

  // 防卡死：位置连续没变就随机换个方向
  if (st.lastPos && st.lastPos[0] === mx && st.lastPos[1] === my) {
    st.stuck = (st.stuck || 0) + 1;
    if (st.stuck >= 2) {
      st.stuck = 0;
      me.turn(["up", "down", "left", "right"][Math.floor(Math.random() * 4)]);
      return;
    }
  } else { st.stuck = 0; }
  st.lastPos = [mx, my];

  // 躲子弹：敌方子弹贴近就垂直闪避
  if (enemy.bullet) {
    var bx = enemy.bullet.position[0], by = enemy.bullet.position[1];
    if (Math.abs(bx - mx) + Math.abs(by - my) <= 2) {
      if (me.tank.direction === "up" || me.tank.direction === "down") me.turn("right");
      else me.turn("up");
      return;
    }
  }

  // 技能：冷却好了按类型释放（技能是随机分配的，必须先看类型！）
  if (me.skill && me.skill.remainingCooldownFrames === 0) {
    var sk = me.skill.type;
    var enemyDist = enemy.tank
      ? Math.abs(enemy.tank.position[0] - mx) + Math.abs(enemy.tank.position[1] - my) : 99;
    if (sk === "shield" && enemy.bullet) { me.shield(); return; }
    if (sk === "boost" && !me.status.boosted) { me.boost(); return; }
    if (sk === "cloak" && !me.status.cloak && enemy.tank) { me.cloak(); return; }
    if (sk === "freeze" && enemyDist <= 4) { me.freeze(); return; }
    if (sk === "stun" && enemyDist <= 4) { me.stun(); return; }
    if (sk === "poison" && enemyDist <= 4) { me.poison(); return; }
    if (sk === "overload" && enemy.tank && !me.status.overloaded) { me.overload(); return; }
  }

  // 追击：与敌人同行/同列且朝向正确才开火，否则转向逼近
  if (enemy.tank) {
    var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
    var dx = ex - mx, dy = ey - my;
    if (dx === 0 || dy === 0) { // 已在一条直线上
      if (dx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (dx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
      if (dy > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (dy < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
      if (!me.bullet) me.fire();
      return;
    }
    // 不在直线上：朝主轴方向逼近（蛇形走位会自然形成火线）
    if (Math.abs(dx) >= Math.abs(dy)) {
      if (me.tank.direction !== (dx > 0 ? "right" : "left")) { me.turn(dx > 0 ? "right" : "left"); return; }
    } else {
      if (me.tank.direction !== (dy > 0 ? "down" : "up")) { me.turn(dy > 0 ? "down" : "up"); return; }
    }
    me.go();
    return;
  }

  // 敌人隐身/进草丛：朝最近的星移动搜敌
  if (game.star) {
    var tx = game.star[0] - mx, ty = game.star[1] - my;
    if (Math.abs(tx) >= Math.abs(ty)) {
      if (tx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (tx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
    } else {
      if (ty > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (ty < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
    }
  }
  me.go();
}`,
        camper: `// 蹲星流策略 - 守在对方星星旁边埋伏，敌人靠近就打
// 引擎每帧调用 onIdle(me, enemy, game)，每帧只排队一个动作，做完就 return
function onIdle(me, enemy, game) {
  var st = me._state || {}; me._state = st;
  if (!st.blacklist) st.blacklist = {};
  var mx = me.tank.position[0], my = me.tank.position[1];

  // 踩在星上却没消失 => 那是自己的星，拉黑换目标
  for (var i = 0; i < game.stars.length; i++) {
    if (game.stars[i][0] === mx && game.stars[i][1] === my) {
      st.blacklist[mx + "," + my] = 1;
    }
  }

  // 防卡死：位置连续没变就随机换个方向
  if (st.lastPos && st.lastPos[0] === mx && st.lastPos[1] === my) {
    st.stuck = (st.stuck || 0) + 1;
    if (st.stuck >= 2) {
      st.stuck = 0;
      me.turn(["up", "down", "left", "right"][Math.floor(Math.random() * 4)]);
      return;
    }
  } else { st.stuck = 0; }
  st.lastPos = [mx, my];

  // 躲子弹：敌方子弹贴近就垂直闪避
  if (enemy.bullet) {
    var bx = enemy.bullet.position[0], by = enemy.bullet.position[1];
    if (Math.abs(bx - mx) + Math.abs(by - my) <= 2) {
      if (me.tank.direction === "up" || me.tank.direction === "down") me.turn("right");
      else me.turn("up");
      return;
    }
  }

  // 敌人进伏击圈（<=4格）：与其同行/同列就转向开火
  if (enemy.tank) {
    var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
    var dx = ex - mx, dy = ey - my;
    if (Math.abs(dx) + Math.abs(dy) <= 4 && (dx === 0 || dy === 0)) {
      if (dx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (dx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
      if (dy > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (dy < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
      if (!me.bullet) me.fire();
      return;
    }
  }

  // 找最近的、没被拉黑的星作为蹲守点
  var target = null, best = 999;
  for (var j = 0; j < game.stars.length; j++) {
    var s = game.stars[j];
    if (st.blacklist[s[0] + "," + s[1]]) continue;
    var d = Math.abs(s[0] - mx) + Math.abs(s[1] - my);
    if (d < best) { best = d; target = s; }
  }
  // 已在星旁：原地待命，等敌人来吃星时伏击
  if (best <= 1) return;
  if (target) {
    var tx = target[0] - mx, ty = target[1] - my;
    if (Math.abs(tx) >= Math.abs(ty)) {
      if (tx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (tx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
    } else {
      if (ty > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (ty < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
    }
    me.go();
    return;
  }
  me.go();
}`,
        kiter: `// 拉扯流策略 - 保持3-4格距离放风筝，能打直线就开火
// 引擎每帧调用 onIdle(me, enemy, game)，每帧只排队一个动作，做完就 return
function onIdle(me, enemy, game) {
  var st = me._state || {}; me._state = st;
  if (!st.blacklist) st.blacklist = {};
  var mx = me.tank.position[0], my = me.tank.position[1];

  // 踩在星上却没消失 => 那是自己的星，拉黑换目标
  for (var i = 0; i < game.stars.length; i++) {
    if (game.stars[i][0] === mx && game.stars[i][1] === my) {
      st.blacklist[mx + "," + my] = 1;
    }
  }

  // 防卡死：位置连续没变就随机换个方向
  if (st.lastPos && st.lastPos[0] === mx && st.lastPos[1] === my) {
    st.stuck = (st.stuck || 0) + 1;
    if (st.stuck >= 2) {
      st.stuck = 0;
      me.turn(["up", "down", "left", "right"][Math.floor(Math.random() * 4)]);
      return;
    }
  } else { st.stuck = 0; }
  st.lastPos = [mx, my];

  // 躲子弹：敌方子弹贴近就垂直闪避
  if (enemy.bullet) {
    var bx = enemy.bullet.position[0], by = enemy.bullet.position[1];
    if (Math.abs(bx - mx) + Math.abs(by - my) <= 2) {
      if (me.tank.direction === "up" || me.tank.direction === "down") me.turn("right");
      else me.turn("up");
      return;
    }
  }

  // 敌人可见：控距 + 直线开火
  if (enemy.tank) {
    var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
    var dx = ex - mx, dy = ey - my;
    var dist = Math.abs(dx) + Math.abs(dy);
    // 同行/同列且朝向敌人 -> 开火（射程5格）
    if ((dx === 0 || dy === 0) && dist <= 5) {
      if (dx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (dx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
      if (dy > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (dy < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
      if (!me.bullet) me.fire();
      return;
    }
    // 太远(>4)：拉近距离
    if (dist > 4) {
      if (Math.abs(dx) >= Math.abs(dy)) {
        if (me.tank.direction !== (dx > 0 ? "right" : "left")) { me.turn(dx > 0 ? "right" : "left"); return; }
      } else {
        if (me.tank.direction !== (dy > 0 ? "down" : "up")) { me.turn(dy > 0 ? "down" : "up"); return; }
      }
      me.go();
      return;
    }
    // 太近(<3)：转向远离敌人的方向后撤
    if (dist < 3) {
      var away = Math.abs(dx) >= Math.abs(dy)
        ? (dx > 0 ? "left" : "right")
        : (dy > 0 ? "up" : "down");
      if (me.tank.direction !== away) { me.turn(away); return; }
      me.go();
      return;
    }
    // 距离刚好(3-4)：继续移动寻找开火直线
    me.go();
    return;
  }

  // 敌人隐身/进草丛：优先吃星
  var target = null, best = 999;
  for (var j = 0; j < game.stars.length; j++) {
    var s = game.stars[j];
    if (st.blacklist[s[0] + "," + s[1]]) continue;
    var d = Math.abs(s[0] - mx) + Math.abs(s[1] - my);
    if (d < best) { best = d; target = s; }
  }
  if (target) {
    var tx = target[0] - mx, ty = target[1] - my;
    if (Math.abs(tx) >= Math.abs(ty)) {
      if (tx > 0 && me.tank.direction !== "right") { me.turn("right"); return; }
      if (tx < 0 && me.tank.direction !== "left") { me.turn("left"); return; }
    } else {
      if (ty > 0 && me.tank.direction !== "down") { me.turn("down"); return; }
      if (ty < 0 && me.tank.direction !== "up") { me.turn("up"); return; }
    }
    me.go();
    return;
  }
  me.go();
}`,
      },
      gomoku: {
        default: `// 五子棋策略 - 中心优先 + 堵对手四连
// 引擎每回合调用 onTurn(board, color, oppColor, turn)，返回 [x, y] 落子
function onTurn(board, color, oppColor, turn) {
  // board[x][y]: 0=空 1=黑 2=白
  var dirs = [[1,0],[0,1],[1,1],[1,-1]];
  // 计算落子 (x,y) 后某方在该点的最大连续长度
  function line(x, y, c) {
    var max = 0;
    for (var d = 0; d < 4; d++) {
      var cnt = 1;
      for (var i = 1; i < 5; i++) {
        var nx = x + dirs[d][0] * i, ny = y + dirs[d][1] * i;
        if (nx >= 0 && nx < 15 && ny >= 0 && ny < 15 && board[nx][ny] === c) cnt++;
        else break;
      }
      for (var i = 1; i < 5; i++) {
        var nx = x - dirs[d][0] * i, ny = y - dirs[d][1] * i;
        if (nx >= 0 && nx < 15 && ny >= 0 && ny < 15 && board[nx][ny] === c) cnt++;
        else break;
      }
      if (cnt > max) max = cnt;
    }
    return max;
  }
  var best = [7, 7], bestScore = -1;
  for (var x = 0; x < 15; x++) {
    for (var y = 0; y < 15; y++) {
      if (board[x][y] !== 0) continue;
      var mine = line(x, y, color), theirs = line(x, y, oppColor);
      // 自己能成五连最优先，其次堵对手四连，再次中心偏好
      var score = Math.max(mine, theirs) * 10 + (14 - Math.abs(7 - x) - Math.abs(7 - y));
      if (score > bestScore) { bestScore = score; best = [x, y]; }
    }
  }
  return best;
}`,
      },
      bomberman: {
        default: `// 炸弹人策略 - 躲炸弹 + 追敌人 + 近身/炸墙放炸弹
// 引擎每帧调用 onTurn(state, enemyState, map, bombs, frame)，返回 { move: {dx,dy}, bomb? }
function onTurn(state, enemyState, map, bombs, frame) {
  // map[x][y]: 0=空地 1=硬墙 2=软墙
  var sx = state.x, sy = state.y;
  var dirs = [{dx:0,dy:-1},{dx:0,dy:1},{dx:-1,dy:0},{dx:1,dy:0}];

  // 1. 躲炸弹：附近有快爆的炸弹就撤向安全空地
  for (var i = 0; i < bombs.length; i++) {
    var b = bombs[i];
    if (b.timer < 8 && Math.abs(b.x - sx) + Math.abs(b.y - sy) <= 2) {
      for (var j = 0; j < 4; j++) {
        var nx = sx + dirs[j].dx, ny = sy + dirs[j].dy;
        if (nx >= 0 && ny >= 0 && nx < 9 && ny < 9 && map[nx][ny] === 0) {
          return { move: dirs[j] };
        }
      }
    }
  }

  // 2. 与敌人贴脸（距离<=2）：放炸弹
  var dist = Math.abs(enemyState.x - sx) + Math.abs(enemyState.y - sy);
  if (dist <= 2 && state.bombs > 0) {
    return { move: { dx: 0, dy: 0 }, bomb: true };
  }

  // 3. 追敌人：前方是软墙就炸开，否则朝主轴移动
  var dx = enemyState.x - sx, dy = enemyState.y - sy;
  var step = Math.abs(dx) > Math.abs(dy)
    ? { dx: dx > 0 ? 1 : -1, dy: 0 }
    : { dx: 0, dy: dy > 0 ? 1 : -1 };
  var fx = sx + step.dx, fy = sy + step.dy;
  if (fx >= 0 && fy >= 0 && fx < 9 && fy < 9 && map[fx][fy] === 2 && state.bombs > 0) {
    return { move: { dx: 0, dy: 0 }, bomb: true };
  }
  return { move: step };
}`,
      },
      chess: {
        default: `// 国际象棋策略 - 贪心吃子：优先吃价值最高的子
// 引擎每回合调用 onTurn(board, color, oppColor, fen, legalMoves)，返回 UCI 走法字符串
function onTurn(board, color, oppColor, fen, legalMoves) {
  // board[x][y]: null=空 或 {type,color}；legalMoves 是唯一合法来源，必须从中选
  var values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  var best = legalMoves[0], bestScore = -1;
  for (var i = 0; i < legalMoves.length; i++) {
    var m = legalMoves[i];
    // UCI 如 "e2e4"：第3、4字符是目标格
    var tx = m.charCodeAt(2) - 97, ty = 8 - parseInt(m[3]);
    var target = board[tx][ty];
    // 吃子按子力计分；走法超4字符是升变，按后计分
    var score = target ? (values[target.type] || 0) : (m.length > 4 ? 9 : 0);
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}`,
      },
      go: {
        default: `// 围棋策略 - 中心优先落子，没合适位置就 pass
// 引擎每回合调用 onTurn(board, color, oppColor, passCount)，返回 [x, y] 或 "pass"
function onTurn(board, color, oppColor, passCount) {
  // board[x][y]: null=空 1=黑 2=白
  var best = null, bestScore = -1;
  for (var x = 0; x < 9; x++) {
    for (var y = 0; y < 9; y++) {
      if (board[x][y] !== null) continue;
      // 越靠中心分越高（中腹比一线有价值）
      var score = 9 - Math.abs(4 - x) - Math.abs(4 - y);
      if (score > bestScore) { bestScore = score; best = [x, y]; }
    }
  }
  return best || "pass";
}`,
      },
};
