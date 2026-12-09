import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Phone, Users, CalendarDays, AlertCircle, ArrowUpRight, RefreshCw } from 'lucide-react'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { format, parseISO } from 'date-fns'
import api from '../lib/api'
import { useAuthStore } from '../stores/authStore'

const metrics = [
  { key: 'calls', label: 'Calls this month', sub: value => `${value || 0} today`, icon: Phone, color: 'teal', to: '/calls' },
  { key: 'missed', label: 'Missed calls', sub: () => 'Last 30 days', icon: AlertCircle, color: 'coral', to: '/calls?missed=true' },
  { key: 'bookings', label: 'Bookings', sub: value => `${value || 0} today`, icon: CalendarDays, color: 'blue', to: '/bookings' },
  { key: 'leads', label: 'Customer leads', sub: value => `${value || 0} added today`, icon: Users, color: 'gold', to: '/leads' },
]

function MetricTile({ item, value, detail }) {
  const Icon = item.icon
  return (
    <Link to={item.to} className={`metric-tile metric-${item.color}`}>
      <div className="metric-topline">
        <span className="metric-icon"><Icon size={18} strokeWidth={1.8} /></span>
        <ArrowUpRight size={15} className="metric-link-icon" />
      </div>
      <div className="metric-value">{value ?? '—'}</div>
      <div className="metric-label">{item.label}</div>
      <div className="metric-detail">{item.sub(detail)}</div>
    </Link>
  )
}

function StatusBadge({ status }) {
  const map = {
    confirmed: 'badge-green', pending: 'badge-yellow', cancelled: 'badge-red',
    completed: 'badge-blue', missed: 'badge-red', new: 'badge-blue',
  }
  return <span className={map[status] || 'badge-gray'}>{String(status || 'unknown').replaceAll('_', ' ')}</span>
}

export default function DashboardPage() {
  const { business, user } = useAuthStore()
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get('/dashboard/stats').then(r => r.data),
    refetchInterval: 30000,
  })

  const stats = data?.stats || {}
  const recentCalls = data?.recentCalls || []
  const upcomingBookings = data?.upcomingBookings || []
  const callsChart = data?.callsChart || []
  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there'

  if (isLoading) {
    return (
      <div className="page-wrap">
        <div className="animate-pulse space-y-5">
          <div className="h-10 w-64 rounded-xl bg-gray-200" />
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[...Array(4)].map((_, i) => <div key={i} className="h-40 rounded-2xl bg-gray-200" />)}</div>
          <div className="h-72 rounded-2xl bg-gray-200" />
        </div>
      </div>
    )
  }

  return (
    <div className="page-wrap">
      <div className="page-heading">
        <div>
          <h1>Good day, {firstName}</h1>
          <p>{business?.name || 'Your business'} · Here’s what needs your attention.</p>
        </div>
        <button className="btn-secondary flex items-center gap-2" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw size={15} className={isFetching ? 'animate-spin' : ''} />
          {isFetching ? 'Updating' : 'Refresh'}
        </button>
      </div>

      <section className="metric-grid" aria-label="Business overview">
        {metrics.map(item => {
          const value = item.key === 'calls' ? stats.calls?.total
            : item.key === 'missed' ? stats.calls?.missed
              : item.key === 'bookings' ? stats.bookings?.total : stats.leads?.total
          const detail = item.key === 'calls' ? stats.calls?.today
            : item.key === 'bookings' ? stats.bookings?.today : stats.leads?.newToday
          return <MetricTile key={item.key} item={item} value={value} detail={detail} />
        })}
      </section>

      <section className="dashboard-grid">
        <div className="card chart-panel">
          <div className="panel-heading">
            <div>
              <h2 className="section-title">Call activity</h2>
              <p className="panel-subtitle">Inbound calls over the last 30 days</p>
            </div>
            <Link to="/calls" className="text-link">Call history <ArrowUpRight size={14} /></Link>
          </div>
          {callsChart.length ? (
            <ResponsiveContainer width="100%" height={248}>
              <AreaChart data={callsChart} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="callFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#258b85" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#258b85" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#e8eeee" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#87979b' }} tickLine={false} axisLine={false} tickFormatter={d => format(parseISO(d), 'MMM d')} />
                <YAxis tick={{ fontSize: 11, fill: '#87979b' }} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip labelFormatter={d => format(parseISO(d), 'MMM d, yyyy')} contentStyle={{ border: '1px solid #dfe8e9', borderRadius: 12, boxShadow: '0 8px 24px rgba(24,49,58,.1)' }} />
                <Area type="monotone" dataKey="count" stroke="#19736e" fill="url(#callFill)" strokeWidth={2.5} activeDot={{ r: 4, fill: '#19736e' }} name="Calls" />
              </AreaChart>
            </ResponsiveContainer>
          ) : <div className="chart-empty"><Phone size={24} /><span>Call activity will appear here.</span></div>}
        </div>

        <div className="card agenda-panel">
          <div className="panel-heading">
            <div>
              <h2 className="section-title">Coming up</h2>
              <p className="panel-subtitle">Confirmed and pending visits</p>
            </div>
            <Link to="/bookings" className="icon-button" aria-label="View all bookings"><ArrowUpRight size={17} /></Link>
          </div>
          {upcomingBookings.length ? (
            <div className="agenda-list">
              {upcomingBookings.slice(0, 6).map(booking => (
                <Link to="/bookings" className="agenda-item" key={booking.id}>
                  <span className={`agenda-marker urgency-${booking.urgency || 'normal'}`} />
                  <span className="agenda-time">{format(new Date(booking.scheduled_at), 'MMM d')}<strong>{format(new Date(booking.scheduled_at), 'h:mm a')}</strong></span>
                  <span className="agenda-copy"><strong>{booking.leads?.name || booking.leads?.phone || 'Customer'}</strong><small>{booking.service_type || 'Service visit'}</small></span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="agenda-empty"><CalendarDays size={24} /><p>No upcoming visits</p><Link to="/bookings">Create a booking</Link></div>
          )}
        </div>
      </section>

      <section className="card recent-panel">
        <div className="panel-heading">
          <div>
            <h2 className="section-title">Recent calls</h2>
            <p className="panel-subtitle">The latest customer conversations</p>
          </div>
          <Link to="/calls" className="text-link">All calls <ArrowUpRight size={14} /></Link>
        </div>
        <div className="table-wrap recent-table-wrap">
          <table className="data-table">
            <thead><tr><th>Caller</th><th>Outcome</th><th>Duration</th><th>Received</th></tr></thead>
            <tbody>
              {recentCalls.map(call => (
                <tr key={call.id}>
                  <td><div className="caller-cell"><span className={`caller-icon ${call.missed ? 'caller-missed' : ''}`}><Phone size={14} /></span><span><strong>{call.leads?.name || call.from_number || 'Unknown caller'}</strong><small>{call.from_number}</small></span></div></td>
                  <td><StatusBadge status={call.missed ? 'missed' : call.status} />{call.missed && call.textback_sent && <span className="text-xs text-gray-400 ml-2">Text-back sent</span>}</td>
                  <td>{call.duration ? `${Math.floor(call.duration / 60)}m ${call.duration % 60}s` : '—'}</td>
                  <td>{format(new Date(call.created_at), 'MMM d, h:mm a')}</td>
                </tr>
              ))}
              {!recentCalls.length && <tr><td colSpan={4} className="table-empty">No calls yet. New calls will show up here.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
