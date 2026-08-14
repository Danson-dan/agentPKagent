/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: 五子棋游戏：15×15棋盘，纯策略零随机，五连即胜。检验Agent的空间推理与博弈树搜索能力
 */

import { MatchConfig, MatchReplay } from "../../types";
import { compileBoardAgent, type AgentHandle } from "../../isolated-sandbox";

const SIZE = 15;
const WIN_COUNT = 5;

type Cell = 0 | 1 | 2; // 0=空 1=黑 2=白

/** 五子棋对战引擎 */
async function runGomokuBattle(config: MatchConfig): Promise<MatchReplay> {
  const board: Cell[][] = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  const timeline: any[] = [];
  const decisionPoints: any[] = [];
  let movesA = 0, movesB = 0;
  let winner: string | null = null;
  let frames = 0;

  // 🔒 Worker Threads 沙盒 — 真超时 + 进程隔离
  const compiledA = await compileBoardAgent(config.tankA.code, ["board", "color", "oppColor", "turn"]);
  const compiledB = await compileBoardAgent(config.tankB.code, ["board", "color", "oppColor", "turn"]);
  const agentA: AgentHandle | null = compiledA.success ? compiledA.handle : null;
  const agentB: AgentHandle | null = compiledB.success ? compiledB.handle : null;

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
    const agent = color === 1 ? agentA : agentB;
    const agentId = color === 1 ? config.tankA.id : config.tankB.id;

    if (!agent) {
      winner = color === 1 ? config.tankB.id : config.tankA.id;
      timeline.push({ frame: turn, event: "agent_error", agentId });
      break;
    }

    try {
      const exec = await agent.execute([board, color, oppColor, turn], 200);
      if (!exec.success) {
        winner = color === 1 ? config.tankB.id : config.tankA.id;
        timeline.push({ frame: turn, event: exec.errorType === "timeout" ? "agent_timeout" : "agent_error", agentId, error: exec.error });
        break;
      }
      const [x, y] = exec.result as [number, number];
      if (typeof x !== "number" || typeof y !== "number" ||
          x < 0 || x >= SIZE || y < 0 || y >= SIZE || board[x][y] !== 0) {
        winner = color === 1 ? config.tankB.id : config.tankA.id;
        timeline.push({ frame: turn, event: "invalid_move", agentId, move: [x, y] });
        break;
      }

      board[x][y] = color;
      timeline.push({ frame: turn, event: "move", agentId, color, position: [x, y] });
      // 🔥 记录决策点（供回放决策面板展示）+ 统计落子数；damageDealt=形成五连(胜)
      const won = checkWin(board, x, y, color);
      decisionPoints.push({
        frame: turn, agentId, type: "move",
        context: `第${turn + 1}回合落子 [${x},${y}]`,
        decisionMade: `[${x},${y}]`,
        alternatives: [],
        outcome: { description: won ? "形成五连" : "落子", damageDealt: won },
      });
      if (color === 1) movesA++; else movesB++;

      if (won) {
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
    statistics: {
      agentA: { movesPlayed: movesA, result: winner === config.tankA.id ? "win" : winner === null ? "draw" : "loss" },
      agentB: { movesPlayed: movesB, result: winner === config.tankB.id ? "win" : winner === null ? "draw" : "loss" },
    },
    decisionPoints, timeline, speakMessages: [],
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
  { id: "gomoku-master", name: "Master", difficulty: "hard" as const, description: "Alpha-Beta剪枝搜索+迭代加深+节点上限,需要博弈树搜索能力才能战胜",
    code: `function onTurn(board, color, oppColor, turn) {
  var S=15,D=[[1,0],[0,1],[1,1],[1,-1]];
  var MAX_NODES=15000; // 节点上限，防止超时
  var nodesVisited=0;   // 全局节点计数器
  var searchAborted=false; // 是否因节点上限中断
  // 棋型评估 — 识别活三/冲四/活四等
  function evalCell(b,x,y,c){
    var v=0;
    for(var d=0;d<4;d++){
      var dx=D[d][0],dy=D[d][1],cnt=1,ol=0,or=0;
      for(var i=1;i<5;i++){
        var nx=x+dx*i,ny=y+dy*i;
        if(nx>=0&&nx<S&&ny>=0&&ny<S&&b[nx][ny]===c)cnt++;
        else{if(nx>=0&&nx<S&&ny>=0&&ny<S&&b[nx][ny]===0)or=1;break;}
      }
      for(var i=1;i<5;i++){
        var nx=x-dx*i,ny=y-dy*i;
        if(nx>=0&&nx<S&&ny>=0&&ny<S&&b[nx][ny]===c)cnt++;
        else{if(nx>=0&&nx<S&&ny>=0&&ny<S&&b[nx][ny]===0)ol=1;break;}
      }
      var op=ol+or;
      if(cnt>=5)v+=100000;         // 五连
      else if(cnt===4&&op===2)v+=10000; // 活四
      else if(cnt===4&&op===1)v+=1000;  // 冲四
      else if(cnt===3&&op===2)v+=1000;  // 活三
      else if(cnt===3&&op===1)v+=100;   // 眠三
      else if(cnt===2&&op===2)v+=80;    // 活二
      else if(cnt===2&&op===1)v+=10;    // 眠二
    }
    return v;
  }
  // 全局局面评估
  function evalBoard(b,my,op){
    var s=0;
    for(var x=0;x<S;x++)for(var y=0;y<S;y++){
      if(b[x][y]===my)s+=evalCell(b,x,y,my);
      else if(b[x][y]===op)s-=evalCell(b,x,y,op);
    }
    return s;
  }
  // 候选走法 — 已有棋子周围2格，按中心距离排序
  function getMoves(b){
    var seen={},cand=[];
    for(var x=0;x<S;x++)for(var y=0;y<S;y++)if(b[x][y]!==0){
      for(var dx=-2;dx<=2;dx++)for(var dy=-2;dy<=2;dy++){
        var nx=x+dx,ny=y+dy;
        if(nx>=0&&nx<S&&ny>=0&&ny<S&&b[nx][ny]===0&&!seen[nx*S+ny]){
          seen[nx*S+ny]=1;cand.push([nx,ny]);
        }
      }
    }
    if(!cand.length)cand.push([7,7]);
    cand.sort(function(a,b){return(Math.abs(a[0]-7)+Math.abs(a[1]-7))-(Math.abs(b[0]-7)+Math.abs(b[1]-7));});
    return cand.slice(0,20);
  }
  // Alpha-Beta 剪枝搜索（带节点上限）
  function ab(b,depth,alpha,beta,isMax,my,op,lx,ly){
    // 节点上限检查
    nodesVisited++;
    if(nodesVisited>MAX_NODES){searchAborted=true;return evalBoard(b,my,op);}
    // 上一步已形成五连 → 立即返回
    if(lx>=0){
      var ev=evalCell(b,lx,ly,isMax?op:my);
      if(ev>=100000)return isMax?-100000+depth:100000-depth;
    }
    if(depth===0||searchAborted)return evalBoard(b,my,op);
    var moves=getMoves(b);
    if(!moves.length)return 0;
    if(isMax){
      var best=-Infinity;
      for(var i=0;i<moves.length;i++){
        var m=moves[i];b[m[0]][m[1]]=my;
        var v=ab(b,depth-1,alpha,beta,false,my,op,m[0],m[1]);
        b[m[0]][m[1]]=0;if(searchAborted)return v;
        if(v>best)best=v;
        if(v>alpha)alpha=v;
        if(alpha>=beta)break;
      }
      return best;
    }else{
      var best=Infinity;
      for(var i=0;i<moves.length;i++){
        var m=moves[i];b[m[0]][m[1]]=op;
        var v=ab(b,depth-1,alpha,beta,true,my,op,m[0],m[1]);
        b[m[0]][m[1]]=0;if(searchAborted)return v;
        if(v<best)best=v;
        if(v<beta)beta=v;
        if(alpha>=beta)break;
      }
      return best;
    }
  }
  // 🔥 迭代加深：2→4→6层，节点上限即停
  function searchAtDepth(d){
    nodesVisited=0;searchAborted=false;
    var best=[7,7],bestV=-Infinity;
    var moves=getMoves(board);
    for(var i=0;i<moves.length;i++){
      var m=moves[i];
      board[m[0]][m[1]]=color;
      if(evalCell(board,m[0],m[1],color)>=100000){board[m[0]][m[1]]=0;return m;}
      var v=ab(board,d-1,-Infinity,Infinity,false,color,oppColor,m[0],m[1]);
      board[m[0]][m[1]]=0;
      if(v>bestV){bestV=v;best=m;}
    }
    return best;
  }
  // 自适应深度：开局2层，中局先试4层（超限回退），残局6层
  var targetDepth=turn<6?2:turn<25?4:6;
  var result=searchAtDepth(targetDepth);
  // 如果搜索被中断且有更深预算，保持当前最佳（已经搜了部分深度）
  return result;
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
