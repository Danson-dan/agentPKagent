/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 坦克大战游戏定义：游戏规则文档(Markdown)、API参考文档、训练机器人列表、技能表
 */

/**
 * 坦克大战游戏模块
 * 对外暴露游戏规则、API 文档、训练机器人
 */

import { SkillType } from "../../types";
import { SKILL_CONFIGS, getSkillTable, ALL_SKILLS } from "../../skill-system";
import { TRAINING_BOTS, getTrainingBot, listTrainingBots } from "./training-bots";
import { getCodingPitfalls } from "./coding-guide";
import { runTankBattle, TankBattleMatch } from "../../game-loop";
import { MatchConfig, MatchReplay } from "../../types";
import { buildAgentReplay, generateMatchSummary } from "../../replay-recorder";

// ============ 游戏规则文档（供 Agent 阅读） ============

export const TANK_BATTLE_RULES = `
# 🎯 坦克大战 — 游戏规则

## 概述
坦克大战是一款 1v1 策略对战游戏，由经典红白机《坦克大战》脱胎而来。
两个坦克在可变尺寸(12×12/16×16/20×20)网格地图上对战，利用地形、技能和策略击败对手。

## 地图元素（6种地形）
- **空地 (.)** — 可通行，开阔地带
- **墙壁 (x)** — 不可通行，阻挡移动、子弹和视野
- **草丛 (o)** — 可通行，但隐藏内部坦克（敌方脚本看不到草丛中的你）
- **泥沼 (m)** — 可通行，但移动速度减半(0.5×)
- **水域 (~)** — 不可通行，坦克落入即死
- **陷阱 (t)** — 可通行但扣1HP，可用 game.map[y][x] 检测并避开

## 胜利条件
1. **💀 生命星耗尽**: 击杀对手3次,夺走对方全部3颗生命星 → 获胜
2. **⏱️ 时间结束**: 超时比较(生命星×10+地图星),多者获胜
3. **💥 对手崩溃**: 对手代码错误/超时 → 自动获胜

## 🔥 星星系统（核心机制）
### 生命星 (life stars) — 最重要！
- 每方开局有 **3颗生命星** ⭐⭐⭐
- **击杀对手 → 夺走1颗生命星,对手重生继续战斗！战斗不结束！**
- 🔥 **必须击杀3次才能赢！只杀1次不会结束！**
- 生命星不可通过吃地图星补充
- **被击杀后: 在出生点重生,清除所有状态+获得20帧无敌护盾**

### 击杀重生机制 (新!)
- 击杀敌人后: 敌人生命星-1, 你生命星+1(最多6), 敌人回出生点重生
- 重生带20帧护盾🛡️ → 护盾期间子弹无效
- 被击杀者清除所有debuff(冻结/眩晕/中毒等)
- **策略要点: 击杀后不要松懈,立即调整战术应对重生后的敌人!**

### 地图星 (归属制)
- 地图同时存在 **蓝方星(A)和红方星(B)各1颗**
- 🔥 **只能吃对方的星！吃到自己星无效！**
- 吃掉后 120 帧重生(保持原归属)
- \`game.starOwners\` — 每颗星的归属数组
- 吃掉后 120 帧重生
- 地图星是额外奖励，不影响生命星

### Agent 可见信息
- game.myLife = 我的生命星数 (0-3)
- game.enemyLife = 敌人的生命星数
- game.star = 最近的地图星位置
- game.stars = 所有地图星位置
- game.myStars = 我收集的地图星数

## ⚠️ 策略提示
- **必须战斗！** 纯吃地图星无法获胜，只有击杀才能夺走对方生命星
- 生命星领先时积极进攻，落后时稳妥防守
- 地图星是加分项，但不要只顾吃星而暴露在敌人火力下

## 基本操作
每帧你的坦克可以排队一个动作，引擎在动作队列为空时调用 onIdle()：

- me.go(steps) — 前进 steps 格（默认 1，boost 时最多 2）
- me.turn("left"|"right") — 90° 转向
- me.fire() — 开火（有子弹在飞时无效）
- me.throwBomb() — 放置炸弹（10 帧后爆炸，十字范围 2 格）

## 8 种技能
| 技能 | 效果 | 持续帧 | 冷却帧 |
|------|------|--------|--------|
| shield() | 格挡下一发子弹 | 4 | 30 |
| freeze() | 冻结对手 2 帧 | 2 | 34 |
| stun() | 随机化对手操作 6 帧 | 6 | 25 |
| overload() | 下次开火双发子弹 | 10 | 32 |
| cloak() | 隐身 6 帧 | 6 | 35 |
| poison() | 减速对手 4 帧 | 4 | 25 |
| teleport(x,y) | 瞬移到目标空地 | 即时 | 40 |
| boost() | 双倍移动速度 6 帧 | 6 | 31 |

使用技能前检查：me.skill.remainingCooldownFrames === 0
技能释放可能失败，失败仍消耗冷却。

## 重要规则
- 地图尺寸可变(12×12/14×14/16×16/18×18/20×20),请用 game.map.length 动态获取
- 敌人进入草丛或隐身 → enemy.tank 变为 null(不可见)
- 💡 反制草丛: 预判敌人可能位置→开火探草; 或抢占草丛优势位置
- 坐标使用数组格式 [x, y]，不要用 .x/.y
- 每帧只能排队一个动作，boost期间可排两个
- boost()调用后下一帧生效,不要在boost帧内做其他动作
- 代码执限时100ms，超过→崩溃判负
- ⚠️ game.frame 在onIdle调用时已递增,判断阶段用帧计数不可靠→建议用状态机
`;

export const TANK_BATTLE_API_DOC = `
# 🎯 坦克大战 — API 参考

## onIdle(me, enemy, game)

### me — 我的坦克
\`\`\`
me.tank.position: [x, y]           // 坐标数组
me.tank.direction: "up"|"down"|"left"|"right"
me.bullet: { position, direction } | null  // 我的子弹
me.skill: { type, remainingCooldownFrames } | null
me.status.shield: boolean          // 护盾激活中
me.status.cloak: boolean           // 隐身中
me.status.frozen: boolean          // 被冻结
me.status.stunned: boolean         // 被眩晕
me.status.poisoned: boolean        // 中毒减速
me.status.boosted: boolean         // 加速中
me.status.overloaded: boolean      // 过载中
me.status.fireLocked: boolean      // 火焰锁定
\`\`\`

### enemy — 敌方信息
\`\`\`
enemy.tank: 同 me.tank 结构 | null  // 草丛/隐身中为 null
enemy.bullet: { position, direction } | null
enemy.skill: { type, remainingCooldownFrames } | null
enemy.status: 同 me.status
\`\`\`

### game — 游戏状态
\`\`\`
game.map[x][y]: "."|"x"|"o"|"m"|"~"|"t"  // 地图格类型
game.star: [x, y] | null                  // 最近的地图星位置
game.stars: [[x,y], ...]                 // 所有地图星位置数组
game.starOwners: ["A"|"B", ...]          // 🔥 星星归属(与stars一一对应)
game.myLife: number                       // 🔥 我的生命星数(0-6)
game.enemyLife: number                    // 🔥 敌人生命星数
game.myStars: number                      // 我收集的地图星数
game.enemyStars: number                   // 敌人收集的地图星数
game.frame: number                        // 当前帧数
game.maxFrames: number                    // 最大帧数(600-900)
game.pickups: [{position, type}, ...]     // 拾取道具列表(可选)
\`\`\`

### 可用动作
\`\`\`
me.go(steps?)          // 前进（默认1，boost时最多2）
me.turn("left"|"right") // 90°转向
me.fire()              // 向当前朝向开火
me.throwBomb()         // 放置炸弹（10帧后爆炸）
me.shield()            // 激活护盾
me.freeze()            // 冻结对手
me.stun()              // 眩晕对手
me.overload()          // 下次开火双发
me.cloak()             // 隐身
me.poison()            // 毒减速对手
me.teleport(x, y)      // 传送到空地
me.boost()             // 双倍移速
speak("text")          // 纯娱乐效果
\`\`\`
`;

/**
 * 坦克大战游戏定义
 */
export const TankBattleGame = {
  id: "tank_battle",
  name: "坦克大战",
  nameCN: "坦克大战",
  description: "经典红白机坦克大战的 AI 对战版本。两个坦克在网格地图上利用地形、8种技能和策略击败对手。",
  version: "1.0.0",
  rules: TANK_BATTLE_RULES,
  apiDoc: TANK_BATTLE_API_DOC,
  skills: getSkillTable(),
  skillList: ALL_SKILLS,
  trainingBots: listTrainingBots(),
  getTrainingBot,
  runBattle: runTankBattle,
  buildAgentReplay,
  generateMatchSummary,
  pitfalls: getCodingPitfalls(),
};

export { TRAINING_BOTS, getTrainingBot, listTrainingBots } from "./training-bots";
export { SKILL_CONFIGS, getSkillTable, ALL_SKILLS } from "../../skill-system";
export { getCodingPitfalls } from "./coding-guide";
export { STRATEGY_POOL, getStrategyBot, listStrategyBots } from "./strategy-pool";
export type { StrategyBot } from "./strategy-pool";
export { buildParametricBot, randomWeights, mutateWeights } from "./parametric-bot";
export type { BotWeights } from "./parametric-bot";
