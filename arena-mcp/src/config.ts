/**
 * @Author: Danson zheng
 * @Date: 2026-08-08
 * @Description: MCP 默认 API 地址常量（#23 修复），index.ts 与 install.ts 共享，避免端口散落。
 */

/** API 默认地址（开发环境，生产由 ARENA_API_URL 覆盖） */
export const DEFAULT_API_URL = "http://localhost:9760";
