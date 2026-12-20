import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Users, Search, Plus, Phone, Mail, MapPin, X,
  UserRoundPlus, MessageSquare, CalendarDays, ArrowUpDown,
} from 'lucide-react'
import { format } from 'date-fns'
import api from '../lib/api'
import toast from 'react-hot-toast'

const STATUS_OPTIONS = ['new', 'qualified', 'booked', 'completed', 'lost', 'unresponsive']
const STATUS_BADGE = {
  new: 'badge-blue', qualified: 'badge-purple', booked: 'badge-green',
  completed: 'badge-gray', lost: 'badge-red', unresponsive: 'badge-yellow',
}
const EMPTY_LEAD = { name: '', phone: '', email: '', address: '' }

export default function LeadsPage() {
  const [searchParams] = useSearchParams()
  const [search, setSearch] = useState(searchParams.get('search') || '')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [sortBy, setSortBy] = useState('created_at')
  const [sortDir, setSortDir] = useState('desc')
  const [showCreate, setShowCreate] = useState(false)
  const [newLead, setNewLead] = useState(EMPTY_LEAD)
  const [selectedLead, setSelectedLead] = useState(null)
  const qc = useQueryClient()

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setShowCreate(false)
        setSelectedLead(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const { data, isLoading } = useQuery({
    queryKey: ['leads', page, status, search],
    queryFn: () =>
      api.get(`/leads?page=${page}&limit=20${status ? `&status=${status}` : ''}${search ? `&search=${encodeURIComponent(search)}` : ''}`).then(r => r.data),
    placeholderData: (prev) => prev,
  })

  const updateStatus = useMutation({
    mutationFn: ({ id, status }) => api.patch(`/leads/${id}`, { status }),
    onSuccess: (res, vars) => {
      qc.invalidateQueries({ queryKey: ['leads'] })
      if (selectedLead?.id === vars.id) {
        setSelectedLead(prev => ({ ...prev, status: vars.status }))
      }
      toast.success('Lead updated')
    },
    onError: () => toast.error('Could not update lead'),
  })

  const createLead = useMutation({
    mutationFn: form => api.post('/leads', { ...form, email: form.email || undefined }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['leads'] })
      setShowCreate(false)
      setNewLead(EMPTY_LEAD)
      toast.success('Lead added')
    },
    onError: err => toast.error(err.response?.data?.error || 'Could not add lead'),
  })

  const toggleSort = (col) => {
    if (sortBy === col) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    else { setSortBy(col); setSortDir('asc') }
  }

  const leads = useMemo(() => {
    const list = [...(data?.leads || [])]
    list.sort((a, b) => {
      let av, bv
      if (sortBy === 'name') {
        av = (a.name || a.phone || '').toLowerCase()
        bv = (b.name || b.phone || '').toLowerCase()
        return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av)
      }
      av = new Date(a.created_at).getTime()
      bv = new Date(b.created_at).getTime()
      return sortDir === 'asc' ? av - bv : bv - av
    })
    return list
  }, [data?.leads, sortBy, sortDir])

  const total = data?.total || 0

  return (
    <div className="page-wrap">
      <div className="page-heading">
        <div>
          <h1>Leads</h1>
          <p>{total} customer {total === 1 ? 'contact' : 'contacts'} · Click any row to view details.</p>
        </div>
        <button className="btn-primary" onClick={() => setShowCreate(true)}><Plus size={16} /> Add lead</button>
      </div>

      <div className="list-toolbar">
        <label className="calls-search lead-search">
          <Search size={17} />
          <input
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1) }}
            placeholder="Search by name, phone, or email"
            aria-label="Search leads"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="opacity-60 hover:opacity-100">
              <X size={15} />
            </button>
          )}
        </label>
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1) }} className="input status-select" aria-label="Filter leads by status">
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>
                <button type="button" className="sort-btn" onClick={() => toggleSort('name')}>
                  Customer <ArrowUpDown size={12} />
                </button>
              </th>
              <th>Contact</th>
              <th>Status</th>
              <th>Source</th>
              <th>
                <button type="button" className="sort-btn" onClick={() => toggleSort('created_at')}>
                  Added <ArrowUpDown size={12} />
                </button>
              </th>
              <th>Update status</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && [...Array(5)].map((_, i) => (
              <tr key={i}><td colSpan={6}><div className="skeleton h-5" /></td></tr>
            ))}
            {!isLoading && leads.map(lead => (
              <tr
                key={lead.id}
                onClick={() => setSelectedLead(lead)}
                className="cursor-pointer"
                tabIndex={0}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedLead(lead) } }}
              >
                <td>
                  <div className="caller-cell">
                    <span className="lead-avatar">{(lead.name || lead.phone)?.[0]?.toUpperCase() || '?'}</span>
                    <span>
                      <strong>{lead.name || 'Name not added'}</strong>
                      <small>{lead.address || 'Address not added'}</small>
                    </span>
                  </div>
                </td>
                <td>
                  <div className="contact-details">
                    <span><Phone size={13} />{lead.phone}</span>
                    {lead.email && <span><Mail size={13} />{lead.email}</span>}
                  </div>
                </td>
                <td><span className={STATUS_BADGE[lead.status] || 'badge-gray'}>{lead.status}</span></td>
                <td className="capitalize">{lead.source || '—'}</td>
                <td>{format(new Date(lead.created_at), 'MMM d, yyyy')}</td>
                <td onClick={e => e.stopPropagation()}>
                  <select
                    value={lead.status}
                    onChange={e => updateStatus.mutate({ id: lead.id, status: e.target.value })}
                    disabled={updateStatus.isPending}
                    className="lead-status-select"
                    aria-label={`Change status for ${lead.name || lead.phone}`}
                  >
                    {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </td>
              </tr>
            ))}
            {!isLoading && leads.length === 0 && (
              <tr>
                <td colSpan={6} className="table-empty">
                  <Users size={25} className="mx-auto mb-2 opacity-30" />
                  {search || status ? 'No customers match these filters.' : 'No leads yet. Add a contact or wait for your first customer call.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {total > 20 && (
        <div className="table-pagination">
          <p>Showing {(page - 1) * 20 + 1}–{Math.min(page * 20, total)} of {total}</p>
          <div className="flex gap-2">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="btn-secondary text-sm">Previous</button>
            <button onClick={() => setPage(p => p + 1)} disabled={page >= Math.ceil(total / 20)} className="btn-secondary text-sm">Next</button>
          </div>
        </div>
      )}

      {/* Lead Detail Drawer */}
      {selectedLead && (
        <div className="drawer-backdrop" onClick={() => setSelectedLead(null)}>
          <div className="drawer-panel" role="dialog" aria-modal="true" aria-label="Lead details" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: 'var(--line)' }}>
              <div className="flex items-center gap-3 min-w-0">
                <span className="lead-avatar w-10 h-10 text-sm">
                  {(selectedLead.name || selectedLead.phone)?.[0]?.toUpperCase() || '?'}
                </span>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold truncate" style={{ color: 'var(--ink)' }}>
                    {selectedLead.name || 'Unnamed lead'}
                  </h2>
                  <p className="text-xs capitalize" style={{ color: 'var(--muted)' }}>
                    Source: {selectedLead.source || 'Unknown'} · Added {format(new Date(selectedLead.created_at), 'MMM d, yyyy')}
                  </p>
                </div>
              </div>
              <button className="icon-button" onClick={() => setSelectedLead(null)} aria-label="Close lead details">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div className="rounded-xl border p-4 space-y-3" style={{ borderColor: 'var(--line)', background: 'var(--surface-subtle)' }}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>Status</span>
                  <span className={STATUS_BADGE[selectedLead.status] || 'badge-gray'}>{selectedLead.status}</span>
                </div>
                <select
                  value={selectedLead.status}
                  onChange={e => updateStatus.mutate({ id: selectedLead.id, status: e.target.value })}
                  className="input capitalize"
                  aria-label="Update lead status"
                >
                  {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--muted)' }}>Contact details</h3>
                <div className="space-y-2.5 text-sm">
                  <div className="flex items-center gap-2.5" style={{ color: 'var(--ink)' }}>
                    <Phone size={15} style={{ color: 'var(--muted)' }} />
                    <a href={`tel:${selectedLead.phone}`} className="hover:underline">{selectedLead.phone}</a>
                  </div>
                  {selectedLead.email && (
                    <div className="flex items-center gap-2.5" style={{ color: 'var(--ink)' }}>
                      <Mail size={15} style={{ color: 'var(--muted)' }} />
                      <a href={`mailto:${selectedLead.email}`} className="hover:underline">{selectedLead.email}</a>
                    </div>
                  )}
                  <div className="flex items-center gap-2.5" style={{ color: 'var(--ink)' }}>
                    <MapPin size={15} style={{ color: 'var(--muted)' }} />
                    <span>{selectedLead.address || 'No service address saved'}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <Link to="/bookings?create=1" className="btn-primary">
                  <CalendarDays size={15} /> Schedule visit
                </Link>
                <Link to="/messages" className="btn-secondary">
                  <MessageSquare size={15} /> Send SMS
                </Link>
                <Link to={`/calls?search=${encodeURIComponent(selectedLead.phone)}`} className="btn-secondary sm:col-span-2">
                  <Phone size={15} /> View call history
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Lead Modal */}
      {showCreate && (
        <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setShowCreate(false) }}>
          <section className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="create-lead-title">
            <div className="modal-header">
              <div><h2 id="create-lead-title">Add a customer lead</h2><p>Save a contact so calls, messages, and bookings stay together.</p></div>
              <button className="icon-button" onClick={() => setShowCreate(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <form className="modal-body" onSubmit={e => { e.preventDefault(); createLead.mutate(newLead) }}>
              <div className="form-grid">
                <label><span className="form-label">Customer name</span><input className="input" value={newLead.name} onChange={e => setNewLead(f => ({ ...f, name: e.target.value }))} placeholder="Jamie Parker" /></label>
                <label><span className="form-label">Phone number *</span><input className="input" type="tel" required value={newLead.phone} onChange={e => setNewLead(f => ({ ...f, phone: e.target.value }))} placeholder="+1 555 012 3456" /></label>
                <label><span className="form-label">Email</span><input className="input" type="email" value={newLead.email} onChange={e => setNewLead(f => ({ ...f, email: e.target.value }))} placeholder="jamie@example.com" /></label>
                <label>
                  <span className="form-label">Service address</span>
                  <span className="relative block">
                    <MapPin size={15} className="absolute left-3 top-3 opacity-50" />
                    <input className="input pl-9" value={newLead.address} onChange={e => setNewLead(f => ({ ...f, address: e.target.value }))} placeholder="Street, city" />
                  </span>
                </label>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={createLead.isPending}>
                  <UserRoundPlus size={16} />{createLead.isPending ? 'Adding…' : 'Add lead'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
