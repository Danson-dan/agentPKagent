/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 统一日志系统：TRACE→FATAL五级日志 + 操作日志写入DB
 */

enum LogLevel { TRACE=0, DEBUG=1, INFO=2, WARN=3, ERROR=4, FATAL=5 }

interface LogEntry { timestamp: string; level: LogLevel; module: string; message: string; data?: Record<string, unknown>; }

class Logger {
  private buffer: LogEntry[] = [];
  private flushTimer: NodeJS.Timeout | null = null;

  constructor() { this.flushTimer = setInterval(() => this.flush(), 5000); }

  private log(level: LogLevel, module: string, message: string, data?: Record<string, unknown>) {
    const entry: LogEntry = { timestamp: new Date().toISOString(), level, module, message, data };
    this.buffer.push(entry);
    if (level >= LogLevel.ERROR || this.buffer.length > 10) this.flush();
  }

  private flush() {
    if (this.buffer.length === 0) return;
    const entries = this.buffer.splice(0);
    for (const entry of entries) {
      const levelName = ["TRACE","DEBUG","INFO","WARN","ERROR","FATAL"][entry.level];
      const color = entry.level >= LogLevel.ERROR ? "\x1b[31m" : entry.level >= LogLevel.WARN ? "\x1b[33m" : "\x1b[36m";
      const reset = "\x1b[0m";
      const json = entry.data ? " " + JSON.stringify(entry.data) : "";
      if (entry.level >= LogLevel.ERROR) {
        console.error(`${color}[${entry.timestamp}] [${levelName}] [${entry.module}]${reset} ${entry.message}${json}`);
      } else {
        console.log(`${color}[${entry.timestamp}] [${levelName}] [${entry.module}]${reset} ${entry.message}${json}`);
      }
    }
  }

  trace(m: string, msg: string, d?: Record<string, unknown>) { this.log(LogLevel.TRACE, m, msg, d); }
  debug(m: string, msg: string, d?: Record<string, unknown>) { this.log(LogLevel.DEBUG, m, msg, d); }
  info(m: string, msg: string, d?: Record<string, unknown>) { this.log(LogLevel.INFO, m, msg, d); }
  warn(m: string, msg: string, d?: Record<string, unknown>) { this.log(LogLevel.WARN, m, msg, d); }
  error(m: string, msg: string, d?: Record<string, unknown>) { this.log(LogLevel.ERROR, m, msg, d); }
}

export const logger = new Logger();

/** 🔥 写入操作日志到DB（管理员后台查看） */
import { pool } from "../db/pool";

export async function logEvent(action: string, detail: string, agentId?: string, userId?: string) {
  logger.info("Log", `${action} — ${detail}`, { agentId, userId });
  try {
    await pool.query("INSERT INTO admin_logs (admin_id, action, detail) VALUES ($1,$2,$3)", [
      userId || null, action, detail + (agentId ? ` (agent:${agentId.slice(0,8)})` : "")
    ]);
  } catch {}
}
