import { useState, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../stores/authStore'
import { getPostAuthPath } from '../lib/authRedirect'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { Zap, Eye, EyeOff, Loader2, AlertCircle } from 'lucide-react'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' })
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [loading, setLoading] = useState(false)
  const [showPass, setShowPass] = useState(false)
  const { setAuth, token } = useAuthStore()
  const navigate = useNavigate()
  const location = useLocation()
  const postAuthPath = getPostAuthPath(location)

  useEffect(() => {
    if (window.location.hash.includes('type=recovery')) {
      navigate(`/reset-password${window.location.hash}`, { replace: true })
      return
    }
    if (token) navigate(postAuthPath, { replace: true })
  }, [token, navigate, postAuthPath])

  const validate = () => {
    const next = {}
    if (!form.email.trim()) next.email = 'Email address is required.'
    else if (!EMAIL_RE.test(form.email.trim())) next.email = 'Enter a valid email address.'
    if (!form.password) next.password = 'Password is required.'
    setFieldErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (loading) return
    setFormError('')
    if (!validate()) return

    setLoading(true)
    const toastId = toast.loading('Signing in…')

    try {
      const { data } = await api.post('/auth/login', {
        email: form.email.trim(),
        password: form.password,
      })
      setAuth(data)
      toast.success(`Welcome back, ${data.user.name}!`, { id: toastId, duration: 3500 })
      navigate(postAuthPath, { replace: true })
    } catch (err) {
      const status = err.response?.status
      const message = err.response?.data?.error
      let display = 'Login failed. Please try again.'

      if (status === 401) {
        display = message || 'Invalid email or password.'
      } else if (status === 404) {
        display = 'Account not found. Please register first.'
      } else if (status === 400) {
        const errors = err.response?.data?.errors
        display = errors?.map(e => e.msg).join(', ') || message || 'Invalid input.'
      } else if (status >= 500) {
        display = `Server error (${status}): ${message || 'Please try again later.'}`
      } else if (!err.response) {
        display = 'Cannot reach server. Please check that the backend is running.'
      } else if (message) {
        display = message
      }

      setFormError(display)
      toast.error(display, { id: toastId, duration: 5000 })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-shell">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-teal-500/20 border border-teal-400/30 mb-4 hover:bg-teal-500/30 transition-colors">
            <Zap size={28} className="text-teal-300" />
          </Link>
          <h1 className="text-3xl font-bold text-white tracking-tight">AI Receptionist</h1>
          <p className="text-brand-200 mt-1 text-sm">Never miss a job again</p>
        </div>

        <div className="auth-card">
          <h2 className="text-xl font-semibold mb-1" style={{ color: 'var(--ink)' }}>Sign in</h2>
          <p className="text-sm mb-6" style={{ color: 'var(--muted)' }}>Access your AI receptionist dashboard</p>

          {formError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
            >
              <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="login-email" className="form-label">Email</label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={e => {
                  setForm(f => ({ ...f, email: e.target.value }))
                  setFieldErrors(err => ({ ...err, email: undefined }))
                  setFormError('')
                }}
                className={`input ${fieldErrors.email ? 'input-error' : ''}`}
                placeholder="you@example.com"
                disabled={loading}
                aria-invalid={Boolean(fieldErrors.email)}
              />
              {fieldErrors.email && <p className="form-error">{fieldErrors.email}</p>}
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label htmlFor="login-password" className="form-label mb-0">Password</label>
                <Link to="/forgot-password" className="text-xs font-medium hover:underline" style={{ color: 'var(--accent)' }}>
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPass ? 'text' : 'password'}
                  value={form.password}
                  onChange={e => {
                    setForm(f => ({ ...f, password: e.target.value }))
                    setFieldErrors(err => ({ ...err, password: undefined }))
                    setFormError('')
                  }}
                  className={`input pr-10 ${fieldErrors.password ? 'input-error' : ''}`}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  disabled={loading}
                  aria-invalid={Boolean(fieldErrors.password)}
                />
                <button
                  type="button"
                  onClick={() => setShowPass(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100"
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                >
                  {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {fieldErrors.password && <p className="form-error">{fieldErrors.password}</p>}
            </div>

            <button type="submit" disabled={loading} className="btn-primary w-full py-2.5 mt-2">
              {loading ? <><Loader2 size={16} className="animate-spin" /> Signing in…</> : 'Sign in'}
            </button>
          </form>

          <p className="text-center text-sm mt-5" style={{ color: 'var(--muted)' }}>
            No account?{' '}
            <Link to="/register" state={location.state} className="font-semibold hover:underline" style={{ color: 'var(--accent)' }}>
              Create one free
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
