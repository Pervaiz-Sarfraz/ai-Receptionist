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
  if (process.env.NODE_ENV === 'development') return true; // Skip in dev

  const signature = req.headers['x-twilio-signature'];
  const url = `${process.env.NGROK_URL}${req.originalUrl}`;

  return twilio.validateRequest(
    process.env.TWILIO_AUTH_TOKEN,
    signature,
    url,
    req.body
  );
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

/**
 * Generate TwiML for inbound call handling
 */
function generateCallTwiML({ action, businessName, greeting }) {
  const VoiceResponse = twilio.twiml.VoiceResponse;
  const response = new VoiceResponse();

  if (action === 'greet') {
    const gather = response.gather({
      input: 'speech dtmf',
      action: '/api/webhooks/voice/gather',
      method: 'POST',
      timeout: 5,
      speechTimeout: 'auto',
      language: 'en-US',
    });
    gather.say({
      voice: 'Polly.Joanna',
      language: 'en-US',
    }, greeting || `Thank you for calling ${businessName}. How can I help you today?`);

    // If they don't respond
    response.redirect({ method: 'POST' }, '/api/webhooks/voice/gather');
  }

  return response.toString();
}

/**
 * Generate TwiML to say something and gather next input
 */
function generateGatherTwiML({ message, action = '/api/webhooks/voice/gather' }) {
  const VoiceResponse = twilio.twiml.VoiceResponse;
  const response = new VoiceResponse();

  const gather = response.gather({
    input: 'speech',
    action,
    method: 'POST',
    timeout: 5,
    speechTimeout: 'auto',
    language: 'en-US',
  });

  gather.say({ voice: 'Polly.Joanna', language: 'en-US' }, message);

  // Fallback if no input
  response.say({ voice: 'Polly.Joanna' }, "I didn't catch that. Please hold while I connect you.");
  response.hangup();

  return response.toString();
}

/**
 * Generate TwiML to say goodbye and hang up
 */
function generateHangupTwiML({ message }) {
  const VoiceResponse = twilio.twiml.VoiceResponse;
  const response = new VoiceResponse();
  response.say({ voice: 'Polly.Joanna', language: 'en-US' }, message);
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
  sendSMS,
  generateCallTwiML,
  generateGatherTwiML,
  generateHangupTwiML,
  generateRecordingTwiML,
  lookupPhone,
};
