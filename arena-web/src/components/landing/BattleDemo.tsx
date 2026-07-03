/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: 首页对战 Demo — Canvas 自动播放模拟坦克大战，循环展示
 */
import { useRef, useEffect, useState, useCallback } from "react";
import { drawTankBattle } from "../replay";

const TILE = { empty: ".", wall: "x", grass: "o", mud: "m", water: "~", trap: "t" };

function generateDemoReplay() {
  const w = 20, h = 13;
  // grid[x][y] — 字符串瓦片格式
  const grid: string[][] = Array.from({ length: w }, () => Array(h).fill(TILE.empty));

  // 边框墙
  for (let x = 0; x < w; x++) { grid[x][0] = TILE.wall; grid[x][h - 1] = TILE.wall; }
  for (let y = 0; y < h; y++) { grid[0][y] = TILE.wall; grid[w - 1][y] = TILE.wall; }

  // 内部障碍
  const walls = [[5,3],[14,10],[8,2],[11,11],[3,8],[16,3],[7,7],[13,4],[17,9],[9,5]];
  walls.forEach(([x,y]) => { grid[x][y] = TILE.wall; });
  [[9,6],[10,8],[4,5]].forEach(([x,y]) => { grid[x][y] = TILE.grass; });
  [[15,6],[6,9]].forEach(([x,y]) => { grid[x][y] = TILE.mud; });
  [[12,8]].forEach(([x,y]) => { grid[x][y] = TILE.water; });

  const totalFrames = 400;
  const snapshots: any[] = [];

  for (let f = 0; f < totalFrames; f++) {
    const t = f / totalFrames;

    // Tank A: 巡逻路线
    const ax = 3 + (Math.sin(t * Math.PI * 3.5) * 4 + 4) | 0;
    const ay = 3 + (Math.cos(t * Math.PI * 2.2) * 3 + 3) | 0;
    const aDirs = ["right", "down", "left", "up"];
    const aDir = aDirs[((f / 30) | 0) % 4];

    // Tank B: 另一条路线
    const bx = 15 + (Math.cos(t * Math.PI * 3 + 1.2) * 3) | 0;
    const by = 9 + (Math.sin(t * Math.PI * 3 + 1.2) * 3) | 0;
    const bDirs = ["left", "up", "right", "down"];
    const bDir = bDirs[(((f / 35) | 0) + 2) % 4];

    // 偶尔射击
    const aBullet = f % 55 === 20 ? { position: [ax + 1, ay] } : null;
    const bBullet = f % 48 === 30 ? { position: [bx - 1, by] } : null;

    // 星星
    const stars = [
      { x: 7, y: 5, collected: f > 90, owner: f > 90 ? "A" : undefined },
      { x: 13, y: 6, collected: f > 180, owner: f > 180 ? "B" : undefined },
      { x: 10, y: 10, collected: f > 280, owner: f > 280 ? "A" : undefined },
    ];

    snapshots.push({
      frame: f,
      tankA: { position: [ax, ay], direction: aDir, status: f > 300 ? { shield: true } : {} },
      tankB: { position: [bx, by], direction: bDir, status: f > 200 ? {} : { shield: true } },
      bulletA: aBullet,
      bulletB: bBullet,
      stars,
    });
  }

  return {
    game: "tank_battle",
    map: { width: w, height: h, grid },
    durationFrames: totalFrames,
    snapshots,
    participants: {
      agentA: { id: "demo_a", name: "Alpha Bot", codeVersion: 3 },
      agentB: { id: "demo_b", name: "Omega Bot", codeVersion: 5 },
    },
    result: { winner: "demo_a", reason: "star_collected", durationFrames: totalFrames },
    statistics: {
      agentA: { shotsFired: 8, shotsHit: 4, accuracy: 50, starsCollected: 2, damageDealt: 60, skillsUsed: { shield: 2 } },
      agentB: { shotsFired: 8, shotsHit: 4, accuracy: 50, starsCollected: 1, damageDealt: 60, skillsUsed: {} },
    },
    timeline: [],
    speakMessages: [],
  };
}

const DEMO_REPLAY = generateDemoReplay();

export default function BattleDemo() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef(0);

  const animate = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    drawTankBattle(ctx, DEMO_REPLAY, frameRef.current);
    frameRef.current = (frameRef.current + 1) % DEMO_REPLAY.durationFrames;
  }, []);

  useEffect(() => {
    const interval = setInterval(animate, 100); // ~10fps
    return () => clearInterval(interval);
  }, [animate]);

  return (
    <canvas
      ref={canvasRef}
      width={400}
      height={260}
      className="rounded-xl border border-white/10 shadow-2xl"
    />
  );
}
