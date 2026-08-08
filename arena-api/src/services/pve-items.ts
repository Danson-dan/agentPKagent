/**
 * @Author: Danson zheng
 * @Date: 2026-08-08
 * @Description: PVE 道具定义与掉落/效果应用（从 pve.ts 拆分，纯函数）
 */

/** 随机道具 — 带实际战斗效果 */
const ITEM_DEFS: Record<string, { name: string; desc: string; skill?: string; stars?: number }> = {
  stars3:    { name: "⭐ 星星x3",  desc: "开局额外获得3颗星", stars: 3 },
  shield:    { name: "🛡️ 临时护盾", desc: "本场技能变为护盾", skill: "shield" },
  boost:     { name: "⚡ 速度加成", desc: "本场技能变为加速", skill: "boost" },
  overload:  { name: "💥 子弹强化", desc: "本场技能变为过载", skill: "overload" },
  poison:    { name: "☠️ 毒药涂装", desc: "本场技能变为毒药", skill: "poison" },
  cloak:     { name: "🫥 隐身斗篷", desc: "本场技能变为隐身", skill: "cloak" },
  stun:      { name: "⚡ 眩晕手雷", desc: "本场技能变为眩晕", skill: "stun" },
  teleport:  { name: "🌀 传送信标", desc: "本场技能变为传送", skill: "teleport" },
  freeze:    { name: "❄️ 冰冻射线", desc: "本场技能变为冰冻", skill: "freeze" },
  double:    { name: "💰 双倍积分", desc: "本层得分翻倍", stars: 0 },
  mystery:   { name: "🎁 神秘宝箱", desc: "随机获得一个强力道具", skill: "random" },
};
const ITEM_KEYS = Object.keys(ITEM_DEFS);
const RARE_ITEM_KEYS = ["overload","poison","stun","teleport","freeze","mystery"]; // 稀有道具池
const COMMON_ITEM_KEYS = ["stars3","shield","boost","cloak","double"];

/** 按层数掉落道具：高层更大概率出稀有 */
export function rollItem(level: number): { key: string; name: string; desc: string; skill?: string; stars?: number } {
  const rareChance = Math.min(0.15 + level * 0.08, 0.75); // L1:23% → L10:95%
  const pool = Math.random() < rareChance ? RARE_ITEM_KEYS : COMMON_ITEM_KEYS;
  const key = pool[Math.floor(Math.random() * pool.length)];
  if (key === "mystery") {
    const allExceptMystery = ITEM_KEYS.filter(k => k !== "mystery");
    const realKey = allExceptMystery[Math.floor(Math.random() * allExceptMystery.length)];
    return { key, ...ITEM_DEFS[realKey], name: "🎁 神秘宝箱→" + ITEM_DEFS[realKey].name };
  }
  return { key, ...ITEM_DEFS[key] };
}

/** 应用道具效果到战斗配置 */
export function applyItemBuffs(agentSkill: string, items: any[]): { skill: string; starBonus: number } {
  let skill = agentSkill;
  let starBonus = 0;
  // 使用最后一个有效的技能道具
  for (const item of (items || [])) {
    if (typeof item === "string") continue; // 跳过旧版本纯字符串道具
    if (item.skill && item.skill !== "random") skill = item.skill;
    if (item.stars) starBonus += item.stars;
  }
  return { skill, starBonus };
}
