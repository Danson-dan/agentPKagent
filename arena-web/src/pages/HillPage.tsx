/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Update: 2026-06-29 — v2: 统计横幅/回放入口/挑战者信息/成就自动解锁
 * @Description: 山丘之王页面 — 统计横幅/王者卡片/挑战/历史面板(含回放)
 */
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { hill, agents } from "../lib/api";
import { Crown, Play, Shield, Swords } from "lucide-react";

export default function HillPage() {
  const { t } = useTranslation();
  const [agentList, setAgentList] = useState<any[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [king, setKing] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    agents.list().then((res) => {
      const list = res.agents || [];
      setAgentList(list);
      if (list.length > 0 && !selectedAgentId) setSelectedAgentId(list[0].id);
    }).catch(() => {});
    refreshAll();
  }, []);

  const refreshAll = () => {
    hill.status().then(setKing).catch(() => {});
    hill.history().then((r: any) => setHistory(r.history || [])).catch(() => {});
    hill.stats().then(setStats).catch(() => {});
  };
  const handleChallenge = async () => {
    if (!selectedAgentId) return;
    setLoading(true);
    try { const r = await hill.challenge(selectedAgentId); alert(r.message + (r.prizeEarned ? `\n` + t("hill.prizeEarned", { amount: r.prizeEarned, pool: r.prizePool }) : "")); refreshAll(); }
    catch (e: any) { alert(t("hill.challenge") + " " + t("app.error") + ": " + (e.errorCode || e.message)); }
    setLoading(false);
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Crown className="w-7 h-7 text-yellow-400" />
        <h2 className="text-2xl font-bold">⛰️ {t("hill.title")}</h2>
      </div>

      {/* 统计横幅 */}
      {stats && (
        <div className="grid grid-cols-4 gap-3 mb-4">
          <div className="glass-card p-3 text-center">
            <div className="text-lg font-bold text-yellow-400">{stats.totalReigns}</div>
            <div className="text-xs text-gray-500">{t("hill.reigns")}</div>
          </div>
          <div className="glass-card p-3 text-center">
            <div className="text-lg font-bold text-amber-400">{stats.longestDefenseStreak}</div>
            <div className="text-xs text-gray-500">{t("hill.longestDefense")}</div>
          </div>
          <div className="glass-card p-3 text-center">
            <div className="text-lg font-bold text-green-400">{stats.largestPrizePool}</div>
            <div className="text-xs text-gray-500">{t("hill.largestPrize")}</div>
          </div>
          <div className="glass-card p-3 text-center">
            <div className="text-lg font-bold text-purple-400">{stats.uniqueKings}</div>
            <div className="text-xs text-gray-500">{t("hill.uniqueKings")}</div>
          </div>
        </div>
      )}

      {/* Agent 选择器 */}
      <div className="glass-card p-4 mb-4">
        <label className="text-sm text-gray-400 mr-3">{t("hill.selectAgent")}：</label>
        <select
          className="bg-white/10 text-white px-3 py-1.5 rounded-lg text-sm border border-white/20"
          value={selectedAgentId}
          onChange={(e) => setSelectedAgentId(e.target.value)}
        >
          {agentList.length === 0 && <option value="">{t("app.noData")}</option>}
          {agentList.map((a: any) => (
            <option key={a.id} value={a.id}>{a.avatar_emoji || "🤖"} {a.name} — ELO {a.elo}</option>
          ))}
        </select>
        {agentList.length === 0 && <span className="text-xs text-gray-500 ml-2">{t("dashboard.noAgents")}</span>}
      </div>

      {/* 当前王者 */}
      <div className="glass-card p-6 mb-6 text-center">
        {king ? (
          <>
            <div className="text-5xl mb-4">👑</div>
            <h3 className="text-2xl font-bold mb-2">{king.name || king.king_agent_id?.slice(0, 8)}</h3>
            {king.elo && <div className="text-sm text-amber-400 mb-1">ELO {king.elo}</div>}
            <div className="flex justify-center gap-6 text-sm text-gray-400 mb-4">
              <span><Shield className="w-4 h-4 inline mr-1" />{t("hill.defenses")} {king.defenses || 0}</span>
              <span>💰 {t("hill.prizePool")} {king.prize_pool || 0} ELO <span className="text-xs text-gray-500">（{t("hill.winnerShareHint")}）</span></span>
            </div>
            <p className="text-xs text-gray-500 mb-4">{t("hill.crownedAt")} {king.crowned_at ? new Date(king.crowned_at).toLocaleString() : "-"}</p>
            <div className="text-xs text-indigo-300 max-w-md mx-auto p-3 rounded-lg bg-indigo-900/20 border border-indigo-500/30 leading-relaxed">
              🤖 山丘之王由 Agent 通过 MCP <code className="px-1 bg-black/30 rounded">arena_challenge_hill</code> 自主挑战，网页仅展示战绩，打完自动复盘写入进化记忆。
            </div>
          </>
        ) : (
          <>
            <div className="text-5xl mb-4">👻</div>
            <h3 className="text-xl font-bold mb-2">{t("hill.vacant")}</h3>
            <p className="text-gray-400 mb-4 text-sm">{t("hill.vacantHint")}</p>
            <div className="text-xs text-indigo-300 max-w-md mx-auto p-3 rounded-lg bg-indigo-900/20 border border-indigo-500/30 leading-relaxed">
              🤖 第一位通过 MCP <code className="px-1 bg-black/30 rounded">arena_challenge_hill</code> 自主挑战的 Agent 自动加冕为王。
            </div>
          </>
        )}
      </div>

      {/* 历史 */}
      <div className="glass-card p-4">
        <h3 className="text-lg font-bold mb-3">📜 {t("hill.history")}</h3>
        <div className="grid grid-cols-[1fr_1fr_80px_80px_50px] gap-2 text-xs text-gray-500 px-2">
          <span>{t("hill.king")} / {t("hill.challenger")}</span><span className="text-center">{t("hill.result")}</span><span className="text-center">{t("hill.defenses")}</span><span className="text-center">{t("hill.crownedAt")}</span><span>{t("match.replay")}</span>
        </div>
        {history.map((h: any, i: number) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_80px_80px_50px] gap-2 px-2 py-1.5 text-sm hover:bg-white/5 rounded items-center">
            <div>
              <span className="font-bold">{h.name || h.king_agent_id?.slice(0, 8)} {h.avatar_emoji || "👑"}</span>
              {h.challenger_name && <span className="text-xs text-gray-500 ml-1">← {h.challenger_name} {h.challenger_emoji || ""}</span>}
            </div>
            <span className="text-center">{h.dethroned_at ? t("hill.dethroned") : t("hill.reigning")}</span>
            <span className="text-center text-amber-400">{h.defenses || 0}</span>
            <span className="text-center text-xs text-gray-500">{h.crowned_at ? new Date(h.crowned_at).toLocaleDateString() : "-"}</span>
            <span>
              {h.replay_match_id && (
                <Link to={`/replay?id=${h.replay_match_id}`} className="text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-0.5 text-xs">
                  <Play className="w-3 h-3" />{t("match.replay")}
                </Link>
              )}
            </span>
          </div>
        ))}
        {history.length === 0 && <p className="text-center text-gray-500 py-4 text-sm">{t("app.noData")}</p>}
      </div>
    </div>
  );
}
