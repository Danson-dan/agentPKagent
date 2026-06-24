/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: 像素对战回放 — Canvas逐帧动画渲染坦克移动/射击/技能/爆炸，播放控制+速度调节
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { agents, matches as matchApi } from "../lib/api";
import { Play, Pause, SkipBack, SkipForward, Zap, Star, Target } from "lucide-react";

const CELL = 32; // 像素格大小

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

  // 加载有对战的 Agent 列表
  useEffect(() => {
    agents.list().then(res => setAgentList(res.agents.filter((a:any)=>a.wins+a.losses+a.draws>0))).catch(()=>{});
  }, []);

  // 加载回放
  useEffect(() => {
    if (!matchId) { setLoading(false); return; }
    matchApi.getReplay(matchId).then(setReplay).catch(()=>{}).finally(()=>setLoading(false));
  }, [matchId]);

  // 播放循环
  useEffect(() => {
    if (!playing || !replay) return;
    if (frame >= (replay.durationFrames || 300)) { setPlaying(false); return; }
    const timer = setInterval(() => setFrame(f => f + speed), 40);
    return () => clearInterval(timer);
  }, [playing, frame, speed, replay]);

  // Canvas 像素渲染
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !replay?.map) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const map = replay.map || { width: 10, height: 10, grid: [] };
    const w = map.width * CELL, h = map.height * CELL;
    canvas.width = w; canvas.height = h;
    ctx.imageSmoothingEnabled = false;

    // 找当前帧最近的 snapshot
    const snapshots = replay.snapshots || [];
    let snap = snapshots.length > 0 ? snapshots[0] : null;
    for (const s of snapshots) { if (s.frame <= frame) snap = s; else break; }

    // 背景
    ctx.fillStyle = "#111122"; ctx.fillRect(0, 0, w, h);

    // 网格线
    ctx.strokeStyle = "#1a1a3e"; ctx.lineWidth = 0.5;
    for (let x=0; x<=map.width; x++) { ctx.beginPath(); ctx.moveTo(x*CELL,0); ctx.lineTo(x*CELL,h); ctx.stroke(); }
    for (let y=0; y<=map.height; y++) { ctx.beginPath(); ctx.moveTo(0,y*CELL); ctx.lineTo(w,y*CELL); ctx.stroke(); }

    // 地图元素
    for (let x=0; x<map.width; x++) {
      for (let y=0; y<map.height; y++) {
        const t = map.grid[x]?.[y] || ".";
        const cx = x * CELL, cy = y * CELL;
        if (t === "x") {
          // 墙壁 — 砖块纹理
          ctx.fillStyle = "#4a3728";
          ctx.fillRect(cx+2, cy+2, CELL-4, CELL-4);
          ctx.fillStyle = "#6b5040";
          for (let r=0; r<3; r++) {
            ctx.fillRect(cx+4+r*9, cy+4, 7, 5);
            ctx.fillRect(cx+4+(r===0?9:0), cy+11, 7, 5);
          }
        } else if (t === "o") {
          // 草丛 — 固定纹理（不用Math.random避免闪烁）
          ctx.fillStyle = "#1a3a1a"; ctx.fillRect(cx+2, cy+2, CELL-4, CELL-4);
          ctx.fillStyle = "#2d5a2d";
          ctx.fillRect(cx+4, cy+4, 3, 7); ctx.fillRect(cx+14, cy+6, 3, 6);
          ctx.fillRect(cx+8, cy+12, 3, 7); ctx.fillRect(cx+18, cy+14, 3, 5);
        } else if (t === "m") {
          // 泥沼 — 棕色减速
          ctx.fillStyle = "#3a3020"; ctx.fillRect(cx+2, cy+2, CELL-4, CELL-4);
          ctx.fillStyle = "#5a4530"; ctx.fillRect(cx+8, cy+8, 6, 6);
        } else if (t === "~") {
          // 水域 — 蓝色
          ctx.fillStyle = "#1a2a5a"; ctx.fillRect(cx+2, cy+2, CELL-4, CELL-4);
          ctx.fillStyle = "#2a4a8a"; ctx.fillRect(cx+6, cy+4, 6, 4);
        } else if (t === "t") {
          // 陷阱 — 红色标记
          ctx.fillStyle = "#3a1a1a"; ctx.fillRect(cx+2, cy+2, CELL-4, CELL-4);
          ctx.fillStyle = "#8a2020"; ctx.fillRect(cx+10, cy+10, 8, 8);
          ctx.fillStyle = "#ff4040"; ctx.fillRect(cx+12, cy+12, 4, 4);
        }
      }
    }

    // 🔥 逐帧动画 — 绘制快照中的坦克和子弹
    if (snap) {
      const drawTank = (pos: number[], dir: string, color: string, status: any) => {
        const tx = pos[0]*CELL+CELL/2, ty = pos[1]*CELL+CELL/2, r = CELL/3;
        if (status?.cloak) ctx.globalAlpha = 0.3;
        // 车身
        ctx.fillStyle = color; ctx.fillRect(tx-r, ty-r, r*2, r*2);
        // 炮管
        ctx.fillStyle = "#fff";
        const d: Record<string, [number,number]> = { up:[0,-1], down:[0,1], left:[-1,0], right:[1,0] };
        const [dx, dy] = d[dir] || [0,0];
        ctx.fillRect(tx+dx*3-(Math.abs(dy)*2), ty+dy*3-(Math.abs(dx)*2), Math.abs(dy)*4+3, Math.abs(dx)*4+3);
        ctx.globalAlpha = 1;
        // 状态标记
        if (status?.shield) { ctx.strokeStyle="#60a5fa"; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(tx,ty,r+5,0,Math.PI*2); ctx.stroke(); }
        if (status?.frozen) { ctx.fillStyle="#67e8f9"; ctx.font="10px sans-serif"; ctx.fillText("❄",tx-5,ty-r-8); }
      };
      const drawBullet = (b: any) => { if(!b) return; ctx.fillStyle="#fbbf24"; ctx.beginPath(); ctx.arc(b.position[0]*CELL+CELL/2,b.position[1]*CELL+CELL/2,3,0,Math.PI*2); ctx.fill(); };
      drawTank(snap.tankA.position, snap.tankA.direction, "#3b82f6", snap.tankA.status);
      if (snap.tankB.status?.cloak) ctx.globalAlpha=0.3;
      drawTank(snap.tankB.position, snap.tankB.direction, "#ef4444", snap.tankB.status);
      ctx.globalAlpha = 1;
      drawBullet(snap.tankA.bullet);
      drawBullet(snap.tankB.bullet);
    }

    // 🔥 多星渲染
    const allStars = snap?.stars || (snap?.star ? [snap.star] : []);
    for (const starPos of allStars) {
      if (!starPos) continue;
      const [sx, sy] = (starPos as number[]);
      const scx = sx*CELL+CELL/2, scy = sy*CELL+CELL/2;
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      for (let i=0; i<5; i++) {
        const a = (i*4*Math.PI)/5 - Math.PI/2;
        const x = scx + Math.cos(a)*12;
        const y = scy + Math.sin(a)*12;
        i===0 ? ctx.moveTo(x,y) : ctx.lineTo(x,y);
      }
      ctx.closePath(); ctx.fill();
      // 光晕
      ctx.fillStyle = "rgba(251,191,36,0.2)";
      ctx.beginPath(); ctx.arc(scx, scy, 18, 0, Math.PI*2); ctx.fill();
    }

    // 进度条
    ctx.fillStyle = "#333"; ctx.fillRect(0, h-4, w, 4);
    ctx.fillStyle = "#818cf8";
    ctx.fillRect(0, h-4, (frame/(replay.durationFrames||300))*w, 4);

    // 帧计数
    ctx.fillStyle = "#fff"; ctx.font = "11px monospace"; ctx.textAlign = "right";
    ctx.fillText(`帧 ${frame}/${replay.durationFrames||300}`, w-8, h-10);
  }, [frame, replay]);

  useEffect(() => { draw(); }, [draw]);

  if (loading && matchId) return <div className="text-center py-20"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;

  // 详细回放
  if (matchId && replay) {
    const stat = replay.statistics || {};
    return (
      <div className="max-w-4xl mx-auto">
        <h2 className="text-2xl font-bold mb-4">🎬 像素回放</h2>
        <div className="flex items-center gap-4 mb-4 text-sm">
          <span className="text-blue-400">{replay.participants?.agentA?.name || "A"}</span>
          <span className="text-gray-600">vs</span>
          <span className="text-red-400">{replay.participants?.agentB?.name || "B"}</span>
          <span className="ml-auto px-3 py-1 rounded text-xs bg-arena-card">
            {replay.result?.yourResult === "win" ? "🏆 胜" : replay.result?.yourResult === "loss" ? "💀 负" : "🤝 平"}
          </span>
        </div>

        <canvas ref={canvasRef} className="w-full rounded-lg border border-arena-border shadow-lg" />

        {/* 控制条 */}
        <div className="flex items-center gap-3 mt-3 p-3 glass-card rounded-lg">
          <button onClick={()=>setFrame(0)} className="text-gray-400 hover:text-white p-1"><SkipBack className="w-4 h-4"/></button>
          <button onClick={()=>setPlaying(!playing)} className="btn-primary text-sm py-1.5 px-4">
            {playing ? <Pause className="w-4 h-4"/> : <Play className="w-4 h-4"/>}
          </button>
          <button onClick={()=>setFrame(replay.durationFrames||300)} className="text-gray-400 hover:text-white p-1"><SkipForward className="w-4 h-4"/></button>
          <input type="range" min={0} max={replay.durationFrames||300} value={frame}
            onChange={e=>setFrame(Number(e.target.value))} className="flex-1 accent-indigo-500"/>
          <select value={speed} onChange={e=>setSpeed(Number(e.target.value))} className="bg-arena-bg border border-arena-border rounded px-2 py-1 text-xs">
            <option value={1}>1x</option><option value={3}>3x</option><option value={5}>5x</option><option value={10}>10x</option>
          </select>
          <span className="text-xs text-gray-500 w-20 text-right">{frame}/{replay.durationFrames||300}帧</span>
        </div>

        {/* 统计 */}
        {stat.shotsFired !== undefined && (
          <div className="grid grid-cols-4 gap-3 mt-4 text-center text-sm">
            <div className="glass-card p-3"><div className="text-xl font-bold">{stat.shotsFired||0}</div><div className="text-xs text-gray-500">开火</div></div>
            <div className="glass-card p-3"><div className="text-xl font-bold text-green-400">{stat.shotsHit||0}</div><div className="text-xs text-gray-500">命中</div></div>
            <div className="glass-card p-3"><div className="text-xl font-bold text-amber-400">{((stat.accuracy||0)*100).toFixed(0)}%</div><div className="text-xs text-gray-500">命中率</div></div>
            <div className="glass-card p-3"><div className="text-xl font-bold text-purple-400">{Object.keys(stat.skillsUsed||{}).length}</div><div className="text-xs text-gray-500">技能</div></div>
          </div>
        )}
      </div>
    );
  }

  // 对战列表
  return (
    <div className="max-w-4xl mx-auto">
      <h2 className="text-2xl font-bold mb-4">🎬 对战回放</h2>
      <p className="text-sm text-gray-500 mb-4">点击有对战记录的 Agent 查看详情。或通过 <code className="text-xs bg-arena-bg px-1 rounded">/replay?id=MATCH_ID</code> 查看指定对战。</p>
      <div className="grid grid-cols-2 gap-4">
        {agentList.map(a => (
          <Link key={a.id} to={`/agent/${a.id}`} className="glass-card p-4 hover:border-indigo-500/50 transition">
            <div className="flex justify-between mb-2">
              <span className="font-bold">{a.name}</span>
              <span className="text-arena-elo text-sm">ELO {a.elo}</span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center text-sm">
              <div><div className="text-green-400 font-bold">{a.wins}</div><div className="text-xs text-gray-500">胜</div></div>
              <div><div className="text-red-400 font-bold">{a.losses}</div><div className="text-xs text-gray-500">负</div></div>
              <div><div className="text-gray-400 font-bold">{a.draws}</div><div className="text-xs text-gray-500">平</div></div>
              <div><div className="font-bold">{a.wins+a.losses+a.draws}</div><div className="text-xs text-gray-500">总场</div></div>
            </div>
            <div className="mt-3 text-right">
              <span className="text-xs text-indigo-400">查看对战历史 →</span>
            </div>
          </Link>
        ))}
      </div>
      {agentList.length===0 && <div className="glass-card p-12 text-center text-gray-500">暂无对战记录</div>}
    </div>
  );
}
