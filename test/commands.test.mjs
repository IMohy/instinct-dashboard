// The confirmation gate used to be a keyword regex over free text, which let
// "purge the old caches" straight through and stopped "please don't delete
// anything". The default is now inverted: only the built-in verbs skip the step,
// and the click has to carry the exact text back.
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
import { BUILTIN_RE, confirmEchoOk, needsConfirmation } from '../lib/commands.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 3216;
const BASE = `http://127.0.0.1:${PORT}`;
const PASSWORD = 'test-password';
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'instinct-dashboard-commands-'));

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
    DASH_SESSION_SECRET: 'test-session-secret',
    DATA_DIR,
    DEMO: '',
    DEMO_PUBLIC: '',
  },
  stdio: ['ignore', 'ignore', 'pipe'],
});
child.stderr.on('data', (chunk) => process.stderr.write(chunk));

let cookie = '';

before(async () => {
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch(`${BASE}/healthz`);
      if (res.ok) break;
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const res = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: PASSWORD }),
  });
  assert.equal(res.status, 200, 'could not sign in');
  cookie = String(res.headers.get('set-cookie') || '').split(';')[0];
});

after(() => child.kill('SIGTERM'));

const post = (url, body) =>
  fetch(`${BASE}${url}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body ?? {}),
  });

test('only the built-in verbs skip confirmation', () => {
  assert.equal(needsConfirmation('refresh'), false);
  assert.equal(needsConfirmation('pause ci-health'), false);
  assert.equal(needsConfirmation('resume ci-health'), false);
  // the old false negative: nothing in the keyword list, straight through
  assert.equal(needsConfirmation('purge the old caches'), true);
  assert.equal(needsConfirmation('nuke the staging box'), true);
  assert.equal(needsConfirmation('ship it'), true);
  // free text always stops now, including the sentence that used to be a false positive
  assert.equal(needsConfirmation("please don't delete anything, just show me the list"), true);
  assert.equal(BUILTIN_RE.test('refresh now'), false);
});

test('confirming has to echo the exact text', () => {
  const cmd = { text: 'purge the old caches' };
  assert.equal(confirmEchoOk(cmd, { text: 'purge the old caches' }), true);
  assert.equal(confirmEchoOk(cmd, {}), false);
  assert.equal(confirmEchoOk(cmd, { text: 'purge the old caches please' }), false);
  assert.equal(confirmEchoOk(null, { text: 'x' }), false);
});

test('a built-in verb is queued straight away', async () => {
  const res = await post('/api/commands', { text: 'pause ci-health' });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.command.needs_confirmation, false);
  assert.equal(body.command.state, 'received');
});

test('free text waits for a confirmation that carries the text', async () => {
  const created = await post('/api/commands', { text: 'purge the old caches' });
  assert.equal(created.status, 201);
  const { command } = await created.json();
  assert.equal(command.needs_confirmation, true);
  assert.equal(command.state, 'needs_confirmation');

  const bare = await post(`/api/commands/${command.id}/confirm`, {});
  assert.equal(bare.status, 422, 'a confirm without the text was accepted');
  const bareBody = await bare.json();
  assert.equal(bareBody.text, 'purge the old caches', 'the refusal does not say what would run');

  const wrong = await post(`/api/commands/${command.id}/confirm`, { text: 'something else' });
  assert.equal(wrong.status, 422);

  const ok = await post(`/api/commands/${command.id}/confirm`, { text: command.text });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).command.state, 'received');
});

test('cancel still works without the text', async () => {
  const created = await post('/api/commands', { text: 'purge the other caches' });
  const { command } = await created.json();
  const res = await post(`/api/commands/${command.id}/cancel`, {});
  assert.equal(res.status, 200);
  assert.equal((await res.json()).command.state, 'canceled');
});
