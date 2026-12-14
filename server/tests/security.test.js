const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');

process.env.NODE_ENV = 'test';
process.env.OAUTH_STATE_SECRET = 'test-oauth-state-secret-32-chars-min';
process.env.TWILIO_AUTH_TOKEN = 'test-twilio-auth-token';
process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
process.env.GOOGLE_REDIRECT_URI = 'http://localhost:5000/api/auth/google/callback';
process.env.FRONTEND_URL = 'http://localhost:5173';

const BIZ_A = '11111111-1111-4111-8111-111111111111';
const BIZ_B = '22222222-2222-4222-8222-222222222222';
const LEAD_B = '33333333-3333-4333-8333-333333333333';
const BOOKING_B = '44444444-4444-4444-8444-444444444444';
const OWNER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const STAFF_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

let lastOrFilter = null;
let cloudinaryUploadCalled = false;

// Mock Supabase DB module before loading routes/app
const dbPath = require.resolve('../src/db');
function createQueryBuilder(table) {
  const filters = [];
  const builder = {
    select() { return builder; },
    insert() { return builder; },
    update() { return builder; },
    delete() { return builder; },
    order() { return builder; },
    range() { return builder; },
    limit() { return builder; },
    not() { return builder; },
    in() { return builder; },
    gte() { return builder; },
    lte() { return builder; },
    or(expr) { lastOrFilter = expr; return builder; },
    eq(col, val) { filters.push([col, val]); return builder; },
    async single() {
      if (table === 'users') {
        const idFilter = filters.find(([c]) => c === 'id')?.[1];
        if (idFilter === OWNER_ID) {
          return {
            data: {
              id: OWNER_ID,
              email: 'owner@a.test',
              name: 'Owner',
              role: 'owner',
              business_id: BIZ_A,
              businesses: { id: BIZ_A, name: 'Biz A', description: 'x'.repeat(1200) },
            },
            error: null,
          };
        }
        if (idFilter === STAFF_ID) {
          return { data: { id: STAFF_ID, email: 'staff@a.test', role: 'staff', business_id: BIZ_A }, error: null };
        }
        return { data: null, error: { message: 'Not found' } };
      }
      if (table === 'businesses') {
        return {
          data: {
            id: BIZ_A,
            name: 'Biz A',
            phone: '+15551112222',
            timezone: 'America/New_York',
            hours_start: '08:00',
            hours_end: '18:00',
            business_days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
            google_tokens: { access_token: 'SECRET_GOOGLE_ACCESS', refresh_token: 'SECRET_GOOGLE_REFRESH' },
            stripe_customer_id: 'cus_secret_123',
          },
          error: null,
        };
      }
      if (table === 'leads') {
        const id = filters.find(([c]) => c === 'id')?.[1];
        const biz = filters.find(([c]) => c === 'business_id')?.[1];
        if (id === LEAD_B && biz === BIZ_A) return { data: null, error: { message: 'Not found' } };
        if (id === LEAD_B && !biz) return { data: { id: LEAD_B, business_id: BIZ_B, phone: '+15559990000' }, error: null };
        return { data: null, error: { message: 'Not found' } };
      }
      if (table === 'bookings') {
        const id = filters.find(([c]) => c === 'id')?.[1];
        const biz = filters.find(([c]) => c === 'business_id')?.[1];
        if (id === BOOKING_B && biz === BIZ_A) return { data: null, error: { message: 'Not found' } };
        return { data: null, error: { message: 'Not found' } };
      }
      return { data: null, error: null };
    },
    async maybeSingle() {
      return builder.single();
    },
    then(resolve) {
      return resolve({ data: [], count: 0, error: null });
    },
  };
  return builder;
}

const mockSupabase = {
  auth: {
    async getUser(token) {
      if (token === 'owner-token') return { data: { user: { id: OWNER_ID } }, error: null };
      if (token === 'staff-token') return { data: { user: { id: STAFF_ID } }, error: null };
      return { data: { user: null }, error: { message: 'Invalid token' } };
    },
  },
  from(table) {
    return createQueryBuilder(table);
  },
};

require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: {
    getSupabase: () => mockSupabase,
    getAuthClient: () => ({
      auth: {
        async signInWithPassword({ email, password }) {
          if (email === 'owner@example.com' && password === 'correct-password') {
            return {
              data: {
                session: { access_token: 'test-session-token' },
                user: { id: OWNER_ID, email },
              },
              error: null,
            };
          }
          return { data: { session: null }, error: { message: 'Invalid login credentials' } };
        },
        async resetPasswordForEmail() {
          return { error: { message: 'Internal Supabase rate limit detail' } };
        },
      },
    }),
    initializeDatabase: async () => {},
  },
};

// Mock Cloudinary to verify uploads don't run before ownership/magic-byte checks
const cloudinary = require('cloudinary').v2;
cloudinary.uploader.upload_stream = () => {
  cloudinaryUploadCalled = true;
  throw new Error('Should not reach Cloudinary');
};

const { app, server } = require('../src/index');

let baseUrl;

before(async () => {
  await new Promise((resolve) => {
    const listener = server.listen(0, '127.0.0.1', () => {
      const addr = listener.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function request(method, urlPath, { headers = {}, body } = {}) {
  const opts = {
    method,
    headers: { ...headers },
    redirect: 'manual',
  };
  if (body !== undefined) {
    if (typeof body === 'string' || Buffer.isBuffer(body)) {
      opts.body = body;
    } else {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
  }
  const res = await fetch(`${baseUrl}${urlPath}`, opts);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, headers: res.headers, text, json };
}

describe('Security Hardening Verification', () => {
  test('GET / returns the public API status', async () => {
    const res = await request('GET', '/');
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { name: 'AI Receptionist API', status: 'ok' });
  });

  test('Unknown routes return a JSON 404', async () => {
    const res = await request('GET', '/this-route-does-not-exist');
    assert.equal(res.status, 404);
    assert.deepEqual(res.json, { error: 'Not found' });
    assert.ok(res.headers.get('content-type')?.includes('application/json'));
  });

  test('Security headers are present and X-Powered-By is disabled', async () => {
    const res = await request('GET', '/health');
    assert.equal(res.status, 200);
    assert.equal(res.json.status, 'ok');
    assert.ok(Object.hasOwn(res.json, 'commit'));
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    const csp = res.headers.get('content-security-policy') || '';
    assert.ok(csp.includes("script-src 'self'"));
    assert.ok(!csp.includes("script-src 'self' 'unsafe-inline'"));
    assert.ok(csp.includes("frame-ancestors 'none'"));
  });

  test('Private endpoints reject unauthenticated requests with 401', async () => {
    for (const [method, p] of [
      ['GET', '/api/business'],
      ['GET', '/api/bookings'],
      ['GET', '/api/leads'],
      ['POST', '/api/sms/send'],
      ['GET', '/api/auth/google'],
    ]) {
      const res = await request(method, p);
      assert.equal(res.status, 401, `${method} ${p} should return 401`);
    }
  });

  test('RBAC: staff cannot PATCH /api/business, DELETE booking, or connect Google OAuth', async () => {
    const bizRes = await request('PATCH', '/api/business', {
      headers: { Authorization: 'Bearer staff-token' },
      body: { name: 'Hacked Name' },
    });
    assert.equal(bizRes.status, 403);

    const delRes = await request('DELETE', `/api/bookings/${BOOKING_B}`, {
      headers: { Authorization: 'Bearer staff-token' },
    });
    assert.equal(delRes.status, 403);

    const gRes = await request('GET', '/api/auth/google', {
      headers: { Authorization: 'Bearer staff-token' },
    });
    assert.equal(gRes.status, 403);
  });

  test('PATCH /api/business as owner succeeds and strips google_tokens & stripe_customer_id', async () => {
    const res = await request('PATCH', '/api/business', {
      headers: { Authorization: 'Bearer owner-token' },
      body: { name: 'Biz A Updated' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.google_tokens, undefined);
    assert.equal(res.json.stripe_customer_id, undefined);
    assert.equal(res.json.google_connected, true);
  });

  test('Google OAuth callback rejects unsigned/forged state parameter', async () => {
    const res = await request('GET', `/api/auth/google/callback?code=fake&state=${BIZ_B}`);
    assert.equal(res.status, 302);
    assert.ok(res.headers.get('location').includes('google=error'));
  });

  test('Twilio webhooks reject requests without valid signature', async () => {
    for (const p of ['/api/webhooks/voice/inbound', '/api/webhooks/sms/inbound']) {
      const res = await request('POST', p, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'From=%2B15550001111&To=%2B15551112222',
      });
      assert.equal(res.status, 403, `${p} should reject unsigned webhook`);
    }
  });

  test('IDOR: Business A cannot create booking or send SMS referencing Business B lead', async () => {
    const futureIso = new Date(Date.now() + 86400000).toISOString();
    // Make sure scheduled_at falls on business hours (14:00 UTC = 9/10am ET)
    const dt = new Date(futureIso);
    dt.setUTCHours(14, 0, 0, 0);

    const bookRes = await request('POST', '/api/bookings', {
      headers: { Authorization: 'Bearer owner-token' },
      body: {
        lead_id: LEAD_B,
        service_type: 'Plumbing',
        scheduled_at: dt.toISOString(),
        address: '123 Main St',
      },
    });
    assert.equal(bookRes.status, 404);

    const smsRes = await request('POST', '/api/sms/send', {
      headers: { Authorization: 'Bearer owner-token' },
      body: {
        to: '+15559990000',
        message: 'Hello',
        leadId: LEAD_B,
      },
    });
    assert.equal(smsRes.status, 404);
  });

  test('Input validation & injection protection', async () => {
    const badLead = await request('GET', '/api/leads/not-a-uuid', {
      headers: { Authorization: 'Bearer owner-token' },
    });
    assert.equal(badLead.status, 400);

    const badReview = await request('POST', `/api/reviews/${BIZ_A}`, {
      body: { rating: 999 },
    });
    assert.equal(badReview.status, 400);

    lastOrFilter = null;
    await request('GET', '/api/leads?search=test,id.neq.0()', {
      headers: { Authorization: 'Bearer owner-token' },
    });
    assert.ok(lastOrFilter);
    assert.ok(!lastOrFilter.includes(',id.neq.0'));
  });

  test('Uploads: unauthenticated SSRF endpoint removed & spoofed image rejected before Cloudinary', async () => {
    const ssrfRes = await request('POST', '/api/uploads/sms', {
      body: { imageUrl: 'http://169.254.169.254/latest/meta-data/', businessId: 'x' },
    });
    assert.equal(ssrfRes.status, 404);

    const form = new FormData();
    form.append('photos', new Blob([Buffer.from('not-a-real-png')], { type: 'image/png' }), 'evil.png');
    const uploadRes = await fetch(`${baseUrl}/api/uploads/booking/${BOOKING_B}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer owner-token' },
      body: form,
    });
    assert.equal(uploadRes.status, 400);
    assert.equal(cloudinaryUploadCalled, false);
  });

  test('Error responses do not leak upstream Supabase error details', async () => {
    const forgotRes = await request('POST', '/api/auth/forgot-password', {
      body: { email: 'user@example.com' },
    });
    assert.equal(forgotRes.status, 200);
    assert.ok(!forgotRes.text.includes('Supabase'));
  });

  test('Successful login remains valid JSON when gzip is accepted', async () => {
    const res = await request('POST', '/api/auth/login', {
      headers: { 'Accept-Encoding': 'gzip' },
      body: { email: 'owner@example.com', password: 'correct-password' },
    });

    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-type')?.includes('application/json'));
    assert.equal(res.headers.get('content-encoding'), 'gzip');
    assert.equal(res.json.token, 'test-session-token');
    assert.equal(res.json.user.id, OWNER_ID);
    assert.equal(res.json.business.id, BIZ_A);
    assert.equal(res.json.business.description, 'x'.repeat(1200));
  });

  test('Worker-mode login remains plain parseable JSON when br and gzip are accepted', async () => {
    const indexPath = require.resolve('../src/index');
    const nodeIndexModule = require.cache[indexPath];
    const previousWorkerFlag = process.env.CLOUDFLARE_WORKER;
    let workerServer;

    try {
      process.env.CLOUDFLARE_WORKER = 'true';
      delete require.cache[indexPath];
      ({ server: workerServer } = require('../src/index'));
    } finally {
      if (previousWorkerFlag === undefined) delete process.env.CLOUDFLARE_WORKER;
      else process.env.CLOUDFLARE_WORKER = previousWorkerFlag;
      require.cache[indexPath] = nodeIndexModule;
    }

    const workerBaseUrl = await new Promise((resolve) => {
      workerServer.listen(0, '127.0.0.1', () => {
        resolve(`http://127.0.0.1:${workerServer.address().port}`);
      });
    });

    try {
      const res = await fetch(`${workerBaseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Accept-Encoding': 'br, gzip',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: 'owner@example.com', password: 'correct-password' }),
      });
      const text = await res.text();

      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type')?.includes('application/json'), true);
      assert.equal(res.headers.get('content-encoding'), null);
      const json = JSON.parse(text);
      assert.equal(json.token, 'test-session-token');
      assert.equal(json.user.id, OWNER_ID);
      assert.equal(json.business.id, BIZ_A);
      assert.equal(json.business.description, 'x'.repeat(1200));

      for (let attempt = 0; attempt < 16; attempt += 1) {
        const limited = await fetch(`${workerBaseUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Accept-Encoding': 'br, gzip',
            'CF-Connecting-IP': '198.51.100.31',
            'Content-Type': 'application/json',
            'X-Forwarded-For': `192.0.2.${attempt + 1}`,
          },
          body: JSON.stringify({ email: 'owner@example.com', password: 'wrong-password' }),
        });

        if (attempt < 15) assert.notEqual(limited.status, 429);
        else assert.equal(limited.status, 429);
      }
    } finally {
      await new Promise((resolve, reject) => workerServer.close((error) => error ? reject(error) : resolve()));
    }
  });

  test('Auth rate limiter triggers 429 after repeated failed login attempts', async () => {
    let got429 = false;
    for (let i = 0; i < 18; i++) {
      const res = await request('POST', '/api/auth/login', {
        body: { email: 'test@example.com', password: 'wrongpassword' },
      });
      if (res.status === 429) {
        got429 = true;
        break;
      }
    }
    assert.equal(got429, true, 'Expected 429 from authLimiter');
  });
});
