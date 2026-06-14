/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: API统一日志系统：TRACE/DEBUG/INFO/WARN/ERROR/FATAL六级、结构化输出、彩色终端
 */

/**
 * 统一日志系统
 *
 * 日志级别: trace < debug < info < warn < error < fatal
 *
 * 使用:
 *   import { logger } from "../services/logger";
 *   logger.info("对战开始", { matchId, agentA: tankA.name, agentB: tankB.name });
 *   logger.error("代码编译失败", { agentId, error: err.message });
 *
 * 输出:
 *   [2026-06-14 18:30:00] [INFO]  [Arena] 对战开始 {"matchId":"mat_xxx",...}
 *   [2026-06-14 18:30:01] [ERROR] [Arena] 代码编译失败 {"agentId":"ag_xxx","error":"..."}
 */

export enum LogLevel {
  TRACE = 0,
  DEBUG = 1,
  INFO = 2,
  WARN = 3,
  ERROR = 4,
  FATAL = 5,
}

const LEVEL_NAMES: Record<LogLevel, string> = {
  [LogLevel.TRACE]: "TRACE",
  [LogLevel.DEBUG]: "DEBUG",
  [LogLevel.INFO]: "INFO",
  [LogLevel.WARN]: "WARN",
  [LogLevel.ERROR]: "ERROR",
  [LogLevel.FATAL]: "FATAL",
};

const LEVEL_COLORS: Record<LogLevel, string> = {
  [LogLevel.TRACE]: "\x1b[90m",   // gray
  [LogLevel.DEBUG]: "\x1b[36m",   // cyan
  [LogLevel.INFO]: "\x1b[32m",    // green
  [LogLevel.WARN]: "\x1b[33m",    // yellow
  [LogLevel.ERROR]: "\x1b[31m",   // red
  [LogLevel.FATAL]: "\x1b[35m",   // magenta
};

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  module: string;
  message: string;
  data?: Record<string, unknown>;
  error?: string;
}

class Logger {
  private level: LogLevel;

  constructor() {
    const envLevel = process.env.LOG_LEVEL?.toUpperCase();
    this.level = envLevel ? (LogLevel as any)[envLevel] ?? LogLevel.INFO : LogLevel.INFO;
  }

  setLevel(level: LogLevel): void {
    this.level = level;
  }

  private log(level: LogLevel, module: string, message: string, data?: Record<string, unknown>): void {
    if (level < this.level) return;

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      module,
      message,
      data,
    };

    const color = LEVEL_COLORS[level];
    const reset = "\x1b[0m";
    const levelName = LEVEL_NAMES[level].padEnd(5);
    const json = data ? ` ${JSON.stringify(data)}` : "";

    // 结构化日志输出（同时支持人类可读和机器解析）
    if (level >= LogLevel.ERROR) {
      console.error(`${color}[${entry.timestamp}] [${levelName}] [${module}]${reset} ${message}${json}`);
    } else {
      console.log(`${color}[${entry.timestamp}] [${levelName}] [${module}]${reset} ${message}${json}`);
    }
  }

  trace(module: string, message: string, data?: Record<string, unknown>): void {
    this.log(LogLevel.TRACE, module, message, data);
  }

  debug(module: string, message: string, data?: Record<string, unknown>): void {
    this.log(LogLevel.DEBUG, module, message, data);
  }

  info(module: string, message: string, data?: Record<string, unknown>): void {
    this.log(LogLevel.INFO, module, message, data);
  }

  warn(module: string, message: string, data?: Record<string, unknown>): void {
    this.log(LogLevel.WARN, module, message, data);
  }

  error(module: string, message: string, data?: Record<string, unknown>): void {
    this.log(LogLevel.ERROR, module, message, data);
  }

  fatal(module: string, message: string, data?: Record<string, unknown>): void {
    this.log(LogLevel.FATAL, module, message, data);
  }
}

export const logger = new Logger();
