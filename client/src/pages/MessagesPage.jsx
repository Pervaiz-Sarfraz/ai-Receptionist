import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { MessageSquare, ArrowUpRight, ArrowDownLeft, Send, ArrowLeft } from 'lucide-react'
import { format } from 'date-fns'
import api from '../lib/api'
import toast from 'react-hot-toast'

const TYPE_BADGE = {
  confirmation: 'badge-green', reminder: 'badge-blue',
  missed_call: 'badge-red', review_request: 'badge-purple',
  payment: 'badge-yellow', general: 'badge-gray',
}

export default function MessagesPage() {
  const [selectedLead, setSelectedLead] = useState(null)
  const [threadMessage, setThreadMessage] = useState('')
  const [sendTo, setSendTo] = useState('')
  const [newMessage, setNewMessage] = useState('')

  const { data: activityData, isLoading } = useQuery({
    queryKey: ['activity'],
    queryFn: () => api.get('/dashboard/activity').then(r => r.data),
    refetchInterval: 10000,
  })

  const { data: threadData, isLoading: threadLoading } = useQuery({
    queryKey: ['sms-thread', selectedLead],
    queryFn: () => api.get(`/sms/thread/${selectedLead}`).then(r => r.data),
    enabled: !!selectedLead,
    refetchInterval: 5000,
  })

  const qc = useQueryClient()
  const sendSMS = useMutation({
    mutationFn: ({ to, message }) => api.post('/sms/send', { to, message }),
    onSuccess: (_data, vars) => {
      toast.success('SMS sent!')
      if (vars.source === 'thread') setThreadMessage('')
      else {
        setNewMessage('')
        setSendTo('')
      }
      qc.invalidateQueries({ queryKey: ['activity'] })
      if (selectedLead) qc.invalidateQueries({ queryKey: ['sms-thread', selectedLead] })
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to send SMS'),
  })

  const messages = activityData?.activity || []

  const leadMap = {}
  messages.forEach(m => {
    if (m.lead_id && m.leads) {
      leadMap[m.lead_id] = m.leads
    }
  })

  const thread = threadData?.messages || []

  return (
    <div className="page-wrap">
      <div className="page-heading">
        <div>
          <h1>Messages</h1>
          <p>SMS activity — inbound and outbound conversations.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Contacts */}
        <div className="card p-0 overflow-hidden">
          <div className="px-4 py-3 border-b font-semibold text-sm" style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>
            Recent Contacts
          </div>
          <div className="divide-y max-h-[500px] overflow-y-auto" style={{ borderColor: 'var(--line-subtle)' }}>
            {Object.entries(leadMap).map(([leadId, lead]) => {
              const active = selectedLead === leadId
              return (
                <button
                  key={leadId}
                  type="button"
                  onClick={() => setSelectedLead(leadId)}
                  className="w-full text-left px-4 py-3 transition-colors flex items-center gap-3"
                  style={{
                    background: active ? 'var(--accent-soft)' : 'transparent',
                    borderColor: 'var(--line-subtle)',
                  }}
                >
                  <div
                    className="w-9 h-9 rounded-full font-bold text-sm flex items-center justify-center flex-shrink-0"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {(lead.name || lead.phone)?.[0]?.toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm truncate" style={{ color: 'var(--ink)' }}>{lead.name || 'Unknown'}</p>
                    <p className="text-xs truncate" style={{ color: 'var(--muted)' }}>{lead.phone}</p>
                  </div>
                </button>
              )
            })}
            {Object.keys(leadMap).length === 0 && (
              <p className="p-6 text-sm text-center" style={{ color: 'var(--muted)' }}>No conversations yet</p>
            )}
          </div>
        </div>

        {/* Right: Thread or activity feed */}
        <div className="lg:col-span-2 card p-0 overflow-hidden flex flex-col">
          {selectedLead ? (
            <>
              <div className="px-4 py-3 border-b flex items-center gap-3" style={{ borderColor: 'var(--line)' }}>
                <button
                  type="button"
                  onClick={() => setSelectedLead(null)}
                  className="icon-button w-8 h-8"
                  aria-label="Back to all activity"
                >
                  <ArrowLeft size={15} />
                </button>
                <div
                  className="w-8 h-8 rounded-full font-bold text-sm flex items-center justify-center flex-shrink-0"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  {(leadMap[selectedLead]?.name || leadMap[selectedLead]?.phone)?.[0]?.toUpperCase()}
                </div>
                <div>
                  <p className="font-semibold text-sm" style={{ color: 'var(--ink)' }}>{leadMap[selectedLead]?.name || 'Unknown'}</p>
                  <p className="text-xs" style={{ color: 'var(--muted)' }}>{leadMap[selectedLead]?.phone}</p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[380px]">
                {threadLoading && <p className="text-center text-sm" style={{ color: 'var(--muted)' }}>Loading…</p>}
                {thread.map(msg => (
                  <div key={msg.id} className={`flex ${msg.direction === 'outbound' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm ${
                        msg.direction === 'outbound'
                          ? 'bg-teal-600 text-white rounded-br-sm'
                          : 'rounded-bl-sm'
                      }`}
                      style={msg.direction === 'outbound' ? undefined : { background: 'var(--surface-subtle)', color: 'var(--ink)' }}
                    >
                      <p className="whitespace-pre-wrap">{msg.body}</p>
                      {msg.media_urls?.map((url, i) => (
                        <img key={i} src={url} alt="MMS attachment" className="mt-2 rounded-lg max-w-full" />
                      ))}
                      <p className={`text-[11px] mt-1 ${msg.direction === 'outbound' ? 'text-teal-100' : 'opacity-60'}`}>
                        {format(new Date(msg.created_at), 'h:mm a')}
                        {msg.type !== 'general' && ` · ${msg.type.replace('_', ' ')}`}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-4 border-t" style={{ borderColor: 'var(--line)' }}>
                <div className="flex gap-2">
                  <textarea
                    value={threadMessage}
                    onChange={e => setThreadMessage(e.target.value)}
                    placeholder="Type a message…"
                    rows={2}
                    className="input resize-none flex-1 text-sm"
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        if (threadMessage.trim()) {
                          sendSMS.mutate({ to: leadMap[selectedLead]?.phone, message: threadMessage.trim(), source: 'thread' })
                        }
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (threadMessage.trim()) {
                        sendSMS.mutate({ to: leadMap[selectedLead]?.phone, message: threadMessage.trim(), source: 'thread' })
                      }
                    }}
                    disabled={!threadMessage.trim() || sendSMS.isPending}
                    className="btn-primary px-4 self-end"
                    aria-label="Send SMS"
                  >
                    <Send size={16} />
                  </button>
                </div>
                <p className="text-xs mt-1.5" style={{ color: 'var(--muted)' }}>Enter to send · Shift+Enter for new line</p>
              </div>
            </>
          ) : (
            <div className="p-4 space-y-2 overflow-y-auto max-h-[500px]">
              <p className="text-xs font-semibold uppercase tracking-wider mb-3" style={{ color: 'var(--muted)' }}>All Activity</p>
              {isLoading && [...Array(4)].map((_, i) => (
                <div key={i} className="skeleton h-14 rounded-xl" />
              ))}
              {!isLoading && messages.map(msg => (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => { if (msg.lead_id) setSelectedLead(msg.lead_id) }}
                  className="w-full text-left flex items-start gap-3 p-2.5 rounded-xl transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <div className={`mt-0.5 p-1.5 rounded-lg flex-shrink-0 ${
                    msg.direction === 'inbound'
                      ? 'bg-blue-100 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-700/60 dark:text-slate-300'
                  }`}>
                    {msg.direction === 'inbound' ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <p className="text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>
                        {msg.leads?.name || (msg.direction === 'inbound' ? msg.from_number : msg.to_number)}
                      </p>
                      <span className={`${TYPE_BADGE[msg.type] || 'badge-gray'} text-[11px]`}>{msg.type?.replace('_', ' ')}</span>
                    </div>
                    <p className="text-xs truncate" style={{ color: 'var(--muted)' }}>{msg.body}</p>
                  </div>
                  <p className="text-xs flex-shrink-0" style={{ color: 'var(--muted-light)' }}>
                    {format(new Date(msg.created_at), 'h:mm a')}
                  </p>
                </button>
              ))}
              {!isLoading && messages.length === 0 && (
                <div className="empty-panel">
                  <MessageSquare size={32} />
                  <h2>No messages yet</h2>
                  <p>Incoming and outgoing SMS conversations will appear here.</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Quick send to new number (separate state from thread compose) */}
      <div className="card mt-6">
        <h2 className="section-title mb-4 flex items-center gap-2"><Send size={16} /> Send to New Number</h2>
        <form
          className="flex flex-col sm:flex-row gap-3"
          onSubmit={e => {
            e.preventDefault()
            if (sendTo.trim() && newMessage.trim()) {
              sendSMS.mutate({ to: sendTo.trim(), message: newMessage.trim(), source: 'quick' })
            }
          }}
        >
          <input
            value={sendTo}
            onChange={e => setSendTo(e.target.value)}
            className="input sm:w-52"
            placeholder="+1 555 000 0000"
            aria-label="Recipient phone number"
          />
          <input
            value={newMessage}
            onChange={e => setNewMessage(e.target.value)}
            className="input flex-1"
            placeholder="Type your message…"
            aria-label="Message text"
          />
          <button
            type="submit"
            disabled={!sendTo.trim() || !newMessage.trim() || sendSMS.isPending}
            className="btn-primary px-5 flex-shrink-0"
          >
            {sendSMS.isPending ? 'Sending…' : 'Send'}
          </button>
        </form>
      </div>
    </div>
  )
}
