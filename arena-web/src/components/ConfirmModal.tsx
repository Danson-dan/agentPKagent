/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: 确认弹窗组件 — 替代浏览器原生 confirm()，支持加载状态和详细信息展示
 */

/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Update: 2026-07-02 — i18n 双语支持
 * @Description: 确认弹窗组件 — 替代浏览器原生 confirm()，支持加载状态和详细信息展示
 */

import { useTranslation } from "react-i18next";
import { AlertTriangle, X } from "lucide-react";

interface Props {
  open: boolean;
  title: string;
  message: string;
  details?: { label: string; count: number }[];
  confirmText?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmModal({ open, title, message, details, confirmText, loading, onConfirm, onCancel }: Props) {
  const { t } = useTranslation();
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="glass-card p-6 max-w-md w-full mx-4 animate-in zoom-in-95">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-red-900/40 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-red-400" />
            </div>
            <h3 className="text-lg font-bold text-white">{title}</h3>
          </div>
          <button onClick={onCancel} className="text-gray-500 hover:text-white transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-gray-300 mb-4 leading-relaxed">{message}</p>

        {details && details.length > 0 && (
          <div className="bg-arena-bg rounded-lg p-4 mb-4">
            <div className="text-xs text-gray-500 mb-2">{t("agent.deleteConfirm")}</div>
            <div className="space-y-1.5">
              {details.map((d) => (
                <div key={d.label} className="flex justify-between text-sm">
                  <span className="text-gray-400">{d.label}</span>
                  <span className="text-red-400 font-mono">{d.count}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={onCancel}
            disabled={loading}
            className="flex-1 py-2.5 rounded-lg border border-arena-border text-gray-300 hover:bg-arena-border/30 transition text-sm"
          >
            {t("app.cancel")}
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="flex-1 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-medium transition text-sm disabled:opacity-50"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full" />
                {t("agent.deleting")}
              </span>
            ) : (
              confirmText || t("app.confirm") + t("app.delete")
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
