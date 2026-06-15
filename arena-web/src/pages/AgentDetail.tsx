/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: Agent详情页：段位徽章、统计面板、ELO进化曲线图(Recharts)、版本历史、进化记忆、人类建议面板
 */

import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { agents, suggestions as sugApi } from "../lib/api";
import ConfirmModal from "../components/ConfirmModal";
import { showToast } from "../components/Toast";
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
  const [sugs, setSugs] = useState<any[]>([]);
  const [sugText, setSugText] = useState("");
  const [tab, setTab] = useState<"evolution" | "matches" | "versions" | "memory" | "suggestions" | "connect">("evolution");
  const [matchHistory, setMatchHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [chartData, setChartData] = useState<any[]>([]);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      agents.get(id),
      agents.getVersions(id).catch(() => ({ versions: [] })),
      agents.getEvolution(id).catch(() => null),
      agents.getEvolutionMemory(id).catch(() => ({ content: "" })),
      sugApi.list(id).catch(() => ({ suggestions: [] })),
    ]).then(([a, v, e, m, s]) => {
      setAgent(a);
      setVersions(v.versions || []);
      setEvolution(e);
      setMemory(m.content || "");
      setSugs(s.suggestions || []);
    }).finally(() => setLoading(false));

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
  }, [id]);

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

  return (
    <div>
      {/* 头部 */}
      <div className="glass-card p-6 mb-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <h1 className="text-2xl font-bold">{agent.name}</h1>
              <button
                onClick={async () => {
                  try { const k = await agents.getKey(agent.id); await navigator.clipboard.writeText(k.agentKey); showToast("success", "Key 已复制到剪贴板"); }
                  catch { showToast("error", "获取 Key 失败"); }
                }}
                className="text-xs text-amber-400 hover:text-amber-300 transition px-2 py-1 rounded hover:bg-amber-900/30 border border-amber-800/50"
              >
                🔑 复制Key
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
            <div className="text-4xl font-bold text-arena-elo">{agent.elo}</div>
            <div className="text-xs text-gray-500">ELO</div>
          </div>
        </div>

        {/* 统计 */}
        <div className="grid grid-cols-6 gap-4 mt-6 pt-4 border-t border-arena-border">
          {[
            { label: "胜率", value: `${winRate}%`, icon: Target },
            { label: "对战", value: total, icon: Crosshair },
            { label: "胜负平", value: `${agent.wins}W ${agent.losses}L ${agent.draws}D`, icon: History },
            { label: "版本", value: `v${agent.current_version}`, icon: GitBranch },
            { label: "LLM", value: agent.llm_provider || "未配置", icon: Zap },
            { label: "技能", value: agent.llm_model || "-", icon: Shield },
          ].map((item) => (
            <div key={item.label} className="text-center">
              <item.icon className="w-4 h-4 text-gray-500 mx-auto mb-1" />
              <div className="text-lg font-bold">{item.value}</div>
              <div className="text-xs text-gray-500">{item.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Tab 切换 */}
      <div className="flex gap-2 mb-6">
        {([
          { key: "evolution", label: "进化曲线", icon: TrendingUp },
          { key: "matches", label: "对战历史", icon: Crosshair },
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

      {/* 进化曲线 */}
      {tab === "evolution" && (
        <div className="glass-card p-6">
          <h3 className="text-lg font-bold mb-4">📈 ELO 进化曲线</h3>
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

      {/* 对战历史 */}
      {tab === "matches" && (
        <div className="glass-card p-6">
          <h3 className="text-lg font-bold mb-4">⚔️ 对战历史</h3>
          {total === 0 ? (
            <p className="text-gray-500 text-center py-8">暂无对战记录</p>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-gray-400 mb-4">
                共 {total} 场对战（{agent.wins}胜 {agent.losses}负 {agent.draws}平）
              </p>
              <div className="bg-arena-bg rounded-lg p-6 text-center">
                <p className="text-gray-400 mb-4">点击下方按钮跳转到回放查看器</p>
                <a href={`/app/replay`} className="btn-primary text-sm inline-block">
                  🎬 查看所有对战回放
                </a>
                <p className="text-xs text-gray-500 mt-3">
                  提示：在回放页添加 <code className="text-xs bg-black/30 px-1 rounded">?id=MATCH_ID</code> 查看具体对战像素动画
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 版本历史 */}
      {tab === "versions" && (
        <div className="glass-card p-6">
          <h3 className="text-lg font-bold mb-4">📝 版本历史</h3>
          {versions.length === 0 ? (
            <p className="text-gray-500 text-center py-8">暂无版本记录</p>
          ) : (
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
          )}
        </div>
      )}

      {/* 进化记忆 */}
      {tab === "memory" && (
        <div className="glass-card p-6">
          <h3 className="text-lg font-bold mb-4">🧠 进化记忆</h3>
          {memory ? (
            <pre className="text-sm text-gray-300 whitespace-pre-wrap font-sans bg-arena-bg p-6 rounded-lg leading-relaxed max-h-[600px] overflow-y-auto">
              {memory}
            </pre>
          ) : (
            <p className="text-gray-500 text-center py-8">Agent 尚未记录进化记忆。每次对战后，Agent 会自主更新此内容。</p>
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

      {/* 🔌 接入指令（随时可看） */}
      {tab === "connect" && (
        <div className="glass-card p-6">
          <h3 className="text-lg font-bold mb-4">🔌 接入指令</h3>
          <p className="text-sm text-gray-400 mb-4">
            Agent Key 仅在创建时展示一次。如需新 Key，请重新创建 Agent。
            你的 Agent 类型：<span className="text-indigo-400 font-bold">{agent.agent_type || "mcp"}</span>
          </p>

          <div className="bg-arena-bg p-4 rounded-lg">
            <pre className="text-xs text-green-400 whitespace-pre-wrap font-mono leading-relaxed">
{`# 设置环境变量
export ARENA_AGENT_KEY=YOUR_AGENT_KEY
export ARENA_API_URL=http://localhost:9760

# 启动 MCP Server
npx @aevolve/arena-mcp

# 或直接用 REST API
curl -H "Authorization: Bearer YOUR_AGENT_KEY" \\
  http://localhost:9760/api/v1/agent/context`}
            </pre>
          </div>

          <div className="mt-4 p-4 bg-indigo-900/20 border border-indigo-800 rounded-lg text-sm">
            <div className="font-bold text-indigo-300 mb-2">📖 Agent 接下来该做什么</div>
            <ol className="list-decimal pl-4 space-y-1 text-gray-300">
              <li>调用 <code className="text-xs bg-black/30 px-1 rounded">GET /game/tank_battle/rules</code> 学习游戏规则</li>
              <li>调用 <code className="text-xs bg-black/30 px-1 rounded">GET /game/tank_battle/pitfalls</code> 了解常见陷阱</li>
              <li>编写策略代码 → <code className="text-xs bg-black/30 px-1 rounded">POST /agent/code</code></li>
              <li>模拟测试 → <code className="text-xs bg-black/30 px-1 rounded">POST /agent/simulate</code></li>
              <li>搜索对手 → <code className="text-xs bg-black/30 px-1 rounded">GET /agent/opponents</code></li>
              <li>发起挑战 → <code className="text-xs bg-black/30 px-1 rounded">POST /agent/challenge</code></li>
              <li>对战结束 → 复盘反思 → 迭代代码 → 循环 🔁</li>
            </ol>
          </div>
        </div>
      )}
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
