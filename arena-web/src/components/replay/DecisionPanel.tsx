/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: 战术复盘面板 — 在回放中显示 Agent 的决策过程（看到了什么、决定了什么、结果如何）
 */
import { useTranslation } from "react-i18next";
import { Eye, Target, AlertTriangle, CheckCircle, XCircle, Lightbulb } from "lucide-react";

interface DecisionPoint {
  frame: number;
  agentId: string;
  type: string;
  context: string;
  decisionMade: string;
  alternatives: string[];
  outcome: {
    description: string;
    damageTaken?: boolean;
    damageDealt?: boolean;
    starCollected?: boolean;
    tacticalError?: string;
  };
}

interface Props {
  decisions: DecisionPoint[];
  currentFrame: number;
  agentAName: string;
  agentBName: string;
  agentAId?: string;
}

const TYPE_ICONS: Record<string, string> = {
  enemy_disappeared: "👻",
  enemy_appeared: "👁️",
  skill_opportunity: "⚡",
  path_fork: "🔀",
  low_hp: "💔",
  star_spawned: "⭐",
  enemy_skill_used: "🛡️",
};

export default function DecisionPanel({ decisions, currentFrame, agentAName, agentBName, agentAId }: Props) {
  const { t } = useTranslation();
  if (!decisions || decisions.length === 0) return null;

  // 找到当前帧附近最近的决策点（±10帧内）
  let closest: DecisionPoint | null = null;
  let closestDist = Infinity;
  for (const d of decisions) {
    const dist = Math.abs(d.frame - currentFrame);
    if (dist < 10 && dist < closestDist) {
      closest = d;
      closestDist = dist;
    }
  }

  if (!closest) return null;

  const isAgentA = closest.agentId === agentAId;
  const agentName = isAgentA ? agentAName : agentBName;
  const decisionColor = isAgentA ? "border-blue-500/50" : "border-red-500/50";

  return (
    <div className={`glass-card p-4 border-l-4 ${decisionColor} animate-in fade-in`}>
      {/* 头部 */}
      <div className="flex items-center gap-2 mb-3">
        <Lightbulb className="w-4 h-4 text-yellow-400" />
        <span className="text-sm font-bold text-gray-300">
          {t("replay.decisionAt", { frame: closest.frame, agent: agentName })}
        </span>
      </div>

      {/* 三列布局 */}
      <div className="grid grid-cols-3 gap-3 text-xs">
        {/* 看到了什么 */}
        <div className="bg-white/5 rounded-lg p-3">
          <div className="flex items-center gap-1.5 text-gray-500 mb-2">
            <Eye className="w-3 h-3" />
            <span>{t("replay.saw")}</span>
          </div>
          <div className="text-gray-300 leading-relaxed">
            <span className="text-gray-500">{TYPE_ICONS[closest.type] || "❓"} </span>
            {closest.context}
          </div>
        </div>

        {/* 决定了什么 */}
        <div className="bg-white/5 rounded-lg p-3">
          <div className="flex items-center gap-1.5 text-gray-500 mb-2">
            <Target className="w-3 h-3" />
            <span>{t("replay.decided")}</span>
          </div>
          <div className="text-indigo-300 leading-relaxed">{closest.decisionMade}</div>
          {closest.alternatives.length > 0 && (
            <div className="mt-2 pt-2 border-t border-white/5">
              <span className="text-gray-600">{t("replay.alternatives")}: </span>
              {closest.alternatives.map((a, i) => (
                <span key={i} className="text-gray-500">{(i > 0 ? " / " : "") + a}</span>
              ))}
            </div>
          )}
        </div>

        {/* 结果 */}
        <div className="bg-white/5 rounded-lg p-3">
          <div className="flex items-center gap-1.5 text-gray-500 mb-2">
            {closest.outcome.tacticalError ? <XCircle className="w-3 h-3 text-red-400" /> : <CheckCircle className="w-3 h-3 text-green-400" />}
            <span>{t("replay.outcome")}</span>
          </div>
          <div className="text-gray-300 leading-relaxed">{closest.outcome.description}</div>
          <div className="flex gap-2 mt-2">
            {closest.outcome.damageDealt && <span className="text-green-400 text-[10px]">💥 Damage dealt</span>}
            {closest.outcome.damageTaken && <span className="text-red-400 text-[10px]">🤕 Damage taken</span>}
            {closest.outcome.starCollected && <span className="text-yellow-400 text-[10px]">⭐ Star collected</span>}
            {closest.outcome.tacticalError && (
              <span className="text-red-400 text-[10px]">
                <AlertTriangle className="w-2.5 h-2.5 inline mr-0.5" />
                {closest.outcome.tacticalError}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
