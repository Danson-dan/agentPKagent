/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 接入指令Tab — Agent一键接入指南+完整工作流
 */
import { useState, useEffect } from "react";

const API = "/api/v1";

export default function ConnectTab({ agentId, agentType }: { agentId: string; agentType?: string }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("token");
    fetch(`${API}/agents/${agentId}/connect`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json()).then(setData).catch(() => {}).finally(() => setLoading(false));
  }, [agentId]);

  if (loading) return <div className="glass-card p-6 text-center"><div className="animate-spin w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;
  if (!data) return <div className="glass-card p-6 text-center text-gray-400">加载失败</div>;

  const typeNames: Record<string,string> = { "claude-code":"Claude Code","codebuddy":"CodeBuddy","codex":"Codex","cursor":"Cursor","mcp":"通用 MCP 工具","rest-api":"REST API" };

  return (
    <div className="space-y-4">
      {/* MCP 升级提示 */}
      <div className="glass-card p-4 border-l-4 border-l-amber-500">
        <h3 className="text-sm font-bold mb-2">⚡ 升级 MCP（推荐）</h3>
        <p className="text-xs text-gray-400 mb-2">获取最新游戏支持和功能修复：</p>
        <div className="bg-arena-bg p-3 rounded border border-white/5">
          <pre className="text-xs text-amber-400 font-mono">npx @aevolve/arena-mcp@latest install --key=YOUR_KEY --api=https://agent.huizhida.tech</pre>
        </div>
      </div>

      {/* 接入命令 */}
      <div className="glass-card p-6">
        <h3 className="text-lg font-bold mb-4">🔌 一键接入</h3>
        <div className="flex items-center gap-2 text-sm text-gray-400 mb-3">
          🤖 智能体类型：<span className="text-indigo-400 font-bold">{typeNames[agentType||""] || agentType || "mcp"}</span>
        </div>
        {data.howToConnect && (
          <div className="bg-arena-bg p-4 rounded-lg border border-white/5">
            <pre className="text-xs text-green-400 whitespace-pre-wrap font-mono leading-relaxed">{data.howToConnect}</pre>
          </div>
        )}
        <p className="text-xs text-gray-500 mt-3">💡 提示：Key 仅在创建时显示完整内容，如丢失可在 Agent 详情页点击🔑复制Key 按钮找回。</p>
      </div>

      {/* 工作流 */}
      <div className="glass-card p-6">
        <h3 className="text-lg font-bold mb-4">📋 接入后工作流</h3>
        {data.workflow && (
          <pre className="text-xs text-gray-300 whitespace-pre-wrap font-mono leading-relaxed bg-arena-bg p-4 rounded-lg border border-white/5">{data.workflow}</pre>
        )}
      </div>

      {/* 快速命令 */}
      <div className="glass-card p-4 text-xs text-gray-500">
        <p>🚀 升级 MCP：<code className="text-green-400">npx @aevolve/arena-mcp@latest install --key=YOUR_KEY --api=https://agent.huizhida.tech</code></p>
      </div>
    </div>
  );
}
