import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Camera, Trash2, Save, RotateCcw, ShieldCheck, Mail, User,
  Lock, Eye, EyeOff, Loader2, Briefcase, CheckCircle2, Info, ArrowRight,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuthStore } from '../stores/authStore'
import api from '../lib/api'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function passwordStrength(pw) {
  let score = 0
  if (pw.length >= 8) score++
  if (pw.length >= 12) score++
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++
  if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score++
  return score
}

export default function ProfilePage() {
  const { user, business, updateUser } = useAuthStore()
  const fileRef = useRef(null)

  const [form, setForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    avatar_url: user?.avatar_url || '',
  })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  // Password change section
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' })
  const [pwErrors, setPwErrors] = useState({})
  const [showPw, setShowPw] = useState(false)
  const [sendingReset, setSendingReset] = useState(false)
  const [resetSent, setResetSent] = useState(false)

  useEffect(() => {
    setForm({
      name: user?.name || '',
      email: user?.email || '',
      avatar_url: user?.avatar_url || '',
    })
  }, [user?.name, user?.email, user?.avatar_url])

  const isDirty =
    form.name !== (user?.name || '') ||
    form.email !== (user?.email || '') ||
    form.avatar_url !== (user?.avatar_url || '')

  const validateProfile = () => {
    const next = {}
    if (!form.name.trim()) next.name = 'Full name is required.'
    else if (form.name.trim().length > 120) next.name = 'Name must be 120 characters or fewer.'
    if (!form.email.trim()) next.email = 'Email address is required.'
    else if (!EMAIL_RE.test(form.email.trim())) next.email = 'Enter a valid email address.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSave = (e) => {
    e.preventDefault()
    if (!validateProfile()) return
    setSaving(true)
    setTimeout(() => {
      updateUser({
        name: form.name.trim(),
        email: form.email.trim(),
        avatar_url: form.avatar_url || '',
      })
      setSaving(false)
      toast.success('Profile updated locally')
    }, 200)
  }

  const handleCancel = () => {
    setForm({
      name: user?.name || '',
      email: user?.email || '',
      avatar_url: user?.avatar_url || '',
    })
    setErrors({})
  }

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file (PNG, JPG, WebP, etc.).')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Image must be 2 MB or smaller.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setForm(f => ({ ...f, avatar_url: String(reader.result || '') }))
      toast.success('Photo ready — click Save changes to apply')
    }
    reader.onerror = () => toast.error('Could not read the selected image.')
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const handleSendResetEmail = async () => {
    const targetEmail = (user?.email || form.email || '').trim()
    if (!EMAIL_RE.test(targetEmail)) {
      toast.error('Please enter a valid email address first.')
      return
    }
    setSendingReset(true)
    try {
      await api.post('/auth/forgot-password', { email: targetEmail })
      setResetSent(true)
      toast.success(`Password reset link sent to ${targetEmail}`)
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not send reset email. Please try again.')
    } finally {
      setSendingReset(false)
    }
  }

  const handlePasswordSubmit = (e) => {
    e.preventDefault()
    const next = {}
    if (!pwForm.current) next.current = 'Enter your current password.'
    if (pwForm.next.length < 8) next.next = 'New password must be at least 8 characters.'
    if (pwForm.next !== pwForm.confirm) next.confirm = 'Passwords do not match.'
    setPwErrors(next)
    if (Object.keys(next).length > 0) return

    toast('Direct in-app password change requires a backend endpoint. Use "Send reset link" below to update your password securely.', {
      icon: 'ℹ️',
      duration: 6000,
    })
  }

  const strength = passwordStrength(pwForm.next)
  const strengthLabel = ['', 'Weak', 'Fair', 'Good', 'Strong'][strength]
  const strengthColor = ['', 'bg-red-500', 'bg-amber-500', 'bg-blue-500', 'bg-emerald-500'][strength]
  const initial = (form.name || form.email || 'U')[0].toUpperCase()

  return (
    <div className="page-wrap page-narrow">
      <div className="page-heading">
        <div>
          <h1>Profile</h1>
          <p>Manage your personal details, avatar, and account security.</p>
        </div>
        <Link to="/settings" className="btn-secondary">
          Business settings <ArrowRight size={15} />
        </Link>
      </div>

      <div className="space-y-6">
        {/* Local persistence notice */}
        <div
          className="flex items-start gap-3 rounded-xl border px-4 py-3 text-sm"
          style={{ borderColor: 'var(--accent-border)', background: 'var(--accent-soft)', color: 'var(--ink-secondary)' }}
        >
          <Info size={17} className="mt-0.5 flex-shrink-0" style={{ color: 'var(--accent)' }} />
          <p>
            Changes to your name, email, and photo are saved in this browser right now. Syncing profile updates across devices requires adding <code className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-xs">PATCH /api/auth/profile</code> on the server.
          </p>
        </div>

        {/* Profile Details Card */}
        <form className="card space-y-6" onSubmit={handleSave} noValidate>
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 pb-5 border-b" style={{ borderColor: 'var(--line)' }}>
            <div className="relative flex-shrink-0">
              <div
                className="w-20 h-20 rounded-full flex items-center justify-center text-2xl font-bold overflow-hidden border-2"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)', borderColor: 'var(--accent-border)' }}
              >
                {form.avatar_url ? (
                  <img src={form.avatar_url} alt={form.name || 'Profile photo'} className="w-full h-full object-cover" />
                ) : initial}
              </div>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full flex items-center justify-center border shadow-sm transition-transform hover:scale-105"
                style={{ background: 'var(--surface)', borderColor: 'var(--line)', color: 'var(--ink)' }}
                aria-label="Upload profile photo"
              >
                <Camera size={14} />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={handlePhotoChange}
              />
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center flex-wrap gap-2">
                <h2 className="text-lg font-semibold truncate" style={{ color: 'var(--ink)' }}>
                  {form.name || 'Account owner'}
                </h2>
                <span className="badge-teal capitalize">
                  <ShieldCheck size={12} /> {user?.role || 'owner'}
                </span>
              </div>
              <p className="text-sm mt-0.5 flex items-center gap-1.5" style={{ color: 'var(--muted)' }}>
                <Briefcase size={13} /> {business?.name || 'Your business workspace'}
              </p>
              <div className="flex flex-wrap gap-2 mt-3">
                <button type="button" onClick={() => fileRef.current?.click()} className="btn-secondary text-xs py-1.5 px-3">
                  <Camera size={13} /> Change photo
                </button>
                {form.avatar_url && (
                  <button
                    type="button"
                    onClick={() => setForm(f => ({ ...f, avatar_url: '' }))}
                    className="btn-secondary text-xs py-1.5 px-3 text-red-600 dark:text-red-400"
                  >
                    <Trash2 size={13} /> Remove photo
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="form-grid">
            <div>
              <label htmlFor="profile-name" className="form-label">Full name</label>
              <div className="relative">
                <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                <input
                  id="profile-name"
                  type="text"
                  value={form.name}
                  onChange={e => { setForm(f => ({ ...f, name: e.target.value })); setErrors(err => ({ ...err, name: undefined })) }}
                  className={`input pl-9 ${errors.name ? 'input-error' : ''}`}
                  placeholder="Jane Smith"
                  aria-invalid={Boolean(errors.name)}
                />
              </div>
              {errors.name && <p className="form-error">{errors.name}</p>}
            </div>

            <div>
              <label htmlFor="profile-email" className="form-label">Email address</label>
              <div className="relative">
                <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
                <input
                  id="profile-email"
                  type="email"
                  value={form.email}
                  onChange={e => { setForm(f => ({ ...f, email: e.target.value })); setErrors(err => ({ ...err, email: undefined })) }}
                  className={`input pl-9 ${errors.email ? 'input-error' : ''}`}
                  placeholder="jane@example.com"
                  aria-invalid={Boolean(errors.email)}
                />
              </div>
              {errors.email && <p className="form-error">{errors.email}</p>}
            </div>

            <div>
              <span className="form-label">Role</span>
              <input value={user?.role || 'owner'} className="input capitalize opacity-70 cursor-not-allowed" disabled readOnly />
              <p className="form-hint">Assigned by your workspace administrator.</p>
            </div>

            <div>
              <span className="form-label">Workspace</span>
              <input value={business?.name || 'Your business'} className="input opacity-70 cursor-not-allowed" disabled readOnly />
              <p className="form-hint">Edit business details in Account Settings.</p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-4 border-t" style={{ borderColor: 'var(--line)' }}>
            <span className="text-xs" style={{ color: 'var(--muted)' }}>
              {isDirty ? 'You have unsaved changes' : 'All changes saved'}
            </span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={handleCancel} disabled={!isDirty || saving} className="btn-secondary">
                <RotateCcw size={14} /> Cancel
              </button>
              <button type="submit" disabled={!isDirty || saving} className="btn-primary">
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </div>
        </form>

        {/* Password & Security Card */}
        <div className="card space-y-5">
          <div>
            <h2 className="section-title flex items-center gap-2"><Lock size={16} /> Password &amp; Security</h2>
            <p className="panel-subtitle">Update your password or request a secure reset email.</p>
          </div>

          <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
            <div className="form-grid">
              <div className="form-span">
                <label htmlFor="pw-current" className="form-label">Current password</label>
                <div className="relative">
                  <input
                    id="pw-current"
                    type={showPw ? 'text' : 'password'}
                    value={pwForm.current}
                    onChange={e => { setPwForm(p => ({ ...p, current: e.target.value })); setPwErrors(err => ({ ...err, current: undefined })) }}
                    className={`input pr-10 ${pwErrors.current ? 'input-error' : ''}`}
                    placeholder="Enter current password"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(s => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100"
                    aria-label={showPw ? 'Hide passwords' : 'Show passwords'}
                  >
                    {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {pwErrors.current && <p className="form-error">{pwErrors.current}</p>}
              </div>

              <div>
                <label htmlFor="pw-new" className="form-label">New password</label>
                <input
                  id="pw-new"
                  type={showPw ? 'text' : 'password'}
                  value={pwForm.next}
                  onChange={e => { setPwForm(p => ({ ...p, next: e.target.value })); setPwErrors(err => ({ ...err, next: undefined })) }}
                  className={`input ${pwErrors.next ? 'input-error' : ''}`}
                  placeholder="Min. 8 characters"
                  autoComplete="new-password"
                />
                {pwForm.next && (
                  <div className="mt-2">
                    <div className="flex gap-1">
                      {[1, 2, 3, 4].map(n => (
                        <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= strength ? strengthColor : 'bg-slate-200 dark:bg-slate-700'}`} />
                      ))}
                    </div>
                    <p className="text-[11px] mt-1" style={{ color: 'var(--muted)' }}>Strength: {strengthLabel}</p>
                  </div>
                )}
                {pwErrors.next && <p className="form-error">{pwErrors.next}</p>}
              </div>

              <div>
                <label htmlFor="pw-confirm" className="form-label">Confirm new password</label>
                <input
                  id="pw-confirm"
                  type={showPw ? 'text' : 'password'}
                  value={pwForm.confirm}
                  onChange={e => { setPwForm(p => ({ ...p, confirm: e.target.value })); setPwErrors(err => ({ ...err, confirm: undefined })) }}
                  className={`input ${pwErrors.confirm ? 'input-error' : ''}`}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                />
                {pwErrors.confirm && <p className="form-error">{pwErrors.confirm}</p>}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t" style={{ borderColor: 'var(--line)' }}>
              <button type="submit" className="btn-secondary">
                <Lock size={14} /> Validate &amp; update password
              </button>

              {resetSent ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 size={15} /> Reset link sent to {user?.email || form.email}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleSendResetEmail}
                  disabled={sendingReset}
                  className="btn-primary"
                >
                  {sendingReset ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
                  {sendingReset ? 'Sending…' : 'Send password reset link'}
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
