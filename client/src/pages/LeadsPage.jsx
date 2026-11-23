import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Users, Search, Plus, Phone, Mail, MapPin, Tag } from 'lucide-react'
import { format } from 'date-fns'
import api from '../lib/api'
import toast from 'react-hot-toast'

const STATUS_OPTIONS = ['new', 'qualified', 'booked', 'completed', 'lost', 'unresponsive']
const STATUS_BADGE = {
  new: 'badge-blue', qualified: 'badge-purple', booked: 'badge-green',
  completed: 'badge-gray', lost: 'badge-red', unresponsive: 'badge-yellow',
}

export default function LeadsPage() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const qc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['leads', page, status, search],
    queryFn: () => api.get(`/leads?page=${page}&limit=20${status ? `&status=${status}` : ''}${search ? `&search=${encodeURIComponent(search)}` : ''}`).then(r => r.data),
    keepPreviousData: true,
  })

  const updateStatus = useMutation({
    mutationFn: ({ id, status }) => api.patch(`/leads/${id}`, { status }),
    onSuccess: () => { qc.invalidateQueries(['leads']); toast.success('Lead updated') },
  })

  const leads = data?.leads || []
  const total = data?.total || 0

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Leads</h1>
          <p className="text-sm text-gray-400 mt-0.5">{total} contacts</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-6">
        <div className="relative flex-1 max-w-xs">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
            className="input pl-9" placeholder="Search by name, phone, email…" />
        </div>
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1) }} className="input w-40">
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="card overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr className="text-left text-xs text-gray-400 uppercase tracking-wider">
              <th className="px-6 py-4 font-medium">Lead</th>
              <th className="px-6 py-4 font-medium">Contact</th>
              <th className="px-6 py-4 font-medium">Status</th>
              <th className="px-6 py-4 font-medium">Source</th>
              <th className="px-6 py-4 font-medium">Added</th>
              <th className="px-6 py-4 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {isLoading && [...Array(5)].map((_, i) => (
              <tr key={i}><td colSpan={6} className="px-6 py-4"><div className="h-4 bg-gray-100 rounded animate-pulse" /></td></tr>
            ))}
            {!isLoading && leads.map(lead => (
              <tr key={lead.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-brand-100 text-brand-700 font-bold text-sm flex items-center justify-center">
                      {(lead.name || lead.phone)?.[0]?.toUpperCase()}
                    </div>
                    <div>
                      <p className="font-medium text-gray-900">{lead.name || 'Unknown'}</p>
                      {lead.address && <p className="text-xs text-gray-400 flex items-center gap-1"><MapPin size={10} />{lead.address.substring(0, 30)}</p>}
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <p className="flex items-center gap-1 text-gray-600"><Phone size={12} />{lead.phone}</p>
                  {lead.email && <p className="flex items-center gap-1 text-gray-400 text-xs mt-0.5"><Mail size={10} />{lead.email}</p>}
                </td>
                <td className="px-6 py-4">
                  <span className={STATUS_BADGE[lead.status] || 'badge-gray'}>{lead.status}</span>
                </td>
                <td className="px-6 py-4 text-gray-400 capitalize">{lead.source}</td>
                <td className="px-6 py-4 text-gray-400 text-xs">{format(new Date(lead.created_at), 'MMM d, yyyy')}</td>
                <td className="px-6 py-4">
                  <select
                    value={lead.status}
                    onChange={e => updateStatus.mutate({ id: lead.id, status: e.target.value })}
                    className="text-xs border border-gray-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-brand-500"
                  >
                    {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </td>
              </tr>
            ))}
            {!isLoading && leads.length === 0 && (
              <tr><td colSpan={6} className="px-6 py-12 text-center text-gray-400">No leads found</td></tr>
            )}
          </tbody>
        </table>
        {total > 20 && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100">
            <p className="text-sm text-gray-400">Showing {(page - 1) * 20 + 1}–{Math.min(page * 20, total)} of {total}</p>
            <div className="flex gap-2">
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="btn-secondary text-sm py-1.5 px-3">Prev</button>
              <button onClick={() => setPage(p => p + 1)} disabled={page >= Math.ceil(total / 20)} className="btn-secondary text-sm py-1.5 px-3">Next</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
