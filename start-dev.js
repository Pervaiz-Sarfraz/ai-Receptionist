#!/usr/bin/env node
/**
 * start-dev.js — Starts server + client together (no extra tools needed)
 * Run: node start-dev.js
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const RESET  = '\x1b[0m';
const GREEN  = '\x1b[32m';
const CYAN   = '\x1b[36m';
const YELLOW = '\x1b[33m';
const BOLD   = '\x1b[1m';

console.log(`\n${BOLD}${CYAN}🤖 AI Receptionist — Starting Dev Environment${RESET}\n`);

function runProcess(name, cmd, args, cwd, color) {
  const prefix = `${color}[${name}]${RESET} `;
  const proc = spawn(cmd, args, { cwd, shell: true });

  proc.stdout.on('data', (d) => {
    d.toString().split('\n').filter(Boolean).forEach(line => console.log(prefix + line));
  });
  proc.stderr.on('data', (d) => {
    d.toString().split('\n').filter(Boolean).forEach(line => console.log(prefix + line));
  });
  proc.on('exit', (code) => {
    if (code !== 0) console.log(`${prefix}Process exited with code ${code}`);
  });
  return proc;
}

function readEnvValue(key) {
  try {
    const envPath = path.join(__dirname, 'server', '.env');
    const line = fs.readFileSync(envPath, 'utf8').split(/\r?\n/).find((l) => l.startsWith(`${key}=`));
    return line ? line.slice(key.length + 1).trim() : '';
  } catch {
    return '';
  }
}

const serverDir = path.join(__dirname, 'server');
const clientDir = path.join(__dirname, 'client');

// Start ngrok so Twilio can reach local webhooks (required for phone testing)
const ngrokUrl = readEnvValue('NGROK_URL');
try {
  const ngrokArgs = ['http', '5000'];
  if (ngrokUrl) {
    try {
      const host = new URL(ngrokUrl).host;
      if (host) ngrokArgs.push(`--url=${host}`);
    } catch { /* ignore bad URL */ }
  }
  runProcess('NGROK', 'ngrok', ngrokArgs, __dirname, '\x1b[33m');
  console.log(`${GREEN}✓ ngrok starting → ${ngrokUrl || 'http://localhost:5000'}${RESET}`);
} catch (err) {
  console.log(`${YELLOW}⚠ Could not start ngrok automatically. Run: ngrok http 5000${RESET}`);
  console.log(`${YELLOW}  (${err.message})${RESET}`);
}

// Start backend
runProcess('SERVER', 'npx', ['nodemon', 'src/index.js'], serverDir, '\x1b[34m');
// Start frontend after a 2s delay so server logs appear first
setTimeout(() => {
  runProcess('CLIENT', 'npx', ['vite'], clientDir, '\x1b[35m');
}, 2000);

console.log(`${GREEN}✓ Server starting on http://localhost:5000${RESET}`);
console.log(`${GREEN}✓ Client starting on http://localhost:5173${RESET}`);
if (ngrokUrl) {
  console.log(`${GREEN}✓ Twilio webhooks should use: ${ngrokUrl}/api/webhooks/voice/inbound${RESET}\n`);
} else {
  console.log(`\n${YELLOW}  Tip: Set NGROK_URL in server/.env and keep ngrok running for Twilio calls.${RESET}\n`);
}

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('\n\nStopping all processes...');
  process.exit(0);
});
