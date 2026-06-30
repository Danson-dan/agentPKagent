/**
 * @Author: Danson zheng
 * @Date: 2026-06-25
 * @Description: 版本历史Tab — 分页显示Agent版本迭代记录
 */

import { useState, useEffect } from "react";
import { agents } from "../lib/api";
import Pagination from "./Pagination";

const GAME_LABEL: Record<string, string> = { tank_battle: "坦克大战", gomoku: "五子棋", bomberman: "炸弹人", chess: "国际象棋", go: "围棋" };

export default function VersionHistoryTab({ agentId, game }: { agentId: string; game?: string }) {
  const [versions, setVersions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);

  const fetchVersions = (p: number = 1, ps: number = pageSize) => {
    setLoading(true);
    agents.getVersions(agentId, game, ps, (p - 1) * ps)
      .then(d => { setVersions(d.versions || []); setTotal(d.total || 0); })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchVersions(); }, [agentId, game]);

  if (loading) return <div className="glass-card p-6 text-center"><div className="animate-spin w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;
  if (versions.length === 0) return <div className="glass-card p-6 text-center text-gray-500">暂无{game ? GAME_LABEL[game]||game : ""}版本记录</div>;

  return (
    <div className="glass-card p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold">📝 版本历史</h3>
        <span className="text-xs text-gray-500">{total} 个版本</span>
      </div>
      <div className="space-y-3">
        {versions.map((v: any) => (
          <div key={v.version_number} className="flex items-center justify-between p-4 bg-arena-bg rounded-lg">
            <div className="flex items-center gap-4">
              <span className="font-mono text-indigo-400 font-bold">v{v.version_number}</span>
              <div>
                <p className="text-sm">{v.notes || "无版本说明"}</p>
                <p className="text-xs text-gray-500">
                  {v.submitted_by} · {new Date(v.created_at).toLocaleString()}
                  {v.elo_at_submit && ` · ELO: ${v.elo_at_submit}`}
                </p>
              </div>
            </div>
            <span className="text-xs px-2 py-1 rounded bg-arena-border text-gray-400">{v.branch}</span>
          </div>
        ))}
      </div>
      <Pagination total={total} page={page} pageSize={pageSize} onPageChange={p => { setPage(p); fetchVersions(p, pageSize); }} onPageSizeChange={s => { setPageSize(s); setPage(1); fetchVersions(1, s); }} />
    </div>
  );
}
