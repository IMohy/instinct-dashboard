// Two dictionaries, one page, no network fetch. Arabic and English are peers:
// direction, plural rules, relative times and every label come from here.
//
// A language can be pinned per link with ?lang=ar or ?lang=en.

export type Lang = 'ar' | 'en';
export type Dict = { [key: string]: string | readonly string[] | Dict };

const DICT: Record<Lang, Dict> = {
  ar: {
    dir: 'rtl',
    brand: 'Instinct Dashboard',
    nav: {
      tabOverview: 'نظرة',
      tabStreams: 'خطوط',
      tabTodos: 'مهام',
      tabCommands: 'أوامر',
      tabActivity: 'الحركة',
      tabMorning: 'صبح',
      tabCost: 'تكلفة',
      tabCollector: 'جامع',
      overview: 'نظرة عامة',
      streams: 'خطوط الشغل',
      todos: 'التاسكات',
      commands: 'الأوامر',
      activity: 'الحركة',
      morning: 'الصبح',
      cost: 'التكلفة',
      collector: 'المُجمِّع',
    },
    subOverview: '{streams} خطوط · {working} شغالين · {waiting} مستنيين منك',
    subStreams: '{n} خط · مرتبين حسب الحالة',
    subTodos: '{n} مفتوح · الأقدم الأول',
    subCommands: '{n} في الطابور',
    subActivity: '{n} حدث · الأحدث الأول',
    subMorning: '{n} سطر · {agents} وكلاء',
    morningTitle: 'اللي حصل وانت نايم',
    morningLede: '{agents} وكلاء عملوا {n} حاجة في {hours} ساعة',
    morningLedeShort: '{agents} وكلاء عملوا {n} حاجة في أقل من ساعة',
    morningWindow: 'من {from} لـ {to}',
    morningNone: 'مفيش سطور مسجلة في الفترة دي.',
    morningEmpty: 'مفيش تقرير صبح في آخر تحديث.',
    subCost: '{n} وكلاء · {total}% من ميزانية النهاردة',
    costTitle: 'مين بياكل الميزانية',
    costLede: '{total}% من ميزانية النهاردة متوزعة على {n} وكلاء',
    costTop: 'أغلى وكيل: {name} · {share}%',
    costEmpty: 'مفيش أرقام تكلفة في آخر تحديث.',
    costShare: '{share}% من التكلفة',
    costModelSmart: 'ذكي',
    costModelFast: 'سريع',
    costLast: 'آخر نشاط',
    subCollector: '{n} حدث من أدوات تانية',
    collectorTitle: 'المُجمِّع',
    collectorLede: 'أي أداة تقدر تبعت سطر هنا بأمر واحد. من غير صيغة خاصة ولا SDK.',
    collectorHow: 'الأمر ده يبعت حدث واحد:',
    collectorEmpty: 'مفيش حاجة وصلت من المُجمِّع لسه.',
    collectorPosted: 'وصل',
    themeLabel: 'الشكل',
    theme: { retro: 'ورقي', graphite: 'فحمي', spruce: 'أخضر' },
    needsYou: 'محتاجينك',
    byState: 'حسب الحالة',
    usage: 'الاستخدام',
    noUsage: 'مفيش رقم استخدام في آخر تحديث.',
    emptySub: 'هيظهر هنا أول ما الوكيل يبعت تحديث.',
    loadingLine: 'بنجيب آخر تحديث…',
    noUsageStreams: 'مفيش تفصيل لكل خط.',
    usageUsed: 'مستخدم',
    usageLeft: 'فاضل',
    usageDayLeft: 'فاضل من اليوم',
    usageLeftOfDay: 'فاضل',
    commits: 'الكوميتس',
    usageReadAt: 'آخر قراءة {time}',
    usageEnds: 'ينتهي {time}',
    usageStale: 'الرقم قديم: آخر تحديث {when}.',
    asOf: 'حتى {when}',
    prs: 'البول ريكوستس',
    prCounts: '{open} مفتوح · {merged} مدموج',
    prOpen: 'مفتوح',
    prDraft: 'مسودة',
    noOpenPrs: 'مفيش بول ريكوستس مفتوحة.',
    openStreams: 'كل الخطوط',
    openActivity: 'كل الحركة',
    emptyNeeds: 'مفيش حاجة مستنية منك دلوقتي.',
    grpUpdates: '{n} تحديث',
    grpCount: '{n}',
    signalPeak: '{total} تحديث · أعلى {peak} الساعة {at}',
    unitHours: '{n}س',
    kind: { stream: 'خط', todo: 'تاسك', command: 'أمر', fix: 'إصلاح', merge: 'ميرج', deploy: 'نشر', test: 'اختبار', doc: 'توثيق', report: 'تحديث' },
    today: 'النهاردة',
    yesterday: 'امبارح',
    col: {
      stream: 'الخط',
      streams: 'خطوط',
      used: 'مستخدم',
      units: 'وحدات',
      updated: 'آخر تحديث',
      pr: 'بول ريكوست',
      lastWord: 'آخر كلمة',
      lastActive: 'آخر نشاط',
      updates: 'تحديثات',
      links: 'لينكات',
      action: 'تحكم',
      age: 'العمر',
      task: 'التاسك',
      owner: 'صاحبه',
      command: 'الأمر',
      state: 'الحالة',
      queued: 'اتطلب',
      outcome: 'النتيجة',
      time: 'الوقت',
      who: 'مين',
      what: 'إيه',
      repo: 'ريبو',
      sha: 'كوميت',
      commit: 'الرسالة',
      when: 'إمتى',
    },
    title: 'إيه اللي بيحصل دلوقتي',
    hero: '{streams} خطوط شغل · {working} شغالين · {waiting} مستنيين منك قرار',
    signal: 'نبض الشغل',
    signalHint: 'عدد التحديثات في كل ساعة',
    kpiWorking: 'شغالين',
    kpiWorkingSub: '{working} من {total} خطوط',
    kpiWaiting: 'مستنيينك',
    kpiWaitingSub: '{waiting} من {total} محتاجين قرار',
    kpiTodos: 'تاسكات مفتوحة',
    kpiTodosSub: '{mine} منهم عليك',
    kpiUpdates: 'تحديثات',
    kpiUpdatesSub: 'آخر {n} ساعة · أعلى {peak} في الساعة',
    kpiUpdatesSubEmpty: 'آخر {n} ساعة · مفيش تحديثات',
    streams: 'خطوط الشغل',
    streamsHint: 'الحالة وآخر كلمة عن كل خط',
    todos: 'تاسكات مفتوحة',
    activity: 'آخر الحركة',
    github: 'جيتهاب',
    githubHint: 'بيتقرأ لايف من GitHub',
    githubDemo: 'بيانات مثال',
    commandTitle: 'أوامر',
    commandHint: 'اكتب أمر وهيتنفذ مرة واحدة، والنتيجة هتظهر تحت',
    commandPlaceholder: 'مثال: refresh أو pause docs',
    commandSend: 'ابعت',
    queueEmpty: 'مفيش أوامر لسه.',
    refreshNow: 'حدّث البيانات',
    refreshing: 'بيسأل الوكيل…',
    refreshDone: 'وصلت بيانات جديدة',
    refreshNoAnswer: 'مفيش رد من الوكيل لحد دلوقتي',
    refreshNoRunner: 'مفيش runner شغال، عشان كده مش هيوصل تحديث',
    confirm: 'تأكيد',
    cancel: 'إلغاء',
    needsConfirm: 'الأمر ده ممكن يغيّر حاجة مهمة. راجعه وبعدين أكّد.',
    pausedByYou: 'موقوف بأمرك',
    pause: 'إيقاف',
    resume: 'تشغيل',
    lastUpdate: 'آخر تحديث',
    liveNow: 'لايف',
    staleWarn: 'البيانات قديمة: آخر تحديث {when}. اللي تحت ده آخر حالة معروفة.',
    noData: 'مفيش بيانات لسه',
    noDataBody: 'الصفحة شغالة، بس مفيش تحديث وصلها. أول ما يوصل، الأرقام تظهر هنا.',
    offline: 'السيرفر مش متاح',
    logout: 'خروج',
    refreshIn: 'تحديث بعد',
    provenance: 'كل رقم هنا جاي من سجل الوكيل نفسه، مش تقدير. لو التحديث وقف، الصفحة هتقولك.',
    noStreams: 'مفيش خطوط شغل في آخر تحديث.',
    noTodos: 'مفيش تاسكات مفتوحة.',
    noActivity: 'مفيش حركة مسجّلة.',
    noGithub: 'بيانات جيتهاب مش متاحة دلوقتي.',
    lastActive: 'آخر نشاط',
    updatesChip: '{n} تحديث',
    openPrs: '{n} PR مفتوح',
    you: 'أنت',
    agentOwner: 'الوكيل',
    sentToAgent: 'راح للوكيل',
    cmd: {
      needs_confirmation: 'مستني تأكيدك',
      received: 'وصل',
      running: 'بيتنفذ',
      done: 'خلص',
      failed: 'فشل',
      routed: 'راح للوكيل',
      refused: 'مرفوض',
      canceled: 'ملغي',
    },
    states: { working: 'شغال دلوقتي', waiting: 'مستني قرار', quiet: 'ساكت', stopped: 'متوقف' },
    quietFor: 'ساكت من {value}',
    ago: 'قبل {value}',
    now: 'دلوقتي',
    units: {
      second: ['ثانية', 'ثانيتين', 'ثواني', 'ثانية'],
      minute: ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'],
      hour: ['ساعة', 'ساعتين', 'ساعات', 'ساعة'],
      day: ['يوم', 'يومين', 'أيام', 'يوم'],
    },
    loginTitle: 'Instinct Dashboard',
    loginBody: 'الصفحة دي فيها شغل ومحادثات خاصة. اكتب الباسورد مرة واحدة وهتفضل داخلة على الجهاز ده.',
    loginLabel: 'الباسورد',
    loginButton: 'دخول',
    loginWrong: 'الباسورد غلط',
    loginThrottled: 'محاولات كتير، استنى شوية وجرب تاني',
    loginOffline: 'مش قادر أوصل للسيرفر',
  },
  en: {
    dir: 'ltr',
    brand: 'Instinct Dashboard',
    nav: {
      tabOverview: 'Overview',
      tabStreams: 'Streams',
      tabTodos: 'Todos',
      tabCommands: 'Commands',
      tabActivity: 'Activity',
      tabMorning: 'Morning',
      tabCost: 'Cost',
      tabCollector: 'Feed',
      overview: 'Overview',
      streams: 'Work streams',
      todos: 'Todos',
      commands: 'Commands',
      activity: 'Activity',
      morning: 'Morning',
      cost: 'Cost',
      collector: 'Collector',
    },
    subOverview: '{streams} streams · {working} working · {waiting} waiting on you',
    subStreams: '{n} streams · grouped by state',
    subTodos: '{n} open · oldest first',
    subCommands: '{n} in the queue',
    subActivity: '{n} events · newest first',
    subMorning: '{n} lines · {agents} agents',
    morningTitle: 'While you slept',
    morningLede: '{agents} agents did {n} things in {hours} hours',
    morningLedeShort: '{agents} agents did {n} things in under an hour',
    morningWindow: '{from} to {to}',
    morningNone: 'Nothing recorded in this window.',
    morningEmpty: 'No morning report in the latest push.',
    subCost: '{n} agents · {total}% of today\'s budget',
    costTitle: 'Who eats the budget',
    costLede: '{total}% of today\'s budget across {n} agents',
    costTop: 'Top spender: {name} · {share}%',
    costEmpty: 'No cost figures in the latest push.',
    costShare: '{share}% of spend',
    costModelSmart: 'smart',
    costModelFast: 'fast',
    costLast: 'last active',
    subCollector: '{n} events from other tools',
    collectorTitle: 'Collector',
    collectorLede: 'Any tool can post a line here with one command. No schema of its own, no SDK.',
    collectorHow: 'This sends one event:',
    collectorEmpty: 'Nothing has arrived from the collector yet.',
    collectorPosted: 'arrived',
    themeLabel: 'Theme',
    theme: { retro: 'Paper', graphite: 'Graphite', spruce: 'Spruce' },
    needsYou: 'Needs you',
    byState: 'By state',
    usage: 'Usage',
    noUsage: 'No usage figure in the last update.',
    emptySub: 'It appears here as soon as the agent pushes an update.',
    loadingLine: 'Reading the latest update…',
    noUsageStreams: 'No per-stream breakdown.',
    usageUsed: 'used',
    usageLeft: 'left',
    usageDayLeft: 'left in the day',
    usageLeftOfDay: 'left',
    commits: 'Commits',
    usageReadAt: 'as of {time}',
    usageEnds: 'ends {time}',
    usageStale: 'Stale: last updated {when}.',
    asOf: 'as of {when}',
    prs: 'Pull requests',
    prCounts: '{open} open · {merged} merged',
    prOpen: 'open',
    prDraft: 'draft',
    noOpenPrs: 'No open pull requests.',
    openStreams: 'All streams',
    openActivity: 'All activity',
    emptyNeeds: 'Nothing is waiting on you.',
    grpUpdates: '{n} updates',
    grpCount: '{n}',
    signalPeak: '{total} updates · peak {peak} at {at}',
    unitHours: '{n}h',
    kind: { stream: 'stream', todo: 'todo', command: 'command', fix: 'Fix', merge: 'Merge', deploy: 'Deploy', test: 'Test', doc: 'Docs', report: 'Update' },
    today: 'Today',
    yesterday: 'Yesterday',
    col: {
      stream: 'Stream',
      streams: 'Streams',
      used: 'Used',
      units: 'Units',
      updated: 'Updated',
      pr: 'Pull request',
      lastWord: 'Last word',
      lastActive: 'Last active',
      updates: 'Updates',
      links: 'Links',
      action: 'Action',
      age: 'Age',
      task: 'Task',
      owner: 'Owner',
      command: 'Command',
      state: 'State',
      queued: 'Queued',
      outcome: 'Outcome',
      time: 'Time',
      who: 'Who',
      what: 'What',
      repo: 'Repo',
      sha: 'Commit',
      commit: 'Message',
      when: 'When',
    },
    title: 'What is happening right now',
    hero: '{streams} streams · {working} working · {waiting} waiting on you',
    signal: 'Work signal',
    signalHint: 'updates per hour',
    kpiWorking: 'Working',
    kpiWorkingSub: '{working} of {total} streams',
    kpiWaiting: 'Waiting on you',
    kpiWaitingSub: '{waiting} of {total} need a decision',
    kpiTodos: 'Open todos',
    kpiTodosSub: '{mine} waiting on you',
    kpiUpdates: 'Updates',
    kpiUpdatesSub: 'last {n}h · peak {peak}/h',
    kpiUpdatesSubEmpty: 'last {n}h · no updates',
    streams: 'Work streams',
    streamsHint: 'state and the last word on each',
    todos: 'Open todos',
    activity: 'Recent activity',
    github: 'GitHub',
    githubHint: 'read live from GitHub',
    githubDemo: 'example data',
    commandTitle: 'Commands',
    commandHint: 'type one, it runs once, and the outcome shows below',
    commandPlaceholder: 'e.g. refresh, or pause docs',
    commandSend: 'Send',
    queueEmpty: 'No commands yet.',
    refreshNow: 'Refresh data',
    refreshing: 'asking the agent…',
    refreshDone: 'new data arrived',
    refreshNoAnswer: 'no answer from the agent yet',
    refreshNoRunner: 'no runner is listening, so nothing will arrive',
    confirm: 'Confirm',
    cancel: 'Cancel',
    needsConfirm: 'This one could change something that matters. Check it, then confirm.',
    pausedByYou: 'paused by you',
    pause: 'Pause',
    resume: 'Resume',
    lastUpdate: 'Last update',
    liveNow: 'live',
    staleWarn: 'Stale: the last update arrived {when}. What is below is the last known state.',
    noData: 'No data yet',
    noDataBody: 'The page is up, but no update has reached it. Numbers appear as soon as one does.',
    offline: 'Server unreachable',
    logout: 'Sign out',
    refreshIn: 'refresh in',
    provenance: 'Every number here comes from the agent’s own record, not an estimate. If the push stops, the page says so.',
    noStreams: 'No work streams in the last update.',
    noTodos: 'No open todos.',
    noActivity: 'No activity recorded.',
    noGithub: 'GitHub data is unavailable right now.',
    lastActive: 'last active',
    updatesChip: '{n} updates',
    openPrs: '{n} open PRs',
    you: 'you',
    agentOwner: 'agent',
    sentToAgent: 'handed to the agent',
    cmd: {
      needs_confirmation: 'confirm first',
      received: 'received',
      running: 'running',
      done: 'done',
      failed: 'failed',
      routed: 'handed to the agent',
      refused: 'refused',
      canceled: 'canceled',
    },
    states: { working: 'working now', waiting: 'waiting on a decision', quiet: 'quiet', stopped: 'stopped' },
    quietFor: 'quiet for {value}',
    ago: '{value} ago',
    now: 'just now',
    units: {
      second: ['second', 'seconds', 'seconds', 'seconds'],
      minute: ['minute', 'minutes', 'minutes', 'minutes'],
      hour: ['hour', 'hours', 'hours', 'hours'],
      day: ['day', 'days', 'days', 'days'],
    },
    loginTitle: 'Instinct Dashboard',
    loginBody: 'This page holds private work and conversations. Enter the password once and this device stays signed in.',
    loginLabel: 'Password',
    loginButton: 'Sign in',
    loginWrong: 'Wrong password',
    loginThrottled: 'Too many attempts, wait a few minutes',
    loginOffline: 'Cannot reach the server',
  },
};

const LANG_KEY = 'dash.lang';
let lang: Lang = 'ar';

function isLang(value: string | null | undefined): value is Lang {
  return value === 'ar' || value === 'en';
}

export function detectLang(): Lang {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (isLang(fromUrl)) return fromUrl;
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(LANG_KEY);
  } catch {
    stored = null;
  }
  if (isLang(stored)) return stored;
  const nav = (navigator.language || 'ar').slice(0, 2).toLowerCase();
  return isLang(nav) ? nav : 'ar';
}

function lookup(table: Dict, key: string): unknown {
  return key.split('.').reduce<unknown>((acc, part) => {
    if (acc === null || acc === undefined || typeof acc !== 'object') return undefined;
    return (acc as Dict)[part];
  }, table);
}

export function t(key: string, vars?: Record<string, string | number>): string {
  const table = DICT[lang] ?? DICT.en;
  let value = lookup(table, key);
  if (value === null || value === undefined) value = lookup(DICT.en, key);
  if (typeof value !== 'string') return value === null || value === undefined ? key : String(value);
  return value.replace(/\{(\w+)\}/g, (_, name: string) => (vars && vars[name] !== null && vars[name] !== undefined ? String(vars[name]) : ''));
}

export function pluralUnit(unit: string, n: number): string {
  // the unit table has to come from the active language, not from Arabic always
  const active = (DICT[lang].units ?? DICT.en.units) as Dict;
  const fallback = DICT.en.units as Dict;
  const table = ((active[unit] ?? fallback[unit]) ?? []) as readonly string[];
  if (lang === 'en') return n === 1 ? table[0] ?? '' : table[1] ?? '';
  if (n === 1) return table[0] ?? '';
  if (n === 2) return table[1] ?? '';
  if (n >= 3 && n <= 10) return table[2] ?? '';
  return table[3] ?? '';
}

export interface Span {
  unit: 'second' | 'minute' | 'hour' | 'day';
  n: number;
}

export function span(seconds: number): Span {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return { unit: 'second', n: s };
  const m = Math.round(s / 60);
  if (m < 60) return { unit: 'minute', n: m };
  const h = Math.round(m / 60);
  if (h < 24) return { unit: 'hour', n: h };
  return { unit: 'day', n: Math.round(h / 24) };
}

export function duration(seconds: number): string {
  const { unit, n } = span(seconds);
  if (unit === 'second' && n < 5) return t('now');
  return `${n} ${pluralUnit(unit, n)}`;
}

export function agoFromSeconds(seconds: number): string {
  const { unit, n } = span(seconds);
  if (unit === 'second' && n < 5) return t('now');
  return t('ago', { value: `${n} ${pluralUnit(unit, n)}` });
}

export function agoFromIso(iso?: string | null): string {
  if (!iso) return '';
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return '';
  return agoFromSeconds((Date.now() - then) / 1000);
}

export function applyStaticText(root: ParentNode = document): void {
  root.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n');
    if (key) node.textContent = t(key);
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
    const key = node.getAttribute('data-i18n-placeholder');
    if (key) node.setAttribute('placeholder', t(key));
  });
}

export function setLang(next: string, root: ParentNode = document): Lang {
  lang = isLang(next) ? next : 'en';
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    /* private mode */
  }
  const html = document.documentElement;
  html.lang = lang;
  html.dir = String(DICT[lang].dir ?? 'rtl');
  applyStaticText(root);
  root.querySelectorAll('[data-theme-set]').forEach((btn) => {
    const label = btn.querySelector('.sw-name');
    const text = label?.textContent?.trim();
    if (text) btn.setAttribute('aria-label', text);
  });
  root.querySelectorAll('[data-lang-switch]').forEach((btn) => {
    btn.textContent = lang === 'ar' ? 'EN' : 'AR';
    btn.setAttribute('aria-label', lang === 'ar' ? 'Switch to English' : 'التبديل للعربية');
  });
  return lang;
}

export function getLang(): Lang {
  return lang;
}

export { DICT };
