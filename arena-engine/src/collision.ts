/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 碰撞检测与弹道计算：子弹飞行、墙壁阻挡、草丛视野、Bresenham视线检测、炸弹爆炸范围
 */

/**
 * 碰撞检测与弹道计算
 */

import { Bullet, Direction, GameMap, Position, TileType } from "./types";

/** 方向 → 坐标偏移 */
const DIRECTION_DELTA: Record<Direction, Position> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

/**
 * 获取方向的下一个坐标
 */
export function nextPosition(pos: Position, dir: Direction, steps: number = 1): Position {
  const [dx, dy] = DIRECTION_DELTA[dir];
  return [pos[0] + dx * steps, pos[1] + dy * steps];
}

/**
 * 判断两个坐标是否相同
 */
export function positionsEqual(a: Position, b: Position): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

/**
 * 计算曼哈顿距离
 */
export function manhattanDistance(a: Position, b: Position): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}

/**
 * 计算欧几里得距离
 */
export function euclideanDistance(a: Position, b: Position): number {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2);
}

/**
 * 移动子弹，遇到墙壁或地图边界则消失
 * 返回 null 表示子弹消失
 */
export function moveBullet(
  bullet: Bullet,
  map: GameMap
): Bullet | null {
  const next = nextPosition(bullet.position, bullet.direction);

  // 出界
  if (next[0] < 0 || next[0] >= map.width || next[1] < 0 || next[1] >= map.height) {
    return null;
  }

  // 撞墙
  if (map.grid[next[0]][next[1]] === "x") {
    return null;
  }

  return { ...bullet, position: next };
}

/**
 * 检查坦克是否被子弹命中
 */
export function isBulletHit(bullet: Bullet, tankPos: Position): boolean {
  return positionsEqual(bullet.position, tankPos);
}

/**
 * 检查两点之间是否有墙壁阻挡（视线检测）
 */
export function hasLineOfSight(map: GameMap, from: Position, to: Position): boolean {
  // Bresenham 线段算法
  let x0 = from[0], y0 = from[1];
  let x1 = to[0], y1 = to[1];
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    if (x0 === x1 && y0 === y1) break;
    // 检查中间格（不包括起点和终点）
    if ((x0 !== from[0] || y0 !== from[1]) && (x0 !== to[0] || y0 !== to[1])) {
      if (map.grid[x0][y0] === "x") return false;
    }
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }

  return true;
}

/**
 * 检测坦克是否在草丛中
 */
export function isTankInGrass(map: GameMap, pos: Position): boolean {
  return map.grid[pos[0]][pos[1]] === "o";
}

/**
 * 判断敌方坦克对我方是否可见
 * 若敌方在草丛中 或 隐身 → 不可见
 * 若有墙壁阻挡视线 → 不可见
 */
export function isEnemyVisible(
  map: GameMap,
  myPos: Position,
  enemyPos: Position,
  enemyStatus: { cloak: boolean }
): boolean {
  if (enemyStatus.cloak) return false;
  if (isTankInGrass(map, enemyPos)) return false;
  return hasLineOfSight(map, myPos, enemyPos);
}

/**
 * 炸弹爆炸范围（十字方向各 2 格）
 */
export function getBombBlastZone(center: Position, map: GameMap): Position[] {
  const affected: Position[] = [];
  const directions: Direction[] = ["up", "down", "left", "right"];

  for (const dir of directions) {
    const [dx, dy] = DIRECTION_DELTA[dir];
    for (let i = 1; i <= 2; i++) {
      const pos: Position = [center[0] + dx * i, center[1] + dy * i];
      if (pos[0] < 0 || pos[0] >= map.width || pos[1] < 0 || pos[1] >= map.height) {
        break;
      }
      if (map.grid[pos[0]][pos[1]] === "x") {
        break; // 墙壁阻挡
      }
      affected.push(pos);
      if (map.grid[pos[0]][pos[1]] === "m") {
        break; // 土堆被摧毁但阻挡传播（预留）
      }
    }
  }

  return affected;
}
