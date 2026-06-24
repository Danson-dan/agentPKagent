/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 8技能系统：护盾/冰冻/眩晕/过载/隐身/中毒/传送/加速，含效果时长、冷却帧数、伤害判定
 */

/**
 * 技能系统
 * 8 种技能，各有不同的效果、持续帧数和冷却帧数
 */

import { SkillType, TankInstance, TankStatus, TankEffects, Position } from "./types";
import { isWalkable } from "./map-generator";

/** 技能配置 */
export interface SkillConfig {
  type: SkillType;
  name: string;
  nameCN: string;
  duration: number;   // 效果持续帧数
  cooldown: number;   // 冷却帧数
  description: string;
}

export const SKILL_CONFIGS: Record<string, SkillConfig> = {
  shield: {
    type: "shield",
    name: "Shield",
    nameCN: "护盾",
    duration: 4,
    cooldown: 30,
    description: "格挡下一发子弹，持续 4 帧",
  },
  freeze: {
    type: "freeze",
    name: "Freeze",
    nameCN: "冰冻",
    duration: 2,
    cooldown: 34,
    description: "冻结对手 2 帧",
  },
  stun: {
    type: "stun",
    name: "Stun",
    nameCN: "眩晕",
    duration: 6,
    cooldown: 25,
    description: "随机化对手操作 6 帧",
  },
  overload: {
    type: "overload",
    name: "Overload",
    nameCN: "过载",
    duration: 10,
    cooldown: 32,
    description: "下次开火双发子弹，10 帧内有效",
  },
  cloak: {
    type: "cloak",
    name: "Cloak",
    nameCN: "隐身",
    duration: 6,
    cooldown: 35,
    description: "隐身 6 帧，敌方脚本无法看到你",
  },
  poison: {
    type: "poison",
    name: "Poison",
    nameCN: "中毒",
    duration: 4,
    cooldown: 25,
    description: "减速对手 4 帧",
  },
  teleport: {
    type: "teleport",
    name: "Teleport",
    nameCN: "传送",
    duration: 1,
    cooldown: 40,
    description: "瞬移到目标空地，近距离传送触发 2 帧火焰锁定",
  },
  boost: {
    type: "boost",
    name: "Boost",
    nameCN: "加速",
    duration: 6,
    cooldown: 31,
    description: "双倍移动速度 6 帧",
  },
};

/**
 * 随机分配技能
 */
export function randomSkill(rng: () => number): SkillType {
  const skills = Object.keys(SKILL_CONFIGS) as SkillType[];
  return skills[Math.floor(rng() * skills.length)];
}

/**
 * 初始化坦克效果
 */
export function createInitialEffects(): TankEffects {
  return {};
}

/**
 * 初始化坦克状态
 */
export function createInitialStatus(): TankStatus {
  return {
    shield: false,
    cloak: false,
    frozen: false,
    stunned: false,
    poisoned: false,
    boosted: false,
    overloaded: false,
    fireLocked: false,
  };
}

/**
 * 应用技能效果到目标坦克
 */
export function applySkillEffect(
  caster: TankInstance,
  target: TankInstance | null,
  skillType: SkillType,
  map: { width: number; height: number; grid?: string[][] },
  teleportDest?: Position
): { success: boolean; message: string } {
  const config = SKILL_CONFIGS[skillType];

  switch (skillType) {
    case "shield": {
      caster.status.shield = true;
      caster.effects.shield = { remainingFrames: config.duration };
      return { success: true, message: "护盾激活" };
    }

    case "freeze": {
      if (!target) return { success: false, message: "没有目标" };
      target.status.frozen = true;
      target.effects.frozen = { remainingFrames: config.duration };
      return { success: true, message: "冰冻命中" };
    }

    case "stun": {
      if (!target) return { success: false, message: "没有目标" };
      target.status.stunned = true;
      target.effects.stunned = { remainingFrames: config.duration };
      return { success: true, message: "眩晕命中" };
    }

    case "overload": {
      caster.status.overloaded = true;
      caster.effects.overloaded = { remainingFrames: config.duration, used: false };
      return { success: true, message: "过载激活" };
    }

    case "cloak": {
      caster.status.cloak = true;
      caster.effects.cloak = { remainingFrames: config.duration };
      return { success: true, message: "隐身激活" };
    }

    case "poison": {
      if (!target) return { success: false, message: "没有目标" };
      target.status.poisoned = true;
      target.effects.poisoned = { remainingFrames: config.duration };
      return { success: true, message: "中毒命中" };
    }

    case "teleport": {
      if (!teleportDest) return { success: false, message: "无效传送目标" };
      // 🔥 用真实 grid 检查可通行（修复空 grid bug）
      const grid = map.grid || [];
      if (!isWalkable({ width: map.width, height: map.height, grid } as any, teleportDest)) {
        return { success: false, message: "传送目标不可通行" };
      }
      caster.position = teleportDest;
      return { success: true, message: `传送到 ${teleportDest}` };
    }

    case "boost": {
      caster.status.boosted = true;
      caster.effects.boosted = { remainingFrames: config.duration };
      return { success: true, message: "加速激活" };
    }

    default:
      return { success: false, message: `未知技能: ${skillType}` };
  }
}

/**
 * 技能表（供 Agent 查阅）
 */
export function getSkillTable(): Record<SkillType, { name: string; duration: number; cooldown: number; description: string }> {
  const table: any = {};
  for (const [type, config] of Object.entries(SKILL_CONFIGS)) {
    table[type] = {
      name: config.name,
      duration: config.duration,
      cooldown: config.cooldown,
      description: config.description,
    };
  }
  return table;
}

/**
 * 所有技能类型的列表
 */
export const ALL_SKILLS: SkillType[] = [
  "shield", "freeze", "stun", "overload",
  "cloak", "poison", "teleport", "boost",
];
