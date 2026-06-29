/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 像素对战回放v2 — 精致像素渲染：石墙纹理/草丛/泥沼/水域波纹/陷阱尖刺/坦克渐变/星辉光晕
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { agents, matches as matchApi } from "../lib/api";
import { Play, Pause, SkipBack, SkipForward } from "lucide-react";

const CELL = 20; // 适中大小

export default function ReplayViewer() {
  const [searchParams] = useSearchParams();
  const matchId = searchParams.get("id") || "";
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [replay, setReplay] = useState<any>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [loading, setLoading] = useState(true);
  const [agentList, setAgentList] = useState<any[]>([]);

  useEffect(() => {
    agents.list().then(res => setAgentList(res.agents.filter((a:any)=>a.wins+a.losses+a.draws>0))).catch(()=>{});
  }, []);

  useEffect(() => {
    if (!matchId) { setLoading(false); return; }
    matchApi.getReplay(matchId).then(data => {
      // 🔥 回放数据标准化 — 兼容旧版回放格式
      setReplay({
        ...data,
        game: data.game || "tank_battle",
        durationFrames: data.durationFrames || 300,
        map: data.map || { width: 10, height: 10, grid: [] },
        timeline: data.timeline || [],
        snapshots: data.snapshots || [],
        speakMessages: data.speakMessages || [],
        participants: {
          agentA: { id: "A", name: "蓝方", codeVersion: 0, skill: "shield", ...(data.participants?.agentA || {}) },
          agentB: { id: "B", name: "红方", codeVersion: 0, skill: "shield", ...(data.participants?.agentB || {}) },
        },
        result: data.result || { matchId: "", winner: null, loser: null, reason: "draw" as any, durationFrames: data.durationFrames || 0 },
        statistics: data.statistics || { agentA: {}, agentB: {} },
        decisionPoints: data.decisionPoints || [],
        opponentStrategySummary: data.opponentStrategySummary || { agentA: {}, agentB: {} },
        eloChanges: data.eloChanges || { agentA: 0, agentB: 0 },
      });
    }).catch(()=>{}).finally(()=>setLoading(false));
  }, [matchId]);

  useEffect(() => {
    if (!playing || !replay) return;
    const timer = setInterval(() => {
      setFrame(f => {
        const maxF = replay.durationFrames || 300;
        if (f >= maxF) { setPlaying(false); return f; }
        return f + (speed || 1);
      });
    }, 100);
    return () => clearInterval(timer);
  }, [playing, speed, replay]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !replay?.map) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const map = replay.map || { width: 10, height: 10, grid: [] };
    const w = map.width * CELL, h = map.height * CELL;
    canvas.width = w; canvas.height = h;
    ctx.imageSmoothingEnabled = false;

    // ============ 🎯 坦克大战渲染 ============
    if (replay.game === "tank_battle") {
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
          const mx = cx + CELL/2 - 3, my = cy + CELL/2 - 3;
          ctx.beginPath();
          ctx.arc(mx, my, 5, 0, Math.PI * 1.5); ctx.fill();
          ctx.beginPath();
          ctx.arc(cx + CELL/2 + 2, cy + CELL/2 + 1, 4, Math.PI * 0.5, Math.PI * 2); ctx.fill();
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
          ctx.arc(cx + CELL/2, cy + CELL/2, CELL/3, 0, Math.PI * 2); ctx.fill();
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
    const msgs = (replay.speakMessages || replay.timeline?.filter((t:any)=>t.event==="speak") || []);
    for (const m of msgs) {
      if (m.frame > frame - 20 && m.frame <= frame) {
        const isA = m.agent === (replay.participants?.agentA?.id || "A");
        const pos = isA ? snap?.tankA?.position : snap?.tankB?.position;
        if (pos) {
          const bx = pos[0] * CELL + CELL/2, by = pos[1] * CELL - 4;
          ctx.fillStyle = isA ? "rgba(37,99,235,0.85)" : "rgba(220,38,38,0.85)";
          ctx.font = "bold 10px sans-serif"; const w2 = ctx.measureText(m.message).width + 8;
          ctx.fillRect(bx - w2/2, by - 16, w2, 14);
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
      match_end: { icon: "🏁", color: "#fbbf24", glow: "#f59e0b", text: e => {
        const winMsg = e.winner ? `🏆 ${getName(e.winner)} 获胜!` : "🤝 平局!";
        // 🔥 崩溃导致的结束 → 标注崩溃原因
        if (e.crashedAgent) {
          return `${winMsg} (${getName(e.crashedAgent)} 代码${e.crashReason?.includes("超时") ? "超时" : "崩溃"})`;
        }
        return winMsg;
      } },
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

    } // end tank_battle

    // ============ ♟️ 五子棋渲染（逐帧回放） ============
    else if (replay.game === "gomoku") {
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

    // ============ 💣 炸弹人渲染 ============
    else if (replay.game === "bomberman") {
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

  }, [frame, replay]);

  useEffect(() => { draw(); }, [draw]);

  if (loading && matchId) return <div className="text-center py-20"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto" /></div>;

  if (matchId && replay) {
    const sA = (replay as any).participants?.agentA?.statistics || (replay.statistics?.agentA) || {};
    const sB = (replay as any).participants?.agentB?.statistics || (replay.statistics?.agentB) || {};
    const speakEvents = (replay.speakMessages || []).map((s: any) => ({ ...s, event: "speak", _isSpeak: true }));
    const mergedTimeline = [...(replay.timeline || []), ...speakEvents].sort((a: any, b: any) => a.frame - b.frame);
    const visibleEvents = mergedTimeline.filter((t: any) => t.frame <= frame).slice(-20);
    const evtLabel: Record<string, string> = {
      match_start: "🟢 对战开始", match_end: "🏁 对战结束",
      shot_fired: "🔫 开火", bullet_hit: "💥 命中", bullet_blocked: "🛡️ 格挡",
      star_collected: "⭐ 吃星", star_spawned: "🌟 新星出现", star_all_collected: "🏆 全吃",
      skill_used: "⚡ 技能", agent_crash: "💀 崩溃", agent_error: "❌ 错误",
      speak: "💬", bomb_placed: "💣 放炸弹", explosion: "💥 爆炸",
      tank_move: "🏃 移动", tank_turn: "🔄 转向",
      tank_killed: "💀 击杀", tank_respawned: "♻️ 重生",
      stone_placed: "♟️ 落子", player_move: "🏃 移动",
      move: "♟️ 落子", win: "🏆 获胜", draw: "🤝 平局",
      invalid_move: "❌ 无效落子", crash: "💥 崩溃",
    };
    const isTankBattle = replay.game === "tank_battle";
    const isGomoku = replay.game === "gomoku";
    const isPVE = replay.participants?.agentB?.id === "00000000-0000-0000-0000-000000000000";
    const hasPlayback = isTankBattle || isGomoku;
    const dirLabel: Record<string, string> = { up: "↑", down: "↓", left: "←", right: "→" };
    const nameA = replay.participants?.agentA?.name || "蓝方";
    const nameB = isPVE ? (replay.participants?.agentB?.name || "NPC") : (replay.participants?.agentB?.name || "红方");
    const idA = replay.participants?.agentA?.id || "";
    const idB = replay.participants?.agentB?.id || "";
    const currentSnap = replay.snapshots?.filter((s: any) => s.frame <= frame).pop();
    const lifeA = currentSnap?.tankA?.lifeStars ?? replay.participants?.agentA?.lifeStars ?? 3;
    const lifeB = currentSnap?.tankB?.lifeStars ?? replay.participants?.agentB?.lifeStars ?? 3;
    // 🔥 更强的 Agent 侧匹配：完整ID + 前8/6位
    const agentSide: Record<string, string> = {};
    const agentName: Record<string, string> = {};
    if (idA) {
      [idA, idA.slice(0,8), idA.slice(0,6)].forEach(k => { agentSide[k] = "A"; agentName[k] = nameA; });
    }
    if (idB) {
      [idB, idB.slice(0,8), idB.slice(0,6)].forEach(k => { agentSide[k] = "B"; agentName[k] = nameB; });
    }
    const sideColors: Record<string, string> = { A: "text-blue-400", B: "text-red-400" };
    const sideNames: Record<string, string> = { A: nameA, B: nameB };
    // 🔥 事件颜色映射
    const evtColor: Record<string, string> = {
      shot_fired: "border-l-amber-500", bullet_hit: "border-l-red-500",
      star_collected: "border-l-yellow-500", star_spawned: "border-l-yellow-500/50",
      skill_used: "border-l-purple-500", agent_crash: "border-l-red-600",
    };
    return (
      <div className="flex gap-4 items-stretch">
        {/* 🔥 左栏：事件日志 */}
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="flex items-center gap-2 mb-2 shrink-0">
            <button onClick={() => window.history.back()} className="text-gray-400 hover:text-white text-xs">&larr; 返回</button>
          </div>
          <h2 className="text-sm font-bold mb-2 shrink-0">📋 实时事件</h2>
          <div className="flex-1 min-h-0 overflow-y-auto space-y-0.5 text-[12px] bg-white/[0.02] rounded-lg p-1.5" id="event-list">
            {visibleEvents.length === 0 && <div className="text-gray-600 px-2 py-4 text-center">⏳ 等待事件...</div>}
            {visibleEvents.map((t: any, i: number) => {
              const side = agentSide[t.agent] || agentSide[t.agentId] || "";
              const showName = agentName[t.agent] || agentName[t.agentId] || t.agent?.slice(0,8) || "";
              return (
              <div key={i} className={`bg-white/5 rounded px-2 py-1 border-l-2 ${evtColor[t.event] || "border-l-transparent"} flex items-start gap-1`}>
                <span className="text-gray-600 shrink-0 font-mono">{t.frame}F</span>
                {t._isSpeak ? (
                  <span className="flex-1">
                    <span className={`text-xs font-bold ${sideColors[side] || ""}`}>{showName}</span>
                    <span className="text-gray-300 ml-1 italic">💬 {t.message}</span>
                  </span>
                ) : (
                  <>
                    {side && <span className={`shrink-0 ${sideColors[side] || ""} font-bold`}>{sideNames[side]}</span>}
                    <span className="text-gray-300">{evtLabel[t.event] || t.event}</span>
                    {t.event === "tank_move" && <span className="text-gray-400 text-[11px]"> [{t.from?.[0]},{t.from?.[1]}]→[{t.to?.[0]},{t.to?.[1]}] {dirLabel[t.direction]}</span>}
                    {t.event === "tank_turn" && <span className="text-gray-400 text-[11px]"> {t.from}→{t.to}</span>}
                    {t.event === "bomb_placed" && <span className="text-orange-400 text-[11px]"> [{t.position?.[0]},{t.position?.[1]}]</span>}
                    {t.event === "shot_fired" && <span className="text-amber-400 text-[11px]"> {dirLabel[t.direction]}</span>}
                    {t.event === "star_collected" && <span className="text-yellow-400"> (共{t.stars}⭐)</span>}
                    {t.event === "skill_used" && <span className="text-purple-400"> {t.skillType}</span>}
                    {t.event === "bullet_hit" && <span className="text-red-400"> 💢</span>}
                    {t.event === "bullet_blocked" && <span className="text-blue-400"> 🛡️</span>}
                    {t.event === "star_spawned" && t.owner && <span className={t.owner === "A" ? "text-blue-400" : "text-red-400"}> {t.owner}方星 [{t.position?.[0]},{t.position?.[1]}]</span>}
                {t.event === "tank_killed" && <span className="text-red-400 text-[11px]"> 剩余❤️:{t.killerLife}|💔:{t.loserLife}</span>}
                {t.event === "tank_respawned" && <span className="text-green-400 text-[11px]"> ❤️剩{t.remainingLife}</span>}
                {(t.event === "move" || t.event === "stone_placed") && <span className="text-gray-400 text-[11px]"> [{t.position?.[0]},{t.position?.[1]}] {t.color === 1 || t.color === "black" ? "⚫" : "⚪"}</span>}
                {t.event === "win" && <span className="text-yellow-400"> 🏆</span>}
                  </>
                )}
              </div>
            )})}
          </div>
        </div>

        {/* 🔥 中栏：画布 */}
        <div className="flex-[2] min-w-0 flex flex-col">
          <div className="flex items-center gap-2 mb-2 text-xs">
            <span className="text-blue-400 font-bold">{nameA}</span>
            {isTankBattle && <span className="text-yellow-400">{"⭐".repeat(lifeA)}</span>}
            {isGomoku && <span className="text-gray-500 text-[12px] ml-1">⚫先手</span>}
            <span className="text-gray-500">vs</span>
            <span className="text-red-400 font-bold">{nameB}</span>
            {isTankBattle && <span className="text-yellow-400">{"⭐".repeat(lifeB)}</span>}
            {isGomoku && <span className="text-gray-500 text-[12px] ml-1">⚪后手</span>}
            <span className="text-gray-500 px-1.5 py-0.5 rounded bg-white/5 text-[12px]">
              {isPVE ? `🏰 PVE · ${nameB}` : isTankBattle ? (replay.map?.name ? `🎯 ${replay.map.name}` : "🎯 坦克大战") : isGomoku ? "♟️ 五子棋" : replay.game === "bomberman" ? "💣 炸弹人" : replay.game || "🎮"}
            </span>
            {hasPlayback && <span className="ml-auto text-gray-500">F {frame}/{replay.durationFrames||300}</span>}
          </div>
          <canvas ref={canvasRef} className="w-full rounded-lg border border-white/10 shadow-2xl" />
          {hasPlayback && (
          <div className="flex items-center gap-2 mt-2 p-2 bg-white/5 rounded-lg">
            <button onClick={() => setFrame(0)} className="text-gray-400 hover:text-white p-1"><SkipBack className="w-3 h-3"/></button>
            <button onClick={() => { if (!playing && frame >= (replay.durationFrames || 300)) setFrame(0); setPlaying(!playing); }} className="bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs py-1 px-3 font-bold">{playing ? "⏸" : "▶"}</button>
            <button onClick={() => setFrame(replay.durationFrames||300)} className="text-gray-400 hover:text-white p-1"><SkipForward className="w-3 h-3"/></button>
            <input type="range" min={0} max={replay.durationFrames||300} value={frame} onChange={e => setFrame(Number(e.target.value))} className="flex-1 accent-indigo-500 h-1.5" />
            <select value={speed} onChange={e => setSpeed(Number(e.target.value))} className="bg-white/5 border border-white/10 rounded px-1.5 py-0.5 text-[12px] text-gray-300">
              <option value={1}>1×</option><option value={3}>3×</option><option value={5}>5×</option><option value={10}>10×</option>
            </select>
          </div>
          )}
        </div>

        {/* 🔥 右栏：统计信息 */}
        <div className="flex-1 min-w-0 flex flex-col space-y-3">
          <h2 className="text-sm font-bold shrink-0">📊 统计</h2>
          {isTankBattle ? (
          [{label:nameA,s:sA,color:"text-blue-400"},{label:nameB,s:sB,color:"text-red-400"}].map(({label,s,color}) => (
            <div key={label} className="bg-white/5 rounded-lg p-2.5">
              <div className={`text-xs font-bold mb-1.5 ${color}`}>{label}</div>
              <div className="grid grid-cols-2 gap-1 text-[12px]">
                <div className="bg-black/20 rounded p-1.5 text-center"><div className="font-bold text-white">{s.shotsFired||0}</div><div className="text-gray-500">开火</div></div>
                <div className="bg-black/20 rounded p-1.5 text-center"><div className="font-bold text-green-400">{s.shotsHit||0}</div><div className="text-gray-500">命中</div></div>
                <div className="bg-black/20 rounded p-1.5 text-center"><div className="font-bold text-amber-400">{((s.accuracy||0)*100).toFixed(0)}%</div><div className="text-gray-500">命中率</div></div>
                <div className="bg-black/20 rounded p-1.5 text-center"><div className="font-bold text-yellow-400">{s.starsCollected||0}</div><div className="text-gray-500">吃星</div></div>
                <div className="bg-black/20 rounded p-1.5 text-center"><div className="font-bold text-orange-400">{s.damageDealt||0}</div><div className="text-gray-500">伤害</div></div>
                <div className="bg-black/20 rounded p-1.5 text-center"><div className="font-bold text-purple-400 text-[11px]">{Object.keys(s.skillsUsed||{}).length>0?Object.keys(s.skillsUsed).join(","):"-"}</div><div className="text-gray-500">技能</div></div>
              </div>
            </div>
          ))
          ) : isGomoku ? (() => {
            // 五子棋统计：从timeline计算双方落子数
            const tl = replay.timeline || [];
            const movesA = tl.filter((t: any) => (t.event === "move" || t.event === "stone_placed") && t.agentId === idA).length;
            const movesB = tl.filter((t: any) => (t.event === "move" || t.event === "stone_placed") && t.agentId === idB).length;
            const totalMoves = movesA + movesB;
            const winner = replay.result?.winner;
            const resultA = winner === null ? "draw" : winner === idA ? "win" : "loss";
            const resultB = winner === null ? "draw" : winner === idB ? "win" : "loss";
            const gomokuStats = [
              { label: nameA, color: "text-blue-400", stone: "⚫ 黑棋(先手)", moves: movesA, result: resultA },
              { label: nameB, color: "text-red-400", stone: "⚪ 白棋(后手)", moves: movesB, result: resultB },
            ];
            return gomokuStats.map(({label, color, stone, moves, result}) => (
              <div key={label} className="bg-white/5 rounded-lg p-2.5">
                <div className={`text-xs font-bold mb-1 ${color}`}>{label}</div>
                <div className="text-[12px] text-gray-500 mb-1.5">{stone}</div>
                <div className="grid grid-cols-2 gap-1 text-[12px]">
                  <div className="bg-black/20 rounded p-1.5 text-center"><div className="font-bold text-white">{moves}</div><div className="text-gray-500">落子</div></div>
                  <div className="bg-black/20 rounded p-1.5 text-center"><div className={`font-bold ${result === "win" ? "text-green-400" : result === "loss" ? "text-red-400" : "text-gray-400"}`}>{result === "win" ? "🏆 胜" : result === "loss" ? "💀 负" : "🤝 平"}</div><div className="text-gray-500">结果</div></div>
                  <div className="bg-black/20 rounded p-1.5 text-center col-span-2"><div className="font-bold text-purple-400">{totalMoves}</div><div className="text-gray-500">总手数</div></div>
                </div>
              </div>
            ));
          })() : (
          [{label:nameA,color:"text-blue-400"},{label:nameB,color:"text-red-400"}].map(({label,color}) => (
            <div key={label} className="bg-white/5 rounded-lg p-2.5">
              <div className={`text-xs font-bold mb-1.5 ${color}`}>{label}</div>
              <div className="text-[12px] text-gray-500 text-center py-2">无详细统计</div>
            </div>
          ))
          )}
          {/* 🔥 Agent 崩溃警告 */}
          {replay.result?.crashedAgent && (
            <div className="bg-red-500/15 border border-red-500/30 rounded-lg p-3 text-center">
              <div className="text-red-400 font-bold text-sm">💥 对战因 Agent 代码异常终止</div>
              <div className="text-red-300/70 text-[11px] mt-1">{replay.result.crashReason || "对手代码崩溃"}</div>
              <div className="text-red-400/50 text-[10px] mt-1">此结果非策略优劣所致，不影响 Agent 进化评估</div>
            </div>
          )}
          <div className="bg-white/5 rounded-lg p-2.5 text-center">
            <div className="text-xs text-gray-400 mb-1">结果</div>
            <div className="font-bold text-sm">{replay.result?.yourResult==="win"?"🏆 胜利":replay.result?.yourResult==="loss"?"💀 失败":"🤝 平局"}</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <h2 className="text-2xl font-bold mb-4">🎬 对战回放</h2>
      <p className="text-sm text-gray-500 mb-4">选择有对战记录的 Agent 查看回放，或通过 <code className="text-xs bg-white/5 px-1.5 py-0.5 rounded">/replay?id=MATCH_ID</code> 查看指定对战。</p>
      <div className="grid grid-cols-2 gap-4">
        {agentList.map(a => (
          <Link key={a.id} to={`/agent/${a.id}`} className="bg-white/5 rounded-xl p-5 hover:border-indigo-500/50 border border-transparent transition">
            <div className="flex justify-between mb-3"><span className="font-bold text-lg">{a.name}</span><span className="text-amber-400 font-bold">ELO {a.elo}</span></div>
            <div className="grid grid-cols-4 gap-3 text-center text-sm">
              <div className="bg-green-400/10 rounded-lg py-2"><div className="text-green-400 font-bold text-lg">{a.wins}</div><div className="text-xs text-gray-500">胜</div></div>
              <div className="bg-red-400/10 rounded-lg py-2"><div className="text-red-400 font-bold text-lg">{a.losses}</div><div className="text-xs text-gray-500">负</div></div>
              <div className="bg-gray-400/10 rounded-lg py-2"><div className="text-gray-300 font-bold text-lg">{a.draws}</div><div className="text-xs text-gray-500">平</div></div>
              <div className="bg-indigo-400/10 rounded-lg py-2"><div className="text-indigo-300 font-bold text-lg">{a.wins + a.losses + a.draws}</div><div className="text-xs text-gray-500">总场</div></div>
            </div>
          </Link>
        ))}
      </div>
      {agentList.length === 0 && <div className="text-center py-16 text-gray-500 bg-white/5 rounded-xl">暂无对战记录</div>}
    </div>
  );
}
