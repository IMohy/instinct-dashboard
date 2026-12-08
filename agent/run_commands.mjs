#!/usr/bin/env node
// Drain the dashboard's command queue.
//
//   DASH_URL=https://your-host.example DASH_AGENT_TOKEN=... node agent/run_commands.mjs
//
// One pass by default, then exit, so it can be run from cron or from whatever
// already ticks in your setup. Set LOOP=1 to keep going.
//
// A command leaves the queue exactly once: the server hands it out only from the
// 'received' state, so two runners can never run the same command. This script
// claims, executes, then writes the outcome back so the page can show it.
//
// What it will do itself (nothing destructive):
//   pause <stream>    stop showing a stream as active, and mark it paused
//   resume <stream>   undo that
//   refresh           drop the server's GitHub cache so the live panel re-reads
//
// Everything else is routed: ROUTE_CMD receives the command text on stdin. Point
// it at whatever delivers messages in your setup, for example
//   ROUTE_CMD='tee -a ~/dashboard-inbox.log'
// If no ROUTE_CMD is set, the command is marked failed and the text is printed
// here, so it is never silently swallowed.

const base = (process.env.DASH_URL || '').replace(/\/+$/, '');
const token = process.env.DASH_AGENT_TOKEN || process.env.DASH_RUNNER_TOKEN || '';
const routeCmd = process.env.ROUTE_CMD || '';
const refreshCmd = process.env.REFRESH_CMD || '';
const loop = /^(1|true|yes)$/i.test(process.env.LOOP || '');
const idleMs = Number(process.env.IDLE_MS || 5000);

if (!base) { console.error('DASH_URL is not set'); process.exit(2); }
if (!token) { console.error('DASH_AGENT_TOKEN is not set'); process.exit(2); }

const headers = {
  authorization: `Bearer ${token}`,
  'content-type': 'application/json',
};

async function stateStamp() {
  try {
    const res = await fetch(base + '/api/state', { headers, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const json = await res.json();
    return json && json.generated_at ? json.generated_at : null;
  } catch {
    return null;
  }
}

async function call(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  return { status: res.status, json, text };
}

function slugify(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

function runShell(command, stdin) {
  return new Promise((resolve) => {
    import('node:child_process').then(({ spawn }) => {
      const child = spawn(command, { shell: true, stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '';
      child.stdout.on('data', (d) => { out += d; });
      child.stderr.on('data', (d) => { out += d; });
      child.on('error', (err) => resolve({ code: 1, out: String(err.message) }));
      child.on('close', (code) => resolve({ code, out: out.trim() }));
      if (stdin !== undefined) child.stdin.end(stdin);
      else child.stdin.end();
    });
  });
}

async function execute(cmd) {
  const text = String(cmd.text || '').trim();

  const pause = text.match(/^(?:pause|hold)\s+(.+)$/i);
  const resume = text.match(/^(?:resume|unpause|continue)\s+(.+)$/i);

  if (pause || resume) {
    const slug = slugify((pause || resume)[1]);
    const path = `/api/streams/${encodeURIComponent(slug)}/${pause ? 'pause' : 'resume'}`;
    const res = await call('POST', path);
    if (res.status !== 200) {
      const known = res.json && res.json.streams ? ` (known: ${res.json.streams.join(', ')})` : '';
      return { state: 'failed', message: `could not ${pause ? 'pause' : 'resume'} ${slug}${known}` };
    }
    return { state: 'done', message: `${pause ? 'paused' : 'resumed'} ${slug}` };
  }

  if (/^(?:refresh|reload|sync)$/i.test(text)) {
    const res = await call('POST', '/api/refresh');
    if (res.status !== 200) return { state: 'failed', message: 'refresh was refused' };
    if (!refreshCmd) return { state: 'done', message: 'live panel re-read' };
    const before = await stateStamp();
    const run = await runShell(refreshCmd);
    const after = await stateStamp();
    if (run.code !== 0) return { state: 'failed', message: `refresh command exited ${run.code}` };
    // the outcome says what actually happened: a new payload, or just a command that ran
    if (before && after && before !== after) {
      return { state: 'done', message: 're-read and pushed a fresh payload' };
    }
    return { state: 'done', message: 'ran, but the payload did not change' };
  }

  // everything else goes to the agent, never executed here
  if (!routeCmd) {
    console.log('[runner] routed command, no ROUTE_CMD set:', text);
    return { state: 'failed', message: 'no route configured for this command' };
  }
  const run = await runShell(routeCmd, text + '\n');
  if (run.code !== 0) return { state: 'failed', message: `route command exited ${run.code}` };
  return { state: 'routed', message: 'handed to the agent' };
}

async function pass() {
  const claim = await call('POST', '/api/commands/next');
  if (claim.status !== 200) {
    console.error('[runner] could not claim:', claim.status, claim.text.slice(0, 200));
    return 0;
  }
  if (!claim.json || !claim.json.command) return 0;
  const cmd = claim.json.command;
  console.log(`[runner] ${cmd.id}: ${cmd.text}`);
  let result;
  try {
    result = await execute(cmd);
  } catch (err) {
    result = { state: 'failed', message: String(err.message || err).slice(0, 200) };
  }
  const done = await call('POST', `/api/commands/${encodeURIComponent(cmd.id)}/result`, result);
  if (done.status !== 200) {
    console.error('[runner] could not write outcome:', done.status, done.text.slice(0, 200));
  } else {
    console.log(`[runner] ${cmd.id} -> ${result.state}: ${result.message}`);
  }
  return 1;
}

let handled = 0;
do {
  const n = await pass();
  handled += n;
  if (!loop) break;
  if (n === 0) await new Promise((r) => setTimeout(r, idleMs));
} while (loop);

if (!loop) console.log(`[runner] done, ${handled} command(s)`);
