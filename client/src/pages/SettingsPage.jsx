import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Settings, Save, Link2, Clock, Calendar, Wrench, MessageSquare, Loader2 } from 'lucide-react'
import api from '../lib/api'
import { useAuthStore } from '../stores/authStore'
import toast from 'react-hot-toast'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const SERVICES = ['Plumbing', 'HVAC', 'Electrical', 'Cleaning', 'Moving', 'Landscaping', 'Painting', 'General Repair']

export default function SettingsPage() {
  const { business: authBusiness, updateBusiness } = useAuthStore()
  const qc = useQueryClient()

  const { data: business, isLoading } = useQuery({
    queryKey: ['business'],
    queryFn: () => api.get('/business').then(r => r.data),
  })

  const [form, setForm] = useState(null)
  useEffect(() => { if (business) setForm({ ...business }) }, [business])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const googleStatus = params.get('google')
    if (googleStatus === 'connected') {
      toast.success('✅ Google Calendar connected!')
      qc.invalidateQueries(['business'])
      window.history.replaceState({}, '', '/settings')
    } else if (googleStatus === 'error') {
      toast.error('❌ Google Calendar connection was cancelled or failed.')
      window.history.replaceState({}, '', '/settings')
    }
  }, [qc])

  const save = useMutation({
    mutationFn: (data) => api.patch('/business', data),
    onSuccess: (res) => {
      updateBusiness(res.data)
      qc.invalidateQueries(['business'])
      toast.success('Settings saved!')
    },
    onError: () => toast.error('Failed to save settings'),
  })

  const connectGoogle = async () => {
    const { data } = await api.get('/auth/google')
    window.location.href = data.url
  }

  if (isLoading || !form) return (
    <div className="p-8 flex items-center justify-center">
      <Loader2 size={32} className="animate-spin text-brand-500" />
    </div>
  )

  const set = (key) => (e) => setForm(f => ({ ...f, [key]: e.target.value }))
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

  return (
    <div className="page-wrap page-narrow settings-wrap">
      <div className="page-heading">
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-sm text-gray-400 mt-0.5">Configure your AI receptionist</p>
      </div>

      <div className="space-y-6">
        {/* Business Info */}
        <div className="card">
          <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2"><Settings size={16} /> Business Info</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Business name</label>
              <input value={form.name || ''} onChange={set('name')} className="input" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
              <input value={form.phone || ''} onChange={set('phone')} className="input" placeholder="+1 555 000 0000" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input value={form.email || ''} onChange={set('email')} className="input" type="email" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Timezone</label>
              <select value={form.timezone || 'America/New_York'} onChange={set('timezone')} className="input">
                {['America/New_York','America/Chicago','America/Denver','America/Los_Angeles','America/Phoenix','Europe/London','Asia/Karachi'].map(tz => (
                  <option key={tz} value={tz}>{tz}</option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-700 mb-1">Address</label>
              <input value={form.address || ''} onChange={set('address')} className="input" />
            </div>
          </div>
        </div>

        {/* Business Hours */}
        <div className="card">
          <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2"><Clock size={16} /> Business Hours</h2>
          <div className="flex gap-4 mb-4">
            <div className="flex-1">
              <label className="block text-sm font-medium text-gray-700 mb-1">Open</label>
              <input type="time" value={form.hours_start || '08:00'} onChange={set('hours_start')} className="input" />
            </div>
            <div className="flex-1">
              <label className="block text-sm font-medium text-gray-700 mb-1">Close</label>
              <input type="time" value={form.hours_end || '18:00'} onChange={set('hours_end')} className="input" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Working days</label>
            <div className="flex gap-2 flex-wrap">
              {DAYS.map(day => (
                <button key={day} type="button" onClick={() => toggleDay(day)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    form.business_days?.includes(day)
                      ? 'bg-brand-600 text-white'
                      : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                  }`}>{day}</button>
              ))}
            </div>
          </div>
        </div>

        {/* Services */}
        <div className="card">
          <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2"><Wrench size={16} /> Services Offered</h2>
          <div className="flex gap-2 flex-wrap">
            {SERVICES.map(svc => (
              <button key={svc} type="button" onClick={() => toggleService(svc)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  form.service_types?.includes(svc)
                    ? 'bg-brand-600 text-white'
                    : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                }`}>{svc}</button>
            ))}
          </div>
        </div>

        {/* AI Greeting & Knowledge Base */}
        <div className="card">
          <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2"><MessageSquare size={16} /> AI Configuration</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Custom greeting</label>
              <input value={form.greeting || ''} onChange={set('greeting')} className="input"
                placeholder={`Thank you for calling ${form.name}! How can I help you today?`} />
              <p className="text-xs text-gray-400 mt-1">The first thing the AI says when answering a call</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Knowledge base</label>
              <textarea value={form.knowledge_base || ''} onChange={set('knowledge_base')} className="input min-h-[140px] resize-y"
                placeholder={`Enter info your AI should know:\n- Service area: We cover XYZ County\n- Emergency fee: $150 after hours\n- We do NOT work on oil boilers\n- Parking: street parking available`} />
              <p className="text-xs text-gray-400 mt-1">Plain text — FAQs, pricing, service area, policies. The AI references this when answering questions.</p>
            </div>
          </div>
        </div>

        {/* Google Calendar */}
        <div className="card">
          <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2"><Calendar size={16} /> Google Calendar</h2>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600">Connect your Google Calendar to sync bookings and check availability automatically.</p>
              <p className="text-xs text-gray-400 mt-1">Free — uses your existing Google account</p>
            </div>
            <button onClick={connectGoogle} className="btn-secondary flex items-center gap-2 flex-shrink-0">
              <Link2 size={15} />
              {business?.google_connected ? 'Reconnect' : 'Connect'}
            </button>
          </div>
          {business?.google_connected && (
            <p className="mt-2 text-sm text-emerald-600">✅ Google Calendar connected</p>
          )}
        </div>

        {/* Save */}
        <div className="flex justify-end">
          <button onClick={() => save.mutate(form)} disabled={save.isPending} className="btn-primary flex items-center gap-2 px-6">
            {save.isPending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            {save.isPending ? 'Saving…' : 'Save settings'}
          </button>
        </div>
      </div>
    </div>
  )
}
