#!/usr/bin/env node
// Entry point. Zero configuration: on first boot this generates the login
// password, one agent token and the session secret, writes them to a state file
// only you can read, and prints what to tell an agent.
//
//   npx --yes github:IMohy/instinct-dashboard            # start it
//   npx --yes github:IMohy/instinct-dashboard connect    # what to paste to an agent
//   npx --yes github:IMohy/instinct-dashboard connect --json   # url + token, for an agent
//
// The password is for the person. The agent token is for the agent: it pushes
// state in and takes commands out. Anything you set in the environment wins over
// the generated values.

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
    agent_token: token(),
    session_secret: crypto.randomBytes(32).toString('hex'),
  };
  state.pass_hash = hashPassword(state.password);
  writeState(state);
  return { state, fresh: true };
}

function connectText(state, url) {
  return `
Tell your agent (paste this):

  The Instinct Dashboard is running at ${url}. Connect to it: read SETUP.md in
  https://github.com/IMohy/instinct-dashboard, then push a status payload to
  ${url}/api/status every ten minutes and drain ${url}/api/commands/next on the
  same tick. Get the agent token with:
    npx --yes github:IMohy/instinct-dashboard connect --json

  One token covers pushing state in and taking commands out. Do not ask me for
  a token.

The token itself, if you would rather hand it over directly:

  ${state.agent_token}

The login password is separate and belongs to you, not the agent.
`;
}

function banner(state, fresh, url) {
  const lines = [
    '',
    '  Instinct Dashboard',
    '  ──────────────────────────────────────────────',
    `  open        ${url}`,
  ];
  if (fresh) lines.push(`  password    ${state.password}`);
  else lines.push('  password    (already generated; see state.json below)');
  lines.push(
    `  state       ${home}`,
    '',
    `  agent token ${state.agent_token}`,
    '              one token: pushes status in, takes commands out',
    '',
  );
  return lines.join('\n');
}

if (command === 'help' || command === '--help' || command === '-h') {
  console.log(`instinct-dashboard

  start            run the dashboard (default)
  connect          print what to paste to an agent, with the stored token
  connect --json   print { url, agent_token, state_file } for an agent to read
  state            print where the state file lives

Options
  --port N         listen port (default 3000, or $PORT)
  --host NAME      host to print in the connect instructions

Environment overrides: DASH_PASS_HASH, DASH_AGENT_TOKEN, DASH_SESSION_SECRET,
DASH_REPOS, GITHUB_TOKEN, DATA_DIR, DASH_HOME.
`);
  process.exit(0);
}

const { state, fresh } = ensureState();

if (command === 'connect') {
  if (args.includes('--json')) {
    console.log(JSON.stringify({
      url: baseUrl,
      agent_token: state.agent_token,
      state_file: stateFile,
      repo: 'https://github.com/IMohy/instinct-dashboard',
    }));
  } else {
    console.log(connectText(state, baseUrl));
  }
  process.exit(0);
}

if (command === 'state') {
  console.log(stateFile);
  process.exit(0);
}

process.env.DASH_PASS_HASH ||= state.pass_hash;
process.env.DASH_SESSION_SECRET ||= state.session_secret;
process.env.DASH_AGENT_TOKEN ||= state.agent_token;
process.env.DATA_DIR ||= home;
process.env.PORT = port;

console.log(banner(state, fresh, baseUrl));
if (fresh) {
  console.log(`  This is the only time the password is printed. It is stored in ${stateFile}`);
  console.log('  (mode 600). Delete that file to start over with a new password and token.\n');
}
console.log(connectText(state, baseUrl));

await import('../server.js');
