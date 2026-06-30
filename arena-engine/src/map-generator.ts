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
  easy:   { walls: 0.05, grass: 0.04, mud: 0.02, water: 0.01, traps: 0.01, pickups: 4 },
  medium: { walls: 0.08, grass: 0.06, mud: 0.04, water: 0.02, traps: 0.02, pickups: 6 },
  hard:   { walls: 0.12, grass: 0.08, mud: 0.06, water: 0.03, traps: 0.03, pickups: 8 },
};

const PICKUP_TYPES: PickupType[] = ["star","health","speed_boost","ammo_boost","shield","skill_refresh"];

export const PRESET_MAPS: MapConfig[] = [
  { width: 14, height: 14, difficulty: "easy",   name: "🏟️ 竞技广场",  preset: "arena" },
  { width: 16, height: 16, difficulty: "easy",   name: "🌿 十字走廊",  preset: "cross" },
  { width: 16, height: 16, difficulty: "medium", name: "🏛️ 柱阵迷宫",  preset: "pillars" },
  { width: 18, height: 18, difficulty: "medium", name: "🌊 沼泽半岛",  preset: "swamp" },
  { width: 20, height: 20, difficulty: "hard",   name: "🏰 堡垒要塞",  preset: "fortress" },
  { width: 20, height: 20, difficulty: "hard",   name: "💀 死亡回廊",  preset: "death" },
  // 🔥 v0.7.3 新增主题竞技场
  { width: 18, height: 18, difficulty: "medium", name: "🏯 禅意庭院",  preset: "zen" },
  { width: 18, height: 18, difficulty: "hard",   name: "🌋 火山炼狱",  preset: "volcano" },
  { width: 20, height: 20, difficulty: "medium", name: "🏚️ 废墟都市",  preset: "ruins" },
  { width: 20, height: 20, difficulty: "hard",   name: "🔮 远古神殿",  preset: "temple" },
  { width: 22, height: 22, difficulty: "hard",   name: "🏔️ 雪山要塞",  preset: "mountain" },
];

/** 预设地图构建器类型 */
type PresetBuilder = (
  w: number, h: number, g: TileType[][],
  mx: number, my: number,
  set: (x: number, y: number, t: TileType) => void,
  set4: (x: number, y: number, t: TileType) => void,
) => void;

/** 🏟️ 开阔竞技场 — 少量掩体，鼓励正面交锋 */
function buildArenaMap(w: number, _h: number, g: TileType[][], mx: number, _my: number, set: (x: number, y: number, t: TileType) => void, set4: (x: number, y: number, t: TileType) => void) {
  for (let i = 3; i < w - 3; i += 4) { set(mx, i, "x"); set(i, mx, "x"); }
  for (let i = 2; i < w - 2; i += 5) { set4(i, i, "o"); }
  set4(mx - 1, mx - 1, "x"); set4(mx + 1, mx + 1, "x");
}

/** 🌿 十字走廊 — 中轴开放，两侧草丛掩体 */
function buildCrossMap(w: number, _h: number, _g: TileType[][], mx: number, my: number, set: (x: number, y: number, t: TileType) => void, set4: (x: number, y: number, t: TileType) => void) {
  for (let i = 2; i < w - 2; i++) { set(mx, i, "x"); set(i, my, "x"); }
  for (let i = 1; i < w - 1; i += 2) { set4(i, i + 2, "o"); set4(i + 2, i, "o"); }
  set4(mx, my, ".");
}

/** 🏛️ 柱子阵 — 稀疏柱群，留出宽敞通道 */
function buildPillarsMap(w: number, h: number, _g: TileType[][], _mx: number, _my: number, _set: (x: number, y: number, t: TileType) => void, set4: (x: number, y: number, t: TileType) => void) {
  for (let x = 3; x < w - 3; x += 5) {
    for (let y = 3; y < h - 3; y += 5) { set4(x, y, "x"); }
  }
  for (let i = 4; i < w - 4; i += 8) { set4(i, i, "o"); }
}

/** 🌊 沼泽半岛 — 边缘水域，中间开阔 */
function buildSwampMap(w: number, h: number, g: TileType[][], mx: number, my: number, set: (x: number, y: number, t: TileType) => void, set4: (x: number, y: number, t: TileType) => void) {
  for (let x = 2; x < w - 2; x++) {
    for (let y = 2; y < h - 2; y++) {
      if ((Math.abs(x - mx) > 6 || Math.abs(y - my) > 6) && (x + y) % 5 === 0) set(x, y, "~");
      if ((x + y) % 7 === 2 && x > 4 && x < w - 5) set(x, y, "m");
    }
  }
  for (let i = 0; i < w; i++) { set(i, my, "."); set(i, my - 1, "."); }
  for (let i = 0; i < h; i++) { set(mx, i, "."); set(mx - 1, i, "."); }
  set4(mx + 3, my + 3, "o"); set4(mx - 3, my - 3, "o");
}

/** 🏰 堡垒要塞 — 单层环形墙+角落掩体 */
function buildFortressMap(w: number, h: number, _g: TileType[][], mx: number, my: number, set: (x: number, y: number, t: TileType) => void, set4: (x: number, y: number, t: TileType) => void) {
  const r = Math.floor(Math.min(w, h) / 2) - 3;
  for (let i = r; i < w - r; i++) { if (i % 4 !== 0) { set(i, r, "x"); set(i, h - 1 - r, "x"); } }
  for (let i = r; i < h - r; i++) { if (i % 4 !== 0) { set(r, i, "x"); set(w - 1 - r, i, "x"); } }
  set4(mx, my, "o");
}

/** 💀 死亡回廊 — 十字走廊+少量陷阱 */
function buildDeathMap(w: number, h: number, _g: TileType[][], mx: number, my: number, set: (x: number, y: number, t: TileType) => void, set4: (x: number, y: number, t: TileType) => void) {
  for (let i = 2; i < w - 2; i++) { if (i % 5 !== 0) { set(i, my - 1, "x"); set(i, my + 1, "x"); } }
  for (let i = 2; i < h - 2; i++) { if (i % 5 !== 0) { set(mx - 1, i, "x"); set(mx + 1, i, "x"); } }
  for (let i = 4; i < w - 4; i += 8) { set4(i, i, "t"); }
}

/** 🏯 禅意庭院 — 对称石块+环形沙地(泥沼减速) */
function buildZenMap(w: number, h: number, _g: TileType[][], mx: number, my: number, set: (x: number, y: number, t: TileType) => void, set4: (x: number, y: number, t: TileType) => void) {
  for (let i = 3; i < w - 3; i += 5) { set4(i, my - 2, "x"); set4(i, my + 2, "x"); }
  for (let i = 3; i < h - 3; i += 5) { set4(mx - 2, i, "x"); set4(mx + 2, i, "x"); }
  for (let x = 3; x < w - 3; x++) {
    for (let y = 3; y < h - 3; y++) {
      const d = Math.sqrt((x - mx) ** 2 + (y - my) ** 2);
      if (d > 4 && d < 6 && (x + y) % 3 === 0) set(x, y, "m");
    }
  }
  set4(3, 3, "o"); set4(w - 4, 3, "o");
}

/** 🌋 火山炼狱 — 中心水域(熔岩)+辐射状岩石+边缘草丛 */
function buildVolcanoMap(w: number, h: number, _g: TileType[][], mx: number, my: number, set: (x: number, y: number, t: TileType) => void, _set4: (x: number, y: number, t: TileType) => void) {
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      const d = Math.sqrt((x - mx) ** 2 + (y - my) ** 2);
      if (d < 2.5) set(x, y, "~");
      else if (d < 4 && (x + y) % 3 === 0) set(x, y, "x");
      else if (d > 7 && (x + y) % 5 === 0) set(x, y, "o");
    }
  }
  for (let i = 0; i < w; i++) { set(i, my, "."); }
  for (let i = 0; i < h; i++) { set(mx, i, "."); }
}

/** 🏚️ 废墟都市 — 不规则墙块+泥沼(瓦砾)+草丛(植被) */
function buildRuinsMap(w: number, h: number, _g: TileType[][], mx: number, my: number, set: (x: number, y: number, t: TileType) => void, set4: (x: number, y: number, t: TileType) => void) {
  for (let x = 3; x < w - 3; x += 4) {
    for (let y = 3; y < h - 3; y += 4) {
      if ((x + y) % 7 !== 0) set4(x, y, "x");
      if ((x + y) % 5 === 0) set4(x + 1, y + 1, "m");
    }
  }
  for (let x = 2; x < w - 2; x += 6) {
    for (let y = 2; y < h - 2; y += 6) { set4(x, y, "o"); }
  }
  for (let i = 0; i < w; i += 2) { set(i, my, "."); set(i, my + 1, "."); }
  for (let i = 0; i < h; i += 2) { set(mx, i, "."); set(mx + 1, i, "."); }
}

/** 🔮 远古神殿 — 同心矩形墙+四角陷阱+中央草丛 */
function buildTempleMap(w: number, h: number, _g: TileType[][], mx: number, my: number, set: (x: number, y: number, t: TileType) => void, set4: (x: number, y: number, t: TileType) => void) {
  const r1 = Math.floor(Math.min(w, h) / 2) - 2;
  const r2 = r1 - 3;
  for (let i = r1; i < w - r1; i++) { set(i, r1, "x"); set(i, h - 1 - r1, "x"); }
  for (let i = r1; i < h - r1; i++) { set(r1, i, "x"); set(w - 1 - r1, i, "x"); }
  for (let i = r2; i < w - r2; i++) { if (i % 3 !== 0) { set(i, r2, "x"); set(i, h - 1 - r2, "x"); } }
  for (let i = r2; i < h - r2; i++) { if (i % 3 !== 0) { set(r2, i, "x"); set(w - 1 - r2, i, "x"); } }
  set4(mx, my, "o");
  set4(r1 + 2, r1 + 2, "t"); set4(w - r1 - 3, r1 + 2, "t");
}

/** 🏔️ 雪山要塞 — 不对称石壁+泥沼(雪地)+山顶水域 */
function buildMountainMap(w: number, h: number, g: TileType[][], mx: number, my: number, set: (x: number, y: number, t: TileType) => void, set4: (x: number, y: number, t: TileType) => void) {
  for (let x = 2; x < w - 2; x += 3) {
    for (let y = 2; y < h - 2; y += 4) { set(x, y, "x"); set(w - 1 - x, h - 1 - y, "x"); }
  }
  for (let x = 1; x < w - 1; x++) {
    for (let y = 1; y < h - 1; y++) {
      if ((x + y * 2) % 7 === 0 && g[x][y] === ".") set(x, y, "m");
    }
  }
  set4(mx, my, "~"); set4(mx + 1, my, "~"); set4(mx - 1, my, "~");
  set4(2, 2, "o"); set4(w - 3, h - 3, "o");
}

/** 预设地图注册表 — 每个预设对应一个独立构建函数 */
const PRESET_BUILDERS: Record<string, PresetBuilder> = {
  arena: buildArenaMap,
  cross: buildCrossMap,
  pillars: buildPillarsMap,
  swamp: buildSwampMap,
  fortress: buildFortressMap,
  death: buildDeathMap,
  zen: buildZenMap,
  volcano: buildVolcanoMap,
  ruins: buildRuinsMap,
  temple: buildTempleMap,
  mountain: buildMountainMap,
};

/** 🔥 手绘地图模板 — 对称设计，战术丰富 */
function buildPresetMap(width: number, height: number, preset: string): TileType[][] {
  const g = Array.from({ length: width }, () => Array(height).fill("." as TileType));
  const mx = Math.floor(width / 2), my = Math.floor(height / 2);
  // 安全区：4个出生角
  const safe = (x: number, y: number) =>
    (x <= 1 && y <= 1) || (x <= 1 && y >= height - 2) ||
    (x >= width - 2 && y <= 1) || (x >= width - 2 && y >= height - 2);
  const set = (x: number, y: number, t: TileType) => { if (!safe(x, y)) g[x][y] = t; };
  const set4 = (x: number, y: number, t: TileType) => {
    set(x, y, t); set(width - 1 - x, y, t);
    set(x, height - 1 - y, t); set(width - 1 - x, height - 1 - y, t);
  };

  // 查找并执行对应的预设构建器
  const builder = PRESET_BUILDERS[preset];
  if (builder) builder(width, height, g, mx, my, set, set4);

  // 确保出生点空旷
  g[0][0] = "."; g[0][1] = "."; g[1][0] = ".";
  g[0][height-1] = "."; g[0][height-2] = "."; g[1][height-1] = ".";
  g[width-1][0] = "."; g[width-1][1] = "."; g[width-2][0] = ".";
  g[width-1][height-1] = "."; g[width-1][height-2] = "."; g[width-2][height-1] = ".";
  return g;
}

export function generateMap(seed: number, config: Partial<MapConfig> = {}): GameMap {
  const cfg = { width: 16, height: 16, difficulty: "medium" as const, ...config };
  const rng = mulberry32(seed);
  const dc = DIFFICULTY_CONFIG[cfg.difficulty];
  const { width, height } = cfg;

  // 🔥 四面出生点保护: 每个角落3×3区域不能有障碍物
  const safeZones: Position[] = [
    [0,0],[0,1],[0,2],[1,0],[1,1],[1,2],[2,0],[2,1],
    [width-1,height-1],[width-1,height-2],[width-1,height-3],[width-2,height-1],[width-2,height-2],[width-3,height-1],
    [0,height-1],[0,height-2],[1,height-1],[1,height-2],[2,height-1],
    [width-1,0],[width-1,1],[width-2,0],[width-2,1],[width-3,0],
  ];
  const isSafe = (x: number, y: number) => safeZones.some(([sx,sy]) => x===sx && y===sy) ||
    safeZones.some(([sx,sy]) => Math.abs(x-sx)+Math.abs(y-sy) <= (cfg.difficulty==="easy"?3:cfg.difficulty==="medium"?2:1));
  const allPositions: Position[] = [];
  for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) allPositions.push([x, y]);

  let grid: TileType[][];
  if (cfg.preset) {
    grid = buildPresetMap(width, height, cfg.preset);
  } else {
    grid = Array.from({ length: width }, () => Array(height).fill("." as TileType));
    const totalCells = width * height;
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
  }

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
      if (map.grid[x][y] === "." && !avoid.some(([ax,ay]) => Math.abs(x-ax)+Math.abs(y-ay)<3))  // 🔥 只在空地生星
        available.push([x,y]);
  if (available.length === 0) return [Math.floor(map.width/2), Math.floor(map.height/2)];
  return available[Math.floor(rng() * available.length)];
}
