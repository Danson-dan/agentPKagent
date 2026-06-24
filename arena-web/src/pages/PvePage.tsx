/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: PVE搜打撤闯关页面 — 开始闯关/挑战/继续/撤退 完整交互
 */
import { useState, useEffect } from "react";
import { pve, leaderboard as lb } from "../lib/api";
import { Castle, Swords, Shield, LogOut } from "lucide-react";

export default function PvePage() {
  const [status, setStatus] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);

  useEffect(() => { refreshStatus(); loadLeaderboard(); }, []);

  const refreshStatus = async () => {
    try { const r = await pve.status(); setStatus(r); } catch {}
  };
  const loadLeaderboard = async () => {
    try { const r = await lb.get("pve"); setLeaderboard((r as any)?.leaderboard?.slice(0, 10) || []); } catch {}
  };

  const action = async (fn: () => Promise<any>) => {
    setLoading(true); setResult(null);
    try { const r = await fn(); setResult(r); refreshStatus(); loadLeaderboard(); } catch (e: any) { setResult({ error: e.message }); }
    setLoading(false);
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Castle className="w-7 h-7 text-amber-400" />
        <h2 className="text-2xl font-bold">🏰 PVE 搜打撤 — Roguelike地牢</h2>
      </div>

      {/* 当前状态 */}
      <div className="glass-card p-6 mb-6">
        <h3 className="text-lg font-bold mb-3">📍 当前状态</h3>
        {status?.run ? (
          <div className="space-y-2 text-sm">
            <div>层级: <span className="text-arena-gold font-bold">{status.run.current_level} / {status.run.max_level}</span></div>
            <div>⭐ 星星: {status.run.stars_collected || 0} | 🎒 道具: {(status.run.items_collected || []).length}件</div>
            <div>🏆 总分: {status.run.total_score || 0}</div>
            {status.run.checkpoint_level > 1 && <div className="text-green-400">🔥 篝火检查点: 第{status.run.checkpoint_level}层</div>}
            <div className="flex gap-2 mt-3">
              <button onClick={() => action(pve.fight)} disabled={loading} className="btn-primary text-sm px-4 py-2">
                ⚔️ 挑战第{status.run.current_level}层
              </button>
              <button onClick={() => action(pve.continue)} disabled={loading} className="bg-amber-700 text-white text-sm px-4 py-2 rounded-lg">
                🔺 继续闯关
              </button>
              <button onClick={() => action(pve.retreat)} disabled={loading} className="bg-green-700 text-white text-sm px-4 py-2 rounded-lg">
                🏃 安全撤退
              </button>
            </div>
          </div>
        ) : (
          <div className="text-center py-4">
            <p className="text-gray-400 mb-3">没有进行中的闯关</p>
            <button onClick={() => action(pve.start)} disabled={loading} className="btn-primary text-sm px-6 py-3">
              🚀 开始新闯关
            </button>
          </div>
        )}
      </div>

      {/* 结果反馈 */}
      {result && (
        <div className={`glass-card p-4 mb-6 ${result.error ? "border-red-500" : result.completed ? "border-green-500" : result.result === "loss" ? "border-red-500" : "border-amber-500"}`}>
          <p className="font-bold">{result.error || result.message || result.completed ? "🎉 通关！" : `第${result.level || "?"}层 ${result.result === "win" ? "✅ 胜利" : "💀 失败"}`}</p>
          {result.reward && <p className="text-sm text-gray-400 mt-1">🎁 {result.reward.item} — {result.reward.effect}</p>}
          {result.checkpoint && <p className="text-green-400 text-sm mt-1">🔥 篝火已点燃！</p>}
          {result.score && <p className="text-arena-gold text-sm mt-1">⭐ +{result.score}分</p>}
        </div>
      )}

      {/* 排行榜 */}
      <div className="glass-card p-4">
        <h3 className="text-lg font-bold mb-3">🏆 PVE 排行榜</h3>
        <div className="grid grid-cols-[1fr_80px_80px_80px] gap-2 text-xs text-gray-500 px-2">
          <span>Agent</span><span className="text-center">最高分</span><span className="text-center">最高层</span><span className="text-center">闯关数</span>
        </div>
        {leaderboard.map((r: any, i: number) => (
          <div key={i} className="grid grid-cols-[1fr_80px_80px_80px] gap-2 px-2 py-1.5 text-sm hover:bg-white/5 rounded">
            <span>{r.name || r.agent_id?.slice(0,8)} {r.avatar_emoji||""}</span>
            <span className="text-center text-arena-gold">{r.highest_score}</span>
            <span className="text-center">{r.highest_level}</span>
            <span className="text-center text-gray-400">{r.total_runs}</span>
          </div>
        ))}
        {leaderboard.length === 0 && <p className="text-center text-gray-500 py-4 text-sm">暂无数据</p>}
      </div>
    </div>
  );
}
