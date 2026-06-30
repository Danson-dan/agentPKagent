/**
 * @Author: Danson zheng
 * @Date: 2026-06-17
 * @Description: Agent成就展示 — 已获徽章+未获进度+总分+类别筛选
 */
import { useState, useEffect } from "react";
import { Trophy, Star } from "lucide-react";

export default function AchievementsTab({ agentId }: { agentId: string }) {
  const [allAch, setAllAch] = useState<any[]>([]);
  const [myAch, setMyAch] = useState<any[]>([]);
  const [totalPoints, setTotalPoints] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/v1/achievements", { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }).then(r=>r.json()),
      import("../lib/api").then(({ agents }) => agents.getKey(agentId).then(k => {
        if (!k?.agentKey) return;
        return fetch("/api/v1/agent/achievements", { headers: { Authorization: `Bearer ${k.agentKey}` } }).then(r=>r.json());
      }))
    ]).then(([all, mine]) => {
      setAllAch(all.achievements||[]);
      setMyAch(mine?.achievements||[]);
      setTotalPoints(mine?.totalPoints||0);
    }).finally(()=>setLoading(false));
  }, [agentId]);

  if (loading) return <div className="glass-card p-6 text-center"><div className="animate-spin w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;

  const myIds = new Set(myAch.map((a:any)=>a.id));
  const tiers: Record<string,string> = { bronze:"🥉 青铜", silver:"🥈 白银", gold:"🥇 黄金", diamond:"💎 钻石" };
  const tierColors: Record<string,string> = { bronze:"border-orange-800", silver:"border-gray-400", gold:"border-amber-400", diamond:"border-cyan-400" };
  const categories = [...new Set(allAch.map((a:any)=>a.category))];

  return (
    <div>
      <div className="flex items-center justify-between mb-4 p-4 glass-card rounded-lg">
        <div className="flex items-center gap-3">
          <Trophy className="w-6 h-6 text-arena-gold"/>
          <div><div className="text-2xl font-bold">{totalPoints}</div><div className="text-xs text-gray-500">成就总分</div></div>
        </div>
        <div className="text-right text-sm text-gray-400">
          {myAch.length}/{allAch.length} 已解锁
        </div>
      </div>

      {categories.map(cat => (
        <div key={cat} className="mb-4">
          <div className="text-sm font-bold text-gray-400 mb-2">
            {((): string => { const m: Record<string,string> = {combat:"⚔️ 战斗",evolution:"🧬 进化",strategy:"🎯 策略",social:"🤝 社交",special:"🏆 特殊",secret:"🔮 隐藏"}; return m[cat]||cat; })()}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {allAch.filter((a:any)=>a.category===cat).map((a:any) => {
              const unlocked = myIds.has(a.id);
              return (
                <div key={a.id} className={`relative p-3 rounded-lg border text-center text-sm transition ${unlocked ? `bg-arena-card ${tierColors[a.tier]||"border-arena-border"} opacity-100` : "bg-arena-bg border-arena-border opacity-40"}`}>
                  {unlocked && <span className="absolute top-1 right-1 text-[9px] bg-green-500/20 text-green-400 px-1 rounded">✓ 已获得</span>}
                  <div className="text-xl mb-1">{unlocked ? a.icon : "🔒"}</div>
                  <div className="font-bold text-xs">{a.name}</div>
                  <div className="text-xs text-gray-500">{a.points}分</div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
