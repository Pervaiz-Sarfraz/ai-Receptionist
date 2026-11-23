#!/usr/bin/env node
/**
 * dev-setup.js — Interactive first-time setup helper
 * Run: node dev-setup.js
 */
const fs   = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const GREEN  = '\x1b[32m';
const YELLOW = '\x1b[33m';
const CYAN   = '\x1b[36m';
const RESET  = '\x1b[0m';
const BOLD   = '\x1b[1m';

console.log(`
${BOLD}${CYAN}╔══════════════════════════════════════════════╗
║   🤖  AI Receptionist — Setup Checker        ║
╚══════════════════════════════════════════════╝${RESET}
`);

// ── Check .env exists ─────────────────────────────────────────────────────
const envPath = path.join(__dirname, 'server', '.env');
const envExamplePath = path.join(__dirname, '.env.example');

if (!fs.existsSync(envPath)) {
  console.log(`${YELLOW}⚠  No server/.env found. Copying from .env.example...${RESET}`);
  fs.copyFileSync(envExamplePath, envPath);
  console.log(`${GREEN}✓  server/.env created — please fill in your API keys!${RESET}`);
} else {
  console.log(`${GREEN}✓  server/.env exists${RESET}`);
}

// ── Check node_modules ───────────────────────────────────────────────────
const serverModules = path.join(__dirname, 'server', 'node_modules');
const clientModules = path.join(__dirname, 'client', 'node_modules');

if (!fs.existsSync(serverModules)) {
  console.log(`${YELLOW}⚠  Installing server dependencies...${RESET}`);
  execSync('npm install --legacy-peer-deps', { cwd: path.join(__dirname, 'server'), stdio: 'inherit' });
}
console.log(`${GREEN}✓  Server dependencies installed${RESET}`);

if (!fs.existsSync(clientModules)) {
  console.log(`${YELLOW}⚠  Installing client dependencies...${RESET}`);
  execSync('npm install --legacy-peer-deps', { cwd: path.join(__dirname, 'client'), stdio: 'inherit' });
}
console.log(`${GREEN}✓  Client dependencies installed${RESET}`);

// ── Check env keys ───────────────────────────────────────────────────────
const envContent = fs.readFileSync(envPath, 'utf-8');
const requiredKeys = [
  ['GROQ_API_KEY',              'https://console.groq.com (100% FREE)'],
  ['TWILIO_ACCOUNT_SID',        'https://twilio.com (free $15 credit)'],
  ['TWILIO_AUTH_TOKEN',         'https://twilio.com'],
  ['TWILIO_PHONE_NUMBER',       'https://twilio.com → Phone Numbers'],
  ['SUPABASE_URL',              'https://supabase.com (free tier)'],
  ['SUPABASE_SERVICE_ROLE_KEY', 'https://supabase.com → Settings → API'],
  ['JWT_SECRET',                'Any random 32+ character string'],
];

console.log(`\n${BOLD}── Environment Variables ──────────────────────────${RESET}`);
let missing = 0;
for (const [key, hint] of requiredKeys) {
  const line = envContent.split('\n').find(l => l.startsWith(`${key}=`));
  const val  = line?.split('=')[1]?.trim();
  const ok   = val && !val.startsWith('your_') && !val.startsWith('ACx') && !val.startsWith('sk-x') && val.length > 5;
  if (ok) {
    console.log(`  ${GREEN}✓${RESET}  ${key}`);
  } else {
    console.log(`  ${YELLOW}✗${RESET}  ${key} ${YELLOW}← needed${RESET}  (${hint})`);
    missing++;
  }
}

console.log(`\n${BOLD}── Next Steps ─────────────────────────────────────${RESET}`);
if (missing > 0) {
  console.log(`${YELLOW}  1. Fill in ${missing} missing key(s) in server/.env${RESET}`);
  console.log(`  2. Run the SQL migration in Supabase SQL Editor`);
  console.log(`     File: server/src/db/migration.sql`);
  console.log(`  3. Start ngrok:   ngrok http 5000`);
  console.log(`  4. Update Twilio webhook URLs with your ngrok URL`);
  console.log(`  5. Start dev:     node start-dev.js\n`);
} else {
  console.log(`${GREEN}  All keys set! 🎉${RESET}`);
  console.log(`  Run: ${CYAN}node start-dev.js${RESET} to start both server + client\n`);
}
