const twilio = require('twilio');
const logger = require('../utils/logger');

let twilioClient;
let cachedTwilioNumbers = [];
let cachedNumbersAt = 0;
const OWN_NUMBERS_TTL_MS = 10 * 60 * 1000;

function getTwilioClient() {
  if (!twilioClient) {
    twilioClient = twilio(
      process.env.TWILIO_ACCOUNT_SID,
      process.env.TWILIO_AUTH_TOKEN
    );
  }
  return twilioClient;
}

function normalizePhoneDigits(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `1${digits}`;
  return digits;
}

function formatTwilioError(err) {
  if (!err) return 'Unknown Twilio error';
  const parts = [];
  if (err.code) parts.push(`code=${err.code}`);
  if (err.status) parts.push(`status=${err.status}`);
  parts.push(err.message || String(err));
  if (err.moreInfo) parts.push(`(${err.moreInfo})`);
  return parts.join(' ');
}

/** Public base URL Twilio should call back (ngrok in dev, PUBLIC_URL/WEBHOOK_URL/BASE_URL in prod). */
function webhookBaseUrl() {
  return (
    process.env.NGROK_URL ||
    process.env.PUBLIC_URL ||
    process.env.WEBHOOK_URL ||
    process.env.BASE_URL ||
    ''
  ).replace(/\/$/, '');
}

function getRequestPublicBaseUrl(req) {
  const proto = req.headers['x-forwarded-proto']?.split(',')[0]?.trim() || req.protocol;
  const host = req.headers['x-forwarded-host']?.split(',')[0]?.trim() || req.get('host');
  return host ? `${proto}://${host}` : '';
}

/**
 * Validate Twilio webhook signature (security)
 */
function validateTwilioSignature(req) {
  if (process.env.NODE_ENV === 'development' && process.env.SKIP_TWILIO_SIGNATURE === 'true') {
    return true;
  }

  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const signature = req.headers['x-twilio-signature'];
  const base = webhookBaseUrl() || getRequestPublicBaseUrl(req);
  if (!authToken || !signature || !base) return false;

  const url = `${base}${req.originalUrl}`;
  return twilio.validateRequest(authToken, signature, url, req.body || {});
}

/**
 * Express middleware enforcing Twilio webhook signature validation.
 */
function requireTwilioSignature(req, res, next) {
  if (!validateTwilioSignature(req)) {
    const base = webhookBaseUrl() || getRequestPublicBaseUrl(req);
    logger.warn(`Rejected invalid Twilio signature for ${req.originalUrl} (expected base=${base})`);
    return res.status(403).type('text/plain').send('Forbidden');
  }
  next();
}

/**
 * Refresh and return normalized digits of all incoming phone numbers on our Twilio account.
 */
async function getAccountTwilioNumbers({ forceRefresh = false } = {}) {
  const now = Date.now();
  if (!forceRefresh && cachedTwilioNumbers.length && now - cachedNumbersAt < OWN_NUMBERS_TTL_MS) {
    return cachedTwilioNumbers;
  }
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) {
    return cachedTwilioNumbers;
  }
  try {
    const client = getTwilioClient();
    const list = await client.incomingPhoneNumbers.list({ limit: 50 });
    cachedTwilioNumbers = list.map((n) => n.phoneNumber).filter(Boolean);
    cachedNumbersAt = now;
  } catch (err) {
    logger.warn(`Could not list Twilio incoming numbers: ${formatTwilioError(err)}`);
  }
  return cachedTwilioNumbers;
}

/**
 * Check whether a destination phone number matches any of our own Twilio / business numbers.
 */
function isOwnTwilioNumber(phone, extraOwnNumbers = []) {
  const target = normalizePhoneDigits(phone);
  if (!target) return false;
  const ownList = [
    process.env.TWILIO_PHONE_NUMBER,
    ...cachedTwilioNumbers,
    ...extraOwnNumbers,
  ];
  return ownList.some((num) => {
    const normalized = normalizePhoneDigits(num);
    return normalized && normalized === target;
  });
}

/**
 * Verify on startup that Twilio's voiceUrl/statusCallback/smsUrl match our public webhook base URL.
 */
async function verifyTwilioWebhooks({ clientOverride } = {}) {
  const base = webhookBaseUrl();
  const configuredPhone = process.env.TWILIO_PHONE_NUMBER;
  if (!base) {
    logger.warn('⚠️  NGROK_URL / PUBLIC_URL is not set — Twilio webhook verification and callbacks may target the wrong host.');
    return { ok: false, reason: 'missing_base_url' };
  }
  if (!configuredPhone || (!clientOverride && (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN))) {
    return { ok: false, reason: 'missing_twilio_credentials' };
  }

  const expectedVoiceUrl = `${base}/api/webhooks/voice/inbound`;
  const expectedStatusUrl = `${base}/api/webhooks/voice/status`;
  const expectedSmsUrl = `${base}/api/webhooks/sms/inbound`;

  try {
    const client = clientOverride || getTwilioClient();
    const numbers = await client.incomingPhoneNumbers.list({ limit: 50 });
    cachedTwilioNumbers = numbers.map((n) => n.phoneNumber).filter(Boolean);
    cachedNumbersAt = Date.now();

    const targetNorm = normalizePhoneDigits(configuredPhone);
    const match = numbers.find((n) => normalizePhoneDigits(n.phoneNumber) === targetNorm);

    if (!match) {
      logger.warn(`⚠️  Twilio number ${configuredPhone} was not found in account incomingPhoneNumbers.`);
      return { ok: false, reason: 'number_not_found' };
    }

    const mismatches = [];
    if (match.voiceUrl !== expectedVoiceUrl) {
      mismatches.push(`voiceUrl is "${match.voiceUrl || '(empty)'}" (expected "${expectedVoiceUrl}")`);
    }
    if (match.statusCallback !== expectedStatusUrl) {
      mismatches.push(`statusCallback is "${match.statusCallback || '(empty)'}" (expected "${expectedStatusUrl}")`);
    }
    if (match.smsUrl !== expectedSmsUrl) {
      mismatches.push(`smsUrl is "${match.smsUrl || '(empty)'}" (expected "${expectedSmsUrl}")`);
    }

    if (mismatches.length > 0) {
      logger.warn(
        `⚠️  Twilio webhook mismatch for ${match.phoneNumber} (${match.sid}): ${mismatches.join('; ')}. ` +
        `If you ran "twilio dev-phone", it overwrites these webhooks — restore them or calls will not reach this backend.`
      );
      return { ok: false, reason: 'mismatch', mismatches, voiceUrl: match.voiceUrl, expectedVoiceUrl };
    }

    logger.info(`✅ Twilio webhooks verified for ${match.phoneNumber} → ${base}`);
    return { ok: true, voiceUrl: match.voiceUrl, expectedVoiceUrl };
  } catch (err) {
    logger.warn(`⚠️  Could not verify Twilio webhooks on startup: ${formatTwilioError(err)}`);
    return { ok: false, reason: 'api_error', error: err.message };
  }
}

/**
 * Send an SMS
 */
async function sendSMS({ to, body, mediaUrl }) {
  if (isOwnTwilioNumber(to)) {
    const err = new Error(`Refusing to send SMS to own Twilio number (${to})`);
    err.code = 'OWN_TWILIO_NUMBER';
    logger.warn(`SMS blocked: ${err.message}`);
    throw err;
  }

  const client = getTwilioClient();
  try {
    const params = {
      from: process.env.TWILIO_PHONE_NUMBER,
      to,
      body,
    };
    if (mediaUrl) params.mediaUrl = [mediaUrl];

    const message = await client.messages.create(params);
    logger.info(`SMS sent to ${to}: ${message.sid}`);
    return message;
  } catch (err) {
    logger.error(`SMS send failed to ${to}: ${formatTwilioError(err)}`);
    throw err;
  }
}

function voiceGatherAction() {
  const base = webhookBaseUrl();
  return base ? `${base}/api/webhooks/voice/gather` : '/api/webhooks/voice/gather';
}

function gatherSpeechHints(serviceTypes = []) {
  const hints = [
    ...serviceTypes,
    'emergency', 'plumbing', 'plumber', 'burst pipe', 'water leak', 'no hot water',
    'electrical', 'air conditioning', 'heating', 'address', 'appointment',
  ];
  return [...new Set(hints.map(value => String(value || '').trim()).filter(Boolean))]
    .join(', ')
    .slice(0, 500);
}

function addSlowSpeech(say, message, phoneNumber = null) {
  const text = String(message || '');
  const digits = String(phoneNumber || '').replace(/\D/g, '');
  if (phoneNumber && digits && text.includes(phoneNumber)) {
    const [before, after] = text.split(phoneNumber);
    if (before) say.prosody({ rate: '85%' }, before);
    say.sayAs({ 'interpret-as': 'telephone' }, digits);
    if (after) say.prosody({ rate: '85%' }, after);
    return;
  }
  say.prosody({ rate: '85%' }, text);
}

function speechGatherOptions(action, speechHints) {
  const options = {
    input: 'speech',
    action,
    method: 'POST',
    timeout: 8,
    speechTimeout: 3,
    speechModel: 'phone_call',
    actionOnEmptyResult: true,
    language: 'en-US',
  };
  if (speechHints) options.hints = speechHints;
  return options;
}

/**
 * Generate TwiML for inbound call handling
 */
function generateCallTwiML({ action, businessName, greeting, speechHints }) {
  const VoiceResponse = twilio.twiml.VoiceResponse;
  const response = new VoiceResponse();
  const gatherAction = voiceGatherAction();

  if (action === 'greet') {
    const gather = response.gather(speechGatherOptions(gatherAction, speechHints));
    const say = gather.say({
      voice: 'Polly.Joanna',
      language: 'en-US',
    });
    addSlowSpeech(say, greeting || `Thank you for calling ${businessName}. How can I help you today?`);

    // If they don't respond
    response.redirect({ method: 'POST' }, gatherAction);
  }

  return response.toString();
}

/**
 * Generate TwiML to say something and gather next input
 */
function generateGatherTwiML({ message, action, speechHints, phoneNumber }) {
  const VoiceResponse = twilio.twiml.VoiceResponse;
  const response = new VoiceResponse();
  const gatherAction = action || voiceGatherAction();

  const gather = response.gather(speechGatherOptions(gatherAction, speechHints));

  const say = gather.say({ voice: 'Polly.Joanna', language: 'en-US' });
  addSlowSpeech(say, message || "Sorry, I didn't catch that. How can I help you?", phoneNumber);

  // Fallback if no input — re-gather instead of hanging up
  response.redirect({ method: 'POST' }, gatherAction);

  return response.toString();
}

/**
 * Generate TwiML to say goodbye and hang up
 */
function generateHangupTwiML({ message }) {
  const VoiceResponse = twilio.twiml.VoiceResponse;
  const response = new VoiceResponse();
  const say = response.say({ voice: 'Polly.Joanna', language: 'en-US' });
  addSlowSpeech(say, message);
  response.hangup();
  return response.toString();
}

/**
 * Generate TwiML for missed call status callback
 */
function generateRecordingTwiML() {
  const VoiceResponse = twilio.twiml.VoiceResponse;
  const response = new VoiceResponse();
  response.record({
    action: '/api/webhooks/voice/recording',
    method: 'POST',
    maxLength: 120,
    playBeep: true,
    recordingStatusCallback: '/api/webhooks/voice/recording-status',
  });
  return response.toString();
}

/**
 * Lookup phone number info (optional — costs $0.005/lookup on Twilio)
 */
async function lookupPhone(phoneNumber) {
  try {
    const client = getTwilioClient();
    const info = await client.lookups.v2.phoneNumbers(phoneNumber).fetch({
      fields: 'line_type_intelligence',
    });
    return info;
  } catch (err) {
    logger.warn(`Phone lookup failed for ${phoneNumber}:`, err.message);
    return null;
  }
}

module.exports = {
  getTwilioClient,
  validateTwilioSignature,
  requireTwilioSignature,
  sendSMS,
  generateCallTwiML,
  generateGatherTwiML,
  generateHangupTwiML,
  gatherSpeechHints,
  generateRecordingTwiML,
  lookupPhone,
  webhookBaseUrl,
  normalizePhoneDigits,
  formatTwilioError,
  getAccountTwilioNumbers,
  isOwnTwilioNumber,
  verifyTwilioWebhooks,
};
