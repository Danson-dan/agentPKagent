/**
 * @Author: Danson zheng
 * @Date: 2026-06-29
 * @Description: 围棋引擎 — 9×9棋盘，气/提子/劫/领地计分，沙盒执行Agent代码
 */
import * as vm from "node:vm";
import { MatchConfig, MatchReplay } from "../../types";

const SIZE = 9;
type Stone = 1 | 2; // 1=黑 2=白
type Board = (Stone | null)[][];

function cloneBoard(b: Board): Board { return b.map(r => [...r]); }

/** 获取一方的所有棋子位置 */
function getGroup(board: Board, x: number, y: number, color: Stone): [number, number][] {
  const visited = new Set<string>();
  const group: [number, number][] = [];
  const stack: [number, number][] = [[x, y]];
  visited.add(`${x},${y}`);
  while (stack.length) {
    const [cx, cy] = stack.pop()!;
    group.push([cx, cy]);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx >= 0 && nx < SIZE && ny >= 0 && ny < SIZE && !visited.has(`${nx},${ny}`) && board[nx][ny] === color) {
        visited.add(`${nx},${ny}`);
        stack.push([nx, ny]);
      }
    }
  }
  return group;
}

/** 计算一块棋的气数 */
function countLiberties(board: Board, group: [number, number][]): number {
  const liberties = new Set<string>();
  for (const [x, y] of group) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && nx < SIZE && ny >= 0 && ny < SIZE && !board[nx][ny]) {
        liberties.add(`${nx},${ny}`);
      }
    }
  }
  return liberties.size;
}

/** 提走死子，返回提子数 */
function removeDeadStones(board: Board, color: Stone): number {
  const opponentColor: Stone = color === 1 ? 2 : 1;
  let removed = 0;
  for (let x = 0; x < SIZE; x++) {
    for (let y = 0; y < SIZE; y++) {
      if (board[x][y] === opponentColor) {
        const group = getGroup(board, x, y, opponentColor);
        if (countLiberties(board, group) === 0) {
          for (const [gx, gy] of group) { board[gx][gy] = null; removed++; }
        }
      }
    }
  }
  return removed;
}

/** 判断是否自杀（落子后自己的气为0且无法提对方子） */
function isSuicide(board: Board, x: number, y: number, color: Stone): boolean {
  const testBoard = cloneBoard(board);
  testBoard[x][y] = color;
  const group = getGroup(testBoard, x, y, color);
  return countLiberties(testBoard, group) === 0;
}

/** 中国规则计分（数子法） */
function countScore(board: Board): { black: number; white: number } {
  const visited = new Set<string>();
  let blackTerritory = 0, whiteTerritory = 0;

  for (let x = 0; x < SIZE; x++) {
    for (let y = 0; y < SIZE; y++) {
      if (board[x][y] !== null || visited.has(`${x},${y}`)) continue;
      // BFS 找空地连通块
      const region: [number, number][] = [];
      const stack: [number, number][] = [[x, y]];
      visited.add(`${x},${y}`);
      const borderColors = new Set<Stone>();
      while (stack.length) {
        const [cx, cy] = stack.pop()!;
        region.push([cx, cy]);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || nx >= SIZE || ny < 0 || ny >= SIZE) continue;
          if (board[nx][ny] === null) {
            if (!visited.has(`${nx},${ny}`)) { visited.add(`${nx},${ny}`); stack.push([nx, ny]); }
          } else {
            borderColors.add(board[nx][ny]!);
          }
        }
      }
      if (borderColors.size === 1) {
        const owner = [...borderColors][0];
        if (owner === 1) blackTerritory += region.length;
        else whiteTerritory += region.length;
      }
    }
  }
  return { black: blackTerritory, white: whiteTerritory };
}

/** 围棋对战引擎 */
async function runGoBattle(config: MatchConfig): Promise<MatchReplay> {
  const board: Board = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
  const timeline: any[] = [];
  let winner: string | null = null;
  let frames = 0;
  let consecutivePasses = 0;
  let prevBoard: Board | null = null; // 用于劫检测
  const MAX_MOVES = SIZE * SIZE * 2;

  const compileAgent = (code: string) => {
    try {
      const safePatterns = ["require", "import(", "fetch", "process", "global", "eval(", "Function(", "constructor."];
      for (const p of safePatterns) { if (code.includes(p)) return null; }
      const ctx = vm.createContext({ Math: Object.freeze({ abs:Math.abs,ceil:Math.ceil,floor:Math.floor,max:Math.max,min:Math.min,random:Math.random,round:Math.round,sqrt:Math.sqrt,PI:Math.PI }), JSON, parseInt, parseFloat, Array, Object, String, Number, Boolean, Map, Set, Date, NaN, Infinity, undefined }, { name: "go-sandbox", codeGeneration: { strings: false, wasm: false } });
      const wrappedCode = `"use strict";\n${code}\nreturn onTurn(board, color, oppColor, passCount);`;
      const compiled = vm.compileFunction(wrappedCode, ["board", "color", "oppColor", "passCount"], { parsingContext: ctx });
      return compiled;
    } catch { return null; }
  };

  const agentA = compileAgent(config.tankA.code);
  const agentB = compileAgent(config.tankB.code);

  for (let moveNum = 0; moveNum < MAX_MOVES; moveNum++) {
    frames++;
    const color: Stone = moveNum % 2 === 0 ? 1 : 2;
    const oppColor: Stone = color === 1 ? 2 : 1;
    const agentFn = color === 1 ? agentA : agentB;
    const agentId = color === 1 ? config.tankA.id : config.tankB.id;

    if (!agentFn) { winner = color === 1 ? config.tankB.id : config.tankA.id; timeline.push({ frame: moveNum, event: "agent_error", agentId }); break; }

    try {
      const move: any = agentFn(board, color, oppColor, consecutivePasses);
      // pass: 空字符串、"pass"、null、undefined
      if (!move || move === "pass" || (Array.isArray(move) && move[0] === "pass")) {
        consecutivePasses++;
        timeline.push({ frame: moveNum, event: "pass", agentId, color });
        if (consecutivePasses >= 2) {
          const score = countScore(board);
          const blackTotal = score.black;
          const whiteTotal = score.white + 6.5; // 贴目
          winner = blackTotal > whiteTotal ? (color === 1 ? config.tankA.id : config.tankB.id) : (color === 1 ? config.tankB.id : config.tankA.id);
          timeline.push({ frame: moveNum, event: "game_end", score: { black: blackTotal, white: whiteTotal, komi: 6.5 } });
          break;
        }
        continue;
      }

      // [x, y] 落子坐标
      const x = move[0], y = move[1];
      if (typeof x !== "number" || typeof y !== "number" || x < 0 || x >= SIZE || y < 0 || y >= SIZE || board[x][y] !== null) {
        winner = color === 1 ? config.tankB.id : config.tankA.id;
        timeline.push({ frame: moveNum, event: "invalid_move", agentId, move });
        break;
      }

      // 自杀检测
      if (isSuicide(board, x, y, color)) {
        winner = color === 1 ? config.tankB.id : config.tankA.id;
        timeline.push({ frame: moveNum, event: "suicide", agentId, move: [x, y] });
        break;
      }

      // 劫检测（不能重复上一步的局面）
      const snapshot = cloneBoard(board);
      board[x][y] = color;
      const captured = removeDeadStones(board, color);
      if (prevBoard && boardsEqual(board, prevBoard)) {
        winner = color === 1 ? config.tankB.id : config.tankA.id;
        timeline.push({ frame: moveNum, event: "ko_violation", agentId });
        break;
      }

      prevBoard = snapshot;
      consecutivePasses = 0;
      timeline.push({ frame: moveNum, event: "move", agentId, color, position: [x, y], captured });
    } catch {
      winner = color === 1 ? config.tankB.id : config.tankA.id;
      timeline.push({ frame: moveNum, event: "crash", agentId });
      break;
    }
  }

  if (!winner) timeline.push({ frame: frames, event: "draw" });

  return {
    matchId: "", game: "go", playedAt: new Date().toISOString(),
    durationFrames: frames, mapSeed: 0,
    map: { width: SIZE, height: SIZE, grid: board.map(r => r.map(c => c === 1 ? "x" as any : c === 2 ? "o" as any : "." as any)) },
    result: {
      matchId: "", winner, loser: winner ? (winner === config.tankA.id ? config.tankB.id : config.tankA.id) : null,
      reason: winner ? "combat_kill" : "draw", durationFrames: frames,
    },
    participants: {
      agentA: { id: config.tankA.id, name: config.tankA.name, codeVersion: config.tankA.codeVersion, skill: "go" },
      agentB: { id: config.tankB.id, name: config.tankB.name, codeVersion: config.tankB.codeVersion, skill: "go" },
    },
    statistics: { agentA: {} as any, agentB: {} as any },
    decisionPoints: [], timeline, speakMessages: [],
    opponentStrategySummary: { agentA: {} as any, agentB: {} as any },
    snapshots: [], eloChanges: { agentA: 0, agentB: 0 },
  };
}

function boardsEqual(a: Board, b: Board): boolean {
  for (let x = 0; x < SIZE; x++) for (let y = 0; y < SIZE; y++) if (a[x][y] !== b[x][y]) return false;
  return true;
}

export const GO_RULES = `
# ⚫ 围棋 — 游戏规则

## 概述
9×9 棋盘，黑白双方轮流落子或pass。占地多者胜，黑方贴6.5目。

## 规则
- 黑方先行，落子到空交叉点
- 无气的子被提走
- 禁止自杀（落子后己方无气且不能提对方子）
- 劫争：不能重复上一手局面
- pass跳过一手，双方连续pass则终局
- 中国规则数子法，黑贴6.5目

## Agent 接口
\`\`\`js
function onTurn(board, color, oppColor, passCount) {
  // board: 9×9 二维数组，null=空 1=黑 2=白
  // color: 你的颜色 (1黑 or 2白)
  // oppColor: 对手颜色
  // passCount: 当前连续pass次数

  // 返回 [x, y] 落子坐标 或 "pass" 跳过
  return [4, 4];
}
\`\`\`
`;

const GO_TRAINING_BOTS = [
  { id: "go-random", name: "Random", difficulty: "easy" as const, description: "随机合法位置",
    code: `function onTurn(board, color, oppColor, passCount) {
  var empty = []; for (var x = 0; x < 9; x++) for (var y = 0; y < 9; y++) if (board[x][y] === null) empty.push([x,y]);
  return empty.length > 0 ? empty[Math.floor(Math.random() * empty.length)] : "pass";
}` },
  { id: "go-center", name: "Center", difficulty: "medium" as const, description: "偏好中心+简单吃子",
    code: `function onTurn(board, color, oppColor, passCount) {
  function countLib(b,x,y,c){var v={},s=[[x,y]];v[x+','+y]=1;var h=0;while(h<s.length){var cx=s[h][0],cy=s[h][1];h++;for(var d=0;d<4;d++){var nx=cx+[1,-1,0,0][d],ny=cy+[0,0,1,-1][d];if(nx>=0&&nx<9&&ny>=0&&ny<9){if(b[nx][ny]===null){v[nx+','+ny]=1}else if(b[nx][ny]===c&&!v[nx+','+ny]){v[nx+','+ny]=1;s.push([nx,ny])}}}}return Object.keys(v).length-s.length;}
  var empty=[],best=null,bs=-1;
  for(var x=0;x<9;x++)for(var y=0;y<9;y++)if(board[x][y]===null){
    var s=0;var d=Math.abs(4-x)+Math.abs(4-y);
    for(var dx=-1;dx<=1;dx++)for(var dy=-1;dy<=1;dy++){
      var nx=x+dx,ny=y+dy;if(nx>=0&&nx<9&&ny>=0&&ny<9&&board[nx][ny]===oppColor)s+=2;
    }
    if(s>bs||(s===bs&&d<(best?Math.abs(4-best[0])+Math.abs(4-best[1]):99))){bs=s;best=[x,y];}
  }
  return best||"pass";
}` },
];

export const GoGame = {
  id: "go", name: "围棋", nameCN: "围棋",
  description: "9×9棋盘占地博弈，气尽则亡。检验Agent的空间感知与全局战略能力",
  runBattle: runGoBattle,
  rules: GO_RULES,
  trainingBots: GO_TRAINING_BOTS,
  getTrainingBot: (id: string) => GO_TRAINING_BOTS.find(b => b.id === id),
  apiDoc: `# ⚫ 围棋 — 代码API参考

## onTurn(board, color, oppColor, passCount) → [x,y] | "pass"

### 参数
- board: 9×9 二维数组，null=空 1=黑 2=白
- color: 你的颜色 (1黑先 or 2白后)
- oppColor: 对手颜色
- passCount: 当前连续pass次数(达到2则终局)

### 返回值
- [x,y] 落子坐标 (0-8)，或 "pass" 放弃本手
- 必须落在空位，不能自杀
- 不能违反劫规则(重复上一手局面)`,
};
