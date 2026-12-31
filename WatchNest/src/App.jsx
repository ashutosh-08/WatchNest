import React, { useCallback, useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { MiniplayerProvider } from './context/MiniplayerContext';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import Miniplayer from './components/Miniplayer';
import ProtectedRoute from './components/ProtectedRoute';

import Home from './pages/Home';
import Watch from './pages/Watch';
import Login from './pages/Login';
import Register from './pages/Register';
import Upload from './pages/Upload';
import Search from './pages/Search';
import Profile from './pages/Profile';
import PlaylistDetail from './pages/PlaylistDetail';
import Channel from './pages/Channel';
import Settings from './pages/Settings';
import Subscriptions from './pages/Subscriptions';
import History from './pages/History';
import Playlists from './pages/Playlists';

function WatchRouteWrapper() {
  const { id } = useParams();
  return <Watch key={id} />;
}

function AppShell() {
  const { pathname } = useLocation();
  const isAuthPage = pathname === '/login' || pathname === '/register' || pathname === '/signup';
  const isWatchPage = pathname.startsWith('/watch/');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(isWatchPage);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  useEffect(() => {
    setSidebarCollapsed(isWatchPage);
  }, [isWatchPage]);

  const handleToggleSidebar = useCallback(() => {
    if (window.innerWidth < 1024) {
      setMobileSidebarOpen((prev) => !prev);
    } else {
      setSidebarCollapsed((prev) => !prev);
    }
  }, []);

  const handleCloseMobile = useCallback(() => {
    setMobileSidebarOpen(false);
  }, []);

  return (
    <div className="min-h-screen bg-[#080A0C] text-white">
      <Navbar onToggleSidebar={handleToggleSidebar} showSidebarToggle={!isAuthPage} />
      <div className="flex min-h-[calc(100vh-65px)]">
        {!isAuthPage && (
          <Sidebar
            collapsed={sidebarCollapsed}
            mobileOpen={mobileSidebarOpen}
            onCloseMobile={handleCloseMobile}
          />
        )}
        <main className="min-w-0 flex-1 max-w-[1780px] mx-auto px-4 py-8">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/watch/:id" element={<WatchRouteWrapper />} />
            <Route path="/search" element={<Search />} />
            <Route path="/playlist/:id" element={<PlaylistDetail />} />
            <Route path="/channel/:username" element={<Channel />} />
            <Route path="/subscriptions" element={<Subscriptions />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />

            <Route
              path="/upload"
              element={
                <ProtectedRoute>
                  <Upload />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <Profile />
                </ProtectedRoute>
              }
            />
            <Route
              path="/history"
              element={
                <ProtectedRoute>
                  <History />
                </ProtectedRoute>
              }
            />
            <Route
              path="/playlists"
              element={
                <ProtectedRoute>
                  <Playlists />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute>
                  <Settings />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
      <Miniplayer />
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <ToastProvider>
          <MiniplayerProvider>
            <AppShell />
          </MiniplayerProvider>
        </ToastProvider>
      </AuthProvider>
    </MotionConfig>
  );
}
