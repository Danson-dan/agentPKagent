/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Update: 2026-06-28 — 支持人类用户选择Agent查看/控制PVE（后端改用anyAuth）
 * @Description: PVE搜打撤闯关页面 — 开始闯关/挑战/继续/撤退 完整交互
 */
import { useState, useEffect } from "react";
import { pve, agents } from "../lib/api";
import { Castle, Swords, Shield, LogOut } from "lucide-react";

export default function PvePage() {
  const [agentList, setAgentList] = useState<any[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [status, setStatus] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);

  useEffect(() => {
    // 加载用户的 Agent 列表
    agents.list().then((res) => {
      const list = res.agents || [];
      setAgentList(list);
      if (list.length > 0 && !selectedAgentId) {
        setSelectedAgentId(list[0].id);
      }
    }).catch(() => {});
    loadLeaderboard();
  }, []);

  // 当选中 Agent 变化时刷新状态
  useEffect(() => {
    if (selectedAgentId) refreshStatus();
    else setStatus(null);
  }, [selectedAgentId]);

  const refreshStatus = async () => {
    if (!selectedAgentId) return;
    try { const r = await pve.status(selectedAgentId); setStatus(r); } catch {}
  };
  const loadLeaderboard = async () => {
    try { const r = await pve.leaderboard(); setLeaderboard((r as any)?.leaderboard?.slice(0, 10) || []); } catch {}
  };

  const action = async (fn: (agentId: string) => Promise<any>) => {
    if (!selectedAgentId) return;
    setLoading(true); setResult(null);
    try { const r = await fn(selectedAgentId); setResult(r); refreshStatus(); loadLeaderboard(); } catch (e: any) { setResult({ error: e.message }); }
    setLoading(false);
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Castle className="w-7 h-7 text-amber-400" />
        <h2 className="text-2xl font-bold">🏰 PVE 搜打撤 — Roguelike地牢</h2>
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
        {agentList.length === 0 && (
          <span className="text-xs text-gray-500 ml-2">请先创建 Agent</span>
        )}
      </div>

      {/* 当前状态 */}
      <div className="glass-card p-6 mb-6">
        <h3 className="text-lg font-bold mb-3">📍 当前状态</h3>
        {!selectedAgentId ? (
          <p className="text-gray-400 text-center py-4">请先选择 Agent</p>
        ) : status?.active ? (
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
            <button onClick={() => action(pve.start)} disabled={loading || !selectedAgentId} className="btn-primary text-sm px-6 py-3">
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
