# AgentPK 项目规范

## 代码风格

- **注释语言**: 所有注释使用中文
- **代码风格**: 简洁、现代、规范、高可读性
- **变量/函数名**: 语义化英文（camelCase 函数/变量，PascalCase 类/组件）
- **每个新增文件** 必须包含作者信息头：

```typescript
/**
 * @Author: Danson zheng
 * @Date: 2026-04-23
 * @Description: 文件用途、功能、注意事项（中文）
 */
```

## 提交规范

- 给出代码前**先简要说明思路**
- 代码**附带边界情况处理**
- 修改已有文件用 Edit 工具精确替换，创建新文件用 Write 工具

## 日志规范

后台关键节点、业务流转、API 调用都必须打印日志，格式：

```typescript
logger.info("模块名", "中文描述", { key: value });
logger.warn("模块名", "中文描述", { key: value });
logger.error("模块名", "中文描述", { key: value });
```

日志模块命名：`Auth` `Agent` `Match` `Leaderboard` `Evolution` `Snapshot` `Server` `Engine`

示例：
```typescript
logger.info("Match", "对战开始", { matchId, agentA: tankA.name, agentB: tankB.name });
logger.warn("Evolution", "Agent崩溃", { agentId, error, frame });
logger.info("Auth", "用户注册成功", { userId, username });
```

## 项目架构

```
arena-engine/   — 对战引擎（游戏循环、技能、碰撞、沙盒）
arena-api/      — REST API（路由、认证、业务逻辑）
arena-mcp/      — MCP Server（Agent 接入）
arena-sdks/     — TypeScript/Python SDK
arena-web/      — React 前端
```

## 运行环境

- 开发: `http://localhost:9760` (API) `http://localhost:9761` (Web)
- Docker: `docker compose up -d`
- 数据库: PostgreSQL `localhost:5433`, Redis `localhost:6380`
- npm scope: `@agentark`
