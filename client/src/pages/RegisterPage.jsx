import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../stores/authStore'
import { getPostAuthPath } from '../lib/authRedirect'
import api from '../lib/api'
import toast from 'react-hot-toast'
import { Zap } from 'lucide-react'

const TZ_OPTIONS = [
  'America/New_York', 'America/Chicago', 'America/Denver',
  'America/Los_Angeles', 'America/Phoenix', 'America/Anchorage',
  'America/Honolulu', 'Europe/London', 'Europe/Paris', 'Asia/Karachi',
]

export default function RegisterPage() {
  const [form, setForm] = useState({
    name: '', email: '', password: '',
    businessName: '', businessPhone: '',
    businessTimezone: 'America/New_York',
  })
  const [loading, setLoading] = useState(false)
  const { setAuth } = useAuthStore()
  const navigate = useNavigate()
  const location = useLocation()
  const postAuthPath = getPostAuthPath(location)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      const { data } = await api.post('/auth/register', form)
      setAuth(data)
      toast.success('Account created! Welcome aboard 🎉')
      navigate(postAuthPath, { replace: true })
    } catch (err) {
      toast.error(err.response?.data?.error || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  const set = (key) => (e) => setForm(f => ({ ...f, [key]: e.target.value }))

  return (
    <div className="auth-shell">
      <div className="w-full max-w-lg">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/10 backdrop-blur mb-4">
            <Zap size={28} className="text-white" />
          </div>
          <h1 className="text-3xl font-bold text-white">Get started free</h1>
          <p className="text-brand-200 mt-1">Set up your AI receptionist in minutes</p>
        </div>

        <div className="auth-card">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Your name</label>
                <input type="text" required value={form.name} onChange={set('name')} className="input" placeholder="Jane Smith" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <input type="email" required value={form.email} onChange={set('email')} className="input" placeholder="jane@example.com" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
              <input type="password" required minLength={8} value={form.password} onChange={set('password')} className="input" placeholder="Min. 8 characters" />
            </div>
            <hr className="my-2" />
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Business name</label>
              <input type="text" required value={form.businessName} onChange={set('businessName')} className="input" placeholder="ABC Plumbing Services" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Business phone</label>
                <input type="tel" value={form.businessPhone} onChange={set('businessPhone')} className="input" placeholder="+1 555 000 0000" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Timezone</label>
                <select value={form.businessTimezone} onChange={set('businessTimezone')} className="input">
                  {TZ_OPTIONS.map(tz => <option key={tz} value={tz}>{tz.replace('_', ' ')}</option>)}
                </select>
              </div>
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full py-2.5 mt-2">
              {loading ? 'Creating account…' : 'Create free account'}
            </button>
          </form>
          <p className="text-center text-sm text-gray-500 mt-4">
            Already have an account? <Link to="/login" state={location.state} className="text-brand-600 font-medium hover:underline">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
