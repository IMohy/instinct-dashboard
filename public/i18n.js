// Tiny i18n layer: two dictionaries, a language switch, and Arabic plural rules.
// The page ships with both languages; nothing is fetched from a third party.

const DICT = {
  ar: {
    dir: 'rtl',
    brand: 'لوحة // الشغل',
    title: 'لوحة متابعة الشغل',
    subtitle: '{streams} خط شغل · {working} شغالين · {waiting} مستنيين قرار',
    kpiWorking: 'شغالين دلوقتي',
    kpiWaiting: 'مستنيين قرار',
    kpiTodos: 'تاسكات مفتوحة',
    kpiUpdates: 'تحديثات آخر {n} ساعة',
    kpiWorkingSub: 'خطوط اتحركت في آخر ربع ساعة',
    kpiWaitingSub: 'محتاجين رد أو موافقة',
    kpiTodosSub: 'من قائمة الشغل',
    kpiUpdatesSub: 'رسايل وتقارير',
    streams: 'الخطوط الشغالة',
    streamsHint: 'ملخص قصير + آخر نشاط لكل خط',
    activity: 'آخر الحركة',
    todos: 'تاسكات مفتوحة',
    github: 'جيتهاب — لايف',
    githubHint: 'مباشر من GitHub عند كل تحميل',
    timeline: 'حركة آخر {n} ساعة',
    timelineHint: 'عدد التحديثات في كل ساعة',
    lastActive: 'آخر نشاط',
    updatesChip: '{n} تحديث',
    noStreams: 'مفيش خطوط شغل مسجّلة في آخر تحديث.',
    noTodos: 'مفيش تاسكات مفتوحة.',
    noActivity: 'مفيش حركة مسجّلة.',
    noGithub: 'بيانات جيتهاب مش متاحة دلوقتي.',
    noDataYet: 'مفيش بيانات لسه',
    noDataBody: 'اللوحة شغالة بس لسه مفيش تحديث وصلها من الوكيل. أول ما يبعت حالة، الأرقام هتظهر هنا.',
    staleOld: 'البيانات قديمة: آخر تحديث وصل {when}. اللي تحت ده آخر حالة معروفة، مش الحالة الحالية.',
    lastUpdate: 'آخر تحديث',
    lastUpdateSub: 'من الوكيل نفسه',
    logout: 'خروج',
    footer: 'كل رقم هنا جاي من سجل الوكيل نفسه، مش تقدير. لو التحديث وقف، اللوحة هتقولك.',
    refresh: 'تحديث',
    noteLabel: 'آخر سطر',
    loginTitle: 'لوحة متابعة الشغل',
    loginBody: 'الصفحة دي فيها شغل ومحادثات خاصة. اكتب الباسورد مرة واحدة وهتفضل داخلة على الجهاز ده.',
    loginLabel: 'الباسورد',
    loginButton: 'دخول',
    loginWrong: 'الباسورد غلط',
    loginThrottled: 'محاولات كتير، استنى شوية وجرب تاني',
    loginOffline: 'مش قادر أوصل للسيرفر',
    offline: 'السيرفر مش متاح',
    states: { working: 'شغال دلوقتي', waiting: 'مستني رد/قرار', quiet: 'ساكت', stopped: 'متوقف' },
    topics: {
      code: 'شغل على الكود والرفع',
      tests: 'بيجرّب ويصلّح',
      deploy: 'بيجهّز النشر والاستضافة',
      access: 'بيظبط الصلاحيات والوصول',
      api: 'شغل على الـAPI والبيانات',
      design: 'شغل على التصميم والحركة',
      docs: 'شغل على التوثيق',
      none: 'شغال',
    },
    units: {
      second: ['ثانية', 'ثانيتين', 'ثواني', 'ثانية'],
      minute: ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'],
      hour: ['ساعة', 'ساعتين', 'ساعات', 'ساعة'],
      day: ['يوم', 'يومين', 'أيام', 'يوم'],
    },
    ago: 'قبل {value}',
    now: 'دلوقتي',
    quietFor: 'ساكت من {value}',
    openPrs: '{n} PR مفتوح',
    githubDemo: 'بيانات مثال، مش جيتهاب حقيقي',
    you: 'أنت',
  },
  en: {
    dir: 'ltr',
    brand: 'WORK // DASHBOARD',
    title: 'Work dashboard',
    subtitle: '{streams} streams · {working} working · {waiting} waiting',
    kpiWorking: 'Working now',
    kpiWaiting: 'Waiting on you',
    kpiTodos: 'Open todos',
    kpiUpdates: 'Updates, last {n}h',
    kpiWorkingSub: 'streams that moved in the last 15 min',
    kpiWaitingSub: 'need a reply or a decision',
    kpiTodosSub: 'from the task list',
    kpiUpdatesSub: 'messages and reports',
    streams: 'Work streams',
    streamsHint: 'a short summary and the last activity per stream',
    activity: 'Recent activity',
    todos: 'Open todos',
    github: 'GitHub — live',
    githubHint: 'read from GitHub on every load',
    timeline: 'Activity, last {n}h',
    timelineHint: 'updates per hour',
    lastActive: 'last active',
    updatesChip: '{n} updates',
    noStreams: 'No work streams in the last update.',
    noTodos: 'No open todos.',
    noActivity: 'No activity recorded.',
    noGithub: 'GitHub data is unavailable right now.',
    noDataYet: 'No data yet',
    noDataBody: 'The page is up but no status has reached it yet. The numbers appear as soon as the agent pushes one.',
    staleOld: 'This is stale: the last update arrived {when}. Everything below is the last known state, not the current one.',
    lastUpdate: 'Last update',
    lastUpdateSub: 'from the agent itself',
    logout: 'Sign out',
    footer: 'Every number here comes from the agent’s own record, not an estimate. If the push stops, the page says so.',
    refresh: 'refresh',
    noteLabel: 'last line',
    loginTitle: 'Work dashboard',
    loginBody: 'This page holds private work and conversations. Enter the password once and this device stays signed in.',
    loginLabel: 'Password',
    loginButton: 'Sign in',
    loginWrong: 'Wrong password',
    loginThrottled: 'Too many attempts, wait a few minutes',
    loginOffline: 'Cannot reach the server',
    offline: 'Server unreachable',
    states: { working: 'working now', waiting: 'waiting on a decision', quiet: 'quiet', stopped: 'stopped' },
    topics: {
      code: 'writing code and pushing',
      tests: 'testing and fixing',
      deploy: 'deploying and hosting',
      access: 'sorting access and permissions',
      api: 'working on the API and data',
      design: 'working on design and motion',
      docs: 'writing docs',
      none: 'working',
    },
    units: {
      second: ['second', 'seconds', 'seconds', 'seconds'],
      minute: ['minute', 'minutes', 'minutes', 'minutes'],
      hour: ['hour', 'hours', 'hours', 'hours'],
      day: ['day', 'days', 'days', 'days'],
    },
    ago: '{value} ago',
    now: 'just now',
    quietFor: 'quiet for {value}',
    openPrs: '{n} open PRs',
    githubDemo: 'example data, not real GitHub',
    you: 'you',
  },
};

const LANG_KEY = 'dash.lang';
let lang = 'ar';

function detectLang() {
  // ?lang=ar / ?lang=en wins, so a link can carry the language it should open in
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl && DICT[fromUrl]) return fromUrl;
  const stored = localStorage.getItem(LANG_KEY);
  if (stored && DICT[stored]) return stored;
  const nav = (navigator.language || 'ar').slice(0, 2).toLowerCase();
  return DICT[nav] ? nav : 'ar';
}

function t(key, vars) {
  const table = DICT[lang] || DICT.en;
  let value = key.split('.').reduce((acc, part) => (acc == null ? acc : acc[part]), table);
  if (value == null) value = key.split('.').reduce((acc, part) => (acc == null ? acc : acc[part]), DICT.en);
  if (typeof value !== 'string') return value == null ? key : value;
  return value.replace(/\{(\w+)\}/g, (_, name) => (vars && vars[name] != null ? vars[name] : ''));
}

function pluralUnit(unit, n) {
  const table = (DICT[lang] || DICT.en).units[unit] || DICT.en.units[unit];
  if (lang === 'en') return n === 1 ? table[0] : table[1];
  if (n === 1) return table[0];
  if (n === 2) return table[1];
  if (n >= 3 && n <= 10) return table[2];
  return table[3];
}

function span(seconds) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return { unit: 'second', n: s };
  const m = Math.round(s / 60);
  if (m < 60) return { unit: 'minute', n: m };
  const h = Math.round(m / 60);
  if (h < 24) return { unit: 'hour', n: h };
  return { unit: 'day', n: Math.round(h / 24) };
}

function agoFromSeconds(seconds) {
  const { unit, n } = span(seconds);
  if (unit === 'second' && n < 5) return t('now');
  return t('ago', { value: `${n} ${pluralUnit(unit, n)}` });
}

function duration(seconds) {
  const { unit, n } = span(seconds);
  if (unit === 'second' && n < 5) return t('now');
  return `${n} ${pluralUnit(unit, n)}`;
}

function agoFromIso(iso) {
  if (!iso) return '';
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return '';
  return agoFromSeconds((Date.now() - then) / 1000);
}

function applyStaticText(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((node) => {
    node.textContent = t(node.getAttribute('data-i18n'));
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
    node.setAttribute('placeholder', t(node.getAttribute('data-i18n-placeholder')));
  });
}

function setLang(next, root = document) {
  lang = DICT[next] ? next : 'en';
  localStorage.setItem(LANG_KEY, lang);
  const html = document.documentElement;
  html.lang = lang;
  html.dir = DICT[lang].dir;
  applyStaticText(root);
  root.querySelectorAll('[data-lang-switch]').forEach((btn) => {
    btn.textContent = lang === 'ar' ? 'EN' : 'ع';
    btn.setAttribute('aria-label', lang === 'ar' ? 'Switch to English' : 'التبديل للعربية');
  });
  return lang;
}

function getLang() {
  return lang;
}

window.DashI18n = { DICT, t, setLang, getLang, detectLang, applyStaticText, agoFromIso, agoFromSeconds, duration, pluralUnit };
