/**
 * @Author: Danson zheng
 * @Date: 2026-08-06
 * @Description: P4 bot 自进化服务 - 进化策略(ES)循环：种群评估(对抗TRAINING_BOTS跑胜率)、
 *               选 top-k、高斯变异产生下一代。参数化 bot 由 buildParametricBot 注入权重。
 *               进程内状态(非持久)，手动触发 runGeneration/runEvolution。限频由 running 标志保证。
 */

import {
  runTankBattle,
  buildParametricBot,
  randomWeights,
  mutateWeights,
  TRAINING_BOTS,
  type BotWeights,
} from "@aevolve/arena-engine";
import { logger } from "./logger";

const POP_SIZE = 8;            // 种群规模
const GAMES_PER_BOT = 2;       // 每个基线对手对战场次
const TOP_K = 3;               // 精英保留数
const BASELINES = TRAINING_BOTS; // 3 个训练基线：nova(简单)/azure(中)/crimson(难)

export interface EvalResult {
  weights: BotWeights;
  winRate: number;
  games: number;
}

export interface GenerationHistory {
  generation: number;
  bestWinRate: number;
  avgWinRate: number;
  bestWeights: BotWeights;
}

export interface EvolutionState {
  generation: number;
  running: boolean;
  best: EvalResult | null;
  history: GenerationHistory[];
}

let state: EvolutionState = { generation: 0, running: false, best: null, history: [] };

/** 评估单组权重：对抗所有基线各 GAMES_PER_BOT 场，返回胜率 */
async function evaluate(w: BotWeights): Promise<number> {
  const bot = buildParametricBot(w);
  let wins = 0;
  let total = 0;
  for (const base of BASELINES) {
    for (let g = 0; g < GAMES_PER_BOT; g++) {
      const seed = Math.floor(Math.random() * 1e9);
      try {
        const replay = await runTankBattle({
          game: "tank_battle",
          mapSeed: seed,
          maxFrames: 600,
          tankA: { id: "cand", name: "Candidate", code: bot.code, codeVersion: 0, skill: "shield" },
          tankB: { id: "bot", name: base.name, code: base.code, codeVersion: 0, skill: base.skill as any },
        });
        if (replay.result.winner === "cand") wins += 1;
        total += 1;
      } catch (e) {
        // 单场异常(沙盒崩溃等)计为负，不中断进化
        total += 1;
        logger.warn("Evolution", "评估单场异常计负", { baseline: base.id, error: String(e) });
      }
    }
  }
  return total > 0 ? wins / total : 0;
}

/** 跑一代：生成种群 -> 评估 -> 选精英 -> 更新状态 */
export async function runGeneration(): Promise<EvolutionState> {
  if (state.running) {
    logger.warn("Evolution", "进化已在运行，跳过本次触发");
    return getEvolutionState();
  }
  state.running = true;
  logger.info("Evolution", "开始进化一代", { generation: state.generation + 1, popSize: POP_SIZE });
  try {
    // 种群：有 best 则以 best+变异种子，否则全随机
    const pop: BotWeights[] = [];
    if (state.best) {
      pop.push(state.best.weights);
      for (let i = 0; i < TOP_K; i++) pop.push(mutateWeights(state.best.weights, 0.3));
      while (pop.length < POP_SIZE) pop.push(randomWeights());
    } else {
      for (let i = 0; i < POP_SIZE; i++) pop.push(randomWeights());
    }

    const results: EvalResult[] = [];
    for (const w of pop) {
      const wr = await evaluate(w);
      results.push({ weights: w, winRate: wr, games: BASELINES.length * GAMES_PER_BOT });
    }
    results.sort((a, b) => b.winRate - a.winRate);
    const top = results.slice(0, TOP_K);

    const avg = results.reduce((s, r) => s + r.winRate, 0) / results.length;
    const genRecord: GenerationHistory = {
      generation: state.generation + 1,
      bestWinRate: top[0].winRate,
      avgWinRate: avg,
      bestWeights: top[0].weights,
    };
    state.history = [...state.history, genRecord].slice(-30);
    state.best = top[0];
    state.generation += 1;
    logger.info("Evolution", "进化一代完成", {
      gen: state.generation,
      bestWinRate: top[0].winRate,
      avgWinRate: avg,
      bestWeights: top[0].weights,
    });
    return getEvolutionState();
  } finally {
    state.running = false;
  }
}

/** 连续跑 N 代 */
export async function runEvolution(generations: number = 1): Promise<EvolutionState> {
  for (let i = 0; i < generations; i++) {
    await runGeneration();
  }
  return getEvolutionState();
}

export function getEvolutionState(): EvolutionState {
  return { ...state, history: [...state.history] };
}

export function resetEvolution(): EvolutionState {
  state = { generation: 0, running: false, best: null, history: [] };
  logger.info("Evolution", "进化状态已重置");
  return state;
}

/** 取当前最佳权重的可执行 bot 代码（供 PVE 高级 NPC 或对战注入用） */
export function getBestBotCode(): { code: string; skill: string; weights: BotWeights } | null {
  if (!state.best) return null;
  const bot = buildParametricBot(state.best.weights);
  return { ...bot, weights: state.best.weights };
}
