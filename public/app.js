// i18n.js is a classic script that publishes window.DashI18n; this file is a module,
// so its own top-level names never collide with it.
const { t, setLang, getLang, detectLang, agoFromIso, agoFromSeconds, duration } = window.DashI18n;

const el = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (reduceMotion) document.body.classList.add('no-motion');

const view = {
  status: null,      // /api/status
  commands: [],      // /api/commands
  paused: {},
  github: null,
  countdown: 30,
  refresh: null,     // { since, until, phase } while a real refresh round trip is open
  notice: null,      // { text, until } short-lived line in the freshness pill
  lastStates: {},    // slug -> state, to spot changes
  lastSignatures: {},
};

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

/* ---------- data ---------- */

async function getJson(url, options) {
  const res = await fetch(url, { cache: 'no-store', ...options });
  if (res.status === 401) {
    location.replace('/login');
    throw new Error('signed out');
  }
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
}

async function loadStatus() {
  try {
    const previous = view.status && view.status.payload && view.status.payload.generated_at;
    view.status = await getJson('/api/status');
    view.paused = view.status.paused || {};
    const current = view.status.payload && view.status.payload.generated_at;
    if (view.refresh && view.refresh.phase === 'waiting' && current && current !== view.refresh.since) {
      // the producer answered: a genuinely new payload, not a re-render
      view.refresh = null;
      view.notice = { text: t('refreshDone'), until: Date.now() + 6000 };
      view.lastSignatures = {};
    }
    if (previous !== current) renderStatus();
    else renderFreshness();
  } catch (err) {
    if (String(err.message) !== 'signed out') {
      el('live-text').textContent = t('offline');
      el('live-ring').className = 'live-ring bad';
    }
  }
}

async function loadCommands() {
  try {
    const data = await getJson('/api/commands');
    view.commands = data.commands || [];
    view.paused = data.paused || view.paused;
    renderQueue();
    renderStreams();
  } catch { /* keep the last view */ }
}

async function loadGithub() {
  try {
    view.github = await getJson('/api/github');
    renderGithub();
  } catch {
    view.github = null;
    renderGithub();
  }
}

/* ---------- freshness ---------- */

function renderFreshness() {
  const info = view.status;
  const ring = el('live-ring');
  const text = el('live-text');
  const banner = el('banner');
  const payload = info && info.payload;
  const age = info ? info.age_seconds : null;
  const button = el('refresh-btn');

  if (view.refresh && view.refresh.phase === 'waiting') {
    ring.className = 'live-ring busy';
    text.textContent = t('refreshing');
    if (button) { button.disabled = true; button.classList.add('busy'); }
    return;
  }
  if (button) { button.disabled = false; button.classList.remove('busy'); }
  if (view.notice && Date.now() < view.notice.until) {
    text.textContent = view.notice.text;
    ring.className = 'live-ring live';
    return;
  }
  if (view.notice) view.notice = null;

  if (!payload) {
    ring.className = 'live-ring bad';
    text.textContent = t('noData');
    banner.hidden = false;
    banner.className = 'banner';
    banner.textContent = t('noDataBody');
    return;
  }

  const tone = age === null ? 'bad' : age < 900 ? 'live' : age < 3600 ? 'warn' : 'bad';
  ring.className = `live-ring ${tone}`;
  text.textContent = `${t('lastUpdate')}: ${age === null ? '—' : agoFromSeconds(age)}`;

  if (age !== null && age > 1200) {
    banner.hidden = false;
    banner.className = age > 3600 ? 'banner' : 'banner warn';
    banner.textContent = t('staleWarn', { when: agoFromSeconds(age) });
  } else {
    banner.hidden = true;
  }
}

/* ---------- signal ---------- */

function smoothPath(points) {
  if (points.length < 2) return '';
  let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

function renderSignal() {
  const payload = view.status && view.status.payload;
  const items = (payload && payload.timeline) || [];
  const box = el('signal');
  const axis = el('signal-axis');

  if (!items.length) {
    box.innerHTML = `<div class="empty">${esc(t('noData'))}</div>`;
    axis.innerHTML = '';
    return;
  }

  const rtl = getLang() === 'ar';
  const series = rtl ? [...items].reverse() : items;
  const W = 1000;
  const H = 150;
  const padX = 8;
  const padY = 14;
  const max = Math.max(1, ...series.map((i) => Number(i.count) || 0));
  const step = series.length > 1 ? (W - padX * 2) / (series.length - 1) : 0;
  const points = series.map((item, i) => [
    padX + i * step,
    H - padY - ((Number(item.count) || 0) / max) * (H - padY * 2),
  ]);
  const line = smoothPath(points);
  const area = `${line} L ${(padX + (series.length - 1) * step).toFixed(1)} ${H} L ${padX} ${H} Z`;
  const grid = [0.25, 0.5, 0.75].map((f) => {
    const y = (padY + (H - padY * 2) * f).toFixed(1);
    return `<line class="grid-line" x1="0" x2="${W}" y1="${y}" y2="${y}"/>`;
  }).join('');
  const last = points[points.length - 1];

  box.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(t('signal'))}">
      <defs>
        <linearGradient id="signalStroke" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#8a6a3a"/>
          <stop offset="55%" stop-color="#f2b45c"/>
          <stop offset="100%" stop-color="#ffe0ad"/>
        </linearGradient>
        <linearGradient id="signalFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="rgba(242,180,92,0.42)"/>
          <stop offset="100%" stop-color="rgba(242,180,92,0)"/>
        </linearGradient>
      </defs>
      ${grid}
      <path class="area" d="${area}"/>
      <path class="line" d="${line}"/>
      <circle class="dot" cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="4"/>
    </svg>`;
  axis.style.direction = 'ltr';
  axis.innerHTML = series.map((item) => `<span>${esc(item.label)}</span>`).join('');
}

/* ---------- kpis ---------- */

function setKpi(id, value) {
  const node = el(id);
  if (!node) return;
  const next = String(value ?? '–');
  if (node.textContent !== next) {
    node.textContent = next;
    // a sweep of light on the number itself, never a value that changes while counting
    const card = node.closest('.kpi');
    if (card && !reduceMotion) {
      card.classList.remove('touched');
      void card.offsetWidth;
      card.classList.add('touched');
    }
  }
}

function renderKpis() {
  const payload = view.status && view.status.payload;
  const counts = (payload && payload.counts) || {};
  const hours = (payload && payload.window_hours) || 8;
  setKpi('kpi-working', counts.working ?? 0);
  setKpi('kpi-waiting', counts.waiting ?? 0);
  setKpi('kpi-todos', counts.open_todos ?? ((payload && payload.todos) || []).length);
  setKpi('kpi-updates', counts.updates ?? 0);
  const sub = el('kpi-updates-sub');
  if (sub) sub.textContent = t('kpiUpdatesSub', { n: hours });
}

/* ---------- streams ---------- */

function stateLabel(stream) {
  if (stream.state === 'quiet' && stream.last_active) {
    const age = (Date.now() - Date.parse(stream.last_active)) / 1000;
    if (Number.isFinite(age)) return t('quietFor', { value: duration(age) });
  }
  return t(`states.${stream.state}`) || stream.state;
}

function renderStreams() {
  const payload = view.status && view.status.payload;
  const streams = (payload && payload.streams) || [];
  const box = el('streams');
  if (!streams.length) {
    box.innerHTML = `<div class="panel"><div class="empty">${esc(t('noStreams'))}</div></div>`;
    return;
  }

  const signature = JSON.stringify([
    streams.map((s) => [s.slug, s.state, s.summary, s.last_active, s.updates_window]),
    view.paused,
    getLang(),
  ]);
  if (view.lastSignatures.streams === signature) return;
  view.lastSignatures.streams = signature;

  box.innerHTML = streams.map((s, i) => {
    const paused = Boolean(view.paused[s.slug]);
    const changed = view.lastStates[s.slug] && view.lastStates[s.slug] !== s.state;
    const links = (s.links || []).map((l) =>
      `<a class="chip link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`).join('');
    const summary = s.summary || s.note || '';
    return `
      <article class="stream ${changed ? 'changed' : ''} ${paused ? 'paused' : ''}"
               data-state="${esc(s.state)}" data-slug="${esc(s.slug)}"
               style="animation-delay:${reduceMotion ? 0 : i * 55}ms">
        <div class="stream-head">
          <div class="stream-name" dir="auto">${esc(s.name)}</div>
          <span class="pill ${paused ? 'paused' : esc(s.state || 'quiet')}">${esc(paused ? t('pausedByYou') : stateLabel(s))}</span>
        </div>
        ${summary ? `<p class="stream-summary" dir="auto">${esc(summary)}</p>` : ''}
        <div class="stream-meta">
          ${s.last_active ? `<span class="chip">${esc(t('lastActive'))} ${esc(agoFromIso(s.last_active))}</span>` : ''}
          ${s.updates_window ? `<span class="chip">${esc(t('updatesChip', { n: s.updates_window }))}</span>` : ''}
          ${links}
          <button class="ctrl" type="button" data-control="${paused ? 'resume' : 'pause'}" data-slug="${esc(s.slug)}">
            ${esc(paused ? t('resume') : t('pause'))}
          </button>
        </div>
      </article>`;
  }).join('');

  streams.forEach((s) => { view.lastStates[s.slug] = s.state; });

  box.querySelectorAll('[data-control]').forEach((btn) => {
    btn.addEventListener('click', () => queueCommand(`${btn.dataset.control} ${btn.dataset.slug}`));
  });
}

/* ---------- commands ---------- */

async function queueCommand(text) {
  const input = el('command-input');
  const send = el('command-send');
  if (send) send.disabled = true;
  try {
    const data = await getJson('/api/commands', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (input && input.value.trim() === text) input.value = '';
    view.commands = [data.command, ...view.commands.filter((c) => c.id !== data.command.id)];
    view.lastSignatures.queue = '';
    renderQueue(true);
    loadCommands();
    return data.command;
  } catch (err) {
    if (input) input.setAttribute('aria-invalid', 'true');
    return null;
  } finally {
    if (send) send.disabled = false;
  }
}

// A real round trip: queue a refresh, let the runner collect and push, and watch
// for a payload whose generated_at is not the one we had when the button was pressed.
async function startRefresh() {
  const since = view.status && view.status.payload ? view.status.payload.generated_at : null;
  const command = await queueCommand('refresh');
  if (!command) return;
  view.refresh = { since, until: Date.now() + 150000, phase: 'waiting', id: command.id };
  view.countdown = 2;
  renderFreshness();
}

async function commandAction(id, action) {
  try {
    const data = await getJson(`/api/commands/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
    view.commands = view.commands.map((c) => (c.id === data.command.id ? data.command : c));
    view.lastSignatures.queue = '';
    renderQueue();
  } catch { /* the poll will catch up */ }
}

function renderQueue(force) {
  const box = el('queue');
  if (!box) return;
  const items = view.commands.slice(0, 8);
  const signature = JSON.stringify(items.map((c) => [c.id, c.state, c.outcome && c.outcome.message])) + getLang();
  if (!force && view.lastSignatures.queue === signature) return;
  view.lastSignatures.queue = signature;

  if (!items.length) {
    box.innerHTML = `<div class="empty">${esc(t('queueEmpty'))}</div>`;
    return;
  }

  box.innerHTML = items.map((c, i) => {
    const needs = c.state === 'needs_confirmation';
    const outcome = c.outcome && c.outcome.message ? c.outcome.message : '';
    return `
      <div class="q-item" style="animation-delay:${reduceMotion ? 0 : Math.min(i, 4) * 45}ms">
        <div class="q-head">
          <span class="q-text" dir="auto">${esc(c.text)}</span>
          <span class="q-state ${esc(c.state)}">${esc(t(`cmd.${c.state}`) || c.state)}</span>
        </div>
        ${needs ? `<div class="q-foot"><span class="q-outcome">${esc(t('needsConfirm'))}</span></div>` : ''}
        <div class="q-foot">
          <span class="q-outcome" dir="auto">${esc(outcome || `${t('you')} · ${agoFromIso(c.created_at)}`)}</span>
          ${needs ? `<span class="q-actions">
              <button class="q-confirm" type="button" data-cmd="${esc(c.id)}" data-act="confirm">${esc(t('confirm'))}</button>
              <button class="q-cancel" type="button" data-cmd="${esc(c.id)}" data-act="cancel">${esc(t('cancel'))}</button>
            </span>` : ''}
        </div>
      </div>`;
  }).join('');

  box.querySelectorAll('[data-cmd]').forEach((btn) => {
    btn.addEventListener('click', () => commandAction(btn.dataset.cmd, btn.dataset.act));
  });
}

/* ---------- todos, activity, github ---------- */

function renderTodos() {
  const payload = view.status && view.status.payload;
  const todos = (payload && payload.todos) || [];
  const box = el('todos');
  el('todos-hint').textContent = todos.length ? String(todos.length) : '';
  box.innerHTML = todos.length
    ? todos.map((todo) => `
        <div class="todo">
          <span class="t-title" dir="auto">${esc(todo.title)}</span>
          <span class="t-age mono">${esc(duration((todo.age_minutes || 0) * 60))}</span>
        </div>`).join('')
    : `<div class="empty">${esc(t('noTodos'))}</div>`;
}

function renderActivity() {
  const payload = view.status && view.status.payload;
  const items = (payload && payload.activity) || [];
  const box = el('activity');
  box.innerHTML = items.length
    ? items.map((a) => `
        <li class="${a.kind === 'user' ? 'user' : 'agent'}">
          <div class="f-top">
            <span class="f-who">${esc(a.who === 'you' ? t('you') : a.who)}</span>
            <span class="f-time mono">${esc(agoFromIso(a.ts))}</span>
          </div>
          <div class="f-text" dir="auto">${esc(a.text)}</div>
        </li>`).join('')
    : `<li class="empty">${esc(t('noActivity'))}</li>`;
}

function renderGithub() {
  const box = el('github');
  const hint = el('github-hint');
  const data = view.github;
  if (hint) hint.textContent = data && data.demo ? t('githubDemo') : t('githubHint');
  if (!data || !data.repos || !data.repos.length) {
    box.innerHTML = `<div class="empty">${esc(t('noGithub'))}</div>`;
    return;
  }
  box.innerHTML = data.repos.map((r) => {
    if (r.error) {
      return `<div class="gh-repo"><div class="gh-head"><span class="gh-name">${esc(r.repo)}</span></div>
        <div class="gh-error">${esc(r.error)}</div></div>`;
    }
    const commits = (r.commits || []).map((c) => `
      <div class="gh-commit">
        <span class="sha">${esc(c.sha)}</span>
        <span class="msg" dir="auto">${esc(c.message)}</span>
        <span class="when">${esc(agoFromIso(c.date))}</span>
      </div>`).join('');
    return `<div class="gh-repo">
      <div class="gh-head">
        <span class="gh-name">${esc(r.repo)}</span>
        <span class="gh-prs">${r.open_prs === null || r.open_prs === undefined ? '' : esc(t('openPrs', { n: r.open_prs }))}</span>
      </div>
      ${commits || `<div class="gh-error">${esc(t('noActivity'))}</div>`}
    </div>`;
  }).join('');
}

/* ---------- render ---------- */

function renderHero() {
  const payload = view.status && view.status.payload;
  if (!payload) { el('hero-line').textContent = ''; return; }
  const counts = payload.counts || {};
  el('hero-line').textContent = t('hero', {
    streams: counts.streams ?? (payload.streams || []).length,
    working: counts.working ?? 0,
    waiting: counts.waiting ?? 0,
  });
}

function renderStatus() {
  renderFreshness();
  renderHero();
  renderSignal();
  renderKpis();
  renderStreams();
  renderTodos();
  renderActivity();
}

function renderAll() {
  document.title = t('title');
  renderStatus();
  renderQueue(true);
  renderGithub();
}

/* ---------- wiring ---------- */

document.querySelectorAll('[data-lang-switch]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setLang(getLang() === 'ar' ? 'en' : 'ar');
    view.lastSignatures = {};
    renderAll();
  });
});

const refreshBtn = el('refresh-btn');
if (refreshBtn) refreshBtn.addEventListener('click', startRefresh);

const form = el('command-form');
if (form) {
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const input = el('command-input');
    const text = input.value.trim();
    if (!text) return;
    queueCommand(text);
  });
}

function tick() {
  if (view.refresh && view.refresh.phase === 'waiting') {
    const cmd = view.commands.find((c) => c.id === view.refresh.id);
    if (cmd && cmd.state === 'failed') {
      view.refresh = null;
      view.notice = { text: t('refreshNoRunner'), until: Date.now() + 8000 };
      renderFreshness();
      return;
    }
    if (Date.now() > view.refresh.until) {
      view.refresh = null;
      view.notice = { text: t('refreshNoAnswer'), until: Date.now() + 8000 };
      renderFreshness();
      return;
    }
    view.countdown = Math.min(view.countdown, 2);
  }
  view.countdown -= 1;
  el('countdown').textContent = String(Math.max(0, view.countdown));
  if (view.countdown <= 0) {
    view.countdown = 30;
    loadStatus();
    if (!view.github || Date.now() - Date.parse(view.github.fetched_at || 0) > 120000) loadGithub();
  }
}

setLang(detectLang());
renderAll();
loadStatus();
loadCommands();
loadGithub();
setInterval(tick, 1000);
setInterval(loadCommands, 6000);
setInterval(() => { if (view.status) renderFreshness(); }, 15000);
