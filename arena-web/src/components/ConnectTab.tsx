/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 接入指令Tab — 调用API获取最新howToConnect+workflow，不硬编码
 */
import { useState, useEffect } from "react";
import { Zap } from "lucide-react";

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

  return (
    <div className="glass-card p-6">
      <h3 className="text-lg font-bold mb-4">🔌 接入指令</h3>
      <p className="text-sm text-gray-400 mb-2">
        {data.note}
      </p>
      <p className="text-sm text-gray-500 mb-4">
        你的 Agent 类型：<span className="text-indigo-400 font-bold">{agentType || "mcp"}</span>
      </p>

      {/* 接入命令 */}
      {data.howToConnect && (
        <div className="bg-arena-bg p-4 rounded-lg mb-4">
          <pre className="text-xs text-green-400 whitespace-pre-wrap font-mono leading-relaxed">
            {data.howToConnect}
          </pre>
        </div>
      )}

      {/* 工作流指引 */}
      {data.workflow && (
        <div className="p-4 bg-indigo-900/20 border border-indigo-800 rounded-lg text-sm">
          <pre className="text-xs text-gray-300 whitespace-pre-wrap font-mono leading-relaxed">
            {data.workflow}
          </pre>
        </div>
      )}
    </div>
  );
}
