# Security Architecture & Guidelines (`AI-Receptionist`)

This document describes the security controls implemented in `AI-Receptionist` and serves as the reference context for future feature development and security reviews.

---

## 1. Architecture & Trust Boundaries
- **Frontend (`client/`):** React 18 + Vite 6 SPA. Communicates with the backend over HTTPS/WSS (`VITE_API_URL` or `/api` proxy). Stores only public client configuration (`VITE_API_URL`); no third-party API secrets are exposed to the browser.
- **Backend (`server/`):** Express 4 + Socket.IO 4 API server. Acts as the sole enforcement point for authentication, RBAC, tenant isolation, input validation, rate limiting, and third-party API calls (Supabase, Twilio, OpenAI/Groq, Google Calendar, Cloudinary).
- **Database & Auth (`Supabase`):** PostgreSQL with Row Level Security (RLS) enabled (`server/src/db/migration.sql` + `server/src/db/rls_policies.sql`) and Supabase Auth for user credentials and JWT issuance.

---

## 2. Authentication & WebSocket Security
- **API Authentication:** `authenticateToken` (`server/src/middleware/auth.js`) extracts the `Bearer` token from `Authorization`, validates it via `supabase.auth.getUser(token)`, and loads `{ id, email, role, business_id }` from `public.users` into `req.user`.
- **Auth Client Separation:** `getSupabase()` (`server/src/db/index.js`) uses `SUPABASE_SERVICE_ROLE_KEY` for server-side DB queries, while `getAuthClient()` creates an ephemeral `SUPABASE_ANON_KEY` client for `signInWithPassword` and `resetPasswordForEmail` so the admin client session is never mutated.
- **Password Policy:** Minimum 8 characters, maximum 128 characters (`server/src/routes/auth.js`).
- **Socket.IO Authentication:** `authenticateSocket` (`server/src/middleware/auth.js`) validates the Supabase JWT from `socket.handshake.auth.token` (sent by `client/src/lib/socket.js`) before allowing connection. On `join:business`, the server enforces `businessId === socket.user.business_id` (`server/src/index.js`) to prevent cross-tenant room eavesdropping.

---

## 3. Role-Based Access Control (RBAC)
User roles in `public.users` are `owner`, `admin`, and `staff`.
- `requireRole(...roles)` (`server/src/middleware/auth.js`) enforces backend authorization on sensitive endpoints:
  - `PATCH /api/business` -> `owner`, `admin`
  - `GET /api/auth/google` -> `owner`, `admin`
  - `DELETE /api/bookings/:id` -> `owner`, `admin`
  - `POST /api/calendar/blocks` -> `owner`, `admin`
  - `DELETE /api/calendar/blocks/:id` -> `owner`, `admin`

**Rule for future endpoints:** Never rely on frontend UI hiding alone. Apply `authenticateToken` and `requireRole(...)` on every administrative or configuration endpoint.

---

## 4. Multi-Tenant Data Isolation (IDOR Prevention)
- Every tenant-scoped query MUST derive `business_id` from `req.user.business_id` (never from `req.body`, `req.query`, or `req.params`).
- Cross-resource references are verified against `req.user.business_id` before any read, update, or side effect:
  - `POST /api/bookings` verifies `lead_id` belongs to `req.user.business_id` (`server/src/routes/bookings.js`).
  - `POST /api/sms/send` verifies optional `leadId` and `bookingId` belong to `req.user.business_id` (`server/src/routes/sms.js`).
  - `POST /api/uploads/booking/:bookingId` verifies `bookingId` belongs to `req.user.business_id` before uploading to Cloudinary (`server/src/routes/uploads.js`).
- Sensitive columns (`google_tokens`, `stripe_customer_id`) are never returned in API responses (`server/src/routes/business.js`).
- Defense-in-depth RLS policies are defined in `server/src/db/rls_policies.sql`.

---

## 5. Input Validation, Injection Protection & File Uploads
- **Schema & Param Validation:** `express-validator` rules and `validationResult(req)` checks are enforced on route handlers, including UUID validation (`isUUID()`) on `:id`, `:leadId`, `:bookingId`, and `:token` route parameters.
- **Mass Assignment Prevention:** Request bodies are explicitly destructured into allowlisted fields rather than spreading `...req.body` into `.insert()` or `.update()`.
- **PostgREST Filter Injection Prevention:** `GET /api/leads` (`server/src/routes/leads.js`) strips PostgREST filter syntax characters (`,()%\\*`) from `search` before building `.or(...)`.
- **File Uploads (`server/src/routes/uploads.js`):**
  - Multer memory storage with `10 MB` per-file limit and max `5` files.
  - Restricted to raster image MIME types (`image/jpeg`, `image/png`, `image/webp`, `image/gif`; `image/svg+xml` is rejected).
  - Actual file magic bytes (`hasValidImageMagicBytes`) are verified before uploading to Cloudinary.

---

## 6. External Webhooks & OAuth CSRF Protection
- **Twilio Webhooks (`server/src/routes/webhooks.js` & `server/src/services/twilio.js`):**
  - `requireTwilioSignature` middleware validates `x-twilio-signature` against `TWILIO_AUTH_TOKEN` and `NGROK_URL || PUBLIC_URL` on all `/api/webhooks/*` routes.
  - Fails closed by default; signature bypass is only possible when `NODE_ENV === 'development'` **and** `SKIP_TWILIO_SIGNATURE === 'true'`.
- **Google OAuth (`server/src/routes/auth.js`):**
  - `GET /api/auth/google` generates an HMAC-SHA256 signed `state` payload (`{ businessId, nonce, exp }`, 10-minute TTL) using `OAUTH_STATE_SECRET` (with fallback to `JWT_SECRET` / `SUPABASE_SERVICE_ROLE_KEY`).
  - `GET /api/auth/google/callback` verifies the signature with `crypto.timingSafeEqual` and checks expiration before calling `exchangeCode`.

---

## 7. Security Headers, CORS, Rate Limiting & Error Handling
Configured in `server/src/index.js`:
- **HTTPS & Headers:**
  - Production HTTP-to-HTTPS `301` redirect via `x-forwarded-proto` (excluding `/health`).
  - `x-powered-by` disabled.
  - `helmet` configured with `frameguard: deny`, `referrerPolicy: strict-origin-when-cross-origin`, production `hsts` (1 year, `includeSubDomains`, `preload`), and strict `Content-Security-Policy` (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`).
- **CORS:** Production restricts origins to `FRONTEND_URL` (comma-separated allowlist; fails closed if unset).
- **Body Limits:** `1mb` for JSON/urlencoded API payloads; `256kb` for raw Twilio webhook payloads.
- **Rate Limiting:**
  - General API: `200` req / 15 min
  - Auth (`/login`, `/register`, `/forgot-password`, `/reset-password`): `15` req / 15 min
  - Manual SMS (`/api/sms/send`): `30` req / 15 min
  - Uploads (`/api/uploads`): `30` req / 15 min
  - Public reviews (`/api/reviews`): `20` req / 15 min
  - Webhooks (`/api/webhooks`): `100` req / 1 min
- **Error Handling & Logging:** Centralized error handler returns generic messages for 5xx errors and in production, handles `MulterError` and CORS rejections cleanly, and logs details server-side via Winston (`server/src/utils/logger.js`).

---

## 8. Secrets, Backups & Testing
- **Environment Files:** `.env` files are gitignored (`.gitignore`). Safe placeholders live in `server/.env.example`.
- **Backups:** See `docs/BACKUP_AND_RECOVERY.md` for Supabase automated backup and `pg_dump` restoration procedures.
- **Security Test Suite:** Run `npm test --workspace=server` (`server/tests/security.test.js`) to verify headers, auth, RBAC, OAuth state validation, Twilio signature enforcement, IDOR isolation, input validation, upload checks, error sanitization, and rate limiting.

---

## 9. Checklist for Future Enhancements
When adding new features, endpoints, or integrations:
1. **Auth & RBAC:** Add `authenticateToken` (and `requireRole(...)` for admin/owner actions) to every new private route.
2. **Tenant Isolation:** Always filter by `req.user.business_id` and validate ownership of any referenced foreign keys (`lead_id`, `booking_id`, etc.).
3. **Validation:** Validate all params (`isUUID()`), query strings, and body fields with `express-validator` and check `validationResult(req)`. Never spread `...req.body` into DB queries.
4. **External URLs / Webhooks:** Verify cryptographic signatures on incoming webhooks; never fetch user-supplied URLs server-side without SSRF allowlisting.
5. **Errors & Secrets:** Never return raw `err.message` from third-party SDKs or DB queries to clients, and never expose server secrets via `VITE_*` env vars.
6. **Tests & Audit:** Add test cases to `server/tests/security.test.js` and run `npm test --workspace=server`, `npm run build`, and `npm audit`.
