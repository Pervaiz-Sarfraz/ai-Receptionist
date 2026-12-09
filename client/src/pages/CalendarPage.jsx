import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, isSameMonth, isToday, addMonths, subMonths } from 'date-fns'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import api from '../lib/api'

const URGENCY_COLOR = { emergency: '#ef4444', urgent: '#f59e0b', normal: '#10b981', scheduled: '#6366f1' }

export default function CalendarPage() {
  const [current, setCurrent] = useState(new Date())

  const start = startOfMonth(current)
  const end = endOfMonth(current)
  const days = eachDayOfInterval({ start, end })

  const { data } = useQuery({
    queryKey: ['calendar-events', format(start, 'yyyy-MM'), ],
    queryFn: () => api.get(`/calendar/events?start=${start.toISOString()}&end=${end.toISOString()}`).then(r => r.data),
  })

  const events = data?.events || []

  const getEventsForDay = (day) => events.filter(e => isSameDay(new Date(e.start), day))

  return (
    <div className="page-wrap">
      <div className="page-heading">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Calendar</h1>
          <p>Bookings and connected calendar events in one view.</p>
        </div>
        <div className="calendar-heading-actions">
          <Link to="/bookings?create=1" className="btn-primary flex items-center gap-2"><CalendarDays size={16} /> New booking</Link>
          <div className="flex items-center gap-2">
            <button onClick={() => setCurrent(d => subMonths(d, 1))} className="icon-button" aria-label="Previous month"><ChevronLeft size={17} /></button>
            <h2 className="calendar-month-title">{format(current, 'MMMM yyyy')}</h2>
            <button onClick={() => setCurrent(d => addMonths(d, 1))} className="icon-button" aria-label="Next month"><ChevronRight size={17} /></button>
          </div>
        </div>
      </div>

      <div className="calendar-scroll">
      <div className="card calendar-board p-0 overflow-hidden">
        {/* Day headers */}
        <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-100">
          {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => (
            <div key={d} className="py-3 text-center text-xs font-semibold text-gray-400 uppercase tracking-wider">{d}</div>
          ))}
        </div>

        {/* Weeks */}
        <div className="grid grid-cols-7">
          {/* Empty cells before month start */}
          {[...Array(start.getDay())].map((_, i) => (
            <div key={`empty-${i}`} className="min-h-[100px] border-b border-r border-gray-50 bg-gray-50/50" />
          ))}

          {days.map(day => {
            const dayEvents = getEventsForDay(day)
            return (
              <div key={day.toISOString()} className={`min-h-[100px] border-b border-r border-gray-100 p-2 ${
                isToday(day) ? 'bg-brand-50/50' : ''
              }`}>
                <p className={`text-sm font-medium mb-1 w-7 h-7 flex items-center justify-center rounded-full ${
                  isToday(day) ? 'bg-brand-600 text-white' : 'text-gray-500'
                }`}>{format(day, 'd')}</p>
                <div className="space-y-1">
                  {dayEvents.slice(0, 3).map(e => (
                    <div key={e.id}
                      className="text-xs rounded px-1.5 py-0.5 text-white font-medium truncate"
                      style={{ backgroundColor: e.color }}
                      title={e.title}>
                      {e.allDay ? 'All day ' : `${format(new Date(e.start), 'h:mm a')} `}
                      {e.booking?.leads?.name || e.title}
                    </div>
                  ))}
                  {dayEvents.length > 3 && (
                    <p className="text-xs text-gray-400 pl-1">+{dayEvents.length - 3} more</p>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      </div>

      {/* Legend */}
      <div className="flex gap-4 mt-4 text-xs text-gray-500">
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-500" /> Emergency</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-500" /> Urgent</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-500" /> Normal</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-indigo-500" /> Google Calendar</span>
      </div>
    </div>
  )
}
