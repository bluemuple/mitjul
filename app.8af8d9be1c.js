/* lib/i18n.js */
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
;
/* lib/i18n-en.js */
/* 밑줄 – 영어 글 — tools/i18n.js build 가 만든 파일입니다. 고치려면 i18n/en.json 을 고치고 다시 만드세요. */
(function (root) {
  'use strict';
  var i = root.Mitjul && root.Mitjul.i18n;
  if (!i) return;
  i.add("en", {"  {0} 누른 채 문장을 끌어 보세요":"  Hold {0} and drag over a passage","  문장을 끌어서 고르세요":"  Drag to select a passage"," (간격 2배)":" (interval ×2)"," (간격 절반)":" (half the interval)"," (웨일은 whale://extensions · 브레이브는 brave://extensions)":" (Whale: whale://extensions · Brave: brave://extensions)"," · {0}장 놓음":" · {0} placed"," · 간격 ×{0}":" · pace ×{0}"," · 목록에 없던 {0}권 더 찾음":" · found {0} more that were not on the list"," · 못 올린 소리 {0}":" · {0} audio not uploaded"," · 새 책·글 {0}편":" · {0} new {0|title|titles}"," · 서재 전체 확인":" · checking the whole library"," · 소리 {0}":" · audio {0}"," · 소리 없음":" · no audio"," · 이미 있던 것 {0}장":" · {0} already there"," · 퀴즈 {0}개 가운데 {1}개 정답":" · {1} of {0} {0|quiz|quizzes} correct"," — Export → CSV 로 받은 파일. 메모와 태그도 함께 옵니다.":" — the file you get from Export → CSV. Notes and tags come along."," — “내보내기 › 백업”으로 받은 JSON 파일. 더 나중에 고친 것만 덮습니다.":" — the JSON file from “Export › Backup”. Only newer edits overwrite what you have."," — 로그인하지 않아도 이 기기에서 계속 볼 수 있습니다.":" — you can keep using them on this device without logging in."," — 이 기기를 비우고 새 계정의 카드를 내려받습니다. 다른 사람이 쓰던 컴퓨터라면 이쪽입니다.":" — empties this device and downloads the new account's cards. Choose this if someone else used this computer."," — 이 기기를 비웁니다. 서버의 카드는 그대로이고, 다시 로그인하면 내려받습니다. 함께 쓰는 컴퓨터라면 이쪽입니다.":" — empties this device. Your cards stay on the server and come back when you log in again. Choose this on a shared computer."," — 이 기기의 카드를 새 계정에 올려 합칩니다. 둘 다 내 계정일 때만 고르세요.":" — uploads this device's cards and merges them into the new account. Choose this only if both accounts are yours."," — 킨들 기기를 USB 로 연결하면 documents 폴더 안에 있습니다.":" — it is in the documents folder when you connect the Kindle by USB."," 다음부터 밑줄의 “킨들에서 열기”는 이 책을 곧바로 킨들 앱으로 넘깁니다.":" From now on, Mitjul's “Open in Kindle” hands this book straight to the Kindle app."," 로그인하지 않은 상태라서 어디에도 남지 않습니다.":" You are not logged in, so they will not be kept anywhere."," 밑줄 친 자리: {0}":" Highlighted at: {0}"," 밑줄 친 자리: {0}.":" Highlighted at: {0}."," 아직 서버에 올리지 않은 변경 {0}개는 영영 사라집니다.":" {0} {0|change|changes} not yet uploaded to the server will be lost for good."," 앱의 검색 칸에서 책 제목으로 찾으세요.":" Find it by title in the app's search box."," 외 {0}":" and {0} more"," 이 기기에 든 카드 {0}장은 이 계정으로 올라갑니다.":" The {0} {0|card|cards} on this device will be uploaded to this account."," 이 기기에만 있는 소리 {0}개도 함께 사라집니다.":" {0} audio {0|clip|clips} that exist only on this device will be lost too."," 이 기기에서는 로그아웃됩니다.":" This device will be logged out."," 책 제목을 복사했습니다 — 앱의 검색 칸에 붙여 넣으세요 (⌘V).":" Book title copied — paste it into the app's search box (⌘V).","## 하이라이트":"## Highlights","(없음)":"(none)","**링크:** {0}":"**Links:** {0}","**메모:** {0}":"**Note:** {0}","**백링크:** {0}":"**Backlinks:** {0}","+ 태그":"+ Tag","+ 태그 달기":"+ Add tag","- 종류: {0}":"- Type: {0}","- 주소: {0}":"- Address: {0}","- 지은이: {0}":"- Author: {0}",".csv 받기":"Download .csv",".json 받기":"Download .json",".md 받기":"Download .md","0.1MB 미만":"under 0.1MB","100% 로":"Zoom to 100%","10분 뒤":"in 10 min","5장 더 보기":"5 more cards","CSV 고르기":"Choose CSV","CSV 에 줄이 없습니다":"The CSV has no rows","Gmail · 네이버 · 다음 · iCloud 같은 내 메일 주소와, 그 메일 서비스에서 만든 “앱 비밀번호”를 넣습니다. 비밀번호는 이 컴퓨터에만 저장됩니다.":"Enter your own e-mail address (Gmail, Naver, Daum, iCloud…) and an “app password” created at that mail service. The password is stored only on this computer.","How Spaced Repetition Works (예시)":"How Spaced Repetition Works (example)","JSON 고르기":"Choose JSON","Learning in Public — Episode 12 (예시)":"Learning in Public — Episode 12 (example)","MP3 가 아닌 파일은 올릴 수 없습니다":"Only MP3 files can be uploaded","Readwise CSV · 킨들 My Clippings.txt 를 가져옵니다":"Import a Readwise CSV or the Kindle's My Clippings.txt","Readwise CSV 가 아닌 것 같습니다 — \"Highlight\" 와 \"Book Title\" 열이 있어야 합니다":"This does not look like a Readwise CSV — it needs the \"Highlight\" and \"Book Title\" columns","Readwise · My Clippings 가져오기":"Import Readwise · My Clippings","Readwise 에서 옮겨 오기":"Move over from Readwise","Shift 를 누른 채 끌면 붙은 카드가 함께 움직입니다.":"Hold Shift while dragging to move the attached cards together.","Shortform · Medium · Substack 의 글을 파일(MD · PDF · EPUB …)로 받거나 킨들로 보냅니다.":"Download articles from Shortform · Medium · Substack as files (MD · PDF · EPUB …) or send them to your Kindle.","Shortform · Medium · Substack 의 글을 파일로 받거나 킨들로 보냅니다.":"Download articles from Shortform · Medium · Substack as files, or send them to your Kindle.","Shortform 에 로그인하고 책이나 기사를 엽니다.":"Log in to Shortform and open a book or an article.","Supabase 주소와 키가 아직 없습니다 — 설정 › 동기화에서 넣어 주세요":"The Supabase address and key are not set yet — enter them in Settings › Sync","The Daily 처럼 이름난 방송은 대부분 유튜브에도 올라옵니다. 저장 창의 “유튜브에서 이 회차 찾기”를 누르면 같은 회차를 바로 찾아 줍니다.":"Well-known shows such as The Daily are usually on YouTube too. “Find this episode on YouTube” in the save panel looks up the same episode for you.","The Forgetting Curve, Revisited (예시)":"The Forgetting Curve, Revisited (example)","Twinkl · Tāhūrangi · UC Learn 의 자료를 폴더별로 한꺼번에 받습니다.":"Download resources from Twinkl · Tāhūrangi · UC Learn all at once, folder by folder.","Twinkl · Tāhūrangi · UC Learn 의 자료를 한꺼번에 받습니다.":"Download resources from Twinkl · Tāhūrangi · UC Learn all at once.","Twinkl 에 로그인하고 자료 목록(주제 · 검색 결과) 화면을 엽니다.":"Log in to Twinkl and open a resource list (a topic or search results).","Twinkl 은 자료 설명을 PDF 첫 쪽에 넣습니다":"For Twinkl, the resource description goes on the first page of the PDF","act\u0004퀴즈":"Quiz","article\u0004{0}편":"{0} {0|article|articles}","brand\u0004밑줄":"Mitjul","check\u0004확인":"Check","go\u0004이어서 하기":"Continue","many\u0004글":"Articles","many\u0004영상":"Videos","many\u0004책":"Books","many\u0004팟캐스트":"Podcasts","one\u0004링크":"Link","one\u0004백링크":"Backlink","one\u0004카드":"Card","podcast\u0004{0}편":"{0} {0|podcast|podcasts}","tag\u0004연결":"links","twinkl.co.nz · twinkl.com · twinkl.co.uk · twinkl.com.au 에서 됩니다.":"Works on twinkl.co.nz · twinkl.com · twinkl.co.uk · twinkl.com.au.","txt 고르기":"Choose txt","video\u0004{0}편":"{0} {0|video|videos}","view\u0004밑줄":"Highlights","{0} / {1}권{2}{3}":"{0} / {1} books{2}{3}","{0} · {1}번 봄":"{0} · seen {1} {1|time|times}","{0} · {1}장":"{0} · {1} {1|card|cards}","{0} · 퀴즈 {1} · 읽기 {2}":"{0} · quizzes {1} · reading {2}","{0} – 밑줄":"{0} – Mitjul","{0} — 이 페이지에서 받을 수 있습니다":"{0} — you can download from this page","{0} 가져옵니다. 빠진 책이 있으면 “서재 전체 다시 확인”을 누르세요.":"Imports {0}. If a book is missing, press “Re-check the whole library”.","{0} 누른 채 끌 때만":"Only while holding {0}","{0} 되새김 시각":"Time of the {0} round","{0} 말 꾸러미를 받았습니다":"Downloaded the {0} language pack","{0} 메일의 링크를 눌러 주세요":"Open the link in the e-mail sent to {0}","{0} 복사":"Copy {0}","{0} 빈칸 풀기":"Unhide {0}","{0} 설명":"About {0}","{0} 에서 로그아웃합니다. 이 기기에 든 카드 {1}장은 어떻게 할까요?":"Logging out of {0}. What should happen to the {1} {1|card|cards} on this device?","{0} 에서 밑줄 카드의 “다시 로드”를 누르고, 열어 둔 탭을 새로 고칩니다. 카드와 로그인은 그대로 남습니다.":"At {0}, press “Reload” on the Mitjul card and refresh your open tabs. Your cards and sign-in stay as they are.","{0} 에서 밑줄 카드의 새로 고침(↻)을 누르고, 열어 둔 탭을 새로 고칩니다. 카드와 로그인은 그대로 남습니다.":"In {0}, press reload (↻) on the Mitjul card, then reload any open tabs. Your cards and login stay as they are.","{0} 에서 이메일과 비밀번호로 가입합니다.":"Sign up in {0} with an e-mail address and a password.","{0} 에서도 “시작”과 “끝”으로 구간을 담습니다":"On {0} too, capture a clip with “Start” and “End”","{0} 의 글을 받거나 복사합니다":"Download or copy articles from {0}","{0} 의 자료를 폴더별로 받습니다":"Download resources from {0}, sorted into folders","{0} 자막은 밑줄 확장 프로그램을 한 번 다시 불러와야 받을 수 있습니다 — chrome://extensions 에서 밑줄의 ↻ 를 누른 뒤 이 탭을 새로 고쳐 주세요.":"To get {0} captions, reload the Mitjul extension once — press ↻ on Mitjul at chrome://extensions, then refresh this tab.","{0} 저장 · Esc 취소":"{0} to save · Esc to cancel","{0} 주소창에 {1} 를 넣고 Enter 를 누릅니다. ":"In the {0} address bar, enter {1} and press Enter. ","{0} 태그 떼기":"Remove tag {0}","{0} 태그 빼기":"Remove tag {0}","{0} 폴더 만들기":"New folder in {0}","{0} 폴더에 넣기":"Move to a folder in {0}","{0}(USB · calibre · 보내기)의 밑줄은 킨들 기기의 documents/My Clippings.txt 를 “파일에서 가져오기”에 넣어야 옵니다.":"{0} (USB · calibre · Send to Kindle): their highlights arrive only when you put the Kindle's documents/My Clippings.txt into “Import from a file”.","{0}+끌기: 그 부분만 밑줄":"{0}+drag: highlight only that part","{0}, {1} 님":"{0}, {1}","{0}: 새 카드 {1}장{2}{3}":"{0}: {1} new {1|card|cards}{2}{3}","{0}개":"{0}","{0}개 · {1} / {2}MB":"{0} · {1} / {2}MB","{0}개 가운데 {1}개 틀렸어요":"{1} of {0} wrong","{0}개 고름":"{0} selected","{0}개 하이라이트":"{0} {0|highlight|highlights}","{0}개를 폴더 밖으로 꺼냈습니다":"Took {0} out of the folder","{0}개월 뒤":"in {0} {0|month|months}","{0}권":"{0} {0|book|books}","{0}권은 읽지 못했습니다":"{0} {0|book|books} could not be read","{0}권은 읽지 못했습니다 — 다시 누르면 그 책들을 다시 읽습니다":"{0} {0|book|books} could not be read — press again to retry them","{0}년 뒤":"in {0} {0|year|years}","{0}는 영영 사라집니다. 그래도 이 기기에서 지울까요?":"{0} will be lost for good. Erase this device anyway?","{0}밑줄":"{0}Mitjul","{0}분 전":"{0} min ago","{0}시간 전":"{0} h ago","{0}아마존이 킨들 앱에서만 열어 주는 책입니다.{1}":"{0}Amazon opens this book only in the Kindle app.{1}","{0}에 설치하는 법":"How to install it in {0}","{0}에서 자막을 받지 못했습니다. 이 탭을 새로 고친 뒤 다시 담아 보세요.":"{0} did not hand over the captions. Refresh this tab and clip again.","{0}의 다운로드 목록에서 그 파일을 엽니다. “Windows의 PC 보호” 창이 뜨면 “추가 정보” → “실행”을 누릅니다.":"Open that file from the {0} downloads list. If “Windows protected your PC” appears, press “More info” → “Run anyway”.","{0}일":"{0} {0|day|days}","{0}일 뒤":"in {0} {0|day|days}","{0}일 전":"{0} {0|day|days} ago","{0}일째":"Day {0}","{0}일째 이어 가는 중":"{0}-day streak","{0}자 이상":"{0}+ characters","{0}자 이상으로 정해 주세요.":"Use at least {0} characters.","{0}장":"{0} {0|card|cards}","{0}장 가운데 {1}장 끝냄":"{1} of {0} done","{0}장 끝":"{0} done","{0}장 끝냄":"{0} done","{0}장 남았어요":"{0} left","{0}장 남음 →":"{0} left →","{0}장 중 {1}장":"{1} of {0} {0|card|cards}","{0}장{1}":"{0} {0|card|cards}{1}","{0}장이 기다리고 있어요. 잊기 전에 한 번 더 읽어 보세요.":"{0} {0|card is|cards are} waiting. Read them once more before you forget.","{0}주 뒤":"in {0} {0|week|weeks}","{0}쪽":"p. {0}","“#{0}” 태그를 카드 {1}장에서 뗄까요? 카드는 그대로 남습니다.":"Remove the tag “#{0}” from {1} {1|card|cards}? The cards stay.","“PDF 만 받기”를 켜면 PDF 만 받습니다. 파일은 다운로드 폴더의 UC Learn/<과목>/<모듈>/ 에 모입니다.":"Turn on “PDF only” to download only PDFs. Files are collected in UC Learn/<course>/<module>/ in your Downloads folder.","“{0}” 검색":"Search “{0}”","“{0}” 에서 →":"From “{0}” →","“{0}” 와 그 안의 카드 {1}장을 모두 지울까요? 퀴즈와 링크도 함께 사라지고 되돌릴 수 없습니다.":"Delete “{0}” and all {1} {1|card|cards} in it? Their quizzes and links go too, and this cannot be undone.","“{0}” 카드 접기":"Hide the cards of “{0}”","“{0}” 카드 펼치기":"Show the cards of “{0}”","“{0}” 캔버스를 지울까요? 카드와 링크는 그대로 남습니다.":"Delete the canvas “{0}”? The cards and links stay.","“{0}” 폴더 더 보기":"More for the folder “{0}”","“{0}” 폴더를 지울까요?":"Delete the folder “{0}”?","“{0}” 폴더를 지울까요? 안에 든 {1}개는 지워지지 않고 폴더 밖으로 나옵니다.":"Delete the folder “{0}”? The {1} inside are not deleted — they move out of the folder.","“{0}” 폴더에 {1}개를 넣었습니다":"Moved {1} into “{0}”","“{0}” 폴더에 넣었습니다":"Moved into “{0}”","“개발자 모드 확장 프로그램을 사용 중지하세요”라는 안내가 뜨면 그대로 두세요 — 웹 스토어에 없는 확장 프로그램이라 나오는 안내입니다.":"If you see “Disable developer mode extensions”, leave it as it is — it appears because the extension is not from the Web Store.","“과목 자료 모두 받기”를 누르거나, 모듈마다 있는 “이 모듈 받기”를 누릅니다.":"Press “Download all course resources”, or “Download this module” on each module.","“구글 서버로”는 꾸러미 없이 바로 되지만, 담은 소리가 구글의 말 인식 서비스로 보내집니다.":"“Google's servers” works right away without a pack, but the captured audio is sent to Google's speech recognition service.","“글 고치기”를 켜면 카드의 글을 그 자리에서 고치고, “밑줄 속 밑줄”을 켜면 더 중요한 곳을 한 번 더 긋습니다.":"“Edit text” lets you rewrite a card in place; “Inner mark” marks the most important words once more.","“도우미 설치”를 누르면 설치 파일이 받아지고 실행할 명령이 복사됩니다. 터미널을 열어 붙여 넣고(⌘V) Return 을 누르면 끝납니다.":"Press “Install helper”: the installer is downloaded and the command to run is copied. Open Terminal, paste (⌘V) and press Return — done.","“도우미 설치”를 누르면 설치 파일이 받아집니다. 크롬의 다운로드 목록에서 그 파일을 열고, 윈도우가 물으면 “추가 정보” → “실행”을 누르면 끝납니다.":"Press “Install helper”: the installer is downloaded. Open it from Chrome's download list and, if Windows asks, press “More info” → “Run anyway” — done.","“도우미 설치”를 누르면 킨들 설정 화면이 열리고 설치 파일(mitjul-kindle-helper-install.cmd)이 받아집니다.":"Press “Install helper”: the Kindle settings page opens and the installer (mitjul-kindle-helper-install.cmd) is downloaded.","“도우미 설치”를 누르면 킨들 설정 화면이 열리고, 설치 파일이 받아지며 실행할 명령이 복사됩니다.":"Press “Install helper”: the Kindle settings page opens, the installer is downloaded and the command to run is copied.","“모두 지우기”는 이 브라우저의 카드와 로그인 정보만 지웁니다.":"“Erase everything” erases only this browser's cards and login.","“밑줄”을 누르면 고른 부분만 남습니다":"Press “Highlight” to keep only the selected part","“받아 적기”는 확장 프로그램의 밑줄 열기 → 설정에서 켭니다.":"Turn on “Transcribe” in the extension: Open Mitjul → Settings.","“시작”을 누르고({0} 또는 영상 페이지에서 B), 끝나는 곳에서 “끝”을 누릅니다.":"Press “Start” ({0}, or B on a video page), then press “End” where the part ends.","“연결 확인”과 “시험 책 보내기”를 눌러 봅니다. 몇 분 뒤 킨들 보관함에 시험 책이 나타납니다.":"Try “Check connection” and “Send a test book”. In a few minutes the test book appears in your Kindle library.","“오디오(MP3)도 받기” · “저널 안에 든 글의 파일도 받기”를 켜고 끌 수 있습니다. 파일은 다운로드 폴더의 Tahurangi/<자료 이름>/ 에 모입니다.":"You can switch “Also download audio (MP3)” and “Also download the files of articles inside the journal” on or off. Files are collected in Tahurangi/<resource name>/ in your Downloads folder.","“이 기기에서”는 말 꾸러미를 한 번 받아 두면 소리가 컴퓨터 밖으로 나가지 않습니다.":"With “On this device”, once the language pack is downloaded the audio never leaves your computer.","“킨들에서 열기” 설명":"About “Open in Kindle”","“킨들에서 열기”를 누르면":"When you press “Open in Kindle”","← 백링크 있음":"← has a backlink","■ 끝 ({0})":"■ End ({0})","● 구간 시작":"● Start clip","● 를 끌어 다른 카드에 놓으면 화살표(링크)로 이어집니다.":"Drag ● onto another card to connect them with an arrow (a link).","✓ 도우미 설치됨":"✓ Helper installed","가까이 대면 붙고, ● 를 끌면 화살표로 이어집니다":"Bring cards close and they stick; drag ● to connect with an arrow","가려 두고, 누르면 한꺼번에 보기":"Hide it, show everything on click","가리지 않기":"Don’t hide","가린 낱말":"Hidden words","가릴 낱말을 {0}하거나 끌어서 고르세요":"{0} the word to hide, or drag across it","가릴 낱말을 더블클릭하세요":"Double-click the word to hide","가입 응답을 알아보지 못했습니다 — 잠시 뒤에 다시 해 보세요":"The sign-up reply was not understood — try again in a moment","가입을 마쳤습니다 — 로그인된 상태입니다":"Sign-up complete — you are logged in","가입하면 {0}에 동의합니다":"By signing up you agree to the {0}","가입한 이메일":"Account e-mail","가입했습니다 — 로그인된 상태입니다":"Signed up — you are logged in","가져오기":"Import","가져오기 · 내보내기":"Import · Export","가져오는 중 {0} / {1}권":"Importing {0} / {1} books","가져오는 중 — {0}":"Importing — {0}","가져오는 탭이 닫혔습니다 — 다시 눌러 주세요":"The importing tab was closed — press again","가져오지 못했습니다":"Could not import","가져오지 못했습니다 — {0}":"Could not import — {0}","간격":"Pace","간격 3주 이상":"Interval of 3 weeks or more","간격 — 얼마나 자주 볼지 (P)":"Pace — how often it comes back (P)","간격: {0}":"Pace: {0}","같아요":"Exact","같은 아마존 화면의 “승인된 개인 문서 이메일 목록”에 보내는 메일 주소를 추가합니다.":"On the same Amazon page, add your sending address to the “Approved Personal Document E-mail List”.","같은 이메일":"the same e-mail","개발자 모드":"Developer mode","개발자 모드 확장을 끄라는 안내가 뜨면 닫기만 하세요 — 스토어에 없는 확장 프로그램이라 나오는 안내입니다.":"If Edge suggests turning off developer-mode extensions, just close the notice — it appears because the extension is not from the store.","개인정보 안내":"Privacy","거의 맞았어요 (철자 조금 다름)":"Almost (spelling slightly off)","검색":"Search","계정":"Account","계정 관리":"Manage account","계정 설명":"About accounts","계정 지우기":"Delete account","계정 지우는 중":"Deleting account","계정과 이 기기의 카드를 지웠습니다":"The account and this device's cards were deleted","계정을 지우면 서버에 있는 카드·퀴즈·되새김 기록·캔버스·소리가 모두 지워지고 {0}. 아이폰과 다른 컴퓨터에서도 더는 맞춰지지 않습니다.":"Deleting the account erases all your cards, quizzes, recall history, canvases and audio on the server, and {0}. Your iPhone and other computers will stop syncing too.","계정을 지웠습니다 — 이 기기의 카드는 그대로 남습니다":"Account deleted — the cards on this device stay","계정이 바뀌어 맞추기를 멈췄습니다":"The account changed, so syncing stopped","고른 {0}개와 그 안의 카드 {1}장을 모두 지울까요? 퀴즈와 링크도 함께 사라지고 되돌릴 수 없습니다.":"Delete the {0} selected and the {1} cards inside them? Their quizzes and links go too, and this cannot be undone.","고른 글 바로 저장: {0} · 오른쪽 단추 메뉴의 “밑줄에 저장”":"Save selected text at once: {0} · “Save to Mitjul” in the right-click menu","고른 글을 바로 저장":"Save the selected text at once","고른 문장 {0}자":"{0} characters selected","고른 문장을 찾지 못했습니다":"The selected passage could not be found","고쳤습니다 — 원본은 “편집함”을 누르면 볼 수 있어요":"Saved — click “Edited” to see the original","고치기 · 더 만들기":"Edit · make more","고치기 전의 원본 글로 되돌립니다":"Puts back the original text from before any edits","고친 것을 버립니다 (Esc)":"Discard the changes (Esc)","고친 글은 이 카드에만 남고, 책이나 글의 원문은 바뀌지 않습니다.":"Edits stay on this card only. The book or article itself is never changed.","고친 카드에는 “편집함”이 옅게 붙고, 눌러서 처음 글로 되돌릴 수 있습니다":"An edited card gets a faint “Edited” label; click it to go back to the original text","고칠 카드의 글을 누르세요":"Click the text of the card you want to edit","곧":"soon","관리":"Manage","광고 중":"Ad playing","광고가 끝난 뒤에 시작해 주세요":"Start after the ad ends","구간":"Clip","구간 담기 — 잠깐 멈춤과 회색 자막":"Capturing a clip — Pause and grey captions","구간 버리기":"Discard clip","구간 시작 · 끝":"Start · end clip","구간 시작 · 끝 (영상 페이지)":"Start · end clip (video pages)","구간 시작 · 끝: {0}":"Start · end clip: {0}","구간 시작·끝 글쇠":"Key for start·end clip","구간 저장":"Save clip","구간: {0} 로 시작, 다시 누르면 끝, {1} 는 버리기. 어디서나 {2}":"Clip: {0} starts, press again to end, {1} discards. Anywhere: {2}","구간은 30분까지 담을 수 있어 여기서 저장합니다":"A clip can hold up to 30 minutes, so it is saved here","구간을 버렸습니다":"Clip discarded","구간을 저장했습니다":"Clip saved","구간을 지웠습니다":"Clip deleted","구간의 자막 — 끌어서 고른 부분이 카드의 글이 됩니다":"Captions of the clip — the part you select by dragging becomes the card's text","구간이 너무 짧습니다 — 조금 더 재생한 뒤에 끝을 눌러 주세요":"The clip is too short — play a little longer, then press End","구글 서버로":"Google's servers","구독 중인 계정으로 로그인해야 글 전체가 받아집니다.":"Log in with a subscribed account to get the full text.","굵게":"Bold","굵게 ({0}+B)":"Bold ({0}+B)","권":"books","그 구간의 소리도 MP3 로 담깁니다":"The audio of that clip is saved as MP3 too","그 구간의 자막이 카드의 글이 되고, 소리가 MP3 로 담깁니다 — 자막을 꺼 두어도 됩니다":"That part’s subtitles become the card’s text and its sound is saved as an MP3 — the subtitles can stay off","그 사이트를 열면 페이지 안에 단추가 나옵니다.":"Open one of those sites and the buttons appear inside the page.","그 장면 열기":"Open that scene","그 카드는 지워졌습니다":"That card was deleted","그 캔버스를 찾을 수 없습니다":"That canvas cannot be found","그냥 끌면 글만 고릅니다. {0} 를 누른 채 끌거나, 고른 글을 {1}+클릭하면 밑줄 단추가 나옵니다.":"Plain dragging only selects text. Hold {0} while dragging, or {1}+click the selection, to get the Mitjul button.","그림 고르기":"Choose pictures","그만":"Stop","그만 보기":"Retire","그만 보기 (되새김에서 빼기)":"Retire (leave out of Recall)","그만 보기 — 다시 나오지 않습니다 (R)":"Retire — it will not come up again (R)","그만 보기로 했습니다 — 다시 나오지 않습니다":"Retired — it will not come up again","그만 보기로 했습니다 — 되새김에 나오지 않습니다":"Retired — it will not come up in Recall","그만 보는 카드":"Retired cards","그만 보는 카드 {0}":"Retired cards {0}","그만 보는 카드 {0}장도 보기":"Also show {0} retired {0|card|cards}","글":"Article","글 · 기사":"Articles","글 · 자료를 파일로 받기":"Download articles and resources as files","글 고치기":"Edit text","글 꾸미기":"Text formatting","글 모두 보기":"Show all the text","글 목록(홈 · 글쓴이 · 출판물 · 검색)에서는 글마다 체크상자가 생기고, 아래 막대에 “전체 선택”이 나옵니다.":"In story lists (Home · author · publication · search) every story gets a checkbox, and “Select all” appears in the bar below.","글쇠 {0} 를 누르거나, 도구 막대의 밑줄 단추에서 “구간 시작”을 눌러 주세요. 그러면 이 탭의 소리를 MP3 로 담을 수 있습니다.":"Press the {0} key, or press “Start clip” from the Mitjul button in the toolbar. Then this tab's audio can be saved as MP3.","글쓴이 · 출판물 화면에서는 “이 채널의 모든 글 받기”, 홈 · 팔로잉 화면에서는 “구독 채널의 모든 글 받기”로 한꺼번에 받습니다.":"On an author or publication page use “Download all articles from this channel”; on Home or Following use “Download all articles from subscribed channels”.","글을 고친 카드입니다 — 눌러서 원본 보기":"This card was edited — click to see the original","글을 열면 Listen · Share 줄 끝에 복사 · 받기 아이콘과 형식 단추(MD ▾)가 생깁니다.":"Open a story: copy and download icons and a format button (MD ▾) appear at the end of the Listen · Share row.","글을 열면 좋아요 · 댓글 · 공유 줄 끝에 복사 · 받기 아이콘과 형식 단추(MD ▾)가 생깁니다.":"Open a post: copy and download icons and a format button (MD ▾) appear at the end of the like · comment · share row.","글을 파일로":"Articles to files","글을 파일로 받는 법":"How to download articles as files","글이 비어 있습니다":"The text is empty","글자색":"Text colour","기기":"Devices","기본":"Default","기억":"memory","기억률":"Retention","기억의 기술 (예시)":"The Art of Memory (example)","기억하고 싶은 문장":"A passage worth remembering","꺼내기 칸 접기":"Hide the panel","꺼내기 칸 접기 — 캔버스를 넓게":"Hide this panel — more room for the canvas","꾸러미 받기":"Download pack","끄면 저장한 창의 “받아 적기” 단추를 눌렀을 때만 합니다":"When off, it runs only when you press “Transcribe” in the saved window","끌기":"drag","끌어서 고른 부분만 카드의 글로 삼기 ({0}+끌기)":"Keep only the part selected by dragging as the card's text ({0}+drag)","끌어서 다른 카드에 놓으면 화살표로 이어집니다":"Drag onto another card to connect them with an arrow","끌어서 캔버스에 놓으세요 (두 번 누르거나 Enter 로도 놓습니다)":"Drag onto the canvas (double-click or Enter also places it)","끔":"Off","끝":"End","나오지 않음":"Never","나중에":"Later","날마다 되새긴 카드":"Cards recalled each day","남겨 두고 싶은 것이 있으면 먼저 {0} 에서 파일로 내보내세요.":"If there is anything you want to keep, export it to a file from {0} first.","남기고 로그아웃":"Log out and keep","남기고 싶은 곳에서 “시작”, 끝나는 곳에서 “끝”을 누릅니다 (영상 위에서 B). 탭마다 처음 한 번은 {0} 를 눌러 그 탭의 소리 담기를 허락합니다.":"Press “Start” where the part begins and “End” where it stops (or B over the video). The first time in each tab, press {0} to allow sound capture for that tab.","남기고 싶은 곳에서 “시작”, 끝나는 곳에서 “끝”을 누릅니다. 탭마다 처음 한 번은 {0} 를 눌러 그 탭의 소리 담기를 허락합니다.":"Press “Start” where the part you want begins and “End” where it ends. The first time in each tab, press {0} to allow audio capture for that tab.","남길 부분을 고른 뒤 “밑줄”을 누르세요":"Select the part to keep, then press “Highlight”","남길 부분을 끌어서 고르세요":"Drag to select the part to keep","남은 회색 자막은 “회색 자막 버리기”로 지웁니다.":"Remove the remaining grey captions with “Discard grey captions”.","남음":"left","낱말마다 가리기":"Word by word","낱말마다 네모로 가려 둡니다 — 먼저 듣고, 누른 낱말만 보입니다":"Covers every word with a box — listen first, then click a box to show just that word","낱말마다 네모로 가리고, 누른 낱말만 보기":"Box every word, show only the word you click","낱말을 가려 빈칸 퀴즈를 만듭니다":"Hide words to make fill-in-the-blank quizzes","낱말을 가리거나 질문과 답을 적어 퀴즈로 만들면, 잊을 만할 때 다시 물어봅니다.":"Hide a word or write a question and answer to make a quiz, and it asks you again just when you are about to forget.","낱말을 가리고 맞히기":"Hide a word and fill it in","낱말을 누르거나 끌면 한 번 더 그어집니다 · 다시 하면 지워집니다":"Click a word or drag to mark it · do it again to remove","낱말을 누르거나 끌어서 한 번 더 그으세요":"Click a word or drag across words to mark them","내 답":"My answer","내 답 (선택)":"My answer (optional)","내려받기를 시작했습니다 — 아래 순서대로 {0}에 설치하세요":"The download has started — install it in {0} by following the steps below","내려받은 {0} 을 더블클릭해 압축을 풉니다. {1} 폴더가 생깁니다. 이 폴더를 지우면 확장 프로그램도 사라지니, 문서 폴더처럼 계속 둘 곳으로 옮겨 두세요.":"Double-click the downloaded {0} to unzip it. You get a folder named {1}. Deleting that folder removes the extension, so move it somewhere it can stay, such as Documents.","내려받은 {0} 을 오른쪽 클릭 → “압축 풀기”로 풉니다. {1} 폴더가 생깁니다. 이 폴더를 지우면 확장 프로그램도 사라지니, 문서 폴더처럼 계속 둘 곳으로 옮겨 두세요.":"Right-click the downloaded {0} → “Extract All” to unzip it. You get a folder named {1}. Deleting that folder removes the extension, so move it somewhere it can stay, such as Documents.","내보내기":"Export","내일":"tomorrow","내일 다시 만나요":"See you tomorrow","내일 다시 보기":"See again tomorrow","내일 다시 보기로 함":"Set to show again tomorrow","너무 깁니다":"Too long","너무 짧습니다":"Too short","넘기기":"Skip","네 번":"4 times","넷째":"4th","넷플릭스":"Netflix","넷플릭스 · 프라임 비디오 · 디즈니+ 모두 자막을 꺼 두어도 됩니다 — 말하는 언어의 자막에서 그 구간의 글을 가져옵니다. 못 가져왔을 때는 플레이어의 자막을 켜 두면 화면에 나온 자막이 글이 됩니다.":"On Netflix, Prime Video and Disney+ the subtitles can stay off — the text of that part comes from the subtitles in the spoken language. If that fails, turn the player’s subtitles on and the subtitles shown on screen become the text.","넷플릭스 · 프라임 비디오 · 디즈니+ 에서 구간 담기":"Clipping on Netflix, Prime Video and Disney+","넷플릭스 · 프라임 비디오 · 디즈니+ 의 재생 막대에도 “시작” · “끝” 단추가 생깁니다":"“Start” and “End” buttons also appear in the player bar on Netflix, Prime Video and Disney+","넷플릭스 등 스트리밍":"Netflix and other streaming","노랑":"Yellow","놓은 순서":"My order","놓음":"Placed","누르면 빈칸이 풀립니다":"Click to unhide","누르면 한꺼번에 보이게 하거나, 낱말마다 네모로 가려 누른 낱말만 보이게 합니다":"Reveal everything with one click, or cover each word with a box and reveal only the words you click","눌러서 글 보기":"Click to show the text","늦은 밤이에요":"Good evening","다른 나라 아마존에서 산 책은 “킨들 책을 사는 아마존”을 바꾼 뒤 다시 가져오세요.":"For books bought from another country's Amazon, change “Amazon store for Kindle books” and import again.","다른 주소로 가입":"Sign up with another address","다른 책 · 글에서 통하는 밑줄을 찾아 “이을 만한 카드”로 보여 줍니다":"Finds highlights from different books and articles that echo each other and shows them under “Cards worth linking”","다른 카드에 링크":"Link to another card","다른 확장 프로그램이 이 탭의 소리를 담는 중이라 소리는 담지 못합니다 — 글만 저장합니다":"Another extension is recording this tab’s sound, so the sound can’t be saved — saving the text only","다른 확장 프로그램이 이 탭의 소리를 담는 중이라 소리는 담지 못했습니다. 그쪽의 녹음을 끄면 담을 수 있습니다.":"Another extension was recording this tab’s sound, so the sound was not saved. Turn its recording off and the sound can be saved.","다시":"Again","다시 가리기":"Hide again","다시 들으며 영어를 익히거나, 좋은 장면의 생각을 남겨 둡니다":"Listen again to practise English, or keep the idea from a good scene","다시 만난 한 줄":"A line to meet again","다시 받아 적기":"Transcribe again","다시 열면 밑줄이 그 자리에 보입니다":"Open it again and your highlights are right where you left them","다시 하기":"Redo","다시 하기 ({0})":"Redo ({0})","다시 하기 ({0}+Shift+Z)":"Redo ({0}+Shift+Z)","다시 한 번":"Once more","다시 할 것이 없습니다":"Nothing to redo","다음":"Next","다음 · 그만 보기 · 간격으로 다시 볼 때를 정합니다":"Next · Retire · Pace decide when you see it again","다음 — {0} 다시 봅니다 (Space)":"Next — it comes back {0} (Space)","다음 것 지금 보기":"Open the next round now","다음 되새김 {0}":"Next recall {0}","다음 되새김은 {0}":"The next round opens at {0}","다음 카드":"Up next","다음 퀴즈 {0}":"Next quiz {0}","다음은 {0}":"Next at {0}","단추를 누르면 킨들 앱이 이 책을 엽니다.{0}":"Press the button and the Kindle app opens this book.{0}","단추와 단축키":"Buttons and shortcuts","단축키":"Shortcuts","닫기":"Close","담고 있던 소리가 없습니다":"No audio was being captured","담는 동안 이 탭에서 소리가 나오지 않아 소리는 담지 못했습니다 — 탭이나 재생기가 음소거돼 있지 않은지 확인해 주세요.":"No sound came from this tab while clipping, so the sound was not saved — check that the tab or the player is not muted.","담은 소리 들어 보기":"Listen to the saved sound","담은 소리가 구글의 말 인식 서비스로 보내집니다":"The captured audio is sent to Google's speech recognition service","담은 소리를 글로 받아 적을 수 있어요.":"The captured audio can be transcribed into text.","답":"Answer","답 {0}":"Answer {0}","답 보기":"Show answer","대본이 없는 방송은 “받아 적기”가 소리를 글로 바꿉니다":"For shows without a transcript, “Transcribe” turns the audio into text","대화 상자":"Dialog","더 보기":"More","더 보기 ({0}개 남음)":"More ({0} left)","더 자주 (간격 절반)":"More often (half the interval)","더 중요한 곳을 한 번 더 긋습니다 — 글을 끌거나, 이 단추를 켜고 낱말을 누르세요":"Mark what matters most once more — drag across the text, or turn this on and click words","더 찾기":"Find more","더블클릭":"Double-click","더하기":"Add","덜 자주 (간격 2배)":"Less often (interval ×2)","도우미 설치":"Install helper","도우미 설치 필요":"Helper not installed","도우미는 맥과 윈도우에서 쓸 수 있습니다. 윈도우용은 시험판입니다.":"The helper works on Mac and Windows. The Windows version is experimental.","도움말":"Help","도중에 잠깐 멈춤(⏸)을 누르면 그 사이의 소리는 끊기고, 그 사이의 자막은 회색으로 남습니다. 다시 누르면 이어서 담습니다.":"Press Pause (⏸) along the way: the audio in between is left out and its captions stay in grey. Press it again to resume.","독일 · amazon.de":"Germany · amazon.de","돌아오는 날: {0}":"Comes back {0}","되돌렸습니다":"Restored","되돌리기":"Undo","되돌리기 ({0})":"Undo ({0})","되돌리기 ({0}+Z)":"Undo ({0}+Z)","되돌릴 것이 없습니다":"Nothing to undo","되돌릴 수 없습니다":"this cannot be undone","되살렸습니다":"Restored","되살리기":"Restore","되새기지 않음":"Never","되새긴 카드":"Cards recalled","되새김":"Recall","되새김 — 간격":"Recall — Pace","되새김 — 그만 보기":"Recall — Retire","되새김 — 다음":"Recall — Next","되새김 — 퀴즈":"Recall — Quiz","되새김 간격":"Recall pace","되새김 설정":"Recall settings","되새김 시각":"Recall time","되새김 시작":"Start recall","되새김에 얼마나 자주 나올지":"How often it comes up in Recall","되새김에서 뺀 책":"Books left out of Recall","되새김의 핵심. 수업 시작 5분에 써먹기":"The heart of recall. Use it in the first 5 minutes of class","두 번":"Twice","두 사이트 모두 웹에서는 대본을 보여 주지 않습니다. 글이 가장 정확한 곳은 유튜브의 자막이니, 같은 방송이 유튜브에도 있으면 유튜브에서 담는 편이 좋습니다.":"Neither site shows transcripts on the web. YouTube captions give the most accurate text, so if the same show is on YouTube, capture it there.","두 칸의 비밀번호가 다릅니다":"The two passwords do not match","둘째":"2nd","드물게":"Rarely","듣기":"Listen","듣기 연습":"Listening practice","듣기 연습 — 글 가리기":"Listening practice — hide the text","듣기 연습을 할 때는 설정의 “듣기 연습”에서 글 가리기를 켜 두세요 — 먼저 듣고, 눌러서 글을 확인합니다.":"For listening practice, turn on text hiding under “Listening practice” in Settings — listen first, then click to check the text.","들려주지 못했습니다 — {0}":"Couldn’t play it — {0}","들려주지 못했습니다 — 확장 프로그램을 다시 불러온 뒤 해 보세요":"Couldn’t play it — reload the extension and try again","들어 보기":"Listen","디즈니+":"Disney+","로그아웃":"Log out","로그아웃하고 이 기기를 비웠습니다":"Logged out and emptied this device","로그아웃했습니다 — 이 기기의 카드는 그대로 남습니다":"Logged out — the cards on this device stay","로그인":"Log in","로그인 또는 회원가입":"Log in or sign up","로그인됨":"Logged in","로그인이 풀렸습니다 — 다시 로그인하세요":"You were logged out — please log in again","로그인이 필요합니다":"Login needed","로그인하면 기기끼리 같은 카드를 봅니다":"Log in to see the same cards on all your devices","로그인하면 아이폰과 다른 컴퓨터에서도 같은 카드를 봅니다.":"Log in to see the same cards on your iPhone and other computers.","로그인하면 이 브라우저의 카드가 서버에 올라가고, 다른 기기에서 같은 계정으로 로그인하면 같은 카드가 보입니다.":"Once you log in, this browser's cards are uploaded to the server, and logging in with the same account on another device shows the same cards.","로그인하지 않았습니다":"Not logged in","로그인하지 않으면 이 기기에만 저장됩니다":"Without logging in, cards are saved on this device only","로그인하지 않으면 이 기기에만 저장됩니다.":"Without logging in, cards are saved on this device only.","로그인했습니다":"Logged in","링크":"Links","링크 · 백링크":"Links · backlinks","링크 — 눌러서 고른 뒤 Delete 로 풉니다":"Link — click to select, then Delete to unlink","링크 → 백링크":"Link → backlink","링크 걸기":"Add link","링크 풀기":"Unlink","링크가 올바르지 않거나 이미 쓴 것입니다 — 다시 로그인하거나 메일을 다시 받아 주세요":"The link is not valid or was already used — log in again or ask for a new e-mail","링크됨 · 누르면 풀기":"Linked · click to unlink","링크를 걸면 상대 카드에 백링크가 생겨 서로 오갈 수 있습니다.":"Linking adds a backlink on the other card, so you can go back and forth.","링크를 풀었습니다":"Link removed","링크할 카드 찾기":"Find a card to link","링크할 카드가 아직 없습니다":"There are no cards to link yet","링크했습니다 — 그 카드에는 백링크가 생깁니다":"Linked — that card now has a backlink","마지막 {0}":"last {0}","마지막: {0} · 책 {1}권 · 새 카드 {2}장":"Last: {0} · {1} {1|book|books} · {2} new {2|card|cards}","마지막으로 가져온 때: {0} · 책 {1}권 · 새 카드 {2}장":"Last import: {0} · {1} {1|book|books} · {2} new {2|card|cards}","마지막으로 맞춘 때: {0}":"Last synced: {0}","마크다운":"Markdown","마크다운 · CSV · 백업 파일로 받습니다":"Download as Markdown · CSV · a backup file","마크다운으로 내보내기":"Export as Markdown","만든 퀴즈는 잊을 만할 때(망각곡선) 다시 나옵니다.":"The quizzes you make come back just when you are about to forget (the forgetting curve).","만들기":"Create","많음":"More","많이 열어본 순":"Most opened first","말 꾸러미":"Language packs","말 인식 서비스에 닿지 못했습니다.":"Could not reach the speech recognition service.","말소리를 찾지 못했습니다.":"No speech was found.","망각곡선":"forgetting-curve","맞았나요?":"Did you get it?","맞았어요!":"Correct!","맞추는 중":"Syncing","맞추는 중…":"Syncing…","맞추지 못함":"Sync failed","맞추지 못했습니다 — {0}":"Sync failed — {0}","맞출 준비 됨":"Ready to sync","맞춤 · {0}":"Synced · {0}","맞췄습니다 — 받은 것 {0} · 올린 것 {1}{2}{3}":"Synced — received {0} · sent {1}{2}{3}","맥":"Mac","맥과 윈도우의 크롬 · 엣지 · 브레이브 · 웨일에서 쓸 수 있습니다.":"Works in Chrome, Edge, Brave and Whale on Mac and Windows.","맥과 윈도우의 크롬 · 엣지 · 브레이브 · 웨일에서 씁니다":"For Chrome, Edge, Brave and Whale on Mac and Windows","맥용 킨들 앱은 링크로 책을 열지 못해, 컴퓨터에서는 크롬의 새 탭에서 엽니다 (아마존에 로그인되어 있어야 합니다). 아이폰에서는 킨들 앱이 밑줄 친 자리까지 엽니다.":"The Kindle app for Mac cannot open a book from a link, so on a computer the book opens in a new Chrome tab (you need to be signed in to Amazon). On an iPhone the Kindle app opens right at the highlight.","맥의 킨들 앱은 링크를 받아도 책을 바로 펼쳐 주지 않아서, 단추를 누르면 책 제목을 복사해 둡니다 — 앱의 검색 칸에 붙여 넣으세요 (⌘V).{0}":"The Kindle app for Mac does not open the book even when it gets the link, so the button copies the book title — paste it into the app's search box (⌘V).{0}","먼저 꾸밀 글을 끌어서 고르세요":"Select the words to format first","먼저 문장을 끌어서 고르세요":"Drag to select a passage first","먼저 출발 카드를 누르세요":"Click the starting card first","먼저 크롬 확장 프로그램을 설치해 주세요 — 방금 설치했다면 이 페이지를 새로 고친 뒤 다시 눌러 주세요":"Install the Chrome extension first — if you just installed it, reload this page and press again","멈춤":"Paused","메뉴":"Menu","메뉴 접기 · 펴기":"Collapse or expand the menu","메뉴 접기 · 펴기 ({0}+\\)":"Collapse or expand the menu ({0}+\\)","메모":"Note","메모 (없어도 됩니다)":"Note (optional)","메모 고치기":"Edit note","메모 쓰기":"Write a note","메모 있는 것만":"With notes only","메모를 적어 둔 밑줄만 봅니다":"Shows only the highlights you wrote a note on","메모를 적어 보세요":"Write a note","메일 다시 보내기":"Send the e-mail again","메일 보내기":"Send e-mail","메일을 너무 자주 보냈습니다 — 잠시 뒤에 다시 해 보세요":"Too many e-mails were sent — try again in a moment","메일을 보냈습니다 — 가입한 주소라면 곧 도착합니다. 메일의 링크를 눌러 주세요":"E-mail sent — if the address is registered it will arrive soon. Open the link in the e-mail","메일의 링크가 오래됐거나 이미 쓴 것입니다 — 메일을 다시 받아 주세요":"The link in the e-mail is old or was already used — ask for a new e-mail","메일의 링크로 {0} 계정에 로그인합니다. 내 계정이 맞으면 계속하세요.{1}":"The link in the e-mail logs you in to the account {0}. Continue only if this is your account.{1}","메일의 링크로 들어오지 못했습니다 — {0}":"Could not log in with the e-mail link — {0}","멕시코 · amazon.com.mx":"Mexico · amazon.com.mx","멤버 전용 글은 멤버 계정으로 로그인해야 끝까지 받아집니다.":"Member-only stories need a member login to download in full.","모두 {0}일":"{0} {0|day|days} in all","모두 넣기 · 첫 장만 · 빼기 가운데 고릅니다":"Choose all pictures, the first one only, or none","모두 보이게 맞추기":"Fit everything in view","모두 접기":"Collapse all","모두 지우기":"Clear all","모두 펴기":"Expand all","모두 폴더 안에 있습니다":"Everything is in a folder","모두 풀기":"Unhide all","모든 책":"All books","모르겠어요":"I don't know","모르는 명령":"Unknown command","모아 받기":"Downloader","모아 받기의 “킨들로 보내기”가 쓰는 작은 프로그램입니다. 맥과 윈도우에서 한 번만 설치합니다.":"A small program used by the Downloader's “Send to Kindle”. Install it once, on Mac or Windows.","모으기":"Collect","목록":"List","목록 화면에서는 “이 페이지만” 또는 “모든 페이지 받기”를 누릅니다.":"On a list page press “This page only” or “Download all pages”.","목록에 없던 {0}권에서 밑줄을 더 찾았습니다":"Found more highlights in {0} {0|book|books} that were not on the list","무엇을 찾을까요":"What are you looking for?","문장":"Passage","문장 · 메모 · #태그 · 책 제목":"Passage · note · #tag · book title","문장 복사":"Copy passage","문장을 고를 때마다":"Whenever text is selected","문장을 끌어서 고르면 밑줄 단추가 나옵니다.":"Drag to select a passage and the Mitjul button appears.","문장을 적어 주세요":"Please write the passage","문장을 직접 적어 넣습니다":"Type passages in yourself","문장이 비어 있습니다":"The passage is empty","미국 · amazon.com":"United States · amazon.com","미리보기":"Preview","밑줄":"Highlight","밑줄 {0}":"Mitjul {0}","밑줄 {0}개":"{0} {0|highlight|highlights}","밑줄 · {0}":"Mitjul · {0}","밑줄 — 오늘":"Mitjul — Today","밑줄 — 이 책은 웹에서 열리지 않습니다":"Mitjul — this book does not open on the web","밑줄 구간 저장":"Save a Mitjul clip","밑줄 그은 문장":"Highlighted passage","밑줄 긋고 메모 쓰기":"Highlight and write a note","밑줄 긋기":"Underline","밑줄 긋기 ({0})":"Highlight ({0})","밑줄 긋기 ({0}+U)":"Underline ({0}+U)","밑줄 단추":"Mitjul button","밑줄 단추 → {0} → 설정 › 계정에서 이 사이트와 {1}로 로그인합니다. 이제 확장 프로그램으로 모은 카드가 이 사이트와 아이폰에서도 보입니다.":"Mitjul button → {0} → in Settings › Account, log in with {1} as on this site. From then on, the cards you collect with the extension also appear on this site and on your iPhone.","밑줄 단추 보이기":"Show the Mitjul button","밑줄 도구":"Mitjul toolbar","밑줄 많은 순 · 많이 열어 본 순으로 보고, 메모 있는 밑줄만 볼 수 있습니다":"Sort by most highlights or most opened, and show only highlights with notes","밑줄 백업 되돌리기":"Restore a Mitjul backup","밑줄 백업 파일이 아닙니다":"This is not a Mitjul backup file","밑줄 속 밑줄":"Inner mark","밑줄 속 밑줄 · 글 고치기":"Marks inside a highlight · Editing","밑줄 속 밑줄 — 더 중요한 곳을 한 번 더 긋기":"Inner mark — mark the most important words once more","밑줄 속 밑줄을 지웠어요":"Inner mark removed","밑줄 열기":"Open Mitjul","밑줄 친 문장을 모아, 잊을 만할 때 다시 봅니다":"Collect the passages you highlight and see them again just before you forget","밑줄 친 자리: {0}":"Highlighted at: {0}","밑줄 편집부":"Mitjul Editors","밑줄: 구간 시작 / 끝":"Mitjul: start / end clip","밑줄: 여기까지 저장":"Mitjul: save up to here","밑줄: 여기까지 저장 ({0})":"Mitjul: save up to here ({0})","밑줄: 여기부터 구간 담기":"Mitjul: start a clip from here","밑줄: 여기부터 구간 담기 ({0})":"Mitjul: start a clip from here ({0})","밑줄: 저장하는 중":"Mitjul: saving","밑줄에 저장":"Save to Mitjul","밑줄에 저장했습니다":"Saved to Mitjul","밑줄에서 열기":"Open in Mitjul","밑줄은 영상을 넘기거나 멈추지 않고, 자막의 글과 탭의 소리만 담습니다. 서비스가 소리 담기를 막아 둔 경우에는 글만 담길 수 있습니다.":"Mitjul never skips or pauses the video; it only saves the subtitle text and the tab’s sound. If a service blocks sound capture, only the text may be saved.","밑줄을 열지 못했습니다":"Could not open Mitjul","밑줄을 지웠습니다":"Highlight removed","밑줄이 더 모이거나 태그를 달면 여기에 나타납니다.":"They appear here as your highlights grow or once you add tags.","밑줄이 있는 책은 더 없었습니다":"No more books with highlights were found","밑줄이 죽 보이게 — 제목을 누르면 접힙니다":"Highlights in a row — click a title to fold it","밑줄이나 메모가 있는 책만":"only books that have highlights or notes","바꾸기":"Replace","바꾸는 법 →":"How to update →","바꾸는 법 보기":"Show how","바뀌지 않은 {0}권은 건너뜀":"skipped {0} unchanged {0|book|books}","받는 중":"Receiving","받는 중…":"Downloading…","받아 둔 말: {0}":"Downloaded languages: {0}","받아 둠":"Downloaded","받아 적기":"Transcribe","받아 적기 설정":"Transcribe settings","받아 적기 켜기":"Turn on Transcribe","받아 적는 중…":"Transcribing…","받아 적는 중… {0} / {1}":"Transcribing… {0} / {1}","받아 적은 글 없음":"No transcript","받아 적은 글은 틀릴 수 있으니 카드에서 고쳐 주세요.":"Transcribed text can be wrong, so correct it on the card.","받아 적은 글이 없습니다 — 들은 말을 직접 적어 넣을 수 있어요":"No transcript — you can type in what you heard","받아 적을 말":"Language to transcribe","받아 적을 말소리를 찾지 못했습니다.":"No speech was found to transcribe.","받아 적지 못했습니다.":"Could not transcribe.","받은 편지함을 확인해 주세요":"Check your inbox","받은 편지함의 확인 메일에서 링크를 누르면 가입이 끝납니다 (메일이 보이지 않으면 스팸함도 살펴 주세요).":"Open the link in the confirmation e-mail in your inbox to finish signing up (if you cannot see it, check the spam folder too).","받을 말 꾸러미":"Language pack to download","받지 못했습니다 — 인터넷 연결을 확인한 뒤 다시 눌러 보세요.":"Download failed — check your internet connection and press again.","발자취":"Progress","방금":"just now","백업":"Backup","백업 되돌리기":"Restore backup","백업에서 {0}개를 되돌렸습니다":"Restored {0} {0|item|items} from the backup","버리기":"Discard","버림":"Discarded","별자리":"Constellation","보기 방법":"View","보기는 셋입니다: 밑줄이 죽 보이는 보기 · 표지 · 목록 (제목을 누르면 접힙니다)":"Three views: highlights in a stream, covers, and a list (click a title to fold it)","보내는 메일과 앱 비밀번호":"Sending e-mail and app password","보라":"Purple","보안을 위해 로그아웃했다가 다시 로그인한 뒤에 바꿔 주세요":"For security, log out, log in again, and then change it","보여 줄 카드가 없습니다":"No cards to show","보통":"Normal","복사하지 못했습니다":"Could not copy","복사하지 못했습니다 — 주소창에 직접 입력해 주세요":"Could not copy — type it into the address bar yourself","복사했습니다":"Copied","복사했습니다 — 주소창에 붙여 넣고 Enter 를 누르세요":"Copied — paste it into the address bar and press Enter","분류 제목 옆의 “전체 선택”으로 한 분류를 통째로 고르면, 그 분류 이름이 파일 이름과 책 제목이 됩니다.":"Pick a whole category with “Select all” next to its heading and the category name becomes the file name and the book title.","분홍":"Pink","붙였습니다":"Attached","브라우저":"Browser","브라질 · amazon.com.br":"Brazil · amazon.com.br","비밀 키(sb_secret_… · service_role)는 앱에 넣으면 안 됩니다 — 공개 키(sb_publishable_…)를 넣으세요":"A secret key (sb_secret_… · service_role) must never go into the app — use the publishable key (sb_publishable_…)","비밀번호":"Password","비밀번호 다시 정하기":"Reset password","비밀번호 바꾸기":"Change password","비밀번호 확인":"Confirm password","비밀번호가 너무 짧습니다 — {0}자 이상으로 정해 주세요":"The password is too short — use at least {0} characters","비밀번호가 서버의 규칙에 맞지 않습니다 — 더 길게, 글자와 숫자·기호를 섞어 정해 주세요":"The password does not meet the server's rules — make it longer and mix letters with numbers and symbols","비밀번호는 {0}자 이상이어야 합니다":"The password must be at least {0} characters","비밀번호를 넣어 주세요":"Enter your password","비밀번호를 바꿨습니다":"Password changed","비밀번호를 잊었어요":"Forgot your password?","빈칸":"Blank","빈칸 {0}":"Blank {0}","빈칸 채우기":"Fill in the blank","빈칸 채우기 — 가린 낱말을 되새길 때 직접 입력해 맞춥니다.":"Fill in the blank — in Recall you type the hidden word yourself.","빈칸 풀기":"Unhide","빈칸으로":"Make blank","빠르기":"Speed","빨강":"Red","사생활 보호 창에서는 저장이 막혀 있을 수 있습니다.":"Saving may be blocked in a private window.","사파리 → 공유 → ":"Safari → Share → ","사파리에서 이 사이트를 홈 화면에 추가하면 앱처럼 열립니다":"Add this site to the Home Screen in Safari and it opens like an app","상대 카드에는 돌아오는 링크가 생깁니다":"The other card gets a link back","새 zip 을 내려받아 압축을 풉니다.":"Download the new zip and unzip it.","새 계정":"New account","새 버전 v{0} 이 나왔습니다":"Version {0} is out","새 버전으로 바꾸는 법":"How to update to a new version","새 비밀번호":"New password","새 비밀번호 정하기":"Set a new password","새 비밀번호 확인":"Confirm new password","새 비밀번호가 지금 것과 같습니다":"The new password is the same as the current one","새 이름":"New name","새 카드 비율":"Share of new cards","새 카드 비율을 뺀 나머지는, 전에 본 카드를 잊을 만할 때 다시 보여 줍니다.":"The rest, after the share of new cards, goes to cards you have seen before, shown again just before you forget them.","새 캔버스":"New canvas","새 캔버스 만들기":"Create a new canvas","새 폴더":"New folder","새 폴더…":"New folder…","색 없음":"No colour","서로 다른 책 · 글에서 같은 태그나 드문 낱말을 함께 가진 밑줄을 찾아 보여 줍니다. 통한다 싶으면 이어 두세요 — 이은 카드는 서로 오갈 수 있고 “이어 읽기”에 모입니다.":"These highlights come from different books and articles but share a tag or some uncommon words. Link the ones that speak to each other — linked cards lead to one another and gather under “Read together”.","서로 링크":"Linked both ways","서로 링크 — 눌러서 고른 뒤 Delete 로 풉니다":"Linked both ways — click to select, then Delete to unlink","서버 주소가 올바르지 않습니다 — https://xxxx.supabase.co 까지만 넣어 주세요":"The server address is not valid — enter it only up to https://xxxx.supabase.co","서버가 메일을 보내지 못했습니다 — 운영자가 메일 보내기(SMTP)를 설정해야 합니다":"The server could not send the e-mail — the operator has to set up e-mail sending (SMTP)","서버가 받지 않는 문서입니다":"The server does not accept this document","서버가 받지 않았습니다 — 소리 저장 공간이 가득 찼을 수 있습니다":"The server refused it — the audio storage may be full","서버가 예전 스키마입니다 — 운영자가 supabase/schema.sql 을 다시 실행해야 합니다":"The server has an old schema — the operator has to run supabase/schema.sql again","서버가 이 주소로는 메일을 보낼 수 없습니다 — 운영자가 메일 보내기(SMTP)를 설정해야 합니다":"The server cannot send e-mail to this address — the operator has to set up e-mail sending (SMTP)","서버에 닿지 못했습니다 — 인터넷 연결을 확인하세요 ({0})":"Could not reach the server — check your internet connection ({0})","서버에 밑줄 표가 아직 없습니다 — supabase/schema.sql 을 Supabase 의 SQL Editor 에 붙여 넣어 실행하세요":"The server does not have the Mitjul table yet — paste supabase/schema.sql into Supabase's SQL Editor and run it","서버에 소리 보관함이 아직 없습니다 — supabase/schema.sql 을 실행하세요":"The server does not have the audio bucket yet — run supabase/schema.sql","서버에 쓴 양":"Server usage","서버에 올라가지 않은 변경 {0}개":"{0} {0|change|changes} not uploaded to the server","서버에 올라간 카드는 다시 로그인하면 내려받습니다.":"Cards on the server are downloaded again when you log in.","서버에 올리는 중…":"Uploading to the server…","서버와 맞추지 못했습니다":"Could not sync with the server","서버와 맞춘 상태":"Sync status","서버와 맞출 준비 됨":"Ready to sync with the server","서버와 맞춤 · {0}":"Synced with the server · {0}","서버의 권한 설정이 덜 됐습니다 — 운영자가 supabase/schema.sql 을 다시 실행해야 합니다":"The server's permissions are not fully set up — the operator has to run supabase/schema.sql again","서비스 전체의 저장 공간이 가득 찼습니다 — 운영자에게 알려 주세요":"The whole service is out of storage — please tell the operator","서재 {0}권 확인{1}":"Checked {0} library {0|book|books}{1}","서재 목록은 따로 로그인이 필요합니다":"The library list needs a separate sign-in","서재 목록의 꼴이 달라졌습니다":"The format of the library list has changed","서재 전체 다시 확인":"Re-check the whole library","서재 전체 확인 · {0}":"Checking the whole library · {0}","서재의 책 {0}권을 살펴봤지만 아마존에 올라간 밑줄이 없습니다 — 직접 넣은 책(USB·calibre)의 밑줄은 킨들 기기의 My Clippings.txt 를 “파일에서 가져오기”로 옮길 수 있어요":"Looked through {0} {0|book|books} in your library, but none has highlights stored at Amazon — for books you added yourself (USB · calibre), bring the highlights over with the Kindle's My Clippings.txt and “Import from a file”","서재의 책 {0}권째":"Library book {0}","선 — 눌러서 고른 뒤 Delete 로 지웁니다":"Line — click to select, then Delete to remove","선 지우기":"Remove line","선택":"Select","선택 풀기":"Deselect all","설명":"Info","설정":"Settings","설정 › 계정":"Settings › Account","설정 열기":"Open settings","설정에서 받아 적기를 먼저 켜 주세요":"Turn on Transcribe in Settings first","설치 설명":"About installing","설치가 끝나면 킨들 설정 화면이 저절로 “설치됨”으로 바뀝니다.":"When the install finishes, the Kindle settings page switches to “Installed” by itself.","설치가 끝나면 킨들 설정 화면이 저절로 “설치됨”으로 바뀝니다. 윈도우용 도우미는 시험판입니다.":"When the install finishes, the Kindle settings page switches to “Installed” by itself. The Windows helper is experimental.","설치된 확장 프로그램은 v{0} 입니다 — 새 버전 v{1} 로 바꿔 주세요. ":"The installed extension is v{0} — please update to v{1}. ","설치하기":"Install","세 번":"3 times","셋째":"3rd","소리":"Audio","소리 {0}개는 너무 커서 서버에 올리지 못했습니다 — 이 기기에서만 들을 수 있습니다.":"{0} audio {0|clip was|clips were} too large to upload — you can play {0|it|them} on this device only.","소리 {0}개를 서버에 올리지 못했습니다 — 소리 저장 공간이 가득 찼습니다. 소리가 붙은 카드를 지워 자리를 내면 “지금 맞추기”로 다시 올릴 수 있습니다. (글은 그대로 맞춰지고, 소리는 이 기기에서 들을 수 있습니다)":"{0} audio {0|clip|clips} could not be uploaded — the audio storage is full. Delete cards with audio to make room, then upload again with “Sync now”. (The text still syncs, and the audio plays on this device.)","소리 담기 허용":"Allow audio capture","소리 없이":"No audio","소리 없이 시작":"Start without audio","소리 올리는 중":"Uploading audio","소리 지우는 중 ({0}개)":"Deleting audio ({0})","소리 트랙이 없습니다":"There is no audio track","소리 파일을 다 지우지 못했습니다 — 다시 해 보세요":"Not all audio files could be deleted — try again","소리 파일을 지우지 못했습니다 — 잠시 뒤에 다시 해 보세요":"The audio file could not be deleted — try again in a moment","소리 파일이 너무 큽니다 (파일 하나는 20MB 까지)":"The audio file is too large (up to 20MB per file)","소리가 이 컴퓨터 밖으로 나가지 않습니다":"The audio never leaves this computer","소리는 담지 못하고 글만 저장합니다{0}":"The audio could not be captured; only the text is saved{0}","소리는 담지 못했습니다.":"The sound was not saved.","소리를 담지 못했습니다":"The audio could not be captured","소리를 받아 적었습니다 — 틀린 곳은 고쳐 주세요":"Audio transcribed — correct anything that is wrong","소리를 불러오지 못했습니다 — {0}":"Could not load the audio — {0}","소리를 읽지 못했습니다":"Could not read the audio","소리만 있는 카드로 저장했습니다":"Saved as an audio-only card","쉬움":"Easy","스스로 묻고 답하기":"Ask yourself and answer","스페인 · amazon.es":"Spain · amazon.es","시각이 되면 알리기":"Notify me at these times","시간이 너무 오래 걸렸습니다 — 다시 눌러 주세요":"It took too long — press again","시작 앞과 끝 뒤 몇 초의 자막도 회색으로 같이 담깁니다 — 문장이 잘렸을 때 앞뒤를 살릴 수 있습니다.":"A few seconds of captions before the start and after the end are also kept in grey — so you can restore a sentence that was cut off.","시작과 끝 사이의 자막(전사)이 카드가 되고, 소리는 MP3 로 담깁니다.":"The captions (transcript) between start and end become a card, and the audio is saved as MP3.","시작하기 →":"Get started →","쓰지 않음":"Not used","아끼는 문장":"Treasured","아끼는 문장에 담기":"Add to Treasured","아끼는 문장에서 빼기":"Remove from Treasured","아마존 → 콘텐츠 및 기기 관리 → 환경설정 → 개인 문서 설정에 있는 …@kindle.com 주소를 넣습니다.":"Enter the …@kindle.com address shown at Amazon → Manage Your Content and Devices → Preferences → Personal Document Settings.","아마존 노트북 목록에 올라 있는 책: {0}권":"Books on Amazon's notebook list: {0}","아마존 로그인이 필요합니다":"Amazon sign-in needed","아마존에 닿지 못했습니다":"Could not reach Amazon","아마존에 로그인되어 있어야 합니다. 이미 가져온 것은 건너뛰고 새 밑줄과 메모만 더합니다.":"You need to be signed in to Amazon. What was already imported is skipped; only new highlights and notes are added.","아마존에 로그인이 필요합니다. 열린 탭에서 로그인하면 이어서 가져옵니다.":"Amazon needs you to sign in. Sign in on the tab that opened and the import continues.","아마존에 로그인하면 이어서 가져옵니다":"Sign in to Amazon and the import continues","아마존에 로그인해 두면 한 번에 가져옵니다":"Stay signed in to Amazon and it all comes in one go","아마존에 보내는 주소 알리기":"Tell Amazon your sending address","아마존에서 밑줄과 메모를 한 번에 가져옵니다":"Bring in your highlights and notes from Amazon in one go","아마존의 확인을 직접 마친 뒤 다시 눌러 주세요":"Finish Amazon's check yourself, then press again","아마존이 사람인지 확인하려 합니다 — 열린 탭에서 직접 확인을 마친 뒤 다시 눌러 주세요":"Amazon wants to check that you are a person — finish the check yourself on the tab that opened, then press again","아마존이 요청을 계속 막고 있습니다 — 조금 뒤에 다시 눌러 주세요 (여기까지 가져온 것은 남아 있습니다)":"Amazon keeps blocking the requests — press again a little later (what was imported so far is kept)","아마존이 요청을 막아 서재 확인을 끝내지 못했습니다":"Amazon blocked the requests, so the library check could not finish","아마존이 웹에서 열어 주지 않는 책(“Kindle App Is Required”)은 킨들 앱으로 넘기고 제목을 복사해 둡니다 — 맥에서는 앱의 검색 칸에 붙여 넣으세요.":"Books that Amazon will not open on the web (“Kindle App Is Required”) are handed to the Kindle app and the title is copied — on a Mac, paste it into the app's search box.","아마존이 이 책을 웹에서 열어 주지 않아 킨들 앱으로 넘겼습니다.":"Amazon will not open this book on the web, so it was handed to the Kindle app.","아마존이 이 책을 웹에서 열어 주지 않아 킨들 앱으로 넘깁니다":"Amazon will not open this book on the web, so it goes to the Kindle app","아마존이 잠시 막았습니다 (HTTP {0})":"Amazon blocked the request for a moment (HTTP {0})","아쉬워요 — 답을 확인하세요":"Not quite — check the answer","아이폰":"iPhone","아이폰 앱은 앱 스토어 등록을 준비하고 있습니다. 그동안은 이 사이트를 홈 화면에 추가하면 앱처럼 열립니다.":"The iPhone app is being prepared for the App Store. Until then, add this site to your Home Screen and it opens like an app.","아주 가끔 (간격 4배)":"Very rarely (interval ×4)","아직 {0} 하이라이트가 없습니다":"{0}: no highlights yet","아직 가져오지 못했습니다. 자막(CC)이 화면에 나오는지 확인한 뒤 다시 눌러 보세요.":"Not fetched yet. Check that captions (CC) show on screen, then press again.","아직 되새기기 전":"Not recalled yet","아직 맞춘 적이 없습니다":"Never synced yet","아직 받아 둔 말 꾸러미가 없습니다 — 받아 적을 말의 꾸러미를 받아 주세요.":"No language pack downloaded yet — download the pack for the language you want to transcribe.","아직 서버에 올리지 못한 변경 {0}개":"{0} {0|change|changes} not yet uploaded to the server","아직 서버에 올리지 않은 변경 {0}개는 로그아웃하기 전에 먼저 올립니다.":"{0} {0|change|changes} not yet uploaded to the server will be uploaded before logging out.","아직 아끼는 문장이 없습니다":"Nothing treasured yet","아직 이어진 카드가 없습니다":"No linked cards yet","아직 찾지 못했습니다.":"Not found yet.","아직 카드가 없습니다":"No cards yet","아직 퀴즈가 없습니다":"No quizzes yet","아직 태그가 없습니다":"No tags yet","아직 하이라이트가 없습니다":"No highlights yet","안 보이면 스팸함 확인":"Not there? Check the spam folder","안드로이드":"Android","안쪽 네트워크 주소는 받지 않습니다":"Addresses on a private network are not accepted","알 수 없는":"unknown","알 수 없는 오류":"Unknown error","알림은 크롬 확장 프로그램과 아이폰 앱이 정한 시각에 보냅니다. 그 묶음을 이미 시작했으면 알리지 않습니다.":"The Chrome extension and the iPhone app notify you at the set times — not if you have already started that round.","알맞음":"Good","알아서 (컴퓨터는 크롬, 전화기는 킨들 앱)":"Automatic (Chrome on a computer, the Kindle app on a phone)","압축 풀린 파일 로드":"Load unpacked","압축해제된 확장 프로그램을 로드합니다":"Load unpacked","앞뒤 자막 보기":"Show surrounding captions","앞뒤 자막 설명":"About surrounding captions","앞으로 2주 동안 돌아올 카드":"Cards coming back over the next 2 weeks","앱의 검색 칸에서 책 제목으로 찾으세요.":"Find it by title in the app's search box.","어느 사이트든 {0} 를 누른 채 문장을 끌고 “밑줄” 단추를 누릅니다":"On any site, hold {0} and drag across a passage, then press “Highlight”","어려움":"Hard","언어":"Language","언제":"When","없애기":"Remove","엑셀용 표":"Spreadsheet table","엣지":"Edge","엣지가 파일을 막으면 그 파일의 ⋯ → “유지”를 누릅니다.":"If Edge blocks the file, press ⋯ → “Keep” on that file.","여기까지 저장 ({0})":"Save up to here ({0})","여기부터 구간 담기 시작 ({0})":"Start a clip from here ({0})","여기에 놓으면 지웁니다":"Drop here to delete","여기에 놓으면 폴더 밖으로":"Drop here to take it out of the folder","여기에 놓으면 폴더를 지웁니다":"Drop here to delete the folder","여러 편을 골라 한 권으로 묶습니다":"Pick several and bind them into one book","엮기":"Weave","연속":"Streak","연필 단추를 누르면 그 자리에서 글을 고칩니다 — 굵게 · 밑줄 · 글자색 · 형광펜":"The pencil button lets you edit the text in place — bold, underline, text colour, highlighter","열기":"Open","영국 · amazon.co.uk":"United Kingdom · amazon.co.uk","영상":"Video","영상이나 소리를 찾지 못했습니다":"No video or audio was found","예시 {0}편":"{0} {0|example|examples}","예시 {0}편을 지웠습니다":"Deleted {0} {0|example|examples}","예시 지우기":"Delete examples","예시 카드를 넣었습니다 — 설정에서 한 번에 지울 수 있어요":"Example cards added — you can delete them all at once in Settings","예시로 둘러보기":"Look around with examples","오늘":"Today","오늘 {0}개":"{0} today","오늘 되새기기":"Recall today","오늘 볼 카드 {0}장":"{0} {0|card|cards} to see today","오늘 시작하면 1일째":"Start today for day 1","오늘로":"Back to Today","오늘로 (Esc)":"Back to Today (Esc)","오늘은 볼 카드가 없어요":"No cards to see today","오늘의 되새김":"Today's recall","오늘의 되새김을 마쳤어요":"Today's recall is done","오른쪽 위의 {0} 스위치를 켭니다.":"Turn on the {0} switch at the top right.","올리는 중":"Uploading","옵시디언 등 노트 앱용":"For note apps such as Obsidian","완료":"Done","완료 ({0}+Enter)":"Done ({0}+Enter)","완전히 지우기":"Delete for good","왼쪽 메뉴 접기 · 펴기":"Collapse / expand the left menu","왼쪽 위에 나타난 {0} 를 누르고, 1번에서 만든 {1} 폴더를 고릅니다.":"Press {0}, which appears at the top left, and choose the {1} folder you made in step 1.","왼쪽 칸에서 책을 누르면 그 자리에서 카드가 펼쳐집니다 — 끌어서 큰 판에 늘어놓습니다":"Click a book in the left panel and its cards open right there — drag them onto the board","왼쪽의 {0} 스위치를 켭니다.":"Turn on the {0} switch on the left.","요청이 너무 잦습니다 — 잠시 뒤에 다시 해 보세요":"Too many requests — try again in a moment","운영자가 자동 가입 방지(CAPTCHA)를 켜 두었는데, 이 앱은 아직 그것을 지원하지 않습니다":"The operator has turned on sign-up protection (CAPTCHA), which this app does not support yet","원문 열기":"Open the original","원문과 메모 보기":"Show the original and the note","원본":"Original","원본으로":"Use original","원본으로 되돌리기":"Restore the original","웹 사이트":"Website","웹 사이트 주소: ":"Website address: ","웹에서 안 열리는 책으로 표시 (킨들 앱으로 열기)":"Mark as a book that does not open on the web (open in the Kindle app)","위쪽에 나타난 {0} 를 누르고, 1번에서 만든 {1} 폴더를 고릅니다.":"Press {0}, which appears at the top, and choose the {1} folder from step 1.","위치 {0}":"Location {0}","윈도우":"Windows","유료 글은 유료 구독 계정으로 로그인해야 끝까지 받아집니다.":"Paid posts need a paid-subscriber login to download in full.","유튜브 · TED · Khan Academy 같은 영상 사이트, Apple Podcasts · 팟빵, 그리고 소리나 영상이 나오는 다른 사이트에서도 같습니다.":"It works the same on video sites such as YouTube, TED and Khan Academy, on Apple Podcasts and Podbbang, and on other sites that play audio or video.","유튜브 · TED · Khan Academy 등에서 “시작”과 “끝”을 누르면 그 사이의 자막이 카드가 됩니다":"On YouTube, TED, Khan Academy and more, press “Start” and “End” and the captions in between become a card","유튜브에는 자막이 있는 방송이 많습니다 — 거기서 같은 구간을 담으면 글이 함께 들어옵니다":"Many shows have captions on YouTube — clip the same part there and the text comes with it","유튜브에서 이 회차 찾기":"Find this episode on YouTube","응답에 로그인 정보가 없습니다":"The reply has no login information","응답이 없습니다":"No reply","이 {0} 통째로 지우기":"Delete this {0} entirely","이 {0}의 카드 모두 보기":"See all cards from this {0}","이 계정":"this account","이 계정에 담을 수 있는 카드 수를 넘었습니다 — 필요 없는 책이나 카드를 지우거나 운영자에게 문의하세요":"This account has reached its card limit — delete books or cards you do not need, or contact the operator","이 계정으로 로그인":"Log in with this account","이 계정은 서버에서 지워졌습니다 — 다시 가입해 주세요":"This account was deleted from the server — please sign up again","이 계정은 운영자가 막아 두었습니다":"This account has been blocked by the operator","이 계정의 저장 공간이 가득 찼습니다 — 필요 없는 책이나 카드를 지우거나 운영자에게 문의하세요":"This account's storage is full — delete books or cards you do not need, or contact the operator","이 구간 버리기":"Discard this clip","이 구간 버리기{0}":"Discard this clip{0}","이 구간에는 자막이 없습니다.":"There are no captions in this part.","이 구간의 자막·전사를 찾지 못했습니다.":"No captions or transcript were found for this clip.","이 글로 되돌리기":"Restore this version","이 기기에 {0} 말 꾸러미가 없습니다 — 설정에서 받아 주세요.":"This device has no {0} language pack — download it in Settings.","이 기기에 {0} 말 꾸러미가 없습니다.":"This device has no {0} language pack.","이 기기에 다른 계정의 카드가 있습니다":"This device holds another account's cards","이 기기에 담아 둔 소리가 없습니다":"No captured audio is stored on this device","이 기기에 담아 둔 소리가 없습니다.":"No captured audio is stored on this device.","이 기기에 든 카드도 지우기":"Also erase the cards on this device","이 기기에 저장하지 못했습니다 — 저장 공간이 남아 있는지 확인해 주세요":"Could not save on this device — check that there is storage space left","이 기기에 저장하지 못했습니다 — 저장 공간이 남아 있는지 확인해 주세요. 탭을 닫으면 방금 바꾼 것이 사라질 수 있습니다.":"Could not save on this device — check that there is storage space left. If you close the tab, your latest changes may be lost.","이 기기에는 {0}가 있습니다. “지우고 로그인”을 고르면 어디에도 남지 않고 사라집니다.":"This device has {0}. If you choose “Erase and log in”, they are gone for good.","이 기기에는 다른 계정으로 맞추던 카드 {0}장이 들어 있습니다. {1} 계정으로 로그인하면서 이 카드를 어떻게 할까요?":"This device holds {0} {0|card|cards} synced with another account. You are logging in as {1} — what should happen to these cards?","이 기기에는 다른 계정의 밑줄이 들어 있습니다 — 설정 › 계정에서 지울지 합칠지 골라 주세요":"This device holds another account's highlights — choose in Settings › Account whether to erase or merge them","이 기기에만 있는 소리 {0}개":"{0} audio {0|clip|clips} that exist only on this device","이 기기에만 저장":"Saved on this device only","이 기기에만 저장 중":"Saving on this device only","이 기기에서":"On this device","이 기기에서(말 꾸러미를 한 번 받습니다) 또는 구글의 말 인식으로":"On this device (download a language pack once) or with Google's speech recognition","이 기기의 데이터":"Data on this device","이 기기의 밑줄 데이터를 모두 지울까요?{0}{1}{2}":"Erase all Mitjul data on this device?{0}{1}{2}","이 브라우저에 설치되어 있습니다":"Installed in this browser","이 브라우저에서는 MP3 로 담을 수 없습니다":"This browser cannot record MP3","이 브라우저에서는 받아 적을 수 없습니다":"This browser cannot transcribe","이 사이트에서 구간 단추 보이기":"Show the clip button on this site","이 사이트에서 밑줄 단추 쓰기":"Use the Mitjul button on this site","이 사이트에서는 단추 숨기기":"Hide the button on this site","이 사이트에서는 단추를 숨겼습니다 — 글쇠 {0} 는 그대로 됩니다. 도구 막대의 밑줄 단추에서 다시 켤 수 있어요":"The button is hidden on this site — the {0} key still works. Turn it back on from the Mitjul button in the toolbar","이 사이트의 소리는 한 번 허용이 필요해요":"This site's audio needs your permission once","이 소리는 아직 녹음한 기기에만 있습니다 — 그 기기에서 서버와 맞추면 여기서도 들을 수 있어요":"This audio is still only on the device that recorded it — sync that device with the server and you can play it here too","이 안에서 찾기":"Search in here","이 주소는 이미 가입되어 있는 것 같습니다 — 로그인하거나, 비밀번호를 잊었으면 다시 정해 주세요":"This address seems to be registered already — log in, or reset the password if you forgot it","이 질문 지우기":"Delete this question","이 짝은 다시 보여 주지 않습니다":"Don’t show this pair again","이 책은 웹에서 열리지 않습니다":"This book does not open on the web","이 카드로 가기":"Go to this card","이 카드를 고르기":"Select this card","이 카드를 얼마나 자주 볼까요":"How often do you want to see this card?","이 카드를 완전히 지울까요? 퀴즈와 링크도 함께 사라지고, 되돌릴 수 없습니다.":"Delete this card for good? Its quizzes and links go too, and this cannot be undone.","이 카드에는 소리가 없습니다":"This card has no audio","이 카드의 글을 고칩니다 — 원본은 따로 남습니다":"Edit this card’s text — the original is kept","이 카드의 밑줄 속 밑줄을 모두 지웁니다":"Removes every inner mark on this card","이 캔버스 지우기":"Delete this canvas","이 컴퓨터(맥 · 윈도우)에 킨들 도우미를 한 번 설치합니다":"Install the Kindle helper once on this computer (Mac · Windows)","이 퀴즈 지우기":"Delete this quiz","이 퀴즈를 지울까요?":"Delete this quiz?","이 크롬에서는 이 말의 꾸러미를 받을 수 없습니다 — “구글 서버로”를 써 보세요.":"This Chrome cannot download a pack for this language — try “Google's servers”.","이 태그 없애기":"Remove this tag","이 태그를 단 카드가 없습니다":"No cards have this tag","이 태그의 카드 모두 보기":"See all cards with this tag","이 탭에서 처음 한 번만 그렇게 하면, 그 뒤로는 재생 막대의 단추로 됩니다.":"Do that just once in this tab; after that the buttons on the player bar work.","이 탭을 새로 고쳐 주세요":"Reload this tab","이 탭을 새로 고친 뒤에 다시 해 보세요":"Reload this tab and try again","이 페이지":"This page","이 페이지에서 재생 중인 영상이나 소리를 찾지 못했습니다":"No video or audio playing on this page was found","이 페이지에서는 할 수 없는 일입니다":"That cannot be done on this page","이 폴더는 비어 있습니다":"This folder is empty","이 폴더만 따로 보기":"Open this folder on its own","이 화면":"This screen","이것만 따로 보기":"Open on its own","이름":"Name","이름 (예: 기억과 학습)":"Name (e.g. Memory and learning)","이름 바꾸기":"Rename","이름 없는 폴더":"Untitled folder","이메일":"E-mail","이메일 또는 비밀번호가 틀렸습니다":"Wrong e-mail or password","이메일 주소가 올바르지 않습니다":"The e-mail address is not valid","이메일 주소를 확인해 주세요":"Check the e-mail address","이메일 확인이 아직 끝나지 않았습니다 — 받은 메일의 링크를 눌러 주세요":"The e-mail is not confirmed yet — open the link in the e-mail you received","이메일로 재설정 링크를 받습니다":"Get a reset link by e-mail","이미 가입된 이메일입니다 — 로그인하세요":"This e-mail is already registered — log in","이미 그 방향으로 링크되어 있습니다":"Already linked in that direction","이미 밑줄 그은 문장입니다":"This passage is already highlighted","이미 이 캔버스에 있는 카드입니다":"This card is already on this canvas","이미 있는 문장입니다":"This passage already exists","이미 저장한 구간입니다":"This clip is already saved","이미 저장한 문장입니다":"This passage is already saved","이미 캔버스에 있습니다 — 누르면 그 카드로 갑니다":"Already on the canvas — click to go to that card","이번 되새김을 마쳤어요":"This round is done","이어 둔 카드를 한 편의 글처럼 이어서 읽습니다":"Read the cards you linked one after another, like a single piece","이어 온 날":"Streak","이어 읽기":"Read together","이어서 담기":"Resume","이어서 되새긴 날":"Days in a row","이어서 되새긴 날 · 기억률 · 앞으로 돌아올 카드를 봅니다":"See your streak, retention and the cards coming back","이어진 카드":"Linked cards","이어진 카드 {0}장":"{0} linked cards","이어진 카드 설명":"About linked cards","이었습니다":"Linked","이을 만한 카드":"Cards worth linking","이을 만한 카드 찾기":"Find cards worth linking","이을 카드를 누르세요":"Click the card to connect to","이전에 고친 글":"Earlier edits","이탈리아 · amazon.it":"Italy · amazon.it","인도 · amazon.in":"India · amazon.in","일본 · amazon.co.jp":"Japan · amazon.co.jp","읽은 것을 잊지 않게":"Remember what you read","입력: {0}":"Typed: {0}","잇기":"Link","잊을 만할 때 카드를 다시 보여 줍니다":"Shows cards again just before you forget them","자동 (기기의 언어)":"Automatic (device language)","자동 (제목과 페이지의 말)":"Automatic (language of the title and page)","자동은 기기의 첫째 언어가 한국어면 한국어로, 아니면 영어로 보여 줍니다.":"Automatic shows Korean when the device's first language is Korean, and English otherwise.","자료 한꺼번에":"Resources in bulk","자료 화면에서는 그 자료의 파일(PDF · 오디오 · 교사용 자료)을 받습니다. 저널이면 안에 든 글까지 함께 받을 수 있습니다.":"On a resource page it downloads that resource's files (PDF · audio · teacher support material). For a journal you can also download the articles inside it.","자료를 한꺼번에 받는 법":"How to download resources in bulk","자리 잡은 퀴즈":"Settled quizzes","자막 다시 찾기":"Find captions again","자막을 가져오지 못했습니다. 유튜브의 자막(CC) 단추를 켠 뒤 다시 찾아 보세요.":"Could not get the captions. Turn on YouTube's captions (CC) button, then try again.","자막을 가져왔습니다":"Captions fetched","자막이 없는 구간의 소리를 글로 바꿉니다":"Turns the audio of clips without captions into text","자세히":"Details","자주":"Often","작게":"Zoom out","잘 되는지 확인":"Check that it works","잠깐 멈추기":"Pause","잠깐 멈추기 — 그 사이의 소리는 담지 않고, 자막은 회색으로 남깁니다":"Pause — the audio in between is not captured, and its captions are kept in grey","잠깐 멈춤":"Capture paused","잠깐 멈춤(⏸)으로 건너뛰고, 앞뒤의 회색 자막에서 남길 부분만 고릅니다":"Skip parts with Pause (⏸), and pick what to keep from the grey captions before and after","재생 중인 소리":"Audio playing","재생 중인 영상":"Video playing","재생 중인 영상이나 소리를 찾지 못했습니다":"No playing video or audio was found","재생하면 그때부터 담습니다":"Capture starts when you press play","재생하지 못했습니다 — {0}":"Could not play — {0}","저장":"Save","저장 중":"Saving","저장 창과 카드에서 “앞뒤 자막 보기”를 누르고, 남길 부분을 {0} 를 누른 채 끌거나 끌어서 고른 뒤 “밑줄”을 누르면 그 부분이 카드의 글이 됩니다.":"In the saved window and on the card press “Show surrounding captions”, then drag over the part to keep while holding {0} — or select it and press “Highlight” — and that part becomes the card's text.","저장 창에서 글을 확인합니다. 방송이 대본을 제공하면 그 글이, 없으면 “받아 적기”가 소리를 듣고 만든 글이 들어갑니다. 틀린 곳은 바로 고칠 수 있습니다.":"Check the text in the saved window. If the show publishes a transcript, that text is used; if not, “Transcribe” listens to the audio and writes the text. You can correct mistakes right there.","저장 창의 “▶ 들어 보기”로 담긴 소리를 그 자리에서 확인하고, 글을 다듬고 메모와 태그를 붙입니다. 카드에는 그 구간의 MP3 가 붙어, 웹과 아이폰에서 다시 들을 수 있습니다.":"In the save panel, press “▶ Listen” to check the saved sound right there, tidy the text and add a note or tags. The card carries an MP3 of that part, so you can listen again on the web and on iPhone.","저장소를 열지 못했습니다":"Could not open the storage","저장이 중단되었습니다":"Saving was interrupted","저장하는 중":"Saving","저장하면 바로 받아 적기":"Transcribe as soon as a clip is saved","저장하지 못했습니다":"Could not save","저장하지 못했습니다 — {0}":"Could not save — {0}","저장한 구간":"Saved clip","저장한 글":"Saved text","저장할 글이 없습니다":"There is no text to save","저장했습니다: “{0}{1}":"Saved: “{0}{1}","적음":"Less","전에 쓰던 {0} 폴더의 내용을 새 폴더의 내용으로 바꿉니다 (폴더의 자리와 이름은 그대로).":"Replace the contents of your old {0} folder with the contents of the new one (keep the folder's place and name).","전체":"All","전체 데이터 (소리 제외)":"All data (without audio)","전체 선택":"Select all","점을 누르면 그 카드의 글과 이어진 카드가 여기에 보입니다.":"Click a dot to read that card and the cards linked to it here.","접기":"Collapse","정리하고 잇기":"Organize and connect","정보 고치기":"Edit details","제목":"Title","제목 · 지은이 고치기":"Edit title · author","제목 순":"By title","제목 없음":"Untitled","제목을 적어 주세요":"Please enter a title","종류":"Type","종이책 · 파일":"Paper books · files","좋은 아침이에요":"Good morning","좋은 오후예요":"Good afternoon","좋은 저녁이에요":"Good evening","주소 복사":"Copy address","주소가 올바르지 않습니다":"The address is not valid","주소창 오른쪽의 퍼즐 모양 단추를 누르고 {0} 옆의 눈 모양 단추(도구 모음에 표시)를 누르면, 도구 모음에 밑줄 단추가 나옵니다.":"Press the puzzle-piece button right of the address bar and then the eye button (Show in toolbar) next to {0}: the Mitjul button appears in the toolbar.","주소창 오른쪽의 퍼즐 모양 단추를 누르고 {0} 옆의 핀을 누르면, 도구 모음에 밑줄 단추가 고정됩니다.":"Press the puzzle-piece button to the right of the address bar, then the pin next to {0}, and the Mitjul button stays in the toolbar.","주황":"Orange","준비가 끝나면 Shortform · Medium · Substack 에서 형식 단추(MD ▾)를 눌러 EPUB 나 MOBI 를 고르고, 그 판에 나오는 “킨들로 보내기”를 누릅니다.":"Once set up, on Shortform · Medium · Substack press the format button (MD ▾), choose EPUB or MOBI, and press “Send to Kindle” in that panel.","준비하는 법":"How to set up","중간에 필요 없는 곳은 잠깐 멈춤(⏸)을 누릅니다 — 그 사이의 소리는 담기지 않습니다. 다시 누르면 이어서 담습니다.":"Press Pause (⏸) for parts you do not need — the audio in between is not captured. Press it again to resume.","지금 맞추기":"Sync now","지금은 로그인할 수 없습니다":"Cannot log in right now","지금은 볼 카드가 없어요":"Nothing to recall right now","지금은 새로 가입할 수 없습니다 (운영자가 가입을 닫아 두었습니다) — 이미 만든 계정으로 로그인하세요":"New sign-ups are closed right now (the operator has closed them) — log in with an account you already have","지금은 이을 만한 짝을 찾지 못했습니다":"No pairs worth linking right now","지난 {0}주":"Last {0} weeks","지난 {0}주 동안 날마다 되새긴 카드 수":"Cards recalled each day over the last {0} weeks","지도":"Map","지도에서 점을 누르면 그 카드의 글과 이어진 카드가 옆에 보입니다":"On the map, click a dot to see that card’s text and its linked cards beside it","지우고 로그아웃":"Erase and log out","지우고 로그인":"Erase and log in","지우기":"Delete","지워졌거나 아직 이 기기에 오지 않았습니다.":"It was deleted, or has not reached this device yet.","지워진 카드":"Deleted card","지웠습니다":"Deleted","지은이":"Author","지은이 (없어도 됩니다)":"Author (optional)","직접 넣은 책":"Books you added yourself","직접 적어 넣기":"Type it in","진한 색은 퀴즈":"Dark = quizzes","질문":"Question","질문 {0}":"Question {0}","질문 더하기":"Add question","질문과 답":"Question & answer","질문과 답 — 되새길 때 질문만 보여 주고, 답을 떠올린 뒤 맞춰 봅니다.":"Question & answer — in Recall you see only the question, think of the answer, then check it.","질문과 답을 둘 다 적어 주세요":"Please write both the question and the answer","질문과 답을 적어 스스로 물어봅니다":"Write a question and answer to quiz yourself","쪽수":"Page","쪽수 (없어도 됩니다)":"Page (optional)","차례":"Sort order","차례대로":"In order","차례를 바꾸려면 ‘놓은 순서’ 로 보세요":"To change the order, sort by “My order”","찾기":"Search","찾는 것이 없습니다":"Nothing found","찾는 중…":"Searching…","찾는 카드가 없습니다":"No matching cards","찾을 수 없습니다":"Not found","채널 화면에서는 “이 채널의 모든 글 받기”, Inbox · Home 에서는 “구독 채널의 모든 글 받기”로 한꺼번에 받습니다.":"On a channel page use “Download all articles from this channel”; in Inbox or Home use “Download all articles from subscribed channels”.","채널의 글 목록(Home · Archive)과 Inbox 에서는 줄마다 체크상자가 생기고, 고른 글을 아래 막대에서 받습니다.":"In a channel's post list (Home · Archive) and in Inbox every row gets a checkbox; download the selected posts from the bar below.","책":"Book","책 {0} · 글 {1} · 팟캐스트 {2} · 영상 {3}":"Books {0} · articles {1} · podcasts {2} · videos {3}","책 · 글":"Sources","책 · 글 · 방송":"Sources","책 · 글 · 카드 찾기":"Search books · articles · cards","책 · 기사 목록에서는 카드마다 체크상자가 생깁니다. 체크하거나 “전체 선택”을 누르고, 아래 막대에서 한 권으로 묶어 받습니다.":"In book and article lists every card gets a checkbox. Tick some or press “Select all”, then bind them into one book from the bar below.","책 목록 {0}권째":"Book list: {0}","책 목록 읽는 중":"Reading the book list","책 목록을 읽고 있습니다":"Reading the book list","책 목록을 읽는 중":"Reading the book list","책 소개 · 읽기 화면의 단추 줄에 복사 · 받기 아이콘과 형식 단추(MD ▾)가 생깁니다. 형식을 고른 뒤 받기 아이콘을 누릅니다.":"On the book preview and reading pages, copy and download icons and a format button (MD ▾) appear in the button row. Choose a format, then press the download icon.","책 순서대로":"In book order","책 제목을 복사해 두었습니다 — 킨들 앱의 검색 칸에 붙여 넣으세요 (⌘V).":"Book title copied — paste it into the Kindle app's search box (⌘V).","책 제목을 복사했으니 앱의 검색 칸에 붙여 넣으세요 (⌘V).":"The book title is copied — paste it into the app's search box (⌘V).","책과 기사의 밑줄은 가리지 않습니다. 책장의 팟캐스트 · 영상 화면에는 단추 둘(통째로 가리기 · 낱말마다 가리기)이 있습니다.":"Highlights from books and articles are never hidden. The Podcasts and Videos pages on the shelf have two buttons for this (Hide all · Word by word).","책이 많으면 몇 분 걸립니다":"With many books this takes a few minutes","책장":"Shelf","책장 모두 보기":"See the whole shelf","책장 정리":"Tidying the shelf","책장으로":"Go to the Shelf","책장이 비어 있습니다":"The shelf is empty","처음에는 몇 분 걸릴 수 있습니다 (한국어 약 160MB · 영어 약 400MB). 이 화면을 열어 두세요.":"The first time can take a few minutes (Korean about 160 MB · English about 400 MB). Keep this page open.","첫째":"1st","청록":"Teal","초록":"Green","최근에 그은 순":"Newest first","최근에 밑줄 친 것":"Recently highlighted","최근에 밑줄 친 순":"Recently highlighted first","최신 버전 확인":"Check for the latest version","추정":"estimate","출판사가 내보내기를 막아 둔 문장 {0}개는 아마존이 가려서 보냅니다":"{0} {0|passage|passages} that the publisher blocked from export are sent hidden by Amazon","취소":"Cancel","카드":"Cards","카드 {0}장":"{0} {0|card|cards}","카드 {0}장 · 연결 {1}개":"{0} {0|card|cards} · {1} {1|link|links}","카드 {0}장{1} · {2}일째 이어 가는 중":"{0} {0|card|cards}{1} · {2}-day streak","카드 {0}장의 태그를 바꿨습니다":"Changed the tags of {0} {0|card|cards}","카드 · 기록":"Cards · history","카드 꺼내기":"Take out cards","카드 꺼내기 칸 펴기":"Show the “Take out cards” panel","카드 링크":"Link card","카드 많은 순":"Most cards first","카드 별자리":"Card constellation","카드 색":"Card colour","카드 열기":"Open the card","카드 접기":"Hide cards","카드 크게 보기":"View card larger","카드 펼치기":"Show cards","카드 하나가 너무 큽니다 — 아주 긴 문장이나 메모를 줄여 주세요":"One card is too large — shorten a very long passage or note","카드(문서) {0}개는 서버가 받지 않아 이 기기에만 있습니다 — 아주 긴 문장이나 메모를 줄이면 다시 올라갑니다. 나머지는 그대로 맞춰집니다.":"{0} {0|card (document) was|cards (documents) were} not accepted by the server and {0|exists|exist} only on this device — shorten a very long passage or note and {0|it uploads|they upload} again. Everything else syncs as usual.","카드가 없습니다":"No cards","카드를 끌어다 놓으세요":"Drag cards here","카드를 다른 카드 가까이 가져가면 붙습니다.":"Bring a card close to another and they stick together.","카드를 더했습니다":"Card added","카드를 찾을 수 없습니다":"Card not found","카드를 찾지 못했습니다":"Card not found","카드마다 메모와 #태그를 답니다":"Add a note and #tags to every card","카드마다 색을 입히고, 되돌리기와 다시 하기를 씁니다":"Colour each card, and use undo and redo","카드에 링크를 걸거나 캔버스에서 서로 붙여 보세요":"Link cards, or stick them together on a canvas","카드에 링크를 걸거나 캔버스에서 서로 붙이면, 이어진 카드들을 여기서 한 편의 글처럼 읽을 수 있습니다.":"Link cards or stick them together on a canvas, and you can read the connected cards here like one piece of writing.","카드에는 그 구간의 MP3 가 붙어, 웹과 아이폰에서 다시 들을 수 있습니다.":"The card carries the clip's MP3, so you can listen again on the web and on iPhone.","카드에서 다른 카드로 링크를 겁니다":"Link one card to another","카드의 글":"Card text","카드의 글을 끌어 고르면 그 부분에 줄이 한 번 더 그어집니다 (펜 단추를 켜고 끌어도 됩니다)":"Drag across a card’s text and that part gets a second mark (or switch the pen button on and drag)","카드의 글을 받아 적은 글로 바꿀까요?":"Replace the card's text with the transcribed text?","카드의 색 동그라미를 누르면 카드 색을 바꿉니다":"Click a card’s colour dot to change its colour","카드의 하트를 눌러 보세요":"Press the heart on a card","캐나다 · amazon.ca":"Canada · amazon.ca","캔버스":"Canvas","캔버스 {0}":"canvases {0}","캔버스 고르기":"Choose canvas","캔버스 더 보기":"More canvases","캔버스 설명":"About the canvas","캔버스 열기":"Open canvas","캔버스 이름":"Canvas name","캔버스: ":"Canvases: ","캔버스에 생각을 펼쳐 보세요":"Lay out your thoughts on a canvas","캔버스에서 붙어 있음":"Stuck together on a canvas","캔버스에서 붙음":"Stuck together on a canvas","캔버스에서 빼기":"Remove from canvas","캔버스에서 빼기 (카드는 남습니다)":"Remove from canvas (the card stays)","컴퓨터 종류":"Computer type","컴퓨터의 크롬에서: 문장을 끌어 고르고 “밑줄” 단추를 누릅니다":"In Chrome on a computer: drag to select a passage and press the “Highlight” button","켜고 낱말을 누르거나 끌면 밑줄을 한 번 더 긋습니다":"Turn on, then click a word or drag to mark it once more","켜고 두 카드를 차례로 누르면 화살표(링크)로 잇습니다":"Turn it on and click two cards in turn to connect them with an arrow (a link)","켜고 카드의 글을 누르면 그 자리에서 고칩니다 (굵게 · 밑줄 · 색)":"Turn on, then click a card’s text to edit it in place (bold, underline, colours)","퀴즈":"Quizzes","퀴즈 {0}":"Quiz {0}","퀴즈 {0}개":"{0} {0|quiz|quizzes}","퀴즈 {0}개 · {1}":"{0} {0|quiz|quizzes} · {1}","퀴즈 — 빈칸 채우기나 질문과 답으로 만들기 (Q)":"Quiz — turn it into a fill-in-the-blank or a question (Q)","퀴즈 고치기":"Edit quizzes","퀴즈 만들기":"Make a quiz","퀴즈 설명":"About quizzes","퀴즈 정답률 {0}%":"Quiz accuracy {0}%","퀴즈 카드":"Quiz card","퀴즈로 만들기":"Make a quiz","퀴즈로 만들었습니다 — 내일부터 되새김에 나옵니다":"Made into a quiz — it comes up in Recall from tomorrow","퀴즈를 모두 없앴습니다":"All quizzes removed","퀴즈를 저장했습니다":"Quiz saved","크게":"Zoom in","크롬":"Chrome","크롬 → ⋮ → ":"Chrome → ⋮ → ","크롬 확장 프로그램":"Chrome extension","크롬 확장 프로그램 설치":"Install the Chrome extension","크롬 확장 프로그램이 필요합니다":"The Chrome extension is needed","크롬에서 {0} 나 {1} 을 열고 에피소드를 재생합니다.":"In Chrome, open {0} or {1} and play an episode.","크롬에서 그 책 열기":"Open that book in Chrome","크롬에서 열어 보기":"Try opening in Chrome","크롬에서 열어 보기 (킨들 웹 리더)":"Try opening in Chrome (Kindle web reader)","크롬에서 영상을 틀면, 재생 막대(다음 화 · 자막 단추가 있는 줄)에 유튜브와 같은 “시작” 단추가 생깁니다.":"Play a title in Chrome and the same “Start” button as on YouTube appears in the player bar (the row with the next-episode and subtitle buttons).","크롬은 한 탭의 소리를 한 번에 한 확장 프로그램에만 내줍니다. 다른 확장 프로그램이 그 탭을 녹음하는 중이면 밑줄은 글만 담고, 저장 창에서 그 까닭을 알려 줍니다 — 그쪽 녹음을 끄고 다시 담으면 됩니다.":"Chrome hands a tab’s sound to only one extension at a time. If another extension is recording that tab, Mitjul saves the text only and says why in the save panel — turn that recording off and clip again.","크롬의 새 탭에서 이 책을 엽니다 (킨들 웹 리더)":"Opens this book in a new Chrome tab (Kindle web reader)","킨들":"Kindle","킨들 My Clippings.txt":"Kindle My Clippings.txt","킨들 · 기사 · 유튜브 · 팟캐스트의 밑줄을 모으고, 글과 자료를 PDF · EPUB 으로 한꺼번에 받습니다.":"Collects highlights from Kindle · articles · YouTube · podcasts, and downloads articles and resources in bulk as PDF · EPUB.","킨들 노트북에서 책을 찾지 못했습니다 — 아직 밑줄 친 책이 없거나 아마존이 페이지 모양을 바꾼 것 같습니다. “파일에서 가져오기”의 My Clippings.txt 로도 옮길 수 있어요":"No books were found in the Kindle notebook — either you have no highlighted books yet or Amazon changed the page layout. You can also bring them over with My Clippings.txt in “Import from a file”","킨들 도우미":"Kindle helper","킨들 도우미 설치":"Install the Kindle helper","킨들 서재 전체와는 맞춰 보지 못했습니다 ({0})":"Could not compare with the whole Kindle library ({0})","킨들 서재의 책 {0}권도 확인 — {1}{2}":"Also checked {0} {0|book|books} in the Kindle library — {1}{2}","킨들 설정":"Kindle settings","킨들 설정 화면을 열었습니다 — 거기 나오는 순서대로 한 번 실행하면 끝납니다":"Opened the Kindle settings page — follow the steps shown there once and you are done","킨들 앱에서 열기":"Open in the Kindle app","킨들 앱에서 이 책을 엽니다":"Opens this book in the Kindle app","킨들 앱에서 이 책을 찾으세요":"Find this book in the Kindle app","킨들 앱에서만 열림":"Kindle app only","킨들 앱으로 넘겼습니다.":"Handed to the Kindle app.","킨들 앱으로 넘겼습니다.{0}{1}":"Handed to the Kindle app.{0}{1}","킨들 앱의 검색 칸에서 책 제목으로 찾으세요.":"Find it by title in the Kindle app's search box.","킨들 주소 넣기":"Enter your Kindle address","킨들 주소와 보내는 메일은 내 밑줄 계정에 저장됩니다 — 다른 컴퓨터에서는 로그인한 뒤 도우미 설치와 앱 비밀번호만 한 번 하면 됩니다.":"The Kindle address and the sending e-mail are saved to your Mitjul account — on another computer, sign in, then just install the helper and enter the app password once.","킨들 책 여는 곳":"Where Kindle books open","킨들 책을 사는 아마존":"Amazon store for Kindle books","킨들 하이라이트":"Kindle highlights","킨들 하이라이트 가져오기":"Import Kindle highlights","킨들 하이라이트를 가져오는 중…":"Importing Kindle highlights…","킨들로 보내기":"Send to Kindle","킨들로 보내기 — 처음 한 번 준비":"Send to Kindle — one-time setup","킨들로 보내기 도움말":"Help for Send to Kindle","킨들에서 {0}권을 살펴 새 카드 {1}장을 가져왔습니다":"Looked through {0} Kindle {0|book|books} and imported {1} new {1|card|cards}","킨들에서 가져오기":"Import from Kindle","킨들에서 가져오는 중 {0} / {1}권":"Importing from Kindle {0} / {1} books","킨들에서 열기":"Open in Kindle","태그":"Tags","태그 · 메모 · 아끼는 문장":"Tags · notes · Treasured","태그 고치기":"Edit tags","태그 더하기":"Add tag","태그 떼기":"Remove tag","태그 빼기":"Remove tag","태그 이름 바꾸기":"Rename tag","탭 소리 스트림이 없습니다":"The tab has no audio stream","탭에서 나오는 소리를 MP3 로 담고, 받은 자료(PDF)에 설명 쪽을 넣은 파일을 만듭니다":"Records the tab's audio as MP3, and makes files with a description page added to downloaded resources (PDF)","탭을 찾지 못했습니다":"Tab not found","터미널을 열어(⌘Space → “터미널”) 붙여 넣고(⌘V) Return 을 누릅니다.":"Open Terminal (⌘Space → “Terminal”), paste (⌘V) and press Return.","통째로 가리기":"Hide all","파랑":"Blue","파일에서 가져오기":"Import from a file","파일은 다운로드 폴더의 Twinkl/<주제>/ 에 모이고, PDF 첫 쪽에 자료 설명이 들어갑니다.":"Files are collected in Twinkl/<topic>/ in your Downloads folder, and the resource description is added as the first page of each PDF.","파일이 너무 큽니다":"The file is too large","팟빵":"Podbbang","팟캐스트":"Podcast","팟캐스트 · 영상 카드의 글을 가려 두고 먼저 듣습니다":"Keep the text of podcast and video cards hidden and listen first","팟캐스트 · 영상 화면의 단추 둘(통째로 가리기 · 낱말마다 가리기)이나 설정에서 켜고 끕니다":"Turn it on and off with the two buttons on the Podcasts and Videos pages (Hide all · Word by word), or in Settings","팟캐스트 · 영상의 글 가리기":"Hide podcast and video text","팟캐스트 · 영상의 글을 통째로 가려 둡니다 — 먼저 듣고, 누르면 한꺼번에 보입니다":"Hides the whole text of podcast and video cards — listen first, then click to show it all at once","팟캐스트에서 구간 담기":"Capturing clips from podcasts","팟캐스트와 영상에서 담은 카드의 글(자막 · 받아 적은 글)을 먼저 가려 둡니다. 소리를 먼저 듣고, 눌러서 글을 확인하세요.":"The text of cards saved from podcasts and videos (captions, dictation) starts hidden. Listen first, then click to check the words.","팟캐스트처럼 자막이 없는 구간은, 담은 소리를 크롬의 말 인식으로 받아 적어 카드의 글로 넣습니다.":"For clips without captions, such as podcasts, the captured audio is transcribed with Chrome's speech recognition and used as the card's text.","편":"items","편집함":"Edited","펼치기":"Expand","폴더 밖으로 꺼내기":"Take out of the folder","폴더 밖으로 꺼냈습니다":"Taken out of the folder","폴더 이름":"Folder name","폴더 이름 바꾸기":"Rename folder","폴더 지우기":"Delete folder","폴더가 비어 있습니다":"The folder is empty","폴더를 지웠습니다":"Folder deleted","폴더에 넣기":"Move to folder","폴더에 넣기…":"Move to folder…","표시했습니다 — 이 책의 “킨들에서 열기”는 이제 킨들 앱으로 넘깁니다":"Marked — “Open in Kindle” for this book now hands it to the Kindle app","표지":"Covers","표지 그림 주소":"Cover image address","표지 보기에서 “선택”으로 여러 개를 골라 폴더에 넣거나 지우고, 끌어서 차례를 바꿉니다":"In the cover view, use “Select” to pick several and move them into a folder or delete them, and drag to reorder","표지로 보기 — 끌어서 차례와 폴더를 바꿉니다":"Cover grid — drag to reorder or file into folders","표지를 눌러 고르세요":"Click covers to select them","표지를 폴더로 끌어다 놓거나, ‘선택’ 으로 골라 ‘폴더에 넣기’ 를 누르세요.":"Drag covers onto the folder, or use “Select” and then “Move to folder”.","프라임 비디오":"Prime Video","프랑스 · amazon.fr":"France · amazon.fr","플레이어의 자막을 켜 두면 화면에 나온 자막이 글이 됩니다.":"With the player’s subtitles on, the subtitles shown on screen become the text.","하루 퀴즈 한도":"Daily quiz limit","하루에 몇 번":"Times a day","하루에 볼 카드":"Cards per day","하루에 볼 카드 수에는 퀴즈도 들어갑니다. 그날 몫을 마치면 다음 날까지 다시 나오지 않습니다.":"Quizzes count towards the cards per day. Once the day’s share is done, nothing comes back until the next day.","하루에 여러 번으로 나누면 카드도 그만큼 나뉘고, 둘째 묶음부터는 정한 시각이 되어야 열립니다. 첫 묶음은 아침부터 볼 수 있습니다.":"Splitting the day into several rounds splits the cards too; from the second round on, a round opens at its set time. The first round is open from the morning.","하루에 한 번 저절로 가져오게 할 수 있습니다":"It can import by itself once a day","하루에 한 번 저절로 가져오기":"Import automatically once a day","하루에 한 번만 나옵니다 — 하루 몇 장 · 몇 번 · 몇 시에 볼지는 설정에서 정합니다":"It comes up once a day — set how many cards, how many times and at what time in Settings","하이라이트 더하기":"Add highlight","하이라이트 카드":"Highlight cards","하이라이트를 찾지 못했습니다 — 킨들의 documents/My Clippings.txt 파일이 맞는지 확인하세요":"No highlights were found — check that this is the Kindle's documents/My Clippings.txt file","하트를 누르면 아끼는 문장에 모입니다":"Press the heart to keep a card in Treasured","학교 계정으로 로그인하고 과목 화면을 엽니다.":"Log in with your university account and open a course page.","한 번":"Once","한 번 더":"Once more","한 번 더 그었어요 — 같은 곳을 다시 끌면 지워져요":"Marked once more — drag over the same words again to remove it","한 번에 8,000자까지 밑줄 그을 수 있습니다":"You can highlight up to 8,000 characters at a time","한 번에 {0}장쯤":"About {0} cards each time","한 줄씩 목록으로 보기":"One line each","함께 나온 말":"In common","합쳐서 로그인":"Merge and log in","형광펜":"Highlighter","형식을 EPUB · MOBI 로 고르면 “킨들로 보내기”가 나옵니다":"Choose EPUB or MOBI as the format and “Send to Kindle” appears","호주 · amazon.com.au":"Australia · amazon.com.au","홈 화면에 추가":"Add to Home Screen","화면 글":"Display language","화면에 뜨는 판에서 “이 페이지만” 또는 “모든 페이지 받기”를 누릅니다 (검색 결과는 “실린 n개 받기”).":"In the panel that appears press “This page only” or “Download all pages” (for search results: “Download the n loaded”).","화면을 그리지 못했습니다":"Could not draw the screen","확인":"OK","확인 메일을 다시 보냈습니다":"Confirmation e-mail sent again","확인 메일을 보냈습니다 — 메일의 링크를 눌러 주세요":"Confirmation e-mail sent — open the link in the e-mail","확인용 이메일":"E-mail to confirm","확인을 위해 계정의 이메일 주소를 적어 주세요":"To confirm, type the account's e-mail address","확장 프로그램":"Extension","확장 프로그램 내려받기":"Download the extension","확장 프로그램 설치":"Install the extension","확장 프로그램 없이 옮기려면 킨들 기기를 USB 로 연결해 documents/My Clippings.txt 를 “파일에서 가져오기”에 넣으세요.":"To move them without the extension, connect the Kindle by USB and put documents/My Clippings.txt into “Import from a file”.","확장 프로그램으로 모으고, 웹과 아이폰에서 되새깁니다":"Collect with the extension, recall on the web and iPhone","확장 프로그램은 컴퓨터의 크롬에서 설치합니다. 휴대폰에서는 이 사이트를 홈 화면에 추가해 되새깁니다.":"The extension is installed in Chrome on a computer. On a phone, add this site to the Home Screen and recall there.","확장 프로그램을 먼저 설치해야 합니다. 설치 파일은 이 확장 프로그램에 맞춰 그때 만들어집니다.":"Install the extension first. The installer is generated on the spot to match your extension.","확장 프로그램을 새로 고쳐 주세요 — chrome://extensions 에서 밑줄의 새로 고침(↻)을 누른 뒤 이 페이지도 새로 고칩니다":"Reload the extension — press reload (↻) on Mitjul's card at chrome://extensions, then reload this page too","확장 프로그램을 설치한 크롬에서 그 사이트를 열면, 페이지 안에 받기 단추가 나옵니다.":"Open the site in a Chrome that has the extension installed, and download buttons appear inside the page.","확장 프로그램의 설정에서 켭니다":"Turn it on in the extension's settings","확장 프로그램이 새로 실렸습니다 — 이 페이지를 새로 고쳐 주세요":"The extension was reloaded — reload this page","확장 프로그램이 아마존에서 킨들 하이라이트를 한 번에 가져옵니다.":"The extension imports your Kindle highlights from Amazon in one go.","회색":"Grey","회색 자막 버리기":"Discard grey captions","회색 자막을 버렸습니다":"Grey captions discarded","회원가입":"Sign up","휴대폰":"Phone","흐린 글은 구간 앞뒤 몇 초와, 담다가 잠깐 멈춘 사이의 자막입니다. 끌어서 고른 부분만 카드의 글로 남길 수 있고, 휴지통을 누르면 흐린 글을 버립니다.":"The faded text is the captions from a few seconds before and after the clip and from the times you paused. You can keep only a part you select by dragging as the card's text, and the trash button discards the faded text.","＋ 새 캔버스…":"＋ New canvas…"});
  i.addHtml("en", {"pop.brand":"Mitjul","pop.open":"Open Mitjul ↗","pop.title":"Mitjul"});
})(typeof globalThis !== 'undefined' ? globalThis : this);
;
/* lib/util.js */
/*
 * 밑줄(Mitjul) – 공용 유틸 (웹 · 크롬 확장 · node 테스트 공용, 아이폰 앱은 같은 규칙을 Swift 로 옮겨 쓴다)
 * 해시로 만드는 id, 날짜(새벽 4시에 하루가 바뀜), 답 맞추기, CSV, 작은 도우미들
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  (root.Mitjul = root.Mitjul || {}).util = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로

  const DAY = 86400000;
  const ROLLOVER_H = 4; // 새벽 4시 전의 복습은 전날 것으로 친다 (밤늦게 하는 사람을 위해 — Anki 와 같은 규칙)
  const enc = new TextEncoder();

  /** FNV-1a 32비트 (UTF-8 바이트 기준 — Swift 쪽과 결과가 같아야 한다) */
  function fnv1a(str, seed) {
    let h = seed === undefined ? 0x811c9dc5 : seed >>> 0;
    const b = enc.encode(String(str));
    for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }
  /** 문자열 → 14글자 id 조각 (서로 다른 씨앗의 FNV 두 개) */
  function hashId(str) {
    return fnv1a(str, 0x811c9dc5).toString(36).padStart(7, '0') + fnv1a(str, 0x9747b28c).toString(36).padStart(7, '0');
  }
  /** 공백 정리 + NFC */
  function normText(s) { return String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim(); }

  /** 같은 책·글·영상은 어느 기기에서 만들어도 같은 id 가 되게 한다 */
  function sourceId(type, key) { return 's_' + hashId(String(type) + '|' + normText(key).toLowerCase()); }
  function highlightId(srcId, text, loc) { return 'h_' + hashId(String(srcId) + '|' + normText(text).slice(0, 240) + '|' + normText(loc)); }
  function linkId(a, b) { return 'l_' + hashId(a + '>' + b); }
  let uidSeq = 0;
  function uid(prefix) {
    uidSeq = (uidSeq + 1) % 1296;
    return (prefix || 'x_') + Date.now().toString(36) + uidSeq.toString(36).padStart(2, '0') + Math.floor(Math.random() * 46656).toString(36).padStart(3, '0');
  }

  /** 주소에서 추적용 꼬리표·해시를 떼어 같은 글을 같은 것으로 본다 */
  function cleanUrl(url) {
    try {
      const u = new URL(url);
      u.hash = '';
      const drop = [];
      u.searchParams.forEach((v, k) => { if (/^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|smid$|smtyp$|ref$|ref_src$|mod$|st$|reflink$|unlocked_article_code$|share$|igshid$|si$)/i.test(k)) drop.push(k); });
      for (const k of drop) u.searchParams.delete(k);
      let s = u.toString();
      if (s.endsWith('?')) s = s.slice(0, -1);
      return s.replace(/\/$/, '');
    } catch (e) { return String(url || ''); }
  }
  /** 지금 브라우저: 'edge' · 'chrome' (크롬과, 따로 가리지 않는 그 밖의 크로미움 브라우저). 설치 안내 · 내려받기 안내가 브라우저마다 다르다 */
  function browser() {
    try {
      const nav = globalThis.navigator;
      if (!nav) return 'chrome';
      const brands = nav.userAgentData && nav.userAgentData.brands;
      if (brands && Array.prototype.some.call(brands, (b) => /Microsoft Edge/i.test(String(b && b.brand)))) return 'edge';
      return /\bEdg\//.test(String(nav.userAgent || '')) ? 'edge' : 'chrome';
    } catch (e) { return 'chrome'; }
  }
  /** 버전 a 가 b 보다 새것인가 ('1.10.0' 은 '1.9.2' 보다 새것). 숫자와 점으로 된 것만 견준다 — 알 수 없는 글은 false */
  function newerVersion(a, b) {
    const ok = (v) => typeof v === 'string' && /^\d+(\.\d+){0,3}$/.test(v);
    if (!ok(a) || !ok(b)) return false;
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
    return false;
  }
  /** 확장 프로그램 관리 화면의 주소 (웹 페이지는 열 수 없다 — 주소창에 적어 넣는다) */
  const extensionsUrl = (b) => ((b || browser()) === 'edge' ? 'edge://extensions' : 'chrome://extensions');

  function youtubeId(url) {
    try {
      const u = new URL(url);
      if (/(^|\.)youtu\.be$/.test(u.hostname)) return u.pathname.slice(1).split('/')[0] || null;
      if (/(^|\.)youtube(-nocookie)?\.com$/.test(u.hostname)) {
        if (u.pathname === '/watch') return u.searchParams.get('v');
        const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/);
        if (m) return m[1];
      }
    } catch (e) { /* ignore */ }
    return null;
  }

  // ── 킨들 책을 여는 주소 ──
  // 새 맥용 킨들 앱은 kindle://book 링크를 받아도 앱만 뜨고 책은 열지 않는다 (아마존 노트북의 "Open in Kindle" 도 마찬가지).
  // 그래서 컴퓨터에서는 크롬에서 그 책이 바로 열리는 킨들 웹 리더 주소를, 전화기에서는 그 자리까지 가는 앱 링크를 쓴다.
  // 다만 아마존이 웹 리더에서 열어 주지 않는 책이 있다 ("Kindle App Is Required" — 단추는 서재로 돌아가는 것뿐).
  // 확장 프로그램이 그 화면을 알아채면 책에 appOnly 표식을 남기고, 그런 책은 어느 기기에서든 킨들 앱으로 넘긴다.
  const KINDLE_READERS = {
    'amazon.com': 'https://read.amazon.com', 'amazon.co.jp': 'https://read.amazon.co.jp', 'amazon.co.uk': 'https://read.amazon.co.uk',
    'amazon.ca': 'https://read.amazon.ca', 'amazon.com.au': 'https://read.amazon.com.au', 'amazon.in': 'https://read.amazon.in',
    'amazon.de': 'https://lesen.amazon.de', 'amazon.fr': 'https://lire.amazon.fr', 'amazon.es': 'https://leer.amazon.es',
    'amazon.it': 'https://leggi.amazon.it', 'amazon.com.br': 'https://ler.amazon.com.br', 'amazon.com.mx': 'https://leer.amazon.com.mx',
  };
  /** 'https://lesen.amazon.de/notebook' · 'read.amazon.co.jp' · 'amazon.de' → 'amazon.de' (우리가 아는 아마존이 아니면 '') */
  function amazonSite(v) {
    let host = String(v || '').trim().toLowerCase();
    if (!host) return '';
    host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/[/?#].*$/, '').replace(/^[^@]*@/, '').replace(/:\d+$/, '');
    const m = host.match(/(?:^|\.)(amazon\.(?:com\.au|com\.br|com\.mx|co\.jp|co\.uk|com|ca|in|de|fr|es|it))$/);
    return m ? m[1] : '';
  }
  /** 그 아마존의 킨들 웹 리더 (모르면 미국) */
  function kindleReader(site) { return KINDLE_READERS[amazonSite(site)] || KINDLE_READERS['amazon.com']; }
  function kindleId(asin) { const a = String(asin || '').trim(); return /^[A-Za-z0-9_-]{4,64}$/.test(a) ? a : ''; }
  /** 크롬에서 그 책이 바로 열리는 주소 (킨들 웹 리더) */
  function kindleWebUrl(asin, site) { const a = kindleId(asin); return a ? kindleReader(site) + '/?asin=' + a : ''; }
  /** 킨들 앱에서 그 책의 그 자리를 여는 주소 — loc 은 'Location 1,234' 같은 글 (쪽 번호뿐이면 책만 연다) */
  function kindleAppUrl(asin, loc) {
    const a = kindleId(asin);
    if (!a) return '';
    const m = String(loc || '').match(/^Location\s+(\d[\d,]*)/i);
    return 'kindle://book?action=open&asin=' + a + (m ? '&location=' + m[1].replace(/,/g, '') : '');
  }
  /** 이 기기에서 킨들 책을 어디로 열까: 'web' (크롬) | 'app' (킨들 앱). 고른 것이 없으면 기기를 보고 정한다 */
  function kindleOpenMode(pref, ua) {
    if (pref === 'web' || pref === 'app') return pref;
    return /iPhone|iPod|Android.*Mobile/i.test(String(ua || '')) ? 'app' : 'web';
  }
  /**
   * 킨들 책을 여는 주소들 { mode, url, web, app, appOnly, forced } — o: { site, loc, pref, ua, appOnly }
   * appOnly: 아마존이 웹 리더에서 열어 주지 않는 책 — 이 기기에서 무엇을 골랐든 킨들 앱으로 넘긴다 (웹은 막다른 화면이다)
   * forced:  원래는 웹으로 열 기기인데 그 때문에 앱으로 바뀌었다 (왜 앱이 뜨는지 알려 줄 때 쓴다)
   */
  function kindleOpen(asin, o) {
    const p = o || {};
    const appOnly = !!p.appOnly;
    const usual = kindleOpenMode(p.pref, p.ua);
    const mode = appOnly ? 'app' : usual;
    const web = kindleWebUrl(asin, p.site), app = kindleAppUrl(asin, p.loc);
    return { mode, url: mode === 'app' ? app : web, web, app, appOnly, forced: appOnly && usual !== 'app' };
  }
  /** 킨들 웹 리더의 책 주소('https://read.amazon.com/?asin=B00…')에서 책 번호를 꺼낸다 (킨들 웹 리더가 아니거나 번호가 없으면 '') */
  function kindleAsinOf(url) {
    let u;
    try { u = new URL(String(url || '')); } catch (e) { return ''; }
    if (!/^https?:$/.test(u.protocol)) return '';
    const origin = 'https://' + u.hostname.toLowerCase();
    if (!Object.keys(KINDLE_READERS).some((k) => KINDLE_READERS[k] === origin)) return '';
    if (/^\/(notebook|kindle-library)(\/|$)/i.test(u.pathname)) return '';   // 노트북 · 서재는 책을 읽는 화면이 아니다
    return kindleId(u.searchParams.get('asin'));
  }
  /** 책 안의 자리를 한글로: 'Location 1,234' → '위치 1,234' · 'Page 12' → '12쪽' (그 밖의 글은 그대로) */
  function locText(loc) {
    const t = String(loc || '');
    let m = t.match(/^Location\s+([\d,]+)/i);
    if (m) return TR`위치 ${m[1]}`;
    m = t.match(/^Page\s+(\S+)/i);
    if (m) return TR`${m[1]}쪽`;
    return t;
  }
  /**
   * 이 기기의 킨들 앱이 링크를 받아도 책까지 열어 주지 않는가 — 맥(새 킨들 앱)이 그렇다. 그런 기기에서는 책 제목을 복사해 주고
   * 앱에서 찾는 법을 알려 준다. 아이패드는 사파리가 맥인 척하지만 손가락 입력이 있어서 가려낸다 (touch: navigator.maxTouchPoints)
   */
  function kindleAppNeedsSearch(ua, touch) {
    const s = String(ua || '');
    return /Macintosh|Mac OS X/i.test(s) && !/iPhone|iPad|iPod/i.test(s) && !(Number(touch) > 1);
  }

  // ── 날짜 ──
  function startOfDay(ms) { const d = new Date(ms - ROLLOVER_H * 3600000); d.setHours(0, 0, 0, 0); return d.getTime() + ROLLOVER_H * 3600000; }
  function endOfDay(ms) { return startOfDay(ms) + DAY - 1; }
  /** 'YYYY-MM-DD' (그 기기의 시간대, 새벽 4시 기준) */
  function dayKey(ms) {
    const d = new Date(ms - ROLLOVER_H * 3600000);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dayKeyToMs(key) { const p = String(key).split('-').map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1, 12).getTime(); }
  function addDays(key, n) { const p = String(key).split('-').map(Number); const d = new Date(p[0], p[1] - 1, p[2] + n, 12); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fmtDate(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    const lang = globalThis.Mitjul && globalThis.Mitjul.i18n;
    if (lang && lang.en) { try { return d.toLocaleDateString(lang.locale(), { year: 'numeric', month: 'short', day: 'numeric' }); } catch (e) { /* 아래로 */ } }
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
  }
  /** 초 → 1:02:03 / 2:03 */
  function fmtClock(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(r).padStart(2, '0');
  }
  /** 며칠 → "내일" · "3일 뒤" · "2주 뒤" · "3개월 뒤" · "1년 뒤" */
  function fmtInterval(days) {
    const d = Math.max(0, Math.round(days));
    if (d <= 0) return TR('곧');
    if (d === 1) return TR('내일');
    if (d < 14) return TR`${d}일 뒤`;
    if (d < 60) return TR`${Math.round(d / 7)}주 뒤`;
    if (d < 365) return TR`${Math.round(d / 30)}개월 뒤`;
    const y = Math.round(d / 36.5) / 10;
    return TR`${y % 1 ? y.toFixed(1) : String(y)}년 뒤`;
  }

  // ── 씨앗 있는 무작위 (같은 날에는 어느 기기에서나 같은 순서가 나오게) ──
  function seededRandom(seedStr) {
    let a = fnv1a(seedStr, 0x811c9dc5) || 1;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /** 날짜와 id 로 정해지는 0~1 값 — 순서를 정할 때 쓴다 */
  function rank(seed, id) { return fnv1a(seed + '|' + id, 0x9747b28c) / 4294967296; }

  // ── 답 맞추기 (빈칸 채우기) ──
  function normAnswer(s) {
    return String(s == null ? '' : s).normalize('NFC').toLowerCase().replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[^\p{L}\p{N}']+/gu, ' ').trim();
  }
  function levenshtein(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    // 이웃한 두 글자의 자리가 바뀐 것(retrun ↔ return)도 한 번으로 센다
    let pp = new Array(n + 1), prev = new Array(n + 1), cur = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      cur[0] = i;
      for (let j = 1; j <= n; j++) {
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, pp[j - 2] + 1);
        cur[j] = v;
      }
      const t = pp; pp = prev; prev = cur; cur = t;
    }
    return prev[n];
  }
  /** 'exact' 정확히 · 'close' 오타 한두 글자 · 'wrong' */
  function checkAnswer(input, answer) {
    const a = normAnswer(input), b = normAnswer(answer);
    if (!a) return 'wrong';
    if (a === b) return 'exact';
    const ca = Array.from(a), cb = Array.from(b);
    const allow = cb.length >= 10 ? 2 : (cb.length >= 5 ? 1 : 0);
    return allow && levenshtein(ca, cb) <= allow ? 'close' : 'wrong';
  }

  // ── CSV (RFC 4180) ──
  function parseCSV(text) {
    const rows = [];
    let row = [], cell = '', q = false;
    const s = String(text || '').replace(/^\ufeff/, '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) {
        if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && s[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else cell += c;
    }
    row.push(cell);
    if (row.length > 1 || row[0] !== '') rows.push(row);
    return rows;
  }
  /** 표 계산 프로그램(엑셀 · 넘버스)이 수식으로 읽지 않게, = + - @ 로 시작하는 칸은 앞에 작은따옴표를 붙인다 (남의 글 제목이 수식이 되는 것을 막는다) */
  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  /** csvCell 이 붙인 작은따옴표를 뗀다 (내보낸 파일을 다시 가져올 때) */
  function csvPlain(v) { return String(v == null ? '' : v).replace(/^'(?=[=+\-@\t\r])/, ''); }
  function toCSV(rows) { return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'; }

  function escapeHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  /** Supabase Storage 경로에 쓸 수 있는 이름 */
  function safeName(s) { return String(s || '').replace(/[^A-Za-z0-9._-]/g, '_'); }
  function debounce(fn, ms) { let t = null; const w = function () { const a = arguments, self = this; clearTimeout(t); t = setTimeout(() => { t = null; fn.apply(self, a); }, ms); }; w.flush = function () { if (t) { clearTimeout(t); t = null; fn(); } }; return w; }
  function bytesToBase64(bytes) {
    if (typeof btoa !== 'function') return Buffer.from(bytes).toString('base64');
    let s = '';
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(s);
  }
  function base64ToBytes(b64) {
    if (typeof atob !== 'function') return new Uint8Array(Buffer.from(b64, 'base64'));
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  /** 태그 정리: 앞뒤 공백·# 제거, 빈 것·중복 제거 (순서 유지) */
  function cleanTags(list) {
    const out = [], seen = new Set();
    for (const t of Array.isArray(list) ? list : String(list || '').split(/[,\n]/)) {
      const v = normText(t).replace(/^#+/, '').trim();
      const k = v.toLowerCase();
      if (v && !seen.has(k)) { seen.add(k); out.push(v); }
    }
    return out;
  }

  /**
   * 웹 주소(http · https)만 받는다 — 아니면 ''.
   * 페이지가 내놓은 주소(canonical · og:url)나 가져온 파일의 주소가 javascript: 같은 것이면 링크로 만들면 안 된다.
   */
  function webUrl(v) {
    const s = String(v == null ? '' : v).trim();
    if (!s || s.length > 4000 || !/^https?:\/\//i.test(s)) return '';
    try { return new URL(s).hostname ? s : ''; } catch (e) { return ''; }
  }
  /** 두 주소가 같은 사이트인가 (www. · m. · mobile. · amp. 은 떼고 견준다) */
  function siteOf(url) {
    try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname.toLowerCase().replace(/^(www|m|mobile|amp)\./, '') : ''; } catch (e) { return ''; }
  }
  function sameSite(a, b) { const x = siteOf(a); return !!x && x === siteOf(b); }
  /**
   * 서버(Postgres jsonb)가 받을 수 있는 글자열로 만든다:
   * 짝 잃은 서로게이트(반으로 잘린 이모지)는 U+FFFD 로, NUL 은 지운다. 이런 글자가 하나라도 있으면 서버가 그 묶음을 통째로 거절한다.
   */
  function wellFormed(v) {
    let s = String(v);
    if (s.indexOf('\u0000') !== -1) s = s.split('\u0000').join('');
    if (typeof s.isWellFormed === 'function') return s.isWellFormed() ? s : s.toWellFormed();
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff) {
        const d = s.charCodeAt(i + 1);
        if (d >= 0xdc00 && d <= 0xdfff) { out += s[i] + s[i + 1]; i++; } else out += '\ufffd';
      } else if (c >= 0xdc00 && c <= 0xdfff) out += '\ufffd';
      else out += s[i];
    }
    return out;
  }
  /** 글자열을 n 단위까지 자른다 — 이모지를 반으로 가르지 않는다 (fromEnd: 뒤에서부터 n 단위) */
  function cut(v, n, fromEnd) {
    const s = String(v == null ? '' : v);
    if (s.length <= n) return s;
    if (fromEnd) { let b = s.length - n; const c = s.charCodeAt(b); if (c >= 0xdc00 && c <= 0xdfff) b++; return s.slice(b); }
    let e = n; const c = s.charCodeAt(e - 1);
    if (c >= 0xd800 && c <= 0xdbff) e--;
    return s.slice(0, e);
  }
  /** 문서 안의 모든 글자열을 wellFormed 로 다듬은 사본 (위험한 키 __proto__ · constructor · prototype 은 버린다) */
  function scrub(v, depth) {
    const d = depth || 0;
    if (typeof v === 'string') return wellFormed(v);
    if (v === null || typeof v !== 'object') return typeof v === 'number' && !isFinite(v) ? null : v;
    if (d > 24) return null;
    if (Array.isArray(v)) return v.map((x) => scrub(x, d + 1));
    const out = {};
    for (const k of Object.keys(v)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      const x = scrub(v[k], d + 1);
      if (x !== undefined) out[wellFormed(k)] = x;
    }
    return out;
  }

  // ── 구간 카드의 앞뒤 자막 (ctx) ──
  //   ctx = { t: 이어 붙인 자막, on: [[시작 글자, 끝 글자], …] }
  //   t 의 on 자리가 카드의 글(밑줄)이고, 나머지는 회색으로 보여 주는 것 — 구간 앞뒤 몇 초와, 담다가 잠깐 멈춘 사이의 자막.
  //   카드의 글을 손으로 고치면 on 자리와 달라진다 → 그때는 [앞 회색][카드의 글][뒤 회색] 으로 보여 준다.
  const CTX_MAX = 24000;
  function ctxClean(ctx) {
    if (!ctx || typeof ctx !== 'object' || typeof ctx.t !== 'string') return null;
    const t = cut(wellFormed(ctx.t), CTX_MAX);
    if (!t.trim()) return null;
    const list = [];
    for (const r of Array.isArray(ctx.on) ? ctx.on.slice(0, 80) : []) {
      if (!Array.isArray(r)) continue;
      const s = Math.floor(Number(r[0])), e = Math.floor(Number(r[1]));
      if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
      const a = Math.max(0, Math.min(t.length, s)), b = Math.max(0, Math.min(t.length, e));
      if (b > a) list.push([a, b]);
    }
    list.sort((x, y) => x[0] - y[0]);
    const on = [];
    for (const r of list) { const last = on[on.length - 1]; if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]); else on.push([r[0], r[1]]); }
    return { t, on };
  }
  const oneLine = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  /** ctx 의 밑줄 자리만 이은 글 */
  function ctxText(ctx) {
    const c = ctxClean(ctx);
    return c ? oneLine(c.on.map((r) => c.t.slice(r[0], r[1])).join(' ')) : '';
  }
  /**
   * 보여 줄 조각들 [{ text, on, at }] — on: 카드의 글(검게) / 아니면 회색. at = ctx.t 에서의 시작 글자 (손으로 고친 글 조각은 -1).
   * text = 카드의 지금 글.
   */
  function ctxSegs(ctx, text) {
    const c = ctxClean(ctx);
    const cur = String(text == null ? '' : text);
    if (!c) return cur.trim() ? [{ text: cur, on: true, at: -1 }] : [];
    const out = [];
    const push = (s, e, on) => { if (e > s) out.push({ text: c.t.slice(s, e), on, at: s }); };
    if (!c.on.length) {
      push(0, c.t.length, false);
      if (cur.trim()) out.push({ text: cur, on: true, at: -1 });
    } else if (ctxText(c) === oneLine(cur)) {
      let p = 0;
      for (const r of c.on) { push(p, r[0], false); push(r[0], r[1], true); p = r[1]; }
      push(p, c.t.length, false);
    } else {
      push(0, c.on[0][0], false);
      if (cur.trim()) out.push({ text: cur, on: true, at: -1 });
      push(c.on[c.on.length - 1][1], c.t.length, false);
    }
    return out;
  }
  /** 고른 자리 [s, e) 를 밑줄로 삼는다 — 낱말 가운데를 자르지 않게 낱말 끝까지 넓힌다. 반환 { ctx, text } (고른 것이 없으면 null) */
  function ctxPick(ctx, s, e) {
    const c = ctxClean(ctx);
    if (!c) return null;
    const t = c.t;
    let a = Math.max(0, Math.min(t.length, Math.min(s, e))), b = Math.max(0, Math.min(t.length, Math.max(s, e)));
    while (a < b && /\s/.test(t[a])) a++;
    while (b > a && /\s/.test(t[b - 1])) b--;
    if (b <= a) return null;
    // 빈칸 없이 이어 쓰는 글자(한자 · 가나)는 낱말의 끝을 알 수 없으니 넓히지 않는다
    const wordy = (ch) => !!ch && !/\s/.test(ch) && !/[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/.test(ch);
    for (let n = 0; n < 40 && a > 0 && wordy(t[a - 1]) && wordy(t[a]); n++) a--;
    for (let n = 0; n < 40 && b < t.length && wordy(t[b]) && wordy(t[b - 1]); n++) b++;
    const next = { t, on: [[a, b]] };
    return { ctx: next, text: ctxText(next) };
  }

  // ── 받아 적기 ──
  /** 받아 적을 수 있는 말 (크롬의 말 인식에 넘기는 이름 · 보여 줄 이름) */
  const SPEECH_LANGS = [['ko-KR', '한국어'],   /* i18n:skip — 말의 제 이름이라 옮기지 않는다 */ ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['ja-JP', '日本語'], ['zh-CN', '中文'], ['es-ES', 'Español'], ['fr-FR', 'Français'], ['de-DE', 'Deutsch'], ['it-IT', 'Italiano'], ['pt-BR', 'Português']];
  /**
   * 글(편 제목 · 방송 이름)의 글자와 언어 이름(ko · en-NZ)에서 받아 적을 말을 고른다. 모르면 ''.
   * 글자가 주로 한글 · 가나 · 한자이면 그 말, 아니면 언어 이름을 따른다.
   * (로마자 제목에 한글이 조금 섞인 것 — 넷플릭스 한국어 화면의 "Educators 1화" — 은 한국어 방송이 아니다)
   */
  function letters(text) {
    // 회차 표시(시즌 1 · 12화 · 第3話)는 사이트 화면의 언어일 뿐이라 빼고 센다
    const t = String(text || '').replace(/(시즌|에피소드|シーズン)\s*\d+|제?\s*\d+\s*(화|회|부|편)|第?\s*\d+\s*[話话集期季]/g, ' ');
    const n = (re) => (t.match(re) || []).length;
    return { ko: n(/[\uAC00-\uD7A3]/g), ja: n(/[\u3040-\u30FF]/g), zh: n(/[\u4E00-\u9FFF]/g), latin: n(/[A-Za-z\u00C0-\u024F]/g) };
  }
  /** 글이 주로 로마자인가 (한글 · 가나 · 한자가 없거나 조금만 섞였다) — 화면 말이 한국어여도 방송은 그 말이 아닐 수 있다 */
  function latinText(text) {
    const c = letters(text);
    return c.latin >= 3 && (c.ko + c.ja + c.zh) * 2 < c.latin;
  }
  function speechLang(text, langName) {
    const { ko, ja, zh, latin } = letters(text);
    if (ko + ja + zh > 0 && (ko + ja + zh) * 2 >= latin) {   // 한글 · 한자 한 글자는 로마자 두어 자의 몫이다
      if (ko && ko >= ja) return 'ko-KR';
      if (ja) return 'ja-JP';
      return 'zh-CN';
    }
    const p = String(langName || '').trim().toLowerCase().replace(/_/g, '-');
    if (!p) return '';
    const exact = SPEECH_LANGS.find((x) => x[0].toLowerCase() === p);
    if (exact) return exact[0];
    const base = p.split('-')[0];
    const near = SPEECH_LANGS.find((x) => x[0].toLowerCase().split('-')[0] === base);
    return near ? near[0] : '';
  }

  // ── 기기 종류 · 글쇠 이름 ──
  /** 이 기기: 'mac' | 'win' | 'ios' | 'android' | 'linux' | '' (nav 를 주지 않으면 지금 브라우저) */
  function osOf(nav) {
    const n = nav || (typeof navigator !== 'undefined' ? navigator : null);
    if (!n) return '';
    const p = String((n.userAgentData && n.userAgentData.platform) || n.platform || '');
    const ua = String(n.userAgent || '');
    if (/iPhone|iPad|iPod/.test(p) || /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(p) && Number(n.maxTouchPoints) > 1)) return 'ios';
    if (/Android/i.test(p) || /Android/i.test(ua)) return 'android';
    if (/Win/i.test(p) || /Windows/i.test(ua)) return 'win';
    if (/Mac/i.test(p) || /Macintosh/.test(ua)) return 'mac';
    if (/Linux|CrOS|X11/i.test(p + ' ' + ua)) return 'linux';
    return '';
  }
  /** 글쇠 이름: 맥은 기호(⌘ ⌥ ⇧), 그 밖은 낱말(Ctrl Alt Shift) */
  function keyNames(os) {
    const mac = (os === undefined ? osOf() : os) !== 'win' && (os === undefined ? osOf() : os) !== 'linux' && (os === undefined ? osOf() : os) !== 'android';
    return { mac, mod: mac ? '⌘' : 'Ctrl', alt: mac ? '⌥' : 'Alt', shift: mac ? '⇧' : 'Shift', enter: mac ? '⏎' : 'Enter', plus: mac ? '' : '+' };
  }
  /** 글쇠 묶음: combo(['mod', 'K']) → '⌘K' (맥) · 'Ctrl+K' (윈도우) */
  function combo(parts, os) { const k = keyNames(os); return parts.map((p) => (Object.prototype.hasOwnProperty.call(k, p) && typeof k[p] === 'string' ? k[p] : p)).join(k.plus); }

  return {
    SPEECH_LANGS, speechLang, latinText, osOf, keyNames, combo, ctxClean, ctxText, ctxSegs, ctxPick,
    webUrl, siteOf, sameSite, wellFormed, cut, scrub,
    DAY, ROLLOVER_H, fnv1a, hashId, normText, sourceId, highlightId, linkId, uid, cleanUrl, browser, extensionsUrl, newerVersion, youtubeId,
    amazonSite, kindleReader, kindleWebUrl, kindleAppUrl, kindleOpenMode, kindleOpen, kindleAsinOf, kindleAppNeedsSearch, locText,
    startOfDay, endOfDay, dayKey, dayKeyToMs, addDays, fmtDate, fmtClock, fmtInterval, seededRandom, rank,
    normAnswer, levenshtein, checkAnswer, parseCSV, toCSV, csvCell, csvPlain, escapeHtml, safeName, debounce,
    bytesToBase64, base64ToBytes, cleanTags,
  };
});
;
/* lib/srs.js */
/*
 * 밑줄(Mitjul) – 복습 간격 (망각 곡선 · Anki 식 간격 반복)
 *
 * 두 가지 카드가 있다.
 *  1) 퀴즈 카드(빈칸 채우기 · 질문과 답): Anki(SM-2) 방식. 답한 뒤 다시/어려움/알맞음/쉬움 으로 다음 간격이 정해진다.
 *     - 새 카드: 다시 = 10분 뒤(같은 복습 안에서 한 번 더), 어려움·알맞음 = 내일, 쉬움 = 4일 뒤
 *     - 복습 카드: 어려움 ×1.2, 알맞음 ×ease(기본 2.5), 쉬움 ×ease×1.3. 늦게 본 날수도 조금 쳐 준다.
 *     - 틀리면(다시) 간격이 1/4 로 줄고 ease 가 0.2 내려간다 (최소 1.3).
 *  2) 그냥 다시 읽는 하이라이트: 잊을 만하면 다시 보이게, 볼 때마다 간격이 2.5배씩 늘어난다 (1→3→8→20→50→125→313→365일).
 *     카드마다 '자주(절반)/보통/가끔(2배)/아주 가끔(4배)' 을 정할 수 있고, 책·글 단위로도 정할 수 있다.
 *
 * 상태: { due(다음에 볼 때, ms), ivl(간격, 일), ease, reps, lapses, last(마지막으로 본 때), f(빈도 배수) }
 * 아이폰 앱(ios/…/SRS.swift)이 똑같은 계산을 한다 — tests/unit 이 만든 값으로 양쪽을 맞춰 본다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  (root.Mitjul = root.Mitjul || {}).srs = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DAY = 86400000, MIN = 60000;
  const AGAIN = 1, HARD = 2, GOOD = 3, EASY = 4;
  const MAX_IVL = 3650, MAX_PASSIVE = 365, PASSIVE_GROWTH = 2.5;

  function fresh() { return { due: 0, ivl: 0, ease: 2.5, reps: 0, lapses: 0, last: 0, f: 1 }; }
  function fill(st) {
    const s = fresh();
    if (st) for (const k of Object.keys(s)) if (typeof st[k] === 'number' && Number.isFinite(st[k])) s[k] = st[k];
    return s;
  }
  function clampEase(e) { return Math.max(1.3, Math.min(3.0, Math.round(e * 100) / 100)); }

  /** 퀴즈 카드에 답했다 → 새 상태 */
  function gradeQuiz(st, rating, now) {
    const s = fill(st);
    const late = s.ivl >= 1 && s.due > 0 ? Math.max(0, Math.floor((now - s.due) / DAY)) : 0;
    let ivl, due;
    if (rating === AGAIN) {
      if (s.ivl >= 1) { s.lapses += 1; s.ease = clampEase(s.ease - 0.2); ivl = Math.max(1, Math.round(s.ivl * 0.25)); }
      else ivl = 0;
      due = now + 10 * MIN;
    } else if (s.ivl < 1) {
      ivl = rating === EASY ? 4 : 1;
      if (rating === HARD) s.ease = clampEase(s.ease - 0.15);
      if (rating === EASY) s.ease = clampEase(s.ease + 0.15);
      due = now + ivl * DAY;
    } else {
      if (rating === HARD) { ivl = Math.max(s.ivl + 1, Math.round(s.ivl * 1.2)); s.ease = clampEase(s.ease - 0.15); }
      else if (rating === EASY) { ivl = Math.max(s.ivl + 1, Math.round((s.ivl + late) * s.ease * 1.3)); s.ease = clampEase(s.ease + 0.15); }
      else ivl = Math.max(s.ivl + 1, Math.round((s.ivl + late / 2) * s.ease));
      ivl = Math.min(ivl, MAX_IVL);
      due = now + ivl * DAY;
    }
    s.ivl = ivl; s.due = due; s.reps += 1; s.last = now;
    return s;
  }

  /** 하이라이트를 복습에서 읽고 넘겼다(간직) → 새 상태. factor = 책·글 빈도 배수 (카드 자신의 배수 f 는 상태 안에 있다) */
  function seenHighlight(st, now, factor) {
    const s = fill(st);
    const base = s.ivl < 1 ? 1 : Math.min(MAX_PASSIVE, Math.max(s.ivl + 1, Math.round(s.ivl * PASSIVE_GROWTH)));
    const k = (s.f > 0 ? s.f : 1) * (factor > 0 ? factor : 1);
    s.ivl = base;
    s.due = now + Math.max(1, Math.round(base * k)) * DAY;
    s.reps += 1; s.last = now;
    return s;
  }

  /** 며칠 뒤에 다시 (예: "내일 다시 보기") — 간격 사다리는 그대로 둔다 */
  function snooze(st, now, days) {
    const s = fill(st);
    s.due = now + Math.max(1, Math.round(days)) * DAY;
    s.last = now;
    return s;
  }

  /** 카드의 빈도 배수를 바꾼다 (0.5 자주 · 1 보통 · 2 가끔 · 4 아주 가끔). 이미 잡힌 다음 날짜도 그에 맞춰 옮긴다 */
  function setFactor(st, f, now) {
    const s = fill(st);
    const old = s.f > 0 ? s.f : 1;
    s.f = f > 0 ? f : 1;
    if (s.due > now && s.last > 0 && s.ivl >= 1) {
      const span = Math.max(DAY, Math.round((s.due - s.last) * (s.f / old)));
      s.due = Math.max(now + DAY, s.last + span);
    }
    return s;
  }

  /** 버튼에 보여 줄 "다음에 볼 때" (일 수; 다시 = 0) */
  function preview(st, rating, now) {
    const n = gradeQuiz(st, rating, now);
    return rating === AGAIN ? 0 : n.ivl;
  }
  function previewSeen(st, now, factor) { return Math.round((seenHighlight(st, now, factor).due - now) / DAY); }

  /** 기억 유지율 추정 (망각 곡선 R = e^(-t/S)): 간격 ivl 일 때 그 간격이 지나면 90% 로 본다 */
  function retention(st, now) {
    const s = fill(st);
    if (!s.last || s.ivl < 1) return s.reps ? 0.5 : 0;
    const t = Math.max(0, (now - s.last) / DAY);
    return Math.exp(Math.log(0.9) * t / s.ivl);
  }

  return { DAY, AGAIN, HARD, GOOD, EASY, MAX_IVL, MAX_PASSIVE, fresh, fill, gradeQuiz, seenHighlight, snooze, setFactor, preview, previewSeen, retention };
});
;
/* lib/store.js */
/*
 * 밑줄(Mitjul) – 이 기기의 저장소
 *
 * 모든 것은 "문서" 하나씩이다: { kind, id, data, mod(고친 때 ms), del(지움 표식), dirty(서버에 아직 안 올림) }
 *   kind: src(책·글·팟캐스트·영상) · hl(하이라이트 카드) · rv(복습 상태) · mc(마스터 퀴즈 카드) · ln(카드 링크)
 *         bd(캔버스) · day(그날 복습 기록) · set(설정)
 * 읽기는 메모리에서 바로, 쓰기는 메모리에 먼저 반영하고 IndexedDB 에 모아 쓴다.
 * 같은 저장소를 여는 다른 창(확장 프로그램의 배경 일꾼 · 앱 탭)에는 BroadcastChannel 로 바뀐 문서를 알린다.
 * 서버와 맞출 때는 "나중에 고친 쪽이 이긴다"(mod 비교). day 문서만 복습한 카드 목록을 합친다.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  (root.Mitjul = root.Mitjul || {}).store = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로

  const keyOf = (kind, id) => kind + ':' + id;
  /** 내용이 같은가 — 키 순서는 따지지 않는다 (서버의 jsonb 는 키 순서를 바꿔 돌려준다) */
  function same(a, b) {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
    const arr = Array.isArray(a);
    if (arr !== Array.isArray(b)) return false;
    if (arr) {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false;
      return true;
    }
    let n = 0;
    for (const k in a) { if (a[k] === undefined) continue; n++; if (!same(a[k], b[k])) return false; }
    for (const k in b) if (b[k] !== undefined) n--;
    return n === 0;
  }

  /**
   * day 문서 합치기: 복습한 카드 목록은 합집합, 숫자는 큰 쪽.
   * 어느 쪽에도 없는 칸은 만들지 않는다 — 만들면 합친 것이 서버 것과 달라져, 방금 올린 것을 받아서 한 번 더 올리게 된다.
   */
  function mergeDay(a, b) {
    const ids = Array.from(new Set([].concat((a && a.ids) || [], (b && b.ids) || [])));
    const out = Object.assign({}, b, a);
    out.ids = ids;
    for (const f of ['quiz', 'ok', 'extra', 'goal', 'open']) {
      if ((a && a[f] != null) || (b && b[f] != null)) out[f] = Math.max(Number((a && a[f]) || 0), Number((b && b[f]) || 0));
    }
    return out;
  }

  /** 서버와 맞춘 기록 (계정마다 다르다) */
  const SYNC_META = ['uid', 'cursor', 'cursorSettled', 'cursorAt', 'lastSync', 'audioTrash', 'audioBlocked', 'audioSkip', 'docSkip'];

  class Store {
    constructor(adapter) {
      this.adapter = adapter || null;
      this.docs = new Map();
      this.metaMap = new Map();
      this.listeners = new Set();
      this.version = 0;
      this.now = () => Date.now();
      this.mergers = { day: mergeDay };
      this._lists = new Map();
      this._pending = new Map();
      this._pendingMeta = new Map();
      this._flushing = Promise.resolve();
      this._inbox = Promise.resolve();   // 다른 창이 알린 변경을 차례대로 받아들이는 줄
      this._timer = null;
      const self = this;
      this.meta = {
        get(k, dflt) { return self.metaMap.has(k) ? self.metaMap.get(k) : dflt; },
        set(k, v) {
          if (v === undefined || v === null) self.metaMap.delete(k); else self.metaMap.set(k, v);
          self._pendingMeta.set(k, v === undefined ? null : v);
          self._schedule();
          self._emit({ meta: [k] });
        },
      };
    }

    async load() {
      if (!this.adapter) return this;
      const all = await this.adapter.loadAll();
      this.docs.clear();
      for (const d of all.docs) this.docs.set(d.k, d);
      this.metaMap = new Map(all.meta);
      this._lists.clear();
      this.version++;
      if (this.adapter.listen) this.adapter.listen((msg) => { this._inbox = this._inbox.then(() => this._fromOtherContext(msg)).catch((e) => { if (root.console) root.console.warn('[밑줄] 다른 창의 변경을 읽지 못함', e); }); });
      return this;
    }
    /** 다른 창(탭 · 확장 프로그램의 배경 일꾼)이 방금 알린 변경을 모두 받아들일 때까지 기다린다 */
    async settled() {
      if (!this.adapter) return;
      await new Promise((r) => setTimeout(r, 0));   // 이미 도착해 줄 서 있는 알림이 먼저 처리되게 한 박자 쉰다
      await this._inbox;
    }
    /**
     * 디스크에 있는 것으로 메모리를 다시 채운다.
     * 계정을 바꾸기 직전처럼, 다른 창이 바꾼 것을 하나도 놓치면 안 될 때 쓴다.
     */
    async refresh() {
      if (!this.adapter) return;
      await this.flush();
      await this._inbox;
      const all = await this.adapter.loadAll();
      this.docs.clear();
      for (const d of all.docs) this.docs.set(d.k, d);
      this.metaMap = new Map(all.meta);
      // 읽는 사이에 이 창에서 바꾼 것은 아직 디스크에 없다 — 그것이 더 새것이다
      for (const d of this._pending.values()) this.docs.set(d.k, d);
      for (const [k, v] of this._pendingMeta) { if (v === null || v === undefined) this.metaMap.delete(k); else this.metaMap.set(k, v); }
      this._lists.clear();
      this.version++;
      this._emit({ keys: all.docs.map((d) => d.k), meta: all.meta.map((m) => m[0]), other: true });
    }

    get(kind, id) { return this.docs.get(keyOf(kind, id)); }
    /** 지워지지 않은 문서의 data (없으면 undefined) */
    data(kind, id) { const d = this.docs.get(keyOf(kind, id)); return d && !d.del ? d.data : undefined; }
    has(kind, id) { const d = this.docs.get(keyOf(kind, id)); return !!d && !d.del; }
    /** 지움 표식까지 포함해 이 id 를 본 적이 있나 (가져오기에서 지운 것을 되살리지 않으려고) */
    known(kind, id) { return this.docs.has(keyOf(kind, id)); }

    list(kind) {
      let hit = this._lists.get(kind);
      if (hit && hit.v === this.version) return hit.list;
      const list = [];
      const prefix = kind + ':';
      for (const d of this.docs.values()) if (!d.del && d.kind === kind && d.k.startsWith(prefix)) list.push(d);
      this._lists.set(kind, { v: this.version, list });
      return list;
    }

    put(kind, id, data, opts) {
      const k = keyOf(kind, id);
      const old = this.docs.get(k);
      if (old && !old.del && same(old.data, data)) return old;
      const mod = Math.max(this.now(), old ? old.mod + 1 : 0);
      const doc = { k, kind, id, mod: opts && opts.mod ? opts.mod : mod, del: false, dirty: true, data };
      this._set(doc);
      this._emit({ keys: [k], local: true });
      return doc;
    }
    /** 있는 문서의 몇몇 필드만 바꾼다 (없으면 새로 만든다) */
    patch(kind, id, fields) { return this.put(kind, id, Object.assign({}, this.data(kind, id) || {}, fields)); }
    remove(kind, id) {
      const k = keyOf(kind, id);
      const old = this.docs.get(k);
      if (!old || old.del) return;
      this._set({ k, kind, id, mod: Math.max(this.now(), old.mod + 1), del: true, dirty: true, data: {} });
      this._emit({ keys: [k], local: true });
    }
    /** 여러 변경을 한 번의 알림으로 묶는다 */
    batch(fn) {
      this._batch = (this._batch || 0) + 1;
      try { return fn(); } finally {
        this._batch--;
        if (!this._batch && this._batched) { const m = this._batched; this._batched = null; this._emit(m); }
      }
    }

    dirtyDocs() { const out = []; for (const d of this.docs.values()) if (d.dirty) out.push(d); return out; }
    markClean(k, mod) {
      const d = this.docs.get(k);
      if (d && d.dirty && d.mod === mod) this._set(Object.assign({}, d, { dirty: false }), true);
    }
    /** 서버가 같은 내용을 더 낮은 시각으로 받아 두었으면 그 시각을 따른다. 내용이 다르면 false */
    adoptMod(k, row) {
      const d = this.docs.get(k);
      if (!d || d.del !== !!row.deleted || (!d.del && !same(d.data, row.data || {}))) return false;
      this._set(Object.assign({}, d, { mod: Number(row.mod) || 0, dirty: false }), true);
      return true;
    }

    /** 서버에서 온 행들을 합친다. 반환: 받아들인 수 */
    applyRemote(rows) {
      let applied = 0;
      const keys = [];
      const model = root.Mitjul && root.Mitjul.model;   // 카드 모델이 실려 있으면 그 규칙으로 걸러 낸다 (lib/model.js okDoc · tidy)
      for (const r of rows || []) {
        if (!r || !r.kind || r.id == null) continue;
        // 서버에서 온 줄도 그대로 믿지 않는다: 모르는 종류 · 이상한 id 는 버리고, 내용은 종류에 맞는 모양으로 다듬는다
        if (model && model.okDoc && !model.okDoc(r.kind, String(r.id))) continue;
        const k = keyOf(r.kind, r.id);
        const mod = Number(r.mod) || 0;
        const data = r.deleted ? {} : (model && model.tidy ? model.tidy(r.kind, r.data) : (r.data || {}));
        const remote = { k, kind: r.kind, id: String(r.id), mod, del: !!r.deleted, dirty: false, data };
        const cur = this.docs.get(k);
        const merger = this.mergers[r.kind];
        if (!cur) { this._set(remote, true); applied++; keys.push(k); continue; }
        if (merger && !cur.del && !remote.del) {
          // 두 쪽을 합친다. 합친 결과가 서버 것과 다르면 다시 올려야 한다
          const merged = merger(mod >= cur.mod ? remote.data : cur.data, mod >= cur.mod ? cur.data : remote.data);
          if (same(merged, remote.data)) {
            if (!same(cur.data, merged) || cur.dirty || cur.mod !== mod) { this._set(remote, true); applied++; keys.push(k); }
          } else if (!same(merged, cur.data) || !cur.dirty || cur.mod <= mod) {
            // 서버 것보다 나중 시각을 찍어야 올렸을 때 받아들여진다
            this._set({ k, kind: r.kind, id: String(r.id), mod: Math.max(this.now(), mod + 1, cur.mod + 1), del: false, dirty: true, data: merged }, true);
            applied++; keys.push(k);
          }
          continue;
        }
        if (mod > cur.mod) { this._set(remote, true); applied++; keys.push(k); }
        else if (mod === cur.mod) { if (cur.dirty && cur.del === remote.del && same(cur.data, remote.data)) this._set(remote, true); }
        else if (!cur.dirty) { this._set(Object.assign({}, cur, { dirty: true }), true); } // 서버가 더 옛것을 갖고 있다 → 다시 올린다
      }
      if (keys.length) this._emit({ keys, remote: true });
      return applied;
    }

    onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
    async flush() {
      if (this._timer) { clearTimeout(this._timer); this._timer = null; }
      this._write();
      await this._flushing;
    }
    /**
     * 이 기기의 모든 것을 지운다 (계정을 바꿀 때 · 탈퇴할 때).
     * keep: 남겨 둘 meta 키 — 로그인이나 서버 주소처럼 카드가 아니라 이 기기에 딸린 것
     */
    async wipe(keep) {
      const kept = [];
      for (const k of keep || []) if (this.metaMap.has(k)) kept.push([k, this.metaMap.get(k)]);
      if (this._timer) { clearTimeout(this._timer); this._timer = null; }
      this._pending.clear(); this._pendingMeta.clear();
      await this._flushing;   // 쓰고 있던 것이 지운 뒤에 내려앉지 않게 끝나기를 기다린다
      this.docs.clear(); this.metaMap.clear(); this._pending.clear(); this._pendingMeta.clear(); this._lists.clear();
      this.version++;
      if (this.adapter && this.adapter.wipe) await this.adapter.wipe();
      else if (this.blobs && this.blobs.clear) await this.blobs.clear();
      for (const [k, v] of kept) { this.metaMap.set(k, v); this._pendingMeta.set(k, v); }
      if (kept.length) await this.flush();
      this._emit({ wiped: true });
    }
    /**
     * 이 기기의 문서를 계정에서 떼어 낸다 (탈퇴한 뒤에도 카드를 남길 때 · 다른 계정에 합칠 때).
     * 모든 문서를 "아직 올리지 않은 것"으로 돌리고 맞춘 기록을 지운다 — 다음에 로그인하는 계정으로 모두 올라간다.
     * 지움 표식은 올리지 않는다 (새 계정에는 지울 것이 없다).
     */
    detach() {
      for (const d of Array.from(this.docs.values())) {
        // 지움 표식은 올리지 않고 시각도 0 으로 돌린다: 새 계정에 같은 카드가 살아 있으면 그쪽이 이긴다.
        // (시각을 그대로 두면 첫 받기에서 "이 기기가 더 나중"이 되어 새 계정의 멀쩡한 카드를 지우게 된다)
        if (d.del) { if (d.dirty || d.mod !== 0) this._set(Object.assign({}, d, { dirty: false, mod: 0 }), true); }
        else if (!d.dirty) this._set(Object.assign({}, d, { dirty: true }), true);
      }
      for (const k of SYNC_META) if (this.metaMap.has(k)) this.meta.set(k, null);
    }

    _set(doc, quiet) {
      this.docs.set(doc.k, doc);
      this.version++;
      this._pending.set(doc.k, doc);
      this._schedule();
    }
    _schedule() {
      if (!this.adapter || this._timer) return;
      this._timer = setTimeout(() => { this._timer = null; this._write(); }, 60);
    }
    _write() {
      if (!this.adapter) { this._pending.clear(); this._pendingMeta.clear(); return; }
      if (!this._pending.size && !this._pendingMeta.size) return;
      const docs = Array.from(this._pending.values());
      const meta = Array.from(this._pendingMeta.entries());
      this._pending.clear(); this._pendingMeta.clear();
      this._flushing = this._flushing.then(() => this.adapter.write(docs, meta)).then(() => { this.lastError = null; this._fails = 0; }, (e) => {
        // 디스크에 쓰지 못했다 (저장 공간이 가득 찼다 등) → 버리지 않고 "쓸 것"으로 되돌려 둔다. 그 사이에 더 새로 고친 것이 있으면 그것을 둔다
        this.lastError = e;
        for (const d of docs) if (!this._pending.has(d.k) && this.docs.get(d.k) === d) this._pending.set(d.k, d);
        for (const [k, v] of meta) if (!this._pendingMeta.has(k)) this._pendingMeta.set(k, v);
        this._fails = (this._fails || 0) + 1;
        if (root.console) root.console.warn('[밑줄] 저장 실패', e);
        if (this._fails <= 5 && !this._timer) this._timer = setTimeout(() => { this._timer = null; this._write(); }, 2000 * this._fails);
        for (const fn of this.listeners) { try { fn({ storageError: true, error: e }); } catch (x) { /* ignore */ } }
      });
    }
    _emit(msg) {
      if (this._batch) {
        const b = this._batched || (this._batched = { keys: [], meta: [] });
        if (msg.keys) b.keys.push.apply(b.keys, msg.keys);
        if (msg.meta) b.meta.push.apply(b.meta, msg.meta);
        if (msg.local) b.local = true;
        if (msg.remote) b.remote = true;
        return;
      }
      for (const fn of Array.from(this.listeners)) { try { fn(msg); } catch (e) { if (root.console) root.console.error(e); } }
    }
    async _fromOtherContext(msg) {
      if (!msg) return;
      if (msg.wiped) {
        // 다른 창에서 이 기기를 비웠다 — 아직 쓰지 않은 것도 버린다 (쓰면 지운 것이 되살아난다)
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        this.docs.clear(); this.metaMap.clear(); this._pending.clear(); this._pendingMeta.clear(); this._lists.clear();
        this.version++;
        this._emit({ wiped: true, other: true });
        return;
      }
      const keys = [];
      if (msg.keys && msg.keys.length) {
        const docs = await this.adapter.readDocs(msg.keys);
        for (const d of docs) {
          if (!d) continue;
          const cur = this.docs.get(d.k);
          // 같은 시각인데 "올릴 것" 표시만 다르면 디스크를 따른다 (올리기를 마쳤거나, 계정에서 떼어 내 다시 올려야 하게 됐다)
          if (!cur || d.mod > cur.mod || (d.mod === cur.mod && cur.dirty !== d.dirty && !this._pending.has(d.k))) {
            this.docs.set(d.k, d); keys.push(d.k);
            this._pending.delete(d.k);   // 이 창이 쓰려던 더 옛것으로 디스크의 새것을 덮지 않는다
          }
        }
        if (keys.length) this.version++;
      }
      let metaKeys = [];
      if (msg.meta && msg.meta.length) {
        const vals = await this.adapter.readMeta(msg.meta);
        msg.meta.forEach((k, i) => {
          if (this._pendingMeta.has(k)) return;   // 이 창이 방금 바꾸고 아직 쓰지 않은 값이 있다 — 곧 그것이 디스크에 간다
          if (vals[i] === undefined || vals[i] === null) this.metaMap.delete(k); else this.metaMap.set(k, vals[i]);
        });
        metaKeys = msg.meta;
      }
      if (keys.length || metaKeys.length) this._emit({ keys, meta: metaKeys, other: true });
    }
  }

  // ── IndexedDB 어댑터 ──
  function idbAdapter(name) {
    const dbName = name || 'mitjul';
    let dbp = null;
    const chan = typeof BroadcastChannel === 'function' ? new BroadcastChannel('mitjul:' + dbName) : null;
    const open = () => dbp || (dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs', { keyPath: 'k' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
        if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
    const done = (tx) => new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error(TR('저장이 중단되었습니다'))); });
    const reqP = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    return {
      async loadAll() {
        const db = await open();
        const tx = db.transaction(['docs', 'meta'], 'readonly');
        const docs = await reqP(tx.objectStore('docs').getAll());
        const mk = await reqP(tx.objectStore('meta').getAllKeys());
        const mv = await reqP(tx.objectStore('meta').getAll());
        return { docs, meta: mk.map((k, i) => [k, mv[i]]) };
      },
      async write(docs, meta) {
        const db = await open();
        const tx = db.transaction(['docs', 'meta'], 'readwrite');
        const ds = tx.objectStore('docs'), ms = tx.objectStore('meta');
        for (const d of docs) ds.put(d);
        for (const [k, v] of meta) { if (v === null || v === undefined) ms.delete(k); else ms.put(v, k); }
        await done(tx);
        if (chan) chan.postMessage({ keys: docs.map((d) => d.k), meta: meta.map((m) => m[0]) });
      },
      async readDocs(keys) {
        const db = await open();
        const s = db.transaction('docs', 'readonly').objectStore('docs');
        return Promise.all(keys.map((k) => reqP(s.get(k))));
      },
      async readMeta(keys) {
        const db = await open();
        const s = db.transaction('meta', 'readonly').objectStore('meta');
        return Promise.all(keys.map((k) => reqP(s.get(k))));
      },
      listen(fn) { if (chan) chan.onmessage = (e) => fn(e.data); },
      async wipe() {
        const db = await open();
        const tx = db.transaction(['docs', 'meta', 'blobs'], 'readwrite');
        tx.objectStore('docs').clear(); tx.objectStore('meta').clear(); tx.objectStore('blobs').clear();
        await done(tx);
        if (chan) chan.postMessage({ wiped: true });
      },
      blobs: {
        async get(k) { const db = await open(); return reqP(db.transaction('blobs', 'readonly').objectStore('blobs').get(k)); },
        async put(k, v) { const db = await open(); const tx = db.transaction('blobs', 'readwrite'); tx.objectStore('blobs').put(v, k); await done(tx); },
        async delete(k) { const db = await open(); const tx = db.transaction('blobs', 'readwrite'); tx.objectStore('blobs').delete(k); await done(tx); },
        async keys() { const db = await open(); return reqP(db.transaction('blobs', 'readonly').objectStore('blobs').getAllKeys()); },
      },
    };
  }

  /** 메모리만 쓰는 어댑터 없는 저장소 (테스트 · node) */
  function memory() {
    const s = new Store(null);
    const blobs = new Map();
    s.blobs = {
      async get(k) { return blobs.get(k); },
      async put(k, v) { blobs.set(k, v); },
      async delete(k) { blobs.delete(k); },
      async keys() { return Array.from(blobs.keys()); },
      async clear() { blobs.clear(); },
    };
    return s;
  }

  async function open(name) {
    const adapter = idbAdapter(name);
    const s = new Store(adapter);
    s.blobs = adapter.blobs;
    await s.load();
    return s;
  }

  return { Store, open, memory, idbAdapter, keyOf, mergeDay, same };
});
;
/* lib/supa.js */
/*
 * 밑줄(Mitjul) – 아주 작은 Supabase 클라이언트 + 동기화 (외부 라이브러리 없음)
 *
 * 서버에는 표 하나(mj_docs: kind, id, data, mod, deleted, srv)와 소리 보관함(storage 버킷 mitjul)만 있다.
 * 맞추는 순서: ① 서버에서 지난번 이후 바뀐 행을 받는다(srv 시각, 2분 겹쳐서) ② 이 기기에만 있는 소리(MP3)를 올린다
 *             ③ 이 기기에서 바뀐 문서를 올린다 — 서버는 더 옛 수정(mod 가 작은 것)을 무시하고 자기 것을 돌려준다.
 * 새 publishable 키(sb_publishable_…)는 JWT 가 아니라서 Authorization 에 넣지 않는다 — 로그인한 뒤의 사용자 토큰만 넣는다.
 *
 * 회원제: 누구나 이메일 + 비밀번호로 가입한다. 프로젝트가 메일 확인을 켜 두었으면 가입 뒤 메일의 링크를 눌러야 하고,
 *        그 링크(와 비밀번호 재설정 링크)는 웹 앱 주소 뒤에 #access_token=… 을 달고 돌아온다 (adoptFragment 가 읽는다).
 *        비밀 키(sb_secret_… · service_role)는 절대 앱에 넣지 않는다 — 넣으면 요청을 보내지 않고 멈춘다.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  (root.Mitjul = root.Mitjul || {}).supa = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로

  const U = typeof module === 'object' && module.exports && typeof require === 'function' ? require('./util.js') : root.Mitjul.util;
  const TABLE = 'mj_docs';
  const BUCKET = 'mitjul';
  const PAGE = 1000;
  const OVERLAP_MS = 120000;

  class SupaError extends Error {
    constructor(message, status, code) { super(message); this.name = 'SupaError'; this.status = status || 0; this.code = code || ''; }
  }

  /**
   * Supabase 의 흔한 영어 오류를 한글로. 반환 { message, kind }
   * kind: credentials · unconfirmed · exists · closed · password · same · rate · mail · email · banned · link · jwt · captcha
   *       quota(문서 한도) · denied(보관함이 거절 — 소리 한도) · big · type · schema(서버 준비가 덜 됨) · gone(지워진 계정) · ''
   */
  function explain(status, body) {
    let msg = String(body || ''), code = '';
    try {
      const o = JSON.parse(body);
      msg = String(o.error_description || o.msg || o.message || o.error || body);
      code = [o.error_code, o.code, o.statusCode, o.error].filter((x) => typeof x === 'string' || typeof x === 'number').join(' ');
    } catch (e) { /* 글 그대로 */ }
    const m = (code + ' ' + msg).toLowerCase();
    const has = (...words) => words.some((w) => m.includes(w));
    const out = (message, kind) => ({ message, kind: kind || '' });
    if (has('invalid login credentials', 'invalid_credentials')) return out(TR('이메일 또는 비밀번호가 틀렸습니다'), 'credentials');
    if (has('email not confirmed', 'email_not_confirmed')) return out(TR('이메일 확인이 아직 끝나지 않았습니다 — 받은 메일의 링크를 눌러 주세요'), 'unconfirmed');
    if (has('signups not allowed', 'signup is disabled', 'signup_disabled')) return out(TR('지금은 새로 가입할 수 없습니다 (운영자가 가입을 닫아 두었습니다) — 이미 만든 계정으로 로그인하세요'), 'closed');
    if (has('user already registered', 'user_already_exists', 'email_exists')) return out(TR('이미 가입된 이메일입니다 — 로그인하세요'), 'exists');
    if (has('same_password', 'different from the old password')) return out(TR('새 비밀번호가 지금 것과 같습니다'), 'same');
    if (has('weak_password', 'password should')) {
      const n = (msg.match(/at least (\d+) characters/i) || [])[1];
      return out(n ? TR`비밀번호가 너무 짧습니다 — ${n}자 이상으로 정해 주세요` : TR('비밀번호가 서버의 규칙에 맞지 않습니다 — 더 길게, 글자와 숫자·기호를 섞어 정해 주세요'), 'password');
    }
    if (has('reauthentication')) return out(TR('보안을 위해 로그아웃했다가 다시 로그인한 뒤에 바꿔 주세요'), 'reauth');
    if (has('email_address_not_authorized', 'not authorized')) return out(TR('서버가 이 주소로는 메일을 보낼 수 없습니다 — 운영자가 메일 보내기(SMTP)를 설정해야 합니다'), 'mail');
    if (has('error sending')) return out(TR('서버가 메일을 보내지 못했습니다 — 운영자가 메일 보내기(SMTP)를 설정해야 합니다'), 'mail');
    if (has('over_email_send_rate_limit', 'email rate limit')) return out(TR('메일을 너무 자주 보냈습니다 — 잠시 뒤에 다시 해 보세요'), 'rate');
    if (has('rate limit', 'rate_limit', 'too many requests')) return out(TR('요청이 너무 잦습니다 — 잠시 뒤에 다시 해 보세요'), 'rate');
    if (has('email_address_invalid') || (has('email address') && has('invalid'))) return out(TR('이메일 주소가 올바르지 않습니다'), 'email');
    if (has('user_banned')) return out(TR('이 계정은 운영자가 막아 두었습니다'), 'banned');
    if (has('otp_expired', 'link is invalid or has expired')) return out(TR('메일의 링크가 오래됐거나 이미 쓴 것입니다 — 메일을 다시 받아 주세요'), 'link');
    if (has('captcha')) return out(TR('운영자가 자동 가입 방지(CAPTCHA)를 켜 두었는데, 이 앱은 아직 그것을 지원하지 않습니다'), 'captcha');
    if (has('refresh token', 'refresh_token_not_found', 'jwt expired', 'invalid jwt', 'bad_jwt', 'session_not_found', 'jwt')) return out(TR('로그인이 풀렸습니다 — 다시 로그인하세요'), 'jwt');
    if (has('mj_quota_docs')) return out(TR('이 계정에 담을 수 있는 카드 수를 넘었습니다 — 필요 없는 책이나 카드를 지우거나 운영자에게 문의하세요'), 'quota');
    if (has('mj_quota_bytes')) return out(TR('이 계정의 저장 공간이 가득 찼습니다 — 필요 없는 책이나 카드를 지우거나 운영자에게 문의하세요'), 'quota');
    if (has('mj_quota_doc_size')) return Object.assign(out(TR('카드 하나가 너무 큽니다 — 아주 긴 문장이나 메모를 줄여 주세요'), 'quota'), { one: true });
    if (has('mj_bad_doc')) return Object.assign(out(TR('서버가 받지 않는 문서입니다'), 'baddoc'), { one: true });
    if (has('mj_quota_total')) return out(TR('서비스 전체의 저장 공간이 가득 찼습니다 — 운영자에게 알려 주세요'), 'quota');
    if (has('mj_audio_left')) return out(TR('소리 파일을 다 지우지 못했습니다 — 다시 해 보세요'));
    if (has('mj_docs_user_fk') || (has('foreign key') && has(TABLE))) return out(TR('이 계정은 서버에서 지워졌습니다 — 다시 가입해 주세요'), 'gone');
    if (has('mj_my_usage', 'mj_delete_account') && has('could not find', 'does not exist', 'schema cache', 'pgrst202')) return out(TR('서버가 예전 스키마입니다 — 운영자가 supabase/schema.sql 을 다시 실행해야 합니다'), 'schema');
    if (has(TABLE) && has('does not exist', 'could not find', 'schema cache')) return out(TR('서버에 밑줄 표가 아직 없습니다 — supabase/schema.sql 을 Supabase 의 SQL Editor 에 붙여 넣어 실행하세요'), 'schema');
    if (has('permission denied') && has('mj_')) return out(TR('서버의 권한 설정이 덜 됐습니다 — 운영자가 supabase/schema.sql 을 다시 실행해야 합니다'), 'schema');
    if (has('bucket not found')) return out(TR('서버에 소리 보관함이 아직 없습니다 — supabase/schema.sql 을 실행하세요'), 'schema');
    if (status === 413 || has('exceeded the maximum allowed size', 'payload too large')) return out(TR('소리 파일이 너무 큽니다 (파일 하나는 20MB 까지)'), 'big');
    if (status === 415 || has('invalid_mime_type') || (has('mime type') && has('not supported'))) return out(TR('MP3 가 아닌 파일은 올릴 수 없습니다'), 'type');
    if (has('row-level security')) return out(TR('서버가 받지 않았습니다 — 소리 저장 공간이 가득 찼을 수 있습니다'), 'denied');
    if (has('invalid path specified')) return out(TR('서버 주소가 올바르지 않습니다 — https://xxxx.supabase.co 까지만 넣어 주세요'), 'config');
    return out('HTTP ' + status + ' ' + msg.slice(0, 160));
  }
  const korean = (status, body) => explain(status, body).message;

  /** 키의 종류: 'publishable' | 'anon' | 'secret'(앱에 넣으면 안 되는 키) | 'unknown' | '' */
  function keyKind(k) {
    const s = String(k || '').trim();
    if (!s) return '';
    if (/^sb_secret_/i.test(s)) return 'secret';
    if (/^sb_publishable_/i.test(s)) return 'publishable';
    const parts = s.split('.');
    if (parts.length === 3) {
      try {
        const b = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const bin = typeof root.atob === 'function' ? root.atob(b) : Buffer.from(b, 'base64').toString('binary');
        const role = JSON.parse(bin).role;
        return role === 'service_role' ? 'secret' : role === 'anon' ? 'anon' : 'unknown';
      } catch (e) { return 'unknown'; }
    }
    return 'unknown';
  }

  /**
   * 서버 주소를 다듬는다 — "https://이름.supabase.co" 까지만 남긴다.
   * Supabase 화면은 주소를 …/rest/v1/ 까지 붙여서 보여 주기도 한다: 그대로 붙여 넣어도 되게 뒤는 떼어 낸다.
   * (그대로 쓰면 …/rest/v1/auth/v1/signup 으로 가서 "HTTP 404 Invalid path specified in request URL" 이 난다)
   * 앞의 https:// 를 빼고 적어도 받는다. 주소 모양이 아니면 ''. — 아이폰 앱의 SupaClient.baseUrl 과 같은 규칙
   */
  function baseUrl(v) {
    const s = String(v == null ? '' : v).trim();
    if (!s) return '';
    const low = s.toLowerCase();
    let scheme = 'https', rest = s, typed = true;
    if (low.startsWith('https://')) rest = s.slice(8);
    else if (low.startsWith('http://')) { scheme = 'http'; rest = s.slice(7); }
    else if (s.includes('://')) return '';
    else typed = false;
    let end = rest.length;
    for (const c of '/?#') { const i = rest.indexOf(c); if (i !== -1 && i < end) end = i; }
    const host = rest.slice(0, end).toLowerCase();
    if (!host || !/^[a-z0-9.\-:\[\]]+$/.test(host)) return '';
    if (!typed && (!host.includes('.') || host.startsWith('.') || host.endsWith('.'))) return '';
    return scheme + '://' + host;
  }

  /**
   * 쓸 서버를 고른다. saved: 설정 화면에서 직접 넣은 것 { url, key } · base: 앱에 들어 있는 것 (MITJUL_CONFIG)
   * 직접 넣은 주소와 키가 "둘 다" 있을 때만 그것을 쓴다 — 하나만 넣은 반쪽(half)은 쓰지 않고 앱에 들어 있는 서버를 쓴다.
   * (반쪽을 섞어 쓰면 남의 서버에 이 앱의 키를 보내거나, 지워진 키 때문에 가입 칸이 사라진다)
   */
  function pickConfig(saved, base) {
    const s = saved || {}, b = base || {};
    const typedUrl = String(s.url || '').trim(), typedKey = String(s.key || '').trim();
    const su = baseUrl(typedUrl);
    const bu = baseUrl(b.supabaseUrl), bk = String(b.supabaseKey || '').trim();
    const builtIn = !!(bu && bk);
    const custom = !!(su && typedKey);
    return { url: custom ? su : builtIn ? bu : '', key: custom ? typedKey : builtIn ? bk : '', builtIn, custom, half: !custom && !!(typedUrl || typedKey), typedUrl, typedKey };
  }

  const memLocks = new Map();
  function defaultLock(name, fn) {
    if (root.navigator && root.navigator.locks && root.navigator.locks.request) return root.navigator.locks.request('mitjul:' + name, fn);
    const prev = memLocks.get(name) || Promise.resolve();
    const next = prev.then(fn, fn);
    memLocks.set(name, next.catch(() => {}));
    return next;
  }

  /**
   * opts: { url, key, session: { get(): Promise<obj|null>, set(obj|null): Promise }, fetch?, lock?, now? }
   * url·key 는 함수여도 된다 (설정이 바뀌면 바로 따라가게).
   */
  function createClient(opts) {
    const f = opts.fetch || ((...a) => root.fetch(...a));
    const lock = opts.lock || defaultLock;
    const now = opts.now || (() => Date.now());
    const val = (v) => (typeof v === 'function' ? v() : v);
    const base = () => baseUrl(val(opts.url));
    const key = () => String(val(opts.key) || '').trim();
    const configured = () => /^https?:\/\//.test(base()) && !!key();

    async function raw(path, o) {
      if (!configured()) throw new SupaError(TR('Supabase 주소와 키가 아직 없습니다 — 설정 › 동기화에서 넣어 주세요'), 0, 'config');
      if (keyKind(key()) === 'secret') throw new SupaError(TR('비밀 키(sb_secret_… · service_role)는 앱에 넣으면 안 됩니다 — 공개 키(sb_publishable_…)를 넣으세요'), 0, 'config');
      const headers = Object.assign({ apikey: key() }, (o && o.headers) || {});
      if (o && o.token) headers.Authorization = 'Bearer ' + o.token;
      let res;
      try { res = await f(base() + path, { method: (o && o.method) || 'GET', headers, body: o && o.body }); }
      catch (e) { throw new SupaError(TR`서버에 닿지 못했습니다 — 인터넷 연결을 확인하세요 (${(e && e.message) || e})`, 0, 'network'); }
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        const why = explain(res.status, text);
        const err = new SupaError(why.message, res.status, 'http');
        err.kind = why.kind;
        err.one = !!why.one;   // 문서 하나의 문제 (그 문서만 빼면 나머지는 올라간다)
        throw err;
      }
      return res;
    }
    const JSON_H = { 'Content-Type': 'application/json' };
    const withRedirect = (path, redirect) => path + (redirect ? (path.includes('?') ? '&' : '?') + 'redirect_to=' + encodeURIComponent(redirect) : '');

    async function saveSession(j) {
      const s = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: now() + (Number(j.expires_in) || 3600) * 1000, user: j.user ? { id: j.user.id, email: j.user.email } : null };
      await opts.session.set(s);
      return s;
    }
    async function signIn(email, password) {
      const r = await raw('/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const j = await r.json();
      if (!j.access_token) throw new SupaError(TR('응답에 로그인 정보가 없습니다'), 200);
      return saveSession(j);
    }
    /**
     * 가입. 바로 로그인되면 세션({ access_token, user … })을, 메일 확인이 필요하면 { confirm: true, existing } 을 돌려준다.
     * existing: 이미 가입된 주소로 보일 때 (메일 확인을 쓰는 서버는 일부러 오류를 내지 않는다 — 그 주소로는 메일이 가지 않는다)
     * redirect: 메일의 링크를 누른 뒤 돌아올 웹 주소 (프로젝트의 Redirect URLs 에 들어 있어야 한다 — 아니면 Site URL 로 간다)
     */
    async function signUp(email, password, redirect) {
      const r = await raw(withRedirect('/auth/v1/signup', redirect), { method: 'POST', headers: JSON_H, body: JSON.stringify({ email, password }) });
      const j = await r.json();
      if (j.access_token) return saveSession(j);
      const u = j.user || j;
      if (u && (u.id || u.email)) return { confirm: true, existing: Array.isArray(u.identities) && u.identities.length === 0 };
      throw new SupaError(TR('가입 응답을 알아보지 못했습니다 — 잠시 뒤에 다시 해 보세요'), 200);
    }
    /** 확인 메일 다시 보내기 */
    async function resend(email, redirect) {
      await raw(withRedirect('/auth/v1/resend', redirect), { method: 'POST', headers: JSON_H, body: JSON.stringify({ type: 'signup', email }) });
    }
    /** 비밀번호를 다시 정하는 메일 보내기 (가입된 주소인지는 서버가 알려 주지 않는다) */
    async function recover(email, redirect) {
      await raw(withRedirect('/auth/v1/recover', redirect), { method: 'POST', headers: JSON_H, body: JSON.stringify({ email }) });
    }
    /** 내 계정 고치기 — { password: '새 비밀번호' } */
    async function updateUser(patch) {
      const r = await authed('/auth/v1/user', { method: 'PUT', headers: JSON_H, body: JSON.stringify(patch) });
      const j = await r.json().catch(() => ({}));
      const s = await opts.session.get();
      if (s && s.user && j && j.email && j.email !== s.user.email) await opts.session.set(Object.assign({}, s, { user: { id: s.user.id, email: j.email } }));
      return j;
    }
    /** 이 기기에서 로그아웃. 서버에도 알려 이 기기의 토큰을 못 쓰게 한다 (닿지 않아도 이 기기에서는 이미 로그아웃이다) */
    async function signOut() {
      let s = null;
      try { s = await opts.session.get(); } catch (e) { /* ignore */ }
      await opts.session.set(null);
      if (!s || !s.access_token || !configured()) return;
      let timer = null;
      const bye = raw('/auth/v1/logout?scope=local', { method: 'POST', token: s.access_token }).catch(() => {});
      await Promise.race([bye, new Promise((r) => { timer = setTimeout(r, 2500); if (timer && timer.unref) timer.unref(); })]);
      clearTimeout(timer);
    }
    /**
     * 메일의 링크(가입 확인 · 비밀번호 재설정)를 누르면 웹 앱 주소 뒤에 #access_token=…&refresh_token=…&type=… 이 붙어 돌아온다.
     * 그 # 뒤를 읽는다 — 아직 로그인하지는 않는다 (누구의 계정인지 보여 주고 물어본 뒤 adopt 로 받아들인다:
     * 남이 보낸 링크를 눌렀다고 해서 이 기기의 카드가 그 사람 계정으로 올라가면 안 된다).
     * 반환: null (그런 주소가 아님) | { error } | { type: 'signup'|'recovery'|…, user: { id, email }, tokens }
     */
    async function readFragment(hash) {
      const h = String(hash || '').replace(/^#/, '');
      if (h.startsWith('/') || !/(^|&)(access_token|error|error_code)=/.test(h)) return null;
      const q = new URLSearchParams(h);
      if (q.get('error') || q.get('error_code')) {
        // 주소에 적힌 오류 글은 그대로 보여 주지 않는다 — 누구나 링크에 아무 글이나 적어 보낼 수 있고, 그 글이 앱의 말처럼 보이기 때문이다.
        // 아는 오류만 우리 말로 옮기고, 모르는 것은 한 가지 글로 답한다
        const why = explain(0, JSON.stringify({ error_code: q.get('error_code') || '', msg: q.get('error_description') || q.get('error') || '' }));
        return { error: why.kind ? why.message.replace(/^HTTP 0 /, '') : TR('링크가 올바르지 않거나 이미 쓴 것입니다 — 다시 로그인하거나 메일을 다시 받아 주세요') };
      }
      const at = q.get('access_token'), rt = q.get('refresh_token');
      if (!at || !rt) return null;
      const u = await (await raw('/auth/v1/user', { token: at })).json();
      return { type: q.get('type') || '', user: { id: u.id, email: u.email }, tokens: { access_token: at, refresh_token: rt, expires_in: Number(q.get('expires_in')) || 3600 } };
    }
    /** readFragment 로 읽은 링크를 받아들여 로그인한다 */
    async function adopt(link) {
      return saveSession(Object.assign({}, link.tokens, { user: link.user }));
    }
    /** 읽고 바로 받아들인다. 반환: null | { error } | { type, session } */
    async function adoptFragment(hash) {
      const link = await readFragment(hash);
      if (!link || link.error) return link;
      return { type: link.type, session: await adopt(link) };
    }
    async function user() { const s = await opts.session.get(); return s && s.user ? s.user : null; }

    /** 쓸 수 있는 사용자 토큰 (만료 1분 전이면 새로 받는다). 여러 창이 동시에 갱신하지 않게 잠근다 */
    async function token(force) {
      let s = await opts.session.get();
      if (!s || !s.refresh_token) throw new SupaError(TR('로그인이 필요합니다'), 401, 'signedout');
      if (!force && s.access_token && s.expires_at - now() > 60000) return s.access_token;
      return lock('token', async () => {
        const again = await opts.session.get();
        if (!again || !again.refresh_token) throw new SupaError(TR('로그인이 필요합니다'), 401, 'signedout');
        if (again.access_token && again.expires_at - now() > 60000 && (!force || again.access_token !== s.access_token)) return again.access_token;
        let r;
        try {
          r = await raw('/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: again.refresh_token }) });
        } catch (e) {
          if (e.status === 400 || e.status === 401 || e.status === 403) { await opts.session.set(null); throw new SupaError(TR('로그인이 풀렸습니다 — 다시 로그인하세요'), 401, 'signedout'); }
          throw e;
        }
        const j = await r.json();
        if (!j.user && again.user) j.user = again.user;
        return (await saveSession(j)).access_token;
      });
    }
    /** 사용자 토큰으로 요청, 401 이면 한 번 갱신해 다시 */
    async function authed(path, o) {
      let t = await token(false);
      try { return await raw(path, Object.assign({}, o, { token: t })); }
      catch (e) {
        if (e.status !== 401 && e.kind !== 'jwt') throw e;   // 보관함은 만료된 토큰에 400 으로 답하기도 한다
        t = await token(true);
        return raw(path, Object.assign({}, o, { token: t }));
      }
    }

    // ── 문서 표 ──
    /**
     * 서버 시각(srv) 순서로 쪽을 나눠 받는다.
     * 다음 쪽은 "몇 번째부터"(offset)가 아니라 "마지막으로 받은 시각부터" 이어 받는다 — 받는 도중에 다른 기기가 카드를 고치면
     * 그 줄이 맨 뒤로 가면서 순서가 밀리는데, 번째로 세면 그때 한 줄을 건너뛰고 영영 받지 못한다.
     * 같은 시각의 줄은 다시 오므로 이미 받은 것은 걸러 낸다. 한 시각에 쪽보다 많은 줄이 몰려 있을 때만 그 시각 안에서 번째를 센다.
     */
    async function pullDocs(sinceISO, onPage) {
      let total = 0, at = sinceISO, op = 'gt', offset = 0;
      let seen = new Set();   // 시각 at 으로 이미 받은 줄
      const keyOf = (r) => r.kind + '\n' + r.id;
      for (;;) {
        const q = '/rest/v1/' + TABLE + '?select=kind,id,data,mod,deleted,srv&srv=' + op + '.' + encodeURIComponent(at) + '&order=srv.asc,kind.asc,id.asc&limit=' + PAGE + (offset ? '&offset=' + offset : '');
        const rows = await (await authed(q)).json();
        if (!Array.isArray(rows) || !rows.length) break;   // 프로젝트의 "Max rows" 가 1000 보다 작을 수 있어서 빈 쪽이 올 때까지 받는다
        const fresh = op === 'gte' ? rows.filter((r) => !(r.srv === at && seen.has(keyOf(r)))) : rows;
        if (fresh.length) { total += fresh.length; await onPage(fresh); }
        const last = rows[rows.length - 1].srv;
        if (op === 'gte' && last === at) { for (const r of rows) seen.add(keyOf(r)); offset += rows.length; }
        else { seen = new Set(rows.filter((r) => r.srv === last).map(keyOf)); at = last; op = 'gte'; offset = 0; }
      }
      return total;
    }
    async function pushDocs(rows) {
      const r = await authed('/rest/v1/' + TABLE + '?on_conflict=user_id,kind,id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(rows),
      });
      const text = await r.text();
      try { return text ? JSON.parse(text) : []; } catch (e) { return []; }
    }

    // ── 소리 보관함 ──
    const objPath = (uid, name) => '/storage/v1/object/' + BUCKET + '/' + encodeURIComponent(uid) + '/' + String(name).split('/').map(encodeURIComponent).join('/');
    async function upload(name, body, mime) {
      const u = await user();
      if (!u) throw new SupaError(TR('로그인이 필요합니다'), 401, 'signedout');
      await authed(objPath(u.id, name), { method: 'POST', headers: { 'Content-Type': mime || 'audio/mpeg', 'x-upsert': 'true' }, body });
    }
    async function download(name) {
      const u = await user();
      if (!u) throw new SupaError(TR('로그인이 필요합니다'), 401, 'signedout');
      const r = await authed(objPath(u.id, name));
      return r.blob();
    }
    async function removeFiles(names) {
      const u = await user();
      if (!u || !names.length) return;
      await authed('/storage/v1/object/' + BUCKET, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: names.map((n) => u.id + '/' + n) }) });
    }

    /** 내가 쓴 양과 한도 { docs, doc_bytes, audio_files, audio_bytes, max_docs, max_doc_mb, max_audio_files, max_audio_mb } */
    async function usage() {
      const r = await authed('/rest/v1/rpc/mj_my_usage', { method: 'POST', headers: JSON_H, body: '{}' });
      return r.json();
    }
    /**
     * 회원 탈퇴: 서버의 내 소리 파일 → 내 문서와 계정 차례로 지운다. 되돌릴 수 없다.
     * (소리 파일은 보관함 API 로 지워야 진짜 파일까지 없어진다 — 그래서 앱이 먼저 지운다)
     */
    async function deleteAccount(onStep) {
      const u = await user();
      if (!u) throw new SupaError(TR('로그인이 필요합니다'), 401, 'signedout');
      const step = (s) => { if (onStep) { try { onStep(s); } catch (e) { /* ignore */ } } };
      let removed = 0, last = '';
      for (let round = 0; round < 1000; round++) {
        const r = await authed('/storage/v1/object/list/' + BUCKET, { method: 'POST', headers: JSON_H, body: JSON.stringify({ prefix: u.id + '/', limit: 1000, offset: 0, sortBy: { column: 'name', order: 'asc' } }) });
        const list = await r.json().catch(() => []);
        const files = (Array.isArray(list) ? list : []).filter((x) => x && x.name && x.id);   // id 가 없는 것은 폴더
        if (!files.length) break;
        if (files[0].name === last) throw new SupaError(TR('소리 파일을 지우지 못했습니다 — 잠시 뒤에 다시 해 보세요'), 0, 'http');
        last = files[0].name;
        step(TR`소리 지우는 중 (${removed + files.length}개)`);
        await authed('/storage/v1/object/' + BUCKET, { method: 'DELETE', headers: JSON_H, body: JSON.stringify({ prefixes: files.map((x) => u.id + '/' + x.name) }) });
        removed += files.length;
      }
      step(TR('계정 지우는 중'));
      await authed('/rest/v1/rpc/mj_delete_account', { method: 'POST', headers: JSON_H, body: '{}' });
      await opts.session.set(null);
      return { audio: removed };
    }

    return { configured, signIn, signUp, resend, recover, updateUser, signOut, readFragment, adopt, adoptFragment, user, token, authed, raw, pullDocs, pushDocs, upload, download, removeFiles, usage, deleteAccount };
  }

  const audioName = (hlId) => String(hlId).replace(/[^A-Za-z0-9._-]/g, '_') + '.mp3';
  const audioKey = (hlId) => 'audio:' + hlId;

  /**
   * 한 번 맞추기. 반환 { pulled, pushed, uploaded, removed, audioWaiting }
   * store: lib/store.js 의 Store (blobs 포함), client: createClient 결과
   * opts.retryAudio: 서버가 받지 않아 미뤄 둔 소리를 지금 다시 올려 본다 (사람이 "지금 맞추기"를 눌렀을 때)
   */
  const AUDIO_HOLD_MS = 6 * 3600000;
  async function syncOnce(client, store, onStep, opts) {
    const so = opts || {};
    const step = (s) => { if (onStep) { try { onStep(s); } catch (e) { /* ignore */ } } };
    const u = await client.user();
    if (!u) throw new SupaError(TR('로그인이 필요합니다'), 401, 'signedout');
    const owner = store.meta.get('uid');
    if (owner && owner !== u.id) throw new SupaError(TR('이 기기에는 다른 계정의 밑줄이 들어 있습니다 — 설정 › 계정에서 지울지 합칠지 골라 주세요'), 0, 'owner');
    if (!owner) store.meta.set('uid', u.id);
    const out = { pulled: 0, pushed: 0, uploaded: 0, removed: 0, audioWaiting: 0, skipped: 0 };
    // 맞추는 도중에 계정이 바뀌거나(다른 탭에서 로그인) 이 기기를 지웠으면 멈춘다 — 두 계정의 카드가 섞이거나, 지운 기기에 뒤늦게 써 넣지 않게
    const guard = async () => {
      const now = await client.user();
      if (!now || now.id !== u.id || store.meta.get('uid') !== u.id) throw new SupaError(TR('계정이 바뀌어 맞추기를 멈췄습니다'), 0, 'stale');
    };

    // ① 받기
    // 지난번에 본 마지막 서버 시각보다 조금(2분) 앞에서부터 다시 받는다 — 그 무렵 뒤늦게 저장이 끝난 줄을 놓치지 않으려고.
    // 그 구간을 충분히 지난 뒤에 한 번 다시 읽었으면("settled") 다음부터는 겹치지 않고 그 뒤만 받는다.
    step(TR('받는 중'));
    const cursor = store.meta.get('cursor') || '1970-01-01T00:00:00.000Z';
    const cursorMs = Date.parse(cursor) || 0;
    const settled = store.meta.get('cursorSettled') === cursor;
    const since = new Date(Math.max(0, cursorMs - (settled ? 0 : OVERLAP_MS))).toISOString();
    const startedAt = Date.now();
    let maxSrv = cursorMs;
    await client.pullDocs(since, async (rows) => {
      await guard();
      out.pulled += store.applyRemote(rows);
      for (const r of rows) { const t = Date.parse(r.srv); if (t > maxSrv) maxSrv = t; }
    });
    await guard();
    // 받은 것이 이 기기에 실제로 저장된 뒤에만 "여기까지 받았다"고 적는다 (저장에 실패했는데 적어 두면 그 카드를 다시는 받지 않는다)
    if (typeof store.flush === 'function') {
      await store.flush();
      if (store.lastError) throw new SupaError(TR('이 기기에 저장하지 못했습니다 — 저장 공간이 남아 있는지 확인해 주세요'), 0, 'storage');
    }
    if (maxSrv > cursorMs) { store.meta.set('cursor', new Date(maxSrv).toISOString()); store.meta.set('cursorAt', startedAt); }
    else if (!settled && cursorMs && startedAt - (store.meta.get('cursorAt') || 0) > OVERLAP_MS + 30000) store.meta.set('cursorSettled', cursor);

    // ② 이 기기에만 있는 소리 올리기
    if (store.blobs) {
      const pending = store.list('hl').filter((d) => d.data.media && d.data.media.audio === 'local');
      // 서버가 소리를 받지 않으면(저장 공간 한도) 글은 계속 맞추고, 소리는 여섯 시간 뒤나 "지금 맞추기"를 누를 때 다시 해 본다.
      // 파일 하나의 문제(너무 큼 · MP3 아님)는 그 파일만 건너뛴다.
      const held = store.meta.get('audioBlocked');
      const bad = Object.assign({}, store.meta.get('audioSkip') || {});
      let stop = !!(held && held.until > Date.now() && !so.retryAudio), denied = false, badChanged = false;
      for (const d of pending) {
        const rec = await store.blobs.get(audioKey(d.id));
        if (!rec) continue;   // 다른 기기에서 아직 올리지 않은 것
        if (stop || (bad[d.id] && !so.retryAudio)) { out.audioWaiting++; continue; }
        step(TR('소리 올리는 중'));
        try { await client.upload(audioName(d.id), rec.blob || rec.bytes || rec, 'audio/mpeg'); }
        catch (e) {
          if (e.kind === 'denied') { stop = denied = true; out.audioWaiting++; continue; }
          if (e.kind === 'big' || e.kind === 'type') { bad[d.id] = e.kind; badChanged = true; out.audioWaiting++; continue; }
          throw e;
        }
        if (bad[d.id]) { delete bad[d.id]; badChanged = true; }
        const cur = store.data('hl', d.id);
        if (cur && cur.media) store.put('hl', d.id, Object.assign({}, cur, { media: Object.assign({}, cur.media, { audio: 'cloud' }) }));
        out.uploaded++;
      }
      if (denied) store.meta.set('audioBlocked', { at: Date.now(), until: Date.now() + AUDIO_HOLD_MS, n: out.audioWaiting });
      else if (held && !stop) store.meta.set('audioBlocked', null);
      else if (held && stop && held.n !== out.audioWaiting) store.meta.set('audioBlocked', Object.assign({}, held, { n: out.audioWaiting }));
      if (badChanged) store.meta.set('audioSkip', Object.keys(bad).length ? bad : null);
      // 지운 카드의 소리는 서버에서도 지운다
      const trash = (store.meta.get('audioTrash') || []).slice();
      if (trash.length) {
        // 지웠다가 같은 구간을 다시 저장한 카드(id 가 같다)의 소리는 지우지 않는다 — 방금 올린 새 파일이다
        const gone = trash.filter((id) => { const d = store.get('hl', id); return !d || d.del; });
        // 다 지운 것만 목록에서 뺀다 (그 사이에 새로 지운 카드는 남겨 둔다)
        const forget = () => { const left = (store.meta.get('audioTrash') || []).filter((id) => !trash.includes(id)); store.meta.set('audioTrash', left.length ? left : null); };
        try { if (gone.length) await client.removeFiles(gone.map(audioName)); out.removed = gone.length; forget(); }
        catch (e) { if (e.code === 'network' || e.status === 401) throw e; forget(); }
      }
    }

    // ③ 올리기
    // 서버가 받지 않은 문서(너무 크다 · 서버가 읽지 못하는 글자)는 적어 두고, 고치기 전에는 다시 보내지 않는다.
    // 그 한 장 때문에 같은 묶음의 다른 카드와 뒤의 묶음이 모두 막히지 않게 한다.
    const skip = Object.assign({}, store.meta.get('docSkip') || {});   // { 문서 키: { mod, why } }
    let skipChanged = false, refusals = 0;
    const waiting = store.dirtyDocs();
    const byKey = new Map(waiting.map((d) => [d.k, d]));
    for (const k of Object.keys(skip)) { const d = byKey.get(k); if (!d || d.mod !== skip[k].mod) { delete skip[k]; skipChanged = true; } }
    const todo = waiting.filter((d) => !skip[d.k]);
    // 지운 것부터 따로 보낸다: 가득 찬 계정에서도 지우기는 받아들여져 자리가 난다
    const groups = [];
    for (const list of [todo.filter((d) => d.del), todo.filter((d) => !d.del)]) for (let i = 0; i < list.length; i += 200) groups.push(list.slice(i, i + 200));
    const sendGroup = async (part) => {
      await guard();
      step(TR('올리는 중'));
      let back;
      try { back = await client.pushDocs(part.map((d) => ({ kind: d.kind, id: d.id, data: d.del ? {} : U.scrub(d.data), mod: d.mod, deleted: !!d.del }))); }
      catch (e) {
        // 문서 하나의 문제로 보이면 반씩 나눠 그 문서를 찾아 빼고 나머지를 올린다. (계정 전체 한도 · 로그인 · 연결 문제는 나눠도 소용없다)
        const oneDoc = e && (e.one || ((e.status === 400 || e.status === 413 || e.status === 422) && !e.kind));
        if (!oneDoc || ++refusals > 40) throw e;
        if (part.length === 1) { skip[part[0].k] = { mod: part[0].mod, why: String(e.message || '').slice(0, 200) }; skipChanged = true; return; }
        const mid = part.length >> 1;
        await sendGroup(part.slice(0, mid));
        await sendGroup(part.slice(mid));
        return;
      }
      await settleGroup(part, back);
    };
    const settleGroup = async (part, back) => {
      for (const d of part) store.markClean(d.k, d.mod);
      out.pushed += part.length;
      if (back && back.length) {
        // 서버가 더 나중 것을 갖고 있었다면 그것을 돌려준다.
        // 이 기기의 시계가 앞서 있어서 서버가 시각만 낮춰 받은 줄은 서버의 시각을 따른다 (안 그러면 매번 다시 올린다)
        const newer = [];
        for (const r of back) {
          const cur = store.get(r.kind, r.id);
          if (!cur || Number(r.mod) === cur.mod) continue;
          if (Number(r.mod) < cur.mod && !cur.dirty && store.adoptMod(cur.k, r)) continue;
          newer.push(r);
        }
        if (newer.length) out.pulled += store.applyRemote(newer);
      }
    };
    try { for (const part of groups) await sendGroup(part); }
    finally {
      out.skipped = Object.keys(skip).length;
      if (skipChanged) store.meta.set('docSkip', out.skipped ? skip : null);
    }
    store.meta.set('lastSync', Date.now());
    await store.flush();
    return out;
  }

  /** 카드의 소리를 가져온다: 이 기기에 있으면 그것, 없으면 서버에서 받아 둔다. 반환 Blob | null */
  async function audioBlob(client, store, hlId) {
    const have = await store.blobs.get(audioKey(hlId));
    if (have) return have.blob || have;
    const d = store.data('hl', hlId);
    if (!d || !d.media || d.media.audio !== 'cloud') return null;
    const blob = await client.download(audioName(hlId));
    await store.blobs.put(audioKey(hlId), { blob, at: Date.now() });
    return blob;
  }

  return { TABLE, BUCKET, SupaError, korean, explain, keyKind, baseUrl, pickConfig, createClient, syncOnce, audioBlob, audioName, audioKey };
});
;
/* lib/model.js */
/*
 * 밑줄(Mitjul) – 카드 모델 (저장소 위의 규칙들)
 *
 * 문서 종류와 data 모양
 *   src  { type: book|article|podcast|video, title, author, url, cover, origin, asin, site, tags[], freq, created, lastAt,
 *          appOnly: 아마존이 킨들 웹 리더에서 열어 주지 않는 책 (“킨들에서 열기”는 킨들 앱으로 넘긴다) }
 *   hl   { src, text, note, loc, pos, color, tags[], fav, discarded, url, created,
 *          media: { start, end, dur, rate, audio: 'local'|'cloud' },
 *          ctx: { t, on[[s,e]…] } 구간 카드의 앞뒤 자막 — t 의 on 자리가 text, 나머지는 회색으로 보여 주는 앞뒤 · 건너뛴 자막 (lib/util.js ctx*) }
 *   rv   (id = 하이라이트 id 또는 퀴즈 카드 id) { due, ivl, ease, reps, lapses, last, f, lr(마지막 답) }
 *   mc   { hl, type: cloze|qa, text(빈칸 만들 때의 원문), ranges[[s,e]…], q, a, created }
 *   ln   { a, b, created }                 a → b 링크 (b 쪽에서는 백링크로 보인다)
 *   bd   { title, nodes[{id, hl|text, x, y, w, color}], edges[{id, a, b, label}], bonds[[a,b]], view{x,y,z}, created }
 *   day  (id = 'YYYY-MM-DD') { ids[], quiz, ok, extra, open }
 *   set  (id = 'main') 설정
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports && typeof require === 'function';
  const api = factory(node ? require('./util.js') : root.Mitjul.util, node ? require('./srs.js') : root.Mitjul.srs);
  if (node) module.exports = api;
  (root.Mitjul = root.Mitjul || {}).model = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (U, S) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로

  const DAY = U.DAY;
  // 이름은 쓸 때마다 지금 언어로 (label: 하나를 가리킬 때, many: 갈래 이름 — 영어는 여럿 꼴, word: 문장 안 — 영어는 소문자)
  const TRc = (ctx, s) => (TR.c ? TR.c(ctx, s) : s);
  const inSentence = (s) => (globalThis.Mitjul && globalThis.Mitjul.i18n && globalThis.Mitjul.i18n.en ? s.toLowerCase() : s);
  const TYPES = {
    book: { get label() { return TR('책'); }, get many() { return TRc('many', '책'); }, get word() { return inSentence(TR('책')); }, get unit() { return TR('권'); }, icon: 'book' },
    article: { get label() { return TR('글'); }, get many() { return TRc('many', '글'); }, get word() { return inSentence(TR('글')); }, get unit() { return TR('편'); }, icon: 'article' },
    podcast: { get label() { return TR('팟캐스트'); }, get many() { return TRc('many', '팟캐스트'); }, get word() { return inSentence(TR('팟캐스트')); }, get unit() { return TR('편'); }, icon: 'mic' },
    video: { get label() { return TR('영상'); }, get many() { return TRc('many', '영상'); }, get word() { return inSentence(TR('영상')); }, get unit() { return TR('편'); }, icon: 'video' },
  };
  const FREQ = { often: 0.5, normal: 1, rare: 2, never: 0 };
  // sessions: 하루치 되새김을 몇 번에 나눠 보는지 (1–4) · at: 회차마다의 시각 ('HH:MM', 첫 칸은 remindAt 과 같은 값)
  const DEFAULTS = { perDay: 5, maxQuiz: 20, newShare: 0.4, remind: true, remindAt: '08:00', sessions: 1, capHide: '', pill: true, name: '' };
  const SESSION_AT = ['08:00', '13:00', '19:00', '22:00'];
  const PAINTS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'];   // 카드에 입히는 색 (캔버스의 카드 색과 같은 이름)
  const CAP_HIDE = ['', 'all', 'word'];   // 팟캐스트 · 영상의 글 가리기: 끔 · 한꺼번에 · 낱말마다
  const HIST_MAX = 3, HIST_CHARS = 4000, HIST_GAP = 10 * 60000;   // 편집 기록: 최근 3개 · 한 개에 4천 자까지 · 10분 안의 거듭 고침은 하나로
  const MAX_SESSIONS = 4;

  function settings(store) { return Object.assign({}, DEFAULTS, store.data('set', 'main') || {}); }
  function setSetting(store, patch) { store.put('set', 'main', Object.assign({}, store.data('set', 'main') || {}, patch)); }

  // ── 킨들로 보내기 설정 (받는 곳 · 보내는 메일) ──
  // 확장 프로그램이 이 크롬에 두던 값을 계정에도 둔다 ('set/kindle') — 다른 컴퓨터에서 로그인해도 같은 설정을 쓰게.
  // 메일 비밀번호는 여기에 없다: 컴퓨터마다 도우미가 맥 키체인(윈도우는 그 계정으로 암호화한 파일)에만 둔다.
  const KINDLE_DOC = 'kindle';
  /** 어디서 온 값이든(설정 화면 · 계정의 문서) 같은 모양으로 맞춘다 */
  function kindlePrefs(v) {
    const o = v && typeof v === 'object' ? v : {};
    const s = (x, n) => String(x == null ? '' : x).trim().slice(0, n);
    const port = Math.round(Number(o.port)) || 0;
    return {
      to: s(o.to, 320), from: s(o.from, 320), host: s(o.host, 255).toLowerCase(), port: port > 0 && port < 65536 ? port : 0,
      security: o.security === 'starttls' ? 'starttls' : 'ssl', user: s(o.user, 320), manual: !!o.manual,
    };
  }
  const kindleSig = (p) => JSON.stringify([p.to, p.from, p.host, p.port, p.security, p.user, p.manual]);
  const kindleBlank = (p) => !p.to && !p.from && !p.host && !p.port && !p.user;
  /**
   * 이 기기의 킨들 설정과 계정의 것을 맞춘다 — 나중에 고친 쪽이 이긴다.
   *   local  이 기기에 저장된 값 (없으면 빈 값)
   *   book   이 기기의 장부 { at: 마지막으로 고치거나 받아들인 때, uid: 그 값이 매인 계정('' = 아직 없다), sig: 그때 값의 지문 } — 없으면 처음 본다
   *   doc    계정의 문서 ({ …값, at }) — 없으면 null
   *   uid    지금 계정 ('' = 로그인하지 않았거나, 이 계정의 것을 아직 한 번도 다 받지 못했다)
   * → { local?: 이 기기에 쓸 값, book?: 새 장부, doc?: 계정에 쓸 문서 }  — 없는 칸은 그대로 둔다
   */
  function kindleSync(local, book, doc, uid, now) {
    const L = kindlePrefs(local), ls = kindleSig(L);
    const known = !!book && typeof book === 'object' && typeof book.sig === 'string';
    const b = known ? { at: Number(book.at) || 0, uid: String(book.uid || ''), sig: book.sig } : { at: 0, uid: '', sig: '' };
    const edited = known && ls !== b.sig;   // 장부를 적은 뒤로 값이 달라졌다 = 설정 화면에서 고쳤다
    const out = {};
    const note = (at, owner, sig) => { if (!known || b.at !== at || b.uid !== owner || b.sig !== sig) out.book = { at, uid: owner, sig }; };
    if (!uid) {
      // 계정 없이 고친 값은 어느 계정의 것도 아니다 — 고친 때만 적어 두고, 다음에 로그인하는 계정과 맞춘다
      if (edited) note(Math.max(now, b.at + 1), '', ls);
      else if (!known) note(0, '', ls);
      return out;
    }
    const D = doc && typeof doc === 'object' ? kindlePrefs(doc) : null;
    const dAt = D ? Number(doc.at) || 0 : 0;
    const ds = D ? kindleSig(D) : '';
    const up = (at) => { out.doc = Object.assign({}, L, { at }); note(at, uid, ls); };
    const down = () => { out.local = D; note(dAt, uid, ds); };
    if (D && ds === ls) { note(dAt, uid, ls); return out; }   // 이미 같다
    if (edited) {
      // 방금 이 기기에서 고쳤다 → 지금 알고 있는 계정의 것보다 새것이다 (시계가 어긋난 기기가 있어도)
      if (!D && kindleBlank(L)) note(Math.max(now, b.at + 1), uid, ls);   // 계정에 없는데 비웠다 — 올릴 것이 없다
      else up(Math.max(now, b.at + 1, dAt + 1));
      return out;
    }
    const foreign = !!b.uid && b.uid !== uid;
    if (foreign || !known) {
      // 다른 계정에 매여 있던 값 · 처음 보는 값(언제 적었는지 모른다): 계정에 것이 있으면 그것을 따른다
      if (D) down();
      else if (!foreign) { if (kindleBlank(L)) note(0, uid, ls); else up(now); }
      // 남의 값은 내 계정에 올리지 않는다 (이 기기에서는 그대로 쓴다) — 고치면 그때 내 것이 된다
      return out;
    }
    if (!D) { if (kindleBlank(L)) note(b.at, uid, ls); else up(b.at || now); return out; }   // 계정에 아직 없다 → 올린다
    if (dAt >= b.at) down();   // 계정의 것이 더 새것 (같은 때면 계정을 따른다 — 두 기기가 서로 덮어쓰기를 되풀이하지 않게)
    else up(b.at);             // 로그인하기 전에 이 기기에서 더 나중에 고쳤다
    return out;
  }

  // ── 책·글·팟캐스트·영상 ──
  function sourceKey(rec) {
    const t = rec.type || 'book';
    if (rec.key) return rec.key;
    if (t === 'book') return rec.asin ? 'asin:' + rec.asin : U.normText(rec.title) + '|' + U.normText(rec.author);
    if (t === 'video') { const v = rec.videoId || (rec.url && U.youtubeId(rec.url)); return v ? 'yt:' + v : (rec.url ? U.cleanUrl(rec.url) : U.normText(rec.title)); }
    return rec.url ? U.cleanUrl(rec.url) : U.normText(rec.title) + '|' + U.normText(rec.author);
  }
  function sourceIdOf(rec) { return rec.id || U.sourceId(rec.type || 'book', sourceKey(rec)); }
  function sourceData(rec, now) {
    const d = { type: TYPES[rec.type] ? rec.type : 'book', title: U.normText(rec.title) || TR('제목 없음'), author: U.normText(rec.author), created: rec.created || now };
    for (const f of ['url', 'cover', 'origin', 'asin', 'site', 'videoId', 'published']) if (rec[f]) d[f] = String(rec[f]);
    // 주소는 웹 주소(http · https)만 둔다 — 페이지나 파일이 내놓은 javascript: 같은 주소가 "원문 열기" 링크가 되지 않게
    for (const f of ['url', 'cover']) if (d[f]) { d[f] = U.webUrl(d[f]); if (!d[f]) delete d[f]; }
    if (rec.tags && rec.tags.length) d.tags = U.cleanTags(rec.tags);
    return d;
  }

  // ── 바깥에서 온 문서 다듬기 (서버에서 받은 줄 · 백업 파일) ──
  const KINDS = ['src', 'hl', 'rv', 'mc', 'ln', 'bd', 'day', 'set'];
  /** 받아도 되는 문서인가: 아는 종류이고, id 가 평범한 글자열이다 */
  function okDoc(kind, id) {
    return KINDS.includes(kind) && typeof id === 'string' && id.length > 0 && id.length <= 200 &&
      id !== '__proto__' && id !== 'constructor' && id !== 'prototype' && !/[\u0000-\u001f]/.test(id);
  }
  const TEXT = {   // 종류마다 "글자"여야 하는 칸 — 화면에 그대로 그리는 것들
    src: ['type', 'title', 'author', 'url', 'cover', 'origin', 'asin', 'site', 'videoId', 'published', 'folder'],
    hl: ['src', 'text', 'note', 'loc', 'color', 'url'],
    mc: ['hl', 'type', 'text', 'q', 'a'],
    ln: ['a', 'b'],
    bd: ['title'],
  };
  const str = (v) => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '');
  const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  /**
   * 바깥에서 온 문서의 내용을 종류에 맞는 모양으로 다듬는다 (사본을 돌려준다).
   * 글자여야 할 칸에 객체가 들어 있거나(화면을 그릴 때 속성으로 읽힌다), 주소가 웹 주소가 아니거나, 태그가 글자가 아니면
   * 앱이 멈추거나 남의 스크립트가 돌 수 있다 — 서버의 줄도 백업 파일도 그대로 믿지 않는다.
   */
  function tidy(kind, data) {
    if (!plain(data)) return kind === 'hl' ? { src: '', text: '' } : kind === 'src' ? { type: 'book', title: TR('제목 없음') } : {};
    const out = U.scrub(data);
    for (const f of TEXT[kind] || []) if (f in out) out[f] = str(out[f]);
    if ('tags' in out) out.tags = Array.isArray(out.tags) ? U.cleanTags(out.tags.filter((t) => typeof t === 'string')) : [];
    const web = (f) => { if (f in out) { const u = U.webUrl(out[f]); if (u) out[f] = u; else delete out[f]; } };
    if (kind === 'src') {
      out.type = TYPES[out.type] ? out.type : 'book';
      out.title = str(out.title) || TR('제목 없음');
      web('url'); web('cover');
      if ('pos' in out && !(typeof out.pos === 'number' && isFinite(out.pos))) delete out.pos;   // 놓은 자리는 숫자일 때만
    } else if (kind === 'hl') {
      out.text = str(out.text); out.src = str(out.src);
      web('url');
      if ('media' in out) {
        const m = out.media;
        if (!plain(m)) delete out.media;
        else {
          for (const f of ['start', 'end', 'dur', 'rate']) if (f in m && typeof m[f] !== 'number') { const n = Number(m[f]); if (isFinite(n)) m[f] = n; else delete m[f]; }
          if ('audio' in m) m.audio = str(m.audio);
        }
      }
      if ('anchor' in out) { if (!plain(out.anchor)) delete out.anchor; else for (const f of Object.keys(out.anchor)) if (typeof out.anchor[f] === 'object' && out.anchor[f] !== null) delete out.anchor[f]; }
      if ('pos' in out && typeof out.pos !== 'number') out.pos = Number(out.pos) || 0;
      if ('paint' in out && !PAINTS.includes(out.paint)) delete out.paint;   // 카드 색
      // 꾸밈 · 편집 기록: 모양이 맞는 것만 남긴다
      if ('fmt' in out) { const f = fmtNorm(out.fmt, out.text.length); if (f.length) out.fmt = f; else delete out.fmt; }
      if ('orig' in out) { if (typeof out.orig === 'string') out.orig = U.cut(out.orig, 20000); else delete out.orig; }
      if ('edited' in out && !(typeof out.edited === 'number' && isFinite(out.edited))) delete out.edited;
      if ('hist' in out) {
        const hs = Array.isArray(out.hist) ? out.hist.filter((x) => plain(x) && typeof x.x === 'string' && x.x.length <= HIST_CHARS).map((x) => ({ t: Number(x.t) || 0, x: x.x })).slice(-HIST_MAX) : [];
        if (hs.length) out.hist = hs; else delete out.hist;
      }
    } else if (kind === 'mc') {
      out.hl = str(out.hl); out.type = out.type === 'qa' ? 'qa' : 'cloze';
      if ('ranges' in out) out.ranges = Array.isArray(out.ranges) ? out.ranges.filter((r) => Array.isArray(r) && typeof r[0] === 'number' && typeof r[1] === 'number').map((r) => [r[0], r[1]]) : [];
    } else if (kind === 'ln') {
      out.a = str(out.a); out.b = str(out.b);
    } else if (kind === 'bd') {
      out.title = str(out.title);
      out.nodes = Array.isArray(out.nodes) ? out.nodes.filter(plain).map((n) => {
        for (const f of ['id', 'hl', 'text', 'color']) if (f in n) n[f] = str(n[f]);
        for (const f of ['x', 'y', 'w']) if (f in n && typeof n[f] !== 'number') n[f] = Number(n[f]) || 0;
        return n;
      }) : [];
      out.edges = Array.isArray(out.edges) ? out.edges.filter(plain).map((e) => { for (const f of ['id', 'a', 'b', 'label']) if (f in e) e[f] = str(e[f]); return e; }) : [];
      if ('bonds' in out) out.bonds = Array.isArray(out.bonds) ? out.bonds.filter((b) => Array.isArray(b) && typeof b[0] === 'string' && typeof b[1] === 'string') : [];
      if ('view' in out && !plain(out.view)) delete out.view;
    } else if (kind === 'day') {
      if ('ids' in out) out.ids = Array.isArray(out.ids) ? out.ids.filter((x) => typeof x === 'string') : [];
    } else if (kind === 'set') {
      // 설정('main')과 폴더('fd:…')가 이 종류에 산다 — 이름처럼 화면에 그리는 칸은 글자로 맞춘다
      for (const f of ['name', 'type']) if (f in out) out[f] = str(out[f]);
      if ('pos' in out && !(typeof out.pos === 'number' && isFinite(out.pos))) delete out.pos;
    }
    return out;
  }

  /**
   * 가져오기: records = [{ source: {...}, highlights: [{text, note, loc, pos, color, tags, created, url, media, id?}] }]
   * 이미 있는 카드는 건드리지 않고(빈 메모만 채움), 지웠던 카드는 되살리지 않는다. 반환 { sources, added, skipped, ids[] }
   */
  function applyImport(store, records, now, opts) {
    const t = now || store.now();
    // low: 한꺼번에 가져오는 것(킨들 · CSV · My Clippings)은 "아주 옛 수정"으로 넣는다.
    // 새 컴퓨터에서 로그인하기 전에 가져오기부터 하면, 방금 가져온 맨 카드가 "더 나중 것"이 되어
    // 서버에 있던 내 태그 · 메모 · 즐겨찾기 · 버린 표식을 덮어쓰기 때문이다. 이렇게 넣으면 서버에 같은 카드가 있을 때 서버 것이 이긴다.
    // (이 기기에서 그 뒤에 고치면 평소대로 지금 시각이 찍힌다)
    const low = opts && opts.low ? { mod: 1 } : undefined;
    const out = { sources: 0, added: 0, skipped: 0, ids: [], srcIds: [] };
    store.batch(() => {
      for (const rec of records || []) {
        if (!rec || !rec.source) continue;
        const srcId = sourceIdOf(rec.source);
        let src = store.data('src', srcId);
        let last = src ? src.lastAt || 0 : 0;
        let touched = false;
        let srcNew = false;
        for (const h of rec.highlights || []) {
          const text = String(h.text == null ? '' : h.text).replace(/\r\n?/g, '\n').trim();
          const note = String(h.note == null ? '' : h.note).replace(/\r\n?/g, '\n').trim();
          if (!text && !note && !h.media) continue;   // 전사가 없는 팟캐스트 구간은 소리만으로도 카드가 된다
          // 시간 구간(팟캐스트·영상)만 자리를 id 에 넣는다 — 책·글은 같은 문장이면 같은 카드 (Readwise CSV 와 킨들에서 겹쳐 들어와도 한 장)
          const id = h.id || U.highlightId(srcId, text || note, h.media ? (h.loc || '') : '');
          if (store.known('hl', id) && !(opts && opts.revive && !store.has('hl', id))) {   // revive: 직접 다시 그은 문장은 지웠던 것이라도 되살린다
            const cur = store.data('hl', id);
            if (cur && note && !cur.note) store.put('hl', id, Object.assign({}, cur, { note }));
            out.skipped++;
            continue;
          }
          if (!src) { src = sourceData(rec.source, t); store.put('src', srcId, src, low); out.sources++; srcNew = true; }
          const created = Number(h.created) || t;
          const d = { src: srcId, text, note, loc: U.normText(h.loc), pos: Number(h.pos) || 0, tags: U.cleanTags(h.tags || []), created };
          if (h.color) d.color = String(h.color);
          if (h.url && U.webUrl(h.url)) d.url = U.webUrl(h.url);
          if (h.fav) d.fav = true;
          if (h.media) d.media = h.media;
          if (h.ctx) { const c = U.ctxClean(h.ctx); if (c) d.ctx = c; }
          // 앞뒤 글자를 자를 때 이모지를 반으로 가르지 않는다 (반쪽 글자는 서버가 받지 않는다)
          if (h.anchor && typeof h.anchor === 'object') d.anchor = { p: U.cut(String(h.anchor.p || ''), 64, true), s: U.cut(String(h.anchor.s || ''), 64) };
          store.put('hl', id, d, low);
          out.added++; out.ids.push(id);
          if (created > last) last = created;
          touched = true;
        }
        if (src) {
          // 비어 있던 표지·지은이 등을 채운다
          const fill = {};
          const fresh = sourceData(rec.source, t);
          for (const f of ['author', 'url', 'cover', 'asin', 'site', 'published']) if (!src[f] && fresh[f]) fill[f] = fresh[f];
          if (touched && last !== (src.lastAt || 0)) fill.lastAt = last;
          if (Object.keys(fill).length) store.put('src', srcId, Object.assign({}, store.data('src', srcId), fill), srcNew ? low : undefined);
          out.srcIds.push(srcId);
        }
      }
    });
    return out;
  }

  /** 카드 하나 추가 (확장 프로그램·직접 입력). 반환 { id, srcId, added } */
  function addHighlight(store, source, h, now) {
    const r = applyImport(store, [{ source, highlights: [h] }], now, { revive: true });
    const srcId = sourceIdOf(source);
    const clean = (s) => String(s == null ? '' : s).replace(/\r\n?/g, '\n').trim();
    const id = r.ids[0] || h.id || U.highlightId(srcId, clean(h.text) || clean(h.note), h.media ? (h.loc || '') : '');
    return { id, srcId, added: r.added === 1 };
  }

  /**
   * 이 페이지(주소 여러 개 — 지금 주소와 대표 주소)에서 저장한 카드들. 확장 프로그램이 페이지에 다시 칠할 때 쓴다.
   * 반환 [{ id, src, text, note, tags, anchor, pos, media }]
   */
  function forPage(store, urls) {
    const ids = new Set();
    for (const url of urls || []) {
      if (!url) continue;
      const v = U.youtubeId(url);
      if (v) ids.add(U.sourceId('video', 'yt:' + v));
      const clean = U.cleanUrl(url);
      for (const t of Object.keys(TYPES)) ids.add(U.sourceId(t, clean));
    }
    const out = [];
    const ix = index(store);
    for (const srcId of ids) {
      if (!store.has('src', srcId)) continue;
      // find: 페이지에서 그 문장을 찾을 때 쓸 글 — 손으로 고친 카드는 원본으로 찾아야 한다
      for (const d of ix.bySrc.get(srcId) || []) out.push({ id: d.id, src: srcId, text: d.data.text || '', find: typeof d.data.orig === 'string' && d.data.orig ? d.data.orig : (d.data.text || ''), note: d.data.note || '', tags: d.data.tags || [], anchor: d.data.anchor || null, pos: d.data.pos || 0, media: !!d.data.media });
    }
    return out;
  }

  function highlightsOf(store, srcId) {
    return index(store).bySrc.get(srcId) || [];
  }

  // 자주 쓰는 묶음(책별 카드 · 카드별 퀴즈 · 카드별 링크 · 태그)을 저장소 버전마다 한 번만 만든다
  function index(store) {
    if (store._mjIndex && store._mjIndex.v === store.version) return store._mjIndex;
    const bySrc = new Map(), cardsByHl = new Map(), linksOut = new Map(), linksIn = new Map(), tags = new Map(), boardsByHl = new Map();
    for (const d of store.list('hl')) {
      let a = bySrc.get(d.data.src);
      if (!a) bySrc.set(d.data.src, a = []);
      a.push(d);
      for (const t of Array.isArray(d.data.tags) ? d.data.tags : []) {
        if (typeof t !== 'string') continue;
        const k = t.toLowerCase();
        const e = tags.get(k) || { tag: t, count: 0 };
        e.count++; tags.set(k, e);
      }
    }
    for (const a of bySrc.values()) a.sort((x, y) => (x.data.pos || 0) - (y.data.pos || 0) || (x.data.created || 0) - (y.data.created || 0));
    for (const d of store.list('mc')) {
      let a = cardsByHl.get(d.data.hl);
      if (!a) cardsByHl.set(d.data.hl, a = []);
      a.push(d);
    }
    for (const a of cardsByHl.values()) a.sort((x, y) => (x.data.created || 0) - (y.data.created || 0));
    for (const d of store.list('ln')) {
      if (!store.has('hl', d.data.a) || !store.has('hl', d.data.b)) continue;
      let o = linksOut.get(d.data.a); if (!o) linksOut.set(d.data.a, o = []); o.push(d.data.b);
      let i = linksIn.get(d.data.b); if (!i) linksIn.set(d.data.b, i = []); i.push(d.data.a);
    }
    for (const d of store.list('bd')) {
      for (const n of d.data.nodes || []) if (n.hl) { let a = boardsByHl.get(n.hl); if (!a) boardsByHl.set(n.hl, a = []); if (!a.includes(d.id)) a.push(d.id); }
    }
    return (store._mjIndex = { v: store.version, bySrc, cardsByHl, linksOut, linksIn, tags, boardsByHl });
  }

  /**
   * 카드를 고친다. opts.edit: 사람이 글을 손으로 고쳤다 → "편집함" 표시와 편집 기록을 남긴다.
   *   편집 기록은 가볍게: 원본(orig)은 처음 고칠 때 한 번만, 그 사이의 글(hist)은 최근 것 HIST_MAX 개까지만 남기고
   *   10분 안에 거듭 고친 것은 하나로 친다. 원본과 같아지면 기록을 모두 지운다.
   */
  function updateHighlight(store, id, patch, opts) {
    const cur = store.data('hl', id);
    if (!cur) return null;
    const next = Object.assign({}, cur, patch);
    if (patch.tags) next.tags = U.cleanTags(patch.tags);
    if (Object.prototype.hasOwnProperty.call(patch, 'ctx')) { const c = U.ctxClean(patch.ctx); if (c) next.ctx = c; else delete next.ctx; }   // ctx: null 은 앞뒤 자막 버리기
    if (typeof patch.text === 'string' && patch.text !== cur.text) {
      // 원문이 바뀌면 빈칸 카드의 위치를 새 글에서 다시 찾는다
      for (const c of index(store).cardsByHl.get(id) || []) {
        if (c.data.type !== 'cloze') continue;
        const moved = remapRanges(c.data.text || cur.text, c.data.ranges || [], patch.text);
        if (moved) store.put('mc', c.id, Object.assign({}, c.data, { text: patch.text, ranges: moved }));
      }
      // 꾸밈: 새 꾸밈을 함께 주지 않았으면 바뀐 글에 맞춰 자리를 옮긴다
      if (!Object.prototype.hasOwnProperty.call(patch, 'fmt') && cur.fmt) next.fmt = fmtShift(cur.fmt, cur.text || '', patch.text);
      if (opts && opts.edit) {
        const now = store.now();
        const orig = cur.orig != null ? cur.orig : (cur.text || '');
        if (patch.text === orig) { delete next.orig; delete next.edited; delete next.hist; }
        else {
          if (cur.orig == null) { if (cur.text) next.orig = cur.text; }   // 빈 글에 처음 적는 것은 "고친 것"이 아니다
          else {
            const hist = Array.isArray(cur.hist) ? cur.hist.slice() : [];
            if (cur.text && cur.text !== orig && cur.text.length <= HIST_CHARS && now - (Number(cur.edited) || 0) > HIST_GAP) {
              hist.push({ t: Number(cur.edited) || now, x: cur.text });
              while (hist.length > HIST_MAX) hist.shift();
            }
            if (hist.length) next.hist = hist; else delete next.hist;
          }
          if (next.orig != null) next.edited = now;
        }
      }
    }
    if ('fmt' in next) { const f = fmtNorm(next.fmt, String(next.text || '').length); if (f.length) next.fmt = f; else delete next.fmt; }
    return store.put('hl', id, next);
  }
  // ── 이을 만한 카드: 서로 다른 책 · 글의 밑줄 가운데, 같은 태그나 드문 낱말을 함께 가진 짝을 찾는다 ──
  const LINK_STOP = new Set(('about above after again against also although always among another around because been before being below between both cannot could does doing down during each either enough even ever every from further have having here hers herself himself however into itself just less like made make many might more most much must myself never only other others ought ours ourselves over same shall should since some such than that their theirs them themselves then there these they thing things this those though through thus under until very want well were what when where which while whom whose will with within without would your yours yourself yourselves really still something someone people').split(' '));
  /** 카드 한 장에서 짝을 찾을 때 쓰는 말들 (태그는 # 을 붙인다) */
  function linkWords(hl) {
    const out = new Set();
    for (const t of hl.tags || []) out.add('#' + String(t).toLowerCase());
    const text = String(hl.text || '').toLowerCase();
    const re = /[\p{L}\p{N}][\p{L}\p{N}'\u2019-]*/gu;
    let m;
    while ((m = re.exec(text))) {
      let w = m[0].replace(/['\u2019].*$/, '');
      if (/^[a-z0-9-]+$/.test(w)) {
        if (w.length < 5 || LINK_STOP.has(w)) continue;
        if (w.length > 5 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
      } else {
        if (w.length < 2) continue;
        if (/^[\uac00-\ud7a3]+$/.test(w) && w.length >= 3) w = w.slice(0, 2);   // 한국어: 조사 · 어미를 떼는 대신 앞의 두 글자로 본다 (거칠지만 흔한 말은 아래에서 걸러진다)
      }
      out.add(w);
    }
    return out;
  }
  /**
   * 이을 만한 카드 짝 → [{ a, b, key, score, words }] (점수 높은 순).
   * opts: { limit, skip: ['a|b', …] (넘긴 짝) }. 이미 이어진 짝 · 같은 책의 짝은 내지 않는다.
   */
  function suggestLinks(store, opts) {
    const o = opts || {};
    const skip = new Set(o.skip || []);
    const cards = store.list('hl').filter((d) => !d.data.discarded && d.data.text);
    const N = cards.length;
    if (N < 2) return [];
    const byWord = new Map();
    cards.forEach((d, i) => { for (const w of linkWords(d.data)) { let a = byWord.get(w); if (!a) byWord.set(w, a = []); a.push(i); } });
    const cap = Math.max(6, Math.min(14, Math.round(N * 0.05)));   // 너무 흔한 말은 짝의 근거가 못 된다
    const pair = new Map();
    for (const [w, list] of byWord) {
      if (list.length < 2 || list.length > cap) continue;
      const tag = w[0] === '#';
      const gain = Math.log(N / list.length) * (tag ? 1.6 : 1) + (tag ? 1 : 0);
      for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
        if (cards[list[x]].data.src === cards[list[y]].data.src) continue;
        const key = list[x] + '|' + list[y];
        let p = pair.get(key);
        if (!p) pair.set(key, p = { s: 0, words: [] });
        p.s += gain; p.words.push(w);
      }
    }
    const linked = (a, b) => { const ln = linksOf(store, a); return ln.out.includes(b) || ln.in.includes(b) || canvasNeighbors(store, a).includes(b); };
    const all = [];
    for (const [key, p] of pair) {
      if (p.words.length < 2 && !String(p.words[0] || '').startsWith('#')) continue;   // 낱말 하나만 겹친 것은 우연일 때가 많다 (태그는 하나로도 충분)
      const ij = key.split('|').map(Number);
      const a = cards[ij[0]].id, b = cards[ij[1]].id;
      const pk = a < b ? a + '|' + b : b + '|' + a;
      if (skip.has(pk)) continue;
      all.push({ a, b, key: pk, score: p.s, words: p.words });
    }
    all.sort((x, y) => y.score - x.score || (x.key < y.key ? -1 : 1));
    const res = [], used = new Map();   // 같은 카드가 줄줄이 나오지 않게: 한 카드는 3번까지
    for (const p of all) {
      if (res.length >= (o.limit || 30)) break;
      if ((used.get(p.a) || 0) >= 3 || (used.get(p.b) || 0) >= 3 || linked(p.a, p.b)) continue;
      used.set(p.a, (used.get(p.a) || 0) + 1); used.set(p.b, (used.get(p.b) || 0) + 1);
      res.push(p);
    }
    return res;
  }

  /** 카드에 색을 입힌다 ('' = 색 없음) */
  function setPaint(store, id, paint) {
    const c = store.data('hl', id);
    if (!c) return null;
    const next = Object.assign({}, c);
    if (PAINTS.includes(paint)) next.paint = paint; else delete next.paint;
    return store.put('hl', id, next);
  }
  /** 팟캐스트 · 영상의 글을 먼저 가려 둘지: '' | 'all' | 'word' */
  function capHide(store) { const v = settings(store).capHide; return CAP_HIDE.includes(v) ? v : ''; }
  /** 손으로 고친 카드인가 (원본과 글이 다르다) */
  function isEdited(hl) { return !!hl && typeof hl.orig === 'string' && hl.orig !== hl.text; }
  /** 원본 글로 되돌린다 (편집 기록도 지운다) */
  function restoreOriginal(store, id) { const c = store.data('hl', id); return c && typeof c.orig === 'string' ? updateHighlight(store, id, { text: c.orig }, { edit: true }) : null; }
  /** 편집 기록의 i 번째 글로 되돌린다 */
  function restoreVersion(store, id, i) {
    const c = store.data('hl', id);
    const v = c && Array.isArray(c.hist) ? c.hist[i] : null;
    return v ? updateHighlight(store, id, { text: v.x }, { edit: true }) : null;
  }

  // ── 카드 글의 꾸밈 ──
  // hl.fmt = [[시작, 끝, 꾸밈], …] — 겹치지 않고 자리 순 (자리는 글자 단위, JS 문자열의 자리와 같다)
  // 꾸밈: m 밑줄 속 밑줄 · b 굵게 · u 밑줄 · cX 글자색 · hX 형광 (X 는 색을 뜻하는 대문자 하나) — 이 차례로 이어 적는다 ("mbcRhY")
  const FMT_INK = ['R', 'O', 'G', 'B', 'P', 'S'];   // 글자색: 빨강 · 주황 · 초록 · 파랑 · 보라 · 회색
  const FMT_GLOW = ['Y', 'G', 'B', 'P', 'O'];       // 형광: 노랑 · 초록 · 파랑 · 분홍 · 주황
  const FMT_RE = /^(m?)(b?)(u?)(?:c([A-Z]))?(?:h([A-Z]))?$/;
  function fmtParse(code) {
    const m = FMT_RE.exec(typeof code === 'string' ? code : '');
    return m ? { m: !!m[1], b: !!m[2], u: !!m[3], c: m[4] || '', h: m[5] || '' } : { m: false, b: false, u: false, c: '', h: '' };
  }
  function fmtCode(o) { return (o.m ? 'm' : '') + (o.b ? 'b' : '') + (o.u ? 'u' : '') + (o.c ? 'c' + o.c : '') + (o.h ? 'h' + o.h : ''); }
  /** 다듬기: 자리 순으로, 겹치면 꾸밈을 합치고(색은 뒤의 것), 같은 꾸밈이 맞닿으면 하나로 */
  function fmtNorm(fmt, len) {
    const spans = [];
    for (const r of Array.isArray(fmt) ? fmt : []) {
      if (!Array.isArray(r) || typeof r[0] !== 'number' || typeof r[1] !== 'number') continue;
      const s = Math.max(0, Math.min(len, Math.floor(r[0]))), e = Math.max(0, Math.min(len, Math.floor(r[1])));
      const code = fmtCode(fmtParse(r[2]));
      if (e > s && code) spans.push([s, e, code]);
    }
    if (!spans.length) return [];
    const cuts = Array.from(new Set(spans.reduce((a, r) => { a.push(r[0], r[1]); return a; }, []))).sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const s = cuts[i], e = cuts[i + 1];
      const o = { m: false, b: false, u: false, c: '', h: '' };
      let any = false;
      for (const r of spans) {
        if (!(r[0] <= s && e <= r[1])) continue;
        const p = fmtParse(r[2]);
        any = true; o.m = o.m || p.m; o.b = o.b || p.b; o.u = o.u || p.u;
        if (p.c) o.c = p.c;
        if (p.h) o.h = p.h;
      }
      if (!any) continue;
      const code = fmtCode(o), last = out[out.length - 1];
      if (last && last[1] === s && last[2] === code) last[1] = e; else out.push([s, e, code]);
    }
    return out;
  }
  /** 그리기 좋게 자른다: [{ t, code, at }] */
  function fmtParts(text, fmt) {
    const t = String(text || '');
    const out = [];
    let at = 0;
    for (const r of fmtNorm(fmt, t.length)) {
      if (r[0] > at) out.push({ t: t.slice(at, r[0]), code: '', at });
      out.push({ t: t.slice(r[0], r[1]), code: r[2], at: r[0] });
      at = r[1];
    }
    if (at < t.length) out.push({ t: t.slice(at), code: '', at });
    return out;
  }
  /** [s,e) 전체가 그 꾸밈을 갖고 있나. key: m · b · u · c · h (val 을 주면 그 색인지까지) */
  function fmtHas(fmt, len, s, e, key, val) {
    if (!(e > s)) return false;
    let at = s;
    for (const r of fmtNorm(fmt, len)) {
      if (r[1] <= at) continue;
      if (r[0] > at) return false;
      const p = fmtParse(r[2]);
      if (!(val == null ? p[key] : p[key] === val)) return false;
      at = r[1];
      if (at >= e) return true;
    }
    return false;
  }
  /** [s,e) 에 꾸밈을 입히거나 벗긴다. change: { m | b | u: true | false, c | h: 'X' | '' } — 적지 않은 것은 그대로 둔다 */
  function fmtSet(fmt, len, s, e, change) {
    s = Math.max(0, Math.min(len, Math.floor(s))); e = Math.max(0, Math.min(len, Math.floor(e)));
    const cur = fmtNorm(fmt, len);
    if (!(e > s)) return cur;
    const out = [], pieces = [];
    let at = s;
    for (const r of cur) {
      if (r[1] <= s || r[0] >= e) { out.push(r); continue; }
      if (r[0] < s) out.push([r[0], s, r[2]]);
      if (r[1] > e) out.push([e, r[1], r[2]]);
      const a = Math.max(r[0], s), b = Math.min(r[1], e);
      if (a > at) pieces.push([at, a, '']);
      pieces.push([a, b, r[2]]);
      at = b;
    }
    if (at < e) pieces.push([at, e, '']);
    for (const p of pieces) {
      const o = fmtParse(p[2]);
      for (const k of ['m', 'b', 'u']) if (k in change) o[k] = !!change[k];
      for (const k of ['c', 'h']) if (k in change) o[k] = /^[A-Z]$/.test(String(change[k] || '')) ? change[k] : '';
      const code = fmtCode(o);
      if (code) out.push([p[0], p[1], code]);
    }
    return fmtNorm(out, len);
  }
  /** 고른 곳이 모두 그 꾸밈이면 벗기고, 아니면 입힌다 (m · b · u) */
  function fmtToggle(fmt, len, s, e, key) { return fmtSet(fmt, len, s, e, { [key]: !fmtHas(fmt, len, s, e, key) }); }
  /** 모든 꾸밈에서 한 가지만 걷어 낸다 (예: 밑줄 속 밑줄 모두 지우기) */
  function fmtClear(fmt, len, key) { return fmtSet(fmt, len, 0, len, { [key]: key === 'c' || key === 'h' ? '' : false }); }
  /**
   * 글이 바뀌면 꾸밈의 자리를 옮긴다: 앞뒤의 같은 부분은 그대로 두고, 바뀐 가운데에 걸친 꾸밈은
   * 새 글에서 같은 구절을 찾아 옮기고(가장 가까운 곳), 찾지 못하면 걸친 만큼 잘라 낸다
   */
  function fmtShift(fmt, oldText, newText) {
    const a = String(oldText || ''), b = String(newText || '');
    const runs = fmtNorm(fmt, a.length);
    if (!runs.length || a === b) return runs;
    const max = Math.min(a.length, b.length);
    let p = 0;
    while (p < max && a[p] === b[p]) p++;
    let q = 0;
    while (q < max - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
    const oldEnd = a.length - q, delta = b.length - a.length;
    const out = [];
    for (const r of runs) {
      if (r[1] <= p) out.push(r);
      else if (r[0] >= oldEnd) out.push([r[0] + delta, r[1] + delta, r[2]]);
      else {
        const phrase = a.slice(r[0], r[1]);
        let best = -1, at = b.indexOf(phrase);
        while (at !== -1) { if (best === -1 || Math.abs(at - r[0]) < Math.abs(best - r[0])) best = at; at = b.indexOf(phrase, at + 1); }
        if (best !== -1) { out.push([best, best + phrase.length, r[2]]); continue; }
        if (r[0] < p) out.push([r[0], p, r[2]]);
        if (r[1] > oldEnd) out.push([oldEnd + delta, r[1] + delta, r[2]]);
      }
    }
    return fmtNorm(out, b.length);
  }
  /** 꾸밈만 바꿔 넣는다 (글은 그대로) */
  function setFormat(store, id, fmt) { return updateHighlight(store, id, { fmt: fmt || [] }); }
  /** 밑줄 속 밑줄: [s,e) 를 한 번 더 긋거나, 이미 그어져 있으면 지운다 */
  function toggleMark(store, id, s, e) {
    const c = store.data('hl', id);
    if (!c || !(e > s)) return null;
    return setFormat(store, id, fmtToggle(c.fmt, String(c.text || '').length, s, e, 'm'));
  }
  function toggleFav(store, id) { const c = store.data('hl', id); if (c) store.put('hl', id, Object.assign({}, c, { fav: !c.fav })); }
  function setDiscarded(store, id, on) { const c = store.data('hl', id); if (c) store.put('hl', id, Object.assign({}, c, { discarded: !!on })); }

  function deleteHighlight(store, id) {
    const cur = store.data('hl', id);
    if (!cur) return;
    store.batch(() => {
      const ix = index(store);
      for (const c of ix.cardsByHl.get(id) || []) { store.remove('rv', c.id); store.remove('mc', c.id); }
      for (const d of store.list('ln')) if (d.data.a === id || d.data.b === id) store.remove('ln', d.id);
      for (const b of store.list('bd')) {
        const nodes = (b.data.nodes || []).filter((n) => n.hl !== id);
        if (nodes.length !== (b.data.nodes || []).length) {
          const keep = new Set(nodes.map((n) => n.id));
          store.put('bd', b.id, Object.assign({}, b.data, { nodes, edges: (b.data.edges || []).filter((e) => keep.has(e.a) && keep.has(e.b)), bonds: (b.data.bonds || []).filter((p) => keep.has(p[0]) && keep.has(p[1])) }));
        }
      }
      if (cur.media && cur.media.audio === 'cloud') store.meta.set('audioTrash', (store.meta.get('audioTrash') || []).concat([id]));
      store.remove('rv', id);
      store.remove('hl', id);
    });
  }
  function deleteSource(store, id) {
    store.batch(() => {
      for (const d of (index(store).bySrc.get(id) || []).slice()) deleteHighlight(store, d.id);
      store.remove('src', id);
    });
  }

  // ── 폴더 · 놓은 순서 ──
  // 서재의 그리드와 캔버스의 "카드 꺼내기" 목록이 같은 폴더 · 같은 차례를 쓴다 (기기 사이에도 맞춰진다).
  // 폴더는 설정과 같은 종류('set')에 'fd:…' 라는 id 로 둔다: 서버와 옛 앱이 이미 받는 종류라 서버의 틀을 다시 깔지 않아도 오가고, 옛 앱은 모르는 채로 지나친다.
  const FD = 'fd:';
  const isFolderId = (id) => typeof id === 'string' && id.length > FD.length && id.slice(0, FD.length) === FD;
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
  const typeOf = (t) => (TYPES[t] ? t : 'book');
  /** 책·글이 놓이는 자리 (작을수록 앞): 손으로 옮긴 적이 있으면 그 자리, 없으면 최근에 밑줄 친 것이 앞 */
  function shelfPos(doc) { const p = num(doc.data.pos); return p !== null ? p : -(Number(doc.data.lastAt) || Number(doc.data.created) || 0); }
  const byShelf = (a, b) => shelfPos(a) - shelfPos(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  function folderInfo(d) {
    const x = plain(d.data) ? d.data : {};
    const p = num(x.pos), made = Number(x.created) || 0;
    return { id: d.id, name: U.normText(str(x.name)) || TR('이름 없는 폴더'), type: typeOf(x.type), pos: p !== null ? p : made, created: made };
  }
  /** 폴더들 (type 을 주면 그 종류의 것만) — 놓인 차례대로 */
  function folders(store, type) {
    const out = [];
    for (const d of store.list('set')) { if (!isFolderId(d.id)) continue; const f = folderInfo(d); if (!type || f.type === type) out.push(f); }
    return out.sort((a, b) => a.pos - b.pos || a.created - b.created || (a.id < b.id ? -1 : 1));
  }
  function folder(store, id) { const d = isFolderId(id) ? store.get('set', id) : null; return d && !d.del ? folderInfo(d) : null; }
  /** 이 책·글이 든 폴더의 id ('' = 폴더 밖). 지워진 폴더나 종류가 다른 폴더에 든 것은 밖으로 친다 */
  function folderOf(store, srcId) {
    const s = store.data('src', srcId);
    if (!s || !isFolderId(s.folder)) return '';
    const f = folder(store, s.folder);
    return f && f.type === typeOf(s.type) ? f.id : '';
  }
  /** 한 종류의 서재: { folders: [{ id, name, type, pos, items: [문서…] }], loose: [폴더 밖 문서…] } — 모두 놓인 차례대로 */
  function shelf(store, type) {
    const t = typeOf(type);
    const fs = folders(store, t).map((f) => Object.assign({}, f, { items: [] }));
    const byId = new Map(fs.map((f) => [f.id, f]));
    const loose = [];
    for (const d of store.list('src')) {
      if (typeOf(d.data.type) !== t) continue;
      const f = isFolderId(d.data.folder) ? byId.get(d.data.folder) : null;
      (f ? f.items : loose).push(d);
    }
    loose.sort(byShelf);
    for (const f of fs) f.items.sort(byShelf);
    return { folders: fs, loose };
  }
  function newFolder(store, type, name, now) {
    const t = now || store.now();
    const id = U.uid(FD);
    const last = folders(store, typeOf(type)).pop();
    store.put('set', id, { name: U.normText(name) || TR('새 폴더'), type: typeOf(type), pos: last ? last.pos + 1024 : t, created: t });   // 새 폴더는 맨 뒤에 선다
    return id;
  }
  function renameFolder(store, id, name) {
    const d = isFolderId(id) ? store.data('set', id) : null, n = U.normText(name);
    if (d && n) store.put('set', id, Object.assign({}, d, { name: n }));
  }
  /** 폴더를 지운다 — 안에 있던 책·글은 지워지지 않고 폴더 밖으로 나온다 */
  function deleteFolder(store, id) {
    if (!isFolderId(id) || !store.has('set', id)) return;
    store.batch(() => {
      for (const d of store.list('src').slice()) if (d.data.folder === id) { const next = Object.assign({}, d.data); delete next.folder; store.put('src', d.id, next); }
      store.remove('set', id);
    });
  }
  /** 책·글들을 폴더에 넣는다 (folderId 가 비면 폴더 밖으로 꺼낸다). 종류가 다른 것은 그대로 둔다. 반환: 옮긴 수 */
  function moveToFolder(store, srcIds, folderId) {
    const f = folderId ? folder(store, folderId) : null;
    if (folderId && !f) return 0;
    let n = 0;
    store.batch(() => {
      for (const id of srcIds || []) {
        const s = store.data('src', id);
        if (!s || (f && typeOf(s.type) !== f.type)) continue;
        const was = folderOf(store, id);
        if (was === (f ? f.id : '') && (f || !s.folder)) continue;
        const next = Object.assign({}, s);
        if (f) next.folder = f.id; else delete next.folder;
        store.put('src', id, next);
        if (was !== (f ? f.id : '')) n++;
      }
    });
    return n;
  }
  /**
   * 차례 바꾸기의 바탕: ordered([{ id, pos }], 지금 보이는 차례) 안에서 ids 를 beforeId 앞에 놓는다 (beforeId 가 없으면 맨 뒤).
   * 앞뒤 것의 사이 값을 주므로 다른 것은 건드리지 않는다. 사이가 다 찼으면 그 목록 전체에 자리를 다시 매긴다.
   */
  function slotIn(ordered, ids, beforeId, setPos) {
    const moving = new Set(ids);
    const rest = ordered.filter((x) => !moving.has(x.id));
    let at = beforeId ? rest.findIndex((x) => x.id === beforeId) : rest.length;
    if (at < 0) at = rest.length;
    const lo = at > 0 ? rest[at - 1].pos : null, hi = at < rest.length ? rest[at].pos : null;
    const n = ids.length;
    let vals = null;
    if (lo === null && hi === null) vals = ids.map((_, i) => i * 1024);
    else if (lo === null) vals = ids.map((_, i) => hi - (n - i) * 1024);
    else if (hi === null) vals = ids.map((_, i) => lo + (i + 1) * 1024);
    else { const step = (hi - lo) / (n + 1); if (step >= 0.001) vals = ids.map((_, i) => lo + step * (i + 1)); }
    if (vals) { ids.forEach((id, i) => setPos(id, vals[i])); return; }
    const all = rest.slice(0, at).map((x) => x.id).concat(ids, rest.slice(at).map((x) => x.id));
    const base = rest.length ? rest[0].pos : 0;
    all.forEach((id, i) => setPos(id, base + i * 1024));
  }
  /**
   * 책·글을 옮겨 놓는다: ids 를 folderId 폴더 안('' = 폴더 밖)의 beforeId 앞에 놓는다 (beforeId 가 없으면 맨 뒤).
   * 다른 폴더에 있던 것은 그 폴더로 옮겨진다. 종류는 ids 의 첫 것으로 정하고, 종류가 다른 것은 그대로 둔다.
   */
  function placeSources(store, ids, beforeId, folderId) {
    const first = (ids || []).map((id) => store.data('src', id)).find(Boolean);
    if (!first) return;
    const type = typeOf(first.type);
    const f = folderId ? folder(store, folderId) : null;
    if (folderId && (!f || f.type !== type)) return;
    const mine = ids.filter((id) => { const s = store.data('src', id); return s && typeOf(s.type) === type; });
    store.batch(() => {
      moveToFolder(store, mine, f ? f.id : '');
      const sh = shelf(store, type);
      const list = f ? (sh.folders.find((x) => x.id === f.id) || { items: [] }).items : sh.loose;
      slotIn(list.map((d) => ({ id: d.id, pos: shelfPos(d) })), mine, beforeId, (id, pos) => { const s = store.data('src', id); if (s) store.put('src', id, Object.assign({}, s, { pos })); });
    });
  }
  /** 폴더의 차례 바꾸기: ids 를 (같은 종류의 폴더들 가운데) beforeId 앞에 놓는다 */
  function placeFolders(store, ids, beforeId) {
    const first = folder(store, (ids || [])[0]);
    if (!first) return;
    const mine = ids.filter((id) => { const f = folder(store, id); return f && f.type === first.type; });
    store.batch(() => {
      slotIn(folders(store, first.type).map((f) => ({ id: f.id, pos: f.pos })), mine, beforeId, (id, pos) => { const d = store.data('set', id); if (d) store.put('set', id, Object.assign({}, d, { pos })); });
    });
  }
  /** 책·글 여러 개를 통째로 지운다 (그 안의 카드 · 퀴즈 · 링크도). 반환: 지운 카드 수 */
  function deleteSources(store, ids) {
    let cards = 0;
    store.batch(() => { for (const id of ids || []) { if (!store.has('src', id)) continue; cards += (index(store).bySrc.get(id) || []).length; deleteSource(store, id); } });
    return cards;
  }

  // ── 태그 ──
  function tagList(store) { return Array.from(index(store).tags.values()).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag)); }
  function renameTag(store, from, to) {
    const f = from.toLowerCase(), t = U.normText(to).replace(/^#+/, '');
    let n = 0;
    store.batch(() => {
      for (const d of store.list('hl')) {
        const tags = d.data.tags || [];
        if (!tags.some((x) => x.toLowerCase() === f)) continue;
        const next = U.cleanTags(t ? tags.map((x) => (x.toLowerCase() === f ? t : x)) : tags.filter((x) => x.toLowerCase() !== f));
        store.put('hl', d.id, Object.assign({}, d.data, { tags: next }));
        n++;
      }
    });
    return n;
  }

  // ── 링크 · 백링크 ──
  function link(store, a, b, now) {
    if (!a || !b || a === b || !store.has('hl', a) || !store.has('hl', b)) return false;
    const id = U.linkId(a, b);
    if (store.has('ln', id)) return false;
    store.put('ln', id, { a, b, created: now || store.now() });
    return true;
  }
  function unlink(store, a, b) { store.remove('ln', U.linkId(a, b)); }
  /** { out: [id…] 내가 건 링크, in: [id…] 나를 가리키는 백링크 } */
  function linksOf(store, id) {
    const ix = index(store);
    return { out: (ix.linksOut.get(id) || []).slice(), in: (ix.linksIn.get(id) || []).slice() };
  }

  // ── 마스터 (빈칸 채우기 · 질문과 답) ──
  const WORD_CH = /[\p{L}\p{N}\p{M}'\u2019\u2011-]/u;
  /** 글의 idx 자리에 있는 낱말의 [시작, 끝) — 낱말이 아니면 null */
  function wordRange(text, idx) {
    const cps = text;
    if (idx < 0 || idx >= cps.length || !WORD_CH.test(cps[idx])) {
      if (idx > 0 && idx <= cps.length && WORD_CH.test(cps[idx - 1])) idx -= 1; else return null;
    }
    let s = idx, e = idx + 1;
    while (s > 0 && WORD_CH.test(cps[s - 1])) s--;
    while (e < cps.length && WORD_CH.test(cps[e])) e++;
    while (s < e && /['\u2019-]/.test(cps[s])) s++;
    while (e > s && /['\u2019-]/.test(cps[e - 1])) e--;
    return e > s ? [s, e] : null;
  }
  function normRanges(ranges, len) {
    const a = (ranges || []).map((r) => [Math.max(0, Math.min(len, r[0] | 0)), Math.max(0, Math.min(len, r[1] | 0))]).filter((r) => r[1] > r[0]).sort((x, y) => x[0] - y[0]);
    const out = [];
    for (const r of a) { const last = out[out.length - 1]; if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]); else out.push([r[0], r[1]]); }
    return out;
  }
  /** [s,e) 가 이미 가려진 곳과 겹치면 그 빈칸을 없애고, 아니면 새 빈칸으로 더한다 */
  function toggleRange(ranges, s, e, len) {
    const cur = normRanges(ranges, len);
    const hit = cur.filter((r) => r[0] < e && s < r[1]);
    if (hit.length) return cur.filter((r) => !hit.includes(r));
    return normRanges(cur.concat([[s, e]]), len);
  }
  /** 글을 [{ t, hide }] 조각으로 */
  function clozeParts(text, ranges) {
    const out = [];
    let at = 0;
    for (const r of normRanges(ranges, text.length)) {
      if (r[0] > at) out.push({ t: text.slice(at, r[0]), hide: false });
      out.push({ t: text.slice(r[0], r[1]), hide: true });
      at = r[1];
    }
    if (at < text.length) out.push({ t: text.slice(at), hide: false });
    return out;
  }
  function remapRanges(oldText, ranges, newText) {
    const out = [];
    for (const r of normRanges(ranges, oldText.length)) {
      const phrase = oldText.slice(r[0], r[1]);
      let best = -1, at = newText.indexOf(phrase);
      while (at !== -1) { if (best === -1 || Math.abs(at - r[0]) < Math.abs(best - r[0])) best = at; at = newText.indexOf(phrase, at + 1); }
      if (best === -1) return null;
      out.push([best, best + phrase.length]);
    }
    return normRanges(out, newText.length);
  }
  function cardsOf(store, hlId) { return index(store).cardsByHl.get(hlId) || []; }
  function isMastered(store, hlId) { return (index(store).cardsByHl.get(hlId) || []).length > 0; }
  /** 새 퀴즈 카드는 내일 처음 나온다 */
  function firstState(now) { return Object.assign(S.fresh(), { due: now + DAY }); }
  /** 빈칸 카드 저장 (카드마다 하나). 빈칸이 없으면 카드를 없앤다. 반환 카드 id | null */
  function saveCloze(store, hlId, ranges, now) {
    const hl = store.data('hl', hlId);
    if (!hl) return null;
    const t = now || store.now();
    const rs = normRanges(ranges, hl.text.length);
    const have = cardsOf(store, hlId).find((c) => c.data.type === 'cloze');
    if (!rs.length) { if (have) deleteCard(store, have.id); return null; }
    if (have) { store.put('mc', have.id, Object.assign({}, have.data, { text: hl.text, ranges: rs })); return have.id; }
    const id = U.uid('m_');
    store.batch(() => {
      store.put('mc', id, { hl: hlId, type: 'cloze', text: hl.text, ranges: rs, created: t });
      store.put('rv', id, firstState(t));
    });
    return id;
  }
  function saveQA(store, hlId, q, a, cardId, now) {
    const question = String(q || '').trim(), answer = String(a || '').trim();
    if (!question || !answer || !store.has('hl', hlId)) return null;
    const t = now || store.now();
    if (cardId && store.has('mc', cardId)) { store.put('mc', cardId, Object.assign({}, store.data('mc', cardId), { q: question, a: answer })); return cardId; }
    const id = U.uid('m_');
    store.batch(() => {
      store.put('mc', id, { hl: hlId, type: 'qa', q: question, a: answer, created: t });
      store.put('rv', id, firstState(t));
    });
    return id;
  }
  function deleteCard(store, id) { store.batch(() => { store.remove('rv', id); store.remove('mc', id); }); }

  // ── 오늘의 복습 ──
  function srcFactor(store, srcId) {
    const s = store.data('src', srcId);
    const f = s && s.freq ? FREQ[s.freq] : 1;
    return f === undefined ? 1 : f;
  }
  function dayData(store, now) { return store.data('day', U.dayKey(now)) || { ids: [], quiz: 0, ok: 0, extra: 0 }; }
  function minutesOf(hm) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '')); return m ? Math.min(1439, Number(m[1]) * 60 + Number(m[2])) : null; }
  function clockOf(min) { const m = Math.max(0, Math.min(1439, Math.round(min))); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  /** 하루에 몇 번 (1–4) */
  function sessionCount(set) { return Math.min(MAX_SESSIONS, Math.max(1, Math.round(Number(set && set.sessions) || 1))); }
  /** 회차마다의 시각 ('HH:MM') — 적은 그대로 (첫 칸이 비었으면 알림 시각) */
  function sessionClocks(set, n) {
    const raw = set && Array.isArray(set.at) ? set.at : [];
    const out = [];
    for (let i = 0; i < (n || sessionCount(set)); i++) {
      let m = minutesOf(i === 0 && minutesOf(raw[0]) == null ? set && set.remindAt : raw[i]);
      if (m == null) m = minutesOf(SESSION_AT[i]);
      out.push(clockOf(m));
    }
    return out;
  }
  /**
   * 오늘의 되새김 회차. 하루 몫을 n 번에 나눠 본다.
   *  - 첫 회차는 하루가 시작되면 열린다 (그 시각은 알림에만 쓴다). 둘째부터는 정한 시각이 되어야 열린다.
   *  - day.open: 시각이 되기 전에 손으로 미리 연 회차 수
   *  - 하루는 새벽 4시에 바뀐다 (U.ROLLOVER_H). 4시 전의 시각은 그날 밤늦은 때로 친다.
   * 반환 { n, at: [분…] (이른 순), open: 지금까지 열린 회차 수, nextAt: 다음 회차가 열리는 때(ms) 또는 null }
   */
  function dayPlan(set, day, now) {
    const n = sessionCount(set);
    const late = (m) => (m < U.ROLLOVER_H * 60 ? m + 1440 : m);
    const at = sessionClocks(set, n).map(minutesOf).sort((a, b) => late(a) - late(b));
    const d0 = new Date(U.startOfDay(now));
    const when = (m) => new Date(d0.getFullYear(), d0.getMonth(), d0.getDate(), 0, late(m)).getTime();
    let open = 1;
    for (let i = 1; i < n; i++) if (now >= when(at[i])) open = i + 1;
    open = Math.max(open, Math.min(n, Math.round(Number(day && day.open) || 0)));
    return { n, at, open, nextAt: open < n ? when(at[open]) : null };
  }
  /** 알림용: 지금까지 알릴 때가 된 회차 수 (첫 회차도 정한 시각부터 센다. 0 = 아직 이르다) */
  function remindDue(set, now) {
    const n = sessionCount(set);
    const late = (m) => (m < U.ROLLOVER_H * 60 ? m + 1440 : m);
    const d0 = new Date(U.startOfDay(now));
    let due = 0;
    for (const c of sessionClocks(set, n)) if (now >= new Date(d0.getFullYear(), d0.getMonth(), d0.getDate(), 0, late(minutesOf(c))).getTime()) due++;
    return due;
  }
  /** 다음 회차를 지금 미리 연다 */
  function openNext(store, now) {
    const plan = dayPlan(settings(store), dayData(store, now), now);
    if (plan.open < plan.n) markDay(store, now, null, { open: plan.open + 1 });
  }
  function markDay(store, now, id, patch) {
    const key = U.dayKey(now);
    const cur = store.data('day', key) || { ids: [], quiz: 0, ok: 0, extra: 0 };
    const next = Object.assign({}, cur, patch || {});
    if (id && !cur.ids.includes(id)) next.ids = cur.ids.concat([id]);
    store.put('day', key, next);
  }

  /**
   * 오늘 볼 것들. 반환 { items: [{ kind: 'quiz'|'hl', id, hl, card?, again? }], done, goal, goalDay, quizDue, left, session: { n, open, nextAt } }
   *  - goal 은 지금까지 열린 회차의 몫, goalDay 는 하루 전체의 몫 (하루에 한 번이면 둘이 같다)
   *  - 때가 된 퀴즈 카드는 모두 (하루 maxQuiz 까지)
   *  - 나머지 자리는 하이라이트: 때가 된 것(오래 기다린 순)과 한 번도 안 본 것(newShare 만큼, 책이 겹치지 않게)
   *  - 순서는 날짜와 id 로 정해져서 웹과 아이폰이 같은 차례를 보여 준다
   */
  function buildQueue(store, now) {
    const set = settings(store);
    const day = dayData(store, now);
    const done = new Set(day.ids || []);
    const end = U.endOfDay(now);
    const seed = U.dayKey(now);
    const plan = dayPlan(set, day, now);
    const perDay = Math.max(1, Number(set.perDay) || 5);
    const extra = Number(day.extra) || 0;
    const goalDay = perDay + extra;
    const goal = Math.ceil(perDay * plan.open / plan.n) + extra;
    const ix = index(store);

    const quiz = [], again = [];
    let quizDone = 0;
    for (const id of done) if (id.startsWith('m_')) quizDone++;
    for (const c of store.list('mc')) {
      const hl = store.data('hl', c.data.hl);
      if (!hl || hl.discarded) continue;
      const rv = store.data('rv', c.id);
      const due = rv ? rv.due : (c.data.created || 0) + DAY;
      if (due > end) continue;
      if (done.has(c.id)) { if (rv && rv.lr === S.AGAIN) again.push({ kind: 'quiz', id: c.id, hl: c.data.hl, card: c.id, again: true, key: due }); continue; }
      quiz.push({ kind: 'quiz', id: c.id, hl: c.data.hl, card: c.id, key: due });
    }
    quiz.sort((a, b) => a.key - b.key || (a.id < b.id ? -1 : 1));
    again.sort((a, b) => a.key - b.key || (a.id < b.id ? -1 : 1));
    const quizRoom = Math.max(0, Math.ceil((Number(set.maxQuiz) || 20) * plan.open / plan.n) - quizDone);
    const quizDue = quiz.length;
    const quizNow = quiz.slice(0, quizRoom);

    // 읽기 카드: 하루치 계획(때가 된 카드 몇 장 + 새 카드 몇 장)은 오늘 이미 넘긴 카드까지 넣어서 세운다.
    // 그래야 한 장 넘길 때마다 남은 카드가 바뀌지 않는다.
    const need = Math.max(0, goal - done.size - quizNow.length);
    const startDay = U.startOfDay(now);
    const dueList = [], fresh = [];
    let doneDue = 0, doneOther = 0;
    const freshKey = (id, f) => U.rank(seed, id) * (f < 1 ? 0.5 : (f > 1 ? 1.6 : 1));
    for (const id of done) {
      if (id.startsWith('m_')) continue;
      const d = store.data('hl', id);
      if (!d) { doneOther++; continue; }
      const rv = store.data('rv', id);
      const wasFresh = !rv || !(rv.reps > 0) || (rv.reps === 1 && rv.last >= startDay);
      if (wasFresh) fresh.push({ kind: 'hl', id, hl: id, src: d.src, key: freshKey(id, srcFactor(store, d.src)), done: true });
      else doneDue++;
    }
    const passiveTotal = Math.max(0, goal - quizDone - quizNow.length - doneOther);
    {   // 오늘 몫을 다 채운 뒤에도 "더 볼 것이 남았는지" 알 수 있게 늘 센다
      for (const d of store.list('hl')) {
        if (d.data.discarded || done.has(d.id) || ix.cardsByHl.has(d.id)) continue;
        const f = srcFactor(store, d.data.src);
        if (f === 0) continue;
        const rv = store.data('rv', d.id);
        if (rv && rv.reps > 0) { if (rv.due <= end) dueList.push({ kind: 'hl', id: d.id, hl: d.id, key: rv.due }); }
        else if (rv && rv.due > end) continue;   // "내일 다시" 로 미뤄 둔 새 카드
        else fresh.push({ kind: 'hl', id: d.id, hl: d.id, src: d.data.src, key: freshKey(d.id, f) });
      }
    }
    dueList.sort((a, b) => a.key - b.key || (a.id < b.id ? -1 : 1));
    // 새 카드: 책이 겹치지 않게 한 바퀴씩 돌아가며 고른다
    fresh.sort((a, b) => a.key - b.key || (a.id < b.id ? -1 : 1));
    const groups = new Map();
    for (const c of fresh) { let g = groups.get(c.src); if (!g) groups.set(c.src, g = []); g.push(c); }
    const rounds = [];
    for (let r = 0; rounds.length < passiveTotal; r++) {
      let any = false;
      for (const g of groups.values()) { if (g[r]) { rounds.push(g[r]); any = true; if (rounds.length >= passiveTotal) break; } }
      if (!any) break;
    }
    const dueTotal = dueList.length + doneDue;
    const share = Number(set.newShare) >= 0 ? Number(set.newShare) : 0.4;
    let wantNew = Math.min(rounds.length, Math.max(passiveTotal - dueTotal, Math.round(passiveTotal * share)));
    if (passiveTotal >= 2 && wantNew === 0 && rounds.length) wantNew = 1;
    const wantDue = Math.min(dueTotal, passiveTotal - wantNew);
    wantNew = Math.min(rounds.length, passiveTotal - wantDue);
    const passive = dueList.slice(0, Math.max(0, wantDue - doneDue)).concat(rounds.slice(0, wantNew).filter((c) => !c.done)).slice(0, need);

    // 퀴즈와 읽기 카드를 그날의 차례로 섞는다 (카드마다 정해진 자리라서 한 장 넘겨도 나머지 차례는 그대로다)
    const items = quizNow.concat(passive);
    items.sort((a, b) => U.rank(seed + 'o', a.id) - U.rank(seed + 'o', b.id) || (a.id < b.id ? -1 : 1));
    for (const a of again) items.push(a);
    for (const it of items) { delete it.key; delete it.src; }
    return { items, done: done.size, goal, goalDay, quizDue, left: items.length, session: { n: plan.n, open: plan.open, nextAt: plan.nextAt },
      pool: { due: dueList.length, fresh: fresh.filter((c) => !c.done).length } };
  }

  /** 하이라이트를 읽고 넘겼다 (간직) */
  function recordSeen(store, hlId, now) {
    const hl = store.data('hl', hlId);
    if (!hl) return null;
    const st = S.seenHighlight(store.data('rv', hlId), now, srcFactor(store, hl.src) || 1);
    store.batch(() => { store.put('rv', hlId, Object.assign({}, store.data('rv', hlId) || {}, st)); markDay(store, now, hlId); });
    return st;
  }
  /** 퀴즈 카드에 답했다 */
  function recordQuiz(store, cardId, rating, now) {
    const c = store.data('mc', cardId);
    if (!c) return null;
    const st = S.gradeQuiz(store.data('rv', cardId), rating, now);
    st.lr = rating;
    const day = dayData(store, now);
    const first = !(day.ids || []).includes(cardId);
    store.batch(() => {
      store.put('rv', cardId, st);
      markDay(store, now, cardId, first ? { quiz: (day.quiz || 0) + 1, ok: (day.ok || 0) + (rating > S.AGAIN ? 1 : 0) } : {});
    });
    return st;
  }
  /** 복습에서 버렸다 */
  function recordDiscard(store, hlId, now) { store.batch(() => { setDiscarded(store, hlId, true); markDay(store, now, hlId); }); }
  /** 복습에서 마스터 카드로 만들었다 → 오늘 본 것으로 친다 */
  function recordMastered(store, hlId, now) { markDay(store, now, hlId); }
  /** 내일 다시 */
  function recordSnooze(store, hlId, now, days) {
    store.batch(() => { store.put('rv', hlId, Object.assign({}, store.data('rv', hlId) || {}, S.snooze(store.data('rv', hlId), now, days || 1))); markDay(store, now, hlId); });
  }
  function setCardFreq(store, hlId, f, now) { store.put('rv', hlId, Object.assign({}, store.data('rv', hlId) || {}, S.setFactor(store.data('rv', hlId), f, now))); }
  function setSourceFreq(store, srcId, freq) { const s = store.data('src', srcId); if (s) store.put('src', srcId, Object.assign({}, s, { freq })); }
  /** 그 책 번호(asin)를 가진 책들의 id (같은 책이 다른 길로 두 번 들어와 있을 수 있다) */
  function sourcesByAsin(store, asin) {
    const a = String(asin || '');
    return a ? store.list('src').filter((d) => d.data.asin === a).map((d) => d.id) : [];
  }
  /**
   * “아마존이 웹 리더에서 열어 주지 않는 책”이라는 표식을 남기거나 지운다. 바뀌었으면 true.
   * 남기는 것은 확장 프로그램이 그 막다른 화면("Kindle App Is Required")을 봤을 때, 지우는 것은 사용자가 “크롬에서 열어 보기”를 눌렀을 때.
   */
  function setAppOnly(store, srcId, on) {
    const s = store.data('src', srcId);
    if (!s || !!s.appOnly === !!on) return false;
    const d = Object.assign({}, s);
    if (on) d.appOnly = true; else delete d.appOnly;
    store.put('src', srcId, d);
    return true;
  }
  function addExtra(store, now, n) { const d = dayData(store, now); markDay(store, now, null, { extra: (d.extra || 0) + (n || 5) }); }

  /** 이어서 복습한 날 수 (오늘 아직 안 했으면 어제까지) */
  function streak(store, now) {
    let key = U.dayKey(now), n = 0;
    const did = (k) => { const d = store.data('day', k); return !!(d && d.ids && d.ids.length); };
    if (!did(key)) key = U.addDays(key, -1);
    while (did(key)) { n++; key = U.addDays(key, -1); }
    return n;
  }

  function stats(store, now) {
    const byType = { book: 0, article: 0, podcast: 0, video: 0 };
    for (const s of store.list('src')) byType[s.data.type] = (byType[s.data.type] || 0) + 1;
    const hl = store.list('hl');
    let fav = 0, discarded = 0, noted = 0, audio = 0, seen = 0;
    for (const d of hl) { if (d.data.fav) fav++; if (d.data.discarded) discarded++; if (d.data.note) noted++; if (d.data.media && d.data.media.audio) audio++; }
    const end = U.endOfDay(now);
    let due = 0, mature = 0, retSum = 0, retN = 0;
    for (const r of store.list('rv')) {
      if (r.data.reps > 0) seen++;
      if (r.id.startsWith('m_')) { if (r.data.due <= end) due++; if (r.data.ivl >= 21) mature++; if (r.data.reps > 0) { retSum += S.retention(r.data, now); retN++; } }
    }
    const days = store.list('day');
    let reviews = 0, quiz = 0, ok = 0;
    for (const d of days) { reviews += (d.data.ids || []).length; quiz += d.data.quiz || 0; ok += d.data.ok || 0; }
    return {
      byType, sources: store.list('src').length, highlights: hl.length, fav, discarded, noted, audio,
      cards: store.list('mc').length, links: store.list('ln').length, boards: store.list('bd').length, tags: index(store).tags.size,
      quizDue: due, mature, retention: retN ? retSum / retN : 0, seen,
      reviews, quiz, ok, days: days.filter((d) => (d.data.ids || []).length).length, streak: streak(store, now),
    };
  }

  // ── 검색 ──
  function search(store, query, limit) {
    const terms = U.normText(query).toLowerCase().split(' ').filter(Boolean);
    if (!terms.length) return { highlights: [], sources: [] };
    let cache = store._mjSearch;
    if (!cache || cache.v !== store.version) {
      const srcText = new Map();
      for (const s of store.list('src')) srcText.set(s.id, (s.data.title + ' ' + (s.data.author || '') + ' ' + (s.data.tags || []).join(' ')).toLowerCase());
      const rows = store.list('hl').map((d) => ({ d, text: (d.data.text + '\n' + (d.data.note || '') + '\n' + (d.data.tags || []).map((t) => '#' + t).join(' ')).toLowerCase(), src: srcText.get(d.data.src) || '' }));
      cache = store._mjSearch = { v: store.version, rows, srcText };
    }
    const hits = [];
    for (const r of cache.rows) {
      let score = 0, okAll = true;
      for (const t of terms) {
        const inText = r.text.includes(t), inSrc = r.src.includes(t);
        if (!inText && !inSrc) { okAll = false; break; }
        score += inText ? 2 : 1;
      }
      if (okAll) hits.push({ d: r.d, score });
    }
    hits.sort((a, b) => b.score - a.score || (b.d.data.created || 0) - (a.d.data.created || 0));
    const sources = store.list('src').filter((s) => { const t = cache.srcText.get(s.id) || ''; return terms.every((x) => t.includes(x)); });
    return { highlights: hits.slice(0, limit || 200).map((h) => h.d), total: hits.length, sources };
  }

  // ── 내보내기 · 백업 ──
  function locLabel(h) {
    if (h.media && typeof h.media.start === 'number') return U.fmtClock(h.media.start) + (h.media.end > h.media.start ? '–' + U.fmtClock(h.media.end) : '');
    return h.loc || '';
  }
  function toMarkdown(store, srcIds) {
    const ids = srcIds || store.list('src').sort((a, b) => (b.data.lastAt || 0) - (a.data.lastAt || 0)).map((s) => s.id);
    const ix = index(store);
    const parts = [];
    for (const id of ids) {
      const s = store.data('src', id);
      if (!s) continue;
      const hs = (ix.bySrc.get(id) || []).filter((d) => !d.data.discarded);
      if (!hs.length) continue;
      const lines = ['# ' + s.title, ''];
      if (s.author) lines.push(TR`- 지은이: ${s.author}`);
      lines.push(TR`- 종류: ${TYPES[s.type].label}`);
      if (s.url) lines.push(TR`- 주소: ${s.url}`);
      lines.push('', TR('## 하이라이트'), '');
      for (const d of hs) {
        const h = d.data;
        lines.push('> ' + h.text.split('\n').join('\n> '));
        const meta = [locLabel(h), (h.tags || []).map((t) => '#' + t.replace(/\s+/g, '-')).join(' '), h.fav ? '♥' : ''].filter(Boolean).join(' · ');
        if (meta) lines.push('', meta);
        if (h.note) lines.push('', TR`**메모:** ${h.note}`);
        const ln = linksOf(store, d.id);
        const names = (list) => list.map((x) => { const o = store.data('hl', x); return o ? '“' + o.text.slice(0, 50) + (o.text.length > 50 ? '…' : '') + '”' : ''; }).filter(Boolean);
        if (ln.out.length) lines.push('', TR`**링크:** ${names(ln.out).join(', ')}`);
        if (ln.in.length) lines.push('', TR`**백링크:** ${names(ln.in).join(', ')}`);
        for (const c of ix.cardsByHl.get(d.id) || []) if (c.data.type === 'qa') lines.push('', '**Q.** ' + c.data.q + '  \n**A.** ' + c.data.a);
        lines.push('', '---', '');
      }
      parts.push(lines.join('\n'));
    }
    return parts.join('\n');
  }
  const CSV_HEAD = ['Highlight', 'Book Title', 'Book Author', 'Amazon Book ID', 'Note', 'Color', 'Tags', 'Location Type', 'Location', 'Highlighted at', 'Document tags', 'Category', 'Source URL', 'Favorite'];
  function toCSVText(store) {
    const rows = [CSV_HEAD];
    const cat = { book: 'books', article: 'articles', podcast: 'podcasts', video: 'videos' };
    for (const d of store.list('hl')) {
      const h = d.data, s = store.data('src', h.src) || {};
      if (h.discarded) continue;
      const timed = h.media && typeof h.media.start === 'number';
      rows.push([h.text, s.title || '', s.author || '', s.asin || '', h.note || '', h.color || '', (h.tags || []).join(','), timed ? 'time_offset' : (/^page/i.test(h.loc || '') ? 'page' : (/^location/i.test(h.loc || '') ? 'location' : 'order')),
        timed ? Math.round(h.media.start) : (h.pos || ''), h.created ? new Date(h.created).toISOString() : '', (s.tags || []).join(','), cat[s.type] || 'books', h.url || s.url || '', h.fav ? 'true' : '']);
    }
    return U.toCSV(rows);
  }
  function toBackup(store) {
    const docs = [];
    for (const d of store.docs.values()) if (!d.del) docs.push({ kind: d.kind, id: d.id, mod: d.mod, data: d.data });
    return { app: 'mitjul', version: 1, exported: new Date().toISOString(), docs };
  }
  /** 백업 파일 되돌리기: 더 나중에 고친 문서만 덮는다. 반환 받아들인 수 */
  function fromBackup(store, obj) {
    if (!obj || obj.app !== 'mitjul' || !Array.isArray(obj.docs)) throw new Error(TR('밑줄 백업 파일이 아닙니다'));
    let n = 0;
    store.batch(() => {
      for (const d of obj.docs) {
        if (!d || !d.data || !okDoc(d.kind, d.id)) continue;   // 모르는 종류 · 이상한 id 는 받지 않는다
        const cur = store.get(d.kind, d.id);
        if (cur && !cur.del && cur.mod >= (d.mod || 0)) continue;
        store.put(d.kind, d.id, tidy(d.kind, d.data));
        n++;
      }
    });
    return n;
  }

  // ── 캔버스 ──
  function newBoard(store, title, now) {
    const id = U.uid('b_');
    store.put('bd', id, { title: U.normText(title) || TR('새 캔버스'), nodes: [], edges: [], bonds: [], view: { x: 0, y: 0, z: 1 }, created: now || store.now() });
    return id;
  }
/** 캔버스에서 이 카드와 치즈처럼 붙어 있는 카드들 */
  function canvasNeighbors(store, hlId) {
    const out = new Set();
    for (const bid of index(store).boardsByHl.get(hlId) || []) {
      const b = store.data('bd', bid);
      if (!b) continue;
      const byNode = new Map((b.nodes || []).map((n) => [n.id, n]));
      const mine = new Set((b.nodes || []).filter((n) => n.hl === hlId).map((n) => n.id));
      for (const pr of b.bonds || []) {
        const other = mine.has(pr[0]) ? pr[1] : (mine.has(pr[1]) ? pr[0] : null);
        const n = other && byNode.get(other);
        if (n && n.hl && n.hl !== hlId && store.has('hl', n.hl)) out.add(n.hl);
      }
    }
    return Array.from(out);
  }
  function boardsOf(store, hlId) { return (index(store).boardsByHl.get(hlId) || []).map((id) => ({ id, title: (store.data('bd', id) || {}).title || '' })); }

  return {
    TYPES, FREQ, DEFAULTS, settings, setSetting, KINDLE_DOC, kindlePrefs, kindleSig, kindleBlank, kindleSync, sourceKey, sourceIdOf, sourceData, applyImport, addHighlight, forPage, highlightsOf, index,
    updateHighlight, isEdited, restoreOriginal, restoreVersion, HIST_MAX, PAINTS, setPaint, CAP_HIDE, capHide, suggestLinks, linkWords,
    FMT_INK, FMT_GLOW, fmtParse, fmtCode, fmtNorm, fmtParts, fmtHas, fmtSet, fmtToggle, fmtClear, fmtShift, setFormat, toggleMark,
    toggleFav, setDiscarded, deleteHighlight, deleteSource, tagList, renameTag, link, unlink, linksOf,
    wordRange, normRanges, toggleRange, clozeParts, remapRanges, cardsOf, isMastered, saveCloze, saveQA, deleteCard, firstState,
    srcFactor, dayData, markDay, buildQueue, recordSeen, recordQuiz, recordDiscard, recordMastered, recordSnooze, setCardFreq, setSourceFreq, sourcesByAsin, setAppOnly, addExtra,
    SESSION_AT, MAX_SESSIONS, sessionCount, sessionClocks, dayPlan, openNext, remindDue,
    streak, stats, search, locLabel, toMarkdown, toCSVText, toBackup, fromBackup, CSV_HEAD, newBoard, boardsOf, canvasNeighbors,
    KINDS, okDoc, tidy,
    isFolderId, shelfPos, byShelf, folders, folder, folderOf, shelf, newFolder, renameFolder, deleteFolder, moveToFolder, placeSources, placeFolders, deleteSources,
  };
});
;
/* lib/importers.js */
/*
 * 밑줄(Mitjul) – 가져오기
 *   · Readwise 가 내보낸 CSV (지금까지 모은 하이라이트를 통째로 옮겨 올 때)
 *   · 킨들 기기의 My Clippings.txt
 *   · 킨들 노트북 웹페이지(read.amazon.com/notebook) — 확장 프로그램이 로그인된 페이지를 읽는다
 *   · 웹 글의 제목·지은이·대표 그림 (확장 프로그램의 하이라이트 저장)
 * 결과는 모두 model.applyImport 가 받는 [{ source, highlights }] 모양이다.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports && typeof require === 'function';
  const api = factory(node ? require('./util.js') : root.Mitjul.util);
  if (node) module.exports = api;
  (root.Mitjul = root.Mitjul || {}).importers = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (U) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로

  const parseDate = (s) => {
    const v = String(s || '').trim();
    if (!v) return 0;
    const t = Date.parse(/^\d{4}-\d{2}-\d{2} \d/.test(v) ? v.replace(' ', 'T') : v);
    return Number.isFinite(t) ? t : 0;
  };

  // ── Readwise CSV ──
  // 열: Highlight, Book Title, Book Author, Amazon Book ID, Note, Color, Tags, Location Type, Location, Highlighted at, Document tags
  // (밑줄이 내보낸 CSV 는 여기에 Category, Source URL, Favorite 가 더 있다)
  function parseReadwiseCSV(text) {
    const rows = U.parseCSV(text).map((r) => r.map(U.csvPlain));
    if (rows.length < 2) throw new Error(TR('CSV 에 줄이 없습니다'));
    const head = rows[0].map((h) => U.normText(h).toLowerCase());
    const col = (...names) => { for (const n of names) { const i = head.indexOf(n); if (i !== -1) return i; } return -1; };
    const c = {
      text: col('highlight', 'text', 'quote'), title: col('book title', 'title'), author: col('book author', 'author'), asin: col('amazon book id', 'asin'),
      note: col('note', 'notes'), color: col('color'), tags: col('tags'), locType: col('location type'), loc: col('location'), at: col('highlighted at', 'date'),
      docTags: col('document tags'), cat: col('category'), url: col('source url', 'url'), fav: col('favorite'),
    };
    if (c.text === -1 || c.title === -1) throw new Error(TR('Readwise CSV 가 아닌 것 같습니다 — "Highlight" 와 "Book Title" 열이 있어야 합니다'));
    const get = (r, i) => (i === -1 || r[i] == null ? '' : String(r[i]));
    const CAT = { books: 'book', book: 'book', articles: 'article', article: 'article', podcasts: 'podcast', podcast: 'podcast', videos: 'video', video: 'video', tweets: 'article', supplementals: 'book' };
    const groups = new Map();
    for (let n = 1; n < rows.length; n++) {
      const r = rows[n];
      const text = get(r, c.text).trim(), note = get(r, c.note).trim();
      if (!text && !note) continue;
      const title = U.normText(get(r, c.title)) || TR('제목 없음'), author = U.normText(get(r, c.author));
      const asin = U.normText(get(r, c.asin)), url = U.normText(get(r, c.url));
      const locType = U.normText(get(r, c.locType)).toLowerCase();
      const locNum = Number(String(get(r, c.loc)).replace(/[^\d.]/g, '')) || 0;
      let type = CAT[U.normText(get(r, c.cat)).toLowerCase()];
      if (!type) {
        if (asin) type = 'book';
        else if (U.youtubeId(url)) type = 'video';
        else if (locType === 'time_offset') type = 'podcast';
        else if (locType === 'location' || locType === 'page') type = 'book';
        else type = 'article';
      }
      const key = type + '|' + title + '|' + author;
      let g = groups.get(key);
      if (!g) {
        const source = { type, title, author, origin: 'readwise' };
        if (asin) source.asin = asin;
        if (url && type !== 'book') source.url = url;
        const dt = U.cleanTags(get(r, c.docTags));
        if (dt.length) source.tags = dt;
        groups.set(key, g = { source, highlights: [] });
      }
      const h = { text, note, tags: U.cleanTags(get(r, c.tags).replace(/\./g, '')), created: parseDate(get(r, c.at)) };
      const color = U.normText(get(r, c.color)).toLowerCase();
      if (color) h.color = color;
      if (locType === 'time_offset' && locNum) { h.loc = U.fmtClock(locNum); h.pos = locNum; h.media = { start: locNum, end: locNum }; }
      else if (locNum && (locType === 'page' || locType === 'location')) { h.loc = (locType === 'page' ? 'Page ' : 'Location ') + locNum; h.pos = locNum; }
      else h.pos = locNum || g.highlights.length + 1;   // 'order' 는 글 안에서의 차례일 뿐이다
      if (/^(true|1|yes)$/i.test(get(r, c.fav))) h.fav = true;
      if (url && type !== 'book') h.url = url;
      g.highlights.push(h);
    }
    return Array.from(groups.values());
  }

  // ── 킨들 My Clippings.txt ──
  const KIND_RE = {
    bookmark: /bookmark|책갈피|북마크|ブックマーク|lesezeichen|signet|marcador|segnalibro|书签/i,
    note: /\bnote\b|메모|노트|メモ|notiz|\bnota\b|笔记/i,
    highlight: /highlight|하이라이트|ハイライト|markierung|surlign|subrayado|evidenziazione|destaque|标注/i,
  };
  function clippingDate(meta) {
    let m = meta.match(/Added on\s+(.+)$/i);
    if (m) { const t = Date.parse(m[1].replace(/^[A-Za-z]+,\s*/, '')); if (Number.isFinite(t)) return t; const t2 = Date.parse(m[1]); if (Number.isFinite(t2)) return t2; }
    m = meta.match(/(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일[^0-9]*?(오전|오후)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (m) { let h = Number(m[5]); if (m[4] === '오후' && h < 12) h += 12; if (m[4] === '오전' && h === 12) h = 0; return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), h, Number(m[6]), Number(m[7] || 0)).getTime(); }   // i18n:skip (킨들이 적는 한국어 날짜를 읽는다)
    m = meta.match(/(\d{4})年(\d{1,2})月(\d{1,2})日[^0-9]*?(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] || 0)).getTime();
    return 0;
  }
  function parseClippings(text) {
    const blocks = String(text || '').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split(/\n?==========\s*\n?/);
    const books = new Map();
    for (const b of blocks) {
      const lines = b.split('\n');
      while (lines.length && !lines[0].trim()) lines.shift();
      if (lines.length < 2) continue;
      const head = lines[0].replace(/\ufeff/g, '').trim();
      const meta = lines[1].trim();
      if (!/^-\s/.test(meta)) continue;
      const body = lines.slice(2).join('\n').trim();
      const kind = KIND_RE.bookmark.test(meta) ? 'bookmark' : (KIND_RE.note.test(meta) && !KIND_RE.highlight.test(meta) ? 'note' : 'highlight');
      if (kind === 'bookmark' || !body) continue;
      let title = head, author = '';
      const am = head.match(/^(.*)\(([^()]*)\)\s*$/);
      if (am) { title = am[1].trim(); author = am[2].trim(); }
      const pm = meta.match(/(?:page|seite|página|pagina)\s+([0-9ivxlcdm]+)/i) || meta.match(/([0-9]+)\s*(?:페이지|ページ|页)/);
      const lm = meta.match(/(?:location|loc\.|위치|位置(?:No\.)?|position|posición|posizione|emplacement)\s*:?\s*([\d,]+)(?:\s*-\s*([\d,]+))?/i) || meta.match(/#?([\d,]+)\s*-\s*([\d,]+)/);
      const from = lm ? Number(lm[1].replace(/,/g, '')) : 0, to = lm && lm[2] ? Number(lm[2].replace(/,/g, '')) : from;
      const key = title + '|' + author;
      let g = books.get(key);
      if (!g) books.set(key, g = { source: { type: 'book', title, author, origin: 'clippings' }, items: [] });
      g.items.push({ kind, body, from, to, page: pm ? pm[1] : '', at: clippingDate(meta) });
    }
    const out = [];
    for (const g of books.values()) {
      const hs = [];
      for (const it of g.items) {
        if (it.kind === 'highlight') {
          // 같은 자리에서 고쳐 다시 그은 하이라이트는 나중 것만 남긴다
          const dup = hs.findIndex((h) => h._from === it.from && it.from && (h.text.includes(it.body) || it.body.includes(h.text)));
          const h = { text: it.body, note: '', loc: it.from ? 'Location ' + it.from : (it.page ? 'Page ' + it.page : ''), pos: it.from || Number(it.page) || hs.length + 1, created: it.at, _from: it.from, _to: it.to };
          if (dup !== -1) { h.note = hs[dup].note; hs[dup] = h; } else hs.push(h);
        } else {
          // 메모는 그 자리를 품은 하이라이트에 붙인다 (없으면 메모만 있는 카드)
          const host = hs.slice().reverse().find((h) => it.from && h._from <= it.from && it.from <= h._to);
          if (host) host.note = host.note ? host.note + '\n' + it.body : it.body;
          else hs.push({ text: '', note: it.body, loc: it.from ? 'Location ' + it.from : (it.page ? 'Page ' + it.page : ''), pos: it.from || Number(it.page) || hs.length + 1, created: it.at, _from: it.from, _to: it.to });
        }
      }
      for (const h of hs) { delete h._from; delete h._to; }
      if (hs.length) out.push({ source: g.source, highlights: hs });
    }
    return out;
  }

  // ── 킨들 노트북 웹페이지 (DOM) ──
  const val = (el) => (el ? (el.value !== undefined && el.value !== null ? String(el.value) : (el.getAttribute('value') || '')) : '');
  const txt = (el) => (el ? U.normText(el.textContent) : '');
  /** 책 목록 페이지 → { books: [{ asin, title, author, cover, annotated }], next } */
  function parseKindleLibrary(doc) {
    const books = [];
    for (const el of doc.querySelectorAll('.kp-notebook-library-each-book')) {
      const asin = el.getAttribute('id') || '';
      if (!asin) continue;
      const title = txt(el.querySelector('h2.kp-notebook-searchable') || el.querySelector('h2'));
      let author = txt(el.querySelector('p.kp-notebook-searchable') || el.querySelector('p'));
      author = author.replace(/^[^:：]{1,12}[:：]\s*/, '');   // "By: " · "저자: " · "作者："
      const img = el.querySelector('img.kp-notebook-cover-image') || el.querySelector('img');
      books.push({ asin, title, author, cover: img ? img.getAttribute('src') || '' : '', annotated: val(el.querySelector('[id^="kp-notebook-annotated-date"]')) });
    }
    return { books, next: val(doc.querySelector('.kp-notebook-library-next-page-start')) };
  }
  const KINDLE_COLORS = { yellow: 'yellow', blue: 'blue', pink: 'pink', orange: 'orange' };
  /** 책 한 권의 메모 페이지 → { highlights: [{ text, note, loc, pos, color }], next, limit, truncated } */
  function parseKindleAnnotations(doc) {
    const highlights = [];
    let truncated = 0;
    const rows = doc.querySelectorAll('#kp-notebook-annotations > .a-row.a-spacing-base, #kp-notebook-annotations .kp-notebook-row-separator, .a-row.a-spacing-base');
    const seen = new Set();
    for (const row of rows) {
      const hEl = row.querySelector('#highlight'), nEl = row.querySelector('#note');
      const text = hEl ? String(hEl.textContent || '').replace(/\s+\n/g, '\n').trim() : '';
      const note = nEl ? String(nEl.textContent || '').trim() : '';
      if (!text && !note) continue;
      const sig = text + '\u0000' + note;
      if (seen.has(sig)) continue;   // 바깥 줄과 안쪽 줄이 함께 잡힌 경우
      seen.add(sig);
      const header = txt(row.querySelector('#annotationHighlightHeader')) || txt(row.querySelector('#annotationNoteHeader'));
      const locVal = val(row.querySelector('#kp-annotation-location'));
      const tail = header.includes('|') ? header.slice(header.indexOf('|') + 1).trim() : header;
      const lm = tail.match(/^([^:：\d]*)[:：]?\s*([\d,.]+)/);
      const shown = lm ? Number(lm[2].replace(/[^\d]/g, '')) || 0 : 0;
      const num = shown || Number(String(locVal).replace(/[^\d]/g, '')) || 0;
      // 자리는 언어와 상관없이 "Location 123" · "Page 12" 로 적어 둔다 (화면에서는 한글로 바꿔 보여 준다)
      const isPage = lm ? /page|페이지|쪽|ページ|seite|página|pagina|页/i.test(lm[1]) : false;
      const label = num ? (isPage ? 'Page ' : 'Location ') + num : '';
      let color = '';
      const cls = (row.querySelector('.kp-notebook-highlight') || hEl || row).className || '';
      const cm = String(cls).match(/kp-notebook-highlight-([a-z]+)/);
      if (cm && KINDLE_COLORS[cm[1]]) color = cm[1];
      if (row.querySelector('.kp-notebook-highlight-truncated, .kp-notebook-truncated')) truncated++;
      highlights.push({ text, note, loc: label, pos: num || highlights.length + 1, color });
    }
    return { highlights, next: val(doc.querySelector('.kp-notebook-annotations-next-page-start')), limit: val(doc.querySelector('.kp-notebook-content-limit-state')), truncated };
  }
  /** 로그인 페이지로 튕겼는지 */
  /**
   * 킨들 서재(산 책 전부)의 목록 — 킨들 웹 서재가 쓰는 JSON → { books: [{ asin, title, author, cover }], next }
   * 노트북 목록에는 밑줄 친 책만 나오므로, 그 목록이 다 왔는지 맞춰 볼 때 쓴다.
   */
  function parseKindleLibraryJson(j) {
    const list = j && (Array.isArray(j.itemsList) ? j.itemsList : Array.isArray(j.items) ? j.items : []);
    const books = [];
    for (const it of list || []) {
      const asin = it && String(it.asin || '').trim();
      if (!asin) continue;
      // 지은이는 "성, 이름:" 꼴로 온다 ("Newport, Cal:" · 여럿이면 이어 붙어 있다)
      const names = [];
      for (const raw of Array.isArray(it.authors) ? it.authors : [it.authors || it.author || '']) {
        for (const one of String(raw || '').split(':')) {
          const t = U.normText(one);
          if (!t) continue;
          const m = t.match(/^([^,]+),\s*(.+)$/);
          names.push(m && !/[\u3131-\uD79D\u3040-\u30ff\u4e00-\u9fff]/.test(t) ? m[2] + ' ' + m[1] : t.replace(/,\s*/, ' '));
        }
      }
      const cover = String(it.productUrl || it.imageUrl || '');
      books.push({ asin, title: U.normText(it.title || ''), author: names.join(', '), cover: /^https:\/\//.test(cover) ? cover : '' });
    }
    return { books, next: j && j.paginationToken != null ? String(j.paginationToken) : '' };
  }
  /** 아마존이 "사람인지 확인"하는 화면인가 (우리는 풀지 않는다 — 사용자가 직접 한다) */
  function isAmazonRobotCheck(doc) {
    if (doc.querySelector('form[action*="validateCaptcha"], #captchacharacters, input[name="cvf_captcha_input"], form[action*="/errors/validateCaptcha"], iframe[src*="captcha"]')) return true;
    const t = String((doc.querySelector('title') || {}).textContent || '');
    return /robot check|bot check/i.test(t);
  }
  function isAmazonSignIn(doc, url) {
    return /\/ap\/signin|\/ap\/mfa|\/ax\/claim/i.test(String(url || '')) || !!doc.querySelector('form[name="signIn"], #ap_email, #ap_password, input[name="appActionToken"]');
  }
  /**
   * 킨들 웹 리더가 책을 열어 주지 않고 막아선 화면의 글인가:
   *   "Kindle App Is Required — The book you're trying to read can only be opened using Kindle app."  (단추는 "Back to Library" 하나)
   * 화면에 보이는 글 한 덩이를 넘겨받아 가린다. 아마존 화면의 글이 영어일 때만 알아본다 (다른 말의 글은 본 적이 없다).
   */
  function isKindleAppOnly(text) {
    const t = String(text || '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ');
    return /Kindle App Is Required/i.test(t) || /can only be opened (?:using|in|with|on) (?:the )?Kindle app/i.test(t);
  }

  // ── 웹 글의 정보 (DOM) ──
  function metaContent(doc, sel) { const el = doc.querySelector(sel); return el ? U.normText(el.getAttribute('content') || '') : ''; }
  function jsonLd(doc) {
    const out = [];
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const j = JSON.parse(s.textContent);
        const walk = (o) => { if (!o) return; if (Array.isArray(o)) { o.forEach(walk); return; } if (typeof o === 'object') { out.push(o); if (o['@graph']) walk(o['@graph']); } };
        walk(j);
      } catch (e) { /* 깨진 JSON-LD 는 건너뛴다 */ }
    }
    return out;
  }
  function personNames(a) {
    if (!a) return '';
    const list = Array.isArray(a) ? a : [a];
    return list.map((x) => (typeof x === 'string' ? x : (x && x.name) || '')).map(U.normText).filter((x) => x && !/^https?:/i.test(x)).join(', ');
  }
  function articleMeta(doc, href) {
    const ld = jsonLd(doc).filter((o) => /Article|BlogPosting|Report|VideoObject|PodcastEpisode|AudioObject|WebPage/i.test(String(o['@type'] || '')));
    const art = ld.find((o) => /Article|BlogPosting|Report/i.test(String(o['@type']))) || ld[0] || {};
    const canonicalEl = doc.querySelector('link[rel="canonical"]');
    // 페이지가 내세운 대표 주소는 지금 주소와 같은 사이트의 웹 주소(http · https)일 때만 쓴다.
    // 아무 주소나 믿으면: javascript: 주소가 "원문 열기" 링크로 저장되고, 남의 사이트 주소를 내세운 페이지가 그 사이트에 그어 둔 밑줄을 받아 본다.
    const claimed = [canonicalEl && canonicalEl.href, metaContent(doc, 'meta[property="og:url"]')].find((c) => c && U.webUrl(c) && U.sameSite(c, href));
    const url = U.cleanUrl(claimed || href);
    let title = metaContent(doc, 'meta[property="og:title"]') || metaContent(doc, 'meta[name="twitter:title"]') || U.normText(art.headline || art.name) || txt(doc.querySelector('h1')) || U.normText(doc.title);
    const site = metaContent(doc, 'meta[property="og:site_name"]') || (() => { try { return new URL(href).hostname.replace(/^www\./, ''); } catch (e) { return ''; } })();
    // "제목 - 신문 이름" 꼴의 꼬리 떼기
    if (site && title.length > site.length + 3) {
      const esc = site.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      title = title.replace(new RegExp('\\s*[-|–—·:]\\s*' + esc + '\\s*$', 'i'), '').trim() || title;
    }
    let author = personNames(art.author) || metaContent(doc, 'meta[name="author"]') || metaContent(doc, 'meta[name="byl"]') || metaContent(doc, 'meta[name="parsely-author"]') ||
      metaContent(doc, 'meta[name="dc.creator"]') || metaContent(doc, 'meta[name="sailthru.author"]') || metaContent(doc, 'meta[property="article:author"]') || txt(doc.querySelector('[rel="author"], [itemprop="author"] [itemprop="name"], .byline a'));
    author = author.replace(/^by\s+/i, '');
    if (/^https?:/i.test(author)) author = '';
    const cover = metaContent(doc, 'meta[property="og:image"]') || metaContent(doc, 'meta[name="twitter:image"]') || (typeof art.image === 'string' ? art.image : (art.image && (art.image.url || (art.image[0] && (art.image[0].url || art.image[0])))) || '');
    const published = metaContent(doc, 'meta[property="article:published_time"]') || U.normText(art.datePublished);
    const out = { type: 'article', title: title || url, author, url, site, origin: 'web' };
    if (cover && /^https?:/i.test(String(cover))) out.cover = String(cover);
    if (published) out.published = published;
    return out;
  }

  return { parseReadwiseCSV, parseClippings, parseKindleLibrary, parseKindleLibraryJson, parseKindleAnnotations, isAmazonSignIn, isAmazonRobotCheck, isKindleAppOnly, articleMeta, parseDate };
});
;
/* lib/liquid.js */
/*
 * 밑줄(Mitjul) – 캔버스의 "치즈" 연결 (TextMelt 의 Liquid.swift 를 옮긴 것)
 *
 * 카드 둘을 가까이(reach) 마주 보게 놓으면 서로 녹아 붙는다. 한번 붙으면 hold 보다 멀리 떼어 낼 때까지 붙어 있고,
 * 사이의 가닥은 늘어날수록 가늘어지다 끊어진다. 가까우면 잘록한 허리, 멀어지면 두 깔때기 사이의 실 — 늘어나는 치즈처럼.
 * 사각형은 { x, y, w, h }.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  (root.Mitjul = root.Mitjul || {}).liquid = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STANDARD = { reach: 30, minOverlap: 22, corner: 14, hold: 110 };
  const maxX = (r) => r.x + r.w, maxY = (r) => r.y + r.h;

  function touching(a, b) { return a.x - 0.75 < maxX(b) && b.x < maxX(a) + 0.75 && a.y - 0.75 < maxY(b) && b.y < maxY(a) + 0.75; }
  /** 두 상자 사이의 거리 (닿거나 겹치면 0) */
  function distance(a, b) {
    const dx = Math.max(0, a.x - maxX(b), b.x - maxX(a));
    const dy = Math.max(0, a.y - maxY(b), b.y - maxY(a));
    return Math.sqrt(dx * dx + dy * dy);
  }
  /** 충분히 가깝고 충분히 마주 보아서 녹아 붙는가 */
  function attaches(a, b, params) {
    const p = params || STANDARD;
    if (touching(a, b)) return true;
    const xOverlap = Math.min(maxX(a), maxX(b)) - Math.max(a.x, b.x);
    const yOverlap = Math.min(maxY(a), maxY(b)) - Math.max(a.y, b.y);
    const facing = (gap, overlap, shorter) => gap > 0 && gap <= p.reach && overlap >= Math.min(p.minOverlap, 0.6 * shorter) && overlap > 2 * p.corner + 2;
    if (xOverlap > 0) return facing(Math.max(a.y - maxY(b), b.y - maxY(a)), xOverlap, Math.min(a.w, b.w));
    if (yOverlap > 0) return facing(Math.max(a.x - maxX(b), b.x - maxX(a)), yOverlap, Math.min(a.h, b.h));
    return false;
  }

  /** 위아래로 놓인 두 상자 사이의 가닥 (flip: 좌우로 놓인 경우 — x 와 y 를 바꿔 계산) */
  function strand(ra, rb, strength, p) {
    if (touching(ra, rb)) return null;
    const gx = Math.max(ra.x - maxX(rb), rb.x - maxX(ra));
    const gy = Math.max(ra.y - maxY(rb), rb.y - maxY(ra));
    const flip = gx > gy;
    let a = ra, b = rb;
    if (flip) { a = { x: ra.y, y: ra.x, w: ra.h, h: ra.w }; b = { x: rb.y, y: rb.x, w: rb.h, h: rb.w }; }
    if (a.y > b.y) { const t = a; a = b; b = t; }
    const gap = b.y - maxY(a);
    if (!(gap > 0)) return null;
    const x0 = Math.max(a.x, b.x), x1 = Math.min(maxX(a), maxX(b));
    const overlap = Math.max(0, x1 - x0), past = Math.max(0, x0 - x1);
    const stretch = Math.min(1, Math.sqrt(gap * gap + past * past) / p.hold);
    const k = Math.max(0, Math.min(1, strength));
    const thread = 1.25 + 1.5 * (1 - stretch);
    const waist = Math.max(thread, overlap / 2 * Math.pow(1 - stretch, 2.4)) * k;
    if (waist < 0.4) return null;
    const flare = Math.min(1.5 * gap, 26);
    const rootW = Math.max(waist + Math.min(3 + 6 * k, 1.5 * gap), (overlap / 2 + flare) * Math.pow(1 - stretch, 0.8) * k);
    const mid = (x0 + x1) / 2;
    const meet = (r) => {
      const lo = r.x + p.corner, hi = maxX(r) - p.corner;
      if (!(hi - lo > 2 * waist)) return [Math.min(lo, hi), Math.max(lo, hi)];
      const c = Math.min(Math.max(mid, lo + waist), hi - waist);
      return [Math.max(lo, c - rootW), Math.min(hi, c + rootW)];
    };
    const [lt, rt] = meet(a), [lb, rbb] = meet(b);
    if (!(rt - lt >= 1) || !(rbb - lb >= 1)) return null;
    const half = Math.min((rt - lt) / 2, (rbb - lb) / 2);
    const dent = Math.min(gap / 2, 0.4 * half);
    const thin = Math.min(thread * k, half);
    const slim = Math.max(Math.min(waist, half - dent), thin);
    return { flip, ya: maxY(a), yb: b.y, lt, rt, lb, rb: rbb, waist: slim, dent, thin };
  }

  const n2 = (v) => Math.round(v * 100) / 100;
  /**
   * 붙은 두 상자 사이의 가닥을 SVG 경로로. 닿거나 겹치면 null (그때는 테두리가 저절로 이어진다).
   * 반환 { fill: 닫힌 경로(안을 칠한다 — 상자 테두리를 inset 만큼 덮는다), sides: 양 옆 선(테두리 색으로 긋는다) }
   */
  function bridge(ra, rb, strength, params, inset) {
    const p = params || STANDARD;
    const s = strand(ra, rb, strength === undefined ? 1 : strength, p);
    if (!s) return null;
    const over = inset === undefined ? 1.5 : inset;
    const gap = s.yb - s.ya;
    let ca = (s.lt + s.rt) / 2, cb = (s.lb + s.rb) / 2;
    const slender = Math.min(1, Math.max(0, gap / Math.max(1, 2 * s.waist) - 0.5));
    const cm = (ca + cb) / 2;
    ca = Math.min(Math.max(cm + (ca - cm) * slender, s.lt + s.thin), s.rt - s.thin);
    cb = Math.min(Math.max(cm + (cb - cm) * slender, s.lb + s.thin), s.rb - s.thin);
    const spread = Math.max(s.rt - s.lt, s.rb - s.lb) / 2 - s.waist;
    let funnel = Math.min(gap / 2, Math.max(10, 0.7 * spread));
    funnel = Math.max(Math.min(funnel, (gap - 0.7 * Math.abs(cb - ca)) / 2), Math.min(2, gap / 2));
    const ta = { x: ca, y: s.ya + funnel }, tb = { x: cb, y: s.yb - funnel };
    let dx = tb.x - ta.x, dy = tb.y - ta.y;
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length > 0.01) { dx /= length; dy /= length; } else { dx = 0; dy = 1; }
    const own = Math.min(1, length / Math.max(1, 4 * s.waist));
    dx *= own;
    dy = 1 + (dy - 1) * own;
    const norm = Math.max(1e-6, Math.sqrt(dx * dx + dy * dy));
    dx /= norm; dy /= norm;
    let w = Math.min(s.waist / Math.max(0.5, dy), (s.rt - s.lt) / 2, (s.rb - s.lb) / 2);
    const room = Math.min(ca - s.lt, s.rt - ca, cb - s.lb, s.rb - cb);
    w = Math.min(w, Math.max(room - s.dent * (1 - slender), Math.min(s.thin, room)));
    const pull = funnel * 0.5;
    const threaded = length > 0.5;
    const P = (x, y) => (s.flip ? n2(y) + ' ' + n2(x) : n2(x) + ' ' + n2(y));
    const C = (x1, y1, x2, y2, x, y) => 'C' + P(x1, y1) + ' ' + P(x2, y2) + ' ' + P(x, y);
    const left = [
      C(s.lt + 0.55 * (ta.x - w - s.lt), s.ya, ta.x - w - dx * pull, ta.y - dy * pull, ta.x - w, ta.y),
      threaded ? 'L' + P(tb.x - w, tb.y) : '',
      C(tb.x - w + dx * pull, tb.y + dy * pull, s.lb + 0.55 * (tb.x - w - s.lb), s.yb, s.lb, s.yb),
    ].join('');
    const right = [
      C(s.rb + 0.55 * (tb.x + w - s.rb), s.yb, tb.x + w + dx * pull, tb.y + dy * pull, tb.x + w, tb.y),
      threaded ? 'L' + P(ta.x + w, ta.y) : '',
      C(ta.x + w - dx * pull, ta.y - dy * pull, s.rt + 0.55 * (ta.x + w - s.rt), s.ya, s.rt, s.ya),
    ].join('');
    const fill = 'M' + P(s.lt, s.ya - over) + 'L' + P(s.lt, s.ya) + left + 'L' + P(s.lb, s.yb + over) + 'L' + P(s.rb, s.yb + over) + 'L' + P(s.rb, s.yb) + right + 'L' + P(s.rt, s.ya - over) + 'Z';
    const sides = 'M' + P(s.lt, s.ya) + left + 'M' + P(s.rb, s.yb) + right;
    return { fill, sides, waist: w, gap };
  }

  /** 지금 녹아 붙을 만큼 가까운 쌍 [i, j] (i < j) */
  function pairs(rects, params) {
    const p = params || STANDARD;
    const n = rects.length;
    const out = [];
    if (n < 2) return out;
    const order = rects.map((_, i) => i).sort((a, b) => rects[a].x - rects[b].x);
    for (let oi = 0; oi < n; oi++) {
      const i = order[oi], ri = rects[i];
      for (let oj = oi + 1; oj < n; oj++) {
        const j = order[oj], rj = rects[j];
        if (rj.x > maxX(ri) + p.reach) break;
        if (rj.y > maxY(ri) + p.reach || ri.y > maxY(rj) + p.reach) continue;
        if (attaches(ri, rj, p)) out.push([Math.min(i, j), Math.max(i, j)]);
      }
    }
    return out;
  }
  const bondKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  /**
   * 지금 붙어 있는 쌍: 새로 가까워진 쌍 + 전에 붙어 있었고 hold 보다 멀어지지 않은 쌍.
   * previous · 반환: [[idA, idB], …]
   */
  function bonds(previous, ids, rects, params) {
    const p = params || STANDARD;
    const out = new Map();
    for (const [i, j] of pairs(rects, p)) out.set(bondKey(ids[i], ids[j]), ids[i] < ids[j] ? [ids[i], ids[j]] : [ids[j], ids[i]]);
    if (previous && previous.length) {
      const at = new Map(ids.map((id, i) => [id, i]));
      for (const b of previous) {
        const k = bondKey(b[0], b[1]);
        if (out.has(k)) continue;
        const i = at.get(b[0]), j = at.get(b[1]);
        if (i === undefined || j === undefined || i === j) continue;
        if (distance(rects[i], rects[j]) <= p.hold) out.set(k, b[0] < b[1] ? [b[0], b[1]] : [b[1], b[0]]);
      }
    }
    return Array.from(out.values()).sort((x, y) => (x[0] + x[1] < y[0] + y[1] ? -1 : 1));
  }
  /** 붙은 것끼리 묶기: ids 와 쌍 → [[id, …], …] (혼자인 것은 한 개짜리 묶음) */
  function clusters(ids, bondList) {
    const parent = new Map(ids.map((id) => [id, id]));
    const find = (x) => { let r = x; while (parent.get(r) !== r) r = parent.get(r); let c = x; while (parent.get(c) !== r) { const nx = parent.get(c); parent.set(c, r); c = nx; } return r; };
    for (const [a, b] of bondList || []) { if (!parent.has(a) || !parent.has(b)) continue; const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb); }
    const groups = new Map();
    for (const id of ids) { const r = find(id); let g = groups.get(r); if (!g) groups.set(r, g = []); g.push(id); }
    return Array.from(groups.values());
  }

  return { STANDARD, touching, distance, attaches, strand, bridge, pairs, bonds, clusters, bondKey };
});
;
/* lib/anchor.js */
/*
 * 밑줄(Mitjul) – 저장한 문장을 페이지 글에서 다시 찾기
 * 페이지의 글은 문단 사이의 줄바꿈·빈칸이 저장할 때와 다를 수 있어서, 빈칸을 모두 뺀 글끼리 견준다.
 * 같은 문장이 여러 번 나오면 저장할 때 적어 둔 앞뒤 글(앞 p, 뒤 s)과 가장 잘 맞는 자리를 고른다.
 * DOM 은 쓰지 않는다 — 글 노드와 자리의 대응은 콘텐츠 스크립트가 맡는다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  (root.Mitjul = root.Mitjul || {}).anchor = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SKIP = /[\s\u200b\u200c\u200d\u2060\ufeff\u00ad]/;
  const isSkip = (ch) => SKIP.test(ch);
  /** 빈칸·보이지 않는 글자를 뺀 글 */
  function squeeze(s) {
    const str = String(s == null ? '' : s);
    let out = '';
    for (let i = 0; i < str.length; i++) { const ch = str[i]; if (!isSkip(ch)) out += ch; }
    return out;
  }
  function commonSuffix(a, b) { let n = 0; while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++; return n; }
  function commonPrefix(a, b) { let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++; return n; }

  /**
   * hay(빈칸 뺀 페이지 글)에서 needle(빈칸 뺀 문장)의 자리. 없으면 -1.
   * pre/suf = 저장할 때의 앞뒤 글(빈칸 빼기 전이어도 된다). taken = 이미 다른 카드가 차지한 자리(Set) — 겹치지 않게
   */
  function findQuote(hay, needle, pre, suf, taken) {
    if (!needle) return -1;
    const p = squeeze(pre || ''), s = squeeze(suf || '');
    let best = -1, bestScore = -1;
    for (let from = 0, n = 0; n < 200; n++) {
      const i = hay.indexOf(needle, from);
      if (i === -1) break;
      from = i + 1;
      let score = 0;
      if (p) score += commonSuffix(hay.slice(Math.max(0, i - p.length), i), p);
      if (s) score += commonPrefix(hay.slice(i + needle.length, i + needle.length + s.length), s);
      if (taken && taken.has(i)) score -= 1000;
      if (score > bestScore) { best = i; bestScore = score; }
      if (!p && !s && !(taken && taken.has(i))) break;   // 앞뒤 글이 없으면 첫 자리
    }
    return best;
  }

  /** 글 조각 목록(글 노드의 내용)에서 빈칸 뺀 글과, 그 글자마다 (조각 번호, 조각 안 자리)를 만든다 */
  function buildIndex(chunks) {
    let total = 0;
    for (const c of chunks) total += c.length;
    const node = new Int32Array(total), off = new Int32Array(total);
    const buf = [];
    let n = 0;
    for (let ci = 0; ci < chunks.length; ci++) {
      const c = chunks[ci];
      let piece = '';
      for (let i = 0; i < c.length; i++) {
        const ch = c[i];
        if (isSkip(ch)) continue;
        piece += ch; node[n] = ci; off[n] = i; n++;
      }
      if (piece) buf.push(piece);
    }
    return { text: buf.join(''), node: node.subarray(0, n), off: off.subarray(0, n), length: n };
  }

  /** 색인에서 문장의 자리 → { startNode, startOffset, endNode, endOffset(끝 글자 다음), index } 또는 null */
  function locate(index, quote, pre, suf, taken) {
    const needle = squeeze(quote);
    if (!needle || needle.length > index.length) return null;
    const i = findQuote(index.text, needle, pre, suf, taken);
    if (i === -1) return null;
    const j = i + needle.length - 1;
    return { startNode: index.node[i], startOffset: index.off[i], endNode: index.node[j], endOffset: index.off[j] + 1, index: i };
  }

  /** 저장할 때 적어 둘 앞뒤 글 (빈칸 뺀 글에서 n 글자씩) */
  function context(hayBefore, hayAfter, n) {
    const k = n || 32;
    const b = squeeze(hayBefore), a = squeeze(hayAfter);
    return { p: b.slice(Math.max(0, b.length - k)), s: a.slice(0, k) };
  }

  /**
   * 원문을 여는 주소에 붙이는 글 조각 표식(#:~:text=처음,끝) — 확장 프로그램이 없는 브라우저도 그 문장으로 내려가 준다.
   * 문단을 넘는 긴 문장은 처음 몇 낱말과 끝 몇 낱말만 쓴다.
   */
  function textFragment(text) {
    const lines = String(text || '').split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (!lines.length) return '';
    const enc = (s) => encodeURIComponent(s).replace(/-/g, '%2D').replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
    const first = lines[0].split(' '), last = lines[lines.length - 1].split(' ');
    const whole = lines.length === 1 ? lines[0] : '';
    if (whole && whole.length <= 80) return ':~:text=' + enc(whole);
    const head = first.slice(0, 6).join(' '), tail = last.slice(Math.max(0, last.length - 5)).join(' ');
    if (!head || !tail || (lines.length === 1 && first.length < 12)) return ':~:text=' + enc(head || tail);
    return ':~:text=' + enc(head) + ',' + enc(tail);
  }

  return { squeeze, findQuote, buildIndex, locate, context, textFragment };
});
;
/* js/ui.js */
/*
 * 밑줄 – 화면 도우미: 요소 만들기 · 아이콘 · 알림 · 대화 상자 · 메뉴
 */
(function (root) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로
  const Mitjul = (root.Mitjul = root.Mitjul || {});
  const U = Mitjul.util;

  // 링크 · 그림 주소로 써도 되는 것만 속성으로 만든다 — javascript: · data: · vbscript: 같은 주소는 버린다.
  // (저장된 문서는 다른 사이트 · 가져온 파일 · 서버에서 온 것이라, 주소 칸에 무엇이 들어 있을지 믿을 수 없다)
  const URL_ATTR = new Set(['href', 'src', 'action', 'formaction', 'poster', 'data', 'xlink:href', 'ping']);
  function safeLink(v, attr) {
    const s = String(v).replace(/[\u0000-\u0020\u007f-\u009f]+/g, '');
    const m = /^([a-zA-Z][a-zA-Z0-9+.\-]*):/.exec(s);
    if (!m) return true;   // 이 사이트 안의 주소 (#/… · privacy.html)
    const scheme = m[1].toLowerCase();
    if (scheme === 'http' || scheme === 'https' || scheme === 'mailto' || scheme === 'blob' || scheme === 'kindle' || scheme === 'chrome-extension') return true;
    return attr === 'src' && /^data:image\/(png|jpeg|gif|webp|svg\+xml)[;,]/i.test(s);
  }

  /** h('div.card', { onclick }, 'text', child…) */
  function h(spec, attrs, ...kids) {
    const m = String(spec).split('.');
    const tagId = m[0].split('#');
    const el = document.createElement(tagId[0] || 'div');
    if (tagId[1]) el.id = tagId[1];
    if (m.length > 1) el.className = m.slice(1).join(' ');
    if (attrs && (attrs instanceof Node || typeof attrs !== 'object' || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v === undefined || v === null || v === false) continue;
        // on… 은 함수일 때만 듣는다. 글자로 된 on… 속성은 만들지 않는다 — 문서의 칸에 객체가 들어 있어 속성으로 읽혀도 스크립트가 되지 않게
        if (/^on/i.test(k)) { if (typeof v === 'function') el.addEventListener(k.slice(2), v); }
        else if (k === 'srcdoc' || (URL_ATTR.has(k.toLowerCase()) && !safeLink(v, k.toLowerCase()))) continue;
        else if (k === 'class') el.className = (el.className ? el.className + ' ' : '') + v;
        else if (k === 'style' && typeof v === 'object') { for (const p in v) { if (p.startsWith('--')) el.style.setProperty(p, String(v[p])); else el.style[p] = v[p]; } }
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected' || k === 'draggable' || k === 'hidden' || k === 'textContent') el[k] = v;
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    add(el, kids);
    return el;
  }
  function add(el, kids) {
    for (const k of kids) {
      if (k === undefined || k === null || k === false) continue;
      if (Array.isArray(k)) add(el, k);
      else el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
    }
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  // ── 아이콘 (24×24, 선) ──
  const ICONS = {
    home: 'M3 10.5 12 3l9 7.5M5 9.5V20h5v-6h4v6h5V9.5',
    cards: 'M4 7h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM6 4h13a2 2 0 0 1 2 2v10',
    book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4zM5 17a3 3 0 0 1 3-3h11',
    article: 'M5 3h11l4 4v14H5V3zM15 3v5h5M8.5 12h8M8.5 15.5h8M8.5 8.5h3',
    mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7',
    video: 'M3 6h13a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM17 10.5 22 7v10l-5-3.5',
    heart: 'M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z',
    tag: 'M3 12.5V4h8.5l9 9-8.5 8.5-9-9zM7.5 8.5h.01',
    search: 'M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13zM15.5 15.5 21 21',
    canvas: 'M4 4h6v5H4zM14 15h6v5h-6zM14 4h6v5h-6zM7 9v5.5a3 3 0 0 0 3 3h4M10 6.5h4',
    graph: 'M6 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 21.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8.4 5.6l7.2 1M6.7 7.4l1.8 9.2M11.2 18.5l5.4-.4M17.6 9.4l.7 6.6',
    import: 'M12 3v12M7 10.5l5 5 5-5M4 20.5h16',
    export: 'M12 16V4M7 8.5l5-5 5 5M4 20.5h16',
    settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7.7 7.7 0 0 1-1.7 1l-.3 2H11l-.3-2a7.7 7.7 0 0 1-1.7-1l-1.9.7-2-3.4 1.6-1.2a7.6 7.6 0 0 1 0-2L5.1 10.3l2-3.4 1.9.7a7.7 7.7 0 0 1 1.7-1l.3-2h4.1l.3 2a7.7 7.7 0 0 1 1.7 1l1.9-.7 2 3.4-1.6 1.2a7.6 7.6 0 0 1 0 2z',
    plus: 'M12 5v14M5 12h14',
    x: 'M6 6l12 12M18 6 6 18',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    trash: 'M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5',
    edit: 'M4 20h4L19.5 8.5l-4-4L4 16v4zM13.5 6.5l4 4',
    link: 'M10 14a4 4 0 0 0 5.7 0l3.3-3.3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-5.7 0L5 13.3A4 4 0 0 0 10.7 19l1.2-1.2',
    copy: 'M9 9h10v11H9zM5 15V4h10',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    play: 'M7 4.5v15l12-7.5z',
    pause: 'M8 5v14M16 5v14',
    note: 'M5 4h14v11l-5 5H5V4zM14 20v-5h5M8.5 9h7M8.5 12.5h4',
    master: 'M13 2.5 5 13.5h6l-1 8 8-11h-6l1-8z',
    left: 'M15 5l-7 7 7 7',
    right: 'M9 5l7 7-7 7',
    down: 'M5 9l7 7 7-7',
    external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    freq: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
    sync: 'M20 11a8 8 0 0 0-14.3-4.3L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14.3 4.3L20 15.5M20 20v-4.5h-4.5',
    fire: 'M12 21a6.5 6.5 0 0 0 6.5-6.5c0-3-1.8-4.6-3-6.5-.9 1.6-1.6 2.2-2.5 2.5.3-3-1-5.6-3.5-7.5.3 3.3-4 6.2-4 11.5A6.5 6.5 0 0 0 12 21z',
    undo: 'M8 5 3.5 9.5 8 14M4 9.5h10a5.5 5.5 0 0 1 0 11h-3',
    redo: 'M16 5l4.5 4.5L16 14M20 9.5H10a5.5 5.5 0 0 0 0 11h3',
    folder: 'M3 6.5h6l2 2.5h10v10.5H3V6.5z',
    folderplus: 'M3 6.5h6l2 2.5h10v10.5H3V6.5zM12 12.2v4.6M9.7 14.5h4.6',
    out: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M5 13v6.5h14V13',
    select: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.3l2.8 2.8L16 9.5',
    palette: 'M12 3a9 9 0 1 0 0 18c1.2 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.2 0-1.1.9-2 2-2h2a4 4 0 0 0 4-4c0-4.1-4-7.5-9-7.5zM7.5 12h.01M9.5 8h.01M14.5 7.5h.01M17 11h.01',
    arrow: 'M4 12h15M13.5 6.5 19 12l-5.5 5.5',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2',
    chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
    eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
    back: 'M11 6l-6 6 6 6M5 12h14',
    fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    memo: 'M4 5h16v10H9l-5 4V5z',
    kindle: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM8.5 7h7M8.5 10.5h7M8.5 14h4M11 18h2',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
    info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.7h.01',
    help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.6 9.6a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.3 1-1.3 1.9M12 17h.01',
    phone: 'M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3zM11 18h2',
    send: 'M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3z',
    file: 'M6 3h8l4 4v14H6V3zM14 3v4h4M9 13h6M9 16.5h6',
    globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.6 2.4 4 5.6 4 9s-1.4 6.6-4 9c-2.6-2.4-4-5.6-4-9s1.4-6.6 4-9z',
    key: 'M14.5 9.5a4 4 0 1 1-3.6 5.7L7 19H4v-3l5.2-5.2A4 4 0 0 1 14.5 9.5zM15.5 12.5h.01',
    image: 'M4 5h16v14H4zM4 16l4.5-4.5 3.5 3.5 3-3 5 5M15.5 9.2v.1',
    sidebar: 'M4 5h16v14H4zM9.5 5v14',
    eyeoff: 'M4 4l16 16M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M6.3 7.6A16 16 0 0 0 2.5 12S6 18.5 12 18.5c1.5 0 2.9-.4 4.1-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
    rows: 'M4 6h16M4 12h16M4 18h10',
    grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    list: 'M8.5 6h11.5M8.5 12h11.5M8.5 18h11.5M4.5 6h.01M4.5 12h.01M4.5 18h.01',
    sort: 'M7 4v16M3.5 16.5 7 20l3.5-3.5M13 6h8M13 11h6M13 16h4',
    up: 'M5 15l7-7 7 7',
    spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z',
    words: 'M3 8h5v8H3zM10 8h4v8h-4zM16 8h5v8h-5z',
    fold: 'M7 4l5 5 5-5M7 20l5-5 5 5',
    unfold: 'M7 9l5-5 5 5M7 15l5 5 5-5',
  };
  function icon(name, size) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', size || 18); s.setAttribute('height', size || 18);
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.7'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    s.classList.add('ic');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', ICONS[name] || ICONS.more);
    s.appendChild(p);
    return s;
  }
  /** 아이콘 단추 */
  function ibtn(name, title, onclick, cls) {
    return h('button.ibtn' + (cls ? '.' + cls : ''), { type: 'button', title, 'aria-label': title, onclick: (e) => { e.stopPropagation(); onclick(e); } }, icon(name));
  }

  // ── 알림 ──
  let toastBox = null;
  function toast(msg, opts) {
    const o = opts || {};
    if (!toastBox) toastBox = document.body.appendChild(h('div.toasts', { role: 'status', 'aria-live': 'polite' }));
    const el = h('div.toast' + (o.error ? '.error' : ''), msg);
    let timer = null;
    const close = () => { clearTimeout(timer); el.classList.add('out'); setTimeout(() => el.remove(), 200); };
    if (o.action) el.appendChild(h('button.toast-act', { type: 'button', onclick: () => { close(); o.action.run(); } }, o.action.label));
    toastBox.appendChild(el);
    // 알림은 아래 칸을 가리지만 누르는 것을 막지는 않는다 (꾸밈에서 pointer-events: none). 세 개까지만 쌓는다.
    const live = Array.from(toastBox.children).filter((t) => !t.classList.contains('out'));
    for (const old of live.slice(0, Math.max(0, live.length - 3))) { old.classList.add('out'); setTimeout(() => old.remove(), 200); }
    timer = setTimeout(close, o.ms || (o.action ? 7000 : 2800));
    return close;
  }

  // ── 대화 상자 ──
  const stack = [];
  /**
   * modal({ title, info, body: Node, footer: [Node…], wide, cls, onClose }) → { el, close }   (info: 제목 옆 ⓘ 에 넣을 설명)
   * Esc · 바깥 클릭으로 닫힌다. 닫을 때 onClose 를 부른다.
   */
  function modal(o) {
    const prevFocus = document.activeElement;
    const box = h('div.modal' + (o.wide ? '.wide' : '') + (o.cls ? '.' + o.cls : ''), { role: 'dialog', 'aria-modal': 'true', 'aria-label': o.title || o.label || TR('대화 상자'), tabindex: '-1' });
    const back = h('div.modal-back', { onmousedown: (e) => { if (e.target === back) api.close(); } }, box);
    if (!o.bare) {
      box.appendChild(h('div.modal-head', h('h2', o.title || '', o.info ? info(o.info, TR`${o.title || ''} 설명`) : null), ibtn('x', TR('닫기'), () => api.close())));
    }
    const body = h('div.modal-body');
    if (o.body) add(body, [o.body]);
    box.appendChild(body);
    const foot = h('div.modal-foot');
    if (o.footer && o.footer.length) { add(foot, o.footer); box.appendChild(foot); }
    let closed = false;
    const api = {
      el: box, body, foot,
      close(result) {
        if (closed) return;
        closed = true;
        const i = stack.indexOf(api);
        if (i !== -1) stack.splice(i, 1);
        back.remove();
        if (!stack.length) document.body.classList.remove('has-modal');
        if (o.onClose) o.onClose(result);
        // 초점은 조금 뒤에 돌려준다: Enter 로 닫은 그 키 입력이 원래 단추를 한 번 더 누르는 일을 막는다
        setTimeout(() => {
          const a = document.activeElement;
          if (a && a !== document.body && a.isConnected) return;   // 그 사이 다른 곳이 초점을 가져갔다
          if (prevFocus && prevFocus.focus && prevFocus.isConnected) { try { prevFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
        }, 0);
      },
    };
    stack.push(api);
    document.body.appendChild(back);
    document.body.classList.add('has-modal');
    setTimeout(() => { const f = box.querySelector('[autofocus]') || box; try { f.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 0);
    return api;
  }
  function topModal() { return stack[stack.length - 1] || null; }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const a = document.activeElement;
    if (a && a.classList && a.classList.contains('rt-editing')) return;   // 글을 고치는 중: Esc 는 고치기를 그만두는 것 (docs/js/rich.js)
    if (closeMenu()) { e.preventDefault(); return; }
    const top = topModal();
    if (top) { e.preventDefault(); e.stopPropagation(); top.close(); }
  }, true);

  function confirmBox(message, okLabel, danger) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (done) return; done = true; resolve(v); };
      const m = modal({
        title: TR('확인'), cls: 'small',
        body: h('p.confirm-msg', message),
        footer: [
          h('button.btn', { type: 'button', onclick: () => { finish(false); m.close(); } }, TR('취소')),
          h('button.btn' + (danger ? '.danger' : '.primary'), { type: 'button', autofocus: true, onclick: () => { finish(true); m.close(); } }, okLabel || TR('확인')),
        ],
        onClose: () => finish(false),
      });
    });
  }
  function promptBox(title, value, placeholder, okLabel) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (done) return; done = true; resolve(v); };
      const input = h('input.input', { type: 'text', value: value || '', placeholder: placeholder || '', autofocus: true, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); finish(input.value); m.close(); } } });
      const m = modal({
        title, cls: 'small', body: input,
        footer: [
          h('button.btn', { type: 'button', onclick: () => { finish(null); m.close(); } }, TR('취소')),
          h('button.btn.primary', { type: 'button', onclick: () => { finish(input.value); m.close(); } }, okLabel || TR('확인')),
        ],
        onClose: () => finish(null),
      });
      setTimeout(() => input.select(), 10);
    });
  }

  // ── 작은 메뉴 ──
  let openMenu = null;
  function closeMenu() {
    if (!openMenu) return false;
    if (openMenu._for) openMenu._for.setAttribute('aria-expanded', 'false');
    openMenu.remove(); openMenu = null;
    return true;
  }
  /** 띄운 것을 anchor 아래(자리가 없으면 위)에 놓는다 */
  function place(el, anchor) {
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth, hh = el.offsetHeight;
    let y = r.bottom + 6;
    if (y + hh > innerHeight - 8) y = Math.max(8, r.top - hh - 6);
    el.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    el.style.top = y + 'px';
  }
  /**
   * 제목 옆의 ⓘ — 누르면 작은 풍선에 설명이 나온다 (다시 누르거나, 바깥을 누르거나, Esc 로 닫힌다).
   * info('한 줄') · info(['첫 줄', '둘째 줄']) · info(() => Node)
   */
  function info(content, label) {
    const name = label || TR('설명');
    const btn = h('button.info-btn', { type: 'button', title: name, 'aria-label': name, 'aria-expanded': 'false', 'aria-haspopup': 'true', onclick: (e) => {
      e.preventDefault(); e.stopPropagation();
      if (openMenu && openMenu._for === btn) { closeMenu(); return; }
      closeMenu();
      const made = typeof content === 'function' ? content() : content;
      const el = h('div.menu.info-pop', { role: 'note' }, (Array.isArray(made) ? made : [made]).map((x) => (x instanceof Node ? x : h('p', String(x)))));
      document.body.appendChild(el);
      place(el, btn);
      el._for = btn;
      openMenu = el;
      btn.setAttribute('aria-expanded', 'true');
    } }, icon('info', 16));
    return btn;
  }
  /** 아무 내용이나 작은 풍선으로 띄운다 (바깥을 누르거나 Esc 로 닫힌다) */
  function popover(anchor, content, cls) {
    closeMenu();
    const el = h('div.menu' + (cls ? '.' + cls : ''), content);
    document.body.appendChild(el);
    place(el, anchor);
    openMenu = el;
    return el;
  }
  /** menu(anchorEl, [{ label, icon, run, danger, checked, sep, note }]) */
  function menu(anchor, items) {
    closeMenu();
    const el = h('div.menu', { role: 'menu' });
    for (const it of items) {
      if (!it) continue;
      if (it.sep) { el.appendChild(h('div.menu-sep')); continue; }
      if (it.note) { el.appendChild(h('div.menu-note', it.note)); continue; }
      el.appendChild(h('button.menu-item' + (it.danger ? '.danger' : '') + (it.checked ? '.checked' : ''), { type: 'button', role: 'menuitem', onclick: (e) => { e.stopPropagation(); closeMenu(); it.run(); } },
        it.icon ? icon(it.icon, 16) : h('span.menu-gap'), h('span', it.label), it.checked ? icon('check', 15) : null, it.hint ? h('kbd', it.hint) : null));
    }
    document.body.appendChild(el);
    place(el, anchor);
    openMenu = el;
    const first = el.querySelector('.menu-item');
    if (first) first.focus({ preventScroll: true });
    return el;
  }
  document.addEventListener('mousedown', (e) => { if (openMenu && !openMenu.contains(e.target) && !(openMenu._for && openMenu._for.contains(e.target))) closeMenu(); }, true);
  root.addEventListener('blur', () => closeMenu());
  root.addEventListener('resize', () => closeMenu());

  /** 글 높이에 맞춰 늘어나는 입력 칸 */
  function autosize(ta) {
    const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 420) + 'px'; };
    ta.addEventListener('input', fit);
    setTimeout(fit, 0);
    return ta;
  }

  function download(name, text, mime) {
    const blob = text instanceof Blob ? text : new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name, style: { display: 'none' } });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 2000);
  }
  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = h('input', { type: 'file', accept: accept || '', style: { display: 'none' } });
      input.addEventListener('change', () => { const f = input.files && input.files[0]; input.remove(); resolve(f || null); });
      document.body.appendChild(input);
      input.click();
    });
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } }, text);
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  /** 표지가 없는 책에 쓰는 색 (id 에서 정해진다) */
  const COVER_HUES = [28, 46, 152, 188, 212, 262, 334, 8, 96];
  function coverColor(id) { const n = U.fnv1a(String(id)); return { hue: COVER_HUES[n % COVER_HUES.length], n }; }

  Mitjul.ui = { h, add, clear, icon, ibtn, info, toast, modal, topModal, confirmBox, promptBox, menu, popover, closeMenu, autosize, download, pickFile, copyText, coverColor };
})(typeof globalThis !== 'undefined' ? globalThis : this);
;
/* js/app.js */
/*
 * 밑줄 – 앱의 뼈대: 저장소 열기 · 길 찾기(#/…) · 옆줄 메뉴 · 서버와 맞추기
 */
(function (root) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로
  const Mitjul = root.Mitjul;
  const { h, clear, icon, toast } = Mitjul.ui;
  const U = Mitjul.util, M = Mitjul.model, Supa = Mitjul.supa;

  const A = (Mitjul.app = {
    store: null, client: null, views: {}, current: null,
    /** 지금 시각 (검사에서는 window.__mitjulNow 로 고정할 수 있다) */
    now() { return typeof root.__mitjulNow === 'number' ? root.__mitjulNow + (Date.now() - A._t0) : Date.now(); },
    _t0: Date.now(),
    ext: typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id ? chrome : null,
    // 모아 받기의 설정 화면 주소 (확장 프로그램 안이고, 크롬이 받기 권한까지 읽었을 때만)
    saverUrl() {
      try { return A.ext && A.ext.runtime.getManifest().permissions.includes('downloads') ? A.ext.runtime.getURL('saver/options.html') : ''; } catch (e) { return ''; }
    },
    version: '1.3.2',
  });

  // ── 길 찾기 ──
  const ROUTES = [
    ['', 'home'], ['review', 'review'], ['library', 'library'], ['library/:type', 'library'], ['src/:id', 'source'], ['card/:id', 'card'],
    ['fav', 'favorites'], ['tags', 'tags'], ['tag/:name', 'tag'], ['search', 'search'], ['canvas', 'canvas'], ['canvas/:id', 'canvas'],
    ['graph', 'graph'], ['stats', 'stats'], ['import', 'import'], ['settings', 'settings'], ['install', 'install'], ['help', 'help'],
  ];
  function parseHash() {
    const raw = (location.hash || '#/').replace(/^#\/?/, '');
    const qi = raw.indexOf('?');
    const pathStr = qi === -1 ? raw : raw.slice(0, qi);
    const query = {};
    if (qi !== -1) for (const [k, v] of new URLSearchParams(raw.slice(qi + 1))) query[k] = v;
    const parts = pathStr.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch (e) { return p; } });
    for (const [pat, name] of ROUTES) {
      const pp = pat.split('/').filter(Boolean);
      if (pp.length !== parts.length) continue;
      const params = {};
      let ok = true;
      for (let i = 0; i < pp.length; i++) { if (pp[i][0] === ':') params[pp[i].slice(1)] = parts[i]; else if (pp[i] !== parts[i]) { ok = false; break; } }
      if (ok) return { name, params, query, hash: '#/' + raw };
    }
    return { name: 'home', params: {}, query: {}, hash: '#/' };
  }
  A.go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
  A.href = {
    src: (id) => '#/src/' + encodeURIComponent(id),
    card: (id) => '#/card/' + encodeURIComponent(id),
    tag: (t) => '#/tag/' + encodeURIComponent(t),
    library: (t) => '#/library/' + (t || 'all'),
    canvas: (id) => '#/canvas' + (id ? '/' + encodeURIComponent(id) : ''),
    search: (q) => '#/search?q=' + encodeURIComponent(q || ''),
  };

  let mainEl = null, sideEl = null, cleanup = null, stale = false;
  function route() {
    const r = parseHash();
    const view = A.views[r.name] || A.views.home;
    Mitjul.ui.closeMenu();
    if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
    A.current = { route: r, view };
    applySide();
    noteOpen(r);
    stale = false;
    mainEl.className = 'main' + (view.full ? ' full' : '');
    clear(mainEl);
    mainEl.scrollTop = 0;
    document.title = TR`${view.title ? (typeof view.title === 'function' ? view.title(r) : view.title) + ' – ' : ''}밑줄`;
    const homeName = document.querySelector('meta[name="apple-mobile-web-app-title"]');   // 홈 화면에 추가할 때 붙는 이름 (영어 화면에서는 Mitjul)
    if (homeName) homeName.setAttribute('content', TR.c('brand', '밑줄'));
    try { cleanup = view.render(mainEl, r.params, r.query) || null; }
    catch (e) { console.error(e); clear(mainEl).appendChild(h('div.empty', h('h2', TR('화면을 그리지 못했습니다')), h('p', String((e && e.message) || e)))); }
    renderSide();
  }
  /** 같은 화면을 다시 그린다 (스크롤 자리는 그대로) */
  function rerender() {
    if (!A.current) return;
    const { route: r, view } = A.current;
    stale = false;
    if (view.live) { if (view.onStore) view.onStore(); renderSide(); return; }
    const y = mainEl.scrollTop;
    if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
    clear(mainEl);
    try { cleanup = view.render(mainEl, r.params, r.query) || null; } catch (e) { console.error(e); }
    mainEl.scrollTop = y;
    renderSide();
  }
  // ── 왼쪽 메뉴 접기 ── 캔버스에서는 따로 기억한다 (처음에는 접힌 채: 캔버스가 화면에 꽉 차게)
  const narrow = root.matchMedia ? root.matchMedia('(max-width: 860px)') : { matches: false };
  const sideKey = () => (A.current && A.current.route.name === 'canvas' ? 'sideMiniCv' : 'sideMini');
  const sideMini = () => { if (!A.store) return false; const k = sideKey(), v = A.store.meta.get(k); return v == null ? k === 'sideMiniCv' : !!v; };
  function applySide() { const el = document.getElementById('app'); if (el) el.classList.toggle('side-mini', sideMini() && !narrow.matches); }
  A.sideMini = (on) => { A.store.meta.set(sideKey(), on == null ? !sideMini() : !!on); applySide(); };
  if (narrow.addEventListener) narrow.addEventListener('change', applySide);
  /** 책 · 글을 열어 본 횟수 (이 기기에서만 센다 — "많이 열어본 순" 에 쓴다) */
  function noteOpen(r) {
    if (!A.store || !r.params || !r.params.id) return;
    let id = '';
    if (r.name === 'source') id = r.params.id;
    else if (r.name === 'card') id = (A.store.data('hl', r.params.id) || {}).src || '';
    if (!id || !A.store.has('src', id)) return;
    const o = Object.assign({}, A.store.meta.get('opens'));
    o[id] = (o[id] || 0) + 1;
    A.store.meta.set('opens', o);
  }
  function editing() {
    if (Mitjul.ui.topModal()) return true;
    if (A.shelf && A.shelf.busy()) return true;   // 표지를 끌고 있다 — 손끝 아래의 것이 바뀌면 안 된다
    if (mainEl.querySelector('.rt-editing')) return true;   // 카드의 글을 고치는 중
    const a = document.activeElement;
    return !!(a && mainEl.contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|range)$/.test(a.type)) || a.isContentEditable));
  }
  const refreshSoon = U.debounce(() => { if (editing()) { stale = true; return; } rerender(); }, 60);
  A.refresh = () => refreshSoon();
  A.rerender = rerender;
  A.reroute = () => route();
  setInterval(() => { if (stale && !editing()) rerender(); }, 350);
  /** 하루 가운데의 시각 ("오후 8:00" · "8:00 pm") */
  A.clock = (ms) => new Date(ms).toLocaleTimeString(A.locale(), { hour: 'numeric', minute: '2-digit' });
  // 다음 되새김 묶음이 열리거나 날이 바뀌면 숫자와 화면을 새로 그린다
  let roundSig = '';
  const roundNow = () => { const now = A.now(); return U.dayKey(now) + ':' + M.dayPlan(M.settings(A.store), M.dayData(A.store, now), now).open; };
  setInterval(() => { if (!A.store) return; const s = roundNow(); if (roundSig && s !== roundSig) A.refresh(); roundSig = s; }, 20000);

  // ── 옆줄 메뉴 ──
  const NAV = [
    { id: 'home', label: TR('오늘'), icon: 'home', hash: '#/' },
    { id: 'review', label: TR('되새김'), icon: 'cards', hash: '#/review', badge: true },
    { head: TR('책장') },
    { id: 'library:book', label: TR.c('many', '책'), icon: 'book', hash: '#/library/book', count: 'book' },
    { id: 'library:article', label: TR.c('many', '글'), icon: 'article', hash: '#/library/article', count: 'article' },
    { id: 'library:podcast', label: TR.c('many', '팟캐스트'), icon: 'mic', hash: '#/library/podcast', count: 'podcast' },
    { id: 'library:video', label: TR.c('many', '영상'), icon: 'video', hash: '#/library/video', count: 'video' },
    { id: 'favorites', label: TR('아끼는 문장'), icon: 'heart', hash: '#/fav' },
    { id: 'tags', label: TR('태그'), icon: 'tag', hash: '#/tags' },
    { head: TR('엮기') },
    { id: 'canvas', label: TR('캔버스'), icon: 'canvas', hash: '#/canvas' },
    { id: 'graph', label: TR('별자리'), icon: 'graph', hash: '#/graph' },
    { head: TR('관리') },
    { id: 'import', label: TR('가져오기 · 내보내기'), icon: 'import', hash: '#/import' },
    { id: 'stats', label: TR('발자취'), icon: 'chart', hash: '#/stats' },
    { id: 'install', label: TR('설치하기'), icon: 'down', hash: '#/install' },
    { id: 'help', label: TR('도움말'), icon: 'help', hash: '#/help' },
    { id: 'settings', label: TR('설정'), icon: 'settings', hash: '#/settings' },
  ];
  function navId() {
    if (!A.current) return 'home';
    const { name, params } = A.current.route;
    if (name === 'library') return 'library:' + (params.type || 'all');
    if (name === 'source' || name === 'card') {
      const id = name === 'card' ? (A.store.data('hl', params.id) || {}).src : params.id;
      const s = id && A.store.data('src', id);
      return s ? 'library:' + s.type : 'library:book';
    }
    if (name === 'tag') return 'tags';
    return name;
  }
  let sideSearchFor = '';
  function renderSide() {
    if (!sideEl) return;
    const active = navId();
    const st = A.store;
    const counts = { book: 0, article: 0, podcast: 0, video: 0 };
    for (const s of st.list('src')) counts[s.data.type] = (counts[s.data.type] || 0) + 1;
    const q = M.buildQueue(st, A.now());
    const oldNav = sideEl.querySelector('.side-nav');
    const y = oldNav ? oldNav.scrollTop : 0;
    const searchVal = (A.current && A.current.route.name === 'search' && A.current.route.query.q) || '';
    // 검색 칸은 한 번만 만든다: 쓰는 도중에 다시 만들면 한글 조합이 끊긴다
    let input = sideEl.querySelector('.side-search input');
    if (!input) {
      clear(sideEl);
      input = h('input', { type: 'search', placeholder: TR('검색'), 'aria-label': TR('검색'), value: searchVal, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) A.go(A.href.search(e.currentTarget.value.trim())); } });
      sideEl.appendChild(h('div.side-top',
        h('a.brand', { href: '#/', title: TR('밑줄 — 오늘') }, h('span.brand-mark', TR.c('brand', '밑줄')), A.lang.en ? null : h('span.brand-sub', 'Mitjul')),
        h('button.side-toggle', { type: 'button', title: TR`메뉴 접기 · 펴기 (${A.keys.mod}+\\)`, 'aria-label': TR('메뉴 접기 · 펴기'), onclick: () => A.sideMini() }, icon('sidebar', 17))));
      sideEl.appendChild(h('label.side-search', { title: TR('검색'), onclick: (e) => { if (sideMini()) { e.preventDefault(); A.sideMini(false); setTimeout(() => input.focus(), 0); } } }, icon('search', 15), input));
    } else if (document.activeElement !== input && sideSearchFor !== searchVal) input.value = searchVal;
    sideSearchFor = searchVal;
    const nav = h('nav.side-nav', { 'aria-label': TR('메뉴') });
    for (const n of NAV) {
      if (n.head) { nav.appendChild(h('div.nav-head', n.head)); continue; }
      const right = n.badge ? (q.left ? h('span.badge', String(q.left)) : (q.done ? h('span.badge.done', icon('check', 12)) : null)) : (n.count && counts[n.count] ? h('span.nav-count', String(counts[n.count])) : null);
      nav.appendChild(h('a.nav-item' + (active === n.id ? '.on' : ''), { href: n.hash, title: n.label, 'aria-current': active === n.id ? 'page' : null }, icon(n.icon), h('span.nav-label', n.label), right));
    }
    if (oldNav) oldNav.replaceWith(nav); else sideEl.appendChild(nav);
    const oldChip = sideEl.querySelector('.sync-chip');
    if (oldChip) oldChip.replaceWith(syncChip()); else sideEl.appendChild(syncChip());
    nav.scrollTop = y;
  }

  // ── 서버와 맞추기 ──
  const sync = (A.sync = { state: 'off', note: '', error: '', busy: false, timer: null });
  /** 쓸 서버: 앱에 들어 있는 것 (config.js). 개발 · 검사 때는 저장소의 'supa' 에 주소와 키를 둘 다 넣어 바꿀 수 있다 (lib/supa.js pickConfig) — 화면에는 칸이 없다 */
  A.config = () => Supa.pickConfig(A.store.meta.get('supa'), root.MITJUL_CONFIG);
  const sessionIO = {
    // 다른 창(확장 프로그램의 배경 일꾼)이 방금 바꿨을 수 있어서 디스크에서 바로 읽는다
    async get() {
      if (A.store.adapter && A.store.adapter.readMeta) { await A.store.flush(); const v = (await A.store.adapter.readMeta(['session']))[0]; return v || null; }
      return A.store.meta.get('session') || null;
    },
    async set(s) { A.store.meta.set('session', s); await A.store.flush(); },
  };
  function withLock(name, fn) {
    if (navigator.locks && navigator.locks.request) return navigator.locks.request('mitjul:' + name, fn);
    return fn();
  }
  /** 맞추기와 겹치면 안 되는 일(로그아웃 · 이 기기 비우기 · 탈퇴)을 다른 탭 · 배경 일꾼의 맞추기와도 차례를 지켜 한다 */
  A.lock = (fn) => withLock('sync', fn);
  function setSync(state, note, error) {
    sync.state = state; sync.note = note || ''; sync.error = error || '';
    const old = sideEl && sideEl.querySelector('.sync-chip');
    if (old) old.replaceWith(syncChip());
    if (A.current && A.current.view.onSync) A.current.view.onSync();
  }
  function syncChip() {
    const last = A.store.meta.get('lastSync');
    let text, cls = '';
    if (sync.state === 'busy') { text = sync.note || TR('맞추는 중'); cls = 'busy'; }
    else if (sync.state === 'error') { text = TR('맞추지 못함'); cls = 'error'; }
    else if (sync.state === 'off') { text = canJoin() ? TR('로그인') : TR('이 기기에만 저장'); cls = 'off'; }
    else text = last ? TR`맞춤 · ${A.ago(last)}` : TR('맞출 준비 됨');
    const join = sync.state === 'off' && canJoin();
    const title = sync.error || (sync.state !== 'off' ? TR('서버와 맞춘 상태') : TR('이 기기에만 저장 중'));
    return h('a.sync-chip.' + (cls || 'ok'), { href: '#/settings', title, onclick: join ? (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button || !A.account) return; e.preventDefault(); A.account.open('in'); } : null }, icon(join ? 'user' : 'sync', 14), h('span', text));
  }
  A.signedIn = () => !!(A.store.meta.get('session') && A.store.meta.get('session').user);
  /** 서버가 연결돼 있어서 가입·로그인을 할 수 있나 */
  const canJoin = () => !!(A.client && A.client.configured()) && Supa.keyKind(A.config().key) !== 'secret';
  A.canJoin = canJoin;
  A.syncNow = async (opts) => {
    const o = opts || {};
    if (!A.client.configured() || !A.signedIn()) { setSync('off'); return null; }
    if (A.account && A.account.busy) return null;   // 계정을 바꾸는 중 (무엇을 할지 묻고 있다)
    if (sync.busy) { sync.again = true; return null; }
    sync.busy = true;
    setSync('busy', TR('맞추는 중'));
    let out = null;
    try {
      out = await withLock('sync', async () => {
        await A.store.settled();
        if (!A.signedIn()) return null;   // 기다리는 사이에 다른 탭에서 로그아웃했다
        return Supa.syncOnce(A.client, A.store, (s) => setSync('busy', s), { retryAudio: !!o.loud });
      });
      if (!out) { setSync('off'); return null; }
      setSync('idle');
      if (o.loud) toast(TR`맞췄습니다 — 받은 것 ${out.pulled} · 올린 것 ${out.pushed}${out.uploaded ? TR` · 소리 ${out.uploaded}` : ''}${out.audioWaiting ? TR` · 못 올린 소리 ${out.audioWaiting}` : ''}`, out.audioWaiting ? { ms: 6000 } : null);
    } catch (e) {
      const msg = (e && e.message) || String(e);
      if (e && e.code === 'signedout') {
        // 서버가 로그인을 끊었다 (다른 기기에서 계정을 지웠거나 오래 쓰지 않았다) — 이 기기의 카드는 그대로다
        setSync('off');
        toast(msg, { error: true, ms: 7000, action: A.current && A.current.route.name === 'settings' ? null : { label: TR('로그인'), run: () => A.go('#/settings') } });
      } else if (e && e.code === 'owner' && A.account && !A.account.busy && !Mitjul.ui.topModal()) {
        setSync('off');
        A.account.settle('in');   // 이 기기에 다른 계정의 카드가 있다 → 어떻게 할지 묻는다
      } else if (e && e.code === 'stale') {
        // 맞추는 사이에 계정이 바뀌었다 (다른 탭에서 로그인 · 로그아웃) — 오류가 아니다. 조금 뒤에 지금 계정으로 다시 맞춘다
        setSync(A.signedIn() ? 'idle' : 'off'); sync.again = true;
      } else { setSync('error', '', msg); if (o.loud) toast(msg, { error: true, ms: 6000 }); }
      console.warn('[밑줄] 맞추기 실패:', msg);
    } finally {
      sync.busy = false;
      if (sync.again || A.store.dirtyDocs().length) { sync.again = false; if (sync.state !== 'error' && sync.state !== 'off') scheduleSync(2500); }
    }
    return out;
  };
  function scheduleSync(ms) {
    clearTimeout(sync.timer);
    sync.timer = setTimeout(() => { A.syncNow(); }, ms);
  }
  A.scheduleSync = scheduleSync;

  // ── 보여 주는 글 ──
  A.ago = (t) => {
    const d = A.now() - t;
    if (d < 60000) return TR('방금');
    if (d < 3600000) return TR`${Math.floor(d / 60000)}분 전`;
    if (d < 86400000) return TR`${Math.floor(d / 3600000)}시간 전`;
    if (d < 30 * 86400000) return TR`${Math.floor(d / 86400000)}일 전`;
    return U.fmtDate(t);
  };
  /** 'Location 123' → '위치 123', 'Page 12' → '12쪽', 시간 구간은 1:15–1:30 */
  A.locText = (hl) => {
    if (hl.media && typeof hl.media.start === 'number') return M.locLabel(hl);
    return U.locText(hl.loc);
  };
  /** 화면 글의 언어 (lib/i18n.js) · 날짜와 숫자를 적는 지역 */
  // 쓰는 기기: 'mac' | 'win' | 'ios' | 'android' | 'linux' | '' — 글쇠 이름(⌘ ↔ Ctrl)과 설치 안내가 이에 따라 달라진다
  A.os = U.osOf(typeof navigator !== 'undefined' ? navigator : null);
  A.keys = U.keyNames(A.os);
  /** 글쇠 묶음의 이름: A.combo(['mod', 'K']) → 맥 "⌘K" · 윈도우 "Ctrl+K" */
  A.combo = (parts) => U.combo(parts, A.os);
  A.lang = Mitjul.i18n || { en: false, lang: 'ko', choice: '', locale: () => 'ko-KR', choose() {}, page() {} };
  A.locale = () => A.lang.locale();
  A.greeting = () => {
    const hr = new Date(A.now()).getHours();
    const base = hr < 5 ? TR('늦은 밤이에요') : hr < 12 ? TR('좋은 아침이에요') : hr < 18 ? TR('좋은 오후예요') : TR('좋은 저녁이에요');
    const name = M.settings(A.store).name;
    return name ? TR`${base}, ${name} 님` : base;
  };
  /** 책 표지 (그림이 없으면 제목을 적은 색 표지) */
  A.cover = (srcId, src, cls) => {
    const s = src || A.store.data('src', srcId) || { title: '?', type: 'book' };
    const c = Mitjul.ui.coverColor(srcId);
    const el = h('div.cover.' + (s.type || 'book') + (cls ? '.' + cls : ''), { style: { '--hue': c.hue } });
    const label = h('div.cover-label', h('span.cover-title', s.title || ''), s.author ? h('span.cover-author', s.author) : null);
    el.appendChild(label);
    if (s.cover && /^https?:\/\//.test(s.cover)) {
      const img = h('img', { src: s.cover, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
      // 그림이 실리면 표지 칸을 그림의 비율에 맞춘다 (위아래 · 좌우가 잘리지 않게). 아주 길쭉한 그림만 칸에 맞춰 자른다
      img.addEventListener('load', () => {
        const r = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 0;
        if (r >= 0.5 && r <= 2.2) el.style.setProperty('--ar', String(Math.round(r * 1000) / 1000));
        el.classList.add('has-img');
      });
      img.addEventListener('error', () => img.remove());
      el.appendChild(img);
    }
    el.appendChild(h('span.cover-kind', { title: M.TYPES[s.type] ? M.TYPES[s.type].label : '' }, icon(M.TYPES[s.type] ? M.TYPES[s.type].icon : 'book', 13)));
    return el;
  };
  A.empty = (title, text, actions) => h('div.empty', h('h2', title), text ? h('p', text) : null, actions ? h('div.empty-actions', actions) : null);

  // ── 시작 ──
  async function boot() {
    const params = new URLSearchParams(location.search);
    // 주소의 ?db= 는 이 컴퓨터에서 띄운 개발 · 검사용 서버에서만 듣는다 (링크 하나로 빈 저장소를 보여 주는 장난을 막는다)
    const localHost = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    const dbName = (localHost && params.get('db')) || 'mitjul';
    try { A.store = await Mitjul.store.open(dbName); }
    catch (e) {
      document.body.appendChild(h('div.fatal', h('h1', TR('저장소를 열지 못했습니다')), h('p', String((e && e.message) || e)), h('p', TR('사생활 보호 창에서는 저장이 막혀 있을 수 있습니다.'))));
      return;
    }
    A.store.now = () => A.now();
    A.client = Supa.createClient({ url: () => A.config().url, key: () => A.config().key, session: sessionIO });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

    const appEl = document.getElementById('app');
    clear(appEl);
    sideEl = h('aside.side');
    mainEl = h('main.main', { id: 'main', tabindex: '-1' });
    appEl.appendChild(sideEl);
    appEl.appendChild(mainEl);
    appEl.classList.remove('loading');

    // 확장 프로그램 안에서는, 여기서 바꾼 것이 단추의 숫자(오늘 남은 복습)에 바로 보이게 배경 일꾼을 깨운다
    const pingExt = A.ext ? U.debounce(() => { try { A.ext.runtime.sendMessage({ type: 'app:changed' }, () => { void A.ext.runtime.lastError; }); } catch (e) { /* ignore */ } }, 800) : null;
    let storageWarned = 0;
    A.store.onChange((msg) => {
      if (msg.storageError) {
        // 이 기기에 쓰지 못했다 (저장 공간이 가득 찼다 등) — 화면에는 보이지만 탭을 닫으면 사라질 수 있으니 바로 알린다
        if (Date.now() - storageWarned > 60000) { storageWarned = Date.now(); Mitjul.ui.toast(TR('이 기기에 저장하지 못했습니다 — 저장 공간이 남아 있는지 확인해 주세요. 탭을 닫으면 방금 바꾼 것이 사라질 수 있습니다.'), { error: true, ms: 12000 }); }
        return;
      }
      if (msg.wiped) { if (msg.other && sync.state !== 'off' && !A.signedIn()) setSync('off'); route(); if (pingExt) pingExt(); return; }
      const docs = msg.keys && msg.keys.length;
      if (docs && msg.local && pingExt) pingExt();
      if (docs) { refreshSoon(); if (msg.local && !sync.busy) scheduleSync(2500); else if (msg.local) sync.again = true; }
      if (msg.meta && msg.other && msg.meta.includes('session')) {
        // 다른 탭에서 로그인 · 로그아웃했다
        if (!A.signedIn()) { if (sync.state !== 'off') setSync('off'); } else if (sync.state === 'off' && !sync.busy) scheduleSync(600);
      }
      if (!docs && msg.meta) { const old = sideEl.querySelector('.sync-chip'); if (old) old.replaceWith(syncChip()); if (msg.meta.includes('session') || msg.meta.includes('supa')) { if (A.current && A.current.view.onSync) A.current.view.onSync(); } }
    });
    root.addEventListener('hashchange', () => {
      if (A.account && A.account.isAuthHash(location.hash)) { A.account.takeHash().then((link) => { route(); A.account.afterLink(link); }); return; }
      route();
    });
    root.addEventListener('online', () => A.syncNow());
    document.addEventListener('visibilitychange', () => { if (!document.hidden && A.now() - (A.store.meta.get('lastSync') || 0) > 60000) A.syncNow(); });
    setInterval(() => { if (!document.hidden) A.syncNow(); }, 5 * 60000);
    setInterval(() => { const old = sideEl.querySelector('.sync-chip'); if (old && sync.state !== 'busy') old.replaceWith(syncChip()); }, 60000);
    document.addEventListener('keydown', (e) => {
      const a = document.activeElement;
      const inField = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !inField && !Mitjul.ui.topModal())) {
        const s = sideEl.querySelector('.side-search input');
        if (s) { e.preventDefault(); if (sideMini()) A.sideMini(false); s.focus(); s.select(); }
      }
      if (e.key === '\\' && (e.metaKey || e.ctrlKey) && !e.altKey) { e.preventDefault(); A.sideMini(); }
    });
    // 메일의 링크(가입 확인 · 비밀번호 재설정)를 누르고 돌아왔으면 주소 뒤의 토큰을 읽고 바로 지운다
    const link = A.account && A.account.isAuthHash(location.hash) ? await A.account.takeHash() : null;
    setSync(A.client.configured() && A.signedIn() ? 'idle' : 'off');
    route();
    A.ready = true;
    document.documentElement.dataset.ready = '1';
    if (link) A.account.afterLink(link);
    else if (A.client.configured() && A.signedIn()) A.syncNow();
  }
  A.boot = boot;   // 화면 모듈이 모두 실린 뒤 js/boot.js 가 부른다
})(typeof globalThis !== 'undefined' ? globalThis : this);
;
/* js/rich.js */
/*
 * 밑줄 – 카드의 글: 꾸밈 그리기 · 밑줄 속 밑줄(끌어서 한 번 더 긋기) · 그 자리에서 글 고치기 · "편집함"
 *
 * 카드의 글(hl.text)은 꾸밈 없는 글 그대로 두고, 꾸밈은 자리표(hl.fmt)로 따로 적는다 (lib/model.js 의 fmt*).
 * 그래서 검색 · 퀴즈 · 내보내기는 예전과 똑같이 글만 보면 된다.
 */
(function (root) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js)
  const Mitjul = root.Mitjul;
  const { h, icon, toast, popover, closeMenu, menu } = Mitjul.ui;
  const U = Mitjul.util, M = Mitjul.model;
  const A = Mitjul.app;
  const R = { pen: false };
  A.rich = R;

  const INK = { R: TR('빨강'), O: TR('주황'), G: TR('초록'), B: TR('파랑'), P: TR('보라'), S: TR('회색') };
  const GLOW = { Y: TR('노랑'), G: TR('초록'), B: TR('파랑'), P: TR('분홍'), O: TR('주황') };

  // ── 그리기 ──
  function cls(code) {
    const o = M.fmtParse(code);
    return 'rt' + (o.m ? ' rt-m' : '') + (o.b ? ' rt-b' : '') + (o.u ? ' rt-u' : '') + (o.c ? ' rt-c' + o.c : '') + (o.h ? ' rt-h' + o.h : '');
  }
  /** el 안을 글과 꾸밈으로 채운다 (글자 수는 text 와 똑같다 — 자리 계산이 맞아야 하므로 다른 것은 넣지 않는다) */
  function fill(el, text, fmt) {
    el.textContent = '';
    for (const p of M.fmtParts(text || '', fmt)) {
      if (!p.code) { el.appendChild(document.createTextNode(p.t)); continue; }
      const s = document.createElement('span');
      s.className = cls(p.code);
      s.dataset.f = p.code;
      s.textContent = p.t;
      el.appendChild(s);
    }
    return el;
  }
  R.fill = fill;

  // ── 자리 계산 ──
  /** el 안의 (node, off) 가 글의 몇 번째 글자인가 */
  function offsetIn(el, node, off) {
    let n = 0, done = false;
    const walk = (cur) => {
      const kids = cur.childNodes;
      for (let i = 0; i < kids.length && !done; i++) {
        if (cur === node && i === off) { done = true; return; }
        const c = kids[i];
        if (c.nodeType === 3) { if (c === node) { n += Math.min(off, c.nodeValue.length); done = true; return; } n += c.nodeValue.length; }
        else if (c.nodeType === 1) { if (c.tagName === 'BR') n += 1; else walk(c); }
      }
      if (cur === node) done = true;
    };
    walk(el);
    return n;
  }
  function selOffsets(el) {
    const sel = root.getSelection && root.getSelection();
    if (!sel || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return null;
    const a = offsetIn(el, r.startContainer, r.startOffset), b = offsetIn(el, r.endContainer, r.endOffset);
    return { s: Math.min(a, b), e: Math.max(a, b) };
  }
  function point(el, at) {
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let left = at, n, last = null;
    while ((n = tw.nextNode())) { last = n; if (left <= n.nodeValue.length) return [n, left]; left -= n.nodeValue.length; }
    return last ? [last, last.nodeValue.length] : [el, 0];
  }
  function select(el, s, e) {
    const sel = root.getSelection && root.getSelection();
    if (!sel) return;
    const r = document.createRange(), a = point(el, s), b = point(el, e == null ? s : e);
    r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]);
    sel.removeAllRanges(); sel.addRange(r);
  }
  function caretAt(x, y) {
    if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); return p ? [p.offsetNode, p.offset] : null; }
    if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); return r ? [r.startContainer, r.startOffset] : null; }
    return null;
  }
  /** 화면에 그려진 것 → 글과 꾸밈 */
  function read(el) {
    let text = '';
    const runs = [];
    const walk = (node, code) => {
      for (const n of node.childNodes) {
        if (n.nodeType === 3) {
          const t = n.nodeValue;
          if (!t) continue;
          if (code) runs.push([text.length, text.length + t.length, code]);
          text += t;
        } else if (n.nodeType === 1) {
          if (n.tagName === 'BR') { text += '\n'; continue; }
          walk(n, n.dataset && n.dataset.f != null ? n.dataset.f : code);
        }
      }
    };
    walk(el, '');
    text = text.replace(/\u00a0/g, ' ');
    return { text, fmt: M.fmtNorm(runs, text.length) };
  }
  const tight = (text, s, e) => { while (s < e && /\s/.test(text[s])) s++; while (e > s && /\s/.test(text[e - 1])) e--; return [s, e]; };
  const same = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);

  // ── 팟캐스트 · 영상의 글 가리기: 소리를 먼저 듣고, 눌러서 글을 확인한다 ──
  // 두 가지: 'all' 가려 두고 누르면 한꺼번에 보인다 · 'word' 낱말마다 네모로 가리고 누른 낱말만 보인다
  const seen = new Map();   // 이번에 열어 본 것: 카드 id → 'all' | Set(낱말 차례). 화면을 다시 그려도 남고, 방식을 바꾸면 비운다
  /** 이 카드의 글을 가려야 하나 → '' | 'all' | 'word' */
  function hides(hl) {
    const m = M.capHide(A.store);
    if (!m || !hl || !hl.text) return '';
    const src = A.store.data('src', hl.src);
    return src && (src.type === 'podcast' || src.type === 'video') ? m : '';
  }
  R.hides = hides;
  /**
   * 그려 둔 글 상자를 가린다. 가릴 것이 없으면 null, 있으면 { open(), shut(), isOpen() }.
   * (글자 수는 그대로다 — 낱말을 네모로 감쌀 뿐이라 자리 계산은 달라지지 않는다)
   */
  function veil(el, id) {
    const hl = A.store.data('hl', id);
    const mode = hides(hl);
    el.classList.remove('veiled');
    if (!mode) return null;
    const allOpen = () => seen.get(id) === 'all';
    const api = {
      isOpen: allOpen,
      open() { seen.set(id, 'all'); el.classList.remove('veiled'); for (const w of el.querySelectorAll('.vw')) w.classList.add('seen'); },
      shut() { seen.delete(id); fill(el, hl.text, (A.store.data('hl', id) || hl).fmt); veil(el, id); },
    };
    if (allOpen()) return api;
    if (mode === 'all') {
      el.classList.add('veiled');
      el.dataset.veil = TR('눌러서 글 보기');
      if (!el._veilClick) {
        el._veilClick = (e) => { if (!el.classList.contains('veiled')) return; e.preventDefault(); e.stopPropagation(); seen.set(id, 'all'); el.classList.remove('veiled'); if (el._onVeil) el._onVeil(); };
        el.addEventListener('click', el._veilClick, true);
      }
      return api;
    }
    // 낱말마다
    const open = seen.get(id) instanceof Set ? seen.get(id) : new Set();
    seen.set(id, open);
    let n = 0;
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    for (let t = tw.nextNode(); t; t = tw.nextNode()) nodes.push(t);
    for (const t of nodes) {
      const parts = t.nodeValue.split(/(\s+)/);
      if (parts.length === 1 && !parts[0]) continue;
      const frag = document.createDocumentFragment();
      for (const p of parts) {
        if (!p) continue;
        if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(p)); continue; }
        const i = n++;
        const w = document.createElement('span');
        w.className = 'vw' + (open.has(i) ? ' seen' : '');
        w.textContent = p;
        w._i = i;
        frag.appendChild(w);
      }
      t.parentNode.replaceChild(frag, t);
    }
    if (!el._vwClick) {
      el._vwClick = (e) => {
        const w = e.target.closest && e.target.closest('.vw');
        if (!w || w.classList.contains('seen') || !el.contains(w)) return;
        e.preventDefault(); e.stopPropagation();
        w.classList.add('seen');
        const s = seen.get(id);
        if (s instanceof Set) s.add(w._i);
      };
      el.addEventListener('click', el._vwClick, true);
    }
    return api;
  }
  R.veil = veil;
  /**
   * 책장 · 책 화면에 놓는 "글 가리기" 단추 둘 (팟캐스트 · 영상에서만) — 듣기 연습
   *   통째로 가리기: 글을 통째로 가려 두고, 누르면 한꺼번에 보인다
   *   낱말마다 가리기: 낱말마다 네모로 가려 두고, 누른 낱말만 보인다
   * 켜진 단추를 다시 누르면 가리지 않는다. 둘은 함께 켜지지 않는다
   */
  function capChip(type) {
    if (type !== 'podcast' && type !== 'video') return null;
    const m = M.capHide(A.store);
    const set = (v) => { seen.clear(); M.setSetting(A.store, { capHide: m === v ? '' : v }); };
    const chip = (v, ic, label, tip) => h('button.chip-toggle' + (m === v ? '.on' : ''), { type: 'button', 'aria-pressed': String(m === v), title: tip, dataset: { cap: v }, onclick: () => set(v) }, icon(ic, 14), h('span', label));
    return h('span.cap-chips', { role: 'group', 'aria-label': TR('팟캐스트 · 영상의 글 가리기') },
      chip('all', 'eyeoff', TR('통째로 가리기'), TR('팟캐스트 · 영상의 글을 통째로 가려 둡니다 — 먼저 듣고, 누르면 한꺼번에 보입니다')),
      chip('word', 'words', TR('낱말마다 가리기'), TR('낱말마다 네모로 가려 둡니다 — 먼저 듣고, 누른 낱말만 보입니다')));
  }
  R.capChip = capChip;
  A.capChip = capChip;
  /** 가린 글을 한꺼번에 보거나 다시 가리는 작은 단추 (가릴 것이 없으면 null) */
  function veilBtn(v, cls, after) {
    if (!v) return null;
    const b = h('button.' + (cls || 'ibtn'), { type: 'button', onclick: (e) => { e.stopPropagation(); if (v.isOpen()) v.shut(); else v.open(); sync(); if (after) after(); } });
    const sync = () => { const o = v.isOpen(); b.textContent = ''; b.appendChild(icon(o ? 'eyeoff' : 'eye', cls ? 14 : 18)); if (cls) b.appendChild(h('span', o ? TR('다시 가리기') : TR('글 모두 보기'))); b.title = o ? TR('다시 가리기') : TR('글 모두 보기'); b.setAttribute('aria-label', b.title); };
    sync();
    b._sync = sync;
    return b;
  }
  R.veilBtn = veilBtn;

  // ── 밑줄 속 밑줄 ──
  let hinted = 0;
  function hint(removed) {
    let n = 0;
    try { n = Number(localStorage.getItem('mitjul.hint.mark')) || 0; } catch (e) { /* ignore */ }
    if (n >= 2 || hinted >= 1) return;
    hinted++;
    try { localStorage.setItem('mitjul.hint.mark', String(n + 1)); } catch (e) { /* ignore */ }
    toast(removed ? TR('밑줄 속 밑줄을 지웠어요') : TR('한 번 더 그었어요 — 같은 곳을 다시 끌면 지워져요'));
  }
  /**
   * 글 상자에서 끌어 고르면 그 자리에 밑줄을 한 번 더 긋는다 (이미 그어져 있으면 지운다).
   * 펜을 들고 있으면(R.pen 또는 opts.pen()) 낱말을 누르기만 해도 된다.
   */
  function markable(el, id, opts) {
    const o = opts || {};
    const penOn = () => (o.pen ? !!o.pen() : R.pen);
    el.classList.add('rt-markable');
    const apply = (s, e) => {
      const hl = A.store.data('hl', id);
      if (!hl || !hl.text) return;
      const t = tight(hl.text, s, e);
      if (!(t[1] > t[0])) return;
      const had = M.fmtHas(hl.fmt, hl.text.length, t[0], t[1], 'm');
      M.toggleMark(A.store, id, t[0], t[1]);
      const now = A.store.data('hl', id);
      fill(el, now.text, now.fmt);
      veil(el, id);
      const sel = root.getSelection && root.getSelection();
      if (sel) sel.removeAllRanges();
      hint(had);
      if (o.onChange) o.onChange();
    };
    el.addEventListener('mouseup', (e) => {
      if (e.button !== 0 || el.isContentEditable) return;
      const x = e.clientX, y = e.clientY;
      setTimeout(() => {   // 고른 것이 정해진 뒤에 읽는다
        if (!el.isConnected || el.isContentEditable) return;
        const r = selOffsets(el);
        if (r && r.e > r.s) { apply(r.s, r.e); return; }
        if (!penOn()) return;
        const c = caretAt(x, y);
        const hl = A.store.data('hl', id);
        if (!c || !hl || !el.contains(c[0])) return;
        const w = M.wordRange(hl.text || '', offsetIn(el, c[0], c[1]));
        if (w) apply(w[0], w[1]);
      }, 0);
    });
    // 펜을 든 채 누른 것이 카드를 여는 일로 번지지 않게
    el.addEventListener('click', (e) => { if (penOn() && !el.isContentEditable) e.stopPropagation(); });
    return el;
  }
  R.markable = markable;

  // ── "편집함" 과 편집 기록 ──
  function history(anchor, id, onChange) {
    const hl = A.store.data('hl', id);
    if (!hl || typeof hl.orig !== 'string') return;
    const back = (fn) => () => { closeMenu(); fn(); toast(TR('되돌렸습니다')); if (onChange) onChange(); };
    const hist = (hl.hist || []).map((v, i) => ({ v, i })).reverse();
    popover(anchor, h('div.rt-hist', { onclick: (e) => e.stopPropagation() },
      h('div.rt-hist-h', TR('원본')),
      h('div.rt-hist-text.serif', hl.orig),
      h('button.btn.small', { type: 'button', onclick: back(() => M.restoreOriginal(A.store, id)) }, icon('undo', 14), TR('원본으로 되돌리기')),
      hist.length ? h('div.rt-hist-h', TR('이전에 고친 글')) : null,
      hist.map((x) => h('div.rt-hist-row',
        h('div.rt-hist-text.serif', x.v.x),
        h('div.rt-hist-foot', h('span.rt-hist-when', U.fmtDate(x.v.t)), h('button.btn.small.quiet', { type: 'button', onclick: back(() => M.restoreVersion(A.store, id, x.i)) }, TR('이 글로 되돌리기'))))),
      h('p.rt-hist-note', TR('고친 글은 이 카드에만 남고, 책이나 글의 원문은 바뀌지 않습니다.'))), 'rt-hist-pop');
  }
  /** 손으로 고친 카드에 붙는 연한 표시 (누르면 원본과 이전 글) — 고치지 않았으면 null */
  function badge(id, onChange) {
    if (!M.isEdited(A.store.data('hl', id))) return null;
    return h('button.rt-edited', { type: 'button', title: TR('글을 고친 카드입니다 — 눌러서 원본 보기'), onclick: (e) => { e.stopPropagation(); history(e.currentTarget, id, onChange); } }, TR('편집함'));
  }
  R.badge = badge;

  // ── 그 자리에서 글 고치기 ──
  let told = false;
  /**
   * el(카드의 글 상자)을 글 쓰는 칸으로 바꾼다. opts: { onDone(saved), barHost(도구 줄을 놓을 곳), at: {x, y} (커서를 둘 자리) }
   * 밖을 누르면 저장하고 닫는다 · Esc 는 취소 · ⌘Enter 는 완료.
   */
  function edit(el, id, opts) {
    const o = opts || {};
    const hl0 = A.store.data('hl', id);
    if (!hl0 || el.isContentEditable) return null;
    closeMenu();
    const start = { text: hl0.text || '', fmt: M.fmtNorm(hl0.fmt, (hl0.text || '').length) };
    if (hides(hl0)) seen.set(id, 'all');   // 고치려면 글이 보여야 한다
    fill(el, start.text, start.fmt);
    el.classList.remove('rt-pen', 'no-text', 'veiled');
    el.classList.add('rt-editing');
    try { el.contentEditable = 'plaintext-only'; } catch (e) { /* 옛 브라우저 */ }
    if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
    const plain = el.contentEditable === 'plaintext-only';
    el.spellcheck = false;
    el.setAttribute('role', 'textbox'); el.setAttribute('aria-multiline', 'true'); el.setAttribute('aria-label', TR('카드의 글'));

    // 되돌리기 · 다시 하기 (꾸밈을 입히면 화면을 새로 그리므로 브라우저의 것은 쓸 수 없다)
    const stack = [{ text: start.text, fmt: start.fmt, s: start.text.length, e: start.text.length }];
    let pos = 0, typedAt = 0, closed = false;
    const snap = () => { const r = read(el), sel = selOffsets(el) || { s: r.text.length, e: r.text.length }; return { text: r.text, fmt: r.fmt, s: sel.s, e: sel.e }; };
    const push = (typing) => {
      const cur = snap(), top = stack[pos];
      if (top.text === cur.text && same(top.fmt, cur.fmt)) { top.s = cur.s; top.e = cur.e; return; }
      const now = Date.now();
      cur.typing = !!typing;
      if (typing && pos > 0 && pos === stack.length - 1 && top.typing && now - typedAt < 800) stack[pos] = cur;
      else { stack.length = pos + 1; stack.push(cur); if (stack.length > 120) stack.shift(); pos = stack.length - 1; }
      typedAt = now;
      marks();
    };
    const show = (st) => { fill(el, st.text, st.fmt); select(el, st.s, st.e); marks(); };
    const undo = () => { if (pos > 0) { pos--; show(stack[pos]); } };
    const redo = () => { if (pos < stack.length - 1) { pos++; show(stack[pos]); } };

    const fmtOp = (change, toggle) => {
      const r = read(el), sel = selOffsets(el);
      if (!sel || !(sel.e > sel.s)) { toast(TR('먼저 꾸밀 글을 끌어서 고르세요')); el.focus(); return; }
      const len = r.text.length;
      const fmt = toggle ? M.fmtToggle(r.fmt, len, sel.s, sel.e, toggle) : M.fmtSet(r.fmt, len, sel.s, sel.e, change);
      fill(el, r.text, fmt);
      select(el, sel.s, sel.e);
      push(false);
    };

    // 도구 줄 (단추를 눌러도 고른 글이 풀리지 않게 mousedown 을 막는다)
    const keep = (fn, extra) => Object.assign({ type: 'button', onmousedown: (e) => e.preventDefault(), onclick: (e) => { e.stopPropagation(); fn(e); } }, extra || {});
    const strip = h('div.rt-strip', { hidden: true });
    const openStrip = (kind) => {
      if (!strip.hidden && strip.dataset.kind === kind) { strip.hidden = true; return; }
      strip.dataset.kind = kind; strip.hidden = false; strip.textContent = '';
      strip.appendChild(h('span.rt-strip-h', kind === 'c' ? TR('글자색') : TR('형광펜')));
      strip.appendChild(h('button.rt-sw.none', keep(() => fmtOp({ [kind]: '' }), { title: TR('색 없음'), 'aria-label': TR('색 없음') }), icon('x', 12)));
      const names = kind === 'c' ? INK : GLOW;
      for (const k of (kind === 'c' ? M.FMT_INK : M.FMT_GLOW)) strip.appendChild(h('button.rt-sw.rt-sw-' + kind + k, keep(() => fmtOp({ [kind]: k }), { title: names[k], 'aria-label': names[k] })));
    };
    const undoBtn = h('button.rt-btn', keep(() => undo(), { title: TR`되돌리기 (${A.keys.mod}+Z)`, 'aria-label': TR('되돌리기') }), icon('undo', 15));
    const redoBtn = h('button.rt-btn', keep(() => redo(), { title: TR`다시 하기 (${A.keys.mod}+Shift+Z)`, 'aria-label': TR('다시 하기') }), icon('redo', 15));
    const origBtn = typeof hl0.orig === 'string' && hl0.orig !== start.text
      ? h('button.rt-btn.wide', keep(() => { const r = read(el); fill(el, hl0.orig, M.fmtShift(r.fmt, r.text, hl0.orig)); select(el, hl0.orig.length); push(false); }, { title: TR('고치기 전의 원본 글로 되돌립니다') }), TR('원본으로'))
      : null;
    const bar = h('div.rt-bar', { role: 'toolbar', 'aria-label': TR('글 꾸미기'), onclick: (e) => e.stopPropagation(), onpointerdown: (e) => e.stopPropagation() },
      h('div.rt-bar-row',
        h('button.rt-btn', keep(() => fmtOp(null, 'b'), { title: TR`굵게 (${A.keys.mod}+B)`, 'aria-label': TR('굵게') }), h('b', 'B')),
        h('button.rt-btn', keep(() => fmtOp(null, 'u'), { title: TR`밑줄 긋기 (${A.keys.mod}+U)`, 'aria-label': TR('밑줄 긋기') }), h('u', 'U')),
        h('button.rt-btn', keep(() => openStrip('c'), { title: TR('글자색'), 'aria-label': TR('글자색') }), h('span.rt-g-c', 'A')),
        h('button.rt-btn', keep(() => openStrip('h'), { title: TR('형광펜'), 'aria-label': TR('형광펜') }), h('span.rt-g-h', 'A')),
        h('button.rt-btn', keep(() => fmtOp(null, 'm'), { title: TR('밑줄 속 밑줄 — 더 중요한 곳을 한 번 더 긋기'), 'aria-label': TR('밑줄 속 밑줄') }), h('span.rt-g-m', 'A')),
        h('span.rt-sep'), undoBtn, redoBtn, origBtn,
        h('span.rt-gap'),
        h('button.rt-btn.wide', keep(() => close(false), { title: TR('고친 것을 버립니다 (Esc)') }), TR('취소')),
        h('button.rt-btn.wide.go', keep(() => save(), { title: TR`완료 (${A.keys.mod}+Enter)` }), TR('완료'))),
      strip);
    function marks() { undoBtn.disabled = pos <= 0; redoBtn.disabled = pos >= stack.length - 1; }
    marks();
    if (o.barHost) o.barHost.appendChild(bar); else el.before(bar);

    const onInput = () => push(true);
    const onBefore = (e) => { if (e.inputType === 'historyUndo') { e.preventDefault(); undo(); } else if (e.inputType === 'historyRedo') { e.preventDefault(); redo(); } };
    const onPaste = (e) => {
      if (plain) return;
      e.preventDefault();
      const t = ((e.clipboardData || root.clipboardData).getData('text/plain') || '').replace(/\r\n?/g, '\n');
      document.execCommand('insertText', false, t);
    };
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey;
      const code = e.code || '';
      e.stopPropagation();   // 화면의 단축키(되새김 · 캔버스 · 창 닫기)가 받지 않게
      if (e.key === 'Escape') { e.preventDefault(); close(false); return; }
      if (mod && e.key === 'Enter') { e.preventDefault(); save(); return; }
      if (mod && !e.altKey) {
        if (code === 'KeyB') { e.preventDefault(); fmtOp(null, 'b'); return; }
        if (code === 'KeyU') { e.preventDefault(); fmtOp(null, 'u'); return; }
        if (code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
        if (code === 'KeyY') { e.preventDefault(); redo(); return; }
      }
      if (e.key === 'Enter' && !plain && !e.isComposing) { e.preventDefault(); document.execCommand('insertLineBreak'); }
    };
    const onOut = () => {
      // 밖을 눌렀다 → 저장하고 닫는다. (다른 프로그램으로 갔다 온 것은 그대로 둔다)
      setTimeout(() => {
        if (closed || !document.hasFocus() || document.activeElement === el || bar.contains(document.activeElement)) return;
        if (read(el).text.trim()) save(); else close(false);
      }, 0);
    };
    const stop = (e) => e.stopPropagation();
    el.addEventListener('input', onInput);
    el.addEventListener('beforeinput', onBefore);
    el.addEventListener('paste', onPaste);
    el.addEventListener('keydown', onKey);
    el.addEventListener('focusout', onOut);
    el.addEventListener('click', stop);
    el.addEventListener('pointerdown', stop);
    el.addEventListener('dblclick', stop);

    function close(saved) {
      if (closed) return;
      closed = true;
      el.removeEventListener('input', onInput); el.removeEventListener('beforeinput', onBefore); el.removeEventListener('paste', onPaste);
      el.removeEventListener('keydown', onKey); el.removeEventListener('focusout', onOut);
      el.removeEventListener('click', stop); el.removeEventListener('pointerdown', stop); el.removeEventListener('dblclick', stop);
      el.removeAttribute('contenteditable'); el.removeAttribute('role'); el.removeAttribute('aria-multiline'); el.removeAttribute('aria-label');
      el.classList.remove('rt-editing');
      bar.remove();
      if (document.activeElement === el) el.blur();
      const now = A.store.data('hl', id);
      if (now) fill(el, now.text || '', now.fmt);
      if (o.onDone) o.onDone(!!saved);
    }
    function save() {
      if (closed) return;
      const r = read(el);
      const lead = r.text.length - r.text.replace(/^\s+/, '').length;
      const text = r.text.trim();
      if (!text) { toast(TR('글이 비어 있습니다'), { error: true }); el.focus(); return; }
      const fmt = M.fmtNorm(r.fmt.map((x) => [x[0] - lead, x[1] - lead, x[2]]).filter((x) => x[1] > 0), text.length);
      const cur = A.store.data('hl', id);
      if (!cur) { close(false); return; }
      const sameText = text === (cur.text || '');
      let changed = false;
      if (!sameText || !same(fmt, M.fmtNorm(cur.fmt, (cur.text || '').length))) {
        M.updateHighlight(A.store, id, sameText ? { fmt } : { text, fmt }, { edit: true });
        changed = true;
        if (!sameText && !told && M.isEdited(A.store.data('hl', id))) { told = true; toast(TR('고쳤습니다 — 원본은 “편집함”을 누르면 볼 수 있어요')); }
      }
      close(changed);
    }

    el.focus({ preventScroll: true });
    const c = o.at ? caretAt(o.at.x, o.at.y) : null;
    if (c && el.contains(c[0])) select(el, offsetIn(el, c[0], c[1])); else select(el, start.text.length);
    return { save, cancel: () => close(false), el, bar };
  }
  R.edit = edit;

  /**
   * 카드의 글 상자 + (원하면) 도구 줄. 글이 없으면 null.
   * opts: { tag: 'blockquote.detail-text.serif', tools: true, onChange, barHost }
   */
  function block(id, opts) {
    const o = opts || {};
    const hl = A.store.data('hl', id);
    if (!hl || !hl.text) return null;
    const text = fill(h(o.tag || 'div.card-text.serif'), hl.text, hl.fmt);
    text.classList.add('rt-text');
    const v = veil(text, id);
    const eye = veilBtn(v, 'rt-tool');
    if (eye) text._onVeil = eye._sync;
    markable(text, id, { onChange: o.onChange });
    if (R.pen) text.classList.add('rt-pen');
    if (!o.tools) return text;
    const tip = h('span.rt-tip');
    const hasMarks = M.fmtNorm(hl.fmt, hl.text.length).some((r) => M.fmtParse(r[2]).m);
    const penBtn = h('button.rt-tool', { type: 'button', title: TR('더 중요한 곳을 한 번 더 긋습니다 — 글을 끌거나, 이 단추를 켜고 낱말을 누르세요'), onclick: () => { R.pen = !R.pen; sync(); } }, h('span.rt-g-m', 'A'), h('span', TR('밑줄 속 밑줄')));
    const sync = () => {
      penBtn.classList.toggle('on', R.pen);
      penBtn.setAttribute('aria-pressed', R.pen ? 'true' : 'false');
      text.classList.toggle('rt-pen', R.pen && !text.isContentEditable);
      tip.textContent = R.pen ? TR('낱말을 누르거나 끌면 한 번 더 그어집니다 · 다시 하면 지워집니다') : '';
    };
    const row = h('div.rt-tools', { onclick: (e) => e.stopPropagation() },
      eye,
      penBtn,
      hasMarks ? h('button.rt-tool.quiet', { type: 'button', title: TR('이 카드의 밑줄 속 밑줄을 모두 지웁니다'), onclick: () => { const c = A.store.data('hl', id); if (!c) return; M.setFormat(A.store, id, M.fmtClear(c.fmt, (c.text || '').length, 'm')); if (o.onChange) o.onChange(); } }, icon('x', 13), h('span', TR('모두 지우기'))) : null,
      h('button.rt-tool', { type: 'button', title: TR('이 카드의 글을 고칩니다 — 원본은 따로 남습니다'), onclick: () => { row.hidden = true; edit(text, id, { barHost: o.barHost, onDone: () => { row.hidden = false; if (o.onChange) o.onChange(); } }); } }, icon('edit', 14), h('span', TR('글 고치기'))),
      badge(id, o.onChange),
      tip);
    sync();
    return h('div.rt-wrap', text, row);
  }
  R.block = block;
})(typeof globalThis !== 'undefined' ? globalThis : this);
;
/* js/card.js */
/*
 * 밑줄 – 하이라이트 카드: 카드 한 장 · 상세 창 · 태그 · 링크 고르기 · 소리 재생
 */
(function (root) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로
  const Mitjul = root.Mitjul;
  const { h, clear, icon, ibtn, info, toast, modal, menu, confirmBox, autosize, copyText } = Mitjul.ui;
  const U = Mitjul.util, M = Mitjul.model, S = Mitjul.srs, Supa = Mitjul.supa;
  const A = Mitjul.app;

  const snippet = (text, n) => { const t = U.normText(text); return t.length > (n || 60) ? t.slice(0, n || 60).trimEnd() + '…' : t; };
  A.snippet = snippet;

  const PAINT_NAME = { '': TR('색 없음'), red: TR('빨강'), orange: TR('주황'), yellow: TR('노랑'), green: TR('초록'), teal: TR('청록'), blue: TR('파랑'), purple: TR('보라'), pink: TR('분홍'), gray: TR('회색') };
  /** 검색어를 <mark> 로 */
  function marked(text, terms) {
    if (!terms || !terms.length) return [text];
    const lower = text.toLowerCase();
    const hits = [];
    for (const t of terms) { if (!t) continue; let at = lower.indexOf(t); while (at !== -1) { hits.push([at, at + t.length]); at = lower.indexOf(t, at + t.length); } }
    if (!hits.length) return [text];
    hits.sort((a, b) => a[0] - b[0]);
    const out = [];
    let pos = 0;
    for (const [s, e] of hits) { if (s < pos) continue; if (s > pos) out.push(text.slice(pos, s)); out.push(h('mark', text.slice(s, e))); pos = e; }
    if (pos < text.length) out.push(text.slice(pos));
    return out;
  }

  /** 원문을 여는 주소 (유튜브는 그 시각부터, 킨들 책은 그 책 — kindleLink 를 보라) */
  function openUrl(hl, src) {
    const url = U.webUrl(hl.url) || U.webUrl(src && src.url) || '';   // 웹 주소(http · https)만 — 그 밖의 것은 열지 않는다
    if (url) {
      const start = hl.media && typeof hl.media.start === 'number' ? Math.floor(hl.media.start) : 0;
      if (start && U.youtubeId(url)) return 'https://www.youtube.com/watch?v=' + U.youtubeId(url) + '&t=' + start + 's';
      // 글은 그 문장 자리로 내려가게 한다 (크롬의 글 조각 표식 — 못 찾으면 그냥 글의 처음이 열린다)
      if (!hl.media && hl.text && src && src.type === 'article' && !url.includes('#') && Mitjul.anchor) { const f = Mitjul.anchor.textFragment(hl.text); if (f) return url + '#' + f; }
      return url;
    }
    if (src && src.asin) return kindleLink(src, hl).url;
    return '';
  }
  A.openUrl = openUrl;

  /**
   * 킨들 책을 여는 주소 { mode: 'web'|'app', url, web, app, appOnly, forced }.
   * 새 맥용 킨들 앱은 kindle:// 링크를 받아도 앱만 뜨고 책은 열지 않는다. 그래서 컴퓨터에서는 크롬에서 그 책이
   * 바로 열리는 킨들 웹 리더로, 전화기에서는 밑줄 친 자리까지 가는 킨들 앱으로 연다
   * (가져오기 화면의 “킨들에서 열기를 누르면”에서 바꿀 수 있다 — 이 기기에만 적용).
   * 아마존이 웹 리더에서 열어 주지 않는 책(src.appOnly — 확장 프로그램이 그 막다른 화면을 보고 남긴 표식)은 늘 킨들 앱으로 넘긴다.
   * 어느 나라 아마존인지는 가져올 때 책에 적어 둔 것(site)을 먼저, 없으면 이 기기에서 고른 아마존을 쓴다.
   */
  function kindleLink(src, hl) {
    const meta = A.store && A.store.meta;
    const get = (k) => (meta ? meta.get(k) : null);
    return U.kindleOpen(src && src.asin, {
      site: U.amazonSite(src && src.site) || U.amazonSite(get('kindleBase')),
      loc: hl && hl.loc, pref: get('kindleOpen'), ua: root.navigator ? root.navigator.userAgent : '',
      appOnly: !!(src && src.appOnly),
    });
  }
  A.kindleLink = kindleLink;
  /** 주소 열기 — 웹 주소는 새 탭에서, 앱으로 넘기는 주소(kindle:// 따위)는 빈 탭이 남지 않게 이 탭에서 넘긴다 */
  function openLink(url) {
    if (!url) return;
    if (U.webUrl(url)) root.open(url, '_blank', 'noopener');
    else if (/^kindle:/i.test(url)) A.handOff(url);
  }
  A.openLink = openLink;
  /** 다른 앱으로 넘기는 주소로 간다 (검사에서는 이것을 바꿔 끼워 어디로 넘겼는지만 본다) */
  // 앱으로 넘기는 주소는 킨들 것만 받는다 — 저장된 주소가 javascript: 같은 것이어도 이 페이지에서 실행되지 않는다
  A.handOff = (url) => { if (/^kindle:/i.test(String(url))) root.location.href = url; };

  /** 확장 프로그램 안에서: 지금 어느 책의 어느 자리를 웹 리더로 열려고 하는지 적어 둔다 (kindle-reader.js 가 막다른 화면에서 쓴다) */
  function noteKindleOpening(asin, hl) {
    try {
      if (A.ext && A.ext.storage && A.ext.storage.session) A.ext.storage.session.set({ kindleOpening: { asin: String(asin), loc: (hl && hl.loc) || '', at: Date.now() } });
    } catch (e) { /* ignore */ }
  }
  /**
   * “킨들에서 열기” — srcId 의 책을 연다 (hl 을 주면 그 밑줄 친 자리로).  opts.web: 앱 전용 표식을 풀고 웹 리더로 다시 열어 본다
   *   · 웹 리더로: 크롬의 새 탭. 아마존이 그 책을 웹에서 열어 주지 않으면("Kindle App Is Required") 확장 프로그램이 그 화면에서
   *     알아채 책에 표식을 남기고, 그 자리에서 킨들 앱으로 넘기는 단추를 보여 준다. 다음부터는 여기서 곧바로 앱으로 간다.
   *   · 킨들 앱으로: 전화기의 앱은 그 자리까지 연다. 맥의 새 킨들 앱은 링크를 받아도 책을 펼쳐 주지 않아서(아마존이 그렇게 만들었다),
   *     책 제목을 복사해 두고 앱에서 찾는 법과 밑줄 친 자리를 알려 준다.
   */
  async function openKindle(srcId, hl, opts) {
    const o = opts || {};
    const src = A.store.data('src', srcId);
    if (!src || !src.asin) return;
    const k = kindleLink(src, hl);
    if (!k.web) return;
    if (o.web || k.mode === 'web') {
      if (o.web) M.setAppOnly(A.store, srcId, false);   // 여전히 막혀 있으면 확장 프로그램이 표식을 되살린다
      noteKindleOpening(src.asin, hl);
      openLink(k.web);
      return;
    }
    const nav = root.navigator || {};
    const search = U.kindleAppNeedsSearch(nav.userAgent, nav.maxTouchPoints);
    if (search || k.forced) {
      const loc = hl ? A.locText(hl) : '';
      const copied = search && src.title ? await copyText(src.title) : false;
      const say = [k.forced ? TR('아마존이 이 책을 웹에서 열어 주지 않아 킨들 앱으로 넘겼습니다.') : TR('킨들 앱으로 넘겼습니다.')];
      if (search) say.push(copied ? TR('책 제목을 복사했으니 앱의 검색 칸에 붙여 넣으세요 (⌘V).') : TR('앱의 검색 칸에서 책 제목으로 찾으세요.'));
      if (search && loc) say.push(TR`밑줄 친 자리: ${loc}`);
      toast(say.join(' '), { ms: 12000, action: { label: TR('크롬에서 열어 보기'), run: () => { openKindle(srcId, hl, { web: true }); } } });
      // 맥에서는 킨들 앱이 앞에 와 있어도 보이도록 확장 프로그램이 알림으로 한 번 더 알려 준다 (무엇을 찾으면 되는지)
      if (A.ext && search) { try { A.ext.runtime.sendMessage({ type: 'kindle:handoff', asin: String(src.asin), loc, copied }, () => { void A.ext.runtime.lastError; }); } catch (e) { /* ignore */ } }
    }
    openLink(k.app);
  }
  A.openKindle = openKindle;

  // ── 소리 ──
  let playing = null;   // 한 번에 하나만 튼다
  function audioPlayer(id, hl) {
    const media = hl.media || {};
    const btn = h('button.audio-btn', { type: 'button', title: TR('듣기'), 'aria-label': TR('듣기') }, icon('play', 16));
    const bar = h('div.audio-bar', h('div.audio-fill'));
    const time = h('span.audio-time', media.dur ? '0:00 / ' + U.fmtClock(Math.round(media.dur)) : (media.end > media.start ? U.fmtClock(Math.round(media.end - media.start)) : ''));
    const rate = h('button.audio-rate', { type: 'button', title: TR('빠르기') }, '1×');
    const el = h('div.audio', { onclick: (e) => e.stopPropagation() }, btn, bar, time, rate);
    let audio = null, url = null, loading = false;
    const rates = [1, 1.25, 1.5, 0.75];
    let ri = 0;
    const setIcon = (name) => { clear(btn).appendChild(icon(name, 16)); };
    const stop = () => { if (audio) audio.pause(); };
    async function ensure() {
      if (audio) return audio;
      if (loading) return null;
      loading = true;
      el.classList.add('loading');
      try {
        const blob = await Supa.audioBlob(A.client, A.store, id);
        if (!blob) { toast(media.audio === 'local' ? TR('이 소리는 아직 녹음한 기기에만 있습니다 — 그 기기에서 서버와 맞추면 여기서도 들을 수 있어요') : TR('이 카드에는 소리가 없습니다'), { error: true }); return null; }
        const b = blob instanceof Blob ? blob : new Blob([blob], { type: 'audio/mpeg' });
        url = URL.createObjectURL(b.type ? b : new Blob([b], { type: 'audio/mpeg' }));
        audio = new Audio(url);
        audio.playbackRate = rates[ri];
        audio.addEventListener('timeupdate', () => {
          const d = audio.duration && isFinite(audio.duration) ? audio.duration : (media.dur || 0);
          bar.firstChild.style.width = d ? Math.min(100, (audio.currentTime / d) * 100) + '%' : '0%';
          time.textContent = U.fmtClock(Math.floor(audio.currentTime)) + (d ? ' / ' + U.fmtClock(Math.round(d)) : '');
        });
        audio.addEventListener('play', () => { setIcon('pause'); el.classList.add('on'); });
        audio.addEventListener('pause', () => { setIcon('play'); el.classList.remove('on'); });
        audio.addEventListener('ended', () => { audio.currentTime = 0; });
        return audio;
      } catch (e) { toast(TR`소리를 불러오지 못했습니다 — ${(e && e.message) || e}`, { error: true }); return null; }
      finally { loading = false; el.classList.remove('loading'); }
    }
    btn.addEventListener('click', async () => {
      const a = await ensure();
      if (!a) return;
      if (a.paused) { if (playing && playing !== stop) playing(); playing = stop; a.play().catch((e) => toast(TR`재생하지 못했습니다 — ${e.message}`, { error: true })); }
      else a.pause();
    });
    bar.addEventListener('click', async (e) => {
      const a = await ensure();
      if (!a) return;
      const r = bar.getBoundingClientRect();
      const d = a.duration && isFinite(a.duration) ? a.duration : (media.dur || 0);
      if (d) a.currentTime = Math.max(0, Math.min(d, ((e.clientX - r.left) / r.width) * d));
    });
    rate.addEventListener('click', () => { ri = (ri + 1) % rates.length; rate.textContent = rates[ri] + '×'; if (audio) audio.playbackRate = rates[ri]; });
    el._dispose = () => { if (audio) { audio.pause(); audio = null; } if (url) { URL.revokeObjectURL(url); url = null; } if (playing === stop) playing = null; };
    return el;
  }
  A.audioPlayer = audioPlayer;
  A.stopAudio = () => { if (playing) { playing(); playing = null; } };

  // ── 태그 ──
  function tagEditor(id, opts) {
    const o = opts || {};
    const wrap = h('div.tags' + (o.cls ? '.' + o.cls : ''), { onclick: (e) => e.stopPropagation() });
    const draw = (focusInput) => {
      const hl = A.store.data('hl', id);
      if (!hl) return;
      clear(wrap);
      for (const t of hl.tags || []) {
        wrap.appendChild(h('span.tag', h('a', { href: A.href.tag(t), title: TR('이 태그의 카드 모두 보기') }, '#' + t),
          h('button.tag-x', { type: 'button', title: TR('태그 떼기'), 'aria-label': TR`${t} 태그 떼기`, onclick: () => { M.updateHighlight(A.store, id, { tags: (A.store.data('hl', id).tags || []).filter((x) => x !== t) }); draw(); if (o.onChange) o.onChange(); } }, icon('x', 11))));
      }
      const listId = 'tags-' + id;
      const input = h('input.tag-input', { type: 'text', placeholder: (hl.tags || []).length ? TR('+ 태그') : TR('+ 태그 달기'), list: listId, 'aria-label': TR('태그 더하기'), size: 8 });
      const commit = () => {
        const add = U.cleanTags(input.value);
        input.value = '';
        if (!add.length) return false;
        M.updateHighlight(A.store, id, { tags: (A.store.data('hl', id).tags || []).concat(add) });
        draw(true);
        if (o.onChange) o.onChange();
        return true;
      };
      input.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); }
        else if (e.key === 'Backspace' && !input.value) { const cur = A.store.data('hl', id).tags || []; if (cur.length) { M.updateHighlight(A.store, id, { tags: cur.slice(0, -1) }); draw(true); if (o.onChange) o.onChange(); } }
        else if (e.key === 'Escape') { input.value = ''; input.blur(); e.stopPropagation(); }
      });
      input.addEventListener('change', () => { if (input.value && M.tagList(A.store).some((t) => t.tag === input.value)) commit(); });
      input.addEventListener('blur', () => { if (input.value.trim()) commit(); });
      const have = new Set((hl.tags || []).map((t) => t.toLowerCase()));
      wrap.appendChild(input);
      wrap.appendChild(h('datalist', { id: listId }, M.tagList(A.store).filter((t) => !have.has(t.tag.toLowerCase())).slice(0, 60).map((t) => h('option', { value: t.tag }))));
      if (focusInput) input.focus();
    };
    draw(o.focus);
    return wrap;
  }
  A.tagEditor = tagEditor;

  // ── 링크 ──
  /** 카드의 링크 조각들: → 내가 건 링크, ← 나를 가리키는 백링크, ↔ 서로 */
  function linkChips(id) {
    const ln = M.linksOf(A.store, id);
    if (!ln.out.length && !ln.in.length) return null;
    const both = new Set(ln.out.filter((x) => ln.in.includes(x)));
    const wrap = h('div.links', { onclick: (e) => e.stopPropagation() });
    const chip = (other, dir) => {
      const o = A.store.data('hl', other);
      if (!o) return;
      const src = A.store.data('src', o.src) || {};
      const label = dir === 'both' ? TR('서로 링크') : dir === 'out' ? TR.c('one', '링크') : TR.c('one', '백링크');
      wrap.appendChild(h('a.link-chip.' + dir, { href: A.href.card(other), title: label + ' — ' + (src.title || '') + '\n' + snippet(o.text || o.note, 200) },
        h('span.link-dir', dir === 'both' ? '↔' : dir === 'out' ? '→' : '←'), h('span.link-text', snippet(o.text || o.note, 34))));
    };
    for (const x of ln.out) chip(x, both.has(x) ? 'both' : 'out');
    for (const x of ln.in) if (!both.has(x)) chip(x, 'in');
    return wrap.childNodes.length ? wrap : null;
  }

  /** 링크할 카드 고르기 */
  function linkPicker(fromId, onDone) {
    const from = A.store.data('hl', fromId);
    if (!from) return;
    const input = h('input.input', { type: 'search', placeholder: TR('문장 · 메모 · #태그 · 책 제목'), autofocus: true, 'aria-label': TR('링크할 카드 찾기') });
    const list = h('div.pick-list');
    const draw = () => {
      clear(list);
      const q = input.value.trim();
      const ln = M.linksOf(A.store, fromId);
      let docs;
      if (q) docs = M.search(A.store, q, 60).highlights;
      else {
        // 찾는 말이 없으면: 같은 책·글의 카드와 최근에 더한 카드
        const same = M.highlightsOf(A.store, from.src);
        const recent = A.store.list('hl').slice().sort((a, b) => (b.data.created || 0) - (a.data.created || 0)).slice(0, 40);
        const seen = new Set();
        docs = [];
        for (const d of recent.concat(same)) { if (!seen.has(d.id)) { seen.add(d.id); docs.push(d); } }
        docs = docs.slice(0, 60);
      }
      docs = docs.filter((d) => d.id !== fromId && !d.data.discarded);
      if (!docs.length) { list.appendChild(h('div.pick-empty', q ? TR('찾는 카드가 없습니다') : TR('링크할 카드가 아직 없습니다'))); return; }
      for (const d of docs) {
        const src = A.store.data('src', d.data.src) || {};
        const linked = ln.out.includes(d.id);
        const back = ln.in.includes(d.id);
        list.appendChild(h('button.pick-row' + (linked ? '.linked' : ''), { type: 'button', onclick: () => {
          if (linked) { M.unlink(A.store, fromId, d.id); toast(TR('링크를 풀었습니다')); }
          else { M.link(A.store, fromId, d.id, A.now()); toast(TR('링크했습니다 — 그 카드에는 백링크가 생깁니다')); }
          m.close();
        } },
          A.cover(d.data.src, src, 'mini'),
          h('span.pick-main', h('span.pick-text', marked(snippet(d.data.text || d.data.note, 150), q ? U.normText(q).toLowerCase().split(' ') : null)), h('span.pick-src', src.title || '')),
          linked ? h('span.pick-state', TR('링크됨 · 누르면 풀기')) : (back ? h('span.pick-state', TR('← 백링크 있음')) : icon('link', 15))));
      }
    };
    input.addEventListener('input', U.debounce(draw, 80));
    const m = modal({ title: TR('카드 링크'), cls: 'picker', body: [h('p.pick-from', TR`“${snippet(from.text || from.note, 90)}” 에서 →`), input, list], onClose: () => { if (onDone) onDone(); } });
    draw();
    return m;
  }
  A.linkPicker = linkPicker;

  // ── 메모 고치기 (카드 안에서 바로) ──
  function noteBlock(id, opts) {
    const o = opts || {};
    const box = h('div.note-box', { onclick: (e) => e.stopPropagation() });
    const show = () => {
      const hl = A.store.data('hl', id);
      clear(box);
      if (!hl) return;
      if (!hl.note && !o.always) return;
      box.appendChild(h('div.note' + (hl.note ? '' : '.blank'), { role: 'button', tabindex: '0', title: TR('메모 고치기'), onclick: edit, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); edit(); } } }, icon('note', 14), h('span.note-text', hl.note || TR('메모'))));
    };
    function edit() {
      const hl = A.store.data('hl', id);
      if (!hl) return;
      clear(box);
      const ta = autosize(h('textarea.note-edit', { rows: 2, placeholder: TR('메모'), 'aria-label': TR('메모') }, hl.note || ''));
      let done = false;
      const save = () => {
        if (done) return;
        done = true;
        const v = ta.value.replace(/\s+$/, '');
        if (v !== (hl.note || '')) M.updateHighlight(A.store, id, { note: v });
        show();
        if (o.onChange) o.onChange();
      };
      ta.addEventListener('blur', save);
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); ta.blur(); }
        else if (e.key === 'Escape') { e.stopPropagation(); done = true; show(); }
      });
      box.appendChild(ta);
      box.appendChild(h('div.note-hint', TR`${A.keys.mac ? '⌘↩' : 'Ctrl+Enter'} 저장 · Esc 취소`));
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }
    box._edit = edit;
    show();
    return box;
  }
  A.noteBlock = noteBlock;

  /** 다음 복습이 언제인지 한 줄로 */
  function dueLine(id) {
    const st = A.store;
    const hl = st.data('hl', id);
    if (!hl) return '';
    if (hl.discarded) return TR('그만 보는 카드');
    const cards = M.cardsOf(st, id);
    const end = U.endOfDay(A.now());
    if (cards.length) {
      let next = Infinity;
      for (const c of cards) { const rv = st.data('rv', c.id); if (rv && rv.due < next) next = rv.due; }
      if (next === Infinity) return TR`퀴즈 ${cards.length}개`;
      return TR`퀴즈 ${cards.length}개 · ${next <= end ? TR('오늘 되새기기') : TR`다음 퀴즈 ${U.fmtInterval(Math.ceil((next - end) / U.DAY))}`}`;
    }
    if (M.srcFactor(st, hl.src) === 0) return TR('되새김에서 뺀 책');
    const rv = st.data('rv', id);
    if (!rv || !(rv.reps > 0)) return rv && rv.due > end ? TR('내일 다시 보기로 함') : TR('아직 되새기기 전');
    return TR`${rv.due <= end ? TR('오늘 되새기기') : TR`다음 되새김 ${U.fmtInterval(Math.ceil((rv.due - end) / U.DAY))}`} · ${rv.reps}번 봄`;
  }
  A.dueLine = dueLine;

  function cardMenu(anchor, id, opts) {
    const o = opts || {};
    const hl = A.store.data('hl', id);
    if (!hl) return;
    const src = A.store.data('src', hl.src) || {};
    const url = openUrl(hl, src);
    menu(anchor, [
      { label: TR('문장 복사'), icon: 'copy', run: async () => { const ok = await copyText(hl.text + (src.title ? '\n\n— ' + src.title + (src.author ? ', ' + src.author : '') : '')); toast(ok ? TR('복사했습니다') : TR('복사하지 못했습니다'), { error: !ok }); } },
      url ? (src.asin && !hl.url && !src.url
        ? { label: TR('킨들에서 열기'), icon: 'external', run: () => { openKindle(hl.src, hl); } }
        : { label: hl.media ? TR('그 장면 열기') : TR('원문 열기'), icon: 'external', run: () => openLink(url) }) : null,
      o.noEdit ? null : { label: TR('글 고치기'), icon: 'edit', run: () => (o.edit ? o.edit() : editText(id, o.onChange)) },
      o.inModal ? null : { label: TR('카드 크게 보기'), icon: 'eye', run: () => A.go(A.href.card(id)) },
      { sep: true },
      hl.discarded ? { label: TR('되살리기'), icon: 'undo', run: () => { M.setDiscarded(A.store, id, false); toast(TR('되살렸습니다')); if (o.onChange) o.onChange(); } }
        : { label: TR('그만 보기 (되새김에서 빼기)'), icon: 'x', run: () => { M.setDiscarded(A.store, id, true); toast(TR('그만 보기로 했습니다 — 되새김에 나오지 않습니다'), { action: { label: TR('되돌리기'), run: () => M.setDiscarded(A.store, id, false) } }); if (o.onChange) o.onChange(); } },
      { label: TR('완전히 지우기'), icon: 'trash', danger: true, run: async () => {
        if (!(await confirmBox(TR('이 카드를 완전히 지울까요? 퀴즈와 링크도 함께 사라지고, 되돌릴 수 없습니다.'), TR('지우기'), true))) return;
        M.deleteHighlight(A.store, id);
        toast(TR('지웠습니다'));
        if (o.onDelete) o.onDelete(); else if (o.onChange) o.onChange();
      } },
    ]);
  }

  function editText(id, onChange) {
    const hl = A.store.data('hl', id);
    if (!hl) return;
    const ta = autosize(h('textarea.input.serif', { rows: 6, autofocus: true, 'aria-label': TR('문장') }, hl.text));
    const m = modal({
      title: TR('글 고치기'), body: [ta],
      footer: [h('button.btn', { type: 'button', onclick: () => m.close() }, TR('취소')), h('button.btn.primary', { type: 'button', onclick: () => {
        const v = ta.value.replace(/\r\n?/g, '\n').trim();
        if (!v) { toast(TR('문장이 비어 있습니다'), { error: true }); return; }
        M.updateHighlight(A.store, id, { text: v }, { edit: true });
        m.close();
        if (onChange) onChange();
      } }, TR('저장'))],
    });
  }

  /**
   * 카드 한 장. opts: { showSource, terms(검색어), focus(강조), onChange }
   */
  function cardEl(doc, opts) {
    const o = opts || {};
    const id = doc.id, hl = doc.data;
    const st = A.store;
    const src = st.data('src', hl.src) || { title: '', type: 'book' };
    const quiz = M.cardsOf(st, id).length;
    const el = h('article.card.hl' + (hl.discarded ? '.discarded' : '') + (o.focus ? '.focus' : '') + (hl.color ? '.c-' + hl.color : ''), { dataset: { id }, tabindex: '0', 'aria-label': TR('하이라이트 카드') });
    if (M.PAINTS.includes(hl.paint)) el.dataset.paint = hl.paint;
    if (o.showSource) {
      el.appendChild(h('a.card-src', { href: A.href.src(hl.src), onclick: (e) => e.stopPropagation() }, A.cover(hl.src, src, 'mini'), h('span.card-src-title', src.title || TR('제목 없음')), src.author ? h('span.card-src-author', src.author) : null));
    }
    let textEl = null, veiled = null;
    if (hl.text) {
      // 검색 결과에서는 찾은 낱말을 칠하고, 그 밖에는 꾸밈(밑줄 속 밑줄 · 굵게 · 색)을 그린다
      textEl = o.terms && o.terms.length ? h('div.card-text.serif', marked(hl.text, o.terms)) : A.rich.fill(h('div.card-text.serif.rt-text'), hl.text, hl.fmt);
      if (!(o.terms && o.terms.length)) veiled = A.rich.veil(textEl, id);   // 팟캐스트 · 영상: 글을 먼저 가려 둔다 (설정)
      el.appendChild(textEl);
    }
    else if (hl.media && !hl.note) el.appendChild(h('div.card-text.no-text', TR('받아 적은 글 없음')));
    if (hl.media && hl.media.audio) el.appendChild(audioPlayer(id, hl));
    const note = noteBlock(id, { onChange: o.onChange });
    if (!hl.text && hl.note) note.classList.add('solo');
    el.appendChild(note);
    if ((hl.tags || []).length || o.tagsOpen) el.appendChild(tagEditor(id, { focus: o.tagsOpen }));
    const chips = linkChips(id);
    if (chips) el.appendChild(chips);

    const meta = [];
    const loc = A.locText(hl);
    if (loc) meta.push(loc);
    if (hl.created) meta.push(U.fmtDate(hl.created));
    const foot = h('div.card-foot', { onclick: (e) => e.stopPropagation() },
      h('span.card-meta', meta.join(' · '), quiz ? h('span.pill.quiz', { title: A.dueLine(id) }, icon('master', 11), TR`퀴즈 ${quiz}`) : null, hl.discarded ? h('span.pill.off', TR('버림')) : null, A.rich.badge(id, o.onChange)),
      h('span.card-actions',
        A.rich.veilBtn(veiled),
        ibtn('heart', hl.fav ? TR('아끼는 문장에서 빼기') : TR('아끼는 문장에 담기'), () => M.toggleFav(st, id), hl.fav ? 'on fav' : 'fav'),
        ibtn('note', hl.note ? TR('메모 고치기') : TR('메모 쓰기'), () => { const nb = el.querySelector('.note-box'); if (nb && nb._edit) nb._edit(); }),
        ibtn('tag', TR('태그'), () => {
          let te = el.querySelector('.tags');
          if (!te) { te = tagEditor(id, { focus: true }); (el.querySelector('.links') || foot).before(te); }
          else { const inp = te.querySelector('.tag-input'); if (inp) inp.focus(); }
        }),
        ibtn('link', TR('다른 카드에 링크'), () => linkPicker(id)),
        ibtn('master', quiz ? TR('퀴즈 고치기') : TR('퀴즈 만들기'), () => A.masterDialog(id), quiz ? 'on' : ''),
        textEl ? ibtn('edit', TR('글 고치기'), () => editHere()) : null,
        h('button.ibtn.paint-dot', { type: 'button', title: TR('카드 색'), 'aria-label': TR('카드 색'), 'aria-expanded': 'false', onclick: (e) => { e.stopPropagation(); paints(e.currentTarget); } }, h('span.dot', { dataset: { paint: hl.paint || '' } })),
        ibtn('more', TR('더 보기'), (e) => cardMenu(e.currentTarget, id, { onChange: o.onChange, edit: textEl ? editHere : null }))));
    /** 색 동그라미를 누르면 옆으로 색들이 펼쳐진다 */
    function paints(btn) {
      const open = foot.querySelector('.paints');
      if (open) { open.remove(); btn.setAttribute('aria-expanded', 'false'); return; }
      btn.setAttribute('aria-expanded', 'true');
      btn.before(h('span.paints', { role: 'group', 'aria-label': TR('카드 색') }, [''].concat(M.PAINTS).map((c) =>
        h('button.paint' + ((hl.paint || '') === c ? '.on' : ''), { type: 'button', title: PAINT_NAME[c], 'aria-label': PAINT_NAME[c], dataset: { paint: c }, onclick: (e) => { e.stopPropagation(); M.setPaint(st, id, c); if (o.onChange) o.onChange(); } }, c ? null : icon('x', 11)))));
    }
    /** 이 카드의 글을 그 자리에서 고친다 */
    function editHere() { if (textEl) A.rich.edit(textEl, id, { onDone: (saved) => { if (saved && o.onChange) o.onChange(); } }); }
    el.appendChild(foot);
    const open = () => A.go(A.href.card(id));
    el.addEventListener('click', (e) => { if (root.getSelection && String(root.getSelection()).length) return; if (e.target.closest('a,button,input,textarea')) return; open(); });
    el.addEventListener('keydown', (e) => { if (e.target === el && e.key === 'Enter') open(); });
    return el;
  }
  A.cardEl = cardEl;

  /**
   * 구간 카드의 앞뒤 자막: 흐린 글 = 구간 앞뒤 몇 초와 담다가 잠깐 멈춘 사이, 또렷한 글 = 카드의 글.
   * 끌어서 고른 부분만 카드의 글로 삼을 수 있고(⌘/Ctrl+끌기 또는 "밑줄" 단추), 휴지통으로 흐린 글을 버린다.
   */
  const ctxSeen = new Set();   // 가려 둔 자막을 열어 본 카드
  function ctxBlock(id, hl, onChange) {
    const ctx = U.ctxClean(hl.ctx);
    const box = h('blockquote.detail-text.serif.ctx', { 'data-mitjul-pick': '', 'aria-label': TR('구간의 자막 — 끌어서 고른 부분이 카드의 글이 됩니다') });
    for (const g of U.ctxSegs(ctx, hl.text)) { const sp = h('span.' + (g.on ? 'ctx-on' : 'ctx-off'), g.text); sp._at = g.at; box.appendChild(sp); }
    if (A.rich.hides(hl) && !ctxSeen.has(id)) {
      box.classList.add('veiled');
      box.dataset.veil = TR('눌러서 글 보기');
      box.addEventListener('click', (e) => { if (!box.classList.contains('veiled')) return; e.preventDefault(); e.stopPropagation(); ctxSeen.add(id); box.classList.remove('veiled'); }, true);
    }
    const touch = A.os === 'ios' || A.os === 'android';
    const baseTip = touch ? TR('남길 부분을 고른 뒤 “밑줄”을 누르세요') : TR`${A.keys.mod}+끌기: 그 부분만 밑줄`;
    const tip = h('span.ctx-tip', baseTip);
    let armed = false, pending = null;
    /** 끌어 고른 자리 → ctx.t 의 글자 자리 */
    const offsetOf = (node, off, isEnd) => {
      let sp = node.nodeType === 3 ? node.parentNode : node, o = off;
      if (sp === box) {   // 조각과 조각 사이를 가리킨다
        const kids = Array.from(box.childNodes);
        if (!kids.length) return null;
        if (o >= kids.length) { sp = kids[kids.length - 1]; o = Infinity; } else { sp = kids[o]; o = 0; }
        node = sp;
      }
      while (sp && sp.parentNode !== box) sp = sp.parentNode;
      if (!sp) return null;
      if (!(sp._at >= 0)) return ctx.on.length ? (isEnd ? ctx.on[ctx.on.length - 1][1] : ctx.on[0][0]) : null;   // 손으로 고친 글 조각 → 원래 밑줄 자리로 친다
      const len = sp.textContent.length;
      return sp._at + Math.max(0, Math.min(len, node.nodeType === 3 ? o : (o > 0 ? len : 0)));
    };
    const picked = () => {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
      const r = sel.getRangeAt(0);
      if (!box.contains(r.startContainer) || !box.contains(r.endContainer)) return null;
      const x = offsetOf(r.startContainer, r.startOffset, false), y = offsetOf(r.endContainer, r.endOffset, true);
      return x == null || y == null || y <= x ? null : [x, y];
    };
    const apply = (r) => {
      const p = U.ctxPick(ctx, r[0], r[1]);
      try { window.getSelection().removeAllRanges(); } catch (e) { /* ignore */ }
      if (!p || !p.text) return;
      M.updateHighlight(A.store, id, { text: p.text, ctx: p.ctx });
      onChange();
    };
    const mark = h('button.btn.small.ctx-mark', { type: 'button', title: TR`끌어서 고른 부분만 카드의 글로 삼기 (${A.keys.mod}+끌기)`, onclick: () => {
      const r = pending || picked();
      if (r) { apply(r); return; }
      armed = !armed; mark.classList.toggle('on', armed);
      tip.textContent = armed ? TR('남길 부분을 끌어서 고르세요') : baseTip;
    } }, icon('pen', 14), TR('밑줄'));
    // 단추를 누르는 동안 고른 글이 풀리지 않게 (손가락으로 고른 것은 누르는 순간 풀릴 수 있어 미리 붙들어 둔다)
    mark.addEventListener('pointerdown', () => { const r = picked(); if (r) pending = r; });
    mark.addEventListener('mousedown', (e) => e.preventDefault());
    const drop = ibtn('trash', TR('회색 자막 버리기'), () => { M.updateHighlight(A.store, id, { ctx: null }); toast(TR('회색 자막을 버렸습니다')); onChange(); });
    drop.classList.add('ctx-drop');
    box.addEventListener('mouseup', (e) => {
      const withMod = A.keys.mac ? e.metaKey : e.ctrlKey;
      setTimeout(() => {   // 고른 것은 손을 뗀 바로 뒤에 정해진다
        const r = picked();
        if (!r) { pending = null; if (!armed) tip.textContent = baseTip; return; }
        if (withMod || armed) apply(r);
        else { pending = r; tip.textContent = TR('“밑줄”을 누르면 고른 부분만 남습니다'); }
      }, 0);
    });
    return h('div.ctx-wrap', box, h('div.ctx-tools', mark, tip, info(TR('흐린 글은 구간 앞뒤 몇 초와, 담다가 잠깐 멈춘 사이의 자막입니다. 끌어서 고른 부분만 카드의 글로 남길 수 있고, 휴지통을 누르면 흐린 글을 버립니다.'), TR('앞뒤 자막 설명')), drop));
  }

  /**
   * (확장 프로그램 안에서) 카드의 소리를 받아 적기 — 글이 없는 구간 카드에 글을 넣거나, 다른 말로 다시 받아 적는다.
   * 일은 확장 프로그램의 배경이 한다 (설정의 "받아 적기"를 따른다).
   */
  function dictateRow(id, hl, onChange) {
    const say = h('span.dict-say');
    const btn = h('button.btn.small', { type: 'button' });
    const row = h('div.dict-row', btn, say);
    let timer = null;
    const bg = (msg) => new Promise((resolve) => { try { A.ext.runtime.sendMessage(msg, (r) => { void A.ext.runtime.lastError; resolve(r || {}); }); } catch (e) { resolve({}); } });
    const langName = (code) => { const hit = U.SPEECH_LANGS.find((x) => x[0] === code); return hit ? hit[1] : code; };
    const idle = (msg) => { clearInterval(timer); timer = null; say.textContent = msg || ''; btn.disabled = false; btn.textContent = hl.text ? TR('다시 받아 적기') : TR('받아 적기'); btn.onclick = pick; };
    const running = () => { btn.disabled = false; btn.textContent = TR('그만'); btn.onclick = async () => { clearInterval(timer); timer = null; await bg({ type: 'dictate:cancel', id }); idle(''); }; };
    const watch = () => {
      clearInterval(timer);
      timer = setInterval(async () => {
        if (!row.isConnected) { clearInterval(timer); timer = null; return; }
        const r = await bg({ type: 'dictate:state', id });
        if (!timer) return;
        if (r.state === 'run') { say.textContent = TR`받아 적는 중… ${U.fmtClock(Math.floor(r.pos || 0))} / ${U.fmtClock(Math.round(r.dur || 0))}`; return; }
        clearInterval(timer); timer = null;
        if (r.state === 'done' && r.text) { toast(TR('소리를 받아 적었습니다 — 틀린 곳은 고쳐 주세요')); setTimeout(() => { if (row.isConnected) onChange(); }, 200); }
        else if (r.state === 'done') idle(TR('받아 적을 말소리를 찾지 못했습니다.'));
        else if (r.reason === 'no-pack') idle(TR`이 기기에 ${langName(r.lang)} 말 꾸러미가 없습니다.`);
        else if (r.reason === 'network') idle(TR('말 인식 서비스에 닿지 못했습니다.'));
        else idle(TR('받아 적지 못했습니다.'));
      }, 800);
    };
    const start = async (lang) => {
      if (hl.text && !(await confirmBox(TR('카드의 글을 받아 적은 글로 바꿀까요?'), TR('바꾸기')))) return;
      btn.disabled = true; say.textContent = TR('받아 적는 중…');
      try { await Supa.audioBlob(A.client, A.store, id); } catch (e) { /* 소리가 없으면 아래에서 알려 준다 */ }   // 다른 기기에서 담은 소리면 먼저 내려받아 둔다
      const r = await bg({ type: 'dictate:start', id, lang: lang || '', replace: true });
      if (r.ok) { running(); watch(); }
      else if (r.reason === 'off') { idle(''); toast(TR('설정에서 받아 적기를 먼저 켜 주세요')); A.go('#/settings?to=dictate'); }
      else if (r.reason === 'no-pack') idle(TR`이 기기에 ${langName(r.lang)} 말 꾸러미가 없습니다 — 설정에서 받아 주세요.`);
      else if (r.reason === 'no-audio') idle(TR('이 기기에 담아 둔 소리가 없습니다.'));
      else idle(r.error || TR('받아 적지 못했습니다.'));
    };
    const pick = () => menu(btn, [{ label: TR('자동 (제목과 페이지의 말)'), run: () => start('') }, { sep: true }].concat(U.SPEECH_LANGS.map(([code, name]) => ({ label: name, run: () => start(code) }))));
    idle('');
    bg({ type: 'dictate:state', id }).then((r) => { if (r.state === 'run' && row.isConnected) { running(); say.textContent = TR('받아 적는 중…'); watch(); } });   // 이미 받아 적는 중이면 이어서 보여 준다
    return row;
  }

  // ── 카드 상세 창 ──
  /** 서로 이어진 카드 목록 한 줄 */
  function relRow(other, dir, onUnlink) {
    const o = A.store.data('hl', other);
    if (!o) return null;
    const src = A.store.data('src', o.src) || {};
    const label = { out: TR.c('one', '링크'), in: TR.c('one', '백링크'), both: TR('서로 링크'), canvas: TR('캔버스에서 붙어 있음') }[dir];
    return h('div.rel-row',
      h('a.rel-main', { href: A.href.card(other), title: TR('이 카드로 가기') },
        h('span.rel-dir.' + dir, { title: label }, dir === 'both' ? '↔' : dir === 'out' ? '→' : dir === 'in' ? '←' : '◍'),
        h('span.rel-body', h('span.rel-text.serif', snippet(o.text || o.note, 130)), h('span.rel-src', (src.title || '') + ' · ' + label))),
      onUnlink ? ibtn('x', TR('링크 풀기'), onUnlink) : null);
  }

  function openCardModal(id, opts) {
    const o = opts || {};
    const st = A.store;
    if (!st.data('hl', id)) { toast(TR('그 카드는 지워졌습니다'), { error: true }); return null; }
    const body = h('div.detail');
    const foot = h('div.detail-foot');
    let disposer = null;
    const draw = () => {
      const hl = st.data('hl', id);
      if (!hl) { m.close(); return; }
      const src = st.data('src', hl.src) || { title: '', type: 'book' };
      if (disposer) { disposer(); disposer = null; }
      clear(body);
      body.appendChild(h('a.detail-src', { href: A.href.src(hl.src), title: TR`이 ${(M.TYPES[src.type] || M.TYPES.book).word}의 카드 모두 보기` }, A.cover(hl.src, src, 'small'),
        h('span.detail-src-text', h('span.detail-title', src.title || TR('제목 없음')), h('span.detail-author', [src.author, A.locText(hl), hl.created ? U.fmtDate(hl.created) : ''].filter(Boolean).join(' · ')))));
      if (hl.ctx && U.ctxClean(hl.ctx)) body.appendChild(ctxBlock(id, hl, draw));   // 구간 카드: 앞뒤 자막과 함께
      else if (hl.text) body.appendChild(A.rich.block(id, { tag: 'blockquote.detail-text.serif', tools: true, onChange: draw }));   // 끌어서 밑줄 속 밑줄 · 글 고치기
      else if (hl.media && !hl.note) body.appendChild(h('blockquote.detail-text.no-text', TR('받아 적은 글 없음')));
      if (hl.media && hl.media.audio) { const p = audioPlayer(id, hl); disposer = p._dispose; body.appendChild(p); }
      if (hl.media && hl.media.audio && A.ext && U.SPEECH_LANGS) body.appendChild(dictateRow(id, hl, draw));   // 확장 프로그램 안에서: 소리를 글로 받아 적기
      body.appendChild(noteBlock(id, { always: true, onChange: draw }));
      body.appendChild(tagEditor(id, { cls: 'detail-tags', onChange: () => {} }));

      // 링크 · 백링크 · 캔버스
      const ln = M.linksOf(st, id);
      const both = new Set(ln.out.filter((x) => ln.in.includes(x)));
      const rel = h('section.detail-sec', h('div.sec-head', h('h3', TR('이어진 카드'), info(TR('링크를 걸면 상대 카드에 백링크가 생겨 서로 오갈 수 있습니다.'), TR('이어진 카드 설명'))), h('button.btn.small', { type: 'button', onclick: () => linkPicker(id, draw) }, icon('link', 14), TR('링크 걸기'))));
      const rows = [];
      for (const x of ln.out) rows.push(relRow(x, both.has(x) ? 'both' : 'out', () => { M.unlink(st, id, x); draw(); }));
      for (const x of ln.in) if (!both.has(x)) rows.push(relRow(x, 'in'));
      const linked = new Set(ln.out.concat(ln.in));
      for (const x of M.canvasNeighbors(st, id)) if (!linked.has(x)) rows.push(relRow(x, 'canvas'));
      const real = rows.filter(Boolean);
      if (real.length) rel.appendChild(h('div.rel-list', real));
      else rel.appendChild(h('p.sec-empty', TR('아직 이어진 카드가 없습니다')));
      const boards = M.boardsOf(st, id);
      if (boards.length) rel.appendChild(h('div.rel-boards', TR('캔버스: '), boards.map((b) => h('a.board-chip', { href: A.href.canvas(b.id) }, icon('canvas', 13), b.title || TR('캔버스')))));
      body.appendChild(rel);

      // 퀴즈
      const cards = M.cardsOf(st, id);
      const quiz = h('section.detail-sec', h('div.sec-head', h('h3', TR('퀴즈'), info(TR('낱말을 가리거나 질문과 답을 적어 퀴즈로 만들면, 잊을 만할 때 다시 물어봅니다.'), TR('퀴즈 설명'))), h('button.btn.small', { type: 'button', onclick: () => A.masterDialog(id, { onDone: draw }) }, icon('master', 14), cards.length ? TR('고치기 · 더 만들기') : TR('퀴즈로 만들기'))));
      if (cards.length) {
        const end = U.endOfDay(A.now());
        quiz.appendChild(h('div.quiz-list', cards.map((c) => {
          const rv = st.data('rv', c.id);
          const when = rv ? (rv.due <= end ? TR('오늘') : U.fmtInterval(Math.ceil((rv.due - end) / U.DAY))) : '';
          const main = c.data.type === 'cloze'
            ? h('span.quiz-main.serif', M.clozeParts(c.data.text || hl.text, c.data.ranges).map((p) => (p.hide ? h('span.blank.shown', p.t) : p.t)))
            : h('span.quiz-main', h('b', 'Q. '), c.data.q, h('br'), h('b', 'A. '), c.data.a);
          return h('div.quiz-row', h('span.quiz-kind', c.data.type === 'cloze' ? TR('빈칸') : TR('질문')), main, h('span.quiz-when', when),
            ibtn('trash', TR('이 퀴즈 지우기'), async () => { if (await confirmBox(TR('이 퀴즈를 지울까요?'), TR('지우기'), true)) { M.deleteCard(st, c.id); draw(); } }));
        })));
      } else quiz.appendChild(h('p.sec-empty', TR('아직 퀴즈가 없습니다')));
      body.appendChild(quiz);
      body.appendChild(h('p.detail-due', icon('clock', 14), dueLine(id)));

      // 아래 단추 줄
      clear(foot);
      const rv = st.data('rv', id) || {};
      const f = rv.f || 1;
      foot.appendChild(h('div.detail-actions',
        h('button.act' + (hl.discarded ? '.on' : ''), { type: 'button', onclick: () => { M.setDiscarded(st, id, !hl.discarded); toast(hl.discarded ? TR('되살렸습니다') : TR('그만 보기로 했습니다 — 되새김에 나오지 않습니다')); draw(); } }, icon(hl.discarded ? 'undo' : 'x', 18), h('span', hl.discarded ? TR('되살리기') : TR('그만 보기'))),
        h('button.act', { type: 'button', onclick: () => A.masterDialog(id, { onDone: draw }) }, icon('master', 18), h('span', TR.c('act', '퀴즈'))),
        h('button.act', { type: 'button', onclick: (e) => menu(e.currentTarget, [
          { note: TR('이 카드를 얼마나 자주 볼까요') },
          { label: TR('더 자주 (간격 절반)'), checked: f === 0.5, run: () => { M.setCardFreq(st, id, 0.5, A.now()); draw(); } },
          { label: TR('보통'), checked: f === 1, run: () => { M.setCardFreq(st, id, 1, A.now()); draw(); } },
          { label: TR('덜 자주 (간격 2배)'), checked: f === 2, run: () => { M.setCardFreq(st, id, 2, A.now()); draw(); } },
          { label: TR('아주 가끔 (간격 4배)'), checked: f === 4, run: () => { M.setCardFreq(st, id, 4, A.now()); draw(); } },
        ]) }, icon('freq', 18), h('span', TR('간격'))),
        h('button.act' + (hl.fav ? '.on.fav' : ''), { type: 'button', onclick: () => { M.toggleFav(st, id); draw(); } }, icon('heart', 18), h('span', TR('아끼는 문장'))),
        h('button.act', { type: 'button', onclick: (e) => cardMenu(e.currentTarget, id, { inModal: true, noEdit: !(hl.ctx && U.ctxClean(hl.ctx)), onChange: draw, onDelete: () => m.close() }) }, icon('more', 18), h('span', TR('더 보기'))),
        h('button.act.keep', { type: 'button', onclick: () => m.close() }, icon('check', 18), h('span', TR('닫기')))));
    };
    let off = null;
    const m = modal({ label: TR.c('one', '카드'), bare: true, cls: 'detail-modal', body, footer: [foot], onClose: () => { if (off) off(); if (disposer) disposer(); A.stopAudio(); if (o.onClose) o.onClose(); } });
    m.el.insertBefore(h('div.modal-head.slim', h('span'), ibtn('x', TR('닫기'), () => m.close())), m.el.firstChild);
    draw();
    m.redraw = draw;
    // 링크·퀴즈·메모가 다른 곳에서 바뀌면 (다른 기기 · 캔버스 · 위에 뜬 창) 다시 그린다. 쓰는 중이면 건드리지 않는다.
    let timer = null;
    off = st.onChange((msg) => {
      if (!msg.keys || !msg.keys.some((k) => k === 'hl:' + id || /^(ln|mc|bd|rv):/.test(k))) return;
      clearTimeout(timer);
      timer = setTimeout(function again() {
        if (!m.el.isConnected) return;
        const a = document.activeElement;
        const busy = Mitjul.ui.topModal() !== m || (a && m.el.contains(a) && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) || !!m.el.querySelector('.rt-editing');
        if (busy) { timer = setTimeout(again, 400); return; }
        draw();
      }, 90);
    });
    return m;
  }
  A.openCardModal = openCardModal;
})(typeof globalThis !== 'undefined' ? globalThis : this);
;
/* js/review.js */
/*
 * 밑줄 – 오늘의 복습 · Master (빈칸 채우기 / 질문과 답) · 퀴즈 풀기
 */
(function (root) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로
  const Mitjul = root.Mitjul;
  const { h, clear, icon, ibtn, toast, modal, menu, autosize } = Mitjul.ui;
  const U = Mitjul.util, M = Mitjul.model, S = Mitjul.srs;
  const A = Mitjul.app;

  // ── Master 창 ──
  /**
   * 카드를 퀴즈로 만든다. opts: { tab: 'cloze'|'qa', onDone({ cards }) }
   *  · 빈칸 채우기: 낱말을 더블클릭하면 그 자리가 밑줄(빈칸)이 된다. 여러 낱말은 끌어서 고른다.
   *  · 질문과 답: 문장을 보고 질문과 답을 적는다.
   */
  function masterDialog(hlId, opts) {
    const o = opts || {};
    const st = A.store;
    const hl = st.data('hl', hlId);
    if (!hl) return null;
    const existing = M.cardsOf(st, hlId);
    const clozeCard = existing.find((c) => c.data.type === 'cloze');
    const text = hl.text || '';
    // 원문이 바뀌어 빈칸 자리가 안 맞으면 처음부터
    let ranges = clozeCard && (clozeCard.data.text || text) === text ? M.normRanges(clozeCard.data.ranges, text.length) : [];
    let qas = existing.filter((c) => c.data.type === 'qa').map((c) => ({ id: c.id, q: c.data.q, a: c.data.a }));
    if (!qas.length) qas.push({ id: null, q: '', a: '' });
    let tab = o.tab || (clozeCard || !qas[0].id ? 'cloze' : 'qa');
    if (!text) tab = 'qa';

    const tabs = h('div.tabs', { role: 'tablist' });
    const pane = h('div.master-pane');
    const src = st.data('src', hl.src) || {};
    const body = h('div.master', h('div.master-src', A.cover(hl.src, src, 'mini'), h('span', src.title || '')), tabs, pane);

    const drawTabs = () => {
      clear(tabs);
      const mk = (id, label, en, n) => h('button.tab' + (tab === id ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': tab === id ? 'true' : 'false', disabled: id === 'cloze' && !text, onclick: () => { collect(); tab = id; drawTabs(); drawPane(); } },
        h('span.tab-label', label), en.toLowerCase() === String(label).toLowerCase() ? null : h('span.tab-en', en), n ? h('span.tab-n', String(n)) : null);
      tabs.appendChild(mk('cloze', TR('빈칸 채우기'), TR('낱말을 가리고 맞히기'), ranges.length));
      tabs.appendChild(mk('qa', TR('질문과 답'), TR('스스로 묻고 답하기'), qas.filter((x) => x.q.trim() && x.a.trim()).length));
    };
    /** 질문·답 입력 칸의 글을 모은다 */
    const collect = () => {
      if (tab !== 'qa') return;
      const rows = pane.querySelectorAll('.qa-row');
      qas = Array.from(rows).map((r) => ({ id: r.dataset.id || null, q: r.querySelector('.qa-q').value, a: r.querySelector('.qa-a').value }));
    };

    // 글자 자리 찾기: 화면의 (노드, 위치) → 원문에서의 위치
    const offsetOf = (node, off) => {
      const span = node.nodeType === 3 ? node.parentNode : node;
      const host = span && span.closest ? span.closest('[data-s]') : null;
      if (!host) return -1;
      const base = Number(host.dataset.s);
      if (node.nodeType === 3) return base + off;
      return base + (off ? host.textContent.length : 0);
    };
    const pointOffset = (x, y) => {
      let node = null, off = 0;
      if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (r) { node = r.startContainer; off = r.startOffset; } }
      else if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (p) { node = p.offsetNode; off = p.offset; } }
      return node ? offsetOf(node, off) : -1;
    };

    let unhid = null;
    function drawCloze() {
      const editor = h('div.cloze-edit.serif', { tabindex: '0', 'aria-label': TR('가릴 낱말을 더블클릭하세요') });
      let at = 0;
      for (const p of M.clozeParts(text, ranges)) {
        editor.appendChild(h('span' + (p.hide ? '.blank' : ''), { dataset: { s: String(at) }, title: p.hide ? TR('누르면 빈칸이 풀립니다') : null }, p.t));
        at += p.t.length;
      }
      const float = h('button.cloze-float', { type: 'button', hidden: true }, TR('빈칸으로'));
      const redraw = () => { drawTabs(); drawPane(); };
      editor.addEventListener('dblclick', (e) => {
        e.preventDefault();
        const idx = pointOffset(e.clientX, e.clientY);
        const sel = root.getSelection && root.getSelection();
        if (sel) sel.removeAllRanges();
        if (idx < 0) return;
        const w = M.wordRange(text, idx);
        if (!w) return;
        // 가려진 낱말을 더블클릭하면 첫 번째 누름에서 이미 풀렸다 — 다시 가리지 않는다
        if (unhid && Date.now() - unhid.t < 700 && w[0] < unhid.e && unhid.s < w[1]) { unhid = null; return; }
        ranges = M.toggleRange(ranges, w[0], w[1], text.length);
        redraw();
      });
      editor.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('.blank');
        if (!b && e.detail === 1) unhid = null;   // 새로 누르기 시작했다 — 앞서 푼 기록은 잊는다
        if (!b || e.detail > 1) return;
        const s = Number(b.dataset.s);
        const hit = ranges.find((r) => r[0] === s);
        if (hit) unhid = { s: hit[0], e: hit[1], t: Date.now() };
        ranges = ranges.filter((r) => r[0] !== s);
        redraw();
      });
      // 끌어서 여러 낱말 고르기
      const selRange = () => {
        const sel = root.getSelection && root.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
        const r = sel.getRangeAt(0);
        if (!editor.contains(r.startContainer) || !editor.contains(r.endContainer)) return null;
        let s = offsetOf(r.startContainer, r.startOffset), e = offsetOf(r.endContainer, r.endOffset);
        if (s < 0 || e < 0) return null;
        if (s > e) { const t = s; s = e; e = t; }
        while (s < e && /\s/.test(text[s])) s++;
        while (e > s && /\s/.test(text[e - 1])) e--;
        return e > s ? { s, e, rect: r.getBoundingClientRect() } : null;
      };
      editor.addEventListener('mouseup', (e) => {
        if (e.detail > 1) { float.hidden = true; return; }
        setTimeout(() => {
          const r = selRange();
          if (!r) { float.hidden = true; return; }
          const host = pane.getBoundingClientRect();
          float.hidden = false;
          float.style.left = Math.max(0, Math.min(host.width - 90, r.rect.left + r.rect.width / 2 - host.left - 40)) + 'px';
          float.style.top = (r.rect.top - host.top - 38) + 'px';
        }, 0);
      });
      float.addEventListener('mousedown', (e) => e.preventDefault());
      float.addEventListener('click', () => {
        const r = selRange();
        float.hidden = true;
        if (!r) return;
        root.getSelection().removeAllRanges();
        // 이미 가려진 곳과 겹치면 먼저 풀고 새로 가린다
        ranges = M.normRanges(ranges.filter((x) => !(x[0] < r.e && r.s < x[1])).concat([[r.s, r.e]]), text.length);
        redraw();
      });
      editor.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const r = selRange();
        if (!r) return;
        e.preventDefault(); e.stopPropagation();
        root.getSelection().removeAllRanges();
        ranges = M.normRanges(ranges.filter((x) => !(x[0] < r.e && r.s < x[1])).concat([[r.s, r.e]]), text.length);
        redraw();
      });
      pane.appendChild(h('p.master-help', TR.rich('가릴 낱말을 {0}하거나 끌어서 고르세요', h('b', TR('더블클릭')))));
      pane.appendChild(editor);
      pane.appendChild(float);
      if (ranges.length) {
        pane.appendChild(h('div.cloze-words', h('span.cloze-words-label', TR('가린 낱말')), ranges.map((r) => h('span.tag', text.slice(r[0], r[1]), h('button.tag-x', { type: 'button', title: TR('빈칸 풀기'), 'aria-label': TR`${text.slice(r[0], r[1])} 빈칸 풀기`, onclick: () => { ranges = ranges.filter((x) => x !== r); redraw(); } }, icon('x', 11)))),
          h('button.linkish', { type: 'button', onclick: () => { ranges = []; redraw(); } }, TR('모두 풀기'))));
        pane.appendChild(h('div.cloze-preview', h('span.cloze-preview-label', TR('미리보기')), h('p.serif', M.clozeParts(text, ranges).map((p) => (p.hide ? h('span.blank.line', '\u00a0'.repeat(Math.max(4, Math.min(18, p.t.length + 1)))) : p.t)))));
      }
    }
    function drawQA() {
      if (text) pane.appendChild(h('blockquote.master-quote.serif', text));
      if (hl.note) pane.appendChild(h('p.master-note', icon('note', 13), hl.note));
      const list = h('div.qa-list');
      qas.forEach((x, i) => {
        const q = autosize(h('textarea.input.qa-q', { rows: 1, placeholder: TR('질문'), 'aria-label': TR`질문 ${i + 1}` }, x.q));
        const a = autosize(h('textarea.input.qa-a', { rows: 1, placeholder: TR('답'), 'aria-label': TR`답 ${i + 1}` }, x.a));
        list.appendChild(h('div.qa-row', { dataset: { id: x.id || '' } }, h('span.qa-n', 'Q' + (i + 1)), h('div.qa-fields', q, a),
          ibtn('trash', TR('이 질문 지우기'), () => { collect(); qas.splice(i, 1); if (!qas.length) qas.push({ id: null, q: '', a: '' }); drawTabs(); drawPane(); })));
      });
      pane.appendChild(list);
      pane.appendChild(h('button.btn.small', { type: 'button', onclick: () => { collect(); qas.push({ id: null, q: '', a: '' }); drawPane(); const all = pane.querySelectorAll('.qa-q'); if (all.length) all[all.length - 1].focus(); } }, icon('plus', 14), TR('질문 더하기')));
    }
    function drawPane() {
      clear(pane);
      pane.className = 'master-pane ' + tab;
      if (tab === 'cloze') drawCloze(); else drawQA();
    }

    function save() {
      collect();
      const half = qas.find((x) => (x.q.trim() && !x.a.trim()) || (!x.q.trim() && x.a.trim()));
      if (half) { toast(TR('질문과 답을 둘 다 적어 주세요'), { error: true }); tab = 'qa'; drawTabs(); drawPane(); return; }
      let made = 0;
      st.batch(() => {
        const before = M.cardsOf(st, hlId).length;
        M.saveCloze(st, hlId, ranges, A.now());
        const keep = new Set();
        for (const x of qas) {
          if (!x.q.trim()) continue;
          const id = M.saveQA(st, hlId, x.q, x.a, x.id, A.now());
          if (id) keep.add(id);
        }
        for (const c of M.cardsOf(st, hlId).slice()) if (c.data.type === 'qa' && !keep.has(c.id)) M.deleteCard(st, c.id);
        made = M.cardsOf(st, hlId).length - before;
      });
      const n = M.cardsOf(st, hlId).length;
      saved = true;
      m.close();
      toast(n ? (made > 0 ? TR('퀴즈로 만들었습니다 — 내일부터 되새김에 나옵니다') : TR('퀴즈를 저장했습니다')) : TR('퀴즈를 모두 없앴습니다'));
    }
    let saved = false;
    const m = modal({
      title: TR('퀴즈 만들기'), cls: 'master-modal', body,
      info: [TR('빈칸 채우기 — 가린 낱말을 되새길 때 직접 입력해 맞춥니다.'), TR('질문과 답 — 되새길 때 질문만 보여 주고, 답을 떠올린 뒤 맞춰 봅니다.'), TR('만든 퀴즈는 잊을 만할 때(망각곡선) 다시 나옵니다.')],
      footer: [h('button.btn', { type: 'button', onclick: () => m.close() }, TR('취소')), h('button.btn.primary', { type: 'button', onclick: save }, TR('저장'))],
      onClose: () => { if (o.onDone) o.onDone({ saved, cards: M.cardsOf(st, hlId).length }); },
    });
    m.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } });
    drawTabs();
    drawPane();
    return m;
  }
  A.masterDialog = masterDialog;

  // ── 오늘의 복습 ──
  const RATE = [
    { r: S.AGAIN, label: TR('다시'), cls: 'again', key: '1' },
    { r: S.HARD, label: TR('어려움'), cls: 'hard', key: '2' },
    { r: S.GOOD, label: TR('알맞음'), cls: 'good', key: '3' },
    { r: S.EASY, label: TR('쉬움'), cls: 'easy', key: '4' },
  ];

  A.views.review = {
    title: TR('되새김'), live: true, full: true,
    render(main) {
      const st = A.store;
      const stage = h('div.review');
      main.appendChild(stage);
      let queue = null, item = null, phase = 'ask', verdicts = null, suggest = S.GOOD, disposeAudio = null, lastDone = null;

      const next = () => { queue = M.buildQueue(st, A.now()); item = queue.items[0] || null; phase = 'ask'; verdicts = null; draw(); };
      const keepItem = () => {   // 다른 기기에서 맞춰져 들어온 변경: 보던 카드가 그대로 있으면 그대로 둔다
        const q = M.buildQueue(st, A.now());
        if (item && q.items.some((i) => i.id === item.id)) { queue = q; if (phase === 'ask' && !stage.querySelector('input:focus, textarea:focus')) draw(); else drawTop(); }
        else if (!Mitjul.ui.topModal()) next();
      };

      const top = h('div.review-top');
      const body = h('div.review-body');
      stage.appendChild(top);
      stage.appendChild(body);

      function drawTop() {
        clear(top);
        const total = queue.done + queue.left;
        const streak = M.streak(st, A.now());
        top.appendChild(h('a.review-exit', { href: '#/', title: TR('오늘로 (Esc)') }, icon('back', 16), TR('오늘')));
        top.appendChild(h('div.review-progress', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(queue.done) },
          h('div.progress-bar', h('div.progress-fill', { style: { width: (total ? (queue.done / total) * 100 : 100) + '%' } })),
          h('span.progress-text', item ? (queue.done + 1) + ' / ' + total : TR`${queue.done}장 끝`)));
        top.appendChild(h('span.review-streak', { title: TR('이어서 되새긴 날') }, icon('fire', 15), TR`${streak}일째`));
      }

      function draw() {
        if (disposeAudio) { disposeAudio(); disposeAudio = null; }
        A.stopAudio();
        drawTop();
        clear(body);
        if (!item) { drawDone(); return; }
        if (item.kind === 'quiz') drawQuiz(); else drawHighlight();
      }

      function header(hlId) {
        const hl = st.data('hl', hlId) || {};
        const src = st.data('src', hl.src) || { title: '', type: 'book' };
        return h('a.rv-src', { href: A.href.src(hl.src), title: TR`이 ${(M.TYPES[src.type] || M.TYPES.book).word}의 카드 모두 보기` }, A.cover(hl.src, src, 'small'),
          h('span.rv-src-text', h('span.rv-title', src.title || TR('제목 없음')), h('span.rv-author', [src.author, A.locText(hl)].filter(Boolean).join(' · '))));
      }

      // ── 읽기 카드 ──
      function drawHighlight() {
        const id = item.id;
        const hl = st.data('hl', id);
        if (!hl) { next(); return; }
        const card = h('article.rv-card', { dataset: { id, kind: 'hl' } }, header(id));
        if (hl.text) card.appendChild(A.rich.block(id, { tag: 'blockquote.rv-text.serif', tools: true, onChange: draw }));   // 끌어서 밑줄 속 밑줄 · 글 고치기
        else if (hl.media && !hl.note) card.appendChild(h('blockquote.rv-text.no-text', TR('받아 적은 글 없음')));
        if (hl.media && hl.media.audio) { const p = A.audioPlayer(id, hl); disposeAudio = p._dispose; card.appendChild(p); }
        card.appendChild(A.noteBlock(id, { always: true }));
        card.appendChild(A.tagEditor(id, { cls: 'rv-tags' }));
        const ln = M.linksOf(st, id);
        if (ln.out.length || ln.in.length) {
          card.appendChild(h('div.links', ln.out.concat(ln.in.filter((x) => !ln.out.includes(x))).map((x) => {
            const o = st.data('hl', x);
            return o ? h('a.link-chip.' + (ln.out.includes(x) ? (ln.in.includes(x) ? 'both' : 'out') : 'in'), { href: A.href.card(x) }, h('span.link-dir', ln.out.includes(x) ? (ln.in.includes(x) ? '↔' : '→') : '←'), h('span.link-text', A.snippet(o.text || o.note, 34))) : null;
          })));
        }
        card.appendChild(h('div.rv-tools',
          ibtn('heart', hl.fav ? TR('아끼는 문장에서 빼기') : TR('아끼는 문장에 담기'), () => { M.toggleFav(st, id); draw(); }, hl.fav ? 'on fav' : 'fav'),
          ibtn('link', TR('다른 카드에 링크'), () => A.linkPicker(id, draw)),
          ibtn('eye', TR('카드 크게 보기'), () => A.openCardModal(id, { onClose: () => { if (!st.data('hl', id)) next(); else keepItem(); } }))));
        body.appendChild(card);

        const rv = st.data('rv', id);
        const days = S.previewSeen(rv, A.now(), M.srcFactor(st, hl.src) || 1);
        const f = (rv && rv.f) || 1;
        // 단추 줄: 작은 단추 셋(그만 보기 · 퀴즈 · 간격) + 넓은 “다음” (언제 돌아오는지 함께 적는다)
        body.appendChild(h('div.rv-actions',
          h('button.act.discard', { type: 'button', title: TR('그만 보기 — 다시 나오지 않습니다 (R)'), onclick: discard }, icon('x', 17), h('span', TR('그만 보기')), h('kbd', 'R')),
          h('button.act.master', { type: 'button', title: TR('퀴즈 — 빈칸 채우기나 질문과 답으로 만들기 (Q)'), onclick: master }, icon('master', 17), h('span', TR.c('act', '퀴즈')), h('kbd', 'Q')),
          h('button.act.freq', { type: 'button', title: TR('간격 — 얼마나 자주 볼지 (P)'), onclick: (e) => freqMenu(e.currentTarget) }, icon('freq', 17), h('span', TR('간격')), h('kbd', 'P')),
          h('button.act.keep', { type: 'button', title: TR`다음 — ${U.fmtInterval(days)} 다시 봅니다 (Space)`, onclick: keep },
            h('span.act-text', h('b', TR('다음')), h('span.rv-hint', TR.rich('돌아오는 날: {0}', h('b', U.fmtInterval(days))), f !== 1 ? TR` · 간격 ×${f}` : '')),
            h('kbd', 'Space'), icon('right', 18))));

        function keep() { M.recordSeen(st, id, A.now()); lastDone = { id, kind: 'seen' }; next(); }
        function discard() {
          M.recordDiscard(st, id, A.now());
          toast(TR('그만 보기로 했습니다 — 다시 나오지 않습니다'), { action: { label: TR('되돌리기'), run: () => M.setDiscarded(st, id, false) } });
          next();
        }
        function master() {
          masterDialog(id, { onDone: (r) => { if (r.cards > 0) { M.recordMastered(st, id, A.now()); next(); } } });
        }
        function freqMenu(anchor) {
          const set = (v) => { M.setCardFreq(st, id, v, A.now()); draw(); };
          menu(anchor, [
            { note: TR('이 카드를 얼마나 자주 볼까요') },
            { label: TR('더 자주 (간격 절반)'), checked: f === 0.5, run: () => set(0.5) },
            { label: TR('보통'), checked: f === 1, run: () => set(1) },
            { label: TR('덜 자주 (간격 2배)'), checked: f === 2, run: () => set(2) },
            { label: TR('아주 가끔 (간격 4배)'), checked: f === 4, run: () => set(4) },
            { sep: true },
            { label: TR('내일 다시 보기'), icon: 'clock', run: () => { M.recordSnooze(st, id, A.now(), 1); next(); } },
          ]);
        }
        const pace = () => freqMenu(body.querySelector('.act.freq'));
        actions = { ' ': keep, Enter: keep, ArrowRight: keep, r: discard, q: master, p: pace, d: discard, m: master, f: pace };   // d · m · f 는 예전 글쇠 (그대로 듣는다)
      }

      // ── 퀴즈 카드 ──
      function drawQuiz() {
        const c = st.data('mc', item.card);
        const hl = st.data('hl', item.hl);
        if (!c || !hl) { next(); return; }
        const card = h('article.rv-card.quiz', { dataset: { id: item.card, kind: 'quiz', type: c.type } }, header(item.hl),
          h('div.rv-kind', icon('master', 13), c.type === 'cloze' ? TR('빈칸 채우기') : TR('질문과 답'), item.again ? h('span.pill.again', TR('다시 한 번')) : null));
        body.appendChild(card);
        const text = c.type === 'cloze' ? (c.text || hl.text || '') : '';
        const inputs = [];
        const rateRow = () => {
          const rv = st.data('rv', item.card);
          const row = h('div.rv-rate');
          for (const x of RATE) {
            const days = S.preview(rv, x.r, A.now());
            row.appendChild(h('button.rate.' + x.cls + (suggest === x.r ? '.suggest' : ''), { type: 'button', onclick: () => grade(x.r) }, h('span.rate-label', x.label), h('span.rate-when', x.r === S.AGAIN ? TR('10분 뒤') : U.fmtInterval(days)), h('kbd', x.key)));
          }
          return row;
        };
        const grade = (r) => { M.recordQuiz(st, item.card, r, A.now()); lastDone = { id: item.card, kind: 'quiz' }; next(); };
        const original = () => h('details.rv-original', h('summary', TR('원문과 메모 보기')), hl.text ? h('blockquote.serif', hl.text) : null, hl.note ? h('p.rv-orig-note', icon('note', 13), hl.note) : null,
          h('a.linkish', { href: A.href.card(item.hl) }, TR('카드 열기')));

        if (c.type === 'cloze') {
          const parts = M.clozeParts(text, c.ranges);
          const p = h('p.rv-text.serif.cloze');
          parts.forEach((part) => {
            if (!part.hide) { p.appendChild(document.createTextNode(part.t)); return; }
            const i = inputs.length;
            if (phase === 'ask') {
              const inp = h('input.cloze-in', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': TR`빈칸 ${i + 1}`, style: { width: Math.max(3.2, Math.min(22, part.t.length * 0.62 + 1.6)) + 'em' } });
              inp.addEventListener('keydown', (e) => {
                if (e.isComposing) return;
                if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const nx = inputs[i + 1]; if (nx && !nx.el.value) nx.el.focus(); else check(); }
              });
              inputs.push({ el: inp, answer: part.t });
              p.appendChild(inp);
            } else {
              const v = verdicts[i];
              inputs.push({ answer: part.t });
              p.appendChild(h('span.cloze-out.' + v.r, { title: v.r === 'wrong' ? TR`입력: ${v.typed || TR('(없음)')}` : null }, part.t, v.r !== 'exact' && v.typed ? h('span.cloze-typed', v.typed) : null));
            }
          });
          card.appendChild(p);
          if (phase === 'ask') {
            card.appendChild(h('div.rv-quiz-actions',
              h('button.btn', { type: 'button', onclick: () => { verdicts = inputs.map((x) => ({ r: 'wrong', typed: x.el.value })); suggest = S.AGAIN; phase = 'answer'; draw(); } }, TR('모르겠어요')),
              h('button.btn.primary', { type: 'button', onclick: check }, TR.c('check', '확인'), h('kbd', '↩'))));
            setTimeout(() => { if (inputs[0] && inputs[0].el.isConnected) inputs[0].el.focus(); }, 30);
            actions = {};
          } else {
            const wrong = verdicts.filter((v) => v.r === 'wrong').length, close = verdicts.filter((v) => v.r === 'close').length;
            card.appendChild(h('p.rv-verdict.' + (wrong ? 'bad' : close ? 'near' : 'ok'), wrong ? (verdicts.length > 1 ? TR`${verdicts.length}개 가운데 ${wrong}개 틀렸어요` : TR('아쉬워요 — 답을 확인하세요')) : close ? TR('거의 맞았어요 (철자 조금 다름)') : TR('맞았어요!')));
            card.appendChild(original());
            body.appendChild(rateRow());
            actions = { Enter: () => grade(suggest), ' ': () => grade(suggest), 1: () => grade(1), 2: () => grade(2), 3: () => grade(3), 4: () => grade(4) };
          }
          function check() {
            verdicts = inputs.map((x) => ({ r: U.checkAnswer(x.el.value, x.answer), typed: x.el.value }));
            suggest = verdicts.some((v) => v.r === 'wrong') ? S.AGAIN : verdicts.some((v) => v.r === 'close') ? S.HARD : S.GOOD;
            phase = 'answer';
            draw();
          }
        } else {
          card.appendChild(h('p.rv-question', h('span.q-mark', 'Q'), c.q));
          if (phase === 'ask') {
            const ta = autosize(h('textarea.input.rv-answer', { rows: 2, placeholder: TR('내 답 (선택)'), 'aria-label': TR('내 답') }));
            ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.stopPropagation(); show(); } });
            card.appendChild(ta);
            card.appendChild(h('div.rv-quiz-actions', h('button.btn.primary', { type: 'button', onclick: show }, TR('답 보기'), h('kbd', '↩'))));
            setTimeout(() => { if (ta.isConnected) ta.focus(); }, 30);
            actions = {};
            function show() {
              const typed = ta.value.trim();
              const r = typed ? U.checkAnswer(typed, c.a) : null;
              verdicts = [{ r, typed }];
              suggest = r === 'exact' ? S.GOOD : r === 'close' ? S.HARD : S.GOOD;
              phase = 'answer';
              draw();
            }
          } else {
            const v = verdicts[0] || {};
            if (v.typed) card.appendChild(h('p.rv-mine', h('span.q-mark.mine', TR('내 답')), v.typed, v.r === 'exact' ? h('span.pill.ok', TR('같아요')) : null));
            card.appendChild(h('p.rv-answer-show', h('span.q-mark.a', 'A'), c.a));
            card.appendChild(h('p.rv-verdict.self', TR('맞았나요?')));
            card.appendChild(original());
            body.appendChild(rateRow());
            actions = { Enter: () => grade(suggest), ' ': () => grade(suggest), 1: () => grade(1), 2: () => grade(2), 3: () => grade(3), 4: () => grade(4) };
          }
        }
      }

      // ── 끝 ──
      function drawDone() {
        actions = {};
        const total = st.list('hl').length;
        if (!total) {
          body.appendChild(A.empty(TR('아직 카드가 없습니다'), null, [h('a.btn.primary', { href: '#/import' }, TR('가져오기'))]));
          return;
        }
        const day = M.dayData(st, A.now());
        const streak = M.streak(st, A.now());
        const more = M.buildQueue(st, A.now()).pool;
        const ses = queue.session || { n: 1, open: 1, nextAt: null };
        const waiting = !!ses.nextAt;   // 다음 묶음이 남았다 (정한 시각에 열린다)
        // 끝낸 뒤에는 조르지 않는다: 큰 단추는 "오늘로", 더 보는 것은 작은 단추로만
        const box = h('div.rv-done', h('div.rv-done-mark', icon('check', 34)),
          h('h2', waiting ? (queue.done ? TR('이번 되새김을 마쳤어요') : TR('지금은 볼 카드가 없어요')) : (queue.done ? TR('오늘의 되새김을 마쳤어요') : TR('오늘은 볼 카드가 없어요'))),
          h('p', queue.done ? TR`카드 ${queue.done}장${day.quiz ? TR` · 퀴즈 ${day.quiz}개 가운데 ${day.ok}개 정답` : ''} · ${streak}일째 이어 가는 중` : ''),
          h('p.rv-done-next', waiting ? TR`다음 되새김은 ${A.clock(ses.nextAt)}` : (queue.done ? TR('내일 다시 만나요') : '')),
          h('div.rv-done-actions', h('a.btn.primary', { href: '#/' }, TR('오늘로'))),
          h('div.rv-done-more',
            waiting ? h('button.btn.small.quiet', { type: 'button', onclick: () => { M.openNext(st, A.now()); next(); } }, TR('다음 것 지금 보기'))
              : ((more.due + more.fresh) > 0 || queue.quizDue > 0 ? h('button.btn.small.quiet', { type: 'button', onclick: () => { M.addExtra(st, A.now(), 5); next(); } }, TR('5장 더 보기')) : null)));
        body.appendChild(box);
      }

      let actions = {};
      const onKey = (e) => {
        if (Mitjul.ui.topModal() || e.metaKey || e.ctrlKey || e.altKey) return;
        const a = document.activeElement;
        const typing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
        if (e.key === 'Escape' && !typing) { A.go('#/'); return; }
        if (typing) return;
        if (a && a.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return;   // 단추에 초점이 있으면 그 단추가 눌린다
        const letter = /^Key[A-Z]$/.test(e.code || '') ? e.code.slice(3).toLowerCase() : '';   // 한글 자판이어도 같은 글쇠로
        const fn = actions[e.key] || actions[e.key.toLowerCase()] || (letter && actions[letter]);
        if (fn) { e.preventDefault(); fn(); }
      };
      document.addEventListener('keydown', onKey);
      A.views.review.onStore = keepItem;
      next();
      return () => { document.removeEventListener('keydown', onKey); if (disposeAudio) disposeAudio(); A.stopAudio(); };
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
;
/* js/shelf.js */
/*
 * 밑줄 – 서재 다루기: 폴더 · 끌어 옮기기 · 지우기
 *   서재의 그리드(views.js)와 캔버스의 "카드 꺼내기" 목록(canvas.js)이 같이 쓴다. 폴더와 차례는 lib/model.js 가 맡는다.
 *
 *   화면 쪽에서 요소에 다는 표식 (data-…):
 *     shelf-list="src"     책·글이 늘어선 칸.  data-type(종류) · data-folder(그 칸의 폴더 id, 폴더 밖이면 '') · data-order="1"(차례를 바꿀 수 있다)
 *     shelf-list="folder"  폴더가 늘어선 칸.   data-type · data-order="1"
 *     shelf-item="src" | "folder"  + data-id   끌 수 있는 것 하나
 *     shelf-drop="folder"  + data-id · data-type   책·글을 놓으면 그 폴더에 들어간다
 *     shelf-drop="out"     + data-type             놓으면 폴더 밖으로 나온다
 *     shelf-drop="trash"                           놓으면 지운다 (끄는 동안 나타나는 휴지통도 이 표식을 단다)
 */
(function (root) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로
  const Mitjul = root.Mitjul;
  const { h, icon, toast, menu, confirmBox, promptBox } = Mitjul.ui;
  const M = Mitjul.model;
  const A = Mitjul.app;
  const TYPES = M.TYPES;
  const st = () => A.store;
  const typeOfSrc = (id) => { const s = st().data('src', id); return s ? (TYPES[s.type] ? s.type : 'book') : ''; };

  // ── 묻고 하는 일 ──
  /** 새 폴더를 만든다 (이름을 묻는다). 반환: 폴더 id | null */
  async function askNewFolder(type) {
    const name = await promptBox(TR('새 폴더'), '', TR('폴더 이름'), TR('만들기'));
    if (name === null) return null;
    return M.newFolder(st(), type, name, A.now());
  }
  async function askRenameFolder(id) {
    const f = M.folder(st(), id);
    if (!f) return;
    const name = await promptBox(TR('폴더 이름 바꾸기'), f.name, TR('폴더 이름'));
    if (name !== null && name.trim()) M.renameFolder(st(), id, name);
  }
  /** 폴더를 지운다 (안의 것은 밖으로 나온다). 반환: 지웠나 */
  async function askDeleteFolder(id) {
    const f = M.folder(st(), id);
    if (!f) return false;
    const n = st().list('src').filter((d) => M.folderOf(st(), d.id) === id).length;
    const msg = n ? TR`“${f.name}” 폴더를 지울까요? 안에 든 ${n}개는 지워지지 않고 폴더 밖으로 나옵니다.` : TR`“${f.name}” 폴더를 지울까요?`;
    if (!(await confirmBox(msg, TR('폴더 지우기'), true))) return false;
    M.deleteFolder(st(), id);
    toast(TR('폴더를 지웠습니다'));
    return true;
  }
  /** 책·글을 통째로 지운다 (그 안의 카드도). 반환: 지웠나 */
  async function askDeleteSources(ids) {
    const docs = (ids || []).map((id) => ({ id, s: st().data('src', id) })).filter((x) => x.s);
    if (!docs.length) return false;
    const cards = docs.reduce((n, x) => n + M.highlightsOf(st(), x.id).length, 0);
    const msg = docs.length === 1
      ? TR`“${docs[0].s.title}” 와 그 안의 카드 ${cards}장을 모두 지울까요? 퀴즈와 링크도 함께 사라지고 되돌릴 수 없습니다.`
      : TR`고른 ${docs.length}개와 그 안의 카드 ${cards}장을 모두 지울까요? 퀴즈와 링크도 함께 사라지고 되돌릴 수 없습니다.`;
    if (!(await confirmBox(msg, TR('모두 지우기'), true))) return false;
    M.deleteSources(st(), docs.map((x) => x.id));
    toast(TR('지웠습니다'));
    return true;
  }
  /** 폴더에 넣는다 (folderId '' = 폴더 밖으로). 알림에 되돌리기를 단다. 반환: 옮긴 수 */
  function moveTo(ids, folderId) {
    const s = st();
    const before = ids.map((id) => [id, M.folderOf(s, id)]);
    const n = M.moveToFolder(s, ids, folderId);
    if (!n) return 0;
    const f = folderId ? M.folder(s, folderId) : null;
    const undo = () => s.batch(() => { for (const [id, was] of before) if (s.has('src', id)) M.moveToFolder(s, [id], was && M.folder(s, was) ? was : ''); });
    const msg = f ? (n > 1 ? TR`“${f.name}” 폴더에 ${n}개를 넣었습니다` : TR`“${f.name}” 폴더에 넣었습니다`) : (n > 1 ? TR`${n}개를 폴더 밖으로 꺼냈습니다` : TR('폴더 밖으로 꺼냈습니다'));
    toast(msg, { action: { label: TR('되돌리기'), run: undo } });
    return n;
  }
  /** “폴더에 넣기” 메뉴: 그 종류의 폴더들 · 새 폴더 · 폴더 밖으로 */
  function moveMenu(anchor, ids, done) {
    const s = st();
    const types = Array.from(new Set(ids.map(typeOfSrc).filter(Boolean)));
    const items = [];
    for (const t of types) {
      const mine = ids.filter((id) => typeOfSrc(id) === t);
      items.push({ note: types.length > 1 ? TR`${TYPES[t].label} 폴더에 넣기` : TR('폴더에 넣기') });
      for (const f of M.folders(s, t)) items.push({ label: f.name, icon: 'folder', checked: mine.every((id) => M.folderOf(s, id) === f.id), run: () => { moveTo(mine, f.id); if (done) done(); } });
      items.push({ label: TR('새 폴더…'), icon: 'plus', run: async () => { const id = await askNewFolder(t); if (id) { moveTo(mine, id); if (done) done(); } } });
    }
    if (ids.some((id) => M.folderOf(s, id))) {
      items.push({ sep: true });
      items.push({ label: TR('폴더 밖으로 꺼내기'), icon: 'out', run: () => { moveTo(ids, ''); if (done) done(); } });
    }
    return menu(anchor, items);
  }

  // ── 끌어 옮기기 ──
  let busy = false;
  /**
   * 끌기를 시작한다 (pointerdown 에서 부른다 — 6px 넘게 움직여야 진짜로 끌기가 된다. 손가락으로는 끌지 않는다: 화면을 미는 것과 헷갈린다)
   *   o.kind    'src' | 'folder'
   *   o.ids     끄는 것들의 id (함수여도 된다 — 끌기를 시작할 때 읽는다)
   *   o.el      끄는 요소 (그 모습을 본뜬 것이 손끝을 따라온다)
   *   o.axis    'x' 옆으로 늘어선 칸(그리드) · 'y' 아래로 늘어선 칸(목록)
   *   o.scope   이 안의 칸에만 놓을 수 있다 (없으면 어디든)
   *   o.scroller  끝에 가까이 가면 저절로 밀리는 칸
   *   o.trashIn   휴지통을 넣을 곳 (없으면 화면 아래 가운데)
   *   o.done(what)  놓고 나서 (what: 'trash' | 'out' | 'folder' | 'slot')
   */
  function drag(e, o) {
    if (e.button !== 0 || e.pointerType === 'touch' || busy) return;
    const kind = o.kind;
    const start = { x: e.clientX, y: e.clientY };
    let live = null, last = start, raf = 0;

    const begin = () => {
      const list = (typeof o.ids === 'function' ? o.ids() : o.ids).slice();
      if (!list.length) return false;
      const types = new Set(kind === 'src' ? list.map(typeOfSrc) : list.map((id) => (M.folder(st(), id) || {}).type));
      const r = o.el.getBoundingClientRect();
      const ghost = o.el.cloneNode(true);
      ghost.removeAttribute('href'); ghost.removeAttribute('id');
      for (const x of ghost.querySelectorAll('[data-shelf-item], [data-shelf-list], [data-shelf-drop]')) { delete x.dataset.shelfItem; delete x.dataset.shelfList; delete x.dataset.shelfDrop; }
      delete ghost.dataset.shelfItem; delete ghost.dataset.shelfDrop;
      ghost.classList.add('shelf-ghost');
      ghost.style.width = r.width + 'px';
      ghost.style.setProperty('--ghost-scale', String(Math.max(0.42, Math.min(0.96, 112 / r.height))));   // 큰 표지는 작게 줄여서 손끝 아래가 보이게
      if (list.length > 1) ghost.appendChild(h('span.shelf-ghost-n', String(list.length)));
      document.body.appendChild(ghost);
      const trash = h('div.shelf-trash', { dataset: { shelfDrop: 'trash' } }, icon('trash', 18), h('span', kind === 'folder' ? TR('여기에 놓으면 폴더를 지웁니다') : TR('여기에 놓으면 지웁니다')));
      (o.trashIn || document.body).appendChild(trash);
      const bar = h('div.shelf-slot.' + (o.axis === 'y' ? 'y' : 'x'), { hidden: true });
      document.body.appendChild(bar);
      document.body.classList.add('shelf-dragging');
      const moving = new Set(list);
      const marked = Array.from(document.querySelectorAll('[data-shelf-item="' + kind + '"]')).filter((x) => moving.has(x.dataset.id));
      for (const x of marked) x.classList.add('shelf-moving');
      live = { list, types, moving, ghost, trash, bar, marked, target: null, over: null };
      busy = true;
      return true;
    };
    const accepts = (type) => live.types.has(type);
    /** 끼워 넣을 자리: 손끝에서 가장 가까운 것의 앞이나 뒤 */
    const slot = (hit, ev) => {
      const listEl = hit.closest('[data-shelf-list="' + kind + '"]');
      if (!listEl || listEl.dataset.order !== '1' || !accepts(listEl.dataset.type) || (o.scope && !o.scope.contains(listEl))) return null;
      const all = Array.from(listEl.querySelectorAll('[data-shelf-item="' + kind + '"]')).filter((x) => x.closest('[data-shelf-list="' + kind + '"]') === listEl);
      const items = all.filter((x) => !live.moving.has(x.dataset.id));
      const folderId = listEl.dataset.folder || '';
      if (!items.length) {
        if (all.length) return null;   // 이 칸에는 끄는 것뿐이다 — 옮길 자리가 없다
        return { type: 'slot', before: null, folder: folderId, rect: listEl.getBoundingClientRect(), side: 'in', el: listEl };
      }
      let best = null, bestD = Infinity;
      for (const x of items) {
        const r = x.getBoundingClientRect();
        const dx = Math.max(r.left - ev.clientX, 0, ev.clientX - r.right), dy = Math.max(r.top - ev.clientY, 0, ev.clientY - r.bottom);
        const d = o.axis === 'y' ? dy * 4 + dx : dy * 4 + dx;   // 같은 줄(높이)에 있는 것을 먼저 고른다
        if (d < bestD) { bestD = d; best = { x, r }; }
      }
      const beforeHalf = o.axis === 'y' ? ev.clientY < best.r.top + best.r.height / 2 : ev.clientX < best.r.left + best.r.width / 2;
      const i = items.indexOf(best.x);
      const before = beforeHalf ? best.x.dataset.id : (items[i + 1] ? items[i + 1].dataset.id : null);
      // 제자리(끄는 것 하나가 원래 있던 틈)면 옮길 것이 없다
      if (live.list.length === 1) {
        const me = all.find((x) => x.dataset.id === live.list[0]);
        if (me) { const k = all.indexOf(me); const next = all.slice(k + 1).find((x) => !live.moving.has(x.dataset.id)); if ((next ? next.dataset.id : null) === before) return null; }
      }
      return { type: 'slot', before, folder: folderId, rect: best.r, side: beforeHalf ? 'before' : 'after', el: listEl };
    };
    const find = (ev) => {
      const hit = document.elementFromPoint(ev.clientX, ev.clientY);
      if (!hit || !hit.closest) return null;
      const tr = hit.closest('[data-shelf-drop="trash"]');
      if (tr) return { type: 'trash', el: tr };
      if (kind === 'src') {
        const out = hit.closest('[data-shelf-drop="out"]');
        if (out && accepts(out.dataset.type) && live.list.some((id) => M.folderOf(st(), id))) return { type: 'out', el: out };
        const fd = hit.closest('[data-shelf-drop="folder"]');
        // 폴더의 머리(이름 줄 · 타일) 위에서는 그 폴더에 넣는다. 폴더 안의 목록 위에서는 그 안의 자리를 찾는다
        const inner = fd ? hit.closest('[data-shelf-list="src"]') : null;
        if (fd && accepts(fd.dataset.type) && (!o.scope || o.scope.contains(fd)) && !(inner && fd.contains(inner))) {
          return live.list.every((id) => M.folderOf(st(), id) === fd.dataset.id) ? null : { type: 'folder', el: fd, id: fd.dataset.id };
        }
      }
      return slot(hit, ev);
    };
    const show = (t) => {
      const el = t && t.type !== 'slot' ? t.el : null;
      if (live.over !== el) {
        if (live.over) live.over.classList.remove('shelf-over');
        live.over = el;
        if (el) el.classList.add('shelf-over');
      }
      live.trash.classList.toggle('hot', !!t && t.type === 'trash');
      const bar = live.bar;
      if (!t || t.type !== 'slot') { bar.hidden = true; return; }
      bar.hidden = false;
      const r = t.rect;
      if (t.side === 'in') { bar.className = 'shelf-slot in'; Object.assign(bar.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: Math.max(r.height, 36) + 'px' }); return; }
      if (o.axis === 'y') {
        bar.className = 'shelf-slot y';
        Object.assign(bar.style, { left: r.left + 'px', width: r.width + 'px', height: '', top: (t.side === 'before' ? r.top - 4 : r.bottom + 1) + 'px' });
      } else {
        bar.className = 'shelf-slot x';
        Object.assign(bar.style, { top: r.top + 'px', height: r.height + 'px', width: '', left: (t.side === 'before' ? r.left - 10 : r.right + 7) + 'px' });
      }
    };
    const track = (ev) => {
      live.ghost.style.left = ev.clientX + 10 + 'px';
      live.ghost.style.top = ev.clientY + 10 + 'px';
      live.target = find(ev);
      show(live.target);
    };
    // 끝에 가까이 가면 칸이 저절로 밀린다
    const autoScroll = () => {
      raf = 0;
      if (!live || !o.scroller) return;
      const r = o.scroller.getBoundingClientRect();
      const edge = 56;
      let v = 0;
      if (last.y < r.top + edge) v = -Math.ceil((r.top + edge - last.y) / 5);
      else if (last.y > r.bottom - edge) v = Math.ceil((last.y - (r.bottom - edge)) / 5);
      if (v && last.x >= r.left && last.x <= r.right) {
        const y = o.scroller.scrollTop;
        o.scroller.scrollTop = y + Math.max(-18, Math.min(18, v));
        if (o.scroller.scrollTop !== y) track({ clientX: last.x, clientY: last.y });
      }
      raf = requestAnimationFrame(autoScroll);
    };
    const move = (ev) => {
      if (!live) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
        if (!begin()) { stop(); return; }
        if (o.scroller) raf = requestAnimationFrame(autoScroll);
      }
      ev.preventDefault();
      last = { x: ev.clientX, y: ev.clientY };
      track(ev);
    };
    function stop() {
      root.removeEventListener('pointermove', move, true); root.removeEventListener('pointerup', up, true); root.removeEventListener('pointercancel', cancel, true);
      document.removeEventListener('keydown', key, true);
      if (raf) cancelAnimationFrame(raf);
      if (!live) return null;
      const was = live;
      live = null; busy = false;
      was.ghost.remove(); was.trash.remove(); was.bar.remove();
      if (was.over) was.over.classList.remove('shelf-over');
      for (const x of was.marked) x.classList.remove('shelf-moving');
      document.body.classList.remove('shelf-dragging');
      // 끌고 나서 손을 떼면 그 자리의 링크가 눌린 것으로 친다 — 한 번 막는다
      const eat = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
      root.addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => root.removeEventListener('click', eat, { capture: true }), 0);
      return was;
    }
    function cancel() { stop(); }
    const key = (ev) => { if (ev.key === 'Escape' && live) { ev.preventDefault(); ev.stopPropagation(); stop(); } };
    async function up(ev) {
      if (live) track(ev);
      const was = stop();
      if (was && !was.target && o.miss) o.miss();
      if (!was || !was.target) return;
      const t = was.target, list = was.list;
      if (t.type === 'trash') { if (!(kind === 'folder' ? await askDeleteFolder(list[0]) : await askDeleteSources(list))) return; }
      else if (t.type === 'out') moveTo(list, '');
      else if (t.type === 'folder') moveTo(list, t.id);
      else if (kind === 'folder') M.placeFolders(st(), list, t.before);
      else M.placeSources(st(), list, t.before, t.folder);
      if (o.done) o.done(t.type);
    }
    root.addEventListener('pointermove', move, true); root.addEventListener('pointerup', up, true); root.addEventListener('pointercancel', cancel, true);
    document.addEventListener('keydown', key, true);
  }

  A.shelf = { askNewFolder, askRenameFolder, askDeleteFolder, askDeleteSources, moveTo, moveMenu, drag, busy: () => busy };
})(typeof globalThis !== 'undefined' ? globalThis : this);
;
/* js/views.js */
/*
 * 밑줄 – 화면들: 홈 · 서재 · 책(글·팟캐스트·영상) 한 편 · 즐겨찾기 · 태그 · 검색 · 통계 · 가져오기 · 설정
 */
(function (root) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로
  const Mitjul = root.Mitjul;
  const { h, clear, icon, ibtn, info, toast, modal, menu, confirmBox, promptBox, autosize, download, pickFile } = Mitjul.ui;
  const U = Mitjul.util, M = Mitjul.model, S = Mitjul.srs, I = Mitjul.importers;
  const A = Mitjul.app;
  const TYPES = M.TYPES;
  // 서재의 “3권 · 5편”
  const COUNT = { book: (n) => TR`${n}권`, article: (n) => TR.c('article', '{0}편', n), podcast: (n) => TR.c('podcast', '{0}편', n), video: (n) => TR.c('video', '{0}편', n) };

  const head = (title, right, sub) => h('header.page-head', h('div', h('h1', title), sub ? h('p.page-sub', sub) : null), right ? h('div.page-tools', right) : null);
  const phead = (ic, title, tip) => h('div.panel-head', icon(ic, 20), h('h2', title), tip ? info(tip, TR`${title} 설명`) : null);
  const countOf = (srcId) => M.highlightsOf(A.store, srcId).filter((d) => !d.data.discarded).length;

  /** 책·글 타일 */
  function srcTile(doc) {
    const s = doc.data;
    const n = countOf(doc.id);
    return h('a.tile.' + s.type, { href: A.href.src(doc.id), title: s.title + (s.author ? ' — ' + s.author : '') },
      A.cover(doc.id, s), h('span.tile-title', s.title || TR('제목 없음')), s.author ? h('span.tile-author', s.author) : null, h('span.tile-count', TR`${n}개`));
  }
  const byRecent = (a, b) => (b.data.lastAt || b.data.created || 0) - (a.data.lastAt || a.data.created || 0);

  /** 카드 목록 (많으면 조금씩 더 보여 준다) */
  function cardList(docs, opts) {
    const o = opts || {};
    const wrap = h('div.cards');
    let shown = 0;
    const step = o.step || 60;
    const more = h('button.btn.more', { type: 'button', onclick: () => grow() }, TR('더 보기'));
    function grow() {
      const end = Math.min(docs.length, shown + step);
      for (let i = shown; i < end; i++) wrap.insertBefore(A.cardEl(docs[i], { showSource: o.showSource, terms: o.terms, focus: o.focus === docs[i].id }), more.isConnected ? more : null);
      shown = end;
      if (shown >= docs.length) more.remove(); else { more.textContent = TR`더 보기 (${docs.length - shown}개 남음)`; if (!more.isConnected) wrap.appendChild(more); }
    }
    grow();
    // 강조할 카드가 뒤쪽에 있으면 거기까지 한 번에 그린다
    if (o.focus) { const at = docs.findIndex((d) => d.id === o.focus); while (shown <= at && shown < docs.length) grow(); }
    return wrap;
  }

  // ── 예시 ──
  const SAMPLE = [
    { source: { type: 'book', title: TR('기억의 기술 (예시)'), author: TR('밑줄 편집부'), origin: 'sample' }, highlights: [
      { text: 'We do not remember what we read; we remember what we return to.', loc: 'Location 112', pos: 112, note: TR('되새김의 핵심. 수업 시작 5분에 써먹기'), tags: [TR('기억'), 'favorite'] },
      { text: 'Forgetting is not a failure of memory but its default setting. Each review resets the curve a little flatter.', loc: 'Location 187', pos: 187, tags: [TR('망각곡선')] },
      { text: 'A highlight is a promise to your future self. Most promises are broken because nobody asks for them again.', loc: 'Location 240', pos: 240 },
      { text: 'To make a sentence yours, hide one word and try to say it back.', loc: 'Location 301', pos: 301, tags: [TR('기억')] },
      { text: 'Connected notes are remembered together; an isolated note waits to be forgotten.', loc: 'Location 355', pos: 355, tags: [TR.c('tag', '연결')] },
    ] },
    { source: { type: 'article', title: TR('The Forgetting Curve, Revisited (예시)'), author: 'Mitjul Journal', url: 'https://example.com/forgetting-curve', site: 'example.com', origin: 'sample' }, highlights: [
      { text: 'Within an hour, roughly half of newly learned material is gone unless something brings it back.', pos: 1, tags: [TR('망각곡선')] },
      { text: 'Spacing the reviews — one day, three days, a week, a month — costs minutes and saves the hours spent relearning.', pos: 2 },
      { text: 'Testing yourself feels harder than rereading, and that difficulty is exactly what makes it work.', pos: 3, note: 'desirable difficulty' },
    ] },
    { source: { type: 'video', title: TR('How Spaced Repetition Works (예시)'), author: 'Study Channel', url: 'https://www.youtube.com/watch?v=mitjul00001', origin: 'sample' }, highlights: [
      { text: 'So the trick is not to study more. The trick is to study again, right before you would have forgotten.', loc: '1:15', pos: 75, media: { start: 75, end: 86 } },
      { text: 'Every time you pull a memory out, you put it back a little stronger.', loc: '4:02', pos: 242, media: { start: 242, end: 249 } },
    ] },
    { source: { type: 'podcast', title: TR('Learning in Public — Episode 12 (예시)'), author: 'The Classroom Pod', url: 'https://example.com/pod/12', origin: 'sample' }, highlights: [
      { text: 'When I started linking one note to another, I stopped losing ideas. The second note reminds me of the first.', loc: '12:40', pos: 760, media: { start: 760, end: 772 }, tags: [TR.c('tag', '연결')] },
    ] },
  ];
  A.addSample = () => {
    const now = A.now();
    const recs = JSON.parse(JSON.stringify(SAMPLE));
    recs.forEach((r, ri) => r.highlights.forEach((x, i) => { x.created = now - (ri * 3 + i + 1) * 86400000; }));
    const r = M.applyImport(A.store, recs, now);
    if (r.ids.length >= 6) { M.link(A.store, r.ids[0], r.ids[5], now); M.link(A.store, r.ids[4], r.ids[10], now); M.link(A.store, r.ids[10], r.ids[4], now); M.link(A.store, r.ids[1], r.ids[5], now); }
    return r;
  };
  A.removeSample = () => { let n = 0; for (const s of A.store.list('src').slice()) if (s.data.origin === 'sample') { M.deleteSource(A.store, s.id); n++; } return n; };

  // ── 홈 ──
  A.views.home = {
    title: TR('오늘'),
    render(main) {
      const st = A.store, now = A.now();
      const q = M.buildQueue(st, now);
      const stats = M.stats(st, now);
      const total = q.done + q.left;
      // 로그인하지 않았으면 인사 옆에 단추 둘만 둔다 (누르면 설정의 계정 칸이 그 탭으로 열린다)
      const join = A.canJoin() && !A.signedIn();
      main.appendChild(h('header.home-head',
        h('div', h('p.home-date', new Date(now).toLocaleDateString(A.locale(), { month: 'long', day: 'numeric', weekday: 'long' })), h('h1', A.greeting())),
        join ? h('div.home-join',
          h('button.btn', { type: 'button', onclick: () => A.account.open('in') }, TR('로그인')),
          h('button.btn.primary', { type: 'button', onclick: () => A.account.open('up') }, TR('회원가입'))) : null));

      if (!stats.highlights) {
        main.appendChild(h('section.hero.start',
          h('h2', TR('읽은 것을 잊지 않게')),
          h('p', TR('밑줄 친 문장을 모아, 잊을 만할 때 다시 봅니다')),
          h('div.start-steps',
            h('a.start-step', { href: '#/import' }, icon('kindle', 22), h('b', TR('킨들 하이라이트 가져오기'))),
            h('a.start-step', { href: '#/import' }, icon('import', 22), h('b', TR('Readwise · My Clippings 가져오기'))),
            h('button.start-step', { type: 'button', onclick: () => { A.addSample(); toast(TR('예시 카드를 넣었습니다 — 설정에서 한 번에 지울 수 있어요')); } }, icon('eye', 22), h('b', TR('예시로 둘러보기')))),
          // 웹 사이트로 들어온 사람에게: 킨들 · 기사 · 유튜브는 확장 프로그램이 있어야 한다
          h('div.start-more',
            A.ext ? null : h('a.btn', { href: '#/install' }, icon('down', 15), TR('크롬 확장 프로그램 설치')),
            h('a.btn', { href: '#/help' }, icon('help', 15), TR('도움말')))));
        return;
      }

      // 오늘의 되새김: 고리(끝낸 만큼 찬다) + 한 줄 요약 + 시작 단추 · 오른쪽에는 다음에 나올 카드
      const ring = h('div.ring' + (q.left ? '' : '.full'), { style: { '--p': String(total ? q.done / total : 0) }, role: 'img', 'aria-label': TR`${total}장 가운데 ${q.done}장 끝냄` },
        q.left ? h('b', String(q.left)) : icon('check', 30), q.left ? h('span', TR('남음')) : null);
      const ses = q.session || { n: 1, open: 1, nextAt: null };
      const waiting = !q.left && !!ses.nextAt;                                       // 이번 묶음은 끝났고 다음 묶음이 남았다
      const spare = !q.left && !ses.nextAt && (q.pool.due + q.pool.fresh) > 0;       // 오늘 몫은 다 봤지만 더 볼 카드가 있다
      const first = q.items[0];
      let preview = null;
      if (first) {
        const hl = st.data('hl', first.hl) || {};
        const src = st.data('src', hl.src) || {};
        preview = h('a.hero-preview', { href: '#/review', title: TR('되새김 시작') },
          h('span.hero-preview-label', TR('다음 카드')),
          h('span.hero-preview-src', A.cover(hl.src, src, 'small'), h('span.hero-preview-names', h('b.hero-preview-title', src.title || TR('제목 없음')), src.author ? h('span.hero-preview-author', src.author) : null)),
          h('span.hero-preview-text', first.kind === 'quiz' ? TR('퀴즈 카드') : A.snippet(hl.text || hl.note, 150)));
      }
      main.appendChild(h('section.hero' + (preview ? '' : '.solo'),
        h('div.hero-main',
          ring,
          h('div.hero-text',
            h('span.hero-label', icon('cards', 14), TR('오늘의 되새김'), ses.n > 1 ? h('span.hero-round', ses.open + ' / ' + ses.n) : null),
            h('h2', q.left ? (q.done ? TR`${q.left}장 남았어요` : TR`오늘 볼 카드 ${q.left}장`)
              : waiting ? (q.done ? TR('이번 되새김을 마쳤어요') : TR('지금은 볼 카드가 없어요'))
                : (q.done ? TR('오늘의 되새김을 마쳤어요') : TR('오늘은 볼 카드가 없어요'))),
            h('p.hero-sub', [q.done ? TR`${q.done}장 끝냄` : null, q.left && q.quizDue ? TR`퀴즈 ${q.quizDue}개` : null, waiting ? TR`다음은 ${A.clock(ses.nextAt)}` : null,
              stats.streak ? TR`${stats.streak}일째 이어 가는 중` : TR('오늘 시작하면 1일째')].filter(Boolean).join(' · ')),
            // 끝낸 뒤에는 조르지 않는다: 다음 묶음을 미리 열거나 더 보는 것은 작은 단추로만
            h('div.hero-actions',
              q.left ? h('a.btn.primary.big', { href: '#/review' }, q.done ? TR.c('go', '이어서 하기') : TR('되새김 시작'), icon('right', 16))
                : waiting ? h('button.btn.small.quiet', { type: 'button', onclick: () => { M.openNext(st, A.now()); A.go('#/review'); } }, TR('다음 것 지금 보기'))
                  : spare ? h('button.btn.small.quiet', { type: 'button', onclick: () => { M.addExtra(st, A.now(), 5); A.go('#/review'); } }, TR('5장 더 보기')) : null))),
        preview));

      // 숫자 한 줄 (칸막이로 나눈 띠)
      const stat = (href, ic, n, label) => h('a.stat', { href }, icon(ic, 17), h('span.stat-text', h('b', n), h('span', label)));
      main.appendChild(h('section.stat-row',
        stat('#/library/all', 'cards', String(stats.highlights - stats.discarded), TR('카드')),
        stat('#/library/all', 'book', String(stats.sources), TR('책 · 글')),
        stat('#/stats', 'master', String(stats.cards), TR('퀴즈')),
        stat('#/graph', 'link', String(stats.links), TR('링크')),
        stat('#/stats', 'fire', TR`${stats.streak}일`, TR('연속'))));

      // 최근에 밑줄 친 것
      const recent = st.list('src').slice().sort(byRecent).slice(0, 12);
      main.appendChild(h('section.block', h('div.block-head', h('h2', TR('최근에 밑줄 친 것')), h('a.linkish', { href: '#/library/all' }, TR('책장 모두 보기'))), h('div.grid.tiles', recent.map(srcTile))));

      // 오늘의 한 문장 (즐겨찾기나 메모가 있는 카드에서 날마다 하나)
      const pool = st.list('hl').filter((d) => !d.data.discarded && (d.data.fav || d.data.note) && d.data.text);
      if (pool.length) {
        const pick = pool.slice().sort((a, b) => U.rank(U.dayKey(now) + 'q', a.id) - U.rank(U.dayKey(now) + 'q', b.id))[0];
        const src = st.data('src', pick.data.src) || {};
        main.appendChild(h('section.block', h('div.block-head', h('h2', TR('다시 만난 한 줄'))),
          h('a.quote', { href: A.href.card(pick.id) }, A.rich.fill(h('blockquote'), pick.data.text, pick.data.fmt), h('span.quote-src', '— ' + (src.title || '') + (src.author ? ', ' + src.author : '')))));
      }
    },
  };

  // ── 서재 ──
  const SORTS = {
    shelf: [TR('놓은 순서'), M.byShelf],
    recent: [TR('최근에 밑줄 친 순'), byRecent],
    title: [TR('제목 순'), (a, b) => (a.data.title || '').localeCompare(b.data.title || '', A.locale())],
    count: [TR('카드 많은 순'), null],
    opens: [TR('많이 열어본 순'), null],
  };
  /** 책장을 보는 세 가지 방법: 밑줄이 죽 보이게(처음 값) · 표지로 · 목록으로 */
  const LIB_VIEWS = { stream: [TR.c('view', '밑줄'), 'rows', TR('밑줄이 죽 보이게 — 제목을 누르면 접힙니다')], grid: [TR('표지'), 'grid', TR('표지로 보기 — 끌어서 차례와 폴더를 바꿉니다')], list: [TR('목록'), 'list', TR('한 줄씩 목록으로 보기')] };
  // 고르는 중인지 · 무엇을 골랐는지 — 화면을 다시 그려도 남는다 (다른 칸으로 가면 비운다)
  const lib = { key: '', select: false, picked: new Set(), last: '', sig: '', drawn: 0 };
  const libHref = (type, sort, folder) => {
    const q = [];
    if (folder) q.push('folder=' + encodeURIComponent(folder));
    if (sort && sort !== 'shelf') q.push('sort=' + sort);
    return A.href.library(type) + (q.length ? '?' + q.join('&') : '');
  };
  const at = (e) => ({ getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }) });   // 마우스 자리에 메뉴를 띄울 때

  A.views.library = {
    title: (r) => (TYPES[r.params.type] ? TYPES[r.params.type].many : TR('책장')),
    render(main, params, query) {
      const st = A.store;
      const type = TYPES[params.type] ? params.type : 'all';
      const sort = SORTS[query.sort] ? query.sort : 'shelf';
      const opened = type !== 'all' && query.folder ? M.folder(st, query.folder) : null;
      const here = opened && opened.type === type ? opened : null;   // 열어 둔 폴더
      const key = type + '|' + (here ? here.id : '');
      if (lib.key !== key) { lib.key = key; lib.select = false; lib.picked.clear(); lib.last = ''; }
      const mode = LIB_VIEWS[st.meta.get('libView')] ? st.meta.get('libView') : 'stream';
      const noted = !!st.meta.get('libNoted');   // 메모가 있는 밑줄만
      if (mode !== 'grid') { lib.select = false; lib.picked.clear(); }   // 고르기 · 끌기는 표지 보기에서
      main.classList.toggle('picking', lib.select);
      const all = st.list('src');
      const counts = new Map(all.map((d) => [d.id, countOf(d.id)]));
      const opens = st.meta.get('opens') || {};
      const cmp = sort === 'count' ? (a, b) => counts.get(b.id) - counts.get(a.id) || M.byShelf(a, b)
        : sort === 'opens' ? (a, b) => (opens[b.id] || 0) - (opens[a.id] || 0) || byRecent(a, b) : SORTS[sort][1];
      const cardsOf = (id) => M.highlightsOf(st, id).filter((d) => !d.data.discarded && (!noted || d.data.note));
      const ordered = (docs) => { const list = noted ? docs.filter((d) => cardsOf(d.id).length) : docs; return sort === 'shelf' ? list : list.slice().sort(cmp); };
      // 밑줄 보기: 접어 둔 책 · 폴더 (이 기기에 기억한다)
      const fold = new Set(st.meta.get('libFold') || []);
      const saveFold = () => st.meta.set('libFold', Array.from(fold).slice(-3000));
      const sig = key + '|' + mode + '|' + sort + '|' + noted;
      const want = lib.sig === sig ? lib.drawn : 0;   // 다시 그릴 때는 아까 그려 둔 데까지 한 번에 (스크롤 자리가 그대로이게)
      lib.sig = sig; lib.drawn = 0;
      const queue = [];   // 밑줄 보기에서 아직 그리지 않은 책 (아래로 내려가면 이어서 그린다)
      let io = null;
      const shown = [];   // 지금 보이는 책·글의 id (보이는 차례대로)
      const picked = () => shown.filter((id) => lib.picked.has(id));
      const bar = h('div.pickbar', { hidden: !lib.select });

      // ── 고르기 ──
      const drawBar = () => {
        clear(bar);
        const ids = picked(), n = ids.length;
        const allOn = shown.length > 0 && n === shown.length;
        bar.appendChild(h('span.pickbar-n', n ? TR`${n}개 고름` : TR('표지를 눌러 고르세요')));
        bar.appendChild(h('button.btn.small', { type: 'button', disabled: !shown.length, onclick: () => { if (allOn) lib.picked.clear(); else for (const id of shown) lib.picked.add(id); mark(); } }, allOn ? TR('선택 풀기') : TR('전체 선택')));
        bar.appendChild(h('span.pickbar-gap'));
        bar.appendChild(h('button.btn.small', { type: 'button', disabled: !n, onclick: (e) => A.shelf.moveMenu(e.currentTarget, ids, () => lib.picked.clear()) }, icon('folder', 14), TR('폴더에 넣기')));
        bar.appendChild(h('button.btn.small.danger', { type: 'button', disabled: !n, dataset: { shelfDrop: 'trash' }, onclick: async () => { if (await A.shelf.askDeleteSources(ids)) lib.picked.clear(); } }, icon('trash', 14), TR('지우기')));
        bar.appendChild(h('button.btn.small.primary', { type: 'button', onclick: () => { lib.select = false; lib.picked.clear(); A.rerender(); } }, TR('완료')));
      };
      const mark = () => { for (const el of main.querySelectorAll('[data-shelf-item="src"]')) el.classList.toggle('picked', lib.picked.has(el.dataset.id)); drawBar(); };
      const toggle = (id, range) => {
        const a = range && lib.last ? shown.indexOf(lib.last) : -1, b = shown.indexOf(id);
        if (a >= 0 && b >= 0 && a !== b) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) lib.picked.add(shown[i]);   // Shift 를 누른 채 누르면 그 사이를 모두
        else if (lib.picked.has(id)) lib.picked.delete(id);
        else lib.picked.add(id);
        lib.last = id;
        mark();
      };

      // ── 메뉴 ──
      const tileMenu = (anchor, id) => {
        if (!st.has('src', id)) return;
        const ids = lib.select && lib.picked.has(id) && lib.picked.size > 1 ? picked() : [id];
        const one = ids.length === 1;
        menu(anchor, [
          one ? null : { note: TR`${ids.length}개 고름` },
          one ? { label: TR('열기'), icon: 'arrow', run: () => A.go(A.href.src(id)) } : null,
          { label: TR('폴더에 넣기…'), icon: 'folder', run: () => A.shelf.moveMenu(anchor, ids, () => lib.picked.clear()) },
          ids.some((x) => M.folderOf(st, x)) ? { label: TR('폴더 밖으로 꺼내기'), icon: 'out', run: () => { A.shelf.moveTo(ids, ''); lib.picked.clear(); } } : null,
          one ? { label: TR('정보 고치기'), icon: 'edit', run: () => editSource(id) } : null,
          { sep: true },
          { label: TR('지우기'), icon: 'trash', danger: true, run: async () => { if (await A.shelf.askDeleteSources(ids)) lib.picked.clear(); } },
        ]);
      };
      const folderMenu = (anchor, f) => menu(anchor, [
        { label: TR('열기'), icon: 'arrow', run: () => A.go(libHref(f.type, sort, f.id)) },
        { label: TR('이름 바꾸기'), icon: 'edit', run: () => A.shelf.askRenameFolder(f.id) },
        { sep: true },
        { label: TR('폴더 지우기'), icon: 'trash', danger: true, run: async () => { if ((await A.shelf.askDeleteFolder(f.id)) && here && here.id === f.id) A.go(libHref(f.type, sort)); } },
      ]);
      const moreBtn = (open) => h('button.tile-more', { type: 'button', title: TR('더 보기'), 'aria-label': TR('더 보기'), onclick: (e) => { e.preventDefault(); e.stopPropagation(); open(e.currentTarget); } }, icon('more', 16));
      const dragHint = () => { if (sort !== 'shelf') toast(TR('차례를 바꾸려면 ‘놓은 순서’ 로 보세요')); };

      // ── 타일 ──
      const tile = (doc) => {
        const s = doc.data;
        shown.push(doc.id);
        const el = h('a.tile.' + s.type + (lib.picked.has(doc.id) ? '.picked' : ''), { href: A.href.src(doc.id), title: s.title + (s.author ? ' — ' + s.author : ''), dataset: { shelfItem: 'src', id: doc.id } },
          A.cover(doc.id, s), h('span.tile-title', s.title || TR('제목 없음')), s.author ? h('span.tile-author', s.author) : null, h('span.tile-count', TR`${counts.get(doc.id) || 0}개`));
        el.setAttribute('draggable', 'false');
        const cover = el.querySelector('.cover');
        cover.appendChild(h('span.tile-check', { 'aria-hidden': 'true' }, icon('check', 13)));
        cover.appendChild(moreBtn((btn) => tileMenu(btn, doc.id)));
        el.addEventListener('click', (e) => { if (!lib.select) return; e.preventDefault(); toggle(doc.id, e.shiftKey); });
        el.addEventListener('contextmenu', (e) => { e.preventDefault(); tileMenu(at(e), doc.id); });
        el.addEventListener('dragstart', (e) => e.preventDefault());
        el.addEventListener('pointerdown', (e) => {
          if (e.target.closest('.tile-more')) return;
          A.shelf.drag(e, { kind: 'src', el, axis: 'x', scroller: main, ids: () => (lib.select && lib.picked.has(doc.id) ? picked() : [doc.id]), done: () => lib.picked.clear(), miss: dragHint });
        });
        return el;
      };
      const folderTile = (f) => {
        const el = h('a.fold.' + f.type, { href: libHref(f.type, sort, f.id), title: f.name, dataset: { shelfItem: 'folder', shelfDrop: 'folder', id: f.id, type: f.type } },
          h('span.fold-pile' + (f.items.length ? '' : '.none'), f.items.length ? f.items.slice(0, 3).map((d) => A.cover(d.id, d.data, 'mini')) : icon('folder', 20)),
          h('span.fold-text', h('span.fold-name', f.name), h('span.fold-n', COUNT[f.type](f.items.length))),
          moreBtn((btn) => folderMenu(btn, f)));
        el.setAttribute('draggable', 'false');
        el.addEventListener('contextmenu', (e) => { e.preventDefault(); folderMenu(at(e), f); });
        el.addEventListener('dragstart', (e) => e.preventDefault());
        el.addEventListener('pointerdown', (e) => { if (e.target.closest('.tile-more')) return; A.shelf.drag(e, { kind: 'folder', el, axis: 'x', scroller: main, ids: [f.id] }); });
        return el;
      };
      const tileGrid = (k, docs, folderId) => h('div.grid.tiles.' + k, { dataset: { shelfList: 'src', type: k, folder: folderId || '', order: sort === 'shelf' ? '1' : '0' } }, docs.map(tile));

      // ── 밑줄 보기: 표지와 제목은 작게, 그 아래로 밑줄이 죽 이어진다 (제목을 누르면 접힌다) ──
      const srcBlock = (doc) => {
        const s = doc.data;
        shown.push(doc.id);
        const sec = h('section.st-src', { dataset: { id: doc.id } });
        const draw = () => {
          clear(sec);
          const cards = cardsOf(doc.id), shut = fold.has(doc.id);
          sec.classList.toggle('shut', shut);
          sec.appendChild(h('div.st-head',
            h('button.st-fold', { type: 'button', 'aria-expanded': String(!shut), title: shut ? TR('펼치기') : TR('접기'), onclick: () => { if (shut) fold.delete(doc.id); else fold.add(doc.id); saveFold(); draw(); } },
              icon(shut ? 'right' : 'down', 14), A.cover(doc.id, s, 'mini'), h('span.st-title', s.title || TR('제목 없음')), s.author ? h('span.st-author', s.author) : null, h('span.st-n', String(cards.length))),
            h('a.st-open', { href: A.href.src(doc.id), title: TR('이것만 따로 보기'), 'aria-label': TR('이것만 따로 보기') }, icon('arrow', 14)),
            ibtn('more', TR('더 보기'), (e) => tileMenu(e.currentTarget, doc.id), 'st-more')));
          if (!shut) sec.appendChild(cards.length ? h('div.cards.st-cards', cards.map((d) => A.cardEl(d, {}))) : h('p.st-none', TR('보여 줄 카드가 없습니다')));
        };
        draw();
        return sec;
      };
      const stream = (docs) => { const box = h('div.stream'); for (const d of docs) queue.push({ box, doc: d }); return box; };
      const folderBlock = (f) => {
        const fkey = 'f:' + f.id, shut = fold.has(fkey), items = ordered(f.items);
        const sec = h('section.st-folder' + (shut ? '.shut' : ''),
          h('div.st-head.folder',
            h('button.st-fold', { type: 'button', 'aria-expanded': String(!shut), title: shut ? TR('펼치기') : TR('접기'), onclick: () => { if (shut) fold.delete(fkey); else fold.add(fkey); saveFold(); A.rerender(); } },
              icon(shut ? 'right' : 'down', 14), icon('folder', 17), h('span.st-title', f.name), h('span.st-n', COUNT[f.type](items.length))),
            h('a.st-open', { href: libHref(f.type, sort, f.id), title: TR('이 폴더만 따로 보기'), 'aria-label': TR('이 폴더만 따로 보기') }, icon('arrow', 14)),
            ibtn('more', TR('더 보기'), (e) => folderMenu(e.currentTarget, f), 'st-more')));
        if (!shut) sec.appendChild(items.length ? stream(items) : h('p.st-none', TR('이 폴더는 비어 있습니다')));
        return sec;
      };
      const sentinel = h('div.st-sentinel');
      const pump = (srcMin) => {
        let n = 0, c = 0;
        while (queue.length && (n < srcMin || c < 36)) { const q = queue.shift(); q.box.appendChild(srcBlock(q.doc)); n++; c += fold.has(q.doc.id) ? 1 : 1 + Math.min(30, cardsOf(q.doc.id).length); }
        lib.drawn += n;
        if (!queue.length) { sentinel.remove(); if (io) { io.disconnect(); io = null; } }
      };
      /** 화면을 다 놓은 뒤에 부른다: 밑줄 보기를 그리기 시작하고, 떠날 때 치울 것을 돌려준다 */
      const finish = () => {
        drawBar();
        if (queue.length) {
          main.appendChild(sentinel);
          pump(want);
          if (queue.length && root.IntersectionObserver) {
            const near = () => sentinel.isConnected && sentinel.getBoundingClientRect().top < main.getBoundingClientRect().bottom + 900;
            io = new IntersectionObserver(() => { let guard = 0; while (queue.length && near() && guard++ < 200) pump(0); }, { root: main, rootMargin: '900px' });
            io.observe(sentinel);
          } else while (queue.length) pump(1e9);
        }
        return () => { if (io) io.disconnect(); };
      };

      // ── 목록 보기: 한 줄에 하나 ──
      const row = (doc) => {
        const s = doc.data;
        shown.push(doc.id);
        const el = h('a.lrow', { href: A.href.src(doc.id), title: s.title || '' }, A.cover(doc.id, s, 'mini'),
          h('span.lrow-main', h('span.lrow-title', s.title || TR('제목 없음')), s.author ? h('span.lrow-author', s.author) : null),
          h('span.lrow-n', TR`${counts.get(doc.id) || 0}개`), h('span.lrow-when', s.lastAt ? U.fmtDate(s.lastAt) : ''),
          ibtn('more', TR('더 보기'), (e) => { e.preventDefault(); tileMenu(e.currentTarget, doc.id); }, 'st-more'));
        el.addEventListener('contextmenu', (e) => { e.preventDefault(); tileMenu(at(e), doc.id); });
        return el;
      };
      const folderRow = (f) => h('a.lrow.folder', { href: libHref(f.type, sort, f.id), title: f.name }, h('span.lrow-ic', icon('folder', 19)),
        h('span.lrow-main', h('span.lrow-title', f.name)), h('span.lrow-n', COUNT[f.type](f.items.length)), h('span.lrow-when'),
        ibtn('more', TR('더 보기'), (e) => { e.preventDefault(); folderMenu(e.currentTarget, f); }, 'st-more'));
      /** 책 · 글 묶음을 지금 고른 보기로 */
      const listing = (k, docs, folderId) => (mode === 'grid' ? tileGrid(k, docs, folderId) : mode === 'list' ? h('div.lrows', docs.map(row)) : stream(docs));
      const viewSeg = h('div.viewseg', { role: 'group', 'aria-label': TR('보기 방법') }, Object.keys(LIB_VIEWS).map((k) =>
        h('button.viewseg-b' + (mode === k ? '.on' : ''), { type: 'button', title: LIB_VIEWS[k][2], 'aria-pressed': String(mode === k), onclick: () => { st.meta.set('libView', k); A.rerender(); } }, icon(LIB_VIEWS[k][1], 15), h('span', LIB_VIEWS[k][0]))));
      const chip = (label, on, run, ic, tip) => h('button.chip-toggle' + (on ? '.on' : ''), { type: 'button', 'aria-pressed': String(!!on), title: tip || '', onclick: run }, ic ? icon(ic, 14) : null, h('span', label));
      /** 보기 줄 아래의 거르기 · 접기 단추들. ids: 이 화면의 책 · 글 */
      const filters = (ids) => {
        const allShut = ids.length > 0 && ids.every((x) => fold.has(x));
        return h('div.lib-filters',
          chip(TR('메모 있는 것만'), noted, () => { st.meta.set('libNoted', !noted); A.rerender(); }, 'note', TR('메모를 적어 둔 밑줄만 봅니다')),
          A.capChip ? A.capChip(type === 'all' ? '' : type) : null,
          mode === 'stream' && ids.length > 1 ? h('button.btn.small.quiet.lib-foldall', { type: 'button', title: allShut ? TR('모두 펴기') : TR('모두 접기'), 'aria-label': allShut ? TR('모두 펴기') : TR('모두 접기'), onclick: () => { for (const x of ids) { if (allShut) fold.delete(x); else fold.add(x); } saveFold(); A.rerender(); } }, icon(allShut ? 'unfold' : 'fold', 14), h('span', allShut ? TR('모두 펴기') : TR('모두 접기'))) : null);
      };

      // ── 머리 ──
      const sel = h('select.select', { 'aria-label': TR('차례'), onchange: () => A.go(libHref(type, sel.value, here ? here.id : '')) }, Object.keys(SORTS).map((k) => h('option', { value: k, selected: sort === k }, SORTS[k][0])));
      const pickBtn = mode !== 'grid' ? null : h('button.btn' + (lib.select ? '.on' : ''), { type: 'button', 'aria-pressed': String(lib.select), onclick: () => { lib.select = !lib.select; lib.picked.clear(); lib.last = ''; A.rerender(); } }, icon('select', 15), TR('선택'));
      const newFolder = (k) => A.shelf.askNewFolder(k);

      if (here) {
        // 폴더 안 — 위의 "‹ 책" 에 끌어다 놓으면 폴더 밖으로 나온다
        const items = ordered((M.shelf(st, type).folders.find((f) => f.id === here.id) || { items: [] }).items);
        main.appendChild(h('a.crumb', { href: libHref(type, sort), dataset: { shelfDrop: 'out', type } }, icon('left', 14), TYPES[type].many, h('span.crumb-drop', TR('여기에 놓으면 폴더 밖으로'))));
        main.appendChild(head(h('span.fold-title', icon('folder', 22), here.name), [viewSeg, sel, items.length ? pickBtn : null, ibtn('more', TR('더 보기'), (e) => folderMenu(e.currentTarget, here))], COUNT[type](items.length)));
        main.appendChild(filters(items.map((d) => d.id)));
        main.appendChild(bar);
        if (!items.length) main.appendChild(A.empty(TR('이 폴더는 비어 있습니다'), TR('표지를 폴더로 끌어다 놓거나, ‘선택’ 으로 골라 ‘폴더에 넣기’ 를 누르세요.'), [h('a.btn', { href: libHref(type, sort) }, icon('left', 14), TYPES[type].many)]));
        else main.appendChild(h('section.block.first', listing(type, items, here.id)));
        return finish();
      }

      const tabs = h('div.seg', [['all', TR('전체')]].concat(Object.keys(TYPES).map((k) => [k, TYPES[k].many])).map(([k, label]) =>
        h('a.seg-item' + (type === k ? '.on' : ''), { href: libHref(k, sort) }, label, h('span.seg-n', String(k === 'all' ? all.length : all.filter((d) => d.data.type === k).length)))));
      main.appendChild(head(type === 'all' ? TR('책장') : TYPES[type].many, [
        viewSeg, sel, all.length ? pickBtn : null,
        type !== 'all' ? h('button.btn', { type: 'button', onclick: () => newFolder(type) }, icon('folderplus', 15), TR('새 폴더')) : null,
        h('a.btn', { href: '#/import' }, icon('plus', 15), TR('더하기')),
      ]));
      // 종류 탭과 거르기 단추를 한 줄에 놓는다 — 그 아래의 표지 · 밑줄이 한 줄 위에서 시작한다
      main.appendChild(h('div.lib-bar' + (type === 'podcast' || type === 'video' ? '.tight' : ''), tabs, filters(all.filter((d) => type === 'all' || d.data.type === type).map((d) => d.id))));
      main.appendChild(bar);
      if (!all.length && !M.folders(st).length) { main.appendChild(A.empty(TR('책장이 비어 있습니다'), null, [h('a.btn.primary', { href: '#/import' }, TR('가져오기'))])); return; }
      const section = (k) => {
        const sh = M.shelf(st, k);
        const total = sh.loose.length + sh.folders.reduce((n, f) => n + f.items.length, 0);
        if (!total && !sh.folders.length) return null;
        const typeHead = type === 'all' ? h('div.block-head', h('h2', TYPES[k].many), h('span.block-tools', h('span.block-n', COUNT[k](total)), ibtn('folderplus', TR`${TYPES[k].many} 폴더 만들기`, () => newFolder(k)))) : null;
        if (mode === 'stream') return h('section.block.st-block', typeHead, sh.folders.map(folderBlock), stream(ordered(sh.loose)));
        if (mode === 'list') return h('section.block', typeHead, h('div.lrows', sh.folders.map(folderRow), ordered(sh.loose).map(row)));
        return h('section.block',
          typeHead,
          sh.folders.length ? h('div.grid.folds', { dataset: { shelfList: 'folder', type: k, order: '1' } }, sh.folders.map(folderTile)) : null,
          sh.loose.length ? tileGrid(k, ordered(sh.loose), '') : (total ? h('p.shelf-note', TR('모두 폴더 안에 있습니다')) : h('p.shelf-note', TR('폴더가 비어 있습니다'))));
      };
      if (type === 'all') for (const k of Object.keys(TYPES)) { const s = section(k); if (s) main.appendChild(s); }
      else main.appendChild(section(type) || A.empty(TR`아직 ${TYPES[type].word} 하이라이트가 없습니다`));
      return finish();
    },
  };

  // ── 책·글 한 편 ──
  function sourceView(main, id, focusId) {
    const st = A.store;
    const s = st.data('src', id);
    if (!s) { main.appendChild(A.empty(TR('찾을 수 없습니다'), TR('지워졌거나 아직 이 기기에 오지 않았습니다.'), [h('a.btn', { href: '#/library/all' }, TR('책장으로'))])); return; }
    const all = M.highlightsOf(st, id);
    const live = all.filter((d) => !d.data.discarded), gone = all.length - live.length;
    const ui = sourceView.ui[id] || (sourceView.ui[id] = { showGone: false, sort: 'pos', q: '' });
    if (focusId && st.data('hl', focusId) && st.data('hl', focusId).discarded) ui.showGone = true;
    const kind = TYPES[s.type] || TYPES.book;
    const freq = s.freq || 'normal';
    const FREQ_LABEL = { often: TR('자주'), normal: TR('보통'), rare: TR('드물게'), never: TR('되새기지 않음') };
    const kindle = !s.url && s.asin ? A.kindleLink(s) : null;   // 컴퓨터: 크롬의 킨들 웹 리더 · 전화기: 킨들 앱 · 아마존이 웹에서 안 열어 주는 책: 킨들 앱
    const kindleTip = !kindle ? '' : kindle.forced ? TR('아마존이 이 책을 웹에서 열어 주지 않아 킨들 앱으로 넘깁니다')
      : kindle.mode === 'app' ? TR('킨들 앱에서 이 책을 엽니다') : TR('크롬의 새 탭에서 이 책을 엽니다 (킨들 웹 리더)');
    // 눌렀을 때: 그냥 누르면 A.openKindle 이 맡는다. ⌘·Ctrl·Shift 를 누른 채라면 브라우저가 하던 대로(새 탭·새 창) 둔다
    const kindleClick = (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return; e.preventDefault(); A.openKindle(id); };
    const url = U.webUrl(s.url) || (kindle ? kindle.url : '');   // 저장된 주소는 웹 주소일 때만 링크로 만든다

    main.appendChild(h('a.crumb', { href: A.href.library(s.type) }, icon('left', 14), kind.label));
    main.appendChild(h('header.src-head', A.cover(id, s, 'big'),
      h('div.src-info',
        h('h1', s.title || TR('제목 없음')),
        s.author ? h('p.src-author', s.author) : null,
        h('p.src-meta', [kind.label, TR`${live.length}개 하이라이트`, s.lastAt ? TR`마지막 ${U.fmtDate(s.lastAt)}` : null, s.site || null, kindle && kindle.appOnly ? TR('킨들 앱에서만 열림') : null].filter(Boolean).join(' · ')),
        h('div.src-actions',
          url ? h('a.btn', Object.assign({ href: url }, /^https?:/i.test(url) ? { target: '_blank', rel: 'noopener' } : {},
            kindle ? { title: kindleTip, onclick: kindleClick } : {}),
            icon('external', 15), kindle ? TR('킨들에서 열기') : TR('원문 열기')) : null,
          h('button.btn', { type: 'button', title: TR('되새김 간격'), onclick: (e) => menu(e.currentTarget, [
            { note: TR('되새김에 얼마나 자주 나올지') },
            ...Object.keys(FREQ_LABEL).map((k) => ({ label: FREQ_LABEL[k] + (k === 'often' ? TR(' (간격 절반)') : k === 'rare' ? TR(' (간격 2배)') : ''), checked: freq === k, run: () => M.setSourceFreq(st, id, k) })),
          ]) }, icon('freq', 15), TR`간격: ${FREQ_LABEL[freq]}`),
          h('button.btn', { type: 'button', onclick: () => addManual(s, id) }, icon('plus', 15), TR('하이라이트 더하기')),
          ibtn('more', TR('더 보기'), (e) => menu(e.currentTarget, [
            { label: TR('제목 · 지은이 고치기'), icon: 'edit', run: () => editSource(id) },
            kindle && kindle.appOnly ? { label: TR('크롬에서 열어 보기 (킨들 웹 리더)'), icon: 'external', run: () => { A.openKindle(id, null, { web: true }); } } : null,
            // 확장 프로그램이 아마존의 막다른 화면을 스스로 알아채지 못했을 때 손으로 남기는 표식 (확장 프로그램 없이 웹에서 쓸 때도)
            kindle && !kindle.appOnly ? { label: TR('웹에서 안 열리는 책으로 표시 (킨들 앱으로 열기)'), icon: 'book', run: () => {
              M.setAppOnly(st, id, true);
              toast(TR('표시했습니다 — 이 책의 “킨들에서 열기”는 이제 킨들 앱으로 넘깁니다'), { action: { label: TR('되돌리기'), run: () => M.setAppOnly(st, id, false) } });
            } } : null,
            { label: TR('마크다운으로 내보내기'), icon: 'export', run: () => download(U.safeName(s.title).slice(0, 60) + '.md', M.toMarkdown(st, [id]), 'text/markdown;charset=utf-8') },
            { sep: true },
            { label: TR`이 ${kind.word} 통째로 지우기`, icon: 'trash', danger: true, run: async () => {
              if (!(await confirmBox(TR`“${s.title}” 와 그 안의 카드 ${all.length}장을 모두 지울까요? 퀴즈와 링크도 함께 사라지고 되돌릴 수 없습니다.`, TR('모두 지우기'), true))) return;
              M.deleteSource(st, id); toast(TR('지웠습니다')); A.go(A.href.library(s.type));
            } },
          ]))))));

    const search = h('input.input.inline', { type: 'search', placeholder: TR('이 안에서 찾기'), value: ui.q, 'aria-label': TR('이 안에서 찾기') });
    search.addEventListener('input', U.debounce(() => { ui.q = search.value; drawList(); }, 100));
    const sortSel = h('select.select', { 'aria-label': TR('차례'), onchange: () => { ui.sort = sortSel.value; drawList(); } }, h('option', { value: 'pos', selected: ui.sort === 'pos' }, s.type === 'book' ? TR('책 순서대로') : TR('차례대로')), h('option', { value: 'new', selected: ui.sort === 'new' }, TR('최근에 그은 순')));
    main.appendChild(h('div.list-tools', search, sortSel, A.capChip(s.type), gone ? h('label.check', h('input', { type: 'checkbox', checked: ui.showGone, onchange: (e) => { ui.showGone = e.target.checked; drawList(); } }), TR`그만 보는 카드 ${gone}장도 보기`) : null));
    const listBox = h('div');
    main.appendChild(listBox);
    function drawList() {
      clear(listBox);
      let docs = (ui.showGone ? all : live).slice();
      const terms = U.normText(ui.q).toLowerCase().split(' ').filter(Boolean);
      if (terms.length) docs = docs.filter((d) => { const t = (d.data.text + '\n' + (d.data.note || '') + '\n' + (d.data.tags || []).map((x) => '#' + x).join(' ')).toLowerCase(); return terms.every((x) => t.includes(x)); });
      if (ui.sort === 'new') docs.sort((a, b) => (b.data.created || 0) - (a.data.created || 0));
      if (!docs.length) { listBox.appendChild(A.empty(terms.length ? TR('찾는 카드가 없습니다') : TR('아직 하이라이트가 없습니다'))); return; }
      listBox.appendChild(cardList(docs, { terms, focus: focusId }));
    }
    drawList();
    if (focusId) setTimeout(() => { const el = main.querySelector('.card[data-id="' + CSS.escape(focusId) + '"]'); if (el) el.scrollIntoView({ block: 'center' }); }, 0);
  }
  sourceView.ui = {};
  A.views.source = { title: (r) => (A.store.data('src', r.params.id) || {}).title || TR('책장'), render(main, params) { sourceView(main, params.id, null); } };

  // 카드 상세: 그 책 페이지 위에 창을 띄운다
  A.views.card = {
    title: (r) => { const hl = A.store.data('hl', r.params.id); return hl ? A.snippet(hl.text || hl.note, 30) : TR.c('one', '카드'); },
    render(main, params) {
      const hl = A.store.data('hl', params.id);
      if (!hl) { main.appendChild(A.empty(TR('카드를 찾을 수 없습니다'), TR('지워졌거나 아직 이 기기에 오지 않았습니다.'), [h('a.btn', { href: '#/' }, TR('오늘로'))])); return null; }
      sourceView(main, hl.src, params.id);
      let leaving = false;
      const m = A.openCardModal(params.id, { onClose: () => { if (!leaving) { leaving = true; A.go(A.href.src(hl.src)); } } });
      return () => { leaving = true; if (m) m.close(); };
    },
  };

  function editSource(id) {
    const s = A.store.data('src', id);
    if (!s) return;
    const title = h('input.input', { type: 'text', value: s.title || '', 'aria-label': TR('제목'), autofocus: true });
    const author = h('input.input', { type: 'text', value: s.author || '', 'aria-label': TR('지은이') });
    const cover = h('input.input', { type: 'url', value: s.cover || '', placeholder: 'https://…', 'aria-label': TR('표지 그림 주소') });
    const type = h('select.select', { 'aria-label': TR('종류') }, Object.keys(TYPES).map((k) => h('option', { value: k, selected: s.type === k }, TYPES[k].label)));
    const m = modal({ title: TR('정보 고치기'), cls: 'small', body: h('div.form', h('label', TR('제목'), title), h('label', TR('지은이'), author), h('label', TR('종류'), type), h('label', TR('표지 그림 주소'), cover)),
      footer: [h('button.btn', { type: 'button', onclick: () => m.close() }, TR('취소')), h('button.btn.primary', { type: 'button', onclick: () => {
        const next = Object.assign({}, s, { title: U.normText(title.value) || s.title, author: U.normText(author.value), type: type.value });
        if (cover.value.trim()) next.cover = cover.value.trim(); else delete next.cover;
        A.store.put('src', id, next); m.close();
      } }, TR('저장'))] });
  }

  /** 하이라이트 직접 더하기 (src 가 없으면 새 책·글을 만든다) */
  function addManual(src, srcId) {
    const type = h('select.select', { 'aria-label': TR('종류') }, Object.keys(TYPES).map((k) => h('option', { value: k }, TYPES[k].label)));
    const title = h('input.input', { type: 'text', placeholder: TR('제목'), 'aria-label': TR('제목'), list: 'src-titles' });
    const author = h('input.input', { type: 'text', placeholder: TR('지은이 (없어도 됩니다)'), 'aria-label': TR('지은이') });
    const text = autosize(h('textarea.input.serif', { rows: 4, placeholder: TR('기억하고 싶은 문장'), 'aria-label': TR('문장'), autofocus: !!src }));
    const note = autosize(h('textarea.input', { rows: 2, placeholder: TR('메모 (없어도 됩니다)'), 'aria-label': TR('메모') }));
    const loc = h('input.input', { type: 'text', placeholder: TR('쪽수 (없어도 됩니다)'), 'aria-label': TR('쪽수'), inputmode: 'numeric' });
    const titles = h('datalist', { id: 'src-titles' }, A.store.list('src').slice(0, 300).map((d) => h('option', { value: d.data.title })));
    const form = h('div.form', src ? h('p.form-src', A.cover(srcId, src, 'mini'), src.title) : [h('label', TR('종류'), type), h('label', TR('제목'), title, titles), h('label', TR('지은이'), author)], h('label', TR('문장'), text), h('label', TR('메모'), note), (src ? src.type : 'book') === 'book' || !src ? h('label', TR('쪽수'), loc) : null);
    if (!src) title.addEventListener('change', () => { const hit = A.store.list('src').find((d) => d.data.title === title.value); if (hit) { type.value = hit.data.type; author.value = hit.data.author || ''; } });
    const m = modal({ title: TR('하이라이트 더하기'), body: form, footer: [h('button.btn', { type: 'button', onclick: () => m.close() }, TR('취소')), h('button.btn.primary', { type: 'button', onclick: () => {
      const t = text.value.trim();
      if (!t) { toast(TR('문장을 적어 주세요'), { error: true }); text.focus(); return; }
      let source;
      if (src) source = Object.assign({ id: srcId }, src);
      else {
        if (!U.normText(title.value)) { toast(TR('제목을 적어 주세요'), { error: true }); title.focus(); return; }
        const hit = A.store.list('src').find((d) => d.data.title === U.normText(title.value) && d.data.type === type.value);
        source = hit ? Object.assign({ id: hit.id }, hit.data) : { type: type.value, title: title.value, author: author.value, origin: 'manual' };
      }
      const page = Number(String(loc.value).replace(/[^\d]/g, '')) || 0;
      const r = M.addHighlight(A.store, source, { text: t, note: note.value.trim(), loc: page ? 'Page ' + page : '', pos: page || (M.highlightsOf(A.store, srcId || '').length + 1), created: A.now() }, A.now());
      m.close();
      toast(r.added ? TR('카드를 더했습니다') : TR('이미 있는 문장입니다'));
      if (!src) A.go(A.href.src(r.srcId));
    } }, TR('더하기'))] });
    if (!src) setTimeout(() => title.focus(), 20);
  }
  A.addManual = addManual;

  // ── 즐겨찾기 · 태그 ──
  A.views.favorites = {
    title: TR('아끼는 문장'),
    render(main) {
      const docs = A.store.list('hl').filter((d) => d.data.fav && !d.data.discarded).sort((a, b) => (b.data.created || 0) - (a.data.created || 0));
      main.appendChild(head(TR('아끼는 문장'), null, docs.length ? TR`${docs.length}장` : null));
      main.appendChild(docs.length ? cardList(docs, { showSource: true }) : A.empty(TR('아직 아끼는 문장이 없습니다'), TR('카드의 하트를 눌러 보세요')));
    },
  };
  A.views.tags = {
    title: TR('태그'),
    render(main) {
      const tags = M.tagList(A.store);
      main.appendChild(head(TR('태그'), null, tags.length ? TR`${tags.length}개` : null));
      if (!tags.length) { main.appendChild(A.empty(TR('아직 태그가 없습니다'))); return; }
      main.appendChild(h('div.tag-cloud', tags.map((t) => h('span.tag.big',
        h('a', { href: A.href.tag(t.tag) }, '#' + t.tag, h('span.tag-n', String(t.count))),
        ibtn('more', TR('태그 고치기'), (e) => menu(e.currentTarget, [
          { label: TR('이름 바꾸기'), icon: 'edit', run: async () => { const v = await promptBox(TR('태그 이름 바꾸기'), t.tag, TR('새 이름')); if (v && U.normText(v) && U.normText(v) !== t.tag) { const n = M.renameTag(A.store, t.tag, v); toast(TR`카드 ${n}장의 태그를 바꿨습니다`); } } },
          { label: TR('이 태그 없애기'), icon: 'trash', danger: true, run: async () => { if (await confirmBox(TR`“#${t.tag}” 태그를 카드 ${t.count}장에서 뗄까요? 카드는 그대로 남습니다.`, TR('없애기'), true)) M.renameTag(A.store, t.tag, ''); } },
        ]))))));
    },
  };
  A.views.tag = {
    title: (r) => '#' + r.params.name,
    render(main, params) {
      const name = params.name.toLowerCase();
      const docs = A.store.list('hl').filter((d) => !d.data.discarded && (d.data.tags || []).some((t) => t.toLowerCase() === name)).sort((a, b) => (b.data.created || 0) - (a.data.created || 0));
      main.appendChild(h('a.crumb', { href: '#/tags' }, icon('left', 14), TR('태그')));
      main.appendChild(head('#' + params.name, null, TR`${docs.length}장`));
      main.appendChild(docs.length ? cardList(docs, { showSource: true }) : A.empty(TR('이 태그를 단 카드가 없습니다')));
    },
  };

  // ── 검색 ──
  A.views.search = {
    title: TR('검색'),
    render(main, params, query) {
      const q = (query.q || '').trim();
      main.appendChild(head(q ? TR`“${q}” 검색` : TR('검색')));
      if (!q) { main.appendChild(A.empty(TR('무엇을 찾을까요'), TR('문장 · 메모 · #태그 · 책 제목'))); return; }
      const r = M.search(A.store, q, 300);
      const terms = U.normText(q).toLowerCase().split(' ').filter(Boolean);
      if (r.sources.length) main.appendChild(h('section.block', h('div.block-head', h('h2', TR('책 · 글')), h('span.block-n', String(r.sources.length))), h('div.grid.tiles', r.sources.slice(0, 12).map(srcTile))));
      main.appendChild(h('section.block', h('div.block-head', h('h2', TR('카드')), h('span.block-n', String(r.total || 0))),
        r.highlights.length ? cardList(r.highlights, { showSource: true, terms }) : A.empty(TR('찾는 카드가 없습니다'))));
    },
  };

  // ── 통계 ──
  A.views.stats = {
    title: TR('발자취'),
    render(main) {
      const st = A.store, now = A.now();
      const s = M.stats(st, now);
      main.appendChild(head(TR('발자취')));
      const tile = (n, label, sub) => h('div.stat-tile', h('b', String(n)), h('span', label), sub ? h('small', sub) : null);
      main.appendChild(h('section.stat-grid',
        tile(s.highlights - s.discarded, TR('카드'), s.discarded ? TR`그만 보는 카드 ${s.discarded}` : null), tile(s.sources, TR('책 · 글 · 방송'), TR`책 ${s.byType.book} · 글 ${s.byType.article} · 팟캐스트 ${s.byType.podcast} · 영상 ${s.byType.video}`),
        tile(s.cards, TR('퀴즈'), s.quizDue ? TR`오늘 ${s.quizDue}개` : null), tile(s.links, TR('링크'), s.boards ? TR`캔버스 ${s.boards}` : null),
        tile(TR`${s.streak}일`, TR('이어 온 날'), TR`모두 ${s.days}일`), tile(s.reviews, TR('되새긴 카드'), s.quiz ? TR`퀴즈 정답률 ${Math.round((s.ok / s.quiz) * 100)}%` : null),
        tile(s.cards ? Math.round(s.retention * 100) + '%' : '–', TR('기억률'), TR('추정')), tile(s.mature, TR('자리 잡은 퀴즈'), TR('간격 3주 이상'))));

      // 지난 18주
      const weeks = 18;
      const today = U.dayKey(now);
      const dow = new Date(U.dayKeyToMs(today)).getDay();
      const startKey = U.addDays(today, -(weeks - 1) * 7 - dow);
      const heat = h('div.heat', { role: 'img', 'aria-label': TR`지난 ${weeks}주 동안 날마다 되새긴 카드 수` });
      let max = 1;
      const vals = [];
      for (let i = 0; i < weeks * 7; i++) { const k = U.addDays(startKey, i); const d = st.data('day', k); const n = d && d.ids ? d.ids.length : 0; vals.push([k, n]); if (n > max) max = n; }
      for (const [k, n] of vals) heat.appendChild(h('span.heat-cell' + (k > today ? '.future' : '') + (n ? '.l' + Math.min(4, Math.ceil((n / max) * 4)) : ''), { title: TR`${k} · ${n}장` }));
      main.appendChild(h('section.block', h('div.block-head', h('h2', TR('날마다 되새긴 카드')), h('span.block-n', TR`지난 ${weeks}주`)), heat,
        h('div.heat-legend', TR('적음'), h('span.heat-cell'), h('span.heat-cell.l1'), h('span.heat-cell.l2'), h('span.heat-cell.l3'), h('span.heat-cell.l4'), TR('많음'))));

      // 앞으로 2주
      const end = U.endOfDay(now);
      const days = Array.from({ length: 14 }, () => ({ quiz: 0, hl: 0 }));
      for (const r of st.list('rv')) {
        const isQuiz = r.id.startsWith('m_');
        if (!isQuiz && (!(r.data.reps > 0) || !st.has('hl', r.id) || st.data('hl', r.id).discarded || M.isMastered(st, r.id))) continue;
        if (isQuiz && !st.has('mc', r.id)) continue;
        const i = r.data.due <= end ? 0 : Math.ceil((r.data.due - end) / U.DAY);
        if (i < 14) days[i][isQuiz ? 'quiz' : 'hl']++;
      }
      const top = Math.max(1, ...days.map((d) => d.quiz + d.hl));
      main.appendChild(h('section.block', h('div.block-head', h('h2', TR('앞으로 2주 동안 돌아올 카드')), h('span.block-n', TR('진한 색은 퀴즈'))),
        h('div.bars', days.map((d, i) => h('div.bar-col', { title: TR`${i === 0 ? TR('오늘') : TR`${i}일 뒤`} · 퀴즈 ${d.quiz} · 읽기 ${d.hl}` },
          h('span.bar-n', d.quiz + d.hl ? String(d.quiz + d.hl) : ''), h('div.bar', h('div.bar-hl', { style: { height: (d.hl / top) * 100 + '%' } }), h('div.bar-quiz', { style: { height: (d.quiz / top) * 100 + '%' } })), h('span.bar-label', i === 0 ? TR('오늘') : (i % 2 ? '' : TR`${i}일`)))))));
    },
  };

  // ── 가져오기 · 내보내기 ──
  function reportImport(r, what) {
    toast(TR`${what}: 새 카드 ${r.added}장${r.sources ? TR` · 새 책·글 ${r.sources}편` : ''}${r.skipped ? TR` · 이미 있던 것 ${r.skipped}장` : ''}`, { ms: 5000 });
  }
  async function importFile(kind) {
    const f = await pickFile(kind === 'csv' ? '.csv,text/csv' : kind === 'clip' ? '.txt,text/plain' : '.json,application/json');
    if (!f) return;
    try {
      const text = await f.text();
      if (kind === 'csv') reportImport(M.applyImport(A.store, I.parseReadwiseCSV(text), A.now(), { low: true }), 'Readwise CSV');
      else if (kind === 'clip') {
        const recs = I.parseClippings(text);
        if (!recs.length) throw new Error(TR('하이라이트를 찾지 못했습니다 — 킨들의 documents/My Clippings.txt 파일이 맞는지 확인하세요'));
        reportImport(M.applyImport(A.store, recs, A.now(), { low: true }), 'My Clippings');
      } else { const n = M.fromBackup(A.store, JSON.parse(text)); toast(TR`백업에서 ${n}개를 되돌렸습니다`); }
    } catch (e) { toast(TR`가져오지 못했습니다 — ${(e && e.message) || e}`, { error: true, ms: 6000 }); }
  }
  // 킨들 노트북 페이지가 있는 아마존 사이트 (확장 프로그램 manifest 의 목록과 같아야 한다)
  const KINDLE_SITES = [
    ['https://read.amazon.com', TR('미국 · amazon.com')], ['https://read.amazon.co.jp', TR('일본 · amazon.co.jp')], ['https://read.amazon.co.uk', TR('영국 · amazon.co.uk')],
    ['https://read.amazon.ca', TR('캐나다 · amazon.ca')], ['https://read.amazon.com.au', TR('호주 · amazon.com.au')], ['https://read.amazon.in', TR('인도 · amazon.in')],
    ['https://lesen.amazon.de', TR('독일 · amazon.de')], ['https://lire.amazon.fr', TR('프랑스 · amazon.fr')], ['https://leer.amazon.es', TR('스페인 · amazon.es')],
    ['https://leggi.amazon.it', TR('이탈리아 · amazon.it')], ['https://ler.amazon.com.br', TR('브라질 · amazon.com.br')], ['https://leer.amazon.com.mx', TR('멕시코 · amazon.com.mx')],
  ];
  // “킨들에서 열기”가 가는 곳 (이 기기에만 적용 — 고르지 않으면 컴퓨터는 크롬, 전화기는 킨들 앱)
  const KINDLE_OPEN = [['', TR('알아서 (컴퓨터는 크롬, 전화기는 킨들 앱)')], ['web', TR('크롬에서 그 책 열기')], ['app', TR('킨들 앱에서 열기')]];
  A.views.import = {
    title: TR('가져오기 · 내보내기'),
    render(main) {
      const st = A.store;
      main.appendChild(head(TR('가져오기 · 내보내기')));
      const stamp = new Date(A.now()).toISOString().slice(0, 10);

      // 킨들
      const kBox = h('div.kindle-state');
      const drawKindle = () => {
        clear(kBox);
        const k = st.meta.get('kindle') || {};
        if (k.state === 'running') {
          const what = k.phase === 'list' || !k.total ? (k.book || TR('책 목록 읽는 중')) : TR`${k.done} / ${k.total}권${k.phase === 'deep' ? TR(' · 서재 전체 확인') : ''}${k.book ? ' · ' + k.book : ''}`;
          kBox.appendChild(h('p.k-run', h('span.spin'), TR`가져오는 중 — ${what}`));
        }
        else if (k.state === 'signin') kBox.appendChild(h('p.k-warn', TR('아마존에 로그인이 필요합니다. 열린 탭에서 로그인하면 이어서 가져옵니다.')));
        else if (k.state === 'error') kBox.appendChild(h('p.k-warn', TR`가져오지 못했습니다 — ${k.error || ''}`));
        else if (k.at) {
          kBox.appendChild(h('p.k-ok', TR`마지막으로 가져온 때: ${A.ago(k.at)} · 책 ${k.total || 0}권 · 새 카드 ${k.added || 0}장`));
          // 이번에 책을 어디까지 살폈는지 (책이 적게 왔을 때 까닭을 알 수 있게)
          const lines = [];
          if (k.listed != null) lines.push(TR`아마존 노트북 목록에 올라 있는 책: ${k.listed}권`);
          if (k.lib && k.lib.n) lines.push(TR`킨들 서재의 책 ${k.lib.n}권도 확인 — ${k.lib.extra ? TR`목록에 없던 ${k.lib.extra}권에서 밑줄을 더 찾았습니다` : TR('밑줄이 있는 책은 더 없었습니다')}${k.lib.err ? ' (' + k.lib.err + ')' : ''}`);
          else if (k.lib && k.lib.err) lines.push(TR`킨들 서재 전체와는 맞춰 보지 못했습니다 (${k.lib.err})`);
          if (k.failed) lines.push(TR`${k.failed}권은 읽지 못했습니다 — 다시 누르면 그 책들을 다시 읽습니다`);
          if (k.truncated) lines.push(TR`출판사가 내보내기를 막아 둔 문장 ${k.truncated}개는 아마존이 가려서 보냅니다`);
          if (lines.length) kBox.appendChild(h('ul.k-detail', lines.map((t) => h('li', t))));
        }
      };
      const kStart = (full) => A.ext.runtime.sendMessage({ type: 'kindle:start', full: !!full }, (r) => { void A.ext.runtime.lastError; if (r && r.error) toast(r.error, { error: true }); });
      const kindleTip = A.ext
        ? [h('ul',
          h('li', TR('아마존에 로그인되어 있어야 합니다. 이미 가져온 것은 건너뛰고 새 밑줄과 메모만 더합니다.')),
          h('li', TR.rich('{0} 가져옵니다. 빠진 책이 있으면 “서재 전체 다시 확인”을 누르세요.', h('b', TR('밑줄이나 메모가 있는 책만')))),
          h('li', TR.rich('{0}(USB · calibre · 보내기)의 밑줄은 킨들 기기의 documents/My Clippings.txt 를 “파일에서 가져오기”에 넣어야 옵니다.', h('b', TR('직접 넣은 책')))),
          h('li', TR('다른 나라 아마존에서 산 책은 “킨들 책을 사는 아마존”을 바꾼 뒤 다시 가져오세요.')))]
        : [TR('확장 프로그램이 아마존에서 킨들 하이라이트를 한 번에 가져옵니다.'), TR('확장 프로그램 없이 옮기려면 킨들 기기를 USB 로 연결해 documents/My Clippings.txt 를 “파일에서 가져오기”에 넣으세요.')];
      const kindle = h('section.panel', phead('kindle', TR('킨들 하이라이트'), kindleTip),
        A.ext
          ? [h('div.panel-actions',
              h('button.btn.primary', { type: 'button', onclick: () => kStart(false) }, TR('킨들에서 가져오기')),
              h('button.btn', { type: 'button', title: TR('책이 많으면 몇 분 걸립니다'), onclick: () => kStart(true) }, TR('서재 전체 다시 확인')),
              h('label.check', h('input', { type: 'checkbox', checked: !!(st.meta.get('kindleAuto')), onchange: (e) => st.meta.set('kindleAuto', e.target.checked ? true : null) }), TR('하루에 한 번 저절로 가져오기'))),
            h('div.k-site', h('label', { for: 'kindle-base' }, TR('킨들 책을 사는 아마존')),
              h('select#kindle-base.input', { 'aria-label': TR('킨들 책을 사는 아마존'), onchange: (e) => st.meta.set('kindleBase', e.target.value === KINDLE_SITES[0][0] ? null : e.target.value) },
                KINDLE_SITES.map(([v, label]) => h('option', { value: v, selected: v === (st.meta.get('kindleBase') || KINDLE_SITES[0][0]) }, label)))),
            kBox]
          : [h('p', TR('크롬 확장 프로그램이 필요합니다')),
            h('div.panel-actions', h('a.btn.primary', { href: '#/install' }, icon('down', 15), TR('확장 프로그램 설치')))],
        h('div.k-site', h('label', { for: 'kindle-open' }, TR('“킨들에서 열기”를 누르면')),
          h('select#kindle-open.input', { 'aria-label': TR('킨들 책 여는 곳'), onchange: (e) => st.meta.set('kindleOpen', e.target.value || null) },
            KINDLE_OPEN.map(([v, label]) => h('option', { value: v, selected: v === (st.meta.get('kindleOpen') || '') }, label))),
          info([TR('맥용 킨들 앱은 링크로 책을 열지 못해, 컴퓨터에서는 크롬의 새 탭에서 엽니다 (아마존에 로그인되어 있어야 합니다). 아이폰에서는 킨들 앱이 밑줄 친 자리까지 엽니다.'),
            TR('아마존이 웹에서 열어 주지 않는 책(“Kindle App Is Required”)은 킨들 앱으로 넘기고 제목을 복사해 둡니다 — 맥에서는 앱의 검색 칸에 붙여 넣으세요.')], TR('“킨들에서 열기” 설명'))));
      main.appendChild(kindle);
      drawKindle();

      main.appendChild(h('section.panel', phead('import', TR('파일에서 가져오기'), [h('ul',
          h('li', h('b', 'Readwise'), TR(' — Export → CSV 로 받은 파일. 메모와 태그도 함께 옵니다.')),
          h('li', h('b', 'My Clippings.txt'), TR(' — 킨들 기기를 USB 로 연결하면 documents 폴더 안에 있습니다.')),
          h('li', h('b', TR('백업 되돌리기')), TR(' — “내보내기 › 백업”으로 받은 JSON 파일. 더 나중에 고친 것만 덮습니다.')))]),
        h('div.import-rows',
          h('div.import-row', h('div', h('b', TR('Readwise 에서 옮겨 오기'))), h('button.btn', { type: 'button', onclick: () => importFile('csv') }, TR('CSV 고르기'))),
          h('div.import-row', h('div', h('b', TR('킨들 My Clippings.txt'))), h('button.btn', { type: 'button', onclick: () => importFile('clip') }, TR('txt 고르기'))),
          h('div.import-row', h('div', h('b', TR('밑줄 백업 되돌리기'))), h('button.btn', { type: 'button', onclick: () => importFile('json') }, TR('JSON 고르기'))),
          h('div.import-row', h('div', h('b', TR('직접 적어 넣기'))), h('button.btn', { type: 'button', onclick: () => addManual(null, null) }, TR('하이라이트 더하기'))))));

      main.appendChild(h('section.panel', phead('export', TR('내보내기')),
        h('div.import-rows',
          h('div.import-row', h('div', h('b', TR('마크다운')), h('span', TR('옵시디언 등 노트 앱용'))), h('button.btn', { type: 'button', onclick: () => download('mitjul-' + stamp + '.md', M.toMarkdown(st), 'text/markdown;charset=utf-8') }, TR('.md 받기'))),
          h('div.import-row', h('div', h('b', 'CSV'), h('span', TR('엑셀용 표'))), h('button.btn', { type: 'button', onclick: () => download('mitjul-' + stamp + '.csv', '\ufeff' + M.toCSVText(st), 'text/csv;charset=utf-8') }, TR('.csv 받기'))),
          h('div.import-row', h('div', h('b', TR('백업')), h('span', TR('전체 데이터 (소리 제외)'))), h('button.btn', { type: 'button', onclick: () => download('mitjul-backup-' + stamp + '.json', JSON.stringify(M.toBackup(st)), 'application/json') }, TR('.json 받기'))))));
      A.views.import.onSync = drawKindle;
      const off = st.onChange((msg) => { if (msg.meta && msg.meta.includes('kindle')) drawKindle(); });
      return off;
    },
  };

  // ── 설치하기 (웹 사이트 · 크롬 확장 프로그램 · 아이폰) ──
  A.views.install = {
    title: TR('설치하기'),
    render(main) {
      const cfg = root.MITJUL_CONFIG || {};
      const site = U.webUrl(cfg.appUrl) ? String(cfg.appUrl).replace(/\/+$/, '') + '/' : '';
      // 안내를 보여 줄 컴퓨터: 이 기기를 알아채 고르고, 탭으로 바꿔 볼 수 있다 (압축 푸는 법 · 킨들 도우미 설치가 다르다)
      let os = A.os === 'win' ? 'win' : 'mac';
      const touch = A.os === 'ios' || A.os === 'android';
      const tabsBox = h('div#install-os');
      main.appendChild(head(TR('설치하기'), tabsBox));
      const copy = (text) => h('button.btn.small.copy-addr', { type: 'button', title: TR`${text} 복사`, onclick: async () => {
        try { await navigator.clipboard.writeText(text); toast(TR('복사했습니다 — 주소창에 붙여 넣고 Enter 를 누르세요')); }
        catch (e) { toast(TR('복사하지 못했습니다 — 주소창에 직접 입력해 주세요'), { error: true }); }
      } }, icon('copy', 14), TR('주소 복사'));
      const step = (...kids) => h('li', kids);

      // ① 크롬 확장 프로그램
      const ext = h('section#install-ext.panel', phead('down', TR('크롬 확장 프로그램'), [
        TR('킨들 · 기사 · 유튜브 · 팟캐스트의 밑줄을 모으고, 글과 자료를 PDF · EPUB 으로 한꺼번에 받습니다.'),
        TR('맥과 윈도우의 크롬 · 엣지 · 브레이브 · 웨일에서 쓸 수 있습니다.')]));
      if (touch) ext.appendChild(h('p.hint', TR('확장 프로그램은 컴퓨터의 크롬에서 설치합니다. 휴대폰에서는 이 사이트를 홈 화면에 추가해 되새깁니다.')));
      const ver = h('span.dl-meta', 'v' + A.version);
      // 설치된 확장 프로그램이 옛 버전이면 알린다 (스토어 밖에서 설치한 것은 저절로 바뀌지 않는다)
      const old = h('p#install-old.hint.warn', { hidden: true });
      const showOld = (mine, latest) => {
        if (!U.newerVersion(String(latest || ''), String(mine || ''))) return;
        clear(old).append(TR`설치된 확장 프로그램은 v${mine} 입니다 — 새 버전 v${latest} 로 바꿔 주세요. `,
          h('button.linkish.as-btn', { type: 'button', onclick: () => { const el = main.querySelector('#install-update'); if (el) { el.classList.add('lit'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } } }, TR('바꾸는 법 보기')));
        old.hidden = false;
      };
      if (A.ext) {
        const mine = A.ext.runtime.getManifest().version;
        ext.appendChild(h('p.dl-row', h('span.dl-ok', icon('check', 15), TR('이 브라우저에 설치되어 있습니다')), h('span.dl-meta', 'v' + mine),
          site ? h('a.linkish', { href: site + '#/install', target: '_blank', rel: 'noopener' }, TR('최신 버전 확인')) : null));
        ext.appendChild(old);
        if (site) fetch(site + 'download/version.json', { cache: 'no-store', credentials: 'omit' }).then((r) => (r.ok ? r.json() : null)).then((v) => { if (v) showOld(mine, v.version); }).catch(() => {});
      } else {
        // 누르면 내려받기가 시작되고, 바로 아래의 설치 순서를 눈에 띄게 해 준다 (받은 다음에 무엇을 할지 헤매지 않게)
        const guide = () => {
          const steps = main.querySelector('#install-steps');
          if (!steps) return;
          steps.classList.add('lit');
          steps.scrollIntoView({ block: 'center', behavior: 'smooth' });
          toast(TR`내려받기를 시작했습니다 — 아래 순서대로 ${brName(br)}에 설치하세요`, { ms: 6000 });
        };
        ext.appendChild(h('p.dl-row', h('a#ext-download.btn.primary.big', { href: 'download/mitjul-extension.zip', download: 'mitjul-extension.zip', onclick: guide }, icon('import', 16), TR('확장 프로그램 내려받기')), ver));
        // 올려 둔 묶음의 버전 · 날짜 · 크기 (이 컴퓨터에서 띄운 개발용 서버에는 없다 → 조용히 넘어간다)
        fetch('download/version.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((v) => {
          if (v && typeof v.version === 'string') ver.textContent = 'v' + v.version + (v.date ? ' · ' + String(v.date) : '') + (v.bytes ? ' · ' + (Number(v.bytes) / 1048576).toFixed(1) + ' MB' : '');
        }).catch(() => {});
        // 이 브라우저에 확장 프로그램이 깔려 있으면 그 버전을 묻는다 (사이트는 언제나 최신이다)
        ext.appendChild(old);
        if (!touch) helperLink.ask('state').then((r) => { if (r && r.ext && r.version) showOld(r.version, A.version); }).catch(() => {});
      }
      // 설치 순서는 브라우저마다 다르다 (주소 · 스위치와 단추의 자리와 이름): 이 브라우저를 알아채 고르고, 탭으로 바꿔 볼 수 있다
      let br = U.browser() === 'edge' ? 'edge' : 'chrome';
      const EN = !!(root.Mitjul && root.Mitjul.i18n && root.Mitjul.i18n.en);
      const brName = (b) => (b === 'edge' ? (EN ? 'Edge' : TR.k('엣지')) : (EN ? 'Chrome' : TR.k('크롬')));   // 탭으로 고른 브라우저의 이름 (지금 브라우저와 다를 수 있다)
      const brBox = h('div#install-br');
      const stepsHead = h('h3.steps-head');
      const unzipStep = h('li');   // 압축 푸는 법은 컴퓨터마다 다르다 → drawOs 가 채운다
      const stepsBox = h('ol#install-steps.steps');
      const updateBox = h('ol#install-update.steps');
      ext.appendChild(brBox);
      ext.appendChild(stepsHead);
      ext.appendChild(stepsBox);
      ext.appendChild(h('h3.steps-head', TR('새 버전으로 바꾸는 법')));
      ext.appendChild(updateBox);
      const drawBr = () => {
        const name = brName(br), url = U.extensionsUrl(br), edge = br === 'edge';
        const tab = (id) => h('button.seg-item' + (br === id ? '.on' : ''), { type: 'button', role: 'tab', 'data-br': id, 'aria-selected': br === id ? 'true' : 'false', onclick: () => { if (br !== id) { br = id; drawBr(); drawOs(); } } }, brName(id));
        clear(brBox).appendChild(h('div.seg.os-tabs', { role: 'tablist', 'aria-label': TR('브라우저') }, tab('chrome'), tab('edge')));
        clear(stepsHead).append(TR`${name}에 설치하는 법`, info(edge
          ? TR('개발자 모드 확장을 끄라는 안내가 뜨면 닫기만 하세요 — 스토어에 없는 확장 프로그램이라 나오는 안내입니다.')
          : TR('“개발자 모드 확장 프로그램을 사용 중지하세요”라는 안내가 뜨면 그대로 두세요 — 웹 스토어에 없는 확장 프로그램이라 나오는 안내입니다.'), TR('설치 설명')));
        const lit = stepsBox.classList.contains('lit');
        clear(stepsBox);
        if (lit) stepsBox.classList.add('lit');
        const folder = () => h('b', 'mitjul-extension');
        stepsBox.append(
          unzipStep,
          step(TR.rich('{0} 주소창에 {1} 를 넣고 Enter 를 누릅니다. ', name, h('code', url)), copy(url), edge ? null : h('span.step-note', TR(' (웨일은 whale://extensions · 브레이브는 brave://extensions)'))),
          edge ? step(TR.rich('왼쪽의 {0} 스위치를 켭니다.', h('b', TR('개발자 모드'))))
            : step(TR.rich('오른쪽 위의 {0} 스위치를 켭니다.', h('b', TR('개발자 모드')))),
          edge ? step(TR.rich('위쪽에 나타난 {0} 를 누르고, 1번에서 만든 {1} 폴더를 고릅니다.', h('b', TR('압축 풀린 파일 로드')), folder()))
            : step(TR.rich('왼쪽 위에 나타난 {0} 를 누르고, 1번에서 만든 {1} 폴더를 고릅니다.', h('b', TR('압축해제된 확장 프로그램을 로드합니다')), folder())),
          edge ? step(TR.rich('주소창 오른쪽의 퍼즐 모양 단추를 누르고 {0} 옆의 눈 모양 단추(도구 모음에 표시)를 누르면, 도구 모음에 밑줄 단추가 나옵니다.', h('b', TR.c('brand', '밑줄'))))
            : step(TR.rich('주소창 오른쪽의 퍼즐 모양 단추를 누르고 {0} 옆의 핀을 누르면, 도구 모음에 밑줄 단추가 고정됩니다.', h('b', TR.c('brand', '밑줄')))),
          step(TR.rich('밑줄 단추 → {0} → 설정 › 계정에서 이 사이트와 {1}로 로그인합니다. 이제 확장 프로그램으로 모은 카드가 이 사이트와 아이폰에서도 보입니다.', h('b', TR('밑줄 열기')), h('b', TR('같은 이메일')))));
        clear(updateBox).append(
          step(TR('새 zip 을 내려받아 압축을 풉니다.')),
          step(TR.rich('전에 쓰던 {0} 폴더의 내용을 새 폴더의 내용으로 바꿉니다 (폴더의 자리와 이름은 그대로).', folder())),
          edge ? step(TR.rich('{0} 에서 밑줄 카드의 “다시 로드”를 누르고, 열어 둔 탭을 새로 고칩니다. 카드와 로그인은 그대로 남습니다.', h('code', url)))
            : step(TR.rich('{0} 에서 밑줄 카드의 새로 고침(↻)을 누르고, 열어 둔 탭을 새로 고칩니다. 카드와 로그인은 그대로 남습니다.', h('code', url))));
      };
      main.appendChild(ext);

      // 킨들 도우미 (모아 받기의 "킨들로 보내기"가 쓴다): 단추 한 번으로 이 확장 프로그램에 맞춘 설치 파일을 받는다
      const hw = helperWidget();
      hw.button.id = 'install-helper-btn';
      hw.pill.id = 'install-helper-state';
      const helperSteps = h('ol#install-helper-steps.steps');
      main.appendChild(h('section#install-helper.panel', phead('send', TR('킨들 도우미'), [
        TR('모아 받기의 “킨들로 보내기”가 쓰는 작은 프로그램입니다. 맥과 윈도우에서 한 번만 설치합니다.'),
        TR('확장 프로그램을 먼저 설치해야 합니다. 설치 파일은 이 확장 프로그램에 맞춰 그때 만들어집니다.')]),
        h('p.dl-row', hw.button, hw.pill, h('a.linkish', { href: '#/help' }, TR('킨들로 보내기 도움말'))),
        helperSteps));
      const drawOs = () => {
        const tab = (id, label) => h('button.seg-item' + (os === id ? '.on' : ''), { type: 'button', role: 'tab', 'data-os': id, 'aria-selected': os === id ? 'true' : 'false', onclick: () => { if (os !== id) { os = id; drawOs(); } } }, label);
        clear(tabsBox).appendChild(h('div.seg.os-tabs', { role: 'tablist', 'aria-label': TR('컴퓨터 종류') }, tab('mac', TR('맥')), tab('win', TR('윈도우'))));
        const zip = h('b', 'mitjul-extension.zip'), dir = h('b', 'mitjul-extension');
        clear(unzipStep);
        for (const k of (os === 'win'
          ? TR.rich('내려받은 {0} 을 오른쪽 클릭 → “압축 풀기”로 풉니다. {1} 폴더가 생깁니다. 이 폴더를 지우면 확장 프로그램도 사라지니, 문서 폴더처럼 계속 둘 곳으로 옮겨 두세요.', zip, dir)
          : TR.rich('내려받은 {0} 을 더블클릭해 압축을 풉니다. {1} 폴더가 생깁니다. 이 폴더를 지우면 확장 프로그램도 사라지니, 문서 폴더처럼 계속 둘 곳으로 옮겨 두세요.', zip, dir))) unzipStep.append(k);
        clear(helperSteps);
        for (const t of (os === 'win' ? [
          TR('“도우미 설치”를 누르면 킨들 설정 화면이 열리고 설치 파일(mitjul-kindle-helper-install.cmd)이 받아집니다.'),
          TR`${brName(br)}의 다운로드 목록에서 그 파일을 엽니다. “Windows의 PC 보호” 창이 뜨면 “추가 정보” → “실행”을 누릅니다.` + (br === 'edge' ? ' ' + TR('엣지가 파일을 막으면 그 파일의 ⋯ → “유지”를 누릅니다.') : ''),
          TR('설치가 끝나면 킨들 설정 화면이 저절로 “설치됨”으로 바뀝니다. 윈도우용 도우미는 시험판입니다.'),
        ] : [
          TR('“도우미 설치”를 누르면 킨들 설정 화면이 열리고, 설치 파일이 받아지며 실행할 명령이 복사됩니다.'),
          TR('터미널을 열어(⌘Space → “터미널”) 붙여 넣고(⌘V) Return 을 누릅니다.'),
          TR('설치가 끝나면 킨들 설정 화면이 저절로 “설치됨”으로 바뀝니다.'),
        ])) helperSteps.appendChild(h('li', t));
      };

      // ② 웹 사이트
      main.appendChild(h('section#install-web.panel', phead('globe', TR('웹 사이트')),
        h('ol.steps',
          step(TR.rich('{0} 에서 이메일과 비밀번호로 가입합니다.', h('a.linkish', { href: '#/settings' }, TR('설정 › 계정')))),
          step(TR('받은 편지함의 확인 메일에서 링크를 누르면 가입이 끝납니다 (메일이 보이지 않으면 스팸함도 살펴 주세요).')),
          step(TR('로그인하면 이 브라우저의 카드가 서버에 올라가고, 다른 기기에서 같은 계정으로 로그인하면 같은 카드가 보입니다.'))),
        site && !A.ext ? null : site ? h('p.hint', TR('웹 사이트 주소: '), h('a.linkish', { href: site, target: '_blank', rel: 'noopener' }, site)) : null));

      // ③ 아이폰
      main.appendChild(h('section#install-ios.panel', phead('phone', TR('휴대폰'), TR('아이폰 앱은 앱 스토어 등록을 준비하고 있습니다. 그동안은 이 사이트를 홈 화면에 추가하면 앱처럼 열립니다.')),
        h('p', h('b', TR('아이폰')), ' — ', TR('사파리 → 공유 → '), h('b', TR('홈 화면에 추가'))),
        h('p', h('b', TR('안드로이드')), ' — ', TR('크롬 → ⋮ → '), h('b', TR('홈 화면에 추가')))));
      drawBr();
      drawOs();
      return () => hw.stop();
    },
  };

  // ── 도움말: 무엇을 할 수 있는지 한눈에 ──
  /**
   * 킨들 도우미에 닿는 길. 확장 프로그램 안에서는 배경 일꾼에게 바로 묻고, 웹 사이트에서는 확장 프로그램의 내용 스크립트를 거친다
   * (문서에 'mitjul:site:ask' 를 띄우면 'mitjul:site:answer' 로 답이 온다 — 확장 프로그램이 없으면 답이 없다).
   *   ask('state')   → { ext: 확장 프로그램이 있나, saver: 모아 받기가 실려 있나(새 버전인가), helper: { ok, code } | null }
   *   ask('install') → 확장 프로그램의 킨들 설정 화면을 열어 설치 파일을 받게 한다 (같은 모양의 답)
   */
  const helperLink = {
    ask(what) {
      if (A.ext) {
        return new Promise((resolve) => {
          if (!A.saverUrl()) { resolve({ ext: true, saver: false, helper: null }); return; }
          const msg = what === 'install' ? { type: 'sfs-open-options', install: 'auto' } : { type: 'sfs-kindle-helper' };
          try {
            A.ext.runtime.sendMessage(msg, (r) => {
              void A.ext.runtime.lastError;
              resolve({ ext: true, saver: true, helper: what !== 'install' && r && typeof r.ok === 'boolean' ? r : null });
            });
          } catch (e) { resolve({ ext: true, saver: true, helper: null }); }
        });
      }
      return new Promise((resolve) => {
        const id = 'q' + Math.random().toString(36).slice(2, 12);
        let done = false;
        const finish = (v) => { if (done) return; done = true; document.removeEventListener('mitjul:site:answer', on); clearTimeout(timer); resolve(v); };
        const on = (e) => {
          let a = null;
          try { a = JSON.parse(String(e.detail || '')); } catch (err) { a = null; }
          if (a && a.id === id) finish({ ext: true, version: typeof a.version === 'string' ? a.version : '', saver: !!a.saver, helper: a.helper || null });
        };
        const timer = setTimeout(() => finish({ ext: false, saver: false, helper: null }), what === 'install' ? 3000 : 6000);
        document.addEventListener('mitjul:site:answer', on);
        try { document.dispatchEvent(new CustomEvent('mitjul:site:ask', { detail: JSON.stringify({ id, what }) })); } catch (e) { finish({ ext: false, saver: false, helper: null }); }
      });
    },
  };

  /**
   * 킨들 도우미의 설치 단추와 알약 (도움말 · 설치하기 화면이 같이 쓴다) → { button, pill, install(), stop() }
   * 설치됐는지 지금 한 번 묻고, 설치하고 돌아왔을 때(이 탭이 다시 보일 때) 다시 묻는다.
   */
  function helperWidget() {
    const touch = A.os === 'ios' || A.os === 'android';
    let alive = true;
    const pill = h('span.help-state', { hidden: true });
    const install = async () => {
      const r = await helperLink.ask('install');
      if (!alive) return;
      if (!r.ext) { toast(TR('먼저 크롬 확장 프로그램을 설치해 주세요 — 방금 설치했다면 이 페이지를 새로 고친 뒤 다시 눌러 주세요'), { ms: 8000 }); A.go('#/install'); return; }
      if (!r.saver) { toast(TR('확장 프로그램을 새로 고쳐 주세요 — chrome://extensions 에서 밑줄의 새로 고침(↻)을 누른 뒤 이 페이지도 새로 고칩니다'), { ms: 9000, error: true }); return; }
      toast(TR('킨들 설정 화면을 열었습니다 — 거기 나오는 순서대로 한 번 실행하면 끝납니다'), { ms: 7000 });
    };
    const button = h('button.btn.small.primary.helper-install', { type: 'button', hidden: touch, onclick: () => install() }, icon('import', 14), TR('도우미 설치'));
    const show = (r) => {
      if (!r || !r.helper) { pill.hidden = true; return; }
      pill.hidden = false;
      pill.dataset.state = r.helper.ok ? 'ok' : 'need';
      pill.textContent = r.helper.ok ? TR('✓ 도우미 설치됨') : TR('도우미 설치 필요');
      button.hidden = touch || !!r.helper.ok;
    };
    const refresh = () => { if (touch) return; helperLink.ask('state').then((r) => { if (alive) show(r); }); };
    const onShow = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onShow);
    refresh();
    return { button, pill, install, refresh, stop() { alive = false; document.removeEventListener('visibilitychange', onShow); } };
  }

  // 모아 받기가 되는 사이트와, 사이트마다 받는 법 (도움말의 "자세히"가 보여 준다)
  function saverSites() {
    return {
      posts: [
        { name: 'Shortform', url: 'https://www.shortform.com/', steps: [
          TR('Shortform 에 로그인하고 책이나 기사를 엽니다.'),
          TR('책 소개 · 읽기 화면의 단추 줄에 복사 · 받기 아이콘과 형식 단추(MD ▾)가 생깁니다. 형식을 고른 뒤 받기 아이콘을 누릅니다.'),
          TR('책 · 기사 목록에서는 카드마다 체크상자가 생깁니다. 체크하거나 “전체 선택”을 누르고, 아래 막대에서 한 권으로 묶어 받습니다.'),
          TR('분류 제목 옆의 “전체 선택”으로 한 분류를 통째로 고르면, 그 분류 이름이 파일 이름과 책 제목이 됩니다.')],
          note: TR('구독 중인 계정으로 로그인해야 글 전체가 받아집니다.') },
        { name: 'Medium', url: 'https://medium.com/', steps: [
          TR('글을 열면 Listen · Share 줄 끝에 복사 · 받기 아이콘과 형식 단추(MD ▾)가 생깁니다.'),
          TR('글 목록(홈 · 글쓴이 · 출판물 · 검색)에서는 글마다 체크상자가 생기고, 아래 막대에 “전체 선택”이 나옵니다.'),
          TR('글쓴이 · 출판물 화면에서는 “이 채널의 모든 글 받기”, 홈 · 팔로잉 화면에서는 “구독 채널의 모든 글 받기”로 한꺼번에 받습니다.')],
          note: TR('멤버 전용 글은 멤버 계정으로 로그인해야 끝까지 받아집니다.') },
        { name: 'Substack', url: 'https://substack.com/', steps: [
          TR('글을 열면 좋아요 · 댓글 · 공유 줄 끝에 복사 · 받기 아이콘과 형식 단추(MD ▾)가 생깁니다.'),
          TR('채널의 글 목록(Home · Archive)과 Inbox 에서는 줄마다 체크상자가 생기고, 고른 글을 아래 막대에서 받습니다.'),
          TR('채널 화면에서는 “이 채널의 모든 글 받기”, Inbox · Home 에서는 “구독 채널의 모든 글 받기”로 한꺼번에 받습니다.')],
          note: TR('유료 글은 유료 구독 계정으로 로그인해야 끝까지 받아집니다.') },
      ],
      files: [
        { name: 'Twinkl', url: 'https://www.twinkl.co.nz/', steps: [
          TR('Twinkl 에 로그인하고 자료 목록(주제 · 검색 결과) 화면을 엽니다.'),
          TR('화면에 뜨는 판에서 “이 페이지만” 또는 “모든 페이지 받기”를 누릅니다 (검색 결과는 “실린 n개 받기”).'),
          TR('파일은 다운로드 폴더의 Twinkl/<주제>/ 에 모이고, PDF 첫 쪽에 자료 설명이 들어갑니다.')],
          note: TR('twinkl.co.nz · twinkl.com · twinkl.co.uk · twinkl.com.au 에서 됩니다.') },
        { name: 'Tāhūrangi', url: 'https://tahurangi.education.govt.nz/', steps: [
          TR('자료 화면에서는 그 자료의 파일(PDF · 오디오 · 교사용 자료)을 받습니다. 저널이면 안에 든 글까지 함께 받을 수 있습니다.'),
          TR('목록 화면에서는 “이 페이지만” 또는 “모든 페이지 받기”를 누릅니다.'),
          TR('“오디오(MP3)도 받기” · “저널 안에 든 글의 파일도 받기”를 켜고 끌 수 있습니다. 파일은 다운로드 폴더의 Tahurangi/<자료 이름>/ 에 모입니다.')] },
        { name: 'UC Learn', url: 'https://learn.canterbury.ac.nz/', steps: [
          TR('학교 계정으로 로그인하고 과목 화면을 엽니다.'),
          TR('“과목 자료 모두 받기”를 누르거나, 모듈마다 있는 “이 모듈 받기”를 누릅니다.'),
          TR('“PDF 만 받기”를 켜면 PDF 만 받습니다. 파일은 다운로드 폴더의 UC Learn/<과목>/<모듈>/ 에 모입니다.')] },
      ],
    };
  }

  A.views.help = {
    title: TR('도움말'),
    render(main) {
      main.appendChild(head(TR('도움말')));
      const touch = A.os === 'ios' || A.os === 'android';
      const KEY = A.keys;
      const ext = (name, url) => h('a.linkish.site-link', { href: url, target: '_blank', rel: 'noopener' }, name);
      // 사이트 이름을 링크로: sites(목록) → [Shortform] · [Medium] · [Substack]
      const siteRow = (list) => { const out = []; list.forEach((x, i) => { if (i) out.push(' · '); out.push(ext(x.name, x.url)); }); return h('span.site-row', out); };
      const more = (id, label, run) => h('button.btn.small.help-more', { type: 'button', id, onclick: run }, label || TR('자세히'));
      // card(그림, 제목, 줄들, [링크 글, 주소], [단추 …])
      const card = (ic, title, lines, link, acts) => h('div.help-card', h('span.help-ic', icon(ic, 20)),
        h('div', h('h3', title), h('ul', lines.filter(Boolean).map((t) => h('li', t))),
          (link || (acts && acts.length)) ? h('div.help-acts', acts || null, link ? h('a.linkish', { href: link[1] }, link[0]) : null) : null));
      const group = (id, title, cards) => h('section.block.help', { id: 'help-' + id }, h('div.block-head', h('h2', title)), h('div.help-grid', cards));
      const k = (...keys) => h('span.keys', keys.map((x) => h('kbd', x)));
      const saverUrl = A.saverUrl();
      const sites = saverSites();
      const steps = (list) => h('ol.steps', list.map((t) => h('li', t)));

      // "자세히": 사이트마다 받는 법
      const sitesHow = (title, list) => modal({ title, wide: true, cls: 'help-how',
        body: [
          h('p.hint', TR('확장 프로그램을 설치한 크롬에서 그 사이트를 열면, 페이지 안에 받기 단추가 나옵니다.')),
          list.map((x) => h('section.site-how', h('h3', ext(x.name, x.url), icon('external', 13)), steps(x.steps), x.note ? h('p.hint', x.note) : null)),
        ] });

      // 팟캐스트 "자세히"
      const podcastHow = () => modal({ title: TR('팟캐스트에서 구간 담기'), wide: true, cls: 'help-how',
        body: [
          steps([
            TR.rich('크롬에서 {0} 나 {1} 을 열고 에피소드를 재생합니다.', ext('Apple Podcasts', 'https://podcasts.apple.com/'), ext(TR('팟빵'), 'https://www.podbbang.com/')),
            TR`남기고 싶은 곳에서 “시작”, 끝나는 곳에서 “끝”을 누릅니다. 탭마다 처음 한 번은 ${A.combo(['alt', 'C'])} 를 눌러 그 탭의 소리 담기를 허락합니다.`,
            TR('중간에 필요 없는 곳은 잠깐 멈춤(⏸)을 누릅니다 — 그 사이의 소리는 담기지 않습니다. 다시 누르면 이어서 담습니다.'),
            TR('저장 창에서 글을 확인합니다. 방송이 대본을 제공하면 그 글이, 없으면 “받아 적기”가 소리를 듣고 만든 글이 들어갑니다. 틀린 곳은 바로 고칠 수 있습니다.'),
            TR('카드에는 그 구간의 MP3 가 붙어, 웹과 아이폰에서 다시 들을 수 있습니다.'),
          ]),
          h('p.hint', TR('두 사이트 모두 웹에서는 대본을 보여 주지 않습니다. 글이 가장 정확한 곳은 유튜브의 자막이니, 같은 방송이 유튜브에도 있으면 유튜브에서 담는 편이 좋습니다.')),
          h('p.hint', TR('The Daily 처럼 이름난 방송은 대부분 유튜브에도 올라옵니다. 저장 창의 “유튜브에서 이 회차 찾기”를 누르면 같은 회차를 바로 찾아 줍니다.')),
          h('p.hint', A.ext ? h('a.linkish', { href: '#/settings?to=dictate' }, TR('받아 적기 설정')) : TR('“받아 적기”는 확장 프로그램의 밑줄 열기 → 설정에서 켭니다.')),
        ] });

      // 영상 "자세히": 잠깐 멈춤 · 회색 자막
      const clipHow = () => modal({ title: TR('구간 담기 — 잠깐 멈춤과 회색 자막'), wide: true, cls: 'help-how',
        body: [
          steps([
            TR`“시작”을 누르고(${A.combo(['alt', 'C'])} 또는 영상 페이지에서 B), 끝나는 곳에서 “끝”을 누릅니다.`,
            TR('도중에 잠깐 멈춤(⏸)을 누르면 그 사이의 소리는 끊기고, 그 사이의 자막은 회색으로 남습니다. 다시 누르면 이어서 담습니다.'),
            TR('시작 앞과 끝 뒤 몇 초의 자막도 회색으로 같이 담깁니다 — 문장이 잘렸을 때 앞뒤를 살릴 수 있습니다.'),
            TR`저장 창과 카드에서 “앞뒤 자막 보기”를 누르고, 남길 부분을 ${KEY.mod} 를 누른 채 끌거나 끌어서 고른 뒤 “밑줄”을 누르면 그 부분이 카드의 글이 됩니다.`,
            TR('남은 회색 자막은 “회색 자막 버리기”로 지웁니다.'),
          ]),
          h('p.hint', TR('유튜브 · TED · Khan Academy 같은 영상 사이트, Apple Podcasts · 팟빵, 그리고 소리나 영상이 나오는 다른 사이트에서도 같습니다.')),
        ] });

      // 스트리밍 "자세히"
      const streamHow = () => modal({ title: TR('넷플릭스 · 프라임 비디오 · 디즈니+ 에서 구간 담기'), wide: true, cls: 'help-how',
        body: [
          steps([
            TR('크롬에서 영상을 틀면, 재생 막대(다음 화 · 자막 단추가 있는 줄)에 유튜브와 같은 “시작” 단추가 생깁니다.'),
            TR('넷플릭스 · 프라임 비디오 · 디즈니+ 모두 자막을 꺼 두어도 됩니다 — 말하는 언어의 자막에서 그 구간의 글을 가져옵니다. 못 가져왔을 때는 플레이어의 자막을 켜 두면 화면에 나온 자막이 글이 됩니다.'),
            TR`남기고 싶은 곳에서 “시작”, 끝나는 곳에서 “끝”을 누릅니다 (영상 위에서 B). 탭마다 처음 한 번은 ${A.combo(['alt', 'C'])} 를 눌러 그 탭의 소리 담기를 허락합니다.`,
            TR('저장 창의 “▶ 들어 보기”로 담긴 소리를 그 자리에서 확인하고, 글을 다듬고 메모와 태그를 붙입니다. 카드에는 그 구간의 MP3 가 붙어, 웹과 아이폰에서 다시 들을 수 있습니다.'),
          ]),
          h('p.hint', TR('듣기 연습을 할 때는 설정의 “듣기 연습”에서 글 가리기를 켜 두세요 — 먼저 듣고, 눌러서 글을 확인합니다.')),
          h('p.hint', TR('크롬은 한 탭의 소리를 한 번에 한 확장 프로그램에만 내줍니다. 다른 확장 프로그램이 그 탭을 녹음하는 중이면 밑줄은 글만 담고, 저장 창에서 그 까닭을 알려 줍니다 — 그쪽 녹음을 끄고 다시 담으면 됩니다.')),
          h('p.hint', TR('밑줄은 영상을 넘기거나 멈추지 않고, 자막의 글과 탭의 소리만 담습니다. 서비스가 소리 담기를 막아 둔 경우에는 글만 담길 수 있습니다.')),
        ] });

      // 킨들 도우미: 설치됐는지 물어 알약을 달고, 단추 한 번으로 설치 화면을 연다
      const hw = helperWidget();
      const kPill = hw.pill, kInstall = hw.button, installHelper = hw.install;
      kPill.id = 'help-helper-state';
      kInstall.id = 'help-helper-install';
      const kindleHow = () => {
        const mac = A.os !== 'win';
        const m = modal({ title: TR('킨들로 보내기 — 처음 한 번 준비'), wide: true, cls: 'help-how',
          body: [
            h('ol.steps',
              h('li', h('b', TR('킨들 도우미 설치')), h('br'),
                mac ? TR('“도우미 설치”를 누르면 설치 파일이 받아지고 실행할 명령이 복사됩니다. 터미널을 열어 붙여 넣고(⌘V) Return 을 누르면 끝납니다.')
                  : TR('“도우미 설치”를 누르면 설치 파일이 받아집니다. 크롬의 다운로드 목록에서 그 파일을 열고, 윈도우가 물으면 “추가 정보” → “실행”을 누르면 끝납니다.'),
                touch ? null : h('div.help-acts', h('button.btn.small.primary', { type: 'button', onclick: () => { m.close(); installHelper(); } }, icon('import', 14), TR('도우미 설치')))),
              h('li', h('b', TR('킨들 주소 넣기')), h('br'), TR('아마존 → 콘텐츠 및 기기 관리 → 환경설정 → 개인 문서 설정에 있는 …@kindle.com 주소를 넣습니다.')),
              h('li', h('b', TR('보내는 메일과 앱 비밀번호')), h('br'), TR('Gmail · 네이버 · 다음 · iCloud 같은 내 메일 주소와, 그 메일 서비스에서 만든 “앱 비밀번호”를 넣습니다. 비밀번호는 이 컴퓨터에만 저장됩니다.')),
              h('li', h('b', TR('아마존에 보내는 주소 알리기')), h('br'), TR('같은 아마존 화면의 “승인된 개인 문서 이메일 목록”에 보내는 메일 주소를 추가합니다.')),
              h('li', h('b', TR('잘 되는지 확인')), h('br'), TR('“연결 확인”과 “시험 책 보내기”를 눌러 봅니다. 몇 분 뒤 킨들 보관함에 시험 책이 나타납니다.'))),
            h('p.hint', TR('준비가 끝나면 Shortform · Medium · Substack 에서 형식 단추(MD ▾)를 눌러 EPUB 나 MOBI 를 고르고, 그 판에 나오는 “킨들로 보내기”를 누릅니다.')),
            h('p.hint', TR('킨들 주소와 보내는 메일은 내 밑줄 계정에 저장됩니다 — 다른 컴퓨터에서는 로그인한 뒤 도우미 설치와 앱 비밀번호만 한 번 하면 됩니다.')),
            h('p.hint', TR('도우미는 맥과 윈도우에서 쓸 수 있습니다. 윈도우용은 시험판입니다.')),
          ] });
      };

      main.appendChild(group('collect', TR('모으기'), [
        card('kindle', TR('킨들'), [TR('아마존에서 밑줄과 메모를 한 번에 가져옵니다'), TR('하루에 한 번 저절로 가져오게 할 수 있습니다')], [TR('가져오기'), '#/import']),
        card('article', TR('글 · 기사'), [touch ? TR('컴퓨터의 크롬에서: 문장을 끌어 고르고 “밑줄” 단추를 누릅니다') : TR`어느 사이트든 ${KEY.mod} 를 누른 채 문장을 끌고 “밑줄” 단추를 누릅니다`, TR('다시 열면 밑줄이 그 자리에 보입니다')]),
        card('video', TR('영상'), [TR('유튜브 · TED · Khan Academy 등에서 “시작”과 “끝”을 누르면 그 사이의 자막이 카드가 됩니다'), TR('그 구간의 소리도 MP3 로 담깁니다'), TR('잠깐 멈춤(⏸)으로 건너뛰고, 앞뒤의 회색 자막에서 남길 부분만 고릅니다')], null, [more('help-clip-how', null, clipHow)]),
        card('play', TR('넷플릭스 등 스트리밍'), [TR('넷플릭스 · 프라임 비디오 · 디즈니+ 의 재생 막대에도 “시작” · “끝” 단추가 생깁니다'), TR('그 구간의 자막이 카드의 글이 되고, 소리가 MP3 로 담깁니다 — 자막을 꺼 두어도 됩니다'), TR('다시 들으며 영어를 익히거나, 좋은 장면의 생각을 남겨 둡니다')], null, [more('help-stream-how', null, streamHow)]),
        card('mic', TR('팟캐스트'), [TR.rich('{0} 에서도 “시작”과 “끝”으로 구간을 담습니다', siteRow([{ name: 'Apple Podcasts', url: 'https://podcasts.apple.com/' }, { name: TR('팟빵'), url: 'https://www.podbbang.com/' }])), TR('대본이 없는 방송은 “받아 적기”가 소리를 글로 바꿉니다')], null, [more('help-podcast-how', null, podcastHow)]),
        card('edit', TR('종이책 · 파일'), [TR('문장을 직접 적어 넣습니다'), TR('Readwise CSV · 킨들 My Clippings.txt 를 가져옵니다')], [TR('가져오기'), '#/import']),
        card('note', TR('받아 적기'), [TR('자막이 없는 구간의 소리를 글로 바꿉니다'), TR('이 기기에서(말 꾸러미를 한 번 받습니다) 또는 구글의 말 인식으로'), TR('확장 프로그램의 설정에서 켭니다')], A.ext ? [TR('설정'), '#/settings?to=dictate'] : null),
      ]));
      main.appendChild(group('review', TR('되새김'), [
        card('cards', TR('오늘의 되새김'), [TR('잊을 만할 때 카드를 다시 보여 줍니다'), TR('다음 · 그만 보기 · 간격으로 다시 볼 때를 정합니다'), TR('하루에 한 번만 나옵니다 — 하루 몇 장 · 몇 번 · 몇 시에 볼지는 설정에서 정합니다')], [TR('되새김 시작'), '#/review'], [h('a.linkish', { href: '#/settings?to=recall' }, TR('되새김 설정'))]),
        card('master', TR('퀴즈 만들기'), [TR('낱말을 가려 빈칸 퀴즈를 만듭니다'), TR('질문과 답을 적어 스스로 물어봅니다')]),
        card('edit', TR('밑줄 속 밑줄 · 글 고치기'), [TR('카드의 글을 끌어 고르면 그 부분에 줄이 한 번 더 그어집니다 (펜 단추를 켜고 끌어도 됩니다)'), TR('연필 단추를 누르면 그 자리에서 글을 고칩니다 — 굵게 · 밑줄 · 글자색 · 형광펜'), TR('고친 카드에는 “편집함”이 옅게 붙고, 눌러서 처음 글로 되돌릴 수 있습니다')]),
        card('eyeoff', TR('듣기 연습 — 글 가리기'), [TR('팟캐스트 · 영상 카드의 글을 가려 두고 먼저 듣습니다'), TR('누르면 한꺼번에 보이게 하거나, 낱말마다 네모로 가려 누른 낱말만 보이게 합니다'), TR('팟캐스트 · 영상 화면의 단추 둘(통째로 가리기 · 낱말마다 가리기)이나 설정에서 켜고 끕니다')], [TR('설정'), '#/settings?to=listen']),
        card('chart', TR('발자취'), [TR('이어서 되새긴 날 · 기억률 · 앞으로 돌아올 카드를 봅니다')], [TR('발자취'), '#/stats']),
      ]));
      main.appendChild(group('connect', TR('정리하고 잇기'), [
        card('folder', TR('책장 정리'), [TR('보기는 셋입니다: 밑줄이 죽 보이는 보기 · 표지 · 목록 (제목을 누르면 접힙니다)'), TR('표지 보기에서 “선택”으로 여러 개를 골라 폴더에 넣거나 지우고, 끌어서 차례를 바꿉니다'), TR('밑줄 많은 순 · 많이 열어 본 순으로 보고, 메모 있는 밑줄만 볼 수 있습니다')], [TR('책장'), '#/library/all']),
        card('tag', TR('태그 · 메모 · 아끼는 문장'), [TR('카드마다 메모와 #태그를 답니다'), TR('하트를 누르면 아끼는 문장에 모입니다'), TR('카드의 색 동그라미를 누르면 카드 색을 바꿉니다')]),
        card('link', TR('링크 · 백링크'), [TR('카드에서 다른 카드로 링크를 겁니다'), TR('상대 카드에는 돌아오는 링크가 생깁니다')]),
        card('canvas', TR('캔버스'), [TR('왼쪽 칸에서 책을 누르면 그 자리에서 카드가 펼쳐집니다 — 끌어서 큰 판에 늘어놓습니다'), TR('가까이 대면 붙고, ● 를 끌면 화살표로 이어집니다'), TR('카드마다 색을 입히고, 되돌리기와 다시 하기를 씁니다')], [TR('캔버스'), '#/canvas']),
        card('graph', TR('별자리'), [TR('이어 둔 카드를 한 편의 글처럼 이어서 읽습니다'), TR('다른 책 · 글에서 통하는 밑줄을 찾아 “이을 만한 카드”로 보여 줍니다'), TR('지도에서 점을 누르면 그 카드의 글과 이어진 카드가 옆에 보입니다')], [TR('별자리'), '#/graph']),
      ]));
      // 모아 받기: 크롬 확장 프로그램이 글 · 자료를 파일로 받는다 (그 사이트를 열면 페이지 안에 단추가 나온다)
      main.appendChild(group('saver', TR('모아 받기'), [
        card('down', TR('글을 파일로'), [TR.rich('{0} 의 글을 받거나 복사합니다', siteRow(sites.posts)), 'MD · HTML · TXT · PDF · EPUB · MOBI', TR('여러 편을 골라 한 권으로 묶습니다')], null,
          [more('help-posts-how', null, () => sitesHow(TR('글을 파일로 받는 법'), sites.posts))]),
        card('send', h('span', TR('킨들로 보내기'), ' ', kPill), [TR('형식을 EPUB · MOBI 로 고르면 “킨들로 보내기”가 나옵니다'), TR('이 컴퓨터(맥 · 윈도우)에 킨들 도우미를 한 번 설치합니다')], saverUrl ? [TR('킨들 설정'), saverUrl] : null,
          [kInstall, more('help-kindle-how', TR('준비하는 법'), kindleHow)]),
        card('file', TR('자료 한꺼번에'), [TR.rich('{0} 의 자료를 폴더별로 받습니다', siteRow(sites.files)), TR('Twinkl 은 자료 설명을 PDF 첫 쪽에 넣습니다')], null,
          [more('help-files-how', null, () => sitesHow(TR('자료를 한꺼번에 받는 법'), sites.files))]),
        card('image', TR('그림 고르기'), [TR('모두 넣기 · 첫 장만 · 빼기 가운데 고릅니다')]),
      ]));
      main.appendChild(group('devices', TR('기기'), [
        card('user', TR('계정'), [TR('로그인하면 기기끼리 같은 카드를 봅니다'), TR('로그인하지 않으면 이 기기에만 저장됩니다')], [TR('설정'), '#/settings']),
        card('down', TR('크롬 확장 프로그램'), [TR('맥과 윈도우의 크롬 · 엣지 · 브레이브 · 웨일에서 씁니다'), TR('확장 프로그램으로 모으고, 웹과 아이폰에서 되새깁니다')], [TR('설치하기'), '#/install']),
        card('phone', TR('아이폰'), [TR('사파리에서 이 사이트를 홈 화면에 추가하면 앱처럼 열립니다')], [TR('설치하기'), '#/install']),
        card('export', TR('내보내기'), [TR('마크다운 · CSV · 백업 파일로 받습니다')], [TR('내보내기'), '#/import']),
      ]));
      const row = (keys, what) => h('div.key-row', keys, h('span', what));
      main.appendChild(h('section.block.help', { id: 'help-keys' }, h('div.block-head', h('h2', TR('단축키'))),
        h('div.key-grid',
          h('div.key-col', h('h3', TR('이 화면')),
            row(k(KEY.mod, 'K'), TR('검색')), row(k('/'), TR('검색')),
            row(k('Space'), TR('되새김 — 다음')), row(k('R'), TR('되새김 — 그만 보기')), row(k('Q'), TR('되새김 — 퀴즈')), row(k('P'), TR('되새김 — 간격')), row(k(KEY.mod, '\\'), TR('왼쪽 메뉴 접기 · 펴기'))),
          h('div.key-col', h('h3', TR('확장 프로그램')),
            row(k(KEY.mod, TR('끌기')), TR('밑줄 단추 보이기')), row(k(KEY.alt, 'H'), TR('고른 글을 바로 저장')),
            row(k(KEY.alt, 'C'), TR('구간 시작 · 끝')), row(k('B'), TR('구간 시작 · 끝 (영상 페이지)')), row(k(KEY.shift, 'B'), TR('구간 버리기'))))));

      return () => hw.stop();
    },
  };

  // ── 설정 ──
  /**
   * 설정의 "받아 적기" 칸 (확장 프로그램 안에서만): 자막이 없는 구간의 소리를 크롬의 말 인식으로 글로 바꾼다.
   *   설정은 chrome.storage.local 의 dictate = { mode: 'off' | 'device' | 'cloud', lang: 'auto' | 'ko-KR' …, auto, packs: [받아 둔 말 꾸러미] }
   *   말 꾸러미는 이 화면(확장 프로그램의 주소)에서 단추를 눌러 받아야 한다 — 크롬은 주소마다, 사람이 누른 때에만 받게 해 준다.
   */
  function dictatePanel() {
    const SR = root.SpeechRecognition || root.webkitSpeechRecognition || null;
    const canLocal = !!(SR && typeof SR.available === 'function' && typeof SR.install === 'function');
    const store = A.ext.storage.local;
    const LANGS = U.SPEECH_LANGS;
    const nameOf = (code) => { const hit = LANGS.find((x) => x[0] === code); return hit ? hit[1] : code; };
    let cfg = { mode: 'off', lang: 'auto', auto: true, packs: [] };
    let packLang = '', busy = '', note = '';
    const state = {};   // 말 → 'available' | 'downloadable' | 'downloading' | 'unavailable'
    const rows = h('div.form.rows');
    const box = h('section#set-dictate.panel', phead('mic', TR('받아 적기'), [
      TR('팟캐스트처럼 자막이 없는 구간은, 담은 소리를 크롬의 말 인식으로 받아 적어 카드의 글로 넣습니다.'),
      TR('“이 기기에서”는 말 꾸러미를 한 번 받아 두면 소리가 컴퓨터 밖으로 나가지 않습니다.'),
      TR('“구글 서버로”는 꾸러미 없이 바로 되지만, 담은 소리가 구글의 말 인식 서비스로 보내집니다.'),
      TR('받아 적은 글은 틀릴 수 있으니 카드에서 고쳐 주세요.')]), rows);
    const save = (patch) => { cfg = Object.assign({}, cfg, patch); try { store.set({ dictate: cfg }); } catch (e) { /* ignore */ } draw(); };
    const ask = async (code) => { try { return await SR.available({ langs: [code], processLocally: true }); } catch (e) { return 'unavailable'; } };
    /** 받아 둔 꾸러미가 아직 있는지 다시 본다 (크롬이 지웠을 수 있다) */
    async function checkPacks() {
      if (!canLocal) return;
      const want = Array.from(new Set(cfg.packs.concat(packLang ? [packLang] : [])));
      for (const code of want) state[code] = await ask(code);
      const have = cfg.packs.filter((c) => state[c] === 'available');
      if (have.length !== cfg.packs.length) save({ packs: have }); else draw();
    }
    async function getPack(code) {
      if (busy) return;
      busy = code; note = ''; draw();
      let ok = false;
      try { ok = !!(await SR.install({ langs: [code], processLocally: true })); } catch (e) { note = String((e && e.message) || e); }
      state[code] = await ask(code);
      busy = '';
      if (ok && state[code] === 'available') { note = ''; save({ packs: Array.from(new Set(cfg.packs.concat([code]))) }); toast(TR`${nameOf(code)} 말 꾸러미를 받았습니다`); }
      else { if (!note) note = TR('받지 못했습니다 — 인터넷 연결을 확인한 뒤 다시 눌러 보세요.'); draw(); }
    }
    function draw() {
      clear(rows);
      const mode = h('select.select', { 'aria-label': TR('받아 적기'), onchange: () => { save({ mode: mode.value }); if (mode.value === 'device') checkPacks(); } },
        h('option', { value: 'off', selected: cfg.mode === 'off' }, TR('끔')),
        canLocal ? h('option', { value: 'device', selected: cfg.mode === 'device' }, TR('이 기기에서')) : null,
        h('option', { value: 'cloud', selected: cfg.mode === 'cloud' }, TR('구글 서버로')));
      rows.appendChild(h('label', h('span', TR('받아 적기'), cfg.mode === 'cloud' ? h('small', TR('담은 소리가 구글의 말 인식 서비스로 보내집니다')) : cfg.mode === 'device' ? h('small', TR('소리가 이 컴퓨터 밖으로 나가지 않습니다')) : null), mode));
      if (cfg.mode === 'off') return;
      const lang = h('select.select', { 'aria-label': TR('받아 적을 말'), onchange: () => { save({ lang: lang.value }); if (lang.value !== 'auto') { packLang = lang.value; checkPacks(); } } },
        h('option', { value: 'auto', selected: cfg.lang === 'auto' }, TR('자동 (제목과 페이지의 말)')),
        LANGS.map(([code, name]) => h('option', { value: code, selected: cfg.lang === code }, name)));
      rows.appendChild(h('label', h('span', TR('받아 적을 말')), lang));
      rows.appendChild(h('label', h('span', TR('저장하면 바로 받아 적기'), h('small', TR('끄면 저장한 창의 “받아 적기” 단추를 눌렀을 때만 합니다'))),
        h('input.switch', { type: 'checkbox', checked: cfg.auto, 'aria-label': TR('저장하면 바로 받아 적기'), onchange: (e) => save({ auto: e.target.checked }) })));
      if (cfg.mode !== 'device') return;
      // 말 꾸러미: 받아 둔 것 · 더 받기
      if (!packLang) packLang = cfg.lang !== 'auto' ? cfg.lang : (LANGS.find(([c]) => !cfg.packs.includes(c)) || LANGS[0])[0];
      const pick = h('select.select', { 'aria-label': TR('받을 말 꾸러미'), disabled: !!busy, onchange: () => { packLang = pick.value; note = ''; checkPacks(); } },
        LANGS.map(([code, name]) => h('option', { value: code, selected: packLang === code }, name + (cfg.packs.includes(code) ? ' ✓' : ''))));
      const have = cfg.packs.includes(packLang), st = state[packLang];
      const btn = h('button.btn', { type: 'button', disabled: !!busy || have || st === 'unavailable', onclick: () => getPack(packLang) },
        busy === packLang || st === 'downloading' ? TR('받는 중…') : have ? TR('받아 둠') : TR('꾸러미 받기'));
      const said = busy ? TR('처음에는 몇 분 걸릴 수 있습니다 (한국어 약 160MB · 영어 약 400MB). 이 화면을 열어 두세요.')
        : note || (st === 'unavailable' ? TR('이 크롬에서는 이 말의 꾸러미를 받을 수 없습니다 — “구글 서버로”를 써 보세요.')
          : cfg.packs.length ? TR`받아 둔 말: ${cfg.packs.map(nameOf).join(' · ')}` : TR('아직 받아 둔 말 꾸러미가 없습니다 — 받아 적을 말의 꾸러미를 받아 주세요.'));
      rows.appendChild(h('label.pack-row', h('span', TR('말 꾸러미'), h('small.pack-note', said)), h('span.pack-get', pick, btn)));
    }
    try { store.get('dictate', (v) => {
      const d = (v && v.dictate) || {};
      cfg = { mode: d.mode === 'device' && canLocal ? 'device' : d.mode === 'cloud' || d.mode === 'device' ? 'cloud' : 'off', lang: typeof d.lang === 'string' && d.lang ? d.lang : 'auto', auto: d.auto !== false, packs: Array.isArray(d.packs) ? d.packs.map(String) : [] };
      if (d.mode === 'device' && !canLocal) cfg.mode = 'off';
      draw(); checkPacks();
    }); } catch (e) { draw(); }
    draw();
    return box;
  }

  A.views.settings = {
    title: TR('설정'),
    render(main, params, query) {
      const st = A.store;
      const set = M.settings(st);
      main.appendChild(head(TR('설정')));
      const acctBox = A.account.panel();
      main.appendChild(acctBox);
      A.views.settings.onSync = () => acctBox._refresh();
      const num = (key, min, max) => h('input.input.num', { type: 'number', min, max, value: set[key], 'aria-label': key, onchange: (e) => { const v = Math.max(min, Math.min(max, Math.round(Number(e.target.value) || min))); e.target.value = v; M.setSetting(st, { [key]: v }); } });
      const share = h('input', { type: 'range', min: 0, max: 100, step: 10, value: Math.round(set.newShare * 100), 'aria-label': TR('새 카드 비율'), oninput: (e) => { shareLabel.textContent = e.target.value + '%'; }, onchange: (e) => M.setSetting(st, { newShare: Number(e.target.value) / 100 }) });
      const shareLabel = h('span.range-val', Math.round(set.newShare * 100) + '%');
      // 하루에 몇 장 · 몇 번 · 언제: 여러 번으로 나누면 카드도 그만큼 나뉘고, 둘째 묶음부터는 정한 시각이 되어야 열린다
      const clocks = M.sessionClocks(set, M.MAX_SESSIONS);
      const ORD = [TR('첫째'), TR('둘째'), TR('셋째'), TR('넷째')];
      const timesBox = h('span.times');
      const perNote = h('span.form-note');
      const drawTimes = (n) => {
        clear(timesBox);
        for (let i = 0; i < n; i++) {
          timesBox.appendChild(h('span.time-chip', n > 1 ? h('span', ORD[i]) : null,
            h('input.input.num', { type: 'time', value: clocks[i], 'aria-label': n > 1 ? TR`${ORD[i]} 되새김 시각` : TR('되새김 시각'), onchange: (e) => {
              if (!/^\d\d:\d\d$/.test(e.target.value)) return;
              clocks[i] = e.target.value;
              M.setSetting(st, i === 0 ? { at: clocks.slice(), remindAt: clocks[0] } : { at: clocks.slice() });
            } })));
        }
        const per = Math.ceil((Number(M.settings(st).perDay) || 5) / n);
        perNote.textContent = n > 1 ? TR`한 번에 ${per}장쯤` : '';
      };
      const sesSel = h('select.select', { 'aria-label': TR('하루에 몇 번'), onchange: (e) => { const n = Number(e.target.value) || 1; M.setSetting(st, { sessions: n, at: clocks.slice() }); drawTimes(n); } },
        [TR('한 번'), TR('두 번'), TR('세 번'), TR('네 번')].map((t, i) => h('option', { value: String(i + 1), selected: M.sessionCount(set) === i + 1 }, t)));
      drawTimes(M.sessionCount(set));
      main.appendChild(h('section#set-recall.panel', phead('cards', TR('되새김'), [
        TR('하루에 볼 카드 수에는 퀴즈도 들어갑니다. 그날 몫을 마치면 다음 날까지 다시 나오지 않습니다.'),
        TR('하루에 여러 번으로 나누면 카드도 그만큼 나뉘고, 둘째 묶음부터는 정한 시각이 되어야 열립니다. 첫 묶음은 아침부터 볼 수 있습니다.'),
        TR('새 카드 비율을 뺀 나머지는, 전에 본 카드를 잊을 만할 때 다시 보여 줍니다.'),
        TR('알림은 크롬 확장 프로그램과 아이폰 앱이 정한 시각에 보냅니다. 그 묶음을 이미 시작했으면 알리지 않습니다.')]),
        h('div.form.rows',
          h('label', h('span', TR('하루에 볼 카드')), h('span.form-pair', perNote, num('perDay', 1, 100))),
          h('label', h('span', TR('하루에 몇 번')), sesSel),
          h('div.form-row', h('span', TR('언제')), timesBox),
          h('label', h('span', TR('시각이 되면 알리기')),
            h('input.switch', { type: 'checkbox', checked: set.remind !== false, 'aria-label': TR('시각이 되면 알리기'), onchange: (e) => M.setSetting(st, { remind: e.target.checked }) })),
          h('label', h('span', TR('하루 퀴즈 한도')), num('maxQuiz', 1, 200)),
          h('label', h('span', TR('새 카드 비율')), h('span.range', share, shareLabel)),
          h('label', h('span', TR('이름')), h('input.input', { type: 'text', value: set.name || '', placeholder: TR('(없음)'), 'aria-label': TR('이름'), onchange: (e) => M.setSetting(st, { name: U.normText(e.target.value) }) })))));

      // 팟캐스트 · 영상의 글 가리기: 소리를 먼저 듣고 글을 확인하는 듣기 연습 (책장의 팟캐스트 · 영상 화면에도 같은 단추가 있다)
      const capSel = h('select.select', { 'aria-label': TR('팟캐스트 · 영상의 글 가리기'), onchange: () => M.setSetting(st, { capHide: capSel.value }) },
        h('option', { value: '', selected: !M.capHide(st) }, TR('가리지 않기')),
        h('option', { value: 'all', selected: M.capHide(st) === 'all' }, TR('가려 두고, 누르면 한꺼번에 보기')),
        h('option', { value: 'word', selected: M.capHide(st) === 'word' }, TR('낱말마다 네모로 가리고, 누른 낱말만 보기')));
      main.appendChild(h('section#set-listen.panel', phead('eyeoff', TR('듣기 연습'), [
        TR('팟캐스트와 영상에서 담은 카드의 글(자막 · 받아 적은 글)을 먼저 가려 둡니다. 소리를 먼저 듣고, 눌러서 글을 확인하세요.'),
        TR('책과 기사의 밑줄은 가리지 않습니다. 책장의 팟캐스트 · 영상 화면에는 단추 둘(통째로 가리기 · 낱말마다 가리기)이 있습니다.')]),
        h('div.form.rows', h('label', h('span', TR('팟캐스트 · 영상의 글 가리기')), capSel))));

      // 언어: 자동(기기의 첫째 언어) · 한국어 · English — 고르면 화면을 새로 읽는다 (확장 프로그램에서는 페이지 안의 단추 · 알림도 따라온다)
      const langSel = h('select.select', { 'aria-label': TR('언어'), onchange: () => { A.lang.choose(langSel.value); setTimeout(() => location.reload(), 80); } },
        h('option', { value: '', selected: !A.lang.choice }, TR('자동 (기기의 언어)')),
        h('option', { value: 'ko', selected: A.lang.choice === 'ko' }, '한국어'),   // i18n:skip (언어의 제 이름)
        h('option', { value: 'en', selected: A.lang.choice === 'en' }, 'English'));
      main.appendChild(h('section#set-lang.panel', phead('globe', TR('언어'), [TR('자동은 기기의 첫째 언어가 한국어면 한국어로, 아니면 영어로 보여 줍니다.')]),
        h('div.form.rows', h('label', h('span', TR('화면 글')), langSel))));

      // 모아 받기 (확장 프로그램 안에서만): 받기 단추는 그 사이트의 페이지 안에 있고, 여기서는 킨들 설정으로 간다
      if (A.saverUrl()) {
        main.appendChild(h('section#set-saver.panel', phead('down', TR('모아 받기'), [TR('Shortform · Medium · Substack 의 글을 파일로 받거나 킨들로 보냅니다.'), TR('Twinkl · Tāhūrangi · UC Learn 의 자료를 한꺼번에 받습니다.'), TR('그 사이트를 열면 페이지 안에 단추가 나옵니다.')]),
          h('div.import-rows',
            h('div.import-row', h('div', h('b', TR('킨들로 보내기'))), h('a.btn', { href: A.saverUrl(), target: '_blank', rel: 'noopener' }, TR('설정 열기'))))));
      }

      // 받아 적기 (확장 프로그램 안에서만 — 크롬의 말 인식을 확장 프로그램이 쓴다)
      let dictBox = null;
      const speech = root.SpeechRecognition || root.webkitSpeechRecognition;
      if (A.ext && A.ext.storage && A.ext.storage.local && speech && typeof speech.available === 'function') { dictBox = dictatePanel(); main.appendChild(dictBox); }   // 담은 소리를 받아 주는 말 인식이 있는 브라우저에서만

      const samples = st.list('src').filter((d) => d.data.origin === 'sample').length;
      main.appendChild(h('section.panel', phead('settings', TR('이 기기의 데이터'), [TR('“모두 지우기”는 이 브라우저의 카드와 로그인 정보만 지웁니다.'), TR('서버에 올라간 카드는 다시 로그인하면 내려받습니다.')]),
        h('div.import-rows',
          samples ? h('div.import-row', h('div', h('b', TR`예시 ${samples}편`)), h('button.btn', { type: 'button', onclick: () => { const n = A.removeSample(); toast(TR`예시 ${n}편을 지웠습니다`); } }, TR('예시 지우기'))) : null,
          h('div.import-row', h('div', h('b', TR('이 기기의 데이터'))),
            h('button.btn.danger', { type: 'button', onclick: async () => {
              const dirty = st.dirtyDocs().length, aud = A.account ? A.account.localAudio() : 0;
              if (!(await confirmBox(TR`이 기기의 밑줄 데이터를 모두 지울까요?${dirty ? TR` 아직 서버에 올리지 않은 변경 ${dirty}개는 영영 사라집니다.` : ''}${aud ? TR` 이 기기에만 있는 소리 ${aud}개도 함께 사라집니다.` : ''}${A.signedIn() ? TR(' 이 기기에서는 로그아웃됩니다.') : TR(' 로그인하지 않은 상태라서 어디에도 남지 않습니다.')}`, TR('모두 지우기'), true))) return;
              // 다른 탭 · 배경 일꾼이 맞추는 중이면 끝나기를 기다린다 (비운 저장소에 "여기까지 받았다"는 표시가 되살아나 카드를 다시 받지 못하게 되지 않게)
              await A.lock(async () => {
                if (A.signedIn()) await A.client.signOut().catch(() => {});
                await st.wipe();
              });
              toast(TR('지웠습니다')); A.go('#/');
            } }, TR('모두 지우기'))))));
      main.appendChild(h('p.about', TR`밑줄 ${A.version}`));
      main.appendChild(h('p.about', h('a.linkish', { href: '#/help' }, TR('도움말')), ' · ', h('a.linkish', { href: 'privacy.html', target: '_blank', rel: 'noopener' }, TR('개인정보 안내'))));
      // 다른 화면에서 "설정의 그 칸"으로 보냈을 때 (#/settings?to=dictate): 그 칸이 보이게 한다
      const to = query && query.to ? document.getElementById('set-' + String(query.to).replace(/[^a-z]/g, '')) : null;
      if (to) setTimeout(() => { try { to.scrollIntoView({ block: 'start' }); to.classList.add('flash'); setTimeout(() => to.classList.remove('flash'), 1600); } catch (e) { /* ignore */ } }, 60);
      return () => { A.views.settings.onSync = null; };
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
;
/* js/account.js */
/*
 * 밑줄 – 계정: 회원가입 · 로그인 · 메일 확인 · 비밀번호 다시 정하기 · 로그아웃 · 탈퇴 · 서버에 쓴 양
 *
 * 누구나 이메일과 비밀번호로 가입한다. 로그인하지 않아도 이 기기에서는 그대로 쓸 수 있고,
 * 로그인하면 카드·퀴즈·복습 기록·소리가 서버(Supabase)에 올라가 아이폰과 다른 컴퓨터에서 같은 것을 본다.
 */
(function (root) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로
  const Mitjul = root.Mitjul;
  const { h, clear, icon, info, toast, modal, confirmBox } = Mitjul.ui;
  const Supa = Mitjul.supa;
  const A = Mitjul.app;

  const MIN_PASS = 8;
  /** 계정을 바꾸거나 지워도 이 기기에 남겨 둘 것 (카드가 아니라 기기에 딸린 설정) */
  const DEVICE_META = ['supa', 'kindleBase', 'kindleOpen', 'kindleAuto'];
  const acct = (A.account = { busy: false, MIN_PASS });
  const ui = { tab: 'in', email: '' };
  const store = () => A.store;
  const session = () => { const s = store().meta.get('session'); return s && s.user ? s : null; };
  const errText = (e) => (e && e.message) || String(e);
  const isMail = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);
  const sameMail = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let panels = [];
  const redraw = (force) => { panels = panels.filter((p) => p.isConnected); for (const p of panels) p._refresh(force); };

  /** 메일의 링크(가입 확인 · 비밀번호 재설정)가 돌아올 웹 주소. 확장 프로그램 안에서는 웹 앱 주소(config 의 appUrl)를 쓴다 */
  acct.redirect = () => {
    if (/^https?:$/.test(location.protocol)) return location.origin + location.pathname + location.search;
    const app = String((root.MITJUL_CONFIG || {}).appUrl || '').trim();
    return /^https?:\/\//.test(app) ? app : '';
  };
  const setWait = (kind, email) => store().meta.set('acctWait', kind ? { kind, email, at: A.now() } : null);

  // ── 메일의 링크로 돌아왔을 때 ──
  acct.isAuthHash = (hash) => { const s = String(hash || ''); return !s.startsWith('#/') && /(^#|&)(access_token|error|error_code)=/.test(s); };
  /** 주소 뒤의 # 을 읽어 온다. 토큰이 주소 창과 방문 기록에 남지 않게 바로 지운다. 아직 로그인하지는 않는다 */
  acct.takeHash = async () => {
    const hash = location.hash;
    try { history.replaceState(null, '', location.pathname + location.search + '#/settings'); } catch (e) { /* ignore */ }
    try { return await A.client.readFragment(hash); } catch (e) { return { error: errText(e) }; }
  };
  /** 읽어 온 링크를 처리한다: 누구 계정인지 확인 → (재설정이면) 새 비밀번호 → 로그인 마무리 */
  acct.afterLink = async (link) => {
    if (!link) return;
    if (link.error) { toast(TR`메일의 링크로 들어오지 못했습니다 — ${link.error}`, { error: true, ms: 9000 }); return; }
    const wait = store().meta.get('acctWait');
    const cur = session();
    const mine = (wait && sameMail(wait.email, link.user.email)) || (cur && cur.user.id === link.user.id);
    acct.busy = true;
    try {
      if (!mine) {
        // 이 기기에서 시작한 가입·재설정이 아니다 (다른 브라우저에서 가입했거나, 남이 보낸 링크일 수 있다) → 계정을 보여 주고 묻는다
        const n = store().list('hl').length;
        const ok = await confirmBox(TR`메일의 링크로 ${link.user.email || TR('알 수 없는')} 계정에 로그인합니다. 내 계정이 맞으면 계속하세요.${n && !store().meta.get('uid') ? TR` 이 기기에 든 카드 ${n}장은 이 계정으로 올라갑니다.` : ''}`, TR('이 계정으로 로그인'));
        if (!ok) { toast(TR('로그인하지 않았습니다')); return; }
      }
      // 다른 탭 · 배경 일꾼이 앞 계정으로 맞추는 중이면 끝난 뒤에 계정을 바꾼다 (두 계정의 카드가 섞이지 않게)
      await A.lock(() => A.client.adopt(link));
    } finally { acct.busy = false; }
    redraw(true);
    if (link.type === 'recovery') await acct.passwordBox({ recovery: true });
    await acct.settle(link.type === 'recovery' ? 'in' : 'link');
  };

  // ── 로그인한 뒤의 마무리: 이 기기에 다른 계정의 카드가 있으면 어떻게 할지 묻는다 ──
  acct.settle = async (how) => {
    const s = session();
    if (!s) return false;
    const st = store();
    const owner = st.meta.get('uid');
    if (owner && owner !== s.user.id) {
      acct.busy = true;
      try {
        const cards = st.list('hl').length;
        // 카드가 없어도 캔버스(적어 둔 글이 들어 있다) · 복습 기록이 남아 있으면 묻는다 — 말없이 새 계정에 올리지 않는다
        const anyLive = Array.from(st.docs.values()).some((d) => !d.del && d.kind !== 'set');
        if (anyLive) {
          const pick = await switchBox(s.user.email, cards);
          if (pick === 'cancel') { await A.client.signOut(); toast(TR('로그인하지 않았습니다')); redraw(true); return false; }
          await A.lock(async () => {
            if (pick === 'wipe') await st.wipe(DEVICE_META.concat(['session']));
            else { await st.refresh(); await detachLocal(); }
          });
        } else await A.lock(async () => { await st.refresh(); st.detach(); await st.flush(); });
      } finally { acct.busy = false; }
    }
    st.meta.set('acctWait', null);
    toast(how === 'up' ? TR('가입했습니다 — 로그인된 상태입니다') : how === 'link' ? TR('가입을 마쳤습니다 — 로그인된 상태입니다') : TR('로그인했습니다'));
    redraw(true);
    A.syncNow({ loud: true });
    return true;
  };
  /** 이 기기에만 있는 소리(서버에 올라가지 않은 MP3)의 수 — 이 기기를 비우면 되찾을 수 없는 것 */
  const localAudio = () => store().list('hl').filter((d) => d.data.media && d.data.media.audio === 'local').length;
  acct.localAudio = localAudio;
  function switchBox(email, cards) {
    return new Promise((resolve) => {
      let done = false;
      const dirty = store().dirtyDocs().length, aud = localAudio();
      const lose = dirty || aud ? h('p.hint.warn', TR`이 기기에는 ${[dirty ? TR`서버에 올라가지 않은 변경 ${dirty}개` : '', aud ? TR`이 기기에만 있는 소리 ${aud}개` : ''].filter(Boolean).join(A.lang.en ? ' and ' : '와 ')}가 있습니다. “지우고 로그인”을 고르면 어디에도 남지 않고 사라집니다.`) : null;   // i18n:skip (이음말)
      const finish = (v) => { if (done) return; done = true; resolve(v); m.close(); };
      const m = modal({
        title: TR('이 기기에 다른 계정의 카드가 있습니다'), cls: 'small',
        body: h('div.acct-dialog',
          h('p', TR.rich('이 기기에는 다른 계정으로 맞추던 카드 {0}장이 들어 있습니다. {1} 계정으로 로그인하면서 이 카드를 어떻게 할까요?', String(cards), h('b', email || TR('새 계정')))),
          h('ul.acct-choices',
            h('li', h('b', TR('지우고 로그인')), TR(' — 이 기기를 비우고 새 계정의 카드를 내려받습니다. 다른 사람이 쓰던 컴퓨터라면 이쪽입니다.')),
            h('li', h('b', TR('합쳐서 로그인')), TR(' — 이 기기의 카드를 새 계정에 올려 합칩니다. 둘 다 내 계정일 때만 고르세요.'))),
          lose),
        footer: [
          h('button.btn', { type: 'button', onclick: () => finish('cancel') }, TR('취소')),
          h('button.btn', { type: 'button', onclick: () => finish('merge') }, TR('합쳐서 로그인')),
          h('button.btn.danger', { type: 'button', onclick: () => finish('wipe') }, TR('지우고 로그인')),
        ],
        onClose: () => { if (!done) { done = true; resolve('cancel'); } },
      });
    });
  }
  /** 이 기기의 카드를 계정에서 떼어 낸다 — 다음에 맞출 때 지금 로그인한 계정으로 모두 올라간다 */
  async function detachLocal() {
    const st = store();
    // 서버에만 있던 소리는 계정과 함께 사라진다. 이 기기에 받아 둔 소리만 다시 올린다
    for (const d of st.list('hl').slice()) {
      const m = d.data.media;
      if (!m || m.audio !== 'cloud') continue;
      const have = await st.blobs.get(Supa.audioKey(d.id)).catch(() => null);
      const media = Object.assign({}, m);
      if (have) media.audio = 'local'; else delete media.audio;
      st.put('hl', d.id, Object.assign({}, d.data, { media }));
    }
    st.detach();
    await st.flush();
  }
  /** 돌고 있는 맞추기가 끝나기를 기다렸다가 한 번 더 맞춘다 */
  async function syncAndWait() {
    for (let i = 0; i < 300 && A.sync.busy; i++) await sleep(100);
    await A.syncNow();
    for (let i = 0; i < 300 && A.sync.busy; i++) await sleep(100);
  }

  // ── 대화 상자 ──
  const passInput = (label, auto) => h('input.input', { type: 'password', autocomplete: auto || 'new-password', 'aria-label': label, placeholder: label });
  const onEnter = (el, fn) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); fn(); } });

  /** 비밀번호를 잊었어요 → 다시 정하는 링크를 메일로 */
  acct.forgotBox = (preset) => {
    const email = h('input.input', { type: 'email', value: preset || '', placeholder: TR('가입한 이메일'), autocomplete: 'username', 'aria-label': TR('가입한 이메일'), autofocus: true, spellcheck: 'false' });
    const msg = h('p.hint', { role: 'status' });
    const send = h('button.btn.primary', { type: 'button', onclick: () => go() }, TR('메일 보내기'));
    const m = modal({
      title: TR('비밀번호 다시 정하기'), cls: 'small',
      body: h('div.form',
        h('p.hint', TR('이메일로 재설정 링크를 받습니다')),
        h('label', TR('이메일'), email), msg),
      footer: [h('button.btn', { type: 'button', onclick: () => m.close() }, TR('취소')), send],
    });
    async function go() {
      const v = email.value.trim();
      msg.className = 'hint';
      if (!isMail(v)) { msg.textContent = TR('이메일 주소를 확인해 주세요'); msg.classList.add('warn'); email.focus(); return; }
      send.disabled = true;
      try {
        await A.client.recover(v, acct.redirect());
        setWait('recovery', v);
        m.close();
        toast(TR('메일을 보냈습니다 — 가입한 주소라면 곧 도착합니다. 메일의 링크를 눌러 주세요'), { ms: 8000 });
      } catch (e) { msg.textContent = errText(e); msg.classList.add('warn'); send.disabled = false; }
    }
    onEnter(email, go);
  };

  /** 새 비밀번호 정하기 (메일의 링크로 들어왔을 때 · 설정에서 바꿀 때). 바꿨으면 true */
  acct.passwordBox = (o) => new Promise((resolve) => {
    const opts = o || {};
    let changed = false;
    const p1 = passInput(TR('새 비밀번호')), p2 = passInput(TR('새 비밀번호 확인'));
    p1.autofocus = true;
    const msg = h('p.hint', { role: 'status' }, TR`${MIN_PASS}자 이상으로 정해 주세요.`);
    const save = h('button.btn.primary', { type: 'button', onclick: () => go() }, TR('비밀번호 바꾸기'));
    const m = modal({
      title: TR('새 비밀번호 정하기'), cls: 'small',
      body: h('div.form', h('label', TR('새 비밀번호'), p1), h('label', TR('한 번 더'), p2), msg),
      footer: [h('button.btn', { type: 'button', onclick: () => m.close() }, opts.recovery ? TR('나중에') : TR('취소')), save],
      onClose: () => resolve(changed),
    });
    async function go() {
      msg.className = 'hint';
      const warn = (t, el) => { msg.textContent = t; msg.classList.add('warn'); if (el) el.focus(); };
      if (p1.value.length < MIN_PASS) return warn(TR`비밀번호는 ${MIN_PASS}자 이상이어야 합니다`, p1);
      if (p1.value !== p2.value) return warn(TR('두 칸의 비밀번호가 다릅니다'), p2);
      save.disabled = true;
      try { await A.client.updateUser({ password: p1.value }); changed = true; m.close(); toast(TR('비밀번호를 바꿨습니다')); }
      catch (e) { warn(errText(e)); save.disabled = false; }
    }
    onEnter(p1, () => p2.focus()); onEnter(p2, go);
  });

  /** 로그아웃: 이 기기의 카드를 남길지 지울지 고른다 */
  acct.signOutBox = () => {
    const s = session();
    if (!s) return;
    const st = store();
    const cards = st.list('hl').length, dirty = st.dirtyDocs().length;
    const msg = h('p.hint', { role: 'status' }, dirty ? TR`아직 서버에 올리지 않은 변경 ${dirty}개는 로그아웃하기 전에 먼저 올립니다.` : '');
    const keep = h('button.btn.primary', { type: 'button', onclick: () => run(false) }, TR('남기고 로그아웃'));
    const wipe = h('button.btn.danger', { type: 'button', onclick: () => run(true) }, TR('지우고 로그아웃'));
    const m = modal({
      title: TR('로그아웃'), cls: 'small',
      body: h('div.acct-dialog',
        h('p', TR.rich('{0} 에서 로그아웃합니다. 이 기기에 든 카드 {1}장은 어떻게 할까요?', h('b', s.user.email || TR('이 계정')), String(cards))),
        h('ul.acct-choices',
          h('li', h('b', TR('남기고 로그아웃')), TR(' — 로그인하지 않아도 이 기기에서 계속 볼 수 있습니다.')),
          h('li', h('b', TR('지우고 로그아웃')), TR(' — 이 기기를 비웁니다. 서버의 카드는 그대로이고, 다시 로그인하면 내려받습니다. 함께 쓰는 컴퓨터라면 이쪽입니다.'))),
        msg),
      footer: [h('button.btn', { type: 'button', onclick: () => m.close() }, TR('취소')), wipe, keep],
    });
    async function run(wipeIt) {
      keep.disabled = wipe.disabled = true;
      if (st.dirtyDocs().length) { msg.textContent = TR('서버에 올리는 중…'); await syncAndWait(); }
      const left = st.dirtyDocs().length, aud = localAudio();
      // 서버에 올라가지 못한 것(변경 · 너무 크거나 자리가 없어 못 올린 소리)은 이 기기를 비우면 어디에도 남지 않는다
      if (wipeIt && (left || aud) && !(await confirmBox(TR`${[left ? TR`아직 서버에 올리지 못한 변경 ${left}개` : '', aud ? TR`이 기기에만 있는 소리 ${aud}개` : ''].filter(Boolean).join(A.lang.en ? ' and ' : '와 ')}는 영영 사라집니다. 그래도 이 기기에서 지울까요?`, TR('지우고 로그아웃'), true))) { keep.disabled = wipe.disabled = false; msg.textContent = ''; return; }   // i18n:skip (이음말)
      acct.busy = true;
      try {
        for (let i = 0; i < 300 && A.sync.busy; i++) await sleep(100);
        // 다른 탭 · 배경 일꾼이 맞추는 중이면 끝나기를 기다린다 (비운 뒤에 받아 온 카드가 다시 내려앉지 않게)
        await A.lock(async () => {
          await A.client.signOut();
          if (wipeIt) await st.wipe(DEVICE_META);
          else { st.meta.set('acctWait', null); await st.flush(); }
        });
      } finally { acct.busy = false; }
      m.close();
      toast(wipeIt ? TR('로그아웃하고 이 기기를 비웠습니다') : TR('로그아웃했습니다 — 이 기기의 카드는 그대로 남습니다'));
      A.syncNow();
      redraw(true);
    }
  };

  /** 계정 지우기 (탈퇴) */
  acct.deleteBox = () => {
    const s = session();
    if (!s) return;
    const st = store();
    const typed = h('input.input', { type: 'email', placeholder: s.user.email || '', autocomplete: 'off', 'aria-label': TR('확인용 이메일'), spellcheck: 'false' });
    const also = h('input', { type: 'checkbox', checked: true, 'aria-label': TR('이 기기에 든 카드도 지우기') });
    const msg = h('p.hint', { role: 'status' });
    const cancel = h('button.btn', { type: 'button', onclick: () => m.close() }, TR('취소'));
    const go = h('button.btn.danger', { type: 'button', disabled: true, onclick: () => run() }, TR('계정 지우기'));
    typed.addEventListener('input', () => { go.disabled = !sameMail(typed.value, s.user.email); });
    const m = modal({
      title: TR('계정 지우기'), cls: 'small',
      body: h('div.form.acct-dialog',
        h('p', TR.rich('계정을 지우면 서버에 있는 카드·퀴즈·되새김 기록·캔버스·소리가 모두 지워지고 {0}. 아이폰과 다른 컴퓨터에서도 더는 맞춰지지 않습니다.', h('b', TR('되돌릴 수 없습니다')))),
        h('p.hint', TR.rich('남겨 두고 싶은 것이 있으면 먼저 {0} 에서 파일로 내보내세요.', h('a.linkish', { href: '#/import', onclick: () => m.close() }, TR('가져오기 · 내보내기')))),
        h('label', TR('확인을 위해 계정의 이메일 주소를 적어 주세요'), typed),
        h('label.check', also, h('span', TR('이 기기에 든 카드도 지우기'))),
        msg),
      footer: [cancel, go],
    });
    async function run() {
      if (!sameMail(typed.value, s.user.email)) return;
      go.disabled = cancel.disabled = typed.disabled = true;
      msg.className = 'hint';
      acct.busy = true;
      let ok = false;
      try {
        for (let i = 0; i < 300 && A.sync.busy; i++) await sleep(100);
        // 지우는 동안 다른 탭 · 배경 일꾼이 새로 올리지 못하게 맞추기와 차례를 지킨다
        await A.lock(async () => {
          await A.client.deleteAccount((t) => { msg.textContent = t + '…'; });
          ok = true;
          if (also.checked) await st.wipe(DEVICE_META);
          else { await st.refresh(); await detachLocal(); }
        });
      } catch (e) {
        if (ok) console.warn('[밑줄] 탈퇴 뒤 정리 실패', e);
        else { msg.textContent = errText(e); msg.classList.add('warn'); go.disabled = cancel.disabled = typed.disabled = false; }
      } finally { acct.busy = false; }
      if (!ok) return;
      m.close();
      toast(also.checked ? TR('계정과 이 기기의 카드를 지웠습니다') : TR('계정을 지웠습니다 — 이 기기의 카드는 그대로 남습니다'), { ms: 6000 });
      A.syncNow();
      if (also.checked) A.go('#/'); else redraw(true);
    }
  };

  // ── 서버에 쓴 양 ──
  let usage = null, usageFor = '', usageAt = 0, usageBusy = false;
  const fmtMb = (bytes) => { const v = bytes / 1048576; return bytes > 0 && v < 0.05 ? TR('0.1MB 미만') : (v >= 10 ? String(Math.round(v)) : (Math.round(v * 10) / 10).toFixed(1)) + 'MB'; };
  const num = (n) => Number(n || 0).toLocaleString(A.locale());
  function usageEl(uid) {
    const wrap = h('div.usage', { 'aria-label': TR('서버에 쓴 양') });
    if (usageFor !== uid) usage = null;
    const row = (label, ratio, text) => {
      const pct = Math.max(0, Math.min(1, ratio || 0));
      return [h('span.usage-label', label), h('span.usage-bar' + (pct >= 0.9 ? '.high' : ''), { title: Math.round(pct * 100) + '%' }, h('i', { style: { width: (pct > 0 ? Math.max(2, pct * 100) : 0) + '%' } })), h('span.usage-text', text)];
    };
    const fill = () => {
      clear(wrap);
      if (!usage) return;
      const u = usage;
      const docs = Math.max(u.docs / (u.max_docs || Infinity), u.doc_bytes / ((u.max_doc_mb || Infinity) * 1048576));
      const audio = Math.max(u.audio_files / (u.max_audio_files || Infinity), u.audio_bytes / ((u.max_audio_mb || Infinity) * 1048576));
      for (const el of row(TR('카드 · 기록'), docs, TR`${num(u.docs)}개 · ${fmtMb(u.doc_bytes)} / ${num(u.max_doc_mb)}MB`)) wrap.appendChild(el);
      for (const el of row(TR('소리'), audio, TR`${num(u.audio_files)}개 · ${fmtMb(u.audio_bytes)} / ${num(u.max_audio_mb)}MB`)) wrap.appendChild(el);
    };
    fill();
    const stale = usageFor !== uid || A.now() - usageAt > 30000 || usageAt < (store().meta.get('lastSync') || 0);
    if (stale && !usageBusy && navigator.onLine !== false) {
      usageBusy = true;
      A.client.usage().then((u) => { if (u && typeof u.docs === 'number') usage = u; }, () => { /* 예전 스키마이거나 닿지 않는다 — 조용히 넘어간다 */ })
        .finally(() => { usageBusy = false; usageFor = uid; usageAt = A.now(); if (wrap.isConnected && usage) fill(); });
    }
    return wrap;
  }

  // ── 설정 화면의 "계정" 칸 ──
  acct.panel = () => {
    const box = h('section.panel.acct', { id: 'account' });
    let sig = '';
    const sigNow = () => {
      const st = store(), s = session(), cfg = A.config();
      return JSON.stringify([s ? s.user.id : '', A.sync.state, A.sync.error, st.meta.get('lastSync') || 0, st.meta.get('acctWait') || 0, cfg.url, cfg.key, ui.tab, st.meta.get('audioBlocked') || 0, st.meta.get('audioSkip') || 0, st.meta.get('docSkip') || 0]);
    };
    const draw = () => {
      sig = sigNow();
      clear(box);
      box.appendChild(h('div.panel-head', icon('user', 20), h('h2', TR('계정')),
        info([TR('로그인하면 아이폰과 다른 컴퓨터에서도 같은 카드를 봅니다.'), TR('로그인하지 않으면 이 기기에만 저장됩니다.')], TR('계정 설명'))));
      const s = session();
      if (s) drawIn(box, s); else drawOut(box, draw);
    };
    box._refresh = (force) => {
      if (!force && sigNow() === sig) return;   // 그대로면 그대로 둔다
      const a = document.activeElement;
      if (!force && a && box.contains(a) && a.tagName !== 'BUTTON' && a.tagName !== 'SUMMARY') return;   // 쓰는 중
      draw();
    };
    panels.push(box);
    draw();
    return box;
  };

  function drawIn(box, s) {
    const st = store();
    const last = st.meta.get('lastSync');
    box.appendChild(h('p', h('b.acct-mail', s.user.email || TR('로그인됨'))));
    box.appendChild(h('p.hint' + (A.sync.state === 'error' ? '.warn' : ''), A.sync.state === 'error' ? TR`맞추지 못했습니다 — ${A.sync.error}` : A.sync.state === 'busy' ? TR('맞추는 중…') : last ? TR`마지막으로 맞춘 때: ${A.ago(last)}` : TR('아직 맞춘 적이 없습니다')));
    const blocked = st.meta.get('audioBlocked');
    if (blocked) box.appendChild(h('p.hint.warn', TR`소리 ${blocked.n || ''}개를 서버에 올리지 못했습니다 — 소리 저장 공간이 가득 찼습니다. 소리가 붙은 카드를 지워 자리를 내면 “지금 맞추기”로 다시 올릴 수 있습니다. (글은 그대로 맞춰지고, 소리는 이 기기에서 들을 수 있습니다)`));
    const skipped = Object.keys(st.meta.get('audioSkip') || {}).length;
    if (skipped) box.appendChild(h('p.hint.warn', TR`소리 ${skipped}개는 너무 커서 서버에 올리지 못했습니다 — 이 기기에서만 들을 수 있습니다.`));
    const refused = Object.keys(st.meta.get('docSkip') || {}).length;
    if (refused) box.appendChild(h('p.hint.warn', TR`카드(문서) ${refused}개는 서버가 받지 않아 이 기기에만 있습니다 — 아주 긴 문장이나 메모를 줄이면 다시 올라갑니다. 나머지는 그대로 맞춰집니다.`));
    box.appendChild(usageEl(s.user.id));
    box.appendChild(h('div.panel-actions',
      h('button.btn.primary', { type: 'button', onclick: () => A.syncNow({ loud: true }) }, TR('지금 맞추기')),
      h('button.btn', { type: 'button', onclick: () => acct.signOutBox() }, TR('로그아웃'))));
    box.appendChild(h('details.adv', h('summary', TR('계정 관리')),
      h('div.panel-actions',
        h('button.btn', { type: 'button', onclick: () => acct.passwordBox() }, TR('비밀번호 바꾸기')),
        h('button.btn.danger', { type: 'button', onclick: () => acct.deleteBox() }, TR('계정 지우기')))));
  }

  /** 홈 · 옆줄의 "로그인" · "회원가입" 단추: 설정의 계정 칸을 그 탭으로 열고 이메일 칸에 초점을 둔다 */
  acct.open = (tab) => {
    ui.tab = tab === 'up' ? 'up' : 'in';
    A.go('#/settings');
    redraw(true);
    // 설정 화면이 그려진 뒤에 초점을 둔다 (주소가 바뀌고 화면이 그려지기까지 한두 박자 걸린다)
    let tries = 0;
    const focus = () => {
      const f = document.querySelector('#account input[type=email]');
      if (f) { f.scrollIntoView({ block: 'center' }); f.focus({ preventScroll: true }); }
      else if (++tries < 20) setTimeout(focus, 40);
    };
    setTimeout(focus, 0);
  };

  function drawOut(box, draw) {
    const st = store();
    const cfg = A.config();
    const ready = A.client.configured() && Supa.keyKind(cfg.key) !== 'secret';
    if (!ready) {
      // 서버가 연결되지 않은 묶음 (운영자가 config.js 에 주소와 공개 키를 넣어야 한다 — 읽어보기.md)
      box.appendChild(h('p.hint', { id: 'acct-noserver' }, TR('지금은 로그인할 수 없습니다')));
      return;
    }

    const wait = st.meta.get('acctWait');
    if (wait && wait.kind === 'signup') {
      const again = h('button.btn.small', { type: 'button', onclick: async () => {
        again.disabled = true;
        try { await A.client.resend(wait.email, acct.redirect()); toast(TR('확인 메일을 다시 보냈습니다')); }
        catch (e) { toast(errText(e), { error: true, ms: 6000 }); }
        setTimeout(() => { again.disabled = false; }, 4000);
      } }, TR('메일 다시 보내기'));
      box.appendChild(h('div.acct-wait', { role: 'status' },
        h('b', TR('받은 편지함을 확인해 주세요')),
        h('p', TR.rich('{0} 메일의 링크를 눌러 주세요', h('span.acct-mail', wait.email))),
        h('p.acct-note', TR('안 보이면 스팸함 확인')),
        h('div.panel-actions', again, h('button.btn.small', { type: 'button', onclick: () => { setWait(null); ui.tab = 'up'; draw(); } }, TR('다른 주소로 가입')))));
      if (!ui.email) ui.email = wait.email;
      ui.tab = 'in';
    }

    const up = ui.tab === 'up';
    const tab = (id, label) => h('button.seg-item' + (ui.tab === id ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': ui.tab === id ? 'true' : 'false', onclick: () => { ui.email = email.value.trim(); ui.tab = id; draw(); const f = box.querySelector('input[type=email]'); if (f) f.focus(); } }, label);
    const email = h('input.input', { type: 'email', value: ui.email || '', placeholder: 'name@example.com', autocomplete: 'username', 'aria-label': TR('이메일'), spellcheck: 'false' });
    const pass = h('input.input', { type: 'password', placeholder: up ? TR`${MIN_PASS}자 이상` : TR('비밀번호'), autocomplete: up ? 'new-password' : 'current-password', 'aria-label': TR('비밀번호') });
    const pass2 = up ? h('input.input', { type: 'password', placeholder: TR('한 번 더'), autocomplete: 'new-password', 'aria-label': TR('비밀번호 확인') }) : null;
    const submit = h('button.btn.primary', { type: 'submit' }, up ? TR('회원가입') : TR('로그인'));
    const go = async () => {
      const mail = email.value.trim(), pw = pass.value;
      ui.email = mail;
      if (!isMail(mail)) { toast(TR('이메일 주소를 확인해 주세요'), { error: true }); email.focus(); return; }
      if (up && pw.length < MIN_PASS) { toast(TR`비밀번호는 ${MIN_PASS}자 이상이어야 합니다`, { error: true }); pass.focus(); return; }
      if (up && pw !== pass2.value) { toast(TR('두 칸의 비밀번호가 다릅니다'), { error: true }); pass2.focus(); return; }
      if (!up && !pw) { toast(TR('비밀번호를 넣어 주세요'), { error: true }); pass.focus(); return; }
      submit.disabled = true;
      try {
        if (up) {
          const r = await A.client.signUp(mail, pw, acct.redirect());
          if (r && r.confirm) {
            ui.tab = 'in';
            if (r.existing) { toast(TR('이 주소는 이미 가입되어 있는 것 같습니다 — 로그인하거나, 비밀번호를 잊었으면 다시 정해 주세요'), { ms: 8000 }); draw(); }
            else { setWait('signup', mail); toast(TR('확인 메일을 보냈습니다 — 메일의 링크를 눌러 주세요'), { ms: 7000 }); draw(); }
            return;
          }
          await acct.settle('up');
        } else {
          await A.lock(() => A.client.signIn(mail, pw));   // 앞 계정으로 맞추는 중이면 끝난 뒤에 바꾼다
          await acct.settle('in');
        }
      } catch (e) {
        submit.disabled = false;
        if (e && e.kind === 'unconfirmed') { setWait('signup', mail); draw(); }
        else if (e && e.kind === 'exists') { ui.tab = 'in'; draw(); }
        toast(errText(e), { error: true, ms: 7000 });
      }
    };
    box.appendChild(h('div.seg.acct-tabs', { role: 'tablist', 'aria-label': TR('로그인 또는 회원가입') }, tab('in', TR('로그인')), tab('up', TR('회원가입'))));
    box.appendChild(h('form.form.acct-form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); go(); } },
      h('label', TR('이메일'), email),
      h('label', TR('비밀번호'), pass),
      up ? h('label', TR('비밀번호 확인'), pass2) : null,
      up ? h('p.acct-note', TR.rich('가입하면 {0}에 동의합니다', h('a.linkish', { href: 'privacy.html', target: '_blank', rel: 'noopener' }, TR('개인정보 안내')))) : null,
      h('div.panel-actions', submit, up ? null : h('button.linkish.as-btn', { type: 'button', onclick: () => acct.forgotBox(email.value.trim()) }, TR('비밀번호를 잊었어요')))));
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
;
/* js/canvas.js */
/*
 * 밑줄 – 캔버스: 카드를 큰 판에 늘어놓고 잇는다
 *   · 왼쪽에서 책을 누르면 그 책의 카드가 나오고, 카드를 끌어다 판에 놓는다
 *   · 카드를 다른 카드 가까이 가져가면 치즈처럼 녹아 붙는다 (멀리 떼면 늘어나다 끊어진다)
 *   · 카드 옆의 ● 를 끌어 다른 카드에 놓거나, "잇기"를 켜고 두 카드를 차례로 누르면 화살표 = 링크 (그 카드에는 백링크)
 *   · 카드마다 색을 입힐 수 있다 (붙은 카드끼리 색이 다르면 사이가 물들듯 이어진다)
 *   · 왼쪽 목록은 서재와 같은 폴더 · 같은 차례를 쓴다 — 종류와 폴더의 줄을 눌러 접고, 줄을 끌어 옮긴다
 */
(function (root) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로
  const Mitjul = root.Mitjul;
  const { h, clear, icon, ibtn, info, toast, menu, popover, confirmBox, promptBox } = Mitjul.ui;
  const U = Mitjul.util, M = Mitjul.model, L = Mitjul.liquid;
  const A = Mitjul.app;
  const SVG = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs) => { const el = document.createElementNS(SVG, tag); for (const k in attrs || {}) el.setAttribute(k, attrs[k]); return el; };
  const NODE_W = 260;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const core = (b) => JSON.stringify({ t: b.title, n: b.nodes, e: b.edges, b: b.bonds });
  // 카드 색 (꾸밈의 --cv-<이름> · --cv-<이름>-edge 와 짝)
  const COLORS = [['', TR('기본')], ['red', TR('빨강')], ['orange', TR('주황')], ['yellow', TR('노랑')], ['green', TR('초록')], ['teal', TR('청록')], ['blue', TR('파랑')], ['purple', TR('보라')], ['pink', TR('분홍')], ['gray', TR('회색')]];
  const COLOR_SET = new Set(COLORS.map((c) => c[0]).filter(Boolean));
  const at = (e) => ({ getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }) });   // 마우스 자리에 메뉴를 띄울 때

  A.views.canvas = {
    title: (r) => (A.store.data('bd', r.params.id) || {}).title || TR('캔버스'), live: true, full: true,
    render(main, params) {
      const st = A.store;
      let boardId = params.id;
      const boards = () => st.list('bd').slice().sort((a, b) => (b.data.created || 0) - (a.data.created || 0));
      if (!boardId) {
        const last = st.meta.get('lastBoard');
        boardId = last && st.has('bd', last) ? last : (boards()[0] || {}).id;
      }
      if (!boardId || !st.has('bd', boardId)) {
        main.appendChild(h('div.cv-none', A.empty(params.id ? TR('그 캔버스를 찾을 수 없습니다') : TR('캔버스에 생각을 펼쳐 보세요'),
          null,
          [h('button.btn.primary', { type: 'button', onclick: async () => { const t = await promptBox(TR('새 캔버스'), '', TR('이름 (예: 기억과 학습)'), TR('만들기')); if (t === null) return; A.go(A.href.canvas(M.newBoard(st, t || TR('새 캔버스'), A.now()))); } }, TR('새 캔버스 만들기'))])));
        A.views.canvas.onStore = () => { if (!params.id && st.list('bd').length) A.reroute(); };
        return () => { A.views.canvas.onStore = null; };
      }
      st.meta.set('lastBoard', boardId);

      let board = clone(st.data('bd', boardId));
      board.nodes = board.nodes || []; board.edges = board.edges || []; board.bonds = board.bonds || [];
      let view = Object.assign({ x: 60, y: 60, z: 1 }, st.meta.get('bdView:' + boardId) || {});
      let sel = null;            // { node: id } | { edge: key }
      let connect = false, connectFrom = null, dragging = false, pendingReload = false, temp = null;
      const undo = [], redo = [];
      const els = new Map();
      // 왼쪽 목록에서 접어 둔 종류 · 펴 둔 폴더 (이 기기에만 기억한다)
      const fold = Object.assign({ shut: [], open: [], cards: [] }, st.meta.get('cvFold') || {});
      if (!Array.isArray(fold.cards)) fold.cards = [];
      if (!Array.isArray(fold.shut)) fold.shut = [];
      if (!Array.isArray(fold.open)) fold.open = [];
      let openSrc = null, panelQuery = '';
      const searchShut = new Set();   // 찾는 동안 접어 둔 책 · 글 (찾는 글이 바뀌면 잊는다)

      // ── 뼈대 ──
      const panel = h('aside.cv-panel');
      const world = h('div.cv-world');
      const layer = svg('svg', { class: 'cv-svg', width: 1, height: 1 });
      const defs = svg('defs');
      for (const [id, cls] of [['arrow', 'cv-arrowhead'], ['arrow-sel', 'cv-arrowhead sel']]) {
        const mk = svg('marker', { id: 'mj-' + id, viewBox: '0 0 10 10', refX: 8.5, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
        mk.appendChild(svg('path', { d: 'M1 1.5 9 5 1 8.5z', class: cls }));
        defs.appendChild(mk);
      }
      layer.appendChild(defs);
      const gBridge = svg('g'), gEdge = svg('g'), gTemp = svg('g');
      layer.appendChild(gBridge); layer.appendChild(gEdge); layer.appendChild(gTemp);
      const nodesBox = h('div.cv-nodes');
      world.appendChild(nodesBox);
      world.appendChild(layer);
      const hint = h('div.cv-hint');
      const bar = h('div.cv-bar');
      const emptyMsg = h('div.cv-empty', h('b', TR('카드를 끌어다 놓으세요')));
      const editHost = h('div.cv-editbar');   // 글을 고칠 때 도구 줄이 놓이는 곳 (확대 · 축소와 상관없이 같은 크기)
      let editMode = false, penMode = false;
      const cv = h('div.cv', { tabindex: '0', 'aria-label': TR('캔버스') }, world, emptyMsg, bar, editHost, hint);
      const viewEl = h('div.canvas-view' + (st.meta.get('cvPanelShut') ? '.panel-shut' : ''), panel, cv);
      main.appendChild(viewEl);
      const panelShut = () => !!st.meta.get('cvPanelShut');
      const setPanel = (shut) => { st.meta.set('cvPanelShut', !!shut); viewEl.classList.toggle('panel-shut', !!shut); drawBar(); };

      const toWorld = (cx, cy) => { const r = cv.getBoundingClientRect(); return { x: (cx - r.left - view.x) / view.z, y: (cy - r.top - view.y) / view.z }; };
      const applyView = () => { world.style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.z + ')'; cv.style.backgroundPosition = view.x + 'px ' + view.y + 'px'; cv.style.backgroundSize = 24 * view.z + 'px ' + 24 * view.z + 'px'; const z = bar.querySelector('.cv-zoom'); if (z) z.textContent = Math.round(view.z * 100) + '%'; };
      const saveView = U.debounce(() => st.meta.set('bdView:' + boardId, { x: Math.round(view.x), y: Math.round(view.y), z: Math.round(view.z * 1000) / 1000 }), 500);
      const nodeById = (id) => board.nodes.find((n) => n.id === id);
      const rectOf = (n) => { const el = els.get(n.id); return { x: n.x, y: n.y, w: n.w || NODE_W, h: el ? el.offsetHeight : 90 }; };

      // ── 저장 · 되돌리기 · 다시 하기 ──
      // 목록의 한 칸: { board: 그때의 판 } (판을 바꾼 일) 또는 { back, again } (판 밖의 일 — 링크 걸기 · 풀기)
      const putBoard = () => { const cur = st.data('bd', boardId) || {}; st.put('bd', boardId, Object.assign({}, cur, { title: board.title, nodes: board.nodes, edges: board.edges, bonds: board.bonds })); };
      function commit(prev) {
        if (prev && prev !== core(board)) { undo.push({ board: JSON.parse(prev) }); redo.length = 0; }
        if (undo.length > 80) undo.shift();
        putBoard();
        drawBar();
      }
      /** 판 밖의 일을 되돌리기 목록에 올린다 */
      function did(back, again) { undo.push({ back, again }); redo.length = 0; if (undo.length > 80) undo.shift(); }
      function step(from, to, dir) {
        const u = from.pop();
        if (!u) { toast(dir === 'back' ? TR('되돌릴 것이 없습니다') : TR('다시 할 것이 없습니다')); return; }
        if (u[dir]) u[dir]();
        const next = { back: u.back, again: u.again };
        if (u.board) { next.board = JSON.parse(core(board)); board.title = u.board.t; board.nodes = u.board.n; board.edges = u.board.e; board.bonds = u.board.b; }
        to.push(next);
        sel = null;
        putBoard();
        renderNodes(); drawSvg(); drawBar(); drawPanel();
      }
      const doUndo = () => step(undo, redo, 'back');
      const doRedo = () => step(redo, undo, 'again');
      const rebond = () => { const ids = board.nodes.map((n) => n.id); board.bonds = L.bonds(board.bonds, ids, board.nodes.map(rectOf)); };

      // ── 카드(노드) ──
      function nodeEl(n) {
        const el = h('div.cv-node' + (n.hl ? '.hl' : '.memo'), { dataset: { id: n.id }, style: { left: n.x + 'px', top: n.y + 'px', width: (n.w || NODE_W) + 'px' } });
        if (COLOR_SET.has(n.color)) el.dataset.color = n.color;
        if (n.hl) {
          const hl = st.data('hl', n.hl);
          if (hl) {
            const src = st.data('src', hl.src) || {};
            const c = Mitjul.ui.coverColor(hl.src);
            el.appendChild(h('div.cv-src', h('span.cv-dot', { style: { '--hue': c.hue } }), h('span.cv-src-title', src.title || '')));
            if (hl.text) {
              // 글 고치기 · 밑줄 속 밑줄을 켜면 글을 누르거나 끌 수 있다 (그때는 카드가 끌리지 않는다)
              const t = A.rich.fill(h('div.cv-text.serif.rt-text'), hl.text, hl.fmt);
              A.rich.veil(t, n.hl);   // 팟캐스트 · 영상의 글 가리기 (설정)
              A.rich.markable(t, n.hl, { pen: () => penMode });
              t.addEventListener('pointerdown', (e) => { if (editMode || penMode) e.stopPropagation(); });
              t.addEventListener('click', (e) => { if (editMode && !t.isContentEditable) { e.stopPropagation(); editNode(el, t, n.hl, e); } });
              el.appendChild(t);
            } else el.appendChild(h('div.cv-text.serif', hl.note || ''));
            if (hl.note && hl.text) el.appendChild(h('div.cv-note', icon('note', 12), h('span.cv-note-text', hl.note)));
            if ((hl.tags || []).length) el.appendChild(h('div.cv-tags', hl.tags.slice(0, 4).map((t) => h('span', '#' + t))));
          } else { el.classList.add('gone'); el.appendChild(h('div.cv-text', TR('지워진 카드'))); }
        } else el.appendChild(h('div.cv-memo-text', n.text || TR('메모')));
        el.appendChild(h('button.cv-x', { type: 'button', title: TR('캔버스에서 빼기 (카드는 남습니다)'), 'aria-label': TR('캔버스에서 빼기'), onpointerdown: (e) => e.stopPropagation(), onclick: (e) => { e.stopPropagation(); removeNode(n.id); } }, icon('x', 12)));
        el.appendChild(h('button.cv-color', { type: 'button', title: TR('카드 색'), 'aria-label': TR('카드 색'), 'aria-haspopup': 'true', onpointerdown: (e) => e.stopPropagation(), onclick: (e) => { e.stopPropagation(); colorMenu(e.currentTarget, n.id); } }, icon('palette', 13)));
        el.appendChild(h('span.cv-handle', { title: TR('끌어서 다른 카드에 놓으면 화살표로 이어집니다'), onpointerdown: (e) => startConnect(e, n.id) }));
        el.addEventListener('pointerdown', (e) => startDrag(e, n.id));
        el.addEventListener('dblclick', (e) => { e.stopPropagation(); openNode(n.id); });
        return el;
      }
      /** 캔버스 위에서 카드의 글을 그 자리에서 고친다 */
      function editNode(el, t, hlId, e) {
        el.classList.add('editing');
        sel = { node: el.dataset.id }; markSel();
        A.rich.edit(t, hlId, { barHost: editHost, at: { x: e.clientX, y: e.clientY }, onDone: () => { el.classList.remove('editing'); reload(true); } });
      }
      function setMode(which) {
        editMode = which === 'edit' ? !editMode : false;
        penMode = which === 'pen' ? !penMode : false;
        if (editMode || penMode) { connect = false; connectFrom = null; }
        cv.classList.toggle('cv-editmode', editMode);
        cv.classList.toggle('cv-penmode', penMode);
        markSel(); drawBar();
        if (editMode) flash(TR('고칠 카드의 글을 누르세요'));
        if (penMode) flash(TR('낱말을 누르거나 끌어서 한 번 더 그으세요'));
      }
      function renderNodes() {
        clear(nodesBox);
        els.clear();
        for (const n of board.nodes) { const el = nodeEl(n); els.set(n.id, el); nodesBox.appendChild(el); }
        markSel();
        emptyMsg.hidden = board.nodes.length > 0;
      }
      function markSel() {
        for (const [id, el] of els) { el.classList.toggle('sel', !!sel && sel.node === id); el.classList.toggle('from', connectFrom === id); }
        cv.classList.toggle('connecting', connect);
      }
      function openNode(id) {
        const n = nodeById(id);
        if (!n) return;
        if (n.hl) { if (st.has('hl', n.hl)) A.openCardModal(n.hl, { onClose: () => reload(true) }); return; }
        const el = els.get(id);
        const box = el.querySelector('.cv-memo-text');
        const before = core(board);
        box.contentEditable = 'plaintext-only';
        if (box.contentEditable !== 'plaintext-only') box.contentEditable = 'true';
        el.classList.add('editing');
        if (!n.text) box.textContent = '';
        box.focus();
        const r = document.createRange(); r.selectNodeContents(box); const s = root.getSelection(); s.removeAllRanges(); s.addRange(r);
        const done = () => {
          box.removeEventListener('blur', done);
          box.contentEditable = 'false';
          el.classList.remove('editing');
          const v = box.innerText.replace(/\u00a0/g, ' ').trim();
          n.text = v;
          if (!v) box.textContent = TR('메모');
          rebond(); commit(before); drawSvg();
        };
        box.addEventListener('blur', done);
        box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); box.blur(); } });
      }
      /** 색 고르기 — 구글 킵처럼 작은 색 동그라미들 */
      function colorMenu(anchor, id) {
        const n = nodeById(id);
        if (!n) return;
        const cur = COLOR_SET.has(n.color) ? n.color : '';
        popover(anchor, COLORS.map(([key, label]) => h('button.cv-swatch' + (cur === key ? '.on' : ''), { type: 'button', title: label, 'aria-label': label, 'aria-pressed': String(cur === key), dataset: { color: key }, onclick: () => { Mitjul.ui.closeMenu(); setColor(id, key); } }, cur === key ? icon('check', 13) : null)), 'cv-swatches');
      }
      function setColor(id, key) {
        const n = nodeById(id);
        if (!n || (n.color || '') === key) return;
        const before = core(board);
        if (key) n.color = key; else delete n.color;
        const el = els.get(id);
        if (el) { if (key) el.dataset.color = key; else delete el.dataset.color; }
        commit(before);
        drawSvg();
      }
      function removeNode(id) {
        const before = core(board);
        board.nodes = board.nodes.filter((n) => n.id !== id);
        board.edges = board.edges.filter((e) => e.a !== id && e.b !== id);
        board.bonds = board.bonds.filter((p) => p[0] !== id && p[1] !== id);
        if (sel && sel.node === id) sel = null;
        commit(before);
        renderNodes(); drawSvg(); drawPanel();
      }
      function addNode(node) {
        const before = core(board);
        board.nodes.push(node);
        const el = nodeEl(node);
        els.set(node.id, el);
        nodesBox.appendChild(el);
        emptyMsg.hidden = true;
        rebond();
        sel = { node: node.id };
        commit(before);
        markSel(); drawSvg(); drawPanel();
        return node;
      }
      function addCard(hlId, at) {
        const have = board.nodes.find((n) => n.hl === hlId);
        if (have) { sel = { node: have.id }; markSel(); centerOn(have); toast(TR('이미 이 캔버스에 있는 카드입니다')); return have; }
        let p = at;
        if (!p) {   // 화면 가운데, 겹치지 않게 조금씩 비켜서
          const r = cv.getBoundingClientRect();
          const c = toWorld(r.left + r.width / 2, r.top + r.height / 2);
          p = { x: c.x - NODE_W / 2, y: c.y - 60 };
          let k = 0;
          while (board.nodes.some((n) => Math.abs(n.x - p.x) < 20 && Math.abs(n.y - p.y) < 20) && k++ < 30) p = { x: p.x + 28, y: p.y + 28 };
        }
        return addNode({ id: U.uid('n_'), hl: hlId, x: Math.round(p.x), y: Math.round(p.y) });
      }
      function centerOn(n) {
        const r = cv.getBoundingClientRect(), b = rectOf(n);
        view.x = r.width / 2 - (b.x + b.w / 2) * view.z; view.y = r.height / 2 - (b.y + b.h / 2) * view.z;
        applyView(); saveView();
      }

      // ── 끌기 ──
      function startDrag(e, id) {
        if (e.button !== 0 || e.target.closest('.cv-x, .cv-handle') || (e.target.isContentEditable)) return;
        e.stopPropagation();
        cv.focus({ preventScroll: true });
        if (connect) { pickConnect(id); return; }
        sel = { node: id }; markSel(); drawSvg();
        const n = nodeById(id);
        const start = { x: e.clientX, y: e.clientY };
        // Shift 를 누르고 끌면 붙어 있는 덩어리가 함께 움직인다
        const group = e.shiftKey ? (L.clusters(board.nodes.map((x) => x.id), board.bonds).find((g) => g.includes(id)) || [id]) : [id];
        const origin = new Map(group.map((g) => { const x = nodeById(g); return [g, { x: x.x, y: x.y }]; }));
        const before = core(board);
        let moved = false;
        const el = els.get(id);
        el.setPointerCapture(e.pointerId);
        const move = (ev) => {
          const dx = (ev.clientX - start.x) / view.z, dy = (ev.clientY - start.y) / view.z;
          if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
          if (!moved) { moved = true; dragging = true; cv.classList.add('dragging'); for (const g of group) els.get(g).classList.add('drag'); }
          for (const g of group) { const x = nodeById(g), o = origin.get(g); x.x = Math.round(o.x + dx); x.y = Math.round(o.y + dy); const ge = els.get(g); ge.style.left = x.x + 'px'; ge.style.top = x.y + 'px'; }
          rebond();
          drawSvg();
        };
        const up = () => {
          el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
          try { el.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          if (moved) {
            dragging = false; cv.classList.remove('dragging');
            for (const g of group) els.get(g) && els.get(g).classList.remove('drag');
            const was = JSON.parse(before).b.length;
            commit(before);
            if (board.bonds.length > was) flash(TR('붙였습니다'));
            if (pendingReload) reload(true);
          }
        };
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      }
      let flashTimer = null;
      function flash(msg) { hint.dataset.flash = msg; hint.classList.add('flash'); clearTimeout(flashTimer); flashTimer = setTimeout(() => hint.classList.remove('flash'), 1400); }

      // ── 잇기 (화살표 = 링크) ──
      function linkNodes(aId, bId) {
        if (aId === bId) return;
        const a = nodeById(aId), b = nodeById(bId);
        if (!a || !b) return;
        if (a.hl && b.hl) {
          if (M.linksOf(st, a.hl).out.includes(b.hl)) { toast(TR('이미 그 방향으로 링크되어 있습니다')); return; }
          M.link(st, a.hl, b.hl, A.now());
          did(() => M.unlink(st, a.hl, b.hl), () => M.link(st, a.hl, b.hl, A.now()));
          toast(TR('링크했습니다 — 그 카드에는 백링크가 생깁니다'));
        } else {
          if (board.edges.some((x) => x.a === aId && x.b === bId)) return;
          const before = core(board);
          board.edges.push({ id: U.uid('e_'), a: aId, b: bId });
          commit(before);
        }
        drawSvg(); drawBar();
      }
      function pickConnect(id) {
        if (!connectFrom) { connectFrom = id; markSel(); flash(TR('이을 카드를 누르세요')); return; }
        const from = connectFrom;
        connectFrom = null;
        linkNodes(from, id);
        markSel();
      }
      function startConnect(e, id) {
        if (e.button !== 0) return;
        e.stopPropagation(); e.preventDefault();
        const n = nodeById(id), r = rectOf(n);
        const from = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
        const handle = e.currentTarget;
        handle.setPointerCapture(e.pointerId);
        dragging = true;
        cv.classList.add('linking');
        let over = null;
        const move = (ev) => {
          temp = { from, to: toWorld(ev.clientX, ev.clientY), rect: r };
          const hit = document.elementFromPoint(ev.clientX, ev.clientY);
          const tn = hit && hit.closest ? hit.closest('.cv-node') : null;
          const nid = tn && tn.dataset.id !== id ? tn.dataset.id : null;
          if (nid !== over) { if (over && els.get(over)) els.get(over).classList.remove('target'); over = nid; if (over) els.get(over).classList.add('target'); }
          drawSvg();
        };
        const up = () => {
          handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
          try { handle.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          cv.classList.remove('linking');
          dragging = false;
          temp = null;
          if (over && els.get(over)) els.get(over).classList.remove('target');
          if (over) linkNodes(id, over); else drawSvg();
          if (pendingReload) reload(true);
        };
        handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
      }
      /** 화면에 그릴 화살표들: 카드끼리의 링크(ln) + 메모가 낀 선(edges) */
      function arrows() {
        const out = [];
        const byHl = new Map();
        for (const n of board.nodes) if (n.hl) byHl.set(n.hl, n.id);
        const seen = new Set();
        for (const [hl, nid] of byHl) {
          for (const other of M.linksOf(st, hl).out) {
            const oid = byHl.get(other);
            if (!oid) continue;
            const mutual = M.linksOf(st, other).out.includes(hl);
            const key = mutual ? 'ln:' + [hl, other].sort().join('<>') : 'ln:' + hl + '>' + other;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({ key, a: nid, b: oid, both: mutual, link: [hl, other] });
          }
        }
        for (const e of board.edges) if (nodeById(e.a) && nodeById(e.b)) out.push({ key: 'ed:' + e.id, a: e.a, b: e.b, edge: e.id });
        return out;
      }
      function removeArrow(ar) {
        if (ar.link) {
          const [x, y] = ar.link;
          const had = [M.linksOf(st, x).out.includes(y), M.linksOf(st, y).out.includes(x)];
          const when = [(st.data('ln', U.linkId(x, y)) || {}).created, (st.data('ln', U.linkId(y, x)) || {}).created];
          if (had[0]) M.unlink(st, x, y);
          if (had[1]) M.unlink(st, y, x);
          did(() => { if (had[0]) M.link(st, x, y, when[0]); if (had[1]) M.link(st, y, x, when[1]); }, () => { if (had[0]) M.unlink(st, x, y); if (had[1]) M.unlink(st, y, x); });
          toast(TR('링크를 풀었습니다'), { action: { label: TR('되돌리기'), run: doUndo } });
        } else {
          const before = core(board);
          board.edges = board.edges.filter((e) => e.id !== ar.edge);
          commit(before);
        }
        sel = null;
        drawSvg(); drawBar();
      }

      // ── 그리기 (치즈 가닥 · 화살표) ──
      const edgePoint = (r, tx, ty, gap) => {
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
        const dx = tx - cx, dy = ty - cy;
        if (!dx && !dy) return { x: cx, y: cy };
        const t = Math.min(dx ? (r.w / 2 + gap) / Math.abs(dx) : Infinity, dy ? (r.h / 2 + gap) / Math.abs(dy) : Infinity);
        return { x: cx + dx * t, y: cy + dy * t };
      };
      // 카드의 바탕 · 테두리 색 (꾸밈의 변수 이름으로 — 밝은 화면 · 어두운 화면을 따라간다)
      const fillOf = (n) => (COLOR_SET.has(n.color) ? 'var(--cv-' + n.color + ')' : n.hl ? 'var(--card)' : 'var(--cv-memo)');
      const edgeOf = (n) => (COLOR_SET.has(n.color) ? 'var(--cv-' + n.color + '-edge)' : n.hl ? 'var(--line-2)' : 'var(--cv-memo-edge)');
      function drawSvg() {
        clear(gBridge); clear(gEdge); clear(gTemp);
        let bridgeN = 0;
        const rects = new Map(board.nodes.map((n) => [n.id, rectOf(n)]));
        for (const [a, b] of board.bonds) {
          const ra = rects.get(a), rb = rects.get(b);
          if (!ra || !rb) continue;
          const br = L.bridge(ra, rb, 1, L.STANDARD, 2);
          if (!br) continue;
          const na = nodeById(a), nb = nodeById(b);
          let fill = fillOf(na), side = edgeOf(na);
          if (fill !== fillOf(nb)) {
            const ca = { x: ra.x + ra.w / 2, y: ra.y + ra.h / 2 }, cb = { x: rb.x + rb.w / 2, y: rb.y + rb.h / 2 };
            const p1 = edgePoint(ra, cb.x, cb.y, 0), p2 = edgePoint(rb, ca.x, ca.y, 0);
            const len = Math.hypot(cb.x - ca.x, cb.y - ca.y) || 1;
            let t1 = Math.hypot(p1.x - ca.x, p1.y - ca.y) / len, t2 = 1 - Math.hypot(p2.x - cb.x, p2.y - cb.y) / len;
            if (t2 - t1 < 0.06) { const mid = (t1 + t2) / 2; t1 = mid - 0.03; t2 = mid + 0.03; }
            const blend = (gid, c1, c2) => {
              const g = svg('linearGradient', { id: gid, gradientUnits: 'userSpaceOnUse', x1: ca.x.toFixed(1), y1: ca.y.toFixed(1), x2: cb.x.toFixed(1), y2: cb.y.toFixed(1) });
              for (const [off, c] of [[t1, c1], [t2, c2]]) { const s = svg('stop', { offset: Math.max(0, Math.min(1, off)).toFixed(3) }); s.style.stopColor = c; g.appendChild(s); }
              gBridge.appendChild(g);
              return 'url(#' + gid + ')';
            };
            fill = blend('mj-bf-' + bridgeN, fill, fillOf(nb));
            side = blend('mj-bs-' + bridgeN, side, edgeOf(nb));
            bridgeN++;
          }
          const pf = svg('path', { d: br.fill, class: 'cv-bridge' }); pf.style.fill = fill;
          const ps = svg('path', { d: br.sides, class: 'cv-bridge-side' }); ps.style.stroke = side;
          gBridge.appendChild(pf); gBridge.appendChild(ps);
        }
        for (const ar of arrows()) {
          const ra = rects.get(ar.a), rb = rects.get(ar.b);
          if (!ra || !rb) continue;
          const ca = { x: ra.x + ra.w / 2, y: ra.y + ra.h / 2 }, cb = { x: rb.x + rb.w / 2, y: rb.y + rb.h / 2 };
          const p1 = edgePoint(ra, cb.x, cb.y, 5), p2 = edgePoint(rb, ca.x, ca.y, 7);
          const d = 'M' + p1.x.toFixed(1) + ' ' + p1.y.toFixed(1) + 'L' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
          const on = !!sel && sel.edge === ar.key;
          const m = on ? 'url(#mj-arrow-sel)' : 'url(#mj-arrow)';
          const pick = (e) => { e.stopPropagation(); sel = { edge: ar.key }; markSel(); drawSvg(); cv.focus({ preventScroll: true }); };
          const tip = ar.link ? (ar.both ? TR('서로 링크 — 눌러서 고른 뒤 Delete 로 풉니다') : TR('링크 — 눌러서 고른 뒤 Delete 로 풉니다')) : TR('선 — 눌러서 고른 뒤 Delete 로 지웁니다');
          // 두 카드가 붙어 있으면 화살표를 그릴 자리가 없다 → 사이에 작은 표시를 단다
          const tight = Math.hypot(p2.x - p1.x, p2.y - p1.y) < 22 || (p2.x - p1.x) * (cb.x - ca.x) + (p2.y - p1.y) * (cb.y - ca.y) <= 0;
          let mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
          if (tight) {
            const e1 = edgePoint(ra, cb.x, cb.y, 0), e2 = edgePoint(rb, ca.x, ca.y, 0);
            const bx = (e1.x + e2.x) / 2, by = (e1.y + e2.y) / 2;
            const ang = (Math.atan2(cb.y - ca.y, cb.x - ca.x) * 180) / Math.PI;
            const badge = svg('g', { class: 'cv-link-badge' + (ar.link ? '' : ' plain') + (on ? ' sel' : ''), transform: 'translate(' + bx.toFixed(1) + ' ' + by.toFixed(1) + ')' });
            badge.dataset.key = ar.key;
            badge.appendChild(svg('circle', { r: 10 }));
            badge.appendChild(svg('path', { d: 'M-4.5 0H4.5M1.5 -3 4.5 0 1.5 3' + (ar.both ? 'M-1.5 -3 -4.5 0 -1.5 3' : ''), transform: 'rotate(' + ang.toFixed(1) + ')' }));
            const bt = svg('title'); bt.textContent = tip; badge.appendChild(bt);
            badge.addEventListener('pointerdown', pick);
            gEdge.appendChild(badge);
            mx = bx + 26; my = by;
          } else {
            const line = svg('path', { d, class: 'cv-arrow' + (ar.link ? ' link' : ' plain') + (on ? ' sel' : ''), 'marker-end': m });
            if (ar.both) line.setAttribute('marker-start', m);
            const hit = svg('path', { d, class: 'cv-arrow-hit' });
            hit.dataset.key = ar.key;
            hit.addEventListener('pointerdown', pick);
            const title = svg('title'); title.textContent = tip;
            hit.appendChild(title);
            gEdge.appendChild(line); gEdge.appendChild(hit);
          }
          if (on) {
            const g = svg('g', { class: 'cv-arrow-x', transform: 'translate(' + mx.toFixed(1) + ' ' + my.toFixed(1) + ')' });
            g.appendChild(svg('circle', { r: 10 }));
            g.appendChild(svg('path', { d: 'M-4 -4 4 4M4 -4 -4 4' }));
            const t2 = svg('title'); t2.textContent = ar.link ? TR('링크 풀기') : TR('선 지우기'); g.appendChild(t2);
            g.addEventListener('pointerdown', (e) => { e.stopPropagation(); removeArrow(ar); });
            gEdge.appendChild(g);
          }
        }
        if (temp) {
          const p1 = edgePoint(temp.rect, temp.to.x, temp.to.y, 5);
          gTemp.appendChild(svg('path', { d: 'M' + p1.x.toFixed(1) + ' ' + p1.y.toFixed(1) + 'L' + temp.to.x.toFixed(1) + ' ' + temp.to.y.toFixed(1), class: 'cv-arrow temp', 'marker-end': 'url(#mj-arrow)' }));
        }
      }

      // ── 위쪽 도구 줄 ──
      function drawBar() {
        clear(bar);
        const list = boards();
        const pick = h('select.select.cv-board', { 'aria-label': TR('캔버스 고르기'), onchange: async () => {
          if (pick.value === '+') { const t = await promptBox(TR('새 캔버스'), '', TR('이름'), TR('만들기')); if (t === null) { pick.value = boardId; return; } A.go(A.href.canvas(M.newBoard(st, t || TR('새 캔버스'), A.now()))); }
          else A.go(A.href.canvas(pick.value));
        } }, list.map((b) => h('option', { value: b.id, selected: b.id === boardId }, b.data.title || TR('캔버스'))), h('option', { value: '+' }, TR('＋ 새 캔버스…')));
        if (panelShut()) bar.appendChild(h('button.btn.small.cv-panel-open', { type: 'button', title: TR('카드 꺼내기 칸 펴기'), onclick: () => setPanel(false) }, icon('sidebar', 15), h('span.cv-tool-t', TR('카드 꺼내기'))));
        bar.appendChild(pick);
        bar.appendChild(h('button.btn.small', { type: 'button', onclick: () => { const r = cv.getBoundingClientRect(); const c = toWorld(r.left + r.width / 2, r.top + r.height / 2); const n = addNode({ id: U.uid('n_'), text: '', x: Math.round(c.x - 100), y: Math.round(c.y - 30), w: 200 }); setTimeout(() => openNode(n.id), 0); } }, icon('memo', 14), TR('메모')));
        bar.appendChild(h('button.btn.small' + (connect ? '.on' : ''), { type: 'button', 'aria-pressed': connect ? 'true' : 'false', title: TR('켜고 두 카드를 차례로 누르면 화살표(링크)로 잇습니다'), onclick: () => { connect = !connect; connectFrom = null; if (connect) { editMode = false; penMode = false; cv.classList.remove('cv-editmode', 'cv-penmode'); } markSel(); drawBar(); if (connect) flash(TR('먼저 출발 카드를 누르세요')); } }, icon('arrow', 14), TR('잇기')));
        bar.appendChild(h('button.btn.small.cv-tool' + (editMode ? '.on' : ''), { type: 'button', 'aria-pressed': editMode ? 'true' : 'false', title: TR('켜고 카드의 글을 누르면 그 자리에서 고칩니다 (굵게 · 밑줄 · 색)'), onclick: () => setMode('edit') }, icon('edit', 15), h('span.cv-tool-t', TR('글 고치기'))));
        bar.appendChild(h('button.btn.small.cv-tool' + (penMode ? '.on' : ''), { type: 'button', 'aria-pressed': penMode ? 'true' : 'false', title: TR('켜고 낱말을 누르거나 끌면 밑줄을 한 번 더 긋습니다'), onclick: () => setMode('pen') }, h('span.rt-g-m', 'A'), h('span.cv-tool-t', TR('밑줄 속 밑줄'))));
        bar.appendChild(info([TR('카드를 다른 카드 가까이 가져가면 붙습니다.'), TR('● 를 끌어 다른 카드에 놓으면 화살표(링크)로 이어집니다.'), TR('Shift 를 누른 채 끌면 붙은 카드가 함께 움직입니다.'), TR('“글 고치기”를 켜면 카드의 글을 그 자리에서 고치고, “밑줄 속 밑줄”을 켜면 더 중요한 곳을 한 번 더 긋습니다.')], TR('캔버스 설명')));
        bar.appendChild(h('span.cv-sep'));
        bar.appendChild(ibtn('undo', TR`되돌리기 (${A.combo(['mod', 'Z'])})`, doUndo, undo.length ? '' : 'dim'));
        bar.appendChild(ibtn('redo', TR`다시 하기 (${A.combo(['shift', 'mod', 'Z'])})`, doRedo, redo.length ? '' : 'dim'));
        bar.appendChild(h('button.ibtn', { type: 'button', title: TR('작게'), 'aria-label': TR('작게'), onclick: () => zoomBy(1 / 1.2) }, '−'));
        bar.appendChild(h('button.cv-zoom', { type: 'button', title: TR('100% 로'), onclick: () => zoomTo(1) }, Math.round(view.z * 100) + '%'));
        bar.appendChild(h('button.ibtn', { type: 'button', title: TR('크게'), 'aria-label': TR('크게'), onclick: () => zoomBy(1.2) }, '+'));
        bar.appendChild(ibtn('fit', TR('모두 보이게 맞추기'), fit));
        bar.appendChild(ibtn('more', TR('캔버스 더 보기'), (e) => menu(e.currentTarget, [
          { label: TR('이름 바꾸기'), icon: 'edit', run: async () => { const t = await promptBox(TR('캔버스 이름'), board.title, TR('이름')); if (t && U.normText(t)) { const before = core(board); board.title = U.normText(t); commit(before); document.title = TR`${board.title} – 밑줄`; } } },
          { label: TR('이 캔버스 지우기'), icon: 'trash', danger: true, run: async () => { if (!(await confirmBox(TR`“${board.title}” 캔버스를 지울까요? 카드와 링크는 그대로 남습니다.`, TR('지우기'), true))) return; st.remove('bd', boardId); st.meta.set('lastBoard', null); A.go('#/canvas'); } },
        ])));
      }
      function zoomTo(z, cx, cy) {
        const r = cv.getBoundingClientRect();
        const px = cx === undefined ? r.width / 2 : cx - r.left, py = cy === undefined ? r.height / 2 : cy - r.top;
        const nz = Math.max(0.2, Math.min(2.5, z));
        view.x = px - ((px - view.x) / view.z) * nz; view.y = py - ((py - view.y) / view.z) * nz; view.z = nz;
        applyView(); saveView();
      }
      const zoomBy = (f, cx, cy) => zoomTo(view.z * f, cx, cy);
      function fit() {
        if (!board.nodes.length) { view = { x: 60, y: 60, z: 1 }; applyView(); saveView(); return; }
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const n of board.nodes) { const r = rectOf(n); x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }
        const r = cv.getBoundingClientRect();
        const z = Math.max(0.2, Math.min(1.25, Math.min((r.width - 120) / (x1 - x0), (r.height - 150) / (y1 - y0))));
        view = { z, x: (r.width - (x1 - x0) * z) / 2 - x0 * z, y: (r.height - (y1 - y0) * z) / 2 - y0 * z + 14 };
        applyView(); saveView();
      }

      // ── 왼쪽: 책 → 카드 ──
      let redrawList = null;
      const refreshPanel = () => { if (redrawList && (!openSrc || st.has('src', openSrc))) redrawList(); else drawPanel(); };
      function drawPanel() {
        const keepScroll = panel.querySelector('.cv-list') ? panel.querySelector('.cv-list').scrollTop : 0;
        const hadFocus = document.activeElement && document.activeElement.classList.contains('cv-find');
        clear(panel);
        panel.appendChild(h('button.cv-panel-shut', { type: 'button', title: TR('꺼내기 칸 접기 — 캔버스를 넓게'), 'aria-label': TR('꺼내기 칸 접기'), onclick: () => setPanel(true) }, icon('sidebar', 15)));
        const find = h('input.input.cv-find', { type: 'search', placeholder: openSrc ? TR('이 안에서 찾기') : TR('책 · 글 · 카드 찾기'), value: panelQuery, 'aria-label': TR('찾기') });
        find.addEventListener('input', () => { panelQuery = find.value; searchShut.clear(); drawList(); });
        const list = h('div.cv-list');
        const terms = () => U.normText(panelQuery).toLowerCase().split(' ').filter(Boolean);
        // 카드 한 줄: 끌어서 캔버스에 놓는다 (두 번 누르거나 Enter 로도). 이미 놓은 카드는 누르면 그 카드로 간다
        const cardRow = (d, onBoard) => {
          const placed = onBoard.has(d.id);
          const row = h('div.cv-cardrow' + (placed ? '.placed' : ''), { tabindex: '0', role: 'button', dataset: { id: d.id }, title: placed ? TR('이미 캔버스에 있습니다 — 누르면 그 카드로 갑니다') : TR('끌어서 캔버스에 놓으세요 (두 번 누르거나 Enter 로도 놓습니다)') },
            h('span.cv-cardrow-text.serif', d.data.text || d.data.note), d.data.note && d.data.text ? h('span.cv-cardrow-note', d.data.note) : null, placed ? h('span.cv-placed', TR('놓음')) : icon('grip', 14));
          row.addEventListener('pointerdown', (e) => startListDrag(e, d.id, row));
          row.addEventListener('dblclick', () => addCard(d.id));
          row.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addCard(d.id); } });
          row.addEventListener('click', () => { if (placed) addCard(d.id); });
          return row;
        };
        // 펼친 줄을 칸의 맨 위(붙어 있는 종류 줄 바로 아래)로 올린다 — 그 아래 카드가 되도록 많이 보이게.
        // 올라가는 동안 목록이 다시 그려져도 이어서 가도록, 그때그때 그 줄을 다시 찾아 자리를 잰다
        let goal = 0;
        const toTop = (id) => {
          const run = ++goal, t0 = performance.now(), from = list.scrollTop;
          const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
          const step = () => {
            if (run !== goal || !list.isConnected) return;
            const el = list.querySelector('.cv-unit[data-id="' + CSS.escape(id) + '"]');
            if (!el) return;
            const body = el.closest('.cv-typebody');
            const bar = body && body.previousElementSibling && body.previousElementSibling.classList.contains('cv-typebar') ? body.previousElementSibling : null;
            const to = Math.max(0, Math.min(list.scrollHeight - list.clientHeight, list.scrollTop + el.getBoundingClientRect().top - list.getBoundingClientRect().top - (bar ? bar.offsetHeight : 0) - 2));
            const k = still ? 1 : Math.min(1, (performance.now() - t0) / 240);
            list.scrollTop = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
            if (k < 1) requestAnimationFrame(step);
          };
          step();
        };
        function drawList() {
          clear(list);
          const onBoard = new Set(board.nodes.filter((n) => n.hl).map((n) => n.hl));
          const t = terms();
          list.classList.toggle('flat', !openSrc && t.length > 0);
          if (!openSrc) {
            const all = st.list('src');
            if (!all.length && !M.folders(st).length) { list.appendChild(h('p.cv-list-empty', TR('아직 카드가 없습니다'))); return; }
            const dragOpts = { axis: 'y', scope: panel, scroller: list, trashIn: panel };
            const srcMenu = (anchor, id) => menu(anchor, [
              { label: TR('이것만 따로 보기'), icon: 'arrow', run: () => { openSrc = id; panelQuery = ''; drawPanel(); } },
              { label: TR('폴더에 넣기…'), icon: 'folder', run: () => A.shelf.moveMenu(anchor, [id]) },
              M.folderOf(st, id) ? { label: TR('폴더 밖으로 꺼내기'), icon: 'out', run: () => A.shelf.moveTo([id], '') } : null,
              { sep: true },
              { label: TR('지우기'), icon: 'trash', danger: true, run: () => A.shelf.askDeleteSources([id]) },
            ]);
            const folderMenu = (anchor, f) => menu(anchor, [
              { label: TR('이름 바꾸기'), icon: 'edit', run: () => A.shelf.askRenameFolder(f.id) },
              { sep: true },
              { label: TR('폴더 지우기'), icon: 'trash', danger: true, run: () => A.shelf.askDeleteFolder(f.id) },
            ]);
            const flip = (arr, key) => { const i = arr.indexOf(key); if (i >= 0) arr.splice(i, 1); else arr.push(key); st.meta.set('cvFold', fold); redrawList(); };
            // 책·글 한 줄: 누르면 그 자리에서 카드가 펼쳐지고(다시 누르면 접힌다), 끌면 자리를 옮기거나 폴더에 넣는다.
            // only: 찾는 글에 맞은 카드들 — 그 카드만 펼쳐 보인다
            const hitCard = (d) => t.every((x) => ((d.data.text || '') + ' ' + (d.data.note || '')).toLowerCase().includes(x));
            const row = (s, movable, only) => {
              const n = M.highlightsOf(st, s.id).filter((d) => !d.data.discarded);
              const placed = n.filter((d) => onBoard.has(d.id)).length;
              const open = only ? !searchShut.has(s.id) : fold.cards.includes(s.id);
              const flip = () => {
                if (only) { if (open) searchShut.add(s.id); else searchShut.delete(s.id); }
                else { const i = fold.cards.indexOf(s.id); if (i >= 0) fold.cards.splice(i, 1); else fold.cards.push(s.id); st.meta.set('cvFold', fold); }
                redrawList();
                if (!open) toTop(s.id);
              };
              const head = h('div.cv-srcrow', { onclick: flip },
                h('button.cv-srcrow-hit', { type: 'button' }, A.cover(s.id, s.data, 'mini'),
                  h('span.cv-srcrow-main', h('span.cv-srcrow-title', s.data.title), h('span.cv-srcrow-sub', only ? TR`${n.length}장 중 ${only.length}장` : TR`${n.length}장${placed ? TR` · ${placed}장 놓음` : ''}`))),
                h('button.cv-srcrow-x', { type: 'button', 'aria-expanded': String(open), title: open ? TR('카드 접기') : TR('카드 펼치기'), 'aria-label': open ? TR`“${s.data.title}” 카드 접기` : TR`“${s.data.title}” 카드 펼치기` }, icon(open ? 'down' : 'right', 14)));
              const shown = only || n;
              const el = h('div.cv-unit' + (open ? '.open' : ''), { dataset: movable ? { shelfItem: 'src', id: s.id } : { id: s.id } }, head,
                open ? h('div.cv-cards', shown.length ? shown.map((d) => cardRow(d, onBoard)) : h('p.cv-list-empty', TR('카드가 없습니다'))) : null);
              if (movable) head.addEventListener('pointerdown', (e) => A.shelf.drag(e, Object.assign({ kind: 'src', el: head, ids: [s.id] }, dragOpts)));
              head.addEventListener('contextmenu', (e) => { e.preventDefault(); srcMenu(at(e), s.id); });
              return el;
            };
            if (t.length) {   // 찾는 중에는 폴더 없이 한 줄로 늘어놓는다 — 이름이 맞은 것, 그리고 맞는 카드가 든 것(그 카드만 펼쳐서)
              const hits = all.map((s) => ({ s, cards: M.highlightsOf(st, s.id).filter((d) => !d.data.discarded && hitCard(d)), named: t.every((x) => (s.data.title + ' ' + (s.data.author || '')).toLowerCase().includes(x)) }))
                .filter((x) => x.named || x.cards.length).sort((a, b) => M.byShelf(a.s, b.s));
              if (!hits.length) { list.appendChild(h('p.cv-list-empty', TR('찾는 것이 없습니다'))); return; }
              list.appendChild(h('div.cv-rows', hits.map((x) => row(x.s, false, x.cards.length ? x.cards : null))));
              return;
            }
            const folderEl = (f) => {
              const open = fold.open.includes(f.id);
              const head = h('div.cv-foldbar',
                h('button.cv-bar-main', { type: 'button', 'aria-expanded': String(open), onclick: () => flip(fold.open, f.id) }, icon(open ? 'down' : 'right', 13), icon('folder', 15), h('span.cv-bar-name', f.name), h('span.cv-bar-n', String(f.items.length))),
                ibtn('more', TR`“${f.name}” 폴더 더 보기`, (e) => folderMenu(e.currentTarget, f)));
              head.addEventListener('pointerdown', (e) => { if (e.target.closest('.ibtn')) return; A.shelf.drag(e, Object.assign({ kind: 'folder', el: head, ids: [f.id] }, dragOpts)); });
              head.addEventListener('contextmenu', (e) => { e.preventDefault(); folderMenu(at(e), f); });
              return h('div.cv-fold' + (open ? '.open' : ''), { dataset: { shelfItem: 'folder', shelfDrop: 'folder', id: f.id, type: f.type } }, head,
                open ? h('div.cv-rows.in', { dataset: { shelfList: 'src', type: f.type, folder: f.id, order: '1' } }, f.items.map((s) => row(s, true))) : null);
            };
            for (const k of Object.keys(M.TYPES)) {
              const sh = M.shelf(st, k);
              const total = sh.loose.length + sh.folders.reduce((sum, f) => sum + f.items.length, 0);
              if (!total && !sh.folders.length) continue;
              const shut = fold.shut.includes(k);
              list.appendChild(h('div.cv-typebar',
                h('button.cv-bar-main', { type: 'button', 'aria-expanded': String(!shut), onclick: () => flip(fold.shut, k) }, icon(shut ? 'right' : 'down', 13), icon(M.TYPES[k].icon, 15), h('span.cv-bar-name', M.TYPES[k].many), h('span.cv-bar-n', String(total))),
                ibtn('folderplus', TR`${M.TYPES[k].many} 폴더 만들기`, () => A.shelf.askNewFolder(k))));
              if (shut) continue;
              list.appendChild(h('div.cv-typebody',
                sh.folders.length ? h('div.cv-folds', { dataset: { shelfList: 'folder', type: k, order: '1' } }, sh.folders.map(folderEl)) : null,
                h('div.cv-rows', { dataset: { shelfList: 'src', type: k, folder: '', order: '1' } }, sh.loose.map((s) => row(s, true)))));
            }
            return;
          }
          const docs = M.highlightsOf(st, openSrc).filter((d) => !d.data.discarded && (!t.length || t.every((x) => (d.data.text + ' ' + (d.data.note || '')).toLowerCase().includes(x))));
          if (!docs.length) { list.appendChild(h('p.cv-list-empty', TR('카드가 없습니다'))); return; }
          for (const d of docs) list.appendChild(cardRow(d, onBoard));
        }
        if (openSrc && !st.has('src', openSrc)) openSrc = null;
        if (openSrc) {
          const s = st.data('src', openSrc);
          panel.appendChild(h('button.cv-back', { type: 'button', onclick: () => { openSrc = null; panelQuery = ''; drawPanel(); } }, icon('left', 14), TR('모든 책')));
          panel.appendChild(h('div.cv-open', A.cover(openSrc, s, 'mini'), h('span', s.title)));
        } else {
          // 제목 줄: 종류 줄을 한꺼번에 접고 편다
          const types = Object.keys(M.TYPES).filter((k) => st.list('src').some((d) => (M.TYPES[d.data.type] ? d.data.type : 'book') === k) || M.folders(st, k).length);
          fold.cards = fold.cards.filter((id) => st.has('src', id));
          const allShut = types.length > 0 && types.every((k) => fold.shut.includes(k)) && !fold.cards.length;
          panel.appendChild(h('div.cv-panel-title', h('span', TR('카드 꺼내기')),
            types.length > 1 || fold.cards.length ? h('button.cv-allfold', { type: 'button', onclick: () => { fold.shut = allShut ? [] : types.slice(); fold.cards = []; st.meta.set('cvFold', fold); drawPanel(); } }, allShut ? TR('모두 펴기') : TR('모두 접기')) : null));
        }
        panel.appendChild(find);
        panel.appendChild(list);
        drawList();
        redrawList = () => { const y = list.scrollTop; drawList(); list.scrollTop = y; };
        list.scrollTop = keepScroll;
        if (hadFocus) { find.focus(); find.setSelectionRange(find.value.length, find.value.length); }
      }
      function startListDrag(e, hlId, row) {
        if (e.button !== 0) return;
        const start = { x: e.clientX, y: e.clientY };
        let ghost = null;
        const move = (ev) => {
          if (!ghost) {
            if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
            ghost = row.cloneNode(true);
            ghost.classList.add('cv-ghost');
            ghost.style.width = row.offsetWidth + 'px';
            document.body.appendChild(ghost);
            document.body.classList.add('cv-dragging-card');
          }
          ghost.style.left = ev.clientX - 30 + 'px';
          ghost.style.top = ev.clientY - 18 + 'px';
          const r = cv.getBoundingClientRect();
          cv.classList.toggle('drop', ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom);
          ev.preventDefault();
        };
        const up = (ev) => {
          root.removeEventListener('pointermove', move, true); root.removeEventListener('pointerup', up, true); root.removeEventListener('pointercancel', up, true);
          if (!ghost) return;
          ghost.remove();
          document.body.classList.remove('cv-dragging-card');
          cv.classList.remove('drop');
          const r = cv.getBoundingClientRect();
          if (ev.type !== 'pointercancel' && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) {
            const p = toWorld(ev.clientX, ev.clientY);
            addCard(hlId, { x: p.x - NODE_W / 2, y: p.y - 30 });
          }
        };
        root.addEventListener('pointermove', move, true); root.addEventListener('pointerup', up, true); root.addEventListener('pointercancel', up, true);
      }

      // ── 판 움직이기 ──
      cv.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('.cv-node, .cv-bar, .cv-arrow-hit, .cv-arrow-x, .cv-link-badge')) return;
        cv.focus({ preventScroll: true });
        const start = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
        let moved = false;
        cv.setPointerCapture(e.pointerId);
        const move = (ev) => {
          if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 3) return;
          moved = true; cv.classList.add('panning');
          view.x = start.vx + ev.clientX - start.x; view.y = start.vy + ev.clientY - start.y;
          applyView();
        };
        const up = () => {
          cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up);
          try { cv.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          cv.classList.remove('panning');
          if (moved) saveView();
          else { if (sel || connectFrom) { sel = null; connectFrom = null; markSel(); drawSvg(); } }
        };
        cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      });
      cv.addEventListener('wheel', (e) => {
        if (e.target.closest('.cv-bar')) return;
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
        else { view.x -= e.deltaX; view.y -= e.deltaY; applyView(); saveView(); }
      }, { passive: false });
      const onKey = (e) => {
        if (Mitjul.ui.topModal()) return;
        const a = document.activeElement;
        if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return;
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); return; }
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); doRedo(); return; }
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === 'Escape') {
          if (editMode || penMode) { editMode = false; penMode = false; cv.classList.remove('cv-editmode', 'cv-penmode'); drawBar(); return; }
          if (connect || sel || connectFrom) { connect = false; connectFrom = null; sel = null; markSel(); drawSvg(); drawBar(); }
          return;
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (sel && sel.node) { e.preventDefault(); removeNode(sel.node); }
          else if (sel && sel.edge) { e.preventDefault(); const ar = arrows().find((x) => x.key === sel.edge); if (ar) removeArrow(ar); }
          return;
        }
        if (sel && sel.node && /^Arrow/.test(e.key)) {
          e.preventDefault();
          const n = nodeById(sel.node), before = core(board), d = e.shiftKey ? 40 : 10;
          if (e.key === 'ArrowLeft') n.x -= d; else if (e.key === 'ArrowRight') n.x += d; else if (e.key === 'ArrowUp') n.y -= d; else n.y += d;
          const el = els.get(n.id); el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
          rebond(); commit(before); drawSvg();
          return;
        }
        if (e.key === 'Enter' && sel && sel.node) { e.preventDefault(); openNode(sel.node); }
      };
      document.addEventListener('keydown', onKey);

      /** 저장소가 바뀌었다 (다른 기기 · 카드 고침): 판을 다시 읽는다 */
      function reload(force) {
        if (dragging) { pendingReload = true; return; }
        pendingReload = false;
        const fresh = st.data('bd', boardId);
        if (!fresh) { A.go('#/canvas'); return; }
        const next = { title: fresh.title, nodes: fresh.nodes || [], edges: fresh.edges || [], bonds: fresh.bonds || [] };
        const changed = core(next) !== core(board);
        if (changed) board = clone(next);
        if (!nodesBox.querySelector('.editing')) { renderNodes(); rebond(); }   // 카드의 글·메모가 바뀌었을 수 있어서 늘 다시 그린다
        drawSvg(); refreshPanel(); drawBar();
      }
      A.views.canvas.onStore = () => reload(false);

      renderNodes();
      rebond();
      applyView();
      drawSvg(); drawBar(); drawPanel();
      const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => drawSvg()) : null;
      if (ro) ro.observe(nodesBox);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (cv.isConnected) drawSvg(); });
      return () => { document.removeEventListener('keydown', onKey); if (ro) ro.disconnect(); A.views.canvas.onStore = null; document.body.classList.remove('cv-dragging-card'); };
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
;
/* js/graph.js */
/*
 * 밑줄 – 연결 지도: 링크로 이어진 카드들을 거미줄처럼 한눈에
 *   실선 화살표 = 링크(반대쪽에서는 백링크), 점선 = 캔버스에서 치즈처럼 붙여 둔 사이
 */
(function (root) {
  'use strict';
  const TR = (globalThis.Mitjul && globalThis.Mitjul.TR) || ((s, ...v) => (typeof s === 'string' ? s : s.map((q, i) => q + (i < v.length ? v[i] : '')).join('')));   // 화면 글 옮기기 (lib/i18n.js). 없으면 적힌 그대로
  const Mitjul = root.Mitjul;
  const { h, clear, icon } = Mitjul.ui;
  const U = Mitjul.util, M = Mitjul.model;
  const A = Mitjul.app;
  const SVG = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs) => { const el = document.createElementNS(SVG, tag); for (const k in attrs || {}) el.setAttribute(k, attrs[k]); return el; };

  /** 그래프 자료: { nodes: [{ id, src, deg }], edges: [{ a, b, kind: 'link'|'both'|'canvas' }] } */
  function build(st) {
    const nodes = new Map(), edges = [], seen = new Set();
    const node = (id) => { let n = nodes.get(id); if (!n) { const hl = st.data('hl', id); if (!hl || hl.discarded) return null; nodes.set(id, n = { id, src: hl.src, deg: 0 }); } return n; };
    for (const d of st.list('ln')) {
      const a = d.data.a, b = d.data.b;
      const key = a < b ? a + '|' + b : b + '|' + a;
      if (seen.has(key)) { const e = edges.find((x) => x.key === key); if (e && e.kind === 'link') e.kind = 'both'; continue; }
      const na = node(a), nb = node(b);
      if (!na || !nb) continue;
      seen.add(key);
      na.deg++; nb.deg++;
      edges.push({ key, a, b, kind: 'link' });
    }
    for (const bd of st.list('bd')) {
      const byNode = new Map((bd.data.nodes || []).map((n) => [n.id, n.hl]));
      for (const p of bd.data.bonds || []) {
        const a = byNode.get(p[0]), b = byNode.get(p[1]);
        if (!a || !b || a === b) continue;
        const key = a < b ? a + '|' + b : b + '|' + a;
        if (seen.has(key)) continue;
        const na = node(a), nb = node(b);
        if (!na || !nb) continue;
        seen.add(key);
        na.deg++; nb.deg++;
        edges.push({ key, a, b, kind: 'canvas' });
      }
    }
    return { nodes: Array.from(nodes.values()), edges };
  }
  A.graphData = build;

  // ── 별자리: 이어 둔 카드를 글 전체로 이어 읽고 · 이을 만한 카드를 찾고 · 지도로 본다 ──
  const TABS = ['read', 'find', 'map'];
  let tabNow = '', findN = 12;
  const REL = () => ({ link: TR.c('one', '링크'), both: TR('서로 링크'), canvas: TR('캔버스에서 붙음') });

  /** 이어진 카드들의 묶음: 가장 많이 이어진 카드에서 시작해 줄기를 따라 내려간다 → [[{ id, depth, from, e }]] */
  function threads(g) {
    const adj = new Map(g.nodes.map((n) => [n.id, []]));
    for (const e of g.edges) { adj.get(e.a).push({ id: e.b, e }); adj.get(e.b).push({ id: e.a, e }); }
    const seen = new Set(), out = [];
    for (const n of g.nodes.slice().sort((a, b) => b.deg - a.deg)) {
      if (seen.has(n.id)) continue;
      const order = [];
      const walk = (id, depth, from, e) => {
        seen.add(id);
        order.push({ id, depth, from, e });
        for (const nb of adj.get(id)) if (!seen.has(nb.id)) walk(nb.id, depth + 1, id, nb.e);
      };
      walk(n.id, 0, null, null);
      out.push(order);
    }
    return out.sort((a, b) => b.length - a.length);
  }

  A.views.graph = {
    title: TR('별자리'), live: true,
    render(main) {
      const st = A.store;
      const wrap = h('div.star');
      main.appendChild(wrap);
      let raf = 0, alive = true, sig = '', tab = '';
      const sigOf = (g) => g.nodes.length + ':' + g.edges.map((e) => e.key + e.kind).join(',');
      const open = (id) => A.openCardModal(id);
      /** 카드 한 장을 글 전체로 */
      const quote = (id, cls) => {
        const hl = st.data('hl', id) || {}, src = st.data('src', hl.src) || {};
        const text = A.rich.fill(h('div.th-text.serif'), hl.text || hl.note || '', hl.text ? hl.fmt : null);
        if (hl.text) A.rich.veil(text, id);
        return h('article.th-card' + (cls ? '.' + cls : ''), { tabindex: '0', role: 'button', title: TR('카드 열기'), onclick: () => open(id), onkeydown: (e) => { if (e.key === 'Enter') open(id); } },
          h('div.th-src', A.cover(hl.src, src, 'mini'), h('span', src.title || TR('제목 없음'))),
          text,
          hl.note && hl.text ? h('div.th-note', icon('note', 12), hl.note) : null);
      };

      function draw() {
        cancelAnimationFrame(raf);
        const y = main.scrollTop;
        clear(wrap);
        const g = build(st);
        sig = sigOf(g);
        tab = TABS.includes(tabNow) ? tabNow : (g.nodes.length ? 'read' : 'find');
        const th = threads(g);
        wrap.appendChild(h('header.page-head', h('div', h('h1', TR('별자리')), h('p.page-sub', g.nodes.length ? TR`카드 ${g.nodes.length}장 · 연결 ${g.edges.length}개` : TR('아직 이어진 카드가 없습니다')))));
        wrap.appendChild(h('div.seg.star-tabs', { role: 'tablist' }, [['read', TR('이어 읽기'), th.length], ['find', TR('이을 만한 카드'), null], ['map', TR('지도'), null]].map(([k, label, n]) =>
          h('button.seg-item' + (tab === k ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': String(tab === k), onclick: () => { tabNow = k; draw(); } }, label, n ? h('span.seg-n', String(n)) : null))));
        if (tab === 'read') drawRead(g, th);
        else if (tab === 'find') drawFind();
        else drawMap(g);
        main.scrollTop = y;
      }

      // ── 이어 읽기: 이어 둔 카드들을 잘리지 않은 글로, 이어진 차례대로 ──
      function drawRead(g, th) {
        if (!g.nodes.length) {
          wrap.appendChild(A.empty(TR('아직 이어진 카드가 없습니다'), TR('카드에 링크를 걸거나 캔버스에서 서로 붙이면, 이어진 카드들을 여기서 한 편의 글처럼 읽을 수 있습니다.'),
            [h('button.btn.primary', { type: 'button', onclick: () => { tabNow = 'find'; draw(); } }, icon('spark', 15), TR('이을 만한 카드 찾기')), h('a.btn', { href: '#/canvas' }, TR('캔버스 열기'))]));
          return;
        }
        const rel = REL();
        for (const items of th) {
          const srcs = Array.from(new Set(items.map((it) => ((st.data('src', (st.data('hl', it.id) || {}).src) || {}).title || '')).filter(Boolean)));
          wrap.appendChild(h('section.th',
            h('div.th-head', h('span.th-n', TR`카드 ${items.length}장`), h('span.th-srcs', srcs.slice(0, 3).join(' · ') + (srcs.length > 3 ? TR` 외 ${srcs.length - 3}` : ''))),
            items.map((it) => {
              let dir = null;
              if (it.e) dir = it.e.kind === 'canvas' ? ['canvas', '◍'] : it.e.kind === 'both' ? ['both', '↔'] : (it.e.a === it.from ? ['out', '→'] : ['in', '←']);
              const parent = it.from ? st.data('hl', it.from) || {} : null;
              return h('div.th-item', { style: { '--d': String(Math.min(it.depth, 3)) } },
                dir ? h('div.th-rel', h('span.rel-dir.' + dir[0], dir[1]), h('span', rel[it.e.kind] + (it.depth > 1 && parent ? ' · ' + A.snippet(parent.text || parent.note, 36) : ''))) : null,
                quote(it.id));
            })));
        }
      }

      // ── 이을 만한 카드: 다른 책 · 글에서 같은 태그나 드문 낱말을 함께 가진 밑줄 ──
      function drawFind() {
        const skip = st.meta.get('noLink') || [];
        const list = M.suggestLinks(st, { limit: findN + 1, skip });
        wrap.appendChild(h('p.star-note', icon('spark', 15), TR('서로 다른 책 · 글에서 같은 태그나 드문 낱말을 함께 가진 밑줄을 찾아 보여 줍니다. 통한다 싶으면 이어 두세요 — 이은 카드는 서로 오갈 수 있고 “이어 읽기”에 모입니다.')));
        if (!list.length) {
          wrap.appendChild(A.empty(TR('지금은 이을 만한 짝을 찾지 못했습니다'), TR('밑줄이 더 모이거나 태그를 달면 여기에 나타납니다.')));
          return;
        }
        for (const p of list.slice(0, findN)) {
          wrap.appendChild(h('section.sg',
            h('div.sg-pair', quote(p.a), h('span.sg-join', { 'aria-hidden': 'true' }, icon('link', 16)), quote(p.b)),
            h('div.sg-foot',
              h('span.sg-why', h('span.sg-why-h', TR('함께 나온 말')), p.words.slice(0, 6).map((w) => h('span.sg-word' + (w[0] === '#' ? '.tag' : ''), w))),
              h('span.sg-actions',
                h('button.btn.small.quiet', { type: 'button', title: TR('이 짝은 다시 보여 주지 않습니다'), onclick: () => { st.meta.set('noLink', skip.concat([p.key]).slice(-3000)); draw(); } }, TR('넘기기')),
                h('button.btn.small.primary', { type: 'button', onclick: () => {
                  M.link(st, p.a, p.b, A.now());
                  Mitjul.ui.toast(TR('이었습니다'), { action: { label: TR('되돌리기'), run: () => M.unlink(st, p.a, p.b) } });
                } }, icon('link', 14), TR('잇기'))))));
        }
        if (list.length > findN) wrap.appendChild(h('button.btn.more', { type: 'button', onclick: () => { findN += 12; draw(); } }, TR('더 찾기')));
      }

      // ── 지도: 점을 누르면 오른쪽에 그 카드의 글과 이어진 카드가 보인다 ──
      function drawMap(g) {
        if (!g.nodes.length) {
          wrap.appendChild(A.empty(TR('아직 이어진 카드가 없습니다'), TR('카드에 링크를 걸거나 캔버스에서 서로 붙여 보세요'), [h('a.btn.primary', { href: '#/canvas' }, TR('캔버스 열기'))]));
          return;
        }
        const box = h('div.graph-box');
        const pane = h('aside.star-pane');
        wrap.appendChild(h('div.graph-legend', h('span', h('i.lg.link'), TR('링크 → 백링크')), h('span', h('i.lg.canvas'), TR('캔버스에서 붙음'))));
        wrap.appendChild(h('div.star-map', box, pane));
        const rel = REL();
        const showPane = (id) => {
          clear(pane);
          const hl = id ? st.data('hl', id) : null;
          if (!hl) { pane.appendChild(h('p.star-pane-none', TR('점을 누르면 그 카드의 글과 이어진 카드가 여기에 보입니다.'))); return; }
          pane.appendChild(quote(id, 'main'));
          const near = g.edges.filter((e) => e.a === id || e.b === id);
          if (near.length) pane.appendChild(h('div.star-pane-h', TR`이어진 카드 ${near.length}장`));
          for (const e of near) {
            const other = e.a === id ? e.b : e.a;
            const dir = e.kind === 'canvas' ? ['canvas', '◍'] : e.kind === 'both' ? ['both', '↔'] : (e.a === id ? ['out', '→'] : ['in', '←']);
            const o = st.data('hl', other) || {}, osrc = st.data('src', o.src) || {};
            pane.appendChild(h('button.star-near', { type: 'button', title: TR('이 카드를 고르기'), onclick: () => pick(other) },
              h('span.rel-dir.' + dir[0], { title: rel[e.kind] }, dir[1]),
              h('span.star-near-body', A.rich.fill(h('span.star-near-text.serif'), o.text || o.note || '', o.text ? o.fmt : null), h('span.star-near-src', osrc.title || ''))));
          }
        };
        const W = Math.max(400, box.clientWidth || 900), H = Math.max(320, box.clientHeight || 600);
        const el = svg('svg', { class: 'graph', width: '100%', height: '100%', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': TR('카드 별자리') });
        const defs = svg('defs');
        const mk = svg('marker', { id: 'mj-g-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' });
        mk.appendChild(svg('path', { d: 'M1 1.5 9 5 1 8.5z', class: 'graph-arrowhead' }));
        defs.appendChild(mk); el.appendChild(defs);
        const world = svg('g'), gE = svg('g'), gN = svg('g');
        world.appendChild(gE); world.appendChild(gN); el.appendChild(world);
        box.appendChild(el);
        const tip = h('div.graph-tip', { hidden: true });
        box.appendChild(tip);

        // 처음 자리: 같은 책끼리 가까이, 둥글게
        const rnd = U.seededRandom('graph');
        const srcs = Array.from(new Set(g.nodes.map((n) => n.src)));
        const byId = new Map();
        g.nodes.forEach((n) => {
          const k = srcs.indexOf(n.src), ang = (k / srcs.length) * Math.PI * 2 + (rnd() - 0.5) * 0.8;
          const rad = Math.min(W, H) * 0.3 * (0.6 + rnd() * 0.6);
          n.x = W / 2 + Math.cos(ang) * rad; n.y = H / 2 + Math.sin(ang) * rad; n.vx = 0; n.vy = 0;
          n.r = 6 + Math.min(n.deg, 7) * 1.3;
          byId.set(n.id, n);
        });
        const lines = g.edges.map((e) => { const ln = svg('line', { class: 'graph-edge ' + e.kind }); if (e.kind !== 'canvas') ln.setAttribute('marker-end', 'url(#mj-g-arrow)'); if (e.kind === 'both') ln.setAttribute('marker-start', 'url(#mj-g-arrow)'); gE.appendChild(ln); return ln; });
        const labelAll = g.nodes.length <= 36;
        const dots = g.nodes.map((n) => {
          const hl = st.data('hl', n.id) || {}, src = st.data('src', n.src) || {};
          const c = Mitjul.ui.coverColor(n.src);
          const grp = svg('g', { class: 'graph-node', tabindex: 0, role: 'button', 'aria-label': A.snippet(hl.text || hl.note, 60) });
          const circle = svg('circle', { r: n.r, style: '--hue:' + c.hue });
          grp.appendChild(circle);
          if (labelAll) { const t = svg('text', { y: n.r + 13, 'text-anchor': 'middle' }); t.textContent = A.snippet(hl.text || hl.note, 22); grp.appendChild(t); }
          grp.addEventListener('pointerenter', () => {
            hi(n.id, true);
            if (chosen === n.id) { tip.hidden = true; return; }   // 고른 카드의 글은 옆 칸에 다 나와 있다 — 말풍선으로 또 가리지 않는다
            clear(tip); tip.appendChild(h('b', src.title || '')); tip.appendChild(h('span.serif', A.snippet(hl.text || hl.note, 160))); tip.hidden = false; place(n);
          });
          grp.addEventListener('pointerleave', () => { tip.hidden = true; hi(n.id, false); });
          grp.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(n.id); });
          grp.addEventListener('dblclick', () => A.openCardModal(n.id));
          drag(grp, n);
          gN.appendChild(grp);
          return grp;
        });
        let chosen = '';
        const hi0 = (id, on) => { g.edges.forEach((e, i) => lines[i].classList.toggle('hot', on && (e.a === id || e.b === id))); g.nodes.forEach((n, i) => dots[i].classList.toggle('dim', on && n.id !== id && !g.edges.some((e) => (e.a === id && e.b === n.id) || (e.b === id && e.a === n.id)))); };
        let view = { x: 0, y: 0, z: 1 };
        const applyView = () => world.setAttribute('transform', 'translate(' + view.x + ' ' + view.y + ') scale(' + view.z + ')');
        const place = (n) => { const r = box.getBoundingClientRect(), s = r.width / W; tip.style.left = Math.min(r.width - 280, Math.max(8, (n.x * view.z + view.x) * s + 14)) + 'px'; tip.style.top = Math.max(8, (n.y * view.z + view.y) * s + 14) + 'px'; };
        const paint = () => {
          g.edges.forEach((e, i) => {
            const a = byId.get(e.a), b = byId.get(e.b);
            const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
            lines[i].setAttribute('x1', a.x + (dx / d) * (a.r + 2)); lines[i].setAttribute('y1', a.y + (dy / d) * (a.r + 2));
            lines[i].setAttribute('x2', b.x - (dx / d) * (b.r + 3)); lines[i].setAttribute('y2', b.y - (dy / d) * (b.r + 3));
          });
          g.nodes.forEach((n, i) => dots[i].setAttribute('transform', 'translate(' + n.x.toFixed(1) + ' ' + n.y.toFixed(1) + ')'));
        };
        // 힘: 서로 밀고, 이어진 것끼리 당기고, 가운데로 모은다
        let heat = 1, held = null;
        const tick = () => {
          const N = g.nodes;
          for (let i = 0; i < N.length; i++) {
            const a = N[i];
            for (let j = i + 1; j < N.length; j++) {
              const b = N[j];
              let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
              if (d2 < 0.01) { dx = rnd() - 0.5; dy = rnd() - 0.5; d2 = 1; }
              if (d2 > 250000) continue;
              const f = 5200 / d2, d = Math.sqrt(d2);
              a.vx += (dx / d) * f; a.vy += (dy / d) * f; b.vx -= (dx / d) * f; b.vy -= (dy / d) * f;
            }
            a.vx += (W / 2 - a.x) * 0.004; a.vy += (H / 2 - a.y) * 0.004;
          }
          for (const e of g.edges) {
            const a = byId.get(e.a), b = byId.get(e.b);
            const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
            const f = (d - (e.kind === 'canvas' ? 105 : 150)) * 0.03;
            a.vx += (dx / d) * f; a.vy += (dy / d) * f; b.vx -= (dx / d) * f; b.vy -= (dy / d) * f;
          }
          for (const n of N) {
            if (n === held) { n.vx = 0; n.vy = 0; continue; }
            n.vx *= 0.82; n.vy *= 0.82;
            n.x += Math.max(-18, Math.min(18, n.vx)) * heat; n.y += Math.max(-18, Math.min(18, n.vy)) * heat;
          }
        };
        const run = () => {
          if (!alive || !el.isConnected) return;
          for (let i = 0; i < 3; i++) tick();
          heat = Math.max(0.02, heat * 0.985);
          paint();
          if (heat > 0.03 || held) raf = requestAnimationFrame(run);
        };
        // 화면이 안 보이는 탭에서는 requestAnimationFrame 이 멈추므로 먼저 어느 정도 풀어 둔다
        for (let i = 0; i < 260; i++) tick();
        // 처음에는 모든 점이 보이도록 맞춘다 (적으면 크게, 많으면 작게)
        {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const n of g.nodes) { x0 = Math.min(x0, n.x - 70); y0 = Math.min(y0, n.y - 26); x1 = Math.max(x1, n.x + 70); y1 = Math.max(y1, n.y + 40); }
          const z = Math.max(0.35, Math.min(1.35, Math.min((W - 60) / (x1 - x0), (H - 60) / (y1 - y0))));
          view = { z, x: W / 2 - ((x0 + x1) / 2) * z, y: H / 2 - ((y0 + y1) / 2) * z };
          applyView();
        }
        heat = 0.25;
        paint();
        raf = requestAnimationFrame(run);

        function drag(grp, n) {
          grp.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            grp.setPointerCapture(e.pointerId);
            const r = box.getBoundingClientRect(), s = W / r.width;
            const start = { x: e.clientX, y: e.clientY };
            let moved = false;
            held = n;
            const move = (ev) => {
              if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
              moved = true; tip.hidden = true;
              n.x = ((ev.clientX - r.left) * s - view.x) / view.z; n.y = ((ev.clientY - r.top) * s - view.y) / view.z;
              if (heat < 0.3) { heat = 0.3; cancelAnimationFrame(raf); raf = requestAnimationFrame(run); }
              paint();
            };
            const up = () => {
              grp.removeEventListener('pointermove', move); grp.removeEventListener('pointerup', up); grp.removeEventListener('pointercancel', up);
              held = null;
              if (!moved) pick(n.id);
            };
            grp.addEventListener('pointermove', move); grp.addEventListener('pointerup', up); grp.addEventListener('pointercancel', up);
          });
        }
        el.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          const start = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
          const s = W / box.getBoundingClientRect().width;
          el.setPointerCapture(e.pointerId);
          const move = (ev) => { view.x = start.vx + (ev.clientX - start.x) * s; view.y = start.vy + (ev.clientY - start.y) * s; applyView(); };
          const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
          el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
        });
        el.addEventListener('wheel', (e) => {
          e.preventDefault();
          const r = box.getBoundingClientRect(), s = W / r.width;
          const px = (e.clientX - r.left) * s, py = (e.clientY - r.top) * s;
          const nz = Math.max(0.3, Math.min(3, view.z * Math.exp(-e.deltaY * (e.ctrlKey || e.metaKey ? 0.01 : 0.002))));
          view.x = px - ((px - view.x) / view.z) * nz; view.y = py - ((py - view.y) / view.z) * nz; view.z = nz;
          applyView();
        }, { passive: false });

        function pick(id) {
          chosen = id;
          tip.hidden = true;
          g.nodes.forEach((n, i) => dots[i].classList.toggle('sel', n.id === id));
          hi0(id, true);
          showPane(id);
        }
        function hi(id, on) { if (on) hi0(id, true); else if (chosen) hi0(chosen, true); else hi0(id, false); }
        showPane('');
      }

      /** 저장된 것이 바뀌면: 지도는 연결이 달라졌을 때만 다시 그리고(그림이 튀지 않게), 나머지는 늘 다시 그린다 */
      function check() {
        if (!alive) return;
        if (tab === 'map' && sigOf(build(st)) === sig) return;
        draw();
      }
      A.views.graph.onStore = check;
      draw();
      return () => { alive = false; cancelAnimationFrame(raf); A.views.graph.onStore = null; };
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
;
/* js/boot.js */
// 밑줄 – 모든 화면 모듈이 실린 뒤 앱을 시작한다
Mitjul.app.boot();
;
