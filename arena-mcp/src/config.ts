/**
 * @Author: Danson zheng
 * @Date: 2026-08-08
 * @Description: MCP 默认 API 地址常量（#23 修复），index.ts 与 install.ts 共享，避免端口散落。
 */

/** API 默认地址（线上生产环境，面向普通用户开箱即用；本地开发用 ARENA_API_URL=http://localhost:9760 覆盖） */
export const DEFAULT_API_URL = "https://agent.huizhida.tech";
