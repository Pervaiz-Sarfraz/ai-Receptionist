const twilio = require('twilio');
const logger = require('../utils/logger');

let twilioClient;

function getTwilioClient() {
  if (!twilioClient) {
    twilioClient = twilio(
      process.env.TWILIO_ACCOUNT_SID,
      process.env.TWILIO_AUTH_TOKEN
    );
  }
  return twilioClient;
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
  const base = webhookBaseUrl() || `${req.protocol}://${req.get('host')}`;
  if (!authToken || !signature || !base) return false;

  const url = `${base}${req.originalUrl}`;
  return twilio.validateRequest(authToken, signature, url, req.body || {});
}

/**
 * Express middleware enforcing Twilio webhook signature validation.
 */
function requireTwilioSignature(req, res, next) {
  if (!validateTwilioSignature(req)) {
    logger.warn(`Rejected invalid Twilio signature for ${req.originalUrl}`);
    return res.status(403).type('text/plain').send('Forbidden');
  }
  next();
}

/**
 * Send an SMS
 */
async function sendSMS({ to, body, mediaUrl }) {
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
    logger.error(`SMS send failed to ${to}:`, err.message);
    throw err;
  }
}

/** Public base URL Twilio should call back (ngrok in dev, FRONTEND/API host in prod). */
function webhookBaseUrl() {
  return (process.env.NGROK_URL || process.env.PUBLIC_URL || '').replace(/\/$/, '');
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
};
