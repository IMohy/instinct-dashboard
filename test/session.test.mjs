// The session used to be a 30 day bearer with nothing to revoke, and every state
// change was accepted from anywhere with the cookie attached: SameSite does not
// cover a sibling host on the same registrable domain, and sign-out was a GET an
// <img> could fire.
//
// Run with: npm test

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SESSION_TTL_SECONDS, csrfFor, sameOrigin, sessionLive } from '../lib/sessions.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 3221;
const BASE = `http://127.0.0.1:${PORT}`;
const PASSWORD = 'test-password';
const SECRET = 'test-session-secret';
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'instinct-dashboard-session-'));

function passHash(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return ['scrypt', 16384, 8, 1, salt.toString('base64'), hash.toString('base64')].join(':');
}

const child = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  env: {
    ...process.env,
    PORT: String(PORT),
    DASH_AGENT_TOKEN: 'test-agent-token',
    DASH_PASS_HASH: passHash(PASSWORD),
    DASH_SESSION_SECRET: SECRET,
    DATA_DIR,
    DEMO: '',
    DEMO_PUBLIC: '',
  },
  stdio: ['ignore', 'ignore', 'pipe'],
});
child.stderr.on('data', (chunk) => process.stderr.write(chunk));

before(async () => {
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch(`${BASE}/healthz`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('the server did not start');
});

after(() => child.kill('SIGTERM'));

async function signIn() {
  const res = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  });
  assert.equal(res.status, 200, 'could not sign in');
  const cookies = res.headers.getSetCookie();
  const session = cookies.find((c) => c.startsWith('dash_session=') || c.startsWith('__Host-dash_session='));
  const csrf = cookies.find((c) => c.startsWith('dash_csrf='));
  assert.ok(session, 'no session cookie');
  assert.ok(csrf, 'no csrf cookie');
  return {
    cookie: session.split(';')[0],
    csrf: csrf.split(';')[0].split('=')[1],
    raw: cookies,
  };
}

const get = (url, cookie) => fetch(`${BASE}${url}`, { headers: cookie ? { cookie } : {} });
const post = (url, { cookie, csrf, origin, body } = {}) =>
  fetch(`${BASE}${url}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
      ...(csrf ? { 'x-csrf-token': csrf } : {}),
      ...(origin ? { origin } : {}),
    },
    body: JSON.stringify(body ?? { text: 'refresh' }),
  });

test('two sign-ins in the same second are different sessions', async () => {
  const a = await signIn();
  const b = await signIn();
  assert.notEqual(a.cookie, b.cookie, 'two sign-ins produced the same cookie value');
});

test('the session cookie is not the 30 day one, and it is HttpOnly', async () => {
  const { raw } = await signIn();
  const session = raw.find((c) => c.includes('dash_session='));
  assert.match(session, /HttpOnly/);
  assert.match(session, /SameSite=Lax/);
  assert.match(session, new RegExp(`Max-Age=${SESSION_TTL_SECONDS}`), 'the session still lasts longer than 12 hours');
  // plain http here, so the __Host- prefix is not available
  assert.ok(session.startsWith('dash_session='), 'the cookie name does not follow the scheme');
});

test('signing out ends the session for the cookie that was used', async () => {
  const { cookie, csrf } = await signIn();
  assert.equal((await get('/api/status', cookie)).status, 200);

  const out = await post('/api/logout', { cookie, csrf, body: {} });
  assert.equal(out.status, 200);
  assert.equal((await get('/api/status', cookie)).status, 401, 'the old cookie still works after signing out');
});

test('sign-out is no longer a GET', async () => {
  const { cookie } = await signIn();
  const res = await get('/api/logout', cookie);
  assert.equal(res.status, 405, 'a GET still signs the operator out');
  assert.equal((await get('/api/status', cookie)).status, 200, 'the GET sign-out ended the session anyway');
});

test('a state change without the csrf token is refused', async () => {
  const { cookie } = await signIn();
  const bare = await post('/api/commands', { cookie });
  assert.equal(bare.status, 403);
  assert.match((await bare.json()).error, /csrf/);

  const ok = await post('/api/commands', { cookie, csrf: csrfFor(SECRET, cookie.split('=')[1].split('.')[0]) });
  assert.equal(ok.status, 201, 'the right token was still refused');
});

test('a state change from another origin is refused even with the token', async () => {
  const { cookie, csrf } = await signIn();
  const res = await post('/api/commands', { cookie, csrf, origin: 'https://sibling.mo-baz.com' });
  assert.equal(res.status, 403);
  assert.match((await res.json()).error, /cross-origin/);
});

test('a tampered session id is refused', async () => {
  const { cookie } = await signIn();
  const [name, value] = cookie.split('=');
  const [id, mac] = value.split('.');
  const forged = `${name}=${id.slice(0, -1)}x.${mac}`;
  assert.equal((await get('/api/status', forged)).status, 401);
});

test('the helpers agree with the server', () => {
  assert.equal(sameOrigin({ headers: { origin: 'https://instinct.mo-baz.com', host: 'instinct.mo-baz.com' } }), true);
  assert.equal(sameOrigin({ headers: { origin: 'https://sibling.mo-baz.com', host: 'instinct.mo-baz.com' } }), false);
  assert.equal(sameOrigin({ headers: { 'sec-fetch-site': 'cross-site', host: 'x' } }), false);
  assert.equal(sameOrigin({ headers: {} }), true);
  const now = Date.now();
  assert.equal(sessionLive({ last_seen: now }), true);
  assert.equal(sessionLive({ last_seen: now - (SESSION_TTL_SECONDS + 1) * 1000 }), false);
  assert.equal(sessionLive(null), false);
});
