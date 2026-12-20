import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  HelpCircle, ChevronDown, Keyboard, Phone, Calendar,
  Settings, MessageSquare, ArrowRight,
} from 'lucide-react'

const FAQS = [
  {
    q: 'How does the AI Receptionist handle missed calls?',
    a: 'When a call goes unanswered, the system records it as missed and automatically sends a follow-up SMS text-back to the caller so you never lose a lead. Filter missed calls anytime on the Calls page.',
  },
  {
    q: 'How do I connect Google Calendar?',
    a: 'Go to Settings → Integrations and click Connect Google Calendar. Once authorized, bookings sync automatically and availability is checked before confirming new appointments.',
  },
  {
    q: 'Can I customize what my AI says when answering?',
    a: 'Yes! Visit Settings → AI Receptionist to edit your custom greeting and add FAQs, pricing rules, service areas, or after-hours policies to the knowledge base.',
  },
  {
    q: 'Where do I change dark/light mode or notifications?',
    a: 'Use the sun/moon icon in the top bar to switch themes quickly, or visit Settings → Preferences to configure theme mode, table density, date format, and live notification alerts.',
  },
  {
    q: 'How do I update my password?',
    a: 'Open the profile menu in the top-right corner, select View Profile, and click "Send password reset link" to securely update your password via email.',
  },
]

const SHORTCUTS = [
  { keys: ['Ctrl', 'K'], label: 'Open quick search & navigation' },
  { keys: ['Esc'], label: 'Close open modal, drawer, or menu' },
  { keys: ['Enter'], label: 'Send SMS in active message thread' },
  { keys: ['Shift', 'Enter'], label: 'Add a new line in message box' },
]

export default function HelpPage() {
  const [openIndex, setOpenIndex] = useState(0)

  return (
    <div className="page-wrap page-narrow">
      <div className="page-heading">
        <div>
          <h1>Help &amp; Support</h1>
          <p>Quick answers, keyboard shortcuts, and workspace guides.</p>
        </div>
      </div>

      {/* Quick links */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { to: '/calls', icon: Phone, title: 'Calls & Transcripts', desc: 'Review AI conversations' },
          { to: '/bookings', icon: Calendar, title: 'Bookings', desc: 'Schedule & manage visits' },
          { to: '/messages', icon: MessageSquare, title: 'SMS Inbox', desc: 'Text customers directly' },
          { to: '/settings', icon: Settings, title: 'Settings', desc: 'Hours, AI & Calendar' },
        ].map(({ to, icon: Icon, title, desc }) => (
          <Link key={to} to={to} className="card p-4 flex flex-col gap-2 hover:border-teal-400 transition-colors">
            <span className="metric-icon" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
              <Icon size={17} />
            </span>
            <div>
              <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>{title}</p>
              <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>{desc}</p>
            </div>
            <span className="mt-auto inline-flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--accent)' }}>
              Open <ArrowRight size={12} />
            </span>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* FAQ Accordion */}
        <div className="lg:col-span-2 card space-y-2">
          <h2 className="section-title flex items-center gap-2 mb-3">
            <HelpCircle size={16} /> Frequently asked questions
          </h2>
          {FAQS.map((item, idx) => {
            const isOpen = openIndex === idx
            return (
              <div key={idx} className="border rounded-xl overflow-hidden" style={{ borderColor: 'var(--line)' }}>
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? -1 : idx)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium transition-colors"
                  style={{ color: 'var(--ink)', background: isOpen ? 'var(--surface-subtle)' : 'transparent' }}
                >
                  <span>{item.q}</span>
                  <ChevronDown size={16} className={`flex-shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 pt-2 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
                    {item.a}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Keyboard shortcuts */}
        <div className="card h-fit">
          <h2 className="section-title flex items-center gap-2 mb-4">
            <Keyboard size={16} /> Keyboard shortcuts
          </h2>
          <div className="space-y-3">
            {SHORTCUTS.map((s, i) => (
              <div key={i} className="flex items-center justify-between gap-3 text-xs">
                <span style={{ color: 'var(--ink-secondary)' }}>{s.label}</span>
                <span className="flex items-center gap-1 flex-shrink-0">
                  {s.keys.map(k => (
                    <kbd
                      key={k}
                      className="px-2 py-0.5 rounded-md border text-[11px] font-semibold"
                      style={{ borderColor: 'var(--line)', background: 'var(--surface-subtle)', color: 'var(--ink)' }}
                    >
                      {k}
                    </kbd>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
