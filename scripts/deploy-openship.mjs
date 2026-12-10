#!/usr/bin/env node
// Deploy this folder to your own OpenShip instance in one command.
//
//   OPENSHIP_URL=https://ops.example.com \
//   OPENSHIP_TOKEN=... \
//   OPENSHIP_PROJECT=proj_xxxx \
//   OPENSHIP_DOMAIN=dashboard.example.com \
//   node scripts/deploy-openship.mjs
//
// The project must already exist on the instance (create it once with
// gitProvider "upload", or reuse any upload project). The script opens an upload
// session, ships a tarball of this folder, and starts a build that binds the
// domain to port 3000.

import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = (process.env.OPENSHIP_URL || '').replace(/\/+$/, '');
const token = process.env.OPENSHIP_TOKEN || '';
const projectId = process.env.OPENSHIP_PROJECT || '';
const domain = process.env.OPENSHIP_DOMAIN || '';
const port = process.env.OPENSHIP_PORT || '3000';

for (const [name, value] of Object.entries({
  OPENSHIP_URL: url, OPENSHIP_TOKEN: token, OPENSHIP_PROJECT: projectId, OPENSHIP_DOMAIN: domain,
})) {
  if (!value) {
    console.error(`${name} is required`);
    process.exit(2);
  }
}

const api = url.endsWith('/api') ? url : `${url}/api`;

async function call(method, route, body) {
  const res = await fetch(api + route, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(180000),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  if (!res.ok) throw new Error(`${method} ${route} -> ${res.status} ${text.slice(0, 300)}`);
  return json;
}

// 1. tarball of this folder, minus what should never ship
//
// The Dockerfile and .dockerignore go in the tarball on purpose. Without the
// Dockerfile the platform falls back to its buildpack, which installs with
// `npm install --omit=dev`, so the `prepare` script cannot find vite and the
// build dies with exit 127. The Dockerfile is what pins the runtime and copies
// the dist/ this script builds.
const tarball = path.join(os.tmpdir(), `instinct-dashboard-${Date.now()}.tgz`);
execFileSync('tar', [
  '-czf', tarball,
  '--exclude=./.git', '--exclude=./data', '--exclude=./node_modules',
  '--exclude=./.push-token', '--exclude=./.env', '--exclude=./*.log',
  '-C', root, '.',
]);
const blob = readFileSync(tarball);
console.log(`tarball ${Math.round(statSync(tarball).size / 1024)} KB`);

// 2. upload session
const session = await call('POST', '/projects/folder/session', { projectId });
console.log('session', session.sessionId);

// 3. upload
const upload = session.upload;
const res = await fetch(upload.absoluteUrl, {
  method: upload.method || 'POST',
  headers: { ...upload.headers, authorization: `Bearer ${token}` },
  body: blob,
  signal: AbortSignal.timeout(180000),
});
if (!res.ok) throw new Error(`upload -> ${res.status} ${(await res.text()).slice(0, 300)}`);
console.log('uploaded');

// 4. build + release, bound to the domain
const build = await call('POST', '/deployments/build/access', {
  projectId,
  uploadSessionId: session.sessionId,
  publicEndpoints: [{ port, domain, domainType: 'custom' }],
});
console.log('deployment', build.deployment_id);

if (process.env.OPENSHIP_NO_WAIT === '1') {
  console.log('submitted; not waiting for the build');
  process.exit(0);
}

// 5. wait for it
for (let i = 0; i < 60; i += 1) {
  await new Promise((r) => setTimeout(r, 6000));
  const info = await call('GET', `/deployments/${build.deployment_id}/build`);
  const status = String((info && info.status) || '').toLowerCase();
  console.log(`  ${status || 'building'}`);
  if (['ready', 'success', 'succeeded', 'running', 'failed', 'error'].includes(status)) {
    console.log(`\n${status}\nhttps://${domain}`);
    process.exit(status === 'failed' || status === 'error' ? 1 : 0);
  }
}
console.log('still building; check the OpenShip dashboard');
