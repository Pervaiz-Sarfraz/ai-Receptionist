import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import {
  CalendarDays, Plus, Bell, CheckCircle, X, Clock,
  AlertTriangle, MapPin, Phone, MessageSquare,
} from 'lucide-react'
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
  const [selectedBooking, setSelectedBooking] = useState(null)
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

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setShowCreate(false)
        closeDetail()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const { data, isLoading } = useQuery({
    queryKey: ['bookings', page, status],
    queryFn: () => api.get(`/bookings?page=${page}&limit=20${status ? `&status=${status}` : ''}`).then(r => r.data),
    placeholderData: (prev) => prev,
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

  const bookings = data?.bookings || []
  const leads = leadData?.leads || []
  const total = data?.total || 0

  // Deep-link highlight
  useEffect(() => {
    const hl = searchParams.get('highlight')
    if (!hl || !bookings.length) return
    const match = bookings.find(b => b.id === hl)
    if (match) setSelectedBooking(match)
  }, [searchParams, bookings])

  const closeDetail = () => {
    setSelectedBooking(null)
    if (searchParams.has('highlight')) {
      const next = new URLSearchParams(searchParams)
      next.delete('highlight')
      setSearchParams(next, { replace: true })
    }
  }

  const updateBooking = useMutation({
    mutationFn: ({ id, ...updates }) => api.patch(`/bookings/${id}`, updates),
    onSuccess: (res, vars) => {
      qc.invalidateQueries({ queryKey: ['bookings'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      if (selectedBooking?.id === vars.id) {
        setSelectedBooking(prev => ({ ...prev, ...vars }))
      }
      toast.success('Booking updated')
    },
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
          <p>{total} appointments · Click any card to view details.</p>
        </div>
        <button className="btn-primary" onClick={openCreate}><Plus size={16} /> New booking</button>
      </div>

      <div className="booking-toolbar">
        <span className="booking-summary"><CalendarDays size={15} /> {status ? `${status.replaceAll('_', ' ')} appointments` : 'All appointments'}</span>
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1) }} className="input status-select" aria-label="Filter bookings by status">
          <option value="">All statuses</option>
          {['pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show'].map(s => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}
        </select>
      </div>

      <div className="booking-list">
        {isLoading && [...Array(4)].map((_, i) => <div key={i} className="booking-skeleton skeleton" />)}
        {!isLoading && bookings.map(b => (
          <article
            key={b.id}
            className="booking-card"
            onClick={() => setSelectedBooking(b)}
            tabIndex={0}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedBooking(b) } }}
          >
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
            <div className="booking-actions" onClick={e => e.stopPropagation()}>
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
            <button onClick={openCreate} className="btn-primary"><Plus size={16} /> New booking</button>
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

      {/* Booking Detail Drawer */}
      {selectedBooking && (
        <div className="drawer-backdrop" onClick={closeDetail}>
          <div className="drawer-panel" role="dialog" aria-modal="true" aria-label="Booking details" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: 'var(--line)' }}>
              <div>
                <h2 className="text-lg font-semibold" style={{ color: 'var(--ink)' }}>
                  {selectedBooking.leads?.name || selectedBooking.leads?.phone || 'Booking Details'}
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                  {selectedBooking.service_type || 'Service visit'}
                </p>
              </div>
              <button className="icon-button" onClick={closeDetail} aria-label="Close booking details"><X size={18} /></button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="rounded-xl border p-4 space-y-3" style={{ borderColor: 'var(--line)', background: 'var(--surface-subtle)' }}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>Status</span>
                  <span className={STATUS_COLORS[selectedBooking.status] || 'badge-gray'}>{String(selectedBooking.status).replaceAll('_', ' ')}</span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm pt-1">
                  <div>
                    <p className="text-xs" style={{ color: 'var(--muted)' }}>Scheduled</p>
                    <p className="font-medium mt-0.5" style={{ color: 'var(--ink)' }}>{format(new Date(selectedBooking.scheduled_at), 'EEE, MMM d · h:mm a')}</p>
                  </div>
                  <div>
                    <p className="text-xs" style={{ color: 'var(--muted)' }}>Duration</p>
                    <p className="font-medium mt-0.5" style={{ color: 'var(--ink)' }}>{selectedBooking.duration_min || 60} min</p>
                  </div>
                  <div>
                    <p className="text-xs" style={{ color: 'var(--muted)' }}>Urgency</p>
                    <p className="font-medium capitalize mt-0.5" style={{ color: 'var(--ink)' }}>{selectedBooking.urgency || 'normal'}</p>
                  </div>
                  {selectedBooking.estimated_cost && (
                    <div>
                      <p className="text-xs" style={{ color: 'var(--muted)' }}>Estimated cost</p>
                      <p className="font-medium mt-0.5" style={{ color: 'var(--ink)' }}>${selectedBooking.estimated_cost}</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2.5 text-sm">
                <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>Customer &amp; location</h3>
                {selectedBooking.leads?.phone && (
                  <div className="flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                    <Phone size={15} style={{ color: 'var(--muted)' }} />
                    <a href={`tel:${selectedBooking.leads.phone}`} className="hover:underline">{selectedBooking.leads.phone}</a>
                  </div>
                )}
                <div className="flex items-start gap-2" style={{ color: 'var(--ink)' }}>
                  <MapPin size={15} className="mt-0.5" style={{ color: 'var(--muted)' }} />
                  <span>{selectedBooking.address || 'No address saved'}</span>
                </div>
              </div>

              {selectedBooking.description && (
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'var(--muted)' }}>Job notes</h3>
                  <p className="text-sm leading-relaxed rounded-xl border p-3.5" style={{ borderColor: 'var(--line)', color: 'var(--ink-secondary)' }}>
                    {selectedBooking.description}
                  </p>
                </div>
              )}

              <div className="space-y-2 pt-2">
                {['confirmed', 'pending'].includes(selectedBooking.status) && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => sendReminder.mutate(selectedBooking.id)}
                      disabled={sendReminder.isPending}
                      className="btn-secondary"
                    >
                      <Bell size={15} /> Send reminder
                    </button>
                    <button
                      onClick={() => updateBooking.mutate({ id: selectedBooking.id, status: 'completed' })}
                      disabled={updateBooking.isPending}
                      className="btn-primary"
                    >
                      <CheckCircle size={15} /> Mark complete
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Link to="/messages" className="btn-secondary">
                    <MessageSquare size={15} /> Open messages
                  </Link>
                  {['confirmed', 'pending'].includes(selectedBooking.status) && (
                    <button
                      onClick={() => updateBooking.mutate({ id: selectedBooking.id, status: 'cancelled' })}
                      disabled={updateBooking.isPending}
                      className="btn-danger"
                    >
                      <X size={15} /> Cancel visit
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Booking Modal */}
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
                  {!leadsLoading && !leads.length && (
                    <span className="form-hint">Add a <Link to="/leads" className="font-semibold hover:underline" style={{ color: 'var(--accent)' }}>customer lead</Link> before scheduling a visit.</span>
                  )}
                </label>
                <label><span className="form-label">Service *</span>
                  {business?.service_types?.length ? (
                    <select className="input" required value={newBooking.service_type} onChange={e => updateField('service_type', e.target.value)}>
                      <option value="">Choose service</option>
                      {business.service_types.map(service => <option key={service} value={service}>{service}</option>)}
                    </select>
                  ) : (
                    <input className="input" required value={newBooking.service_type} onChange={e => updateField('service_type', e.target.value)} placeholder="e.g. Plumbing repair" />
                  )}
                </label>
                <label><span className="form-label">Urgency</span><select className="input" value={newBooking.urgency} onChange={e => updateField('urgency', e.target.value)}><option value="normal">Normal</option><option value="scheduled">Scheduled</option><option value="urgent">Urgent</option><option value="emergency">Emergency</option></select></label>
                <label><span className="form-label">Date and time *</span><input className="input" type="datetime-local" required value={newBooking.scheduled_at} onChange={e => updateField('scheduled_at', e.target.value)} /></label>
                <label><span className="form-label">Visit length</span><select className="input" value={newBooking.duration_min} onChange={e => updateField('duration_min', e.target.value)}>{[30, 60, 90, 120, 180, 240].map(minutes => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select></label>
                <label className="form-span"><span className="form-label">Service address *</span><input className="input" required value={newBooking.address} onChange={e => updateField('address', e.target.value)} placeholder="Street, city, ZIP code" /></label>
                <label className="form-span"><span className="form-label">Job notes</span><textarea className="input min-h-[84px] resize-y" value={newBooking.description} onChange={e => updateField('description', e.target.value)} placeholder="What should the technician know?" /></label>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={createBooking.isPending || !leads.length}>
                  <CalendarDays size={16} />{createBooking.isPending ? 'Checking time…' : 'Create booking'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
