/*
 * 밑줄 – 화면 글의 언어 (한국어 · 영어)
 *
 * 규칙: 기기(브라우저)의 기본 언어가 한국어면 한국어, 아니면 영어. 설정에서 한국어 · English 로 못 박을 수 있다.
 *   기기의 기본 언어 = 확장 프로그램에서는 크롬이 보이는 언어(맥의 기본 언어를 따른다 — 확장 프로그램의 이름 · 단축키 설명도 같은 언어다),
 *   웹에서는 브라우저가 날짜를 적는 언어(크롬은 보이는 언어, 사파리는 기기의 첫째 언어). 크롬의 "선호 언어 목록"의 차례가 아니다.
 *
 * 코드는 한국어 글을 그대로 적고 TR 로 감싼다 — 한국어 글이 곧 열쇠다.
 *     TR('로그인')                    → 'Log in'
 *     TR`카드 ${n}개`                 → 열쇠 '카드 {0}개' → '{0} {0|card|cards}' → '3 cards'
 *     TR.c('brand', '밑줄')           → 같은 글이 자리에 따라 다르게 옮겨질 때 (열쇠 'brand\u0004밑줄')
 *     TR.rich('가입하면 {0}에 동의합니다', node)  → [글, node, 글] (글 사이에 화면 요소가 낄 때)
 * 옮긴 글의 표는 tools/i18n.js 가 i18n/en.json 에서 만든다 (lib/i18n-en.js …). 표에 없는 글은 한국어 그대로 나온다.
 * 모아 받기는 제 묶음의 표를 따로 가진다 — i18n.scope('saver') 가 주는 TR 은 그 표를 먼저 보고, 없으면 밑줄의 표를 본다
 * (같은 한국어 글이 두 곳에서 다르게 옮겨져도 서로 덮지 않는다).
 *
 * 언어를 정하는 차례: ① 못 박은 값(검사 · MITJUL_CONFIG.lang) ② 설정에서 고른 값 ③ 기기의 첫째 언어.
 *   'ko'  한국어 (모아 받기의 "~해요" 글은 표 ko 로 "~합니다" 로 맞춘다)
 *   'en'  영어
 *   'raw' 코드에 적힌 그대로 (모아 받기의 검사가 쓴다)
 */
(function (root) {
  'use strict';
  const Mitjul = (root.Mitjul = root.Mitjul || {});
  if (Mitjul.i18n) return;   // 한 페이지에 두 번 실릴 수 있다 (내용 스크립트 묶음이 둘)

  const KEY = 'mjLang';
  const tables = { en: Object.create(null), ko: Object.create(null), raw: null };
  const scoped = Object.create(null);   // 묶음 이름 → { en: {…}, ko: {…} }
  const scopeOf = (name) => scoped[name] || (scoped[name] = { en: Object.create(null), ko: Object.create(null), TR: null });
  const html = { en: Object.create(null), ko: Object.create(null) };
  const hasDom = typeof document !== 'undefined';
  const ext = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id ? chrome : null;

  // 브라우저 이름: 글은 모두 "크롬"으로 적혀 있다 → 엣지에서는 "엣지"로 바꿔 보여 준다 (주소 chrome:// 도 edge:// 로).
  // 여러 브라우저를 나란히 적은 글("크롬 · 엣지 · …")과 "Chrome Web Store" 는 그대로 둔다.
  const EDGE = (() => {
    try {
      const nav = root.navigator;
      if (!nav) return false;
      const brands = nav.userAgentData && nav.userAgentData.brands;
      if (brands && Array.prototype.some.call(brands, (b) => /Microsoft Edge/i.test(String(b && b.brand)))) return true;
      return /\bEdg\//.test(String(nav.userAgent || ''));
    } catch (e) { return false; }
  })();
  const NAMED = /크롬|[Cc]hrome|구글|Google's/;
  const JOSA = { 이: '가', 은: '는', 을: '를', 과: '와', 으로: '로' };   // 받침이 없는 이름 뒤에서 달라지는 조사
  const brand = EDGE
    ? (s) => (typeof s === 'string' && NAMED.test(s)
      ? s.replace(/크롬(으로|[이은을과])?(?! ·)/g, (m, j) => '엣지' + (j ? JOSA[j] : '')).replace(/chrome:\/\//g, 'edge://').replace(/\bChrome\b(?! ·|, Edge| and Edge| Web Store)/g, 'Edge')
        .replace(/구글/g, '마이크로소프트').replace(/Google's (servers|speech recognition)/g, 'Microsoft\'s $1')   // 받아 적기: 엣지의 말 인식 서비스는 마이크로소프트의 것이다 (한글 "구글"은 그 글에만 나온다)
      : s)
    : (s) => s;

  /** 기기(브라우저)의 기본 언어: 'en-NZ' · 'ko' … (못 읽으면 '') */
  function device() {
    // 확장 프로그램: 크롬이 보이는 언어 (_locales 의 글 — 확장 프로그램의 이름 · 단축키 설명 — 도 이 언어를 따른다)
    try { if (ext && ext.i18n && typeof ext.i18n.getUILanguage === 'function') { const v = ext.i18n.getUILanguage(); if (v) return String(v); } } catch (e) { /* ignore */ }
    // 웹: 브라우저가 날짜를 적는 언어 (크롬은 보이는 언어 = 맥의 기본 언어, 사파리는 기기의 첫째 언어)
    try { const v = new root.Intl.DateTimeFormat().resolvedOptions().locale; if (v) return String(v); } catch (e) { /* ignore */ }
    try { const nav = root.navigator; return String((nav && ((nav.languages && nav.languages[0]) || nav.language)) || ''); } catch (e) { return ''; }
  }
  /** 기기의 기본 언어로 정한 값 */
  function auto() {
    try {
      // Node(검사 · 도구)에는 화면이 없다 — 한국어
      if (!root.navigator || (!hasDom && typeof root.importScripts !== 'function')) return 'ko';
      return /^ko\b/i.test(device()) ? 'ko' : 'en';
    } catch (e) { return 'ko'; }
  }
  const valid = (v) => v === 'ko' || v === 'en' || v === 'raw';
  let pinned = null;                 // 못 박은 값 (검사 · 설정 파일)
  let chosen = null;                 // 설정에서 고른 값 ('ko' · 'en'), 없으면 null = 자동
  try { const c = root.MITJUL_CONFIG; if (c && valid(c.lang)) pinned = c.lang; } catch (e) { /* ignore */ }
  try { const v = root.localStorage && root.localStorage.getItem(KEY); if (valid(v)) chosen = v; } catch (e) { /* 내용 스크립트 · 배경 일꾼에는 없거나 사이트의 것이다 */ }
  // 확장 프로그램의 내용 스크립트에서 localStorage 는 그 사이트의 것이다 — 믿지 않는다
  if (ext && hasDom && root.location && root.location.protocol !== 'chrome-extension:') chosen = null;
  let lang = pinned || chosen || auto();
  const listeners = [];
  // 확장 프로그램: 고른 값은 chrome.storage.local 에 있다 (팝업 · 앱 · 설정 화면 · 내용 스크립트 · 배경 일꾼이 함께 본다)
  // 내용 스크립트는 고른 값을 곧바로 알 수 없다(그 사이트의 localStorage 는 믿을 수 없다) → 읽을 때까지 화면 만들기를 미룬다 (wait)
  const contentScript = !!(ext && hasDom && root.location && root.location.protocol !== 'chrome-extension:');
  /** 우리 페이지의 <html lang> 을 지금 언어로 맞춘다 (화면 읽기 · 번역 제안이 이것을 본다). 내용 스크립트는 남의 페이지라 건드리지 않는다 */
  function mark() {
    try { if (hasDom && !contentScript && lang !== 'raw' && document.documentElement && document.documentElement.lang !== lang) document.documentElement.lang = lang; } catch (e) { /* ignore */ }
  }
  mark();

  function setLang(v) {
    const next = pinned || (valid(v) ? v : null) || auto();
    chosen = valid(v) ? v : null;
    if (next === lang) return;
    lang = next;
    mark();
    for (const fn of listeners.slice()) { try { fn(lang); } catch (e) { /* ignore */ } }
  }

  let settled = !contentScript;
  let ready = Promise.resolve();
  if (ext && ext.storage && ext.storage.local) {
    ready = new Promise((resolve) => {
      const done = () => { settled = true; resolve(); };
      try {
        ext.storage.local.get(KEY, (r) => { void ext.runtime.lastError; if (r && valid(r[KEY])) setLang(r[KEY]); done(); });
        setTimeout(done, 400);   // 대답이 안 와도 멈춰 있지 않는다
      } catch (e) { done(); }
    });
    try {
      ext.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[KEY]) setLang(ch[KEY].newValue); });
    } catch (e) { /* ignore */ }
  }

  // 태그 달린 틀의 열쇠: '카드 {0}개'. 같은 자리의 strings 는 늘 같은 배열이라 한 번만 만든다
  const keys = new WeakMap();
  function keyOf(strings) {
    let k = keys.get(strings);
    if (k === undefined) {
      k = strings[0];
      for (let i = 1; i < strings.length; i++) k += '{' + (i - 1) + '}' + strings[i];
      keys.set(strings, k);
    }
    return k;
  }
  /** 옮긴 글의 {0} 자리에 값을 넣는다. {0|card|cards} 는 값이 1 이면 앞, 아니면 뒤 */
  function fill(tpl, vals) {
    return tpl.replace(/\{(\d+)(?:\|([^{}|]*)\|([^{}|]*))?\}/g, (m, i, one, many) => {
      if (i >= vals.length) return m;
      if (one !== undefined) return Number(vals[i]) === 1 ? one : many;
      return String(vals[i]);
    });
  }
  /** 표에서 찾는다: 묶음의 표 → 밑줄의 표. 없으면 undefined */
  function find(k, sc) {
    if (sc) { const t = sc[lang]; if (t) { const hit = t[k]; if (hit !== undefined) return hit; } }
    const tbl = tables[lang];
    return tbl ? tbl[k] : undefined;
  }
  /** 묶음 하나의 TR 을 만든다 (sc 가 없으면 밑줄의 것) */
  function make(sc) {
    const look = (k) => { const hit = find(k, sc); return brand(hit === undefined ? k : hit); };
    function TR(s) {
      if (typeof s === 'string') return look(s);
      const vals = Array.prototype.slice.call(arguments, 1);
      return fill(look(keyOf(s)), vals);
    }
    /** 같은 글이 자리에 따라 다르게 옮겨질 때: 표의 열쇠는 '자리\u0004글'. 뒤에 값을 주면 {0} 자리에 넣는다 — TR.c('book', '{0}권', n) */
    TR.c = function (ctx, s) {
      const vals = Array.prototype.slice.call(arguments, 2);
      let hit = brand(find(ctx + '\u0004' + s, sc));
      if (hit === undefined) hit = look(s);
      return vals.length ? fill(hit, vals) : hit;
    };
    /** 틀과 값이 따로 올 때 (맥의 킨들 도우미가 보낸 글): TR.f('파일이 너무 커요. ({0})', ['552']) */
    TR.f = function (s, vals) { return fill(look(String(s)), vals || []); };
    /** 옮기지 않고 열쇠로만 알려 둔다 (도구가 표에 넣게) */
    TR.k = function (s) { return s; };
    /** 글 사이에 화면 요소가 낄 때: '가입하면 {0}에 동의합니다' + 요소 → [글, 요소, 글] (빈 글은 뺀다). {0|card|cards} 도 된다 */
    TR.rich = function (s) {
      const vals = Array.prototype.slice.call(arguments, 1);
      const out = [];
      let at = 0;
      const tpl = look(s);
      const text = (t) => { if (!t) return; if (typeof out[out.length - 1] === 'string') out[out.length - 1] += t; else out.push(t); };
      tpl.replace(/\{(\d+)(?:\|([^{}|]*)\|([^{}|]*))?\}/g, function (m, i, one, many, pos) {
        text(tpl.slice(at, pos));
        if (i >= vals.length) text(m);
        else if (one !== undefined) text(Number(vals[i]) === 1 ? one : many);
        else if (typeof vals[i] === 'string' || typeof vals[i] === 'number') text(String(vals[i]));
        else out.push(vals[i]);
        at = pos + m.length;
        return m;
      });
      text(tpl.slice(at));
      return out;
    };
    return TR;
  }
  const TR = make(null);

  /** 날짜 · 숫자를 적을 때의 지역 */
  function locale() {
    if (lang !== 'en') return 'ko-KR';
    try {
      const first = device().replace(/_/g, '-');
      return /^en\b/i.test(first) ? first : 'en-US';
    } catch (e) { return 'en-US'; }
  }

  /**
   * HTML 에 적혀 있는 글(data-i18n="이름")을 옮긴다. 속성은 data-i18n-attr="placeholder:이름,title:이름".
   * 표에 없는 이름은 그대로 둔다. 옮긴 글은 우리 표에서 온 것이라 innerHTML 로 넣는다 (사용자가 적은 글이 아니다).
   */
  function page(doc) {
    doc = doc || (hasDom ? document : null);
    if (!doc) return;
    if (lang === 'raw') return;   // 적힌 그대로
    const tbl = html[lang] || {};
    if (lang === 'en') doc.documentElement.lang = 'en';
    if (!html[lang] && !EDGE) return;
    for (const el of doc.querySelectorAll('[data-i18n]')) {
      const v = tbl[el.getAttribute('data-i18n')];
      if (v !== undefined) el.innerHTML = brand(v);
      else if (EDGE && NAMED.test(el.innerHTML)) el.innerHTML = brand(el.innerHTML);   // 표에 없는 글(적힌 그대로 쓰는 한국어)도 브라우저 이름은 맞춘다
    }
    for (const el of doc.querySelectorAll('[data-i18n-attr]')) {
      for (const pair of el.getAttribute('data-i18n-attr').split(',')) {
        const [attr, name] = pair.split(':').map((x) => x.trim());
        const v = tbl[name];
        if (attr && v !== undefined) el.setAttribute(attr, brand(v));
        else if (attr && EDGE && NAMED.test(el.getAttribute(attr) || '')) el.setAttribute(attr, brand(el.getAttribute(attr)));
      }
    }
  }

  Mitjul.TR = TR;
  Mitjul.i18n = {
    TR,
    /** 지금 언어: 'ko' · 'en' · 'raw' */
    get lang() { return lang; },
    /** 지금 브라우저: 'edge' · 'chrome' (크롬과 그 밖의 크로미움 브라우저) — 글 속의 브라우저 이름이 이것을 따른다 */
    browser: EDGE ? 'edge' : 'chrome',
    /** 글 속의 "크롬"을 지금 브라우저의 이름으로 (TR 을 거치지 않는 글에 쓴다) */
    brand,
    /** 영어인가 */
    get en() { return lang === 'en'; },
    /** 설정에서 고른 값: 'ko' · 'en' · '' (자동) */
    get choice() { return chosen || ''; },
    /** 기기의 언어로 정해지는 값 */
    auto,
    /** 기기(브라우저)의 기본 언어 그대로: 'en-NZ' · 'ko' … */
    device,
    locale,
    page,
    /** 확장 프로그램에서: 저장된 고른 값을 읽고 나면 풀린다 (그 전에는 기기의 언어) */
    ready,
    /** 언어가 정해진 뒤에 fn 을 돌린다: 웹 · 확장 프로그램의 화면에서는 곧바로, 내용 스크립트에서는 고른 값을 읽은 뒤에 */
    wait(fn) { if (settled) fn(); else ready.then(fn); },
    /** 옮긴 글의 표를 더한다: add('en', { '로그인': 'Log in' }). 셋째 값은 묶음 이름 — add('en', {…}, 'saver') */
    add(code, map, scope) { const t = scope ? scopeOf(scope)[code] : tables[code]; if (t && map) for (const k in map) t[k] = map[k]; },
    /** 묶음의 TR: 그 묶음의 표를 먼저 보고, 없으면 밑줄의 표를 본다 */
    scope(name) { const sc = scopeOf(name); return sc.TR || (sc.TR = make(sc)); },
    /** HTML 글의 표를 더한다: addHtml('en', { 'opt.sub': 'Send to Kindle' }) */
    addHtml(code, map) { const t = html[code]; if (t && map) for (const k in map) t[k] = map[k]; },
    /** 설정에서 고른다: 'ko' · 'en' · '' (자동). 저장하고, 듣는 쪽에 알린다 */
    choose(v) {
      const val = valid(v) && v !== 'raw' ? v : '';
      try { if (root.localStorage && !(ext && root.location && root.location.protocol !== 'chrome-extension:')) { if (val) root.localStorage.setItem(KEY, val); else root.localStorage.removeItem(KEY); } } catch (e) { /* ignore */ }
      try { if (ext && ext.storage && ext.storage.local) { if (val) ext.storage.local.set({ [KEY]: val }); else ext.storage.local.remove(KEY); } } catch (e) { /* ignore */ }
      setLang(val);
    },
    /** 검사가 쓴다: 언어를 못 박는다 (설정 · 기기의 언어보다 앞선다) */
    pin(v) { pinned = valid(v) ? v : null; const next = pinned || chosen || auto(); if (next !== lang) { lang = next; mark(); for (const fn of listeners.slice()) { try { fn(lang); } catch (e) { /* ignore */ } } } },
    /** 언어가 바뀌면 부른다 */
    onChange(fn) { listeners.push(fn); },
    /** 표에 글이 있는가 (도구 · 검사) */
    has(code, k, scope) { const t = scope ? scopeOf(scope)[code] : tables[code]; return !!t && t[k] !== undefined; },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Mitjul.i18n;
})(typeof globalThis !== 'undefined' ? globalThis : this);
