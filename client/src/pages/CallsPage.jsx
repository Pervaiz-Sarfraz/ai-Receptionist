import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Phone, PhoneMissed, Clock, Search, Filter } from 'lucide-react'
import { format } from 'date-fns'
import api from '../lib/api'

export default function CallsPage() {
  const [search, setSearch] = useState('')
  const [missedOnly, setMissedOnly] = useState(false)
  const [page, setPage] = useState(1)

  const { data, isLoading } = useQuery({
    queryKey: ['calls', page, missedOnly],
    queryFn: () => api.get(`/calls?page=${page}&limit=20${missedOnly ? '&missed=true' : ''}`).then(r => r.data),
  })

  const calls = data?.calls || []
  const total = data?.total || 0

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Calls</h1>
          <p className="text-sm text-gray-400 mt-0.5">{total} total calls</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
            <input type="checkbox" checked={missedOnly} onChange={e => { setMissedOnly(e.target.checked); setPage(1) }}
              className="rounded border-gray-300 text-brand-600" />
            Missed only
          </label>
        </div>
      </div>

      <div className="card overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr className="text-left text-xs text-gray-400 uppercase tracking-wider">
              <th className="px-6 py-4 font-medium">Caller</th>
              <th className="px-6 py-4 font-medium">Status</th>
              <th className="px-6 py-4 font-medium">Duration</th>
              <th className="px-6 py-4 font-medium">AI Summary</th>
              <th className="px-6 py-4 font-medium">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {isLoading && [...Array(5)].map((_, i) => (
              <tr key={i}><td colSpan={5} className="px-6 py-4"><div className="h-4 bg-gray-100 rounded animate-pulse" /></td></tr>
            ))}
            {!isLoading && calls.map(call => (
              <tr key={call.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center ${call.missed ? 'bg-red-100' : 'bg-brand-100'}`}>
                      {call.missed ? <PhoneMissed size={14} className="text-red-500" /> : <Phone size={14} className="text-brand-600" />}
                    </div>
                    <div>
                      <p className="font-medium text-gray-900">{call.leads?.name || call.from_number}</p>
                      <p className="text-xs text-gray-400">{call.from_number}</p>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4">
                  {call.missed
                    ? <span className="badge-red">Missed {call.textback_sent && '· Text-back ✓'}</span>
                    : <span className="badge-green">{call.status}</span>}
                </td>
                <td className="px-6 py-4 text-gray-500">
                  {call.duration ? `${Math.floor(call.duration / 60)}m ${call.duration % 60}s` : '—'}
                </td>
                <td className="px-6 py-4 text-gray-500 max-w-xs truncate">{call.summary || '—'}</td>
                <td className="px-6 py-4 text-gray-400 text-xs">
                  {format(new Date(call.created_at), 'MMM d, h:mm a')}
                </td>
              </tr>
            ))}
            {!isLoading && calls.length === 0 && (
              <tr><td colSpan={5} className="px-6 py-12 text-center text-gray-400">No calls found</td></tr>
            )}
          </tbody>
        </table>
        {total > 20 && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100">
            <p className="text-sm text-gray-400">Page {page} of {Math.ceil(total / 20)}</p>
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
