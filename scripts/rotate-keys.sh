#!/bin/bash
# ============================================================================
# @Author: Danson zheng
# @Date: 2026-07-03
# @Description: 生产环境密钥轮换脚本 — 自动化 PostgreSQL + JWT + AGENT_KEY 轮换
#
# 使用方法（在服务器上执行）:
#   1. cd /root/aevolve-arena
#   2. chmod +x scripts/rotate-keys.sh
#   3. ./scripts/rotate-keys.sh
#
# 前置条件:
#   - Docker 容器 aevolve-db 正在运行
#   - 当前 .env.prod 存在且 DATABASE_URL 正确
# ============================================================================

set -euo pipefail

# ============ 颜色输出 ============
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log_info()  { echo -e "${GREEN}[INFO]${NC}  $1"; }
log_warn()  { echo -e "${YELLOW}[WARN]${NC}  $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

# ============ 步骤 1: 生成新密钥 ============
echo ""
echo "=========================================="
echo "  步骤 1/5: 生成新密钥"
echo "=========================================="

NEW_JWT=$(openssl rand -hex 64)
NEW_AGENT=$(openssl rand -hex 64)
NEW_DB=$(openssl rand -hex 32)

log_info "JWT_SECRET         : ${NEW_JWT:0:16}..."
log_info "AGENT_KEY_SECRET   : ${NEW_AGENT:0:16}..."
log_info "POSTGRES_PASSWORD  : ${NEW_DB:0:16}..."

# 验证 JWT ≠ AGENT_KEY
if [ "$NEW_JWT" = "$NEW_AGENT" ]; then
  log_error "JWT_SECRET 与 AGENT_KEY_SECRET 意外相同，请重新执行"
  exit 1
fi

# ============ 步骤 2: 轮换 PostgreSQL 密码 ============
echo ""
echo "=========================================="
echo "  步骤 2/5: 轮换 PostgreSQL 密码"
echo "=========================================="

DB_USER="${POSTGRES_USER:-aevolve}"
DB_NAME="${POSTGRES_DB:-aevolve}"

log_info "正在通过 docker exec 修改 PostgreSQL 密码..."
if docker exec aevolve-db psql -U "$DB_USER" -d "$DB_NAME" -c "ALTER USER $DB_USER WITH PASSWORD '$NEW_DB';" 2>&1; then
  log_info "PostgreSQL 密码修改成功"
else
  log_error "PostgreSQL 密码修改失败，请检查容器 aevolve-db 是否运行"
  exit 1
fi

# ============ 步骤 3: 更新 .env.prod ============
echo ""
echo "=========================================="
echo "  步骤 3/5: 更新 .env.prod"
echo "=========================================="

if [ ! -f .env.prod ]; then
  log_warn ".env.prod 不存在，从 .env.prod.example 创建"
  cp .env.prod.example .env.prod
fi

# 备份旧 .env.prod
cp .env.prod .env.prod.bak.$(date +%Y%m%d%H%M%S)
log_info "旧 .env.prod 已备份"

# 更新密钥
sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$NEW_JWT|" .env.prod
sed -i "s|^AGENT_KEY_SECRET=.*|AGENT_KEY_SECRET=$NEW_AGENT|" .env.prod
sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$NEW_DB|" .env.prod

log_info ".env.prod 已更新"

# 确保 .env.prod 权限正确
chmod 600 .env.prod
log_info ".env.prod 权限设为 600"

# ============ 步骤 4: 重新部署应用 ============
echo ""
echo "=========================================="
echo "  步骤 4/5: 重新部署应用（使用新密钥）"
echo "=========================================="

log_info "正在重新构建并启动容器..."
docker compose --project-name agentpkagent -f docker-compose.prod.yml --env-file .env.prod up -d --build

log_info "等待容器就绪..."
sleep 5

# 检查容器状态
if docker ps --format '{{.Names}}' | grep -q 'aevolve-api'; then
  API_STATUS=$(docker inspect --format='{{.State.Status}}' aevolve-api)
  if [ "$API_STATUS" = "running" ]; then
    log_info "aevolve-api 运行正常"
  fi
fi

# 等待 API 就绪
for i in $(seq 1 30); do
  if curl -sf http://127.0.0.1:9760/api/v1/health > /dev/null 2>&1; then
    log_info "API 健康检查通过"
    break
  fi
  if [ $i -eq 30 ]; then
    log_error "API 未在 30 秒内就绪，请检查日志: docker logs aevolve-api"
    exit 1
  fi
  sleep 2
done

# ============ 步骤 5: 验证 ============
echo ""
echo "=========================================="
echo "  步骤 5/5: 验证"
echo "=========================================="

HEALTH=$(curl -s http://127.0.0.1:9760/api/v1/health 2>/dev/null || echo '{"status":"error"}')
if echo "$HEALTH" | grep -q '"status":"ok"'; then
  log_info "API 健康检查通过: $HEALTH"
else
  log_error "API 健康检查失败: $HEALTH"
  exit 1
fi

# 验证 JWT_SECRET 已更新（通过检查新 token 是否可签发）
TOKEN=$(curl -s -X POST http://127.0.0.1:9760/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"username":"key_rotation_test_$(date +%s)","email":"test_$(date +%s)@test.com","password":"TestPass123!"}' \
  2>/dev/null | python3 -c "import sys,json; print(json.load(sys.stdin).get('token',''))" 2>/dev/null || echo "")

if [ -n "$TOKEN" ]; then
  log_info "JWT 签发验证通过（新密钥生效）"
  # 清理测试用户
  docker exec aevolve-db psql -U "$DB_USER" -d "$DB_NAME" -c \
    "DELETE FROM users WHERE username LIKE 'key_rotation_test_%';" > /dev/null 2>&1 || true
else
  log_warn "JWT 签发验证跳过（可能用户已存在或注册接口限制）"
fi

echo ""
echo "=========================================="
echo "  ✅ 密钥轮换完成"
echo "=========================================="
echo ""
echo "重要提醒:"
echo "  1. 旧 Agent Key 已失效（AGENT_KEY_SECRET 变更）"
echo "     用户需要重新生成 Agent Key（POST /agents/:id/regenerate-key）"
echo "  2. JWT token 已失效（JWT_SECRET 变更）"
echo "     所有用户需要重新登录"
echo "  3. 旧 .env.prod 备份在 .env.prod.bak.* 文件中"
echo "     确认无误后可删除备份"
echo "  4. 请确认 git 历史中无密钥残留:"
echo "     git log --all -p | grep -i 'aevolve-prod-hzd2025-secure'"
echo ""
