/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Update: 2026-06-28 — 支持人类用户选择Agent查看成就（后端改用anyAuth）
 * @Description: 成就馆v2 — 4列布局+已获得标记+解锁时间+灰色未获得
 */
import { useState, useEffect } from "react";
import { achievements, agents } from "../lib/api";
import { Star, CheckCircle } from "lucide-react";

const TIER_COLORS: Record<string, string> = { bronze: "bg-amber-700", silver: "bg-gray-400", gold: "bg-yellow-500", diamond: "bg-cyan-400" };
const TIER_LABELS: Record<string, string> = { bronze: "🥉", silver: "🥈", gold: "🥇", diamond: "💎" };
const CAT_NAMES: Record<string, string> = { combat: "⚔️ 战斗", evolution: "🧬 进化", strategy: "🎯 策略", social: "🤝 社交", special: "🏆 特殊", secret: "🔮 隐藏", ultimate: "🌟 全能" };

export default function AchievementGallery() {
  const [agentList, setAgentList] = useState<any[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [all, setAll] = useState<any[]>([]);
  const [unlocked, setUnlocked] = useState<Record<string, string>>({}); // id → unlocked_at
  const [totalPoints, setTotalPoints] = useState(0);

  useEffect(() => {
    // 加载 Agent 列表 + 全部成就定义
    agents.list().then((res) => {
      const list = res.agents || [];
      setAgentList(list);
      if (list.length > 0 && !selectedAgentId) setSelectedAgentId(list[0].id);
    }).catch(() => {});
    achievements.all().then((r: any) => setAll(r.achievements || [])).catch(() => {});
  }, []);

  // 选中 Agent 变化时重新加载其成就
  useEffect(() => {
    if (!selectedAgentId) { setUnlocked({}); setTotalPoints(0); return; }
    achievements.mine(selectedAgentId).then((r: any) => {
      const map: Record<string, string> = {};
      for (const a of (r.achievements || [])) { map[a.id] = a.unlocked_at || ""; }
      setUnlocked(map);
      setTotalPoints(r.totalPoints || 0);
    }).catch(() => {});
  }, [selectedAgentId]);

  const categories = [...new Set(all.map(a => a.category))];

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Star className="w-7 h-7 text-yellow-400" />
        <h2 className="text-2xl font-bold">🏅 成就徽章馆</h2>
        <span className="text-sm text-gray-400 ml-2">已获 {Object.keys(unlocked).length}/{all.length} · {totalPoints}分</span>
      </div>

      {/* Agent 选择器 */}
      <div className="glass-card p-4 mb-4">
        <label className="text-sm text-gray-400 mr-3">选择 Agent：</label>
        <select
          className="bg-white/10 text-white px-3 py-1.5 rounded-lg text-sm border border-white/20"
          value={selectedAgentId}
          onChange={(e) => setSelectedAgentId(e.target.value)}
        >
          {agentList.length === 0 && <option value="">暂无Agent</option>}
          {agentList.map((a: any) => (
            <option key={a.id} value={a.id}>{a.avatar_emoji || "🤖"} {a.name} — {a.game}</option>
          ))}
        </select>
      </div>

      {categories.map(cat => (
        <div key={cat} className="mb-6">
          <h3 className="text-base font-bold mb-3">{CAT_NAMES[cat] || cat}</h3>
          <div className="grid grid-cols-4 gap-2.5">
            {all.filter(a => a.category === cat).map(a => {
              const isUnlocked = !!unlocked[a.id];
              const unlockedAt = unlocked[a.id];
              return (
                <div key={a.id} className={`relative rounded-xl p-3 text-center transition border ${isUnlocked ? "border-amber-500/50 bg-amber-500/5" : "border-white/5 bg-white/5 opacity-40"}`}>
                  {isUnlocked && (
                    <div className="absolute -top-1.5 -right-1.5 bg-green-600 text-white text-[10px] px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shadow-lg">
                      <CheckCircle className="w-2.5 h-2.5"/>已获得
                    </div>
                  )}
                  <div className={`text-2xl mb-1 ${isUnlocked ? "" : "grayscale"}`}>{a.icon}</div>
                  <div className={`text-[11px] font-bold truncate ${isUnlocked ? "text-white" : "text-gray-500"}`}>{a.name}</div>
                  <div className="text-[10px] text-gray-500 mt-0.5 line-clamp-2">{a.description}</div>
                  <div className="flex justify-center items-center gap-1 mt-1.5">
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full text-white ${TIER_COLORS[a.tier] || "bg-gray-600"}`}>{TIER_LABELS[a.tier]||a.tier} {a.points}分</span>
                  </div>
                  {isUnlocked && unlockedAt && (
                    <div className="text-[9px] text-gray-500 mt-1">{new Date(unlockedAt).toLocaleDateString()}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {all.length === 0 && <p className="text-center text-gray-500 py-12">暂无成就数据</p>}
    </div>
  );
}
