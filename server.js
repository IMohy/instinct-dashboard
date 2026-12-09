import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CSRF_COOKIE,
  SESSION_COOKIES,
  SESSION_TTL_SECONDS,
  csrfFor,
  csrfOk,
  newSessionId,
  sameOrigin,
  sessionCookieName,
  sessionLive,
  signSession,
} from './lib/sessions.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// The Vite build lands in dist/. A source checkout without a build still works
// from public/, which is what the dev server uses.
const PUBLIC = existsSync(path.join(__dirname, 'dist', 'index.html'))
  ? path.join(__dirname, 'dist')
  : path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'status.json');
const PORT = Number(process.env.PORT || 3000);

const PASS_HASH = String(process.env.DASH_PASS_HASH || '').trim();
const SESSION_SECRET = String(process.env.DASH_SESSION_SECRET || '').trim();
// One token for the agent: it pushes state in and takes commands out. The human
// login password is separate and never needs to reach the agent. The old
// DASH_PUSH_TOKEN / DASH_RUNNER_TOKEN names are still accepted so an existing
// deployment keeps working.
const AGENT_TOKEN = String(
  process.env.DASH_AGENT_TOKEN || process.env.DASH_PUSH_TOKEN || process.env.DASH_RUNNER_TOKEN || '',
).trim();
const REPOS = String(process.env.DASH_REPOS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const GH_TOKEN = String(process.env.GITHUB_TOKEN || '').trim();
// DEMO=1 serves the bundled example payload with no login, so anyone can see the
// interface before wiring a collector. Never leave it on for a real deployment.
const DEMO = /^(1|true|yes)$/i.test(String(process.env.DEMO || '').trim());
const DEMO_FILE = path.join(__dirname, 'demo', 'status.example.json');

const COMMANDS_FILE = path.join(DATA_DIR, 'commands.json');
const MAX_COMMANDS = 200;
const COMMAND_MAX_CHARS = 400;

// Anything that could destroy work, commit money or reach another person needs an
// explicit confirmation in the UI before it can be picked up. This is a guard, not
// an authority: it never decides what the command means, only that a human has to
// look at it twice.
const DESTRUCTIVE_RE = new RegExp(
  '\\b(' + [
    'delete', 'remove', 'drop', 'wipe', 'erase', 'reset', 'revert', 'rollback', 'revoke', 'rotate',
    'force', 'overwrite', 'cancel', 'stop', 'kill', 'terminate', 'destroy', 'unpublish', 'archive',
    'spend', 'pay', 'buy', 'order', 'refund', 'transfer', 'send', 'publish', 'deploy', 'merge',
    'close', 'share', 'invite', 'rename', 'move', 'disable',
  ].join('|') + ')\\b',
  'i',
);

const SESSION_TTL = SESSION_TTL_SECONDS; // seconds
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const MAX_BODY = 1024 * 1024;

let state = { payload: null, received_at: null, ingest: [] };
let sessions = {}; // id -> { created_at, last_seen }
let lastSessionSave = 0;
const MAX_INGEST = 200;
let store = { commands: [], paused: {} };
const loginFails = new Map(); // ip -> { count, until }
// Every address shares this one, so rotating the key you are counted under buys
// nothing: the lockout is about the password, not about the caller's identity.
let loginFailTotal = { count: 0, until: 0 };
const commandRate = new Map(); // ip -> [timestamps]

let demoDelta = 0;

function shiftIso(iso, deltaMs) {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t + deltaMs).toISOString() : iso;
}

// In demo mode the example payload is moved forward so the page looks live:
// every timestamp shifts by the same amount the payload's own age implies.
async function loadDemo() {
  const parsed = JSON.parse(await readFile(DEMO_FILE, 'utf8'));
  const now = Date.now();
  const delta = now - (Date.parse(parsed.generated_at) || now);
  demoDelta = delta;
  parsed.generated_at = new Date(now).toISOString();
  for (const stream of parsed.streams || []) stream.last_active = shiftIso(stream.last_active, delta);
  for (const item of parsed.activity || []) item.ts = shiftIso(item.ts, delta);
  if (parsed.morning) {
    parsed.morning.from = shiftIso(parsed.morning.from, delta);
    parsed.morning.to = shiftIso(parsed.morning.to, delta);
    for (const entry of parsed.morning.entries || []) entry.ts = shiftIso(entry.ts, delta);
  }
  for (const agent of (parsed.agents && parsed.agents.items) || []) {
    agent.last_active = shiftIso(agent.last_active, delta);
  }
  if (parsed.usage) {
    parsed.usage.updated_at = shiftIso(parsed.usage.updated_at, delta);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    parsed.usage.day_end = end.toISOString();
  }
  const demoIngest = [
    ['2026-01-01T08:52:00Z', 'Claude Code', 'Refactored the auth guard, tests green', 'working', 0.4],
    ['2026-01-01T08:31:00Z', 'Cursor', 'Split the billing module out of the API package', 'working', 0.2],
    ['2026-01-01T07:58:00Z', 'GitHub Action', 'Nightly build passed on main', 'quiet', null],
  ].map(([ts, agent, line, state, pct]) => {
    const item = { ts: shiftIso(ts, delta), agent, line, state };
    if (pct != null) item.cost_pct = pct;
    return item;
  });
  state = { payload: parsed, received_at: new Date(now).toISOString(), ingest: demoIngest };
  console.log('[dashboard] DEMO mode: serving demo/status.example.json (no login, no live push)');
}

async function demoGithub() {
  try {
    const data = JSON.parse(await readFile(path.join(__dirname, 'demo', 'github.example.json'), 'utf8'));
    data.fetched_at = new Date().toISOString();
    for (const repo of data.repos || []) {
      for (const commit of repo.commits || []) commit.date = shiftIso(commit.date, demoDelta);
      for (const pr of (repo.prs && repo.prs.items) || []) pr.updated_at = shiftIso(pr.updated_at, demoDelta);
    }
    return data;
  } catch {
    return { fetched_at: new Date().toISOString(), repos: [] };
  }
}

// One event from any tool. Only these five fields are read, everything is
// clipped, and nothing is fetched or followed, so a rogue caller can add a line
// to a feed but cannot reach the page's markup, its links or its state file.
function normalizeIngest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'body must be an object' };
  const agent = String(body.agent || body.who || '').trim().slice(0, 60);
  const line = String(body.line || body.text || '').trim().slice(0, 300);
  if (!agent) return { error: 'agent is required' };
  if (!line) return { error: 'line is required' };
  const when = Date.parse(body.ts);
  const ts = Number.isFinite(when) ? new Date(when).toISOString() : new Date().toISOString();
  const wanted = String(body.state || '').toLowerCase();
  const event = {
    ts,
    agent,
    line,
    state: ['working', 'waiting', 'quiet', 'stopped'].includes(wanted) ? wanted : 'working',
  };
  const pct = Number(body.cost_pct);
  if (Number.isFinite(pct) && pct >= 0) event.cost_pct = Math.round(pct * 100) / 100;
  return event;
}

async function loadState() {
  try {
    const raw = await readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    state = {
      payload: parsed.payload || null,
      received_at: parsed.received_at || null,
      ingest: Array.isArray(parsed.ingest) ? parsed.ingest : [],
    };
    console.log('[dashboard] loaded stored status');
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('[dashboard] could not read stored status:', err.message);
  }
}

async function loadSessions() {
  try {
    const raw = await readFile(SESSIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    sessions = {};
    for (const [id, session] of Object.entries(parsed && typeof parsed === 'object' ? parsed : {})) {
      if (sessionLive(session)) sessions[id] = session;
    }
    console.log('[dashboard] loaded %d live sessions', Object.keys(sessions).length);
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('[dashboard] could not read sessions:', err.message);
  }
}

async function saveSessions() {
  try {
    await mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
    await writeFile(SESSIONS_FILE, JSON.stringify(sessions), { encoding: 'utf8', mode: 0o600 });
    lastSessionSave = Date.now();
  } catch (err) {
    console.error('[dashboard] could not persist sessions:', err.message);
  }
}

async function loadStore() {
  try {
    const raw = await readFile(COMMANDS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    store = {
      commands: Array.isArray(parsed.commands) ? parsed.commands : [],
      paused: parsed.paused && typeof parsed.paused === 'object' ? parsed.paused : {},
    };
    const running = store.commands.filter((c) => c.state === 'running');
    for (const cmd of running) {
      // a restart loses whatever was mid-flight; say so instead of leaving it hanging
      cmd.state = 'failed';
      cmd.outcome = { message: 'interrupted by a restart', at: new Date().toISOString() };
      cmd.updated_at = new Date().toISOString();
    }
    console.log('[dashboard] loaded %d commands', store.commands.length);
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('[dashboard] could not read commands:', err.message);
  }
}

async function saveStore() {
  store.commands = store.commands.slice(0, MAX_COMMANDS);
  try {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(COMMANDS_FILE, JSON.stringify(store), 'utf8');
  } catch (err) {
    console.error('[dashboard] could not persist commands:', err.message);
  }
}

function newCommandId() {
  return 'cmd_' + crypto.randomBytes(6).toString('hex');
}

// Atomic claim: a command leaves 'received' exactly once, so nothing runs twice.
function claimNext() {
  const cmd = store.commands
    .filter((c) => c.state === 'received')
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))[0];
  if (!cmd) return null;
  const now = new Date().toISOString();
  cmd.state = 'running';
  cmd.claimed_at = now;
  cmd.updated_at = now;
  return cmd;
}

function commandRateOk(ip) {
  const now = Date.now();
  const hits = (commandRate.get(ip) || []).filter((t) => now - t < 60_000);
  if (hits.length >= 10) return false;
  hits.push(now);
  commandRate.set(ip, hits);
  return true;
}

async function saveState() {
  try {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(DATA_FILE, JSON.stringify(state), 'utf8');
  } catch (err) {
    console.error('[dashboard] could not persist status:', err.message);
  }
}

/* ---------- auth ---------- */

function verifyPassword(password) {
  const parts = PASS_HASH.split(':');
  if (parts.length !== 6) return false;
  const [, n, r, p, saltB64, hashB64] = parts;
  const salt = Buffer.from(saltB64, 'base64');
  const expected = Buffer.from(hashB64, 'base64');
  let got;
  try {
    got = crypto.scryptSync(password, salt, expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    });
  } catch {
    return false;
  }
  return got.length === expected.length && crypto.timingSafeEqual(got, expected);
}

function sign(value) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('base64url');
}

// A session is a random id the server keeps a record of, so it can be revoked and
// listed. The cookie carries the id and a MAC over it, so nothing about the
// session is readable from the cookie and nothing can be forged into it.
async function issueSession() {
  const id = newSessionId();
  const now = Date.now();
  sessions[id] = { created_at: now, last_seen: now };
  await saveSessions();
  return id;
}

function sessionFrom(token) {
  if (!token || !SESSION_SECRET) return null;
  const idx = token.lastIndexOf('.');
  if (idx < 1) return null;
  const id = token.slice(0, idx);
  const mac = token.slice(idx + 1);
  const expected = signSession(SESSION_SECRET, id);
  if (mac.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  const session = sessions[id];
  if (!sessionLive(session)) {
    if (session) delete sessions[id];
    return null;
  }
  return { id, session };
}

function sessionToken(req) {
  const jar = cookies(req);
  for (const name of SESSION_COOKIES) if (jar[name]) return jar[name];
  return '';
}

function sessionCookie(secure, value, maxAge) {
  const bits = [`${sessionCookieName(secure)}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (secure) bits.push('Secure');
  return bits.join('; ');
}

function csrfCookie(secure, value, maxAge) {
  const bits = [`${CSRF_COOKIE}=${value}`, 'Path=/', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (secure) bits.push('Secure');
  return bits.join('; ');
}

function cookies(req) {
  const raw = String(req.headers.cookie || '');
  const out = {};
  for (const part of raw.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k) out[k] = rest.join('=');
  }
  return out;
}

function isSecure(req) {
  return (
    req.socket.encrypted ||
    String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https'
  );
}

// The proxy in front of this app appends the peer it actually saw, so the entry
// worth trusting is counted from the end of X-Forwarded-For. The first entry is
// whatever the caller decided to send, and using it handed every attempt its own
// counter: a fresh X-Forwarded-For per request and the lockout never fired.
const TRUSTED_PROXY_HOPS = Math.max(1, Number(process.env.TRUSTED_PROXY_HOPS || 1) || 1);

function clientIp(req) {
  const chain = String(req.headers['x-forwarded-for'] || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (chain.length) {
    return chain[Math.max(0, chain.length - TRUSTED_PROXY_HOPS)] || req.socket.remoteAddress || 'unknown';
  }
  return req.socket.remoteAddress || 'unknown';
}

const LOGIN_MAX_FAILS = 6;
const LOGIN_LOCK_MS = 15 * 60 * 1000;
const LOGIN_GLOBAL_MAX = 30;
const LOGIN_FAIL_DELAY_MS = 250;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function throttled(ip) {
  const entry = loginFails.get(ip);
  if (entry && entry.until > Date.now()) return true;
  return loginFailTotal.until > Date.now();
}

function noteFailure(ip) {
  const entry = loginFails.get(ip) || { count: 0, until: 0 };
  entry.count += 1;
  if (entry.count >= LOGIN_MAX_FAILS) {
    entry.until = Date.now() + LOGIN_LOCK_MS;
    entry.count = 0;
  }
  loginFails.set(ip, entry);
  loginFailTotal.count += 1;
  if (loginFailTotal.count >= LOGIN_GLOBAL_MAX) {
    loginFailTotal = { count: 0, until: Date.now() + LOGIN_LOCK_MS };
  }
}

/* ---------- helpers ---------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function bearer(req) {
  const m = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}

const ghCache = { at: 0, data: null };

async function fetchJson(url) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'instinct-dashboard' };
  if (GH_TOKEN) headers.authorization = `Bearer ${GH_TOKEN}`;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function githubData() {
  if (ghCache.data && Date.now() - ghCache.at < 60_000) return ghCache.data;
  const out = { fetched_at: new Date().toISOString(), repos: [] };
  for (const repo of REPOS) {
    const item = { repo, commits: [], open_prs: null, prs: null, error: null };
    try {
      const commits = await fetchJson(`https://api.github.com/repos/${repo}/commits?per_page=5`);
      item.commits = (Array.isArray(commits) ? commits : []).map((c) => ({
        sha: String(c.sha || '').slice(0, 7),
        message: String(c.commit?.message || '').split('\n')[0].slice(0, 120),
        date: c.commit?.author?.date || null,
      }));
      // Pull requests are read live, never carried in the pushed payload, so the
      // counts are current even when the producer has gone quiet.
      const prs = { open: null, merged: null, items: [] };
      try {
        const open = await fetchJson(`https://api.github.com/repos/${repo}/pulls?state=open&per_page=50`);
        if (Array.isArray(open)) {
          prs.open = open.length;
          prs.items = open.slice(0, 6).map((pr) => ({
            number: pr.number,
            title: String(pr.title || '').slice(0, 120),
            draft: Boolean(pr.draft),
            author: pr.user?.login || '',
            updated_at: pr.updated_at || null,
            state: 'open',
          }));
        }
      } catch { prs.open = null; }
      try {
        const search = await fetchJson(
          `https://api.github.com/search/issues?q=repo:${repo}+is:pr+is:merged&per_page=1`,
        );
        prs.merged = typeof search.total_count === 'number' ? search.total_count : null;
      } catch { prs.merged = null; }
      item.prs = prs;
      item.open_prs = prs.open;
    } catch (err) {
      item.error = err.message || 'unavailable';
    }
    out.repos.push(item);
  }
  ghCache.at = Date.now();
  ghCache.data = out;
  return out;
}

async function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.join(PUBLIC, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(PUBLIC)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  try {
    const body = await readFile(filePath);
    res.writeHead(200, {
      'content-type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'cache-control': pathname === '/' ? 'no-store' : 'private, max-age=60',
      'content-length': body.length,
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found');
  }
}

function redirect(res, location, headers = {}) {
  res.writeHead(302, { location, 'cache-control': 'no-store', ...headers });
  res.end();
}

// The page puts a stream's links straight into an href, so a payload must not be
// able to decide what scheme that is. esc() escapes entities, not protocols, so
// a javascript: or data: URL survived to the click. Only http(s) gets through
// here, and an optional host allow-list narrows it further.
const LINK_HOSTS = String(process.env.DASH_LINK_HOSTS || '')
  .split(',')
  .map((host) => host.trim().toLowerCase())
  .filter(Boolean);

function safeLink(link) {
  if (!link || typeof link !== 'object') return null;
  let url;
  try {
    url = new URL(String(link.url || ''));
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (LINK_HOSTS.length && !LINK_HOSTS.includes(url.hostname.toLowerCase())) return null;
  return { label: String(link.label || url.hostname).slice(0, 60), url: url.toString() };
}

function sanitizePayload(payload) {
  if (!payload || !Array.isArray(payload.streams)) return payload;
  payload.streams = payload.streams.map((stream) => {
    if (!stream || typeof stream !== 'object' || !Array.isArray(stream.links)) return stream;
    return { ...stream, links: stream.links.map(safeLink).filter(Boolean).slice(0, 2) };
  });
  return payload;
}

/* ---------- server ---------- */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const session = sessionFrom(sessionToken(req));
  const authed = Boolean(session);
  if (session) {
    // sliding renewal: a session that keeps being used does not expire mid-task
    session.session.last_seen = Date.now();
    if (Date.now() - lastSessionSave > 60_000) saveSessions();
  }

  if (pathname === '/healthz') return sendJson(res, 200, { ok: true });

  // assets the login page needs, and nothing that carries work data
  if (pathname === '/i18n.js' || pathname === '/styles.css' || pathname === '/themes.css') {
    return serveStatic(req, res, pathname);
  }

  if (pathname === '/api/login') {
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return;
    }
    const ip = clientIp(req);
    if (throttled(ip)) return sendJson(res, 429, { error: 'too many attempts, wait a few minutes' });
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      return sendJson(res, 400, { error: 'invalid json' });
    }
    if (!PASS_HASH || !SESSION_SECRET) {
      return sendJson(res, 503, { error: 'login is not configured' });
    }
    if (!body || typeof body.password !== 'string' || !verifyPassword(body.password)) {
      noteFailure(ip);
      await sleep(LOGIN_FAIL_DELAY_MS);
      return sendJson(res, 401, { error: 'wrong password' });
    }
    loginFails.delete(ip);
    const id = await issueSession();
    const secure = isSecure(req);
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'set-cookie': [
        sessionCookie(secure, `${id}.${signSession(SESSION_SECRET, id)}`, SESSION_TTL),
        csrfCookie(secure, csrfFor(SESSION_SECRET, id), SESSION_TTL),
      ],
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // the agent's push channel authenticates with the agent token
  if (pathname === '/api/status' && req.method === 'POST') {
    if (!AGENT_TOKEN) return sendJson(res, 503, { error: 'agent token not set' });
    if (bearer(req) !== AGENT_TOKEN) return sendJson(res, 401, { error: 'unauthorized' });
    let payload;
    try {
      payload = JSON.parse(await readBody(req));
    } catch (err) {
      return sendJson(res, err.message === 'body too large' ? 413 : 400, { error: err.message });
    }
    if (!payload || typeof payload !== 'object' || !payload.generated_at) {
      return sendJson(res, 422, { error: 'payload needs generated_at' });
    }
    state = { payload: sanitizePayload(payload), received_at: new Date().toISOString() };
    await saveState();
    console.log('[dashboard] status pushed, generated_at =', payload.generated_at);
    return sendJson(res, 200, { ok: true, received_at: state.received_at });
  }

  // ---- open collector: any tool can post one event with a single curl
  // POST /api/ingest  { "agent": "Claude Code", "line": "Refactored the auth guard" }
  if (pathname === '/api/ingest' && req.method === 'POST') {
    if (!AGENT_TOKEN) return sendJson(res, 503, { error: 'agent token not set' });
    if (bearer(req) !== AGENT_TOKEN) return sendJson(res, 401, { error: 'unauthorized' });
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch (err) {
      return sendJson(res, err.message === 'body too large' ? 413 : 400, { error: err.message });
    }
    const event = normalizeIngest(body);
    if (event.error) return sendJson(res, 422, { error: event.error });
    state.ingest = [event, ...(state.ingest || [])].slice(0, MAX_INGEST);
    await saveState();
    return sendJson(res, 200, { ok: true, event });
  }

  // the agent can ask whether its last push landed, without reading the board
  if (pathname === '/api/state' && req.method === 'GET') {
    if (!AGENT_TOKEN || bearer(req) !== AGENT_TOKEN) {
      return sendJson(res, 401, { error: 'agent token required' });
    }
    return sendJson(res, 200, {
      generated_at: state.payload ? state.payload.generated_at || null : null,
      received_at: state.received_at || null,
    });
  }

  // ---- agent channel: draining the queue uses the same agent token
  const runnerMatch = pathname.match(
    /^\/api\/(?:commands\/next|refresh|commands\/([A-Za-z0-9_-]+)\/result|streams\/([a-z0-9-]+)\/(pause|resume))$/,
  );
  if (runnerMatch) {
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return;
    }
    if (!AGENT_TOKEN || bearer(req) !== AGENT_TOKEN) {
      return sendJson(res, 401, { error: 'agent token required' });
    }
    if (pathname === '/api/refresh') {
      ghCache.at = 0;
      ghCache.data = null;
      return sendJson(res, 200, { ok: true, refreshed_at: new Date().toISOString() });
    }
    if (pathname === '/api/commands/next') {
      const cmd = claimNext();
      if (!cmd) return sendJson(res, 200, { command: null });
      await saveStore();
      console.log('[dashboard] command claimed:', cmd.id, JSON.stringify(cmd.text).slice(0, 80));
      return sendJson(res, 200, { command: cmd });
    }
    if (runnerMatch[1]) {
      const cmd = store.commands.find((c) => c.id === runnerMatch[1]);
      if (!cmd) return sendJson(res, 404, { error: 'no such command' });
      if (['done', 'failed', 'routed', 'refused', 'canceled'].includes(cmd.state)) {
        return sendJson(res, 409, { error: 'command already finished', state: cmd.state });
      }
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        return sendJson(res, 400, { error: 'invalid json' });
      }
      const next = String(body.state || '');
      if (!['done', 'failed', 'routed', 'refused'].includes(next)) {
        return sendJson(res, 422, { error: 'state must be done, failed, routed or refused' });
      }
      const now = new Date().toISOString();
      cmd.state = next;
      cmd.outcome = { message: String(body.message || '').slice(0, 400), at: now };
      cmd.updated_at = now;
      await saveStore();
      console.log('[dashboard] command', cmd.id, '->', next);
      return sendJson(res, 200, { ok: true, command: cmd });
    }
    const slug = runnerMatch[2];
    const known = (state.payload?.streams || []).map((st) => st.slug);
    if (!known.includes(slug)) {
      return sendJson(res, 404, { error: 'no such stream', streams: known });
    }
    const now = new Date().toISOString();
    if (runnerMatch[3] === 'pause') store.paused[slug] = now;
    else delete store.paused[slug];
    await saveStore();
    return sendJson(res, 200, { ok: true, paused: store.paused });
  }

  // everything below needs a session (unless DEMO mode is on)
  if (!authed && !DEMO) {
    if (pathname.startsWith('/api/')) return sendJson(res, 401, { error: 'sign in first' });
    if (pathname === '/login') return serveStatic(req, res, '/login.html');
    return redirect(res, '/login');
  }

  // signed in already, or DEMO where there is no login: never leave /login as a 404
  if (pathname === '/login') return redirect(res, '/');

  // A state change has to come from this page, on this origin, carrying the token
  // the page was given when it signed in. SameSite alone does not cover a sibling
  // host on the same registrable domain, and sign-out used to be a GET an <img>
  // could fire.
  if (!DEMO && req.method !== 'GET' && req.method !== 'HEAD') {
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'cross-origin request refused' });
    if (!csrfOk(SESSION_SECRET, session ? session.id : '', req.headers)) {
      return sendJson(res, 403, { error: 'csrf token missing or wrong' });
    }
  }

  if (pathname === '/api/logout') {
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return;
    }
    if (session) {
      delete sessions[session.id];
      await saveSessions();
    }
    const secure = isSecure(req);
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'set-cookie': [
        ...SESSION_COOKIES.map((name) => `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`),
        csrfCookie(secure, '', 0),
      ],
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (pathname === '/api/ingest' && req.method === 'GET') {
    return sendJson(res, 200, { events: state.ingest || [] });
  }

  if (pathname === '/api/status' && req.method === 'GET') {
    const now = Date.now();
    const generated = state.payload?.generated_at ? Date.parse(state.payload.generated_at) : null;
    const age = generated ? Math.max(0, Math.round((now - generated) / 1000)) : null;
    return sendJson(res, 200, {
      payload: state.payload,
      received_at: state.received_at,
      server_time: new Date(now).toISOString(),
      age_seconds: age,
      paused: store.paused,
    });
  }

  if (pathname === '/api/commands' && req.method === 'POST') {
    if (!commandRateOk(clientIp(req))) {
      return sendJson(res, 429, { error: 'too many commands, wait a minute' });
    }
    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      return sendJson(res, 400, { error: 'invalid json' });
    }
    const text = String(body?.text || '').replace(/\s+/g, ' ').trim();
    if (!text) return sendJson(res, 422, { error: 'command text is empty' });
    if (text.length > COMMAND_MAX_CHARS) {
      return sendJson(res, 422, { error: `command is longer than ${COMMAND_MAX_CHARS} characters` });
    }
    const now = new Date().toISOString();
    // one refresh in flight at a time: pressing the button twice should not ask
    // the producer twice
    if (/^refresh$/i.test(text)) {
      const pending = store.commands.find((c) => /^refresh$/i.test(c.text) && ['received', 'running'].includes(c.state));
      if (pending) return sendJson(res, 200, { command: pending, deduped: true, paused: store.paused });
    }
    const needs = DESTRUCTIVE_RE.test(text);
    const cmd = {
      id: newCommandId(),
      text,
      who: 'owner',
      state: needs ? 'needs_confirmation' : 'received',
      needs_confirmation: needs,
      created_at: now,
      updated_at: now,
      claimed_at: null,
      outcome: null,
    };
    store.commands.unshift(cmd);
    await saveStore();
    console.log('[dashboard] command queued:', cmd.id, cmd.state);
    return sendJson(res, 201, { command: cmd, paused: store.paused });
  }

  if (pathname === '/api/commands' && req.method === 'GET') {
    return sendJson(res, 200, {
      commands: store.commands.slice(0, 60),
      paused: store.paused,
      server_time: new Date().toISOString(),
    });
  }

  const cmdAction = pathname.match(/^\/api\/commands\/([A-Za-z0-9_-]+)\/(confirm|cancel)$/);
  if (cmdAction && req.method === 'POST') {
    const cmd = store.commands.find((c) => c.id === cmdAction[1]);
    if (!cmd) return sendJson(res, 404, { error: 'no such command' });
    if (['done', 'failed', 'routed', 'refused', 'canceled'].includes(cmd.state)) {
      return sendJson(res, 409, { error: 'command already finished', state: cmd.state });
    }
    const now = new Date().toISOString();
    if (cmdAction[2] === 'confirm') {
      if (cmd.state !== 'needs_confirmation') return sendJson(res, 409, { error: 'nothing to confirm' });
      cmd.state = 'received';
    } else {
      cmd.state = 'canceled';
    }
    cmd.updated_at = now;
    await saveStore();
    return sendJson(res, 200, { command: cmd });
  }

  if (pathname === '/api/github') {
    if (DEMO) return sendJson(res, 200, await demoGithub());
    try {
      return sendJson(res, 200, await githubData());
    } catch (err) {
      return sendJson(res, 502, { error: err.message || 'github unavailable' });
    }
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end();
    return;
  }
  return serveStatic(req, res, pathname);
});

await loadSessions();
await loadStore();
if (DEMO) await loadDemo();
else await loadState();
server.listen(PORT, '0.0.0.0', () => {
  const bits = [
    `listening on :${PORT}`,
    `agent ${AGENT_TOKEN ? 'enabled' : 'disabled'}`,
    `login ${DEMO ? 'bypassed (DEMO)' : PASS_HASH && SESSION_SECRET ? 'enabled' : 'MISSING'}`,
    `repos: ${REPOS.join(', ') || 'none'}`,
  ];
  console.log(`[dashboard] ${bits.join(' · ')}`);
});
