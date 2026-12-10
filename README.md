# 🤖 AI Receptionist — Never Miss a Job

> **AI-powered phone/SMS receptionist for home-service businesses.** Answers calls, qualifies leads, books appointments, sends confirmations, and follows up — automatically.

---

## ✨ What It Does

| Feature | How |
|---|---|
| AI answers inbound calls | Twilio Voice + Groq (quota-limited) |
| Understands service needs | Conversational AI qualifies every lead |
| Books appointments | Checks availability, creates Google Calendar events |
| Missed-call text-back | Automatic SMS within seconds of a missed call |
| Conversation via SMS | Full AI-powered SMS chat |
| Dashboard | Real-time calls, bookings, leads, transcripts |
| Reminders | Automated 24h appointment reminders |
| Review requests | Post-job star ratings + Google review push |

---

## 🆓 Free Tier Stack

| Service | Purpose | Free Tier |
|---|---|---|
| **Groq** | LLM inference (AI brain) | Free usage tier; model and rate limits apply |
| **Twilio** | Phone + SMS | Usage-based; trial offers may be available |
| **Supabase** | PostgreSQL database + Auth | Free plan with usage and inactivity limits |
| **Cloudinary** | Photo uploads | Free plan with usage limits |
| **Resend** | Email notifications | Free quota with limits |
| **Google Calendar** | Availability + events | Free within current quotas |
| **ngrok** | Local Twilio webhooks (dev) | Free plan limits apply |
| **Render** | API hosting | Free services can sleep; limits apply |
| **Cloudflare Pages** | Frontend hosting | Free plan limits apply |

**Operating cost:** It can be $0 while provider free allowances cover usage. Phone numbers, calls, and SMS can incur charges. Budget for usage and always-on compute before relying on this for live customer calls.

---

## 🚀 Quick Start

For the staging and production deployment workflow, see [DEPLOYMENT.md](DEPLOYMENT.md).

### 1. Clone & Install

```bash
git clone <your-repo>
cd ai-receptionist
npm install
cd server && npm install
cd ../client && npm install
```

### 2. Environment Setup

```bash
cp .env.example server/.env
# Fill in your API keys (see .env.example for all services)
```

### 3. Database Setup

1. Create a free [Supabase](https://supabase.com) project
2. Open **SQL Editor** in Supabase dashboard
3. Run `server/src/db/migration.sql`, then `server/src/db/rls_policies.sql`

### 4. Get a Twilio Number

1. Sign up at [twilio.com](https://twilio.com); trial availability and restrictions vary
2. Acquire a local phone number; number, call, and SMS charges depend on your country and usage
3. Set webhook URLs in Twilio console:
   - **Voice webhook**: `https://your-ngrok-url/api/webhooks/voice/inbound`
   - **SMS webhook**: `https://your-ngrok-url/api/webhooks/sms/inbound`
   - **Status callback**: `https://your-ngrok-url/api/webhooks/voice/status`

### 5. Get Free AI (Groq)

1. Sign up at [console.groq.com](https://console.groq.com); free usage is subject to quota and model availability
2. Create API key → paste in `.env` as `GROQ_API_KEY`
3. Set `USE_GROQ=true` in `.env`

### 6. Start Development

```bash
# Terminal 1: Start ngrok tunnel
ngrok http 5000

# Terminal 2: Start backend
cd server && npm run dev

# Terminal 3: Start frontend
cd client && npm run dev
```

Open: http://localhost:5173

---

## 📁 Project Structure

```
ai-receptionist/
├── server/
│   └── src/
│       ├── index.js          # Express + Socket.IO server
│       ├── db/
│       │   ├── index.js      # Supabase client
│       │   └── migration.sql # Database schema
│       ├── routes/
│       │   ├── webhooks.js   # Twilio voice + SMS handlers ⭐
│       │   ├── bookings.js   # Appointment CRUD
│       │   ├── leads.js      # Contact management
│       │   ├── calls.js      # Call logs
│       │   ├── calendar.js   # Calendar events + blocks
│       │   ├── dashboard.js  # Analytics
│       │   ├── business.js   # Settings
│       │   ├── reviews.js    # Review requests
│       │   └── auth.js       # JWT auth + Google OAuth
│       ├── services/
│       │   ├── ai.js         # Groq/OpenAI integration ⭐
│       │   ├── twilio.js     # SMS + TwiML helpers
│       │   ├── calendar.js   # Google Calendar integration
│       │   └── scheduler.js  # Follow-up cron
│       ├── middleware/
│       │   └── auth.js       # JWT middleware
│       └── utils/
│           └── logger.js     # Winston logging
└── client/
    └── src/
        ├── pages/
        │   ├── DashboardPage.jsx  # Live stats + charts
        │   ├── CallsPage.jsx      # Call log
        │   ├── LeadsPage.jsx      # CRM-lite
        │   ├── BookingsPage.jsx   # Appointments
        │   ├── CalendarPage.jsx   # Month view
        │   ├── MessagesPage.jsx   # SMS history
        │   ├── ReviewsPage.jsx    # Star ratings
        │   ├── SettingsPage.jsx   # Business config + AI
        │   ├── LoginPage.jsx
        │   ├── RegisterPage.jsx
        │   └── ReviewFormPage.jsx # Public review form
        ├── components/
        │   └── Layout.jsx         # Sidebar nav + socket
        ├── stores/authStore.js    # Zustand auth state
        └── lib/
            ├── api.js             # Axios client
            └── socket.js          # Socket.IO client
```

---

## 🔗 Deployment (Free)

### Backend → Render (free tier)

1. Push to GitHub
2. Create account at [render.com](https://render.com)
3. New → Web Service → connect repo → `server/`
4. Build: `npm install`, Start: `npm start`
5. Add all env variables in Render dashboard
6. Update Twilio webhooks with your Render URL

### Frontend → Vercel (free)

1. Create account at [vercel.com](https://vercel.com)
2. Import GitHub repo → set Root to `client/`
3. Set `VITE_API_URL` env variable to your Render URL

---

## 🔒 Security

- JWT auth (7-day tokens) on all API routes
- Rate limiting: 200 req/15min general, 20 req/15min auth
- Helmet.js security headers
- CORS locked to your frontend domain in production
- Twilio signature validation on webhooks
- Supabase Row Level Security (RLS) on all tables
- Input validation with express-validator on all routes
- Password hashing with bcrypt (cost factor 12)

---

## 📈 Scaling Up (Paid Path)

| Need | Solution |
|---|---|
| More calls/SMS | Upgrade Twilio plan |
| Faster AI | OpenAI GPT-4o or keep Groq |
| More DB | Supabase Pro (\$25/month) |
| Better voice | VAPI.ai for natural voice |
| Payments | Stripe (add payment link to bookings) |
| Multi-tenant SaaS | Already structured for it! |

---

## 🛟 Need Help?

- Twilio webhook not firing? → Check ngrok is running and URL matches
- AI not responding? → Verify GROQ_API_KEY in `.env`  
- DB errors? → Run the SQL migration in Supabase SQL editor
- Google Calendar errors? → Re-authorize via Settings page
