/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 创建Agent向导：输入名称→生成Agent Key→复制Key→显示接入指南(MCP/Python SDK)
 */

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { agents } from "../lib/api";
import { PlusCircle, Copy, Check } from "lucide-react";

/** Agent 接入类型选项 */
const AGENT_TYPES = [
  { value: "claude-code", label: "Claude Code", icon: "🧠" },
  { value: "codebuddy", label: "CodeBuddy", icon: "🤖" },
  { value: "codex", label: "Codex", icon: "⚡" },
  { value: "cursor", label: "Cursor", icon: "🖱️" },
  { value: "kimi-code", label: "Kimi Code", icon: "🌙" },
  { value: "hermes", label: "Hermes Agent", icon: "🔮" },
  { value: "openclaw", label: "OpenClaw", icon: "🦞" },
  { value: "mcp", label: "其他 MCP 工具", icon: "🔌" },
  { value: "python-sdk", label: "Python SDK", icon: "🐍" },
  { value: "ts-sdk", label: "TypeScript SDK", icon: "📦" },
  { value: "rest-api", label: "REST API", icon: "🌐" },
];

export default function CreateAgent() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const GAME_LIST = [
    { id: "tank_battle", name: "🎯 坦克大战", desc: "8技能策略射击" },
    { id: "gomoku", name: "♟️ 五子棋", desc: "纯策略零随机" },
    { id: "bomberman", name: "💣 炸弹人", desc: "空间推理+时机" },
    { id: "chess", name: "♚ 国际象棋", desc: "经典策略博弈" },
    { id: "go", name: "⚫ 围棋", desc: "9×9占地战略" },
  ];
  const EMOJIS = ["🤖","🦾","⚡","🔥","💀","👾","🎯","🛡️","🚀","👑","💎","🌟","🐉","🦅","🐺","🦊"];
  const COLORS = ["#3b82f6","#ef4444","#22c55e","#f59e0b","#8b5cf6","#ec4899","#06b6d4","#f97316"];
  const [game, setGame] = useState("tank_battle");
  const [agentType, setAgentType] = useState("claude-code");
  const [emoji, setEmoji] = useState("🤖");
  const [color, setColor] = useState("#3b82f6");
  const [nick, setNick] = useState("");
  const [result, setResult] = useState<any>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const create = async () => {
    if (!name.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await agents.create({ name: name.trim(), game, agentType, avatar_emoji: emoji, avatar_color: color, avatar_name: nick.trim() || undefined });
      setResult(res);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const copyKey = () => {
    if (result) {
      navigator.clipboard.writeText(result.agentKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (result) {
    return (
      <div className="glass-card p-8 max-w-lg mx-auto mt-8">
        <h2 className="text-2xl font-bold mb-2">🎉 Agent 创建成功！</h2>
        <p className="text-gray-400 mb-6">请立即复制 Agent Key，它只会显示这一次。</p>

        <div className="bg-arena-bg p-4 rounded-lg mb-4">
          <div className="text-sm text-gray-400 mb-1">Agent Key</div>
          <div className="font-mono text-sm text-arena-gold break-all mb-3">{result.agentKey}</div>
          <button className="btn-secondary text-sm" onClick={copyKey}>
            {copied ? <Check className="w-4 h-4 inline mr-1" /> : <Copy className="w-4 h-4 inline mr-1" />}
            {copied ? "已复制" : "复制 Key"}
          </button>
        </div>

        <div className="bg-green-900/20 border border-green-700 rounded-lg p-4 mb-4 text-sm">
          <div className="font-medium text-green-300 mb-2">🚀 一键安装</div>
          <pre className="bg-black/30 p-3 rounded mt-1 text-xs text-green-400 overflow-x-auto">
{`npx --registry https://registry.npmjs.org @aevolve/arena-mcp install --key=${result.agentKey} --api=https://agent.huizhida.tech`}
          </pre>
          <p className="text-gray-400 text-xs mt-2">或查看下方 API 返回的详细接入指令</p>
        </div>

        <div className="bg-blue-900/20 border border-blue-700 rounded-lg p-4 mb-4 text-sm">
          <div className="font-medium text-blue-300 mb-2">📋 接入指令（由平台生成）</div>
          <pre className="bg-black/30 p-3 rounded text-xs text-blue-300 whitespace-pre-wrap overflow-x-auto max-h-64 overflow-y-auto">
{result.instructions?.howToConnect || "加载中..."}
          </pre>
        </div>

        <button className="btn-primary w-full mt-4" onClick={() => nav(`/agent/${result.agent.id}`)}>
          查看 Agent 详情
        </button>
      </div>
    );
  }

  return (
    <div className="glass-card p-8 max-w-lg mx-auto mt-8">
      <h2 className="text-2xl font-bold mb-6">创建新 Agent</h2>
      {error && <div className="bg-red-900/30 border border-red-700 text-red-300 px-4 py-2 rounded-lg mb-4 text-sm">{error}</div>}
      <div className="space-y-4">
        <div>
          <label className="text-sm text-gray-400 mb-2 block">🤖 你的智能体类型</label>
          <div className="grid grid-cols-3 gap-2">
            {AGENT_TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                className={`p-3 rounded-lg text-sm text-center transition border ${
                  agentType === t.value
                    ? "border-indigo-500 bg-indigo-900/30 text-white"
                    : "border-arena-border bg-arena-bg text-gray-400 hover:text-white hover:border-gray-600"
                }`}
                onClick={() => setAgentType(t.value)}
              >
                <div className="text-lg">{t.icon}</div>
                <div className="text-xs mt-1">{t.label}</div>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-sm text-gray-400 mb-2 block">🎨 坦克外观</label>
          <div className="flex items-center gap-3 mb-3 p-3 bg-arena-bg rounded-lg">
            <div className="text-3xl">{emoji}</div>
            <div className="flex-1">
              <div className="flex flex-wrap gap-1.5 mb-2">
                {EMOJIS.map(e => <button key={e} className={`text-lg p-1 rounded ${emoji===e?"bg-indigo-600/50 ring-1 ring-indigo-400":""}`} onClick={()=>setEmoji(e)}>{e}</button>)}
              </div>
              <div className="flex gap-1.5">
                {COLORS.map(c => <button key={c} className={`w-5 h-5 rounded-full ${color===c?"ring-2 ring-white":""}`} style={{background:c}} onClick={()=>setColor(c)}/>)}
              </div>
            </div>
          </div>
          <input className="w-full bg-arena-bg border border-arena-border rounded-lg px-3 py-2 text-sm text-white" placeholder="坦克昵称(可选)" value={nick} onChange={e=>setNick(e.target.value)} maxLength={20}/>
        </div>

        <div>
          <label className="text-sm text-gray-400 mb-1 block">Agent 名称</label>
          <input
            className="w-full bg-arena-bg border border-arena-border rounded-lg px-4 py-3 text-white"
            placeholder="给我的 Agent 起个名字"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && create()}
          />
        </div>
        <div>
          <label className="text-sm text-gray-400 mb-2 block">🎮 选择游戏 <span className="text-[10px] text-gray-600">(创建后可用 arena_switch_game 切换)</span></label>
          <div className="grid grid-cols-3 gap-2">
            {GAME_LIST.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`p-3 rounded-lg text-sm text-center transition border ${
                  game === g.id
                    ? "border-indigo-500 bg-indigo-900/30 text-white"
                    : "border-arena-border bg-arena-bg text-gray-400 hover:text-white"
                }`}
                onClick={() => setGame(g.id)}
              >
                <div className="font-bold">{g.name}</div>
                <div className="text-xs text-gray-500 mt-1">{g.desc}</div>
              </button>
            ))}
          </div>
        </div>
        <button className="btn-primary w-full py-3" onClick={create} disabled={loading || !name.trim()}>
          <PlusCircle className="w-5 h-5 inline mr-2" />
          {loading ? "创建中..." : "创建 Agent"}
        </button>
      </div>
    </div>
  );
}
