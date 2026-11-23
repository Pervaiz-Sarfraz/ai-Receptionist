import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Phone, Users, CalendarDays, AlertCircle, TrendingUp, Clock, MessageSquare, Star } from 'lucide-react'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { format, parseISO } from 'date-fns'
import api from '../lib/api'
import { useAuthStore } from '../stores/authStore'

function StatCard({ icon: Icon, label, value, sub, color = 'brand' }) {
  const colors = {
    brand: 'bg-brand-50 text-brand-600',
    green: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-red-50 text-red-600',
  }
  return (
    <div className="card flex items-start gap-4">
      <div className={`p-3 rounded-xl ${colors[color]}`}>
        <Icon size={22} />
      </div>
      <div>
        <p className="text-2xl font-bold text-gray-900">{value ?? '—'}</p>
        <p className="text-sm font-medium text-gray-600">{label}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  )
}

function StatusBadge({ status }) {
  const map = {
    confirmed: 'badge-green', pending: 'badge-yellow',
    cancelled: 'badge-red', completed: 'badge-blue',
    missed: 'badge-red', new: 'badge-blue',
  }
  return <span className={map[status] || 'badge-gray'}>{status}</span>
}

export default function DashboardPage() {
  const { business } = useAuthStore()

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get('/dashboard/stats').then(r => r.data),
    refetchInterval: 30000,
  })

  if (isLoading) {
    return (
      <div className="p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-gray-200 rounded-lg w-48" />
          <div className="grid grid-cols-4 gap-4">
            {[...Array(4)].map((_, i) => <div key={i} className="h-24 bg-gray-200 rounded-2xl" />)}
          </div>
        </div>
      </div>
    )
  }

  const { stats = {}, recentCalls = [], upcomingBookings = [], callsChart = [] } = data || {}

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-gray-500 text-sm mt-0.5">{business?.name} — Live Overview</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-emerald-600 bg-emerald-50 px-3 py-1.5 rounded-full">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          AI Receptionist Active
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <StatCard icon={Phone} label="Calls This Month" value={stats.calls?.total} sub={`${stats.calls?.today} today`} color="brand" />
        <StatCard icon={AlertCircle} label="Missed Calls" value={stats.calls?.missed} sub="Auto text-back sent" color="red" />
        <StatCard icon={CalendarDays} label="Bookings" value={stats.bookings?.total} sub={`${stats.bookings?.today} today, ${stats.bookings?.pending} pending`} color="green" />
        <StatCard icon={Users} label="Total Leads" value={stats.leads?.total} sub={`${stats.leads?.newToday} new today`} color="amber" />
      </div>

      {/* Chart + Upcoming */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        {/* Calls chart */}
        <div className="card lg:col-span-2">
          <h2 className="font-semibold text-gray-900 mb-4">Call Volume (Last 30 Days)</h2>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={callsChart}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={d => format(parseISO(d), 'MMM d')} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip labelFormatter={d => format(parseISO(d), 'MMM d, yyyy')} />
              <Area type="monotone" dataKey="count" stroke="#2563eb" fill="#dbeafe" strokeWidth={2} name="Calls" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Upcoming bookings */}
        <div className="card">
          <h2 className="font-semibold text-gray-900 mb-4">Upcoming Bookings</h2>
          <div className="space-y-3">
            {upcomingBookings.length === 0 && (
              <p className="text-sm text-gray-400 text-center py-4">No upcoming bookings</p>
            )}
            {upcomingBookings.map(b => (
              <div key={b.id} className="flex items-start gap-3 p-3 rounded-xl bg-gray-50">
                <div className={`w-2 h-2 mt-1.5 rounded-full flex-shrink-0 ${
                  b.urgency === 'emergency' ? 'bg-red-500' :
                  b.urgency === 'urgent' ? 'bg-amber-500' : 'bg-emerald-500'
                }`} />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{b.leads?.name || b.leads?.phone}</p>
                  <p className="text-xs text-gray-500">{b.service_type}</p>
                  <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                    <Clock size={10} />
                    {format(new Date(b.scheduled_at), 'EEE MMM d, h:mm a')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent calls */}
      <div className="card">
        <h2 className="font-semibold text-gray-900 mb-4">Recent Calls</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-400 text-xs uppercase tracking-wider border-b border-gray-100">
                <th className="pb-3 pr-4 font-medium">Caller</th>
                <th className="pb-3 pr-4 font-medium">Status</th>
                <th className="pb-3 pr-4 font-medium">Duration</th>
                <th className="pb-3 font-medium">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {recentCalls.map(call => (
                <tr key={call.id} className="hover:bg-gray-50 transition-colors">
                  <td className="py-3 pr-4 font-medium text-gray-900">
                    {call.leads?.name || call.from_number}
                    {call.missed && <span className="ml-2 badge-red text-xs">Missed</span>}
                  </td>
                  <td className="py-3 pr-4">
                    <StatusBadge status={call.missed ? 'missed' : call.status} />
                  </td>
                  <td className="py-3 pr-4 text-gray-500">
                    {call.duration ? `${Math.floor(call.duration / 60)}m ${call.duration % 60}s` : '—'}
                  </td>
                  <td className="py-3 text-gray-400 text-xs">
                    {format(new Date(call.created_at), 'MMM d, h:mm a')}
                  </td>
                </tr>
              ))}
              {recentCalls.length === 0 && (
                <tr><td colSpan={4} className="py-8 text-center text-gray-400">No calls yet</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
