import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  LayoutDashboard, Phone, Users, CalendarDays, Calendar,
  MessageSquare, Star, Settings, LogOut, Zap, Menu, X, Briefcase,
  Search, Bell, Sun, Moon, ChevronDown, User, Sliders, HelpCircle,
  PanelLeftClose, PanelLeftOpen, CheckCheck, AlertCircle,
} from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import toast from 'react-hot-toast'
import { useAuthStore } from '../stores/authStore'
import { resolveTheme, usePreferencesStore } from '../stores/preferencesStore'
import { connectSocket } from '../lib/socket'
import api from '../lib/api'

const NAV = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Overview', keywords: 'home stats analytics' },
  { to: '/calls', icon: Phone, label: 'Calls', keywords: 'phone missed transcript recording' },
  { to: '/leads', icon: Users, label: 'Leads', keywords: 'customers contacts crm' },
  { to: '/bookings', icon: CalendarDays, label: 'Bookings', keywords: 'appointments jobs schedule' },
  { to: '/calendar', icon: Calendar, label: 'Calendar', keywords: 'month events google' },
  { to: '/messages', icon: MessageSquare, label: 'Messages', keywords: 'sms text chat inbox' },
  { to: '/reviews', icon: Star, label: 'Reviews', keywords: 'ratings feedback stars' },
  { to: '/settings', icon: Settings, label: 'Settings', keywords: 'business hours ai integrations preferences' },
]

const EXTRA_PAGES = [
  { to: '/profile', icon: User, label: 'Profile', keywords: 'account avatar name email password' },
  { to: '/help', icon: HelpCircle, label: 'Help & Support', keywords: 'faq guide shortcuts' },
]

export default function Layout() {
  const { user, business, logout } = useAuthStore()
  const { theme, toggleTheme, sidebarCollapsed, toggleSidebar, notifications: notifPrefs, compactTables } = usePreferencesStore()
  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [liveAlerts, setLiveAlerts] = useState([])
  const [readIds, setReadIds] = useState(() => new Set())

  const profileRef = useRef(null)
  const notifRef = useRef(null)
  const searchInputRef = useRef(null)

  const location = useLocation()
  const navigate = useNavigate()
  const qc = useQueryClient()

  const resolvedTheme = resolveTheme(theme)

  const allPages = [...NAV, ...EXTRA_PAGES]
  const currentPage = allPages.find(item => location.pathname.startsWith(item.to))?.label || 'Overview'

  // Recent data for notifications dropdown (reuses cached dashboard query)
  const { data: dashData } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get('/dashboard/stats').then(r => r.data),
    staleTime: 60000,
    enabled: Boolean(business?.id),
  })

  const derivedAlerts = [
    ...liveAlerts,
    ...((dashData?.recentCalls || [])
      .filter(c => c.missed)
      .slice(0, 3)
      .map(c => ({
        id: `missed-${c.id}`,
        title: `Missed call from ${c.leads?.name || c.from_number || 'Unknown'}`,
        subtitle: c.textback_sent ? 'Text-back sent automatically' : 'Needs follow-up',
        time: c.created_at,
        to: `/calls?call=${c.id}`,
        type: 'missed',
      }))),
    ...((dashData?.upcomingBookings || [])
      .slice(0, 2)
      .map(b => ({
        id: `booking-${b.id}`,
        title: `Upcoming: ${b.service_type || 'Service visit'}`,
        subtitle: b.leads?.name || b.leads?.phone || 'Customer',
        time: b.scheduled_at,
        to: `/bookings?highlight=${b.id}`,
        type: 'booking',
      }))),
  ].slice(0, 8)

  const unreadCount = derivedAlerts.filter(a => !readIds.has(a.id)).length

  // Socket live notifications respecting user preferences
  useEffect(() => {
    if (!business?.id) return
    const socket = connectSocket(business.id)
    if (!socket) return

    const onCallNew = data => {
      if (notifPrefs.incomingCalls) {
        toast(`Incoming call from ${data.lead?.phone || 'Unknown'}`, { icon: '☎', duration: 6000 })
      }
      setLiveAlerts(prev => [{
        id: `live-call-${Date.now()}`,
        title: `Incoming call from ${data.lead?.name || data.lead?.phone || 'Unknown'}`,
        subtitle: 'Just received',
        time: new Date().toISOString(),
        to: '/calls',
        type: 'call',
      }, ...prev].slice(0, 10))
    }
    const onCallMissed = data => {
      if (notifPrefs.missedCalls) {
        toast.error(`Missed call. Text-back sent to ${data.lead?.phone || 'caller'}.`)
      }
      setLiveAlerts(prev => [{
        id: `live-missed-${Date.now()}`,
        title: `Missed call: ${data.lead?.phone || 'Unknown'}`,
        subtitle: 'Text-back sent',
        time: new Date().toISOString(),
        to: '/calls?missed=true',
        type: 'missed',
      }, ...prev].slice(0, 10))
    }
    const onBookingNew = data => {
      if (notifPrefs.newBookings) {
        toast.success(`New booking: ${data.booking?.service_type || 'Service visit'}`)
      }
      setLiveAlerts(prev => [{
        id: `live-booking-${Date.now()}`,
        title: `New booking: ${data.booking?.service_type || 'Service visit'}`,
        subtitle: 'Added to schedule',
        time: new Date().toISOString(),
        to: '/bookings',
        type: 'booking',
      }, ...prev].slice(0, 10))
    }
    const onSmsNew = data => {
      if (notifPrefs.newMessages) {
        toast(`New message from ${data.lead?.phone || data.from || 'customer'}`, { icon: '✉', duration: 5000 })
      }
      setLiveAlerts(prev => [{
        id: `live-sms-${Date.now()}`,
        title: `New message from ${data.lead?.name || data.from || 'customer'}`,
        subtitle: 'Open Messages to reply',
        time: new Date().toISOString(),
        to: '/messages',
        type: 'sms',
      }, ...prev].slice(0, 10))
    }

    socket.on('call:new', onCallNew)
    socket.on('call:missed', onCallMissed)
    socket.on('booking:new', onBookingNew)
    socket.on('sms:new', onSmsNew)

    return () => {
      socket.off('call:new', onCallNew)
      socket.off('call:missed', onCallMissed)
      socket.off('booking:new', onBookingNew)
      socket.off('sms:new', onSmsNew)
    }
  }, [business?.id, notifPrefs])

  // Close menus on route change
  useEffect(() => {
    setMenuOpen(false)
    setProfileOpen(false)
    setNotifOpen(false)
    setSearchOpen(false)
  }, [location.pathname, location.search])

  // Outside click & Escape handling for dropdowns and search modal
  useEffect(() => {
    const onMouseDown = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false)
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false)
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setProfileOpen(false)
        setNotifOpen(false)
        setSearchOpen(false)
        setMenuOpen(false)
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen(open => !open)
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 20)
    } else {
      setSearchQuery('')
    }
  }, [searchOpen])

  const handleSignOut = () => {
    setProfileOpen(false)
    qc.clear()
    toast.success('Signed out')
    logout({ redirect: false })
    navigate('/login', { replace: true })
  }

  const markAllRead = () => {
    setReadIds(new Set(derivedAlerts.map(a => a.id)))
  }

  const filteredPages = searchQuery.trim()
    ? allPages.filter(p =>
        `${p.label} ${p.keywords}`.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : allPages

  const userInitial = (user?.name || user?.email || 'U')[0].toUpperCase()

  return (
    <div className={`flex min-h-screen ${compactTables ? 'table-compact' : ''}`}>
      {menuOpen && (
        <button
          className="sidebar-backdrop"
          onClick={() => setMenuOpen(false)}
          aria-label="Close navigation menu"
        />
      )}

      <aside
        className={`sidebar ${menuOpen ? 'sidebar-open' : ''} ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}
        aria-label="Sidebar navigation"
      >
        <div className="sidebar-brand-row">
          <Link to="/dashboard" className="sidebar-brand" title="AI Receptionist">
            <span className="sidebar-mark"><Zap size={18} fill="currentColor" /></span>
            {!sidebarCollapsed && (
              <span className="min-w-0">
                <span className="sidebar-brand-name block">AI Receptionist</span>
                <span className="sidebar-brand-subtitle block">Business workspace</span>
              </span>
            )}
          </Link>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
        </div>

        {!sidebarCollapsed && (
          <div className="sidebar-business">
            <div className="sidebar-business-label flex items-center gap-1.5">
              <Briefcase size={11} /> Business
            </div>
            <div className="sidebar-business-name">{business?.name || 'Your business'}</div>
          </div>
        )}

        {!sidebarCollapsed && <div className="sidebar-nav-label">WORKSPACE</div>}
        <nav className="sidebar-nav" aria-label="Main navigation">
          {NAV.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/dashboard'}
              title={sidebarCollapsed ? label : undefined}
              className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
              onClick={() => setMenuOpen(false)}
            >
              <Icon size={18} strokeWidth={1.85} />
              {!sidebarCollapsed && <span>{label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <NavLink
            to="/help"
            title={sidebarCollapsed ? 'Help & Support' : undefined}
            className={({ isActive }) => `sidebar-footer-link ${isActive ? 'text-white bg-white/10' : ''}`}
          >
            <HelpCircle size={17} strokeWidth={1.85} />
            {!sidebarCollapsed && <span>Help &amp; Support</span>}
          </NavLink>
        </div>
      </aside>

      <main className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-button mobile-menu-button"
              onClick={() => setMenuOpen(open => !open)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            >
              {menuOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
            <div className="topbar-context">
              <span className="hidden sm:inline">Workspace</span>
              <span className="hidden sm:inline mx-2 opacity-40">/</span>
              <strong>{currentPage}</strong>
            </div>
          </div>

          <div className="topbar-right">
            {/* Global Search Trigger */}
            <button
              type="button"
              className="topbar-search-btn"
              onClick={() => setSearchOpen(true)}
              aria-label="Search workspace"
            >
              <Search size={15} />
              <span className="topbar-search-label">Search pages &amp; actions…</span>
              <kbd className="topbar-kbd">Ctrl K</kbd>
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              className="icon-button"
              onClick={toggleTheme}
              aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
              title={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
            >
              {resolvedTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            {/* Notifications Dropdown */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                className="icon-button relative"
                onClick={() => { setNotifOpen(o => !o); setProfileOpen(false) }}
                aria-expanded={notifOpen}
                aria-haspopup="menu"
                aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
              >
                <Bell size={17} />
                {unreadCount > 0 && <span className="notif-badge" aria-hidden="true" />}
              </button>

              {notifOpen && (
                <div className="dropdown-panel w-80 max-w-[calc(100vw-24px)] p-2" role="menu" aria-label="Notifications">
                  <div className="flex items-center justify-between px-2.5 py-2 border-b" style={{ borderColor: 'var(--line)' }}>
                    <span className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        <CheckCheck size={13} /> Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto py-1">
                    {derivedAlerts.length > 0 ? derivedAlerts.map(alert => {
                      const isUnread = !readIds.has(alert.id)
                      return (
                        <button
                          key={alert.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setReadIds(prev => new Set(prev).add(alert.id))
                            setNotifOpen(false)
                            navigate(alert.to)
                          }}
                          className="dropdown-item items-start py-2.5"
                        >
                          <span className={`mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg ${
                            alert.type === 'missed'
                              ? 'bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-400'
                              : alert.type === 'booking'
                                ? 'bg-blue-100 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400'
                                : 'bg-teal-100 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300'
                          }`}>
                            {alert.type === 'missed' ? <AlertCircle size={14} /> : alert.type === 'booking' ? <CalendarDays size={14} /> : <Phone size={14} />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="block truncate text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                                {alert.title}
                              </span>
                              {isUnread && <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-teal-500" />}
                            </span>
                            <span className="block truncate text-[11px]" style={{ color: 'var(--muted)' }}>
                              {alert.subtitle} · {formatDistanceToNow(new Date(alert.time), { addSuffix: true })}
                            </span>
                          </span>
                        </button>
                      )
                    }) : (
                      <div className="px-4 py-8 text-center text-xs" style={{ color: 'var(--muted)' }}>
                        <Bell size={20} className="mx-auto mb-2 opacity-40" />
                        You’re all caught up!
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Menu (Single source of Sign Out) */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                className="profile-trigger"
                onClick={() => { setProfileOpen(o => !o); setNotifOpen(false) }}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                aria-label="Open profile menu"
              >
                <span className="profile-avatar">
                  {user?.avatar_url ? <img src={user.avatar_url} alt={user?.name || 'User avatar'} /> : userInitial}
                </span>
                <span className="profile-trigger-text">
                  <span className="profile-trigger-name">{user?.name || 'Account owner'}</span>
                  <span className="profile-trigger-role">{user?.role || 'owner'}</span>
                </span>
                <ChevronDown size={14} className="hidden md:block opacity-60" />
              </button>

              {profileOpen && (
                <div className="dropdown-panel w-64 p-1.5" role="menu" aria-label="Account menu">
                  <div className="flex items-center gap-3 px-2.5 py-2.5 mb-1 border-b" style={{ borderColor: 'var(--line)' }}>
                    <span className="profile-avatar w-10 h-10 flex-shrink-0">
                      {user?.avatar_url ? <img src={user.avatar_url} alt="" /> : userInitial}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                        {user?.name || 'Account owner'}
                      </p>
                      <p className="truncate text-xs" style={{ color: 'var(--muted)' }}>
                        {user?.email || 'No email'}
                      </p>
                      <span className="badge-teal mt-1 capitalize text-[10px] py-0 px-2">
                        {user?.role || 'owner'}
                      </span>
                    </div>
                  </div>

                  <Link to="/profile" role="menuitem" className="dropdown-item" onClick={() => setProfileOpen(false)}>
                    <User size={15} /> View Profile
                  </Link>
                  <Link to="/settings" role="menuitem" className="dropdown-item" onClick={() => setProfileOpen(false)}>
                    <Settings size={15} /> Account Settings
                  </Link>
                  <Link to="/settings?tab=preferences" role="menuitem" className="dropdown-item" onClick={() => setProfileOpen(false)}>
                    <Sliders size={15} /> Preferences
                  </Link>
                  <Link to="/help" role="menuitem" className="dropdown-item" onClick={() => setProfileOpen(false)}>
                    <HelpCircle size={15} /> Help
                  </Link>

                  <div className="my-1 border-t" style={{ borderColor: 'var(--line)' }} />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleSignOut}
                    className="dropdown-item dropdown-item-danger"
                  >
                    <LogOut size={15} /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <Outlet />
      </main>

      {/* Global Search / Command Palette Modal */}
      {searchOpen && (
        <div
          className="modal-backdrop items-start pt-[12vh]"
          onMouseDown={e => { if (e.target === e.currentTarget) setSearchOpen(false) }}
        >
          <section className="modal-panel max-w-lg overflow-hidden" role="dialog" aria-modal="true" aria-label="Quick search">
            <div className="flex items-center gap-3 px-4 py-3 border-b" style={{ borderColor: 'var(--line)' }}>
              <Search size={18} style={{ color: 'var(--muted)' }} />
              <input
                ref={searchInputRef}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && filteredPages.length > 0) {
                    navigate(filteredPages[0].to)
                    setSearchOpen(false)
                  }
                }}
                placeholder="Jump to a page or search actions…"
                className="flex-1 bg-transparent border-0 outline-none text-sm"
                style={{ color: 'var(--ink)' }}
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="text-xs px-2 py-1 rounded-md border"
                style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}
              >
                Esc
              </button>
            </div>
            <div className="p-2 max-h-80 overflow-y-auto">
              <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                Pages
              </div>
              {filteredPages.map(({ to, icon: Icon, label }) => (
                <button
                  key={to}
                  type="button"
                  className="dropdown-item"
                  onClick={() => { navigate(to); setSearchOpen(false) }}
                >
                  <Icon size={16} style={{ color: 'var(--muted)' }} />
                  <span>{label}</span>
                </button>
              ))}
              {!filteredPages.length && (
                <p className="px-4 py-8 text-center text-sm" style={{ color: 'var(--muted)' }}>
                  No matching pages for “{searchQuery}”.
                </p>
              )}
              {searchQuery.trim() && (
                <div className="mt-2 pt-2 border-t" style={{ borderColor: 'var(--line)' }}>
                  <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                    Quick Search Data
                  </div>
                  <button
                    type="button"
                    className="dropdown-item"
                    onClick={() => { navigate(`/calls?search=${encodeURIComponent(searchQuery.trim())}`); setSearchOpen(false) }}
                  >
                    <Phone size={15} style={{ color: 'var(--accent)' }} />
                    Search calls for “{searchQuery.trim()}”
                  </button>
                  <button
                    type="button"
                    className="dropdown-item"
                    onClick={() => { navigate(`/leads?search=${encodeURIComponent(searchQuery.trim())}`); setSearchOpen(false) }}
                  >
                    <Users size={15} style={{ color: 'var(--accent)' }} />
                    Search leads for “{searchQuery.trim()}”
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
