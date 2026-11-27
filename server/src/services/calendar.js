const { google } = require('googleapis');
const { getSupabase } = require('../db');
const logger = require('../utils/logger');
const { addMinutes, parseISO, format, isWithinInterval, startOfDay, endOfDay } = require('date-fns');
const { toZonedTime, fromZonedTime } = require('date-fns-tz');

/**
 * Get Google OAuth2 client for a business
 */
async function getOAuth2Client(businessId) {
  const supabase = getSupabase();
  const { data: business } = await supabase
    .from('businesses')
    .select('google_tokens, timezone')
    .eq('id', businessId)
    .single();

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );

  if (business?.google_tokens) {
    oauth2Client.setCredentials(business.google_tokens);

    // Auto-refresh and save new tokens
    oauth2Client.on('tokens', async (tokens) => {
      const merged = { ...business.google_tokens, ...tokens };
      await supabase
        .from('businesses')
        .update({ google_tokens: merged })
        .eq('id', businessId);
    });
  }

  return oauth2Client;
}

/**
 * Generate the Google OAuth URL for a business owner to authorize
 */
function getAuthUrl(state) {
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );

  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: [
      'https://www.googleapis.com/auth/calendar',
      'https://www.googleapis.com/auth/calendar.events',
    ],
    state,
  });
}

/**
 * Exchange authorization code for tokens
 */
async function exchangeCode(code, businessId) {
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );

  const { tokens } = await oauth2Client.getToken(code);
  const supabase = getSupabase();
  await supabase
    .from('businesses')
    .update({ google_tokens: tokens })
    .eq('id', businessId);

  return tokens;
}

/**
 * Check if a time slot is available
 */
async function checkAvailability({ businessId, dateTime, durationMin = 60 }) {
  const supabase = getSupabase();
  const { data: business } = await supabase
    .from('businesses')
    .select('*')
    .eq('id', businessId)
    .single();

  const tz = business.timezone || 'America/New_York';
  const startUtc = new Date(dateTime);
  const endUtc = addMinutes(startUtc, durationMin);

  // Check business hours
  const localStart = toZonedTime(startUtc, tz);
  const dayName = format(localStart, 'EEE');
  const timeStr = format(localStart, 'HH:mm');

  const businessDays = business.business_days || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const startTime = business.hours_start || '08:00';
  const endTime = business.hours_end || '18:00';

  if (!businessDays.includes(dayName)) {
    return { available: false, reason: 'Outside business days' };
  }
  if (timeStr < startTime || timeStr >= endTime) {
    return { available: false, reason: 'Outside business hours' };
  }

  // Check for existing bookings that overlap
  const { data: existingBookings } = await supabase
    .from('bookings')
    .select('scheduled_at, duration_min')
    .eq('business_id', businessId)
    .in('status', ['confirmed', 'pending', 'in_progress'])
    .gte('scheduled_at', startOfDay(startUtc).toISOString())
    .lte('scheduled_at', endOfDay(startUtc).toISOString());

  for (const b of existingBookings || []) {
    const bStart = new Date(b.scheduled_at);
    const bEnd = addMinutes(bStart, b.duration_min || 60);
    if (startUtc < bEnd && endUtc > bStart) {
      return { available: false, reason: 'Time slot already booked' };
    }
  }

  // Check availability blocks (manual blocks)
  const { data: blocks } = await supabase
    .from('availability_blocks')
    .select('*')
    .eq('business_id', businessId)
    .eq('type', 'blocked')
    .eq('date', format(localStart, 'yyyy-MM-dd'));

  for (const block of blocks || []) {
    const blockStart = fromZonedTime(`${block.date}T${block.start_time}`, tz);
    const blockEnd = fromZonedTime(`${block.date}T${block.end_time}`, tz);
    if (startUtc < blockEnd && endUtc > blockStart) {
      return { available: false, reason: block.reason || 'Time blocked' };
    }
  }

  // Check Google Calendar if connected
  if (business.google_tokens) {
    try {
      const busy = await checkGoogleCalendar({ businessId, startUtc, endUtc });
      if (busy) {
        return { available: false, reason: 'Time blocked on Google Calendar' };
      }
    } catch (err) {
      logger.warn('Google Calendar check failed, skipping:', err.message);
    }
  }

  return { available: true };
}

/**
 * Check Google Calendar for conflicts
 */
async function checkGoogleCalendar({ businessId, startUtc, endUtc }) {
  const auth = await getOAuth2Client(businessId);
  const calendar = google.calendar({ version: 'v3', auth });

  const response = await calendar.freebusy.query({
    requestBody: {
      timeMin: startUtc.toISOString(),
      timeMax: endUtc.toISOString(),
      items: [{ id: process.env.GOOGLE_CALENDAR_ID || 'primary' }],
    },
  });

  const busy = response.data.calendars?.primary?.busy || [];
  return busy.length > 0;
}

/**
 * Get available slots for a date
 */
async function getAvailableSlots({ businessId, date, durationMin = 60 }) {
  const supabase = getSupabase();
  const { data: business } = await supabase
    .from('businesses')
    .select('*')
    .eq('id', businessId)
    .single();

  const tz = business.timezone || 'America/New_York';
  const startTime = business.hours_start || '08:00';
  const endTime = business.hours_end || '18:00';

  const slots = [];
  const [startH, startM] = startTime.split(':').map(Number);
  const [endH, endM] = endTime.split(':').map(Number);

  // Generate slots every 60 minutes
  let current = fromZonedTime(`${date}T${startTime}:00`, tz);
  const dayEnd = fromZonedTime(`${date}T${endTime}:00`, tz);

  while (addMinutes(current, durationMin) <= dayEnd) {
    const result = await checkAvailability({ businessId, dateTime: current, durationMin });
    if (result.available) {
      slots.push({
        start: current.toISOString(),
        end: addMinutes(current, durationMin).toISOString(),
        label: format(toZonedTime(current, tz), 'h:mm a'),
      });
    }
    current = addMinutes(current, 60);
  }

  return slots;
}

/**
 * Create a Google Calendar event for a booking
 */
async function createCalendarEvent({ businessId, booking, lead }) {
  if (!booking) return null;

  try {
    const auth = await getOAuth2Client(businessId);
    const calendar = google.calendar({ version: 'v3', auth });

    const event = {
      summary: `${booking.service_type} — ${lead?.name || 'Customer'}`,
      description: `Customer: ${lead?.name || 'N/A'}\nPhone: ${lead?.phone || 'N/A'}\nService: ${booking.service_type}\n${booking.description || ''}`,
      location: booking.address,
      start: {
        dateTime: booking.scheduled_at,
        timeZone: 'UTC',
      },
      end: {
        dateTime: addMinutes(new Date(booking.scheduled_at), booking.duration_min || 60).toISOString(),
        timeZone: 'UTC',
      },
      reminders: {
        useDefault: false,
        overrides: [
          { method: 'popup', minutes: 60 },
          { method: 'popup', minutes: 1440 }, // 24h
        ],
      },
      colorId: booking.urgency === 'emergency' ? '11' : // Red
               booking.urgency === 'urgent' ? '5' :    // Yellow
               '2',                                    // Green
    };

    const response = await calendar.events.insert({
      calendarId: process.env.GOOGLE_CALENDAR_ID || 'primary',
      resource: event,
    });

    return response.data.id;
  } catch (err) {
    logger.warn('Failed to create Google Calendar event:', err.message);
    return null;
  }
}

/**
 * List events from the business's connected Google Calendar
 */
async function listGoogleEvents({ businessId, timeMin, timeMax }) {
  try {
    const supabase = getSupabase();
    const { data: business } = await supabase
      .from('businesses')
      .select('google_tokens')
      .eq('id', businessId)
      .single();

    if (!business?.google_tokens) return [];

    const auth = await getOAuth2Client(businessId);
    const calendar = google.calendar({ version: 'v3', auth });

    const response = await calendar.events.list({
      calendarId: process.env.GOOGLE_CALENDAR_ID || 'primary',
      timeMin: timeMin ? new Date(timeMin).toISOString() : undefined,
      timeMax: timeMax ? new Date(timeMax).toISOString() : undefined,
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 250,
    });

    return response.data.items || [];
  } catch (err) {
    logger.warn('Failed to list Google Calendar events:', err.message);
    return [];
  }
}

module.exports = {
  getAuthUrl,
  exchangeCode,
  checkAvailability,
  getAvailableSlots,
  createCalendarEvent,
  listGoogleEvents,
};
