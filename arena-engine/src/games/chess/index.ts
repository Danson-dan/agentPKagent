/**
 * @Author: Danson zheng
 * @Date: 2026-06-29
 * @Description: 国际象棋引擎 — 8×8标准棋盘，UCI走法，沙盒执行Agent代码
 */
import { MatchConfig, MatchReplay } from "../../types";
import { compileBoardAgent, type AgentHandle } from "../../isolated-sandbox";

const SIZE = 8;
const INIT_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

// 棋子类型
type Piece = { type: string; color: "w" | "b" };
type Board = (Piece | null)[][];

/** 从FEN解析棋盘 */
function parseFEN(fen: string): { board: Board; turn: "w" | "b"; castling: string; ep: string } {
  const parts = fen.split(" ");
  const board: Board = Array.from({ length: 8 }, () => Array(8).fill(null));
  const rows = parts[0].split("/");
  for (let y = 0; y < 8; y++) {
    let x = 0;
    for (const ch of rows[y]) {
      if (ch >= "1" && ch <= "8") { x += parseInt(ch); continue; }
      const color = ch === ch.toUpperCase() ? "w" : "b";
      const type = ch.toLowerCase();
      board[x][y] = { type, color };
      x++;
    }
  }
  return { board, turn: parts[1] === "w" ? "w" : "b", castling: parts[2] || "", ep: parts[3] || "-" };
}

/** UCI走法解析 "e2e4" → {from:[4,6], to:[4,4]} (左上角是a8=[0,0]) */
function parseUCI(move: string): { from: [number, number]; to: [number, number]; promo?: string } | null {
  if (move.length < 4) return null;
  const fromX = move.charCodeAt(0) - 97;
  const fromY = 8 - parseInt(move[1]);
  const toX = move.charCodeAt(2) - 97;
  const toY = 8 - parseInt(move[3]);
  if (fromX < 0 || fromX > 7 || fromY < 0 || fromY > 7 || toX < 0 || toX > 7 || toY < 0 || toY > 7) return null;
  const promo = move.length > 4 ? move[4] : undefined;
  return { from: [fromX, fromY], to: [toX, toY], promo };
}

/** 生成合法走法列表 */
function generateLegalMoves(board: Board, color: "w" | "b", castling: string, ep: string): { from: [number, number]; to: [number, number]; promo?: string }[] {
  const moves: { from: [number, number]; to: [number, number]; promo?: string }[] = [];
  const enemy = color === "w" ? "b" : "w";

  const addMove = (from: [number, number], to: [number, number]) => {
    const newBoard = cloneBoard(board);
    newBoard[to[0]][to[1]] = newBoard[from[0]][from[1]];
    newBoard[from[0]][from[1]] = null;
    if (!isInCheck(newBoard, color)) {
      moves.push({ from, to });
    }
  };

  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 8; y++) {
      const piece = board[x][y];
      if (!piece || piece.color !== color) continue;
      const from: [number, number] = [x, y];

      switch (piece.type) {
        case "p": { // 兵
          const dir = color === "w" ? -1 : 1;
          const startRow = color === "w" ? 6 : 1;
          // 前进一步
          if (y + dir >= 0 && y + dir < 8 && !board[x][y + dir]) {
            if (y + dir === 0 || y + dir === 7) {
              for (const p of ["q", "r", "b", "n"]) moves.push({ from, to: [x, y + dir], promo: p });
            } else {
              addMove(from, [x, y + dir]);
            }
          }
          // 初始双步
          if (y === startRow && !board[x][y + dir] && !board[x][y + dir * 2]) {
            addMove(from, [x, y + dir * 2]);
          }
          // 吃子
          for (const dx of [-1, 1]) {
            const nx = x + dx;
            if (nx >= 0 && nx < 8 && y + dir >= 0 && y + dir < 8) {
              const target = board[nx][y + dir];
              if (target && target.color === enemy) {
                if (y + dir === 0 || y + dir === 7) {
                  for (const p of ["q", "r", "b", "n"]) moves.push({ from, to: [nx, y + dir], promo: p });
                } else {
                  addMove(from, [nx, y + dir]);
                }
              }
            }
          }
          // 过路兵
          if (ep !== "-") {
            const epX = ep.charCodeAt(0) - 97;
            const epY = 8 - parseInt(ep[1]);
            if (Math.abs(x - epX) === 1 && y + dir === epY) {
              addMove(from, [epX, epY]);
            }
          }
          break;
        }
        case "n": // 马
          for (const [dx, dy] of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]) {
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && nx < 8 && ny >= 0 && ny < 8 && (!board[nx][ny] || board[nx][ny]!.color === enemy)) {
              addMove(from, [nx, ny]);
            }
          }
          break;
        case "b": // 象
          for (const [dx, dy] of [[1,1],[1,-1],[-1,1],[-1,-1]]) {
            for (let i = 1; i < 8; i++) {
              const nx = x + dx * i, ny = y + dy * i;
              if (nx < 0 || nx >= 8 || ny < 0 || ny >= 8) break;
              if (!board[nx][ny]) { addMove(from, [nx, ny]); continue; }
              if (board[nx][ny]!.color === enemy) addMove(from, [nx, ny]);
              break;
            }
          }
          break;
        case "r": // 车
          for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
            for (let i = 1; i < 8; i++) {
              const nx = x + dx * i, ny = y + dy * i;
              if (nx < 0 || nx >= 8 || ny < 0 || ny >= 8) break;
              if (!board[nx][ny]) { addMove(from, [nx, ny]); continue; }
              if (board[nx][ny]!.color === enemy) addMove(from, [nx, ny]);
              break;
            }
          }
          break;
        case "q": // 后 (车+象)
          for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
            for (let i = 1; i < 8; i++) {
              const nx = x + dx * i, ny = y + dy * i;
              if (nx < 0 || nx >= 8 || ny < 0 || ny >= 8) break;
              if (!board[nx][ny]) { addMove(from, [nx, ny]); continue; }
              if (board[nx][ny]!.color === enemy) addMove(from, [nx, ny]);
              break;
            }
          }
          break;
        case "k": // 王
          for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && nx < 8 && ny >= 0 && ny < 8 && (!board[nx][ny] || board[nx][ny]!.color === enemy)) {
              addMove(from, [nx, ny]);
            }
          }
          // 王车易位
          if (!isInCheck(board, color)) {
            if (castling.includes(color === "w" ? "K" : "k")) {
              if (!board[5][y] && !board[6][y] && board[7][y]?.type === "r") {
                const b1 = cloneBoard(board); b1[5][y] = { type: "k", color }; b1[4][y] = null;
                if (!isInCheck(b1, color)) {
                  const b2 = cloneBoard(b1); b2[6][y] = { type: "k", color }; b2[5][y] = null;
                  if (!isInCheck(b2, color)) addMove(from, [6, y]);
                }
              }
            }
            if (castling.includes(color === "w" ? "Q" : "q")) {
              if (!board[3][y] && !board[2][y] && !board[1][y] && board[0][y]?.type === "r") {
                const b1 = cloneBoard(board); b1[3][y] = { type: "k", color }; b1[4][y] = null;
                if (!isInCheck(b1, color)) {
                  const b2 = cloneBoard(b1); b2[2][y] = { type: "k", color }; b2[3][y] = null;
                  if (!isInCheck(b2, color)) addMove(from, [2, y]);
                }
              }
            }
          }
          break;
      }
    }
  }
  return moves;
}

function cloneBoard(b: Board): Board { return b.map(r => r.map(c => c ? { ...c } : null)); }

function isInCheck(board: Board, color: "w" | "b"): boolean {
  let kx = -1, ky = -1;
  for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) {
    if (board[x][y]?.type === "k" && board[x][y]!.color === color) { kx = x; ky = y; break; }
  }
  if (kx < 0) return true;
  const enemy = color === "w" ? "b" : "w";
  const enemyMoves = generateRawMoves(board, enemy);
  return enemyMoves.some(m => m.to[0] === kx && m.to[1] === ky);
}

function generateRawMoves(board: Board, color: "w" | "b"): { to: [number, number] }[] {
  // 简化版：只返回攻击范围（用于将军检测，不需要完整合法走法生成）
  const attacks: { to: [number, number] }[] = [];
  const enemy = color === "w" ? "b" : "w";
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 8; y++) {
      const piece = board[x][y];
      if (!piece || piece.color !== color) continue;
      switch (piece.type) {
        case "p": { const dir = color === "w" ? -1 : 1;
          for (const dx of [-1, 1]) { const nx = x + dx, ny = y + dir;
            if (nx >= 0 && nx < 8 && ny >= 0 && ny < 8) attacks.push({ to: [nx, ny] }); } break; }
        case "n": for (const [dx, dy] of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]]) {
          const nx = x + dx, ny = y + dy; if (nx >= 0 && nx < 8 && ny >= 0 && ny < 8) attacks.push({ to: [nx, ny] }); } break;
        case "b": for (const [dx, dy] of [[1,1],[1,-1],[-1,1],[-1,-1]]) {
          for (let i = 1; i < 8; i++) { const nx = x + dx * i, ny = y + dy * i; if (nx < 0 || nx >= 8 || ny < 0 || ny >= 8) break; attacks.push({ to: [nx, ny] }); if (board[nx][ny]) break; } } break;
        case "r": for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          for (let i = 1; i < 8; i++) { const nx = x + dx * i, ny = y + dy * i; if (nx < 0 || nx >= 8 || ny < 0 || ny >= 8) break; attacks.push({ to: [nx, ny] }); if (board[nx][ny]) break; } } break;
        case "q": for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
          for (let i = 1; i < 8; i++) { const nx = x + dx * i, ny = y + dy * i; if (nx < 0 || nx >= 8 || ny < 0 || ny >= 8) break; attacks.push({ to: [nx, ny] }); if (board[nx][ny]) break; } } break;
        case "k": for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
          const nx = x + dx, ny = y + dy; if (nx >= 0 && nx < 8 && ny >= 0 && ny < 8) attacks.push({ to: [nx, ny] }); } break;
      }
    }
  }
  return attacks;
}

function boardToFEN(board: Board, turn: "w" | "b"): string {
  const rows: string[] = [];
  for (let y = 0; y < 8; y++) {
    let row = "", empty = 0;
    for (let x = 0; x < 8; x++) {
      if (!board[x][y]) { empty++; continue; }
      if (empty > 0) { row += empty; empty = 0; }
      const p = board[x][y]!;
      row += p.color === "w" ? p.type.toUpperCase() : p.type;
    }
    if (empty > 0) row += empty;
    rows.push(row);
  }
  return rows.join("/") + " " + turn;
}

/** 国际象棋对战引擎 */
async function runChessBattle(config: MatchConfig): Promise<MatchReplay> {
  let { board, turn, castling, ep } = parseFEN(INIT_FEN);
  const timeline: any[] = [];
  const decisionPoints: any[] = [];
  let movesA = 0, movesB = 0;
  let winner: string | null = null;
  let frames = 0;
  const MAX_MOVES = 200;

  // 🔒 Worker Threads 沙盒 — 真超时 + 进程隔离
  const compiledA = await compileBoardAgent(config.tankA.code, ["board", "color", "oppColor", "fen", "legalMoves"]);
  const compiledB = await compileBoardAgent(config.tankB.code, ["board", "color", "oppColor", "fen", "legalMoves"]);
  const agentA: AgentHandle | null = compiledA.success ? compiledA.handle : null;
  const agentB: AgentHandle | null = compiledB.success ? compiledB.handle : null;

  for (let moveNum = 0; moveNum < MAX_MOVES; moveNum++) {
    frames++;
    const color = turn;
    const oppColor = color === "w" ? "b" : "w";
    const agent = color === "w" ? agentA : agentB;
    const agentId = color === "w" ? config.tankA.id : config.tankB.id;

    if (!agent) { winner = oppColor === "w" ? config.tankA.id : config.tankB.id; timeline.push({ frame: moveNum, event: "agent_error", agentId }); break; }

    const legalMoves = generateLegalMoves(board, color, castling, ep);
    if (legalMoves.length === 0) {
      winner = isInCheck(board, color) ? (oppColor === "w" ? config.tankA.id : config.tankB.id) : null;
      timeline.push({ frame: moveNum, event: winner ? "checkmate" : "stalemate", agentId });
      break;
    }

    const uciMoves = legalMoves.map(m => {
      const from = String.fromCharCode(m.from[0] + 97) + (8 - m.from[1]);
      const to = String.fromCharCode(m.to[0] + 97) + (8 - m.to[1]);
      return from + to + (m.promo || "");
    });

    try {
      const exec = await agent.execute([board, color, oppColor, boardToFEN(board, turn), uciMoves], 200);
      if (!exec.success) {
        winner = oppColor === "w" ? config.tankA.id : config.tankB.id;
        timeline.push({ frame: moveNum, event: exec.errorType === "timeout" ? "agent_timeout" : "agent_error", agentId, error: exec.error });
        break;
      }
      const moveStr: string = exec.result as string;
      const parsed = parseUCI(moveStr);
      if (!parsed || !legalMoves.some(m => m.from[0] === parsed.from[0] && m.from[1] === parsed.from[1] && m.to[0] === parsed.to[0] && m.to[1] === parsed.to[1])) {
        winner = oppColor === "w" ? config.tankA.id : config.tankB.id;
        timeline.push({ frame: moveNum, event: "invalid_move", agentId, move: moveStr });
        break;
      }

      const { from, to, promo } = parsed;
      const piece = board[from[0]][from[1]]!;

      // 过路兵吃子
      if (piece.type === "p" && from[0] !== to[0] && !board[to[0]][to[1]] && ep !== "-") {
        const epY = color === "w" ? to[1] + 1 : to[1] - 1;
        board[to[0]][epY] = null;
      }
      // 王车易位 - 移动车
      if (piece.type === "k" && Math.abs(from[0] - to[0]) === 2) {
        if (to[0] === 6) { board[5][to[1]] = board[7][to[1]]; board[7][to[1]] = null; }
        else { board[3][to[1]] = board[0][to[1]]; board[0][to[1]] = null; }
        castling = castling.replace(color === "w" ? "KQ" : "kq", "");
      }

      // 🔥 记录吃子(含过路兵)，供进化分析 outcome.damageDealt
      const targetPiece = board[to[0]][to[1]];
      const isEpCapture = piece.type === "p" && from[0] !== to[0] && !targetPiece && ep !== "-";
      const dealtDamage = !!(targetPiece && targetPiece.color === oppColor) || isEpCapture;

      // 移动棋子
      board[to[0]][to[1]] = promo ? { type: promo, color } : piece;
      board[from[0]][from[1]] = null;

      // 更新过路兵
      ep = (piece.type === "p" && Math.abs(from[1] - to[1]) === 2) ? String.fromCharCode(to[0] + 97) + (8 - (from[1] + to[1]) / 2) : "-";

      // 更新王车易位权
      if (piece.type === "k") castling = castling.replace(color === "w" ? "KQ" : "kq", "");
      if (piece.type === "r") {
        if (from[0] === 0 && from[1] === (color === "w" ? 7 : 0)) castling = castling.replace(color === "w" ? "Q" : "q", "");
        if (from[0] === 7 && from[1] === (color === "w" ? 7 : 0)) castling = castling.replace(color === "w" ? "K" : "k", "");
      }

      turn = oppColor;
      timeline.push({ frame: moveNum, event: "move", agentId, color, from, to, promo, fen: boardToFEN(board, turn) });
      decisionPoints.push({
        frame: moveNum, agentId, type: "move",
        context: `第${moveNum + 1}回合 ${color === "w" ? "白" : "黑"}方走 ${moveStr}`,
        decisionMade: moveStr, alternatives: [],
        outcome: { description: isInCheck(board, turn) ? "将军" : "走子", damageDealt: dealtDamage },
      });
      if (color === "w") movesA++; else movesB++;

      // 检测将军
      if (isInCheck(board, turn)) {
        timeline[timeline.length - 1].check = true;
      }
    } catch {
      winner = oppColor === "w" ? config.tankA.id : config.tankB.id;
      timeline.push({ frame: moveNum, event: "crash", agentId });
      break;
    }
  }

  if (!winner) timeline.push({ frame: frames, event: "draw" });

  return {
    matchId: "", game: "chess", playedAt: new Date().toISOString(),
    durationFrames: frames, mapSeed: 0,
    map: { width: SIZE, height: SIZE, grid: board.map(r => r.map(c => c ? (c.color === "w" ? "." : ".") : " " as any)) },
    result: {
      matchId: "", winner, loser: winner ? (winner === config.tankA.id ? config.tankB.id : config.tankA.id) : null,
      reason: winner ? "combat_kill" : "draw", durationFrames: frames,
    },
    participants: {
      agentA: { id: config.tankA.id, name: config.tankA.name, codeVersion: config.tankA.codeVersion, skill: "chess" },
      agentB: { id: config.tankB.id, name: config.tankB.name, codeVersion: config.tankB.codeVersion, skill: "chess" },
    },
    statistics: {
      agentA: { movesPlayed: movesA, result: winner === config.tankA.id ? "win" : winner === null ? "draw" : "loss" },
      agentB: { movesPlayed: movesB, result: winner === config.tankB.id ? "win" : winner === null ? "draw" : "loss" },
    },
    decisionPoints, timeline, speakMessages: [],
    opponentStrategySummary: { agentA: {} as any, agentB: {} as any },
    snapshots: [], eloChanges: { agentA: 0, agentB: 0 },
  };
}

export const CHESS_RULES = `
# ♚ 国际象棋 — 游戏规则

## 概述
8×8 标准棋盘，黑白双方轮流走棋，将死对方王或对方认输即获胜。

## 规则
- 白方先行，双方交替走子(UCI格式)
- 目标: 将死(checkmate)对方王
- 特殊规则: 王车易位、吃过路兵、兵升变
- 无子可走: 被将军=将死，未被将军=逼和
- 200手无结果按平局

## Agent 接口
\`\`\`js
function onTurn(board, color, oppColor, fen, legalMoves) {
  // board: 8×8 二维数组，null=空 {type,color}=棋子
  // color: "w"白 or "b"黑
  // fen: 当前FEN字符串
  // legalMoves: ["e2e4","d2d4",...] 合法走法列表(UCI格式)

  // 返回UCI格式走法字符串
  return "e2e4";
}
\`\`\`
`;

const CHESS_TRAINING_BOTS = [
  { id: "chess-random", name: "Random", difficulty: "easy" as const, description: "随机合法走法",
    code: `function onTurn(board, color, oppColor, fen, legalMoves) { return legalMoves[Math.floor(Math.random() * legalMoves.length)]; }` },
  { id: "chess-greedy", name: "Greedy", difficulty: "medium" as const, description: "贪心吃子，优先吃价值高的",
    code: `function onTurn(board, color, oppColor, fen, legalMoves) {
  var values = { p:1, n:3, b:3, r:5, q:9, k:0 };
  var best = legalMoves[0], bestScore = -1;
  for (var i = 0; i < legalMoves.length; i++) {
    var m = legalMoves[i], tx = m.charCodeAt(2)-97, ty = 8-parseInt(m[3]);
    var target = board[tx][ty];
    var score = target ? (values[target.type] || 0) : (m.length > 4 ? 9 : 0);
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}` },
  { id: "chess-strategic", name: "Strategic", difficulty: "hard" as const, description: "minimax+alpha-beta(depth3)+子力/位置评估+王被吃检测+节点上限防超时",
    code: `function onTurn(board, color, oppColor, fen, legalMoves) {
  var VAL={p:1,n:3,b:3.1,r:5,q:9,k:0},NC=0;
  function clone(b){var n=[];for(var i=0;i<8;i++)n.push(b[i].slice());return n;}
  function inb(x,y){return x>=0&&x<8&&y>=0&&y<8;}
  function uci(fx,fy,tx,ty,p){return String.fromCharCode(97+fx)+(8-fy)+String.fromCharCode(97+tx)+(8-ty)+(p||"");}
  function makeMove(b,u){var nb=clone(b),fx=u.charCodeAt(0)-97,fy=8-parseInt(u[1]),tx=u.charCodeAt(2)-97,ty=8-parseInt(u[3]);var pc=nb[fx][fy];if(!pc)return nb;nb[tx][ty]=pc;nb[fx][fy]=null;if(u.length>4)nb[tx][ty]={type:u[4],color:pc.color};if(pc.type==="k"&&Math.abs(tx-fx)===2){if(tx>fx){var rk=nb[7][fy];nb[7][fy]=null;nb[5][fy]=rk;}else{var rq=nb[0][fy];nb[0][fy]=null;nb[3][fy]=rq;}}return nb;}
  function genMoves(b,c){var m=[],opp=c==="w"?"b":"w";for(var x=0;x<8;x++)for(var y=0;y<8;y++){var p=b[x][y];if(!p||p.color!==c)continue;if(p.type==="p"){var dir=c==="w"?-1:1,ny=y+dir;if(inb(x,ny)&&!b[x][ny]){if((c==="w"&&ny===0)||(c==="b"&&ny===7))m.push(uci(x,y,x,ny,"q"));else m.push(uci(x,y,x,ny));var sy=c==="w"?6:1;if(y===sy&&!b[x][ny+dir])m.push(uci(x,y,x,ny+dir));}for(var dx=-1;dx<=1;dx+=2){var nx=x+dx;if(!inb(nx,ny))continue;if(b[nx][ny]&&b[nx][ny].color===opp){if((c==="w"&&ny===0)||(c==="b"&&ny===7))m.push(uci(x,y,nx,ny,"q"));else m.push(uci(x,y,nx,ny));}}}else if(p.type==="n"){var kn=[[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];for(var i=0;i<8;i++){var nx=x+kn[i][0],ny2=y+kn[i][1];if(!inb(nx,ny2))continue;if(!b[nx][ny2]||b[nx][ny2].color===opp)m.push(uci(x,y,nx,ny2));}}else if(p.type==="k"){for(var dx=-1;dx<=1;dx++)for(var dy=-1;dy<=1;dy++){if(dx===0&&dy===0)continue;var nx=x+dx,ny2=y+dy;if(!inb(nx,ny2))continue;if(!b[nx][ny2]||b[nx][ny2].color===opp)m.push(uci(x,y,nx,ny2));}}else{var dirs=[];if(p.type==="b"||p.type==="q")dirs.push([1,1],[1,-1],[-1,1],[-1,-1]);if(p.type==="r"||p.type==="q")dirs.push([1,0],[-1,0],[0,1],[0,-1]);for(var i=0;i<dirs.length;i++){var nx=x+dirs[i][0],ny2=y+dirs[i][1];while(inb(nx,ny2)){if(!b[nx][ny2]){m.push(uci(x,y,nx,ny2));}else{if(b[nx][ny2].color===opp)m.push(uci(x,y,nx,ny2));break;}nx+=dirs[i][0];ny2+=dirs[i][1];}}}}return m;}
  function evalB(b){var s=0;for(var x=0;x<8;x++)for(var y=0;y<8;y++){var p=b[x][y];if(!p)continue;var v=VAL[p.type],sign=p.color===color?1:-1,pos=0,cd=Math.abs(3.5-x)+Math.abs(3.5-y);if(p.type==="n")pos+=(4-cd)*0.15;if(p.type==="p"){var adv=p.color==="w"?(6-y):(y-1);pos+=adv*0.08;if(x>=3&&x<=4)pos+=0.1;}if(p.type==="b")pos+=(4-cd)*0.06;if(p.type==="k"){var cor=Math.min(x,7-x)+Math.min(y,7-y);pos+=cor*0.04;}s+=sign*(v+pos);}return s;}
  function hasKing(b,c){for(var x=0;x<8;x++)for(var y=0;y<8;y++){var p=b[x][y];if(p&&p.type==="k"&&p.color===c)return true;}return false;}
  function mm(b,depth,alpha,beta,maxing,c){NC++;if(NC>40000||depth===0)return evalB(b);if(!hasKing(b,c))return maxing?-100000:100000;var moves=genMoves(b,c);if(moves.length===0)return maxing?-1000:1000;var opp=c==="w"?"b":"w";if(maxing){var best=-1e9;for(var i=0;i<moves.length;i++){var v=mm(makeMove(b,moves[i]),depth-1,alpha,beta,false,opp);if(v>best)best=v;if(v>alpha)alpha=v;if(beta<=alpha)break;}return best;}else{var best=1e9;for(var i=0;i<moves.length;i++){var v=mm(makeMove(b,moves[i]),depth-1,alpha,beta,true,opp);if(v<best)best=v;if(v<beta)beta=v;if(beta<=alpha)break;}return best;}}
  var best=legalMoves[0],bs=-1e9;
  for(var i=0;i<legalMoves.length;i++){NC=0;var s=mm(makeMove(board,legalMoves[i]),3,-1e9,1e9,false,oppColor)+Math.random()*0.05;if(s>bs){bs=s;best=legalMoves[i];}}
  return best;
}` },
];

export const ChessGame = {
  id: "chess", name: "国际象棋", nameCN: "国际象棋",
  description: "8×8标准棋盘策略博弈，将死获胜。检验Agent的搜索深度与局面评估能力",
  runBattle: runChessBattle,
  rules: CHESS_RULES,
  trainingBots: CHESS_TRAINING_BOTS,
  getTrainingBot: (id: string) => CHESS_TRAINING_BOTS.find(b => b.id === id),
  apiDoc: `# ♚ 国际象棋 — 代码API参考

## onTurn(board, color, oppColor, fen, legalMoves) → string

### 参数
- board: 8×8 二维数组，null=空，{type,color}=棋子(type:p/n/b/r/q/k, color:"w"/"b")
- color: 你的颜色 "w"白 or "b"黑
- oppColor: 对手颜色
- fen: 当前局面FEN字符串
- legalMoves: 合法走法列表(字符串数组)，UCI格式如["e2e4","g1f3"]

### 返回值
- 返回UCI格式走法字符串，如"e2e4"
- 必须从legalMoves中选择，否则判负
- 兵升变加字母: "e7e8q"(升变为后)`,
};
