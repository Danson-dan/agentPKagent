/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 锦标赛对阵树页面 — 查看锦标赛详情/参赛者/对阵/结果
 */
import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { tournaments } from "../lib/api";
import { Trophy } from "lucide-react";

export default function TournamentBracket() {
  const { id } = useParams();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) { setLoading(false); return; }
    tournaments.get(id).then(d => { setData(d); setLoading(false); }).catch(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="text-center py-20"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;
  if (!id) return <div className="text-center py-20 text-gray-400">请从锦标赛列表进入</div>;
  if (!data) return <div className="text-center py-20 text-red-400">锦标赛不存在</div>;

  const statusColor = data.status === "open" ? "text-green-400" : data.status === "in_progress" ? "text-amber-400" : "text-gray-400";
  const statusText = data.status === "open" ? "报名中" : data.status === "in_progress" ? "进行中" : "已结束";

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6 flex-wrap">
        <Trophy className="w-7 h-7 text-amber-400" />
        <h2 className="text-2xl font-bold">🏆 {data.name}</h2>
        <span className={`text-sm px-2 py-1 rounded ${statusColor} bg-white/5`}>{statusText}</span>
        {data.start_time && (
          <span className="text-xs text-gray-400 ml-auto">
            {new Date(data.start_time).toLocaleString()} ~ {data.end_time ? new Date(data.end_time).toLocaleString() : "待定"}
          </span>
        )}
      </div>

      {/* 参赛者 */}
      <div className="glass-card p-4 mb-6">
        <h3 className="text-lg font-bold mb-3">👥 参赛者 ({data.participants?.length || 0}/{data.max_participants || 16})</h3>
        <div className="grid grid-cols-4 gap-2">
          {(data.participants || []).map((p: any) => (
            <div key={p.agent_id} className={`p-2 rounded text-center text-sm ${p.eliminated ? "bg-red-900/20 text-gray-500" : "bg-arena-bg"}`}>
              {p.avatar_emoji || "🤖"} {p.name || p.agent_id?.slice(0, 8)}
              {p.seed && <span className="text-xs text-gray-500 ml-1">#{p.seed}</span>}
            </div>
          ))}
        </div>
      </div>

      {/* 对阵表 */}
      <div className="glass-card p-4">
        <h3 className="text-lg font-bold mb-3">⚔️ 对阵表</h3>
        {(data.matches || []).length === 0 ? (
          <p className="text-center text-gray-500 py-8 text-sm">
            {data.status === "open" ? "锦标赛尚未开始，对阵表将在开赛后生成" : "暂无对阵数据"}
          </p>
        ) : (
          <div className="space-y-2">
            {(data.matches || []).map((m: any) => (
              <div key={m.id} className="bg-arena-bg rounded-lg p-3 text-sm flex items-center justify-between">
                <span className="w-12 text-gray-500">R{m.round}</span>
                <span className={m.winner_id === m.agent_a_id ? "text-green-400 font-bold" : ""}>{m.agent_a_name || m.agent_a_id?.slice(0, 8)}</span>
                <span className="text-gray-500">VS</span>
                <span className={m.winner_id === m.agent_b_id ? "text-green-400 font-bold" : ""}>{m.agent_b_name || m.agent_b_id?.slice(0, 8)}</span>
                <span className="text-xs text-gray-500">{m.winner_id ? "已结束" : "待定"}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
