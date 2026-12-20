import { useState, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Building2, Save, Link2, Clock, Calendar, Wrench, MessageSquare,
  Loader2, Sliders, RotateCcw, Sun, Moon, Monitor, Plus, X, CheckCircle2,
  AlertCircle, Bell,
} from 'lucide-react'
import toast from 'react-hot-toast'
import api from '../lib/api'
import { useAuthStore } from '../stores/authStore'
import { usePreferencesStore } from '../stores/preferencesStore'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const DEFAULT_SERVICES = ['Plumbing', 'HVAC', 'Electrical', 'Cleaning', 'Moving', 'Landscaping', 'Painting', 'General Repair']
const TIMEZONES = [
  'America/New_York', 'America/Chicago', 'America/Denver',
  'America/Los_Angeles', 'America/Phoenix', 'America/Anchorage',
  'America/Honolulu', 'Europe/London', 'Europe/Paris', 'Asia/Karachi',
]

const TABS = [
  { id: 'business', label: 'Business Info', icon: Building2 },
  { id: 'hours', label: 'Hours & Services', icon: Clock },
  { id: 'ai', label: 'AI Receptionist', icon: MessageSquare },
  { id: 'integrations', label: 'Integrations', icon: Calendar },
  { id: 'preferences', label: 'Preferences', icon: Sliders },
]

function ToggleRow({ title, description, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b last:border-b-0" style={{ borderColor: 'var(--line-subtle)' }}>
      <div className="min-w-0">
        <p className="text-sm font-medium" style={{ color: 'var(--ink)' }}>{title}</p>
        {description && <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={() => onChange(!checked)}
        className="switch-btn"
      >
        <span />
      </button>
    </div>
  )
}

export default function SettingsPage() {
  const { updateBusiness } = useAuthStore()
  const prefs = usePreferencesStore()
  const qc = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()

  const activeTab = TABS.some(t => t.id === searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'business'

  const setActiveTab = (tabId) => {
    const next = new URLSearchParams(searchParams)
    if (tabId === 'business') next.delete('tab')
    else next.set('tab', tabId)
    setSearchParams(next, { replace: true })
  }

  const { data: business, isLoading, isError, refetch } = useQuery({
    queryKey: ['business'],
    queryFn: () => api.get('/business').then(r => r.data),
  })

  const [form, setForm] = useState(null)
  const [customService, setCustomService] = useState('')
  const [connectingGoogle, setConnectingGoogle] = useState(false)
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (business) setForm({ ...business })
  }, [business])

  useEffect(() => {
    const googleStatus = searchParams.get('google')
    if (googleStatus === 'connected') {
      toast.success('Google Calendar connected!')
      qc.invalidateQueries({ queryKey: ['business'] })
      const next = new URLSearchParams(searchParams)
      next.delete('google')
      next.set('tab', 'integrations')
      setSearchParams(next, { replace: true })
    } else if (googleStatus === 'error') {
      toast.error('Google Calendar connection was cancelled or failed.')
      const next = new URLSearchParams(searchParams)
      next.delete('google')
      next.set('tab', 'integrations')
      setSearchParams(next, { replace: true })
    }
  }, [searchParams, setSearchParams, qc])

  const isDirty = useMemo(() => {
    if (!business || !form) return false
    const fields = ['name', 'phone', 'email', 'address', 'timezone', 'hours_start', 'hours_end', 'greeting', 'knowledge_base']
    for (const f of fields) {
      if ((form[f] || '') !== (business[f] || '')) return true
    }
    const d1 = JSON.stringify(form.business_days || [])
    const d2 = JSON.stringify(business.business_days || [])
    const s1 = JSON.stringify(form.service_types || [])
    const s2 = JSON.stringify(business.service_types || [])
    return d1 !== d2 || s1 !== s2
  }, [business, form])

  const save = useMutation({
    mutationFn: (payload) => api.patch('/business', payload),
    onSuccess: (res) => {
      updateBusiness(res.data)
      setForm({ ...res.data })
      qc.invalidateQueries({ queryKey: ['business'] })
      toast.success('Settings saved!')
    },
    onError: (err) => {
      const msg = err.response?.data?.errors?.[0]?.msg || err.response?.data?.error || 'Failed to save settings'
      toast.error(msg)
    },
  })

  const validateAndSave = () => {
    const next = {}
    if (!form.name?.trim()) next.name = 'Business name is required.'
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) next.email = 'Enter a valid email address.'
    if (form.hours_start && form.hours_end && form.hours_end <= form.hours_start) {
      next.hours = 'Closing time must be after opening time.'
    }
    setErrors(next)
    if (Object.keys(next).length > 0) {
      if (next.name || next.email) setActiveTab('business')
      else if (next.hours) setActiveTab('hours')
      toast.error('Please fix the highlighted fields.')
      return
    }
    save.mutate({
      name: form.name.trim(),
      phone: form.phone || '',
      email: form.email || undefined,
      address: form.address || '',
      timezone: form.timezone || 'America/New_York',
      hours_start: form.hours_start || '08:00',
      hours_end: form.hours_end || '18:00',
      business_days: form.business_days || [],
      service_types: form.service_types || [],
      greeting: form.greeting || '',
      knowledge_base: form.knowledge_base || '',
    })
  }

  const discardChanges = () => {
    if (business) setForm({ ...business })
    setErrors({})
    toast('Changes discarded')
  }

  const connectGoogle = async () => {
    setConnectingGoogle(true)
    try {
      const { data } = await api.get('/auth/google')
      if (!data?.url) throw new Error('No OAuth URL returned')
      window.location.href = data.url
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not start Google Calendar connection.')
      setConnectingGoogle(false)
    }
  }

  const set = (key) => (e) => {
    setForm(f => ({ ...f, [key]: e.target.value }))
    if (errors[key] || errors.hours) setErrors(prev => ({ ...prev, [key]: undefined, hours: undefined }))
  }

  const toggleDay = (day) => setForm(f => ({
    ...f,
    business_days: f.business_days?.includes(day)
      ? f.business_days.filter(d => d !== day)
      : [...(f.business_days || []), day],
  }))

  const toggleService = (svc) => setForm(f => ({
    ...f,
    service_types: f.service_types?.includes(svc)
      ? f.service_types.filter(s => s !== svc)
      : [...(f.service_types || []), svc],
  }))

  const addCustomService = (e) => {
    e.preventDefault()
    const trimmed = customService.trim()
    if (!trimmed) return
    if (form.service_types?.some(s => s.toLowerCase() === trimmed.toLowerCase())) {
      toast.error('That service is already in your list.')
      return
    }
    setForm(f => ({ ...f, service_types: [...(f.service_types || []), trimmed] }))
    setCustomService('')
  }

  const allServices = useMemo(() => {
    const existing = form?.service_types || []
    return [...new Set([...DEFAULT_SERVICES, ...existing])]
  }, [form?.service_types])

  return (
    <div className="page-wrap page-narrow">
      <div className="page-heading">
        <div>
          <h1>Settings</h1>
          <p>Configure your business, AI receptionist, integrations, and workspace preferences.</p>
        </div>
        {activeTab !== 'preferences' && isDirty && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={discardChanges} disabled={save.isPending} className="btn-secondary">
              <RotateCcw size={14} /> Discard
            </button>
            <button type="button" onClick={validateAndSave} disabled={save.isPending} className="btn-primary">
              {save.isPending ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {save.isPending ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="tabs-bar" role="tablist" aria-label="Settings sections">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={`tab-btn ${activeTab === id ? 'tab-active' : ''}`}
          >
            <Icon size={15} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Preferences Tab (always works even if business query fails/loads) */}
      {activeTab === 'preferences' && (
        <div className="space-y-6">
          <div className="card space-y-4">
            <div>
              <h2 className="section-title">Appearance</h2>
              <p className="panel-subtitle">Saved automatically to this browser.</p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                { id: 'light', label: 'Light', icon: Sun },
                { id: 'dark', label: 'Dark', icon: Moon },
                { id: 'system', label: 'System', icon: Monitor },
              ].map(({ id, label, icon: Icon }) => {
                const selected = prefs.theme === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => { prefs.setTheme(id); toast.success(`Theme set to ${label}`) }}
                    className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl border text-sm font-medium transition-all ${
                      selected
                        ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-400 dark:bg-teal-500/15 dark:text-teal-300'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                    style={selected ? undefined : { borderColor: 'var(--line)', color: 'var(--ink-secondary)' }}
                  >
                    <Icon size={16} />
                    <span>{label}</span>
                  </button>
                )
              })}
            </div>

            <div className="pt-2">
              <ToggleRow
                title="Collapsed sidebar by default"
                description="Show only navigation icons on desktop to give tables more room."
                checked={prefs.sidebarCollapsed}
                onChange={(val) => { prefs.setSidebarCollapsed(val); toast.success(val ? 'Sidebar collapsed' : 'Sidebar expanded') }}
              />
              <ToggleRow
                title="Compact table rows"
                description="Reduce row padding in Calls and Leads tables to display more entries."
                checked={prefs.compactTables}
                onChange={(val) => { prefs.setCompactTables(val); toast.success(val ? 'Compact tables enabled' : 'Standard spacing restored') }}
              />
            </div>

            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium" style={{ color: 'var(--ink)' }}>Date format</p>
                <p className="text-xs" style={{ color: 'var(--muted)' }}>Used for display labels across workspace preferences.</p>
              </div>
              <select
                value={prefs.dateFormat}
                onChange={(e) => { prefs.setDateFormat(e.target.value); toast.success('Date format updated') }}
                className="input sm:w-52"
                aria-label="Date format"
              >
                <option value="MMM d, yyyy">Dec 20, 2026</option>
                <option value="dd/MM/yyyy">20/12/2026</option>
                <option value="MM/dd/yyyy">12/20/2026</option>
                <option value="yyyy-MM-dd">2026-12-20</option>
              </select>
            </div>
          </div>

          <div className="card space-y-2">
            <div className="mb-2">
              <h2 className="section-title flex items-center gap-2"><Bell size={16} /> Live Notifications</h2>
              <p className="panel-subtitle">Choose which real-time toast alerts pop up while the dashboard is open.</p>
            </div>
            <ToggleRow
              title="Incoming calls"
              description="Show an alert when a new call starts."
              checked={prefs.notifications.incomingCalls}
              onChange={(val) => prefs.setNotification('incomingCalls', val)}
            />
            <ToggleRow
              title="Missed calls"
              description="Alert immediately when a call is missed and text-back is sent."
              checked={prefs.notifications.missedCalls}
              onChange={(val) => prefs.setNotification('missedCalls', val)}
            />
            <ToggleRow
              title="New bookings"
              description="Show a confirmation alert when a customer books a visit."
              checked={prefs.notifications.newBookings}
              onChange={(val) => prefs.setNotification('newBookings', val)}
            />
            <ToggleRow
              title="Incoming SMS messages"
              description="Alert when a customer sends a text message."
              checked={prefs.notifications.newMessages}
              onChange={(val) => prefs.setNotification('newMessages', val)}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => { prefs.resetPreferences(); toast.success('Preferences reset to defaults') }}
              className="btn-secondary"
            >
              <RotateCcw size={14} /> Reset preferences to defaults
            </button>
          </div>
        </div>
      )}

      {/* Business-backed tabs */}
      {activeTab !== 'preferences' && (
        <>
          {isLoading || !form ? (
            isError ? (
              <div className="card empty-panel">
                <AlertCircle size={28} className="text-red-500" />
                <h2>Could not load business settings</h2>
                <p>Check that the backend API is reachable and try again.</p>
                <button type="button" onClick={() => refetch()} className="btn-primary">Try again</button>
              </div>
            ) : (
              <div className="card space-y-4">
                <div className="skeleton h-6 w-44" />
                <div className="form-grid">
                  <div className="skeleton h-10" />
                  <div className="skeleton h-10" />
                  <div className="skeleton h-10" />
                  <div className="skeleton h-10" />
                </div>
              </div>
            )
          ) : (
            <div className="space-y-6">
              {activeTab === 'business' && (
                <div className="card space-y-5">
                  <div>
                    <h2 className="section-title">Business Info</h2>
                    <p className="panel-subtitle">Core contact information used by your AI receptionist.</p>
                  </div>
                  <div className="form-grid">
                    <div>
                      <label htmlFor="biz-name" className="form-label">Business name *</label>
                      <input id="biz-name" value={form.name || ''} onChange={set('name')} className={`input ${errors.name ? 'input-error' : ''}`} />
                      {errors.name && <p className="form-error">{errors.name}</p>}
                    </div>
                    <div>
                      <label htmlFor="biz-phone" className="form-label">Phone</label>
                      <input id="biz-phone" value={form.phone || ''} onChange={set('phone')} className="input" placeholder="+1 555 000 0000" />
                    </div>
                    <div>
                      <label htmlFor="biz-email" className="form-label">Email</label>
                      <input id="biz-email" value={form.email || ''} onChange={set('email')} className={`input ${errors.email ? 'input-error' : ''}`} type="email" />
                      {errors.email && <p className="form-error">{errors.email}</p>}
                    </div>
                    <div>
                      <label htmlFor="biz-tz" className="form-label">Timezone</label>
                      <select id="biz-tz" value={form.timezone || 'America/New_York'} onChange={set('timezone')} className="input">
                        {TIMEZONES.map(tz => <option key={tz} value={tz}>{tz.replace('_', ' ')}</option>)}
                      </select>
                    </div>
                    <div className="form-span">
                      <label htmlFor="biz-address" className="form-label">Address</label>
                      <input id="biz-address" value={form.address || ''} onChange={set('address')} className="input" placeholder="123 Main St, City, State" />
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'hours' && (
                <>
                  <div className="card space-y-5">
                    <div>
                      <h2 className="section-title flex items-center gap-2"><Clock size={16} /> Business Hours</h2>
                      <p className="panel-subtitle">Set when your team accepts scheduled visits.</p>
                    </div>
                    <div className="form-grid">
                      <div>
                        <label htmlFor="biz-open" className="form-label">Open</label>
                        <input id="biz-open" type="time" value={form.hours_start || '08:00'} onChange={set('hours_start')} className="input" />
                      </div>
                      <div>
                        <label htmlFor="biz-close" className="form-label">Close</label>
                        <input id="biz-close" type="time" value={form.hours_end || '18:00'} onChange={set('hours_end')} className={`input ${errors.hours ? 'input-error' : ''}`} />
                      </div>
                    </div>
                    {errors.hours && <p className="form-error -mt-2">{errors.hours}</p>}
                    <div>
                      <span className="form-label">Working days</span>
                      <div className="flex gap-2 flex-wrap">
                        {DAYS.map(day => {
                          const active = form.business_days?.includes(day)
                          return (
                            <button
                              key={day}
                              type="button"
                              aria-pressed={Boolean(active)}
                              onClick={() => toggleDay(day)}
                              className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-colors ${
                                active
                                  ? 'bg-teal-600 text-white border-teal-600 dark:bg-teal-500 dark:text-slate-950 dark:border-teal-500'
                                  : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                              }`}
                              style={active ? undefined : { borderColor: 'var(--line)', color: 'var(--ink-secondary)' }}
                            >
                              {day}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="card space-y-4">
                    <div>
                      <h2 className="section-title flex items-center gap-2"><Wrench size={16} /> Services Offered</h2>
                      <p className="panel-subtitle">Toggle built-in services or add custom ones.</p>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      {allServices.map(svc => {
                        const active = form.service_types?.includes(svc)
                        return (
                          <button
                            key={svc}
                            type="button"
                            aria-pressed={Boolean(active)}
                            onClick={() => toggleService(svc)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-medium border transition-colors ${
                              active
                                ? 'bg-teal-600 text-white border-teal-600 dark:bg-teal-500 dark:text-slate-950 dark:border-teal-500'
                                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                            style={active ? undefined : { borderColor: 'var(--line)', color: 'var(--ink-secondary)' }}
                          >
                            {svc}
                            {active && !DEFAULT_SERVICES.includes(svc) && <X size={13} />}
                          </button>
                        )
                      })}
                    </div>
                    <form onSubmit={addCustomService} className="flex gap-2 pt-2">
                      <input
                        value={customService}
                        onChange={e => setCustomService(e.target.value)}
                        className="input max-w-xs"
                        placeholder="Add custom service…"
                        aria-label="Custom service name"
                      />
                      <button type="submit" className="btn-secondary">
                        <Plus size={15} /> Add
                      </button>
                    </form>
                  </div>
                </>
              )}

              {activeTab === 'ai' && (
                <div className="card space-y-5">
                  <div>
                    <h2 className="section-title flex items-center gap-2"><MessageSquare size={16} /> AI Configuration</h2>
                    <p className="panel-subtitle">Shape how your receptionist greets callers and answers questions.</p>
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <label htmlFor="ai-greeting" className="form-label">Custom greeting</label>
                      <span className="text-[11px]" style={{ color: 'var(--muted)' }}>{(form.greeting || '').length}/1000</span>
                    </div>
                    <input
                      id="ai-greeting"
                      value={form.greeting || ''}
                      onChange={set('greeting')}
                      maxLength={1000}
                      className="input"
                      placeholder={`Thank you for calling ${form.name || 'our business'}! How can I help you today?`}
                    />
                    <p className="form-hint">The first thing the AI says when answering a call.</p>
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <label htmlFor="ai-kb" className="form-label">Knowledge base</label>
                      <span className="text-[11px]" style={{ color: 'var(--muted)' }}>{(form.knowledge_base || '').length}/10000</span>
                    </div>
                    <textarea
                      id="ai-kb"
                      value={form.knowledge_base || ''}
                      onChange={set('knowledge_base')}
                      maxLength={10000}
                      className="input min-h-[180px] resize-y"
                      placeholder={`Enter info your AI should know:\n- Service area: We cover XYZ County\n- Emergency fee: $150 after hours\n- We do NOT work on oil boilers\n- Parking: street parking available`}
                    />
                    <p className="form-hint">Plain text — FAQs, pricing, service area, policies. The AI references this when answering calls.</p>
                  </div>
                </div>
              )}

              {activeTab === 'integrations' && (
                <div className="card space-y-4">
                  <div>
                    <h2 className="section-title flex items-center gap-2"><Calendar size={16} /> Google Calendar</h2>
                    <p className="panel-subtitle">Sync bookings and check real-time availability automatically.</p>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border" style={{ borderColor: 'var(--line)', background: 'var(--surface-subtle)' }}>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>Google Calendar Sync</p>
                        {business?.google_connected ? (
                          <span className="badge-green"><CheckCircle2 size={12} /> Connected</span>
                        ) : (
                          <span className="badge-gray">Not connected</span>
                        )}
                      </div>
                      <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
                        Uses your Google account OAuth connection. Safe and revocable anytime.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={connectGoogle}
                      disabled={connectingGoogle}
                      className={business?.google_connected ? 'btn-secondary flex-shrink-0' : 'btn-primary flex-shrink-0'}
                    >
                      {connectingGoogle ? <Loader2 size={15} className="animate-spin" /> : <Link2 size={15} />}
                      {connectingGoogle ? 'Redirecting…' : business?.google_connected ? 'Reconnect' : 'Connect Google'}
                    </button>
                  </div>
                </div>
              )}

              {activeTab !== 'integrations' && (
                <div className="flex items-center justify-between gap-3 pt-2">
                  <span className="text-xs" style={{ color: 'var(--muted)' }}>
                    {isDirty ? 'You have unsaved changes.' : 'All business settings are up to date.'}
                  </span>
                  <div className="flex items-center gap-2">
                    {isDirty && (
                      <button type="button" onClick={discardChanges} disabled={save.isPending} className="btn-secondary">
                        Discard
                      </button>
                    )}
                    <button type="button" onClick={validateAndSave} disabled={save.isPending || !isDirty} className="btn-primary px-6">
                      {save.isPending ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                      {save.isPending ? 'Saving…' : 'Save settings'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
