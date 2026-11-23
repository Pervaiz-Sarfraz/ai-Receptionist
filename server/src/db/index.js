const { createClient } = require('@supabase/supabase-js');
const logger = require('../utils/logger');

let supabase;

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

async function initializeDatabase() {
  try {
    const client = getSupabase();
    const { error } = await client.from('businesses').select('id').limit(1);
    if (error && error.code !== 'PGRST116') {
      // Table doesn't exist yet — run migration
      logger.warn('Database tables not found. Please run: npm run db:migrate');
    } else {
      logger.info('✅ Database connection established');
    }
  } catch (err) {
    logger.error('Database connection failed:', err.message);
    throw err;
  }
}

module.exports = { getSupabase, initializeDatabase };
