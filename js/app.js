/*
 * 밑줄 – 앱의 뼈대: 저장소 열기 · 길 찾기(#/…) · 옆줄 메뉴 · 서버와 맞추기
 */
(function (root) {
  'use strict';
  const Mitjul = root.Mitjul;
  const { h, clear, icon, toast } = Mitjul.ui;
  const U = Mitjul.util, M = Mitjul.model, Supa = Mitjul.supa;

  const A = (Mitjul.app = {
    store: null, client: null, views: {}, current: null,
    /** 지금 시각 (검사에서는 window.__mitjulNow 로 고정할 수 있다) */
    now() { return typeof root.__mitjulNow === 'number' ? root.__mitjulNow + (Date.now() - A._t0) : Date.now(); },
    _t0: Date.now(),
    ext: typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id ? chrome : null,
    version: '1.0.2',
  });

  // ── 길 찾기 ──
  const ROUTES = [
    ['', 'home'], ['review', 'review'], ['library', 'library'], ['library/:type', 'library'], ['src/:id', 'source'], ['card/:id', 'card'],
    ['fav', 'favorites'], ['tags', 'tags'], ['tag/:name', 'tag'], ['search', 'search'], ['canvas', 'canvas'], ['canvas/:id', 'canvas'],
    ['graph', 'graph'], ['stats', 'stats'], ['import', 'import'], ['settings', 'settings'], ['install', 'install'],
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
    stale = false;
    mainEl.className = 'main' + (view.full ? ' full' : '');
    clear(mainEl);
    mainEl.scrollTop = 0;
    document.title = (view.title ? (typeof view.title === 'function' ? view.title(r) : view.title) + ' – ' : '') + '밑줄';
    try { cleanup = view.render(mainEl, r.params, r.query) || null; }
    catch (e) { console.error(e); clear(mainEl).appendChild(h('div.empty', h('h2', '화면을 그리지 못했습니다'), h('p', String((e && e.message) || e)))); }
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
  function editing() {
    if (Mitjul.ui.topModal()) return true;
    const a = document.activeElement;
    return !!(a && mainEl.contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|range)$/.test(a.type)) || a.isContentEditable));
  }
  const refreshSoon = U.debounce(() => { if (editing()) { stale = true; return; } rerender(); }, 60);
  A.refresh = () => refreshSoon();
  A.rerender = rerender;
  A.reroute = () => route();
  setInterval(() => { if (stale && !editing()) rerender(); }, 350);

  // ── 옆줄 메뉴 ──
  const NAV = [
    { id: 'home', label: '홈', icon: 'home', hash: '#/' },
    { id: 'review', label: '오늘의 복습', icon: 'cards', hash: '#/review', badge: true },
    { head: '서재' },
    { id: 'library:book', label: '책', icon: 'book', hash: '#/library/book', count: 'book' },
    { id: 'library:article', label: '글', icon: 'article', hash: '#/library/article', count: 'article' },
    { id: 'library:podcast', label: '팟캐스트', icon: 'mic', hash: '#/library/podcast', count: 'podcast' },
    { id: 'library:video', label: '영상', icon: 'video', hash: '#/library/video', count: 'video' },
    { id: 'favorites', label: '즐겨찾기', icon: 'heart', hash: '#/fav' },
    { id: 'tags', label: '태그', icon: 'tag', hash: '#/tags' },
    { head: '연결' },
    { id: 'canvas', label: '캔버스', icon: 'canvas', hash: '#/canvas' },
    { id: 'graph', label: '연결 지도', icon: 'graph', hash: '#/graph' },
    { head: '관리' },
    { id: 'import', label: '가져오기 · 내보내기', icon: 'import', hash: '#/import' },
    { id: 'stats', label: '통계', icon: 'chart', hash: '#/stats' },
    { id: 'install', label: '설치하기', icon: 'down', hash: '#/install' },
    { id: 'settings', label: '설정', icon: 'settings', hash: '#/settings' },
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
      input = h('input', { type: 'search', placeholder: '검색', 'aria-label': '검색', value: searchVal, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) A.go(A.href.search(e.currentTarget.value.trim())); } });
      sideEl.appendChild(h('a.brand', { href: '#/', title: '밑줄 홈' }, h('span.brand-mark', '밑줄'), h('span.brand-sub', 'Mitjul')));
      sideEl.appendChild(h('label.side-search', icon('search', 15), input));
    } else if (document.activeElement !== input && sideSearchFor !== searchVal) input.value = searchVal;
    sideSearchFor = searchVal;
    const nav = h('nav.side-nav', { 'aria-label': '메뉴' });
    for (const n of NAV) {
      if (n.head) { nav.appendChild(h('div.nav-head', n.head)); continue; }
      const right = n.badge ? (q.left ? h('span.badge', String(q.left)) : (q.done ? h('span.badge.done', icon('check', 12)) : null)) : (n.count && counts[n.count] ? h('span.nav-count', String(counts[n.count])) : null);
      nav.appendChild(h('a.nav-item' + (active === n.id ? '.on' : ''), { href: n.hash, 'aria-current': active === n.id ? 'page' : null }, icon(n.icon), h('span.nav-label', n.label), right));
    }
    if (oldNav) oldNav.replaceWith(nav); else sideEl.appendChild(nav);
    const oldChip = sideEl.querySelector('.sync-chip');
    if (oldChip) oldChip.replaceWith(syncChip()); else sideEl.appendChild(syncChip());
    nav.scrollTop = y;
  }

  // ── 서버와 맞추기 ──
  const sync = (A.sync = { state: 'off', note: '', error: '', busy: false, timer: null });
  /** 쓸 서버: 직접 넣은 주소와 키가 둘 다 있으면 그것, 아니면 앱에 들어 있는 것 (lib/supa.js pickConfig) */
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
    if (sync.state === 'busy') { text = sync.note || '맞추는 중'; cls = 'busy'; }
    else if (sync.state === 'error') { text = '맞추지 못함'; cls = 'error'; }
    else if (sync.state === 'off') { text = canJoin() ? '로그인 · 회원가입' : '이 기기에만 저장'; cls = 'off'; }
    else text = last ? '맞춤 · ' + A.ago(last) : '맞출 준비 됨';
    const title = sync.error || (sync.state !== 'off' ? '서버와 맞춘 상태' : canJoin() ? '지금은 이 기기에만 저장됩니다 — 로그인하면 아이폰·다른 컴퓨터와 맞춰집니다' : '이 기기에만 저장됩니다 — 설정에서 서버를 연결하면 아이폰·다른 컴퓨터와 맞춰집니다');
    return h('a.sync-chip.' + (cls || 'ok'), { href: '#/settings', title }, icon(sync.state === 'off' && canJoin() ? 'user' : 'sync', 14), h('span', text));
  }
  A.signedIn = () => !!(A.store.meta.get('session') && A.store.meta.get('session').user);
  /** 서버가 연결돼 있어서 가입·로그인을 할 수 있나 */
  const canJoin = () => !!(A.client && A.client.configured());
  A.canJoin = canJoin;
  A.syncNow = async (opts) => {
    const o = opts || {};
    if (!A.client.configured() || !A.signedIn()) { setSync('off'); return null; }
    if (A.account && A.account.busy) return null;   // 계정을 바꾸는 중 (무엇을 할지 묻고 있다)
    if (sync.busy) { sync.again = true; return null; }
    sync.busy = true;
    setSync('busy', '맞추는 중');
    let out = null;
    try {
      out = await withLock('sync', async () => {
        await A.store.settled();
        if (!A.signedIn()) return null;   // 기다리는 사이에 다른 탭에서 로그아웃했다
        return Supa.syncOnce(A.client, A.store, (s) => setSync('busy', s), { retryAudio: !!o.loud });
      });
      if (!out) { setSync('off'); return null; }
      setSync('idle');
      if (o.loud) toast('맞췄습니다 — 받은 것 ' + out.pulled + ' · 올린 것 ' + out.pushed + (out.uploaded ? ' · 소리 ' + out.uploaded : '') + (out.audioWaiting ? ' · 못 올린 소리 ' + out.audioWaiting : ''), out.audioWaiting ? { ms: 6000 } : null);
    } catch (e) {
      const msg = (e && e.message) || String(e);
      if (e && e.code === 'signedout') {
        // 서버가 로그인을 끊었다 (다른 기기에서 계정을 지웠거나 오래 쓰지 않았다) — 이 기기의 카드는 그대로다
        setSync('off');
        toast(msg, { error: true, ms: 7000, action: A.current && A.current.route.name === 'settings' ? null : { label: '로그인', run: () => A.go('#/settings') } });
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
    if (d < 60000) return '방금';
    if (d < 3600000) return Math.floor(d / 60000) + '분 전';
    if (d < 86400000) return Math.floor(d / 3600000) + '시간 전';
    if (d < 30 * 86400000) return Math.floor(d / 86400000) + '일 전';
    return U.fmtDate(t);
  };
  /** 'Location 123' → '위치 123', 'Page 12' → '12쪽', 시간 구간은 1:15–1:30 */
  A.locText = (hl) => {
    if (hl.media && typeof hl.media.start === 'number') return M.locLabel(hl);
    return U.locText(hl.loc);
  };
  A.greeting = () => {
    const hr = new Date(A.now()).getHours();
    const base = hr < 5 ? '늦은 밤이에요' : hr < 12 ? '좋은 아침이에요' : hr < 18 ? '좋은 오후예요' : '좋은 저녁이에요';
    const name = M.settings(A.store).name;
    return name ? base + ', ' + name + ' 님' : base;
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
      img.addEventListener('load', () => el.classList.add('has-img'));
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
      document.body.appendChild(h('div.fatal', h('h1', '저장소를 열지 못했습니다'), h('p', String((e && e.message) || e)), h('p', '사생활 보호 창에서는 저장이 막혀 있을 수 있습니다.')));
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
        if (Date.now() - storageWarned > 60000) { storageWarned = Date.now(); Mitjul.ui.toast('이 기기에 저장하지 못했습니다 — 저장 공간이 남아 있는지 확인해 주세요. 탭을 닫으면 방금 바꾼 것이 사라질 수 있습니다.', { error: true, ms: 12000 }); }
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
        if (s) { e.preventDefault(); s.focus(); s.select(); }
      }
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
