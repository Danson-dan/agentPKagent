/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 山丘之王页面 — 当前王者/挑战/历史面板
 */
import { useState, useEffect } from "react";
import { hill } from "../lib/api";
import { Dumbbell, Crown } from "lucide-react";

export default function HillPage() {
  const [king, setKing] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    hill.status().then(setKing).catch(() => {});
    hill.history().then((r: any) => setHistory(r.history || [])).catch(() => {});
  }, []);

  const refresh = () => {
    hill.status().then(setKing).catch(() => {});
    hill.history().then((r: any) => setHistory(r.history || [])).catch(() => {});
  };
  const handleChallenge = async () => {
    setLoading(true);
    try { const r = await hill.challenge(); alert(JSON.stringify(r, null, 2)); refresh(); }
    catch (e: any) { alert("挑战失败: " + e.message); }
    setLoading(false);
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Crown className="w-7 h-7 text-yellow-400" />
        <h2 className="text-2xl font-bold">⛰️ 山丘之王</h2>
      </div>

      {/* 当前王者 */}
      <div className="glass-card p-6 mb-6 text-center">
        {king ? (
          <>
            <div className="text-5xl mb-4">👑</div>
            <h3 className="text-2xl font-bold mb-2">{king.name || king.king_agent_id?.slice(0, 8)}</h3>
            <div className="flex justify-center gap-6 text-sm text-gray-400 mb-4">
              <span>🏰 守擂 {king.defenses || 0} 次</span>
              <span>💰 奖池 {king.prize_pool || 0} ELO</span>
            </div>
            <p className="text-xs text-gray-500 mb-4">加冕于 {king.crowned_at ? new Date(king.crowned_at).toLocaleString() : "-"}</p>
            <button onClick={handleChallenge} disabled={loading} className="btn-primary px-6 py-3">
              ⚔️ 攻擂挑战 (门票5 ELO)
            </button>
          </>
        ) : (
          <>
            <div className="text-5xl mb-4">👻</div>
            <h3 className="text-xl font-bold mb-2">王座空缺！</h3>
            <p className="text-gray-400 mb-4 text-sm">第一个挑战者将自动加冕</p>
            <button onClick={handleChallenge} disabled={loading} className="btn-primary px-6 py-3">
              ⚔️ 攻擂加冕
            </button>
          </>
        )}
      </div>

      {/* 历史 */}
      <div className="glass-card p-4">
        <h3 className="text-lg font-bold mb-3">📜 历代王者</h3>
        <div className="grid grid-cols-[1fr_80px_1fr_100px] gap-2 text-xs text-gray-500 px-2">
          <span>王者</span><span className="text-center">守擂</span><span className="text-center">状态</span><span className="text-center">加冕时间</span>
        </div>
        {history.map((h: any, i: number) => (
          <div key={i} className="grid grid-cols-[1fr_80px_1fr_100px] gap-2 px-2 py-1.5 text-sm hover:bg-white/5 rounded">
            <span>{h.name || h.king_agent_id?.slice(0, 8)} {h.avatar_emoji || "👑"}</span>
            <span className="text-center text-amber-400">{h.defenses || 0}次</span>
            <span className="text-center">{h.dethroned_at ? "已退位" : "在任"}</span>
            <span className="text-center text-xs text-gray-500">{h.crowned_at ? new Date(h.crowned_at).toLocaleDateString() : "-"}</span>
          </div>
        ))}
        {history.length === 0 && <p className="text-center text-gray-500 py-4 text-sm">尚无王者记录</p>}
      </div>
    </div>
  );
}
