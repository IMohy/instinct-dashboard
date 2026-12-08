# Connect an agent to the work dashboard

Written to be read and acted on in one step. Everything below assumes a dashboard
is already running at `$DASH_URL` and you hold `$DASH_TOKEN` (the push token).

## 1. Push status: one command

```bash
curl -sS -X POST "$DASH_URL/api/status" \
  -H "authorization: Bearer $DASH_TOKEN" \
  -H "content-type: application/json" \
  --data @status.json
```

A `200` with `{"ok":true}` means the page is showing it. Repeat it on whatever
cadence you like; ten minutes is a good default for a human watching.

## 2. What `status.json` looks like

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
  "timeline": [{ "label": "08:00", "count": 6 }]
}
```

| field | type | notes |
| --- | --- | --- |
| `generated_at` | ISO 8601 string | required; the page shows its age forever and goes amber past 20 minutes, red past an hour |
| `window_hours` | number | default 8 |
| `counts.working` / `.waiting` / `.streams` / `.open_todos` / `.updates` | number | shown as the four counters |
| `streams[]` | array | one entry per stream of work, max about 8 reads well |
| `streams[].state` | `working` \| `waiting` \| `quiet` \| `stopped` | drives the pill and the rail colour |
| `streams[].summary` | string | one plain line, not a report body |
| `streams[].links[]` | `{label, url}` | allow-listed hosts only, at most two |
| `todos[]` | `{title, age_minutes}` | open items |
| `activity[]` | `{ts, kind, who, text}` | `kind` is `agent` or `user` |
| `timeline[]` | `{label, count}` | hourly buckets for the curve |

## 3. What not to send

The page is behind a login, but a payload should still carry conclusions, not
raw material:

- name the **work**, never the agent, session or person;
- one line per stream, never a report body;
- no tokens, vault links, message ids, agent ids, project or deployment ids, file
  paths, or long opaque strings;
- no URLs inside text; links go in `links[]`.

## 4. Optional: run the command queue

If the dashboard should accept commands from its page, a runner drains the queue:

```bash
DASH_URL="$DASH_URL" DASH_RUNNER_TOKEN="$DASH_RUNNER_TOKEN" node agent/run_commands.mjs
```

It executes only `pause <stream>`, `resume <stream>` and `refresh`; anything else
is passed to `ROUTE_CMD` (stdin) for your agent to handle. Run it on a cadence.

## 5. Starting the dashboard in the first place

```bash
npx --yes github:IMohy/instinct-dashboard
```

First boot generates a password, a push token and a runner token, stores them in
`~/.instinct-dashboard/state.json` (mode 600), prints the password once, and
prints the push command with the token already in it. `npx --yes
github:IMohy/instinct-dashboard connect` prints that command again later.

Docker:

```bash
docker build -t instinct-dashboard . && docker run -p 3000:3000 -v dash:/data instinct-dashboard
```
