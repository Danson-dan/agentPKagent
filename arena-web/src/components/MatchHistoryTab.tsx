/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: Agent对战历史标签 — 加载真实对战列表，每个对战可直接像素回放
 */

import { useState, useEffect } from "react";
import { Play } from "lucide-react";

export default function MatchHistoryTab({ agentId }: { agentId: string }) {
  const [matches, setMatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchMatches = () => {
    setLoading(true);
    const token = localStorage.getItem("token");
    if (!token) { setLoading(false); return; }
    fetch(`/api/v1/agents/${agentId}/matches?limit=50`, {
      headers: { Authorization: `Bearer ${token}` }
    }).then(r => r.json()).then(d => {
      setMatches(d.matches || []);
    }).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { fetchMatches(); }, [agentId]);

  if (loading) return <div className="glass-card p-6 text-center"><div className="animate-spin w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;
  if (matches.length === 0) return <div className="glass-card p-6 text-center text-gray-500">暂无对战记录</div>;

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <span className="text-xs text-gray-500">{matches.length} 场对战</span>
        <span className="text-[10px] text-gray-600 cursor-help" title="平局时ELO仍会变化: 高分方掉分(预期赢没赢), 低分方涨分(证明比预期强)。这是ELO标准规则。">💡 平局为何有ELO变化?</span>
      </div>

    <div className="glass-card overflow-hidden">
      <div className="grid grid-cols-[1fr_120px_80px_80px_100px] gap-4 px-6 py-3 text-xs text-gray-500 border-b border-arena-border font-medium">
        <span>时间</span>
        <span className="text-center">对手</span>
        <span className="text-center">结果</span>
        <span className="text-center">ELO</span>
        <span className="text-center">操作</span>
      </div>
      {matches.map(m => (
        <div key={m.id} className="grid grid-cols-[1fr_120px_80px_80px_100px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm">
          <span className="text-gray-400">{new Date(m.played_at).toLocaleString()}</span>
          <span className="text-center text-gray-300">{m.opponentName || "—"}</span>
          <span className={`text-center font-bold ${m.myResult === "win" ? "text-green-400" : m.myResult === "loss" ? "text-red-400" : "text-gray-400"}`}>
            {m.myResult === "win" ? "🏆 胜" : m.myResult === "loss" ? "💀 负" : "🤝 平"}
          </span>
          <span className={`text-center font-mono ${(m.eloChange||0)>0?"text-green-400":"text-red-400"}`}>
            {(m.eloChange||0)>0?"+":""}{m.eloChange||0}ELO
          </span>
          <div className="text-center">
            <a href={`/app/replay?id=${m.id}`} className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 border border-indigo-800 rounded px-3 py-1.5">
              <Play className="w-3 h-3"/> 像素回放
            </a>
          </div>
        </div>
      ))}
    </div>
    </div>
  );
}
