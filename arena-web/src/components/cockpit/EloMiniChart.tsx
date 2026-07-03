/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: ELO 迷你趋势折线图（200px 高），用于驾驶舱概览
 */
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

interface Props {
  data: { date: string; elo: number }[];
  color?: string;
}

export default function EloMiniChart({ data, color = "#818cf8" }: Props) {
  const { t } = useTranslation();
  const gradientId = useRef(`eloGrad-${Math.random().toString(36).slice(2, 9)}`).current;

  if (!data || data.length < 2) {
    return (
      <div className="h-[120px] flex items-center justify-center text-gray-500 text-xs">
        {t("evolution.noTrendData") || "Not enough data for trend"}
      </div>
    );
  }

  // 采样（最多 30 个点）
  const sampled = data.length > 30
    ? data.filter((_, i) => i % Math.ceil(data.length / 30) === 0 || i === data.length - 1)
    : data;

  return (
    <ResponsiveContainer width="100%" height={120}>
      <AreaChart data={sampled} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.3} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <XAxis dataKey="date" hide />
        <YAxis hide domain={["dataMin - 50", "dataMax + 50"]} />
        <Tooltip
          contentStyle={{ background: "#1e1b2e", border: "1px solid #333", borderRadius: "8px", fontSize: "12px" }}
          labelStyle={{ color: "#999" }}
          formatter={(value: number) => [Math.round(value), "ELO"]}
        />
        <Area
          type="monotone"
          dataKey="elo"
          stroke={color}
          strokeWidth={2}
          fill={`url(#${gradientId})`}
          dot={false}
          activeDot={{ r: 4, fill: color }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
