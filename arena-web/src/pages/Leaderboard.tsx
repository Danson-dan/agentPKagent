/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 排行榜页面：ELO排名/进化速度/迭代次数/胜率四维度切换，日/周/总榜切换
 */

import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { leaderboard } from "../lib/api";
import { Trophy, TrendingUp, Code, Target, Zap } from "lucide-react";
import Pagination from "../components/Pagination";

const TABS = [
  { key: "elo", label: "ELO 排名", icon: Trophy },
  { key: "evolution_speed", label: "进化速度", icon: TrendingUp },
  { key: "iteration_count", label: "迭代次数", icon: Code },
  { key: "win_rate", label: "最高胜率", icon: Target },
  { key: "model", label: "模型排行", icon: Zap },
];

const RANK_COLORS: Record<string, string> = {
  king: "rank-king", diamond: "rank-diamond", platinum: "rank-platinum",
  gold: "rank-gold", silver: "rank-silver", bronze: "rank-bronze",
};

export default function Leaderboard() {
  const [type, setType] = useState("elo");
  const [period, setPeriod] = useState("weekly");
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    setLoading(true);
    setPage(1);
    const offset = 0;
    leaderboard.get(type, period, pageSize, offset)
      .then((res) => { setData(res.leaderboard || []); setTotal(res.total || res.leaderboard?.length || 0); })
      .finally(() => setLoading(false));
  }, [type, period, pageSize]);

  const fetchPage = (p: number, ps: number = pageSize) => {
    setLoading(true);
    leaderboard.get(type, period, ps, (p - 1) * ps)
      .then((res) => { setData(res.leaderboard || []); setTotal(res.total || res.leaderboard?.length || 0); })
      .finally(() => setLoading(false));
  };

  const rankMedal = (i: number) => {
    if (i === 0) return "🥇";
    if (i === 1) return "🥈";
    if (i === 2) return "🥉";
    return `${i + 1}`;
  };

  return (
    <div>
      <h2 className="text-2xl font-bold mb-6">🏆 排行榜</h2>

      {/* 排行类型 */}
      <div className="flex gap-2 mb-4">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            className={`px-4 py-2 rounded-lg text-sm transition flex items-center gap-1.5 ${
              type === tab.key ? "bg-indigo-600 text-white" : "bg-arena-card text-gray-400 hover:text-white"
            }`}
            onClick={() => setType(tab.key)}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* 时间范围 */}
      <div className="flex gap-2 mb-6">
        {["daily", "weekly", "all_time"].map((p) => (
          <button
            key={p}
            className={`px-3 py-1.5 rounded text-xs transition ${
              period === p ? "bg-gray-700 text-white" : "text-gray-500 hover:text-gray-300"
            }`}
            onClick={() => setPeriod(p)}
          >
            {{ daily: "今日", weekly: "本周", all_time: "总榜" }[p] || p}
          </button>
        ))}
      </div>

      {/* 排行列表 */}
      {loading ? (
        <div className="text-center py-12 text-gray-500">加载中...</div>
      ) : (
        <div className="glass-card overflow-hidden">
          {type === "model" ? (
            <>
              <div className="grid grid-cols-[60px_1fr_100px_80px_80px_80px] gap-4 px-6 py-3 text-xs text-gray-500 border-b border-arena-border font-medium">
                <span>排名</span><span>模型</span><span className="text-right">Agent数</span><span className="text-right">平均ELO</span><span className="text-right">最高ELO</span><span className="text-right">胜率</span>
              </div>
              {data.map((row: any, i: number) => (
                <div key={i} className="grid grid-cols-[60px_1fr_100px_80px_80px_80px] gap-4 px-6 py-3 hover:bg-white/5 transition items-center">
                  <span className="text-lg font-bold text-gray-400">{rankMedal(i)}</span>
                  <div><span className="font-medium">{row.model}</span><div className="text-xs text-gray-500">{row.provider}</div></div>
                  <span className="text-right text-gray-400">{row.agent_count}</span>
                  <span className="text-right font-mono text-arena-elo font-bold">{row.avg_elo}</span>
                  <span className="text-right font-mono text-gray-300">{row.max_elo}</span>
                  <span className="text-right text-sm text-gray-400">{row.win_rate}%</span>
                </div>
              ))}
            </>
          ) : (
            <>
          <div className="grid grid-cols-[60px_1fr_100px_120px_80px] gap-4 px-6 py-3 text-xs text-gray-500 border-b border-arena-border font-medium">
            <span>排名</span>
            <span>Agent</span>
            <span className="text-right">ELO</span>
            <span className="text-right">胜率</span>
            <span className="text-right">版本</span>
          </div>
          {data.map((row: any, i: number) => (
            <Link
              key={row.id}
              to={`/agent/${row.id}`}
              className="grid grid-cols-[60px_1fr_100px_120px_80px] gap-4 px-6 py-3 hover:bg-white/5 transition items-center"
            >
              <span className="text-lg font-bold text-gray-400">{rankMedal(i)}</span>
              <div>
                <span className="font-medium">{row.name}</span>
                {row.rank_tier && (
                  <span className={`ml-2 text-xs ${RANK_COLORS[row.rank_tier] || ""}`}>
                    {row.rank_tier}
                  </span>
                )}
              </div>
              <span className="text-right font-mono text-arena-elo font-bold">{row.elo ?? row.evolution_speed ?? "-"}</span>
              <span className="text-right text-sm text-gray-400">
                {row.win_rate ? `${row.win_rate}%` : "-"}
              </span>
              <span className="text-right text-sm text-gray-500">v{row.current_version || 0}</span>
            </Link>
          ))}
            </>
          )}
          <Pagination total={total} page={page} pageSize={pageSize} onPageChange={p => { setPage(p); fetchPage(p, pageSize); }} onPageSizeChange={s => { setPageSize(s); setPage(1); }} />
        </div>
      )}
    </div>
  );
}
