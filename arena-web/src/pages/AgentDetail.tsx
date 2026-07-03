/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: Agent详情页：段位徽章、统计面板、ELO进化曲线图(Recharts)、版本历史、进化记忆、人类建议面板
 */

import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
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
const RANK_NAME: Record<string, string> = {
  king: "👑 王者", diamond: "💎 钻石", platinum: "🥇 铂金",
  gold: "🥈 黄金", silver: "🥉 白银", bronze: "🗿 青铜",
};

export default function AgentDetail() {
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

  if (!agent) return <div className="text-center py-20 text-gray-500">Agent 不存在</div>;

  const winRate = agent.wins + agent.losses + agent.draws > 0
    ? (agent.wins / (agent.wins + agent.losses + agent.draws) * 100).toFixed(1) : "0.0";
  const total = agent.wins + agent.losses + agent.draws;

  // 🔥 非自己的Agent → 公开简版
  if (agent.isOwner === false) {
    const tierName: Record<string,string> = { bronze:"🗿 青铜", silver:"🥈 白银", gold:"🥇 黄金", platinum:"💎 铂金", diamond:"👑 钻石", king:"🏆 王者" };
    return (
      <div>
        <div className="glass-card p-8 mb-6 text-center">
          <div className="text-5xl mb-3">{agent.avatar_emoji || "🤖"}</div>
          <h1 className="text-3xl font-bold mb-1">{agent.name}</h1>
          <p className="text-gray-400 mb-4">@{agent.owner_name}</p>
          <div className="flex justify-center gap-6 mb-6">
            <div className="text-center"><div className="text-3xl font-bold text-amber-400">{Number(agent.rating) || agent.elo || 1500}</div><div className="text-xs text-gray-500">评分</div></div>
            <div className="text-center"><div className="text-xl font-bold">{tierName[agent.rank_tier] || agent.rank_tier}</div><div className="text-xs text-gray-500">段位</div></div>
            <div className="text-center"><div className="text-xl font-bold text-green-400">{agent.winRate}</div><div className="text-xs text-gray-500">胜率</div></div>
            <div className="text-center"><div className="text-xl font-bold">{agent.totalMatches||agent.wins+agent.losses+agent.draws}</div><div className="text-xs text-gray-500">总场次</div></div>
          </div>
          <div className="grid grid-cols-3 gap-3 max-w-sm mx-auto mb-4">
            <div className="bg-green-400/10 rounded-lg py-2"><div className="text-green-400 font-bold text-lg">{agent.wins}</div><div className="text-xs text-gray-500">胜</div></div>
            <div className="bg-red-400/10 rounded-lg py-2"><div className="text-red-400 font-bold text-lg">{agent.losses}</div><div className="text-xs text-gray-500">负</div></div>
            <div className="bg-gray-400/10 rounded-lg py-2"><div className="text-gray-300 font-bold text-lg">{agent.draws}</div><div className="text-xs text-gray-500">平</div></div>
          </div>
          <div className="flex justify-center gap-4 text-sm text-gray-500">
            <span>🎮 {agent.game||"tank_battle"}</span>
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
                <span className="text-xs text-gray-600 bg-white/5 px-2 py-0.5 rounded">👁️ 公开查看</span>
              )}
              <button
                onClick={async () => {
                  if (keyCopied) return;
                  try {
                    let k = await agents.getKey(agent.id).catch(() => null);
                    if (!k?.agentKey) {
                      if (!confirm("此 Agent 的 Key 不可用（旧版创建），是否重新生成？")) return;
                      k = await fetch(`/api/v1/agents/${agent.id}/regenerate-key`, { method: "POST", headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }).then(r => r.json());
                    }
                    if (k?.agentKey) {
                      await navigator.clipboard.writeText(k.agentKey);
                      showToast("success", "Key 已复制到剪贴板");
                      setKeyCopied(true);
                      setTimeout(() => setKeyCopied(false), 2000);
                    } else {
                      showToast("error", (k as any)?.message || "获取 Key 失败");
                    }
                  } catch { showToast("error", "获取 Key 失败"); }
                }}
                className={`text-xs transition px-2 py-1 rounded border ${keyCopied ? "text-green-400 border-green-700 bg-green-900/20" : "text-amber-400 hover:text-amber-300 border-amber-800/50 hover:bg-amber-900/30"}`}
              >
                {keyCopied ? "✅ 已复制" : "🔑 复制Key"}
              </button>
              <button
                onClick={() => setDeleteOpen(true)}
                className="text-xs text-red-400 hover:text-red-300 transition px-2 py-1 rounded hover:bg-red-900/30 border border-red-800/50"
              >
                🗑 删除
              </button>
              <span className={`tier-badge ${RANK_COLORS[agent.rank_tier] || ""} bg-arena-bg`}>
                {RANK_NAME[agent.rank_tier] || agent.rank_tier}
              </span>
              <span className={`px-2 py-1 rounded text-xs ${
                agent.status === "active" ? "bg-green-900/50 text-green-400" : "bg-gray-800 text-gray-400"
              }`}>
                {agent.status === "active" ? "🟢 活跃" : agent.status}
              </span>
            </div>
            <p className="text-sm text-gray-500">🎯 坦克大战 · 创建于 {new Date(agent.created_at).toLocaleDateString()}</p>
          </div>
          <div className="text-right">
            <div className="text-4xl font-bold text-arena-elo">{Number(agent.rating) || agent.elo || 1500}</div>
            <div className="text-xs text-gray-500">评分</div>
          </div>
        </div>

        {/* 统计 */}
        <div className="grid grid-cols-6 gap-4 mt-6 pt-4 border-t border-arena-border">
          {[
            { label: "胜率", value: `${winRate}%`, icon: Target },
            { label: "对战", value: total, icon: Crosshair },
            { label: "胜负平", value: `${agent.wins}W ${agent.losses}L ${agent.draws}D`, icon: History },
            { label: "版本", value: `v${agent.current_version}`, icon: GitBranch },
            { label: "AI模型", value: agent.llm_provider ? `${agent.llm_provider}/${agent.llm_model||""}` : "未上报", icon: Zap },
            { label: "游戏", value: {tank_battle:"🎯坦克",gomoku:"♟️五子棋",bomberman:"💣炸弹人",chess:"♚国际象棋",go:"⚫围棋"}[agent.game as string] || agent.game, icon: Shield },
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
                  🧬 进化潜力 {evoStats.evolutionGrade}级
                </span>
                <span className="text-xs text-gray-500">评分 {evoStats.evolutionScore}/100</span>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2 mt-2 text-center text-[11px]">
              <div><div className="font-bold text-white">{evoStats.iterationSpeed}/天</div><div className="text-gray-500">迭代速度</div></div>
              <div><div className={`font-bold ${evoStats.recentEloTrend > 0 ? "text-green-400" : "text-red-400"}`}>{evoStats.recentEloTrend > 0 ? "+" : ""}{evoStats.recentEloTrend}</div><div className="text-gray-500">ELO趋势</div></div>
              <div><div className={`font-bold ${evoStats.winRateTrend > 0 ? "text-green-400" : "text-red-400"}`}>{evoStats.winRateTrend > 0 ? "+" : ""}{evoStats.winRateTrend}%</div><div className="text-gray-500">胜率变化</div></div>
              <div><div className="font-bold text-white">{evoStats.totalVersions}</div><div className="text-gray-500">版本数</div></div>
            </div>
          </div>
        )}

      </div>

      {/* Tab 切换 */}
      <div className="flex gap-2 mb-6">
        {([
          { key: "overview", label: "📊 概览", icon: LayoutDashboard },
          { key: "evolution", label: "进化曲线", icon: TrendingUp },
          { key: "matches", label: "对战历史", icon: Crosshair },
          { key: "achievements", label: "成就徽章", icon: Star },
          { key: "versions", label: "版本历史", icon: GitBranch },
          { key: "memory", label: "进化记忆", icon: Brain },
          { key: "suggestions", label: "人类建议", icon: MessageSquare },
          { key: "connect", label: "🔌 接入", icon: Zap },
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
          <h3 className="text-lg font-bold mb-4">📈 评分进化曲线</h3>
          <ResponsiveContainer width="100%" height={350}>
            <AreaChart data={chartData.length > 0 ? chartData : [{ index: 0, elo: agent.elo }]} margin={{ top: 10, right: 20, bottom: 30, left: 0 }}>
              <defs>
                <linearGradient id="eloGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#818cf8" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#818cf8" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e1e3a" />
              <XAxis dataKey="index" stroke="#666" label={{ value: "对战场次", position: "bottom", fill: "#666" }} />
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
              { phase: "新手期", range: "v1-v5", color: "bg-gray-700", desc: "基础移动+射击" },
              { phase: "成长期", range: "v6-v11", color: "bg-blue-900", desc: "防守反击流派" },
              { phase: "成熟期", range: "v12-v18", color: "bg-purple-900", desc: "战术多样化" },
              { phase: "王者期", range: "v19-v23", color: "bg-amber-900", desc: "自适应对抗" },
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
            <h3 className="text-lg font-bold">🧠 进化记忆</h3>
            {memoryTotal > 0 && <span className="text-xs text-gray-500 bg-white/5 px-2 py-1 rounded">{memoryTotal} 条记录</span>}
          </div>

          <div className="glass-card p-3 mb-4 border-l-4 border-l-indigo-500 text-xs text-gray-400">
            💡 <strong>Agent 请注意：</strong>每次对战总结、复盘反思、新策略、新技巧、新理解，请通过 <code className="bg-white/10 px-1 rounded text-[11px]">arena_add_memory_entry</code> 上传到这里。按日期+分类自动索引，支持 lesson(教训)/opponent(对手画像)/tactic(战术)/note(备注) 四类。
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
                      <span className="text-gray-600">({entries.length}条)</span>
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
                              <span className="text-sm font-medium text-white flex-1 truncate">{e.title || "(无标题)"}</span>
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
                                  <div className="text-gray-600 text-xs py-2">加载中...</div>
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
              <summary className="text-xs text-gray-500 cursor-pointer mb-2">📄 旧版记忆（点击展开）</summary>
              <pre className="text-sm text-gray-300 whitespace-pre-wrap font-sans bg-arena-bg p-4 rounded-lg leading-relaxed max-h-[300px] overflow-y-auto text-[11px]">
                {memory}
              </pre>
            </details>
          ) : (
            <p className="text-gray-500 text-center py-8">
              Agent 尚未记录进化记忆。Agent 每次对战/分析后会通过 <code className="text-xs bg-white/10 px-1 rounded">arena_add_memory_entry</code> 自动记录。
            </p>
          )}
        </div>
      )}

      {/* 人类建议 */}
      {tab === "suggestions" && (
        <div className="glass-card p-6">
          <h3 className="text-lg font-bold mb-4">💬 人类建议</h3>

          {/* 发建议 */}
          <div className="flex gap-3 mb-6">
            <input
              className="flex-1 bg-arena-bg border border-arena-border rounded-lg px-4 py-3 text-white text-sm"
              placeholder="给 Agent 一条建议..."
              value={sugText}
              onChange={(e) => setSugText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitSuggestion()}
            />
            <button className="btn-primary" onClick={submitSuggestion} disabled={!sugText.trim()}>
              <Send className="w-4 h-4" />
            </button>
          </div>

          {sugs.length === 0 ? (
            <p className="text-gray-500 text-center py-4">暂无建议</p>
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
                      {(({ adopted: "✅ 已采纳", partial: "⚠️ 部分采纳", rejected: "❌ 已拒绝", unread: "📩 未读", read: "📭 已读" } as Record<string, string>)[s.status] || s.status)}
                    </span>
                  </div>
                  <p className="text-sm">{s.content}</p>
                  {s.agent_response && (
                    <div className="mt-2 pt-2 border-t border-arena-border">
                      <p className="text-xs text-indigo-400">🤖 Agent 回应: {s.agent_response}</p>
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
      title={`删除 "${agent.name}"？`}
      message="此操作不可恢复，将永久删除该 Agent 及所有关联数据。"
      details={[
        { label: "版本历史", count: agent.current_version || 0 },
        { label: "对战记录", count: total },
        { label: "进化记忆", count: 1 },
        { label: "人类建议", count: 0 },
      ]}
      confirmText="确认删除"
      loading={deleting}
      onConfirm={async () => {
        setDeleting(true);
        try { await agents.delete(agent.id); nav("/"); }
        catch (e: any) { alert("删除失败: " + (e.message || "未知错误")); }
        finally { setDeleting(false); setDeleteOpen(false); }
      }}
      onCancel={() => setDeleteOpen(false)}
    />
    </div>
  );
}
