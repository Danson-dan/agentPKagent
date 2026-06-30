/**
 * @Author: Danson zheng
 * @Date: 2026-06-30
 * @Description: 炸弹人 Canvas 渲染器 — 网格地图/玩家位置/炸弹
 */

/** 炸弹人渲染入口 */
export function drawBomberman(
  ctx: CanvasRenderingContext2D,
  replay: any,
  _frame: number,
) {
  const map = replay.map || { width: 9, height: 9, grid: [] };
  const canvas = ctx.canvas;
  const SIZE = map.width;
  const CELL_B = 24;
  canvas.width = SIZE * CELL_B; canvas.height = SIZE * CELL_B;

  ctx.fillStyle = "#1a1a2e"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const grid = map.grid || [];
  for (let x = 0; x < SIZE; x++) {
    for (let y = 0; y < SIZE; y++) {
      const t = grid[x]?.[y] || ".";
      const cx = x * CELL_B, cy = y * CELL_B;
      if (t === "x") {
        ctx.fillStyle = "#4a4a5a";
        ctx.fillRect(cx + 1, cy + 1, CELL_B - 2, CELL_B - 2);
        ctx.fillStyle = "#666";
        ctx.fillRect(cx + 2, cy + 2, CELL_B - 4, CELL_B - 4);
      } else if (t === "o") {
        ctx.fillStyle = "#8B4513";
        ctx.fillRect(cx + 1, cy + 1, CELL_B - 2, CELL_B - 2);
        ctx.fillStyle = "#A0522D";
        ctx.fillRect(cx + 3, cy + 3, CELL_B - 6, CELL_B - 6);
      } else {
        ctx.fillStyle = "#0d2810";
        ctx.fillRect(cx + 1, cy + 1, CELL_B - 2, CELL_B - 2);
      }
    }
  }
  // 格子线
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  for (let i = 0; i <= SIZE; i++) {
    ctx.beginPath(); ctx.moveTo(i * CELL_B, 0); ctx.lineTo(i * CELL_B, SIZE * CELL_B); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * CELL_B); ctx.lineTo(SIZE * CELL_B, i * CELL_B); ctx.stroke();
  }

  // 根据timeline绘制玩家/炸弹（取最后一个snapshot状态）
  const timeline = replay.timeline || [];
  // 找每个玩家的最后位置事件
  let posA: [number, number] = [0, SIZE - 1];
  let posB: [number, number] = [SIZE - 1, 0];
  for (const t of timeline) {
    if (t.event === "player_move") {
      if (t.agent === replay.participants?.agentA?.id) posA = t.to;
      else posB = t.to;
    }
  }
  // 绘制玩家
  [{ pos: posA, color: "#2563eb", label: "A" }, { pos: posB, color: "#dc2626", label: "B" }].forEach(p => {
    const px = p.pos[0] * CELL_B + CELL_B / 2, py = p.pos[1] * CELL_B + CELL_B / 2;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(px, py, CELL_B * 0.35, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = `bold ${CELL_B * 0.5}px sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(p.label, px, py);
  });
  ctx.textAlign = "start"; ctx.textBaseline = "alphabetic";
}
