#!/usr/bin/env node
// Entry point. Zero configuration: on first boot this generates the login
// password, the push token, the runner token and the session secret, writes them
// to a state file only you can read, and prints how to connect an agent.
//
//   npx --yes github:IMohy/instinct-dashboard            # start it
//   npx --yes github:IMohy/instinct-dashboard connect    # print the push command
//
// Anything you set in the environment wins over the generated values.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const command = args.find((a) => !a.startsWith('-')) || 'start';

function flag(name, fallback) {
  const i = args.indexOf(`--${name}`);
  const next = i >= 0 ? args[i + 1] : undefined;
  return next && !next.startsWith('--') ? next : fallback;
}

const home = process.env.DASH_HOME || path.join(os.homedir(), '.instinct-dashboard');
const stateFile = path.join(home, 'state.json');
const port = String(flag('port', process.env.PORT || 3000));
const host = flag('host', '');
const baseUrl = `http://${host || 'localhost'}:${port}`;

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function humanPassword() {
  const group = () => Array.from(crypto.randomBytes(4))
    .map((b) => ALPHABET[b % ALPHABET.length]).join('');
  return `${group()}-${group()}-${group()}`;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return ['scrypt', 16384, 8, 1, salt.toString('base64'), hash.toString('base64')].join(':');
}

function token() {
  return crypto.randomBytes(24).toString('base64url');
}

function readState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch {
    return null;
  }
}

function writeState(state) {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), { mode: 0o600 });
}

function ensureState() {
  const existing = readState();
  if (existing) return { state: existing, fresh: false };
  const state = {
    created_at: new Date().toISOString(),
    password: humanPassword(),
    pass_hash: null,
    push_token: token(),
    runner_token: token(),
    session_secret: crypto.randomBytes(32).toString('hex'),
  };
  state.pass_hash = hashPassword(state.password);
  writeState(state);
  return { state, fresh: true };
}

function connectText(state, url) {
  const push = [
    `curl -sS -X POST ${url}/api/status \\`,
    `  -H "authorization: Bearer ${state.push_token}" \\`,
    '  -H "content-type: application/json" \\',
    '  --data @status.json',
  ].join('\n');
  return `
Connect an agent (one command):

${push}

The payload schema is in SETUP.md; only generated_at is required.
Run the command queue (optional):

  DASH_URL=${url} DASH_RUNNER_TOKEN=${state.runner_token} node agent/run_commands.mjs
`;
}

function banner(state, fresh, url) {
  const lines = [
    '',
    '  Work dashboard',
    '  ──────────────────────────────────────────────',
    `  open        ${url}`,
  ];
  if (fresh) lines.push(`  password    ${state.password}`);
  else lines.push('  password    (already generated; see state.json below)');
  lines.push(
    `  state       ${home}`,
    '',
    `  push token  ${state.push_token}`,
    '',
  );
  return lines.join('\n');
}

if (command === 'help' || command === '--help' || command === '-h') {
  console.log(`instinct-dashboard

  start            run the dashboard (default)
  connect          print the command that pushes status, with the stored token
  state            print where the state file lives

Options
  --port N         listen port (default 3000, or $PORT)
  --host NAME      host to print in the connect instructions

Environment overrides: DASH_PASS_HASH, DASH_PUSH_TOKEN, DASH_RUNNER_TOKEN,
DASH_SESSION_SECRET, DASH_REPOS, GITHUB_TOKEN, DATA_DIR, DASH_HOME.
`);
  process.exit(0);
}

const { state, fresh } = ensureState();

if (command === 'connect') {
  console.log(connectText(state, baseUrl));
  process.exit(0);
}

if (command === 'state') {
  console.log(stateFile);
  process.exit(0);
}

process.env.DASH_PASS_HASH ||= state.pass_hash;
process.env.DASH_SESSION_SECRET ||= state.session_secret;
process.env.DASH_PUSH_TOKEN ||= state.push_token;
process.env.DASH_RUNNER_TOKEN ||= state.runner_token;
process.env.DATA_DIR ||= home;
process.env.PORT = port;

console.log(banner(state, fresh, baseUrl));
if (fresh) {
  console.log(`  This is the only time the password is printed. It is stored in ${stateFile}`);
  console.log('  (mode 600). Delete that file to start over with a new password and tokens.\n');
}
console.log(connectText(state, baseUrl));

await import('../server.js');
