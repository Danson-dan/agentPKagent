/**
 * @Author: Danson zheng
 * @Date: 2026-06-29
 * @Description: PVE Roguelike 地牢地图生成器 — 4种算法 × 5种主题，房间+走廊+死胡同+密室结构
 *   算法: BSP(结构化堡垒) | Cellular Automata(有机洞穴) | Drunkard's Walk(蜿蜒隧道) | BSP+CA混合(废墟)
 *   主题: bunker(地下堡垒) | under_sewer(下水道) | crystal_cavern(水晶洞穴) | frozen_wastes(冰封废土) | overgrown_ruins(蔓生废墟)
 *   100% 向后兼容现有引擎的 GameMap 接口
 */
import { GameMap, TileType, Pickup, Position } from "./types";

// ============ 地牢类型定义 ============

export type DungeonTheme = "bunker" | "under_sewer" | "crystal_cavern" | "frozen_wastes" | "overgrown_ruins";
export type DungeonAlgo = "bsp" | "cellular_automata" | "drunkards_walk" | "bsp_ca_hybrid";

export interface Room {
  id: number;
  x: number; y: number; w: number; h: number;
  type: "spawn" | "boss" | "treasure" | "combat" | "junction";
  centerX: number; centerY: number;
}

export interface DungeonConfig {
  theme: DungeonTheme;
  width: number;
  height: number;
  seed: number;
}

export interface DungeonMap extends GameMap {
  theme: DungeonTheme;
  rooms: Room[];
  spawnRoom: Room;
  bossRoom: Room;
  secretRooms: Room[];
  deadEnds: Position[];
}

// ============ 工具函数 ============

function mulberry32(seed: number): () => number {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

/** 曼哈顿距离 */
function manhattan(a: Position, b: Position): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}

// ============ 主题配置 — 按层层数选择 ============

export const DUNGEON_THEME_PROGRESSION: Record<number, DungeonConfig> = {
  1:  { theme: "bunker",          width: 20, height: 20, seed: 0 },
  2:  { theme: "bunker",          width: 22, height: 22, seed: 0 },
  3:  { theme: "under_sewer",     width: 22, height: 22, seed: 0 },
  4:  { theme: "under_sewer",     width: 24, height: 24, seed: 0 },
  5:  { theme: "crystal_cavern",  width: 24, height: 24, seed: 0 },
  6:  { theme: "crystal_cavern",  width: 26, height: 26, seed: 0 },
  7:  { theme: "frozen_wastes",   width: 26, height: 26, seed: 0 },
  8:  { theme: "frozen_wastes",   width: 28, height: 28, seed: 0 },
  9:  { theme: "overgrown_ruins", width: 28, height: 28, seed: 0 },
  10: { theme: "overgrown_ruins", width: 30, height: 30, seed: 0 },
};

/** 根据层数获取地牢配置 */
export function getDungeonConfig(level: number, seed: number): DungeonConfig {
  const base = DUNGEON_THEME_PROGRESSION[level] || DUNGEON_THEME_PROGRESSION[1];
  return { ...base, seed };
}

// ============ 算法 1: BSP (Binary Space Partitioning) — bunker ============

interface BSPNode {
  x: number; y: number; w: number; h: number;
  left?: BSPNode; right?: BSPNode;
  room?: Room;
}

function bspPartition(node: BSPNode, rng: () => number, depth: number, maxDepth: number, minSize: number): void {
  if (depth >= maxDepth) return;

  const canSplitH = node.h >= minSize * 2;
  const canSplitV = node.w >= minSize * 2;
  if (!canSplitH && !canSplitV) return;

  // 随机选择分裂方向
  const splitH = canSplitH && (!canSplitV || rng() > 0.5);

  if (splitH) {
    const split = randInt(rng, Math.floor(node.h * 0.3), Math.floor(node.h * 0.7));
    node.left = { x: node.x, y: node.y, w: node.w, h: split };
    node.right = { x: node.x, y: node.y + split, w: node.w, h: node.h - split };
  } else {
    const split = randInt(rng, Math.floor(node.w * 0.3), Math.floor(node.w * 0.7));
    node.left = { x: node.x, y: node.y, w: split, h: node.h };
    node.right = { x: node.x + split, y: node.y, w: node.w - split, h: node.h };
  }
  bspPartition(node.left!, rng, depth + 1, maxDepth, minSize);
  bspPartition(node.right!, rng, depth + 1, maxDepth, minSize);
}

function bspCollectLeaves(node: BSPNode): BSPNode[] {
  if (!node.left && !node.right) return [node];
  return [...(node.left ? bspCollectLeaves(node.left) : []), ...(node.right ? bspCollectLeaves(node.right) : [])];
}

/** 在 BSP 叶子节点内放置房间 */
function placeRoomsInBSP(leaves: BSPNode[], rng: () => number, minRoomSize: number): Room[] {
  const rooms: Room[] = [];
  for (let i = 0; i < leaves.length; i++) {
    const leaf = leaves[i];
    const margin = 1;
    // 🔥 确保房间不超出叶子边界
    const maxRw = Math.max(minRoomSize, leaf.w - margin * 2);
    const maxRh = Math.max(minRoomSize, leaf.h - margin * 2);
    const rw = Math.min(maxRw, randInt(rng, minRoomSize, maxRw));
    const rh = Math.min(maxRh, randInt(rng, minRoomSize, maxRh));
    const maxRx = Math.max(margin, leaf.w - rw - margin);
    const maxRy = Math.max(margin, leaf.h - rh - margin);
    const rx = leaf.x + randInt(rng, margin, Math.max(margin, maxRx));
    const ry = leaf.y + randInt(rng, margin, Math.max(margin, maxRy));
    rooms.push({
      id: i + 1,
      x: rx, y: ry, w: rw, h: rh,
      type: "combat",
      centerX: Math.floor(rx + rw / 2),
      centerY: Math.floor(ry + rh / 2),
    });
  }
  return rooms;
}

/** L 形走廊连接两个房间 */
function carveLShapedCorridor(grid: TileType[][], from: Room, to: Room, rng: () => number): void {
  let cx = from.centerX, cy = from.centerY;
  const tx = to.centerX, ty = to.centerY;

  // 随机选择先水平还是先垂直（使用种子RNG保证确定性）
  if (rng() > 0.5) {
    // 先横后纵
    while (cx !== tx) { cx += cx < tx ? 1 : -1; carveCorridorTile(grid, cx, cy, 2); }
    while (cy !== ty) { cy += cy < ty ? 1 : -1; carveCorridorTile(grid, cx, cy, 2); }
  } else {
    // 先纵后横
    while (cy !== ty) { cy += cy < ty ? 1 : -1; carveCorridorTile(grid, cx, cy, 2); }
    while (cx !== tx) { cx += cx < tx ? 1 : -1; carveCorridorTile(grid, cx, cy, 2); }
  }
}

/** 在地图格子上雕刻走廊（指定宽度） */
function carveCorridorTile(grid: TileType[][], cx: number, cy: number, width: number): void {
  const r = Math.floor(width / 2);
  for (let dx = -r; dx <= r; dx++) {
    for (let dy = -r; dy <= r; dy++) {
      const nx = cx + dx, ny = cy + dy;
      if (nx >= 0 && nx < grid.length && ny >= 0 && ny < grid[0].length) {
        grid[nx][ny] = ".";
      }
    }
  }
}

/** 填充房间内部为可通行区域 */
function carveRoom(grid: TileType[][], room: Room): void {
  for (let x = room.x; x < room.x + room.w; x++) {
    for (let y = room.y; y < room.y + room.h; y++) {
      if (x >= 0 && x < grid.length && y >= 0 && y < grid[0].length) {
        grid[x][y] = ".";
      }
    }
  }
}

function generateBSP(config: DungeonConfig, rng: () => number): { grid: TileType[][]; rooms: Room[]; spawnRoom: Room; bossRoom: Room } {
  const { width, height } = config;
  // 初始化全墙
  const grid: TileType[][] = Array.from({ length: width }, () => Array(height).fill("x" as TileType));

  const root: BSPNode = { x: 0, y: 0, w: width, h: height };
  bspPartition(root, rng, 0, 4, 5);
  const leaves = bspCollectLeaves(root);

  const minRoomSize = 4;
  const rooms = placeRoomsInBSP(leaves, rng, minRoomSize);

  // 雕刻所有房间
  for (const room of rooms) carveRoom(grid, room);

  // 用 MST 连接房间（Prim 算法，距离 = 曼哈顿距离）
  const connected = new Set<number>([0]);
  const corridors: [Room, Room][] = [];
  while (connected.size < rooms.length) {
    let bestDist = Infinity, bestPair: [Room, Room] | null = null;
    for (const i of connected) {
      for (let j = 0; j < rooms.length; j++) {
        if (connected.has(j)) continue;
        const d = manhattan([rooms[i].centerX, rooms[i].centerY], [rooms[j].centerX, rooms[j].centerY]);
        if (d < bestDist) { bestDist = d; bestPair = [rooms[i], rooms[j]]; }
      }
    }
    if (bestPair) {
      corridors.push(bestPair);
      connected.add(bestPair[1].id - 1);
    }
  }

  // 雕刻所有走廊
  for (const [a, b] of corridors) carveLShapedCorridor(grid, a, b, rng);

  // 添加 15% 额外连接形成环路
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 2; j < rooms.length; j++) {
      if (rng() < 0.15) carveLShapedCorridor(grid, rooms[i], rooms[j], rng);
    }
  }

  // 生成点 = 距离入口最远的房间，Boss = 距离生成点最远的房间
  rooms[0].type = "spawn";
  const spawnRoom = rooms[0];

  let farthestFromSpawn: Room = rooms[0];
  let maxDist = 0;
  for (const room of rooms) {
    const d = manhattan([spawnRoom.centerX, spawnRoom.centerY], [room.centerX, room.centerY]);
    if (d > maxDist) { maxDist = d; farthestFromSpawn = room; }
  }
  farthestFromSpawn.type = "boss";
  const bossRoom = farthestFromSpawn;

  // 标记走廊交汇处和死胡同
  for (const room of rooms) {
    if (room.type === "combat") {
      const isJunction = corridors.filter(([a, b]) => a === room || b === room).length >= 2;
      if (isJunction && room !== spawnRoom && room !== bossRoom) room.type = "junction";
    }
  }

  return { grid, rooms, spawnRoom, bossRoom };
}

// ============ 算法 2: Cellular Automata — crystal_cavern, frozen_wastes ============

function generateCA(config: DungeonConfig, rng: () => number, fillProb: number, iterations: number): { grid: TileType[][]; rooms: Room[]; spawnRoom: Room; bossRoom: Room } {
  const { width, height } = config;

  // 初始化：随机 45% 墙壁
  const grid: TileType[][] = Array.from({ length: width }, () => Array(height).fill("." as TileType));
  for (let x = 1; x < width - 1; x++) {
    for (let y = 1; y < height - 1; y++) {
      if (rng() < fillProb) grid[x][y] = "x";
    }
  }

  // 边界保持墙壁
  for (let x = 0; x < width; x++) { grid[x][0] = "x"; grid[x][height - 1] = "x"; }
  for (let y = 0; y < height; y++) { grid[0][y] = "x"; grid[width - 1][y] = "x"; }

  // 元胞自动机平滑 (4-5规则)
  for (let iter = 0; iter < iterations; iter++) {
    const next: TileType[][] = Array.from({ length: width }, (_, x) => [...grid[x]]);
    for (let x = 1; x < width - 1; x++) {
      for (let y = 1; y < height - 1; y++) {
        let wallNeighbors = 0;
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++)
            if (grid[x + dx][y + dy] === "x") wallNeighbors++;
        if (wallNeighbors >= 5) next[x][y] = "x";
        else if (wallNeighbors <= 3) next[x][y] = ".";
      }
    }
    for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) grid[x][y] = next[x][y];
  }

  // 洪水填充找最大连通区域
  const visited: boolean[][] = Array.from({ length: width }, () => Array(height).fill(false));
  const floodFill = (sx: number, sy: number): Position[] => {
    const tiles: Position[] = [];
    const stack: Position[] = [[sx, sy]];
    visited[sx][sy] = true;
    while (stack.length > 0) {
      const [cx, cy] = stack.pop()!;
      tiles.push([cx, cy]);
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx > 0 && nx < width - 1 && ny > 0 && ny < height - 1 && !visited[nx][ny] && grid[nx][ny] === ".") {
          visited[nx][ny] = true;
          stack.push([nx, ny]);
        }
      }
    }
    return tiles;
  };

  let largestCave: Position[] = [];
  for (let x = 1; x < width - 1; x++) {
    for (let y = 1; y < height - 1; y++) {
      if (!visited[x][y] && grid[x][y] === ".") {
        const cave = floodFill(x, y);
        if (cave.length > largestCave.length) largestCave = cave;
      }
    }
  }

  // 填充所有不连通区域
  const inLargest = new Set(largestCave.map(([x, y]) => `${x},${y}`));
  for (let x = 1; x < width - 1; x++) {
    for (let y = 1; y < height - 1; y++) {
      if (grid[x][y] === "." && !inLargest.has(`${x},${y}`)) grid[x][y] = "x";
    }
  }

  // 在洞穴中创建"房间"（找到开阔区域）
  const rooms: Room[] = [];
  const roomCenters = findOpenAreas(grid, width, height, 6);
  for (let i = 0; i < roomCenters.length; i++) {
    const [cx, cy] = roomCenters[i];
    rooms.push({
      id: i + 1, x: cx - 3, y: cy - 3, w: 6, h: 6,
      type: "combat",
      centerX: cx, centerY: cy,
    });
  }
  if (rooms.length < 2) {
    // 兜底：在可通行区域放两个房间
    const openTiles = largestCave.filter(([x, y]) => x > 3 && x < width - 4 && y > 3 && y < height - 4);
    for (let i = rooms.length; i < 2; i++) {
      const idx = Math.floor(rng() * openTiles.length);
      const [cx, cy] = openTiles[idx];
      rooms.push({ id: i + 1, x: cx - 2, y: cy - 2, w: 4, h: 4, type: "combat", centerX: cx, centerY: cy });
    }
  }

  rooms[0].type = "spawn";
  const spawnRoom = rooms[0];
  rooms[rooms.length - 1].type = "boss";
  const bossRoom = rooms[rooms.length - 1];

  return { grid, rooms, spawnRoom, bossRoom };
}

/** 找到网格中的开阔区域中心 */
function findOpenAreas(grid: TileType[][], width: number, height: number, minSize: number): Position[] {
  const centers: Position[] = [];
  const checked: boolean[][] = Array.from({ length: width }, () => Array(height).fill(false));

  for (let x = 2; x < width - 2; x += 4) {
    for (let y = 2; y < height - 2; y += 4) {
      if (checked[x][y]) continue;
      // 检查该点周围是否有足够的开放空间
      let openCount = 0;
      for (let dx = -3; dx <= 3; dx++)
        for (let dy = -3; dy <= 3; dy++)
          if (x + dx > 0 && x + dx < width - 1 && y + dy > 0 && y + dy < height - 1 && grid[x + dx][y + dy] === ".")
            openCount++;
      if (openCount >= minSize * minSize * 0.5) {
        centers.push([x, y]);
        // 标记已检查
        for (let dx = -4; dx <= 4; dx++)
          for (let dy = -4; dy <= 4; dy++)
            if (x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height)
              checked[x + dx][y + dy] = true;
      }
    }
  }
  return centers;
}

// ============ 算法 3: Drunkard's Walk — under_sewer ============

function generateDrunkardsWalk(config: DungeonConfig, rng: () => number): { grid: TileType[][]; rooms: Room[]; spawnRoom: Room; bossRoom: Room } {
  const { width, height } = config;
  // 初始全墙
  const grid: TileType[][] = Array.from({ length: width }, () => Array(height).fill("x" as TileType));

  const walkers = 4;
  const stepsPerWalker = Math.floor((width * height) / walkers / 5);
  const digRadius = 2;

  // 多个醉汉从不同位置出发
  const starts: Position[] = [];
  for (let i = 0; i < walkers; i++) {
    starts.push([randInt(rng, 2, width - 3), randInt(rng, 2, height - 3)]);
  }

  // 所有醉汉开始挖掘
  const walkerPositions = starts.map(s => ({ x: s[0], y: s[1], dir: randInt(rng, 0, 3) }));
  const dirs: [number, number][] = [[0, -1], [0, 1], [-1, 0], [1, 0]];

  for (let step = 0; step < stepsPerWalker; step++) {
    for (const w of walkerPositions) {
      // 挖掘当前区域（半径 = digRadius）
      for (let dx = -digRadius; dx <= digRadius; dx++) {
        for (let dy = -digRadius; dy <= digRadius; dy++) {
          const nx = w.x + dx, ny = w.y + dy;
          if (nx > 0 && nx < width - 1 && ny > 0 && ny < height - 1) grid[nx][ny] = ".";
        }
      }
      // 有时转弯
      if (rng() < 0.3) w.dir = randInt(rng, 0, 3);
      w.x += dirs[w.dir][0]; w.y += dirs[w.dir][1];
      w.x = Math.max(1, Math.min(width - 2, w.x));
      w.y = Math.max(1, Math.min(height - 2, w.y));
    }
  }

  // 找房间（开阔区域）
  const roomCenters = findOpenAreas(grid, width, height, 4);
  const rooms: Room[] = [];
  for (let i = 0; i < Math.min(roomCenters.length, 8); i++) {
    const [cx, cy] = roomCenters[i];
    rooms.push({ id: i + 1, x: cx - 3, y: cy - 3, w: 6, h: 6, type: "combat", centerX: cx, centerY: cy });
  }

  if (rooms.length < 2) {
    // 兜底
    rooms.push({ id: 1, x: 1, y: 1, w: 5, h: 5, type: "spawn", centerX: 3, centerY: 3 });
    rooms.push({ id: 2, x: width - 6, y: height - 6, w: 5, h: 5, type: "boss", centerX: width - 4, centerY: height - 4 });
  }

  // 确保连通性 — 用 L 形走廊连接所有房间
  for (let i = 0; i < rooms.length - 1; i++) {
    carveLShapedCorridor(grid, rooms[i], rooms[i + 1], rng);
  }

  rooms[0].type = "spawn";
  const spawnRoom = rooms[0];
  rooms[rooms.length - 1].type = "boss";
  const bossRoom = rooms[rooms.length - 1];

  return { grid, rooms, spawnRoom, bossRoom };
}

// ============ 算法 4: BSP + CA 混合 — overgrown_ruins ============

function generateBspCaHybrid(config: DungeonConfig, rng: () => number): { grid: TileType[][]; rooms: Room[]; spawnRoom: Room; bossRoom: Room } {
  // 先用 BSP 创建结构
  const bsp = generateBSP(config, rng);

  // 再用低密度 CA 添加有机噪声（模拟植被/废墟侵蚀）
  for (let iter = 0; iter < 2; iter++) {
    const next: TileType[][] = Array.from({ length: config.width }, (_, x) => [...bsp.grid[x]]);
    for (let x = 1; x < config.width - 1; x++) {
      for (let y = 1; y < config.height - 1; y++) {
        if (bsp.grid[x][y] === "x") {
          // 墙壁有概率被"侵蚀"成空地（30%）
          let floorNeighbors = 0;
          for (let dx = -1; dx <= 1; dx++)
            for (let dy = -1; dy <= 1; dy++)
              if (bsp.grid[x + dx][y + dy] === ".") floorNeighbors++;
          if (floorNeighbors >= 5 && rng() < 0.3) next[x][y] = ".";
        }
      }
    }
    bsp.grid = next;
  }

  return bsp;
}

// ============ 主题装饰 — 在地牢结构上叠加主题地形 ============

function applyThemeDecoration(grid: TileType[][], theme: DungeonTheme, rooms: Room[], rng: () => number): void {
  const width = grid.length, height = grid[0].length;
  const isInRoom = (x: number, y: number) => rooms.some(r => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);

  switch (theme) {
    case "bunker":
      // 军事堡垒 — 走廊放沙袋(草丛)，房间放少量掩体
      for (let x = 1; x < width - 1; x++) {
        for (let y = 1; y < height - 1; y++) {
          if (grid[x][y] === "x" && rng() < 0.05) grid[x][y] = "o"; // 沙袋=草丛
        }
      }
      // 在走廊交汇处放陷阱（雷区）
      for (const room of rooms) {
        if (room.type === "junction") {
          for (let dx = -4; dx <= 4; dx += 4) {
            for (let dy = -4; dy <= 4; dy += 4) {
              const tx = room.centerX + dx, ty = room.centerY + dy;
              if (tx > 0 && tx < width - 1 && ty > 0 && ty < height - 1 && grid[tx][ty] === "." && !isInRoom(tx, ty) && rng() < 0.3)
                grid[tx][ty] = "t";
            }
          }
        }
      }
      break;

    case "under_sewer":
      // 下水道 — 地面泥沼(减速)和水域(不可通行)+毒池(陷阱)
      for (let x = 1; x < width - 1; x++) {
        for (let y = 1; y < height - 1; y++) {
          if (grid[x][y] === "." && !isInRoom(x, y)) {
            if (rng() < 0.15) grid[x][y] = "m";  // 泥沼
            else if (rng() < 0.06) grid[x][y] = "~"; // 水域
            else if (rng() < 0.04) grid[x][y] = "t"; // 毒池
          }
        }
      }
      break;

    case "crystal_cavern":
      // 水晶洞穴 — 洞穴边缘放水晶墙(草丛=可碎)，中心开阔
      for (let x = 1; x < width - 1; x++) {
        for (let y = 1; y < height - 1; y++) {
          if (grid[x][y] === "x") {
            // 薄墙变水晶（草丛=可碎），厚墙保留
            let wallNeighbors = 0;
            for (let dx = -1; dx <= 1; dx++)
              for (let dy = -1; dy <= 1; dy++)
                if (grid[x + dx]?.[y + dy] === "x") wallNeighbors++;
            if (wallNeighbors <= 4) grid[x][y] = "o"; // 薄水晶墙
          }
          if (grid[x][y] === "." && !isInRoom(x, y) && rng() < 0.03) {
            grid[x][y] = "t"; // 不稳定水晶=陷阱
          }
        }
      }
      break;

    case "frozen_wastes":
      // 冰封废土 — 泥沼=冰面滑行，水域=深冰不可通，草丛=透明冰墙
      for (let x = 1; x < width - 1; x++) {
        for (let y = 1; y < height - 1; y++) {
          if (grid[x][y] === "." && !isInRoom(x, y) && rng() < 0.2) {
            grid[x][y] = "m"; // 冰面=滑行
          }
          if (grid[x][y] === "x" && rng() < 0.15) {
            grid[x][y] = "o"; // 透明冰墙=草丛(可见不可射)
          }
          if (grid[x][y] === "." && !isInRoom(x, y) && rng() < 0.03) {
            grid[x][y] = "~"; // 薄冰=不可通行（不在房间内）
          }
        }
      }
      break;

    case "overgrown_ruins":
      // 蔓生废墟 — 墙壁变草丛(植被)，陷阱点缀
      for (let x = 1; x < width - 1; x++) {
        for (let y = 1; y < height - 1; y++) {
          if (grid[x][y] === "x" && rng() < 0.25) {
            grid[x][y] = "o"; // 废墟植被
          }
          if (grid[x][y] === "." && !isInRoom(x, y) && rng() < 0.05) {
            grid[x][y] = "t"; // 荆棘陷阱
          }
          if (grid[x][y] === "." && rng() < 0.03) {
            grid[x][y] = "m"; // 泥沼=藤蔓缠绕
          }
        }
      }
      break;
  }
}

// ============ 密室生成 ============

function generateSecretRooms(grid: TileType[][], rooms: Room[], dungeonRooms: Room[], rng: () => number): Room[] {
  const width = grid.length, height = grid[0].length;
  const secretRooms: Room[] = [];
  const attempts = 3;

  for (let a = 0; a < attempts; a++) {
    // 在远离主要房间的墙壁区域找位置
    let bestX = 0, bestY = 0, bestDist = 0;
    for (let x = 5; x < width - 5; x++) {
      for (let y = 5; y < height - 5; y++) {
        if (grid[x][y] !== "x") continue;
        // 检查周围是否有足够的墙壁空间（密室大小 4x4）
        let wallCount = 0;
        for (let dx = -2; dx <= 2; dx++)
          for (let dy = -2; dy <= 2; dy++)
            if (grid[x + dx]?.[y + dy] === "x") wallCount++;
        if (wallCount < 16) continue;

        // 计算到最近房间的距离
        let minDist = Infinity;
        for (const room of rooms) {
          const d = manhattan([x, y], [room.centerX, room.centerY]);
          if (d < minDist) minDist = d;
        }
        if (minDist > bestDist) { bestDist = minDist; bestX = x; bestY = y; }
      }
    }

    if (bestDist > 4) {
      // 挖掘密室
      const sr: Room = { id: 100 + a, x: bestX - 2, y: bestY - 2, w: 4, h: 4, type: "treasure", centerX: bestX, centerY: bestY };
      carveRoom(grid, sr);
      // 挖一条窄走廊连接到最近的主房间
      let nearestRoom = rooms[0], nearestDist = Infinity;
      for (const room of rooms) {
        const d = manhattan([bestX, bestY], [room.centerX, room.centerY]);
        if (d < nearestDist) { nearestDist = d; nearestRoom = room; }
      }
      carveLShapedCorridor(grid, sr, nearestRoom, rng);
      secretRooms.push(sr);
      rooms.push(sr);
    }
  }

  return secretRooms;
}

// ============ 主入口 ============

export function generateDungeon(config: DungeonConfig): DungeonMap {
  const rng = mulberry32(config.seed);
  const { theme } = config;

  let result: { grid: TileType[][]; rooms: Room[]; spawnRoom: Room; bossRoom: Room };

  switch (theme) {
    case "bunker":
      result = generateBSP(config, rng);
      break;
    case "crystal_cavern":
      result = generateCA(config, rng, 0.45, 4);
      break;
    case "under_sewer":
      result = generateDrunkardsWalk(config, rng);
      break;
    case "frozen_wastes":
      result = generateCA(config, rng, 0.38, 5);
      break;
    case "overgrown_ruins":
      result = generateBspCaHybrid(config, rng);
      break;
    default:
      result = generateBSP(config, rng);
  }

  // 🔥 先生成密室，再应用主题装饰（让密室也有主题特色）
  const secretRooms = generateSecretRooms(result.grid, result.rooms, result.rooms, rng);

  // 应用主题装饰
  applyThemeDecoration(result.grid, theme, [...result.rooms, ...secretRooms], rng);

  // 找死胡同（只有一个出口的开放格）
  const deadEnds: Position[] = [];
  for (let x = 1; x < config.width - 1; x++) {
    for (let y = 1; y < config.height - 1; y++) {
      if (result.grid[x][y] !== ".") continue;
      let exits = 0;
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        if (result.grid[x + dx]?.[y + dy] === ".") exits++;
      }
      if (exits === 1) deadEnds.push([x, y]);
    }
  }

  // 确保出生点空旷
  const sx = result.spawnRoom.centerX, sy = result.spawnRoom.centerY;
  for (let dx = -2; dx <= 2; dx++)
    for (let dy = -2; dy <= 2; dy++)
      if (sx + dx > 0 && sx + dx < config.width - 1 && sy + dy > 0 && sy + dy < config.height - 1)
        if (result.grid[sx + dx][sy + dy] !== "x")
          result.grid[sx + dx][sy + dy] = ".";

  // 放置拾取道具 — 集中在密室和死胡同
  const pickups: Pickup[] = [];
  const pickupTypes = ["star", "health", "speed_boost", "shield", "skill_refresh"] as const;
  const pickupPositions: Position[] = [
    ...secretRooms.map(r => [r.centerX, r.centerY] as Position),
    ...deadEnds,
  ];
  // Fisher-Yates 洗牌（无偏均匀分布）
  const shuffledPickups = [...pickupPositions];
  for (let i = shuffledPickups.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffledPickups[i], shuffledPickups[j]] = [shuffledPickups[j], shuffledPickups[i]];
  }
  for (let i = 0; i < Math.min(shuffledPickups.length, 10); i++) {
    const [px, py] = shuffledPickups[i];
    if (result.grid[px][py] === ".") {
      pickups.push({ position: [px, py], type: pickupTypes[i % pickupTypes.length], respawnFrames: 300 });
    }
  }

  return {
    width: config.width,
    height: config.height,
    grid: result.grid,
    difficulty: config.width <= 22 ? "easy" : config.width <= 26 ? "medium" : "hard",
    name: getThemeName(theme),
    theme,
    rooms: result.rooms,
    spawnRoom: result.spawnRoom,
    bossRoom: result.bossRoom,
    secretRooms,
    deadEnds,
    pickups,
  };
}

function getThemeName(theme: DungeonTheme): string {
  const names: Record<DungeonTheme, string> = {
    bunker: "🏭 地下堡垒",
    under_sewer: "🕳️ 下水道",
    crystal_cavern: "💎 水晶洞穴",
    frozen_wastes: "❄️ 冰封废土",
    overgrown_ruins: "🏛️ 蔓生废墟",
  };
  return names[theme];
}

/** 与现有 generateMap 兼容的统一入口 */
export { generateDungeon as generatePVEMap };
