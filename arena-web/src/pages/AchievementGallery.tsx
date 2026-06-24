/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 成就馆 — 展示全部30+成就徽章及解锁统计
 */
import { useState, useEffect } from "react";
import { achievements } from "../lib/api";
import { Star } from "lucide-react";

const TIER_COLORS: Record<string, string> = { bronze: "bg-amber-700", silver: "bg-gray-400", gold: "bg-yellow-500", diamond: "bg-cyan-400" };
const CAT_NAMES: Record<string, string> = { combat: "⚔️ 战斗", evolution: "🧬 进化", strategy: "🎯 策略", social: "🤝 社交", special: "🏆 特殊", secret: "🔮 隐藏", ultimate: "🌟 全能" };

export default function AchievementGallery() {
  const [all, setAll] = useState<any[]>([]);
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [totalPoints, setTotalPoints] = useState(0);

  useEffect(() => {
    achievements.all().then((r: any) => setAll(r.achievements || [])).catch(() => {});
    achievements.mine().then((r: any) => {
      setMine(new Set((r.achievements || []).map((a: any) => a.id)));
      setTotalPoints(r.totalPoints || 0);
    }).catch(() => {});
  }, []);

  const categories = [...new Set(all.map(a => a.category))];

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Star className="w-7 h-7 text-yellow-400" />
        <h2 className="text-2xl font-bold">🏅 成就徽章馆</h2>
        <span className="text-sm text-gray-400 ml-2">已获 {mine.size}/{all.length} · {totalPoints}分</span>
      </div>

      {categories.map(cat => (
        <div key={cat} className="mb-6">
          <h3 className="text-lg font-bold mb-3">{CAT_NAMES[cat] || cat}</h3>
          <div className="grid grid-cols-5 gap-3">
            {all.filter(a => a.category === cat).map(a => {
              const unlocked = mine.has(a.id);
              return (
                <div key={a.id} className={`glass-card p-3 text-center transition ${unlocked ? "border-amber-500" : "opacity-50"}`}>
                  <div className="text-2xl mb-1">{a.icon}</div>
                  <div className={`text-xs font-bold ${unlocked ? "text-white" : "text-gray-500"}`}>{a.name}</div>
                  <div className="text-xs text-gray-500 mt-1">{a.description}</div>
                  <div className="flex justify-center gap-1 mt-1">
                    <span className={`text-xs px-1.5 py-0.5 rounded-full text-white ${TIER_COLORS[a.tier] || "bg-gray-600"}`}>{a.tier}</span>
                    <span className="text-xs text-gray-500">{a.points}分</span>
                  </div>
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
