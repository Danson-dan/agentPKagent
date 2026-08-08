/**
 * @Author: Danson zheng
 * @Date: 2026-08-08
 * @Description: 流派检测器单元测试 - detectStyle 四大流派识别、getStyleCounterBonus 克制系数(0.8/1.0/1.5)、
 *   styleName 中文名。纯函数测试，无需 DB/服务，用 `npx vitest run tests/style-detector.test.ts` 单跑。
 */
import { describe, it, expect } from "vitest";
import { detectStyle, getStyleCounterBonus, styleName, AgentStyle } from "../src/services/style-detector";

/** detectStyle 入参形状(StyleInput 未导出，此处用结构等价对象) */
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

const baseInput: StyleInput = {
  winner: true,
  resultReason: "combat_kill",
  durationFrames: 100,
  stars: 0,
  enemyStars: 0,
  shots: 0,
  hits: 0,
  moves: 0,
  turns: 0,
  maxFrames: 100,
};

describe("detectStyle", () => {
  it("吃星流: 高移动+低射击+高星数", () => {
    // moveRatio=0.4>0.3, shotRatio=0.1<0.15, stars=3
    const input: StyleInput = { ...baseInput, moves: 40, shots: 10, stars: 3, resultReason: "star_collected" };
    expect(detectStyle(input)).toBe("star_rush");
  });

  it("击杀流: 高射击+高命中+击杀获胜", () => {
    // shotRatio=0.3>0.2, accuracy=0.5>0.3, resultReason=combat_kill
    const input: StyleInput = { ...baseInput, moves: 10, shots: 30, hits: 15, resultReason: "combat_kill" };
    expect(detectStyle(input)).toBe("aggro");
  });

  it("蹲星流: 低移动+中高射击+中等命中", () => {
    // moveRatio=0.1<0.2, shotRatio=0.2>0.1, accuracy=0.25>0.2, 非 combat_kill 避开 aggro
    const input: StyleInput = { ...baseInput, moves: 10, shots: 20, hits: 5, resultReason: "star_collected" };
    expect(detectStyle(input)).toBe("camper");
  });

  it("拉扯流: 高转向+低命中+长对局", () => {
    // turnRatio=0.125>0.1, accuracy=0.15<0.3, durationFrames=80>maxFrames*0.7=70
    const input: StyleInput = {
      ...baseInput, moves: 10, turns: 12, shots: 20, hits: 3,
      durationFrames: 80, maxFrames: 100, resultReason: "star_collected",
    };
    expect(detectStyle(input)).toBe("kiter");
  });

  it("后备规则: 高星数(>=4)即使其他不匹配也归吃星流", () => {
    const input: StyleInput = { ...baseInput, stars: 5, moves: 0, shots: 0, resultReason: "star_collected" };
    expect(detectStyle(input)).toBe("star_rush");
  });

  it("无法归类时返回 unknown", () => {
    // 全 0 数据，不满足任何流派条件，stars<4，非 combat_kill
    const input: StyleInput = { ...baseInput, resultReason: "timeout" };
    expect(detectStyle(input)).toBe("unknown");
  });
});

describe("getStyleCounterBonus", () => {
  it("我克敌 -> 0.8(预期会赢，赢了少加)", () => {
    // COUNTER_MAP: star_rush 克 camper
    expect(getStyleCounterBonus("star_rush", "camper")).toBe(0.8);
    // camper 克 kiter
    expect(getStyleCounterBonus("camper", "kiter")).toBe(0.8);
    // kiter 克 aggro
    expect(getStyleCounterBonus("kiter", "aggro")).toBe(0.8);
    // aggro 克 star_rush
    expect(getStyleCounterBonus("aggro", "star_rush")).toBe(0.8);
  });

  it("敌克我 -> 1.5(以弱胜强，赢了多加)", () => {
    expect(getStyleCounterBonus("camper", "star_rush")).toBe(1.5);
    expect(getStyleCounterBonus("kiter", "camper")).toBe(1.5);
    expect(getStyleCounterBonus("aggro", "kiter")).toBe(1.5);
    expect(getStyleCounterBonus("star_rush", "aggro")).toBe(1.5);
  });

  it("中立流派对决 -> 1.0", () => {
    // 同流派或非克制关系
    expect(getStyleCounterBonus("star_rush", "star_rush")).toBe(1.0);
    expect(getStyleCounterBonus("star_rush", "kiter")).toBe(1.0);
    expect(getStyleCounterBonus("camper", "aggro")).toBe(1.0);
  });

  it("任一方 unknown -> 1.0", () => {
    expect(getStyleCounterBonus("unknown", "aggro")).toBe(1.0);
    expect(getStyleCounterBonus("aggro", "unknown")).toBe(1.0);
    expect(getStyleCounterBonus("unknown", "unknown")).toBe(1.0);
  });
});

describe("styleName", () => {
  it("应返回对应中文名", () => {
    expect(styleName("star_rush")).toBe("⭐ 吃星流");
    expect(styleName("aggro")).toBe("⚔️ 击杀流");
    expect(styleName("camper")).toBe("🪤 蹲星流");
    expect(styleName("kiter")).toBe("🎯 拉扯流");
    expect(styleName("unknown")).toBe("❓ 未定型");
  });
});
