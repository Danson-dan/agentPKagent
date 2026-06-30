/**
 * @Author: Danson zheng
 * @Date: 2026-06-30
 * @Description: 坦克大战 Canvas 渲染器 — 像素风地图/坦克/子弹/星星/台词/事件动画
 */

const CELL = 20;

/** 坦克大战渲染入口 */
export function drawTankBattle(
  ctx: CanvasRenderingContext2D,
  replay: any,
  frame: number,
) {
  const map = replay.map || { width: 10, height: 10, grid: [] };
  const w = map.width * CELL, h = map.height * CELL;
  const canvas = ctx.canvas;
  canvas.width = w; canvas.height = h;
  ctx.imageSmoothingEnabled = false;

  const snapshots = replay.snapshots || [];
  let snap = snapshots.length > 0 ? snapshots[0] : null;
  for (const s of snapshots) { if (s.frame <= frame) snap = s; else break; }

  // 🔥 暗色战场背景
  ctx.fillStyle = "#0d1117"; ctx.fillRect(0, 0, w, h);

  // 🔥 像素点阵网格（代替线条）
  ctx.fillStyle = "rgba(255,255,255,0.03)";
  for (let x = 0; x < map.width; x++) {
    for (let y = 0; y < map.height; y++) {
      if ((x + y) % 2 === 0) ctx.fillRect(x * CELL + 1, y * CELL + 1, 2, 2);
    }
  }

  // 🔥 地图元素 — 像素风砖墙纹理（非emoji）
  for (let x = 0; x < map.width; x++) {
    for (let y = 0; y < map.height; y++) {
      const t = map.grid[x]?.[y] || ".";
      const cx = x * CELL, cy = y * CELL;
      if (t === ".") continue; // 空地跳过

      // 🔥 像素风砖墙
      if (t === "x") {
        // 深色墙体背景
        ctx.fillStyle = "#3a3028";
        ctx.fillRect(cx, cy, CELL, CELL);
        // 砖块纹理 — 4x2交错排列
        const brickW = CELL / 4, brickH = CELL / 4;
        for (let bx = 0; bx < 4; bx++) {
          const offset = bx % 2 === 0 ? 0 : brickW / 2;
          for (let by = 0; by < 4; by++) {
            const bx2 = bx * brickW + (bx === 0 ? 1 : 0);
            const by2 = by * brickH + (by === 0 ? 1 : 0) + offset;
            if (bx2 < CELL - 1 && by2 < CELL - 1) {
              // 砖块主体
              ctx.fillStyle = by % 2 === 0 ? "#6b5a4e" : "#5c4d42";
              ctx.fillRect(cx + bx2, cy + (by2 % CELL), brickW - 2, brickH - 2);
              // 砖缝阴影
              ctx.fillStyle = "rgba(0,0,0,0.3)";
              ctx.fillRect(cx + bx2, cy + (by2 % CELL) + brickH - 2, brickW - 2, 1);
              ctx.fillRect(cx + bx2 + brickW - 2, cy + (by2 % CELL), 1, brickH - 2);
            }
          }
        }
        // 边缘高光
        ctx.strokeStyle = "rgba(255,255,255,0.05)";
        ctx.lineWidth = 1;
        ctx.strokeRect(cx + 0.5, cy + 0.5, CELL - 1, CELL - 1);
      }

      // 🔥 草丛/植被
      else if (t === "o") {
        ctx.fillStyle = "#0d2810";
        ctx.fillRect(cx, cy, CELL, CELL);
        // 草丛纹理 — 随机叶片
        const seed = x * 7 + y * 13;
        ctx.fillStyle = "#1a4a18";
        for (let i = 0; i < 5; i++) {
          const sx = cx + 2 + ((seed + i * 17) % (CELL - 4));
          const sy = cy + 2 + ((seed + i * 23) % (CELL - 4));
          ctx.fillRect(sx, sy, 3, 3);
        }
        ctx.fillStyle = "#2d6b28";
        for (let i = 0; i < 3; i++) {
          const sx = cx + 3 + ((seed + i * 31) % (CELL - 6));
          const sy = cy + 3 + ((seed + i * 37) % (CELL - 6));
          ctx.fillRect(sx, sy, 2, 2);
        }
      }

      // 🔥 泥沼
      else if (t === "m") {
        ctx.fillStyle = "#3a2810";
        ctx.fillRect(cx, cy, CELL, CELL);
        ctx.fillStyle = "#5c3d18";
        const mx = cx + CELL / 2 - 3, my = cy + CELL / 2 - 3;
        ctx.beginPath();
        ctx.arc(mx, my, 5, 0, Math.PI * 1.5); ctx.fill();
        ctx.beginPath();
        ctx.arc(cx + CELL / 2 + 2, cy + CELL / 2 + 1, 4, Math.PI * 0.5, Math.PI * 2); ctx.fill();
        // 气泡
        ctx.fillStyle = "rgba(255,255,255,0.15)";
        ctx.beginPath();
        ctx.arc(cx + 4, cy + 4, 1.5, 0, Math.PI * 2); ctx.fill();
      }

      // 🔥 水域
      else if (t === "~") {
        ctx.fillStyle = "#0a1a3a";
        ctx.fillRect(cx, cy, CELL, CELL);
        // 波纹
        ctx.strokeStyle = "rgba(100,180,255,0.4)";
        ctx.lineWidth = 1;
        for (let w = 0; w < 3; w++) {
          ctx.beginPath();
          const wy = cy + 4 + w * 5;
          for (let wx = 0; wx <= CELL; wx += 2) {
            const wy2 = wy + Math.sin((wx + w * 3) * 0.8) * 2;
            wx === 0 ? ctx.moveTo(cx + wx, wy2) : ctx.lineTo(cx + wx, wy2);
          }
          ctx.stroke();
        }
      }

      // 🔥 陷阱
      else if (t === "t") {
        ctx.fillStyle = "#2a0808";
        ctx.fillRect(cx, cy, CELL, CELL);
        // 尖刺图案
        ctx.fillStyle = "#8b0000";
        const spikes = [2, 5, 3, 6, 4];
        for (let i = 0; i < spikes.length; i++) {
          const sx = cx + 2 + i * 3.5;
          ctx.beginPath();
          ctx.moveTo(sx, cy + CELL - 2);
          ctx.lineTo(sx + 1.5, cy + 2);
          ctx.lineTo(sx + 3, cy + CELL - 2);
          ctx.fill();
        }
        // 警告高光
        ctx.fillStyle = "rgba(255,60,60,0.3)";
        ctx.beginPath();
        ctx.arc(cx + CELL / 2, cy + CELL / 2, CELL / 3, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // 🔥 坦克和子弹
  if (snap) {
    const drawTank = (pos: number[], dir: string, color: string, alt: string, status: any) => {
      const tx = pos[0] * CELL + CELL / 2, ty = pos[1] * CELL + CELL / 2, r = CELL / 2.5;
      if (status?.cloak) ctx.globalAlpha = 0.3;
      // 阴影
      ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(tx - r + 1, ty - r + 1, r * 2, r * 2);
      // 车身渐变
      const grad = ctx.createLinearGradient(tx - r, ty - r, tx + r, ty + r);
      grad.addColorStop(0, color); grad.addColorStop(0.5, alt); grad.addColorStop(1, color);
      ctx.fillStyle = grad; ctx.fillRect(tx - r, ty - r, r * 2, r * 2);
      // 履带
      ctx.fillStyle = "#222"; ctx.fillRect(tx - r, ty - r + 1, r * 2, 2);
      ctx.fillRect(tx - r, ty + r - 3, r * 2, 2);
      // 炮管
      ctx.fillStyle = "#e0e0e0";
      const d: Record<string, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
      const [dx, dy] = d[dir] || [0, 0];
      const bw = Math.abs(dy) * 3 + 2, bh = Math.abs(dx) * 3 + 2;
      ctx.fillRect(tx + dx * r - bw / 2, ty + dy * r - bh / 2, bw || 2, bh || 2);
      ctx.globalAlpha = 1;
      // 护盾光环
      if (status?.shield) {
        ctx.strokeStyle = "#60a5fa"; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(tx, ty, r + 6, 0, Math.PI * 2); ctx.stroke();
      }
      if (status?.frozen) { ctx.fillStyle = "#67e8f9"; ctx.font = "bold 11px sans-serif"; ctx.fillText("❄", tx - 6, ty - r - 6); }
    };
    const drawBullet = (b: any) => {
      if (!b) return;
      const bx = b.position[0] * CELL + CELL / 2, by = b.position[1] * CELL + CELL / 2;
      ctx.fillStyle = "#ff0"; ctx.shadowColor = "#ff0"; ctx.shadowBlur = 4;
      ctx.beginPath(); ctx.arc(bx, by, 3, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(bx, by, 1.5, 0, Math.PI * 2); ctx.fill();
    };
    drawTank(snap.tankA.position, snap.tankA.direction, "#2563eb", "#1d4ed8", snap.tankA.status);
    if (snap.tankB.status?.cloak) ctx.globalAlpha = 0.3;
    drawTank(snap.tankB.position, snap.tankB.direction, "#dc2626", "#b91c1c", snap.tankB.status);
    ctx.globalAlpha = 1;
    drawBullet(snap.tankA.bullet);
    drawBullet(snap.tankB.bullet);
  }

  // 🔥 双色星 (蓝方🔵/红方🔴) — 根据归属上色
  const allStars = snap?.stars || (snap?.star ? [snap.star] : []);
  const owners = (snap as any)?.starOwners || [];
  allStars.forEach((starPos: any, idx: number) => {
    if (!starPos) return;
    const [sx, sy] = starPos as number[];
    const scx = sx * CELL + CELL / 2, scy = sy * CELL + CELL / 2;
    const isBlue = owners[idx] === "A" || (owners.length === 0 && idx % 2 === 0);
    const c = isBlue ? "#4da6ff" : "#ff4d4d";
    const g = ctx.createRadialGradient(scx, scy, 2, scx, scy, 14);
    g.addColorStop(0, isBlue ? "rgba(77,166,255,0.5)" : "rgba(255,77,77,0.5)"); g.addColorStop(1, "transparent");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(scx, scy, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 5;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) { const a = (i * 4 * Math.PI) / 5 - Math.PI / 2; const x = scx + Math.cos(a) * 9, y = scy + Math.sin(a) * 9; i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(scx - 1, scy - 1, 1.5, 0, Math.PI * 2); ctx.fill();
  });

  // 🔥 台词气泡
  const msgs = (replay.speakMessages || replay.timeline?.filter((t: any) => t.event === "speak") || []);
  for (const m of msgs) {
    if (m.frame > frame - 20 && m.frame <= frame) {
      const isA = m.agent === (replay.participants?.agentA?.id || "A");
      const pos = isA ? snap?.tankA?.position : snap?.tankB?.position;
      if (pos) {
        const bx = pos[0] * CELL + CELL / 2, by = pos[1] * CELL - 4;
        ctx.fillStyle = isA ? "rgba(37,99,235,0.85)" : "rgba(220,38,38,0.85)";
        ctx.font = "bold 10px sans-serif"; const w2 = ctx.measureText(m.message).width + 8;
        ctx.fillRect(bx - w2 / 2, by - 16, w2, 14);
        ctx.fillStyle = "#fff"; ctx.textAlign = "center";
        ctx.fillText(m.message, bx, by - 5); ctx.textAlign = "start";
      }
    }
  }

  // 🔥 画布事件提示系统（最近30帧内的关键事件）
  const timeline = replay.timeline || [];
  const idA = replay.participants?.agentA?.id || "A";
  const idB = replay.participants?.agentB?.id || "B";
  const nameA = replay.participants?.agentA?.name || "蓝方";
  const nameB = replay.participants?.agentB?.name || "红方";
  const getName = (agentId: string) => agentId === idA ? nameA : agentId === idB ? nameB : agentId?.slice(0, 8) || "?";

  // 事件配置：event → { icon, text, color, glow }
  const notifyConfig: Record<string, { icon: string; color: string; glow: string; text: (e: any) => string }> = {
    tank_killed: { icon: "💀", color: "#ff4444", glow: "#ff0000", text: e => `${getName(e.loser)} 被击杀!` },
    tank_respawned: { icon: "♻️", color: "#4ade80", glow: "#22c55e", text: e => `${getName(e.agent)} 复活! ❤️剩${e.remainingLife}` },
    star_collected: { icon: "⭐", color: "#facc15", glow: "#eab308", text: e => `${getName(e.agent)} 吃星! 共${e.stars}⭐` },
    agent_crash: { icon: "💥", color: "#f87171", glow: "#ef4444", text: e => `${getName(e.agent)} 崩溃!` },
    match_end: {
      icon: "🏁", color: "#fbbf24", glow: "#f59e0b", text: e => {
        const winMsg = e.winner ? `🏆 ${getName(e.winner)} 获胜!` : "🤝 平局!";
        // 🔥 崩溃导致的结束 → 标注崩溃原因
        if (e.crashedAgent) {
          return `${winMsg} (${getName(e.crashedAgent)} 代码${e.crashReason?.includes("超时") ? "超时" : "崩溃"})`;
        }
        return winMsg;
      },
    },
  };

  const notifyEvents = timeline.filter((t: any) => notifyConfig[t.event] && t.frame > frame - 35 && t.frame <= frame);
  // 按frame排序，避免重叠
  notifyEvents.sort((a: any, b: any) => a.frame - b.frame);
  notifyEvents.forEach((evt: any, idx: number) => {
    const cfg = notifyConfig[evt.event];
    if (!cfg) return;
    const age = frame - evt.frame;
    const alpha = Math.max(0, 1 - age / 35);
    const text = cfg.text(evt);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = "bold 26px sans-serif";
    const tw = ctx.measureText(text).width;
    // 多个事件错开垂直位置
    const tx = w / 2 - tw / 2;
    const baseY = h / 2 - 30;
    const offsetY = idx * 55; // 每个事件间隔55px
    const ty = baseY - age * 1.5 + offsetY;
    // 背景
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(tx - 12, ty - 22, tw + 24, 38);
    // 文字+发光
    ctx.fillStyle = cfg.color;
    ctx.shadowColor = cfg.glow;
    ctx.shadowBlur = 10;
    ctx.textAlign = "center";
    ctx.fillText(text, w / 2, ty + 8);
    ctx.textAlign = "start";
    ctx.shadowBlur = 0;
    ctx.restore();
  });

  // 进度条
  ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(0, h - 4, w, 4);
  ctx.fillStyle = "#6366f1"; ctx.fillRect(0, h - 4, (frame / (replay.durationFrames || 300)) * w, 4);
  ctx.fillStyle = "#fff"; ctx.font = "bold 10px monospace"; ctx.textAlign = "right";
  ctx.fillText(`F:${frame}/${replay.durationFrames || 300}`, w - 6, h - 8);
}
