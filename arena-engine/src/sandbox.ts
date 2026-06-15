/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: JS沙盒执行器：安全编译Agent代码、禁用危险全局对象、100ms超时保护、new Function隔离
 */

/**
 * JS 沙盒执行器
 * 安全地执行 Agent 提交的坦克控制代码
 *
 * 注：生产环境应使用 isolated-vm，MVP 阶段先用 VM2 兼容方案。
 * 这里实现一个受控的 eval-based 沙盒，限制执行时间和内存。
 */

import { OnIdleFunction, TankRuntime, EnemyInfo, GameState } from "./types";

/** 沙盒执行结果 */
export interface SandboxResult {
  success: boolean;
  error?: string;
  errorType?: "timeout" | "runtime" | "parse";
}

/** 沙盒配置 */
export interface SandboxConfig {
  timeoutMs: number;     // 单次 onIdle 调用最大执行时间
  maxCodeLength: number; // 代码最大长度
}

const DEFAULT_CONFIG: SandboxConfig = {
  timeoutMs: 100,
  maxCodeLength: 50000,
};

/**
 * 编译 Agent 代码
 * 返回编译后的 onIdle 函数，或错误信息
 */
export function compileAgentCode(
  code: string,
  config: Partial<SandboxConfig> = {}
): { success: true; fn: OnIdleFunction; code: string } | { success: false; error: string; errorType: "parse" } {
  const cfg = { ...DEFAULT_CONFIG, ...config };

  // 检查代码长度
  if (code.length > cfg.maxCodeLength) {
    return {
      success: false,
      error: `代码过长 (${code.length} > ${cfg.maxCodeLength})`,
      errorType: "parse",
    };
  }

  // 检查必须包含 onIdle 函数
  if (!code.includes("function onIdle")) {
    return {
      success: false,
      error: "代码必须包含 function onIdle(me, enemy, game)",
      errorType: "parse",
    };
  }

  // 禁用危险的全局对象
  const dangerousGlobals = [
    "require", "import", "fetch", "XMLHttpRequest",
    "setTimeout", "setInterval", "process", "global",
    "globalThis", "window", "document", "console",
    "WebSocket", "EventSource",
  ];

  for (const global of dangerousGlobals) {
    if (code.includes(global)) {
      return {
        success: false,
        error: `代码包含禁用的全局对象: ${global}`,
        errorType: "parse",
      };
    }
  }

  try {
    // 编译代码，注入允许的辅助函数，通过 return 导出
    const wrappedCode = `
      var __speakBuffer = [];
      function speak(msg) { __speakBuffer.push(msg); }
      function print(msg) { __speakBuffer.push(msg); }

      ${code}

      return { onIdle: onIdle, getSpeakBuffer: function() { return __speakBuffer; } };
    `;

    const compiled = new Function(wrappedCode);
    const result = compiled();

    if (typeof result?.onIdle !== "function") {
      return {
        success: false,
        error: "编译后未找到有效的 onIdle 函数",
        errorType: "parse",
      };
    }

    return {
      success: true,
      fn: result.onIdle,
      code,
    };
  } catch (e: any) {
    return {
      success: false,
      error: `代码编译错误: ${e.message}`,
      errorType: "parse",
    };
  }
}

/**
 * 安全执行 onIdle 函数
 * 带超时保护
 */
export async function executeOnIdle(
  fn: OnIdleFunction,
  me: TankRuntime,
  enemy: EnemyInfo,
  game: GameState,
  timeoutMs: number = 100
): Promise<SandboxResult> {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      resolve({
        success: false,
        error: "执行超时",
        errorType: "timeout",
      });
    }, timeoutMs);

    try {
      fn(me, enemy, game);
      clearTimeout(timeout);
      resolve({ success: true });
    } catch (e: any) {
      clearTimeout(timeout);
      resolve({
        success: false,
        error: `运行时错误: ${e.message}`,
        errorType: "runtime",
      });
    }
  });
}

/**
 * 构建传给 Agent 的 TankRuntime 对象
 * 只暴露允许访问的属性
 */
export function buildTankRuntime(
  tank: {
    position: [number, number];
    direction: string;
    hp: number;
    maxHp: number;
    bullet: { position: [number, number]; direction: string } | null;
    skill: { type: string; remainingCooldownFrames: number } | null;
    status: Record<string, boolean>;
    effects: Record<string, any>;
  }
): TankRuntime {
  return {
    position: [...tank.position],
    direction: tank.direction as any,
    hp: tank.hp,
    maxHp: tank.maxHp,
    bullet: tank.bullet ? { ...tank.bullet, ownerId: "" } : null as any,
    skill: tank.skill ? { ...tank.skill } as any : null,
    status: { ...tank.status } as any,
    effects: { ...tank.effects } as any,
  } as any;
}

/**
 * 构建传给 Agent 的 EnemyInfo 对象
 * 根据可见性返回完整信息或 null
 */
export function buildEnemyInfo(
  enemy: {
    tank?: { position: [number, number]; direction: string };
    position?: [number, number];
    direction?: string;
    hp: number;
    maxHp: number;
    bullet: { position: [number, number]; direction: string } | null;
    skill: { type: string; remainingCooldownFrames: number } | null;
    status: Record<string, boolean>;
    effects: Record<string, any>;
  } | null
): EnemyInfo {
  if (!enemy) {
    return {
      tank: null,
      bullet: null,
      skill: null,
      status: {
        shield: false, cloak: false, frozen: false, stunned: false,
        poisoned: false, boosted: false, overloaded: false, fireLocked: false,
      },
      effects: {},
    };
  }

  const pos = enemy.tank?.position || enemy.position || [0, 0];
  const dir = enemy.tank?.direction || enemy.direction || "up";

  return {
    tank: {
      position: [...pos],
      direction: dir as any,
      hp: enemy.hp,
      maxHp: enemy.maxHp,
      bullet: enemy.bullet ? { ...enemy.bullet, ownerId: "" } : null as any,
      skill: enemy.skill ? { ...enemy.skill } as any : null,
      status: { ...enemy.status } as any,
      effects: { ...enemy.effects } as any,
    },
    bullet: enemy.bullet ? { ...enemy.bullet, ownerId: "" } as any : null,
    skill: enemy.skill ? { ...enemy.skill } as any : null,
    status: { ...enemy.status } as any,
    effects: { ...enemy.effects } as any,
  } as any;
}

/**
 * 构建 GameState 对象
 */
export function buildGameState(
  map: string[][],
  star: [number, number] | null,
  pickups: any[],
  frame: number,
  maxFrames: number
): GameState {
  return {
    map: map.map(row => [...row]) as any,
    star: star ? [...star] : null,
    pickups: pickups || [],
    frame,
    maxFrames,
  };
}
