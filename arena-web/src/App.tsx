/**
 * @Author: Danson zheng
 * @Date: 2026-06-24
 * @Update: 2026-07-02 — i18n 双语支持 + 语言切换器
 * @Description: 前端路由+侧边栏导航 — 16页面路由
 */

import { Routes, Route, Link, useLocation, useNavigate, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { lazy, Suspense, type ReactNode } from "react";
const Dashboard = lazy(() => import("./pages/Dashboard"));
const AgentDetail = lazy(() => import("./pages/AgentDetail"));
const LandingPage = lazy(() => import("./pages/LandingPage"));
const ChallengePage = lazy(() => import("./pages/ChallengePage"));
const Leaderboard = lazy(() => import("./pages/Leaderboard"));
const CreateAgent = lazy(() => import("./pages/CreateAgent"));
const CreateAgentWizard = lazy(() => import("./pages/CreateAgentWizard"));
const ReplayViewer = lazy(() => import("./pages/ReplayViewer"));
const LiveBattles = lazy(() => import("./pages/LiveBattles"));
const Tournaments = lazy(() => import("./pages/Tournaments"));
const TournamentBracket = lazy(() => import("./pages/TournamentBracket"));
const PvePage = lazy(() => import("./pages/PvePage"));
const HillPage = lazy(() => import("./pages/HillPage"));
const AchievementGallery = lazy(() => import("./pages/AchievementGallery"));
const CommunityPage = lazy(() => import("./pages/CommunityPage"));
const Admin = lazy(() => import("./pages/Admin"));
const Login = lazy(() => import("./pages/Login"));
import LanguageSwitcher from "./components/LanguageSwitcher";
import { useAuth } from "./contexts/AuthContext";
import { ErrorBoundary } from "./components/ErrorBoundary";
import ToastContainer from "./components/Toast";
import { Home, BarChart3, Activity, Play, Castle, Trophy, Star, PlusCircle, Shield, User, LogOut, Swords, Crown, MessageCircle, LogIn } from "lucide-react";

function Sidebar() {
  const { t } = useTranslation();
  const { user, isGuest, logout } = useAuth();
  const loc = useLocation();
  const navigate = useNavigate();
  const link = (to: string, label: string, icon: any) => (
    <Link to={to} className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition ${loc.pathname === to ? "bg-indigo-600/30 text-white font-bold" : "text-gray-400 hover:text-white hover:bg-white/5"}`}>{icon} {label}</Link>
  );
  return (
    <div className="w-44 shrink-0 glass-card p-2.5 flex flex-col h-[calc(100vh-2rem)]">
      <Link to="/" className="flex items-center gap-2 px-2.5 py-2.5 mb-3 text-base font-bold text-white border-b border-white/10"><Swords className="w-5 h-5 text-amber-400"/>Aevolve</Link>
      <nav className="flex-1 space-y-0.5 overflow-y-auto">
        <div className="text-[10px] uppercase text-gray-600 px-2.5 mb-0.5 mt-1">{t("sidebar.dashboard")}</div>
        {isGuest ? (
          link("/login", t("auth.login"), <LogIn className="w-3.5 h-3.5"/>)
        ) : (
          link("/", t("sidebar.agents"), <Home className="w-3.5 h-3.5"/>)
        )}
        {link("/leaderboard", t("sidebar.leaderboard"), <BarChart3 className="w-3.5 h-3.5"/>)}
        {link("/live", t("sidebar.live"), <Activity className="w-3.5 h-3.5"/>)}
        {link("/replay", t("sidebar.replay"), <Play className="w-3.5 h-3.5"/>)}
        <div className="text-[10px] uppercase text-gray-600 px-2.5 mb-0.5 mt-3">{t("sidebar.tournaments")}</div>
        {link("/pve", t("sidebar.pve"), <Castle className="w-3.5 h-3.5"/>)}
        {link("/hill", t("sidebar.hill"), <Crown className="w-3.5 h-3.5"/>)}
        {link("/tournaments", t("sidebar.tournaments"), <Trophy className="w-3.5 h-3.5"/>)}
        {link("/achievements", t("sidebar.achievements"), <Star className="w-3.5 h-3.5"/>)}
        {link("/community", t("sidebar.community"), <MessageCircle className="w-3.5 h-3.5"/>)}
        {!isGuest && (
          <>
            <div className="text-[10px] uppercase text-gray-600 px-2.5 mb-0.5 mt-3">{t("sidebar.admin")}</div>
            {link("/create", t("dashboard.createAgent"), <PlusCircle className="w-3.5 h-3.5"/>)}
            {user?.role === "admin" && link("/admin", t("sidebar.admin"), <Shield className="w-3.5 h-3.5"/>)}
          </>
        )}
      </nav>
      <div className="border-t border-white/10 pt-2.5 px-2.5">
        {isGuest ? (
          <button onClick={() => navigate("/login")} className="w-full text-sm text-indigo-400 hover:text-indigo-300 flex items-center justify-center gap-1 py-1">
            <LogIn className="w-3.5 h-3.5"/>{t("auth.login")} / {t("auth.register")}
          </button>
        ) : (
          <>
            <div className="flex items-center justify-between"><span className="text-sm text-gray-400 flex items-center gap-1"><User className="w-3.5 h-3.5"/>{user?.username}</span><button onClick={logout} className="text-gray-500 hover:text-red-400"><LogOut className="w-3 h-3"/></button></div>
            <div className="flex items-center justify-between mt-1"><span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-gray-400 inline-block">{user?.plan||t("sidebar.free")}</span><LanguageSwitcher /></div>
          </>
        )}
        {isGuest && <div className="mt-1"><LanguageSwitcher /></div>}
      </div>
    </div>
  );
}

/** 每路由错误边界+懒加载fallback：单页崩溃隔离在当前路由，侧边栏与其他路由不受影响 */
function PageBoundary({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<div className="p-10 text-center text-gray-400">加载中...</div>}>
        {children}
      </Suspense>
    </ErrorBoundary>
  );
}

export default function App() {
  const { user, loading, login, logout } = useAuth();

  if (loading) return <div className="min-h-screen flex items-center justify-center"><div className="animate-spin w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full mx-auto"/></div>;

  return (
    <div className="flex gap-4 p-4 min-h-screen">
      <Sidebar />
      <div className="flex-1 overflow-y-auto">
        <Routes>
          <Route path="/" element={<PageBoundary>{user ? <Dashboard user={user} /> : <LandingPage />}</PageBoundary>} />
          <Route path="/login" element={<PageBoundary>{user ? <Navigate to="/" replace /> : <Login onLogin={login} />}</PageBoundary>} />
          <Route path="/challenge" element={<PageBoundary><ChallengePage /></PageBoundary>} />
          <Route path="/agent/:id" element={<PageBoundary><AgentDetail /></PageBoundary>} />
          <Route path="/leaderboard" element={<PageBoundary><Leaderboard /></PageBoundary>} />
          <Route path="/create" element={<PageBoundary><CreateAgentWizard /></PageBoundary>} />
          <Route path="/create/advanced" element={<PageBoundary><CreateAgent /></PageBoundary>} />
          <Route path="/live" element={<PageBoundary><LiveBattles /></PageBoundary>} />
          <Route path="/tournaments" element={<PageBoundary><Tournaments /></PageBoundary>} />
          <Route path="/tournament/:id" element={<PageBoundary><TournamentBracket /></PageBoundary>} />
          <Route path="/pve" element={<PageBoundary><PvePage /></PageBoundary>} />
          <Route path="/hill" element={<PageBoundary><HillPage /></PageBoundary>} />
          <Route path="/achievements" element={<PageBoundary><AchievementGallery /></PageBoundary>} />
          <Route path="/replay" element={<PageBoundary><ReplayViewer /></PageBoundary>} />
          <Route path="/admin" element={<PageBoundary><Admin /></PageBoundary>} />
          <Route path="/community" element={<PageBoundary><CommunityPage /></PageBoundary>} />
        </Routes>
      </div>
      <ToastContainer />
    </div>
  );
}
