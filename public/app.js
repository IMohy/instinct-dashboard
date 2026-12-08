const { t, setLang, getLang, detectLang, agoFromIso, agoFromSeconds, duration } = window.DashI18n;

const el = (id) => document.getElementById(id);
const state = { data: null, github: null, countdown: 30, previousStates: {} };
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (reduceMotion) document.body.classList.add('no-motion');

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

function freshnessTone(seconds) {
  if (seconds === null || seconds === undefined) return 'bad';
  if (seconds < 900) return 'live';
  if (seconds < 3600) return 'warn';
  return 'bad';
}

function countUp(node, to, ms = 620) {
  const target = Number(to) || 0;
  if (reduceMotion || target === 0) { node.textContent = String(target); return; }
  const start = performance.now();
  const from = 0;
  const step = (now) => {
    const p = Math.min(1, (now - start) / ms);
    const eased = 1 - Math.pow(1 - p, 3);
    node.textContent = String(Math.round(from + (target - from) * eased));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function renderFreshness(info) {
  const dot = el('live-dot');
  const text = el('freshness-text');
  const banner = el('stale-banner');
  const payload = info?.payload;
  const age = info?.age_seconds;
  const tone = payload ? freshnessTone(age) : 'bad';
  dot.className = `live-dot ${tone}`;

  if (!payload) {
    text.textContent = t('noDataYet');
    banner.hidden = false;
    banner.className = 'stale-banner';
    banner.textContent = t('noDataBody');
    return;
  }

  text.textContent = `${t('lastUpdate')}: ${age === null ? '—' : agoFromSeconds(age)}`;

  if (age !== null && age > 20 * 60) {
    banner.hidden = false;
    banner.className = age > 60 * 60 ? 'stale-banner' : 'stale-banner warn';
    banner.textContent = t('staleOld', { when: agoFromSeconds(age) });
  } else {
    banner.hidden = true;
  }
}

function renderHero(payload) {
  const counts = payload.counts || {};
  el('hero-sub').textContent = t('subtitle', {
    streams: counts.streams ?? (payload.streams || []).length,
    working: counts.working ?? 0,
    waiting: counts.waiting ?? 0,
  });
}

function renderKpis(payload) {
  const counts = payload.counts || {};
  const windowHours = payload.window_hours || 8;
  const cards = [
    { label: t('kpiWorking'), value: counts.working ?? 0, sub: t('kpiWorkingSub'), cls: 'good' },
    { label: t('kpiWaiting'), value: counts.waiting ?? 0, sub: t('kpiWaitingSub'), cls: 'warn' },
    { label: t('kpiTodos'), value: counts.open_todos ?? (payload.todos || []).length, sub: t('kpiTodosSub'), cls: 'accent' },
    { label: t('kpiUpdates', { n: windowHours }), value: counts.updates ?? 0, sub: t('kpiUpdatesSub'), cls: '' },
  ];
  const box = el('kpis');
  box.innerHTML = cards.map((c) => `
    <div class="kpi ${c.cls}">
      <div class="label">${esc(c.label)}</div>
      <div class="value" data-count="${c.value}">0</div>
      <div class="sub">${esc(c.sub)}</div>
    </div>`).join('');
  box.querySelectorAll('.value[data-count]').forEach((node, i) => {
    setTimeout(() => countUp(node, node.getAttribute('data-count')), reduceMotion ? 0 : i * 70);
  });
}

function renderTimeline(payload) {
  const items = payload.timeline || [];
  el('timeline-title').textContent = t('timeline', { n: payload.window_hours || 8 });
  const box = el('timeline');
  if (!items.length) {
    box.innerHTML = '';
    return;
  }
  const max = Math.max(1, ...items.map((i) => i.count));
  box.innerHTML = items.map((item, i) => `
    <div class="bar-wrap" title="${esc(item.label)} · ${esc(item.count)}">
      <div class="bar-value mono">${item.count || ''}</div>
      <div class="bar" style="--h:${Math.max(4, Math.round((item.count / max) * 100))}%; animation-delay:${reduceMotion ? 0 : i * 40}ms"></div>
      <div class="bar-label mono">${esc(item.label)}</div>
    </div>`).join('');
}

function stateLabel(stream) {
  if (stream.state === 'quiet' && stream.last_active) {
    const age = (Date.now() - Date.parse(stream.last_active)) / 1000;
    if (Number.isFinite(age)) return t('quietFor', { value: duration(age) });
  }
  return t(`states.${stream.state}`) || stream.state;
}

function renderStreams(payload) {
  const streams = payload.streams || [];
  const box = el('streams');
  if (!streams.length) {
    box.innerHTML = `<div class="empty">${esc(t('noStreams'))}</div>`;
    return;
  }
  box.innerHTML = streams.map((s, i) => {
    const links = (s.links || []).map((l) =>
      `<a class="chip link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`).join('');
    const changed = state.previousStates[s.slug] && state.previousStates[s.slug] !== s.state;
    const topic = s.topic ? t(`topics.${s.topic}`) : '';
    const when = s.last_active ? `${t('lastActive')} ${agoFromIso(s.last_active)}` : '';
    const summary = s.summary || s.note || [topic, when].filter(Boolean).join(' · ');
    return `
      <article class="stream ${changed ? 'changed' : ''}" style="animation-delay:${reduceMotion ? 0 : i * 60}ms">
        <div class="stream-head">
          <div class="stream-name" dir="auto">${esc(s.name)}</div>
          <span class="pill ${esc(s.state || 'quiet')}">${esc(stateLabel(s))}</span>
        </div>
        ${summary ? `<p class="stream-summary" dir="auto">${esc(summary)}</p>` : ''}
        <div class="stream-meta">
          ${topic ? `<span class="chip">${esc(topic)}</span>` : ''}
          ${when ? `<span class="chip">${esc(when)}</span>` : ''}
          ${s.updates_window ? `<span class="chip">${esc(t('updatesChip', { n: s.updates_window }))}</span>` : ''}
          ${links}
        </div>
      </article>`;
  }).join('');
  streams.forEach((s) => { state.previousStates[s.slug] = s.state; });
}

function renderTodos(payload) {
  const todos = payload.todos || [];
  const box = el('todos');
  el('todos-hint').textContent = todos.length ? String(todos.length) : '';
  if (!todos.length) {
    box.innerHTML = `<div class="empty">${esc(t('noTodos'))}</div>`;
    return;
  }
  box.innerHTML = todos.map((todo, i) => `
    <div class="todo" style="animation-delay:${reduceMotion ? 0 : i * 40}ms">
      <span class="t-title" dir="auto">${esc(todo.title)}</span>
      <span class="t-age mono">${esc(duration((todo.age_minutes || 0) * 60))}</span>
    </div>`).join('');
}

function renderActivity(payload) {
  const items = payload.activity || [];
  const box = el('activity');
  if (!items.length) {
    box.innerHTML = `<li class="empty">${esc(t('noActivity'))}</li>`;
    return;
  }
  box.innerHTML = items.map((a) => `
    <li class="${a.kind === 'user' ? 'user' : 'agent'}">
      <div class="f-top">
        <span class="f-who">${esc(a.who === 'you' ? t('you') : a.who)}</span>
        <span class="f-time mono">${esc(agoFromIso(a.ts))}</span>
      </div>
      <div class="f-text" dir="auto">${esc(a.text)}</div>
    </li>`).join('');
}

function renderGithub(data) {
  const box = el('github');
  const hint = el('github-hint');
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
        <span class="sha mono">${esc(c.sha)}</span>
        <span class="msg" dir="auto">${esc(c.message)}</span>
        <span class="when mono">${esc(agoFromIso(c.date))}</span>
      </div>`).join('');
    return `<div class="gh-repo">
      <div class="gh-head">
        <span class="gh-name">${esc(r.repo)}</span>
        <span class="gh-prs mono">${r.open_prs === null || r.open_prs === undefined ? '' : esc(t('openPrs', { n: r.open_prs }))}</span>
      </div>
      ${commits || `<div class="gh-error">${esc(t('noActivity'))}</div>`}
    </div>`;
  }).join('');
}

function renderAll() {
  const info = state.data;
  renderFreshness(info);
  if (!info || !info.payload) return;
  renderHero(info.payload);
  renderKpis(info.payload);
  renderTimeline(info.payload);
  renderStreams(info.payload);
  renderTodos(info.payload);
  renderActivity(info.payload);
  renderGithub(state.github);
}

async function loadStatus() {
  try {
    const res = await fetch('/api/status', { cache: 'no-store' });
    if (res.status === 401) { location.replace('/login'); return; }
    state.data = await res.json();
    renderAll();
  } catch {
    el('freshness-text').textContent = t('offline');
    el('live-dot').className = 'live-dot bad';
  }
}

async function loadGithub() {
  try {
    const res = await fetch('/api/github', { cache: 'no-store' });
    if (!res.ok) throw new Error('bad status');
    state.github = await res.json();
    renderGithub(state.github);
  } catch {
    renderGithub(null);
  }
}

function tick() {
  state.countdown -= 1;
  el('countdown').textContent = String(Math.max(0, state.countdown));
  if (state.countdown <= 0) {
    state.countdown = 30;
    loadStatus();
    if (!state.github || Date.now() - Date.parse(state.github.fetched_at || 0) > 120000) loadGithub();
  }
}

document.querySelectorAll('[data-lang-switch]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setLang(getLang() === 'ar' ? 'en' : 'ar');
    document.title = t('title');
    renderAll();
  });
});

setLang(detectLang());
document.title = t('title');
loadStatus();
loadGithub();
setInterval(tick, 1000);
