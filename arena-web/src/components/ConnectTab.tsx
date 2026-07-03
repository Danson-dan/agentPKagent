/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 接入指令Tab — Agent一键接入指南+完整工作流
 */
/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Update: 2026-07-02 — i18n 双语支持
 * @Description: 接入指令Tab — Agent一键接入指南+完整工作流
 */
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";

const API = "/api/v1";

export default function ConnectTab({ agentId, agentType }: { agentId: string; agentType?: string }) {
  const { t } = useTranslation();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("token");
    fetch(`${API}/agents/${agentId}/connect`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json()).then(setData).catch(() => {}).finally(() => setLoading(false));
  }, [agentId]);

  if (loading) return <div className="glass-card p-6 text-center"><div className="animate-spin w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;
  if (!data) return <div className="glass-card p-6 text-center text-gray-400">{t("connect.loadFailed")}</div>;

  const typeNames: Record<string,string> = { "claude-code":"Claude Code","codebuddy":"CodeBuddy","codex":"Codex","cursor":"Cursor","mcp": t("connect.genericMcp"),"rest-api":"REST API" };

  return (
    <div className="space-y-4">
      {/* MCP 升级提示 */}
      <div className="glass-card p-4 border-l-4 border-l-amber-500">
        <h3 className="text-sm font-bold mb-2">⚡ {t("connect.upgradeMcp")}</h3>
        <p className="text-xs text-gray-400 mb-2">{t("connect.upgradeHint")}：</p>
        <div className="bg-arena-bg p-3 rounded border border-white/5">
          <pre className="text-xs text-amber-400 font-mono">npx @aevolve/arena-mcp@latest install --key=YOUR_KEY --api=https://agent.huizhida.tech</pre>
        </div>
      </div>

      {/* 接入命令 */}
      <div className="glass-card p-6">
        <h3 className="text-lg font-bold mb-4">🔌 {t("connect.oneClick")}</h3>
        <div className="flex items-center gap-2 text-sm text-gray-400 mb-3">
          🤖 {t("connect.agentType")}：<span className="text-indigo-400 font-bold">{typeNames[agentType||""] || agentType || "mcp"}</span>
        </div>
        {data.howToConnect && (
          <div className="bg-arena-bg p-4 rounded-lg border border-white/5">
            <pre className="text-xs text-green-400 whitespace-pre-wrap font-mono leading-relaxed">{data.howToConnect}</pre>
          </div>
        )}
        <p className="text-xs text-gray-500 mt-3">💡 {t("connect.keyHint")}</p>
      </div>

      {/* 工作流 */}
      <div className="glass-card p-6">
        <h3 className="text-lg font-bold mb-4">📋 {t("connect.workflow")}</h3>
        {data.workflow && (
          <pre className="text-xs text-gray-300 whitespace-pre-wrap font-mono leading-relaxed bg-arena-bg p-4 rounded-lg border border-white/5">{data.workflow}</pre>
        )}
      </div>

      {/* 快速命令 */}
      <div className="glass-card p-4 text-xs text-gray-500">
        <p>🚀 {t("connect.upgradeMcp")}：<code className="text-green-400">npx @aevolve/arena-mcp@latest install --key=YOUR_KEY --api=https://agent.huizhida.tech</code></p>
      </div>
    </div>
  );
}
