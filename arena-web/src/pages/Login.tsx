/**
 * @Author: Danson zheng
 * @Date: 2026-06-14 23:11
 * @Update: 2026-07-02 — i18n 双语支持
 * @Description: 登录注册页面：支持登录/注册切换、表单校验、JWT Token存储
 */

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { auth } from "../lib/api";
import { Swords } from "lucide-react";

export default function Login({ onLogin }: { onLogin: (token: string, user: any) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [isRegister, setIsRegister] = useState(false);
  const [form, setForm] = useState({ username: "", email: "", password: "" });
  const [error, setError] = useState("");

  const submit = async () => {
    try {
      setError("");
      const res = isRegister ? await auth.register(form) : await auth.login(form);
      onLogin(res.token, res.user);
      navigate("/");
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="glass-card p-8 w-full max-w-md">
        <div className="flex items-center gap-3 mb-8 justify-center">
          <Swords className="w-10 h-10 text-arena-gold" />
          <h1 className="text-2xl font-bold">AgentPK</h1>
        </div>
        <h2 className="text-lg text-center text-gray-400 mb-6">
          {t("app.subtitle")}
        </h2>

        {error && <div className="bg-red-900/30 border border-red-700 text-red-300 px-4 py-2 rounded-lg mb-4 text-sm">{error}</div>}

        <div className="space-y-4">
          {isRegister && (
            <input
              className="w-full bg-arena-bg border border-arena-border rounded-lg px-4 py-3 text-white placeholder-gray-500"
              placeholder={t("auth.username")}
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
            />
          )}
          <input
            className="w-full bg-arena-bg border border-arena-border rounded-lg px-4 py-3 text-white placeholder-gray-500"
            placeholder={t("auth.email")}
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <input
            className="w-full bg-arena-bg border border-arena-border rounded-lg px-4 py-3 text-white placeholder-gray-500"
            placeholder={t("auth.password")}
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
          <button className="btn-primary w-full py-3" onClick={submit}>
            {isRegister ? t("auth.register") : t("auth.login")}
          </button>
        </div>
        <p className="text-center text-sm text-gray-500 mt-4">
          {isRegister ? t("auth.hasAccount") : t("auth.noAccount")}
          <button className="text-indigo-400 ml-1" onClick={() => setIsRegister(!isRegister)}>
            {isRegister ? t("auth.goLogin") : t("auth.goRegister")}
          </button>
        </p>
      </div>
    </div>
  );
}
