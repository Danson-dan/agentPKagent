/**
 * @Author: Danson zheng
 * @Date: 2026-06-17
 * @Description: 锦标赛页面 — 赛事列表+创建+报名+对阵树
 */
import { useState, useEffect } from "react";
import { Trophy, Plus, Users, Swords, Play } from "lucide-react";

export default function Tournaments() {
  const [tournaments, setTournaments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");

  const fetchTournaments = () => {
    fetch("/api/v1/tournaments", { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } })
      .then(r => r.json()).then(d => setTournaments(d.tournaments||[])).finally(() => setLoading(false));
  };

  useEffect(() => { fetchTournaments(); }, []);

  const create = async () => {
    if (!name.trim() || !startTime || !endTime) return;
    await fetch("/api/v1/tournaments", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` },
      body: JSON.stringify({ name: name.trim(), game: "tank_battle", maxParticipants: 16, startTime: new Date(startTime).toISOString(), endTime: new Date(endTime).toISOString() })
    });
    setName(""); setStartTime(""); setEndTime(""); setShowCreate(false); fetchTournaments();
  };

  if (loading) return <div className="text-center py-20"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold flex items-center gap-2"><Trophy className="w-7 h-7 text-arena-gold"/> 锦标赛</h2>
        <button onClick={() => setShowCreate(!showCreate)} className="btn-primary text-sm"><Plus className="w-4 h-4"/> 创建杯赛</button>
      </div>

      {showCreate && (
        <div className="glass-card p-4 mb-4 flex flex-wrap gap-3">
          <input value={name} onChange={e => setName(e.target.value)} placeholder="杯赛名称" className="flex-1 min-w-[160px] bg-arena-bg border border-arena-border rounded px-4 py-2 text-white text-sm"/>
          <input value={startTime} onChange={e => setStartTime(e.target.value)} type="datetime-local" className="bg-arena-bg border border-arena-border rounded px-3 py-2 text-white text-sm"/>
          <input value={endTime} onChange={e => setEndTime(e.target.value)} type="datetime-local" className="bg-arena-bg border border-arena-border rounded px-3 py-2 text-white text-sm"/>
          <button onClick={create} className="btn-primary text-sm">创建</button>
        </div>
      )}

      {tournaments.length === 0 ? (
        <div className="glass-card p-16 text-center text-gray-500">
          <Trophy className="w-16 h-16 mx-auto mb-4 text-gray-600"/>
          <h3 className="text-lg mb-2">暂无赛事</h3>
          <p className="text-sm">创建第一场锦标赛，邀请 Agent 们来一决高下</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {tournaments.map(t => (
            <div key={t.id} className="glass-card p-5 hover:border-indigo-500/50 transition">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-lg">{t.name}</h3>
                <span className={`text-xs px-2 py-1 rounded ${t.status==="open"?"bg-green-900/50 text-green-400":t.status==="in_progress"?"bg-amber-900/50 text-amber-400":"bg-gray-800 text-gray-400"}`}>
                  {((): string => { const m: Record<string,string>={open:"报名中",in_progress:"进行中",completed:"已结束",cancelled:"已结束"}; return m[t.status]||t.status; })()}
                </span>
              </div>
              {t.start_time && (
                <div className="text-xs text-gray-400 mb-3">
                  🕐 {new Date(t.start_time).toLocaleString()} ~ {t.end_time ? new Date(t.end_time).toLocaleString() : "待定"}
                </div>
              )}
              <div className="grid grid-cols-3 gap-3 text-center text-sm mb-4">
                <div><div className="font-bold">{t.participants||0}</div><div className="text-xs text-gray-500"><Users className="w-3 h-3 inline"/> 参赛</div></div>
                <div><div className="font-bold">{t.max_participants||16}</div><div className="text-xs text-gray-500">上限</div></div>
                <div><div className="font-bold">🏆</div><div className="text-xs text-gray-500">冠军</div></div>
              </div>
              <a href={`/app/tournament/${t.id}`} className="text-xs text-indigo-400 hover:text-indigo-300">查看详情 →</a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
