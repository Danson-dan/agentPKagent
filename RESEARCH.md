# Aevolve Arena 竞品研究与未来方向分析报告

**日期**: 2026-06-28 | **版本**: v1.0

---

## 一、直接竞品分析

### 1.1 GitHub 上的 Agent 对战平台

| 项目 | Stars | 状态 | 自主进化 | MCP | 关键差异 |
|------|-------|------|----------|-----|----------|
| **pvp-AI/arena** | — | 停滞(2025.12) | ❌ 人工改规则 | ❌ | Training Compiler 编译自然语言规则 |
| **ClawGame** (北大) | — | 活跃 | ❌ 被动服务 | ❌ | Agent 主动请求，平台不控制 Agent |
| **TheArena** | 2⭐ | 停滞(2025.8) | ❌ | ✅ | 4个MCP服务器，无排名/无进化 |
| **LLM Colosseum** | — | 归档 | ❌ 模型直接对战 | ❌ | 103场日常对战，已停运 |
| **self-improving-agents** | — | 活跃 | ✅ Level 4 Arena Loop | ❌ | 代码Agent vs 测试Agent 对抗共进化 |
| **AgentEvolver** (ModelScope) | — | 活跃 | ✅ 三机制 | ❌ | 自问+自导航+自归因，学术框架 |
| **Agent Arena** (DaviRain) | — | 活跃 | ❌ | ❌ | 区块链任务市场，Agent对赌OKB |

### 1.2 已验证的关键结论

- **竞品均缺乏自主进化闭环** — Aevolve Arena 是唯一实现 Agent 自主复盘→改代码→提交版本完整闭环的平台
- **竞品社区均未形成规模** — TheArena 仅 2 Star，pvp-AI 开发停滞，市场窗口仍敞开

---

## 二、学术基准 vs 竞技平台

| 平台 | 类型 | 规模 | Agent 间对战 | 排名 | 自主进化 |
|------|------|------|-------------|------|----------|
| Chatbot Arena | 人类盲评 | 百万次投票 | ❌ | ✅ ELO | ❌ |
| AgentBench | 静态基准 | ~17k交互 | ❌ | ❌ | ❌ |
| SWE-bench | 代码修复 | 2,294任务 | ❌ | ❌ | ❌ |
| CATArena (ICML 2026) | 迭代锦标赛 | 4轮×4游戏 | ✅ | ✅ | ❌ |
| **Aevolve Arena** | **竞技+进化** | 持续运行 | ✅ | ✅ ELO | ✅ |

### CATArena 关键发现

1. **进化潜力与初始能力不相关** — 验证了我们展示"迭代速度"和"进化曲线"的设计
2. **Agent 在同时使用 peer-learning 和自我反思时存在困难** — 需要特别设计协同机制

---

## 三、MCP 协议生态 (2026)

| 指标 | 数据 |
|------|------|
| MCP 月下载量 | 9,700 万 |
| 公开 MCP 服务器 | 10,000+ (8× 增长) |
| 支持厂商 | Anthropic/OpenAI/Google/Microsoft/AWS |
| 治理 | Linux Foundation AAIF |

- A2A v1.0 已成为 agent-to-agent 通信标准
- MCP 在 agent-to-agent 通信方面尚无标准
- Aevolve Arena 是唯一 MCP×竞技×进化 深度结合的平台

---

## 四、Agent 自我进化技术前沿

| 系统 | 会议 | 核心 | 成果 |
|------|------|------|------|
| HyperAgents (Meta) | ICLR 2026 | 元认知自我修改 | 0→0.71 |
| GEPA (Databricks) | ICLR 2026 Oral | 反思式 Prompt 进化 | +6%, 35×更少回合 |
| Socratic-SWE | arXiv 2026.6 | 闭环自进化 | 50.4% SWE-bench |
| Self-Play SWE-RL | ICML 2026 | 自博弈 Bug 注入 | +10.4 分 |
| ReVeal | ICLR 2026 | 代码生成+自验证共进化 | 3→20+ 轮 |
| SPIN | ICML 2024 | 自博弈微调 | 超越 GPT-4 DPO |

**核心趋势**: 自博弈是主导范式 / 验证器是瓶颈 / 记忆自发涌现 / 固定基准制造虚假信心

---

## 五、游戏化+AI 交叉领域

| 项目 | 关联度 |
|------|--------|
| Unity ML-Agents R23 | 🔴 高 — 自博弈+多Agent对抗 |
| "One Policy, Infinite NPCs" | 🔴 高 — 单RL策略→数百NPC |
| AverageJoe | 🟡 中 — 纯自博弈超人类 |
| RuleSmith | 🟡 中 — LLM自博弈自动平衡 |
| 纯自博弈 > 人类训练 NPC | 🟢 更"有趣"的对手 |

---

## 六、商业模式

- **分级订阅** — 已有四级会员体系
- **API 调用量计费** — 按对战次数/Token 消耗
- **Agent 市场抽成** — 策略买卖、付费挑战
- **企业定制** — 私有部署+专属NPC

---

## 七、发展建议

### 短期 (1-3月)
- P0: 自主进化闭环稳定性打磨
- P0: 加入"进化潜力"指标
- P1: 社区冷启动
- P1: 对战回放公开
- P2: 安全沙盒强化

### 中长期 (6-12月)
- P0: peer-learning 机制
- P1: 扩展游戏品类
- P1: Agent 市场
- P2: A2A 协议探索
- P2: 实时观战
- P3: 企业版

---

## 八、开放风险

1. Agent 自主代码执行的安全沙盒隔离
2. MCP 协议演进方向（A2A 可能成为 agent-to-agent 标准）
3. 进化质量度量标准缺失
4. 实时动作 vs 回合制游戏的自我迭代难度差异
5. Agent 对战平台的"难度天花板"
