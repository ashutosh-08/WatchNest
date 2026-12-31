import React, { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  {
    key: 'home',
    label: 'Home',
    to: '/',
    icon: (
      <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1v-9.5z" />
      </svg>
    ),
  },
  {
    key: 'subscriptions',
    label: 'Subscriptions',
    to: '/subscriptions',
    icon: (
      <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
      </svg>
    ),
  },
  {
    key: 'history',
    label: 'History',
    to: '/history',
    auth: true,
    icon: (
      <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    ),
  },
  {
    key: 'liked',
    label: 'Liked Videos',
    to: '/profile?tab=liked',
    auth: true,
    icon: (
      <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
      </svg>
    ),
  },
  {
    key: 'playlists',
    label: 'Playlists',
    to: '/playlists',
    auth: true,
    icon: (
      <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 6h16M4 12h12M4 18h8m8-4v6m-3-3h6" />
      </svg>
    ),
  },
  {
    key: 'profile',
    label: 'My Channel',
    to: '/profile',
    auth: true,
    icon: (
      <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M5.121 17.804A9 9 0 1118.879 17.804M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
  {
    key: 'settings',
    label: 'Settings',
    to: '/settings',
    auth: true,
    icon: (
      <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
];

export default function Sidebar({ collapsed, mobileOpen, onCloseMobile }) {
  const { pathname, search } = useLocation();
  const { isAuthenticated } = useAuth();

  useEffect(() => {
    onCloseMobile();
  }, [pathname, search, onCloseMobile]);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const currentTab = new window.URLSearchParams(search).get('tab');

  const isActiveItem = (item) => {
    if (item.key === 'home') return pathname === '/';
    if (item.key === 'subscriptions') return pathname === '/subscriptions';
    if (item.key === 'history') return pathname === '/history';
    if (item.key === 'liked') return pathname === '/profile' && currentTab === 'liked';
    if (item.key === 'playlists')
      return pathname === '/playlists' || pathname.startsWith('/playlist/') || (pathname === '/profile' && currentTab === 'playlists');
    if (item.key === 'profile') return pathname === '/profile' && !currentTab;
    if (item.key === 'settings') return pathname === '/settings';
    return false;
  };

  const visibleItems = NAV_ITEMS.filter((item) => !item.auth || isAuthenticated);

  const renderLinks = (isCompact) => (
    <nav className="space-y-1.5 p-3">
      {visibleItems.map((item) => {
        const active = isActiveItem(item);
        return (
          <Link
            key={item.key}
            to={item.to}
            className={`group relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium border transition ${
              active
                ? 'bg-white/[0.09] text-white border-white/15'
                : 'border-transparent text-white/65 hover:text-white hover:bg-white/[0.05]'
            } ${isCompact ? 'justify-center px-2' : ''}`}
          >
            {item.icon}
            {!isCompact ? (
              <span className="truncate">{item.label}</span>
            ) : (
              <span className="pointer-events-none absolute left-full ml-3 z-50 px-2.5 py-1 rounded-lg bg-[#1C2128] border border-white/10 text-xs text-white whitespace-nowrap shadow-lg opacity-0 group-hover:opacity-100 transition">
                {item.label}
              </span>
            )}
          </Link>
        );
      })}
      {!isAuthenticated && (
        <Link
          to="/login"
          className={`group relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-white transition mt-3 ${
            isCompact ? 'justify-center px-2' : ''
          }`}
        >
          <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
          </svg>
          {!isCompact ? (
            <span>Sign In</span>
          ) : (
            <span className="pointer-events-none absolute left-full ml-3 z-50 px-2.5 py-1 rounded-lg bg-[#1C2128] border border-white/10 text-xs text-white whitespace-nowrap shadow-lg opacity-0 group-hover:opacity-100 transition">
              Sign In
            </span>
          )}
        </Link>
      )}
    </nav>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 border-r border-white/10 bg-[#12161C]/90 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-56'
        }`}
      >
        <div className="sticky top-[65px]">{renderLinks(collapsed)}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full bg-[#12161C] border-r border-white/10 flex flex-col">
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10">
              <span className="font-sora font-bold text-white">WatchNest</span>
              <button
                type="button"
                onClick={onCloseMobile}
                className="text-white/60 hover:text-white text-sm px-2 py-1"
                aria-label="Close navigation"
              >
                ✕
              </button>
            </div>
            <div className="overflow-y-auto flex-1">{renderLinks(false)}</div>
          </aside>
        </div>
      )}
    </>
  );
}
