/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: 高复杂度地图生成器 — 3种尺寸(12/16/20)、5种地形、拾取道具、3级难度预设
 */

import { GameMap, Position, TileType, Pickup, PickupType } from "./types";

function mulberry32(seed: number): () => number {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function shuffle<T>(arr: T[], rng: () => number): T[] { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export interface MapConfig {
  width: number; height: number;
  difficulty: "easy" | "medium" | "hard";
  name?: string;
}

const DIFFICULTY_CONFIG = {
  easy:   { walls: 0.08, grass: 0.06, mud: 0.04, water: 0.02, traps: 0.02, pickups: 6 },
  medium: { walls: 0.14, grass: 0.10, mud: 0.08, water: 0.05, traps: 0.04, pickups: 8 },
  hard:   { walls: 0.22, grass: 0.14, mud: 0.10, water: 0.08, traps: 0.06, pickups: 10 },
};

const PICKUP_TYPES: PickupType[] = ["star","health","speed_boost","ammo_boost","shield","skill_refresh"];

export const PRESET_MAPS: MapConfig[] = [
  { width: 12, height: 12, difficulty: "easy",   name: "训练平原" },
  { width: 16, height: 16, difficulty: "medium", name: "迷雾丛林" },
  { width: 20, height: 20, difficulty: "hard",   name: "堡垒废墟" },
  { width: 16, height: 16, difficulty: "easy",   name: "开阔竞技场" },
  { width: 20, height: 20, difficulty: "medium", name: "沼泽迷宫" },
  { width: 20, height: 20, difficulty: "hard",   name: "死亡陷阱" },
];

export function generateMap(seed: number, config: Partial<MapConfig> = {}): GameMap {
  const cfg = { width: 16, height: 16, difficulty: "medium" as const, ...config };
  const rng = mulberry32(seed);
  const dc = DIFFICULTY_CONFIG[cfg.difficulty];
  const { width, height } = cfg;

  const grid: TileType[][] = Array.from({ length: width }, () => Array(height).fill("." as TileType));
  const totalCells = width * height;

  const safeZones: Position[] = [
    [0,0],[0,1],[0,2],[1,0],[1,1],[2,0],
    [width-1,height-1],[width-1,height-2],[width-2,height-1],
  ];

  const isSafe = (x: number, y: number) => safeZones.some(([sx,sy]) => Math.abs(x-sx)+Math.abs(y-sy) <= 1);
  const allPositions: Position[] = [];
  for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) allPositions.push([x, y]);
  const shuffled = shuffle(allPositions.filter(p => !isSafe(p[0], p[1])), rng);

  let idx = 0;
  const place = (count: number, tile: TileType) => {
    for (let i = 0; i < count && idx < shuffled.length; i++, idx++) {
      const [x, y] = shuffled[idx];
      if (!isSafe(x, y)) grid[x][y] = tile;
    }
  };

  place(Math.floor(totalCells * dc.walls), "x");
  place(Math.floor(totalCells * dc.grass), "o");
  place(Math.floor(totalCells * dc.mud), "m");
  place(Math.floor(totalCells * dc.water), "~");
  place(Math.floor(totalCells * dc.traps), "t");

  const pickupPositions = shuffle(allPositions.filter(([x,y]) => grid[x][y] === "." && !isSafe(x,y)), rng);
  const pickups: Pickup[] = [];
  for (let i = 0; i < Math.min(dc.pickups, pickupPositions.length); i++) {
    pickups.push({ position: pickupPositions[i], type: PICKUP_TYPES[i % PICKUP_TYPES.length], respawnFrames: 180 });
  }

  return { width, height, grid, difficulty: cfg.difficulty, name: cfg.name, pickups };
}

export function isInBounds(map: GameMap, pos: Position): boolean {
  return pos[0] >= 0 && pos[0] < map.width && pos[1] >= 0 && pos[1] < map.height;
}

export function isWalkable(map: GameMap, pos: Position): boolean {
  if (!isInBounds(map, pos)) return false;
  const t = map.grid[pos[0]][pos[1]];
  return t !== "x" && t !== "~";
}

export function tileSpeedMultiplier(map: GameMap, pos: Position): number {
  if (!isInBounds(map, pos)) return 1;
  return map.grid[pos[0]][pos[1]] === "m" ? 0.5 : 1;
}

export function isTrapTile(map: GameMap, pos: Position): boolean {
  if (!isInBounds(map, pos)) return false;
  return map.grid[pos[0]][pos[1]] === "t";
}

export function isGrass(map: GameMap, pos: Position): boolean {
  if (!isInBounds(map, pos)) return false;
  return map.grid[pos[0]][pos[1]] === "o";
}

export function generateStarPosition(map: GameMap, rng: () => number, avoid: Position[] = []): Position {
  const available: Position[] = [];
  for (let x = 0; x < map.width; x++)
    for (let y = 0; y < map.height; y++)
      if (map.grid[x][y] !== "x" && map.grid[x][y] !== "~" && !avoid.some(([ax,ay]) => Math.abs(x-ax)+Math.abs(y-ay)<3))
        available.push([x,y]);
  if (available.length === 0) return [Math.floor(map.width/2), Math.floor(map.height/2)];
  return available[Math.floor(rng() * available.length)];
}
