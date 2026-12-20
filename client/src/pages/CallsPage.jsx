import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Phone, PhoneMissed, Search, SlidersHorizontal, X,
  MessageSquare, User, Bot, Clock, ArrowUpDown,
} from 'lucide-react'
import { format } from 'date-fns'
import { Link, useSearchParams } from 'react-router-dom'
import api from '../lib/api'

function parseLegacyTranscript(transcript) {
  if (!transcript) return []
  return transcript.split(/\r?\n/).map((line) => {
    const match = line.match(/^(Caller|Customer|User|AI|Assistant|Call):\s*(.*)$/i)
    if (!match) return null
    const role = /^(caller|customer|user)$/i.test(match[1]) ? 'user'
      : /^(ai|assistant)$/i.test(match[1]) ? 'assistant'
        : 'system'
    return { role, content: match[2] }
  }).filter(Boolean)
}

export default function CallsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState(searchParams.get('search') || '')
  const [missedOnly, setMissedOnly] = useState(searchParams.get('missed') === 'true')
  const [page, setPage] = useState(1)
  const [sortBy, setSortBy] = useState('created_at')
  const [sortDir, setSortDir] = useState('desc')
  const [selectedCallId, setSelectedCallId] = useState(searchParams.get('call') || null)

  // Deep-link sync
  useEffect(() => {
    const paramCall = searchParams.get('call')
    if (paramCall) setSelectedCallId(paramCall)
  }, [searchParams])

  // Escape closes drawer
  useEffect(() => {
    if (!selectedCallId) return
    const onKey = (e) => {
      if (e.key === 'Escape') closeDrawer()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedCallId])

  const closeDrawer = () => {
    setSelectedCallId(null)
    if (searchParams.has('call')) {
      const next = new URLSearchParams(searchParams)
      next.delete('call')
      setSearchParams(next, { replace: true })
    }
  }

  const { data, isLoading } = useQuery({
    queryKey: ['calls', page, missedOnly, search],
    queryFn: () =>
      api.get(`/calls?page=${page}&limit=20${missedOnly ? '&missed=true' : ''}${search ? `&search=${encodeURIComponent(search)}` : ''}`).then(r => r.data),
  })

  const { data: callDetail, isLoading: detailLoading, isError: detailError } = useQuery({
    queryKey: ['call-detail', selectedCallId],
    queryFn: () => api.get(`/calls/${selectedCallId}`).then(r => r.data),
    enabled: Boolean(selectedCallId),
  })

  const toggleSort = (col) => {
    if (sortBy === col) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'))
    else { setSortBy(col); setSortDir('desc') }
  }

  const calls = useMemo(() => {
    const list = [...(data?.calls || [])]
    list.sort((a, b) => {
      const av = sortBy === 'duration' ? (a.duration || 0) : new Date(a.created_at).getTime()
      const bv = sortBy === 'duration' ? (b.duration || 0) : new Date(b.created_at).getTime()
      return sortDir === 'asc' ? av - bv : bv - av
    })
    return list
  }, [data?.calls, sortBy, sortDir])

  const total = data?.total || 0
  const conversation = callDetail?.conversations?.[0]
  const transcriptMessages = conversation?.messages?.length
    ? conversation.messages
    : parseLegacyTranscript(callDetail?.transcript)
  const extractedState = conversation?.state || callDetail?.ai_data || {}
  const booking = callDetail?.bookings?.[0]
  const requestStatus = booking?.status || (extractedState.request_created ? 'pending' : null)

  return (
    <div className="page-wrap">
      <div className="page-heading">
        <div>
          <h1>Calls</h1>
          <p>{total} {total === 1 ? 'conversation' : 'conversations'} in your call history.</p>
        </div>
      </div>

      <div className="calls-toolbar">
        <label className="calls-search">
          <Search size={17} />
          <input
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1) }}
            placeholder="Search phone number or summary"
            aria-label="Search calls"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="opacity-60 hover:opacity-100">
              <X size={15} />
            </button>
          )}
        </label>
        <label className={`filter-toggle ${missedOnly ? 'filter-toggle-on' : ''}`}>
          <SlidersHorizontal size={15} />
          <span>Missed calls</span>
          <input
            type="checkbox"
            checked={missedOnly}
            onChange={e => { setMissedOnly(e.target.checked); setPage(1) }}
          />
          <span className="toggle-track" aria-hidden="true"><span /></span>
        </label>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Caller</th>
              <th>Result</th>
              <th>
                <button type="button" className="sort-btn" onClick={() => toggleSort('duration')}>
                  Duration <ArrowUpDown size={12} />
                </button>
              </th>
              <th>Call summary</th>
              <th>
                <button type="button" className="sort-btn" onClick={() => toggleSort('created_at')}>
                  Received <ArrowUpDown size={12} />
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {isLoading && [...Array(5)].map((_, i) => (
              <tr key={i}><td colSpan={5}><div className="skeleton h-5" /></td></tr>
            ))}
            {!isLoading && calls.map(call => (
              <tr
                key={call.id}
                onClick={() => setSelectedCallId(call.id)}
                className="cursor-pointer"
                tabIndex={0}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedCallId(call.id) } }}
                title="Click to view call conversation"
              >
                <td>
                  <div className="caller-cell">
                    <span className={`caller-icon ${call.missed ? 'caller-missed' : ''}`}>
                      {call.missed ? <PhoneMissed size={15} /> : <Phone size={15} />}
                    </span>
                    <span>
                      <strong>{call.leads?.name || call.from_number || 'Unknown caller'}</strong>
                      <small>{call.from_number}</small>
                    </span>
                  </div>
                </td>
                <td>
                  {call.missed
                    ? <span className="call-result-missed">Missed{call.textback_sent ? ' · Text-back sent' : ''}</span>
                    : <span className="call-result-received">{String(call.status || 'received').replaceAll('_', ' ')}</span>}
                </td>
                <td>{call.duration ? `${Math.floor(call.duration / 60)}m ${call.duration % 60}s` : '—'}</td>
                <td className="call-summary">
                  {call.summary || <span style={{ color: 'var(--muted-light)' }}>Summary not available</span>}
                </td>
                <td>{format(new Date(call.created_at), 'MMM d, h:mm a')}</td>
              </tr>
            ))}
            {!isLoading && calls.length === 0 && (
              <tr>
                <td colSpan={5} className="table-empty">
                  {search || missedOnly ? 'No calls match these filters.' : 'No calls yet. New customer calls will appear here.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {total > 20 && (
        <div className="table-pagination">
          <p>Page {page} of {Math.ceil(total / 20)}</p>
          <div className="flex gap-2">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="btn-secondary text-sm">Previous</button>
            <button onClick={() => setPage(p => p + 1)} disabled={page >= Math.ceil(total / 20)} className="btn-secondary text-sm">Next</button>
          </div>
        </div>
      )}

      {selectedCallId && (
        <div className="drawer-backdrop" onClick={closeDrawer}>
          <div
            className="drawer-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Call details"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: 'var(--line)' }}>
              <div>
                <h2 className="text-lg font-semibold" style={{ color: 'var(--ink)' }}>
                  {callDetail?.leads?.name || callDetail?.from_number || 'Call Details'}
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                  {callDetail?.from_number} · {callDetail?.status || 'loading'}
                  {callDetail?.duration ? ` · ${Math.floor(callDetail.duration / 60)}m ${callDetail.duration % 60}s` : ''}
                </p>
              </div>
              <button onClick={closeDrawer} className="icon-button" aria-label="Close call details">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {detailLoading && (
                <div className="space-y-3">
                  <div className="skeleton h-28 rounded-xl" />
                  <div className="skeleton h-16 rounded-xl" />
                  <div className="skeleton h-16 rounded-xl" />
                </div>
              )}
              {detailError && (
                <p className="text-sm text-red-600 dark:text-red-400">
                  Could not load this call's details. Please reopen the call to try again.
                </p>
              )}

              {!detailLoading && callDetail && (
                <>
                  <div className="rounded-xl border p-4" style={{ borderColor: 'var(--line)', background: 'var(--surface-subtle)' }}>
                    <h3 className="text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--muted)' }}>
                      Captured Call Info ({conversation?.status || 'no conversation'})
                    </h3>
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div><span style={{ color: 'var(--muted)' }}>Name:</span> <span className="font-medium" style={{ color: 'var(--ink)' }}>{extractedState.customer_name || '—'}</span></div>
                      <div><span style={{ color: 'var(--muted)' }}>Callback:</span> <span className="font-medium" style={{ color: 'var(--ink)' }}>{extractedState.customer_phone || callDetail.from_number || '—'}</span></div>
                      <div><span style={{ color: 'var(--muted)' }}>Service:</span> <span className="font-medium" style={{ color: 'var(--ink)' }}>{extractedState.service_type || '—'}</span></div>
                      <div><span style={{ color: 'var(--muted)' }}>Urgency:</span> <span className="font-medium" style={{ color: 'var(--ink)' }}>{extractedState.urgency || '—'}</span></div>
                      <div className="col-span-2"><span style={{ color: 'var(--muted)' }}>Issue:</span> <span className="font-medium" style={{ color: 'var(--ink)' }}>{extractedState.description || '—'}</span></div>
                      <div className="col-span-2"><span style={{ color: 'var(--muted)' }}>Address:</span> <span className="font-medium" style={{ color: 'var(--ink)' }}>{extractedState.customer_address || '—'}</span></div>
                      <div><span style={{ color: 'var(--muted)' }}>Preferred:</span> <span className="font-medium" style={{ color: 'var(--ink)' }}>{[extractedState.preferred_date, extractedState.preferred_time].filter(Boolean).join(' ') || '—'}</span></div>
                      <div><span style={{ color: 'var(--muted)' }}>Request:</span> <span className="font-medium capitalize" style={{ color: 'var(--ink)' }}>{requestStatus ? requestStatus.replaceAll('_', ' ') : 'Not created'}</span></div>
                    </div>
                    <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t" style={{ borderColor: 'var(--line)' }}>
                      <Link to="/messages" className="btn-secondary text-xs py-1.5 px-3">
                        <MessageSquare size={13} /> Open Messages
                      </Link>
                      {booking?.id && (
                        <Link to={`/bookings?highlight=${booking.id}`} className="btn-secondary text-xs py-1.5 px-3">
                          View Booking
                        </Link>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider mb-3 flex items-center gap-1.5" style={{ color: 'var(--muted)' }}>
                      <MessageSquare size={14} /> Conversation ({transcriptMessages.length} messages)
                    </h3>

                    {transcriptMessages.length === 0 ? (
                      <p className="text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
                        {callDetail.missed
                          ? 'This call was not answered, so there is no AI conversation to display.'
                          : 'No recognized speech was saved for this call. Call audio recording is not currently attached.'}
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {transcriptMessages.map((msg, idx) => {
                          const isUser = msg.role === 'user'
                          if (msg.role === 'system' || msg.event === 'no_speech') {
                            return (
                              <div key={idx} className="rounded-lg bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-center text-xs text-amber-800 dark:text-amber-300">
                                {msg.content}
                                {msg.timestamp && <span className="ml-2 opacity-75">{format(new Date(msg.timestamp), 'h:mm:ss a')}</span>}
                              </div>
                            )
                          }
                          return (
                            <div key={idx} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                              <div
                                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                                  isUser
                                    ? 'bg-teal-600 text-white rounded-br-sm'
                                    : 'rounded-bl-sm'
                                }`}
                                style={isUser ? undefined : { background: 'var(--surface-subtle)', color: 'var(--ink)' }}
                              >
                                <div className="flex items-center gap-1.5 text-[11px] opacity-75 mb-1">
                                  {isUser ? <User size={11} /> : <Bot size={11} />}
                                  <span>{isUser ? 'Caller' : 'AI Receptionist'}</span>
                                  {msg.timestamp && (
                                    <span className="ml-1 flex items-center gap-0.5">
                                      <Clock size={10} />
                                      {format(new Date(msg.timestamp), 'h:mm:ss a')}
                                    </span>
                                  )}
                                </div>
                                <p className="whitespace-pre-wrap">{msg.content}</p>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
