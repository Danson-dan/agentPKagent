/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: 炸弹人游戏：9×9网格，放置炸弹摧毁墙壁，利用道具和爆炸范围击败对手。检验Agent的空间推理、时机判断和资源管理能力
 */

import * as vm from "node:vm";
import { MatchConfig, MatchReplay } from "../../types";

const SIZE = 9;
const MAX_FRAMES = 1000;
const BOMB_TIMER = 30;   // 炸弹30帧后爆炸
const BLAST_RANGE = 3;    // 爆炸范围3格（十字）

type Tile = 0 | 1 | 2; // 0=空地 1=硬墙(不可破坏) 2=软墙(可破坏)

interface BomberState {
  x: number; y: number;
  alive: boolean;
  bombCount: number;      // 可用炸弹数
  blastRange: number;     // 爆炸范围
  speed: number;          // 每帧移动格数
  bombCooldown: number;   // 炸弹冷却
}

/** 炸弹人引擎 */
async function runBombermanBattle(config: MatchConfig): Promise<MatchReplay> {
  const map: Tile[][] = [];
  // 生成地图：边界硬墙，内部随机软墙
  for (let x = 0; x < SIZE; x++) {
    map[x] = [];
    for (let y = 0; y < SIZE; y++) {
      if (x === 0 || y === 0 || x === SIZE - 1 || y === SIZE - 1) map[x][y] = 1;
      else if (x % 2 === 0 && y % 2 === 0) map[x][y] = 1; // 固定硬墙
      else map[x][y] = Math.random() < 0.4 ? 2 : 0;       // 40%软墙
    }
  }
  // 出生点清空
  map[1][1] = 0; map[1][2] = 0; map[2][1] = 0;
  map[SIZE-2][SIZE-2] = 0; map[SIZE-3][SIZE-2] = 0; map[SIZE-2][SIZE-3] = 0;

  const pA: BomberState = { x: 1, y: 1, alive: true, bombCount: 1, blastRange: 2, speed: 1, bombCooldown: 0 };
  const pB: BomberState = { x: SIZE-2, y: SIZE-2, alive: true, bombCount: 1, blastRange: 2, speed: 1, bombCooldown: 0 };
  const bombs: Array<{ x: number; y: number; range: number; timer: number; owner: string }> = [];
  const timeline: any[] = [];

  const compileAgent = (code: string) => {
    try {
      // 🔒 沙盒隔离 — vm.compileFunction 替代裸 new Function
      const safePatterns = ["require", "import(", "fetch", "process", "global", "eval(", "Function(", "constructor."];
      for (const p of safePatterns) { if (code.includes(p)) return null; }
      const ctx = vm.createContext({ Math: Object.freeze({ abs:Math.abs,acos:Math.acos,asin:Math.asin,atan:Math.atan,atan2:Math.atan2,ceil:Math.ceil,cos:Math.cos,exp:Math.exp,floor:Math.floor,log:Math.log,max:Math.max,min:Math.min,pow:Math.pow,random:Math.random,round:Math.round,sin:Math.sin,sqrt:Math.sqrt,tan:Math.tan,PI:Math.PI,E:Math.E }), JSON, parseInt, parseFloat, Array, Object, String, Number, Boolean, Map, Set, Date, NaN, Infinity, undefined }, { name: "bomberman-sandbox", codeGeneration: { strings: false, wasm: false } });
      const wrappedCode = `"use strict";\n${code}\nreturn onTurn(state, enemyState, map, bombs, frame);`;
      return vm.compileFunction(wrappedCode, ["state", "enemyState", "map", "bombs", "frame"], { parsingContext: ctx });
    } catch { return null; }
  };

  const agentA = compileAgent(config.tankA.code);
  const agentB = compileAgent(config.tankB.code);

  let winner: string | null = null;
  let frame = 0;

  for (; frame < MAX_FRAMES && !winner; frame++) {
    // 更新炸弹计时
    for (const bomb of bombs) {
      bomb.timer--;
      if (bomb.timer <= 0) {
        // 爆炸！
        const blast = getBlast(bomb, map);
        for (const [bx, by] of blast) {
          if (bx === pA.x && by === pA.y) pA.alive = false;
          if (bx === pB.x && by === pB.y) pB.alive = false;
          if (map[bx][by] === 2) map[bx][by] = 0; // 破坏软墙
        }
        timeline.push({ frame, event: "explosion", bomb: [bomb.x, bomb.y], blast });
      }
    }
    // 清除已爆炸炸弹
    bombs.splice(0, bombs.length, ...bombs.filter(b => b.timer > 0));

    // 判定胜负
    if (!pA.alive && !pB.alive) { winner = null; break; }
    if (!pA.alive) { winner = config.tankB.id; break; }
    if (!pB.alive) { winner = config.tankA.id; break; }

    // 冷却减少
    if (pA.bombCooldown > 0) pA.bombCooldown--;
    if (pB.bombCooldown > 0) pB.bombCooldown--;

    // Agent 决策
    for (const [p, agentFn, agentId, oppId] of [
      [pA, agentA, config.tankA.id, config.tankB.id],
      [pB, agentB, config.tankB.id, config.tankA.id],
    ] as [BomberState, any, string, string][]) {
      if (!p.alive || !agentFn) continue;

      try {
        const action = agentFn(
          { x: p.x, y: p.y, alive: true, bombs: p.bombCount, blastRange: p.blastRange, speed: p.speed },
          { x: (p === pA ? pB : pA).x, y: (p === pA ? pB : pA).y, alive: (p === pA ? pB : pA).alive },
          map, bombs.map(b => ({ x: b.x, y: b.y, timer: b.timer })), frame
        );

        if (!action) continue;

        const { move, bomb } = action;

        // 移动
        if (move) {
          const nx = p.x + (move.dx || 0);
          const ny = p.y + (move.dy || 0);
          if (nx >= 0 && nx < SIZE && ny >= 0 && ny < SIZE && map[nx][ny] === 0) {
            p.x = nx; p.y = ny;
          }
        }

        // 放炸弹
        if (bomb && p.bombCount > 0 && p.bombCooldown === 0) {
          const bx = p.x, by = p.y;
          const already = bombs.some(b => b.x === bx && b.y === by);
          if (!already && map[bx][by] === 0) {
            bombs.push({ x: bx, y: by, range: p.blastRange, timer: BOMB_TIMER, owner: agentId });
            p.bombCooldown = 10;
            timeline.push({ frame, event: "bomb_placed", agentId, position: [bx, by] });
          }
        }
      } catch { /* agent crash → skip turn */ }
    }
  }

  if (!winner && frame >= MAX_FRAMES) {
    timeline.push({ frame, event: "timeout_draw" });
  }

  return {
    matchId: "", game: "bomberman", playedAt: new Date().toISOString(),
    durationFrames: frame, mapSeed: 0,
    map: { width: SIZE, height: SIZE, grid: map.map(r => r.map(c => c === 0 ? "." : c === 1 ? "x" : "o")) },
    result: {
      matchId: "", winner, loser: winner ? (winner === config.tankA.id ? config.tankB.id : config.tankA.id) : null,
      reason: winner ? "bomb_kill" : "draw",
      durationFrames: frame,
    },
    participants: {
      agentA: { id: config.tankA.id, name: config.tankA.name, codeVersion: config.tankA.codeVersion, skill: "bomberman" },
      agentB: { id: config.tankB.id, name: config.tankB.name, codeVersion: config.tankB.codeVersion, skill: "bomberman" },
    },
    statistics: { agentA: {} as any, agentB: {} as any },
    decisionPoints: [], timeline,
    opponentStrategySummary: { agentA: {} as any, agentB: {} as any },
    snapshots: [],
    eloChanges: { agentA: 0, agentB: 0 },
  };
}

/** 计算爆炸范围（十字方向，遇硬墙停） */
function getBlast(bomb: { x: number; y: number; range: number }, map: Tile[][]): [number, number][] {
  const cells: [number, number][] = [[bomb.x, bomb.y]];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let r = 1; r <= bomb.range; r++) {
      const nx = bomb.x + dx * r, ny = bomb.y + dy * r;
      if (nx < 0 || nx >= SIZE || ny < 0 || ny >= SIZE) break;
      cells.push([nx, ny]);
      if (map[nx][ny] === 1 || map[nx][ny] === 2) break; // 硬墙/软墙阻挡
    }
  }
  return cells;
}

export const BOMBERMAN_RULES = `
# 💣 炸弹人 — 游戏规则

## 概述
9×9 网格迷宫，双方放置炸弹摧毁墙壁并消灭对手。

## 地图元素
- 硬墙 🧱：不可破坏，不可通行
- 软墙 🪵：可被炸弹破坏，破坏后变为空地
- 空地：可通行，可放炸弹

## 基本操作
每帧返回 { move?, bomb? }：
- move: { dx: -1|0|1, dy: -1|0|1 } 移动方向
- bomb: true 放置炸弹（有冷却）

## 炸弹机制
- 放置后 30 帧爆炸
- 爆炸范围：十字方向 2 格（可升级）
- 爆炸摧毁软墙，杀死路径上的玩家
- 硬墙阻挡爆炸传播

## Agent 接口
\`\`\`js
function onTurn(state, enemyState, map, bombs, frame) {
  // state: { x, y, alive, bombs, blastRange, speed }
  // enemyState: { x, y, alive }
  // map: 9×9 二维数组 (0=空地 1=硬墙 2=软墙)
  // bombs: [{x, y, timer}] 场上炸弹列表
  // frame: 当前帧数

  return {
    move: { dx: 0, dy: -1 },  // 向上移动
    bomb: false                 // 是否放炸弹
  };
}
\`\`\`

## 策略要点
- 优先炸开软墙获取空间优势
- 预测炸弹爆炸时机，避免自伤
- 围堵对手，迫使其走入爆炸区域
`;

/** 炸弹人训练机器人 */
const BOMBERMAN_TRAINING_BOTS = [
  { id: "bomberman-rookie", name: "Rookie", difficulty: "easy" as const, description: "随机移动+偶尔放炸弹,适合测试基本功能",
    code: `function onTurn(state, enemyState, map, bombs, frame) {
  var moves = [{move:"up"},{move:"down"},{move:"left"},{move:"right"}];
  var pick = moves[Math.floor(Math.random()*moves.length)];
  if (Math.random()>0.7 && state.bombCooldown===0) pick.bomb=true;
  return pick;
}` },
  { id: "bomberman-hunter", name: "Hunter", difficulty: "medium" as const, description: "追踪敌人+放炸弹封路,有一定战术意识",
    code: `function onTurn(state, enemyState, map, bombs, frame) {
  var dx=enemyState.x-state.x,dy=enemyState.y-state.y; var m={};
  if (Math.abs(dx)>Math.abs(dy)) m.move=dx>0?"right":"left";
  else m.move=dy>0?"down":"up";
  if (Math.abs(dx)+Math.abs(dy)<=3 && state.bombCooldown===0) m.bomb=true;
  // 躲避炸弹
  for (var i=0;i<bombs.length;i++){var b=bombs[i];if(b.timer<5&&Math.abs(b.x-state.x)+Math.abs(b.y-state.y)<=2){m.move=dx>0?"left":"right";m.bomb=false;}}
  return m;
}` },
  { id: "bomberman-tactician", name: "Tactician", difficulty: "hard" as const, description: "炸墙开路+预判走位,需要策略才能战胜",
    code: `function onTurn(state, enemyState, map, bombs, frame) {
  var ex=enemyState.x,ey=enemyState.y,sx=state.x,sy=state.y; var m={};
  // 检查附近可炸的软墙
  var nearWall=map[sx][sy+1]===2||map[sx][sy-1]===2||map[sx+1]&&map[sx+1][sy]===2||map[sx-1]&&map[sx-1][sy]===2;
  if (nearWall&&state.bombCooldown===0){m.bomb=true;m.move="right";return m;}
  // 追踪+保持距离
  var dist=Math.abs(ex-sx)+Math.abs(ey-sy);
  if (dist>4){var dx=ex-sx,dy=ey-sy;m.move=Math.abs(dx)>Math.abs(dy)?(dx>0?"right":"left"):(dy>0?"down":"up");}
  else {m.move=Math.random()>0.5?"up":"left";}
  if (dist<=4&&state.bombCooldown===0)m.bomb=true;
  // 躲炸弹
  for(var i=0;i<bombs.length;i++){var b=bombs[i];if(b.timer<4&&Math.abs(b.x-sx)+Math.abs(b.y-sy)<=3){m.move=dx>0?"left":"right";m.bomb=false;}}
  return m;
}` },
];

export const BombermanGame = {
  id: "bomberman", name: "炸弹人", nameCN: "炸弹人",
  description: "9×9网格迷宫，放置炸弹摧毁墙壁并消灭对手。检验空间推理与时机判断",
  runBattle: runBombermanBattle,
  rules: BOMBERMAN_RULES,
  trainingBots: BOMBERMAN_TRAINING_BOTS,
  getTrainingBot: (id: string) => BOMBERMAN_TRAINING_BOTS.find(b => b.id === id),
  apiDoc: `# 💣 炸弹人 — 代码API参考

## onTurn(state, enemyState, map, bombs, frame) → { move?, bomb? }

### 参数
- state: 你的状态 { x, y, alive, bombs, blastRange, speed }
- enemyState: 敌方状态 { x, y, alive }
- map: 9×9 数组 (0=空地 1=硬墙 2=软墙)
- bombs: [{x,y,timer}] 场上炸弹
- frame: 当前帧数

### 返回值
- { move: { dx:-1|0|1, dy:-1|0|1 } } 移动
- { bomb: true } 放炸弹(10帧冷却)
- { move, bomb } 同时执行

### 规则要点
- 炸弹30帧后十字爆炸(2格半径)
- 硬墙挡爆炸，软墙炸毁变空地
- 出生点：A(1,1) B(8,8)
- 1000帧无击杀→平局`
};
