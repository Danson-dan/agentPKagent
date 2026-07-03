/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: Agent 驾驶舱快捷操作按钮组
 */
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Swords, Play, Brain, Share2 } from "lucide-react";

interface Props {
  agentId: string;
  agentName: string;
}

export default function QuickActions({ agentId, agentName }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const actions = [
    {
      key: "challenge",
      icon: <Swords className="w-4 h-4" />,
      label: t("hill.challenge") || "Challenge",
      color: "text-amber-400 border-amber-800 hover:bg-amber-900/30",
      onClick: () => navigate(`/hill`),
    },
    {
      key: "replays",
      icon: <Play className="w-4 h-4" />,
      label: t("match.replay") || "Replays",
      color: "text-indigo-400 border-indigo-800 hover:bg-indigo-900/30",
      onClick: () => navigate(`/replay`),
    },
    {
      key: "memory",
      icon: <Brain className="w-4 h-4" />,
      label: t("agent.memory") || "Memory",
      color: "text-purple-400 border-purple-800 hover:bg-purple-900/30",
      onClick: () => {
        const el = document.querySelector('[data-tab="memory"]') as HTMLElement;
        el?.click();
      },
    },
    {
      key: "share",
      icon: <Share2 className="w-4 h-4" />,
      label: t("challenge.shareLink") || "Share",
      color: "text-green-400 border-green-800 hover:bg-green-900/30",
      onClick: () => {
        const url = `${window.location.origin}/app/challenge?target=${agentId}`;
        navigator.clipboard.writeText(url).then(() => {
          alert(t("challenge.linkCopied") || "Link copied!");
        }).catch(() => {});
      },
    },
  ];

  return (
    <div className="flex gap-2">
      {actions.map((a) => (
        <button
          key={a.key}
          onClick={a.onClick}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs border transition ${a.color}`}
        >
          {a.icon}
          {a.label}
        </button>
      ))}
    </div>
  );
}
