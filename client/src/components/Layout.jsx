import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import {
  LayoutDashboard, Phone, Users, CalendarDays, Calendar,
  MessageSquare, Star, Settings, LogOut, Zap, Menu, X, Briefcase,
} from 'lucide-react'
import { useAuthStore } from '../stores/authStore'
import { connectSocket } from '../lib/socket'
import toast from 'react-hot-toast'

const NAV = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Overview' },
  { to: '/calls', icon: Phone, label: 'Calls' },
  { to: '/leads', icon: Users, label: 'Leads' },
  { to: '/bookings', icon: CalendarDays, label: 'Bookings' },
  { to: '/calendar', icon: Calendar, label: 'Calendar' },
  { to: '/messages', icon: MessageSquare, label: 'Messages' },
  { to: '/reviews', icon: Star, label: 'Reviews' },
  { to: '/settings', icon: Settings, label: 'Settings' },
]

export default function Layout() {
  const { user, business, logout } = useAuthStore()
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()
  const currentPage = NAV.find(item => location.pathname.startsWith(item.to))?.label || 'Overview'

  useEffect(() => {
    if (!business?.id) return
    const socket = connectSocket(business.id)
    if (!socket) return

    socket.on('call:new', data => {
      toast(`Incoming call from ${data.lead?.phone || 'Unknown'}`, { icon: '☎', duration: 6000 })
    })
    socket.on('call:missed', data => toast.error(`Missed call. Text-back sent to ${data.lead?.phone || 'caller'}.`))
    socket.on('booking:new', data => toast.success(`New booking: ${data.booking?.service_type || 'Service visit'}`))
    socket.on('sms:new', data => toast(`New message from ${data.lead?.phone || data.from || 'customer'}`, { icon: '✉', duration: 5000 }))

    return () => {
      socket.off('call:new')
      socket.off('call:missed')
      socket.off('booking:new')
      socket.off('sms:new')
    }
  }, [business?.id])

  useEffect(() => setMenuOpen(false), [location.pathname])

  return (
    <div className="flex min-h-screen">
      {menuOpen && <button className="sidebar-backdrop" onClick={() => setMenuOpen(false)} aria-label="Close navigation" />}

      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <Link to="/dashboard" className="sidebar-brand">
          <span className="sidebar-mark"><Zap size={19} fill="currentColor" /></span>
          <span>
            <span className="sidebar-brand-name block">AI Receptionist</span>
            <span className="sidebar-brand-subtitle block">Business workspace</span>
          </span>
        </Link>

        <div className="sidebar-business">
          <div className="sidebar-business-label flex items-center gap-2"><Briefcase size={12} /> Business workspace</div>
          <div className="sidebar-business-name">{business?.name || 'Your business'}</div>
        </div>

        <div className="sidebar-nav-label">WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {NAV.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/dashboard'}
              className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
              onClick={() => setMenuOpen(false)}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user">
            <div className="sidebar-avatar">{user?.name?.[0]?.toUpperCase() || 'U'}</div>
            <div className="min-w-0 flex-1">
              <div className="sidebar-user-name">{user?.name || 'Account owner'}</div>
              <div className="sidebar-user-email">{user?.email}</div>
            </div>
          </div>
          <button onClick={logout} className="sidebar-signout">
            <LogOut size={14} /> Sign out
          </button>
        </div>
      </aside>

      <main className="app-main">
        <header className="topbar">
          <button
            className="icon-button mobile-menu-button"
            onClick={() => setMenuOpen(open => !open)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
          >
            {menuOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
          <div className="topbar-context"><span>Workspace</span><span className="mx-2 text-gray-300">/</span><strong>{currentPage}</strong></div>
          <div className="topbar-business"><Briefcase size={15} />{business?.name || 'Business workspace'}</div>
        </header>
        <Outlet />
      </main>
    </div>
  )
}
