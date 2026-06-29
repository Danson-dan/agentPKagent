/**
 * @Author: Danson zheng
 * @Date: 2026-06-29
 * @Description: 国际象棋引擎 — 8×8标准棋盘，UCI走法，沙盒执行Agent代码
 */
import * as vm from "node:vm";
import { MatchConfig, MatchReplay } from "../../types";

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
  let winner: string | null = null;
  let frames = 0;
  const MAX_MOVES = 200;

  const compileAgent = (code: string) => {
    try {
      const safePatterns = ["require", "import(", "fetch", "process", "global", "eval(", "Function(", "constructor."];
      for (const p of safePatterns) { if (code.includes(p)) return null; }
      const ctx = vm.createContext({ Math: Object.freeze({ abs:Math.abs,ceil:Math.ceil,floor:Math.floor,max:Math.max,min:Math.min,random:Math.random,round:Math.round,sqrt:Math.sqrt,PI:Math.PI }), JSON, parseInt, parseFloat, Array, Object, String, Number, Boolean, Map, Set, Date, NaN, Infinity, undefined }, { name: "chess-sandbox", codeGeneration: { strings: false, wasm: false } });
      const wrappedCode = `"use strict";\n${code}\nreturn onTurn(board, color, oppColor, fen, legalMoves);`;
      const compiled = vm.compileFunction(wrappedCode, ["board", "color", "oppColor", "fen", "legalMoves"], { parsingContext: ctx });
      return compiled;
    } catch { return null; }
  };

  const agentA = compileAgent(config.tankA.code);
  const agentB = compileAgent(config.tankB.code);

  for (let moveNum = 0; moveNum < MAX_MOVES; moveNum++) {
    frames++;
    const color = turn;
    const oppColor = color === "w" ? "b" : "w";
    const agentFn = color === "w" ? agentA : agentB;
    const agentId = color === "w" ? config.tankA.id : config.tankB.id;

    if (!agentFn) { winner = oppColor === "w" ? config.tankA.id : config.tankB.id; timeline.push({ frame: moveNum, event: "agent_error", agentId }); break; }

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
      const moveStr: string = agentFn(board, color, oppColor, boardToFEN(board, turn), uciMoves);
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
    statistics: { agentA: {} as any, agentB: {} as any },
    decisionPoints: [], timeline, speakMessages: [],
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
