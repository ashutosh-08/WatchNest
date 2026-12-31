import React, { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const { login, loading, error } = useAuth()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [localError, setLocalError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const getRedirectTarget = () => {
    const from = location.state?.from
    if (from && typeof from.pathname === 'string' && from.pathname.startsWith('/') && !from.pathname.startsWith('//')) {
      return `${from.pathname}${from.search || ''}`
    }
    return '/'
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting || loading) return
    setLocalError('')

    const trimmedId = identifier.trim()
    if (!trimmedId || !password) {
      setLocalError('Please enter your email or username and password.')
      return
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.')
      return
    }

    setSubmitting(true)
    try {
      await login(trimmedId, password)
      navigate(getRedirectTarget(), { replace: true })
    } catch (err) {
      setLocalError(err?.response?.data?.message || 'Invalid email/username or password.')
    } finally {
      setSubmitting(false)
    }
  }

  const displayedError = localError || error

  return (
    <div className="relative min-h-[calc(100vh-130px)] flex items-center justify-center px-4 py-10 overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_25%_20%,rgba(255,46,84,0.12),transparent_50%),radial-gradient(ellipse_at_80%_75%,rgba(0,240,255,0.08),transparent_50%)]"
      />

      <div className="relative z-10 w-full max-w-md auth-glass-card p-7 sm:p-8">
        <div className="mb-7">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-white">
            Welcome back
          </h1>
          <p className="text-sm text-white/55 mt-1.5">
            Sign in to continue watching and manage your channel.
          </p>
        </div>

        {displayedError && (
          <div className="mb-5 rounded-xl border border-[#FF2E54]/30 bg-[#FF2E54]/10 px-3.5 py-2.5 text-xs sm:text-sm text-[#FF9BAE]">
            {displayedError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="login-identifier"
              className="block text-xs font-medium text-white/75 mb-1.5"
            >
              Email or Username
            </label>
            <input
              id="login-identifier"
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="you@example.com or username"
              required
              className="w-full h-11 rounded-xl bg-[#0D1117] border border-white/10 px-3.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FF2E54]/70 focus:ring-2 focus:ring-[#FF2E54]/20 transition"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-white/75 mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
                minLength={6}
                className="w-full h-11 rounded-xl bg-[#0D1117] border border-white/10 pl-3.5 pr-11 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FF2E54]/70 focus:ring-2 focus:ring-[#FF2E54]/20 transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-white/45 hover:text-white hover:bg-white/5 transition"
              >
                {showPassword ? (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || loading}
            className="w-full h-11 mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF2E54] text-white text-sm font-semibold hover:brightness-110 active:scale-[0.99] shadow-[0_10px_25px_rgba(255,46,84,0.28)] transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting || loading ? (
              <>
                <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                <span>Signing in...</span>
              </>
            ) : (
              <span>Sign In</span>
            )}
          </button>
        </form>

        <p className="text-center text-sm text-white/60 mt-6">
          New to WatchNest?{' '}
          <Link to="/register" className="text-white font-semibold hover:text-[#FF2E54] transition">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  )
}
