/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 坦克大战游戏主循环：帧驱动执行、动作队列处理、技能效果更新、子弹碰撞检测、胜负判定
 */

/**
 * 游戏主循环
 * 帧驱动执行：每帧调用双方 onIdle → 处理动作队列 → 更新状态
 */

import { Worker } from "worker_threads";
import path from "path";
import { engineLog } from "./logger";
import {
  TankInstance, GameMap, Position, Direction, SkillType,
  MatchConfig, MatchResult, MatchReplay, FrameSnapshot,
  Bullet, Bomb, QueuedAction, DecisionPoint, TimelineEvent,
  AgentStatistics, OpponentStrategySummary, MatchResultReason,
  EnemyInfo, TankRuntime, GameState,
} from "./types";
import { generateMap, generateStarPosition, isInBounds, isWalkable, isGrass, isTrapTile } from "./map-generator";
import {
  compileAgentCode, executeOnIdle,
  buildTankRuntime, buildEnemyInfo, buildGameState,
} from "./sandbox";
import {
  nextPosition, moveBullet, isBulletHit, hasLineOfSight,
  isEnemyVisible, isTankInGrass, manhattanDistance, getBombBlastZone,
} from "./collision";
import {
  SKILL_CONFIGS, applySkillEffect,
  createInitialStatus, createInitialEffects, SkillConfig,
} from "./skill-system";

// ============ 简易 PRNG ============

function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============ 方向系统 ============

const DIRECTION_DELTA: Record<Direction, Position> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

const DIRECTION_RIGHT: Record<Direction, Direction> = {
  up: "right", right: "down", down: "left", left: "up",
};

const DIRECTION_LEFT: Record<Direction, Direction> = {
  up: "left", left: "down", down: "right", right: "up",
};

// ============ 游戏配置 ============

const DEFAULT_MAX_FRAMES = 600;
const STAR_RESPAWN_FRAMES = 120;
const LIFE_STARS = 3;     // 🔥 每方初始生命星(被击杀扣1颗,扣光即败)
const MAX_MAP_STARS = 2;  // 🔥 地图中立奖励星(额外收集不影响胜负)

// ============ 游戏主类 ============

/**
 * 坦克大战游戏对局
 */
export class TankBattleMatch {
  private config: MatchConfig;
  private map: GameMap;
  private tankA: TankInstance;
  private tankB: TankInstance;
  private frame: number;
  private maxFrames: number;
  private stars: Position[];           // 🔥 多星同存
  private starOwners: string[];        // 🔥 星星归属(A方/B方)
  private starRespawnTimers: number[]; // 每颗星的独立重生计时器
  private pickups: any[];              // 🔥 地图拾取道具
  private rng: () => number;

  // Agent 代码
  private codeA: { fn: Function; getSpeakBuffer?: () => string[] } | null;
  private codeB: { fn: Function; getSpeakBuffer?: () => string[] } | null;
  private codeAError: string | null;
  private codeBError: string | null;

  // 回放数据
  private snapshots: FrameSnapshot[];
  private timeline: TimelineEvent[];
  private decisionPoints: DecisionPoint[];
  private speakMessages: Array<{ frame: number; agent: string; message: string }>;

  // 统计
  private statsA: AgentStatistics;
  private statsB: AgentStatistics;

  // 结果
  private result: MatchResult | null;
  private terminated: boolean;
  private spawnA: [number, number] = [0, 0];
  private spawnB: [number, number] = [0, 0];

  constructor(config: MatchConfig, seed?: number) {
    this.config = config;
    this.frame = 0;
    this.maxFrames = config.maxFrames || DEFAULT_MAX_FRAMES;
    this.rng = mulberry32(config.mapSeed ?? Date.now());
    this.snapshots = [];
    this.timeline = [];
    this.decisionPoints = [];
    this.speakMessages = [];
    this.result = null;
    this.terminated = false;
    this.stars = [];
    this.starOwners = [];
    this.starRespawnTimers = [];
    this.codeAError = null;
    this.codeBError = null;

    // 生成地图 — 🔥 支持自定义地图（PVE地牢）
    if (config.customMap) {
      this.map = config.customMap;
    } else {
      this.map = generateMap(config.mapSeed ?? Date.now());
    }
    this.pickups = this.map.pickups || [];

    // 初始化坦克 A — 优先使用自定义出生点，否则左下角
    const skillA = config.tankA.skill;
    const spawnA: [number, number] = config.spawnA || [0, this.map.height - 1];
    this.tankA = this.createTank(
      config.tankA.id,
      config.tankA.name,
      spawnA,
      "right",
      skillA,
      config.tankA.codeVersion
    );

    // 初始化坦克 B（右上角出生）
    const skillB = config.tankB.skill === "random"
      ? this.randomSkillOtherThan(skillA)
      : config.tankB.skill;
    const spawnB: [number, number] = config.spawnB || [this.map.width - 1, 0];
    this.tankB = this.createTank(
      config.tankB.id,
      config.tankB.name,
      spawnB,
      "left",
      skillB,
      config.tankB.codeVersion
    );
    // 🔥 PVE NPC 额外血量 — 防踩陷阱即死
    if (config.tankB.hp && config.tankB.hp > 1) {
      this.tankB.hp = config.tankB.hp;
      this.tankB.maxHp = config.tankB.hp;
    }

    // 🔥 存储自定义出生点用于复活
    this.spawnA = spawnA;
    this.spawnB = spawnB;

    // 🔥 生成双方星星: 1颗蓝方(A) + 1颗红方(B)
    const owners = ["A", "B"];
    for (let i = 0; i < MAX_MAP_STARS; i++) {
      const starPos = generateStarPosition(this.map, this.rng, [
        this.tankA.position, this.tankB.position, ...this.stars,
      ]);
      if (starPos) { this.stars.push(starPos); this.starOwners.push(owners[i]); }
      this.starRespawnTimers.push(0);
    }

    // 🔥 PVE道具星数加成 — 给玩家方额外星数
    if (config.starBonusA && config.starBonusA > 0) {
      this.tankA.starsCollected = Math.min(6, this.tankA.starsCollected + config.starBonusA);
      engineLog.info("PVE星数加成", { agent: config.tankA.id, bonus: config.starBonusA, total: this.tankA.starsCollected });
    }

    // 编译代码
    this.codeA = null;
    this.codeB = null;

    // 🔥 兜底策略：Agent 代码崩溃时使用基础 AI，不直接判负
    const fallbackFn = compileAgentCode(`function onIdle(me,enemy,game){var st=me._state||{};me._state=st;if(!st.lastTurnFrame)st.lastTurnFrame=-10;var mx=me.tank.position[0],my=me.tank.position[1];if(enemy.tank){var ex=enemy.tank.position[0],ey=enemy.tank.position[1];var dx=ex-mx,dy=ey-my;var adx=Math.abs(dx),ady=Math.abs(dy);var turnCd=game.frame-st.lastTurnFrame<5;if(!turnCd){if(adx>=ady+1){if(dx>0&&me.tank.direction!=="right"){me.turn("right");st.lastTurnFrame=game.frame}else if(dx<0&&me.tank.direction!=="left"){me.turn("left");st.lastTurnFrame=game.frame}}else if(ady>=adx+1){if(dy>0&&me.tank.direction!=="down"){me.turn("down");st.lastTurnFrame=game.frame}else if(dy<0&&me.tank.direction!=="up"){me.turn("up");st.lastTurnFrame=game.frame}}}if((dx>0&&me.tank.direction==="right")||(dx<0&&me.tank.direction==="left")||(dy>0&&me.tank.direction==="down")||(dy<0&&me.tank.direction==="up")){me.fire()}else{me.go()}return}if(game.star){var sx=game.star[0],sy=game.star[1];var sdx=sx-mx,sdy=sy-my;var asdx=Math.abs(sdx),asdy=Math.abs(sdy);var starTurnCd=game.frame-st.lastTurnFrame<5;if(!starTurnCd){if(asdx>=asdy+1){if(sdx>0&&me.tank.direction!=="right"){me.turn("right");st.lastTurnFrame=game.frame}else if(sdx<0&&me.tank.direction!=="left"){me.turn("left");st.lastTurnFrame=game.frame}}else if(asdy>=asdx+1){if(sdy>0&&me.tank.direction!=="down"){me.turn("down");st.lastTurnFrame=game.frame}else if(sdy<0&&me.tank.direction!=="up"){me.turn("up");st.lastTurnFrame=game.frame}}}me.go()}else{me.go()}}`);

    const compiledA = compileAgentCode(config.tankA.code);
    if (compiledA.success) {
      this.codeA = compiledA.fn as any;
    } else {
      this.codeAError = compiledA.error;
      this.codeA = (fallbackFn as any).success ? (fallbackFn as any).fn : null;
      engineLog.warn("Agent代码错误，使用兜底策略", { agent: config.tankA.id, error: compiledA.error });
    }

    const compiledB = compileAgentCode(config.tankB.code);
    if (compiledB.success) {
      this.codeB = compiledB.fn as any;
    } else {
      this.codeBError = compiledB.error;
      this.codeB = (fallbackFn as any).success ? (fallbackFn as any).fn : null;
      engineLog.warn("Agent代码错误，使用兜底策略", { agent: config.tankB.id, error: compiledB.error });
    }

    // 初始化统计
    this.statsA = this.createEmptyStats();
    this.statsB = this.createEmptyStats();
  }

  /**
   * 运行完整对局，返回回放数据
   */
  async run(): Promise<MatchReplay> {
    engineLog.info(`对战开始`, { matchId: this.config.tankA.id + "_vs_" + this.config.tankB.id, mapSeed: this.config.mapSeed });
    this.recordTimeline("match_start", { mapSeed: this.config.mapSeed });

    while (!this.terminated && this.frame < this.maxFrames) {
      await this.tick();

      // 🔥 生命星耗光即败
      if (!this.terminated) {
        if (this.tankA.lifeStars <= 0) {
          this.terminateMatch("B", "star_cap", "对手生命星耗尽");
        } else if (this.tankB.lifeStars <= 0) {
          this.terminateMatch("A", "star_cap", "对手生命星耗尽");
        }
      }
    }

    // 超时 → 生命星优先，其次地图星
    if (!this.terminated) {
      const scoreA = this.tankA.lifeStars * 100 + this.tankA.starsCollected;
      const scoreB = this.tankB.lifeStars * 100 + this.tankB.starsCollected;
      if (scoreA > scoreB) {
        this.terminateMatch("A", "star_collected", "限时内积分更高(生命星×100+地图星)");
      } else if (scoreB > scoreA) {
        this.terminateMatch("B", "star_collected", "限时内积分更高(生命星×100+地图星)");
      } else {
        // 真平局
        this.result = {
          matchId: "",
          winner: null,
          loser: null,
          reason: "star_collected",
          durationFrames: this.frame,
        };
      }
    }

    this.recordTimeline("match_end", {
      winner: this.result?.winner,
      reason: this.result?.reason,
      crashedAgent: this.result?.crashedAgent,
      crashReason: this.result?.crashReason,
    });

    // 🔥 buildReplay 兜底 — 即使状态异常也尽力返回回放数据
    try {
      return this.buildReplay();
    } catch (err: any) {
      engineLog.error("buildReplay失败，返回最小回放", {
        error: err.message,
        stack: err.stack?.split("\n").slice(0, 2).join(" | "),
      });
      // 返回最小可用回放
      return {
        matchId: "",
        game: this.config.game,
        playedAt: new Date().toISOString(),
        durationFrames: this.frame,
        mapSeed: this.config.mapSeed ?? 0,
        map: this.map,
        result: this.result || {
          matchId: "",
          winner: null,
          loser: null,
          reason: "error",
          durationFrames: this.frame,
        },
        participants: {
          agentA: { id: this.config.tankA.id, name: this.config.tankA.name, codeVersion: this.config.tankA.codeVersion, skill: this.config.tankA.skill },
          agentB: { id: this.config.tankB.id, name: this.config.tankB.name, codeVersion: this.config.tankB.codeVersion, skill: this.config.tankB.skill },
        },
        statistics: { agentA: {}, agentB: {} },
        decisionPoints: [],
        timeline: this.timeline,
        speakMessages: [],
        opponentStrategySummary: { agentA: {} as any, agentB: {} as any },
        snapshots: this.snapshots,
        eloChanges: { agentA: 0, agentB: 0 },
      };
    }
  }

  /**
   * 单帧推进
   */
  private async tick(): Promise<void> {
    this.frame++;

    // 更新技能效果倒计时
    this.updateEffects(this.tankA);
    this.updateEffects(this.tankB);

    // 检查坦克 A 是否可以行动
    if (!this.tankA.crashed && !this.tankA.status.frozen) {
      await this.executeAgentTurn("A");
    }

    // 检查坦克 B 是否可以行动
    if (!this.tankB.crashed && !this.tankB.status.frozen) {
      await this.executeAgentTurn("B");
    }

    // 处理动作队列
    this.processActionQueue(this.tankA);
    this.processActionQueue(this.tankB);

    // 移动子弹
    this.moveBullets();

    // 更新炸弹倒计时
    this.updateBombs();

    // 检查星星刷新
    this.checkStarRespawn();

    // 记录快照
    this.recordSnapshot();

    // 检测决策点
    this.detectDecisionPoints();
  }

  /**
   * 执行单个 Agent 的回合
   */
  private async executeAgentTurn(side: "A" | "B"): Promise<void> {
    const tank = side === "A" ? this.tankA : this.tankB;
    const enemy = side === "A" ? this.tankB : this.tankA;
    const code = side === "A" ? this.codeA : this.codeB;

    if (!code || tank.crashed) return;

    // 眩晕处理：跳过正常执行，动作被随机化（在 processActionQueue 中处理）
    if (tank.status.stunned) {
      return;
    }

    // 构建可见信息
    const enemyVisible = isEnemyVisible(
      this.map, tank.position, enemy.position,
      { cloak: enemy.status.cloak }
    );

    // 🔒 使用 Object.create(null) 切断原型链，防止 __proto__/constructor 逃逸
    const meRuntime: any = Object.assign(Object.create(null), {
      _state: tank._agentState || {},
      tank: {
        position: [...tank.position],
        direction: tank.direction,
      },
      bullet: tank.bullet ? {
        position: [...tank.bullet.position],
        direction: tank.bullet.direction,
      } : null,
      skill: tank.skill ? {
        type: tank.skill.type,
        remainingCooldownFrames: tank.skill.remainingCooldownFrames,
      } : null,
      status: { ...tank.status },
      effects: { ...tank.effects },
      hp: tank.hp,
      maxHp: tank.maxHp,

      // 🔥 注入动作方法 — go自动避陷阱
      go: (steps?: number) => {
        const next = nextPosition(tank.position, tank.direction);
        if (isTrapTile(this.map, next)) return; // 智能避陷阱
        tank.actionQueue.push({ type: "go", params: [steps ?? 1] });
      },
      turn: (dir: "left" | "right" | "up" | "down") => {
        tank.actionQueue.push({ type: "turn", params: [dir] });
      },
      fire: () => {
        tank.actionQueue.push({ type: "fire", params: [] });
      },
      throwBomb: () => {
        tank.actionQueue.push({ type: "throwBomb", params: [] });
      },

      // 🔥 注入技能方法
      shield:   () => tank.actionQueue.push({ type: "skill", params: ["shield"] }),
      freeze:   () => tank.actionQueue.push({ type: "skill", params: ["freeze"] }),
      stun:     () => tank.actionQueue.push({ type: "skill", params: ["stun"] }),
      overload: () => tank.actionQueue.push({ type: "skill", params: ["overload"] }),
      cloak:    () => tank.actionQueue.push({ type: "skill", params: ["cloak"] }),
      poison:   () => tank.actionQueue.push({ type: "skill", params: ["poison"] }),
      teleport: (x: number, y: number) => tank.actionQueue.push({ type: "skill", params: ["teleport", x, y] }),
      boost:    () => tank.actionQueue.push({ type: "skill", params: ["boost"] }),

      speak: (msg: string) => {
        tank.actionQueue.push({ type: "speak", params: [msg] });
      },
    });

    const enemyRuntime: any = enemyVisible ? {
      tank: {
        position: [...enemy.position],
        direction: enemy.direction,
      },
      bullet: enemy.bullet ? {
        position: [...enemy.bullet.position],
        direction: enemy.bullet.direction,
      } : null,
      skill: enemy.skill ? {
        type: enemy.skill.type,
        remainingCooldownFrames: enemy.skill.remainingCooldownFrames,
      } : null,
      status: { ...enemy.status },
      effects: { ...enemy.effects },
      hp: enemy.hp,
      maxHp: enemy.maxHp,
      // 敌方可观察，不给方法
    } : null;

    const enemyInfo = buildEnemyInfo(enemyRuntime);

    // 🔥 构建游戏状态（多星+星数信息）
    const activeStars: [number, number][] = [];
    const activeStarOwners: string[] = [];
    for (let i = 0; i < this.stars.length; i++) { if (this.stars[i]) { activeStars.push(this.stars[i]! as [number,number]); activeStarOwners.push(this.starOwners[i]); } }
    const closestStar = activeStars.length > 0
      ? activeStars.reduce((a, b) => {
          const da = Math.abs(a[0] - tank.position[0]) + Math.abs(a[1] - tank.position[1]);
          const db = Math.abs(b[0] - tank.position[0]) + Math.abs(b[1] - tank.position[1]);
          return da < db ? a : b;
        })
      : null;
    const myLife = side === "A" ? this.tankA.lifeStars : this.tankB.lifeStars;
    const enemyLife = side === "A" ? this.tankB.lifeStars : this.tankA.lifeStars;
    const myStars = side === "A" ? this.tankA.starsCollected : this.tankB.starsCollected;
    const enemyStars = side === "A" ? this.tankB.starsCollected : this.tankA.starsCollected;

    const gameState = buildGameState(
      this.map.grid,
      closestStar as [number, number] | null,
      activeStars,
      activeStarOwners,
      myLife, enemyLife,
      myStars, enemyStars,
      this.pickups || [],
      this.frame,
      this.maxFrames
    );

    // 🔥 核心：调用 Agent 代码
    const result = await executeOnIdle(code as any, meRuntime, enemyInfo, gameState);

    // 🔥 持久化 agent 跨帧状态（me._state 写入 tank 实例）
    tank._agentState = meRuntime._state;

    if (!result.success) {
      tank.crashed = true;
      tank.crashReason = result.error ?? null;
      engineLog.warn(`Agent崩溃`, { agentId: tank.id, error: result.error, errorType: result.errorType, frame: this.frame });
      this.recordTimeline("agent_crash", {
        agent: tank.id,
        error: result.error,
        errorType: result.errorType,
      });

      const winner = side === "A" ? "B" : "A";
      this.terminateMatch(winner, result.errorType === "timeout" ? "timeout" : "error",
        `Agent ${side} 崩溃: ${result.error}`);
    }
  }

  /**
   * 处理动作队列
   */
  private processActionQueue(tank: TankInstance): void {
    if (tank.crashed) return;

    // 眩晕时随机化动作
    if (tank.status.stunned) {
      const actions = ["go", "turn_left", "turn_right", "fire"];
      const rand = actions[Math.floor(this.rng() * actions.length)];
      switch (rand) {
        case "go": this.executeMove(tank, 1); break;
        case "turn_left": this.executeTurn(tank, "left"); break;
        case "turn_right": this.executeTurn(tank, "right"); break;
        case "fire": this.executeFire(tank); break;
      }
      tank.actionQueue = [];
      return;
    }

    // 中毒减速：每 2 帧处理一个动作
    const actionCadence = tank.status.poisoned ? 2 : 1;
    if (this.frame % actionCadence !== 0) return;

    // 加速：可处理多个动作
    const actionsPerFrame = tank.status.boosted ? 2 : 1;

    for (let i = 0; i < actionsPerFrame && tank.actionQueue.length > 0; i++) {
      const action = tank.actionQueue.shift()!;
      switch (action.type) {
        case "go":
          this.executeMove(tank, action.params?.[0] ?? 1);
          break;
        case "turn":
          this.executeTurn(tank, action.params?.[0] ?? "right");
          break;
        case "fire":
          this.executeFire(tank);
          break;
        case "throwBomb":
          this.executeThrowBomb(tank);
          break;
        case "skill":
          // 🔥 传递teleport目标坐标
          const teleportDest = action.params?.[1] !== undefined
            ? [action.params[1] as number, action.params[2] as number] as [number, number] : undefined;
          this.executeSkill(tank, action.params?.[0], teleportDest);
          break;
        case "speak":
          this.speakMessages.push({
            frame: this.frame,
            agent: tank.id,
            message: action.params?.[0] ?? "",
          });
          break;
      }
    }
  }

  /**
   * 执行移动
   */
  private executeMove(tank: TankInstance, steps: number): void {
    const maxSteps = tank.status.boosted ? 2 : 1;
    // 🔥 mud(泥沼)减速 — 每2帧只能移动1次(坦克不会完全卡住)
    const onMud = this.map.grid[tank.position[0]]?.[tank.position[1]] === "m";
    let actualMoves = maxSteps;
    if (onMud) {
      // 按坦克ID+帧号取模: 每个坦克独立判定, 50%帧可移动
      actualMoves = (this.frame + (tank.id.charCodeAt(0) || 0)) % 2 === 0 ? 0 : 1;
    }
    const actualSteps = Math.min(steps, actualMoves);

    for (let i = 0; i < actualSteps; i++) {
      const fromPos = [...tank.position];
      const next = nextPosition(tank.position, tank.direction);
      if (isWalkable(this.map, next)) {
        tank.position = next;
        // 🔥 记录移动事件
        this.recordTimeline("tank_move", {
          agent: tank.id,
          from: fromPos,
          to: [...tank.position],
          direction: tank.direction,
        });

        // 🔥 陷阱伤害：踩到陷阱扣血
        if (isTrapTile(this.map, tank.position)) {
          tank.hp -= 1;
          if (tank.hp <= 0) {
            tank.crashed = true;
            tank.crashReason = "踩中陷阱死亡";
            const winner = tank.id === this.tankA.id ? "B" : "A";
            this.terminateMatch(winner, "crash", "踩中陷阱死亡");
            return;
          }
        }

        // 🔥 检测吃到星星（只能吃对方的星）
        const mySide = tank.id === this.tankA.id ? "A" : "B";
        for (let si = 0; si < this.stars.length; si++) {
          const s = this.stars[si];
          if (s && tank.position[0] === s[0] && tank.position[1] === s[1]) {
            if (this.starOwners[si] === mySide) break; // 🔥 不能吃自己的星
            tank.starsCollected++;
            this.recordTimeline("star_collected", {
              agent: tank.id,
              stars: tank.starsCollected,
              position: [...tank.position],
            });
            // 🔥 重生时保持原归属
            const owner = this.starOwners[si];
            this.stars[si] = null as any;
            this.starRespawnTimers[si] = STAR_RESPAWN_FRAMES;
            this.starOwners[si] = owner;
            break; // 一帧最多吃一颗星
          }
        }
      } else {
        break; // 撞墙，停止移动
      }
    }
  }

  /**
   * 执行转向
   */
  private executeTurn(tank: TankInstance, dir: "left" | "right" | "up" | "down"): void {
    const oldDir = tank.direction;
    // 🔥 支持绝对方向 "up"/"down" — 转换为最短路程的相对转向
    if (dir === "down") {
      const map: Record<string, "left"|"right"> = { up: "right", right: "right", left: "left", down: "right" };
      dir = map[tank.direction] || "right";
    } else if (dir === "up") {
      const map: Record<string, "left"|"right"> = { down: "left", right: "left", left: "right", up: "left" };
      dir = map[tank.direction] || "left";
    }
    // Boost 期间首次转向不消耗动作配额（已在 processActionQueue 中处理）
    tank.direction = dir === "right"
      ? DIRECTION_RIGHT[tank.direction]
      : DIRECTION_LEFT[tank.direction];
    // 🔥 记录转向事件
    if (tank.direction !== oldDir) {
      this.recordTimeline("tank_turn", {
        agent: tank.id,
        from: oldDir,
        to: tank.direction,
        position: [...tank.position],
      });
    }
  }

  /**
   * 执行开火
   */
  private executeFire(tank: TankInstance): void {
    // 过载状态允许双发：如果已有子弹但未使用过载效果，清掉旧子弹
    const ov = tank.effects.overloaded as any;
    const overloadOk = tank.status.overloaded && ov && !ov.used;
    if (tank.bullet && !overloadOk) return;
    if (tank.bullet && overloadOk) {
      tank.effects.overloaded!.used = true;
      tank.bullet = null; // 允许第二发
    }

    // 火焰锁定中
    if (tank.status.fireLocked) return;

    const bulletPos = nextPosition(tank.position, tank.direction);

    // 子弹出生位置是否合法
    if (!isInBounds(this.map, bulletPos) || this.map.grid[bulletPos[0]][bulletPos[1]] === "x") {
      return;
    }

    tank.bullet = {
      position: bulletPos,
      direction: tank.direction,
      ownerId: tank.id,
    };
    tank.shotsFired++;

    this.recordTimeline("shot_fired", {
      agent: tank.id,
      from: tank.position,
      direction: tank.direction,
    });
  }

  /**
   * 执行投弹
   */
  private executeThrowBomb(tank: TankInstance): void {
    tank.bombs.push({
      position: [...tank.position],
      ownerId: tank.id,
      countdown: 10,
    });
    this.recordTimeline("bomb_placed", {
      agent: tank.id,
      position: [...tank.position],
    });
  }

  /**
   * 执行技能
   */
  private executeSkill(tank: TankInstance, skillType?: SkillType, teleportDest?: [number, number]): void {
    if (!tank.skill || tank.skill.remainingCooldownFrames > 0) return;

    const type = skillType || tank.skill.type;
    if (type !== tank.skill.type) return; // 只能用自己拥有的技能

    const config = SKILL_CONFIGS[type];
    const enemy = tank.id === this.tankA.id ? this.tankB : this.tankA;

    // 失败也消耗冷却
    tank.skill.remainingCooldownFrames = config.cooldown;

    const result = applySkillEffect(tank, enemy, type, this.map, teleportDest);
    tank.skillsUsed[type] = (tank.skillsUsed[type] || 0) + 1;

    // 传送的特殊处理
    if (type === "teleport") {
      // 近距离传送惩罚——在实际 game-loop 中检测
      const dist = manhattanDistance(tank.position, enemy.position);
      if (dist <= 3) {
        tank.status.fireLocked = true;
        tank.effects.fireLocked = { remainingFrames: 2 };
      }
    }

    this.recordTimeline("skill_used", {
      agent: tank.id,
      skill: type,
      success: result.success,
      message: result.message,
    });
  }

  /**
   * 移动所有子弹
   */
  private moveBullets(): void {
    // 坦克 A 的子弹
    if (this.tankA.bullet) {
      // 检查是否命中坦克 B
      if (isBulletHit(this.tankA.bullet, this.tankB.position)) {
        if (this.tankB.status.shield) {
          // 护盾格挡
          this.tankB.status.shield = false;
          this.tankB.effects.shield = undefined;
          this.recordTimeline("bullet_blocked", {
            agent: this.tankB.id,
            by: "shield",
          });
        } else {
          // 命中！
          this.tankA.shotsHit++;
          this.recordTimeline("bullet_hit", {
            agent: this.tankA.id,
            target: this.tankB.id,
            position: [...this.tankA.bullet.position],
          });
          this.tankA.bullet = null;
          this.handleKill("A", "B", "combat_kill");
          return;
        }
        this.tankA.bullet = null;
      } else {
        // 移动子弹
        this.tankA.bullet = moveBullet(this.tankA.bullet, this.map);
        // 检测移动后命中
        if (this.tankA.bullet && isBulletHit(this.tankA.bullet, this.tankB.position)) {
          if (this.tankB.status.shield) {
            this.tankB.status.shield = false;
            this.tankB.effects.shield = undefined;
          } else {
            this.tankA.shotsHit++;
            this.handleKill("A", "B", "combat_kill");
          }
          this.tankA.bullet = null;
        }
      }
    }

    if (this.terminated) return;

    // 坦克 B 的子弹
    if (this.tankB.bullet) {
      if (isBulletHit(this.tankB.bullet, this.tankA.position)) {
        if (this.tankA.status.shield) {
          this.tankA.status.shield = false;
          this.tankA.effects.shield = undefined;
          this.recordTimeline("bullet_blocked", {
            agent: this.tankA.id,
            by: "shield",
          });
        } else {
          this.tankB.shotsHit++;
          this.recordTimeline("bullet_hit", {
            agent: this.tankB.id,
            target: this.tankA.id,
            position: [...this.tankB.bullet.position],
          });
          this.tankB.bullet = null;
          this.handleKill("B", "A", "combat_kill");
          return;
        }
        this.tankB.bullet = null;
      } else {
        this.tankB.bullet = moveBullet(this.tankB.bullet, this.map);
        if (this.tankB.bullet && isBulletHit(this.tankB.bullet, this.tankA.position)) {
          if (this.tankA.status.shield) {
            this.tankA.status.shield = false;
            this.tankA.effects.shield = undefined;
          } else {
            this.tankB.shotsHit++;
            this.handleKill("B", "A", "combat_kill");
          }
          this.tankB.bullet = null;
        }
      }
    }
  }

  /**
   * 更新炸弹
   */
  private updateBombs(): void {
    const allTanks = [this.tankA, this.tankB];
    const allBombs = [...this.tankA.bombs, ...this.tankB.bombs];

    for (const bomb of allBombs) {
      bomb.countdown--;
      if (bomb.countdown <= 0) {
        // 爆炸
        const blastZone = getBombBlastZone(bomb.position, this.map);
        for (const tank of allTanks) {
          if (blastZone.some(p => p[0] === tank.position[0] && p[1] === tank.position[1])) {
            if (tank.status.shield) {
              tank.status.shield = false;
              tank.effects.shield = undefined;
            } else {
              const loser = tank.id === this.tankA.id ? "A" : "B";
              const winner = loser === "A" ? "B" : "A";
              this.handleKill(winner, loser, "bomb_kill");
              return;
            }
          }
        }
        // 清除已爆炸的炸弹
        this.tankA.bombs = this.tankA.bombs.filter(b => b.countdown > 0);
        this.tankB.bombs = this.tankB.bombs.filter(b => b.countdown > 0);
      }
    }
  }

  /**
   * 检查星星刷新
   */
  /** 🔥 多星独立重生（保持归属） */
  private checkStarRespawn(): void {
    for (let i = 0; i < this.stars.length; i++) {
      if (!this.stars[i]) {
        this.starRespawnTimers[i]--;
        if (this.starRespawnTimers[i] <= 0) {
          this.stars[i] = generateStarPosition(this.map, this.rng, [
            this.tankA.position, this.tankB.position,
            ...this.stars.filter((s): s is Position => s !== null && s !== undefined),
          ]);
          this.starRespawnTimers[i] = 0;
          // 保持原归属（已在收集时保留）
          if (this.stars[i]) {
            this.recordTimeline("star_spawned", { position: [...this.stars[i]!], owner: this.starOwners[i] });
          }
        }
      }
    }
  }

  /**
   * 更新效果倒计时
   */
  private updateEffects(tank: TankInstance): void {
    const updateEffect = (key: string | undefined, statusKey?: keyof typeof tank.status) => {
      if (!key || !tank.effects[key as keyof typeof tank.effects]) return;
      const eff = tank.effects[key as keyof typeof tank.effects] as any;
      if (eff.remainingFrames !== undefined) {
        eff.remainingFrames--;
        if (eff.remainingFrames <= 0) {
          delete (tank.effects as any)[key];
          if (statusKey) {
            (tank.status as any)[statusKey] = false;
          }
        }
      }
    };

    updateEffect("shield", "shield");
    updateEffect("cloak", "cloak");
    updateEffect("frozen", "frozen");
    updateEffect("stunned", "stunned");
    updateEffect("poisoned", "poisoned");
    updateEffect("boosted", "boosted");
    updateEffect("fireLocked", "fireLocked");

    // Overload 特殊处理
    if (tank.effects.overloaded) {
      tank.effects.overloaded.remainingFrames--;
      if (tank.effects.overloaded.remainingFrames <= 0) {
        delete tank.effects.overloaded;
        tank.status.overloaded = false;
      }
    }

    // 技能冷却更新
    if (tank.skill && tank.skill.remainingCooldownFrames > 0) {
      tank.skill.remainingCooldownFrames--;
    }
  }

  /**
   * 🔥 击杀处理：夺1星+重生，不结束战斗（直到一方生命星全丢）
   */
  private handleKill(killerId: "A" | "B", loserId: "A" | "B", killType: string): void {
    if (this.terminated) return;
    const killer = killerId === "A" ? this.tankA : this.tankB;
    const loser = loserId === "A" ? this.tankA : this.tankB;

    // 夺星
    loser.lifeStars = Math.max(0, loser.lifeStars - 1);
    killer.lifeStars = Math.min(6, killer.lifeStars + 1);
    killer.starsCollected += loser.starsCollected;
    loser.starsCollected = 0;

    this.recordTimeline("tank_killed", {
      killer: killer.id, loser: loser.id,
      killerLife: killer.lifeStars, loserLife: loser.lifeStars,
    });

    // 生命星全丢 → 真正结束
    if (loser.lifeStars <= 0) {
      this.terminateMatch(killerId, killType as any, "生命星全夺");
      return;
    }

    // 🔥 重生：回到出生点，清除一切状态
    const spawnPos: [number, number] = loserId === "A" ? this.spawnA : this.spawnB;
    loser.position = [spawnPos[0], spawnPos[1]];
    loser.hp = 1;
    loser.bullet = null;
    loser.bombs = [];
    loser.status = { shield: false, cloak: false, frozen: false, stunned: false, poisoned: false, boosted: false, overloaded: false, fireLocked: false };
    loser.effects = {};
    // 🔥 短暂无敌护盾(防连续被杀)
    loser.status.shield = true;
    loser.effects.shield = { remainingFrames: 20 };

    this.recordTimeline("tank_respawned", {
      agent: loser.id, position: [...loser.position],
      remainingLife: loser.lifeStars,
    });
  }

  /**
   * 终止对局
   */
  private terminateMatch(winner: "A" | "B", reason: MatchResultReason, desc: string): void {
    if (this.terminated) return;

    const winnerId = winner === "A" ? this.config.tankA.id : this.config.tankB.id;
    const loserId = winner === "A" ? this.config.tankB.id : this.config.tankA.id;
    const winnerTank = winner === "A" ? this.tankA : this.tankB;
    const loserTank = winner === "A" ? this.tankB : this.tankA;

    // 🔥 handleKill已处理生命星转移,此处不再重复

    // 🔥 检测崩溃Agent（区分"策略失败"和"代码崩溃"）
    let crashedAgent: string | null = null;
    let crashReason: string | null = null;
    if (reason === "crash" || reason === "timeout" || reason === "error") {
      crashedAgent = loserId;
      crashReason = `${loserTank.name} 代码${reason === "timeout" ? "超时" : reason === "error" ? "异常" : "崩溃"}: ${desc}`;
      if (loserTank.crashReason) {
        crashReason = `${loserTank.name} ${loserTank.crashReason}`;
      }
    }

    this.result = {
      matchId: "",
      winner: winnerId,
      loser: loserId,
      reason,
      durationFrames: this.frame,
      // 🔥 记录双方星数（流派分析用）
      starsA: this.tankA.starsCollected,
      starsB: this.tankB.starsCollected,
      crashedAgent,
      crashReason,
    };

    this.terminated = true;
  }

  // ============ 工厂方法 ============

  private createTank(
    id: string,
    name: string,
    position: Position,
    direction: Direction,
    skill: SkillType,
    codeVersion: number
  ): TankInstance {
    return {
      id,
      name,
      ownerId: "",
      position,
      direction,
      hp: 1,
      maxHp: 1,
      skill: { type: skill, remainingCooldownFrames: 0 },
      status: createInitialStatus(),
      effects: createInitialEffects(),
      bullet: null,
      bombs: [],
      actionQueue: [],
      codeVersion,
      starsCollected: 0,
      lifeStars: LIFE_STARS,  // 🔥 初始生命星
      shotsFired: 0,
      shotsHit: 0,
      skillsUsed: {},
      crashed: false,
      crashReason: null,
      _agentState: {},  // 🔥 Agent 跨帧持久状态
    };
  }

  private createEmptyStats(): AgentStatistics {
    return {
      shotsFired: 0,
      shotsHit: 0,
      accuracy: 0,
      skillsUsed: {},
      starsCollected: 0,
      damageDealt: 0,
      damageTaken: 0,
      timeInCoverPct: 0,
      avgDistanceToEnemy: 0,
    };
  }

  private randomSkillOtherThan(exclude: SkillType): SkillType {
    const skills = (["shield", "freeze", "stun", "overload", "cloak", "poison", "teleport", "boost"] as SkillType[])
      .filter(s => s !== exclude);
    return skills[Math.floor(this.rng() * skills.length)];
  }

  // ============ 回放与统计 ============

  private recordSnapshot(): void {
    this.snapshots.push({
      frame: this.frame,
      tankA: {
        position: [...this.tankA.position],
        direction: this.tankA.direction,
        hp: this.tankA.hp,
        lifeStars: this.tankA.lifeStars,
        status: { ...this.tankA.status },
        bullet: this.tankA.bullet ? { ...this.tankA.bullet } : null,
      },
      tankB: {
        position: [...this.tankB.position],
        direction: this.tankB.direction,
        hp: this.tankB.hp,
        lifeStars: this.tankB.lifeStars,
        status: { ...this.tankB.status },
        bullet: this.tankB.bullet ? { ...this.tankB.bullet } : null,
      },
      star: this.stars[0] ? [...this.stars[0]!] : null,
      stars: this.stars.filter((s): s is Position => s !== null).map(s => [...s] as [number,number]),
      bombs: [
        ...this.tankA.bombs.map(b => ({ position: [...b.position] as [number, number], countdown: b.countdown })),
        ...this.tankB.bombs.map(b => ({ position: [...b.position] as [number, number], countdown: b.countdown })),
      ],
    });
  }

  private recordTimeline(event: string, data: Record<string, any> = {}): void {
    this.timeline.push({ frame: this.frame, event, ...data });
  }

  private prevTankAPos: Position | null = null;
  private prevTankBPos: Position | null = null;
  private prevEnemyVisibleA: boolean = false;
  private prevEnemyVisibleB: boolean = false;
  private prevStarExists: boolean = false;

  private detectDecisionPoints(): void {
    const prev = this.snapshots[this.snapshots.length - 2];

    for (const side of ["A", "B"] as const) {
      const tank = side === "A" ? this.tankA : this.tankB;
      const enemy = side === "A" ? this.tankB : this.tankA;
      const prevEnemyVis = side === "A" ? this.prevEnemyVisibleA : this.prevEnemyVisibleB;

      // 1. 敌方消失（进入草丛/隐身）
      const enemyNowVis = isEnemyVisible(this.map, tank.position, enemy.position, { cloak: enemy.status.cloak });
      if (prevEnemyVis && !enemyNowVis) {
        this.decisionPoints.push({
          frame: this.frame, agentId: tank.id, type: "enemy_disappeared",
          context: `敌方在 [${enemy.position[0]},${enemy.position[1]}] 失去视野`,
          decisionMade: "继续当前行动",
          alternatives: ["转向搜索区域", "原地防守", "使用传送脱险", "继续原计划"],
          outcome: { description: "等待判定" },
        });
      }
      // 2. 敌方出现
      if (!prevEnemyVis && enemyNowVis) {
        this.decisionPoints.push({
          frame: this.frame, agentId: tank.id, type: "enemy_appeared",
          context: `敌方在 [${enemy.position[0]},${enemy.position[1]}] 出现`,
          decisionMade: "继续当前行动",
          alternatives: ["立即开火", "先找掩体", "使用技能", "继续原计划"],
          outcome: { description: "等待判定" },
        });
      }

      // 3. 技能使用时机
      if (tank.skill && tank.skill.remainingCooldownFrames === 0 && enemyNowVis) {
        // 检测是否错失技能窗口
        if (tank.actionQueue.length === 0 && !tank.status.frozen && !tank.status.stunned) {
          this.decisionPoints.push({
            frame: this.frame, agentId: tank.id, type: "skill_opportunity",
            context: `技能 ${tank.skill.type} 可用，敌方在视野中`,
            decisionMade: "未使用技能",
            alternatives: [`使用 ${tank.skill.type}`, "保留技能等待更好时机", "继续普通操作"],
            outcome: { description: "选择保留技能" },
          });
        }
      }

      // 4. 路线分叉（简单检测：坦克到达交叉路口时）
      if (prev && this.frame > 1) {
        const prevTank = side === "A" ? prev.tankA : prev.tankB;
        const prevPos = prevTank.position;
        const currPos = tank.position;
        // 检测移动方向改变（表示可能的战术切换）
        const dx = currPos[0] - prevPos[0];
        const dy = currPos[1] - prevPos[1];
        const prevDx = prevPos[0] - (this.snapshots[this.snapshots.length - 3]?.tankA?.position?.[0] ?? prevPos[0]);
        if (dx !== 0 && prevDx !== 0 && Math.sign(dx) !== Math.sign(prevDx)) {
          // X方向反转 = 可能的路径分叉
          this.decisionPoints.push({
            frame: this.frame, agentId: tank.id, type: "path_fork",
            context: `在 [${currPos[0]},${currPos[1]}] 改变移动方向`,
            decisionMade: `转向 ${dx > 0 ? "右" : "左"}`,
            alternatives: ["保持原方向", "反向移动", "转向新方向"],
            outcome: { description: "等待后续判定" },
          });
        }
      }

      // 更新可见性状态
      if (side === "A") this.prevEnemyVisibleA = enemyNowVis;
      else this.prevEnemyVisibleB = enemyNowVis;
    }

    // 5. 星星重生（检测到新星出现）
    const activeCount = this.stars.filter(s => s !== null).length;
    if (!this.prevStarExists && activeCount > 0) {
      const newestStar = this.stars.find(s => s !== null);
      for (const side of ["A", "B"] as const) {
        const tank = side === "A" ? this.tankA : this.tankB;
        this.decisionPoints.push({
          frame: this.frame, agentId: tank.id, type: "star_spawned",
          context: newestStar ? `新星星在 [${newestStar![0]},${newestStar![1]}] 出现` : "新星出现",
          decisionMade: "继续当前行动",
          alternatives: ["立即转向吃星", "先消灭对手再吃星", "忽略星星"],
          outcome: { description: "等待判定" },
        });
      }
    }
    this.prevStarExists = activeCount > 0;
  }

  private computeStatistics(): void {
    const compute = (tank: TankInstance): AgentStatistics => ({
      shotsFired: tank.shotsFired,
      shotsHit: tank.shotsHit,
      accuracy: tank.shotsFired > 0 ? tank.shotsHit / tank.shotsFired : 0,
      skillsUsed: { ...tank.skillsUsed },
      starsCollected: tank.starsCollected,
      damageDealt: tank.shotsHit,
      damageTaken: tank.id === this.config.tankA.id
        ? (this.tankB.shotsHit)
        : (this.tankA.shotsHit),
      timeInCoverPct: 0, // 简化版不计算
      avgDistanceToEnemy: 0, // 简化版不计算
    });

    this.statsA = compute(this.tankA);
    this.statsB = compute(this.tankB);
  }

  /**
   * 构建完整回放数据
   */
  private buildReplay(): MatchReplay {
    this.computeStatistics();

    const buildSummary = (tank: TankInstance, enemy: TankInstance): OpponentStrategySummary => {
      const skillCounts = Object.entries(tank.skillsUsed);
      const topSkill = skillCounts.sort((a, b) => b[1] - a[1])[0];

      return {
        coreTactic: topSkill
          ? `偏好使用 ${SKILL_CONFIGS[topSkill[0] as SkillType]?.nameCN || topSkill[0]}`
          : "未形成明确战术",
        preferredRange: manhattanDistance(tank.position, enemy.position) <= 3 ? "近距" : "中距",
        skillPattern: skillCounts.map(([s, c]) => `${s}(${c}次)`),
        weaknessObserved: tank.shotsHit > enemy.shotsHit ? "攻击效率高" : "防御较弱",
      };
    };

    return {
      matchId: "",
      game: this.config.game,
      playedAt: new Date().toISOString(),
      durationFrames: this.frame,
      mapSeed: this.config.mapSeed ?? 0,
      map: this.map,
      result: this.result!,
      participants: {
        agentA: {
          id: this.config.tankA.id,
          name: this.config.tankA.name,
          codeVersion: this.config.tankA.codeVersion,
          skill: this.config.tankA.skill,
        },
        agentB: {
          id: this.config.tankB.id,
          name: this.config.tankB.name,
          codeVersion: this.config.tankB.codeVersion,
          skill: this.config.tankB.skill === "random"
            ? this.tankB.skill!.type
            : this.config.tankB.skill,
        },
      },
      statistics: {
        agentA: this.statsA,
        agentB: this.statsB,
      },
      decisionPoints: this.decisionPoints,
      timeline: this.timeline,
      speakMessages: this.speakMessages,
      opponentStrategySummary: {
        agentA: buildSummary(this.tankA, this.tankB),
        agentB: buildSummary(this.tankB, this.tankA),
      },
      snapshots: this.snapshots,
      eloChanges: {
        agentA: 0,
        agentB: 0,
      },
    };
  }

  getMatchResult(): MatchResult | null {
    return this.result;
  }
}

/**
 * 直接执行对战（不隔离，供 Worker 线程内部调用）
 */
export async function runTankBattleDirect(config: MatchConfig): Promise<MatchReplay> {
  const match = new TankBattleMatch(config);
  return match.run();
}

/** 整场超时阈值（正常对战 1-5s，死循环 20s 终止） */
const MATCH_TIMEOUT_MS = 20000;

/** 构造超时回放（bot 死循环导致整场超时，判平局避免卡死调用方） */
function buildTimeoutReplay(config: MatchConfig): MatchReplay {
  return {
    matchId: `timeout_${config.mapSeed ?? 0}`,
    game: config.game,
    playedAt: new Date().toISOString(),
    durationFrames: 0,
    mapSeed: config.mapSeed ?? 0,
    map: [] as unknown as GameMap,
    result: {
      matchId: "", winner: null, loser: null,
      reason: "timeout", durationFrames: 0,
    },
    participants: {
      agentA: { id: config.tankA.id, name: config.tankA.name, codeVersion: config.tankA.codeVersion, skill: config.tankA.skill },
      agentB: { id: config.tankB.id, name: config.tankB.name, codeVersion: config.tankB.codeVersion, skill: config.tankB.skill as SkillType },
    },
    statistics: { agentA: {} as AgentStatistics, agentB: {} as AgentStatistics },
    decisionPoints: [], timeline: [], speakMessages: [],
    opponentStrategySummary: { agentA: {} as OpponentStrategySummary, agentB: {} as OpponentStrategySummary },
    eloChanges: { agentA: 0, agentB: 0 },
    snapshots: [],
  };
}

/**
 * 快速运行一场坦克对战（Worker 线程隔离）
 * bot 代码死循环阻塞 Worker 而非主进程，整场超时后 worker.terminate() 强制终止。
 */
export async function runTankBattle(config: MatchConfig): Promise<MatchReplay> {
  return new Promise((resolve) => {
    let worker: Worker | null = null;
    let settled = false;

    const finish = (replay: MatchReplay) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (worker) { try { worker.terminate(); } catch { /* 已终止 */ } }
      resolve(replay);
    };

    const timer = setTimeout(() => {
      engineLog.warn("对战整场超时(疑似死循环)，终止 Worker", { agentA: config.tankA.id, agentB: config.tankB.id });
      finish(buildTimeoutReplay(config));
    }, MATCH_TIMEOUT_MS);

    try {
      worker = new Worker(path.join(__dirname, "tank-battle-worker.js"), { workerData: config });
      worker.on("message", (msg: any) => {
        if (msg.type === "done") finish(msg.replay as MatchReplay);
        else if (msg.type === "error") finish(buildTimeoutReplay(config));
      });
      worker.on("error", () => finish(buildTimeoutReplay(config)));
    } catch (e) {
      engineLog.warn("Worker 启动失败，降级直接执行", { error: String(e) });
      runTankBattleDirect(config).then(finish).catch(() => finish(buildTimeoutReplay(config)));
    }
  });
}
