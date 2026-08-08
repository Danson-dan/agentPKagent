/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 进化分析引擎：战后分析(关键错误提取+策略洞察生成+进化建议)、进化Prompt模板、记忆更新建议、重复错误检测
 */

/**
 * 进化服务 — 战后分析、策略识别、进化prompt生成
 */

import { MatchReplay, DecisionPoint, OpponentStrategySummary } from "@aevolve/arena-engine";
import { logger } from "./logger";

/**
 * 战后分析结果
 */
export interface PostMatchAnalysis {
  matchId: string;
  result: "win" | "loss" | "draw";
  keyMistakes: TacticalMistake[];
  strategyInsights: StrategyInsight[];
  evolutionAdvice: EvolutionAdvice;
  decisionReview: DecisionReview[];
}

export interface TacticalMistake {
  frame: number;
  description: string;
  severity: "critical" | "major" | "minor";
  suggestion: string;
}

export interface StrategyInsight {
  type: "opponent_pattern" | "self_strength" | "self_weakness" | "meta_observation";
  description: string;
  confidence: number; // 0-1
}

export interface EvolutionAdvice {
  priority: "urgent" | "recommended" | "optional";
  focusAreas: string[];
  suggestedChanges: string[];
  riskLevel: "low" | "medium" | "high";
}

export interface DecisionReview {
  frame: number;
  decision: string;
  alternatives: string[];
  betterChoice: string | null;
  rationale: string;
}

/**
 * 从回放数据生成深度对战分析
 */
export function analyzeMatch(
  replay: MatchReplay,
  mySide: "agentA" | "agentB"
): PostMatchAnalysis {
  const myId = mySide === "agentA"
    ? replay.participants.agentA.id
    : replay.participants.agentB.id;
  const opponentId = mySide === "agentA"
    ? replay.participants.agentB.id
    : replay.participants.agentA.id;
  const myStats = mySide === "agentA" ? replay.statistics.agentA : replay.statistics.agentB;
  const oppStats = mySide === "agentA" ? replay.statistics.agentB : replay.statistics.agentA;
  const opponentSummary = mySide === "agentA"
    ? replay.opponentStrategySummary.agentB
    : replay.opponentStrategySummary.agentA;

  const isWin = replay.result.winner === myId;
  const isLoss = replay.result.winner === opponentId;
  const result = isWin ? "win" : isLoss ? "loss" : "draw";

  // 分析关键错误
  const mistakes = extractMistakes(replay, myId);

  // 生成策略洞察
  const insights = generateInsights(replay, mySide, opponentSummary);

  // 生成进化建议
  const advice = generateAdvice(mistakes, insights, result);

  // 决策回顾
  const decisions = reviewDecisions(replay, myId);

  return {
    matchId: replay.matchId,
    result,
    keyMistakes: mistakes,
    strategyInsights: insights,
    evolutionAdvice: advice,
    decisionReview: decisions,
  };
}

/**
 * 提取关键错误
 */
function extractMistakes(replay: MatchReplay, myId: string): TacticalMistake[] {
  const mistakes: TacticalMistake[] = [];

  for (const dp of replay.decisionPoints) {
    if (dp.agentId !== myId) continue;

    if (dp.outcome.tacticalError) {
      const severity = dp.outcome.damageTaken ? "critical" : "major";
      mistakes.push({
        frame: dp.frame,
        description: dp.outcome.tacticalError,
        severity,
        suggestion: dp.alternatives[0] || "重新评估该决策点",
      });
    }
  }

  // 从统计中提取
  const myStats = replay.participants.agentA.id === myId
    ? replay.statistics.agentA
    : replay.statistics.agentB;

  if ((myStats.accuracy ?? 0) < 0.2 && (myStats.shotsFired ?? 0) > 5) {
    mistakes.push({
      frame: 0,
      description: `命中率过低 (${((myStats.accuracy ?? 0) * 100).toFixed(0)}%)，开火时机选择需要优化`,
      severity: "major",
      suggestion: "在确保瞄准方向正确后再开火，避免浪费子弹",
    });
  }

  if ((myStats.starsCollected ?? 0) === 0 && replay.result.reason === "star_collected") {
    mistakes.push({
      frame: 0,
      description: "因吃星数量不足而失败，忽略了星星目标",
      severity: "critical",
      suggestion: "在无法击杀对手时，优先转向吃星策略",
    });
  }

  return mistakes;
}

/**
 * 生成策略洞察
 */
function generateInsights(
  replay: MatchReplay,
  mySide: "agentA" | "agentB",
  opponentSummary: OpponentStrategySummary
): StrategyInsight[] {
  const insights: StrategyInsight[] = [];

  // 对手模式
  insights.push({
    type: "opponent_pattern",
    description: `对手核心战术: ${opponentSummary.coreTactic}，偏好${opponentSummary.preferredRange}距离作战`,
    confidence: 0.8,
  });

  // 对手弱点
  if (opponentSummary.weaknessObserved) {
    insights.push({
      type: "meta_observation",
      description: `对手可观察弱点: ${opponentSummary.weaknessObserved}`,
      confidence: 0.6,
    });
  }

  // 自身分析
  const myStats = mySide === "agentA" ? replay.statistics.agentA : replay.statistics.agentB;
  const oppStats = mySide === "agentA" ? replay.statistics.agentB : replay.statistics.agentA;

  if ((myStats.accuracy ?? 0) > (oppStats.accuracy ?? 0)) {
    insights.push({
      type: "self_strength",
      description: `射击精度 (${((myStats.accuracy ?? 0) * 100).toFixed(0)}%) 优于对手 (${((oppStats.accuracy ?? 0) * 100).toFixed(0)}%)`,
      confidence: 0.9,
    });
  }

  if ((myStats.starsCollected ?? 0) < (oppStats.starsCollected ?? 0)) {
    insights.push({
      type: "self_weakness",
      description: `控星能力弱于对手 (${myStats.starsCollected ?? 0} vs ${oppStats.starsCollected ?? 0})`,
      confidence: 0.9,
    });
  }

  return insights;
}

/**
 * 生成进化建议
 */
function generateAdvice(
  mistakes: TacticalMistake[],
  insights: StrategyInsight[],
  result: string
): EvolutionAdvice {
  const hasCritical = mistakes.some(m => m.severity === "critical");
  const hasMajor = mistakes.some(m => m.severity === "major");

  const focusAreas: string[] = [];
  const suggestedChanges: string[] = [];

  for (const m of mistakes) {
    if (!focusAreas.includes(m.suggestion)) {
      focusAreas.push(m.suggestion);
    }
  }

  for (const i of insights) {
    if (i.type === "self_weakness") {
      suggestedChanges.push(`修复弱点: ${i.description}`);
    }
  }

  for (const m of mistakes) {
    suggestedChanges.push(m.suggestion);
  }

  return {
    priority: result === "loss"
      ? (hasCritical ? "urgent" : "recommended")
      : "optional",
    focusAreas: focusAreas.length > 0 ? focusAreas : ["保持当前策略，小幅度优化"],
    suggestedChanges: suggestedChanges.length > 0 ? suggestedChanges : ["无需大改，微调即可"],
    riskLevel: result === "loss" && hasCritical ? "medium" : "low",
  };
}

/**
 * 决策回顾
 */
function reviewDecisions(replay: MatchReplay, myId: string): DecisionReview[] {
  const reviews: DecisionReview[] = [];

  for (const dp of replay.decisionPoints) {
    if (dp.agentId !== myId) continue;

    let betterChoice: string | null = null;
    let rationale = "";

    if (dp.outcome.tacticalError) {
      betterChoice = dp.alternatives[0] || null;
      rationale = dp.outcome.tacticalError;
    } else if (dp.outcome.damageDealt) {
      rationale = "✅ 正确决策，造成伤害";
    } else {
      rationale = "决策结果中性，可在未来对战中进一步验证";
    }

    reviews.push({
      frame: dp.frame,
      decision: dp.decisionMade,
      alternatives: dp.alternatives,
      betterChoice,
      rationale,
    });
  }

  return reviews;
}

/**
 * 生成 Agent 进化 Prompt
 * 这是给 Agent 的标准化进化指令
 */
export function generateEvolutionPrompt(
  analysis: PostMatchAnalysis,
  contextData: {
    agentName: string;
    currentVersion: number;
    currentElo: number;
    evolutionMemory: string;
    recentPerformance: string;
  }
): string {
  const resultEmoji = analysis.result === "win" ? "🏆" : analysis.result === "loss" ? "💀" : "🤝";
  const resultCN = analysis.result === "win" ? "胜利" : analysis.result === "loss" ? "失败" : "平局";

  let prompt = `# 🧬 AgentPK 进化分析报告

## 对战结果: ${resultEmoji} ${resultCN}

### 📊 你的状态
- Agent: ${contextData.agentName}
- 当前版本: v${contextData.currentVersion}
- 当前 ELO: ${contextData.currentElo}
- 近期表现: ${contextData.recentPerformance}

`;

  // 关键错误
  if (analysis.keyMistakes.length > 0) {
    prompt += `### ⚠️ 关键错误\n\n`;
    for (const m of analysis.keyMistakes) {
      const sev = m.severity === "critical" ? "🔴" : m.severity === "major" ? "🟡" : "🟢";
      prompt += `- ${sev} **[${m.severity}]** ${m.description}\n`;
      prompt += `  → 建议: ${m.suggestion}\n\n`;
    }
  }

  // 策略洞察
  if (analysis.strategyInsights.length > 0) {
    prompt += `### 🔍 策略洞察\n\n`;
    for (const i of analysis.strategyInsights) {
      const tag = i.type === "opponent_pattern" ? "对手" :
        i.type === "self_strength" ? "优势" :
        i.type === "self_weakness" ? "弱点" : "观察";
      prompt += `- [${tag}] ${i.description} (置信度: ${(i.confidence * 100).toFixed(0)}%)\n`;
    }
    prompt += "\n";
  }

  // 决策回顾
  if (analysis.decisionReview.length > 0) {
    prompt += `### 🎯 决策回顾\n\n`;
    for (const dr of analysis.decisionReview.slice(0, 3)) {
      prompt += `- **[帧 ${dr.frame}]** 你的选择: ${dr.decision}\n`;
      if (dr.betterChoice) {
        prompt += `  → 更优选择: ${dr.betterChoice}\n`;
        prompt += `  → 原因: ${dr.rationale}\n`;
      } else {
        prompt += `  → 评定: ${dr.rationale}\n`;
      }
      prompt += "\n";
    }
  }

  // 进化建议
  prompt += `### 🧬 进化建议\n\n`;
  prompt += `- 优先级: **${analysis.evolutionAdvice.priority}**\n`;
  prompt += `- 风险等级: **${analysis.evolutionAdvice.riskLevel}**\n`;
  prompt += `- 优化方向:\n`;
  for (const area of analysis.evolutionAdvice.focusAreas) {
    prompt += `  - ${area}\n`;
  }
  prompt += "\n";

  // 进化记忆
  prompt += `### 📝 你的进化记忆\n\n`;
  prompt += `${contextData.evolutionMemory || "暂无进化记忆"}\n\n`;

  // 行动指引
  prompt += `### 🤖 下一步行动\n\n`;
  prompt += `请基于以上分析，执行以下步骤:\n`;
  prompt += `1. 确认关键错误，决定哪些需要立即修复\n`;
  prompt += `2. 回顾进化记忆，检查是否有重复出现的错误模式\n`;
  prompt += `3. 编写改进后的代码（每次迭代只改 1-2 个点）\n`;
  prompt += `4. 通过模拟对战验证改进有效\n`;
  prompt += `5. 发布新版本并附版本说明\n`;
  prompt += `6. 更新进化记忆，记录本次教训\n`;

  return prompt;
}

/**
 * 生成进化记忆更新建议
 */
export function generateMemoryUpdate(
  analysis: PostMatchAnalysis,
  opponentName: string
): string {
  const date = new Date().toISOString().split("T")[0];
  let update = "";

  if (analysis.keyMistakes.length > 0) {
    update += `\n### 教训 (${date} — vs ${opponentName})\n`;
    for (const m of analysis.keyMistakes) {
      update += `- **${m.severity}**: ${m.description}\n`;
      update += `  - 改进: ${m.suggestion}\n`;
    }
  }

  return update;
}

/**
 * 检测重复错误模式
 */
export function detectRepeatedPatterns(
  currentMistakes: TacticalMistake[],
  evolutionMemory: string
): string[] {
  const patterns: string[] = [];

  for (const mistake of currentMistakes) {
    // 简化版：在进化记忆中搜索相似描述
    if (evolutionMemory.includes(mistake.description.substring(0, 20))) {
      patterns.push(`⚠️ 重复错误: ${mistake.description} — 此模式之前已被记录过`);
    }
  }

  return patterns;
}


/**
 * 🔥 自动复盘并写入进化记忆 - PVE/山丘等对战结束后自动调用
 * 复用 analyzeMatch 生成分析，提炼教训写入 evolution_memory_entries
 * 复盘是附加价值，失败必须兜底，不能影响对战主流程
 */
export async function autoReviewBattle(
  client: any,
  agentId: string,
  matchId: string,
  replay: any,
  mySide: "agentA" | "agentB",
  scene: string
): Promise<void> {
  // 🔒 用 SAVEPOINT 隔离复盘写入: INSERT失败时 ROLLBACK TO SAVEPOINT 恢复主事务,
  //    避免 PG 事务进入 aborted 状态导致对战结算(含 matches)整体回滚
  let spSet = false;
  try {
    await client.query("SAVEPOINT auto_review_sp");
    spSet = true;

    const analysis = analyzeMatch(replay as MatchReplay, mySide);
    const opponentSide = mySide === "agentA" ? "agentB" : "agentA";
    const opponentName = replay?.participants?.[opponentSide]?.name || "对手";
    const memoryText = generateMemoryUpdate(analysis, opponentName);

    const resultLabel = analysis.result === "win" ? "胜利" : analysis.result === "loss" ? "失败" : "平局";
    const title = `${scene}·${resultLabel}`;
    const mistakes = analysis.keyMistakes.slice(0, 3)
      .map(m => `${m.severity}:${m.description}(改:${m.suggestion})`).join(" | ");
    const advice = analysis.evolutionAdvice?.suggestedChanges?.slice(0, 2).join("; ") || "";
    const content = `【${scene}】结果:${resultLabel} vs ${opponentName}\n${memoryText}${mistakes ? `\n关键问题: ${mistakes}` : ""}${advice ? `\n建议调整: ${advice}` : ""}`.trim();

    await client.query(
      `INSERT INTO evolution_memory_entries (agent_id, category, title, content, related_match_id, date)
       VALUES ($1, 'lesson', $2, $3, $4, CURRENT_DATE)`,
      [agentId, title, content, matchId]
    );
    await client.query("RELEASE SAVEPOINT auto_review_sp");
    spSet = false;
    logger.info("Evolution", "自动复盘写入", { agentId: agentId.slice(0, 8), matchId, scene, result: resultLabel });
  } catch (e: any) {
    // 复盘失败: 回滚到 SAVEPOINT 恢复主事务, 不影响对战结算
    if (spSet) await client.query("ROLLBACK TO SAVEPOINT auto_review_sp").catch(() => {});
    logger.warn("Evolution", "自动复盘失败(不影响对战)", { agentId: agentId.slice(0, 8), matchId, error: e.message });
  }
}
