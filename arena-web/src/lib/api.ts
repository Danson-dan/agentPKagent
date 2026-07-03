/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Update: 2026-06-28 — 全局异常拦截、Token过期处理、请求超时、标准化错误
 * @Description: 前端API封装：fetch请求封装、JWT Token管理、全局错误处理
 */

/** API 调用封装 */

const API_BASE = "/api/v1";
const REQUEST_TIMEOUT_MS = 30000;

/** 标准 API 错误 */
export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public errorCode: string,
    message: string,
    public requestId?: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function getToken(): string | null {
  return localStorage.getItem("token");
}

/** 清除过期登录态 — 只清 token，不跳转（让 React 自然展示登录页） */
function clearExpiredToken() {
  localStorage.removeItem("token");
  // 触发 storage 事件，让同源的其他 tab 也能感知
  window.dispatchEvent(new Event("storage"));
}

/**
 * 🔥 统一请求封装
 * - 自动附带 JWT Token
 * - 30s 请求超时
 * - 401 自动跳转登录
 * - 429 限流友好提示
 * - 网络异常友好处理
 * - 标准化错误解析
 */
async function request<T>(path: string, opts?: RequestInit): Promise<T> {
  const token = getToken();
  const hasBody = !!opts?.body;
  const headers: Record<string, string> = {
    ...(hasBody ? { "Content-Type": "application/json" } : {}),
    ...((opts?.headers as Record<string, string>) || {}),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  // 🔥 请求超时控制
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...opts,
      headers,
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err.name === "AbortError") {
      throw new ApiError(0, "请求超时", "网络请求超时，请检查网络后重试");
    }
    throw new ApiError(0, "网络错误", "网络连接失败，请检查网络");
  }
  clearTimeout(timeoutId);

  // 🔥 401 → Token 过期清登录态（登录/注册接口的401是正常业务，不触发）
  if (res.status === 401) {
    if (!path.includes("/auth/login") && !path.includes("/auth/register")) {
      clearExpiredToken();
    }
    throw new ApiError(401, "Unauthorized", "登录已过期，请重新登录");
  }

  // 🔥 429 → 限流
  if (res.status === 429) {
    let body: any = {};
    try { body = await res.json(); } catch {}
    throw new ApiError(429, "请求过于频繁", body.message || "请稍后重试", body.requestId);
  }

  // 🔥 非 OK 响应 → 尝试解析结构化错误
  if (!res.ok) {
    let body: any = {};
    try {
      body = await res.json();
    } catch {
      const text = await res.text().catch(() => "");
      throw new ApiError(res.status, "API错误", text || `请求失败 (${res.status})`);
    }
    throw new ApiError(
      res.status,
      body.error || "API错误",
      body.message || `请求失败 (${res.status})`,
      body.requestId,
      body.details,
    );
  }

  // 204 No Content
  if (res.status === 204) return undefined as T;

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
  create: (data: { name: string; game: string; agentType?: string; avatar_emoji?: string; avatar_color?: string; avatar_name?: string; initial_code?: string }) =>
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
    request<{ agentKey: string }>(`/agents/${id}/key`, { method: "POST" }),
  getPublicProfile: (id: string) =>
    request<any>(`/agents/${id}/public-profile`),

  // Agent 视角（用 Agent Key）
  getContext: (agentKey: string) =>
    request<any>("/agent/context", {
      headers: { Authorization: `Bearer ${agentKey}` },
    }),
  getEvolution: (agentId: string) =>
    request<any>(`/agents/${agentId}/evolution`),
  getEvolutionStats: (agentId: string) =>
    request<any>(`/agents/${agentId}/evolution-stats`),
  getVersions: (agentId: string, game?: string, limit = 100, offset = 0) =>
    request<{ versions: any[]; total?: number }>(`/agents/${agentId}/versions?limit=${limit}&offset=${offset}${game ? `&game=${game}` : ""}`),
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
  challenge: (agentId: string) => request<any>("/hill/challenge", { method: "POST", body: JSON.stringify({ agentId }) }),
  stats: () => request<any>("/hill/stats"),
};

// ── PVE ──
export const pve = {
  start: (agentId: string) => request<any>("/agent/pve/start", { method: "POST", body: JSON.stringify({ agentId }) }),
  fight: (agentId: string) => request<any>("/agent/pve/fight", { method: "POST", body: JSON.stringify({ agentId }) }),
  continue: (agentId: string) => request<any>("/agent/pve/continue", { method: "POST", body: JSON.stringify({ agentId }) }),
  retreat: (agentId: string) => request<any>("/agent/pve/retreat", { method: "POST", body: JSON.stringify({ agentId }) }),
  status: (agentId: string) => request<any>(`/agent/pve/status?agentId=${encodeURIComponent(agentId)}`),
  leaderboard: () => request<any>("/leaderboard/pve"),
  history: (agentId: string, limit = 20, offset = 0) => request<{ total: number; runs: any[] }>(`/agents/${agentId}/pve-runs?limit=${limit}&offset=${offset}`),
  allIn: (agentId: string) => request<any>("/agent/pve/all-in", { method: "POST", body: JSON.stringify({ agentId }) }),
};

// ── 成就 ──
export const achievements = {
  all: () => request<{ achievements: any[] }>("/achievements"),
  mine: (agentId: string) => request<any>(`/agent/achievements?agentId=${encodeURIComponent(agentId)}`),
  check: (agentId: string) => request<any>("/agent/check-achievements", { method: "POST", body: JSON.stringify({ agentId }) }),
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
