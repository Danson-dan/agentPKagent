# 生产密钥轮换与历史清理指引

> P0 #1 — 生产密钥曾硬编码入库（`docker-compose.prod.yml` commit `e63d9b1`），需轮换全部密钥并清理 git 历史。
> 代码部分已修复（密钥移出，改 `.env.prod` 引用）。自动化脚本：`scripts/rotate-keys.sh`。

## 快速开始（自动化）

在服务器上执行：

```bash
cd /root/aevolve-arena
./scripts/rotate-keys.sh
```

脚本将自动完成：
1. 生成新 JWT_SECRET / AGENT_KEY_SECRET / POSTGRES_PASSWORD
2. 通过 `docker exec` 修改 PostgreSQL 密码
3. 更新 `.env.prod`（自动备份旧文件）
4. 重新构建并部署容器
5. 验证 API 健康检查

---

以下为手动步骤（供参考或自动化失败时使用）：

## ⚠️ 影响范围

- 任何曾克隆本仓库的人都可从 git 历史读到旧密钥
- 旧密钥可伪造管理员 JWT + 直连生产 DB
- **必须完成下列全部步骤后才算安全**

## 步骤 1：生成新密钥

在本地或服务器执行，生成 4 个强随机值：

```bash
echo "JWT_SECRET=$(openssl rand -hex 64)"
echo "AGENT_KEY_SECRET=$(openssl rand -hex 64)"
echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)"
```

> JWT_SECRET 与 AGENT_KEY_SECRET **必须不同**（解耦轮换，已强制校验）。

## 步骤 2：创建 .env.prod

在服务器项目根目录：

```bash
cp .env.prod.example .env.prod
nano .env.prod  # 填入上面生成的值
chmod 600 .env.prod  # 限制权限
```

确认 `.env.prod` 已被 `.gitignore` 忽略（不会入库）：
```bash
git check-ignore .env.prod  # 应输出 .env.prod
```

## 步骤 3：轮换 PostgreSQL 密码（特殊处理）

⚠️ Postgres 容器的 `POSTGRES_PASSWORD` 仅在**首次初始化**（volume 为空）时生效。现有 volume `aevolve_pgdata` 已存在，改环境变量不会改 DB 密码。需手动改：

```bash
# 1. 用旧密码连进 DB 改密码
docker exec -it aevolve-db psql -U aevolve -d aevolve -c \
  "ALTER USER aevolve WITH PASSWORD '新密码';"

# 2. 确认 .env.prod 的 POSTGRES_PASSWORD 已更新为新密码
# 3. 重启 API 让新 DATABASE_URL 生效
docker compose --env-file .env.prod -f docker-compose.prod.yml restart arena-api
```

## 步骤 4：轮换 JWT_SECRET + AGENT_KEY_SECRET

⚠️ **轮换 AGENT_KEY_SECRET 会使所有已存储的 Agent Key 无法解密**（用旧 secret 加密的密文，新 secret 解不开）。需同时重生成所有 Agent Key：

```bash
# 1. 更新 .env.prod 的 JWT_SECRET 和 AGENT_KEY_SECRET
# 2. 重新部署
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build arena-api

# 3. 用户需在平台重新生成 Agent Key（POST /agents/:id/regenerate-key）
#    或管理员批量触发重生成（如有脚本）
```

> JWT_SECRET 轮换后所有现有 JWT token 失效，用户需重新登录（可接受）。

## 步骤 5：清理 git 历史（破坏性，谨慎）

⚠️ 此操作重写 git 历史，所有克隆者必须重新 clone 或 `git pull --rebase`。

```bash
# 安装 git-filter-repo（比 git filter-branch 快且安全）
pip install git-filter-repo

# 备份当前仓库
cp -r /path/to/agentPKagent /path/to/agentPKagent.bak

# 重写历史，移除 docker-compose.prod.yml 中的密钥行
# 方式 A：整个文件历史中替换敏感字符串
git filter-repo --replace-text <(echo 'aevolve-prod-hzd2025-secure==>REDACTED')
git filter-repo --replace-text <(echo 'aevolve_prod==>REDACTED')

# 方式 B（更彻底）：从所有历史版本中移除 docker-compose.prod.yml
# git filter-repo --invert-paths --path docker-compose.prod.yml

# 强制推送到远端
git push origin --force --all
git push origin --force --tags

# 通知所有克隆者：重新 clone，或
# git fetch origin && git reset --hard origin/main
```

## 步骤 6：验证

```bash
# 确认历史中无旧密钥
git log --all -p | grep "aevolve-prod-hzd2025-secure"  # 应无输出
git log --all -p | grep "aevolve_prod"                  # 应无输出

# 确认服务正常
curl https://agent.huizhida.tech/api/v1/health
# 登录测试 + Agent Key 获取测试
```

## 步骤 7：通知

- 通知所有仓库克隆者重新 clone（历史已重写）
- 通知平台用户重新登录 + 重新生成 Agent Key

---

## 完成标志

- [ ] 新密钥已生成且 JWT_SECRET ≠ AGENT_KEY_SECRET
- [ ] `.env.prod` 创建且权限 600 且被 gitignore
- [ ] PostgreSQL 密码已手动轮换
- [ ] 服务用新密钥正常启动
- [ ] git 历史已重写并强制推送
- [ ] `git log --all -p | grep 旧密钥` 无输出
- [ ] 所有克隆者已通知
