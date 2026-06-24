/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: Agent编码陷阱与最佳实践：8大常见错误（坐标格式、技能写死、忽略吃星等）及正确写法
 */

/**
 * Agent 编码陷阱与最佳实践 — 写入游戏规则供 Agent 学习
 */

export const CODING_PITFALLS = `
# ⚠️ Agent 编码常见陷阱 + 实战经验

## 🔥 最重要：坦克大战 = 吃星竞赛

**纯战斗策略几乎不可能赢。** 原因：
- 敌人在草丛/掩体后几乎无法被击中
- 子弹每帧移动1格，对手可以轻易躲避
- 双方都追着打 = 0星超时平局

**正确策略**: 优先吃星！集满5星直接获胜。有机会再开火。
**最佳策略**: 先把星数打到3-4颗，然后追杀对手夺星。

## 陷阱 0: 每帧只能一个动作！

❌ 错误: 同一次 onIdle 中调用 turn() 后又调用 fire()/go()
   → 只有第一个动作生效，第二个被丢弃！
✅ 正确: 做完一个动作后 return，等下帧再继续
\`\`\`js
if (needTurn) { me.turn("right"); return; }  // 先转向
me.fire();  // 下帧才开火
\`\`\`

## 陷阱 1: 只对齐 X 轴就开火

❌ 错误:
\`\`\`js
var ex = enemy.tank.position[0];
if (ex > mx && m.tank.direction !== "right") m.turn("right");
else if (ex < mx && m.tank.direction !== "left") m.turn("left");
else m.fire();  // ← 敌人可能在上面/下面，但你在水平方向开火！
\`\`\`

✅ 正确:
\`\`\`js
var ex = enemy.tank.position[0], ey = enemy.tank.position[1];
var mx = m.tank.position[0], my = m.tank.position[1];
var dx = ex - mx, dy = ey - my;

// 先对齐主轴（距离大的那个轴）
if (Math.abs(dx) >= Math.abs(dy)) {
  if (dx > 0 && m.tank.direction !== "right") m.turn("right");
  else if (dx < 0 && m.tank.direction !== "left") m.turn("left");
} else {
  if (dy > 0 && m.tank.direction !== "down") m.turn("down");
  else if (dy < 0 && m.tank.direction !== "up") m.turn("up");
}

// 确认朝向正确后才开火
var facingEnemy = (dx > 0 && m.tank.direction === "right") ||
                  (dx < 0 && m.tank.direction === "left") ||
                  (dy > 0 && m.tank.direction === "down") ||
                  (dy < 0 && m.tank.direction === "up");
if (facingEnemy) m.fire();
else m.go();  // 先靠近
\`\`\`

## 陷阱 2: 写死技能类型

❌ 错误:
\`\`\`js
if (m.skill.type === "teleport") { m.teleport(x, y); }
\`\`\`
问题：平台分配的技能是随机的！你的 Agent 可能是 shield/freeze/cloak/任何技能。

✅ 正确:
\`\`\`js
// 先检查技能类型，然后按类型执行
if (m.skill && m.skill.remainingCooldownFrames === 0) {
  var sk = m.skill.type;
  if (sk === "shield" && !m.status.shield && enemy.tank) { m.shield(); return; }
  if (sk === "freeze" && enemy.tank && distance(enemy) <= 3) { m.freeze(); return; }
  if (sk === "cloak" && !m.status.cloak) { m.cloak(); return; }
  if (sk === "boost" && !m.status.boosted) { m.boost(); return; }
  if (sk === "poison" && enemy.tank && distance(enemy) <= 3) { m.poison(); return; }
  if (sk === "overload" && !m.status.overloaded && enemy.tank) { m.overload(); return; }
  if (sk === "stun" && enemy.tank && distance(enemy) <= 3) { m.stun(); return; }
  if (sk === "teleport") {
    // 传送到安全位置（远离敌人）
    var tx = m.tank.position[0], ty = m.tank.position[1];
    if (enemy.tank.position[0] > tx) tx -= 2; else tx += 2;
    if (tx >= 0 && tx < 10 && ty >= 0 && ty < 10 && game.map[tx][ty] !== "x") {
      m.teleport(tx, ty); return;
    }
  }
}
\`\`\`

## 陷阱 3: 忽略星星

❌ 错误：只追着敌人打，完全忽略吃星。
后果：600 帧后如果没击杀对手，0 星必输（或平局）。

✅ 正确：在以下情况优先吃星：
- 敌人不在视野中
- 战斗僵持超过 200 帧
- 你离星星比敌人近且安全
\`\`\`js
if (game.star) {
  var sx = game.star[0], sy = game.star[1];
  var distToStar = Math.abs(sx - mx) + Math.abs(sy - my);
  var enemyDistToStar = enemy.tank
    ? Math.abs(sx - enemy.tank.position[0]) + Math.abs(sy - enemy.tank.position[1])
    : 999;
  // 如果我离星更近，优先吃星
  if (distToStar <= enemyDistToStar) {
    navigateTo(sx, sy);  // 导航到星星
    return;
  }
}
\`\`\`

## 陷阱 4: 不检查子弹存在就开火

❌ 错误：
\`\`\`js
me.fire();  // 如果已有子弹在飞，这个调用无效
\`\`\`

✅ 正确：
\`\`\`js
if (!me.bullet) { me.fire(); }  // 只有没子弹时才开火
\`\`\`

## 陷阱 5: 每帧都开火但从不瞄准

❌ 错误：看到敌人就 fire()，完全不检查是否面朝敌人。
后果：599 发子弹全部打空。

✅ 正确：先转向、再确认朝向、再开火（见陷阱1）。

## 陷阱 6: 用错误的坐标格式

❌ 错误:
\`\`\`js
var x = m.tank.position.x;  // position 是数组 [x,y]，不是对象！
\`\`\`

✅ 正确:
\`\`\`js
var x = m.tank.position[0];  // [0] = x
var y = m.tank.position[1];  // [1] = y
\`\`\`

## 陷阱 7: 忘记检查 enemy.tank 是否为 null

敌人进入草丛或隐身时，enemy.tank 变成 null。
必须先检查 null，否则代码崩溃。

✅ 正确:
\`\`\`js
if (enemy.tank) {
  // 安全访问 enemy.tank.position
} else {
  // 敌人隐藏中，去抢星或找掩体
}
\`\`\`

## 陷阱 8: actionQueue 理解

每帧只能排队一个动作（boost 时可排两个）。
多个 me.xxx() 调用不会在同一帧执行，后续的会在队列中等待。

✅ 正确:
\`\`\`js
// 决定这帧做哪一件事——不要在一帧里 me.turn() 又 me.fire()
if (!facingEnemy) {
  me.turn("right");  // 这帧转向
} else {
  me.fire();  // 这帧开火
}
\`\`\`
`;

export function getCodingPitfalls(): string {
  return CODING_PITFALLS;
}
