import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'status.json');
const PORT = Number(process.env.PORT || 3000);

const PUSH_TOKEN = String(process.env.DASH_PUSH_TOKEN || '').trim();
const PASS_HASH = String(process.env.DASH_PASS_HASH || '').trim();
const SESSION_SECRET = String(process.env.DASH_SESSION_SECRET || '').trim();
const REPOS = String(process.env.DASH_REPOS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const GH_TOKEN = String(process.env.GITHUB_TOKEN || '').trim();
// DEMO=1 serves the bundled example payload with no login, so anyone can see the
// interface before wiring a collector. Never leave it on for a real deployment.
const DEMO = /^(1|true|yes)$/i.test(String(process.env.DEMO || '').trim());
const DEMO_FILE = path.join(__dirname, 'demo', 'status.example.json');

const COOKIE = 'dash_session';
const SESSION_TTL = 30 * 24 * 3600; // seconds
const MAX_BODY = 1024 * 1024;

let state = { payload: null, received_at: null };
const loginFails = new Map(); // ip -> { count, until }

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
  state = { payload: parsed, received_at: new Date(now).toISOString() };
  console.log('[dashboard] DEMO mode: serving demo/status.example.json (no login, no live push)');
}

async function demoGithub() {
  try {
    const data = JSON.parse(await readFile(path.join(__dirname, 'demo', 'github.example.json'), 'utf8'));
    data.fetched_at = new Date().toISOString();
    for (const repo of data.repos || []) {
      for (const commit of repo.commits || []) commit.date = shiftIso(commit.date, demoDelta);
    }
    return data;
  } catch {
    return { fetched_at: new Date().toISOString(), repos: [] };
  }
}

async function loadState() {
  try {
    const raw = await readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    state = { payload: parsed.payload || null, received_at: parsed.received_at || null };
    console.log('[dashboard] loaded stored status');
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('[dashboard] could not read stored status:', err.message);
  }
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

function issueSession() {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL;
  const payload = String(exp);
  return `${payload}.${sign(payload)}`;
}

function sessionValid(token) {
  if (!token || !SESSION_SECRET) return false;
  const idx = token.lastIndexOf('.');
  if (idx < 1) return false;
  const payload = token.slice(0, idx);
  const mac = token.slice(idx + 1);
  const expected = sign(payload);
  if (mac.length !== expected.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return false;
  const exp = Number(payload);
  return Number.isFinite(exp) && exp > Math.floor(Date.now() / 1000);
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

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || 'unknown';
}

function throttled(ip) {
  const entry = loginFails.get(ip);
  return Boolean(entry && entry.until > Date.now());
}

function noteFailure(ip) {
  const entry = loginFails.get(ip) || { count: 0, until: 0 };
  entry.count += 1;
  if (entry.count >= 6) {
    entry.until = Date.now() + 15 * 60 * 1000;
    entry.count = 0;
  }
  loginFails.set(ip, entry);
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
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'work-dashboard' };
  if (GH_TOKEN) headers.authorization = `Bearer ${GH_TOKEN}`;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function githubData() {
  if (ghCache.data && Date.now() - ghCache.at < 60_000) return ghCache.data;
  const out = { fetched_at: new Date().toISOString(), repos: [] };
  for (const repo of REPOS) {
    const item = { repo, commits: [], open_prs: null, error: null };
    try {
      const commits = await fetchJson(`https://api.github.com/repos/${repo}/commits?per_page=5`);
      item.commits = (Array.isArray(commits) ? commits : []).map((c) => ({
        sha: String(c.sha || '').slice(0, 7),
        message: String(c.commit?.message || '').split('\n')[0].slice(0, 120),
        date: c.commit?.author?.date || null,
      }));
      try {
        const prs = await fetchJson(`https://api.github.com/repos/${repo}/pulls?state=open&per_page=50`);
        item.open_prs = Array.isArray(prs) ? prs.length : null;
      } catch {
        item.open_prs = null;
      }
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

/* ---------- server ---------- */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const authed = sessionValid(cookies(req)[COOKIE]);

  if (pathname === '/healthz') return sendJson(res, 200, { ok: true });

  // assets the login page needs, and nothing that carries work data
  if (pathname === '/i18n.js' || pathname === '/styles.css') return serveStatic(req, res, pathname);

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
      return sendJson(res, 401, { error: 'wrong password' });
    }
    loginFails.delete(ip);
    const cookie = [
      `${COOKIE}=${issueSession()}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${SESSION_TTL}`,
    ];
    if (isSecure(req)) cookie.push('Secure');
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'set-cookie': cookie.join('; '),
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (pathname === '/api/logout') {
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'set-cookie': `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // the agent's push channel authenticates with its own bearer token
  if (pathname === '/api/status' && req.method === 'POST') {
    if (!PUSH_TOKEN) return sendJson(res, 503, { error: 'push disabled' });
    if (bearer(req) !== PUSH_TOKEN) return sendJson(res, 401, { error: 'unauthorized' });
    let payload;
    try {
      payload = JSON.parse(await readBody(req));
    } catch (err) {
      return sendJson(res, err.message === 'body too large' ? 413 : 400, { error: err.message });
    }
    if (!payload || typeof payload !== 'object' || !payload.generated_at) {
      return sendJson(res, 422, { error: 'payload needs generated_at' });
    }
    state = { payload, received_at: new Date().toISOString() };
    await saveState();
    console.log('[dashboard] status pushed, generated_at =', payload.generated_at);
    return sendJson(res, 200, { ok: true, received_at: state.received_at });
  }

  // everything below needs a session (unless DEMO mode is on)
  if (!authed && !DEMO) {
    if (pathname.startsWith('/api/')) return sendJson(res, 401, { error: 'sign in first' });
    if (pathname === '/login') return serveStatic(req, res, '/login.html');
    return redirect(res, '/login');
  }

  if (pathname === '/login' && !DEMO) return redirect(res, '/');

  if (pathname === '/api/status' && req.method === 'GET') {
    const now = Date.now();
    const generated = state.payload?.generated_at ? Date.parse(state.payload.generated_at) : null;
    const age = generated ? Math.max(0, Math.round((now - generated) / 1000)) : null;
    return sendJson(res, 200, {
      payload: state.payload,
      received_at: state.received_at,
      server_time: new Date(now).toISOString(),
      age_seconds: age,
    });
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

if (DEMO) await loadDemo();
else await loadState();
server.listen(PORT, '0.0.0.0', () => {
  const bits = [
    `listening on :${PORT}`,
    `push ${PUSH_TOKEN ? 'enabled' : 'disabled'}`,
    `login ${DEMO ? 'bypassed (DEMO)' : PASS_HASH && SESSION_SECRET ? 'enabled' : 'MISSING'}`,
    `repos: ${REPOS.join(', ') || 'none'}`,
  ];
  console.log(`[dashboard] ${bits.join(' · ')}`);
});
