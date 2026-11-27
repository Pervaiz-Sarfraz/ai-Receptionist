const { createClient } = require('@supabase/supabase-js');
const logger = require('../utils/logger');

let supabase;

/**
 * Returns the persistent service-role admin client.
 * Used for all database queries (bypasses RLS).
 * Never call supabase.auth.signInWithPassword() on this client —
 * it would mutate its session and corrupt subsequent queries.
 */
function getSupabase() {
  if (!supabase) {
    supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: { autoRefreshToken: false, persistSession: false },
      }
    );
  }
  return supabase;
}

/**
 * Returns a fresh, ephemeral Supabase client for auth operations
 * (signInWithPassword, resetPasswordForEmail).
 * A fresh client is used each time so the singleton admin client
 * is never corrupted by user-scoped session state.
 */
function getAuthClient() {
  return createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_ANON_KEY,
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
}

async function initializeDatabase() {
  try {
    const client = getSupabase();
    const { error } = await client.from('businesses').select('id').limit(1);
    if (error && error.code !== 'PGRST116') {
      logger.warn('Database tables not found. Please run: npm run db:migrate');
    } else {
      logger.info('✅ Database connection established');
    }
  } catch (err) {
    logger.error('Database connection failed:', err.message);
    throw err;
  }
}

module.exports = { getSupabase, getAuthClient, initializeDatabase };
