#!/usr/bin/env node
// Push a collected status.json to the dashboard. Runs in the workspace box.
//
//   DASH_URL=https://your-host.example DASH_AGENT_TOKEN=... node push_status.mjs /tmp/status.json
//
// The token is the dashboard's single agent token, from your own env or secret store.

import { readFile } from 'node:fs/promises';

const file = process.argv[2] || '/tmp/status.json';
const base = (process.env.DASH_URL || '').replace(/\/+$/, '');
const token = process.env.DASH_AGENT_TOKEN || process.env.DASH_TOKEN || '';

if (!base) {
  console.error('DASH_URL is not set');
  process.exit(2);
}
if (!token) {
  console.error('DASH_AGENT_TOKEN is not set');
  process.exit(2);
}

const body = await readFile(file, 'utf8');
JSON.parse(body); // fail fast on malformed payload

const res = await fetch(`${base}/api/status`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    authorization: `Bearer ${token}`,
  },
  body,
  signal: AbortSignal.timeout(20000),
});

const text = await res.text();
if (!res.ok) {
  console.error(`push failed: HTTP ${res.status} ${text}`);
  process.exit(1);
}
console.log(`pushed ${body.length} bytes -> ${base} : ${text}`);
