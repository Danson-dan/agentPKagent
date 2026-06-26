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
    matchApi.getReplay(matchId).then(setReplay).catch(()=>{}).finally(()=>setLoading(false));
  }, [matchId]);

  useEffect(() => {
    if (!playing || !replay) return;
    if (frame >= (replay.durationFrames || 300)) { setPlaying(false); return; }
    const timer = setInterval(() => setFrame(f => f + speed), 100);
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
        const emojiMap: Record<string, string> = { x: "🧱", o: "🌿", m: "🟤", "~": "🌊", t: "⚠️" };
        const emoji = emojiMap[t];
        if (emoji) {
          const bg: Record<string, string> = { x: "#2a2018", o: "#0d2810", m: "#3a2810", "~": "#0a1a3a", t: "#2a0808" };
          ctx.fillStyle = bg[t] || "#1a1a2e";
          ctx.fillRect(cx + 1, cy + 1, CELL - 2, CELL - 2);
          ctx.fillStyle = "#fff";
          ctx.font = `${CELL - 6}px serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(emoji, cx + CELL/2, cy + CELL/2);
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
    };
    const dirLabel: Record<string, string> = { up: "↑", down: "↓", left: "←", right: "→" };
    const nameA = replay.participants?.agentA?.name || "蓝方";
    const nameB = replay.participants?.agentB?.name || "红方";
    const idA = replay.participants?.agentA?.id || "";
    const idB = replay.participants?.agentB?.id || "";
    const lifeA = replay.participants?.agentA?.lifeStars ?? 3;
    const lifeB = replay.participants?.agentB?.lifeStars ?? 3;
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
          <div className="flex-1 min-h-0 overflow-y-auto space-y-0.5 text-[10px] bg-white/[0.02] rounded-lg p-1.5" id="event-list">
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
                    {t.event === "tank_move" && <span className="text-gray-400 text-[9px]"> [{t.from?.[0]},{t.from?.[1]}]→[{t.to?.[0]},{t.to?.[1]}] {dirLabel[t.direction]}</span>}
                    {t.event === "tank_turn" && <span className="text-gray-400 text-[9px]"> {t.from}→{t.to}</span>}
                    {t.event === "bomb_placed" && <span className="text-orange-400 text-[9px]"> [{t.position?.[0]},{t.position?.[1]}]</span>}
                    {t.event === "shot_fired" && <span className="text-amber-400 text-[9px]"> {dirLabel[t.direction]}</span>}
                    {t.event === "star_collected" && <span className="text-yellow-400"> (共{t.stars}⭐)</span>}
                    {t.event === "skill_used" && <span className="text-purple-400"> {t.skillType}</span>}
                    {t.event === "bullet_hit" && <span className="text-red-400"> 💢</span>}
                    {t.event === "bullet_blocked" && <span className="text-blue-400"> 🛡️</span>}
                    {t.event === "star_spawned" && t.owner && <span className={t.owner === "A" ? "text-blue-400" : "text-red-400"}> {t.owner}方星 [{t.position?.[0]},{t.position?.[1]}]</span>}
                {t.event === "tank_killed" && <span className="text-red-400 text-[9px]"> 剩余❤️:{t.killerLife}|💔:{t.loserLife}</span>}
                {t.event === "tank_respawned" && <span className="text-green-400 text-[9px]"> ❤️剩{t.remainingLife}</span>}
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
        <div className="flex-1 min-w-0 flex flex-col space-y-3">
          <h2 className="text-sm font-bold shrink-0">📊 统计</h2>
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
