// i18n.js is a classic script that publishes window.DashI18n; this file is a module,
// so its own top-level names never collide with it.
const { t, setLang, getLang, detectLang, agoFromIso, pluralUnit } = window.DashI18n;

const el = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (reduceMotion) document.body.classList.add('no-motion');
const smallScreen = window.matchMedia('(max-width: 640px)');

const SECTIONS = ['overview', 'streams', 'todos', 'commands', 'activity'];
const THEMES = ['retro', 'graphite', 'spruce'];
const THEME_KEY = 'dash.theme';

let firstLoad = true;

const view = {
  status: null,      // /api/status
  commands: [],      // /api/commands
  paused: {},
  github: null,
  countdown: 30,
  refresh: null,     // { since, until, phase, id } while a real refresh round trip is open
  notice: null,      // { text, until } short-lived line in the freshness pill
  lastStates: {},    // slug -> state, to spot changes
  signatures: {},
  section: 'overview',
};

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

/* ---------- motion bookkeeping ----------
   Only transform and opacity animate, and anything still in flight when the
   section changes is cancelled so nothing keeps ticking off screen. */

const timers = new Set();

function later(fn, ms) {
  const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
  timers.add(id);
  return id;
}

function clearMotion() {
  timers.forEach((id) => clearTimeout(id));
  timers.clear();
  document.querySelectorAll('.bump').forEach((n) => n.classList.remove('bump'));
}

/* ---------- themes ---------- */

function applyTheme(name, { persist = true } = {}) {
  const next = THEMES.includes(name) ? name : THEMES[0];
  document.documentElement.dataset.theme = next;
  if (persist) { try { localStorage.setItem(THEME_KEY, next); } catch { /* private mode */ } }
  document.querySelectorAll('[data-theme-set]').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.dataset.themeSet === next ? 'true' : 'false');
  });
  return next;
}

function initialTheme() {
  const fromUrl = new URLSearchParams(location.search).get('theme');
  if (fromUrl && THEMES.includes(fromUrl)) return fromUrl;
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored && THEMES.includes(stored)) return stored;
  } catch { /* ignore */ }
  return THEMES[0];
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
      view.signatures = {};
    }
    if (previous !== current) { renderAll(); } else { renderFreshness(); }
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
    renderNeeds();
    renderNavCounts();
  } catch { /* keep the last view */ }
}

async function loadGithub() {
  try {
    view.github = await getJson('/api/github');
  } catch {
    view.github = null;
  }
  renderGithub();
  renderPrs();
}

/* ---------- small formatters ---------- */

// A relative time split into a number and its unit, so the number can sit in an
// aligned column and the unit is always visible next to it.
function relParts(iso) {
  if (!iso) return null;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return null;
  return partsFromSeconds((Date.now() - then) / 1000);
}

function partsFromSeconds(seconds) {
  const s = Math.max(0, Math.round(seconds));
  let unit = 'second';
  let n = s;
  if (s >= 86400) { unit = 'day'; n = Math.round(s / 86400); }
  else if (s >= 3600) { unit = 'hour'; n = Math.round(s / 3600); }
  else if (s >= 60) { unit = 'minute'; n = Math.round(s / 60); }
  return { n, unit, label: pluralUnit(unit, n) };
}

function relCell(iso) {
  const p = relParts(iso);
  if (!p) return '<span class="dash">—</span>';
  return `<span class="n">${p.n}</span><span class="u">${esc(p.label)}</span>`;
}

function numCell(n, label) {
  if (n === null || n === undefined) return '<span class="dash">—</span>';
  return `<span class="n">${esc(n)}</span>${label ? `<span class="u">${esc(label)}</span>` : ''}`;
}

function doodleEmpty(text, kind = 'check') {
  const paths = {
    check: '<svg viewBox="0 0 40 26" width="34" height="22" aria-hidden="true"><path d="M3 15c4 1 6 4 8 7 3-9 8-15 15-19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M28 5c4-1 7-1 9 1" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity=".55"/></svg>',
    loop: '<svg viewBox="0 0 40 26" width="34" height="22" aria-hidden="true"><path d="M6 18c-3-6 2-13 9-13 6 0 9 4 9 8 0 5-5 8-9 6-3-2-2-6 1-7 5-2 11 1 14 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  };
  return `<div class="empty">${paths[kind] || paths.check}<div class="empty-text"><p class="empty-title">${esc(text)}</p><p class="empty-sub">${esc(t('emptySub'))}</p></div></div>`;
}

/* ---------- skeletons ---------- */

function sk(width, cls = '') {
  return `<span class="sk ${cls}" style="width:${width}"></span>`;
}

function skTable(cols, rows = 4) {
  const body = Array.from({ length: rows }, () => `<tr class="sk-row">${cols.map((w) => `<td>${sk(w)}</td>`).join('')}</tr>`).join('');
  return `<table class="tbl sk-tbl"><tbody>${body}</tbody></table>`;
}

function skList(rows = 4) {
  return Array.from({ length: rows }, (_, i) => `<div class="need sk-need">
      <span class="sk sk-dot"></span>
      <span class="sk" style="width:${58 - (i % 3) * 12}%"></span>
      <span class="sk" style="width:64px"></span>
    </div>`).join('');
}

// The loading shape of every card: same rows, same columns, so nothing jumps
// when the real payload lands.
function renderSkeletons() {
  const targets = {
    signal: `<div class="bars">${Array.from({ length: 8 }, (_, i) => `<div class="bar"><b class="sk sk-count"></b><span class="col"><i class="sk sk-bar" style="--h:${20 + ((i * 37) % 70)}%"></i></span></div>`).join('')}</div>`,
    usage: `<div class="usage-top"><div class="sk sk-big"></div><div class="usage-legend">${sk('120px')}</div></div><div class="sk sk-meter"></div>${skTable(['46%', '16%', '22%', '16%'], 3)}`,
    needs: skList(3),
    'ov-activity': skList(5),
    'streams-table': skTable(['24%', '52%', '12%', '8%'], 5),
    'todos-table': skTable(['12%', '70%', '16%'], 4),
    'queue-table': skTable(['34%', '16%', '12%', '28%'], 3),
    'activity-table': skTable(['11%', '17%', '70%'], 6),
    'github-table': skTable(['14%', '12%', '74%'], 4),
    'prs-table': skTable(['62%', '18%', '20%'], 3),
  };
  Object.entries(targets).forEach(([id, html]) => {
    const box = el(id);
    if (box) box.innerHTML = html;
  });
  ['working', 'waiting', 'todos', 'updates'].forEach((k) => {
    const node = el(`kpi-${k}`);
    if (node) node.innerHTML = '<span class="sk sk-num"></span>';
    const sub = el(`kpi-${k}-sub`);
    if (sub) sub.innerHTML = '<span class="sk sk-sub"></span>';
  });
}

/* ---------- routing ---------- */

function sectionFromHash() {
  const name = (location.hash || '').replace('#', '');
  return SECTIONS.includes(name) ? name : SECTIONS[0];
}

function showSection(name) {
  const next = SECTIONS.includes(name) ? name : SECTIONS[0];
  clearMotion();
  view.section = next;
  SECTIONS.forEach((s) => {
    const node = el(`view-${s}`);
    if (node) node.hidden = s !== next;
  });
  document.querySelectorAll('[data-section]').forEach((a) => {
    const on = a.dataset.section === next;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const node = el(`view-${next}`);
  if (node && !reduceMotion && !smallScreen.matches) {
    node.classList.remove('enter');
    void node.offsetWidth;
    node.classList.add('enter');
  }
  el('page-title').textContent = t(`nav.${next}`);
  el('page-sub').textContent = sectionSub(next);
  document.title = `${t(`nav.${next}`)} · ${t('brand')}`;
}

function sectionSub(name) {
  if (!view.status) return t('loadingLine');
  const payload = view.status && view.status.payload;
  const counts = (payload && payload.counts) || {};
  const streams = (payload && payload.streams) || [];
  const todos = (payload && payload.todos) || [];
  if (name === 'overview') {
    return t('subOverview', {
      streams: counts.streams ?? streams.length,
      working: counts.working ?? 0,
      waiting: counts.waiting ?? 0,
    });
  }
  if (name === 'streams') return t('subStreams', { n: streams.length });
  if (name === 'todos') return t('subTodos', { n: todos.length });
  if (name === 'commands') return t('subCommands', { n: view.commands.length });
  return t('subActivity', { n: ((payload && payload.activity) || []).length });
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

  document.body.classList.toggle('refreshing', Boolean(view.refresh && view.refresh.phase === 'waiting'));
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
  const parts = age === null ? null : partsFromSeconds(age);
  text.textContent = `${t('lastUpdate')} · ${parts ? `${parts.n} ${parts.label}` : '—'}`;

  if (age !== null && age > 1200) {
    banner.hidden = false;
    banner.className = age > 3600 ? 'banner' : 'banner warn';
    banner.textContent = t('staleWarn', { when: agoFromIso(new Date(Date.now() - age * 1000).toISOString()) });
  } else {
    banner.hidden = true;
  }
}

/* ---------- kpis ---------- */

function setCount(id, value) {
  const node = el(id);
  if (node) node.textContent = value === '' || value === null || value === undefined ? '' : String(value);
}

function setKpi(id, value, ratio, sub) {
  const node = el(id);
  if (!node) return;
  const next = String(value ?? '–');
  const changed = node.textContent !== next && node.textContent !== '–';
  node.textContent = next;
  const meter = el(`meter-${id.replace('kpi-', '')}`);
  if (meter) meter.style.setProperty('--v', String(Math.max(0, Math.min(1, ratio || 0))));
  const subNode = el(`${id}-sub`);
  if (subNode) subNode.textContent = sub || '';
  if (changed && !reduceMotion && !smallScreen.matches) {
    node.classList.remove('bump');
    void node.offsetWidth;
    node.classList.add('bump');
    later(() => node.classList.remove('bump'), 700);
  }
}

function renderKpis() {
  const payload = view.status && view.status.payload;
  const counts = (payload && payload.counts) || {};
  const streams = (payload && payload.streams) || [];
  const todos = (payload && payload.todos) || [];
  const timeline = (payload && payload.timeline) || [];
  const hours = (payload && payload.window_hours) || 8;

  const total = counts.streams ?? streams.length;
  const working = counts.working ?? streams.filter((s) => s.state === 'working').length;
  const waiting = counts.waiting ?? streams.filter((s) => s.state === 'waiting').length;
  const openTodos = counts.open_todos ?? todos.length;
  const updates = counts.updates ?? 0;
  const mine = todos.filter((x) => x.owner === 'user').length;
  const lastHour = timeline.length ? Number(timeline[timeline.length - 1].count) || 0 : 0;
  const peak = Math.max(1, ...timeline.map((i) => Number(i.count) || 0));

  setKpi('kpi-working', working, total ? working / total : 0, t('kpiWorkingSub', { working, total }));
  setKpi('kpi-waiting', waiting, total ? waiting / total : 0, t('kpiWaitingSub', { waiting, total }));
  setKpi('kpi-todos', openTodos, openTodos ? mine / openTodos : 0, t('kpiTodosSub', { mine, total: openTodos }));
  setKpi('kpi-updates', updates, lastHour / peak, t('kpiUpdatesSub', { n: hours, peak }));
}

/* ---------- signal ---------- */

function renderSignal() {
  const payload = view.status && view.status.payload;
  const items = (payload && payload.timeline) || [];
  const box = el('signal');
  const axis = el('signal-axis');
  const hint = el('signal-hint');

  if (!items.length) {
    box.innerHTML = doodleEmpty(t('noData'), 'loop');
    axis.innerHTML = '';
    if (hint) hint.textContent = '';
    return;
  }

  const max = Math.max(1, ...items.map((i) => Number(i.count) || 0));
  const peakIdx = items.findIndex((i) => Number(i.count) === max);
  const total = items.reduce((a, i) => a + (Number(i.count) || 0), 0);

  box.innerHTML = `<div class="bars">${items.map((i, k) => {
    const v = Number(i.count) || 0;
    const s = v ? Math.max(0.06, v / max).toFixed(3) : '0';
    return `<div class="bar${k === peakIdx ? ' peak' : ''}${v ? '' : ' zero'}" style="--s:${s}"><b>${v}</b><span class="col"><i></i></span></div>`;
  }).join('')}</div>`;

  axis.innerHTML = items.map((i) => `<span>${esc(i.label)}</span>`).join('');
  if (hint) hint.textContent = t('signalPeak', { total, peak: max, at: items[peakIdx].label });
}

/* ---------- usage ---------- */

// Time left in the day, kept in hours and minutes so it never rounds to "24 hours".
function dayLeft(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.round((total % 3600) / 60);
  if (hours >= 1) return { n: `${hours}h ${minutes}m` };
  return { n: `${minutes}m` };
}

function renderUsage() {
  const box = el('usage');
  const hint = el('usage-hint');
  if (!box) return;
  const payload = view.status && view.status.payload;
  const usage = payload && payload.usage;

  if (!usage || typeof usage.percent_used !== 'number') {
    box.innerHTML = doodleEmpty(t('noUsage'), 'loop');
    if (hint) hint.textContent = '';
    return;
  }

  const used = Math.max(0, Math.min(100, Math.round(Number(usage.percent_used))));
  const left = Math.max(0, 100 - used);
  const asOf = usage.updated_at || payload.generated_at;
  const ageSeconds = asOf ? (Date.now() - Date.parse(asOf)) / 1000 : null;
  const stale = ageSeconds === null || ageSeconds > 1200;
  const end = usage.day_end ? Date.parse(usage.day_end) : null;
  const leftParts = Number.isFinite(end) ? dayLeft(end - Date.now()) : null;

  if (hint) hint.textContent = asOf ? t('asOf', { when: agoFromIso(asOf) }) : '';

  const streams = (usage.streams || []).slice()
    .sort((a, b) => (Number(b.percent_used) || 0) - (Number(a.percent_used) || 0));

  const rows = streams.map((row) => {
    const pct = Math.max(0, Math.min(100, Number(row.percent_used) || 0));
    const units = row.units_total
      ? `${row.units_used ?? '—'}/${row.units_total}`
      : (row.units_used ?? null);
    return `<tr>
      <td class="clip"><span dir="auto" title="${esc(row.name)}">${esc(row.name || '—')}</span></td>
      <td class="num">${numCell(pct, '%')}</td>
      <td class="share"><span class="share-bar"><i style="--v:${(pct / 100).toFixed(3)}"></i></span></td>
      <td class="num">${units === null ? '<span class="dash">—</span>' : `<span class="n">${esc(units)}</span>`}</td>
    </tr>`;
  }).join('');

  box.innerHTML = `
    <div class="usage-top">
      <div class="usage-num"><span class="num-value">${used}</span><span class="num-unit">%</span></div>
      <div class="usage-legend">
        <span><b>${used}%</b> ${esc(t('usageUsed'))}</span>
        <span><b>${left}%</b> ${esc(t('usageLeft'))}</span>
        ${leftParts ? `<span>${esc(t('usageDayLeft'))} <b>${esc(leftParts.n)}</b></span>` : ''}
      </div>
    </div>
    <div class="usage-bar${stale ? ' stale' : ''}"><i style="--v:${(used / 100).toFixed(3)}"></i></div>
    ${stale ? `<p class="usage-stale">${esc(t('usageStale', { when: asOf ? agoFromIso(asOf) : '—' }))}</p>` : ''}
    ${streams.length ? `<div class="table-wrap"><table class="tbl usage-tbl">
      <thead><tr>
        <th style="width:46%">${esc(t('col.stream'))}</th>
        <th class="num" style="width:16%">${esc(t('col.used'))}</th>
        <th class="share" style="width:22%"></th>
        <th class="num" style="width:16%">${esc(t('col.units'))}</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table></div>` : doodleEmpty(t('noUsageStreams'), 'loop')}
  `;
}

/* ---------- streams ---------- */

const GROUPS = ['working', 'waiting', 'quiet', 'stopped'];

function streamRow(s) {
  const paused = Boolean(view.paused[s.slug]);
  const links = (s.links || []).slice(0, 2)
    .map((l) => `<a class="chip" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`)
    .join('');
  const summary = s.summary || s.note || '';
  const changed = view.lastStates[s.slug] && view.lastStates[s.slug] !== s.state;
  const flash = changed && !reduceMotion && !smallScreen.matches ? ' flash' : '';
  return `<tr class="${paused ? 'paused' : ''}${flash}" data-slug="${esc(s.slug)}">
    <td class="strong"><span dir="auto">${esc(s.name)}</span>${paused ? ` <span class="pill paused">${esc(t('pausedByYou'))}</span>` : ''}</td>
    <td class="clip"><span dir="auto" title="${esc(summary)}">${esc(summary || '—')}</span></td>
    <td class="num">${relCell(s.last_active)}</td>
    <td class="num">${numCell(s.updates_window ?? 0)}</td>
    <td class="c-links">${links || '<span class="dash">—</span>'}</td>
    <td class="c-act"><button class="mini${paused ? '' : ' warn'}" type="button" data-control="${paused ? 'resume' : 'pause'}" data-slug="${esc(s.slug)}">${esc(paused ? t('resume') : t('pause'))}</button></td>
  </tr>`;
}

function streamsTableHtml(streams, hours) {
  const head = `<thead><tr>
      <th style="width:20%">${esc(t('col.stream'))}</th>
      <th style="width:36%">${esc(t('col.lastWord'))}</th>
      <th class="num" style="width:11%">${esc(t('col.lastActive'))}</th>
      <th class="num" style="width:9%">${esc(t('col.updates'))}<span class="unit">${esc(t('unitHours', { n: hours }))}</span></th>
      <th class="c-links" style="width:16%">${esc(t('col.links'))}</th>
      <th class="c-act" style="width:8%">${esc(t('col.action'))}</th>
    </tr></thead>`;

  const bodies = GROUPS.map((state) => {
    const group = streams
      .filter((s) => s.state === state)
      .sort((a, b) => Date.parse(b.last_active || 0) - Date.parse(a.last_active || 0));
    if (!group.length) return '';
    const sum = group.reduce((a, s) => a + (Number(s.updates_window) || 0), 0);
    return `<tbody>
      <tr class="grp"><td colspan="6"><div class="grp-inner">
        <span class="dot" data-state="${state}"></span>
        <span>${esc(t(`states.${state}`))}</span>
        <span class="grp-count">${group.length}</span>
        <span class="grp-note">${esc(t('grpUpdates', { n: sum }))}</span>
      </div></td></tr>
      ${group.map(streamRow).join('')}
    </tbody>`;
  }).join('');

  return `<table class="tbl streams">${head}${bodies}</table>`;
}

function renderStreams() {
  const payload = view.status && view.status.payload;
  const streams = (payload && payload.streams) || [];
  const boxes = [el('streams-table')].filter(Boolean);
  if (!boxes.length) return;

  const signature = JSON.stringify([
    streams.map((s) => [s.slug, s.state, s.name, s.summary, s.last_active, s.updates_window, (s.links || []).map((l) => l.label)]),
    view.paused,
    getLang(),
  ]);
  if (view.signatures.streams === signature) return;
  view.signatures.streams = signature;

  if (!streams.length) {
    boxes.forEach((box) => { box.innerHTML = doodleEmpty(t('noStreams'), 'loop'); });
    return;
  }

  const hours = (payload && payload.window_hours) || 8;
  const html = streamsTableHtml(streams, hours);
  boxes.forEach((box) => {
    box.innerHTML = html;
    box.querySelectorAll('[data-control]').forEach((btn) => {
      btn.addEventListener('click', () => queueCommand(`${btn.dataset.control} ${btn.dataset.slug}`));
    });
  });

  streams.forEach((s) => { view.lastStates[s.slug] = s.state; });
}

function renderStateSummary() {
  const box = el('state-summary');
  if (!box) return;
  const payload = view.status && view.status.payload;
  const streams = (payload && payload.streams) || [];
  if (!streams.length) {
    box.innerHTML = doodleEmpty(t('noStreams'), 'loop');
    return;
  }
  const total = streams.length;
  const rows = GROUPS.map((state) => {
    const group = streams.filter((s) => s.state === state);
    const updates = group.reduce((a, s) => a + (Number(s.updates_window) || 0), 0);
    const share = group.length / total;
    return `<tr>
      <td><span class="dot" data-state="${state}"></span><span dir="auto">${esc(t(`states.${state}`))}</span></td>
      <td class="num">${numCell(group.length)}</td>
      <td class="num">${numCell(updates)}</td>
      <td class="share"><span class="share-bar"><i style="--v:${share.toFixed(3)}"></i></span></td>
    </tr>`;
  }).join('');
  box.innerHTML = `<table class="tbl states"><thead><tr>
      <th>${esc(t('col.state'))}</th>
      <th class="num">${esc(t('col.streams'))}</th>
      <th class="num">${esc(t('col.updates'))}</th>
      <th class="share"></th>
    </tr></thead><tbody>${rows}</tbody></table>`;
}

/* ---------- needs you (overview) ---------- */

function renderNeeds() {
  const payload = view.status && view.status.payload;
  const streams = (payload && payload.streams) || [];
  const todos = (payload && payload.todos) || [];
  const box = el('needs');
  if (!box) return;

  const items = [];
  streams.filter((s) => s.state === 'waiting' && !view.paused[s.slug]).forEach((s) => {
    items.push({ kind: 'stream', title: s.name, href: '#streams', at: s.last_active, state: 'waiting' });
  });
  todos.filter((x) => x.owner === 'user').forEach((x) => {
    items.push({ kind: 'todo', title: x.title, href: '#todos', minutes: x.age_minutes || 0, state: 'waiting' });
  });
  view.commands
    .filter((c) => ['needs_confirmation', 'received', 'running'].includes(c.state))
    .slice(0, 3)
    .forEach((c) => {
      items.push({
        kind: 'command',
        title: c.text,
        href: '#commands',
        at: c.created_at,
        state: c.state === 'needs_confirmation' ? 'waiting' : 'received',
      });
    });

  if (!items.length) {
    box.innerHTML = doodleEmpty(t('emptyNeeds'));
    return;
  }

  box.innerHTML = items.slice(0, 6).map((item) => {
    const parts = item.minutes !== undefined ? partsFromSeconds(item.minutes * 60) : relParts(item.at);
    const meta = parts ? `<b>${parts.n}</b> ${esc(parts.label)}` : '';
    return `<a class="need" href="${item.href}">
      <span class="dot" data-state="${item.state}"></span>
      <span class="need-title" dir="auto">${esc(item.title)}</span>
      <span class="need-meta">${esc(t(`kind.${item.kind}`))} · ${meta}</span>
    </a>`;
  }).join('');
}

function renderOverviewActivity() {
  const payload = view.status && view.status.payload;
  const items = (payload && payload.activity) || [];
  const box = el('ov-activity');
  if (!box) return;
  if (!items.length) {
    box.innerHTML = doodleEmpty(t('noActivity'), 'loop');
    return;
  }
  box.innerHTML = items.slice(0, 8).map((a) => {
    const parts = relParts(a.ts);
    const meta = parts ? `<b>${parts.n}</b> ${esc(parts.label)}` : '';
    const who = a.who === 'you' ? t('you') : (a.who || '');
    return `<div class="need">
      <span class="dot" data-state="${a.kind === 'user' ? 'received' : 'working'}"></span>
      <span class="need-title" dir="auto">${esc(a.text)}</span>
      <span class="need-meta">${esc(who)} · ${meta}</span>
    </div>`;
  }).join('');
}

/* ---------- todos ---------- */

function renderTodos() {
  const payload = view.status && view.status.payload;
  const todos = (payload && payload.todos) || [];
  const box = el('todos-table');
  const hint = el('todos-hint');
  if (hint) hint.textContent = todos.length ? t('grpCount', { n: todos.length }) : '';
  if (!box) return;
  if (!todos.length) {
    box.innerHTML = doodleEmpty(t('noTodos'));
    return;
  }
  const rows = todos
    .slice()
    .sort((a, b) => (b.age_minutes || 0) - (a.age_minutes || 0))
    .map((todo) => {
      const parts = partsFromSeconds((todo.age_minutes || 0) * 60);
      const owner = todo.owner === 'user' ? t('you') : (todo.owner || '—');
      return `<tr>
        <td class="num">${numCell(parts.n, parts.label)}</td>
        <td class="clip"><span dir="auto" title="${esc(todo.title)}">${esc(todo.title)}</span></td>
        <td><span class="pill${todo.owner === 'user' ? ' needs_confirmation' : ''}">${esc(owner)}</span></td>
      </tr>`;
    }).join('');
  box.innerHTML = `<table class="tbl todos">
    <thead><tr>
      <th class="num" style="width:12%">${esc(t('col.age'))}</th>
      <th style="width:74%">${esc(t('col.task'))}</th>
      <th style="width:14%">${esc(t('col.owner'))}</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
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
    view.signatures.queue = '';
    renderQueue(true);
    renderNavCounts();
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
  // the tables that the next payload will replace go back to their loading shape
  view.signatures = {};
  ['streams-table', 'todos-table', 'activity-table', 'needs', 'ov-activity'].forEach((id) => {
    const box = el(id);
    if (box) box.innerHTML = id.endsWith('table') ? skTable(['30%', '50%', '20%'], 3) : skList(3);
  });
  renderFreshness();
}

async function commandAction(id, action) {
  try {
    const data = await getJson(`/api/commands/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
    view.commands = view.commands.map((c) => (c.id === data.command.id ? data.command : c));
    view.signatures.queue = '';
    renderQueue(true);
  } catch { /* the poll will catch up */ }
}

function renderQueue(force) {
  const box = el('queue-table');
  if (!box) return;
  const items = view.commands.slice(0, 20);
  const signature = JSON.stringify(items.map((c) => [c.id, c.state, c.text, c.outcome && c.outcome.message])) + getLang();
  if (!force && view.signatures.queue === signature) return;
  view.signatures.queue = signature;

  if (!items.length) {
    box.innerHTML = doodleEmpty(t('queueEmpty'), 'loop');
    return;
  }

  const rows = items.map((c) => {
    const needs = c.state === 'needs_confirmation';
    const outcome = (c.outcome && c.outcome.message) || '';
    return `<tr>
      <td class="clip"><span dir="auto" title="${esc(c.text)}">${esc(c.text)}</span></td>
      <td><span class="pill ${esc(c.state)}"><span class="dot" data-state="${esc(c.state)}"></span>${esc(t(`cmd.${c.state}`) || c.state)}</span></td>
      <td class="num">${relCell(c.created_at)}</td>
      <td class="clip"><span dir="auto" title="${esc(outcome)}">${esc(outcome || (needs ? t('needsConfirm') : '—'))}</span></td>
      <td class="c-act">${needs
        ? `<button class="mini" type="button" data-cmd="${esc(c.id)}" data-act="confirm">${esc(t('confirm'))}</button>
           <button class="mini warn" type="button" data-cmd="${esc(c.id)}" data-act="cancel">${esc(t('cancel'))}</button>`
        : ''}</td>
    </tr>`;
  }).join('');

  box.innerHTML = `<table class="tbl queue">
    <thead><tr>
      <th style="width:34%">${esc(t('col.command'))}</th>
      <th style="width:16%">${esc(t('col.state'))}</th>
      <th class="num" style="width:12%">${esc(t('col.queued'))}</th>
      <th style="width:28%">${esc(t('col.outcome'))}</th>
      <th class="c-act" style="width:10%">${esc(t('col.action'))}</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>`;

  box.querySelectorAll('[data-cmd]').forEach((btn) => {
    btn.addEventListener('click', () => commandAction(btn.dataset.cmd, btn.dataset.act));
  });
}

/* ---------- activity ---------- */

function dayLabel(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const same = (a, b) => a.toDateString() === b.toDateString();
  const yesterday = new Date(Date.now() - 86400000);
  if (same(d, today)) return t('today');
  if (same(d, yesterday)) return t('yesterday');
  return d.toLocaleDateString(getLang() === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short' });
}

function renderActivityTable() {
  const payload = view.status && view.status.payload;
  const items = (payload && payload.activity) || [];
  const box = el('activity-table');
  const hint = el('activity-hint');
  if (hint) hint.textContent = items.length ? t('grpCount', { n: items.length }) : '';
  if (!box) return;
  if (!items.length) {
    box.innerHTML = doodleEmpty(t('noActivity'), 'loop');
    return;
  }

  const groups = [];
  items.forEach((a) => {
    const key = dayLabel(a.ts);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(a);
    else groups.push({ key, items: [a] });
  });

  const bodies = groups.map((g) => `<tbody>
    <tr class="grp"><td colspan="3"><div class="grp-inner"><span>${esc(g.key)}</span><span class="grp-count">${g.items.length}</span></div></td></tr>
    ${g.items.map((a) => {
      const who = a.who === 'you' ? t('you') : (a.who || '');
      return `<tr>
        <td class="num">${relCell(a.ts)}</td>
        <td class="clip"><span>${esc(who)}</span></td>
        <td class="clip"><span dir="auto" title="${esc(a.text)}">${esc(a.text)}</span></td>
      </tr>`;
    }).join('')}
  </tbody>`).join('');

  box.innerHTML = `<table class="tbl activity">
    <thead><tr>
      <th class="num" style="width:11%">${esc(t('col.time'))}</th>
      <th style="width:17%">${esc(t('col.who'))}</th>
      <th style="width:72%">${esc(t('col.what'))}</th>
    </tr></thead>
    ${bodies}
  </table>`;
}

function renderGithub() {
  const box = el('github-table');
  const hint = el('github-hint');
  const data = view.github;
  if (hint) hint.textContent = data && data.demo ? t('githubDemo') : t('githubHint');
  if (!box) return;
  if (!data || !data.repos || !data.repos.length) {
    box.innerHTML = doodleEmpty(t('noGithub'), 'loop');
    return;
  }

  const rows = [];
  data.repos.forEach((r) => {
    if (r.error) {
      rows.push(`<tr><td class="strong" colspan="3"><span>${esc(r.repo)}</span> <span class="dash">${esc(r.error)}</span></td></tr>`);
      return;
    }
    const commits = r.commits || [];
    rows.push(`<tr class="grp"><td colspan="3"><div class="grp-inner"><span>${esc(r.repo)}</span><span class="grp-count">${commits.length}</span></div></td></tr>`);
    commits.forEach((c) => {
      rows.push(`<tr>
        <td class="num">${relCell(c.date)}</td>
        <td class="mono"><span class="chip">${esc(c.sha)}</span></td>
        <td class="clip"><span dir="auto" title="${esc(c.message)}">${esc(c.message)}</span></td>
      </tr>`);
    });
  });

  box.innerHTML = `<table class="tbl github">
    <thead><tr>
      <th class="num" style="width:14%">${esc(t('col.when'))}</th>
      <th style="width:12%">${esc(t('col.sha'))}</th>
      <th style="width:74%">${esc(t('col.commit'))}</th>
    </tr></thead>
    <tbody>${rows.join('')}</tbody>
  </table>`;
}

function renderPrs() {
  const box = el('prs-table');
  const hint = el('prs-hint');
  if (!box) return;
  const data = view.github;
  const repos = data && data.repos ? data.repos.filter((r) => r.prs) : [];
  if (!repos.length) {
    box.innerHTML = doodleEmpty(t('noGithub'), 'loop');
    if (hint) hint.textContent = '';
    return;
  }

  const openTotal = repos.reduce((a, r) => a + (Number(r.prs.open) || 0), 0);
  const mergedTotal = repos.reduce((a, r) => a + (Number(r.prs.merged) || 0), 0);
  if (hint) hint.textContent = t('prCounts', { open: openTotal, merged: mergedTotal });

  const rows = [];
  repos.forEach((r) => {
    const items = r.prs.items || [];
    rows.push(`<tr class="grp"><td colspan="3"><div class="grp-inner">
      <span>${esc(r.repo)}</span>
      <span class="grp-count">${esc(t('prCounts', { open: r.prs.open ?? '—', merged: r.prs.merged ?? '—' }))}</span>
    </div></td></tr>`);
    if (!items.length) {
      rows.push(`<tr><td colspan="3"><span class="dash">${esc(t('noOpenPrs'))}</span></td></tr>`);
      return;
    }
    items.forEach((pr) => {
      rows.push(`<tr>
        <td class="clip"><span dir="auto" title="${esc(pr.title)}"><span class="chip">#${esc(pr.number)}</span> ${esc(pr.title)}</span></td>
        <td><span class="pill${pr.draft ? ' paused' : ' open'}">${esc(pr.draft ? t('prDraft') : t('prOpen'))}</span></td>
        <td class="num">${relCell(pr.updated_at)}</td>
      </tr>`);
    });
  });

  box.innerHTML = `<table class="tbl prs">
    <thead><tr>
      <th style="width:62%">${esc(t('col.pr'))}</th>
      <th style="width:18%">${esc(t('col.state'))}</th>
      <th class="num" style="width:20%">${esc(t('col.updated'))}</th>
    </tr></thead>
    <tbody>${rows.join('')}</tbody>
  </table>`;
}

/* ---------- render ---------- */

function renderNavCounts() {
  const payload = view.status && view.status.payload;
  const counts = (payload && payload.counts) || {};
  const streams = (payload && payload.streams) || [];
  const todos = (payload && payload.todos) || [];
  const pending = view.commands.filter((c) => ['received', 'running', 'needs_confirmation'].includes(c.state)).length;
  setCount('count-overview', counts.waiting ?? '');
  setCount('count-streams', streams.length || '');
  setCount('count-todos', todos.length || '');
  setCount('count-commands', pending || view.commands.length || '');
  setCount('count-activity', ((payload && payload.activity) || []).length || '');
  const cmdItem = document.querySelector('[data-section="commands"]');
  if (cmdItem) cmdItem.classList.toggle('attention', view.commands.some((c) => c.state === 'needs_confirmation'));
  const sub = el('page-sub');
  if (sub) sub.textContent = sectionSub(view.section);
}

function renderAll() {
  renderFreshness();
  renderKpis();
  renderSignal();
  renderUsage();
  renderStreams();
  renderStateSummary();
  renderNeeds();
  renderOverviewActivity();
  renderTodos();
  renderQueue(true);
  renderActivityTable();
  renderGithub();
  renderPrs();
  renderNavCounts();
  if (firstLoad) {
    firstLoad = false;
    document.body.classList.add('ready');
  }
}

/* ---------- wiring ---------- */

document.querySelectorAll('[data-theme-set]').forEach((btn) => {
  btn.addEventListener('click', () => applyTheme(btn.dataset.themeSet));
});

document.querySelectorAll('[data-lang-switch]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setLang(getLang() === 'ar' ? 'en' : 'ar');
    view.signatures = {};
    renderAll();
    showSection(view.section);
  });
});

document.querySelectorAll('[data-section]').forEach((a) => {
  a.addEventListener('click', (ev) => {
    ev.preventDefault();
    const name = a.dataset.section;
    if (location.hash !== `#${name}`) history.pushState(null, '', `#${name}`);
    showSection(name);
  });
});

window.addEventListener('popstate', () => showSection(sectionFromHash()));
window.addEventListener('hashchange', () => showSection(sectionFromHash()));

const refreshBtn = el('refresh-btn');
if (refreshBtn) refreshBtn.addEventListener('click', startRefresh);

const form = el('command-form');
if (form) {
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const input = el('command-input');
    const text = input.value.trim();
    if (!text) return;
    input.removeAttribute('aria-invalid');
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
  const cd = el('countdown');
  if (cd) cd.textContent = String(Math.max(0, view.countdown));
  if (view.countdown <= 0) {
    view.countdown = 30;
    loadStatus();
    if (!view.github || Date.now() - Date.parse(view.github.fetched_at || 0) > 120000) loadGithub();
  }
}

applyTheme(initialTheme(), { persist: false });
setLang(detectLang());
showSection(sectionFromHash());
renderSkeletons();
renderNavCounts();
loadStatus();
loadCommands();
loadGithub();
setInterval(tick, 1000);
setInterval(loadCommands, 6000);
setInterval(() => { if (view.status) renderFreshness(); }, 15000);
