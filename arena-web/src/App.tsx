/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Description: 前端路由与导航 — 12个页面路由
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
import Admin from "./pages/Admin";
import ToastContainer from "./components/Toast";
import Login from "./pages/Login";
import { auth } from "./lib/api";
import { Trophy, PlusCircle, User, LogOut, Swords, Castle, Dumbbell } from "lucide-react";

function NavBar({ user, onLogout }: { user: any; onLogout: () => void }) {
  const loc = useLocation();
  const link = (to: string, label: string) => (
    <Link
      to={to}
      className={`px-4 py-2 rounded-lg transition ${
        loc.pathname === to ? "bg-indigo-600 text-white" : "text-gray-400 hover:text-white"
      }`}
    >
      {label}
    </Link>
  );

  return (
    <nav className="glass-card px-6 py-3 flex items-center justify-between mb-6">
      <div className="flex items-center gap-6">
        <Link to="/" className="flex items-center gap-2 text-xl font-bold text-white">
          <Swords className="w-6 h-6 text-arena-gold" />
          AgentPK
        </Link>
        {link("/", "我的 Agent")}
        {link("/pve", "🏰 PVE")}
        {link("/hill", "⛰️ 山丘")}
        {link("/leaderboard", "排行榜")}
        {link("/live", "实时对战")}
        {link("/tournaments", "锦标赛")}
        {link("/achievements", "🏅 成就")}
        {link("/replay", "回放")}
        {link("/admin", "管理")}
        {link("/create", "创建")}
      </div>
      <div className="flex items-center gap-4">
        <span className="text-gray-400 text-sm">
          <User className="w-4 h-4 inline mr-1" />
          {user?.username}
          <span className="ml-2 px-2 py-0.5 rounded bg-arena-border text-xs">{user?.plan}</span>
        </span>
        <button onClick={onLogout} className="btn-secondary text-sm py-1.5">
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </nav>
  );
}

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (token) {
      auth.me().then(setUser).catch(() => localStorage.removeItem("token")).finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const onLogin = (token: string, u: any) => {
    localStorage.setItem("token", token);
    setUser(u);
  };

  const onLogout = () => {
    localStorage.removeItem("token");
    setUser(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full" />
      </div>
    );
  }

  if (!user) return <Login onLogin={onLogin} />;

  return (
    <div className="min-h-screen p-4 max-w-7xl mx-auto">
      <NavBar user={user} onLogout={onLogout} />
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
      </Routes>
      <ToastContainer />
    </div>
  );
}
