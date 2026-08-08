/**
 * @Author: Danson zheng
 * @Date: 2026-08-08
 * @Description: 集中端口/URL 默认值常量（#23 修复），源码不再散落硬编码端口。生产由 .env.prod 覆盖。
 */

/** API 默认端口（开发环境） */
export const DEFAULT_API_PORT = 9760;
/** Web 前端默认端口 */
export const DEFAULT_WEB_PORT = 9761;
/** API 默认地址 */
export const DEFAULT_API_URL = `http://localhost:${DEFAULT_API_PORT}`;
/** Web 前端默认地址 */
export const DEFAULT_WEB_URL = `http://localhost:${DEFAULT_WEB_PORT}`;
/** CORS 默认来源（前端地址） */
export const DEFAULT_CORS_ORIGIN = DEFAULT_WEB_URL;
