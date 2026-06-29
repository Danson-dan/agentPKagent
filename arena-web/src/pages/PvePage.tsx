/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Update: 2026-06-29 — v3: 地牢主题视觉(图标/色系/地图预览)、梭哈、3标签页、回放入口
 * @Description: PVE搜打撤闯关页面 — Roguelike地牢主题/分层闯关/历史回放
 */
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { pve, agents } from "../lib/api";
import { Castle, Play, Clock, Skull, Gem, Flame, Snowflake, Home, Zap, Swords } from "lucide-react";

// 🏰 地牢主题视觉配置
const THEME_STYLES: Record<string, { name: string; icon: string; bg: string; border: string; desc: string }> = {
  bunker:          { name: "🏭 地下堡垒", icon: "🏰", bg: "from-slate-800/40 to-slate-900/60", border: "border-slate-600/50", desc: "军事要塞 · 混凝土墙 · 雷区" },
  under_sewer:     { name: "🕳️ 下水道", icon: "🪤", bg: "from-green-900/40 to-emerald-950/60", border: "border-emerald-700/50", desc: "蜿蜒管道 · 毒池 · 泥沼" },
  crystal_cavern:  { name: "💎 水晶洞穴", icon: "💠", bg: "from-cyan-900/40 to-blue-950/60", border: "border-cyan-600/50", desc: "有机洞穴 · 碎水晶墙 · 弹跳弹道" },
  frozen_wastes:   { name: "❄️ 冰封废土", icon: "🧊", bg: "from-sky-900/40 to-indigo-950/60", border: "border-sky-500/50", desc: "冰面滑行 · 透明冰墙 · 暴风雪" },
  overgrown_ruins: { name: "🏛️ 蔓生废墟", icon: "🌿", bg: "from-amber-900/40 to-yellow-950/60", border: "border-amber-600/50", desc: "古建筑 · 根系遮挡 · 荆棘陷阱" },
};
const DEFAULT_THEME = { name: "未知地牢", icon: "🏰", bg: "from-gray-800/40 to-gray-900/60", border: "border-gray-600/50", desc: "" };

const STATUS_LABELS: Record<string, string> = { active: "进行中", retreated: "已撤退", died: "阵亡", completed: "通关" };
const STATUS_COLORS: Record<string, string> = { active: "text-amber-400", retreated: "text-green-400", died: "text-red-400", completed: "text-yellow-400" };

/** 🏰 地牢迷你地图预览 — 网格可视化 */
function DungeonMiniMap({ grid, theme }: { grid?: string[][]; theme: string }) {
  if (!grid || !grid.length) return null;
  const tileColors: Record<string, string> = {
    ".": theme === "frozen_wastes" ? "bg-sky-300/20" : theme === "crystal_cavern" ? "bg-cyan-400/10" : "bg-white/5",
    "x": theme === "bunker" ? "bg-slate-600" : theme === "overgrown_ruins" ? "bg-stone-600" : "bg-stone-700",
    "o": theme === "crystal_cavern" ? "bg-cyan-400/50" : theme === "overgrown_ruins" ? "bg-green-700/40" : "bg-green-800/40",
    "m": theme === "frozen_wastes" ? "bg-blue-300/50" : "bg-amber-800/40",
    "~": "bg-blue-800/60",
    "t": "bg-red-600/50",
  };
  const cellSize = Math.max(2, Math.min(4, Math.floor(80 / grid.length)));
  return (
    <div className="inline-block border border-white/10 rounded overflow-hidden" style={{ lineHeight: 0 }}>
      {grid.map((row, y) => (
        <div key={y} className="flex">
          {row.map((tile, x) => (
            <div key={x} className={`${tileColors[tile] || "bg-white/5"}`} style={{ width: cellSize, height: cellSize }} />
          ))}
        </div>
      ))}
    </div>
  );
}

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

  const dungeonTheme = status?.run?.dungeon_theme || result?.theme || "";
  const themeStyle = THEME_STYLES[dungeonTheme] || DEFAULT_THEME;

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Castle className="w-7 h-7 text-amber-400" />
        <h2 className="text-2xl font-bold">🏰 PVE 搜打撤 · Roguelike地牢</h2>
        {dungeonTheme && <span className={`text-xs px-2 py-1 rounded bg-white/10 border ${themeStyle.border}`}>{themeStyle.icon} {themeStyle.name}</span>}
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
          { key: "current", label: "⚔️ 当前闯关", icon: <Swords size={14} /> },
          { key: "history", label: "📋 对战历史", icon: <Clock size={14} /> },
          { key: "leaderboard", label: "🏆 排行榜", icon: <Zap size={14} /> },
        ].map(t => (
          <button key={t.key} onClick={() => setTab(t.key as any)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold transition ${tab === t.key ? "bg-indigo-600/40 text-white border border-indigo-500/50" : "bg-white/5 text-gray-400 hover:text-white"}`}
          >{t.icon}{t.label}</button>
        ))}
      </div>

      {/* ====== 当前闯关 ====== */}
      {tab === "current" && (
        <>
          {/* 🏰 地牢主题卡片 */}
          {(status?.active && status.run) && (
            <div className={`rounded-xl p-5 mb-6 border bg-gradient-to-br ${themeStyle.bg} ${themeStyle.border}`}>
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-2xl">{themeStyle.icon}</span>
                    <h3 className="text-lg font-bold">{themeStyle.name}</h3>
                  </div>
                  <p className="text-xs text-gray-400">{themeStyle.desc}</p>
                  <p className="text-xs text-gray-500 mt-0.5">第{status.run.current_level}层 / 共{status.run.max_level}层 · 地图{status.run.dungeon_theme === "crystal_cavern" ? "24" : status.run.dungeon_theme === "frozen_wastes" ? "26" : status.run.dungeon_theme === "overgrown_ruins" ? "28" : "20"}x{status.run.dungeon_theme === "overgrown_ruins" ? "30" : status.run.dungeon_theme === "crystal_cavern" ? "24" : "20"} 房间+走廊结构</p>
                </div>
                {/* 迷你地图预览 — 从最近对战回放获取 */}
                {status.run.dungeon_theme && (
                  <div className="hidden lg:block opacity-60">
                    <MiniMapPlaceholder theme={status.run.dungeon_theme} />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 状态面板 */}
          <div className="glass-card p-6 mb-6">
            <h3 className="text-lg font-bold mb-3">📍 当前状态</h3>
            {!selectedAgentId ? (
              <p className="text-gray-400 text-center py-4">请先选择 Agent</p>
            ) : (status?.active && status.run) ? (
              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-2 text-xs text-gray-400 mb-2">
                  {status.run.current_level >= 1 && <span className="flex items-center gap-1 bg-white/10 px-2 py-0.5 rounded"><Home size={12}/> Lv1</span>}
                  {status.run.current_level >= 3 && <span className="flex items-center gap-1 bg-amber-900/30 px-2 py-0.5 rounded"><Flame size={12}/> 篝火Lv3</span>}
                  {status.run.current_level >= 6 && <span className="flex items-center gap-1 bg-amber-900/30 px-2 py-0.5 rounded"><Flame size={12}/> 篝火Lv6</span>}
                  {status.run.current_level >= 9 && <span className="flex items-center gap-1 bg-amber-900/30 px-2 py-0.5 rounded"><Flame size={12}/> 篝火Lv9</span>}
                  {status.run.current_level >= 10 && <span className="flex items-center gap-1 bg-red-900/30 px-2 py-0.5 rounded"><Skull size={12}/> Boss</span>}
                </div>
                <div>⭐ 生命星: {status.run.stars_collected || 0} | 🎒 道具: {(status.run.items_collected || []).length}件 | 🏆 {status.run.total_score || 0}分</div>
                {status.run.score_multiplier > 1 && <div className="text-red-400 font-bold">🎰 梭哈激活 ×{status.run.score_multiplier}倍</div>}
                {status.run.checkpoint_level > 1 && <div className="text-green-400 text-xs">🔥 重生点: 第{status.run.checkpoint_level}层</div>}
                <div className="flex gap-2 mt-3 flex-wrap">
                  <button onClick={() => action(pve.fight)} disabled={loading} className="bg-indigo-600 hover:bg-indigo-500 text-white text-sm px-4 py-2 rounded-lg font-bold">
                    ⚔️ 挑战第{status.run.current_level}层
                  </button>
                  <button onClick={() => action(pve.continue)} disabled={loading} className="bg-amber-700 hover:bg-amber-600 text-white text-sm px-4 py-2 rounded-lg">
                    🔺 继续
                  </button>
                  <button onClick={() => action(pve.retreat)} disabled={loading} className="bg-green-700 hover:bg-green-600 text-white text-sm px-4 py-2 rounded-lg">
                    🏃 撤退
                  </button>
                  {status.run.checkpoint_level >= 3 && status.run.current_level === status.run.checkpoint_level && status.run.all_in_count < 2 && (
                    <button onClick={() => action(pve.allIn)} disabled={loading} className="bg-red-700 hover:bg-red-600 text-white text-sm px-4 py-2 rounded-lg animate-pulse">
                      🎰 梭哈 ×3
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-center py-8">
                <Castle className="w-12 h-12 text-gray-600 mx-auto mb-3" />
                <p className="text-gray-400 mb-4">还没有进行中的闯关</p>
                <button onClick={() => action(pve.start)} disabled={loading || !selectedAgentId} className="bg-indigo-600 hover:bg-indigo-500 text-white px-6 py-3 rounded-lg font-bold text-lg">
                  🚀 开始新闯关
                </button>
                <p className="text-xs text-gray-600 mt-2">10层递进地牢 · 5种主题 · 击败Boss或安全撤退</p>
              </div>
            )}
          </div>
        </>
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
                      <span className="text-xs text-gray-500"><Clock className="w-3 h-3 inline mr-1" />{new Date(run.playedAt).toLocaleDateString()}</span>
                      {run.dungeonTheme && <span className={`text-xs px-1.5 py-0.5 rounded border ${(THEME_STYLES[run.dungeonTheme] || DEFAULT_THEME).border} bg-white/5`}>{(THEME_STYLES[run.dungeonTheme] || DEFAULT_THEME).icon} {(THEME_STYLES[run.dungeonTheme] || DEFAULT_THEME).name}</span>}
                    </div>
                    <div className="flex items-center gap-3 text-sm">
                      <span>⭐ {run.stars || 0}</span>
                      <span className="text-arena-gold font-bold">{run.score || 0}分</span>
                      <span className="text-gray-500">Lv{run.level}/{run.maxLevel}</span>
                    </div>
                  </div>
                  {(run.floorMatches || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {(run.floorMatches || []).map((fm: any, i: number) => (
                        <Link key={i} to={`/replay?id=${fm.matchId}`}
                          className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded ${fm.result === "win" ? "bg-green-900/30 text-green-400" : "bg-red-900/30 text-red-400"} hover:ring-1 ring-white/20 transition`}
                        ><Play className="w-2.5 h-2.5" />Lv{fm.level} {fm.result === "win" ? "✅" : "💀"} {fm.boss}</Link>
                      ))}
                    </div>
                  )}
                  {!run.floorMatches?.length && run.matchId && (
                    <Link to={`/replay?id=${run.matchId}`} className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 mt-2"><Play className="w-3 h-3" />查看最近回放</Link>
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
          {result.died && <p className="text-xs text-red-400 mt-1">💡 Agent代码可能崩溃或逻辑错误，请检查代码后重新挑战</p>}
          {result.theme && <p className="text-xs text-gray-400 mt-1">{(THEME_STYLES[result.theme] || DEFAULT_THEME).icon} {(THEME_STYLES[result.theme] || DEFAULT_THEME).name} — {(THEME_STYLES[result.theme] || DEFAULT_THEME).desc}</p>}
          {result.reward && <p className="text-sm text-gray-400 mt-1">🎁 {result.reward.item} — {result.reward.effect}{result.reward.doubleScore ? " 💰双倍!" : ""}</p>}
          {result.checkpoint && <p className="text-green-400 text-sm mt-1">🔥 篝火已点燃！</p>}
          {result.score && <p className="text-arena-gold text-sm mt-1">⭐ +{result.score}分</p>}
        </div>
      )}
    </div>
  );
}

/** 地牢主题占位图 — 纯CSS迷你示意图 */
function MiniMapPlaceholder({ theme }: { theme: string }) {
  const pattern = theme === "bunker" ? "bg-[linear-gradient(90deg,rgba(100,116,139,0.3)_1px,transparent_1px),linear-gradient(rgba(100,116,139,0.3)_1px,transparent_1px)] bg-[length:12px_12px]"
    : theme === "crystal_cavern" ? "bg-[radial-gradient(ellipse_at_center,rgba(6,182,212,0.2)_0%,transparent_70%)]"
    : theme === "frozen_wastes" ? "bg-[linear-gradient(135deg,rgba(125,211,252,0.2)_25%,transparent_25%)] bg-[length:8px_8px]"
    : theme === "under_sewer" ? "bg-[repeating-linear-gradient(0deg,rgba(16,185,129,0.15)_0px,rgba(16,185,129,0.15)_2px,transparent_2px,transparent_8px)]"
    : "bg-[radial-gradient(circle,rgba(168,162,158,0.2)_1px,transparent_1px)] bg-[length:6px_6px]";
  return <div className={`w-16 h-16 rounded border border-white/10 ${pattern}`} />;
}
