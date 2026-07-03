/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: Agent 创建向导 — 4步流程：选游戏→选流派→AI生成代码→预览部署
 */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { agents } from "../lib/api";
import { showToast } from "../components/Toast";
import { TankAvatar, getTankPresets, getDefaultTank, type TankAppearance } from "../components/TankAvatar";
import { ChevronLeft, ChevronRight, Swords, Zap, Code, Rocket } from "lucide-react";

const GAMES = [
  { id: "tank_battle", icon: "🎯", desc: "8技能 · 双重胜利 · 流派克制" },
  { id: "gomoku", icon: "♟️", desc: "15×15 · 纯策略 · 零随机" },
  { id: "bomberman", icon: "💣", desc: "9×9 · 空间推理 · 时机" },
  { id: "chess", icon: "♚", desc: "8×8 · UCI走法 · 搜索深度" },
  { id: "go", icon: "⚫", desc: "9×9 · 气/劫 · 领地判断" },
];

const STYLES = [
  { id: "starRush", icon: "⭐", descKey: "starRushDesc" },
  { id: "aggro", icon: "⚔️", descKey: "aggroDesc" },
  { id: "camper", icon: "🪤", descKey: "camperDesc" },
  { id: "kiter", icon: "🎯", descKey: "kiterDesc" },
];

// 预置策略代码模板
const CODE_TEMPLATES: Record<string, Record<string, string>> = {
  tank_battle: {
    starRush: `// 吃星流策略 — 优先收集星星
function onTurn(state: TankState, api: TankApi): TankAction {
  // 如果有星星，优先去吃
  if (state.stars.length > 0) {
    const nearest = state.stars.reduce((a, b) =>
      api.distance(state.position, a) < api.distance(state.position, b) ? a : b
    );
    return api.moveToward(nearest);
  }
  // 否则保持距离，寻找机会
  return api.patrol();
}`,
    aggro: `// 击杀流策略 — 主动追击对手
function onTurn(state: TankState, api: TankApi): TankAction {
  const enemy = state.enemy;
  if (enemy && api.distance(state.position, enemy.position) < 5) {
    return api.fire(enemy.position);
  }
  if (enemy) {
    return api.moveToward(enemy.position);
  }
  return api.patrol();
}`,
    camper: `// 蹲星流策略 — 在星点附近埋伏
function onTurn(state: TankState, api: TankApi): TankAction {
  // 守在最近的星星旁边
  if (state.stars.length > 0) {
    const target = state.stars[0];
    if (api.distance(state.position, target) < 2) {
      return api.hold(); // 等待敌人接近
    }
    return api.moveToward(target);
  }
  return api.patrol();
}`,
    kiter: `// 拉扯流策略 — 控制距离消耗对手
function onTurn(state: TankState, api: TankApi): TankAction {
  const enemy = state.enemy;
  if (!enemy) return api.patrol();
  const d = api.distance(state.position, enemy.position);
  if (d > 4) {
    return api.moveToward(enemy.position); // 拉近距离
  } else if (d < 2) {
    return api.moveAway(enemy.position); // 拉开距离
  }
  return api.fire(enemy.position); // 最佳距离开火
}`,
  },
  gomoku: {
    default: `// 五子棋策略
function onTurn(board: number[][], color: number, oppColor: number, turn: number): [number, number] {
  // 简单策略：找第一个空格落子
  for (let r = 0; r < 15; r++) {
    for (let c = 0; c < 15; c++) {
      if (board[r][c] === 0) return [r, c];
    }
  }
  return [7, 7];
}`,
  },
  bomberman: {
    default: `// 炸弹人策略
function onTurn(grid: number[][], pos: [number, number], enemies: [number, number][]): BomberAction {
  // 简单策略：随机移动
  const dirs = ["up", "down", "left", "right"];
  return { move: dirs[Math.floor(Math.random() * 4)] };
}`,
  },
  chess: {
    default: `// 国际象棋策略
function onTurn(board: string, color: string, history: string[]): string {
  // 简单策略：返回第一个合法走法
  return "e2e4";
}`,
  },
  go: {
    default: `// 围棋策略
function onTurn(board: number[][], color: number, history: string[]): [number, number] {
  // 简单策略：在中心附近落子
  for (let r = 3; r < 7; r++) {
    for (let c = 3; c < 7; c++) {
      if (board[r][c] === 0) return [r, c];
    }
  }
  return [4, 4];
}`,
  },
};

export default function CreateAgentWizard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [game, setGame] = useState("tank_battle");
  const [style, setStyle] = useState("starRush");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [tankPreset, setTankPreset] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [generated, setGenerated] = useState(false);
  const [agentType, setAgentType] = useState("claude-code");
  const [codeEdited, setCodeEdited] = useState(false);

  // 步骤控制
  const nextStep = () => {
    if (step === 1) {
      // 非坦克大战游戏跳到步骤3
      const templ = CODE_TEMPLATES[game];
      if (templ) {
        const key = game === "tank_battle" ? style : "default";
        setCode((templ as any)[key] || templ.default || "// Write your strategy here");
      }
      if (game !== "tank_battle") setStep(3);
      else setStep(2);
    } else if (step === 2) {
      if (!codeEdited) {
        setCode(CODE_TEMPLATES.tank_battle[style] || CODE_TEMPLATES.tank_battle.starRush);
      }
      setStep(3);
    } else if (step === 3) {
      setStep(4);
    }
  };

  const prevStep = () => {
    if (step === 2) setStep(1);
    else if (step === 3) setStep(game === "tank_battle" ? 2 : 1);
    else if (step === 4) setStep(3);
  };

  // 尝试 AI 生成代码
  const tryGenerate = async () => {
    try {
      const token = localStorage.getItem("token");
      const res = await fetch("/api/v1/agents/generate-strategy", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ game, style: game === "tank_battle" ? style : undefined }),
      });
      const data = await res.json();
      if (data.code) {
        setCode(data.code);
        setGenerated(true);
        showToast("success", "AI strategy generated!");
      }
    } catch {
      showToast("error", t("wizard.generateFailed") || "AI generation failed, using template instead");
    }
  };

  // 部署
  const handleDeploy = async () => {
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const tank = getTankPresets()[tankPreset];
      const res = await agents.create({
        name: name.trim(),
        game,
        agentType: agentType,
        avatar_emoji: tank.hasShield ? "🛡️🚜" : "🚜",
        avatar_color: tank.bodyColor,
        avatar_name: name.trim(),
        initial_code: code,
      });
      if (res.agentKey) {
        showToast("success", t("wizard.deploySuccess"));
        navigate(`/agent/${res.agent?.id}`);
      }
    } catch (e: any) {
      showToast("error", e.message || "Deploy failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      {/* 步骤指示器 */}
      <div className="flex items-center justify-center gap-2 mb-8">
        {[1, 2, 3, 4].map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition ${step >= s ? "bg-indigo-600 text-white" : "bg-white/5 text-gray-600"}`}>
              {step > s ? "✓" : s}
            </div>
            {i < 3 && <div className={`w-8 h-0.5 ${step > s ? "bg-indigo-600" : "bg-white/10"}`} />}
          </div>
        ))}
      </div>

      {/* Step 1: 选择游戏 */}
      {step === 1 && (
        <div>
          <h2 className="text-xl font-bold mb-2">{t("wizard.chooseGame")}</h2>
          <p className="text-gray-500 text-sm mb-6">{t("wizard.chooseGame")}</p>
          <div className="grid grid-cols-5 gap-3 mb-6">
            {GAMES.map(g => (
              <button
                key={g.id}
                onClick={() => setGame(g.id)}
                className={`glass-card p-4 text-center transition cursor-pointer hover:border-indigo-500/50 ${game === g.id ? "border-2 border-indigo-500 bg-indigo-500/10" : "border border-white/10"}`}
              >
                <div className="text-3xl mb-2">{g.icon}</div>
                <div className="text-sm font-bold mb-1">{t(`game.${g.id}`)}</div>
                <div className="text-[10px] text-gray-500">{g.desc}</div>
              </button>
            ))}
          </div>
          <div className="flex justify-end">
            <button onClick={nextStep} className="btn-primary px-6 py-2.5 flex items-center gap-2">
              {t("app.next")} <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: 选择流派（仅坦克大战） */}
      {step === 2 && (
        <div>
          <h2 className="text-xl font-bold mb-2">{t("wizard.chooseStyle")}</h2>
          <p className="text-gray-500 text-sm mb-6">{t("wizard.chooseStyle")}</p>
          <div className="grid grid-cols-2 gap-4 mb-6">
            {STYLES.map(s => (
              <button
                key={s.id}
                onClick={() => setStyle(s.id)}
                className={`glass-card p-5 text-left transition cursor-pointer hover:border-indigo-500/50 ${style === s.id ? "border-2 border-indigo-500 bg-indigo-500/10" : "border border-white/10"}`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{s.icon}</span>
                  <div>
                    <div className="text-base font-bold">{t(`style.${s.id}`)}</div>
                    <div className="text-xs text-gray-500">{t(`style.${s.descKey}`)}</div>
                  </div>
                </div>
              </button>
            ))}
          </div>
          <div className="flex justify-between">
            <button onClick={prevStep} className="px-4 py-2.5 rounded-lg border border-white/20 text-gray-300 hover:bg-white/5 flex items-center gap-2">
              <ChevronLeft className="w-4 h-4" /> {t("app.prev")}
            </button>
            <button onClick={nextStep} className="btn-primary px-6 py-2.5 flex items-center gap-2">
              {t("app.next")} <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 3: 代码编辑器 */}
      {step === 3 && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold">{t("wizard.step3")}</h2>
            <button
              onClick={tryGenerate}
              className="px-3 py-1.5 rounded-lg text-xs border border-purple-700 text-purple-400 hover:bg-purple-900/30 flex items-center gap-1.5"
            >
              <Zap className="w-3.5 h-3.5" /> AI Generate
            </button>
          </div>
          {generated && <div className="text-xs text-green-400 mb-2">✨ AI strategy generated! You can edit it below.</div>}
          <textarea
            value={code}
            onChange={e => { setCode(e.target.value); setCodeEdited(true); }}
            className="w-full h-72 bg-arena-bg border border-white/10 rounded-lg p-4 text-sm font-mono text-green-400 focus:outline-none focus:border-indigo-500 resize-y"
            placeholder="Write your strategy code here..."
            spellCheck={false}
          />
          <div className="flex justify-between mt-4">
            <button onClick={prevStep} className="px-4 py-2.5 rounded-lg border border-white/20 text-gray-300 hover:bg-white/5 flex items-center gap-2">
              <ChevronLeft className="w-4 h-4" /> {t("app.prev")}
            </button>
            <button onClick={nextStep} className="btn-primary px-6 py-2.5 flex items-center gap-2">
              {t("app.next")} <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Step 4: 预览 + 部署 */}
      {step === 4 && (
        <div>
          <h2 className="text-xl font-bold mb-2">{t("wizard.step4")}</h2>
          <p className="text-gray-500 text-sm mb-6">{t("wizard.deploy")}</p>

          {/* 坦克外观选择 */}
          <div className="glass-card p-4 mb-4">
            <h3 className="text-sm font-bold text-gray-400 mb-3">🎨 选择坦克外观</h3>
            <div className="grid grid-cols-6 gap-3 mb-4">
              {getTankPresets().map((tank, i) => (
                <button
                  key={i}
                  onClick={() => setTankPreset(i)}
                  className={`p-2 rounded-lg transition cursor-pointer flex flex-col items-center gap-1 ${tankPreset === i ? "bg-indigo-500/20 border-2 border-indigo-500" : "border border-white/10 hover:border-white/30"}`}
                >
                  <TankAvatar appearance={tank} size={40} />
                  <span className="text-[9px] text-gray-500">{tank.hasShield ? "🛡️ 护盾" : `#${i + 1}`}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <TankAvatar appearance={getTankPresets()[tankPreset]} size={32} />
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                className="flex-1 bg-arena-bg border border-white/10 rounded-lg px-4 py-2.5 text-white placeholder-gray-500"
                placeholder={t("agent.name")}
              />
            </div>
            <div className="flex gap-4 text-sm text-gray-400 mt-3">
              <span>🎮 {t(`game.${game}`)}</span>
              <span>🤖 {agentType}</span>
              {game === "tank_battle" && <span>{STYLES.find(s => s.id === style)?.icon} {t(`style.${style}`)}</span>}
            </div>
          </div>

          {/* 代码预览 */}
          <div className="glass-card p-4 mb-6">
            <h3 className="text-sm font-bold text-gray-400 mb-2">{t("agent.code")}</h3>
            <pre className="text-xs text-green-400 font-mono bg-arena-bg rounded-lg p-3 max-h-40 overflow-y-auto whitespace-pre-wrap">
              {code}
            </pre>
          </div>

          <div className="flex justify-between">
            <button onClick={prevStep} className="px-4 py-2.5 rounded-lg border border-white/20 text-gray-300 hover:bg-white/5 flex items-center gap-2">
              <ChevronLeft className="w-4 h-4" /> {t("app.prev")}
            </button>
            <button
              onClick={handleDeploy}
              disabled={submitting || !name.trim()}
              className="btn-primary px-8 py-3 flex items-center gap-2 disabled:opacity-50"
            >
              {submitting ? (
                <span className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" />
              ) : (
                <Rocket className="w-5 h-5" />
              )}
              {t("wizard.deploy")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
