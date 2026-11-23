import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { MessageSquare, ArrowUpRight, ArrowDownLeft, Send, Image } from 'lucide-react'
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
  const [sendTo, setSendTo] = useState('')
  const [message, setMessage] = useState('')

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
    onSuccess: () => {
      toast.success('SMS sent!')
      setMessage('')
      qc.invalidateQueries(['activity'])
      if (selectedLead) qc.invalidateQueries(['sms-thread', selectedLead])
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to send SMS'),
  })

  const messages = activityData?.activity || []

  // Get unique leads from messages
  const leadMap = {}
  messages.forEach(m => {
    if (m.lead_id && m.leads) {
      leadMap[m.lead_id] = m.leads
    }
  })

  const thread = threadData?.messages || []

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Messages</h1>
        <p className="text-sm text-gray-400 mt-0.5">SMS activity — inbound and outbound</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Contacts / Recent activity */}
        <div className="card p-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 font-medium text-sm text-gray-700">Recent Contacts</div>
          <div className="divide-y divide-gray-50 max-h-[500px] overflow-y-auto">
            {Object.entries(leadMap).map(([leadId, lead]) => (
              <button key={leadId}
                onClick={() => setSelectedLead(leadId)}
                className={`w-full text-left px-4 py-3 hover:bg-gray-50 transition-colors flex items-center gap-3 ${selectedLead === leadId ? 'bg-brand-50' : ''}`}>
                <div className="w-9 h-9 rounded-full bg-brand-100 text-brand-700 font-bold text-sm flex items-center justify-center flex-shrink-0">
                  {(lead.name || lead.phone)?.[0]?.toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="font-medium text-sm text-gray-900 truncate">{lead.name || 'Unknown'}</p>
                  <p className="text-xs text-gray-400">{lead.phone}</p>
                </div>
              </button>
            ))}
            {Object.keys(leadMap).length === 0 && (
              <p className="p-4 text-sm text-gray-400 text-center">No conversations yet</p>
            )}
          </div>
        </div>

        {/* Right: Thread or activity feed */}
        <div className="lg:col-span-2 card p-0 overflow-hidden flex flex-col">
          {selectedLead ? (
            <>
              {/* Thread header */}
              <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-brand-100 text-brand-700 font-bold text-sm flex items-center justify-center">
                  {(leadMap[selectedLead]?.name || leadMap[selectedLead]?.phone)?.[0]?.toUpperCase()}
                </div>
                <div>
                  <p className="font-medium text-sm text-gray-900">{leadMap[selectedLead]?.name || 'Unknown'}</p>
                  <p className="text-xs text-gray-400">{leadMap[selectedLead]?.phone}</p>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[380px]">
                {threadLoading && <p className="text-center text-sm text-gray-400">Loading…</p>}
                {thread.map(msg => (
                  <div key={msg.id} className={`flex ${msg.direction === 'outbound' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[75%] rounded-2xl px-4 py-2 text-sm ${
                      msg.direction === 'outbound'
                        ? 'bg-brand-600 text-white rounded-br-sm'
                        : 'bg-gray-100 text-gray-900 rounded-bl-sm'
                    }`}>
                      <p>{msg.body}</p>
                      {msg.media_urls?.map((url, i) => (
                        <img key={i} src={url} alt="" className="mt-2 rounded-lg max-w-full" />
                      ))}
                      <p className={`text-xs mt-1 ${msg.direction === 'outbound' ? 'text-blue-100' : 'text-gray-400'}`}>
                        {format(new Date(msg.created_at), 'h:mm a')}
                        {msg.type !== 'general' && ` · ${msg.type.replace('_', ' ')}`}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Compose */}
              <div className="p-4 border-t border-gray-100">
                <div className="flex gap-2">
                  <textarea
                    value={message}
                    onChange={e => setMessage(e.target.value)}
                    placeholder="Type a message…"
                    rows={2}
                    className="input resize-none flex-1 text-sm"
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        if (message.trim()) sendSMS.mutate({ to: leadMap[selectedLead]?.phone, message, leadId: selectedLead })
                      }
                    }}
                  />
                  <button
                    onClick={() => { if (message.trim()) sendSMS.mutate({ to: leadMap[selectedLead]?.phone, message, leadId: selectedLead }) }}
                    disabled={!message.trim() || sendSMS.isPending}
                    className="btn-primary px-4 self-end">
                    <Send size={16} />
                  </button>
                </div>
                <p className="text-xs text-gray-400 mt-1">Enter to send · Shift+Enter for new line</p>
              </div>
            </>
          ) : (
            /* Activity feed when no thread selected */
            <div className="p-4 space-y-3 overflow-y-auto max-h-[500px]">
              <p className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-3">All Activity</p>
              {isLoading && [...Array(4)].map((_, i) => (
                <div key={i} className="h-14 bg-gray-100 rounded-xl animate-pulse" />
              ))}
              {!isLoading && messages.map(msg => (
                <div key={msg.id} className="flex items-start gap-3 py-2 border-b border-gray-50 last:border-0">
                  <div className={`mt-0.5 p-1.5 rounded-lg ${msg.direction === 'inbound' ? 'bg-blue-50 text-blue-500' : 'bg-gray-100 text-gray-400'}`}>
                    {msg.direction === 'inbound' ? <ArrowDownLeft size={13} /> : <ArrowUpRight size={13} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <p className="text-sm font-medium text-gray-900 truncate">
                        {msg.leads?.name || (msg.direction === 'inbound' ? msg.from_number : msg.to_number)}
                      </p>
                      <span className={`${TYPE_BADGE[msg.type] || 'badge-gray'} text-xs`}>{msg.type?.replace('_', ' ')}</span>
                    </div>
                    <p className="text-xs text-gray-500 truncate">{msg.body}</p>
                  </div>
                  <p className="text-xs text-gray-400 flex-shrink-0">{format(new Date(msg.created_at), 'h:mm a')}</p>
                </div>
              ))}
              {!isLoading && messages.length === 0 && (
                <div className="text-center py-16 text-gray-400">
                  <MessageSquare size={36} className="mx-auto mb-3 opacity-30" />
                  <p className="text-sm">No messages yet</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Quick send to new number */}
      <div className="card mt-6">
        <h2 className="font-semibold text-gray-900 mb-4 flex items-center gap-2"><Send size={16} /> Send to New Number</h2>
        <div className="flex gap-3">
          <input value={sendTo} onChange={e => setSendTo(e.target.value)}
            className="input w-48" placeholder="+1 555 000 0000" />
          <input value={message} onChange={e => setMessage(e.target.value)}
            className="input flex-1" placeholder="Type your message…" />
          <button
            onClick={() => { if (sendTo && message) sendSMS.mutate({ to: sendTo, message }) }}
            disabled={!sendTo || !message || sendSMS.isPending}
            className="btn-primary px-5">
            {sendSMS.isPending ? '…' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  )
}
