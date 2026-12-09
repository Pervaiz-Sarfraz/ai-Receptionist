import { useState } from 'react'
import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarDays, Plus, Bell, CheckCircle, X, Clock, AlertTriangle, MapPin } from 'lucide-react'
import { format } from 'date-fns'
import api from '../lib/api'
import toast from 'react-hot-toast'

const STATUS_COLORS = {
  confirmed: 'badge-green', pending: 'badge-yellow', in_progress: 'badge-blue',
  completed: 'badge-gray', cancelled: 'badge-red', no_show: 'badge-red',
}
const EMPTY_BOOKING = { lead_id: '', service_type: '', scheduled_at: '', duration_min: 60, address: '', urgency: 'normal', description: '' }

function initialSchedule() {
  const date = new Date(Date.now() + 60 * 60 * 1000)
  date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15, 0, 0)
  const pad = value => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export default function BookingsPage() {
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [showCreate, setShowCreate] = useState(false)
  const [newBooking, setNewBooking] = useState(EMPTY_BOOKING)
  const [searchParams, setSearchParams] = useSearchParams()
  const qc = useQueryClient()

  useEffect(() => {
    if (searchParams.get('create') !== '1') return
    setNewBooking({ ...EMPTY_BOOKING, scheduled_at: initialSchedule() })
    setShowCreate(true)
    const next = new URLSearchParams(searchParams)
    next.delete('create')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  const { data, isLoading } = useQuery({
    queryKey: ['bookings', page, status],
    queryFn: () => api.get(`/bookings?page=${page}&limit=20${status ? `&status=${status}` : ''}`).then(r => r.data),
    keepPreviousData: true,
  })
  const { data: leadData, isLoading: leadsLoading } = useQuery({
    queryKey: ['booking-lead-options'],
    queryFn: () => api.get('/leads?page=1&limit=100').then(r => r.data),
    enabled: showCreate,
  })
  const { data: business } = useQuery({
    queryKey: ['business'],
    queryFn: () => api.get('/business').then(r => r.data),
    enabled: showCreate,
  })

  const updateBooking = useMutation({
    mutationFn: ({ id, ...updates }) => api.patch(`/bookings/${id}`, updates),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['bookings'] }); qc.invalidateQueries({ queryKey: ['dashboard'] }); toast.success('Booking updated') },
    onError: () => toast.error('Could not update booking'),
  })
  const sendReminder = useMutation({
    mutationFn: id => api.post(`/bookings/${id}/remind`),
    onSuccess: () => toast.success('Reminder sent'),
    onError: err => toast.error(err.response?.data?.error || 'Could not send reminder'),
  })
  const createBooking = useMutation({
    mutationFn: form => api.post('/bookings', {
      ...form,
      scheduled_at: new Date(form.scheduled_at).toISOString(),
      duration_min: Number(form.duration_min),
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bookings'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      qc.invalidateQueries({ queryKey: ['calendar-events'] })
      setShowCreate(false)
      setNewBooking(EMPTY_BOOKING)
      toast.success('Booking created')
    },
    onError: err => toast.error(err.response?.data?.error || 'Could not create booking'),
  })

  const bookings = data?.bookings || []
  const leads = leadData?.leads || []
  const total = data?.total || 0

  const openCreate = () => {
    setNewBooking({ ...EMPTY_BOOKING, scheduled_at: initialSchedule(), service_type: business?.service_types?.[0] || '' })
    setShowCreate(true)
  }

  const updateField = (key, value) => setNewBooking(current => ({ ...current, [key]: value }))
  const selectLead = leadId => {
    const lead = leads.find(item => item.id === leadId)
    setNewBooking(current => ({ ...current, lead_id: leadId, address: current.address || lead?.address || '' }))
  }

  return (
    <div className="page-wrap">
      <div className="page-heading">
        <div>
          <h1>Bookings</h1>
          <p>{total} appointments · Keep every service visit on schedule.</p>
        </div>
        <button className="btn-primary flex items-center gap-2" onClick={openCreate}><Plus size={17} /> New booking</button>
      </div>

      <div className="booking-toolbar">
        <span className="booking-summary"><CalendarDays size={15} /> {status ? `${status.replaceAll('_', ' ')} appointments` : 'All appointments'}</span>
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1) }} className="input status-select" aria-label="Filter bookings by status">
          <option value="">All statuses</option>
          {['pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show'].map(s => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}
        </select>
      </div>

      <div className="booking-list">
        {isLoading && [...Array(4)].map((_, i) => <div key={i} className="booking-skeleton animate-pulse" />)}
        {!isLoading && bookings.map(b => (
          <article key={b.id} className="booking-card">
            <span className={`booking-priority urgency-${b.urgency || 'normal'}`} />
            <div className="booking-main">
              <div className="booking-title-row">
                <h2>{b.leads?.name || b.leads?.phone || 'Customer'}</h2>
                <span className={STATUS_COLORS[b.status] || 'badge-gray'}>{String(b.status).replaceAll('_', ' ')}</span>
                {b.urgency === 'emergency' && <span className="booking-alert"><AlertTriangle size={13} /> Emergency</span>}
                {b.urgency === 'urgent' && <span className="booking-alert booking-alert-urgent"><Clock size={13} /> Urgent</span>}
              </div>
              <p className="booking-service">{b.service_type || 'Service visit'}</p>
              {b.description && <p className="booking-description">{b.description}</p>}
              <div className="booking-metadata">
                <span><Clock size={13} />{format(new Date(b.scheduled_at), 'EEE, MMM d · h:mm a')}</span>
                <span>{b.duration_min || 60} min</span>
                {b.address && <span><MapPin size={13} />{b.address}</span>}
                {b.estimated_cost && <span>${b.estimated_cost}</span>}
              </div>
            </div>
            <div className="booking-actions">
              {['confirmed', 'pending'].includes(b.status) && <>
                <button onClick={() => sendReminder.mutate(b.id)} disabled={sendReminder.isPending} className="booking-action" title="Send reminder" aria-label={`Send reminder to ${b.leads?.name || b.leads?.phone}`}><Bell size={16} /></button>
                <button onClick={() => updateBooking.mutate({ id: b.id, status: 'completed' })} disabled={updateBooking.isPending} className="booking-action action-complete" title="Mark complete" aria-label="Mark booking complete"><CheckCircle size={16} /></button>
                <button onClick={() => updateBooking.mutate({ id: b.id, status: 'cancelled' })} disabled={updateBooking.isPending} className="booking-action action-cancel" title="Cancel booking" aria-label="Cancel booking"><X size={16} /></button>
              </>}
              {b.status === 'in_progress' && <button onClick={() => updateBooking.mutate({ id: b.id, status: 'completed' })} className="btn-primary text-xs" disabled={updateBooking.isPending}>Complete</button>}
            </div>
          </article>
        ))}
        {!isLoading && bookings.length === 0 && (
          <div className="card empty-panel">
            <CalendarDays size={30} />
            <h2>{status ? 'No bookings in this status' : 'No bookings yet'}</h2>
            <p>Create a visit for a customer and we’ll check the time against your availability.</p>
            <button onClick={openCreate} className="btn-primary mt-2 flex items-center gap-2"><Plus size={16} /> New booking</button>
          </div>
        )}
      </div>

      {total > 20 && (
        <div className="table-pagination">
          <p>Page {page} of {Math.ceil(total / 20)}</p>
          <div className="flex gap-2">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="btn-secondary text-sm">Previous</button>
            <button onClick={() => setPage(p => p + 1)} disabled={page >= Math.ceil(total / 20)} className="btn-secondary text-sm">Next</button>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setShowCreate(false) }}>
          <section className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="create-booking-title">
            <div className="modal-header">
              <div><h2 id="create-booking-title">Schedule a service visit</h2><p>Choose a customer and time. Availability is checked before saving.</p></div>
              <button className="icon-button" onClick={() => setShowCreate(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <form className="modal-body" onSubmit={e => { e.preventDefault(); createBooking.mutate(newBooking) }}>
              <div className="form-grid">
                <label className="form-span"><span className="form-label">Customer *</span>
                  <select className="input" required value={newBooking.lead_id} onChange={e => selectLead(e.target.value)} disabled={leadsLoading}>
                    <option value="">{leadsLoading ? 'Loading customers…' : 'Choose a customer'}</option>
                    {leads.map(lead => <option key={lead.id} value={lead.id}>{lead.name ? `${lead.name} · ${lead.phone}` : lead.phone}</option>)}
                  </select>
                  {!leadsLoading && !leads.length && <span className="form-hint">Add a <Link to="/leads" className="font-semibold text-brand-600 hover:underline">customer lead</Link> before scheduling a visit.</span>}
                </label>
                <label><span className="form-label">Service *</span>
                  {business?.service_types?.length ? <select className="input" required value={newBooking.service_type} onChange={e => updateField('service_type', e.target.value)}><option value="">Choose service</option>{business.service_types.map(service => <option key={service} value={service}>{service}</option>)}</select>
                    : <input className="input" required value={newBooking.service_type} onChange={e => updateField('service_type', e.target.value)} placeholder="e.g. Plumbing repair" />}
                </label>
                <label><span className="form-label">Urgency</span><select className="input" value={newBooking.urgency} onChange={e => updateField('urgency', e.target.value)}><option value="normal">Normal</option><option value="scheduled">Scheduled</option><option value="urgent">Urgent</option><option value="emergency">Emergency</option></select></label>
                <label><span className="form-label">Date and time *</span><input className="input" type="datetime-local" required value={newBooking.scheduled_at} onChange={e => updateField('scheduled_at', e.target.value)} /></label>
                <label><span className="form-label">Visit length</span><select className="input" value={newBooking.duration_min} onChange={e => updateField('duration_min', e.target.value)}>{[30, 60, 90, 120, 180, 240].map(minutes => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select></label>
                <label className="form-span"><span className="form-label">Service address *</span><input className="input" required value={newBooking.address} onChange={e => updateField('address', e.target.value)} placeholder="Street, city, ZIP code" /></label>
                <label className="form-span"><span className="form-label">Job notes</span><textarea className="input min-h-[84px] resize-y" value={newBooking.description} onChange={e => updateField('description', e.target.value)} placeholder="What should the technician know?" /></label>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
                <button type="submit" className="btn-primary flex items-center gap-2" disabled={createBooking.isPending || !leads.length}><CalendarDays size={16} />{createBooking.isPending ? 'Checking time…' : 'Create booking'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
