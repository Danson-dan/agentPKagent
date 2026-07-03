/**
 * @Author: Danson zheng
 * @Date: 2026-07-02
 * @Description: 认证上下文 — 管理登录/游客状态，支持免登录浏览
 */
import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { auth } from "../lib/api";

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  plan?: string;
  role?: string;
}

interface AuthContextType {
  user: AuthUser | null;
  isGuest: boolean;
  loading: boolean;
  login: (token: string, userData: AuthUser) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isGuest: true,
  loading: true,
  login: () => {},
  logout: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const token = localStorage.getItem("token");
    if (token) {
      auth.me()
        .then((u) => { if (!cancelled) setUser(u); })
        .catch(() => { if (!cancelled) localStorage.removeItem("token"); })
        .finally(() => { if (!cancelled) setLoading(false); });
    } else {
      setLoading(false);
    }

    // 监听 token 被清除事件（API 401 触发 + 同标签页登出）
    const handleLogout = () => {
      if (!localStorage.getItem("token")) setUser(null);
    };
    window.addEventListener("storage", handleLogout);
    return () => { cancelled = true; window.removeEventListener("storage", handleLogout); };
  }, []);

  const login = useCallback((token: string, userData: AuthUser) => {
    localStorage.setItem("token", token);
    setUser(userData);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, isGuest: !user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
