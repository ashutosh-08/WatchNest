import React, { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'

const PROTECTED_PREFIXES = ['/upload', '/profile', '/history', '/playlists', '/settings']

export default function Navbar({ onToggleSidebar, showSidebarToggle = true }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const toast = useToast()
  const { user, logout, isAuthenticated } = useAuth()
  const [searchQuery, setSearchQuery] = useState('')
  const [showUserMenu, setShowUserMenu] = useState(false)
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const searchInputRef = useRef(null)
  const userMenuRef = useRef(null)

  const closeUserMenu = () => {
    setShowUserMenu(false)
    setConfirmSignOut(false)
  }

  useEffect(() => {
    closeUserMenu()
  }, [pathname])

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target
      const tag = target?.tagName
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return
      }
      e.preventDefault()
      searchInputRef.current?.focus()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    if (!showUserMenu) return undefined
    const handleOutsideClick = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        closeUserMenu()
      }
    }
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        closeUserMenu()
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    window.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [showUserMenu])

  const getAvatarSrc = (avatar, name = 'User') => {
    if (avatar) return avatar
    const initials =
      name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || '')
        .join('') || 'U'
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='100%' height='100%' fill='#1C2128'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-size='24' font-family='Arial, sans-serif' fill='#00F0FF'>${initials}</text></svg>`
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
  }

  const handleSearch = (e) => {
    e.preventDefault()
    if (searchQuery.trim()) {
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`)
      setSearchQuery('')
      searchInputRef.current?.blur()
    }
  }

  const handleConfirmSignOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    const isProtected = PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix))
    try {
      await logout()
      closeUserMenu()
      toast.success('Signed out successfully')
      if (isProtected) {
        navigate('/')
      }
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#080A0C]/80 backdrop-blur-2xl">
      <div className="px-4 py-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {showSidebarToggle && (
              <button
                type="button"
                onClick={onToggleSidebar}
                className="p-2 rounded-xl border border-white/10 bg-white/[0.04] text-white/80 hover:text-white hover:border-[#00F0FF]/45 transition"
                aria-label="Toggle sidebar"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex items-center gap-2 hover:opacity-85 transition"
            >
              <img
                src="/image.png"
                alt="WatchNest"
                className="w-8 h-8 rounded-lg object-cover"
              />
              <span className="text-xl font-sora font-bold text-white hidden sm:inline">WatchNest</span>
            </button>
          </div>

          <form onSubmit={handleSearch} className="flex-1 max-w-md">
            <div className="relative">
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search videos, channels..."
                className="w-full pl-4 pr-16 py-2 border border-white/15 bg-[#12161C]/90 text-white rounded-full focus:outline-none focus:ring-2 focus:ring-[#00F0FF] text-sm placeholder:text-white/45"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('')
                    searchInputRef.current?.focus()
                  }}
                  className="absolute right-9 top-1/2 -translate-y-1/2 text-white/55 hover:text-white text-xs px-1"
                  aria-label="Clear search"
                >
                  ✕
                </button>
              ) : (
                <span className="hidden sm:inline-flex items-center justify-center absolute right-9 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono text-white/45 border border-white/15 rounded">
                  /
                </span>
              )}
              <button
                type="submit"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/55 hover:text-[#00F0FF]"
                aria-label="Search"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </button>
            </div>
          </form>

          <div className="flex items-center gap-2.5">
            {isAuthenticated ? (
              <>
                <Link
                  to="/upload"
                  className="hidden sm:inline-flex items-center gap-2 bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-white px-3.5 py-2 rounded-full text-sm font-medium transition"
                >
                  <svg className="w-4 h-4 text-[#39FF14]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  <span>Upload</span>
                </Link>

                <div ref={userMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      if (showUserMenu) {
                        closeUserMenu()
                      } else {
                        setConfirmSignOut(false)
                        setShowUserMenu(true)
                      }
                    }}
                    aria-expanded={showUserMenu}
                    className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2.5 hover:bg-white/[0.06] border border-transparent hover:border-white/10 transition"
                  >
                    <img
                      src={getAvatarSrc(user?.avatar, user?.fullName)}
                      alt={user?.fullName}
                      className="w-8 h-8 rounded-full object-cover border border-white/20"
                    />
                    <span className="text-sm font-medium text-white hidden sm:inline">
                      {user?.fullName?.split(' ')[0]}
                    </span>
                  </button>

                  <AnimatePresence>
                    {showUserMenu && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.96, y: -4 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96, y: -4 }}
                        transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
                        className="origin-top-right absolute right-0 mt-2 w-60 rounded-xl bg-[#10141A]/95 border border-white/10 shadow-[0_18px_42px_rgba(0,0,0,0.65)] backdrop-blur-xl overflow-hidden"
                      >
                        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center gap-3">
                          <img
                            src={getAvatarSrc(user?.avatar, user?.fullName)}
                            alt={user?.fullName}
                            className="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">
                              {user?.fullName}
                            </p>
                            <p className="text-xs text-white/50 truncate">@{user?.username}</p>
                          </div>
                        </div>

                        <div className="p-1.5 space-y-0.5">
                          <Link
                            to="/profile"
                            onClick={closeUserMenu}
                            className="block px-3 py-2 rounded-lg text-sm text-[#E6EDF3] hover:bg-white/[0.08] transition"
                          >
                            My Channel
                          </Link>
                          <Link
                            to="/history"
                            onClick={closeUserMenu}
                            className="block px-3 py-2 rounded-lg text-sm text-[#E6EDF3] hover:bg-white/[0.08] transition"
                          >
                            Watch History
                          </Link>
                          <Link
                            to="/playlists"
                            onClick={closeUserMenu}
                            className="block px-3 py-2 rounded-lg text-sm text-[#E6EDF3] hover:bg-white/[0.08] transition"
                          >
                            Playlists
                          </Link>
                          <Link
                            to="/settings"
                            onClick={closeUserMenu}
                            className="block px-3 py-2 rounded-lg text-sm text-[#E6EDF3] hover:bg-white/[0.08] transition"
                          >
                            Settings
                          </Link>
                        </div>

                        <div className="p-1.5 border-t border-white/[0.08]">
                          {!confirmSignOut ? (
                            <button
                              type="button"
                              onClick={() => setConfirmSignOut(true)}
                              className="w-full text-left px-3 py-2 rounded-lg text-sm text-[#FF7A45] hover:bg-[#FF2E54]/12 hover:text-[#FF2E54] transition"
                            >
                              Sign Out
                            </button>
                          ) : (
                            <div className="px-2 py-1.5 space-y-2">
                              <p className="text-[11px] text-white/65 px-1">Sign out of WatchNest?</p>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={handleConfirmSignOut}
                                  disabled={signingOut}
                                  className="flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold bg-[#FF2E54] text-white hover:brightness-110 transition disabled:opacity-50"
                                >
                                  {signingOut ? 'Signing out...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmSignOut(false)}
                                  disabled={signingOut}
                                  className="py-1.5 px-2.5 rounded-lg text-xs font-medium bg-white/[0.07] text-white/75 hover:text-white transition"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className={`px-4 py-2 rounded-full text-sm font-medium border transition ${
                    pathname === '/login'
                      ? 'bg-white/[0.12] text-white border-white/25'
                      : 'bg-white/[0.05] text-white/85 border-white/10 hover:bg-white/[0.1] hover:text-white'
                  }`}
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className={`px-4 py-2 rounded-full text-sm font-semibold transition ${
                    pathname === '/register'
                      ? 'bg-[#FF2E54] text-white ring-2 ring-[#FF2E54]/40'
                      : 'bg-[#FF2E54] text-white hover:brightness-110 shadow-[0_6px_18px_rgba(255,46,84,0.25)]'
                  }`}
                >
                  Sign Up
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
