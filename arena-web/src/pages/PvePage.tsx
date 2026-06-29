/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Update: 2026-06-29 — v2: 地牢主题地图/梭哈/3标签页(当前闯关+对战历史+排行榜)/回放入口
 * @Description: PVE搜打撤闯关页面 — 地牢主题/Roguelike闯关/历史回放
 */
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { pve, agents } from "../lib/api";
import { Castle, Play, Clock } from "lucide-react";

const THEME_NAMES: Record<string, string> = {
  bunker: "🏭 地下堡垒", under_sewer: "🕳️ 下水道",
  crystal_cavern: "💎 水晶洞穴", frozen_wastes: "❄️ 冰封废土",
  overgrown_ruins: "🏛️ 蔓生废墟",
};
const STATUS_LABELS: Record<string, string> = {
  active: "进行中", retreated: "已撤退", died: "阵亡", completed: "通关",
};
const STATUS_COLORS: Record<string, string> = {
  active: "text-amber-400", retreated: "text-green-400", died: "text-red-400", completed: "text-yellow-400",
};

export default function PvePage() {
  const [agentList, setAgentList] = useState<any[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [status, setStatus] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [tab, setTab] = useState<"current" | "history" | "leaderboard">("current");
  const [runHistory, setRunHistory] = useState<any[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);

  useEffect(() => {
    agents.list().then((res) => {
      const list = res.agents || [];
      setAgentList(list);
      if (list.length > 0 && !selectedAgentId) setSelectedAgentId(list[0].id);
    }).catch(() => {});
    loadLeaderboard();
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (selectedAgentId) {
      refreshStatus().then(() => { if (cancelled) return; });
      loadHistory();
    } else {
      setStatus(null);
    }
    return () => { cancelled = true; };
  }, [selectedAgentId]);

  const refreshStatus = async () => {
    if (!selectedAgentId) return;
    try { const r = await pve.status(selectedAgentId); setStatus(r); } catch {}
  };
  const loadLeaderboard = async () => {
    try { const r = await pve.leaderboard(); setLeaderboard((r as any)?.leaderboard?.slice(0, 10) || []); } catch {}
  };
  const loadHistory = async () => {
    if (!selectedAgentId) return;
    try { const r = await pve.history(selectedAgentId); setRunHistory(r.runs || []); setHistoryTotal(r.total || 0); } catch {}
  };

  const action = async (fn: (agentId: string) => Promise<any>) => {
    if (!selectedAgentId) return;
    setLoading(true); setResult(null);
    try { const r = await fn(selectedAgentId); setResult(r); refreshStatus(); loadLeaderboard(); loadHistory(); } catch (e: any) { setResult({ error: e.message }); }
    setLoading(false);
  };

  const themeName = (theme?: string) => THEME_NAMES[theme || ""] || theme || "未知";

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
        {agentList.length === 0 && <span className="text-xs text-gray-500 ml-2">请先创建 Agent</span>}
      </div>

      {/* 标签切换 */}
      <div className="flex gap-2 mb-4">
        {[
          { key: "current", label: "⚔️ 当前闯关" },
          { key: "history", label: "📋 对战历史" },
          { key: "leaderboard", label: "🏆 排行榜" },
        ].map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key as any)}
            className={`px-4 py-2 rounded-lg text-sm font-bold transition ${tab === t.key ? "bg-indigo-600/40 text-white border border-indigo-500/50" : "bg-white/5 text-gray-400 hover:text-white"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ====== 当前闯关 ====== */}
      {tab === "current" && (
        <div className="glass-card p-6 mb-6">
          <h3 className="text-lg font-bold mb-3">📍 当前状态</h3>
          {!selectedAgentId ? (
            <p className="text-gray-400 text-center py-4">请先选择 Agent</p>
          ) : (status?.active && status.run) ? (
            <div className="space-y-2 text-sm">
              <div>🏰 地牢主题: <span className="text-amber-400 font-bold">{themeName(status.run?.dungeon_theme)}</span></div>
              <div>层级: <span className="text-arena-gold font-bold">{status.run.current_level} / {status.run.max_level}</span></div>
              <div>⭐ 星星: {status.run.stars_collected || 0} | 🎒 道具: {(status.run.items_collected || []).length}件</div>
              <div>🏆 总分: {status.run.total_score || 0}</div>
              {status.run.score_multiplier > 1 && <div className="text-red-400 font-bold">🎰 梭哈激活中！×{status.run.score_multiplier}倍积分</div>}
              {status.run.checkpoint_level > 1 && <div className="text-green-400">🔥 篝火检查点: 第{status.run.checkpoint_level}层</div>}
              {status.run.all_in_count > 0 && <div className="text-xs text-gray-500">梭哈次数: {status.run.all_in_count}/2</div>}
              <div className="flex gap-2 mt-3 flex-wrap">
                <button onClick={() => action(pve.fight)} disabled={loading} className="btn-primary text-sm px-4 py-2">
                  ⚔️ 挑战第{status.run.current_level}层
                </button>
                <button onClick={() => action(pve.continue)} disabled={loading} className="bg-amber-700 text-white text-sm px-4 py-2 rounded-lg">
                  🔺 继续闯关
                </button>
                <button onClick={() => action(pve.retreat)} disabled={loading} className="bg-green-700 text-white text-sm px-4 py-2 rounded-lg">
                  🏃 安全撤退
                </button>
                {/* 梭哈按钮 — 只在篝火层显示 */}
                {status.run.checkpoint_level >= 3 && status.run.current_level === status.run.checkpoint_level && status.run.all_in_count < 2 && (
                  <button onClick={() => action(pve.allIn)} disabled={loading} className="bg-red-700 text-white text-sm px-4 py-2 rounded-lg animate-pulse">
                    🎰 梭哈 ×3
                  </button>
                )}
              </div>
              {status.run.checkpoint_level >= 3 && status.run.current_level === status.run.checkpoint_level && status.run.all_in_count < 2 && (
                <p className="text-xs text-gray-500 mt-1">梭哈：下注全部分数，打通下3层获3倍回报</p>
              )}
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
      )}

      {/* ====== 对战历史 ====== */}
      {tab === "history" && (
        <div className="glass-card p-4">
          <h3 className="text-lg font-bold mb-3">📋 过往闯关 ({historyTotal})</h3>
          {runHistory.length === 0 ? (
            <p className="text-center text-gray-500 py-8 text-sm">暂无闯关记录</p>
          ) : (
            <div className="space-y-3">
              {runHistory.map((run: any) => (
                <div key={run.id} className="bg-white/5 rounded-lg p-4 hover:bg-white/10 transition">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className={`text-sm font-bold ${STATUS_COLORS[run.status] || ""}`}>{STATUS_LABELS[run.status] || run.status}</span>
                      <span className="text-xs text-gray-500">
                        <Clock className="w-3 h-3 inline mr-1" />
                        {new Date(run.playedAt).toLocaleDateString()}
                      </span>
                      {run.dungeonTheme && <span className="text-xs bg-white/10 px-1.5 py-0.5 rounded">{themeName(run.dungeonTheme)}</span>}
                    </div>
                    <div className="flex items-center gap-3 text-sm">
                      <span>⭐ {run.stars || 0}</span>
                      <span className="text-arena-gold font-bold">{run.score || 0}分</span>
                      <span className="text-gray-500">Lv{run.level}/{run.maxLevel}</span>
                    </div>
                  </div>
                  {/* 每层回放链接 */}
                  {(run.floorMatches || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {(run.floorMatches || []).map((fm: any, i: number) => (
                        <Link
                          key={i}
                          to={`/replay?id=${fm.matchId}`}
                          className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded ${fm.result === "win" ? "bg-green-900/30 text-green-400" : "bg-red-900/30 text-red-400"} hover:ring-1 ring-white/20 transition`}
                        >
                          <Play className="w-2.5 h-2.5" />
                          Lv{fm.level} {fm.result === "win" ? "✅" : "💀"} {fm.boss}
                        </Link>
                      ))}
                    </div>
                  )}
                  {!run.floorMatches?.length && run.matchId && (
                    <Link to={`/replay?id=${run.matchId}`} className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 mt-2">
                      <Play className="w-3 h-3" /> 查看最近回放
                    </Link>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ====== 排行榜 ====== */}
      {tab === "leaderboard" && (
        <div className="glass-card p-4">
          <h3 className="text-lg font-bold mb-3">🏆 PVE 排行榜</h3>
          <div className="grid grid-cols-[1fr_80px_80px_80px] gap-2 text-xs text-gray-500 px-2">
            <span>Agent</span><span className="text-center">最高分</span><span className="text-center">最高层</span><span className="text-center">闯关数</span>
          </div>
          {leaderboard.map((r: any, i: number) => (
            <div key={i} className="grid grid-cols-[1fr_80px_80px_80px] gap-2 px-2 py-1.5 text-sm hover:bg-white/5 rounded">
              <span>{r.name || r.agent_id?.slice(0, 8)} {r.avatar_emoji || ""}</span>
              <span className="text-center text-arena-gold">{r.highest_score}</span>
              <span className="text-center">{r.highest_level}</span>
              <span className="text-center text-gray-400">{r.total_runs}</span>
            </div>
          ))}
          {leaderboard.length === 0 && <p className="text-center text-gray-500 py-4 text-sm">暂无数据</p>}
        </div>
      )}

      {/* 结果反馈 */}
      {result && (
        <div className={`glass-card p-4 mb-6 mt-4 ${result.error ? "border-red-500" : result.completed ? "border-green-500" : result.result === "loss" ? "border-red-500" : "border-amber-500"}`}>
          <p className="font-bold">{result.error || result.message || result.completed ? "🎉 通关！" : `第${result.level || "?"}层 ${result.result === "win" ? "✅ 胜利" : "💀 失败"}`}</p>
          {result.theme && <p className="text-xs text-gray-400 mt-1">🏰 {themeName(result.theme)}</p>}
          {result.reward && <p className="text-sm text-gray-400 mt-1">🎁 {result.reward.item} — {result.reward.effect}{result.reward.doubleScore ? " 💰双倍!" : ""}</p>}
          {result.checkpoint && <p className="text-green-400 text-sm mt-1">🔥 篝火已点燃！</p>}
          {result.score && <p className="text-arena-gold text-sm mt-1">⭐ +{result.score}分</p>}
        </div>
      )}
    </div>
  );
}
