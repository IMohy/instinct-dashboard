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

/** @typedef {import('../shared/types.ts').Command} Command */
/** @typedef {{ status: number, json: Record<string, unknown> | null, text: string }} ApiResult */
/** @typedef {{ code: number | null, out: string }} ShellResult */
/** @typedef {{ state: string, message: string }} Outcome */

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

/** @returns {Promise<string | null>} */
async function stateStamp() {
  try {
    const res = await fetch(base + '/api/state', { headers, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    /** @type {Record<string, unknown>} */
    const json = await res.json();
    return typeof json.generated_at === 'string' ? json.generated_at : null;
  } catch {
    return null;
  }
}

/** @param {string} method
 *  @param {string} path
 *  @param {unknown} [body]
 *  @returns {Promise<ApiResult>} */
async function call(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  /** @type {Record<string, unknown> | null} */
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  return { status: res.status, json, text };
}

/** @param {string} name @returns {string} */
function slugify(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

/** @param {string} command
 *  @param {string} [stdin]
 *  @returns {Promise<ShellResult>} */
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

/** @param {Command} cmd @returns {Promise<Outcome>} */
async function execute(cmd) {
  const text = String(cmd.text || '').trim();

  const pause = text.match(/^(?:pause|hold)\s+(.+)$/i);
  const resume = text.match(/^(?:resume|unpause|continue)\s+(.+)$/i);

  if (pause || resume) {
    const slug = slugify((pause ?? resume)?.[1] ?? '');
    const path = `/api/streams/${encodeURIComponent(slug)}/${pause ? 'pause' : 'resume'}`;
    const res = await call('POST', path);
    if (res.status !== 200) {
      const streams = res.json && Array.isArray(res.json.streams) ? /** @type {string[]} */ (res.json.streams) : null;
      const known = streams ? ` (known: ${streams.join(', ')})` : '';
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

/** @returns {Promise<number>} */
async function pass() {
  const claim = await call('POST', '/api/commands/next');
  if (claim.status !== 200) {
    console.error('[runner] could not claim:', claim.status, claim.text.slice(0, 200));
    return 0;
  }
  const cmd = /** @type {Command | undefined} */ (claim.json ? claim.json.command : undefined);
  if (!cmd) return 0;
  console.log(`[runner] ${cmd.id}: ${cmd.text}`);
  let result;
  try {
    result = await execute(cmd);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    result = { state: 'failed', message: message.slice(0, 200) };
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
