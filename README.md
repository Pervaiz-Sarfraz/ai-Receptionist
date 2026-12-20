# AI Receptionist

AI receptionist for home-service businesses: answers calls and SMS, qualifies leads, and books appointments.

[![CI](https://github.com/Pervaiz-Sarfraz/ai-Receptionist/actions/workflows/ci.yml/badge.svg)](https://github.com/Pervaiz-Sarfraz/ai-Receptionist/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/Live%20demo-Production-blue)](https://ai-receptionist-production.pages.dev)

## Live

- Production app: [ai-receptionist-production.pages.dev](https://ai-receptionist-production.pages.dev)
- API: [ai-receptionist-api.pervaizsarfraz155.workers.dev](https://ai-receptionist-api.pervaizsarfraz155.workers.dev)

## Features

- Handle inbound calls and SMS through Twilio.
- Qualify service requests with Groq or OpenAI.
- Track calls, leads, messages, and bookings in the dashboard.
- Check availability and create appointments in Google Calendar.
- Send missed-call text-backs, appointment reminders, and review requests.
- Collect customer ratings through a public review form.

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | React, Vite |
| Backend | Node.js, Express |
| Database | Supabase, PostgreSQL |
| Telephony | Twilio Voice and SMS |
| AI | Groq, OpenAI |
| Hosting | Cloudflare Pages, Cloudflare Workers |

## Getting started

Prerequisites: Node.js 22 or later and npm.

```sh
npm install
cp server/.env.example server/.env
```

Set the required service credentials in `server/.env`. Run `server/src/db/migration.sql` and `server/src/db/rls_policies.sql` in the Supabase SQL editor.

In separate terminals, start the server and client:

```sh
npm run dev --workspace=server
npm run dev --workspace=client
```

### Local Twilio call testing

> **Note:** Do **not** run `twilio dev-phone` using the same Twilio phone number that the app uses (`TWILIO_PHONE_NUMBER`), because `dev-phone` overwrites that number's `voiceUrl`, `statusCallback`, and `smsUrl` webhooks to point to its own `twil.io` service. Either use a **second** Twilio number with `dev-phone` to dial your app's number, or call your app's Twilio number directly from a **verified phone**.

Run tests and build the client:

```sh
npm test
npm run build
```

## Project structure

```text
.
├── .github/workflows/   # CI and deployment workflows
├── client/src/          # React application
├── server/src/          # API, Worker entry point, routes, and services
├── docs/                # Project documentation
├── DEPLOYMENT.md
├── package.json
└── README.md
```

## Deployment

GitHub Actions deploys the API to Cloudflare Workers and the frontend to Cloudflare Pages after CI passes. `develop` deploys to staging; `main` deploys to production. See [DEPLOYMENT.md](DEPLOYMENT.md).

## Security

- JWT authentication.
- Role-based access control.
- Rate limiting on API requests.
- Request validation with `express-validator`.
