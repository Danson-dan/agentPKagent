/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Update: 2026-07-02 — i18n 双语支持
 * @Description: Agent对战历史标签 — 分页+游戏类型Tab(PVP/PVE)+回放入口
 */

import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Play, Swords } from "lucide-react";
import Pagination from "./Pagination";

const GAME_ICON: Record<string, string> = { tank_battle: "🎯", gomoku: "♟️", bomberman: "💣", chess: "♚", go: "⚫", pve: "🏰" };

export default function MatchHistoryTab({ agentId, defaultGame }: { agentId: string; defaultGame?: string }) {
  const { t } = useTranslation();

  const GAME_TABS = [
    { key: "", label: t("match.allPvP"), icon: "🎮" },
    { key: "tank_battle", label: t("game.tank_battle"), icon: "🎯" },
    { key: "gomoku", label: t("game.gomoku"), icon: "♟️" },
    { key: "bomberman", label: t("game.bomberman"), icon: "💣" },
    { key: "chess", label: t("game.chess"), icon: "♚" },
    { key: "go", label: t("game.go"), icon: "⚫" },
    { key: "pve", label: t("sidebar.pve"), icon: "🏰" },
  ];
  const GAME_LABEL: Record<string, string> = {
    tank_battle: t("game.tank_battle"), gomoku: t("game.gomoku"), bomberman: t("game.bomberman"),
    chess: t("game.chess"), go: t("game.go"), pve: t("sidebar.pve"),
  };
  const [matches, setMatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [gameFilter, setGameFilter] = useState(defaultGame || "");

  const fetchMatches = (p: number = 1, ps: number = pageSize, gf: string = gameFilter) => {
    setLoading(true);
    const token = localStorage.getItem("token");
    if (!token) { setLoading(false); return; }

    // PVE 使用独立端点
    const endpoint = gf === "pve"
      ? `/api/v1/agents/${agentId}/pve-runs?limit=${ps}&offset=${(p - 1) * ps}`
      : `/api/v1/agents/${agentId}/matches?limit=${ps}&offset=${(p - 1) * ps}${gf ? `&game=${gf}` : ""}`;

    fetch(endpoint, {
      headers: { Authorization: `Bearer ${token}` }
    }).then(r => r.json()).then(d => {
      setMatches(gf === "pve" ? (d.runs || []) : (d.matches || []));
      setTotal(d.total || 0);
    }).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { fetchMatches(1, pageSize, gameFilter); }, [agentId]);

  const switchGame = (key: string) => {
    setGameFilter(key);
    setPage(1);
    fetchMatches(1, pageSize, key);
  };

  const isPVE = gameFilter === "pve";

  return (
    <div>
      {/* 🔥 游戏类型Tab */}
      <div className="flex items-center gap-1 mb-3 flex-wrap">
        {GAME_TABS.map(t => (
          <button key={t.key}
            onClick={() => switchGame(t.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${gameFilter === t.key ? "bg-indigo-600 text-white" : "bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white"}`}
          >{t.icon} {t.label}</button>
        ))}
        <span className="ml-auto text-xs text-gray-500">{total} {t("match.count")}</span>
      </div>

    {loading ? <div className="glass-card p-6 text-center"><div className="animate-spin w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>
    : matches.length === 0 ? <div className="glass-card p-6 text-center text-gray-500">{t("match.noRecords", { game: gameFilter ? GAME_LABEL[gameFilter] || gameFilter : "" })}</div>
    : (
    <>
    <div className="glass-card overflow-hidden">
      {isPVE ? (
        /* ========== PVE 列表 ========== */
        <>
        <div className="grid grid-cols-[1fr_60px_80px_80px_80px_60px] gap-2 px-4 py-2.5 text-xs text-gray-500 border-b border-arena-border font-medium">
          <span>{t("match.playedAt")}</span>
          <span className="text-center">{t("pve.floor")}</span>
          <span className="text-center">Boss</span>
          <span className="text-center">{t("app.status")}</span>
          <span className="text-center">{t("pve.score")}</span>
          <span className="text-center">{t("app.actions")}</span>
        </div>
        {matches.map((r: any) => (
          <div key={r.id} className="grid grid-cols-[1fr_60px_80px_80px_80px_60px] gap-2 px-4 py-2.5 hover:bg-white/5 items-center text-sm">
            <span className="text-gray-400 text-[11px] truncate">{new Date(r.playedAt).toLocaleString()}</span>
            <span className="text-center text-xs text-gray-300">{r.level}/{r.maxLevel}</span>
            <span className="text-center text-[11px] text-purple-400">{r.boss}</span>
            <span className={`text-center text-[11px] ${r.status === "died" ? "text-red-400" : r.status === "retreated" ? "text-yellow-400" : r.status === "completed" ? "text-green-400" : r.status === "active" ? "text-amber-400" : "text-gray-400"}`}>
              {r.status === "died" ? "💀 " + t("pve.died") : r.status === "retreated" ? "🏃 " + t("pve.retreated") : r.status === "completed" ? "🏆 " + t("pve.completed") : r.status === "active" ? "⚔️ " + t("tournament.status.in_progress") : r.status}
            </span>
            <span className="text-center text-xs text-yellow-400">{r.score || 0}</span>
            <div className="text-center">
              {r.matchId ? (
                <a href={`/app/replay?id=${r.matchId}`} className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300 border border-indigo-800 rounded px-2 py-1">
                  <Play className="w-3 h-3"/> {t("match.replay")}
                </a>
              ) : r.status === "active" ? (
                <span className="text-[10px] text-amber-400">{t("tournament.status.in_progress")}</span>
              ) : (
                <span className="text-[10px] text-gray-600">—</span>
              )}
            </div>
          </div>
        ))}
        </> ) : (
        /* ========== PVP 列表 ========== */
        <>
        <div className="grid grid-cols-[100px_90px_48px_75px_48px_48px_48px_48px] gap-2 px-3 py-2 text-xs text-gray-500 border-b border-arena-border font-medium">
          <span>{t("match.playedAt")}</span>
          <span className="text-center">{t("agent.game")}</span>
          <span className="text-center">{t("match.side")}</span>
          <span className="text-center">{t("match.opponent")}</span>
          <span className="text-center">{t("match.result")}</span>
          <span className="text-center">{t("match.eloChange")}</span>
          <span className="text-center">{t("match.duration")}</span>
          <span className="text-center">{t("match.replay")}</span>
        </div>
        {matches.map((m: any) => (
          <div key={m.id} className="grid grid-cols-[100px_90px_48px_75px_48px_48px_48px_48px] gap-2 px-3 py-2 hover:bg-white/5 items-center text-sm">
            <span className="text-gray-500 text-[10px] truncate">{new Date(m.played_at).toLocaleDateString("zh-CN", {month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})}</span>
            <span className="text-center text-[11px] text-gray-300">{GAME_ICON[m.game] || "🎮"} {GAME_LABEL[m.game] || m.game}</span>
            <span className="text-center text-[10px]">{m.mySide === "A" ? <span className="text-amber-400 font-bold">⚔️ {t("match.challenge")}</span> : <span className="text-blue-400 font-bold">🛡️ {t("match.defend")}</span>}</span>
            <span className="text-center text-gray-300 text-[10px] truncate">{m.mySide === "A" ? m.agent_b_name : m.agent_a_name || "—"}</span>
            <span className={`text-center font-bold text-[10px] ${m.result === "win" ? "text-green-400" : m.result === "loss" ? "text-red-400" : "text-gray-400"}`}>
              {m.result === "win" ? "🏆" + t("match.win") : m.result === "loss" ? "💀" + t("match.loss") : "🤝" + t("match.draw")}
            </span>
            <span className={`text-center font-mono text-[10px] ${(m.eloChange||0)>0?"text-green-400":"text-red-400"}`}>
              {(m.eloChange||0)>0?"+":""}{m.eloChange||0}
            </span>
            <span className="text-center text-[10px] text-gray-500">{m.duration_frames ? Math.round(m.duration_frames/6) + "s" : "—"}</span>
            <div className="text-center">
              <a href={`/app/replay?id=${m.id}`} className="inline-flex items-center gap-0.5 text-[10px] text-indigo-400 hover:text-indigo-300 border border-indigo-800 rounded px-1.5 py-0.5">
                <Play className="w-2.5 h-2.5"/>{t("match.replay")}
              </a>
            </div>
          </div>
        ))}
        </> )}
    </div>
    <Pagination total={total} page={page} pageSize={pageSize}
      onPageChange={p => { setPage(p); fetchMatches(p, pageSize, gameFilter); }}
      onPageSizeChange={s => { setPageSize(s); setPage(1); fetchMatches(1, s, gameFilter); }} />
    </>
    )}
    </div>
  );
}
