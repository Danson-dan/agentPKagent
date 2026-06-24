/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: 超级管理员面板：平台总览、用户管理、Agent管理、对战监控
 */

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Users, Bot, Swords, GitBranch, TrendingUp, Shield, Settings, Castle, Trophy, Star, Dumbbell } from "lucide-react";

const API = "/api/v1";

async function fetchAdmin(path: string) {
  const token = localStorage.getItem("token");
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401 || res.status === 403) throw new Error("no_access");
  return res.json();
}

export default function Admin() {
  const nav = useNavigate();
  const [tab, setTab] = useState<"dashboard"|"users"|"agents"|"matches"|"pve"|"tournaments"|"hill"|"achievements"|"maps"|"announce"|"logs"|"plans">("dashboard");
  const [dash, setDash] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [agents, setAgents] = useState<any[]>([]);
  const [matches, setMatches] = useState<any[]>([]);
  const [pveData, setPveData] = useState<any>(null);
  const [tourData, setTourData] = useState<any[]>([]);
  const [hillData, setHillData] = useState<any>(null);
  const [achData, setAchData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAdmin("/admin/dashboard").then(setDash).catch(() => nav("/")).finally(() => setLoading(false));
  }, []);

  const loadUsers = () => fetchAdmin("/admin/users").then(r => setUsers(r.users)).catch(() => {});
  const loadAgents = () => fetchAdmin("/admin/agents").then(r => setAgents(r.agents)).catch(() => {});
  const loadMatches = () => fetchAdmin("/admin/matches").then(r => setMatches(r.matches)).catch(() => {});
  const loadPve = () => fetch("/api/v1/leaderboard/pve").then(r=>r.json()).then(r=>setPveData(r.leaderboard||[])).catch(()=>{});
  const loadTour = () => fetchAdmin("/tournaments").then(r => setTourData(r.tournaments||[])).catch(() => {});
  const loadHill = () => fetch("/api/v1/hill/history").then(r => r.json()).then(r => setHillData(r.history||[])).catch(() => {});
  const loadAch = () => fetch("/api/v1/achievements").then(r => r.json()).then(r => setAchData(r.achievements||[])).catch(() => {});
  const [maps, setMaps] = useState<any[]>([]);
  const [announceData, setAnnData] = useState<any[]>([]);
  const [logsData, setLogsData] = useState<any[]>([]);
  const [planData, setPlanData] = useState<Record<string,any>>({});
  const loadMaps = () => fetchAdmin("/admin/maps").then(r => setMaps(r.maps||[])).catch(() => {});
  const loadAnnounce = () => fetchAdmin("/admin/announcements").then(r => setAnnData(r.announcements||[])).catch(() => {});
  const loadLogs = () => fetchAdmin("/admin/logs").then(r => setLogsData(r.logs||[])).catch(() => {});
  const loadPlans = () => fetchAdmin("/admin/plan-config").then(r => setPlanData(r || {})).catch(() => {});

  const updateUser = async (id: string, plan: string, role: string) => {
    await fetch(`${API}/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` },
      body: JSON.stringify({ plan, role }),
    });
    loadUsers();
  };

  if (loading) return <div className="text-center py-20"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;
  if (!dash) return <div className="text-center py-20 text-red-400">无管理员权限</div>;

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex items-center gap-4 mb-6">
        <Shield className="w-8 h-8 text-amber-400" />
        <h2 className="text-2xl font-bold">超级管理员</h2>
      </div>

      {/* 标签切换 */}
      <div className="flex gap-2 mb-6">
        {[
          { k: "dashboard", label: "📊 总览", icon: TrendingUp },
          { k: "users", label: "👥 用户", icon: Users, load: loadUsers },
          { k: "agents", label: "🤖 Agent", icon: Bot, load: loadAgents },
          { k: "matches", label: "⚔️ 对战", icon: Swords, load: loadMatches },
          { k: "pve", label: "🏰 PVE", icon: Castle, load: loadPve },
          { k: "tournaments", label: "🏆 锦标赛", icon: Trophy, load: loadTour },
          { k: "hill", label: "⛰️ 山丘", icon: Dumbbell, load: loadHill },
          { k: "achievements", label: "🏅 成就", icon: Star, load: loadAch },
          { k: "maps", label: "🗺️ 地图", icon: GitBranch, load: loadMaps },
          { k: "announce", label: "📢 公告", icon: Settings, load: loadAnnounce },
          { k: "logs", label: "📝 日志", icon: Settings, load: loadLogs },
          { k: "plans", label: "💎 套餐", icon: Dumbbell, load: loadPlans },
        ].map(t => (
          <button key={t.k} onClick={() => { setTab(t.k as any); t.load?.(); }}
            className={`px-4 py-2 rounded-lg text-sm transition flex items-center gap-1.5 ${tab === t.k ? "bg-indigo-600 text-white" : "glass-card text-gray-400 hover:text-white"}`}>
            <t.icon className="w-4 h-4" />{t.label}
          </button>
        ))}
      </div>

      {/* 总览 */}
      {tab === "dashboard" && (
        <div className="grid grid-cols-5 gap-4">
          {[
            { label: "总用户", value: dash.users.total, sub: `付费 ${dash.users.paid}` },
            { label: "总 Agent", value: dash.agents.total, sub: `活跃 ${dash.agents.active}` },
            { label: "总对战", value: dash.matches.total, sub: `今日 ${dash.matches.today}` },
            { label: "总迭代", value: dash.versions.total, sub: "版本数" },
            { label: "今日活跃", value: dash.activeToday, sub: "个 Agent 对战" },
          ].map(c => (
            <div key={c.label} className="glass-card p-5 text-center">
              <div className="text-3xl font-bold text-white mb-1">{c.value}</div>
              <div className="text-sm text-gray-400">{c.label}</div>
              <div className="text-xs text-gray-600 mt-1">{c.sub}</div>
            </div>
          ))}
        </div>
      )}

      {/* 用户管理 */}
      {tab === "users" && (
        <div className="glass-card overflow-hidden">
          <div className="grid grid-cols-[1fr_120px_100px_100px] gap-4 px-6 py-3 text-xs text-gray-500 border-b border-arena-border">
            <span>用户</span><span className="text-center">Agent数</span><span className="text-center">套餐</span><span className="text-center">角色</span>
          </div>
          {users.map(u => (
            <div key={u.id} className="grid grid-cols-[1fr_120px_100px_100px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm">
              <div>
                <div className="font-medium">{u.username}</div>
                <div className="text-xs text-gray-500">{u.email}</div>
              </div>
              <div className="text-center text-gray-400">{u.agent_count}</div>
              <div className="text-center">
                <select value={u.plan} onChange={e => updateUser(u.id, e.target.value, u.role)}
                  className="bg-arena-bg border border-arena-border rounded px-2 py-1 text-xs text-gray-300">
                  <option value="free">free</option><option value="pro">pro</option><option value="king">king</option><option value="enterprise">enterprise</option>
                </select>
              </div>
              <div className="text-center">
                <select value={u.role} onChange={e => updateUser(u.id, u.plan, e.target.value)}
                  className="bg-arena-bg border border-arena-border rounded px-2 py-1 text-xs">
                  <option value="user">user</option><option value="admin">admin</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Agent 管理 */}
      {tab === "agents" && (
        <div className="glass-card overflow-hidden">
          <div className="grid grid-cols-[1fr_80px_80px_80px_80px_100px] gap-4 px-6 py-3 text-xs text-gray-500 border-b border-arena-border">
            <span>Agent</span><span className="text-center">ELO</span><span className="text-center">胜</span><span className="text-center">负</span><span className="text-center">版本</span><span className="text-center">拥有者</span>
          </div>
          {agents.map(a => (
            <div key={a.id} className="grid grid-cols-[1fr_80px_80px_80px_80px_100px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm">
              <div><div className="font-medium">{a.name}</div><div className="text-xs text-gray-500">{a.game}</div></div>
              <div className="text-center text-arena-elo font-mono">{a.elo}</div>
              <div className="text-center text-green-400">{a.wins}</div>
              <div className="text-center text-red-400">{a.losses}</div>
              <div className="text-center text-gray-400">v{a.current_version}</div>
              <div className="text-center text-gray-500 text-xs">{a.owner_name}</div>
            </div>
          ))}
        </div>
      )}

      {/* 对战监控 */}
      {tab === "matches" && (
        <div className="glass-card overflow-hidden">
          {matches.map(m => (
            <div key={m.id} className="grid grid-cols-[1fr_100px_80px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm border-b border-arena-border/30">
              <div className="flex items-center gap-2">
                <span className="text-blue-400">{m.agent_a_name}</span>
                <span className="text-gray-600">vs</span>
                <span className="text-red-400">{m.agent_b_name}</span>
              </div>
              <div className="text-center">
                <span className={m.winner_id === m.agent_a_id ? "text-green-400" : m.winner_id === m.agent_b_id ? "text-red-400" : "text-gray-400"}>
                  {m.winner_id ? (m.winner_id === m.agent_a_id ? m.agent_a_name : m.agent_b_name) + " 胜" : "平局"}
                </span>
              </div>
              <div className="text-right text-xs text-gray-500">{new Date(m.played_at).toLocaleString()}</div>
            </div>
          ))}
        </div>
      )}
{/* PVE */}{tab === "pve" && pveData && (
        <div className="glass-card overflow-hidden">
          <div className="grid grid-cols-[1fr_80px_80px_80px_80px_80px] gap-4 px-6 py-3 text-xs text-gray-500 border-b border-arena-border">
            <span>Agent</span><span className="text-center">最高分</span><span className="text-center">最高层</span><span className="text-center">总闯关</span><span className="text-center">撤退</span><span className="text-center">死亡</span>
          </div>
          {pveData.map((r:any) => (
            <div key={r.agent_id} className="grid grid-cols-[1fr_80px_80px_80px_80px_80px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm">
              <span>{r.name} {r.avatar_emoji||""}</span>
              <span className="text-center text-arena-gold font-mono">{r.highest_score}</span>
              <span className="text-center">{r.highest_level}</span>
              <span className="text-center">{r.total_runs}</span>
              <span className="text-center text-green-400">{r.total_retreated}</span>
              <span className="text-center text-red-400">{r.total_died}</span>
            </div>
          ))}
        </div>
      )}

      {/* 锦标赛 */}{tab === "tournaments" && (
        <div className="glass-card overflow-hidden">
          {tourData.map((t:any) => (
            <div key={t.id} className="grid grid-cols-[1fr_100px_80px_100px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm border-b border-arena-border/30">
              <span className="font-medium">{t.name}</span>
              <span className={`text-center text-xs px-2 py-1 rounded ${t.status==="open"?"bg-green-900/50 text-green-400":"bg-gray-800 text-gray-400"}`}>{t.status}</span>
              <span className="text-center">{t.participants||0}人</span>
              <span className="text-right text-xs text-gray-500">{new Date(t.created_at).toLocaleDateString()}</span>
            </div>
          ))}
          {tourData.length===0 && <div className="p-6 text-center text-gray-500">暂无锦标赛</div>}
        </div>
      )}

      {/* 山丘之王 */}{tab === "hill" && hillData && (
        <div className="glass-card overflow-hidden">
          {hillData.map((h:any) => (
            <div key={h.id} className="grid grid-cols-[1fr_120px_80px_100px_100px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm border-b border-arena-border/30">
              <span className="font-medium">{h.name} {h.avatar_emoji||"👑"}</span>
              <span className="text-center">{h.defenses||0}次守擂</span>
              <span className="text-center text-arena-gold font-mono">{h.prize_pool||0}奖池</span>
              <span className="text-center text-xs text-gray-500">{h.crowned_at ? new Date(h.crowned_at).toLocaleDateString() : "-"}</span>
              <span className="text-center text-xs text-gray-500">{h.dethroned_at ? new Date(h.dethroned_at).toLocaleDateString():"在任"}</span>
            </div>
          ))}
          {hillData.length===0 && <div className="p-6 text-center text-gray-500">暂无山丘之王记录</div>}
        </div>
      )}

      {/* 成就 */}{tab === "achievements" && (
        <div className="glass-card p-6">
          <div className="grid grid-cols-4 gap-2">
            {achData.map((a:any) => (
              <div key={a.id} className="bg-arena-bg rounded-lg p-3 text-center text-sm border border-arena-border">
                <div className="text-xl mb-1">{a.icon}</div>
                <div className="font-medium text-xs">{a.name}</div>
                <div className="text-xs text-gray-500">{a.category} · {a.tier} · {a.points}分</div>
              </div>
            ))}
          </div>
          {achData.length===0 && <div className="text-center text-gray-500 py-8">暂无成就数据</div>}
        </div>
      )}

      {/* 地图管理 */}{tab === "maps" && (
        <div className="glass-card overflow-hidden">
          {maps.map((m:any) => (
            <div key={m.id} className="grid grid-cols-[1fr_80px_80px_120px_80px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm border-b border-arena-border/30">
              <span className="font-medium">{m.name}</span>
              <span className="text-center">{m.width}×{m.height}</span>
              <span className="text-center text-xs">{m.difficulty}</span>
              <span className="text-center text-xs text-gray-500">{m.creator_name}</span>
              <button onClick={() => fetchAdmin("/admin/maps/"+m.id).then(()=>loadMaps())} className="text-red-400 text-xs">删除</button>
            </div>
          ))}
          {maps.length===0 && <div className="p-6 text-center text-gray-500">暂无自定义地图</div>}
        </div>
      )}

      {/* 公告 */}{tab === "announce" && (
        <div className="glass-card p-6">
          <form onSubmit={async e=>{e.preventDefault();const t=(e.target as any).title.value;const c=(e.target as any).content.value;if(!t||!c)return;await fetch('/api/v1/admin/announcements',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+localStorage.getItem('token')},body:JSON.stringify({title:t,content:c})});loadAnnounce()}} className="flex gap-3 mb-4">
            <input name="title" placeholder="公告标题" className="flex-1 bg-arena-bg border border-arena-border rounded px-3 py-2 text-sm text-white"/>
            <input name="content" placeholder="公告内容" className="flex-1 bg-arena-bg border border-arena-border rounded px-3 py-2 text-sm text-white"/>
            <button type="submit" className="btn-primary text-sm">发布</button>
          </form>
          {announceData.map((a:any) => (
            <div key={a.id} className="bg-arena-bg rounded-lg p-3 mb-2 text-sm">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold">{a.title}</span>
                <span className={`text-xs px-2 py-0.5 rounded ${a.priority==="high"?"bg-red-900/50 text-red-400":"bg-gray-800 text-gray-400"}`}>{a.priority}</span>
              </div>
              <p className="text-gray-400 text-xs">{a.content}</p>
            </div>
          ))}
        </div>
      )}

      {/* 操作日志 */}{tab === "logs" && (
        <div className="glass-card overflow-hidden">
          {logsData.map((l:any) => (
            <div key={l.id} className="grid grid-cols-[120px_150px_1fr_120px] gap-4 px-6 py-2 hover:bg-white/5 items-center text-xs border-b border-arena-border/30">
              <span className="text-gray-500">{new Date(l.created_at).toLocaleString()}</span>
              <span className="font-medium">{l.username}</span>
              <span>{l.action}</span>
              <span className="text-gray-500 truncate">{l.detail?.slice(0,30)||""}</span>
            </div>
          ))}
          {logsData.length===0 && <div className="p-6 text-center text-gray-500">暂无操作日志</div>}
        </div>
      )}

      {/* 套餐配置 */}{tab === "plans" && (
        <div className="glass-card p-6">
          <div className="grid grid-cols-5 gap-4 text-sm">
            {Object.entries(planData).map(([plan, cfg]: [string, any]) => (
              <div key={plan} className="bg-arena-bg rounded-xl p-4 text-center">
                <div className="text-lg font-bold mb-3">{cfg.name || plan}</div>
                {["maxAgents","apiPerMin","matchesPerHour","simulatesPerHour","pveRunsPerDay","tournamentEntries"].map(k => (
                  <div key={k} className="flex justify-between text-xs py-1 border-b border-white/5">
                    <span className="text-gray-500">{k.replace(/([A-Z])/g,' $1').trim()}</span>
                    <input type="number" defaultValue={cfg[k]} className="w-16 bg-black/30 border border-white/10 rounded px-1.5 py-0.5 text-right text-white text-xs"
                      onBlur={async e => {
                        const v = parseInt(e.target.value);
                        if (isNaN(v)) return;
                        await fetch(`/api/v1/admin/plan-config/${plan}`, { method:"PATCH", headers:{"Content-Type":"application/json", Authorization:`Bearer ${localStorage.getItem("token")}`}, body:JSON.stringify({[k.replace(/([A-Z])/g,'_$1').toLowerCase()]:v}) });
                        loadPlans();
                      }} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
