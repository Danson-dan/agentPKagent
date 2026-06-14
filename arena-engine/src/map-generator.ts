/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 地图生成器：10x10网格、随机/对称地图、墙壁与草丛放置、星星刷新位置计算
 */

/**
 * 地图生成器
 * 生成 10×10 网格地图，包含空地、墙壁、草丛
 */

import { GameMap, Position, TileType } from "./types";

/** 简易伪随机数生成器（mulberry32，可重现） */
function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 洗牌 */
function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface MapConfig {
  width: number;
  height: number;
  walls: number;        // 墙壁数量 (3-8)
  grass: number;        // 草丛数量 (2-6)
  symmetric: boolean;   // 是否对称地图
}

const DEFAULT_CONFIG: MapConfig = {
  width: 10,
  height: 10,
  walls: 5,
  grass: 4,
  symmetric: false,
};

/**
 * 生成随机地图
 */
export function generateMap(
  seed: number,
  config: Partial<MapConfig> = {}
): GameMap {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const rng = mulberry32(seed);
  const { width, height, walls, grass } = cfg;

  // 初始化空地
  const grid: TileType[][] = Array.from({ length: width }, () =>
    Array.from({ length: height }, () => "." as TileType)
  );

  // 生成所有可用位置（排除出生点附近）
  const spawnZones = [
    [0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [2, 0],
    [width-1, height-1], [width-1, height-2], [width-1, height-3],
    [width-2, height-1], [width-2, height-2], [width-3, height-1],
  ];

  const available: Position[] = [];
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      if (!spawnZones.some(([sx, sy]) => sx === x && sy === y)) {
        available.push([x, y]);
      }
    }
  }

  const shuffled = shuffle(available, rng);

  // 放置墙壁
  const wallCount = Math.min(walls, shuffled.length);
  for (let i = 0; i < wallCount; i++) {
    const [x, y] = shuffled[i];
    grid[x][y] = "x";
  }

  // 放置草丛（不与墙壁重叠）
  let placed = 0;
  for (let i = wallCount; i < shuffled.length && placed < grass; i++) {
    const [x, y] = shuffled[i];
    if (grid[x][y] === ".") {
      // 草丛不能紧邻出生点
      const nearSpawn = spawnZones.some(
        ([sx, sy]) => Math.abs(x - sx) + Math.abs(y - sy) <= 1
      );
      if (!nearSpawn) {
        grid[x][y] = "o";
        placed++;
      }
    }
  }

  return { width, height, grid };
}

/**
 * 生成对称地图（上半区 = 下半区镜像）
 */
export function generateSymmetricMap(
  seed: number,
  config: Partial<MapConfig> = {}
): GameMap {
  const cfg = { ...DEFAULT_CONFIG, ...config, symmetric: true };
  const rng = mulberry32(seed);
  const { width, height, walls, grass } = cfg;
  const halfHeight = Math.floor(height / 2);

  const grid: TileType[][] = Array.from({ length: width }, () =>
    Array.from({ length: height }, () => "." as TileType)
  );

  // 上半区可用位置
  const spawnZones = [
    [0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [2, 0],
  ];
  const available: Position[] = [];
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < halfHeight; y++) {
      if (!spawnZones.some(([sx, sy]) => sx === x && sy === y)) {
        available.push([x, y]);
      }
    }
  }

  const shuffled = shuffle(available, rng);

  // 放置对称的墙壁和草丛
  const halfWalls = Math.floor(walls / 2);
  const halfGrass = Math.floor(grass / 2);

  for (let i = 0; i < halfWalls && i < shuffled.length; i++) {
    const [x, y] = shuffled[i];
    grid[x][y] = "x";
    grid[x][height - 1 - y] = "x"; // 镜像
  }

  let gPlaced = 0;
  for (let i = halfWalls; i < shuffled.length && gPlaced < halfGrass; i++) {
    const [x, y] = shuffled[i];
    if (grid[x][y] === ".") {
      grid[x][y] = "o";
      grid[x][height - 1 - y] = "o";
      gPlaced++;
    }
  }

  return { width, height, grid };
}

/**
 * 在地图上搜索星星有效位置（非墙、非出生点区域）
 */
export function generateStarPosition(
  map: GameMap,
  rng: () => number,
  avoidPositions: Position[] = []
): Position {
  const available: Position[] = [];
  for (let x = 0; x < map.width; x++) {
    for (let y = 0; y < map.height; y++) {
      if (map.grid[x][y] !== "x") {
        const tooClose = avoidPositions.some(
          ([ax, ay]) => Math.abs(x - ax) + Math.abs(y - ay) < 3
        );
        if (!tooClose) {
          available.push([x, y]);
        }
      }
    }
  }

  if (available.length === 0) {
    // 兜底：地图中心
    return [Math.floor(map.width / 2), Math.floor(map.height / 2)];
  }

  return available[Math.floor(rng() * available.length)];
}

/**
 * 判断坐标是否在地图范围内
 */
export function isInBounds(map: GameMap, pos: Position): boolean {
  return pos[0] >= 0 && pos[0] < map.width && pos[1] >= 0 && pos[1] < map.height;
}

/**
 * 判断坐标是否可通行（空地或草丛）
 */
export function isWalkable(map: GameMap, pos: Position): boolean {
  if (!isInBounds(map, pos)) return false;
  return map.grid[pos[0]][pos[1]] !== "x";
}

/**
 * 判断坐标是否为草丛
 */
export function isGrass(map: GameMap, pos: Position): boolean {
  if (!isInBounds(map, pos)) return false;
  return map.grid[pos[0]][pos[1]] === "o";
}
