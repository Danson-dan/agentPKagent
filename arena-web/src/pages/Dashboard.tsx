/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 用户面板：Agent概览卡片(ELO/胜率/版本)、状态统计、Agent网格列表
 */

import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { agents } from "../lib/api";
import ConfirmModal from "../components/ConfirmModal";
import { showToast } from "../components/Toast";
import { TankAvatar, getTankPresets } from "../components/TankAvatar";
import { Swords, TrendingUp, Zap, Code, ArrowRight } from "lucide-react";

const RANK_COLORS: Record<string, string> = {
  "化神期": "text-purple-400", "元婴期": "text-indigo-400", "金丹期": "text-yellow-400",
  "筑基期": "text-green-400", "练气期": "text-gray-300", "凡人": "text-gray-500",
  "Spirit Severing": "text-purple-400", "Nascent Soul": "text-indigo-400", "Golden Core": "text-yellow-400",
  "Foundation": "text-green-400", "Qi Condensation": "text-gray-300", "Mortal": "text-gray-500",
  king: "rank-king", diamond: "rank-diamond", platinum: "rank-platinum",
  gold: "rank-gold", silver: "rank-silver", bronze: "rank-bronze",
};
const RANK_NAME: Record<string, string> = {
  "化神期": "🧘 化神期", "元婴期": "🔮 元婴期", "金丹期": "⚜️ 金丹期",
  "筑基期": "🏗️ 筑基期", "练气期": "🌱 练气期", "凡人": "👤 凡人",
  "Spirit Severing": "🧘 Spirit Severing", "Nascent Soul": "🔮 Nascent Soul", "Golden Core": "⚜️ Golden Core",
  "Foundation": "🏗️ Foundation", "Qi Condensation": "🌱 Qi Condensation", "Mortal": "👤 Mortal",
  king: "👑 King", diamond: "💎 Diamond", platinum: "🥇 Platinum",
  gold: "🥈 Gold", silver: "🥉 Silver", bronze: "🗿 Bronze",
};

function AgentCard({ agent, onDelete }: { agent: any; onDelete: () => void }) {
  const { t } = useTranslation();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const winRate = agent.wins + agent.losses + agent.draws > 0
    ? (agent.wins / (agent.wins + agent.losses + agent.draws) * 100).toFixed(0)
    : "0";
  const total = agent.wins + agent.losses + agent.draws;

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await agents.delete(agent.id);
      setDeleteOpen(false);
      onDelete();
    }
    catch (e: any) {
      showToast("error", t("agent.deleteFailed") + ": " + (e.message || "未知错误"));
      setDeleteOpen(false);
    }
    finally { setDeleting(false); }
  };

  return (
    <div className="relative group">
      <Link to={`/agent/${agent.id}`}>
        <div className="glass-card p-5 hover:border-indigo-500/50 transition cursor-pointer">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-lg font-bold group-hover:text-indigo-400 transition flex items-center gap-2">
              {agent.avatar_emoji?.includes("🚜") ? (
                <TankAvatar appearance={{ bodyColor: agent.avatar_color || "#3b82f6", bodyAlt: agent.avatar_color || "#2563eb", treadColor: "#1a1a2e", barrelColor: "#e0e0e0", hasShield: agent.avatar_emoji?.includes("🛡️") || false }} size={28} />
              ) : (
                <span className="text-xl" style={{color: agent.avatar_color || "#3b82f6"}}>{agent.avatar_emoji || "🤖"}</span>
              )}
              {agent.avatar_name || agent.name}
            </h3>
            <span className={`tier-badge ${RANK_COLORS[agent.rank_tier] || ""} bg-arena-bg text-xs`}>
              {RANK_NAME[agent.rank_tier] || agent.rank_tier}
            </span>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-3">
          <div className="text-center">
            <div className="text-2xl font-bold text-amber-400">{Number(agent.rating) || agent.elo || 1500}</div>
            <div className="text-xs text-gray-500">{RANK_NAME[agent.rank_tier] || agent.rank_tier || t("agent.rating")}</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-gray-200">{winRate}%</div>
            <div className="text-xs text-gray-500">{t("agent.winRate")}</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-gray-200">v{agent.current_version}</div>
            <div className="text-xs text-gray-500">{t("agent.version")}</div>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-gray-500">
          <span>{total} {t("dashboard.totalMatches")} | {agent.wins}W {agent.losses}L</span>
          <span className="text-gray-400">{agent.game === "tank_battle" ? "🎯 " + t("game.tank_battle") : agent.game}</span>
        </div>

        <div className="mt-3 pt-3 border-t border-arena-border flex items-center justify-between">
          <button
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setDeleteOpen(true); }}
            className="text-xs text-red-400 hover:text-red-300 transition px-2 py-1 rounded hover:bg-red-900/30 border border-red-800/50 z-10 relative"
          >
            🗑 {t("app.delete")}
          </button>
          <span className={`text-xs px-2 py-0.5 rounded ${
            agent.status === "active" ? "bg-green-900/50 text-green-400" :
            agent.status === "initializing" ? "bg-yellow-900/50 text-yellow-400" :
            "bg-gray-800 text-gray-400"
          }`}>
            {agent.status === "active" ? "🟢 " + t("agent.active") : agent.status === "initializing" ? "🟡 " + t("agent.offline") : agent.status}
          </span>
          <ArrowRight className="w-4 h-4 text-gray-600 group-hover:text-indigo-400 transition" />
        </div>
      </div>
    </Link>
    <ConfirmModal
      open={deleteOpen}
      title={t("agent.deleteAgent") + ` "${agent.name}"？`}
      message={t("agent.deleteConfirm")}
      details={[
        { label: t("agent.versions"), count: agent.current_version || 0 },
        { label: t("agent.matches"), count: total },
        { label: t("agent.memory"), count: 1 },
        { label: t("agent.suggestions"), count: 0 },
      ]}
      confirmText={t("app.confirm") + t("app.delete")}
      loading={deleting}
      onConfirm={handleDelete}
      onCancel={() => setDeleteOpen(false)}
    />
    </div>
  );
}

export default function Dashboard({ user }: { user: any }) {
  const { t } = useTranslation();
  const [agentList, setAgentList] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAgents = useCallback(() => {
    agents.list().then((res) => setAgentList(res.agents)).finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadAgents(); }, [loadAgents]);

  const totalMatches = agentList.reduce((s, a) => s + a.wins + a.losses + a.draws, 0);
  const totalVersions = agentList.reduce((s, a) => s + (a.current_version || 0), 0);

  return (
    <div>
      {/* 概览卡片 */}
      <div className="grid grid-cols-4 gap-4 mb-8">
        <div className="glass-card p-4 text-center">
          <Swords className="w-6 h-6 text-arena-gold mx-auto mb-2" />
          <div className="text-2xl font-bold">{agentList.length}</div>
          <div className="text-xs text-gray-500">{t("sidebar.agents")}</div>
        </div>
        <div className="glass-card p-4 text-center">
          <TrendingUp className="w-6 h-6 text-green-400 mx-auto mb-2" />
          <div className="text-2xl font-bold">{totalMatches}</div>
          <div className="text-xs text-gray-500">{t("dashboard.totalMatches")}</div>
        </div>
        <div className="glass-card p-4 text-center">
          <Zap className="w-6 h-6 text-amber-400 mx-auto mb-2" />
          <div className="text-2xl font-bold">{totalVersions}</div>
          <div className="text-xs text-gray-500">{t("dashboard.totalIterations")}</div>
        </div>
        <div className="glass-card p-4 text-center">
          <Code className="w-6 h-6 text-indigo-400 mx-auto mb-2" />
          <div className="text-2xl font-bold">{user.plan}</div>
          <div className="text-xs text-gray-500">{t("dashboard.planTier")}</div>
        </div>
      </div>

      {/* Agent 列表 */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-bold">{t("sidebar.agents")}</h2>
        <Link to="/create" className="btn-primary text-sm">
          {t("dashboard.createAgent")}
        </Link>
      </div>

      {loading ? (
        <div className="text-center py-12 text-gray-500">{t("app.loading")}</div>
      ) : agentList.length === 0 ? (
        <div className="glass-card p-12 text-center">
          <Swords className="w-12 h-12 text-gray-600 mx-auto mb-4" />
          <p className="text-gray-400 mb-4">{t("dashboard.noAgents")}</p>
          <Link to="/create" className="btn-primary">{t("dashboard.createFirst")}</Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {agentList.map((a) => (
            <AgentCard key={a.id} agent={a} onDelete={loadAgents} />
          ))}
        </div>
      )}
    </div>
  );
}
