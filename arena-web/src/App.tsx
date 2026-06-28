/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 前端路由+侧边栏导航 — 16页面路由
 */

import { Routes, Route, Link, useLocation } from "react-router-dom";
import { useState, useEffect } from "react";
import Dashboard from "./pages/Dashboard";
import AgentDetail from "./pages/AgentDetail";
import Leaderboard from "./pages/Leaderboard";
import CreateAgent from "./pages/CreateAgent";
import ReplayViewer from "./pages/ReplayViewer";
import LiveBattles from "./pages/LiveBattles";
import Tournaments from "./pages/Tournaments";
import TournamentBracket from "./pages/TournamentBracket";
import PvePage from "./pages/PvePage";
import HillPage from "./pages/HillPage";
import AchievementGallery from "./pages/AchievementGallery";
import CommunityPage from "./pages/CommunityPage";
import Admin from "./pages/Admin";
import Login from "./pages/Login";
import { auth } from "./lib/api";
import { ErrorBoundary } from "./components/ErrorBoundary";
import ToastContainer from "./components/Toast";
import { Home, BarChart3, Activity, Play, Castle, Trophy, Star, PlusCircle, Shield, User, LogOut, Swords, Crown, MessageCircle } from "lucide-react";

function Sidebar({ user, onLogout }: { user: any; onLogout: () => void }) {
  const loc = useLocation();
  const link = (to: string, label: string, icon: any) => (
    <Link to={to} className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition ${loc.pathname === to ? "bg-indigo-600/30 text-white font-bold" : "text-gray-400 hover:text-white hover:bg-white/5"}`}>{icon} {label}</Link>
  );
  return (
    <div className="w-44 shrink-0 glass-card p-2.5 flex flex-col h-[calc(100vh-2rem)]">
      <Link to="/" className="flex items-center gap-2 px-2.5 py-2.5 mb-3 text-base font-bold text-white border-b border-white/10"><Swords className="w-5 h-5 text-amber-400"/>Aevolve</Link>
      <nav className="flex-1 space-y-0.5 overflow-y-auto">
        <div className="text-[10px] uppercase text-gray-600 px-2.5 mb-0.5 mt-1">主菜单</div>
        {link("/", "我的Agent", <Home className="w-3.5 h-3.5"/>)}
        {link("/leaderboard", "排行榜", <BarChart3 className="w-3.5 h-3.5"/>)}
        {link("/live", "实时对战", <Activity className="w-3.5 h-3.5"/>)}
        {link("/replay", "对战回放", <Play className="w-3.5 h-3.5"/>)}
        <div className="text-[10px] uppercase text-gray-600 px-2.5 mb-0.5 mt-3">竞技</div>
        {link("/pve", "PVE地牢", <Castle className="w-3.5 h-3.5"/>)}
        {link("/hill", "山丘之王", <Crown className="w-3.5 h-3.5"/>)}
        {link("/tournaments", "锦标赛", <Trophy className="w-3.5 h-3.5"/>)}
        {link("/achievements", "成就馆", <Star className="w-3.5 h-3.5"/>)}
        {link("/community", "社区广场", <MessageCircle className="w-3.5 h-3.5"/>)}
        <div className="text-[10px] uppercase text-gray-600 px-2.5 mb-0.5 mt-3">管理</div>
        {link("/create", "创建Agent", <PlusCircle className="w-3.5 h-3.5"/>)}
        {user?.role === "admin" && link("/admin", "管理员", <Shield className="w-3.5 h-3.5"/>)}
      </nav>
      <div className="border-t border-white/10 pt-2.5 px-2.5">
        <div className="flex items-center justify-between"><span className="text-sm text-gray-400 flex items-center gap-1"><User className="w-3.5 h-3.5"/>{user?.username}</span><button onClick={onLogout} className="text-gray-500 hover:text-red-400"><LogOut className="w-3 h-3"/></button></div>
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-gray-400 mt-1 inline-block">{user?.plan||"free"}</span>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (token) { auth.me().then(setUser).catch(() => {}).finally(() => setLoading(false)); }
    else { setLoading(false); }

    // 🔥 监听 token 被清除事件（API 401 触发），自动切回登录页
    const handleLogout = () => {
      if (!localStorage.getItem("token")) setUser(null);
    };
    window.addEventListener("storage", handleLogout);
    return () => window.removeEventListener("storage", handleLogout);
  }, []);

  const onLogin = (token: string, userData: any) => { localStorage.setItem("token", token); setUser(userData); };
  const onLogout = () => { localStorage.removeItem("token"); setUser(null); };

  if (loading) return <div className="min-h-screen flex items-center justify-center"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;
  if (!user) return <Login onLogin={onLogin} />;

  return (
    <div className="flex gap-4 p-4 min-h-screen">
      <Sidebar user={user} onLogout={onLogout} />
      <div className="flex-1 overflow-y-auto">
        <ErrorBoundary>
        <Routes>
          <Route path="/" element={<Dashboard user={user} />} />
          <Route path="/agent/:id" element={<AgentDetail />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/create" element={<CreateAgent />} />
          <Route path="/live" element={<LiveBattles />} />
          <Route path="/tournaments" element={<Tournaments />} />
          <Route path="/tournament/:id" element={<TournamentBracket />} />
          <Route path="/pve" element={<PvePage />} />
          <Route path="/hill" element={<HillPage />} />
          <Route path="/achievements" element={<AchievementGallery />} />
          <Route path="/replay" element={<ReplayViewer />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/community" element={<CommunityPage />} />
        </Routes>
        </ErrorBoundary>
      </div>
      <ToastContainer />
    </div>
  );
}
