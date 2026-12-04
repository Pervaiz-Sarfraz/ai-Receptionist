import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useEffect } from 'react'
import {
  LayoutDashboard, Phone, Users, CalendarDays, Calendar,
  MessageSquare, Star, Settings, LogOut, Zap, Bell
} from 'lucide-react'
import { useAuthStore } from '../stores/authStore'
import { connectSocket } from '../lib/socket'
import toast from 'react-hot-toast'

const NAV = [
  { to: '/dashboard',  icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/calls',      icon: Phone,            label: 'Calls' },
  { to: '/leads',      icon: Users,            label: 'Leads' },
  { to: '/bookings',   icon: CalendarDays,     label: 'Bookings' },
  { to: '/calendar',   icon: Calendar,         label: 'Calendar' },
  { to: '/messages',   icon: MessageSquare,    label: 'Messages' },
  { to: '/reviews',    icon: Star,             label: 'Reviews' },
  { to: '/settings',   icon: Settings,         label: 'Settings' },
]

export default function Layout() {
  const { user, business, logout } = useAuthStore()

  useEffect(() => {
    if (!business?.id) return
    const socket = connectSocket(business.id)
    if (!socket) return

    socket.on('call:new', (data) => {
      toast(`📞 Incoming call from ${data.lead?.phone || 'Unknown'}`, {
        icon: '📞',
        duration: 6000,
      })
    })

    socket.on('call:missed', (data) => {
      toast.error(`Missed call! Text-back sent to ${data.lead?.phone}`)
    })

    socket.on('booking:new', (data) => {
      toast.success(`✅ New booking: ${data.booking?.service_type}`)
    })

    socket.on('sms:new', (data) => {
      toast(`💬 SMS from ${data.lead?.phone}: "${data.body?.slice(0, 40)}..."`, { duration: 5000 })
    })

    return () => {
      socket.off('call:new')
      socket.off('call:missed')
      socket.off('booking:new')
      socket.off('sms:new')
    }
  }, [business?.id])

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-gray-100 flex flex-col shadow-sm flex-shrink-0">
        {/* Logo */}
        <div className="flex items-center gap-3 px-6 py-5 border-b border-gray-100">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 flex items-center justify-center">
            <Zap size={18} className="text-white" />
          </div>
          <div>
            <p className="font-bold text-gray-900 text-sm leading-tight">AI Receptionist</p>
            <p className="text-xs text-gray-400 truncate max-w-[130px]">{business?.name}</p>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {NAV.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
                }`
              }
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>

        {/* User info + logout */}
        <div className="p-4 border-t border-gray-100">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-8 h-8 rounded-full bg-brand-100 flex items-center justify-center text-brand-700 font-bold text-sm">
              {user?.name?.[0]?.toUpperCase() || 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 truncate">{user?.name}</p>
              <p className="text-xs text-gray-400 truncate">{user?.email}</p>
            </div>
          </div>
          <button onClick={logout} className="flex items-center gap-2 text-xs text-gray-400 hover:text-red-500 transition-colors">
            <LogOut size={14} /> Sign out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  )
}
