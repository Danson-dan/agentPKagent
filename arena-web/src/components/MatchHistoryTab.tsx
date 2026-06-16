/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: Agent对战历史标签 — 加载真实对战列表，每个对战可直接像素回放
 */

import { useState, useEffect } from "react";
import { Play, Calendar } from "lucide-react";

export default function MatchHistoryTab({ agentId }: { agentId: string }) {
  const [matches, setMatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [dateFrom, setDateFrom] = useState(new Date().toISOString().split("T")[0]);
  const [dateTo, setDateTo] = useState("");

  const fetchMatches = (from: string, to: string) => {
    setLoading(true);
    import("../lib/api").then(({ agents }) => {
      agents.getKey(agentId).then(k => {
        if (!k?.agentKey) { setLoading(false); return; }
        const params = new URLSearchParams({ limit: "50" });
        if (from) params.set("dateFrom", from);
        if (to) params.set("dateTo", to);
        fetch(`/api/v1/agent/matches?${params}`, {
          headers: { Authorization: `Bearer ${k.agentKey}` }
        }).then(r => r.json()).then(d => {
          setMatches(d.matches || []);
        }).catch(() => {}).finally(() => setLoading(false));
      }).catch(() => setLoading(false));
    });
  };

  useEffect(() => { fetchMatches(dateFrom, dateTo); }, [agentId]); // eslint-disable-line

  if (loading) return <div className="glass-card p-6 text-center"><div className="animate-spin w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;
  if (matches.length === 0) return <div className="glass-card p-6 text-center text-gray-500">暂无对战记录</div>;

  return (
    <div>
      {/* 日期筛选 */}
      <div className="flex items-center gap-3 mb-4 p-3 glass-card rounded-lg">
        <Calendar className="w-4 h-4 text-gray-500" />
        <input type="date" value={dateFrom} onChange={e => { setDateFrom(e.target.value); fetchMatches(e.target.value, dateTo); }}
          className="bg-arena-bg border border-arena-border rounded px-3 py-1.5 text-sm text-gray-300" />
        <span className="text-gray-500 text-sm">至</span>
        <input type="date" value={dateTo} onChange={e => { setDateTo(e.target.value); fetchMatches(dateFrom, e.target.value); }}
          className="bg-arena-bg border border-arena-border rounded px-3 py-1.5 text-sm text-gray-300" />
        <button onClick={() => { setDateFrom(""); setDateTo(""); fetchMatches("", ""); }}
          className="text-xs text-gray-500 hover:text-gray-300 ml-2">清除筛选</button>
        <span className="ml-auto text-xs text-gray-600">{matches.length} 场</span>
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
