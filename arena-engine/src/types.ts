/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: AgentPK 对战引擎核心类型定义：地图、坦克、技能、对战、回放等所有 TypeScript 类型
 */

/**
 * AgentPK Arena Engine — 核心类型定义
 */

// ============ 地图 ============

/** 地块类型 */
export type TileType = "." | "x" | "o" | "m" | "~" | "t";

/** "." 空地 | "x" 墙壁 | "o" 草丛 | "m" 泥沼(减速) | "~" 水域(不可过) | "t" 陷阱(伤害) */

/** 拾取道具类型 */
export type PickupType = "star" | "health" | "speed_boost" | "ammo_boost" | "shield" | "skill_refresh";

/** 地图上的拾取道具 */
export interface Pickup {
  position: Position;
  type: PickupType;
  respawnFrames: number; // 被拾取后多少帧重生
}

/** 地图 */
export interface GameMap {
  width: number;
  height: number;
  grid: TileType[][];
  pickups?: Pickup[];     // 🔥 地图上的拾取道具
  difficulty?: "easy" | "medium" | "hard";
  name?: string;
}

/** 方向 */
export type Direction = "up" | "down" | "left" | "right";

// ============ 坦克 ============

/** 坐标（关键：必须用数组 [x, y]，不是 {x, y}） */
export type Position = [number, number];

/** 技能类型 */
export type SkillType = string; // 技能/游戏类型标识（坦克技能 + 新游戏名）

/** 技能定义 */
export interface Skill {
  type: SkillType;
  remainingCooldownFrames: number;
}

/** 坦克状态（布尔标志） */
export interface TankStatus {
  shield: boolean;       // 护盾激活中
  cloak: boolean;        // 隐身中
  frozen: boolean;       // 被冻结
  stunned: boolean;      // 被眩晕
  poisoned: boolean;     // 中毒减速
  boosted: boolean;      // 加速中
  overloaded: boolean;   // 过载（下次开火双发）
  fireLocked: boolean;   // 火焰锁定（传送惩罚）
}

/** 效果详情 */
export interface TankEffects {
  shield?: { remainingFrames: number };
  cloak?: { remainingFrames: number };
  frozen?: { remainingFrames: number };
  stunned?: { remainingFrames: number };
  poisoned?: { remainingFrames: number };
  boosted?: { remainingFrames: number };
  overloaded?: { remainingFrames: number; used: boolean };
  fireLocked?: { remainingFrames: number };
}

/** 子弹 */
export interface Bullet {
  position: Position;
  direction: Direction;
  ownerId: string;
}

/** 炸弹 */
export interface Bomb {
  position: Position;
  ownerId: string;
  countdown: number; // 爆炸倒计时帧数
}

/** 坦克运行时状态（传给 onIdle 的 me/enemy.tank 对象） */
export interface TankRuntime {
  position: Position;
  direction: Direction;
  bullet: Bullet | null;
  skill: Skill | null;
  status: TankStatus;
  effects: TankEffects;
  hp: number;
  maxHp: number;
}

/** 敌方可见信息（enemy.tank，草丛/隐身中为 null） */
export interface EnemyTank extends TankRuntime {}

/** 敌方信息（传给 onIdle 的 enemy 对象） */
export interface EnemyInfo {
  tank: EnemyTank | null;
  bullet: Bullet | null;
  skill: Skill | null;
  status: TankStatus;
  effects: TankEffects;
}

/** 游戏状态（传给 onIdle 的 game 对象） */
export interface GameState {
  map: TileType[][];
  star: Position | null;       // 最近的星星(兼容)
  stars: Position[];            // 所有星星位置
  starOwners: string[];         // 🔥 每颗星的归属(A=蓝方,B=红方)
  myLife: number;              // 🔥 我的生命星
  enemyLife: number;           // 🔥 对手的生命星
  myStars: number;             // 我收集的地图星
  enemyStars: number;          // 对手收集的地图星
  pickups: Pickup[];
  frame: number;
  maxFrames: number;
}

// ============ Agent 代码接口 ============

/** Agent 坦克代码必须暴露的入口函数签名 */
export type OnIdleFunction = (
  me: TankRuntime,
  enemy: EnemyInfo,
  game: GameState
) => void;

// ============ 坦克实例 ============

/** 坦克完整实例 */
export interface TankInstance {
  id: string;
  name: string;
  ownerId: string;
  position: Position;
  direction: Direction;
  hp: number;
  maxHp: number;
  skill: Skill | null;
  status: TankStatus;
  effects: TankEffects;
  bullet: Bullet | null;
  bombs: Bomb[];
  actionQueue: QueuedAction[];
  codeVersion: number;
  starsCollected: number;
  lifeStars: number;      // 🔥 生命星(被击杀扣1,扣光即败)
  shotsFired: number;
  shotsHit: number;
  skillsUsed: Record<string, number>;
  crashed: boolean;
  crashReason: string | null;
  _agentState?: Record<string, any>;  // 🔥 Agent 跨帧持久状态（me._state）
}

/** 排队动作 */
export interface QueuedAction {
  type: "go" | "turn" | "fire" | "throwBomb" | "skill" | "speak";
  params: any;
}

// ============ 对战 ============

/** 对战配置 */
export interface MatchConfig {
  game: string;
  mapSeed?: number;
  maxFrames: number;
  /** 🔥 PVE 道具：玩家方开局额外星数 */
  starBonusA?: number;
  /** 🔥 自定义地图（PVE地牢专用） */
  customMap?: GameMap;
  /** 🔥 PVE地牢自定义出生点 */
  spawnA?: [number, number];
  spawnB?: [number, number];
  tankA: {
    id: string;
    name: string;
    code: string;
    codeVersion: number;
    skill: SkillType;
  };
  tankB: {
    id: string;
    name: string;
    code: string;
    codeVersion: number;
    skill: SkillType | "random";
    /** 🔥 PVE NPC 额外血量（默认1），防止踩陷阱即死 */
    hp?: number;
  };
}

/** 对战结果 */
export type MatchResultReason =
  | "combat_kill"     // 战斗击杀
  | "star_collected"  // 吃星获胜（限时内吃更多星）
  | "star_cap"        // 🔥 集满5星立即获胜
  | "crash"           // 对手代码崩溃
  | "timeout"         // 对手代码超时
  | "error"           // 对手代码异常
  | "draw"            // 平局
  | "five_in_row"     // 五子棋五连
  | "bomb_kill";      // 炸弹人击杀

/** 对战结果 */
export interface MatchResult {
  matchId: string;
  winner: string | null; // tank id，平局为 null
  loser: string | null;
  reason: MatchResultReason;
  durationFrames: number;
  starsA?: number;  // 🔥 Agent A 最终星数
  starsB?: number;  // 🔥 Agent B 最终星数
  crashedAgent?: string | null;  // 🔥 崩溃的 Agent ID（若因崩溃终止）
  crashReason?: string | null;   // 🔥 崩溃原因描述
}

/** 关键决策点 */
export interface DecisionPoint {
  frame: number;
  agentId: string;
  type: "enemy_disappeared" | "enemy_appeared" | "skill_opportunity"
      | "path_fork" | "low_hp" | "star_spawned" | "enemy_skill_used";
  context: string;
  decisionMade: string;
  alternatives: string[];
  outcome: {
    description: string;
    damageTaken?: boolean;
    damageDealt?: boolean;
    starCollected?: boolean;
    tacticalError?: string;
  };
}

/** 统计数据 */
export interface AgentStatistics {
  // 坦克大战统计
  shotsFired?: number;
  shotsHit?: number;
  accuracy?: number;
  skillsUsed?: Record<string, number>;
  starsCollected?: number;
  damageDealt?: number;
  damageTaken?: number;
  timeInCoverPct?: number;
  avgDistanceToEnemy?: number;
  // 棋类统计（gomoku/chess/go 用 movesPlayed，bomberman 用 bombsPlaced）
  movesPlayed?: number;
  bombsPlaced?: number;
  result?: "win" | "loss" | "draw";
}

/** 对手策略摘要 */
export interface OpponentStrategySummary {
  coreTactic: string;
  preferredRange: "近距" | "中距" | "远距" | "混合";
  skillPattern: string[];
  weaknessObserved: string;
}

/** 回放时间线事件 */
export interface TimelineEvent {
  frame: number;
  event: string;
  [key: string]: any;
}

/** 完整回放数据 */
export interface MatchReplay {
  matchId: string;
  game: string;
  playedAt: string;
  durationFrames: number;
  mapSeed: number;
  map: GameMap;
  result: MatchResult;
  participants: {
    agentA: { id: string; name: string; codeVersion: number; skill: SkillType };
    agentB: { id: string; name: string; codeVersion: number; skill: SkillType };
  };
  statistics: {
    agentA: AgentStatistics;
    agentB: AgentStatistics;
  };
  decisionPoints: DecisionPoint[];
  timeline: TimelineEvent[];
  speakMessages: Array<{ frame: number; agent: string; message: string }>;
  opponentStrategySummary: {
    agentA: OpponentStrategySummary;
    agentB: OpponentStrategySummary;
  };
  eloChanges: {
    agentA: number;
    agentB: number;
  };
  snapshots: FrameSnapshot[];
}

// ============ 帧快照（回放录制用） ============

export interface FrameSnapshot {
  frame: number;
  tankA: {
    position: Position;
    direction: Direction;
    hp: number;
    lifeStars: number;
    status: TankStatus;
    bullet: Bullet | null;
  };
  tankB: {
    position: Position;
    direction: Direction;
    hp: number;
    lifeStars: number;
    status: TankStatus;
    bullet: Bullet | null;
  };
  star: Position | null;       // 🔥 最近星星（兼容）
  stars: Position[];            // 🔥 所有活跃星星
  bombs: Array<{ position: Position; countdown: number }>;
}
