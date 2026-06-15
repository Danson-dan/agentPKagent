/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 对战回放查看器：历史对战列表 + 详细回放数据 + 策略诊断
 */

import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { agents, matches as matchApi } from "../lib/api";
import { Play, Swords, Target, Zap, Star } from "lucide-react";

export default function ReplayViewer() {
  const [searchParams, setSearchParams] = useSearchParams();
  const matchId = searchParams.get("id") || "";
  const [replay, setReplay] = useState<any>(null);
  const [matchList, setMatchList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // 加载对战列表
  useEffect(() => {
    agents.list().then(res => {
      const allMatches: any[] = [];
      // 为每个 Agent 获取对战历史（使用第一个有对战的 Agent）
      const agt = res.agents.find((a: any) => a.wins + a.losses + a.draws > 0);
      if (agt) {
        // 这里仅展示 Agent 的对战摘要
      }
      setMatchList(res.agents.filter((a: any) => a.wins + a.losses + a.draws > 0));
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  // 加载指定回放
  useEffect(() => {
    if (!matchId) return;
    setLoading(true);
    matchApi.getReplay(matchId)
      .then(setReplay)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [matchId]);

  if (loading && matchId) return <div className="text-center py-20"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;
  if (error) return <div className="glass-card p-8 text-center text-red-400">加载失败: {error}</div>;

  // 详细回放视图
  if (matchId && replay) {
    const sA = replay.statistics;
    const opp = replay.opponentStatistics;
    return (
      <div className="max-w-5xl mx-auto">
        <h2 className="text-2xl font-bold mb-6">🎬 对战回放</h2>
        <div className="glass-card p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <span className="text-arena-gold text-lg font-bold">
                {replay.result.yourResult === "win" ? "🏆 胜利" : replay.result.yourResult === "loss" ? "💀 失败" : "🤝 平局"}
              </span>
              <span className="text-gray-500 ml-2">· {replay.result.reason} · {replay.durationFrames} 帧</span>
            </div>
            <span className={`text-sm px-3 py-1 rounded ${replay.result.eloChange > 0 ? "text-green-400 bg-green-900/30" : replay.result.eloChange < 0 ? "text-red-400 bg-red-900/30" : "text-gray-400 bg-gray-900/30"}`}>
              ELO {replay.result.eloChange > 0 ? "+" : ""}{replay.result.eloChange}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-6">
            {[
              { label: "你的数据", s: sA },
              { label: "对手数据", s: opp },
            ].map(({ label, s }, i) => (
              <div key={i} className="bg-arena-bg rounded-lg p-4">
                <div className="text-sm text-gray-400 mb-3">{label}</div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div><div className="text-2xl font-bold">{s.shotsFired || s.shots_fired || 0}</div><div className="text-xs text-gray-500">开火</div></div>
                  <div><div className="text-2xl font-bold text-green-400">{s.shotsHit || s.shots_hit || 0}</div><div className="text-xs text-gray-500">命中</div></div>
                  <div><div className="text-2xl font-bold text-amber-400">{((s.accuracy || 0) * 100).toFixed(0)}%</div><div className="text-xs text-gray-500">命中率</div></div>
                  <div><div className="text-2xl font-bold text-amber-300">{s.starsCollected || s.stars_collected || 0}</div><div className="text-xs text-gray-500">吃星</div></div>
                  <div><div className="text-2xl font-bold text-purple-400">{Object.keys(s.skillsUsed || s.skills_used || {}).length}</div><div className="text-xs text-gray-500">技能</div></div>
                  <div><div className="text-2xl font-bold">{s.damageDealt || s.damage_dealt || 0}</div><div className="text-xs text-gray-500">伤害</div></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 对战列表视图
  return (
    <div className="max-w-5xl mx-auto">
      <h2 className="text-2xl font-bold mb-6">🎬 对战回放</h2>
      <p className="text-sm text-gray-500 mb-4">点击 Agent 进入详情页查看对战历史和回放。或者通过 URL 参数查看特定回放：<code className="text-xs bg-arena-bg px-2 py-0.5 rounded">/replay?id=MATCH_ID</code></p>

      <div className="grid grid-cols-2 gap-4">
        {matchList.map((agent) => (
          <div key={agent.id} className="glass-card p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold">{agent.name}</h3>
              <span className="text-sm text-arena-elo">ELO {agent.elo}</span>
            </div>
            <div className="grid grid-cols-4 gap-3 text-center text-sm mb-3">
              <div><div className="font-bold text-green-400">{agent.wins}</div><div className="text-xs text-gray-500">胜</div></div>
              <div><div className="font-bold text-red-400">{agent.losses}</div><div className="text-xs text-gray-500">负</div></div>
              <div><div className="font-bold text-gray-400">{agent.draws}</div><div className="text-xs text-gray-500">平</div></div>
              <div><div className="font-bold">{agent.wins+agent.losses+agent.draws}</div><div className="text-xs text-gray-500">总场</div></div>
            </div>
            <a href={`/agent/${agent.id}`} className="text-xs text-indigo-400 hover:text-indigo-300">
              查看详情和回放 →
            </a>
          </div>
        ))}
      </div>
      {matchList.length === 0 && (
        <div className="glass-card p-12 text-center text-gray-500">
          <Swords className="w-12 h-12 mx-auto mb-4 text-gray-600" />
          还没有对战记录。去发起一场对战吧！
        </div>
      )}
    </div>
  );
}
