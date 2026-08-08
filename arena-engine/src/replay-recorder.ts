/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 回放录制器：生成Agent友好的对战回放JSON、决策点标注、统计数据汇总、对战摘要
 */

/**
 * 回放录制器
 * 将 MatchReplay 序列化为 Agent 友好的 JSON 格式
 */

import { MatchReplay, DecisionPoint, OpponentStrategySummary, AgentStatistics, FrameSnapshot, TimelineEvent } from "./types";

/**
 * Agent 优化版回放数据格式
 * 精简了 Agent 不需要的原始逐帧数据，
 * 重点突出决策点和统计数据
 */
export interface AgentReplay {
  matchId: string;
  game: string;
  playedAt: string;
  durationFrames: number;
  result: {
    winner: string | null;
    loser: string | null;
    reason: string;
    yourResult: "win" | "loss" | "draw";
    eloChange: number;
  };
  statistics: AgentStatistics;
  opponentStatistics: AgentStatistics;
  decisionPoints: DecisionPoint[];
  opponentStrategySummary: OpponentStrategySummary;
  keyTimeline: TimelineEvent[];
  timeline: TimelineEvent[];         // 🔥 完整时间线（前端回放用）
  speakMessages: any[];             // 🔥 Agent喊话消息
  snapshots: any[];
  map: any;
  participants: any;
}

/**
 * 将完整回放转换为 Agent 视角的优化回放
 */
export function buildAgentReplay(
  replay: MatchReplay,
  agentSide: "agentA" | "agentB"
): AgentReplay {
  const isA = agentSide === "agentA";
  const yourStats = isA ? replay.statistics.agentA : replay.statistics.agentB;
  const opponentStats = isA ? replay.statistics.agentB : replay.statistics.agentA;
  const yourId = isA ? replay.participants.agentA.id : replay.participants.agentB.id;

  const yourResult = replay.result.winner === null
    ? "draw"
    : replay.result.winner === yourId
      ? "win"
      : "loss";

  const eloChange = isA ? replay.eloChanges.agentA : replay.eloChanges.agentB;

  // 只保留与你相关的决策点
  const yourDecisions = replay.decisionPoints.filter(
    dp => dp.agentId === yourId
  );

  // 关键时间线（筛选与你相关的事件）
  const keyTimeline = replay.timeline.filter(
    e => e.event === "match_start"
      || e.event === "match_end"
      || e.event === "star_spawned"
      || e.event === "star_collected"
      || (e as any).agent === yourId
      || (e as any).target === yourId
  );

  return {
    matchId: replay.matchId,
    game: replay.game,
    playedAt: replay.playedAt,
    durationFrames: replay.durationFrames,
    result: {
      winner: replay.result.winner,
      loser: replay.result.loser,
      reason: replay.result.reason,
      yourResult,
      eloChange,
    },
    statistics: yourStats,
    opponentStatistics: opponentStats,
    decisionPoints: yourDecisions,
    opponentStrategySummary: isA
      ? replay.opponentStrategySummary.agentB
      : replay.opponentStrategySummary.agentA,
    keyTimeline,
    timeline: replay.timeline,           // 🔥 完整时间线（双方所有事件，前端回放用）
    speakMessages: replay.speakMessages || [],  // 🔥 Agent喊话
    snapshots: replay.snapshots || [],
    map: replay.map,
    // 🔥 将 statistics 嵌入 participants，前端直接从 participants.agentX.statistics 读取
    participants: {
      agentA: { ...replay.participants.agentA, statistics: replay.statistics.agentA },
      agentB: { ...replay.participants.agentB, statistics: replay.statistics.agentB },
    },
  };
}

/**
 * 生成对战摘要（简短文字描述）
 */
export function generateMatchSummary(replay: AgentReplay): string {
  const lines: string[] = [];

  lines.push(`## 对战摘要 — ${replay.matchId}`);
  lines.push("");
  lines.push(`- **结果**: ${replay.result.yourResult === "win" ? "🏆 胜利" : replay.result.yourResult === "loss" ? "💀 失败" : "🤝 平局"}`);
  lines.push(`- **原因**: ${translateReason(replay.result.reason)}`);
  lines.push(`- **时长**: ${replay.durationFrames} 帧`);
  lines.push(`- **ELO 变化**: ${replay.result.eloChange > 0 ? "+" : ""}${replay.result.eloChange}`);
  lines.push("");
  lines.push("### 你的数据");
  lines.push(`- 开火: ${replay.statistics.shotsFired ?? 0} 次, 命中: ${replay.statistics.shotsHit ?? 0} 次, 命中率: ${((replay.statistics.accuracy ?? 0) * 100).toFixed(0)}%`);
  lines.push(`- 吃星: ${replay.statistics.starsCollected ?? 0} 颗`);
  lines.push(`- 技能使用: ${Object.entries(replay.statistics.skillsUsed ?? {}).map(([k, v]) => `${k}(${v})`).join(", ") || "无"}`);
  lines.push("");
  lines.push("### 对手策略");
  lines.push(`- 核心战术: ${replay.opponentStrategySummary.coreTactic}`);
  lines.push(`- 偏好距离: ${replay.opponentStrategySummary.preferredRange}`);
  lines.push(`- 观察弱点: ${replay.opponentStrategySummary.weaknessObserved}`);
  lines.push("");

  if (replay.decisionPoints.length > 0) {
    lines.push("### 关键决策点");
    for (const dp of replay.decisionPoints) {
      lines.push(`- **[帧 ${dp.frame}]** ${dp.type}: ${dp.context}`);
      lines.push(`  - 你的选择: ${dp.decisionMade}`);
      lines.push(`  - 结果: ${dp.outcome.description}`);
      if (dp.outcome.tacticalError) {
        lines.push(`  - ⚠️ 战术错误: ${dp.outcome.tacticalError}`);
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}

function translateReason(reason: string): string {
  const map: Record<string, string> = {
    combat_kill: "战斗击杀",
    star_collected: "吃星获胜",
    crash: "对手崩溃",
    timeout: "对手超时",
    error: "对手代码错误",
  };
  return map[reason] || reason;
}
