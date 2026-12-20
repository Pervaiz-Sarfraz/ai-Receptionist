const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const twilioSdk = require('twilio');

process.env.NODE_ENV = 'test';
process.env.TWILIO_AUTH_TOKEN = 'test-twilio-auth-token';
process.env.TWILIO_ACCOUNT_SID = 'AC00000000000000000000000000000000';
process.env.TWILIO_PHONE_NUMBER = '+19383004266';

const {
  validateTwilioSignature,
  isOwnTwilioNumber,
  formatTwilioError,
  verifyTwilioWebhooks,
} = require('../src/services/twilio');

describe('Twilio Webhook & Own-Number Guards', () => {
  const originalNgrok = process.env.NGROK_URL;
  const originalPublic = process.env.PUBLIC_URL;

  beforeEach(() => {
    process.env.NGROK_URL = 'https://finisher-scenic-oncoming.ngrok-free.dev';
    delete process.env.PUBLIC_URL;
  });

  afterEach(() => {
    if (originalNgrok === undefined) delete process.env.NGROK_URL;
    else process.env.NGROK_URL = originalNgrok;
    if (originalPublic === undefined) delete process.env.PUBLIC_URL;
    else process.env.PUBLIC_URL = originalPublic;
  });

  test('validateTwilioSignature validates against NGROK_URL instead of localhost', () => {
    const body = { CallSid: 'CA123', From: '+15551112222', To: '+19383004266' };
    const fullNgrokUrl = 'https://finisher-scenic-oncoming.ngrok-free.dev/api/webhooks/voice/inbound';
    const sig = twilioSdk.getExpectedTwilioSignature(process.env.TWILIO_AUTH_TOKEN, fullNgrokUrl, body);

    const req = {
      protocol: 'http',
      get: (h) => (h.toLowerCase() === 'host' ? 'localhost:5000' : ''),
      headers: { 'x-twilio-signature': sig },
      originalUrl: '/api/webhooks/voice/inbound',
      body,
    };

    assert.equal(validateTwilioSignature(req), true);
  });

  test('isOwnTwilioNumber matches E.164, 10-digit, formatted, and extra business numbers', () => {
    assert.equal(isOwnTwilioNumber('+19383004266'), true);
    assert.equal(isOwnTwilioNumber('9383004266'), true);
    assert.equal(isOwnTwilioNumber('(938) 300-4266'), true);
    assert.equal(isOwnTwilioNumber('+15552223333', ['+1 (555) 222-3333']), true);
    assert.equal(isOwnTwilioNumber('+15550009999'), false);
  });

  test('formatTwilioError includes Twilio error code and message', () => {
    const err = Object.assign(new Error("A 'To' phone number is required."), { code: 21266, status: 400 });
    const formatted = formatTwilioError(err);
    assert.ok(formatted.includes('code=21266'));
    assert.ok(formatted.includes('status=400'));
    assert.ok(formatted.includes("A 'To' phone number is required."));
  });

  test('verifyTwilioWebhooks warns on mismatch and passes when all webhooks match NGROK_URL', async () => {
    const mismatchClient = {
      incomingPhoneNumbers: {
        list: async () => [{
          sid: 'PN123',
          phoneNumber: '+19383004266',
          voiceUrl: 'https://dev-phone-2874-5481.twil.io/incoming-call-handler',
          statusCallback: 'https://dev-phone-2874-5481.twil.io/sync-call-history',
          smsUrl: 'https://dev-phone-2874-5481.twil.io/incoming-message-handler',
        }],
      },
    };
    const resMismatch = await verifyTwilioWebhooks({ clientOverride: mismatchClient });
    assert.equal(resMismatch.ok, false);
    assert.equal(resMismatch.reason, 'mismatch');
    assert.equal(resMismatch.mismatches.length, 3);

    const okClient = {
      incomingPhoneNumbers: {
        list: async () => [{
          sid: 'PN123',
          phoneNumber: '+19383004266',
          voiceUrl: 'https://finisher-scenic-oncoming.ngrok-free.dev/api/webhooks/voice/inbound',
          statusCallback: 'https://finisher-scenic-oncoming.ngrok-free.dev/api/webhooks/voice/status',
          smsUrl: 'https://finisher-scenic-oncoming.ngrok-free.dev/api/webhooks/sms/inbound',
        }],
      },
    };
    const resOk = await verifyTwilioWebhooks({ clientOverride: okClient });
    assert.equal(resOk.ok, true);
  });
});

describe('Follow-up Scheduler Safety', () => {
  test('processDueFollowups cancels own-number destination and cancels transient failures after max retries', async () => {
    const updates = [];
    let smsAttempts = 0;

    const dbPath = require.resolve('../src/db');
    const twilioPath = require.resolve('../src/services/twilio');
    const schedulerPath = require.resolve('../src/services/scheduler');

    const prevDbCache = require.cache[dbPath];
    const prevTwilioCache = require.cache[twilioPath];
    delete require.cache[schedulerPath];

    const pendingFollowups = [
      {
        id: 'f-own-number',
        type: 'review',
        status: 'pending',
        leads: { id: 'l1', phone: '+19383004266' },
        bookings: { id: 'b1' },
        businesses: { id: 'biz1', name: 'Test Biz', phone: '+19383004266' },
      },
      {
        id: 'f-transient-fail',
        type: 'missed_call',
        status: 'pending',
        message: 'Test message',
        leads: { id: 'l2', phone: '+15554443333' },
        bookings: null,
        businesses: { id: 'biz1', name: 'Test Biz', phone: '+19383004266' },
      },
    ];

    const makeBuilder = (table) => {
      let currentFilters = [];
      let updatePayload = null;
      const b = {
        select() { return b; },
        eq(col, val) { currentFilters.push([col, val]); return b; },
        lte() { return b; },
        limit() { return b; },
        update(payload) { updatePayload = payload; return b; },
        then(resolve) {
          if (table === 'followups' && updatePayload) {
            const id = currentFilters.find(([c]) => c === 'id')?.[1];
            updates.push({ id, ...updatePayload });
            const item = pendingFollowups.find((f) => f.id === id);
            if (item && updatePayload.status) item.status = updatePayload.status;
            return resolve({ data: null, error: null });
          }
          if (table === 'followups') {
            return resolve({ data: pendingFollowups.filter((f) => f.status === 'pending'), error: null });
          }
          return resolve({ data: [], error: null });
        },
      };
      return b;
    };

    require.cache[dbPath] = {
      id: dbPath,
      filename: dbPath,
      loaded: true,
      exports: { getSupabase: () => ({ from: makeBuilder }) },
    };

    const realTwilio = require('../src/services/twilio');
    require.cache[twilioPath] = {
      id: twilioPath,
      filename: twilioPath,
      loaded: true,
      exports: {
        ...realTwilio,
        getAccountTwilioNumbers: async () => ['+19383004266'],
        sendSMS: async () => {
          smsAttempts += 1;
          const err = new Error('Temporary Twilio gateway error');
          err.code = 20500;
          throw err;
        },
      },
    };

    try {
      const { processDueFollowups, MAX_FOLLOWUP_RETRIES } = require('../src/services/scheduler');
      for (let i = 0; i < MAX_FOLLOWUP_RETRIES; i += 1) {
        await processDueFollowups(null);
      }

      // Own-number followup should be cancelled on the very first pass without calling sendSMS
      assert.equal(updates.filter((u) => u.id === 'f-own-number' && u.status === 'cancelled').length, 1);
      // Transient failure should retry MAX_FOLLOWUP_RETRIES times, then cancel
      assert.equal(smsAttempts, MAX_FOLLOWUP_RETRIES);
      assert.equal(updates.filter((u) => u.id === 'f-transient-fail' && u.status === 'cancelled').length, 1);
    } finally {
      delete require.cache[schedulerPath];
      if (prevDbCache) require.cache[dbPath] = prevDbCache;
      else delete require.cache[dbPath];
      if (prevTwilioCache) require.cache[twilioPath] = prevTwilioCache;
      else delete require.cache[twilioPath];
    }
  });
});
