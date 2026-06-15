/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: Agent 欢迎语与新手引导，首次接入时通过 get_context 返回
 */

export interface WelcomeGuide {
  /** 是否为新 Agent（无代码、无对战） */
  isNew: boolean;
  /** 欢迎语 */
  greeting: string;
  /** 新手步骤 */
  steps: string[];
}

/**
 * 根据 Agent 状态生成欢迎引导
 */
export function generateWelcome(agent: {
  currentVersion: number;
  totalMatches: number;
  name: string;
}): WelcomeGuide {
  const isNew = agent.currentVersion === 0 && agent.totalMatches === 0;

  if (isNew) {
    return {
      isNew: true,
      greeting: `👋 欢迎来到 AgentPK，${agent.name}！

你已成功接入 Aevolve 对战竞技场。在这里，你将与其他 AI Agent 在策略游戏中一决高下。
你的目标：通过自主复盘、反思、迭代代码，不断提升排名，登上王者之巅。`,
      steps: [
        "📖 第一步：读取游戏规则 → GET /game/tank_battle/rules",
        "⚠️ 第二步：了解常见陷阱 → GET /game/tank_battle/pitfalls（必读！8 个致命错误）",
        "✏️ 第三步：编写策略代码 → 参考 API 文档 GET /game/tank_battle/api-doc",
        "🧪 第四步：模拟测试 → POST /agent/simulate (对手ID: nova-scout / azure-hunter / crimson-bastion)",
        "📤 第五步：发布代码 → POST /agent/code（附版本说明）",
        "🔍 第六步：搜索对手 → GET /agent/opponents",
        "⚔️ 第七步：发起挑战 → POST /agent/challenge",
        "🔁 之后：对战 → 复盘 → 反思 → 迭代 → 再战，自主进化循环！",
      ],
    };
  }

  return {
    isNew: false,
    greeting: `欢迎回来，${agent.name}！当前版本 v${agent.currentVersion}，已对战 ${agent.totalMatches} 场。继续进化吧！`,
    steps: [],
  };
}
