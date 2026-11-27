import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { Zap, Eye, EyeOff, Loader2, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react'

export default function ResetPasswordPage() {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [accessToken, setAccessToken] = useState(null)
  const [linkError, setLinkError] = useState(null)
  const navigate = useNavigate()

  useEffect(() => {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const queryParams = new URLSearchParams(window.location.search)

    const errorDesc = hashParams.get('error_description') || queryParams.get('error_description')
    if (errorDesc) {
      setLinkError(errorDesc.replace(/\+/g, ' '))
      return
    }

    const token = hashParams.get('access_token')
    const type = hashParams.get('type')

    if (token && (!type || type === 'recovery')) {
      setAccessToken(token)
    } else {
      setLinkError('Invalid or missing password reset token. Please request a new reset link.')
    }
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (loading) return

    if (password.length < 8) {
      toast.error('Password must be at least 8 characters')
      return
    }
    if (password !== confirmPassword) {
      toast.error('Passwords do not match')
      return
    }

    setLoading(true)
    const toastId = toast.loading('Updating password…')

    try {
      await api.post('/auth/reset-password', { accessToken, password })
      toast.success('✅ Password updated! You can now sign in.', { id: toastId, duration: 5000 })
      setDone(true)
      setTimeout(() => navigate('/login', { replace: true }), 2000)
    } catch (err) {
      const message = err.response?.data?.error || err.response?.data?.errors?.[0]?.msg || 'Failed to reset password'
      toast.error(`❌ ${message}`, { id: toastId, duration: 6000 })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-900 via-brand-700 to-brand-500 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/10 backdrop-blur mb-4">
            <Zap size={28} className="text-white" />
          </div>
          <h1 className="text-3xl font-bold text-white">AI Receptionist</h1>
          <p className="text-brand-200 mt-1">Set a new password</p>
        </div>

        <div className="bg-white rounded-2xl shadow-2xl p-8">
          {done ? (
            <div className="text-center space-y-4">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-100">
                <CheckCircle2 size={32} className="text-green-600" />
              </div>
              <h2 className="text-xl font-semibold text-gray-900">Password updated</h2>
              <p className="text-sm text-gray-500">Redirecting you to sign in…</p>
              <Link to="/login" className="btn-primary w-full py-2.5 flex items-center justify-center gap-2">
                Go to sign in
              </Link>
            </div>
          ) : linkError ? (
            <div className="text-center space-y-4">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-red-100">
                <AlertCircle size={32} className="text-red-600" />
              </div>
              <h2 className="text-xl font-semibold text-gray-900">Reset link expired or invalid</h2>
              <p className="text-sm text-gray-500">{linkError}</p>
              <Link to="/forgot-password" className="btn-primary w-full py-2.5 flex items-center justify-center gap-2">
                Request a new reset link
              </Link>
              <Link to="/login" className="text-sm text-gray-500 hover:underline block mt-2">
                Back to sign in
              </Link>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 mb-6">
                <Link to="/login" className="text-gray-400 hover:text-gray-600">
                  <ArrowLeft size={18} />
                </Link>
                <h2 className="text-xl font-semibold text-gray-900">Choose a new password</h2>
              </div>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">New password</label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      className="input pr-10"
                      placeholder="Min. 8 characters"
                      autoComplete="new-password"
                      disabled={loading}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(s => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Confirm new password</label>
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    className="input"
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                    disabled={loading}
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-primary w-full py-2.5 flex items-center justify-center gap-2"
                >
                  {loading
                    ? <><Loader2 size={16} className="animate-spin" /> Updating…</>
                    : 'Update password'
                  }
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
