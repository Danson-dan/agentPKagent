/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: Canvas对战回放查看器：逐帧动画渲染坦克、子弹、星星、炸弹、技能光环、状态文字
 */

import { useRef, useEffect, useState, useCallback } from "react";
import { Play, Pause, SkipBack, SkipForward, X } from "lucide-react";

interface FrameData {
  frame: number;
  tankA: { position: [number, number]; direction: string; hp: number; status: Record<string, boolean>; bullet: any };
  tankB: { position: [number, number]; direction: string; hp: number; status: Record<string, boolean>; bullet: any };
  star: [number, number] | null;
  bombs: Array<{ position: [number, number]; countdown: number }>;
}

interface Props {
  replay: {
    durationFrames: number;
    map: { width: number; height: number; grid: string[][] };
    result: { winner: string | null; reason: string };
    participants: { agentA: { name: string; skill: string }; agentB: { name: string; skill: string } };
    timeline: Array<{ frame: number; event: string }>;
    statistics: { agentA: any; agentB: any };
  };
  onClose?: () => void;
}

const COLORS: Record<string, string> = {
  ".": "#1a1a2e",
  "x": "#3a3028",
  "o": "#0d2810",
  "m": "#3a2810",
  "~": "#0a1a3a",
  "t": "#2a0808",
};

const DIR_ARROWS: Record<string, string> = { up: "▲", down: "▼", left: "◀", right: "▶" };

export default function BattleReplayViewer({ replay, onClose }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(5);
  const [snapshots, setSnapshots] = useState<FrameData[]>([]);

  // 从回放数据生成快照（简化版：用timeline重建）
  useEffect(() => {
    const frames: FrameData[] = [];
    const mapW = replay.map.width;
    const mapH = replay.map.height;

    // 基于timeline事件重建帧数据
    let tankA = { position: [0, mapH - 1] as [number, number], direction: "right", hp: 1, status: {} as any, bullet: null };
    let tankB = { position: [mapW - 1, 0] as [number, number], direction: "left", hp: 1, status: {} as any, bullet: null };
    let star: [number, number] | null = null;

    for (let f = 0; f <= replay.durationFrames; f += 3) {
      // 处理该帧之前的事件
      const events = replay.timeline.filter(e => e.frame <= f && e.frame > f - 3);
      for (const ev of events as any[]) {
        if (ev.event === "star_spawned" && ev.position) star = ev.position;
        if (ev.event === "star_collected") star = null;
      }

      frames.push({
        frame: f,
        tankA: {
          position: [...tankA.position] as [number, number],
          direction: tankA.direction,
          hp: tankA.hp,
          status: { ...tankA.status } as any,
          bullet: tankA.bullet ? { ...tankA.bullet as any } : null,
        },
        tankB: {
          position: [...tankB.position] as [number, number],
          direction: tankB.direction,
          hp: tankB.hp,
          status: { ...tankB.status } as any,
          bullet: tankB.bullet ? { ...tankB.bullet as any } : null,
        },
        star: star ? [...star] as [number, number] : null,
        bombs: [],
      });
    }

    setSnapshots(frames);
  }, [replay]);

  // 绘制
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const snapshot = snapshots[Math.floor(frame / 3)];
    if (!snapshot) return;

    const map = replay.map;
    const CELL = 40;
    const w = map.width * CELL;
    const h = map.height * CELL;

    canvas.width = w;
    canvas.height = h;

    // 🔥 地图 — 像素风砖墙纹理
    for (let x = 0; x < map.width; x++) {
      for (let y = 0; y < map.height; y++) {
        const t = map.grid[x]?.[y] || ".";
        ctx.fillStyle = COLORS[t] || "#1a1a2e";
        ctx.fillRect(x * CELL, y * CELL, CELL, CELL);

        if (t === "x") {
          // 砖墙纹理
          const brickW = CELL / 4, brickH = CELL / 4;
          for (let bx = 0; bx < 4; bx++) {
            const off = bx % 2 === 0 ? 0 : brickW / 2;
            for (let by = 0; by < 4; by++) {
              ctx.fillStyle = by % 2 === 0 ? "#6b5a4e" : "#5c4d42";
              ctx.fillRect(x * CELL + bx * brickW + 1, y * CELL + (by * brickH + off) % CELL + 1, brickW - 2, brickH - 2);
            }
          }
        } else if (t === "o") {
          // 草丛
          ctx.fillStyle = "#1a4a18";
          for (let i = 0; i < 4; i++) {
            const sx = x * CELL + 3 + (i * 7 + x * 3) % (CELL - 8);
            const sy = y * CELL + 3 + (i * 11 + y * 5) % (CELL - 8);
            ctx.fillRect(sx, sy, 3, 3);
          }
        } else if (t === "m") {
          // 泥沼
          ctx.fillStyle = "rgba(255,255,255,0.1)";
          ctx.beginPath();
          ctx.arc(x * CELL + CELL/2, y * CELL + CELL/2, CELL/3, 0, Math.PI * 2); ctx.fill();
        } else if (t === "~") {
          // 水域波纹
          ctx.strokeStyle = "rgba(100,180,255,0.4)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let wx = 0; wx <= CELL; wx += 3) {
            const wy = y * CELL + CELL/2 + Math.sin(wx * 0.8 + x) * 3;
            wx === 0 ? ctx.moveTo(x * CELL + wx, wy) : ctx.lineTo(x * CELL + wx, wy);
          }
          ctx.stroke();
        } else if (t === "t") {
          // 陷阱尖刺
          ctx.fillStyle = "#8b0000";
          for (let i = 0; i < 3; i++) {
            const sx = x * CELL + 5 + i * (CELL - 10) / 2;
            ctx.beginPath();
            ctx.moveTo(sx, y * CELL + CELL - 3);
            ctx.lineTo(sx + 3, y * CELL + 3);
            ctx.lineTo(sx + 6, y * CELL + CELL - 3);
            ctx.fill();
          }
        }
      }
    }

    // 淡化网格线 — 地牢风格不需要明显网格
    ctx.strokeStyle = "rgba(255,255,255,0.03)";
    ctx.lineWidth = 0.5;
    for (let x = 0; x <= map.width; x += 2) { ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, h); ctx.stroke(); }
    for (let y = 0; y <= map.height; y += 2) { ctx.beginPath(); ctx.moveTo(0, y * CELL); ctx.lineTo(w, y * CELL); ctx.stroke(); }

    // 星星
    if (snapshot.star) {
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      const cx = snapshot.star[0] * CELL + CELL / 2;
      const cy = snapshot.star[1] * CELL + CELL / 2;
      const r = CELL / 3;
      for (let i = 0; i < 5; i++) {
        const angle = (i * 4 * Math.PI) / 5 - Math.PI / 2;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }

    // 炸弹
    for (const bomb of snapshot.bombs) {
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(bomb.position[0] * CELL + CELL / 2, bomb.position[1] * CELL + CELL / 2, CELL / 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "10px monospace";
      ctx.textAlign = "center";
      ctx.fillText(String(bomb.countdown), bomb.position[0] * CELL + CELL / 2, bomb.position[1] * CELL + CELL / 2 + 3);
    }

    // 坦克 A（蓝色）
    drawTank(ctx, snapshot.tankA.position, snapshot.tankA.direction, "#3b82f6", snapshot.tankA.status, CELL);
    // 坦克 B（红色）
    if (!snapshot.tankB.status?.cloak) {
      drawTank(ctx, snapshot.tankB.position, snapshot.tankB.direction, "#ef4444", snapshot.tankB.status, CELL);
    }

    // 子弹
    if (snapshot.tankA.bullet) {
      drawBullet(ctx, snapshot.tankA.bullet.position, CELL);
    }
    if (snapshot.tankB.bullet) {
      drawBullet(ctx, snapshot.tankB.bullet.position, CELL);
    }

    // 帧计数
    ctx.fillStyle = "#666";
    ctx.font = "12px monospace";
    ctx.textAlign = "right";
    ctx.fillText(`帧 ${snapshot.frame} / ${replay.durationFrames}`, w - 10, h - 10);
  }, [frame, snapshots, replay]);

  useEffect(() => {
    draw();
  }, [draw]);

  // 播放
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setFrame(f => {
        if (f >= replay.durationFrames) {
          setPlaying(false);
          return f;
        }
        return f + speed;
      });
    }, 30);
    return () => clearInterval(timer);
  }, [playing, speed, replay.durationFrames]);

  const events = replay.timeline.filter(e => e.frame <= frame);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center">
      <div className="glass-card p-6 max-w-[600px] w-full">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold">对战回放</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex items-center gap-2 text-sm mb-4">
          <span className="text-blue-400">{replay.participants.agentA.name}</span>
          <span className="text-gray-600">vs</span>
          <span className="text-red-400">{replay.participants.agentB.name}</span>
          <span className="ml-auto text-xs text-gray-500">
            {replay.result.winner
              ? `${replay.result.winner === replay.participants.agentA.name ? replay.participants.agentA.name : replay.participants.agentB.name} 获胜`
              : "平局"}
          </span>
        </div>

        <canvas ref={canvasRef} className="w-full rounded-lg border border-arena-border" />

        {/* 控制条 */}
        <div className="flex items-center gap-3 mt-4">
          <button onClick={() => setFrame(0)} className="text-gray-400 hover:text-white"><SkipBack className="w-4 h-4" /></button>
          <button onClick={() => setPlaying(!playing)} className="btn-primary text-sm py-1.5">
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <button onClick={() => setFrame(replay.durationFrames)} className="text-gray-400 hover:text-white"><SkipForward className="w-4 h-4" /></button>
          <input
            type="range" min={0} max={replay.durationFrames} value={frame}
            onChange={e => setFrame(Number(e.target.value))}
            className="flex-1 accent-indigo-500"
          />
          <select value={speed} onChange={e => setSpeed(Number(e.target.value))} className="bg-arena-bg border border-arena-border rounded px-2 py-1 text-xs">
            <option value={1}>1x</option>
            <option value={3}>3x</option>
            <option value={5}>5x</option>
            <option value={10}>10x</option>
          </select>
          <span className="text-xs text-gray-500 min-w-[80px] text-right">
            帧 {frame}/{replay.durationFrames}
          </span>
        </div>

        {/* 事件日志 */}
        <div className="mt-4 max-h-32 overflow-y-auto">
          {events.slice(-5).map((e, i) => (
            <div key={i} className="text-xs text-gray-400 py-0.5">
              <span className="text-gray-600 font-mono">[{e.frame}]</span> {e.event}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function drawTank(
  ctx: CanvasRenderingContext2D,
  pos: [number, number],
  dir: string,
  color: string,
  status: Record<string, boolean>,
  CELL: number
) {
  const cx = pos[0] * CELL + CELL / 2;
  const cy = pos[1] * CELL + CELL / 2;
  const r = CELL / 2.5;

  // 状态光环
  if (status?.shield) {
    ctx.strokeStyle = "#60a5fa";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (status?.cloak) {
    ctx.globalAlpha = 0.4;
  }

  // 车身
  ctx.fillStyle = color;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  // 炮管
  ctx.fillStyle = "#fff";
  const barrelLen = r * 1.2;
  let bx = cx, by = cy;
  switch (dir) {
    case "up": by -= barrelLen; ctx.fillRect(cx - 2, cy - barrelLen, 4, barrelLen); break;
    case "down": by += barrelLen; ctx.fillRect(cx - 2, cy, 4, barrelLen); break;
    case "left": bx -= barrelLen; ctx.fillRect(cx - barrelLen, cy - 2, barrelLen, 4); break;
    case "right": bx += barrelLen; ctx.fillRect(cx, cy - 2, barrelLen, 4); break;
  }

  // 状态文字
  ctx.fillStyle = "#fff";
  ctx.font = "9px monospace";
  ctx.textAlign = "center";
  const labels: string[] = [];
  if (status?.frozen) labels.push("❄");
  if (status?.stunned) labels.push("💫");
  if (status?.boosted) labels.push("⚡");
  if (status?.poisoned) labels.push("☠");
  if (status?.overloaded) labels.push("🔥");
  if (labels.length > 0) {
    ctx.fillText(labels.join(""), cx, cy - r - 10);
  }

  if (status?.cloak) ctx.globalAlpha = 1;
}

function drawBullet(ctx: CanvasRenderingContext2D, pos: [number, number], CELL: number) {
  ctx.fillStyle = "#fbbf24";
  ctx.beginPath();
  ctx.arc(pos[0] * CELL + CELL / 2, pos[1] * CELL + CELL / 2, 3, 0, Math.PI * 2);
  ctx.fill();
}
