// Two things this proves:
//   1. every response now carries a policy a browser can enforce, and the inline
//      scripts the pages ship are allowed by hash rather than by 'unsafe-inline'
//   2. DEMO=1 alone cannot serve the board to the network; it answers this
//      machine, and going public is a second, explicit flag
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
import { demoAllowed, isLoopback } from '../lib/access.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 3213;
const DEMO_PORT = 3214;
const BASE = `http://127.0.0.1:${PORT}`;
const DEMO_BASE = `http://127.0.0.1:${DEMO_PORT}`;

const children = [];

function startServer(port, extraEnv = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'instinct-dashboard-headers-'));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      DASH_AGENT_TOKEN: 'test-agent-token',
      DASH_SESSION_SECRET: 'test-session-secret',
      DASH_PASS_HASH: '',
      DATA_DIR: dataDir,
      DEMO: '',
      DEMO_PUBLIC: '',
      ...extraEnv,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  child.stderr.on('data', (chunk) => process.stderr.write(chunk));
  children.push(child);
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

before(async () => {
  startServer(PORT);
  startServer(DEMO_PORT, { DEMO: '1' });
  await waitFor(BASE);
  await waitFor(DEMO_BASE);
});

after(() => {
  for (const child of children) child.kill('SIGTERM');
});

test('every response carries the security headers', async () => {
  for (const path of ['/healthz', '/login', '/styles.css']) {
    const res = await fetch(`${BASE}${path}`);
    const csp = res.headers.get('content-security-policy') || '';
    assert.match(csp, /frame-ancestors 'none'/, `${path} allows framing`);
    assert.match(csp, /default-src 'self'/, `${path} has no default-src`);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', `${path} can be sniffed`);
    assert.equal(res.headers.get('x-frame-options'), 'DENY', `${path} can be framed`);
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer', `${path} leaks the referrer`);
  }
});

test('the inline scripts are allowed by hash, not by unsafe-inline', async () => {
  const res = await fetch(`${BASE}/login`);
  const html = await res.text();
  const csp = res.headers.get('content-security-policy') || '';
  const scriptSrc = csp.split(';').map((part) => part.trim()).find((part) => part.startsWith('script-src'));
  assert.ok(scriptSrc, 'no script-src in the policy');
  assert.doesNotMatch(scriptSrc, /unsafe-inline/, 'script-src still allows inline script');
  assert.doesNotMatch(scriptSrc, /unsafe-eval/, 'script-src allows eval');

  const inline = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1])
    .filter((body) => body.trim());
  assert.ok(inline.length > 0, 'the login page has no inline script to hash');
  for (const body of inline) {
    const hash = crypto.createHash('sha256').update(body).digest('base64');
    assert.ok(scriptSrc.includes(`'sha256-${hash}'`), `the policy does not allow the inline script ${hash}`);
  }
});

test('HSTS is only sent over a secure request', async () => {
  const plain = await fetch(`${BASE}/healthz`);
  assert.equal(plain.headers.get('strict-transport-security'), null, 'HSTS over plain http is ignored and misleading');
});

test('DEMO=1 serves this machine and nothing else', async () => {
  // loopback is allowed: that is the local preview the README documents
  const res = await fetch(`${DEMO_BASE}/`);
  assert.equal(res.status, 200, 'the local preview stopped working');

  // anything that is not this machine is refused without the second flag
  assert.equal(demoAllowed({ demo: true, demoPublic: false, localAddress: '172.18.0.2' }), false);
  assert.equal(demoAllowed({ demo: true, demoPublic: false, localAddress: '10.0.0.5' }), false);
  assert.equal(demoAllowed({ demo: true, demoPublic: false, localAddress: '::1' }), true);
  assert.equal(demoAllowed({ demo: true, demoPublic: false, localAddress: '127.0.0.1' }), true);
  assert.equal(demoAllowed({ demo: true, demoPublic: true, localAddress: '172.18.0.2' }), true);
  assert.equal(demoAllowed({ demo: false, demoPublic: true, localAddress: '127.0.0.1' }), false);
});

test('loopback detection does not accept a lookalike address', () => {
  assert.equal(isLoopback('127.0.0.1'), true);
  assert.equal(isLoopback('::ffff:127.0.0.1'), true);
  assert.equal(isLoopback('::1'), true);
  assert.equal(isLoopback('127.evil.example'), false);
  assert.equal(isLoopback('172.18.0.2'), false);
  assert.equal(isLoopback(''), false);
});
