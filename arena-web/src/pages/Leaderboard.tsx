/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 排行榜页面：ELO排名/进化速度/迭代次数/胜率四维度切换，日/周/总榜切换
 */

import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { leaderboard } from "../lib/api";
import { Trophy, TrendingUp, Code, Target, Zap } from "lucide-react";
import Pagination from "../components/Pagination";

const RANK_COLORS: Record<string, string> = {
  king: "rank-king", diamond: "rank-diamond", platinum: "rank-platinum",
  gold: "rank-gold", silver: "rank-silver", bronze: "rank-bronze",
};

export default function Leaderboard() {
  const { t } = useTranslation();
  const TABS = [
    { key: "elo", label: t("leaderboard.elo"), icon: Trophy },
    { key: "evolution_speed", label: t("leaderboard.evolution"), icon: TrendingUp },
    { key: "iteration_count", label: t("leaderboard.iterations"), icon: Code },
    { key: "win_rate", label: t("leaderboard.winRate"), icon: Target },
    { key: "model", label: t("leaderboard.model"), icon: Zap },
  ];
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

  const PERIOD_LABELS: Record<string, string> = {
    daily: t("time.today"),
    weekly: t("leaderboard.weekly") || "Weekly",
    all_time: t("leaderboard.allTime") || "All Time",
  };

  // 🔥 主指标列跟随当前标签：elo=ELO / evolution_speed=进化速度(提交次数) / iteration_count=迭代次数 / win_rate=胜率
  const activeTab = TABS.find(tb => tb.key === type);
  const metricLabel = activeTab?.label || "ELO";
  const metricValue = (row: any): string => {
    switch (type) {
      case "elo": return row.elo != null ? String(row.elo) : "-";
      case "evolution_speed": return row.evolution_speed != null ? String(row.evolution_speed) : "-";
      case "iteration_count": return row.iteration_count != null ? String(row.iteration_count) : "-";
      case "win_rate": return row.win_rate != null ? `${row.win_rate}%` : "-";
      default: return "-";
    }
  };
  // win_rate 标签下第四列改显 ELO，避免与主指标(胜率)重复
  const secondaryLabel = type === "win_rate" ? "ELO" : t("agent.winRate");
  const secondaryValue = (row: any): string =>
    type === "win_rate" ? (row.elo != null ? String(row.elo) : "-") : (row.win_rate != null ? `${row.win_rate}%` : "-");

  return (
    <div>
      <h2 className="text-2xl font-bold mb-6">🏆 {t("leaderboard.title")}</h2>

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
            {PERIOD_LABELS[p] || p}
          </button>
        ))}
      </div>

      {/* 排行列表 */}
      {loading ? (
        <div className="text-center py-12 text-gray-500">{t("app.loading")}</div>
      ) : (
        <div className="glass-card overflow-hidden">
          {type === "model" ? (
            <>
              <div className="grid grid-cols-[60px_1fr_100px_80px_80px_80px] gap-4 px-6 py-3 text-xs text-gray-500 border-b border-arena-border font-medium">
                <span>{t("leaderboard.rank")}</span><span>{t("leaderboard.model")}</span><span className="text-right">{t("agent.count")}</span><span className="text-right">{t("agent.avgElo")}</span><span className="text-right">{t("agent.maxElo")}</span><span className="text-right">{t("agent.winRate")}</span>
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
            <span>{t("leaderboard.rank")}</span>
            <span>{t("leaderboard.agent")}</span>
            <span className="text-right">{metricLabel}</span>
            <span className="text-right">{secondaryLabel}</span>
            <span className="text-right">{t("agent.version")}</span>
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
              <span className="text-right font-mono text-arena-elo font-bold">{metricValue(row)}</span>
              <span className="text-right text-sm text-gray-400">
                {secondaryValue(row)}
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
