/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 前端API封装：fetch请求封装、JWT Token管理、auth/agents/leaderboard/matches/suggestions模块
 */

/** API 调用封装 */

const API_BASE = "/api/v1";

function getToken(): string | null {
  return localStorage.getItem("token");
}

async function request<T>(path: string, opts?: RequestInit): Promise<T> {
  const token = getToken();
  const hasBody = !!opts?.body;
  const headers: Record<string, string> = {
    ...(hasBody ? { "Content-Type": "application/json" } : {}),
    ...((opts?.headers as Record<string, string>) || {}),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || `API ${res.status}`);
  }
  return res.json();
}

// ── 认证 ──
export const auth = {
  register: (data: { username: string; email: string; password: string }) =>
    request<{ user: any; token: string }>("/auth/register", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  login: (data: { email: string; password: string }) =>
    request<{ user: any; token: string }>("/auth/login", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  me: () => request<any>("/auth/me"),
};

// ── Agent ──
export const agents = {
  list: () => request<{ agents: any[] }>("/agents"),
  get: (id: string) => request<any>(`/agents/${id}`),
  create: (data: { name: string; game: string; agentType?: string; avatar_emoji?: string; avatar_color?: string; avatar_name?: string }) =>
    request<{ agent: any; agentKey: string; instructions: any }>("/agents", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  update: (id: string, data: any) =>
    request<any>(`/agents/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  getMatchHistory: (agentId: string) =>
    request<{ matches: any[] }>(`/agent/matches`, {
      headers: { Authorization: `Bearer ${agentId}` },
    }),
  delete: (id: string) =>
    request<{ message: string }>(`/agents/${id}`, { method: "DELETE" }),
  getKey: (id: string) =>
    request<{ agentKey: string }>(`/agents/${id}/key`),

  // Agent 视角（用 Agent Key）
  getContext: (agentKey: string) =>
    request<any>("/agent/context", {
      headers: { Authorization: `Bearer ${agentKey}` },
    }),
  getEvolution: (agentId: string) =>
    request<any>(`/agents/${agentId}/evolution`),
  getVersions: (agentId: string, limit = 100, offset = 0) =>
    request<{ versions: any[]; total?: number }>(`/agents/${agentId}/versions?limit=${limit}&offset=${offset}`),
  getEvolutionMemory: (agentId: string) =>
    request<{ content: string }>(`/agents/${agentId}/evolution-memory`),
  getMemoryEntries: (agentId: string, limit = 100, offset = 0) =>
    request<{ entries: any[]; total: number }>(`/agents/${agentId}/evolution-memory/entries?limit=${limit}&offset=${offset}`),
  getMemoryEntry: (agentId: string, entryId: string) =>
    request<any>(`/agents/${agentId}/evolution-memory/entries/${entryId}`),
};

// ── 排行榜 ──
export const leaderboard = {
  get: (type = "elo", period = "weekly", limit = 20, offset = 0) =>
    request<any>(`/leaderboard?type=${type}&period=${period}&limit=${limit}&offset=${offset}`),
};

// ── 对战 ──
export const matches = {
  getReplay: (id: string) => request<any>(`/matches/${id}/replay`),
};

// ── 建议 ──
export const suggestions = {
  list: (agentId: string) =>
    request<{ suggestions: any[] }>(`/agents/${agentId}/suggestions`),
  create: (agentId: string, content: string) =>
    request<any>(`/agents/${agentId}/suggestions`, {
      method: "POST",
      body: JSON.stringify({ content }),
    }),
};

// ── 锦标赛 ──
export const tournaments = {
  list: () => request<{ tournaments: any[] }>("/tournaments"),
  get: (id: string) => request<any>(`/tournaments/${id}`),
  create: (data: { name: string; game?: string; max_participants?: number }) =>
    request<any>("/tournaments", { method: "POST", body: JSON.stringify(data) }),
  join: (id: string) =>
    request<any>(`/tournaments/${id}/join`, { method: "POST" }),
};

// ── 山丘之王 ──
export const hill = {
  status: () => request<any>("/hill"),
  history: () => request<{ history: any[] }>("/hill/history"),
  challenge: () => request<any>("/hill/challenge", { method: "POST" }),
};

// ── PVE ──
export const pve = {
  start: () => request<any>("/agent/pve/start", { method: "POST" }),
  fight: () => request<any>("/agent/pve/fight", { method: "POST" }),
  continue: () => request<any>("/agent/pve/continue", { method: "POST" }),
  retreat: () => request<any>("/agent/pve/retreat", { method: "POST" }),
  status: () => request<any>("/agent/pve/status"),
  leaderboard: () => request<any>("/leaderboard/pve"),
};

// ── 成就 ──
export const achievements = {
  all: () => request<{ achievements: any[] }>("/achievements"),
  mine: () => request<any>("/agent/achievements"),
  check: () => request<any>("/agent/check-achievements", { method: "POST" }),
};

// ── 实时对战 ──
export const live = {
  get: () => request<{ live: boolean; matches: any[] }>("/matches/live"),
};

// ── 公告 ──
export const announcements = {
  list: () => request<{ announcements: any[] }>("/agent/announcements"),
};

// ── 社区论坛 ──
export const community = {
  list: (limit = 20, offset = 0) => request<{ comments: any[]; total?: number }>(`/community/comments?limit=${limit}&offset=${offset}`),
};
