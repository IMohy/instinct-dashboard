// One bearer token used to do both directions: push state in, and take commands
// out. It never expired, could not be rotated, and was compared with `!==`.
//
// Run with: npm test

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTokens, tokenMatches } from '../lib/tokens.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PUSH = 'push-token-value';
const RUNNER = 'runner-token-value';

function start(port, env) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      DASH_PASS_HASH: '',
      DASH_SESSION_SECRET: 'test-session-secret',
      DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'instinct-dashboard-tokens-')),
      DEMO: '',
      DEMO_PUBLIC: '',
      DASH_AGENT_TOKEN: '',
      DASH_PUSH_TOKEN: '',
      DASH_RUNNER_TOKEN: '',
      ...env,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  child.stderr.on('data', (chunk) => process.stderr.write(chunk));
  return child;
}

async function waitFor(base) {
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch(`${base}/healthz`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('the server did not start');
}

const children = [];
const SPLIT = 'http://127.0.0.1:3218';
const LEGACY = 'http://127.0.0.1:3219';
const EXPIRED = 'http://127.0.0.1:3220';

before(async () => {
  children.push(start(3218, { DASH_PUSH_TOKEN: PUSH, DASH_RUNNER_TOKEN: RUNNER }));
  children.push(start(3219, { DASH_AGENT_TOKEN: 'legacy-token' }));
  children.push(start(3220, { DASH_PUSH_TOKEN: 'retired-token:2020-01-01T00:00:00Z' }));
  await waitFor(SPLIT);
  await waitFor(LEGACY);
  await waitFor(EXPIRED);
});

after(() => {
  for (const child of children) child.kill('SIGTERM');
});

const call = (base, path, token, body) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body ?? { generated_at: new Date().toISOString(), streams: [] }),
  });

test('a token list carries expiry and rotation entries', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const tokens = parseTokens('a,b:2026-12-10T00:00:00Z,c:1700000000', now);
  assert.deepEqual(tokens.map((t) => t.value), ['a', 'b']);
  assert.equal(tokens[1].expiresAt, Date.parse('2026-12-10T00:00:00Z'));
  assert.deepEqual(parseTokens('a, b ,, c').map((t) => t.value), ['a', 'b', 'c']);
  assert.deepEqual(parseTokens(''), []);
});

test('a token that has expired stops matching', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  const tokens = parseTokens('old:2026-12-01T00:00:00Z', now);
  assert.equal(tokens.length, 0);
  assert.equal(tokenMatches('old', tokens), false);
});

test('matching is exact and refuses an empty token', () => {
  const tokens = parseTokens('a,longer-token-value');
  assert.equal(tokenMatches('a', tokens), true);
  assert.equal(tokenMatches('longer-token-value', tokens), true);
  assert.equal(tokenMatches('A', tokens), false);
  assert.equal(tokenMatches('', tokens), false);
  assert.equal(tokenMatches('a', []), false);
});

test('the push token cannot drain the command queue', async () => {
  assert.equal((await call(SPLIT, '/api/status', PUSH)).status, 200, 'the push token cannot push');
  assert.equal((await call(SPLIT, '/api/commands/next', PUSH)).status, 401, 'the push token can take commands out');
});

test('the runner token cannot push state in', async () => {
  assert.equal((await call(SPLIT, '/api/commands/next', RUNNER)).status, 200, 'the runner token cannot drain the queue');
  assert.equal((await call(SPLIT, '/api/status', RUNNER)).status, 401, 'the runner token can push state');
});

test('one DASH_AGENT_TOKEN still does both, so an existing deployment keeps working', async () => {
  assert.equal((await call(LEGACY, '/api/status', 'legacy-token')).status, 200);
  assert.equal((await call(LEGACY, '/api/commands/next', 'legacy-token')).status, 200);
});

test('a retired token leaves the push channel closed rather than half open', async () => {
  const res = await call(EXPIRED, '/api/status', 'retired-token');
  assert.equal(res.status, 503, 'an expired token still opened the channel');
});
