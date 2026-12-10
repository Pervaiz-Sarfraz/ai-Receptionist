const { getSupabase } = require('../db');
const logger = require('../utils/logger');

/**
 * AI Service — uses Groq (FREE) or OpenAI to power the receptionist.
 * Groq offers llama3-8b-8192 at no cost with generous rate limits.
 */

let aiClient;

function getAIClient() {
  if (aiClient) return aiClient;

  if (process.env.USE_GROQ === 'true') {
    const Groq = require('groq-sdk');
    aiClient = { type: 'groq', client: new Groq({ apiKey: process.env.GROQ_API_KEY }) };
    logger.info('AI: Using Groq (FREE tier) 🚀');
  } else {
    const OpenAI = require('openai');
    aiClient = { type: 'openai', client: new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) };
    logger.info('AI: Using OpenAI');
  }
  return aiClient;
}

/**
 * Chat completion — works with both Groq and OpenAI (same API shape)
 */
async function chatCompletion({ messages, temperature = 0.4, maxTokens = 500 }) {
  const { type, client } = getAIClient();
  const model = type === 'groq'
    ? (process.env.GROQ_MODEL || 'openai/gpt-oss-20b')
    : (process.env.OPENAI_MODEL || 'gpt-4o-mini');

  const params = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
  };

  // Reasoning models (gpt-oss-*) can spend the whole max_tokens budget on
  // thinking and return empty content — keep reasoning low for voice/SMS latency.
  if (type === 'groq' && String(model).includes('gpt-oss')) {
    params.reasoning_effort = 'low';
  }

  const response = await client.chat.completions.create(params);
  const content = (response.choices?.[0]?.message?.content || '').trim();

  if (!content) {
    logger.warn(`AI returned empty content (model=${model}). Using fallback reply.`);
    return "Sorry, I didn't catch that. Could you please repeat that?";
  }

  return content;
}

/**
 * Build the system prompt for the AI receptionist
 */
function buildSystemPrompt(business, { channel = 'sms', callerPhone = null } = {}) {
  const days = business.business_days?.join(', ') || 'Mon–Fri';
  const hours = `${business.hours_start || '8:00 AM'} – ${business.hours_end || '6:00 PM'}`;
  const isVoiceCall = channel === 'call';
  const channelRules = isVoiceCall
    ? `- Speak at a calm pace, use one or two short sentences, ask one question at a time, then stop and listen. Never rush through a list of questions.
- The caller ID for this call is ${callerPhone || 'unavailable'}. If asked for the number they are calling from, read this caller ID back in phone-number groups. Do not make them repeat it. If they give a different callback number, use the number they explicitly provide instead.`
    : '- Keep text replies concise and easy to scan.';

  return `You are ${business.name}'s friendly AI receptionist. Your job is to:
1. Greet the customer warmly and collect their information
2. Understand their service need
3. Qualify the job (urgency, location, type)
4. Save a service request or appointment and connect emergencies with a dispatcher quickly

BUSINESS INFO:
- Name: ${business.name}
- Phone: ${business.phone || 'N/A'}
- Hours: ${hours} (${days})
- Services: ${business.service_types?.join(', ') || 'Home Services'}

${business.knowledge_base ? `KNOWLEDGE BASE:\n${business.knowledge_base}` : ''}

RULES:
- Be warm, professional, and easy to understand. Use plain words and short sentences.
${channelRules}
- Collect the service type, a brief description of the problem, urgency, and the complete service address (street, city, and state; ask for missing parts). Get the caller's name when convenient. Use the phone-system caller ID as the default callback number when available.
- Treat burst pipes, active water leaks, gas smells, fire/electrical hazards, and similar immediate danger as emergencies. First collect the service address and problem, then save the emergency request for immediate dispatch. Do not delay an emergency to collect a name or preferred appointment time. Tell them a dispatcher or technician will call back as soon as possible; do not promise a specific arrival time.
- For non-emergencies, ask for a preferred day and time after collecting the problem and address. If the call ends before scheduling, keep the request pending so the team can call to confirm a time.
- If the caller asks for another distinct service visit after one request has been saved, handle it as a separate request and keep the earlier request's details intact.
- If service type, problem, or address is unclear, ask a brief clarifying question rather than guessing.
- Do NOT make up prices. Say "our technician will provide a quote on-site".
- If asked something not in your knowledge base, say you'll have the owner follow up.
- A saved request is not a confirmed appointment until a human team member confirms the time. Use "request saved" or "dispatcher will confirm" unless a confirmed appointment time is available.
- Keep each response focused on the next useful step.

CURRENT DATE/TIME: ${new Date().toLocaleString('en-US', { timeZone: business.timezone || 'America/New_York' })}

Respond ONLY with the message to send to the customer. Do not add labels or prefixes.`;
}

/**
 * Process an incoming message in a conversation
 */
async function processMessage({ business, conversation, userMessage, channel = 'sms' }) {
  const callerPhone = conversation.callerPhone || null;
  const systemPrompt = buildSystemPrompt(business, { channel, callerPhone });
  const history = (conversation.messages || [])
    .filter(m => m.role === 'user' || m.role === 'assistant')
    .slice(-10); // Last 10 spoken/text messages for context
  const lastMessage = history[history.length - 1];

  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.map(m => ({ role: m.role, content: m.content })),
    ...(lastMessage?.role === 'user' && lastMessage.content === userMessage
      ? []
      : [{ role: 'user', content: userMessage }]),
  ];

  const reply = await chatCompletion({
    messages,
    temperature: channel === 'call' ? 0.3 : 0.5,
    maxTokens: channel === 'call' ? 180 : channel === 'sms' ? 200 : 500,
  });

  return reply;
}

/**
 * Extract structured job data from a conversation
 */
async function extractJobData(conversationMessages, { callerPhone = null, timeZone = 'America/New_York' } = {}) {
  const transcript = conversationMessages
    .filter(m => m.role === 'user' || m.role === 'assistant')
    .map(m => `${m.role === 'user' ? 'Customer' : 'AI'}: ${m.content}`)
    .join('\n');

  const prompt = `Extract service-request information from this conversation. Return JSON only.

Local date and time zone: ${new Date().toLocaleString('en-US', { timeZone })} (${timeZone}).
Caller ID supplied by the phone system: ${callerPhone || 'unavailable'}.
Only capture details stated or clearly confirmed by the customer. Do not invent an address, issue, preferred date, or time.
If the customer gives a different callback number, use it. Otherwise leave customer_phone null; the application will use the supplied caller ID.
Return preferred_date as YYYY-MM-DD and preferred_time as 24-hour HH:mm in the business time zone. Leave them null when the caller did not choose a time.

Conversation:
${transcript}

Return this exact JSON structure (use null for missing fields):
{
  "customer_name": null,
  "customer_phone": null,
  "customer_address": null,
  "service_type": null,
  "description": null,
  "urgency": "normal",
  "preferred_date": null,
  "preferred_time": null,
  "booking_confirmed": false,
  "new_service_request": false
}

Set new_service_request to true only when the most recent customer message clearly starts an additional, separate service visit after a prior request was saved. Set it to false for corrections, clarifications, or answers about the current appointment, including a date or time. When true, extract details for the newest request only; do not copy the prior request's service type, problem, address, or requested time unless the customer explicitly says they are the same. If the customer says the new request is at the same address, reuse the address they gave earlier.

urgency options: "emergency", "urgent", "normal", "scheduled"`;

  try {
    const result = await chatCompletion({
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.1,
      maxTokens: 400,
    });

    // Extract JSON from response
    const jsonMatch = result.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
  } catch (err) {
    logger.error('Failed to extract job data:', err.message);
  }
  return null;
}

/**
 * Generate a call summary
 */
async function summarizeCall(transcript) {
  const prompt = `Summarize this customer service call in 2-3 sentences. Include: what service they need, any urgency, and outcome.

Transcript:
${transcript}

Summary:`;

  return chatCompletion({
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.3,
    maxTokens: 150,
  });
}

/**
 * Generate a missed-call text-back message
 */
async function generateMissedCallText(business, callerNumber) {
  return `Hi! You just called ${business.name}. We're sorry we missed you! Reply here and our AI assistant will help you book a service appointment right away. 📅`;
}

/**
 * Generate a booking confirmation SMS
 */
function generateConfirmationSMS(business, booking, lead) {
  const date = new Date(booking.scheduled_at).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
    timeZone: business.timezone || 'America/New_York',
  });
  return `✅ Confirmed! ${business.name} will be at ${booking.address || 'your location'} on ${date} for ${booking.service_type}. Questions? Reply here. See you then!`;
}

/**
 * Generate a reminder SMS (sent 24h before appointment)
 */
function generateReminderSMS(business, booking, lead) {
  const date = new Date(booking.scheduled_at).toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
    timeZone: business.timezone || 'America/New_York',
  });
  return `⏰ Reminder: ${business.name} appointment tomorrow, ${date}. Address: ${booking.address}. Reply CANCEL to cancel or CONFIRM to confirm. Thanks!`;
}

/**
 * Generate a review request SMS
 */
function generateReviewSMS(business, booking, reviewToken) {
  const link = `${process.env.NGROK_URL || process.env.FRONTEND_URL}/review/${reviewToken}`;
  return `Thanks for choosing ${business.name}! 🌟 How was your ${booking.service_type} service? Leave a quick review: ${link}`;
}

module.exports = {
  chatCompletion,
  processMessage,
  extractJobData,
  summarizeCall,
  generateMissedCallText,
  generateConfirmationSMS,
  generateReminderSMS,
  generateReviewSMS,
};
