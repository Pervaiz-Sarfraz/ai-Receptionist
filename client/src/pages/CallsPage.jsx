import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Phone, PhoneMissed, Search, SlidersHorizontal, X, MessageSquare, User, Bot, Clock } from 'lucide-react'
import { format } from 'date-fns'
import { useSearchParams } from 'react-router-dom'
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
  const [search, setSearch] = useState('')
  const [searchParams] = useSearchParams()
  const [missedOnly, setMissedOnly] = useState(searchParams.get('missed') === 'true')
  const [page, setPage] = useState(1)
  const [selectedCallId, setSelectedCallId] = useState(null)

  const { data, isLoading } = useQuery({
    queryKey: ['calls', page, missedOnly, search],
    queryFn: () => api.get(`/calls?page=${page}&limit=20${missedOnly ? '&missed=true' : ''}${search ? `&search=${encodeURIComponent(search)}` : ''}`).then(r => r.data),
  })

  const { data: callDetail, isLoading: detailLoading, isError: detailError } = useQuery({
    queryKey: ['call-detail', selectedCallId],
    queryFn: () => api.get(`/calls/${selectedCallId}`).then(r => r.data),
    enabled: Boolean(selectedCallId),
  })

  const calls = data?.calls || []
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
          <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} placeholder="Search phone number or summary" aria-label="Search calls" />
        </label>
        <label className={`filter-toggle ${missedOnly ? 'filter-toggle-on' : ''}`}>
          <SlidersHorizontal size={15} />
          <span>Missed calls</span>
          <input type="checkbox" checked={missedOnly} onChange={e => { setMissedOnly(e.target.checked); setPage(1) }} />
          <span className="toggle-track" aria-hidden="true"><span /></span>
        </label>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead><tr><th>Caller</th><th>Result</th><th>Duration</th><th>Call summary</th><th>Received</th></tr></thead>
          <tbody>
            {isLoading && [...Array(5)].map((_, i) => <tr key={i}><td colSpan={5}><div className="h-4 animate-pulse rounded bg-gray-100" /></td></tr>)}
            {!isLoading && calls.map(call => (
              <tr
                key={call.id}
                onClick={() => setSelectedCallId(call.id)}
                className="cursor-pointer hover:bg-gray-50 transition-colors"
                title="Click to view call conversation"
              >
                <td>
                  <div className="caller-cell">
                    <span className={`caller-icon ${call.missed ? 'caller-missed' : ''}`}>{call.missed ? <PhoneMissed size={15} /> : <Phone size={15} />}</span>
                    <span><strong>{call.leads?.name || call.from_number || 'Unknown caller'}</strong><small>{call.from_number}</small></span>
                  </div>
                </td>
                <td>
                  {call.missed
                    ? <span className="call-result-missed">Missed{call.textback_sent ? ' · Text-back sent' : ''}</span>
                    : <span className="call-result-received">{String(call.status || 'received').replaceAll('_', ' ')}</span>}
                </td>
                <td>{call.duration ? `${Math.floor(call.duration / 60)}m ${call.duration % 60}s` : '—'}</td>
                <td className="call-summary">{call.summary || <span className="text-gray-400">Summary not available</span>}</td>
                <td>{format(new Date(call.created_at), 'MMM d, h:mm a')}</td>
              </tr>
            ))}
            {!isLoading && calls.length === 0 && (
              <tr><td colSpan={5} className="table-empty">{search || missedOnly ? 'No calls match these filters.' : 'No calls yet. New customer calls will appear here.'}</td></tr>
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
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => setSelectedCallId(null)}>
          <div
            className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  {callDetail?.leads?.name || callDetail?.from_number || 'Call Details'}
                </h2>
                <p className="text-xs text-gray-500">
                  {callDetail?.from_number} · {callDetail?.status || 'loading'}
                  {callDetail?.duration ? ` · ${Math.floor(callDetail.duration / 60)}m ${callDetail.duration % 60}s` : ''}
                </p>
              </div>
              <button
                onClick={() => setSelectedCallId(null)}
                className="p-2 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100"
                aria-label="Close call details"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {detailLoading && <p className="text-sm text-gray-500">Loading conversation...</p>}
              {detailError && <p className="text-sm text-red-600">Could not load this call's details. Please reopen the call to try again.</p>}

              {!detailLoading && callDetail && (
                <>
                  {/* Extracted AI Job Data */}
                  <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-3">
                      Captured Call Info ({conversation?.status || 'no conversation'})
                    </h3>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div><span className="text-gray-500">Name:</span> <span className="font-medium text-gray-900">{extractedState.customer_name || '—'}</span></div>
                      <div><span className="text-gray-500">Callback:</span> <span className="font-medium text-gray-900">{extractedState.customer_phone || callDetail.from_number || '—'}</span></div>
                      <div><span className="text-gray-500">Service:</span> <span className="font-medium text-gray-900">{extractedState.service_type || '—'}</span></div>
                      <div><span className="text-gray-500">Urgency:</span> <span className="font-medium text-gray-900">{extractedState.urgency || '—'}</span></div>
                      <div className="col-span-2"><span className="text-gray-500">Issue:</span> <span className="font-medium text-gray-900">{extractedState.description || '—'}</span></div>
                      <div className="col-span-2"><span className="text-gray-500">Address:</span> <span className="font-medium text-gray-900">{extractedState.customer_address || '—'}</span></div>
                      <div><span className="text-gray-500">Preferred:</span> <span className="font-medium text-gray-900">{[extractedState.preferred_date, extractedState.preferred_time].filter(Boolean).join(' ') || '—'}</span></div>
                      <div><span className="text-gray-500">Request:</span> <span className="font-medium text-gray-900">{requestStatus ? requestStatus.replaceAll('_', ' ') : 'Not created'}</span></div>
                      {booking?.notes && <div className="col-span-2 text-gray-500">{booking.notes}</div>}
                    </div>
                  </div>

                  {/* Conversation Transcript */}
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-3 flex items-center gap-1.5">
                      <MessageSquare size={14} /> Conversation ({transcriptMessages.length} messages)
                    </h3>

                    {transcriptMessages.length === 0 ? (
                      <p className="text-sm text-gray-500">
                        {callDetail.missed
                          ? 'This call was not answered, so there is no AI conversation to display.'
                          : 'No recognized speech was saved for this call. The app does not currently attach a call audio recording, so there is no audio to transcribe retroactively.'}
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {transcriptMessages.map((msg, idx) => {
                          const isUser = msg.role === 'user'
                          if (msg.role === 'system' || msg.event === 'no_speech') {
                            return (
                              <div key={idx} className="rounded-lg bg-amber-50 px-3 py-2 text-center text-xs text-amber-800">
                                {msg.content}
                                {msg.timestamp && <span className="ml-2 text-amber-600">{format(new Date(msg.timestamp), 'h:mm:ss a')}</span>}
                              </div>
                            )
                          }
                          return (
                            <div key={idx} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                              <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                                isUser
                                  ? 'bg-brand-600 text-white rounded-br-sm'
                                  : 'bg-gray-100 text-gray-900 rounded-bl-sm'
                              }`}>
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
