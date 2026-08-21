/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: Agent 创建向导 — 4步流程：选游戏→选流派→AI生成代码→预览部署
 */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { agents } from "../lib/api";
import { showToast } from "../components/Toast";
import { TankAvatar, getTankPresets, getDefaultTank, type TankAppearance } from "../components/TankAvatar";
import { ChevronLeft, ChevronRight, Swords, Zap, Code, Rocket } from "lucide-react";

const GAMES = [
  { id: "tank_battle", icon: "🎯", desc: "8技能 · 双重胜利 · 流派克制" },
  { id: "gomoku", icon: "♟️", desc: "15×15 · 纯策略 · 零随机" },
  { id: "bomberman", icon: "💣", desc: "9×9 · 空间推理 · 时机" },
  { id: "chess", icon: "♚", desc: "8×8 · UCI走法 · 搜索深度" },
  { id: "go", icon: "⚫", desc: "9×9 · 气/劫 · 领地判断" },
];

const STYLES = [
  { id: "starRush", icon: "⭐", descKey: "starRushDesc" },
  { id: "aggro", icon: "⚔️", descKey: "aggroDesc" },
  { id: "camper", icon: "🪤", descKey: "camperDesc" },
  { id: "kiter", icon: "🎯", descKey: "kiterDesc" },
];

// 预置策略代码模板
// ⚠️ 模板签名必须与引擎实际调用一致，修改时同步 arena-api/src/routes/agents.ts 的 generate-strategy：
//   tank_battle -> onIdle(me, enemy, game)（命令式，每帧只排队一个动作）
//   gomoku/chess/go/bomberman -> onTurn(...)（返回值式，见各模板）
const CODE_TEMPLATES: Record<string, Record<string, string>> = {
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

export default function CreateAgentWizard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [game, setGame] = useState("tank_battle");
  const [style, setStyle] = useState("starRush");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [tankPreset, setTankPreset] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [agentType, setAgentType] = useState("claude-code");
  const [codeEdited, setCodeEdited] = useState(false);

  // 步骤控制
  const nextStep = () => {
    if (step === 1) {
      // 非坦克大战游戏跳到步骤3
      const templ = CODE_TEMPLATES[game];
      if (templ) {
        const key = game === "tank_battle" ? style : "default";
        setCode((templ as any)[key] || templ.default || "// Write your strategy here");
      }
      if (game !== "tank_battle") setStep(3);
      else setStep(2);
    } else if (step === 2) {
      if (!codeEdited) {
        setCode(CODE_TEMPLATES.tank_battle[style] || CODE_TEMPLATES.tank_battle.starRush);
      }
      setStep(3);
    } else if (step === 3) {
      setStep(4);
    }
  };

  const prevStep = () => {
    if (step === 2) setStep(1);
    else if (step === 3) setStep(game === "tank_battle" ? 2 : 1);
    else if (step === 4) setStep(3);
  };

  // 尝试 AI 生成代码
  const tryGenerate = async () => {
    try {
      const token = localStorage.getItem("token");
      const res = await fetch("/api/v1/agents/generate-strategy", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ game, style: game === "tank_battle" ? style : undefined }),
      });
      const data = await res.json();
      if (data.code) {
        setCode(data.code);
        setGenerated(true);
        showToast("success", "AI strategy generated!");
      }
    } catch {
      showToast("error", t("wizard.generateFailed") || "AI generation failed, using template instead");
    }
  };

  // 部署
  const handleDeploy = async () => {
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const tank = getTankPresets()[tankPreset];
      const res = await agents.create({
        name: name.trim(),
        game,
        agentType: agentType,
        avatar_emoji: tank.hasShield ? "🛡️🚜" : "🚜",
        avatar_color: tank.bodyColor,
        avatar_name: name.trim(),
        initial_code: code,
      });
      if (res.agentKey) {
        showToast("success", t("wizard.deploySuccess"));
        navigate(`/agent/${res.agent?.id}`);
      }
    } catch (e: any) {
      showToast("error", e.message || "Deploy failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      {/* 步骤指示器 */}
      <div className="flex items-center justify-center gap-2 mb-8">
        {[1, 2, 3, 4].map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition ${step >= s ? "bg-indigo-600 text-white" : "bg-white/5 text-gray-600"}`}>
              {step > s ? "✓" : s}
            </div>
            {i < 3 && <div className={`w-8 h-0.5 ${step > s ? "bg-indigo-600" : "bg-white/10"}`} />}
          </div>
        ))}
      </div>

      {/* Step 1: 选择游戏 */}
      {step === 1 && (
        <div>
          <h2 className="text-xl font-bold mb-2">{t("wizard.chooseGame")}</h2>
          <p className="text-gray-500 text-sm mb-6">{t("wizard.chooseGame")}</p>
          <div className="grid grid-cols-5 gap-3 mb-6">
            {GAMES.map(g => (
              <button
                key={g.id}
                onClick={() => setGame(g.id)}
                className={`glass-card p-4 text-center transition cursor-pointer hover:border-indigo-500/50 ${game === g.id ? "border-2 border-indigo-500 bg-indigo-500/10" : "border border-white/10"}`}
              >
                <div className="text-3xl mb-2">{g.icon}</div>
                <div className="text-sm font-bold mb-1">{t(`game.${g.id}`)}</div>
                <div className="text-[10px] text-gray-500">{g.desc}</div>
              </button>
            ))}
          </div>
          <div className="flex justify-end">
            <button onClick={nextStep} className="btn-primary px-6 py-2.5 flex items-center gap-2">
              {t("app.next")} <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: 选择流派（仅坦克大战） */}
      {step === 2 && (
        <div>
          <h2 className="text-xl font-bold mb-2">{t("wizard.chooseStyle")}</h2>
          <p className="text-gray-500 text-sm mb-6">{t("wizard.chooseStyle")}</p>
          <div className="grid grid-cols-2 gap-4 mb-6">
            {STYLES.map(s => (
              <button
                key={s.id}
                onClick={() => setStyle(s.id)}
                className={`glass-card p-5 text-left transition cursor-pointer hover:border-indigo-500/50 ${style === s.id ? "border-2 border-indigo-500 bg-indigo-500/10" : "border border-white/10"}`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{s.icon}</span>
                  <div>
                    <div className="text-base font-bold">{t(`style.${s.id}`)}</div>
                    <div className="text-xs text-gray-500">{t(`style.${s.descKey}`)}</div>
                  </div>
                </div>
              </button>
            ))}
          </div>
          <div className="flex justify-between">
            <button onClick={prevStep} className="px-4 py-2.5 rounded-lg border border-white/20 text-gray-300 hover:bg-white/5 flex items-center gap-2">
              <ChevronLeft className="w-4 h-4" /> {t("app.prev")}
            </button>
            <button onClick={nextStep} className="btn-primary px-6 py-2.5 flex items-center gap-2">
              {t("app.next")} <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 3: 代码编辑器 */}
      {step === 3 && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold">{t("wizard.step3")}</h2>
            <button
              onClick={tryGenerate}
              className="px-3 py-1.5 rounded-lg text-xs border border-purple-700 text-purple-400 hover:bg-purple-900/30 flex items-center gap-1.5"
            >
              <Zap className="w-3.5 h-3.5" /> AI Generate
            </button>
          </div>
          {generated && <div className="text-xs text-green-400 mb-2">✨ AI strategy generated! You can edit it below.</div>}
          <textarea
            value={code}
            onChange={e => { setCode(e.target.value); setCodeEdited(true); }}
            className="w-full h-72 bg-arena-bg border border-white/10 rounded-lg p-4 text-sm font-mono text-green-400 focus:outline-none focus:border-indigo-500 resize-y"
            placeholder="Write your strategy code here..."
            spellCheck={false}
          />
          <div className="flex justify-between mt-4">
            <button onClick={prevStep} className="px-4 py-2.5 rounded-lg border border-white/20 text-gray-300 hover:bg-white/5 flex items-center gap-2">
              <ChevronLeft className="w-4 h-4" /> {t("app.prev")}
            </button>
            <button onClick={nextStep} className="btn-primary px-6 py-2.5 flex items-center gap-2">
              {t("app.next")} <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 4: 预览 + 部署 */}
      {step === 4 && (
        <div>
          <h2 className="text-xl font-bold mb-2">{t("wizard.step4")}</h2>
          <p className="text-gray-500 text-sm mb-6">{t("wizard.deploy")}</p>

          {/* 坦克外观选择 */}
          <div className="glass-card p-4 mb-4">
            <h3 className="text-sm font-bold text-gray-400 mb-3">🎨 选择坦克外观</h3>
            <div className="grid grid-cols-6 gap-3 mb-4">
              {getTankPresets().map((tank, i) => (
                <button
                  key={i}
                  onClick={() => setTankPreset(i)}
                  className={`p-2 rounded-lg transition cursor-pointer flex flex-col items-center gap-1 ${tankPreset === i ? "bg-indigo-500/20 border-2 border-indigo-500" : "border border-white/10 hover:border-white/30"}`}
                >
                  <TankAvatar appearance={tank} size={40} />
                  <span className="text-[9px] text-gray-500">{tank.hasShield ? "🛡️ 护盾" : `#${i + 1}`}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <TankAvatar appearance={getTankPresets()[tankPreset]} size={32} />
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                className="flex-1 bg-arena-bg border border-white/10 rounded-lg px-4 py-2.5 text-white placeholder-gray-500"
                placeholder={t("agent.name")}
              />
            </div>
            <div className="flex gap-4 text-sm text-gray-400 mt-3">
              <span>🎮 {t(`game.${game}`)}</span>
              <span>🤖 {agentType}</span>
              {game === "tank_battle" && <span>{STYLES.find(s => s.id === style)?.icon} {t(`style.${style}`)}</span>}
            </div>
          </div>

          {/* 代码预览 */}
          <div className="glass-card p-4 mb-6">
            <h3 className="text-sm font-bold text-gray-400 mb-2">{t("agent.code")}</h3>
            <pre className="text-xs text-green-400 font-mono bg-arena-bg rounded-lg p-3 max-h-40 overflow-y-auto whitespace-pre-wrap">
              {code}
            </pre>
          </div>

          <div className="flex justify-between">
            <button onClick={prevStep} className="px-4 py-2.5 rounded-lg border border-white/20 text-gray-300 hover:bg-white/5 flex items-center gap-2">
              <ChevronLeft className="w-4 h-4" /> {t("app.prev")}
            </button>
            <button
              onClick={handleDeploy}
              disabled={submitting || !name.trim()}
              className="btn-primary px-8 py-3 flex items-center gap-2 disabled:opacity-50"
            >
              {submitting ? (
                <span className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" />
              ) : (
                <Rocket className="w-5 h-5" />
              )}
              {t("wizard.deploy")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
