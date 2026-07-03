/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: 挑战链接落地页 — 3种状态：未登录/无对应Agent/接受挑战
 */
import { useState, useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/AuthContext";
import { agents, matches } from "../lib/api";
import { Swords, Crown, ArrowRight, PlusCircle } from "lucide-react";

export default function ChallengePage() {
  const { t } = useTranslation();
  const { user, isGuest } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const targetId = searchParams.get("target") || "";

  const [targetAgent, setTargetAgent] = useState<any>(null);
  const [myAgents, setMyAgents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [challenging, setChallenging] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState("");

  useEffect(() => {
    if (!targetId) return;
    // 获取目标 Agent 公开资料
    fetch(`/api/v1/agents/${targetId}/public-profile`)
      .then(r => r.json())
      .then((data) => {
        setTargetAgent(data);
        // 公开资料加载后，获取匹配的 Agent（在同一个 effect 中避免重复请求）
        if (!isGuest && data.game) {
          agents.list().then(res => {
            const mine = (res.agents || []).filter((a: any) => a.game === data.game);
            setMyAgents(mine);
            if (mine.length > 0) setSelectedAgentId(mine[0].id);
          }).catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [targetId, isGuest]);

  const handleAccept = async () => {
    if (!selectedAgentId || !targetId) return;
    setChallenging(true);
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`/api/v1/agent/challenge`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ agentId: selectedAgentId, opponentId: targetId }),
      });
      const data = await res.json();
      if (data.matchId) {
        navigate(`/replay?id=${data.matchId}`);
      } else {
        alert(data.message || data.error || t("app.error"));
      }
    } catch (e: any) {
      alert(e.message);
    } finally {
      setChallenging(false);
    }
  };

  if (loading) {
    return <div className="text-center py-20"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto" /></div>;
  }

  if (!targetAgent) {
    return (
      <div className="text-center py-20">
        <div className="text-5xl mb-4">🔗</div>
        <h2 className="text-xl font-bold mb-2">{t("app.error")}</h2>
        <p className="text-gray-400">Invalid challenge link</p>
      </div>
    );
  }

  const winRate = targetAgent.wins + targetAgent.losses + targetAgent.draws > 0
    ? Math.round(targetAgent.wins / (targetAgent.wins + targetAgent.losses + targetAgent.draws) * 100)
    : 0;

  return (
    <div className="max-w-2xl mx-auto">
      {/* 挑战者信息 */}
      <div className="glass-card p-8 text-center mb-6">
        <div className="text-5xl mb-4" style={{ color: targetAgent.avatar_color || "#3b82f6" }}>
          {targetAgent.avatar_emoji || "🤖"}
        </div>
        <h2 className="text-3xl font-bold mb-2">{targetAgent.name || targetAgent.avatar_name}</h2>
        <p className="text-gray-400 mb-2">@{targetAgent.owner_name}</p>
        <div className="flex justify-center gap-6 text-sm text-gray-400 mb-6">
          <span>🎮 {t(`game.${targetAgent.game}`) || targetAgent.game}</span>
          <span>📊 ELO {targetAgent.elo || targetAgent.rating || 1500}</span>
          <span>🏆 {winRate}% {t("agent.winRate")}</span>
        </div>
        <div className="text-2xl font-bold text-amber-400 mb-2">
          ⚔️ {t("challenge.challenges", { agent: targetAgent.name || targetAgent.avatar_name || "???" })}
        </div>

        {isGuest ? (
          /* 状态1: 未登录 */
          <div className="mt-6">
            <p className="text-gray-400 mb-4">{t("challenge.createToAccept")}</p>
            <button onClick={() => navigate(`/login`)} className="btn-primary px-8 py-3 text-lg">
              {t("auth.login")} / {t("auth.register")}
            </button>
          </div>
        ) : myAgents.length === 0 ? (
          /* 状态2: 已登录但无对应游戏 Agent */
          <div className="mt-6">
            <p className="text-gray-400 mb-4">
              {t("challenge.needSameGame", { game: t(`game.${targetAgent.game}`) || targetAgent.game })}
            </p>
            <button onClick={() => navigate(`/create`)} className="btn-primary px-8 py-3 text-lg flex items-center gap-2 mx-auto">
              <PlusCircle className="w-5 h-5" />
              {t("challenge.createAgent")}
            </button>
          </div>
        ) : (
          /* 状态3: 已登录，有同游戏 Agent */
          <div className="mt-6">
            <div className="bg-arena-bg rounded-lg p-4 mb-4 inline-block">
              <label className="text-sm text-gray-400 mr-2">{t("hill.selectAgent")}:</label>
              <select
                className="bg-white/10 text-white px-3 py-1.5 rounded-lg text-sm border border-white/20"
                value={selectedAgentId}
                onChange={e => setSelectedAgentId(e.target.value)}
              >
                {myAgents.map((a: any) => (
                  <option key={a.id} value={a.id}>{a.avatar_emoji || "🤖"} {a.name} — ELO {a.elo}</option>
                ))}
              </select>
            </div>
            <div>
              <button
                onClick={handleAccept}
                disabled={challenging || !selectedAgentId}
                className="btn-primary px-10 py-3 text-lg flex items-center gap-2 mx-auto"
              >
                {challenging ? (
                  <span className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" />
                ) : (
                  <Swords className="w-5 h-5" />
                )}
                {t("challenge.accept")}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 返回 */}
      <div className="text-center">
        <button onClick={() => navigate("/")} className="text-gray-500 hover:text-gray-300 text-sm">
          ← {t("app.back")}
        </button>
      </div>
    </div>
  );
}
