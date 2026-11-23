import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Plus, Bell, CheckCircle, X, Clock, AlertTriangle } from 'lucide-react'
import { format } from 'date-fns'
import api from '../lib/api'
import toast from 'react-hot-toast'

const STATUS_COLORS = {
  confirmed: 'badge-green', pending: 'badge-yellow',
  in_progress: 'badge-blue', completed: 'badge-gray',
  cancelled: 'badge-red', no_show: 'badge-red',
}

const URGENCY_ICON = {
  emergency: <AlertTriangle size={12} className="text-red-500" />,
  urgent: <Clock size={12} className="text-amber-500" />,
  normal: null,
  scheduled: null,
}

export default function BookingsPage() {
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const qc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['bookings', page, status],
    queryFn: () => api.get(`/bookings?page=${page}&limit=20${status ? `&status=${status}` : ''}`).then(r => r.data),
    keepPreviousData: true,
  })

  const updateBooking = useMutation({
    mutationFn: ({ id, ...updates }) => api.patch(`/bookings/${id}`, updates),
    onSuccess: () => { qc.invalidateQueries(['bookings']); toast.success('Booking updated') },
  })

  const sendReminder = useMutation({
    mutationFn: (id) => api.post(`/bookings/${id}/remind`),
    onSuccess: () => toast.success('Reminder sent!'),
    onError: () => toast.error('Failed to send reminder'),
  })

  const bookings = data?.bookings || []
  const total = data?.total || 0

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Bookings</h1>
          <p className="text-sm text-gray-400 mt-0.5">{total} appointments</p>
        </div>
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1) }} className="input w-44">
          <option value="">All statuses</option>
          {['pending','confirmed','in_progress','completed','cancelled','no_show'].map(s => (
            <option key={s} value={s}>{s.replace('_', ' ')}</option>
          ))}
        </select>
      </div>

      <div className="space-y-3">
        {isLoading && [...Array(4)].map((_, i) => (
          <div key={i} className="card animate-pulse h-24" />
        ))}

        {!isLoading && bookings.map(b => (
          <div key={b.id} className="card hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-4 flex-1 min-w-0">
                {/* Urgency dot */}
                <div className={`mt-1 w-3 h-3 rounded-full flex-shrink-0 ${
                  b.urgency === 'emergency' ? 'bg-red-500' :
                  b.urgency === 'urgent' ? 'bg-amber-500' : 'bg-emerald-500'
                }`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-gray-900">{b.leads?.name || b.leads?.phone}</p>
                    <span className={STATUS_COLORS[b.status] || 'badge-gray'}>{b.status}</span>
                    {URGENCY_ICON[b.urgency]}
                  </div>
                  <p className="text-sm text-gray-600 mt-0.5">{b.service_type} · {b.address}</p>
                  {b.description && <p className="text-xs text-gray-400 mt-1 truncate">{b.description}</p>}
                  <div className="flex items-center gap-4 mt-2 text-xs text-gray-400">
                    <span className="flex items-center gap-1"><Clock size={11} />{format(new Date(b.scheduled_at), 'EEE MMM d, h:mm a')}</span>
                    <span>{b.duration_min || 60} min</span>
                    {b.estimated_cost && <span>\${b.estimated_cost}</span>}
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 flex-shrink-0">
                {['confirmed', 'pending'].includes(b.status) && (
                  <>
                    <button onClick={() => sendReminder.mutate(b.id)}
                      className="p-2 rounded-lg text-gray-400 hover:text-brand-600 hover:bg-brand-50 transition-colors" title="Send reminder">
                      <Bell size={16} />
                    </button>
                    <button onClick={() => updateBooking.mutate({ id: b.id, status: 'completed' })}
                      className="p-2 rounded-lg text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 transition-colors" title="Mark complete">
                      <CheckCircle size={16} />
                    </button>
                    <button onClick={() => updateBooking.mutate({ id: b.id, status: 'cancelled' })}
                      className="p-2 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors" title="Cancel">
                      <X size={16} />
                    </button>
                  </>
                )}
                {b.status === 'in_progress' && (
                  <button onClick={() => updateBooking.mutate({ id: b.id, status: 'completed' })}
                    className="btn-primary text-xs py-1.5 px-3">Complete</button>
                )}
              </div>
            </div>
          </div>
        ))}

        {!isLoading && bookings.length === 0 && (
          <div className="card text-center py-16 text-gray-400">
            <CalendarDays size={40} className="mx-auto mb-3 opacity-30" />
            <p>No bookings found</p>
          </div>
        )}
      </div>

      {total > 20 && (
        <div className="flex justify-center gap-2 mt-6">
          <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="btn-secondary">Prev</button>
          <span className="px-4 py-2 text-sm text-gray-500">Page {page}</span>
          <button onClick={() => setPage(p => p + 1)} disabled={page >= Math.ceil(total / 20)} className="btn-secondary">Next</button>
        </div>
      )}
    </div>
  )
}
