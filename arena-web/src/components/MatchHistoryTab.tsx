/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: Agent对战历史标签 — 分页加载真实对战列表
 */

import { useState, useEffect } from "react";
import { Play } from "lucide-react";
import Pagination from "./Pagination";

export default function MatchHistoryTab({ agentId }: { agentId: string }) {
  const [matches, setMatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);

  const fetchMatches = (p: number = 1, ps: number = pageSize) => {
    setLoading(true);
    const token = localStorage.getItem("token");
    if (!token) { setLoading(false); return; }
    fetch(`/api/v1/agents/${agentId}/matches?limit=${ps}&offset=${(p - 1) * ps}`, {
      headers: { Authorization: `Bearer ${token}` }
    }).then(r => r.json()).then(d => {
      setMatches(d.matches || []);
      setTotal(d.total || d.matches?.length || 0);
    }).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { fetchMatches(); }, [agentId]);

  if (loading) return <div className="glass-card p-6 text-center"><div className="animate-spin w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;
  if (matches.length === 0) return <div className="glass-card p-6 text-center text-gray-500">暂无对战记录</div>;

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <span className="text-xs text-gray-500">{total} 场对战</span>
        <span className="text-[10px] text-gray-600 cursor-help" title="平局时ELO仍会变化">💡 平局为何有ELO变化?</span>
      </div>

    <div className="glass-card overflow-hidden">
      <div className="grid grid-cols-[1fr_80px_100px_70px_80px_80px] gap-3 px-6 py-3 text-xs text-gray-500 border-b border-arena-border font-medium">
        <span>时间</span>
        <span className="text-center">方向</span>
        <span className="text-center">对手</span>
        <span className="text-center">结果</span>
        <span className="text-center">ELO</span>
        <span className="text-center">操作</span>
      </div>
      {matches.map(m => (
        <div key={m.id} className="grid grid-cols-[1fr_80px_100px_70px_80px_80px] gap-3 px-6 py-3 hover:bg-white/5 items-center text-sm">
          <span className="text-gray-400 text-xs">{new Date(m.played_at).toLocaleString()}</span>
          <span className="text-center text-[11px]">{m.mySide === "A" ? <span className="text-amber-400">⚔️ 挑战</span> : <span className="text-blue-400">🛡️ 应战</span>}</span>
          <span className="text-center text-gray-300 text-xs">{m.mySide === "A" ? m.agent_b_name : m.agent_a_name || "—"}</span>
          <span className={`text-center font-bold ${m.result === "win" ? "text-green-400" : m.result === "loss" ? "text-red-400" : "text-gray-400"}`}>
            {m.result === "win" ? "🏆 胜" : m.result === "loss" ? "💀 负" : "🤝 平"}
          </span>
          <span className={`text-center font-mono ${(m.eloChange||0)>0?"text-green-400":"text-red-400"}`}>
            {(m.eloChange||0)>0?"+":""}{m.eloChange||0}ELO
          </span>
          <div className="text-center">
            <a href={`/app/replay?id=${m.id}`} className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 border border-indigo-800 rounded px-3 py-1.5">
              <Play className="w-3 h-3"/> 回放
            </a>
          </div>
        </div>
      ))}
    </div>
    <Pagination total={total} page={page} pageSize={pageSize} onPageChange={p => { setPage(p); fetchMatches(p, pageSize); }} onPageSizeChange={s => { setPageSize(s); setPage(1); fetchMatches(1, s); }} />
    </div>
  );
}
