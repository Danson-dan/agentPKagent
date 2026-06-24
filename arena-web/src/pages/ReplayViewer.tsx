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
  const [speed, setSpeed] = useState(3);
  const [loading, setLoading] = useState(true);
  const [agentList, setAgentList] = useState<any[]>([]);

  useEffect(() => {
    agents.list().then(res => setAgentList(res.agents.filter((a:any)=>a.wins+a.losses+a.draws>0))).catch(()=>{});
  }, []);

  useEffect(() => {
    if (!matchId) { setLoading(false); return; }
    matchApi.getReplay(matchId).then(setReplay).catch(()=>{}).finally(()=>setLoading(false));
  }, [matchId]);

  useEffect(() => {
    if (!playing || !replay) return;
    if (frame >= (replay.durationFrames || 300)) { setPlaying(false); return; }
    const timer = setInterval(() => setFrame(f => f + speed), 40);
    return () => clearInterval(timer);
  }, [playing, frame, speed, replay]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !replay?.map) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const map = replay.map || { width: 10, height: 10, grid: [] };
    const w = map.width * CELL, h = map.height * CELL;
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

    // 🔥 地图元素
    for (let x = 0; x < map.width; x++) {
      for (let y = 0; y < map.height; y++) {
        const t = map.grid[x]?.[y] || ".";
        const cx = x * CELL, cy = y * CELL;
        const s = CELL, s2 = s/2, s4 = s/4, s8 = s/8, s16 = s/16;
        if (t === ".") {
          // 空地 — 淡灰格点
          ctx.fillStyle = "#1a1a2e"; ctx.fillRect(cx, cy, s, s);
        } else if (t === "x") {
          // 🧱 石墙 — 砖块纹理+边框
          ctx.fillStyle = "#3d2b1a"; ctx.fillRect(cx, cy, s, s);
          ctx.fillStyle = "#5c4230"; ctx.fillRect(cx+2, cy+2, s-4, s-4);
          ctx.fillStyle = "#7a5c40"; ctx.fillRect(cx+3, cy+3, s-6, s-6);
          // 砖缝
          ctx.fillStyle = "#2e1f0f"; ctx.fillRect(cx+3, cy+s2-1, s-6, 2);
          ctx.fillRect(cx+s2-1, cy+3, 2, s-6);
          ctx.strokeStyle = "#1a0f08"; ctx.lineWidth = 1;
          ctx.strokeRect(cx+1, cy+1, s-2, s-2);
        } else if (t === "o") {
          // 🌿 草丛 — 绿色带纹理
          ctx.fillStyle = "#163316"; ctx.fillRect(cx, cy, s, s);
          ctx.fillStyle = "#265a22"; ctx.fillRect(cx+1, cy+1, s-2, s-2);
          ctx.fillStyle = "#3d8b30"; ctx.fillRect(cx+s4, cy+s8, s4, s4);
          ctx.fillStyle = "#2e7028"; ctx.fillRect(cx+s2+s8, cy+s4, s8, s2);
          ctx.fillStyle = "#4a9e3a"; ctx.fillRect(cx+s8, cy+s-s4, s8, s4);
          ctx.strokeStyle = "#0d260d"; ctx.lineWidth = 0.5;
          ctx.strokeRect(cx+1, cy+1, s-2, s-2);
        } else if (t === "m") {
          // 🟤 泥沼 — 棕色波点
          ctx.fillStyle = "#3d2b15"; ctx.fillRect(cx, cy, s, s);
          ctx.fillStyle = "#5c4225"; ctx.fillRect(cx+1, cy+1, s-2, s-2);
          ctx.fillStyle = "#7a5c35"; ctx.fillRect(cx+s4, cy+s4, s8, s8);
          ctx.fillRect(cx+s-s4-s8, cy+s-s4-s8, s8, s8);
          ctx.fillStyle = "#4a3520"; ctx.fillRect(cx+s-s4, cy+s8, s8, s8);
          ctx.strokeStyle = "#2a1a08"; ctx.lineWidth = 0.5;
          ctx.strokeRect(cx+1, cy+1, s-2, s-2);
        } else if (t === "~") {
          // 🌊 水域 — 蓝色渐变+波纹
          ctx.fillStyle = "#0c1a3a"; ctx.fillRect(cx, cy, s, s);
          ctx.fillStyle = "#14305a"; ctx.fillRect(cx+1, cy+1, s-2, s-2);
          ctx.fillStyle = "#1c4a8a"; ctx.fillRect(cx+2, cy+2, s-4, s-4);
          ctx.fillStyle = "rgba(100,180,255,0.3)"; ctx.fillRect(cx+s4, cy+s8, s-s2, 1);
          ctx.fillStyle = "rgba(100,180,255,0.2)"; ctx.fillRect(cx+s8, cy+s-s4-s8, s-s4, 1);
          ctx.fillStyle = "rgba(200,220,255,0.15)"; ctx.fillRect(cx+s4, cy+s2, s-s2, 1);
          ctx.strokeStyle = "#0a1030"; ctx.lineWidth = 1;
          ctx.strokeRect(cx, cy, s, s);
        } else if (t === "t") {
          // ⚠️ 陷阱 — 暗红+十字标记
          ctx.fillStyle = "#2a0c0c"; ctx.fillRect(cx, cy, s, s);
          ctx.fillStyle = "#4a1818"; ctx.fillRect(cx+1, cy+1, s-2, s-2);
          ctx.fillStyle = "#c02020"; ctx.fillRect(cx+s2-3, cy+s8, 6, s-s4);
          ctx.fillRect(cx+s8, cy+s2-3, s-s4, 6);
          ctx.fillStyle = "#ff3030"; ctx.fillRect(cx+s2-1, cy+s8+2, 2, s-s2-s8);
          ctx.fillRect(cx+s8+2, cy+s2-1, s-s2-s8, 2);
          ctx.strokeStyle = "#600"; ctx.lineWidth = 1;
          ctx.strokeRect(cx, cy, s, s);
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

    // 🔥 星星 — 金色闪光
    const allStars = snap?.stars || (snap?.star ? [snap.star] : []);
    for (const starPos of allStars) {
      if (!starPos) continue;
      const [sx, sy] = starPos as number[];
      const scx = sx * CELL + CELL / 2, scy = sy * CELL + CELL / 2;
      // 光晕
      const glow = ctx.createRadialGradient(scx, scy, 2, scx, scy, 16);
      glow.addColorStop(0, "rgba(255,215,0,0.5)"); glow.addColorStop(1, "rgba(255,215,0,0)");
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(scx, scy, 16, 0, Math.PI * 2); ctx.fill();
      // 星形
      ctx.fillStyle = "#ffd700"; ctx.shadowColor = "#ffd700"; ctx.shadowBlur = 6;
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i * 4 * Math.PI) / 5 - Math.PI / 2;
        const x = scx + Math.cos(a) * 10, y = scy + Math.sin(a) * 10;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(scx - 2, scy - 2, 2, 0, Math.PI * 2); ctx.fill();
    }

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

    // 进度条
    ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(0, h - 4, w, 4);
    ctx.fillStyle = "#6366f1"; ctx.fillRect(0, h - 4, (frame / (replay.durationFrames || 300)) * w, 4);
    ctx.fillStyle = "#fff"; ctx.font = "bold 10px monospace"; ctx.textAlign = "right";
    ctx.fillText(`F:${frame}/${replay.durationFrames || 300}`, w - 6, h - 8);
  }, [frame, replay]);

  useEffect(() => { draw(); }, [draw]);

  if (loading && matchId) return <div className="text-center py-20"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto" /></div>;

  if (matchId && replay) {
    const sA = (replay as any).participants?.agentA?.statistics || (replay.statistics?.agentA) || {};
    const sB = (replay as any).participants?.agentB?.statistics || (replay.statistics?.agentB) || {};
    const timeline = (replay.timeline || []).filter((t: any) => t.frame <= frame).slice(-12);
    const evtLabel: Record<string, string> = {
      match_start: "🟢 对战开始", match_end: "🏁 对战结束",
      shot_fired: "🔫 开火", bullet_hit: "💥 命中", bullet_blocked: "🛡️ 格挡",
      star_collected: "⭐ 吃星", star_spawned: "🌟 新星出现",
      skill_used: "⚡ 技能", agent_crash: "💀 崩溃",
    };
    const nameA = replay.participants?.agentA?.name || "蓝方";
    const nameB = replay.participants?.agentB?.name || "红方";
    const idA = replay.participants?.agentA?.id || "";
    const idB = replay.participants?.agentB?.id || "";
    const lifeA = replay.participants?.agentA?.lifeStars ?? 3;
    const lifeB = replay.participants?.agentB?.lifeStars ?? 3;
    const agentSide: Record<string, string> = {};
    if (idA) { agentSide[idA] = "A"; agentSide[idA.slice(0,8)] = "A"; }
    if (idB) { agentSide[idB] = "B"; agentSide[idB.slice(0,8)] = "B"; }
    const sideColors: Record<string, string> = { A: "text-blue-400", B: "text-red-400" };
    const sideNames: Record<string, string> = { A: nameA, B: nameB };
    return (
      <div className="flex gap-4">
        {/* 🔥 左栏：事件日志 */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <button onClick={() => window.history.back()} className="text-gray-400 hover:text-white text-xs">&larr; 返回</button>
          </div>
          <h2 className="text-sm font-bold mb-3">📋 实时事件</h2>
          <div className="space-y-1 max-h-[600px] overflow-y-auto text-[11px]">
            {timeline.length === 0 && <div className="text-gray-600">等待开始...</div>}
            {timeline.map((t: any, i: number) => (
              <div key={i} className="bg-white/5 rounded px-2 py-1.5 leading-relaxed">
                <span className="text-gray-600 mr-1">{t.frame}F</span>
                <span className={sideColors[agentSide[t.agent] || t.agent] || ""}>{sideNames[agentSide[t.agent] || t.agent] || t.agent?.slice(0,8)}</span>
                <span className="ml-1">{evtLabel[t.event] || t.event}</span>
                {t.agent && t.event === "star_collected" && <span> (共{t.stars})</span>}
                {t.event === "skill_used" && <span> {t.skillType}</span>}
              </div>
            ))}
          </div>
        </div>

        {/* 🔥 中栏：画布 */}
        <div className="flex-[2] min-w-0">
          <div className="flex items-center gap-2 mb-2 text-xs">
            <span className="text-blue-400 font-bold">{nameA}</span>
            <span className="text-yellow-400">{"⭐".repeat(lifeA)}</span>
            <span className="text-gray-500">vs</span>
            <span className="text-red-400 font-bold">{nameB}</span>
            <span className="text-yellow-400">{"⭐".repeat(lifeB)}</span>
            <span className="ml-auto text-gray-500">F {frame}/{replay.durationFrames||300}</span>
          </div>
          <canvas ref={canvasRef} className="w-full rounded-lg border border-white/10 shadow-2xl" />
          <div className="flex items-center gap-2 mt-2 p-2 bg-white/5 rounded-lg">
            <button onClick={() => setFrame(0)} className="text-gray-400 hover:text-white p-1"><SkipBack className="w-3 h-3"/></button>
            <button onClick={() => setPlaying(!playing)} className="bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs py-1 px-3 font-bold">{playing ? "⏸" : "▶"}</button>
            <button onClick={() => setFrame(replay.durationFrames||300)} className="text-gray-400 hover:text-white p-1"><SkipForward className="w-3 h-3"/></button>
            <input type="range" min={0} max={replay.durationFrames||300} value={frame} onChange={e => setFrame(Number(e.target.value))} className="flex-1 accent-indigo-500 h-1.5" />
            <select value={speed} onChange={e => setSpeed(Number(e.target.value))} className="bg-white/5 border border-white/10 rounded px-1.5 py-0.5 text-[10px] text-gray-300">
              <option value={1}>1×</option><option value={3}>3×</option><option value={5}>5×</option><option value={10}>10×</option>
            </select>
          </div>
        </div>

        {/* 🔥 右栏：统计信息 */}
        <div className="flex-1 min-w-0 space-y-3">
          <h2 className="text-sm font-bold">📊 统计</h2>
          {[{label:nameA,s:sA,color:"text-blue-400"},{label:nameB,s:sB,color:"text-red-400"}].map(({label,s,color}) => (
            <div key={label} className="bg-white/5 rounded-lg p-2.5">
              <div className={`text-xs font-bold mb-1.5 ${color}`}>{label}</div>
              <div className="grid grid-cols-2 gap-1 text-[10px]">
                <div className="bg-black/20 rounded p-1.5 text-center"><div className="font-bold text-white">{s.shotsFired||0}</div><div className="text-gray-500">开火</div></div>
                <div className="bg-black/20 rounded p-1.5 text-center"><div className="font-bold text-green-400">{s.shotsHit||0}</div><div className="text-gray-500">命中</div></div>
                <div className="bg-black/20 rounded p-1.5 text-center"><div className="font-bold text-amber-400">{((s.accuracy||0)*100).toFixed(0)}%</div><div className="text-gray-500">命中率</div></div>
                <div className="bg-black/20 rounded p-1.5 text-center"><div className="font-bold text-yellow-400">{s.starsCollected||0}</div><div className="text-gray-500">吃星</div></div>
                <div className="bg-black/20 rounded p-1.5 text-center"><div className="font-bold text-orange-400">{s.damageDealt||0}</div><div className="text-gray-500">伤害</div></div>
                <div className="bg-black/20 rounded p-1.5 text-center"><div className="font-bold text-purple-400 text-[9px]">{Object.keys(s.skillsUsed||{}).length>0?Object.keys(s.skillsUsed).join(","):"-"}</div><div className="text-gray-500">技能</div></div>
              </div>
            </div>
          ))}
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
