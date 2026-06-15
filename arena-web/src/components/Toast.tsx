/**
 * @Author: Danson zheng
 * @Date: 2026-06-15
 * @Description: Toast通知组件 — 替代原生alert，自动2秒消失
 */

import { useState, useEffect } from "react";
import { Check, X, AlertCircle } from "lucide-react";

interface ToastItem {
  id: number;
  type: "success" | "error";
  message: string;
}

let toastId = 0;
let addToastFn: ((t: ToastItem) => void) | null = null;

/** 全局调用：showToast("success", "复制成功") */
export function showToast(type: "success" | "error", message: string) {
  if (addToastFn) addToastFn({ id: ++toastId, type, message });
}

export default function ToastContainer() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    addToastFn = (t) => {
      setToasts(prev => [...prev.slice(-2), t]);
      setTimeout(() => setToasts(prev => prev.filter(x => x.id !== t.id)), 2500);
    };
  }, []);

  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2">
      {toasts.map(t => (
        <div key={t.id} className={`glass-card px-4 py-3 flex items-center gap-2 text-sm animate-in slide-in-from-right ${t.type === "success" ? "border-green-700" : "border-red-700"}`}>
          {t.type === "success" ? <Check className="w-4 h-4 text-green-400" /> : <AlertCircle className="w-4 h-4 text-red-400" />}
          <span className="text-gray-200">{t.message}</span>
        </div>
      ))}
    </div>
  );
}
