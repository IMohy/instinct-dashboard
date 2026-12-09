// One push token could hand the board seven thousand streams and make the page
// crawl for its owner, and a body over the limit answered with a reset instead
// of the 413 the routes already had. Both are refused before anything is stored.
//
// Run with: npm test

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 3217;
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = 'test-agent-token';
const PASSWORD = 'test-password';
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'instinct-dashboard-caps-'));

function passHash(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return ['scrypt', 16384, 8, 1, salt.toString('base64'), hash.toString('base64')].join(':');
}

let child;

before(async () => {
  child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(PORT),
      DASH_AGENT_TOKEN: TOKEN,
      DASH_PASS_HASH: passHash(PASSWORD),
      DASH_SESSION_SECRET: 'test-session-secret',
      DATA_DIR,
      DEMO: '',
      TRUSTED_PROXY_HOPS: '1',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  child.stderr.on('data', (chunk) => process.stderr.write(chunk));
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

after(() => {
  if (child) child.kill('SIGTERM');
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
});

const push = (payload) =>
  fetch(`${BASE}/api/status`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(payload),
  });

const login = (password, ip) =>
  fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ password }),
  });

test('a push carrying thousands of streams is refused and the board keeps the last good payload', async () => {
  const good = {
    generated_at: new Date().toISOString(),
    streams: [{ slug: 'real', name: 'Real', state: 'working' }],
    todos: [{ title: 'one' }],
    activity: [{ at: new Date().toISOString(), text: 'one' }],
  };
  assert.equal((await push(good)).status, 200);

  const flood = {
    generated_at: new Date().toISOString(),
    streams: Array.from({ length: 7000 }, (_, i) => ({ slug: `s${i}`, name: `S${i}`, state: 'working' })),
  };
  const refused = await push(flood);
  assert.equal(refused.status, 413, `expected 413, got ${refused.status}`);
  const detail = JSON.stringify((await refused.json()).detail || '');
  assert.match(detail, /streams carries 7000/, `expected the refusal to name streams, got ${detail}`);

  const signedIn = await login(PASSWORD, '10.1.0.1');
  assert.equal(signedIn.status, 200);
  const cookie = signedIn.headers.get('set-cookie').split(';')[0];
  const served = await (await fetch(`${BASE}/api/status`, { headers: { cookie } })).json();
  assert.equal(served.payload.streams.length, 1, 'the refused push must not have replaced the board');
  assert.equal(served.payload.streams[0].slug, 'real');
});

test('a push carrying too many todos or activity items is refused by name', async () => {
  const todos = await push({
    generated_at: new Date().toISOString(),
    streams: [],
    todos: Array.from({ length: 900 }, (_, i) => ({ title: `t${i}` })),
  });
  assert.equal(todos.status, 413);
  assert.match(JSON.stringify((await todos.json()).detail), /todos carries 900/);

  const activity = await push({
    generated_at: new Date().toISOString(),
    streams: [],
    activity: Array.from({ length: 9000 }, (_, i) => ({ text: `a${i}` })),
  });
  assert.equal(activity.status, 413);
  assert.match(JSON.stringify((await activity.json()).detail), /activity carries 9000/);
});

test('a nested list cannot get around the caps', async () => {
  const nested = await push({
    generated_at: new Date().toISOString(),
    streams: [],
    usage: { streams: Array.from({ length: 600 }, (_, i) => ({ slug: `u${i}` })) },
  });
  assert.equal(nested.status, 413);
  assert.match(JSON.stringify((await nested.json()).detail), /usage\.streams carries 600/);
});

test('a body over the limit answers 413 instead of resetting the connection', async () => {
  const total = 1500 * 1024;
  const head = Buffer.from(
    `POST /api/status HTTP/1.1\r\nHost: 127.0.0.1:${PORT}\r\nAuthorization: Bearer ${TOKEN}\r\n` +
      `Content-Type: application/json\r\nContent-Length: ${total}\r\n\r\n`,
    'latin1',
  );
  const chunk = Buffer.alloc(64 * 1024, 0x61);
  const answer = await new Promise((resolve) => {
    const socket = net.connect(PORT, '127.0.0.1');
    let data = '';
    let settled = false;
    const done = (fallback) => {
      if (settled) return;
      settled = true;
      resolve(data.split('\r\n')[0] || fallback);
    };
    socket.setTimeout(8000);
    socket.on('connect', () => {
      socket.write(head);
      let sent = 0;
      const pump = () => {
        while (sent < total && !settled) {
          sent += chunk.length;
          if (!socket.write(chunk)) {
            socket.once('drain', pump);
            return;
          }
        }
      };
      pump();
    });
    socket.on('data', (c) => {
      data += c.toString('latin1');
    });
    socket.on('close', () => done('no response'));
    socket.on('timeout', () => {
      socket.destroy();
      done('timeout');
    });
    // the upload half of the socket is expected to break once the server has
    // answered and closed; the answer is what this test is about
    socket.on('error', () => setTimeout(() => done('socket error'), 50));
  });
  assert.match(answer, /^HTTP\/1\.1 413/, `expected 413, got ${answer}`);
});
