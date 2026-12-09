import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  Clock3,
  Menu,
  MessageSquare,
  Phone,
  Users,
  Wrench,
  X,
  Zap,
} from 'lucide-react'
import './LandingPage.css'

const workspaceTools = [
  {
    to: '/calls',
    number: '01',
    icon: Phone,
    title: 'Calls, transcripts, and customer leads',
    copy: 'Keep caller details, service needs, and recognized speech attached to each customer record.',
    detail: 'Call history',
  },
  {
    to: '/bookings',
    number: '02',
    icon: CalendarDays,
    title: 'Appointments and calendar',
    copy: 'Review pending requests, schedule visits, and keep the job details with the calendar entry.',
    detail: 'Appointments',
  },
  {
    to: '/messages',
    number: '03',
    icon: MessageSquare,
    title: 'Messages, reviews, and follow-up',
    copy: 'Keep customer messages and review follow-up close to the original service request.',
    detail: 'Customer follow-up',
  },
]

function WorkspaceLink({ to, children, className = '', ...props }) {
  return <Link to={to} className={className} {...props}>{children}</Link>
}

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false)
  const closeMenu = () => setMenuOpen(false)

  return (
    <div className="landing-page">
      <header className="landing-header">
        <div className="landing-header-inner">
          <Link to="/" className="landing-brand" aria-label="AI Receptionist home" onClick={closeMenu}>
            <span className="landing-brand-mark"><Zap size={18} fill="currentColor" /></span>
            <span>AI Receptionist</span>
          </Link>

          <nav className={`landing-nav ${menuOpen ? 'landing-nav-open' : ''}`} aria-label="Workspace navigation">
            <WorkspaceLink to="/calls" onClick={closeMenu}>Calls</WorkspaceLink>
            <WorkspaceLink to="/bookings" onClick={closeMenu}>Appointments</WorkspaceLink>
            <WorkspaceLink to="/messages" onClick={closeMenu}>Follow-up</WorkspaceLink>
            <div className="landing-mobile-actions">
              <Link to="/login" onClick={closeMenu} className="landing-mobile-login">Sign in</Link>
              <Link to="/register" onClick={closeMenu} className="landing-mobile-start">Create free account <ArrowRight size={15} /></Link>
            </div>
          </nav>

          <div className="landing-header-actions">
            <Link to="/login" className="landing-signin">Sign in</Link>
            <Link to="/register" className="landing-header-cta">Get started <ArrowUpRight size={15} /></Link>
          </div>

          <button
            className="landing-menu-toggle"
            onClick={() => setMenuOpen(open => !open)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      <main>
        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-container landing-hero-grid">
            <div className="landing-hero-copy">
              <div className="landing-status-line"><span className="landing-status-dot" /> A front desk built for home-service work</div>
              <h1 id="landing-title">Every ring has a next step.</h1>
              <p className="landing-hero-description">
                Answer service calls, capture the job details, and give your team a clear request to follow up on.
              </p>
              <div className="landing-hero-actions">
                <Link to="/register" className="landing-primary-cta">Create your free account <ArrowRight size={17} /></Link>
                <a href="#workflow" className="landing-text-cta">See how it works <span aria-hidden="true">↓</span></a>
              </div>
              <div className="landing-hero-note">
                <span className="landing-note-icon"><Check size={14} /></span>
                <span>Calls, customer details, and service requests in one place.</span>
              </div>
            </div>

            <div className="landing-call-scene" role="img" aria-label="Example call transcript with caller ID, an emergency plumbing request, and its pending status">
              <div className="landing-scene-top">
                <div className="landing-live-label"><span /> Call in progress</div>
                <span className="landing-scene-time"><Clock3 size={13} /> 00:42</span>
              </div>

              <div className="landing-call-summary">
                <div className="landing-call-icon"><Phone size={18} /></div>
                <div className="landing-caller-copy"><strong>Incoming service call</strong><span>Caller ID captured</span></div>
                <div className="landing-waveform" aria-hidden="true">
                  {[15, 27, 19, 36, 22, 31, 14, 25, 17, 32, 20, 12, 24].map((height, index) => <i key={index} style={{ '--bar-height': `${height}px` }} />)}
                </div>
              </div>

              <div className="landing-transcript">
                <div className="landing-transcript-line landing-customer-line">
                  <span>Caller</span>
                  <p>“There’s water leaking under my kitchen sink.”</p>
                </div>
                <div className="landing-transcript-line landing-agent-line">
                  <span>AI receptionist</span>
                  <p>“I can help. What’s the service address?”</p>
                </div>
              </div>

              <div className="landing-job-ticket">
                <div className="landing-ticket-heading">
                  <div className="landing-ticket-symbol"><Wrench size={16} /></div>
                  <div><span>Service request</span><strong>Emergency plumbing</strong></div>
                  <span className="landing-pending-pill">Pending</span>
                </div>
                <div className="landing-ticket-details">
                  <div><span>Issue</span><strong>Active water leak</strong></div>
                  <div><span>Address</span><strong>Captured from the call</strong></div>
                </div>
                <div className="landing-ticket-footer"><Check size={14} /> Saved for the team to act on</div>
              </div>
              <div className="landing-scene-caption">A conversation becomes a useful next step.</div>
            </div>
          </div>
        </section>

        <section className="landing-workflow" id="workflow" aria-labelledby="workflow-title">
          <div className="landing-container">
            <div className="landing-section-heading">
              <p className="landing-section-kicker">A smoother handoff</p>
              <h2 id="workflow-title">From first ring to follow-through.</h2>
              <p>The receptionist gathers what your team needs, then keeps the next action visible.</p>
            </div>

            <div className="landing-steps">
              <article className="landing-step">
                <div className="landing-step-icon"><Phone size={19} /></div>
                <div className="landing-step-copy"><h3>Answer the call</h3><p>Give customers a clear, helpful first response when your hands are full.</p></div>
              </article>
              <span className="landing-step-connector" aria-hidden="true"><ArrowRight size={17} /></span>
              <article className="landing-step">
                <div className="landing-step-icon"><Users size={19} /></div>
                <div className="landing-step-copy"><h3>Capture the job</h3><p>Keep the caller, service need, urgency, and address with the conversation.</p></div>
              </article>
              <span className="landing-step-connector" aria-hidden="true"><ArrowRight size={17} /></span>
              <article className="landing-step">
                <div className="landing-step-icon"><CalendarDays size={19} /></div>
                <div className="landing-step-copy"><h3>Move it forward</h3><p>Review the request, confirm a time, and keep customer follow-up nearby.</p></div>
              </article>
            </div>
          </div>
        </section>

        <section className="landing-workspace" aria-labelledby="workspace-title">
          <div className="landing-container landing-workspace-layout">
            <div className="landing-workspace-intro">
              <p className="landing-section-kicker">One working view</p>
              <h2 id="workspace-title">Everything that happens after “hello.”</h2>
              <p>Set up your greeting and business details, then keep each customer conversation connected to the work your team needs to do next.</p>
              <Link to="/register" className="landing-inline-cta">See your workspace <ArrowRight size={16} /></Link>
              <Link to="/settings" className="landing-setup-link">Set up your receptionist <ArrowUpRight size={14} /></Link>
            </div>

            <div className="landing-tool-list">
              {workspaceTools.map(({ to, number, icon: Icon, title, copy, detail }) => (
                <WorkspaceLink to={to} className="landing-tool-row" key={to}>
                  <span className="landing-tool-number">{number}</span>
                  <span className="landing-tool-icon"><Icon size={19} /></span>
                  <span className="landing-tool-copy"><strong>{title}</strong><span>{copy}</span></span>
                  <span className="landing-tool-link">{detail}<ArrowUpRight size={15} /></span>
                </WorkspaceLink>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-final-cta" aria-labelledby="final-cta-title">
          <div className="landing-container landing-final-inner">
            <div className="landing-final-mark"><Zap size={20} fill="currentColor" /></div>
            <div>
              <p className="landing-section-kicker">Ready when your phone is</p>
              <h2 id="final-cta-title">Make the next call easier to act on.</h2>
              <p>Set up your business workspace and see every request in one place.</p>
            </div>
            <div className="landing-final-actions">
              <Link to="/register" className="landing-final-button">Create free account <ArrowRight size={16} /></Link>
              <Link to="/login" className="landing-final-login">Already have an account? Sign in</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <Link to="/" className="landing-brand landing-footer-brand"><span className="landing-brand-mark"><Zap size={16} fill="currentColor" /></span><span>AI Receptionist</span></Link>
          <span>More room to focus on the work.</span>
          <div><WorkspaceLink to="/calls">Calls</WorkspaceLink><WorkspaceLink to="/bookings">Appointments</WorkspaceLink><Link to="/login">Sign in</Link></div>
        </div>
      </footer>
    </div>
  )
}
