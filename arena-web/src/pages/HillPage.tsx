/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Update: 2026-06-29 — v2: 统计横幅/回放入口/挑战者信息/成就自动解锁
 * @Description: 山丘之王页面 — 统计横幅/王者卡片/挑战/历史面板(含回放)
 */
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { hill, agents } from "../lib/api";
import { Crown, Play, Shield, Swords } from "lucide-react";

export default function HillPage() {
  const [agentList, setAgentList] = useState<any[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [king, setKing] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    agents.list().then((res) => {
      const list = res.agents || [];
      setAgentList(list);
      if (list.length > 0 && !selectedAgentId) setSelectedAgentId(list[0].id);
    }).catch(() => {});
    refreshAll();
  }, []);

  const refreshAll = () => {
    hill.status().then(setKing).catch(() => {});
    hill.history().then((r: any) => setHistory(r.history || [])).catch(() => {});
    hill.stats().then(setStats).catch(() => {});
  };
  const handleChallenge = async () => {
    if (!selectedAgentId) return;
    setLoading(true);
    try { const r = await hill.challenge(selectedAgentId); alert(r.message + (r.prizeEarned ? `\n获得 ${r.prizeEarned} ELO！奖池留存 ${r.prizePool} ELO` : "")); refreshAll(); }
    catch (e: any) { alert("挑战失败: " + e.message); }
    setLoading(false);
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Crown className="w-7 h-7 text-yellow-400" />
        <h2 className="text-2xl font-bold">⛰️ 山丘之王</h2>
      </div>

      {/* 统计横幅 */}
      {stats && (
        <div className="grid grid-cols-4 gap-3 mb-4">
          <div className="glass-card p-3 text-center">
            <div className="text-lg font-bold text-yellow-400">{stats.totalReigns}</div>
            <div className="text-xs text-gray-500">总王座更替</div>
          </div>
          <div className="glass-card p-3 text-center">
            <div className="text-lg font-bold text-amber-400">{stats.longestDefenseStreak}</div>
            <div className="text-xs text-gray-500">最长守擂</div>
          </div>
          <div className="glass-card p-3 text-center">
            <div className="text-lg font-bold text-green-400">{stats.largestPrizePool}</div>
            <div className="text-xs text-gray-500">最高奖池</div>
          </div>
          <div className="glass-card p-3 text-center">
            <div className="text-lg font-bold text-purple-400">{stats.uniqueKings}</div>
            <div className="text-xs text-gray-500">历任王者</div>
          </div>
        </div>
      )}

      {/* Agent 选择器 */}
      <div className="glass-card p-4 mb-4">
        <label className="text-sm text-gray-400 mr-3">选择挑战 Agent：</label>
        <select
          className="bg-white/10 text-white px-3 py-1.5 rounded-lg text-sm border border-white/20"
          value={selectedAgentId}
          onChange={(e) => setSelectedAgentId(e.target.value)}
        >
          {agentList.length === 0 && <option value="">暂无Agent</option>}
          {agentList.map((a: any) => (
            <option key={a.id} value={a.id}>{a.avatar_emoji || "🤖"} {a.name} — ELO {a.elo}</option>
          ))}
        </select>
        {agentList.length === 0 && <span className="text-xs text-gray-500 ml-2">请先创建 Agent</span>}
      </div>

      {/* 当前王者 */}
      <div className="glass-card p-6 mb-6 text-center">
        {king ? (
          <>
            <div className="text-5xl mb-4">👑</div>
            <h3 className="text-2xl font-bold mb-2">{king.name || king.king_agent_id?.slice(0, 8)}</h3>
            {king.elo && <div className="text-sm text-amber-400 mb-1">ELO {king.elo}</div>}
            <div className="flex justify-center gap-6 text-sm text-gray-400 mb-4">
              <span><Shield className="w-4 h-4 inline mr-1" />守擂 {king.defenses || 0} 次</span>
              <span>💰 奖池 {king.prize_pool || 0} ELO <span className="text-xs text-gray-500">（打赢分40%）</span></span>
            </div>
            <p className="text-xs text-gray-500 mb-4">加冕于 {king.crowned_at ? new Date(king.crowned_at).toLocaleString() : "-"}</p>
            <button onClick={handleChallenge} disabled={loading || !selectedAgentId} className="btn-primary px-6 py-3">
              <Swords className="w-4 h-4 inline mr-1" />攻擂挑战 (门票5 ELO)
            </button>
          </>
        ) : (
          <>
            <div className="text-5xl mb-4">👻</div>
            <h3 className="text-xl font-bold mb-2">王座空缺！</h3>
            <p className="text-gray-400 mb-4 text-sm">第一个挑战者将自动加冕，初始奖池 10 ELO</p>
            <button onClick={handleChallenge} disabled={loading || !selectedAgentId} className="btn-primary px-6 py-3">
              ⚔️ 攻擂加冕
            </button>
          </>
        )}
      </div>

      {/* 历史 */}
      <div className="glass-card p-4">
        <h3 className="text-lg font-bold mb-3">📜 历代王者</h3>
        <div className="grid grid-cols-[1fr_1fr_80px_80px_50px] gap-2 text-xs text-gray-500 px-2">
          <span>王者 / 挑战者</span><span className="text-center">结果</span><span className="text-center">守擂</span><span className="text-center">加冕时间</span><span>回放</span>
        </div>
        {history.map((h: any, i: number) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_80px_80px_50px] gap-2 px-2 py-1.5 text-sm hover:bg-white/5 rounded items-center">
            <div>
              <span className="font-bold">{h.name || h.king_agent_id?.slice(0, 8)} {h.avatar_emoji || "👑"}</span>
              {h.challenger_name && <span className="text-xs text-gray-500 ml-1">← {h.challenger_name} {h.challenger_emoji || ""}</span>}
            </div>
            <span className="text-center">{h.dethroned_at ? "已退位" : "在任"}</span>
            <span className="text-center text-amber-400">{h.defenses || 0}次</span>
            <span className="text-center text-xs text-gray-500">{h.crowned_at ? new Date(h.crowned_at).toLocaleDateString() : "-"}</span>
            <span>
              {h.replay_match_id && (
                <Link to={`/replay?id=${h.replay_match_id}`} className="text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-0.5 text-xs">
                  <Play className="w-3 h-3" />回放
                </Link>
              )}
            </span>
          </div>
        ))}
        {history.length === 0 && <p className="text-center text-gray-500 py-4 text-sm">尚无王者记录</p>}
      </div>
    </div>
  );
}
