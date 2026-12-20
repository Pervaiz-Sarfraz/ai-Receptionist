import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, isToday, addMonths, subMonths } from 'date-fns'
import { CalendarDays, ChevronLeft, ChevronRight, X, Clock, MapPin, ArrowRight } from 'lucide-react'
import api from '../lib/api'

export default function CalendarPage() {
  const [current, setCurrent] = useState(new Date())
  const [selectedEvent, setSelectedEvent] = useState(null)

  useEffect(() => {
    if (!selectedEvent) return
    const onKey = (e) => { if (e.key === 'Escape') setSelectedEvent(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedEvent])

  const start = startOfMonth(current)
  const end = endOfMonth(current)
  const days = eachDayOfInterval({ start, end })

  const { data, isLoading } = useQuery({
    queryKey: ['calendar-events', format(start, 'yyyy-MM')],
    queryFn: () => api.get(`/calendar/events?start=${start.toISOString()}&end=${end.toISOString()}`).then(r => r.data),
  })

  const events = data?.events || []
  const getEventsForDay = (day) => events.filter(e => isSameDay(new Date(e.start), day))

  return (
    <div className="page-wrap">
      <div className="page-heading">
        <div>
          <h1>Calendar</h1>
          <p>Bookings and connected calendar events. Click any event for details.</p>
        </div>
        <div className="calendar-heading-actions">
          <Link to="/bookings?create=1" className="btn-primary"><CalendarDays size={16} /> New booking</Link>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setCurrent(new Date())} className="btn-secondary text-xs py-2 px-3">Today</button>
            <button type="button" onClick={() => setCurrent(d => subMonths(d, 1))} className="icon-button" aria-label="Previous month"><ChevronLeft size={17} /></button>
            <h2 className="calendar-month-title">{format(current, 'MMMM yyyy')}</h2>
            <button type="button" onClick={() => setCurrent(d => addMonths(d, 1))} className="icon-button" aria-label="Next month"><ChevronRight size={17} /></button>
          </div>
        </div>
      </div>

      <div className="calendar-scroll">
        <div className="card calendar-board p-0 overflow-hidden">
          {/* Day headers */}
          <div className="grid grid-cols-7 border-b" style={{ background: 'var(--surface-subtle)', borderColor: 'var(--line)' }}>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
              <div key={d} className="py-3 text-center text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>{d}</div>
            ))}
          </div>

          {/* Weeks */}
          <div className={`grid grid-cols-7 ${isLoading ? 'opacity-60' : ''}`}>
            {[...Array(start.getDay())].map((_, i) => (
              <div
                key={`empty-${i}`}
                className="min-h-[104px] border-b border-r"
                style={{ borderColor: 'var(--line-subtle)', background: 'var(--surface-hover)' }}
              />
            ))}

            {days.map(day => {
              const dayEvents = getEventsForDay(day)
              const today = isToday(day)
              return (
                <div
                  key={day.toISOString()}
                  className="min-h-[104px] border-b border-r p-2 transition-colors"
                  style={{
                    borderColor: 'var(--line-subtle)',
                    background: today ? 'var(--accent-soft)' : 'var(--surface)',
                  }}
                >
                  <p
                    className={`text-xs font-semibold mb-1.5 w-7 h-7 flex items-center justify-center rounded-full ${
                      today ? 'bg-teal-600 text-white' : ''
                    }`}
                    style={today ? undefined : { color: 'var(--ink-secondary)' }}
                  >
                    {format(day, 'd')}
                  </p>
                  <div className="space-y-1">
                    {dayEvents.slice(0, 3).map(e => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => setSelectedEvent(e)}
                        className="w-full text-left text-[11px] rounded-md px-1.5 py-1 text-white font-medium truncate hover:opacity-90 transition-opacity cursor-pointer"
                        style={{ backgroundColor: e.color || '#0f766e' }}
                        title={e.title}
                      >
                        {e.allDay ? 'All day · ' : `${format(new Date(e.start), 'h:mm a')} `}
                        {e.booking?.leads?.name || e.title}
                      </button>
                    ))}
                    {dayEvents.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setSelectedEvent(dayEvents[3])}
                        className="text-[11px] font-medium pl-1 hover:underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        +{dayEvents.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 mt-4 text-xs" style={{ color: 'var(--muted)' }}>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-red-500" /> Emergency</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Urgent</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Normal</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" /> Google Calendar</span>
      </div>

      {/* Event Detail Modal */}
      {selectedEvent && (
        <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setSelectedEvent(null) }}>
          <section className="modal-panel max-w-md" role="dialog" aria-modal="true" aria-label="Event details">
            <div className="modal-header">
              <div>
                <h2>{selectedEvent.booking?.leads?.name || selectedEvent.title}</h2>
                <p>{selectedEvent.booking?.service_type || (selectedEvent.source === 'google' ? 'Google Calendar Event' : 'Scheduled visit')}</p>
              </div>
              <button type="button" className="icon-button" onClick={() => setSelectedEvent(null)} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="modal-body text-sm">
              <div className="flex items-center gap-2" style={{ color: 'var(--ink)' }}>
                <Clock size={15} style={{ color: 'var(--muted)' }} />
                <span>
                  {selectedEvent.allDay
                    ? `${format(new Date(selectedEvent.start), 'EEEE, MMM d, yyyy')} (All day)`
                    : `${format(new Date(selectedEvent.start), 'EEEE, MMM d · h:mm a')}`}
                </span>
              </div>
              {selectedEvent.booking?.address && (
                <div className="flex items-start gap-2" style={{ color: 'var(--ink)' }}>
                  <MapPin size={15} className="mt-0.5" style={{ color: 'var(--muted)' }} />
                  <span>{selectedEvent.booking.address}</span>
                </div>
              )}
              {selectedEvent.booking?.description && (
                <p className="rounded-xl border p-3 text-xs leading-relaxed" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
                  {selectedEvent.booking.description}
                </p>
              )}
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setSelectedEvent(null)}>Close</button>
                {selectedEvent.booking?.id && (
                  <Link to={`/bookings?highlight=${selectedEvent.booking.id}`} className="btn-primary">
                    View booking <ArrowRight size={14} />
                  </Link>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
