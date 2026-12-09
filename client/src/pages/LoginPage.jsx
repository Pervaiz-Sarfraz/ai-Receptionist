import { useState, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../stores/authStore'
import { getPostAuthPath } from '../lib/authRedirect'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { Zap, Eye, EyeOff, Loader2 } from 'lucide-react'

export default function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' })
  const [loading, setLoading] = useState(false)
  const [showPass, setShowPass] = useState(false)
  const { setAuth, token } = useAuthStore()
  const navigate = useNavigate()
  const location = useLocation()
  const postAuthPath = getPostAuthPath(location)

  // If already logged in, redirect immediately without page reload
  useEffect(() => {
    if (window.location.hash.includes('type=recovery')) {
      navigate(`/reset-password${window.location.hash}`, { replace: true })
      return
    }
    if (token) navigate(postAuthPath, { replace: true })
  }, [token, navigate, postAuthPath])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (loading) return
    setLoading(true)

    const toastId = toast.loading('Signing in…')

    try {
      const { data } = await api.post('/auth/login', form)

      setAuth(data)

      toast.success(`Welcome back, ${data.user.name}! 🎉`, { id: toastId, duration: 4000 })

      // Use navigate (SPA routing) — no page reload
      navigate(postAuthPath, { replace: true })
    } catch (err) {
      const status = err.response?.status
      const message = err.response?.data?.error

      // Show detailed API error info in toast
      if (status === 401) {
        toast.error(`❌ ${message || 'Invalid email or password'}`, { id: toastId, duration: 5000 })
      } else if (status === 404) {
        toast.error(`❌ Account not found. Please register first.`, { id: toastId, duration: 5000 })
      } else if (status === 400) {
        const errors = err.response?.data?.errors
        const detail = errors?.map(e => e.msg).join(', ') || message
        toast.error(`⚠️ ${detail}`, { id: toastId, duration: 5000 })
      } else if (status >= 500) {
        toast.error(`🔴 Server error (${status}): ${message || 'Please try again'}`, { id: toastId, duration: 6000 })
      } else if (!err.response) {
        toast.error('🔌 Cannot reach server. Is the backend running on port 5000?', { id: toastId, duration: 6000 })
      } else {
        toast.error(`Login failed (${status}): ${message || 'Unknown error'}`, { id: toastId, duration: 5000 })
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-shell">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/10 backdrop-blur mb-4">
            <Zap size={28} className="text-white" />
          </div>
          <h1 className="text-3xl font-bold text-white">AI Receptionist</h1>
          <p className="text-brand-200 mt-1">Never miss a job again</p>
        </div>

        {/* Form */}
        <div className="auth-card">
          <h2 className="text-xl font-semibold text-gray-900 mb-6">Sign in to your dashboard</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input
                type="email" required autoComplete="email"
                value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                className="input"
                placeholder="you@example.com"
                disabled={loading}
              />
            </div>
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-sm font-medium text-gray-700">Password</label>
                <Link to="/forgot-password" className="text-xs text-brand-600 hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'} required
                  value={form.password}
                  onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                  className="input pr-10"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  disabled={loading}
                />
                <button type="button" onClick={() => setShowPass(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                  {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full py-2.5 mt-2 flex items-center justify-center gap-2">
              {loading ? <><Loader2 size={16} className="animate-spin" /> Signing in…</> : 'Sign in'}
            </button>
          </form>
          <p className="text-center text-sm text-gray-500 mt-4">
            No account? <Link to="/register" state={location.state} className="text-brand-600 font-medium hover:underline">Create one free</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
