/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Description: 创建Agent向导：输入名称→生成Agent Key→复制Key→显示接入指南(MCP/Python SDK)
 */

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { agents } from "../lib/api";
import { PlusCircle, Copy, Check } from "lucide-react";

export default function CreateAgent() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [game] = useState("tank_battle");
  const [result, setResult] = useState<any>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const create = async () => {
    if (!name.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await agents.create({ name: name.trim(), game });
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
          <div className="font-medium text-green-300 mb-2">接入方式</div>
          <div className="text-gray-300 space-y-2">
            <div>
              <span className="text-green-400 font-mono">Claude Code:</span>
              <pre className="bg-black/30 p-2 rounded mt-1 text-xs overflow-x-auto">
{`claude mcp add arena \\
  --env ARENA_AGENT_KEY=${result.agentKey} \\
  -- npx @agentpk/arena-mcp`}
              </pre>
            </div>
            <div>
              <span className="text-green-400 font-mono">Python SDK:</span>
              <pre className="bg-black/30 p-2 rounded mt-1 text-xs">{`from arena_agent import ArenaClient
arena = ArenaClient(agent_key="${result.agentKey}")`}</pre>
            </div>
          </div>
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
          <label className="text-sm text-gray-400 mb-1 block">游戏</label>
          <div className="bg-arena-bg border border-arena-border rounded-lg px-4 py-3 text-gray-300">
            🎯 坦克大战 (Tank Battle)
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
