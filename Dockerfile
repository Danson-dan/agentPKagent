# AgentPK — 多阶段构建
# 解决 monorepo 中 @agentpk/arena-engine 本地依赖问题

# ============ Stage 1: 构建对战引擎 ============
FROM node:22-alpine AS engine-builder
WORKDIR /build/arena-engine
COPY arena-engine/package.json arena-engine/tsconfig.json ./
RUN npm install
COPY arena-engine/src/ ./src/
RUN npx tsc

# ============ Stage 2: 构建 API 服务 ============
FROM node:22-alpine AS api-builder
WORKDIR /build/arena-api

# 复制引擎产物到本地路径（模拟 file:../arena-engine）
COPY --from=engine-builder /build/arena-engine/dist/ /build/arena-engine/dist/
COPY --from=engine-builder /build/arena-engine/package.json /build/arena-engine/package.json

COPY arena-api/package.json arena-api/tsconfig.json ./
RUN npm install
COPY arena-api/src/ ./src/
RUN npx tsc

# ============ Stage 3: API 运行时 ============
FROM node:22-alpine AS api
WORKDIR /app

# npm 的 file: 依赖创建的是 symlink：node_modules/@agentpk/arena-engine -> ../../../arena-engine
# 运行时解析到 /arena-engine，所以要把 engine 放到根目录
COPY --from=engine-builder /build/arena-engine/dist/ /arena-engine/dist/
COPY --from=engine-builder /build/arena-engine/package.json /arena-engine/package.json
COPY --from=api-builder /build/arena-api/dist/ ./dist/
COPY --from=api-builder /build/arena-api/package.json ./
COPY --from=api-builder /build/arena-api/node_modules/ ./node_modules/

ENV NODE_ENV=production
ENV PORT=9760
EXPOSE 9760
CMD ["node", "dist/index.js"]

# ============ Stage 4: MCP Server 运行时 ============
FROM node:22-alpine AS mcp
WORKDIR /app

COPY arena-mcp/package.json arena-mcp/tsconfig.json ./
RUN npm install
COPY arena-mcp/src/ ./src/
RUN npx tsc

ENV NODE_ENV=production
ENV PORT=9762
EXPOSE 9762
CMD ["node", "dist/index.js"]
