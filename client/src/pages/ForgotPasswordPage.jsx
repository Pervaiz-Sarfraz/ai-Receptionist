import { useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { Zap, Loader2, ArrowLeft, Mail } from 'lucide-react'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (loading) return
    setLoading(true)

    const toastId = toast.loading('Sending reset email…')

    try {
      await api.post('/auth/forgot-password', { email })

      setSent(true)
      toast.success('✅ Reset email sent! Check your inbox.', { id: toastId, duration: 6000 })
    } catch (err) {
      const status = err.response?.status
      const message = err.response?.data?.error

      if (!err.response) {
        toast.error('🔌 Cannot reach server. Is the backend running?', { id: toastId, duration: 6000 })
      } else if (status === 400) {
        toast.error(`⚠️ ${message || 'Invalid email address'}`, { id: toastId, duration: 5000 })
      } else if (status >= 500) {
        toast.error(`🔴 Server error (${status}): ${message || 'Please try again'}`, { id: toastId, duration: 6000 })
      } else {
        toast.error(`Failed (${status}): ${message || 'Unknown error'}`, { id: toastId, duration: 5000 })
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-900 via-brand-700 to-brand-500 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/10 backdrop-blur mb-4">
            <Zap size={28} className="text-white" />
          </div>
          <h1 className="text-3xl font-bold text-white">AI Receptionist</h1>
          <p className="text-brand-200 mt-1">Reset your password</p>
        </div>

        <div className="bg-white rounded-2xl shadow-2xl p-8">
          {sent ? (
            <div className="text-center space-y-4">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-green-100 mb-2">
                <Mail size={32} className="text-green-600" />
              </div>
              <h2 className="text-xl font-semibold text-gray-900">Check your email</h2>
              <p className="text-gray-500 text-sm">
                We sent a password reset link to <strong>{email}</strong>.<br />
                Click the link in the email to set a new password.
              </p>
              <p className="text-xs text-gray-400">
                Didn't receive it? Check your spam folder or{' '}
                <button onClick={() => setSent(false)} className="text-brand-600 hover:underline">
                  try again
                </button>.
              </p>
              <Link to="/login" className="btn-primary w-full py-2.5 mt-4 flex items-center justify-center gap-2">
                <ArrowLeft size={16} /> Back to sign in
              </Link>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 mb-6">
                <Link to="/login" className="text-gray-400 hover:text-gray-600">
                  <ArrowLeft size={18} />
                </Link>
                <h2 className="text-xl font-semibold text-gray-900">Forgot password?</h2>
              </div>
              <p className="text-sm text-gray-500 mb-6">
                Enter your email and we'll send you a link to reset your password.
              </p>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    className="input"
                    placeholder="you@example.com"
                    autoComplete="email"
                    disabled={loading}
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-primary w-full py-2.5 flex items-center justify-center gap-2"
                >
                  {loading
                    ? <><Loader2 size={16} className="animate-spin" /> Sending…</>
                    : 'Send reset link'
                  }
                </button>
              </form>
              <p className="text-center text-sm text-gray-500 mt-4">
                Remembered it?{' '}
                <Link to="/login" className="text-brand-600 font-medium hover:underline">
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
