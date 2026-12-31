import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,}$/
const MAX_AVATAR_BYTES = 5 * 1024 * 1024

const getPasswordStrength = (pw = '') => {
  if (!pw) return { score: 0, label: '' }
  let score = 0
  if (pw.length >= 6) score += 1
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1
  if (/\d/.test(pw)) score += 1
  if (pw.length >= 10 || /[^a-zA-Z0-9]/.test(pw)) score += 1
  const labels = ['', 'Weak', 'Fair', 'Good', 'Strong']
  return { score, label: labels[score] || '' }
}

export default function Register() {
  const navigate = useNavigate()
  const toast = useToast()
  const { register, loading, error } = useAuth()
  const fileInputRef = useRef(null)
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    avatar: null,
  })
  const [avatarPreview, setAvatarPreview] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [localError, setLocalError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    return () => {
      if (avatarPreview) {
        window.URL.revokeObjectURL(avatarPreview)
      }
    }
  }, [avatarPreview])

  const strength = useMemo(() => getPasswordStrength(formData.password), [formData.password])

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setLocalError('Please select a valid image file for your avatar.')
      e.target.value = ''
      return
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setLocalError('Avatar image must be 5MB or smaller.')
      e.target.value = ''
      return
    }
    setLocalError('')
    if (avatarPreview) {
      window.URL.revokeObjectURL(avatarPreview)
    }
    setAvatarPreview(window.URL.createObjectURL(file))
    setFormData((prev) => ({ ...prev, avatar: file }))
  }

  const handleClearAvatar = () => {
    if (avatarPreview) {
      window.URL.revokeObjectURL(avatarPreview)
    }
    setAvatarPreview('')
    setFormData((prev) => ({ ...prev, avatar: null }))
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting || loading) return
    setLocalError('')

    const fullName = formData.fullName.trim()
    const email = formData.email.trim().toLowerCase()
    const password = formData.password
    const confirmPassword = formData.confirmPassword

    if (!fullName || !email || !password || !confirmPassword) {
      setLocalError('Please fill all required fields.')
      return
    }
    if (!EMAIL_REGEX.test(email)) {
      setLocalError('Please enter a valid email address.')
      return
    }
    if (!PASSWORD_REGEX.test(password)) {
      setLocalError('Password must be 6+ characters with uppercase, lowercase, and a number.')
      return
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      await register(fullName, email, password, formData.avatar)
      toast.success('Account created. Sign in to continue.')
      navigate('/login')
    } catch (err) {
      setLocalError(err?.response?.data?.message || 'Registration failed.')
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

      <div className="relative z-10 w-full max-w-lg auth-glass-card p-7 sm:p-8">
        <div className="mb-6">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-white">
            Create your account
          </h1>
          <p className="text-sm text-white/55 mt-1.5">
            Join WatchNest to upload, react, and build playlists.
          </p>
        </div>

        {displayedError && (
          <div className="mb-5 rounded-xl border border-[#FF2E54]/30 bg-[#FF2E54]/10 px-3.5 py-2.5 text-xs sm:text-sm text-[#FF9BAE]">
            {displayedError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-[#0D1117]/80 p-3">
            <div className="h-14 w-14 rounded-full overflow-hidden bg-[#161B22] border border-white/15 flex items-center justify-center shrink-0">
              {avatarPreview ? (
                <img src={avatarPreview} alt="Avatar preview" className="h-full w-full object-cover" />
              ) : (
                <svg className="w-6 h-6 text-white/35" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.7} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-white/80">Profile Avatar (Optional)</p>
              <p className="text-[11px] text-white/45 mt-0.5">PNG, JPG, or WebP up to 5MB</p>
              <div className="mt-2 flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1 rounded-lg text-xs font-medium bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-white transition"
                >
                  {avatarPreview ? 'Change' : 'Choose image'}
                </button>
                {avatarPreview && (
                  <button
                    type="button"
                    onClick={handleClearAvatar}
                    className="px-2 py-1 rounded-lg text-xs text-white/55 hover:text-white transition"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="register-fullname"
              className="block text-xs font-medium text-white/75 mb-1.5"
            >
              Full Name
            </label>
            <input
              id="register-fullname"
              type="text"
              name="fullName"
              autoComplete="name"
              value={formData.fullName}
              onChange={handleChange}
              placeholder="Alex Mercer"
              required
              className="w-full h-11 rounded-xl bg-[#0D1117] border border-white/10 px-3.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FF2E54]/70 focus:ring-2 focus:ring-[#FF2E54]/20 transition"
            />
          </div>

          <div>
            <label
              htmlFor="register-email"
              className="block text-xs font-medium text-white/75 mb-1.5"
            >
              Email
            </label>
            <input
              id="register-email"
              type="email"
              name="email"
              autoComplete="email"
              value={formData.email}
              onChange={handleChange}
              placeholder="you@example.com"
              required
              className="w-full h-11 rounded-xl bg-[#0D1117] border border-white/10 px-3.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FF2E54]/70 focus:ring-2 focus:ring-[#FF2E54]/20 transition"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="register-password"
                className="block text-xs font-medium text-white/75 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="register-password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="new-password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Min 6 chars"
                  required
                  minLength={6}
                  className="w-full h-11 rounded-xl bg-[#0D1117] border border-white/10 pl-3.5 pr-10 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FF2E54]/70 focus:ring-2 focus:ring-[#FF2E54]/20 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-white/45 hover:text-white transition"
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

            <div>
              <label
                htmlFor="register-confirm"
                className="block text-xs font-medium text-white/75 mb-1.5"
              >
                Confirm Password
              </label>
              <div className="relative">
                <input
                  id="register-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  name="confirmPassword"
                  autoComplete="new-password"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  placeholder="Repeat password"
                  required
                  className="w-full h-11 rounded-xl bg-[#0D1117] border border-white/10 pl-3.5 pr-10 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FF2E54]/70 focus:ring-2 focus:ring-[#FF2E54]/20 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-white/45 hover:text-white transition"
                >
                  {showConfirm ? (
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
          </div>

          {formData.password && (
            <div className="space-y-1">
              <div className="grid grid-cols-4 gap-1.5">
                {[1, 2, 3, 4].map((step) => (
                  <span
                    key={step}
                    className={`h-1 rounded-full transition-colors ${
                      strength.score >= step
                        ? strength.score >= 3
                          ? 'bg-[#39FF14]'
                          : 'bg-[#FF7A45]'
                        : 'bg-white/10'
                    }`}
                  />
                ))}
              </div>
              <p className="text-[11px] text-white/50">
                Password strength: <span className="text-white/80 font-medium">{strength.label}</span>
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || loading}
            className="w-full h-11 mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF2E54] text-white text-sm font-semibold hover:brightness-110 active:scale-[0.99] shadow-[0_10px_25px_rgba(255,46,84,0.28)] transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting || loading ? (
              <>
                <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                <span>Creating account...</span>
              </>
            ) : (
              <span>Create Account</span>
            )}
          </button>
        </form>

        <p className="text-center text-sm text-white/60 mt-6">
          Already have an account?{' '}
          <Link to="/login" className="text-white font-semibold hover:text-[#FF2E54] transition">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
