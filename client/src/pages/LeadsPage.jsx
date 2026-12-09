import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Users, Search, Plus, Phone, Mail, MapPin, X, UserRoundPlus } from 'lucide-react'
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
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [showCreate, setShowCreate] = useState(false)
  const [newLead, setNewLead] = useState(EMPTY_LEAD)
  const qc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['leads', page, status, search],
    queryFn: () => api.get(`/leads?page=${page}&limit=20${status ? `&status=${status}` : ''}${search ? `&search=${encodeURIComponent(search)}` : ''}`).then(r => r.data),
    keepPreviousData: true,
  })

  const updateStatus = useMutation({
    mutationFn: ({ id, status }) => api.patch(`/leads/${id}`, { status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['leads'] }); toast.success('Lead updated') },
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

  const leads = data?.leads || []
  const total = data?.total || 0

  return (
    <div className="page-wrap">
      <div className="page-heading">
        <div>
          <h1>Leads</h1>
          <p>{total} customer {total === 1 ? 'contact' : 'contacts'} · Track every new service request.</p>
        </div>
        <button className="btn-primary flex items-center gap-2" onClick={() => setShowCreate(true)}><Plus size={17} /> Add lead</button>
      </div>

      <div className="list-toolbar">
        <label className="calls-search lead-search">
          <Search size={17} />
          <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} className="!h-10" placeholder="Search by name, phone, or email" aria-label="Search leads" />
        </label>
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1) }} className="input status-select" aria-label="Filter leads by status">
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Customer</th><th>Contact</th><th>Status</th><th>Source</th><th>Added</th><th>Update status</th></tr></thead>
          <tbody>
            {isLoading && [...Array(5)].map((_, i) => <tr key={i}><td colSpan={6}><div className="h-4 animate-pulse rounded bg-gray-100" /></td></tr>)}
            {!isLoading && leads.map(lead => (
              <tr key={lead.id}>
                <td>
                  <div className="caller-cell">
                    <span className="lead-avatar">{(lead.name || lead.phone)?.[0]?.toUpperCase() || '?'}</span>
                    <span><strong>{lead.name || 'Name not added'}</strong><small>{lead.address || 'Address not added'}</small></span>
                  </div>
                </td>
                <td><div className="contact-details"><span><Phone size={13} />{lead.phone}</span>{lead.email && <span><Mail size={13} />{lead.email}</span>}</div></td>
                <td><span className={STATUS_BADGE[lead.status] || 'badge-gray'}>{lead.status}</span></td>
                <td className="capitalize">{lead.source || '—'}</td>
                <td>{format(new Date(lead.created_at), 'MMM d, yyyy')}</td>
                <td>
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
              <tr><td colSpan={6} className="table-empty">
                <Users size={25} className="mx-auto mb-2 text-gray-300" />
                {search || status ? 'No customers match these filters.' : 'No leads yet. Add a contact or wait for your first customer call.'}
              </td></tr>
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
                <label><span className="form-label">Service address</span><span className="relative block"><MapPin size={15} className="absolute left-3 top-3 text-gray-400" /><input className="input pl-9" value={newLead.address} onChange={e => setNewLead(f => ({ ...f, address: e.target.value }))} placeholder="Street, city" /></span></label>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
                <button type="submit" className="btn-primary flex items-center gap-2" disabled={createLead.isPending}><UserRoundPlus size={16} />{createLead.isPending ? 'Adding…' : 'Add lead'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
