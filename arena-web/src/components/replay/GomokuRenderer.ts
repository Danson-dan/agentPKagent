/**
 * @Author: Danson zheng
 * @Date: 2026-06-30
 * @Description: 五子棋 Canvas 渲染器 — 棋盘/棋子逐帧回放/手数标注/结束动画
 */

/** 五子棋渲染入口 */
export function drawGomoku(
  ctx: CanvasRenderingContext2D,
  replay: any,
  frame: number,
) {
  const map = replay.map || { width: 15, height: 15, grid: [] };
  const canvas = ctx.canvas;
  const SIZE = map.width;
  const CELL_G = Math.floor(Math.min(canvas.width / SIZE, canvas.height / SIZE));
  const pad = CELL_G;
  canvas.width = SIZE * CELL_G + pad * 2;
  canvas.height = SIZE * CELL_G + pad * 2;

  // 棋盘背景
  ctx.fillStyle = "#dcb35c"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  // 网格线
  ctx.strokeStyle = "#333"; ctx.lineWidth = 1;
  for (let i = 0; i < SIZE; i++) {
    ctx.beginPath(); ctx.moveTo(pad + i * CELL_G, pad); ctx.lineTo(pad + i * CELL_G, pad + (SIZE - 1) * CELL_G); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(pad, pad + i * CELL_G); ctx.lineTo(pad + (SIZE - 1) * CELL_G, pad + i * CELL_G); ctx.stroke();
  }
  // 星位
  [3, 7, 11].forEach(x => [3, 7, 11].forEach(y => {
    ctx.fillStyle = "#333"; ctx.beginPath();
    ctx.arc(pad + x * CELL_G, pad + y * CELL_G, 3, 0, Math.PI * 2); ctx.fill();
  }));

  // 🔥 根据timeline逐帧重建棋子（event为"move"）
  const gomokuTL = (replay.timeline || []).filter((t: any) => (t.event === "move" || t.event === "stone_placed") && t.frame <= frame);
  const board: Record<string, { color: string; num: number }> = {};
  let moveNum = 0;
  for (const evt of gomokuTL) {
    moveNum++;
    const px = evt.position?.[0] ?? evt.x ?? 0;
    const py = evt.position?.[1] ?? evt.y ?? 0;
    const isBlack = evt.color === 1 || evt.color === "black" || evt.color === "x";
    board[`${px}_${py}`] = { color: isBlack ? "#111" : "#fff", num: moveNum };
  }

  // 渲染棋子
  for (const [key, stone] of Object.entries(board)) {
    const [sx, sy] = key.split("_").map(Number);
    const cx = pad + sx * CELL_G, cy = pad + sy * CELL_G, r = CELL_G * 0.42;
    ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath();
    ctx.arc(cx + 1.5, cy + 1.5, r, 0, Math.PI * 2); ctx.fill();
    const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
    grad.addColorStop(0, stone.color === "#111" ? "#555" : "#fff");
    grad.addColorStop(1, stone.color);
    ctx.fillStyle = grad; ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    if (stone.num <= 99) {
      ctx.fillStyle = stone.color === "#111" ? "#fff" : "#111";
      ctx.font = `bold ${Math.max(8, CELL_G * 0.4)}px sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(String(stone.num), cx, cy);
    }
  }
  // 最后一手黄圈标记
  const lastEvt = gomokuTL[gomokuTL.length - 1];
  if (lastEvt) {
    const lx = pad + (lastEvt.position?.[0] ?? lastEvt.x ?? 0) * CELL_G;
    const ly = pad + (lastEvt.position?.[1] ?? lastEvt.y ?? 0) * CELL_G;
    ctx.strokeStyle = "#ff0"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(lx, ly, CELL_G * 0.45, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.textAlign = "start"; ctx.textBaseline = "alphabetic";

  // 🔥 结束提示
  const endEvents = (replay.timeline || []).filter((t: any) => (t.event === "win" || t.event === "draw") && t.frame > frame - 40 && t.frame <= frame);
  endEvents.forEach((evt: any, idx: number) => {
    const age = frame - evt.frame;
    const alpha = Math.max(0, 1 - age / 40);
    const isDraw = evt.event === "draw";
    const winnerName = isDraw ? "" : (evt.agentId === (replay.participants?.agentA?.id) ? (replay.participants?.agentA?.name || "蓝方") : (replay.participants?.agentB?.name || "红方"));
    const text = isDraw ? "🤝 平局!" : `🏆 ${winnerName} 获胜!`;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = "bold 30px sans-serif";
    const tw = ctx.measureText(text).width;
    const tx = canvas.width / 2 - tw / 2;
    const ty = canvas.height / 2 - 30 - age * 2;
    ctx.fillStyle = "rgba(0,0,0,0.75)";
    ctx.fillRect(tx - 14, ty - 26, tw + 28, 46);
    ctx.fillStyle = isDraw ? "#fbbf24" : "#4ade80";
    ctx.shadowColor = isDraw ? "#f59e0b" : "#22c55e";
    ctx.shadowBlur = 14;
    ctx.textAlign = "center";
    ctx.fillText(text, canvas.width / 2, ty + 10);
    ctx.textAlign = "start";
    ctx.shadowBlur = 0;
    ctx.restore();
  });

  // 进度条
  ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(0, canvas.height - 4, canvas.width, 4);
  const maxF = replay.durationFrames || (gomokuTL.length > 0 ? gomokuTL[gomokuTL.length - 1]?.frame || 50 : 50);
  ctx.fillStyle = "#6366f1"; ctx.fillRect(0, canvas.height - 4, (frame / maxF) * canvas.width, 4);
}
