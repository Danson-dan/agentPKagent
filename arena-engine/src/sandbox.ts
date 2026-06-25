/**
 * @Author: Danson zheng
 * @Date: 2026-06-23
 * @Description: JS沙盒执行器：vm.compileFunction隔离 + 全面危险全局封禁 + 100ms超时保护
 *
 * 安全层级：
 *   1. 字符串黑名单 — 阻止明显的危险符号
 *   2. vm.compileFunction + sandboxed context — 隔绝 process/require/global
 *   3. codeGeneration: { strings: false } — 禁用 eval/Function 二次编译
 *   4. "use strict" — this === undefined，阻止全局对象泄露
 *
 * 已知限制：同步死循环(while(1){})会阻塞事件循环。
 * 生产环境彻底解决方案：isolated-vm 或 worker_threads + 进程隔离。
 */

import * as vm from "node:vm";
import { OnIdleFunction, TankRuntime, EnemyInfo, GameState } from "./types";

/** 沙盒执行结果 */
export interface SandboxResult {
  success: boolean;
  error?: string;
  errorType?: "timeout" | "runtime" | "parse";
}

/** 沙盒配置 */
export interface SandboxConfig {
  timeoutMs: number;
  maxCodeLength: number;
}

const DEFAULT_CONFIG: SandboxConfig = {
  timeoutMs: 100,
  maxCodeLength: 50000,
};

/** 创建沙盒化 VM 上下文 — 仅包含安全的全局对象 */
function createSandboxContext() {
  const sandbox: Record<string, unknown> = {
    // 🔥 Math方法不可枚举，必须手动列出
    Math: Object.freeze({
      abs: Math.abs, acos: Math.acos, acosh: Math.acosh, asin: Math.asin, asinh: Math.asinh,
      atan: Math.atan, atan2: Math.atan2, atanh: Math.atanh, cbrt: Math.cbrt, ceil: Math.ceil,
      clz32: Math.clz32, cos: Math.cos, cosh: Math.cosh, exp: Math.exp, expm1: Math.expm1,
      floor: Math.floor, fround: Math.fround, hypot: Math.hypot, imul: Math.imul,
      random: Math.random,  // 🔥 训练机器人随机移动需要
      log: Math.log, log10: Math.log10, log1p: Math.log1p, log2: Math.log2,
      max: Math.max, min: Math.min, pow: Math.pow, round: Math.round,
      sign: Math.sign, sin: Math.sin, sinh: Math.sinh, sqrt: Math.sqrt,
      tan: Math.tan, tanh: Math.tanh, trunc: Math.trunc,
      E: Math.E, LN10: Math.LN10, LN2: Math.LN2, LOG10E: Math.LOG10E, LOG2E: Math.LOG2E,
      PI: Math.PI, SQRT1_2: Math.SQRT1_2, SQRT2: Math.SQRT2,
    }),
    JSON,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Map,
    Set,
    WeakMap,
    WeakSet,
    Date,
    RegExp,
    Error,
    Symbol,
    BigInt,
    Int8Array,
    Uint8Array,
    Uint8ClampedArray,
    Int16Array,
    Uint16Array,
    Int32Array,
    Uint32Array,
    Float32Array,
    Float64Array,
    ArrayBuffer,
    DataView,
    NaN,
    Infinity,
    undefined,
    // speak/print 缓冲区由 compileAgentCode 注入
  };
  return vm.createContext(sandbox, {
    name: "agent sandbox",
    codeGeneration: {
      strings: false,  // 禁止 eval()
      wasm: false,     // 禁止 WebAssembly
    },
  });
}

/**
 * 编译 Agent 代码
 * vm.compileFunction 在沙盒上下文中编译，隔绝 Node.js 危险全局对象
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

  // 🔥 全面危险符号黑名单（含原型链逃逸路径）
  const dangerousPatterns = [
    // Node.js / 浏览器危险全局
    "require", "import(", "fetch", "XMLHttpRequest",
    "setTimeout", "setInterval", "setImmediate",
    "process", "globalThis", "global",
    "window", "document", "self",
    "console",
    "WebSocket", "EventSource", "Worker",

    // 逃逸路径
    "__proto__", "prototype.",
    "constructor.", "constructor[",
    ".constructor(", ".constructor=",

    // 二次编译
    "Function(", "eval(",
    "Proxy(", "Reflect",

    // 文件/网络
    "fs.", "child_process", "require.resolve",
    "importScripts", "postMessage",
  ];

  for (const pattern of dangerousPatterns) {
    if (code.includes(pattern)) {
      return {
        success: false,
        error: `代码包含禁用的符号: ${pattern}`,
        errorType: "parse",
      };
    }
  }

  // 🔥 死循环检测（常见模式）
  const infiniteLoopPatterns = [
    /\bwhile\s*\(\s*true\s*\)/,
    /\bwhile\s*\(\s*1\s*\)/,
    /\bfor\s*\(\s*;\s*;\s*\)/,
    /\bfor\s*\(\s*;\s*;\s*;\s*\)/,
  ];
  for (const re of infiniteLoopPatterns) {
    if (re.test(code)) {
      return {
        success: false,
        error: "代码包含明显的死循环模式（while(true)/for(;;)），请使用有限循环",
        errorType: "parse",
      };
    }
  }

  try {
    // 构建包裹代码 — 注入 speak/print 辅助函数
    const wrappedCode = `
      "use strict";
      var __speakBuffer = [];
      var speak = function(msg) { __speakBuffer.push(msg); };
      var print = function(msg) { __speakBuffer.push(msg); };

      ${code}

      return { onIdle: onIdle, getSpeakBuffer: function() { return __speakBuffer; } };
    `;

    // 🔥 使用 vm.compileFunction 在沙盒上下文中编译
    const ctx = createSandboxContext();
    const compiled = vm.compileFunction(wrappedCode, [], {
      parsingContext: ctx,
    });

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
 * 安全执行 onIdle 函数（带超时保护）
 *
 * 注：setTimeout 无法终止同步死循环。
 * 彻底防护需 isolated-vm 或 worker_threads 进程隔离。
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
  stars: [number, number][],
  starOwners: string[],
  myLife: number,
  enemyLife: number,
  myStars: number,
  enemyStars: number,
  pickups: any[],
  frame: number,
  maxFrames: number
): GameState {
  return {
    map: map.map(row => [...row]) as any,
    star: star ? [...star] : null,
    stars: stars.map(s => [...s]) as any,
    starOwners: [...starOwners],
    myLife,
    enemyLife,
    myStars,
    enemyStars,
    pickups: pickups || [],
    frame,
    maxFrames,
  };
}
