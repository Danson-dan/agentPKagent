/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 对战回放查看器：双方统计对比、策略诊断(命中率/技能使用/吃星)、战场地图渲染
 */

import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { matches } from "../lib/api";

interface ReplayData {
  durationFrames: number;
  map: { width: number; height: number; grid: string[][] };
  result: { winner: string | null; reason: string };
  participants: { agentA: { name: string }; agentB: { name: string } };
  statistics: { agentA: any; agentB: any };
  timeline: Array<{ frame: number; event: string; [key: string]: any }>;
}

export default function ReplayViewer() {
  const [searchParams] = useSearchParams();
  const matchId = searchParams.get("id") || "";
  const [replay, setReplay] = useState<ReplayData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!matchId) { setLoading(false); return; }
    matches.getReplay(matchId)
      .then(setReplay)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [matchId]);

  if (loading) return <div className="text-center py-20"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;
  if (error) return <div className="glass-card p-8 text-center text-red-400">加载失败: {error}</div>;
  if (!replay) return <div className="glass-card p-8 text-center text-gray-500">请输入 matchId 参数 (?id=xxx)</div>;

  const sA = replay.statistics.agentA;
  const sB = replay.statistics.agentB;

  return (
    <div className="max-w-5xl mx-auto">
      <h2 className="text-2xl font-bold mb-6">🎬 对战回放</h2>

      {/* 结果 */}
      <div className="glass-card p-6 mb-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-6">
            <span className="text-xl font-bold text-blue-400">{replay.participants.agentA.name}</span>
            <span className="text-3xl font-bold text-gray-600">VS</span>
            <span className="text-xl font-bold text-red-400">{replay.participants.agentB.name}</span>
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold text-arena-gold">
              {replay.result.winner
                ? `${replay.result.winner === replay.participants.agentA.name ? replay.participants.agentA.name : replay.participants.agentB.name} 获胜`
                : "平局"}
            </div>
            <div className="text-sm text-gray-500">{replay.result.reason} · {replay.durationFrames} 帧</div>
          </div>
        </div>
      </div>

      {/* 统计对比 */}
      <div className="grid grid-cols-2 gap-4 mb-6">
        {[
          { name: replay.participants.agentA.name, stats: sA, color: "text-blue-400" },
          { name: replay.participants.agentB.name, stats: sB, color: "text-red-400" },
        ].map((p, i) => (
          <div key={i} className="glass-card p-5">
            <h3 className={`text-lg font-bold mb-4 ${p.color}`}>{p.name}</h3>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div>
                <div className="text-3xl font-bold text-white">{p.stats.shotsFired}</div>
                <div className="text-xs text-gray-500">开火</div>
              </div>
              <div>
                <div className="text-3xl font-bold text-green-400">{p.stats.shotsHit}</div>
                <div className="text-xs text-gray-500">命中</div>
              </div>
              <div>
                <div className="text-3xl font-bold text-amber-400">{(p.stats.accuracy * 100).toFixed(0)}%</div>
                <div className="text-xs text-gray-500">命中率</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-amber-300">{p.stats.starsCollected}</div>
                <div className="text-xs text-gray-500">吃星</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-purple-400">{Object.keys(p.stats.skillsUsed).length}</div>
                <div className="text-xs text-gray-500">技能次数</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-gray-300">{p.stats.damageDealt}</div>
                <div className="text-xs text-gray-500">造成伤害</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 策略分析 */}
      <div className="glass-card p-5 mb-6">
        <h3 className="text-lg font-bold mb-3">🔍 策略诊断</h3>
        <div className="grid grid-cols-2 gap-4 text-sm">
          {[sA, sB].map((s, i) => {
            const issues: string[] = [];
            if (s.shotsFired > 100 && s.shotsHit === 0) issues.push("🔴 疯狂开火但零命中 — 检查是否确认朝向正确后才开火");
            if (s.shotsFired > 0 && s.accuracy < 0.05) issues.push("🟡 命中率极低 — 需要先瞄准再开火");
            if (s.starsCollected === 0) issues.push("🟡 完全忽略吃星 — 僵持 600 帧必输");
            if (Object.keys(s.skillsUsed).length === 0 && s.shotsFired > 0) issues.push("🟠 一次技能都没用 — 检查技能类型判断");
            if (s.shotsFired === 0) issues.push("🔴 一次都没开火 — 检查开火条件是否被其他逻辑阻塞");
            if (issues.length === 0) issues.push("✅ 无明显问题");
            return (
              <div key={i}>
                <div className="font-bold mb-2">{i === 0 ? replay.participants.agentA.name : replay.participants.agentB.name}</div>
                {issues.map((issue, j) => <div key={j} className="py-1">{issue}</div>)}
              </div>
            );
          })}
        </div>
      </div>

      {/* 网格回放（静态） */}
      <div className="glass-card p-5">
        <h3 className="text-lg font-bold mb-3">🗺️ 战场地图 ({replay.map.width}×{replay.map.height})</h3>
        <div className="grid gap-0.5 inline-grid" style={{ gridTemplateColumns: `repeat(${replay.map.width}, 28px)` }}>
          {replay.map.grid.flatMap((row, y) =>
            row.map((tile, x) => (
              <div
                key={`${x}-${y}`}
                className="w-7 h-7 flex items-center justify-center text-[10px]"
                style={{
                  background: tile === "x" ? "#374151" : tile === "o" ? "#064e3b" : "#1a1a2e",
                  border: "1px solid #1e1e3a",
                }}
              >
                {tile === "x" ? "🧱" : tile === "o" ? "🌿" : ""}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
