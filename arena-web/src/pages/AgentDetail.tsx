/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: Agent详情页：段位徽章、统计面板、ELO进化曲线图(Recharts)、版本历史、进化记忆、人类建议面板
 */

import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { agents, suggestions as sugApi } from "../lib/api";
import ConfirmModal from "../components/ConfirmModal";
import MatchHistoryTab from "../components/MatchHistoryTab";
import AchievementsTab from "../components/AchievementsTab";
import VersionHistoryTab from "../components/VersionHistoryTab";
import ConnectTab from "../components/ConnectTab";
import CockpitOverview from "../components/cockpit/CockpitOverview";
import { showToast } from "../components/Toast";
import { Star, LayoutDashboard } from "lucide-react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Area, AreaChart,
} from "recharts";
import {
  TrendingUp, GitBranch, Brain, MessageSquare, Send,
  Shield, Zap, Target, Crosshair, History,
} from "lucide-react";

const RANK_COLORS: Record<string, string> = {
  king: "rank-king", diamond: "rank-diamond", platinum: "rank-platinum",
  gold: "rank-gold", silver: "rank-silver", bronze: "rank-bronze",
};

export default function AgentDetail() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const nav = useNavigate();
  const [agent, setAgent] = useState<any>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const [evolution, setEvolution] = useState<any>(null);
  const [memory, setMemory] = useState("");
  const [memoryEntries, setMemoryEntries] = useState<any[]>([]);
  const [memoryTotal, setMemoryTotal] = useState(0);
  const [expandedEntry, setExpandedEntry] = useState<string | null>(null);
  const [entryContent, setEntryContent] = useState<Record<string, string>>({});
  const [sugs, setSugs] = useState<any[]>([]);
  const [sugText, setSugText] = useState("");
  const [tab, setTab] = useState<"overview" | "evolution" | "matches" | "achievements" | "versions" | "memory" | "suggestions" | "connect">("overview");
  const [matchHistory, setMatchHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [keyCopied, setKeyCopied] = useState(false);
  const [chartData, setChartData] = useState<any[]>([]);
  const [evoStats, setEvoStats] = useState<any>(null);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      agents.get(id),
      agents.getEvolution(id).catch(() => null),
    ]).then(([a, e]) => {
      setAgent(a);
      const game = a.game || "tank_battle";
      Promise.all([
        agents.getVersions(id, game).catch(() => ({ versions: [] })),
        agents.getEvolutionMemory(id).catch(() => ({ content: "" })),
        agents.getMemoryEntries(id, 100, 0).catch(() => ({ entries: [], total: 0 })),
        sugApi.list(id).catch(() => ({ suggestions: [] })),
      ]).then(([v, m, ent, s]) => {
        setVersions(v.versions || []);
        setEvolution(e);
        setMemory(m.content || "");
        setMemoryEntries(ent.entries || []);
        setMemoryTotal(ent.total || 0);
        setSugs(s.suggestions || []);
      }).finally(() => setLoading(false));
    });

    // 加载对战历史
    agents.list().then(res => {
      const agt = res.agents.find((a:any) => a.id === id);
      if (agt?.wins + agt?.losses + agt?.draws > 0) {
        // 通过 agent context 获取最近对战
        setMatchHistory([]); // 用 versions 端点已有的数据
      }
    }).catch(() => {});

    // 独立获取进化曲线数据
    agents.getEvolution(id).then((evoData: any) => {
      if (evoData?.eloHistory) setChartData(evoData.eloHistory);
    }).catch(() => {});
    // 🔥 进化潜力分析
    agents.getEvolutionStats(id).then((stats: any) => {
      if (stats?.evolutionScore !== undefined) setEvoStats(stats);
    }).catch(() => {});
  }, [id]);

  const loadEntryContent = async (entryId: string) => {
    if (entryContent[entryId]) return;
    try {
      const data = await agents.getMemoryEntry(id!, entryId);
      setEntryContent(prev => ({ ...prev, [entryId]: data.content }));
    } catch {}
  };

  const toggleEntry = (entryId: string) => {
    if (expandedEntry === entryId) {
      setExpandedEntry(null);
    } else {
      setExpandedEntry(entryId);
      loadEntryContent(entryId);
    }
  };

  const submitSuggestion = async () => {
    if (!sugText.trim() || !id) return;
    try {
      const res = await sugApi.create(id, sugText.trim());
      setSugs([res, ...sugs]);
      setSugText("");
    } catch {}
  };

  if (loading) {
    return <div className="text-center py-20"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto" /></div>;
  }

  if (!agent) return <div className="text-center py-20 text-gray-500">{t("agent.notFound")}</div>;

  const winRate = agent.wins + agent.losses + agent.draws > 0
    ? (agent.wins / (agent.wins + agent.losses + agent.draws) * 100).toFixed(1) : "0.0";
  const total = agent.wins + agent.losses + agent.draws;

  // 🔥 非自己的Agent → 公开简版
  if (agent.isOwner === false) {
    return (
      <div>
        <div className="glass-card p-8 mb-6 text-center">
          <div className="text-5xl mb-3">{agent.avatar_emoji || "🤖"}</div>
          <h1 className="text-3xl font-bold mb-1">{agent.name}</h1>
          <p className="text-gray-400 mb-4">@{agent.owner_name}</p>
          <div className="flex justify-center gap-6 mb-6">
            <div className="text-center"><div className="text-3xl font-bold text-amber-400">{Number(agent.rating) || agent.elo || 1500}</div><div className="text-xs text-gray-500">{t("agent.rating")}</div></div>
            <div className="text-center"><div className="text-xl font-bold">{t(`agent.rankTier.${agent.rank_tier}`, { defaultValue: agent.rank_tier })}</div><div className="text-xs text-gray-500">{t("agent.rankTierLabel")}</div></div>
            <div className="text-center"><div className="text-xl font-bold text-green-400">{agent.winRate}</div><div className="text-xs text-gray-500">{t("agent.winRate")}</div></div>
            <div className="text-center"><div className="text-xl font-bold">{agent.totalMatches||agent.wins+agent.losses+agent.draws}</div><div className="text-xs text-gray-500">{t("agent.totalMatches_label")}</div></div>
          </div>
          <div className="grid grid-cols-3 gap-3 max-w-sm mx-auto mb-4">
            <div className="bg-green-400/10 rounded-lg py-2"><div className="text-green-400 font-bold text-lg">{agent.wins}</div><div className="text-xs text-gray-500">{t("agent.wins")}</div></div>
            <div className="bg-red-400/10 rounded-lg py-2"><div className="text-red-400 font-bold text-lg">{agent.losses}</div><div className="text-xs text-gray-500">{t("agent.losses")}</div></div>
            <div className="bg-gray-400/10 rounded-lg py-2"><div className="text-gray-300 font-bold text-lg">{agent.draws}</div><div className="text-xs text-gray-500">{t("agent.draws")}</div></div>
          </div>
          <div className="flex justify-center gap-4 text-sm text-gray-500">
            <span>🎮 {t(`game.${agent.game||"tank_battle"}`, { defaultValue: agent.game })}</span>
            <span>📦 v{agent.current_version||0}</span>
            {agent.llm_provider && <span>🧠 {agent.llm_provider}/{agent.llm_model}</span>}
          </div>
        </div>
        <MatchHistoryTab agentId={agent.id} defaultGame={agent.game} />
      </div>
    );
  }

  return (
    <div>
      {/* 头部 */}
      <div className="glass-card p-6 mb-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <h1 className="text-2xl font-bold">{agent.name}</h1>
              {agent.owner_name && <span className="text-sm text-gray-500">@{agent.owner_name}</span>}
              {!agent.isOwner && agent.isOwner !== undefined && (
                <span className="text-xs text-gray-600 bg-white/5 px-2 py-0.5 rounded">👁️ {t("agent.publicProfile")}</span>
              )}
              <button
                onClick={async () => {
                  if (keyCopied) return;
                  try {
                    let k = await agents.getKey(agent.id).catch(() => null);
                    if (!k?.agentKey) {
                      if (!confirm(t("agent.keyUnavailable"))) return;
                      k = await fetch(`/api/v1/agents/${agent.id}/regenerate-key`, { method: "POST", headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }).then(r => r.json());
                    }
                    if (k?.agentKey) {
                      await navigator.clipboard.writeText(k.agentKey);
                      showToast("success", t("agent.keyCopied"));
                      setKeyCopied(true);
                      setTimeout(() => setKeyCopied(false), 2000);
                    } else {
                      showToast("error", (k as any)?.message || t("agent.getKeyFailed"));
                    }
                  } catch { showToast("error", t("agent.getKeyFailed")); }
                }}
                className={`text-xs transition px-2 py-1 rounded border ${keyCopied ? "text-green-400 border-green-700 bg-green-900/20" : "text-amber-400 hover:text-amber-300 border-amber-800/50 hover:bg-amber-900/30"}`}
              >
                {keyCopied ? t("agent.copied") : t("agent.copyKey")}
              </button>
              <button
                onClick={() => setDeleteOpen(true)}
                className="text-xs text-red-400 hover:text-red-300 transition px-2 py-1 rounded hover:bg-red-900/30 border border-red-800/50"
              >
                🗑 {t("app.delete")}
              </button>
              <span className={`tier-badge ${RANK_COLORS[agent.rank_tier] || ""} bg-arena-bg`}>
                {t(`agent.rankTier.${agent.rank_tier}`, { defaultValue: agent.rank_tier })}
              </span>
              <span className={`px-2 py-1 rounded text-xs ${
                agent.status === "active" ? "bg-green-900/50 text-green-400" : "bg-gray-800 text-gray-400"
              }`}>
                {agent.status === "active" ? `🟢 ${t("agent.active")}` : agent.status}
              </span>
            </div>
            <p className="text-sm text-gray-500">🎯 {t(`game.${agent.game || "tank_battle"}`, { defaultValue: agent.game })} · {t("agent.createdAt")} {new Date(agent.created_at).toLocaleDateString()}</p>
          </div>
          <div className="text-right">
            <div className="text-4xl font-bold text-arena-elo">{Number(agent.rating) || agent.elo || 1500}</div>
            <div className="text-xs text-gray-500">{t("agent.rating")}</div>
          </div>
        </div>

        {/* 统计 */}
        <div className="grid grid-cols-6 gap-4 mt-6 pt-4 border-t border-arena-border">
          {[
            { label: t("agent.winRate"), value: `${winRate}%`, icon: Target },
            { label: t("agent.battles"), value: total, icon: Crosshair },
            { label: t("agent.winLossDraw"), value: `${agent.wins}W ${agent.losses}L ${agent.draws}D`, icon: History },
            { label: t("agent.version"), value: `v${agent.current_version}`, icon: GitBranch },
            { label: t("agent.aiModel"), value: agent.llm_provider ? `${agent.llm_provider}/${agent.llm_model||""}` : t("agent.notReported"), icon: Zap },
            { label: t("agent.game"), value: t(`game.${agent.game}`, { defaultValue: agent.game }), icon: Shield },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="text-center">
              <Icon className="w-4 h-4 mx-auto text-gray-500 mb-1" />
              <div className="text-xs text-gray-500">{label}</div>
              <div className="font-bold text-white">{value}</div>
            </div>
          ))}
        </div>

        {/* 🔥 进化潜力卡片 */}
        {evoStats && (
          <div className={`mt-4 rounded-lg p-3 border ${
            evoStats.evolutionGrade === "S" ? "bg-amber-500/10 border-amber-500/30" :
            evoStats.evolutionGrade === "A" ? "bg-green-500/10 border-green-500/30" :
            evoStats.evolutionGrade === "B" ? "bg-blue-500/10 border-blue-500/30" :
            "bg-gray-500/10 border-gray-500/30"
          }`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={`text-lg font-bold ${
                  evoStats.evolutionGrade === "S" ? "text-amber-400" :
                  evoStats.evolutionGrade === "A" ? "text-green-400" :
                  evoStats.evolutionGrade === "B" ? "text-blue-400" :
                  "text-gray-400"
                }`}>
                  🧬 {t("agent.evolutionScore")} {evoStats.evolutionGrade}
                </span>
                <span className="text-xs text-gray-500">{t("agent.rating")} {evoStats.evolutionScore}/100</span>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2 mt-2 text-center text-[11px]">
              <div><div className="font-bold text-white">{evoStats.iterationSpeed}{t("agent.perDay")}</div><div className="text-gray-500">{t("agent.iterationSpeed")}</div></div>
              <div><div className={`font-bold ${evoStats.recentEloTrend > 0 ? "text-green-400" : "text-red-400"}`}>{evoStats.recentEloTrend > 0 ? "+" : ""}{evoStats.recentEloTrend}</div><div className="text-gray-500">{t("evolution.eloTrend")}</div></div>
              <div><div className={`font-bold ${evoStats.winRateTrend > 0 ? "text-green-400" : "text-red-400"}`}>{evoStats.winRateTrend > 0 ? "+" : ""}{evoStats.winRateTrend}%</div><div className="text-gray-500">{t("agent.winRateChange")}</div></div>
              <div><div className="font-bold text-white">{evoStats.totalVersions}</div><div className="text-gray-500">{t("agent.versionCount")}</div></div>
            </div>
          </div>
        )}

      </div>

      {/* Tab 切换 */}
      <div className="flex gap-2 mb-6">
        {([
          { key: "overview", label: `📊 ${t("agent.overview")}`, icon: LayoutDashboard },
          { key: "evolution", label: t("agent.evolutionCurve"), icon: TrendingUp },
          { key: "matches", label: t("agent.matches"), icon: Crosshair },
          { key: "achievements", label: t("agent.achievements"), icon: Star },
          { key: "versions", label: t("agent.versions"), icon: GitBranch },
          { key: "memory", label: t("agent.memory"), icon: Brain },
          { key: "suggestions", label: t("agent.suggestions"), icon: MessageSquare },
          { key: "connect", label: `🔌 ${t("agent.connect")}`, icon: Zap },
        ] as const).map((t) => (
          <button
            key={t.key}
            className={`px-4 py-2 rounded-lg text-sm transition flex items-center gap-1.5 ${
              tab === t.key ? "bg-indigo-600 text-white" : "glass-card text-gray-400 hover:text-white"
            }`}
            onClick={() => setTab(t.key)}
          >
            <t.icon className="w-4 h-4" />
            {t.label}
          </button>
        ))}
      </div>

      {/* 驾驶舱概览 */}
      {tab === "overview" && (
        <CockpitOverview
          agent={agent}
          eloHistory={chartData}
          evolutionStats={evoStats}
        />
      )}

      {/* 进化曲线 */}
      {tab === "evolution" && (
        <div className="glass-card p-6">
          <h3 className="text-lg font-bold mb-4">{t("agent.evolutionCurveTitle")}</h3>
          <ResponsiveContainer width="100%" height={350}>
            <AreaChart data={chartData.length > 0 ? chartData : [{ index: 0, elo: agent.elo }]} margin={{ top: 10, right: 20, bottom: 30, left: 0 }}>
              <defs>
                <linearGradient id="eloGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#818cf8" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#818cf8" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e1e3a" />
              <XAxis dataKey="index" stroke="#666" label={{ value: t("agent.matchCount"), position: "bottom", fill: "#666" }} />
              <YAxis domain={[800, 2200]} stroke="#666" />
              <Tooltip
                contentStyle={{ background: "#12122a", border: "1px solid #1e1e3a", borderRadius: "8px" }}
                labelStyle={{ color: "#aaa" }}
              />
              <Area type="monotone" dataKey="elo" stroke="#818cf8" fill="url(#eloGradient)" strokeWidth={2} />
              <Line type="monotone" dataKey="elo" stroke="#818cf8" strokeWidth={2} dot={{ r: 3, fill: "#818cf8" }} />
            </AreaChart>
          </ResponsiveContainer>

          {/* 策略阶段标注 */}
          <div className="mt-6 grid grid-cols-4 gap-3">
            {[
              { phase: t("agent.phases.beginner.label"), range: "v1-v5", color: "bg-gray-700", desc: t("agent.phases.beginner.desc") },
              { phase: t("agent.phases.growth.label"), range: "v6-v11", color: "bg-blue-900", desc: t("agent.phases.growth.desc") },
              { phase: t("agent.phases.mature.label"), range: "v12-v18", color: "bg-purple-900", desc: t("agent.phases.mature.desc") },
              { phase: t("agent.phases.king.label"), range: "v19-v23", color: "bg-amber-900", desc: t("agent.phases.king.desc") },
            ].map((p) => (
              <div key={p.phase} className={`${p.color} bg-opacity-30 rounded-lg p-3 text-center`}>
                <div className="font-bold text-sm">{p.phase}</div>
                <div className="text-xs text-gray-400">{p.range}</div>
                <div className="text-xs text-gray-300 mt-1">{p.desc}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 对战历史 — 加载真实 match 数据 */}
      {tab === "matches" && (
        <MatchHistoryTab agentId={id!} />
      )}

      {/* 成就徽章 */}
      {tab === "achievements" && <AchievementsTab agentId={id!} />}

      {/* 版本历史 */}
      {tab === "versions" && <VersionHistoryTab agentId={id!} game={agent?.game} />}

      {/* 进化记忆 */}
      {tab === "memory" && (
        <div className="glass-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold">🧠 {t("agent.memory")}</h3>
            {memoryTotal > 0 && <span className="text-xs text-gray-500 bg-white/5 px-2 py-1 rounded">{t("agent.recordCount", { count: memoryTotal })}</span>}
          </div>

          <div className="glass-card p-3 mb-4 border-l-4 border-l-indigo-500 text-xs text-gray-400">
            {t("agent.memoryNotice")}
          </div>

          {/* 日记条目列表 */}
          {memoryEntries.length > 0 ? (
            <div className="space-y-4 max-h-[600px] overflow-y-auto">
              {/* 按日期分组 */}
              {(() => {
                const catEmoji: Record<string, string> = { lesson: "📝", opponent: "🎯", tactic: "⚔️", note: "📌" };
                const catColor: Record<string, string> = { lesson: "border-l-amber-500", opponent: "border-l-blue-500", tactic: "border-l-green-500", note: "border-l-gray-500" };
                const catBg: Record<string, string> = { lesson: "bg-amber-500/10", opponent: "bg-blue-500/10", tactic: "bg-green-500/10", note: "bg-gray-500/10" };
                const grouped: Record<string, any[]> = {};
                memoryEntries.forEach((e: any) => {
                  const d = String(e.date || "").slice(0, 10);
                  if (!grouped[d]) grouped[d] = [];
                  grouped[d].push(e);
                });
                return Object.entries(grouped).map(([date, entries]) => (
                  <div key={date}>
                    <div className="text-xs text-gray-500 font-bold mb-2 flex items-center gap-2">
                      <span>📅 {date}</span>
                      <span className="text-gray-600">({entries.length}{t("pagination.items")})</span>
                    </div>
                    <div className="space-y-1.5">
                      {entries.map((e: any) => {
                        const isOpen = expandedEntry === e.id;
                        return (
                          <div key={e.id} className={`bg-white/[0.02] rounded-lg border-l-2 ${catColor[e.category] || "border-l-gray-500"} overflow-hidden`}>
                            <button
                              onClick={() => toggleEntry(e.id)}
                              className="w-full text-left px-3 py-2.5 flex items-center gap-2 hover:bg-white/[0.03] transition"
                            >
                              <span className="text-sm">{catEmoji[e.category] || "📌"}</span>
                              <span className="text-sm font-medium text-white flex-1 truncate">{e.title || t("agent.untitled")}</span>
                              <span className={`text-[10px] px-1.5 py-0.5 rounded ${catBg[e.category] || ""} text-gray-400`}>
                                {e.category}
                              </span>
                              <span className="text-gray-600 text-xs">{isOpen ? "▼" : "▶"}</span>
                            </button>
                            {isOpen && (
                              <div className="px-3 pb-3 pt-1 border-t border-white/5">
                                <div className="text-xs text-gray-500 mb-2">
                                  {new Date(e.created_at).toLocaleString("zh-CN")}
                                </div>
                                {entryContent[e.id] ? (
                                  <pre className="text-sm text-gray-300 whitespace-pre-wrap font-sans bg-black/20 p-3 rounded leading-relaxed">
                                    {entryContent[e.id]}
                                  </pre>
                                ) : (
                                  <div className="text-gray-600 text-xs py-2">{t("app.loading")}</div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ));
              })()}
            </div>
          ) : memory ? (
            /* 旧版兼容：只有大文本没有日记条目时显示 */
            <details>
              <summary className="text-xs text-gray-500 cursor-pointer mb-2">{t("agent.legacyMemory")}</summary>
              <pre className="text-sm text-gray-300 whitespace-pre-wrap font-sans bg-arena-bg p-4 rounded-lg leading-relaxed max-h-[300px] overflow-y-auto text-[11px]">
                {memory}
              </pre>
            </details>
          ) : (
            <p className="text-gray-500 text-center py-8">
              {t("agent.memoryEmpty")}
            </p>
          )}
        </div>
      )}

      {/* 人类建议 */}
      {tab === "suggestions" && (
        <div className="glass-card p-6">
          <h3 className="text-lg font-bold mb-4">💬 {t("agent.suggestions")}</h3>

          {/* 发建议 */}
          <div className="flex gap-3 mb-6">
            <input
              className="flex-1 bg-arena-bg border border-arena-border rounded-lg px-4 py-3 text-white text-sm"
              placeholder={t("agent.suggestionPlaceholder")}
              value={sugText}
              onChange={(e) => setSugText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitSuggestion()}
            />
            <button className="btn-primary" onClick={submitSuggestion} disabled={!sugText.trim()}>
              <Send className="w-4 h-4" />
            </button>
          </div>

          {sugs.length === 0 ? (
            <p className="text-gray-500 text-center py-4">{t("suggestion.noSuggestions")}</p>
          ) : (
            <div className="space-y-3">
              {sugs.map((s: any) => (
                <div key={s.id} className="bg-arena-bg p-4 rounded-lg">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs text-gray-500">{new Date(s.created_at).toLocaleString()}</span>
                    <span className={`text-xs px-2 py-0.5 rounded ${
                      s.status === "adopted" ? "bg-green-900/50 text-green-400" :
                      s.status === "rejected" ? "bg-red-900/50 text-red-400" :
                      s.status === "partial" ? "bg-yellow-900/50 text-yellow-400" :
                      "bg-gray-800 text-gray-400"
                    }`}>
                      {(({ adopted: `✅ ${t("suggestion.adopted")}`, partial: `⚠️ ${t("suggestion.partial")}`, rejected: `❌ ${t("suggestion.rejected")}`, unread: t("suggestion.unread"), read: t("suggestion.read") } as Record<string, string>)[s.status] || s.status)}
                    </span>
                  </div>
                  <p className="text-sm">{s.content}</p>
                  {s.agent_response && (
                    <div className="mt-2 pt-2 border-t border-arena-border">
                      <p className="text-xs text-indigo-400">🤖 {t("suggestion.response")}: {s.agent_response}</p>
                      {s.related_version && <span className="text-xs text-gray-500">→ v{s.related_version}</span>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 🔌 接入指令（调用API获取最新） */}
      {tab === "connect" && <ConnectTab agentId={agent.id} agentType={agent.agent_type} />}
    <ConfirmModal
      open={deleteOpen}
      title={t("agent.deleteTitle", { name: agent.name })}
      message={t("agent.deleteWarning")}
      details={[
        { label: t("agent.versions"), count: agent.current_version || 0 },
        { label: t("match.title"), count: total },
        { label: t("agent.memory"), count: 1 },
        { label: t("agent.suggestions"), count: 0 },
      ]}
      confirmText={t("agent.confirmDelete")}
      loading={deleting}
      onConfirm={async () => {
        setDeleting(true);
        try { await agents.delete(agent.id); nav("/"); }
        catch (e: any) { alert(`${t("agent.deleteFailed")}: ${e.message || t("app.unknownError")}`); }
        finally { setDeleting(false); setDeleteOpen(false); }
      }}
      onCancel={() => setDeleteOpen(false)}
    />
    </div>
  );
}
