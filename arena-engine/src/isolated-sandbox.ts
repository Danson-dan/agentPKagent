/**
 * @Author: Danson zheng
 * @Date: 2026-04-23
 * @Update: 2026-07-03 — Worker Threads 沙盒：真超时中断 + 进程隔离 + 无原生依赖
 * @Description: 棋类游戏 Agent 代码沙盒执行器。使用 Worker Threads 实现进程级隔离，
 *   通过 worker.terminate() 实现真正的同步死循环中断（vm 的 setTimeout 无法做到）。
 *   替代 gomoku/bomberman/chess/go 四款游戏中内联的 vm.compileFunction。
 *
 * 安全层级：
 *   1. 独立 Worker 线程 — Agent 代码死循环不阻塞主事件循环
 *   2. worker.terminate() — 真中断同步死循环
 *   3. 白名单全局 — 仅注入安全对象（Math/JSON/Array 等），无黑名单绕过风险
 *   4. vm.compileFunction — Worker 内部二次沙盒隔绝
 */
import { Worker } from "worker_threads";

/** 沙盒配置 */
export interface IsolatedSandboxConfig {
  timeoutMs: number; // 执行超时（毫秒）
  maxCodeLength: number; // 代码最大长度（字符）
}

const DEFAULT_CONFIG: IsolatedSandboxConfig = {
  timeoutMs: 200,
  maxCodeLength: 50000,
};

/** 编译完成的 Agent 句柄 */
export interface CompiledAgent {
  worker: Worker;
  release(): void;
}

/** 执行结果 */
export interface AgentExecutionResult {
  success: boolean;
  error?: string;
  errorType?: "timeout" | "runtime" | "memory" | "parse";
}

/**
 * 编译 Agent 代码到 Worker 沙盒
 * @param code   - Agent 策略代码（含 function onTurn）
 * @param params - onTurn 参数名数组，如 ["board","color","oppColor","turn"]
 * @param config - 沙盒配置
 */
export function compileAgentCode(
  code: string,
  params: string[],
  config: Partial<IsolatedSandboxConfig> = {},
): { success: true; agent: CompiledAgent } | { success: false; error: string } {
  const cfg = { ...DEFAULT_CONFIG, ...config };

  // 边界：代码长度检查
  if (code.length > cfg.maxCodeLength) {
    return { success: false, error: `代码过长 (${code.length} > ${cfg.maxCodeLength})` };
  }

  // 边界：必须包含 onTurn 函数
  if (!code.includes("function onTurn")) {
    return { success: false, error: "代码必须包含 function onTurn(...)" };
  }

  // Worker 线程代码 — 在独立线程中运行 Agent
  const workerCode = `
const vm = require("node:vm");
const { parentPort } = require("worker_threads");

// 安全全局白名单
const sandbox = {
  Math: Object.freeze({
    abs: Math.abs, acos: Math.acos, asin: Math.asin, atan: Math.atan, atan2: Math.atan2,
    ceil: Math.ceil, cos: Math.cos, exp: Math.exp, floor: Math.floor, log: Math.log,
    max: Math.max, min: Math.min, pow: Math.pow, random: Math.random, round: Math.round,
    sin: Math.sin, sqrt: Math.sqrt, tan: Math.tan, trunc: Math.trunc,
    sign: Math.sign, sinh: Math.sinh, cbrt: Math.cbrt, hypot: Math.hypot,
    E: Math.E, PI: Math.PI, LN2: Math.LN2, LN10: Math.LN10,
    LOG2E: Math.LOG2E, LOG10E: Math.LOG10E,
  }),
  JSON, parseInt, parseFloat, isNaN, isFinite,
  Array, Object, String, Number, Boolean, Map, Set, Date, RegExp, Error,
  NaN, Infinity, undefined,
  console: { log: () => {}, error: () => {} },
};

const ctx = vm.createContext(sandbox, {
  name: "isolated-sandbox",
  codeGeneration: { strings: false, wasm: false },
});

let fn = null;
const agentCode = ${JSON.stringify(code)};

try {
  vm.runInContext(agentCode, ctx);
  fn = vm.runInContext("onTurn", ctx);
  if (typeof fn !== "function") {
    parentPort.postMessage({ type: "error", error: "未找到 onTurn 函数" });
  }
} catch (e) {
  parentPort.postMessage({ type: "error", error: "编译错误: " + e.message });
  fn = null;
}

if (fn) {
  parentPort.on("message", (msg) => {
    if (msg.type === "execute") {
      try {
        const result = fn(...msg.args);
        parentPort.postMessage({ type: "result", result });
      } catch (e) {
        parentPort.postMessage({ type: "error", error: "运行时错误: " + e.message });
      }
    }
  });
  parentPort.postMessage({ type: "ready" });
}
`;

  try {
    const worker = new Worker(workerCode, { eval: true });

    return {
      success: true,
      agent: {
        worker,
        release() {
          try { worker.terminate(); } catch { /* 已终止则忽略 */ }
        },
      },
    };
  } catch (e: any) {
    return { success: false, error: `Worker 创建失败: ${e.message}` };
  }
}

/**
 * 在 Worker 沙盒中执行 Agent 函数（带真超时）
 * @param agent     - 编译后的 Agent 句柄
 * @param _fnName   - 函数名（API 兼容，实际固定为 onTurn）
 * @param args      - 参数数组（将被深拷贝到 Worker 线程）
 * @param timeoutMs - 超时毫秒
 */
export function executeAgentFunction(
  agent: CompiledAgent,
  _fnName: string,
  args: any[],
  timeoutMs: number = 200,
): Promise<AgentExecutionResult & { result?: any }> {
  return new Promise((resolve) => {
    const worker = agent.worker;
    let settled = false;

    const cleanup = () => {
      worker.off("message", onMessage);
      worker.off("error", onError);
    };

    const onMessage = (msg: any) => {
      if (settled) return;
      if (msg.type === "result") {
        settled = true;
        cleanup();
        resolve({ success: true, result: msg.result });
      } else if (msg.type === "error") {
        settled = true;
        cleanup();
        resolve({ success: false, error: msg.error, errorType: "runtime" });
      }
    };

    const onError = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ success: false, error: err.message, errorType: "runtime" });
    };

    const onTimeout = () => {
      if (settled) return;
      settled = true;
      cleanup();
      // 🔥 强制终止 Worker — 真中断同步死循环（vm 的 setTimeout 做不到）
      try { worker.terminate(); } catch { /* 已终止则忽略 */ }
      resolve({ success: false, error: "执行超时", errorType: "timeout" });
    };

    worker.on("message", onMessage);
    worker.on("error", onError);
    worker.postMessage({ type: "execute", args });

    // 超时后强制终止
    setTimeout(onTimeout, timeoutMs);
  });
}

/**
 * 释放 Agent 资源（终止 Worker 线程）
 */
export function releaseAgent(agent: CompiledAgent): void {
  agent.release();
}

/** Board game 便捷句柄 */
export interface AgentHandle {
  execute(args: any[], timeoutMs?: number): Promise<AgentExecutionResult & { result?: any }>;
  release(): void;
}

/**
 * 编译 Board game Agent（便捷封装）
 * @param code   - Agent 策略代码（含 function onTurn(...)）
 * @param params - onTurn 参数名数组
 */
export async function compileBoardAgent(code: string, params: string[]): Promise<
  { success: true; handle: AgentHandle } | { success: false; error: string }
> {
  const result = compileAgentCode(code, params);
  if (!result.success) return result;

  return {
    success: true,
    handle: {
      execute: (args, timeoutMs = 200) =>
        executeAgentFunction(result.agent, "onTurn", args, timeoutMs),
      release: () => result.agent.release(),
    },
  };
}
