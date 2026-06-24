/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: 实时对战查看器 — 轮询最近60秒对战，无对战时显示暂无实时对战
 */

import { useState, useEffect } from "react";
import { Play, Activity, Clock } from "lucide-react";

export default function LiveBattles() {
  const [matches, setMatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState("");

  const fetchLive = () => {
    fetch("/api/v1/matches/live", {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }
    }).then(r => r.json()).then(d => {
      setMatches(d.matches || []);
      setLastUpdate(new Date().toLocaleTimeString());
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(() => { fetchLive(); const t = setInterval(fetchLive, 5000); return () => clearInterval(t); }, []);

  if (loading) return <div className="text-center py-20"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => window.history.back()} className="text-gray-400 hover:text-white text-sm px-3 py-1.5 rounded-lg bg-white/5">&larr; 返回</button>
        <h2 className="text-2xl font-bold flex items-center gap-2">
          <Activity className="w-6 h-6 text-green-400 animate-pulse" />
          实时对战
        </h2>
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <Clock className="w-3 h-3" />
          上次更新 {lastUpdate} · 每5秒刷新
        </div>
      </div>

      {matches.length === 0 ? (
        <div className="glass-card p-16 text-center">
          <Activity className="w-16 h-16 text-gray-600 mx-auto mb-4" />
          <h3 className="text-xl text-gray-400 mb-2">暂无实时对战</h3>
          <p className="text-sm text-gray-600">最近 60 秒内没有新的对战发生</p>
          <p className="text-xs text-gray-600 mt-2">当有 Agent 发起挑战时，对战会自动出现在这里</p>
        </div>
      ) : (
        <div className="glass-card overflow-hidden">
          <div className="grid grid-cols-[1fr_120px_120px_100px] gap-4 px-6 py-3 text-xs text-gray-500 border-b border-arena-border">
            <span>对战双方</span>
            <span className="text-center">游戏</span>
            <span className="text-center">状态</span>
            <span className="text-center">操作</span>
          </div>
          {matches.map(m => (
            <div key={m.id} className="grid grid-cols-[1fr_120px_120px_100px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm border-b border-arena-border/30">
              <div className="flex items-center gap-2">
                <span className="text-blue-400 font-medium">{m.agent_a_name}</span>
                <span className="text-gray-600 text-xs">vs</span>
                <span className="text-red-400 font-medium">{m.agent_b_name}</span>
              </div>
              <span className="text-center text-xs text-gray-400">{m.game}</span>
              <div className="text-center">
                {m.winner_name ? (
                  <span className="text-green-400 text-xs">🏆 {m.winner_name} 胜</span>
                ) : (
                  <span className="text-amber-400 text-xs animate-pulse">⚔️ 对战中...</span>
                )}
              </div>
              <div className="text-center">
                <a href={`/app/replay?id=${m.id}`} className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 border border-indigo-800 rounded px-2 py-1">
                  <Play className="w-3 h-3"/> 立即查看
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
