/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 游戏参数配置服务 — 从DB读取所有可配置参数(管理员后台可调)
 */

import { pool } from "../db/pool";

let cache: Record<string, string> | null = null;
let cacheTime = 0;
const TTL = 30000;

async function load(): Promise<Record<string, string>> {
  if (cache && Date.now() - cacheTime < TTL) return cache;
  try {
    const r = await pool.query("SELECT key, value FROM game_config");
    cache = Object.fromEntries(r.rows.map((row: any) => [row.key, row.value]));
  } catch { cache = {}; /* DB不可用时使用默认值 */ }
  cacheTime = Date.now();
  return cache!;
}

export function clearCache() { cache = null; }

export async function get(key: string, fallback: string): Promise<string> {
  const cfg = await load();
  return cfg[key] || fallback;
}

export async function getInt(key: string, fallback: number): Promise<number> {
  const v = await get(key, String(fallback));
  return parseInt(v) || fallback;
}

export async function getFloat(key: string, fallback: number): Promise<number> {
  const v = await get(key, String(fallback));
  return parseFloat(v) || fallback;
}

export async function getAll(): Promise<Record<string, string>> { return load(); }

export async function setConfig(key: string, value: string): Promise<void> {
  await pool.query(
    `INSERT INTO game_config (key, value) VALUES ($1,$2) ON CONFLICT(key) DO UPDATE SET value=$2, updated_at=NOW()`,
    [key, value]
  );
  clearCache();
}

export async function updateMultiple(updates: Record<string, string>): Promise<void> {
  for (const [k, v] of Object.entries(updates)) {
    await pool.query(
      `INSERT INTO game_config (key, value) VALUES ($1,$2) ON CONFLICT(key) DO UPDATE SET value=$2, updated_at=NOW()`,
      [k, v]
    );
  }
  clearCache();
}
