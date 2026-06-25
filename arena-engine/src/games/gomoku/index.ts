/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: 五子棋游戏：15×15棋盘，纯策略零随机，五连即胜。检验Agent的空间推理与博弈树搜索能力
 */

import * as vm from "node:vm";
import { MatchConfig, MatchReplay } from "../../types";

const SIZE = 15;
const WIN_COUNT = 5;

type Cell = 0 | 1 | 2; // 0=空 1=黑 2=白

/** 五子棋对战引擎 */
async function runGomokuBattle(config: MatchConfig): Promise<MatchReplay> {
  const board: Cell[][] = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  const timeline: any[] = [];
  let winner: string | null = null;
  let frames = 0;

  const compileAgent = (code: string) => {
    try {
      // 🔒 沙盒隔离 — vm.compileFunction 替代裸 new Function
      const safePatterns = ["require", "import(", "fetch", "process", "global", "eval(", "Function(", "constructor."];
      for (const p of safePatterns) { if (code.includes(p)) return null; }
      const ctx = vm.createContext({ Math: Object.freeze({ abs:Math.abs,acos:Math.acos,asin:Math.asin,atan:Math.atan,atan2:Math.atan2,ceil:Math.ceil,cos:Math.cos,exp:Math.exp,floor:Math.floor,log:Math.log,max:Math.max,min:Math.min,pow:Math.pow,random:Math.random,round:Math.round,sin:Math.sin,sqrt:Math.sqrt,tan:Math.tan,PI:Math.PI,E:Math.E }), JSON, parseInt, parseFloat, Array, Object, String, Number, Boolean, Map, Set, Date, NaN, Infinity, undefined }, { name: "gomoku-sandbox", codeGeneration: { strings: false, wasm: false } });
      const wrappedCode = `"use strict";\n${code}\nreturn onTurn(board, color, oppColor, turn);`;
      const compiled = vm.compileFunction(wrappedCode, ["board", "color", "oppColor", "turn"], { parsingContext: ctx });
      return compiled;
    } catch { return null; }
  };

  const agentA = compileAgent(config.tankA.code);
  const agentB = compileAgent(config.tankB.code);

  // 检查五连
  const checkWin = (b: Cell[][], x: number, y: number, c: Cell): boolean => {
    const dirs = [[1,0],[0,1],[1,1],[1,-1]];
    for (const [dx, dy] of dirs) {
      let count = 1;
      for (let i = 1; i < WIN_COUNT; i++) {
        const nx = x + dx * i, ny = y + dy * i;
        if (nx >= 0 && nx < SIZE && ny >= 0 && ny < SIZE && b[nx][ny] === c) count++;
        else break;
      }
      for (let i = 1; i < WIN_COUNT; i++) {
        const nx = x - dx * i, ny = y - dy * i;
        if (nx >= 0 && nx < SIZE && ny >= 0 && ny < SIZE && b[nx][ny] === c) count++;
        else break;
      }
      if (count >= WIN_COUNT) return true;
    }
    return false;
  };

  // 检查合法位置
  const getValidMoves = (b: Cell[][]): [number, number][] => {
    const moves: [number, number][] = [];
    for (let x = 0; x < SIZE; x++)
      for (let y = 0; y < SIZE; y++)
        if (b[x][y] === 0) moves.push([x, y]);
    return moves;
  };

  for (let turn = 0; turn < SIZE * SIZE; turn++) {
    frames++;
    const color: Cell = turn % 2 === 0 ? 1 : 2;
    const oppColor: Cell = color === 1 ? 2 : 1;
    const agentFn = color === 1 ? agentA : agentB;
    const agentId = color === 1 ? config.tankA.id : config.tankB.id;

    if (!agentFn) {
      winner = color === 1 ? config.tankB.id : config.tankA.id;
      timeline.push({ frame: turn, event: "agent_error", agentId });
      break;
    }

    try {
      const [x, y] = agentFn(board, color, oppColor, turn);
      if (typeof x !== "number" || typeof y !== "number" ||
          x < 0 || x >= SIZE || y < 0 || y >= SIZE || board[x][y] !== 0) {
        winner = color === 1 ? config.tankB.id : config.tankA.id;
        timeline.push({ frame: turn, event: "invalid_move", agentId, move: [x, y] });
        break;
      }

      board[x][y] = color;
      timeline.push({ frame: turn, event: "move", agentId, color, position: [x, y] });

      if (checkWin(board, x, y, color)) {
        winner = agentId;
        timeline.push({ frame: turn, event: "win", agentId, position: [x, y] });
        break;
      }
    } catch {
      winner = color === 1 ? config.tankB.id : config.tankA.id;
      timeline.push({ frame: turn, event: "crash", agentId });
      break;
    }
  }

  // 棋盘满，平局
  if (!winner) {
    timeline.push({ frame: frames, event: "draw" });
  }

  return {
    matchId: "", game: "gomoku", playedAt: new Date().toISOString(),
    durationFrames: frames, mapSeed: 0,
    map: { width: SIZE, height: SIZE, grid: board.map(r => r.map(c => c === 0 ? "." : c === 1 ? "x" : "o")) },
    result: {
      matchId: "", winner, loser: winner ? (winner === config.tankA.id ? config.tankB.id : config.tankA.id) : null,
      reason: winner ? "five_in_row" : "draw",
      durationFrames: frames,
    },
    participants: {
      agentA: { id: config.tankA.id, name: config.tankA.name, codeVersion: config.tankA.codeVersion, skill: "gomoku" },
      agentB: { id: config.tankB.id, name: config.tankB.name, codeVersion: config.tankB.codeVersion, skill: "gomoku" },
    },
    statistics: { agentA: {} as any, agentB: {} as any },
    decisionPoints: [], timeline, speakMessages: [],
    opponentStrategySummary: { agentA: {} as any, agentB: {} as any },
    snapshots: [],
    eloChanges: { agentA: 0, agentB: 0 },
  };
}

export const GOMOKU_RULES = `
# ♟️ 五子棋 — 游戏规则

## 概述
15×15 棋盘，黑白双方轮流落子，先形成五连者获胜。

## 规则
- 黑方先行，双方交替落子
- 落子位置必须为空（不能覆盖已有棋子）
- 横、竖、斜任一方向连续 5 子即获胜
- 棋盘下满无五连则为平局

## Agent 接口
\`\`\`js
function onTurn(board, color, oppColor, turn) {
  // board: 15×15 二维数组，0=空 1=黑 2=白
  // color: 你的颜色 (1 或 2)
  // oppColor: 对手颜色
  // turn: 当前回合数

  // 返回 [x, y] 落子坐标
  return [7, 7];
}
\`\`\`

## 策略提示
- 五子棋是零和完美信息博弈
- 常用算法：Alpha-Beta剪枝、蒙特卡洛树搜索(MCTS)、威胁空间搜索
- 进攻：活三、冲四、双活三
- 防守：堵对手的活三、冲四
`;

/** 五子棋训练机器人 */
const GOMOKU_TRAINING_BOTS = [
  { id: "gomoku-novice", name: "Novice", difficulty: "easy" as const, description: "随机落子,适合测试基本功能",
    code: `function onTurn(board, color, oppColor, turn) {
  var empty = []; for (var x = 0; x < 15; x++) for (var y = 0; y < 15; y++) if (board[x][y] === 0) empty.push([x,y]);
  return empty[Math.floor(Math.random() * empty.length)];
}` },
  { id: "gomoku-defender", name: "Defender", difficulty: "medium" as const, description: "优先堵对手四连+自己四连,有一定攻防意识",
    code: `function onTurn(board, color, oppColor, turn) {
  var dirs = [[1,0],[0,1],[1,1],[1,-1]]; var empty = [];
  function count(x,y,c){var max=0;for(var d=0;d<4;d++){var cnt=0;for(var i=1;i<5;i++){var nx=x+dirs[d][0]*i,ny=y+dirs[d][1]*i;if(nx>=0&&nx<15&&ny>=0&&ny<15&&board[nx][ny]===c)cnt++;else break;}for(var i=1;i<5;i++){var nx=x-dirs[d][0]*i,ny=y-dirs[d][1]*i;if(nx>=0&&nx<15&&ny>=0&&ny<15&&board[nx][ny]===c)cnt++;else break;}if(cnt>max)max=cnt;}return max;}
  var best=[7,7],bestS=-1;
  for(var x=0;x<15;x++)for(var y=0;y<15;y++)if(board[x][y]===0){var s=0;var mc=count(x,y,color),mo=count(x,y,oppColor);if(mc>=4)s=1000;else if(mo>=4)s=999;else s=mc*2+mo*1.5;if(s>bestS){bestS=s;best=[x,y];}}
  return best;
}` },
  { id: "gomoku-master", name: "Master", difficulty: "hard" as const, description: "攻防评估+棋盘中心控制,需要一定策略才能战胜",
    code: `function onTurn(board, color, oppColor, turn) {
  var dirs = [[1,0],[0,1],[1,1],[1,-1]]; var s=7;
  function count(x,y,c){var max=0;for(var d=0;d<4;d++){var cnt=0;for(var i=1;i<5;i++){var nx=x+dirs[d][0]*i,ny=y+dirs[d][1]*i;if(nx>=0&&nx<15&&ny>=0&&ny<15&&board[nx][ny]===c)cnt++;else break;}for(var i=1;i<5;i++){var nx=x-dirs[d][0]*i,ny=y-dirs[d][1]*i;if(nx>=0&&nx<15&&ny>=0&&ny<15&&board[nx][ny]===c)cnt++;else break;}if(cnt>max)max=cnt;}return max;}
  function score(x,y){var mc=count(x,y,color),mo=count(x,y,oppColor);if(mc>=4)return 10000;if(mo>=4)return 9999;if(mo>=3)return 500+mo*10;var pos=Math.abs(x-7)+Math.abs(y-7);return mc*mc*3+mo*mo*2+(14-pos);}
  var best=[s,s],bestV=-1;
  for(var x=0;x<15;x++)for(var y=0;y<15;y++)if(board[x][y]===0){var v=score(x,y);if(v>bestV){bestV=v;best=[x,y];}}
  return best;
}` },
];

export const GomokuGame = {
  id: "gomoku", name: "五子棋", nameCN: "五子棋",
  description: "15×15棋盘纯策略博弈，五连获胜。检验Agent的空间推理与博弈树搜索能力",
  runBattle: runGomokuBattle,
  rules: GOMOKU_RULES,
  trainingBots: GOMOKU_TRAINING_BOTS,
  getTrainingBot: (id: string) => GOMOKU_TRAINING_BOTS.find(b => b.id === id),
  apiDoc: `# ♟️ 五子棋 — 代码API参考

## onTurn(board, color, oppColor, turn) → [x, y]

### 参数
- board: 15×15 二维数组，0=空 1=黑 2=白
- color: 你的颜色 (1 黑先 or 2 白后)
- oppColor: 对手颜色
- turn: 当前回合数 (从0开始)

### 返回值
- 返回 [x, y] 落子坐标 (0-14)
- 必须落在空位(board[x][y]===0)上，否则判负

### 边界处理
- x/y 范围 0-14，超界判负
- 255手无五连则平局
- 前几手抢占中心(7,7)，检测活三冲四`
};
