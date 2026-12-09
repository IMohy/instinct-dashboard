// The payload and the command queue hold the operator's own work text. They used
// to land at the process umask (0644) inside a 0755 directory on a Docker volume.
//
// Run with: npm test

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 3215;
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = 'test-agent-token';

// a data directory the way an older build left it: world-readable
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'instinct-dashboard-files-'));
fs.chmodSync(DATA_DIR, 0o755);
const STATUS = path.join(DATA_DIR, 'status.json');
const COMMANDS = path.join(DATA_DIR, 'commands.json');
fs.writeFileSync(STATUS, JSON.stringify({ payload: { generated_at: '2026-12-09T09:00:00Z' }, received_at: null }), { mode: 0o644 });
fs.writeFileSync(COMMANDS, JSON.stringify({ commands: [], paused: {} }), { mode: 0o644 });
fs.chmodSync(STATUS, 0o644);
fs.chmodSync(COMMANDS, 0o644);

const child = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  env: {
    ...process.env,
    PORT: String(PORT),
    DASH_AGENT_TOKEN: TOKEN,
    DASH_SESSION_SECRET: 'test-session-secret',
    DASH_PASS_HASH: '',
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

const mode = (file) => fs.statSync(file).mode & 0o777;

test('the data directory and its files are not readable by other users', () => {
  assert.equal(mode(DATA_DIR), 0o700, 'the data directory is listable by anyone');
  assert.equal(mode(STATUS), 0o600, 'status.json is readable by anyone');
  assert.equal(mode(COMMANDS), 0o600, 'commands.json is readable by anyone');
});

test('a file written by this process keeps the tight mode', async () => {
  const res = await fetch(`${BASE}/api/status`, {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ generated_at: new Date().toISOString(), streams: [] }),
  });
  assert.equal(res.status, 200);
  assert.equal(mode(STATUS), 0o600, 'the rewritten payload is readable by anyone');
  const saved = JSON.parse(fs.readFileSync(STATUS, 'utf8'));
  assert.equal(saved.payload.generated_at.length > 0, true, 'the payload did not land');
});
