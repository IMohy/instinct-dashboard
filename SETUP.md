# Connect an agent to the Instinct Dashboard

## Paste this to your agent

> Connect to my Instinct Dashboard. Clone `https://github.com/IMohy/instinct-dashboard`
> and read `SETUP.md` in it. Get the dashboard URL and its single agent token by
> running `npx --yes github:IMohy/instinct-dashboard connect --json` on this
> machine; it prints `{ "url": ..., "agent_token": ... }`. Then push a status
> payload to `POST {url}/api/status` every ten minutes, and on the same tick run
> `agent/run_commands.mjs` against `{url}` so the command queue drains. Use that
> one token for both. Do not ask me for a token, a password, or any other value.

That is the whole handover. There is one token, it covers both directions, and
the agent can read it from the running instance itself.

## What the agent does, in order

1. **Get the URL and the token.**

   ```bash
   npx --yes github:IMohy/instinct-dashboard connect --json
   # {"url":"http://localhost:3000","agent_token":"...","state_file":"...","repo":"..."}
   ```

   If the instance runs somewhere else, use that host in `url`. The token is the
   same one whatever host it is used against.

2. **Push status.** Build a payload (schema below) and post it:

   ```bash
   DASH_URL=http://localhost:3000 DASH_AGENT_TOKEN=... node agent/push_status.mjs /tmp/status.json
   ```

   or, with no script:

   ```bash
   curl -sS -X POST "$DASH_URL/api/status" \
     -H "authorization: Bearer $DASH_AGENT_TOKEN" \
     -H "content-type: application/json" \
     --data @status.json
   ```

   `{"ok":true}` means the page is showing it. Ten minutes is a good cadence for
   a human watching; faster is noise, slower reads as stalled.

3. **Drain the command queue** on the same tick, so the Refresh button and the
   pause controls on the page actually do something:

   ```bash
   DASH_URL=$DASH_URL DASH_AGENT_TOKEN=$DASH_AGENT_TOKEN node agent/run_commands.mjs
   ```

   One pass per run. It claims at most one command, executes it, writes the
   outcome back and exits, so it is safe to put on an existing timer. `LOOP=1`
   keeps it resident.

   It executes only `pause <stream>`, `resume <stream>` and `refresh`. Anything
   else goes to `ROUTE_CMD` on stdin for the agent to handle; without
   `ROUTE_CMD` it is marked failed and printed, never silently dropped. Set
   `REFRESH_CMD` to the command that re-collects and pushes a fresh payload, and
   the Refresh button becomes a real round trip.

4. **Repeat.** Two things matter more than the cadence: every payload carries
   `generated_at`, and the page shows its age forever. A stalled producer is
   visible rather than invisible.

## The token, and the password

One token (`DASH_AGENT_TOKEN`) is the agent's: it pushes state in and takes
commands out. The login password is the person's, separate, generated on first
boot, and never needed by the agent. The page's command intake, confirm and
cancel endpoints sit behind the person's session; the agent only ever sees the
queue, not the browser.

Rotate the token by deleting `~/.instinct-dashboard/state.json` and restarting
(that also generates a new password), or set `DASH_AGENT_TOKEN` yourself in the
environment.

## The payload

Only `generated_at` is required. Everything else is optional and missing pieces
render as empty states.

```jsonc
{
  "generated_at": "2026-01-01T09:00:00Z",   // required, ISO 8601
  "window_hours": 8,                          // how far back counts and the curve reach
  "counts": { "working": 2, "waiting": 1, "streams": 4, "open_todos": 3, "updates": 23 },
  "streams": [
    {
      "slug": "billing-api",                  // stable id; used to spot changes and to pause
      "name": "Billing API",                  // short, human, about the work
      "state": "working",                     // working | waiting | quiet | stopped
      "last_active": "2026-01-01T08:52:00Z",
      "summary": "Migration runs clean on staging, now wiring the refund endpoint.",
      "links": [{ "label": "acme/billing", "url": "https://github.com/acme/billing" }],
      "updates_window": 4
    }
  ],
  "todos": [{ "title": "Add refund tests", "age_minutes": 9, "owner": "agent" }],
  "activity": [
    { "ts": "2026-01-01T08:57:00Z", "kind": "agent", "who": "Billing API", "text": "Pushed the refund endpoint." },
    { "ts": "2026-01-01T08:54:00Z", "kind": "user", "who": "you", "text": "match the new brand" }
  ],
  "timeline": [{ "label": "08:00", "count": 6 }],
  "usage": {
    "updated_at": "2026-01-01T09:00:00Z",   // its own timestamp: the page shows this age too
    "day_end": "2026-01-01T23:59:59Z",      // optional; gives "left in the day"
    "percent_used": 62,
    "streams": [
      { "name": "Billing API", "percent_used": 19, "units_used": 3, "units_total": 17 }
    ]
  }
}
```

| field | type | notes |
| --- | --- | --- |
| `generated_at` | ISO 8601 string | required; the page shows its age forever, amber past 20 minutes, red past an hour |
| `window_hours` | number | default 8; labels the Updates column and the curve |
| `counts.*` | number | the four counters: working, waiting, streams, open_todos, updates |
| `streams[].state` | `working` \| `waiting` \| `quiet` \| `stopped` | groups the table and colours the pill |
| `streams[].summary` | string | one plain line, not a report body |
| `streams[].links[]` | `{label, url}` | allow-listed hosts only, at most two |
| `todos[]` | `{title, age_minutes, owner}` | `owner` is `user` or `agent`; `user` items appear under Needs you |
| `activity[]` | `{ts, kind, who, text}` | `kind` is `agent` or `user` |
| `timeline[]` | `{label, count}` | hourly buckets for the signal |
| `usage` | object | percent used for the day plus a per-stream breakdown; `updated_at` is its own clock |

Pull requests and commits are **not** part of the payload: the server reads them
live from the GitHub API for the repos in `DASH_REPOS`, so those numbers stay
current even when the producer stops.

## What not to send

The page is behind a login, but a payload should still carry conclusions, not raw
material:

- name the **work**, never the agent, session or person;
- one line per stream, never a report body;
- no tokens, vault links, message ids, agent ids, project or deployment ids, file
  paths, or long opaque strings;
- no URLs inside text; links go in `links[]`.

## Starting the dashboard in the first place

For the person, once:

```bash
npx --yes github:IMohy/instinct-dashboard
```

First boot generates the login password, the agent token and the session secret,
stores them in `~/.instinct-dashboard/state.json` (mode 600), prints the password
once and prints what to paste to an agent. `connect` prints it again later;
`connect --json` prints `{url, agent_token}` for an agent to read directly.

Docker:

```bash
docker build -t instinct-dashboard . && docker run -p 3000:3000 -v dash:/data instinct-dashboard
```

The password is in `docker logs <container>`. To let an agent read the token from
inside the container, either set `DASH_AGENT_TOKEN` yourself and pass it to the
agent, or run `connect` on the host that holds the state file.
