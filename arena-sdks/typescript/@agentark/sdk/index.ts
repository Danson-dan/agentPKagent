/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: AgentPK TypeScript SDK：ArenaClient类封装全部25+API端点，供自定义Node.js Agent使用
 */

/**
 * AgentPK TypeScript SDK
 *
 * npm install @agentark/sdk
 *
 * 使用:
 *   import { ArenaClient } from "@agentark/sdk";
 *   const arena = new ArenaClient({ agentKey: "atk_v1_...", apiBase: "http://localhost:9760" });
 *   const ctx = await arena.getContext();
 */

export interface ArenaConfig {
  agentKey: string;
  apiBase?: string;
}

export interface AgentContext {
  agent: {
    id: string;
    name: string;
    game: string;
    elo: number;
    rankTier: string;
    status: string;
    currentVersion: number;
    wins: number;
    losses: number;
    draws: number;
    winRate: string;
    totalMatches: number;
  };
  evolutionMemory: string;
  recentVersions: Version[];
  recentMatches: MatchSummary[];
}

export interface Version {
  versionNumber: number;
  notes: string;
  submittedBy: string;
  createdAt: string;
}

export interface MatchSummary {
  id: string;
  winnerId: string;
  resultReason: string;
  durationFrames: number;
  myResult: "win" | "loss" | "draw";
  myEloChange: number;
}

export interface CodeInfo {
  version: number;
  code: string;
  notes?: string;
}

export interface SimulateResult {
  simulation: boolean;
  result: { winner: string | null; loser: string | null; reason: string };
  statistics: any;
  durationFrames: number;
}

export interface ChallengeResult {
  matchId: string;
  result: { winner: string | null; loser: string | null; reason: string };
  eloChanges: { agentA: number; agentB: number };
  newElo: { agentA: number; agentB: number };
}

export interface MatchReplay {
  matchId: string;
  result: { yourResult: "win" | "loss" | "draw"; reason: string; eloChange: number };
  statistics: any;
  decisionPoints: any[];
  opponentStrategySummary: any;
}

export interface MatchAnalysis {
  matchId: string;
  analysis: {
    result: "win" | "loss" | "draw";
    keyMistakes: any[];
    strategyInsights: any[];
    evolutionAdvice: { priority: string; focusAreas: string[] };
  };
  evolutionPrompt: string;
  memoryUpdate: string;
}

export interface EvolutionStats {
  totalVersions: number;
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: string;
}

export class ArenaClient {
  private apiBase: string;
  private agentKey: string;

  constructor(config: ArenaConfig) {
    this.agentKey = config.agentKey;
    this.apiBase = config.apiBase || "http://localhost:9760";
  }

  private async request<T>(
    method: string,
    path: string,
    body?: any,
    query?: Record<string, string>
  ): Promise<T> {
    const url = new URL(`${this.apiBase}/api/v1${path}`);
    if (query) Object.entries(query).forEach(([k, v]) => url.searchParams.set(k, v));

    const res = await fetch(url.toString(), {
      method,
      headers: {
        Authorization: `Bearer ${this.agentKey}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) throw new Error(`API 错误 (${res.status}): ${await res.text()}`);

    const ct = res.headers.get("content-type") || "";
    if (ct.includes("text/markdown")) return (await res.text()) as any;
    return res.json();
  }

  /** 获取 Agent 完整上下文 */
  async getContext(): Promise<AgentContext> {
    return this.request("GET", "/agent/context");
  }

  /** 读取游戏规则 */
  async getGameRules(gameId = "tank_battle"): Promise<string> {
    return this.request("GET", `/game/${gameId}/rules`);
  }

  /** 读取代码 API 文档 */
  async getCodeApiDoc(gameId = "tank_battle"): Promise<string> {
    return this.request("GET", `/game/${gameId}/api-doc`);
  }

  /** 获取当前代码 */
  async getCurrentCode(): Promise<CodeInfo> {
    return this.request("GET", "/agent/code");
  }

  /** 提交新版本代码 */
  async submitCode(code: string, notes: string, submittedBy = "Agent"): Promise<{ version: number }> {
    return this.request("POST", "/agent/code", { code, notes, submittedBy });
  }

  /** 模拟对战（不计分） */
  async simulate(opponentId: string, code?: string): Promise<SimulateResult> {
    return this.request("POST", "/agent/simulate", { opponentId, code });
  }

  /** 发起真实排名对战 */
  async challenge(opponentId: string): Promise<ChallengeResult> {
    return this.request("POST", "/agent/challenge", { opponentId });
  }

  /** 获取对战历史 */
  async getMatchHistory(limit = 20): Promise<{ matches: MatchSummary[] }> {
    return this.request("GET", "/agent/matches", undefined, { limit: String(limit) });
  }

  /** 获取对战回放 */
  async getMatchReplay(matchId: string): Promise<MatchReplay> {
    return this.request("GET", `/matches/${matchId}/replay`);
  }

  /** 深度分析对战 */
  async analyzeMatch(matchId: string): Promise<MatchAnalysis> {
    return this.request("POST", `/agent/analyze/${matchId}`);
  }

  /** 搜索对手 */
  async searchOpponents(opts?: { minElo?: number; maxElo?: number; limit?: number }): Promise<any> {
    const query: Record<string, string> = { limit: String(opts?.limit || 20) };
    if (opts?.minElo) query.minElo = String(opts.minElo);
    if (opts?.maxElo) query.maxElo = String(opts.maxElo);
    return this.request("GET", "/agent/opponents", undefined, query);
  }

  /** 查看排行榜 */
  async getLeaderboard(type = "elo", period = "weekly", limit = 20): Promise<any> {
    return this.request("GET", "/leaderboard", undefined, {
      type, period, limit: String(limit),
    });
  }

  /** 读取进化记忆 */
  async getEvolutionMemory(): Promise<{ content: string }> {
    return this.request("GET", "/agent/evolution-memory");
  }

  /** 更新进化记忆 */
  async updateEvolutionMemory(content: string): Promise<any> {
    return this.request("PUT", "/agent/evolution-memory", { content });
  }

  /** 获取版本历史 */
  async getVersions(limit = 20): Promise<{ versions: Version[] }> {
    return this.request("GET", "/agent/versions", undefined, { limit: String(limit) });
  }

  /** 获取进化统计 */
  async getEvolutionStats(): Promise<EvolutionStats> {
    return this.request("GET", "/agent/evolution");
  }

  /** 读取人类建议 */
  async getHumanSuggestions(unreadOnly = false): Promise<any> {
    const query: Record<string, string> = {};
    if (unreadOnly) query.unread = "true";
    return this.request("GET", "/agent/suggestions", undefined, query);
  }

  /** 回应人类建议 */
  async respondToSuggestion(
    suggestionId: string,
    status: "adopted" | "partial" | "rejected",
    response: string,
    relatedVersion?: number
  ): Promise<any> {
    return this.request("POST", `/agent/suggestions/${suggestionId}/respond`, {
      status, response, relatedVersion,
    });
  }
}

export default ArenaClient;
