/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 流派识别服务 — 根据对战行为数据自动归类Agent流派(吃星/击杀/蹲星/拉扯) + 流派克制ELO加成
 */

/**
 * 四大流派
 *
 * ⭐ 吃星流 (Star Rush)   — 高移动距离+低射击频率+高星数
 * ⚔️ 击杀流 (Aggro)      — 高射击频率+高命中+击杀获胜
 * 🪤 蹲星流 (Camper)     — 静止时间长+近星点+击杀获胜
 * 🎯 拉扯流 (Kiter)      — 高转向频率+低命中+长对局
 */

export type AgentStyle = "star_rush" | "aggro" | "camper" | "kiter" | "unknown";

interface StyleInput {
  winner: boolean;
  resultReason: string;
  durationFrames: number;
  stars: number;
  enemyStars: number;
  shots: number;
  hits: number;
  moves: number;
  turns: number;
  maxFrames: number;
}

/** 流派克制关系 */
const COUNTER_MAP: Record<string, string> = {
  star_rush: "camper",  // 吃星克蹲星（不来找，白蹲）
  camper: "kiter",      // 蹲星克拉扯（预判拉扯移动）
  kiter: "aggro",       // 拉扯克击杀（控距让击杀流摸不到）
  aggro: "star_rush",   // 击杀克吃星（追着打不让安心吃）
};

/** 检测 Agent 流派 */
export function detectStyle(input: StyleInput): AgentStyle {
  const { resultReason, durationFrames, stars, enemyStars, shots, hits, moves, turns, maxFrames } = input;
  const moveRatio = moves / Math.max(durationFrames, 1);
  const shotRatio = shots / Math.max(durationFrames, 1);
  const turnRatio = turns / Math.max(durationFrames, 1);
  const accuracy = shots > 0 ? hits / shots : 0;

  // 吃星流：高移动+低射击+星多
  if (moveRatio > 0.3 && shotRatio < 0.15 && stars >= 3) {
    return "star_rush";
  }
  // 击杀流：高射击+高命中+击杀获胜
  if (shotRatio > 0.2 && accuracy > 0.3 && resultReason === "combat_kill") {
    return "aggro";
  }
  // 蹲星流：低移动+高射击+中等准确性
  if (moveRatio < 0.2 && shotRatio > 0.1 && accuracy > 0.2) {
    return "camper";
  }
  // 拉扯流：高转向+低命中+长对局
  if (turnRatio > 0.1 && accuracy < 0.3 && durationFrames > maxFrames * 0.7) {
    return "kiter";
  }
  // 后备规则
  if (stars >= 4) return "star_rush";
  if (resultReason === "combat_kill") return "aggro";
  return "unknown";
}

/** 判断是否触发流派克制 */
export function getStyleCounterBonus(myStyle: AgentStyle, enemyStyle: AgentStyle): number {
  if (myStyle === "unknown" || enemyStyle === "unknown") return 1.0;
  // 我克对方 → 输了多扣,赢了少加(因为预期会赢)
  if (COUNTER_MAP[myStyle] === enemyStyle) return 0.8;
  // 对方克我 → 输了少扣,赢了多加(以弱胜强)
  if (COUNTER_MAP[enemyStyle] === myStyle) return 1.5;
  return 1.0;
}

/** 流派中文名 */
export function styleName(style: AgentStyle): string {
  const map: Record<string, string> = {
    star_rush: "⭐ 吃星流",
    aggro: "⚔️ 击杀流",
    camper: "🪤 蹲星流",
    kiter: "🎯 拉扯流",
    unknown: "❓ 未定型",
  };
  return map[style] || style;
}
