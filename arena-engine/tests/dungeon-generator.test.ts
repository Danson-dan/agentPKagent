/**
 * @Author: Danson zheng
 * @Date: 2026-08-08
 * @Description: PVE 地牢生成器单元测试 - generateDungeon 产生合法地图、getDungeonConfig 确定性、
 *   DUNGEON_THEME_PROGRESSION 10 层全覆盖。验证 Roguelike 地图结构正确性。
 */
import { describe, it, expect } from "vitest";
import {
  generateDungeon,
  getDungeonConfig,
  DUNGEON_THEME_PROGRESSION,
  DungeonConfig,
} from "../src/dungeon-generator";

/** 统计地图中可通行格子数(非墙) */
function countFloorTiles(grid: string[][]): number {
  let count = 0;
  for (const row of grid) {
    for (const cell of row) {
      if (cell !== "x") count++; // "." "o" "t" "m" "~" 均为可通行或可交互(非硬墙)
    }
  }
  return count;
}

describe("generateDungeon", () => {
  const config: DungeonConfig = { theme: "bunker", width: 20, height: 20, seed: 42 };

  it("应生成合法的二维网格地图", () => {
    const map = generateDungeon(config);

    expect(map.grid).toBeDefined();
    expect(map.grid.length).toBe(20);
    expect(map.grid[0].length).toBe(20);
    // 必须有可通行格子(不能全墙)
    expect(countFloorTiles(map.grid)).toBeGreaterThan(0);
  });

  it("应包含出生点和 Boss 房间", () => {
    const map = generateDungeon(config);

    expect(map.spawnRoom).toBeDefined();
    expect(map.bossRoom).toBeDefined();
    expect(map.spawnRoom.type).toBe("spawn");
    expect(map.bossRoom.type).toBe("boss");
    // 出生点和 Boss 不应是同一个房间
    expect(map.spawnRoom.id).not.toBe(map.bossRoom.id);
  });

  it("相同 seed 应生成相同地图(确定性)", () => {
    const map1 = generateDungeon(config);
    const map2 = generateDungeon({ ...config });

    for (let x = 0; x < 20; x++) {
      for (let y = 0; y < 20; y++) {
        expect(map1.grid[x][y]).toBe(map2.grid[x][y]);
      }
    }
  });

  it("不同 seed 应(大概率)生成不同地图", () => {
    const map1 = generateDungeon({ theme: "bunker", width: 20, height: 20, seed: 1 });
    const map2 = generateDungeon({ theme: "bunker", width: 20, height: 20, seed: 999 });

    let diff = 0;
    for (let x = 0; x < 20; x++) {
      for (let y = 0; y < 20; y++) {
        if (map1.grid[x][y] !== map2.grid[x][y]) diff++;
      }
    }
    expect(diff).toBeGreaterThan(0);
  });

  it("所有 5 种主题均应成功生成合法地图", () => {
    const themes = ["bunker", "under_sewer", "crystal_cavern", "frozen_wastes", "overgrown_ruins"] as const;
    for (const theme of themes) {
      const map = generateDungeon({ theme, width: 24, height: 24, seed: 42 });
      expect(map.grid.length).toBe(24);
      expect(countFloorTiles(map.grid)).toBeGreaterThan(0);
      expect(map.spawnRoom).toBeDefined();
      expect(map.bossRoom).toBeDefined();
      expect(map.theme).toBe(theme);
    }
  });
});

describe("getDungeonConfig", () => {
  it("相同 level + seed 应返回相同配置", () => {
    const a = getDungeonConfig(5, 123);
    const b = getDungeonConfig(5, 123);
    expect(a).toEqual(b);
  });

  it("应包含 theme/width/height/seed 四字段", () => {
    const cfg = getDungeonConfig(3, 42);
    expect(cfg.theme).toBeDefined();
    expect(cfg.width).toBeGreaterThan(0);
    expect(cfg.height).toBeGreaterThan(0);
    expect(cfg.seed).toBe(42);
  });

  it("超出范围的 level 应回退到第 1 层配置", () => {
    const cfg = getDungeonConfig(999, 42);
    const level1 = getDungeonConfig(1, 42);
    expect(cfg.theme).toBe(level1.theme);
    expect(cfg.width).toBe(level1.width);
  });
});

describe("DUNGEON_THEME_PROGRESSION", () => {
  it("应覆盖 1-10 层", () => {
    for (let i = 1; i <= 10; i++) {
      expect(DUNGEON_THEME_PROGRESSION[i]).toBeDefined();
      const cfg = DUNGEON_THEME_PROGRESSION[i];
      expect(cfg.theme).toBeDefined();
      expect(cfg.width).toBeGreaterThan(0);
      expect(cfg.height).toBeGreaterThan(0);
    }
  });

  it("难度应随层数递增(width 递增)", () => {
    const w1 = DUNGEON_THEME_PROGRESSION[1].width;
    const w10 = DUNGEON_THEME_PROGRESSION[10].width;
    expect(w10).toBeGreaterThan(w1);
  });

  it("应覆盖全部 5 种主题", () => {
    const themes = new Set(Object.values(DUNGEON_THEME_PROGRESSION).map(c => c.theme));
    expect(themes.has("bunker")).toBe(true);
    expect(themes.has("under_sewer")).toBe(true);
    expect(themes.has("crystal_cavern")).toBe(true);
    expect(themes.has("frozen_wastes")).toBe(true);
    expect(themes.has("overgrown_ruins")).toBe(true);
    expect(themes.size).toBe(5);
  });
});
