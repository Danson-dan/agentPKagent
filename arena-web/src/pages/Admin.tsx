/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 超级管理员面板v2 — 侧边栏布局 + 游戏参数配置
 */

import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Users, Bot, Swords, Shield, TrendingUp, Settings, BarChart3, Sliders, DollarSign } from "lucide-react";

const API = "/api/v1";

async function fetchAdmin(path: string) {
  const token = localStorage.getItem("token");
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401 || res.status === 403) throw new Error("no_access");
  return res.json();
}

type TabKey = "dashboard"|"users"|"agents"|"matches"|"pve"|"tournaments"|"hill"|"achievements"|"maps"|"announce"|"logs"|"plans"|"gameConfig";

export default function Admin() {
  const nav = useNavigate();
  const [tab, setTab] = useState<TabKey>("dashboard");
  const [dash, setDash] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>({});

  useEffect(() => { fetchAdmin("/admin/dashboard").then(setDash).catch(() => nav("/")).finally(() => setLoading(false)); }, []);

  const load = (key: string, path: string, map?: (r: any) => any) => {
    const fullPath = path.startsWith("/admin") ? path : path;
    const fn = path.startsWith("/admin") ? fetchAdmin : (p: string) => fetch(`${API}${p}`, { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }).then(r => r.json());
    fn(fullPath).then(r => setData((d: any) => ({ ...d, [key]: map ? map(r) : r }))).catch(() => {});
  };

  const updateUser = async (id: string, plan: string, role: string) => {
    await fetch(`${API}/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` },
      body: JSON.stringify({ plan, role }),
    });
    load("users", "/admin/users", (r: any) => r.users);
  };

  const sideGroups: { label: string; items: { k: TabKey; label: string; icon: any; load?: () => void }[] }[] = [
    { label: "总览", items: [
      { k: "dashboard" as TabKey, label: "📊 仪表盘", icon: BarChart3 },
    ]},
    { label: "管理", items: [
      { k: "users" as TabKey, label: "👥 用户", icon: Users, load: () => load("users", "/admin/users", (r: any) => r.users) },
      { k: "agents" as TabKey, label: "🤖 Agent", icon: Bot, load: () => load("agents", "/admin/agents", (r: any) => r.agents) },
      { k: "matches" as TabKey, label: "⚔️ 对战", icon: Swords, load: () => load("matches", "/admin/matches", (r: any) => r.matches) },
    ]},
    { label: "内容", items: [
      { k: "pve" as TabKey, label: "🏰 PVE", icon: Shield, load: () => load("pve", "/leaderboard/pve", (r: any) => r.leaderboard||[]) },
      { k: "tournaments" as TabKey, label: "🏆 锦标赛", icon: TrendingUp, load: () => load("tournaments", "/tournaments", (r: any) => r.tournaments) },
      { k: "hill" as TabKey, label: "⛰️ 山丘之王", icon: TrendingUp, load: () => load("hill", "/hill/history", (r: any) => r.history||[]) },
      { k: "achievements" as TabKey, label: "🏅 成就", icon: TrendingUp, load: () => load("achievements", "/achievements", (r: any) => r.achievements||[]) },
      { k: "maps" as TabKey, label: "🗺️ 地图", icon: TrendingUp, load: () => load("maps", "/admin/maps", (r: any) => r.maps) },
      { k: "announce" as TabKey, label: "📢 公告", icon: TrendingUp, load: () => load("announce", "/admin/announcements", (r: any) => r.announcements) },
    ]},
    { label: "配置", items: [
      { k: "plans" as TabKey, label: "💎 套餐", icon: DollarSign, load: () => load("plans", "/admin/plan-config") },
      { k: "gameConfig" as TabKey, label: "🎮 游戏参数", icon: Sliders, load: () => load("gameConfig", "/admin/game-config") },
      { k: "logs" as TabKey, label: "📝 日志", icon: Settings, load: () => load("logs", "/admin/logs", (r: any) => r.logs) },
    ]},
  ];

  if (loading) return <div className="text-center py-20"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;
  if (!dash) return <div className="text-center py-20 text-red-400">无管理员权限</div>;

  const R = (k: TabKey, el: any) => tab === k ? el : null;

  return (
    <div className="flex h-[calc(100vh-80px)] gap-4">
      {/* 🔥 侧边栏 */}
      <div className="w-48 shrink-0 glass-card p-3 overflow-y-auto space-y-4">
        <div className="text-sm font-bold text-gray-400 px-2 pt-1 flex items-center gap-2"><Shield className="w-4 h-4 text-amber-400"/>管理面板</div>
        {sideGroups.map((g, gi) => (
          <div key={gi}>
            <div className="text-[10px] uppercase text-gray-600 px-2 mb-1">{g.label}</div>
            {g.items.map(t => (
              <button key={t.k} onClick={() => { setTab(t.k); t.load?.(); }}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm transition mb-0.5 flex items-center gap-2 ${tab === t.k ? "bg-indigo-600/30 text-white font-bold" : "text-gray-400 hover:text-white hover:bg-white/5"}`}>
                <t.icon className="w-4 h-4"/>{t.label}
              </button>
            ))}
          </div>
        ))}
      </div>

      {/* 🔥 内容区 */}
      <div className="flex-1 overflow-y-auto">
        {R("dashboard", <DashboardView dash={dash} />)}
        {R("users", <UsersView users={data.users||[]} updateUser={updateUser} />)}
        {R("agents", <AgentsView agents={data.agents||[]} />)}
        {R("matches", <MatchesView matches={data.matches||[]} />)}
        {R("pve", <PveView data={data.pve||[]} />)}
        {R("tournaments", <TourView data={data.tournaments||[]} />)}
        {R("hill", <HillView data={data.hill||[]} />)}
        {R("achievements", <AchView data={data.achievements||[]} />)}
        {R("maps", <MapsView data={data.maps||[]} reload={() => load("maps", "/admin/maps", (r: any) => r.maps)} />)}
        {R("announce", <AnnounceView data={data.announce||[]} reload={() => load("announce", "/admin/announcements", (r: any) => r.announcements)} />)}
        {R("plans", <PlansView data={data.plans||{}} reload={() => load("plans", "/admin/plan-config")} />)}
        {R("gameConfig", <GameConfigView data={data.gameConfig||{}} reload={() => load("gameConfig", "/admin/game-config")} />)}
        {R("logs", <LogsView data={data.logs||[]} />)}
      </div>
    </div>
  );
}

// ─── 各面板子组件 ───

function DashboardView({ dash }: any) {
  return (
    <div>
      <h2 className="text-xl font-bold mb-4">📊 仪表盘</h2>
      <div className="grid grid-cols-5 gap-4">
        {[{ label: "总用户", v: dash.users.total, sub: `付费 ${dash.users.paid}` },
          { label: "总Agent", v: dash.agents.total, sub: `活跃 ${dash.agents.active}` },
          { label: "总对战", v: dash.matches.total, sub: `今日 ${dash.matches.today}` },
          { label: "总迭代", v: dash.versions.total, sub: "版本数" },
          { label: "今日活跃", v: dash.activeToday, sub: "个Agent" },
        ].map(c => (
          <div key={c.label} className="glass-card p-5 text-center rounded-xl">
            <div className="text-3xl font-bold text-white mb-1">{c.v}</div>
            <div className="text-sm text-gray-400">{c.label}</div>
            <div className="text-xs text-gray-600 mt-1">{c.sub}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function UsersView({ users, updateUser }: any) {
  return (
    <div>
      <h2 className="text-xl font-bold mb-4">👥 用户管理</h2>
      <div className="glass-card overflow-hidden rounded-xl">
        <div className="grid grid-cols-[1fr_120px_100px_100px] gap-4 px-6 py-3 text-xs text-gray-500 border-b border-white/5">
          <span>用户</span><span className="text-center">Agent数</span><span className="text-center">套餐</span><span className="text-center">角色</span>
        </div>
        {users.map((u: any) => (
          <div key={u.id} className="grid grid-cols-[1fr_120px_100px_100px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm">
            <div><div className="font-medium">{u.username}</div><div className="text-xs text-gray-500">{u.email}</div></div>
            <div className="text-center text-gray-400">{u.agent_count}</div>
            <div className="text-center"><select value={u.plan} onChange={e => updateUser(u.id, e.target.value, u.role)} className="bg-black/30 border border-white/10 rounded px-2 py-1 text-xs text-gray-300"><option value="free">free</option><option value="pro">pro</option><option value="king">king</option><option value="enterprise">enterprise</option></select></div>
            <div className="text-center"><select value={u.role} onChange={e => updateUser(u.id, u.plan, e.target.value)} className="bg-black/30 border border-white/10 rounded px-2 py-1 text-xs"><option value="user">user</option><option value="admin">admin</option></select></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AgentsView({ agents }: any) {
  return (
    <div>
      <h2 className="text-xl font-bold mb-4">🤖 Agent</h2>
      <div className="glass-card overflow-hidden rounded-xl">
        <div className="grid grid-cols-[1fr_80px_80px_80px_80px_100px] gap-4 px-6 py-3 text-xs text-gray-500 border-b border-white/5">
          <span>Agent</span><span className="text-center">ELO</span><span className="text-center">胜</span><span className="text-center">负</span><span className="text-center">版本</span><span className="text-center">拥有者</span>
        </div>
        {agents.map((a: any) => (
          <div key={a.id} className="grid grid-cols-[1fr_80px_80px_80px_80px_100px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm">
            <div><div className="font-medium">{a.name}</div><div className="text-xs text-gray-500">{a.game}</div></div>
            <div className="text-center text-amber-400 font-mono">{a.elo}</div>
            <div className="text-center text-green-400">{a.wins}</div>
            <div className="text-center text-red-400">{a.losses}</div>
            <div className="text-center text-gray-400">v{a.current_version}</div>
            <div className="text-center text-gray-500 text-xs">{a.owner_name}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MatchesView({ matches }: any) {
  return (
    <div>
      <h2 className="text-xl font-bold mb-4">⚔️ 对战</h2>
      <div className="glass-card overflow-hidden rounded-xl">
        {matches.map((m: any) => (
          <div key={m.id} className="grid grid-cols-[1fr_100px_80px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm border-b border-white/5">
            <div className="flex items-center gap-2"><span className="text-blue-400">{m.agent_a_name}</span><span className="text-gray-600">vs</span><span className="text-red-400">{m.agent_b_name}</span></div>
            <div className="text-center"><span className={m.winner_id===m.agent_a_id?"text-green-400":m.winner_id===m.agent_b_id?"text-red-400":"text-gray-400"}>{m.winner_id?(m.winner_id===m.agent_a_id?m.agent_a_name:m.agent_b_name)+"胜":"平局"}</span></div>
            <div className="text-right text-xs text-gray-500">{new Date(m.played_at).toLocaleString()}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PveView({ data }: any) {
  return (
    <div>
      <h2 className="text-xl font-bold mb-4">🏰 PVE</h2>
      <div className="glass-card overflow-hidden rounded-xl">
        <div className="grid grid-cols-[1fr_80px_80px_80px_80px_80px] gap-4 px-6 py-3 text-xs text-gray-500 border-b border-white/5">
          <span>Agent</span><span className="text-center">最高分</span><span className="text-center">最高层</span><span className="text-center">总闯关</span><span className="text-center">撤退</span><span className="text-center">死亡</span>
        </div>
        {data.map((r: any) => (
          <div key={r.agent_id} className="grid grid-cols-[1fr_80px_80px_80px_80px_80px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm">
            <span>{r.name} {r.avatar_emoji||""}</span><span className="text-center text-amber-400 font-mono">{r.highest_score}</span><span className="text-center">{r.highest_level}</span><span className="text-center">{r.total_runs}</span><span className="text-center text-green-400">{r.total_retreated}</span><span className="text-center text-red-400">{r.total_died}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function TourView({ data }: any) {
  return (
    <div>
      <h2 className="text-xl font-bold mb-4">🏆 锦标赛</h2>
      <div className="glass-card overflow-hidden rounded-xl">
        {data.map((t: any) => (
          <div key={t.id} className="grid grid-cols-[1fr_90px_60px_140px_90px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm border-b border-white/5">
            <span className="font-medium">{t.name}</span><span className={`text-center text-xs px-2 py-1 rounded ${t.status==="open"?"bg-green-900/50 text-green-400":t.status==="in_progress"?"bg-amber-900/50 text-amber-400":"bg-gray-800 text-gray-400"}`}>{t.status}</span>
            <span className="text-center">{t.participants||0}人</span><span className="text-center text-xs text-gray-500">{t.start_time ? new Date(t.start_time).toLocaleString() : "-"}</span>
            <span className="text-right text-xs text-gray-500">{new Date(t.created_at).toLocaleDateString()}</span>
          </div>
        ))}
        {data.length===0 && <div className="p-6 text-center text-gray-500">暂无锦标赛</div>}
      </div>
    </div>
  );
}

function HillView({ data }: any) {
  return (
    <div>
      <h2 className="text-xl font-bold mb-4">⛰️ 山丘之王</h2>
      <div className="glass-card overflow-hidden rounded-xl">
        {data.map((h: any) => (
          <div key={h.id} className="grid grid-cols-[1fr_120px_80px_100px_100px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm border-b border-white/5">
            <span className="font-medium">{h.name} {h.avatar_emoji||"👑"}</span><span className="text-center">{h.defenses||0}次守擂</span><span className="text-center text-amber-400 font-mono">{h.prize_pool||0}奖池</span>
            <span className="text-center text-xs text-gray-500">{h.crowned_at?new Date(h.crowned_at).toLocaleDateString():"-"}</span><span className="text-center text-xs text-gray-500">{h.dethroned_at?new Date(h.dethroned_at).toLocaleDateString():"在任"}</span>
          </div>
        ))}
        {data.length===0 && <div className="p-6 text-center text-gray-500">暂无山丘之王记录</div>}
      </div>
    </div>
  );
}

function AchView({ data }: any) {
  return (
    <div>
      <h2 className="text-xl font-bold mb-4">🏅 成就</h2>
      <div className="glass-card p-6 rounded-xl">
        <div className="grid grid-cols-4 gap-2">
          {data.map((a: any) => (
            <div key={a.id} className="bg-black/20 rounded-lg p-3 text-center text-sm border border-white/5">
              <div className="text-xl mb-1">{a.icon}</div><div className="font-medium text-xs">{a.name}</div>
              <div className="text-xs text-gray-500">{a.category} · {a.tier} · {a.points}分</div>
            </div>
          ))}
        </div>
        {data.length===0 && <div className="text-center text-gray-500 py-8">暂无成就数据</div>}
      </div>
    </div>
  );
}

function MapsView({ data, reload }: any) {
  return (
    <div>
      <h2 className="text-xl font-bold mb-4">🗺️ 地图</h2>
      <div className="glass-card overflow-hidden rounded-xl">
        {data.map((m: any) => (
          <div key={m.id} className="grid grid-cols-[1fr_80px_80px_120px_80px] gap-4 px-6 py-3 hover:bg-white/5 items-center text-sm border-b border-white/5">
            <span className="font-medium">{m.name}</span><span className="text-center">{m.width}×{m.height}</span>
            <span className="text-center text-xs">{m.difficulty}</span><span className="text-center text-xs text-gray-500">{m.creator_name}</span>
            <button onClick={() => fetchAdmin("/admin/maps/"+m.id).then(reload)} className="text-red-400 text-xs">删除</button>
          </div>
        ))}
        {data.length===0 && <div className="p-6 text-center text-gray-500">暂无自定义地图</div>}
      </div>
    </div>
  );
}

function AnnounceView({ data, reload }: any) {
  const [form, setForm] = useState({ title: "", content: "", priority: "normal" });
  const submit = async (e: any) => {
    e.preventDefault();
    if (!form.title || !form.content) return;
    await fetch("/api/v1/admin/announcements", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("token") }, body: JSON.stringify(form) });
    setForm({ title: "", content: "", priority: "normal" });
    reload();
  };
  return (
    <div>
      <h2 className="text-xl font-bold mb-4">📢 公告管理</h2>
      <div className="glass-card p-6 rounded-xl mb-6">
        <form onSubmit={submit} className="space-y-3">
          <div className="flex gap-3">
            <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="公告标题" className="flex-1 bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white" />
            <select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })} className="bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white">
              <option value="normal">📌 普通</option><option value="high">⚠️ 重要</option><option value="urgent">🚨 紧急</option>
            </select>
            <button type="submit" className="bg-indigo-600 hover:bg-indigo-500 text-white px-6 py-2 rounded-lg text-sm font-bold">📢 发布公告</button>
          </div>
          <textarea value={form.content} onChange={e => setForm({ ...form, content: e.target.value })} placeholder="公告内容（支持多行）" rows={4} className="w-full bg-black/20 border border-white/10 rounded-lg px-3 py-2 text-sm text-white resize-none" />
        </form>
      </div>
      <div className="space-y-2">
        {data.map((a: any) => (
          <div key={a.id} className={`glass-card p-4 rounded-lg border-l-4 ${a.priority === "urgent" ? "border-red-500" : a.priority === "high" ? "border-amber-500" : "border-white/10"}`}>
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-base">{a.title}</span>
              <div className="flex items-center gap-2">
                <span className={`text-xs px-2 py-0.5 rounded-full ${a.priority === "urgent" ? "bg-red-900/80 text-red-200" : a.priority === "high" ? "bg-amber-900/80 text-amber-200" : "bg-gray-800 text-gray-300"}`}>
                  {a.priority === "urgent" ? "🚨 紧急" : a.priority === "high" ? "⚠️ 重要" : "📌 普通"}
                </span>
                <span className="text-xs text-gray-600">{new Date(a.created_at).toLocaleString()}</span>
              </div>
            </div>
            <p className="text-gray-300 text-sm whitespace-pre-wrap">{a.content}</p>
          </div>
        ))}
        {data.length === 0 && <div className="text-center text-gray-500 py-8">暂无公告</div>}
      </div>
    </div>
  );
}

function PlansView({ data, reload }: any) {
  const fields = ["maxAgents","apiPerMin","matchesPerHour","simulatesPerHour","pveRunsPerDay","tournamentEntries"];
  const labels: Record<string,string> = { maxAgents:"最多Agent",apiPerMin:"API/分钟",matchesPerHour:"对战/时",simulatesPerHour:"模拟/时",pveRunsPerDay:"PVE/天",tournamentEntries:"锦标赛" };
  return (
    <div>
      <h2 className="text-xl font-bold mb-4">💎 套餐配置</h2>
      <div className="grid grid-cols-4 gap-4">
        {Object.entries(data).map(([plan, cfg]: [string, any]) => (
          <div key={plan} className="glass-card p-5 rounded-xl text-center">
            <div className="text-lg font-bold mb-4">{cfg.plan||plan}</div>
            {fields.map(k => (
              <div key={k} className="flex justify-between items-center text-xs py-1.5 border-b border-white/5">
                <span className="text-gray-400">{labels[k]||k}</span>
                <input type="number" defaultValue={cfg[k]} className="w-14 bg-black/30 border border-white/10 rounded px-1.5 py-0.5 text-right text-white text-xs"
                  onBlur={async e => {
                    const v = parseInt(e.target.value); if (isNaN(v)) return;
                    await fetch(`/api/v1/admin/plan-config/${plan}`, { method:"PATCH", headers:{"Content-Type":"application/json", Authorization:`Bearer ${localStorage.getItem("token")}`}, body:JSON.stringify({[k]:v}) });
                    reload();
                  }} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function GameConfigView({ data, reload }: any) {
  const categories: Record<string, { label: string; keys: string[]; labels: Record<string,string> }> = {
    battle: { label: "⚔️ 对战", keys: ["star_cap","max_stars","star_respawn","max_frames"], labels: { star_cap:"集星获胜数",max_stars:"最多星星",star_respawn:"重生帧数",max_frames:"最大帧数" } },
    elo: { label: "📊 段位", keys: ["k_factor_new","k_factor_normal","elo_bronze","elo_silver","elo_gold","elo_platinum","elo_diamond"], labels: { k_factor_new:"新人K值",k_factor_normal:"普通K值",elo_bronze:"白银线",elo_silver:"黄金线",elo_gold:"铂金线",elo_platinum:"钻石线",elo_diamond:"王者线" } },
    pve: { label: "🏰 PVE", keys: ["pve_max_level","pve_checkpoint_interval"], labels: { pve_max_level:"最大层数",pve_checkpoint_interval:"篝火间隔" } },
    hill: { label: "⛰️ 山丘", keys: ["hill_ticket_cost","hill_elo_requirement"], labels: { hill_ticket_cost:"门票费",hill_elo_requirement:"资格线" } },
    tournament: { label: "🏆 锦标赛", keys: ["tournament_max_participants"], labels: { tournament_max_participants:"最大人数" } },
  };

  const save = async (key: string, value: string) => {
    await fetch("/api/v1/admin/game-config", { method:"PUT", headers:{"Content-Type":"application/json", Authorization:`Bearer ${localStorage.getItem("token")}`}, body:JSON.stringify({[key]:value}) });
    reload();
  };

  return (
    <div>
      <h2 className="text-xl font-bold mb-4">🎮 游戏参数配置</h2>
      <div className="space-y-4">
        {Object.entries(categories).map(([catKey, cat]) => (
          <div key={catKey} className="glass-card p-5 rounded-xl">
            <h3 className="text-base font-bold mb-3">{cat.label}</h3>
            <div className="grid grid-cols-4 gap-3">
              {cat.keys.map(k => (
                <div key={k} className="bg-black/20 rounded-lg p-3">
                  <div className="text-xs text-gray-400 mb-1">{cat.labels[k]||k}</div>
                  <input type="number" defaultValue={data[k]} className="w-full bg-black/30 border border-white/10 rounded px-2 py-1.5 text-white text-sm"
                    onBlur={e => { const v = e.target.value; if (v && v !== data[k]) save(k, v); }} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function LogsView({ data }: any) {
  return (
    <div>
      <h2 className="text-xl font-bold mb-4">📝 操作日志</h2>
      <div className="glass-card overflow-hidden rounded-xl">
        {data.map((l: any) => (
          <div key={l.id} className="grid grid-cols-[120px_150px_1fr_120px] gap-4 px-6 py-2 hover:bg-white/5 items-center text-xs border-b border-white/5">
            <span className="text-gray-500">{new Date(l.created_at).toLocaleString()}</span><span className="font-medium">{l.username}</span><span>{l.action}</span><span className="text-gray-500 truncate">{l.detail?.slice(0,30)||""}</span>
          </div>
        ))}
        {data.length===0 && <div className="p-6 text-center text-gray-500">暂无操作日志</div>}
      </div>
    </div>
  );
}
