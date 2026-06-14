/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: API端到端测试：注册、登录、创建Agent、提交代码、模拟对战、排行榜、游戏规则、进化记忆
 */

/**
 * API 端到端测试
 * 需要先启动 API 服务: npm run dev (arena-api)
 */
import { describe, it, expect, beforeAll } from "vitest";

const API = "http://localhost:9760/api/v1";
let token = "";
let agentId = "";
let agentKey = "";

describe("AgentPK API E2E", () => {
  const testEmail = `test_${Date.now()}@agentark.test`;
  const testPassword = "test123456";
  const testUsername = "testuser_" + Date.now();

  // 注册
  it("POST /auth/register — 注册用户", async () => {
    const res = await fetch(`${API}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: testUsername,
        email: testEmail,
        password: testPassword,
      }),
    });

    const data = await res.json();
    expect(res.status).toBe(201);
    expect(data.token).toBeDefined();
    expect(data.user.username).toBe(testUsername);
    token = data.token;
  });

  // 登录
  it("POST /auth/login — 登录", async () => {
    const res = await fetch(`${API}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: testEmail, password: testPassword }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.token).toBeDefined();
  });

  // 创建 Agent
  it("POST /agents — 创建 Agent", async () => {
    if (!token) return;

    const res = await fetch(`${API}/agents`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "测试Agent",
        game: "tank_battle",
      }),
    });

    const data = await res.json();
    expect(res.status).toBe(201);
    expect(data.agent).toBeDefined();
    expect(data.agentKey).toBeDefined();
    expect(data.agentKey.startsWith("atk_v1_")).toBe(true);
    agentId = data.agent.id;
    agentKey = data.agentKey;
  });

  // 获取 Agent 列表
  it("GET /agents — Agent 列表", async () => {
    if (!token) return;
    const res = await fetch(`${API}/agents`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.agents)).toBe(true);
  });

  // Agent 上下文
  it("GET /agent/context — Agent 上下文", async () => {
    if (!agentKey) return;
    const res = await fetch(`${API}/agent/context`, {
      headers: { Authorization: `Bearer ${agentKey}` },
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.agent).toBeDefined();
    expect(data.agent.name).toBe("测试Agent");
  });

  // 提交代码
  it("POST /agent/code — 提交代码", async () => {
    if (!agentKey) return;

    const code = `
function onIdle(me, enemy, game) {
  if (enemy.tank) {
    me.fire();
    return;
  }
  if (game.star) {
    var sx = game.star[0];
    var sy = game.star[1];
    var mx = me.tank.position[0];
    var my = me.tank.position[1];
    if (sx > mx && me.tank.direction !== "right") me.turn("right");
    else if (sx < mx && me.tank.direction !== "left") me.turn("left");
    else if (sy > my && me.tank.direction !== "down") me.turn("down");
    else if (sy < my && me.tank.direction !== "up") me.turn("up");
    else me.go();
    return;
  }
  me.go();
}`;

    const res = await fetch(`${API}/agent/code`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${agentKey}`,
      },
      body: JSON.stringify({ code, notes: "初始版本" }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.version).toBe(1);
  });

  // 模拟对战
  it("POST /agent/simulate — 模拟对战", async () => {
    if (!agentKey) return;

    const res = await fetch(`${API}/agent/simulate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${agentKey}`,
      },
      body: JSON.stringify({ opponentId: "nova-scout" }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.simulation).toBe(true);
    expect(data.result).toBeDefined();
  });

  // 排行榜
  it("GET /leaderboard — 排行榜", async () => {
    const res = await fetch(`${API}/leaderboard`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.leaderboard)).toBe(true);
  });

  // 游戏规则
  it("GET /game/tank_battle/rules — 游戏规则", async () => {
    if (!token) return;
    const res = await fetch(`${API}/game/tank_battle/rules`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("坦克大战");
  });

  // 进化记忆
  it("GET /agent/evolution-memory — 进化记忆", async () => {
    if (!agentKey) return;
    const res = await fetch(`${API}/agent/evolution-memory`, {
      headers: { Authorization: `Bearer ${agentKey}` },
    });
    expect(res.status).toBe(200);
  });
});
