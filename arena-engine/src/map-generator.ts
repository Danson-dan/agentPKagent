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
  preset?: string;  // 🔥 手绘地图模板: arena/cross/pillars/swamp/fortress/death
}

const DIFFICULTY_CONFIG = {
  easy:   { walls: 0.08, grass: 0.06, mud: 0.04, water: 0.02, traps: 0.02, pickups: 6 },
  medium: { walls: 0.14, grass: 0.10, mud: 0.08, water: 0.05, traps: 0.04, pickups: 8 },
  hard:   { walls: 0.22, grass: 0.14, mud: 0.10, water: 0.08, traps: 0.06, pickups: 10 },
};

const PICKUP_TYPES: PickupType[] = ["star","health","speed_boost","ammo_boost","shield","skill_refresh"];

export const PRESET_MAPS: MapConfig[] = [
  { width: 14, height: 14, difficulty: "easy",   name: "🏟️ 竞技广场",  preset: "arena" },
  { width: 16, height: 16, difficulty: "easy",   name: "🌿 十字走廊",  preset: "cross" },
  { width: 16, height: 16, difficulty: "medium", name: "🏛️ 柱阵迷宫",  preset: "pillars" },
  { width: 18, height: 18, difficulty: "medium", name: "🌊 沼泽半岛",  preset: "swamp" },
  { width: 20, height: 20, difficulty: "hard",   name: "🏰 堡垒要塞",  preset: "fortress" },
  { width: 20, height: 20, difficulty: "hard",   name: "💀 死亡回廊",  preset: "death" },
];

/** 🔥 手绘地图模板 — 对称设计，战术丰富 */
function buildPresetMap(width: number, height: number, preset: string): TileType[][] {
  const g = Array.from({ length: width }, () => Array(height).fill("." as TileType));
  const mx = Math.floor(width / 2), my = Math.floor(height / 2);
  // 安全区：4个出生角
  const safe = (x: number, y: number) =>
    (x <= 1 && y <= 1) || (x <= 1 && y >= height - 2) ||
    (x >= width - 2 && y <= 1) || (x >= width - 2 && y >= height - 2);

  const set = (x: number, y: number, t: TileType) => { if (!safe(x, y)) g[x][y] = t; };
  // 对称设置（中心对称）
  const set4 = (x: number, y: number, t: TileType) => {
    set(x, y, t); set(width - 1 - x, y, t);
    set(x, height - 1 - y, t); set(width - 1 - x, height - 1 - y, t);
  };

  if (preset === "arena") {
    // 🏟️ 开阔竞技场 — 少量掩体，鼓励正面交锋
    for (let i = 3; i < width - 3; i += 4) {
      set(mx, i, "x"); set(i, my, "x"); // 十字墙
    }
    for (let i = 2; i < width - 2; i += 5) {
      set4(i, i, "o"); // 四角草丛
    }
    set4(mx - 1, my - 1, "x"); set4(mx + 1, my + 1, "x"); // 中心障碍
  } else if (preset === "cross") {
    // 🌿 十字走廊 — 中轴开放，两侧草丛掩体
    for (let i = 2; i < width - 2; i++) {
      set(mx, i, "x"); set(i, my, "x"); // 十字主墙
    }
    for (let i = 1; i < width - 1; i += 2) {
      set4(i, i + 2, "o"); set4(i + 2, i, "o"); // 对称草丛
    }
    set4(mx, my, "."); // 中心开放
  } else if (preset === "pillars") {
    // 🏛️ 柱阵迷宫 — 密集柱子和走廊，适合绕柱走位
    for (let x = 2; x < width - 2; x += 3) {
      for (let y = 2; y < height - 2; y += 3) {
        set(x, y, "x"); // 石柱
      }
    }
    for (let i = 3; i < width - 3; i += 6) {
      set4(i, i, "o"); // 草丛隐身点
    }
    // 泥沼陷阱区
    for (let i = 1; i < width - 1; i += 8) {
      set(i, 3, "m"); set(i, height - 4, "m");
    }
  } else if (preset === "swamp") {
    // 🌊 沼泽半岛 — 水域阻隔，泥沼减速，只有几条通道
    for (let x = 3; x < width - 3; x++) {
      for (let y = 3; y < height - 3; y++) {
        if (Math.abs(x - mx) > 5 || Math.abs(y - my) > 5) {
          if ((x + y) % 4 === 0) set(x, y, "~"); // 水域
          if ((x + y) % 4 === 2) set(x, y, "m"); // 泥沼
        }
      }
    }
    // 留出十字通道
    for (let i = 0; i < width; i++) { set(i, my, "."); set(i, my - 1, "."); }
    for (let i = 0; i < height; i++) { set(mx, i, "."); set(mx - 1, i, "."); }
    set4(mx + 3, my + 3, "o"); set4(mx - 3, my - 3, "o"); // 通道旁草丛
  } else if (preset === "fortress") {
    // 🏰 堡垒要塞 — 多层环形墙壁，需要找突破口
    for (let ring = 4; ring < Math.min(width, height) / 2 - 2; ring += 5) {
      for (let i = ring; i < width - ring; i++) {
        if (i % 3 !== 0) { set(i, ring, "x"); set(i, height - 1 - ring, "x"); }
      }
      for (let i = ring; i < height - ring; i++) {
        if (i % 3 !== 0) { set(ring, i, "x"); set(width - 1 - ring, i, "x"); }
      }
      set4(ring + 1, ring + 1, "t"); // 环形陷阱
    }
    set4(mx, my, "o"); // 中心草丛
  } else if (preset === "death") {
    // 💀 死亡回廊 — 狭窄走廊+大量陷阱，高风险高回报
    for (let i = 1; i < width - 1; i++) {
      if (i % 4 !== 0) { set(i, my - 2, "x"); set(i, my + 2, "x"); }
    }
    for (let i = 1; i < height - 1; i++) {
      if (i % 4 !== 0) { set(mx - 2, i, "x"); set(mx + 2, i, "x"); }
    }
    for (let x = 2; x < width - 2; x += 6) {
      for (let y = 2; y < height - 2; y += 6) {
        set4(x, y, "t"); // 对称陷阱
      }
    }
    set4(mx + 3, my + 3, "o"); set4(mx - 3, my - 3, "o"); // 角落草丛
  }

  // 确保出生点空旷
  g[0][0] = "."; g[0][1] = "."; g[1][0] = ".";
  g[0][height-1] = "."; g[0][height-2] = "."; g[1][height-1] = ".";
  g[width-1][0] = "."; g[width-1][1] = "."; g[width-2][0] = ".";
  g[width-1][height-1] = "."; g[width-1][height-2] = "."; g[width-2][height-1] = ".";
  return g;
}

function buildPresetMapEasy(width: number, height: number, preset: string): TileType[][] {
  return buildPresetMap(width, height, preset);
}

export function generateMap(seed: number, config: Partial<MapConfig> = {}): GameMap {
  const cfg = { width: 16, height: 16, difficulty: "medium" as const, ...config };
  const rng = mulberry32(seed);
  const dc = DIFFICULTY_CONFIG[cfg.difficulty];
  const { width, height } = cfg;

  // 🔥 使用手绘模板（如果指定了 preset）
  let grid: TileType[][];
  if (cfg.preset && buildPresetMap) {
    grid = buildPresetMap(width, height, cfg.preset);
  } else {
    grid = Array.from({ length: width }, () => Array(height).fill("." as TileType));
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
