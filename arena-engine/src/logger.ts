/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 对战引擎专用日志：DEBUG/INFO/WARN/ERROR四级、含缓冲区用于对战回放附带日志
 */

/**
 * 对战引擎专用日志
 * 引擎运行在沙盒中，使用简化版日志
 */

export enum EngineLogLevel { DEBUG = 0, INFO = 1, WARN = 2, ERROR = 3 }

export class EngineLogger {
  private level: EngineLogLevel;
  private buffer: string[] = [];

  constructor() {
    this.level = process.env.ENGINE_LOG_LEVEL === "debug" ? EngineLogLevel.DEBUG : EngineLogLevel.INFO;
  }

  debug(msg: string, data?: any): void {
    if (this.level <= EngineLogLevel.DEBUG) {
      const line = `[ENGINE:DEBUG] ${msg} ${data ? JSON.stringify(data) : ""}`;
      this.buffer.push(line);
      console.error(line);
    }
  }

  info(msg: string, data?: any): void {
    if (this.level <= EngineLogLevel.INFO) {
      const line = `[ENGINE:INFO] ${msg} ${data ? JSON.stringify(data) : ""}`;
      this.buffer.push(line);
      console.error(line);
    }
  }

  warn(msg: string, data?: any): void {
    if (this.level <= EngineLogLevel.WARN) {
      const line = `[ENGINE:WARN] ${msg} ${data ? JSON.stringify(data) : ""}`;
      this.buffer.push(line);
      console.error(line);
    }
  }

  error(msg: string, data?: any): void {
    if (this.level <= EngineLogLevel.ERROR) {
      const line = `[ENGINE:ERROR] ${msg} ${data ? JSON.stringify(data) : ""}`;
      this.buffer.push(line);
      console.error(line);
    }
  }

  getBuffer(): string[] { return [...this.buffer]; }
  clear(): void { this.buffer = []; }
}

export const engineLog = new EngineLogger();
