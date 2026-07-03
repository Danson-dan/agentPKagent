/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: Agent 驾驶舱概览 — 聚合 ELO/胜率/进化/成就/趋势/回放缩略图
 */
import { useTranslation } from "react-i18next";
import { Swords, TrendingUp, Star, Zap } from "lucide-react";
import { TankAvatar } from "../TankAvatar";
import EloMiniChart from "./EloMiniChart";
import MiniReplayThumbnail from "./MiniReplayThumbnail";
import QuickActions from "./QuickActions";

interface Props {
  agent: any;
  eloHistory?: { date: string; elo: number }[];
  evolutionStats?: any;
  recentReplay?: any;
}

const TIER_KEY_MAP: Record<string, string> = {
  "化神期": "spiritSevering", "元婴期": "nascentSoul", "金丹期": "goldenCore",
  "筑基期": "foundation", "练气期": "qiCondensation", "凡人": "mortal",
  "Spirit Severing": "spiritSevering", "Nascent Soul": "nascentSoul", "Golden Core": "goldenCore",
  "Foundation": "foundation", "Qi Condensation": "qiCondensation", "Mortal": "mortal",
};
const TIER_EMOJI: Record<string, string> = {
  spiritSevering: "🧘", nascentSoul: "🔮", goldenCore: "⚜️", foundation: "🏗️", qiCondensation: "🌱", mortal: "👤",
};

export default function CockpitOverview({ agent, eloHistory, evolutionStats, recentReplay }: Props) {
  const { t } = useTranslation();
  const total = (agent.wins || 0) + (agent.losses || 0) + (agent.draws || 0);
  const winRate = total > 0 ? Math.round((agent.wins || 0) / total * 100) : 0;
  const tierKey = TIER_KEY_MAP[agent.rank_tier] || "mortal";
  const tierName = (TIER_EMOJI[tierKey] || "") + " " + t(`tier.${tierKey}`);

  return (
    <div className="space-y-4">
      {/* 头部：Agent 名称 + 段位 + 核心数据 */}
      <div className="glass-card p-5">
        <div className="flex items-center gap-3 mb-3">
          {agent.avatar_emoji?.includes("🚜") ? (
            <TankAvatar appearance={{ bodyColor: agent.avatar_color || "#3b82f6", bodyAlt: agent.avatar_color || "#2563eb", treadColor: "#1a1a2e", barrelColor: "#e0e0e0", hasShield: agent.avatar_emoji?.includes("🛡️") || false }} size={40} />
          ) : (
            <span className="text-3xl" style={{ color: agent.avatar_color || "#3b82f6" }}>{agent.avatar_emoji || "🤖"}</span>
          )}
          <div>
            <h3 className="text-xl font-bold">{agent.avatar_name || agent.name}</h3>
            <span className="text-sm text-gray-400">{t("game." + (agent.game || "tank_battle")) || agent.game}</span>
          </div>
        </div>

        {/* 四维数据卡片 */}
        <div className="grid grid-cols-4 gap-3">
          <div className="bg-white/5 rounded-lg p-3 text-center">
            <div className="text-2xl font-bold text-amber-400">{Number(agent.rating) || agent.elo || 1500}</div>
            <div className="text-[10px] text-gray-500">{tierName}</div>
          </div>
          <div className="bg-white/5 rounded-lg p-3 text-center">
            <div className="text-2xl font-bold text-gray-200">{winRate}%</div>
            <div className="text-[10px] text-gray-500">{t("agent.winRate")} ({total} {t("agent.totalMatches_label")})</div>
          </div>
          <div className="bg-white/5 rounded-lg p-3 text-center">
            <div className="text-2xl font-bold text-purple-400">
              {evolutionStats?.evolutionGrade || "-"}
            </div>
            <div className="text-[10px] text-gray-500">{t("agent.evolutionGrade")}</div>
          </div>
          <div className="bg-white/5 rounded-lg p-3 text-center">
            <div className="text-2xl font-bold text-green-400">
              {agent.achievement_count || evolutionStats?.totalAchievements || 0}
            </div>
            <div className="text-[10px] text-gray-500">{t("agent.achievements")}</div>
          </div>
        </div>
      </div>

      {/* ELO 趋势 + 最近回放 */}
      <div className="grid grid-cols-2 gap-4">
        <div className="glass-card p-4">
          <h4 className="text-sm font-bold text-gray-400 mb-2 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5" />
            {t("evolution.eloTrend")}
          </h4>
          <EloMiniChart data={eloHistory || []} />
        </div>
        <div className="glass-card p-4">
          <h4 className="text-sm font-bold text-gray-400 mb-2 flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5" />
            {t("evolution.insight") || "Insight"}
          </h4>
          {evolutionStats?.insight ? (
            <p className="text-xs text-gray-300 leading-relaxed">{evolutionStats.insight}</p>
          ) : (
            <p className="text-xs text-gray-500">{t("app.noData")}</p>
          )}
          {evolutionStats?.recentEloTrend !== undefined && (
            <div className={`mt-2 text-xs font-mono ${evolutionStats.recentEloTrend >= 0 ? "text-green-400" : "text-red-400"}`}>
              {t("evolution.eloTrend")}: {evolutionStats.recentEloTrend >= 0 ? "+" : ""}{evolutionStats.recentEloTrend}
            </div>
          )}
        </div>
      </div>

      {/* 最近对战缩略图 + 快捷操作 */}
      <div className="flex gap-4 items-start">
        <div className="glass-card p-4 flex-shrink-0">
          <h4 className="text-sm font-bold text-gray-400 mb-2">{t("match.replay")}</h4>
          <MiniReplayThumbnail replayData={recentReplay} game={agent.game} />
        </div>
        <div className="glass-card p-4 flex-1">
          <h4 className="text-sm font-bold text-gray-400 mb-3">{t("app.actions")}</h4>
          <QuickActions agentId={agent.id} agentName={agent.name} />
          {evolutionStats && (
            <div className="mt-3 pt-3 border-t border-white/5 text-xs text-gray-500 grid grid-cols-2 gap-1">
              <span>{t("agent.totalVersions")}: {evolutionStats.totalVersions || 0}</span>
              <span>{t("agent.iterationSpeed")}: {evolutionStats.iterationSpeed || 0} {t("agent.versionsPerDay")}</span>
              <span>{t("agent.overallWinRate")}: {evolutionStats.overallWinRate || 0}%</span>
              <span>{t("agent.recentWinRate")}: {evolutionStats.recentWinRate || 0}%</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
