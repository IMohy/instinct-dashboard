// Thirty wrong guesses spread across thirty addresses used to lock the owner out
// of his own board for fifteen minutes, which is a denial of service on the only
// door. The global counter now answers wrong passwords only.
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
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'instinct-dashboard-lockout-'));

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

test('thirty wrong guesses from thirty addresses never lock the owner out', async () => {
  // Each address guesses once, so the per-address lock never fires and the
  // global counter is the only thing that moves.
  const guesses = await Promise.all(
    Array.from({ length: 30 }, (_, i) => login(`wrong-${i}`, `10.9.${i}.7`).then((res) => res.status)),
  );
  // Only the guess that crossed the line is answered from the lock; the ones
  // that arrived with it are plain 401s, and none of them is a wrong-password
  // answer that the owner would inherit.
  assert.ok(
    guesses.filter((code) => code === 401).length >= 29,
    `a fresh address is a plain 401 until the line is crossed, got ${guesses.join(', ')}`,
  );

  // A wrong guess after the thirtieth failure is answered from the global
  // counter, so the counter still does its work.
  const late = await login('still-wrong', '10.10.0.1');
  assert.equal(late.status, 429, 'the global counter must still freeze wrong guesses');

  // The owner's own password, from an address that never guessed, gets in.
  const owner = await login(PASSWORD, '10.11.0.1');
  assert.equal(owner.status, 200, 'a correct password must never be refused');
  assert.ok(owner.headers.get('set-cookie'), 'a session cookie comes back');
});
