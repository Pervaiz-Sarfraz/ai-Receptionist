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
function buildSystemPrompt(business) {
  const days = business.business_days?.join(', ') || 'Mon–Fri';
  const hours = `${business.hours_start || '8:00 AM'} – ${business.hours_end || '6:00 PM'}`;

  return `You are ${business.name}'s friendly AI receptionist. Your job is to:
1. Greet the customer warmly and collect their information
2. Understand their service need
3. Qualify the job (urgency, location, type)
4. Help them book an appointment or connect them with the right person

BUSINESS INFO:
- Name: ${business.name}
- Phone: ${business.phone || 'N/A'}
- Hours: ${hours} (${days})
- Services: ${business.service_types?.join(', ') || 'Home Services'}

${business.knowledge_base ? `KNOWLEDGE BASE:\n${business.knowledge_base}` : ''}

RULES:
- Be concise, warm, and professional. Speak naturally for phone/SMS.
- Collect: customer name, phone, address, service type, urgency level, and brief description.
- For emergencies (burst pipe, no power, gas smell, etc.), say you will get a technician to call them right away.
- Do NOT make up prices. Say "our technician will provide a quote on-site".
- If asked something not in your knowledge base, say you'll have the owner follow up.
- After collecting info, confirm the booking details back to the customer.
- Keep responses SHORT for SMS (under 160 chars when possible), longer for voice calls.

CURRENT DATE/TIME: ${new Date().toLocaleString('en-US', { timeZone: business.timezone || 'America/New_York' })}

Respond ONLY with the message to send to the customer. Do not add labels or prefixes.`;
}

/**
 * Process an incoming message in a conversation
 */
async function processMessage({ business, conversation, userMessage, channel = 'sms' }) {
  const systemPrompt = buildSystemPrompt(business);
  const history = (conversation.messages || []).slice(-10); // Last 10 messages for context

  const messages = [
    { role: 'system', content: systemPrompt },
    ...history.map(m => ({ role: m.role, content: m.content })),
    { role: 'user', content: userMessage },
  ];

  const reply = await chatCompletion({
    messages,
    temperature: 0.5,
    maxTokens: channel === 'sms' ? 200 : 500,
  });

  return reply;
}

/**
 * Extract structured job data from a conversation
 */
async function extractJobData(conversationMessages) {
  const transcript = conversationMessages
    .map(m => `${m.role === 'user' ? 'Customer' : 'AI'}: ${m.content}`)
    .join('\n');

  const prompt = `Extract job booking information from this conversation. Return JSON only.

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
  "booking_confirmed": false
}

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
