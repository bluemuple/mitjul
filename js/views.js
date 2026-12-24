/*
 * 밑줄 – 화면들: 홈 · 서재 · 책(글·팟캐스트·영상) 한 편 · 즐겨찾기 · 태그 · 검색 · 통계 · 가져오기 · 설정
 */
(function (root) {
  'use strict';
  const Mitjul = root.Mitjul;
  const { h, clear, icon, ibtn, toast, modal, menu, confirmBox, promptBox, autosize, download, pickFile } = Mitjul.ui;
  const U = Mitjul.util, M = Mitjul.model, S = Mitjul.srs, I = Mitjul.importers;
  const A = Mitjul.app;
  const TYPES = M.TYPES;

  const head = (title, right, sub) => h('header.page-head', h('div', h('h1', title), sub ? h('p.page-sub', sub) : null), right ? h('div.page-tools', right) : null);
  const countOf = (srcId) => M.highlightsOf(A.store, srcId).filter((d) => !d.data.discarded).length;

  /** 책·글 타일 */
  function srcTile(doc) {
    const s = doc.data;
    const n = countOf(doc.id);
    return h('a.tile.' + s.type, { href: A.href.src(doc.id), title: s.title + (s.author ? ' — ' + s.author : '') },
      A.cover(doc.id, s), h('span.tile-title', s.title || '제목 없음'), s.author ? h('span.tile-author', s.author) : null, h('span.tile-count', n + '개'));
  }
  const byRecent = (a, b) => (b.data.lastAt || b.data.created || 0) - (a.data.lastAt || a.data.created || 0);

  /** 카드 목록 (많으면 조금씩 더 보여 준다) */
  function cardList(docs, opts) {
    const o = opts || {};
    const wrap = h('div.cards');
    let shown = 0;
    const step = o.step || 60;
    const more = h('button.btn.more', { type: 'button', onclick: () => grow() }, '더 보기');
    function grow() {
      const end = Math.min(docs.length, shown + step);
      for (let i = shown; i < end; i++) wrap.insertBefore(A.cardEl(docs[i], { showSource: o.showSource, terms: o.terms, focus: o.focus === docs[i].id }), more.isConnected ? more : null);
      shown = end;
      if (shown >= docs.length) more.remove(); else { more.textContent = '더 보기 (' + (docs.length - shown) + '개 남음)'; if (!more.isConnected) wrap.appendChild(more); }
    }
    grow();
    // 강조할 카드가 뒤쪽에 있으면 거기까지 한 번에 그린다
    if (o.focus) { const at = docs.findIndex((d) => d.id === o.focus); while (shown <= at && shown < docs.length) grow(); }
    return wrap;
  }

  // ── 예시 ──
  const SAMPLE = [
    { source: { type: 'book', title: '기억의 기술 (예시)', author: '밑줄 편집부', origin: 'sample' }, highlights: [
      { text: 'We do not remember what we read; we remember what we return to.', loc: 'Location 112', pos: 112, note: '복습의 핵심. 수업 시작 5분에 써먹기', tags: ['기억', 'favorite'] },
      { text: 'Forgetting is not a failure of memory but its default setting. Each review resets the curve a little flatter.', loc: 'Location 187', pos: 187, tags: ['망각곡선'] },
      { text: 'A highlight is a promise to your future self. Most promises are broken because nobody asks for them again.', loc: 'Location 240', pos: 240 },
      { text: 'To make a sentence yours, hide one word and try to say it back.', loc: 'Location 301', pos: 301, tags: ['기억'] },
      { text: 'Connected notes are remembered together; an isolated note waits to be forgotten.', loc: 'Location 355', pos: 355, tags: ['연결'] },
    ] },
    { source: { type: 'article', title: 'The Forgetting Curve, Revisited (예시)', author: 'Mitjul Journal', url: 'https://example.com/forgetting-curve', site: 'example.com', origin: 'sample' }, highlights: [
      { text: 'Within an hour, roughly half of newly learned material is gone unless something brings it back.', pos: 1, tags: ['망각곡선'] },
      { text: 'Spacing the reviews — one day, three days, a week, a month — costs minutes and saves the hours spent relearning.', pos: 2 },
      { text: 'Testing yourself feels harder than rereading, and that difficulty is exactly what makes it work.', pos: 3, note: 'desirable difficulty' },
    ] },
    { source: { type: 'video', title: 'How Spaced Repetition Works (예시)', author: 'Study Channel', url: 'https://www.youtube.com/watch?v=mitjul00001', origin: 'sample' }, highlights: [
      { text: 'So the trick is not to study more. The trick is to study again, right before you would have forgotten.', loc: '1:15', pos: 75, media: { start: 75, end: 86 } },
      { text: 'Every time you pull a memory out, you put it back a little stronger.', loc: '4:02', pos: 242, media: { start: 242, end: 249 } },
    ] },
    { source: { type: 'podcast', title: 'Learning in Public — Episode 12 (예시)', author: 'The Classroom Pod', url: 'https://example.com/pod/12', origin: 'sample' }, highlights: [
      { text: 'When I started linking one note to another, I stopped losing ideas. The second note reminds me of the first.', loc: '12:40', pos: 760, media: { start: 760, end: 772 }, tags: ['연결'] },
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
    title: '홈',
    render(main) {
      const st = A.store, now = A.now();
      const q = M.buildQueue(st, now);
      const stats = M.stats(st, now);
      const total = q.done + q.left;
      main.appendChild(h('header.home-head', h('p.home-date', new Date(now).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })), h('h1', A.greeting())));
      if (A.canJoin() && !A.signedIn() && !st.meta.get('acctNudgeOff')) {
        const nudge = h('div.nudge', { role: 'note' }, icon('user', 17),
          h('span', stats.highlights ? '지금은 이 기기에만 저장됩니다. 가입하면 아이폰과 다른 컴퓨터에서도 같은 카드를 봅니다.' : '이미 계정이 있다면 로그인해서 카드를 내려받으세요. 처음이라면 가입하지 않고도 바로 쓸 수 있습니다.'),
          h('a.btn.small', { href: '#/settings' }, '로그인 · 회원가입'),
          ibtn('x', '이 안내 닫기', () => { nudge.remove(); st.meta.set('acctNudgeOff', true); }));
        main.appendChild(nudge);
      }

      if (!stats.highlights) {
        main.appendChild(h('section.hero.start',
          h('h2', '읽은 것을 잊지 않게'),
          h('p', '책·기사·팟캐스트·유튜브에서 밑줄 친 문장을 모아 두면, 잊을 만할 때 카드로 다시 보여 드립니다.'),
          h('div.start-steps',
            h('a.start-step', { href: '#/import' }, icon('kindle', 22), h('b', '킨들 하이라이트 가져오기'), h('span', '아마존에 로그인해 두면 확장 프로그램이 한 번에 가져옵니다')),
            h('a.start-step', { href: '#/import' }, icon('import', 22), h('b', 'Readwise · My Clippings 가져오기'), h('span', '지금까지 모은 하이라이트를 파일로 옮깁니다')),
            h('button.start-step', { type: 'button', onclick: () => { A.addSample(); toast('예시 카드를 넣었습니다 — 설정에서 한 번에 지울 수 있어요'); } }, icon('eye', 22), h('b', '예시로 둘러보기'), h('span', '예시 카드 몇 장으로 먼저 써 봅니다'))),
          // 웹 사이트로 들어온 사람에게: 킨들 · 기사 · 유튜브는 확장 프로그램이 있어야 한다
          A.ext ? null : h('p.start-more', icon('down', 15), '킨들 · 신문 기사 · 유튜브에 밑줄을 그으려면 ', h('a.linkish', { href: '#/install' }, '크롬 확장 프로그램을 설치'), '하세요.')));
        return;
      }

      // 오늘의 복습
      const dots = h('div.hero-dots');
      for (let i = 0; i < Math.min(total, 24); i++) dots.appendChild(h('span.dot' + (i < q.done ? '.done' : '')));
      const first = q.items[0];
      let preview = null;
      if (first) {
        const hl = st.data('hl', first.hl) || {};
        const src = st.data('src', hl.src) || {};
        preview = h('div.hero-preview', A.cover(hl.src, src, 'small'), h('div', h('span.hero-preview-title', src.title || ''), h('span.hero-preview-text.serif', first.kind === 'quiz' ? '퀴즈 카드' : A.snippet(hl.text || hl.note, 110))));
      }
      main.appendChild(h('section.hero',
        h('div.hero-main',
          h('span.hero-label', icon('cards', 15), '오늘의 복습'),
          h('h2', q.left ? (q.done ? q.left + '장 남았어요' : '오늘 볼 카드 ' + q.left + '장') : (q.done ? '오늘의 복습을 마쳤어요' : '오늘은 볼 카드가 없어요')),
          h('p.hero-sub', [q.done ? q.done + '장 끝냄' : null, q.quizDue ? '퀴즈 ' + q.quizDue + '개' : null, stats.streak ? stats.streak + '일째 이어 가는 중' : '오늘 시작하면 1일째'].filter(Boolean).join(' · ')),
          dots,
          h('div.hero-actions',
            q.left ? h('a.btn.primary.big', { href: '#/review' }, q.done ? '이어서 복습' : '복습 시작', icon('right', 16))
              : h('button.btn.big', { type: 'button', onclick: () => { M.addExtra(st, A.now(), 5); A.go('#/review'); } }, '5장 더 보기'))),
        preview));

      // 숫자 한 줄
      main.appendChild(h('section.stat-row',
        h('a.stat', { href: '#/library/all' }, h('b', String(stats.highlights - stats.discarded)), h('span', '카드')),
        h('a.stat', { href: '#/library/all' }, h('b', String(stats.sources)), h('span', '책 · 글')),
        h('a.stat', { href: '#/stats' }, h('b', String(stats.cards)), h('span', '퀴즈')),
        h('a.stat', { href: '#/graph' }, h('b', String(stats.links)), h('span', '링크')),
        h('a.stat', { href: '#/stats' }, h('b', stats.streak + '일'), h('span', '연속'))));

      // 최근에 밑줄 친 것
      const recent = st.list('src').slice().sort(byRecent).slice(0, 12);
      main.appendChild(h('section.block', h('div.block-head', h('h2', '최근에 밑줄 친 것'), h('a.linkish', { href: '#/library/all' }, '서재 모두 보기')), h('div.grid.tiles', recent.map(srcTile))));

      // 오늘의 한 문장 (즐겨찾기나 메모가 있는 카드에서 날마다 하나)
      const pool = st.list('hl').filter((d) => !d.data.discarded && (d.data.fav || d.data.note) && d.data.text);
      if (pool.length) {
        const pick = pool.slice().sort((a, b) => U.rank(U.dayKey(now) + 'q', a.id) - U.rank(U.dayKey(now) + 'q', b.id))[0];
        const src = st.data('src', pick.data.src) || {};
        main.appendChild(h('section.block', h('div.block-head', h('h2', '오늘의 한 문장')),
          h('a.quote', { href: A.href.card(pick.id) }, h('blockquote.serif', pick.data.text), h('span.quote-src', '— ' + (src.title || '') + (src.author ? ', ' + src.author : '')))));
      }
    },
  };

  // ── 서재 ──
  const SORTS = { recent: ['최근에 밑줄 친 순', byRecent], title: ['제목 순', (a, b) => (a.data.title || '').localeCompare(b.data.title || '', 'ko')], count: ['카드 많은 순', null] };
  A.views.library = {
    title: (r) => (TYPES[r.params.type] ? TYPES[r.params.type].label : '서재'),
    render(main, params, query) {
      const st = A.store;
      const type = TYPES[params.type] ? params.type : 'all';
      const sort = SORTS[query.sort] ? query.sort : 'recent';
      const all = st.list('src');
      const counts = new Map(all.map((d) => [d.id, countOf(d.id)]));
      const cmp = sort === 'count' ? (a, b) => counts.get(b.id) - counts.get(a.id) : SORTS[sort][1];
      const tabs = h('div.seg', [['all', '전체']].concat(Object.keys(TYPES).map((k) => [k, TYPES[k].label])).map(([k, label]) =>
        h('a.seg-item' + (type === k ? '.on' : ''), { href: A.href.library(k) + (sort !== 'recent' ? '?sort=' + sort : '') }, label, h('span.seg-n', String(k === 'all' ? all.length : all.filter((d) => d.data.type === k).length)))));
      const sel = h('select.select', { 'aria-label': '차례', onchange: () => A.go(A.href.library(type) + (sel.value !== 'recent' ? '?sort=' + sel.value : '')) }, Object.keys(SORTS).map((k) => h('option', { value: k, selected: sort === k }, SORTS[k][0])));
      main.appendChild(head(type === 'all' ? '서재' : TYPES[type].label, [sel, h('a.btn', { href: '#/import' }, icon('plus', 15), '더하기')]));
      main.appendChild(tabs);
      if (!all.length) { main.appendChild(A.empty('서재가 비어 있습니다', '킨들 하이라이트나 Readwise 파일을 가져오면 여기에 책이 꽂힙니다.', [h('a.btn.primary', { href: '#/import' }, '가져오기')])); return; }
      const section = (k) => {
        const list = all.filter((d) => d.data.type === k).sort(cmp);
        if (!list.length) return null;
        return h('section.block', type === 'all' ? h('div.block-head', h('h2', TYPES[k].label), h('span.block-n', list.length + TYPES[k].unit)) : null, h('div.grid.tiles.' + k, list.map(srcTile)));
      };
      if (type === 'all') for (const k of Object.keys(TYPES)) { const s = section(k); if (s) main.appendChild(s); }
      else main.appendChild(section(type) || A.empty('아직 ' + TYPES[type].label + ' 하이라이트가 없습니다', type === 'book' ? '킨들 하이라이트를 가져와 보세요.' : type === 'article' ? '확장 프로그램으로 기사에 밑줄을 그어 보세요.' : '확장 프로그램의 시작·끝 단추로 구간을 저장해 보세요.'));
    },
  };

  // ── 책·글 한 편 ──
  function sourceView(main, id, focusId) {
    const st = A.store;
    const s = st.data('src', id);
    if (!s) { main.appendChild(A.empty('찾을 수 없습니다', '지워졌거나 아직 이 기기에 오지 않았습니다.', [h('a.btn', { href: '#/library/all' }, '서재로')])); return; }
    const all = M.highlightsOf(st, id);
    const live = all.filter((d) => !d.data.discarded), gone = all.length - live.length;
    const ui = sourceView.ui[id] || (sourceView.ui[id] = { showGone: false, sort: 'pos', q: '' });
    if (focusId && st.data('hl', focusId) && st.data('hl', focusId).discarded) ui.showGone = true;
    const kind = TYPES[s.type] || TYPES.book;
    const freq = s.freq || 'normal';
    const FREQ_LABEL = { often: '자주', normal: '보통', rare: '드물게', never: '복습 안 함' };
    const kindle = !s.url && s.asin ? A.kindleLink(s) : null;   // 컴퓨터: 크롬의 킨들 웹 리더 · 전화기: 킨들 앱 · 아마존이 웹에서 안 열어 주는 책: 킨들 앱
    const kindleTip = !kindle ? '' : kindle.forced ? '아마존이 이 책을 웹에서 열어 주지 않아 킨들 앱으로 넘깁니다'
      : kindle.mode === 'app' ? '킨들 앱에서 이 책을 엽니다' : '크롬의 새 탭에서 이 책을 엽니다 (킨들 웹 리더)';
    // 눌렀을 때: 그냥 누르면 A.openKindle 이 맡는다. ⌘·Ctrl·Shift 를 누른 채라면 브라우저가 하던 대로(새 탭·새 창) 둔다
    const kindleClick = (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return; e.preventDefault(); A.openKindle(id); };
    const url = U.webUrl(s.url) || (kindle ? kindle.url : '');   // 저장된 주소는 웹 주소일 때만 링크로 만든다

    main.appendChild(h('a.crumb', { href: A.href.library(s.type) }, icon('left', 14), kind.label));
    main.appendChild(h('header.src-head', A.cover(id, s, 'big'),
      h('div.src-info',
        h('h1', s.title || '제목 없음'),
        s.author ? h('p.src-author', s.author) : null,
        h('p.src-meta', [kind.label, live.length + '개 하이라이트', s.lastAt ? '마지막 ' + U.fmtDate(s.lastAt) : null, s.site || null, kindle && kindle.appOnly ? '킨들 앱에서만 열림' : null].filter(Boolean).join(' · ')),
        h('div.src-actions',
          url ? h('a.btn', Object.assign({ href: url }, /^https?:/i.test(url) ? { target: '_blank', rel: 'noopener' } : {},
            kindle ? { title: kindleTip, onclick: kindleClick } : {}),
            icon('external', 15), kindle ? '킨들에서 열기' : '원문 열기') : null,
          h('button.btn', { type: 'button', title: '이 ' + kind.label + '의 카드를 복습에서 얼마나 자주 볼지', onclick: (e) => menu(e.currentTarget, [
            { note: '복습에 나오는 빈도' },
            ...Object.keys(FREQ_LABEL).map((k) => ({ label: FREQ_LABEL[k] + (k === 'often' ? ' (간격 절반)' : k === 'rare' ? ' (간격 2배)' : ''), checked: freq === k, run: () => M.setSourceFreq(st, id, k) })),
          ]) }, icon('freq', 15), '빈도: ' + FREQ_LABEL[freq]),
          h('button.btn', { type: 'button', onclick: () => addManual(s, id) }, icon('plus', 15), '하이라이트 더하기'),
          ibtn('more', '더 보기', (e) => menu(e.currentTarget, [
            { label: '제목 · 지은이 고치기', icon: 'edit', run: () => editSource(id) },
            kindle && kindle.appOnly ? { label: '크롬에서 열어 보기 (킨들 웹 리더)', icon: 'external', run: () => { A.openKindle(id, null, { web: true }); } } : null,
            // 확장 프로그램이 아마존의 막다른 화면을 스스로 알아채지 못했을 때 손으로 남기는 표식 (확장 프로그램 없이 웹에서 쓸 때도)
            kindle && !kindle.appOnly ? { label: '웹에서 안 열리는 책으로 표시 (킨들 앱으로 열기)', icon: 'book', run: () => {
              M.setAppOnly(st, id, true);
              toast('표시했습니다 — 이 책의 “킨들에서 열기”는 이제 킨들 앱으로 넘깁니다', { action: { label: '되돌리기', run: () => M.setAppOnly(st, id, false) } });
            } } : null,
            { label: '마크다운으로 내보내기', icon: 'export', run: () => download(U.safeName(s.title).slice(0, 60) + '.md', M.toMarkdown(st, [id]), 'text/markdown;charset=utf-8') },
            { sep: true },
            { label: '이 ' + kind.label + ' 통째로 지우기', icon: 'trash', danger: true, run: async () => {
              if (!(await confirmBox('“' + s.title + '” 와 그 안의 카드 ' + all.length + '장을 모두 지울까요? 퀴즈와 링크도 함께 사라지고 되돌릴 수 없습니다.', '모두 지우기', true))) return;
              M.deleteSource(st, id); toast('지웠습니다'); A.go(A.href.library(s.type));
            } },
          ]))))));

    const search = h('input.input.inline', { type: 'search', placeholder: '이 안에서 찾기', value: ui.q, 'aria-label': '이 안에서 찾기' });
    search.addEventListener('input', U.debounce(() => { ui.q = search.value; drawList(); }, 100));
    const sortSel = h('select.select', { 'aria-label': '차례', onchange: () => { ui.sort = sortSel.value; drawList(); } }, h('option', { value: 'pos', selected: ui.sort === 'pos' }, s.type === 'book' ? '책 순서대로' : '차례대로'), h('option', { value: 'new', selected: ui.sort === 'new' }, '최근에 그은 순'));
    main.appendChild(h('div.list-tools', search, sortSel, gone ? h('label.check', h('input', { type: 'checkbox', checked: ui.showGone, onchange: (e) => { ui.showGone = e.target.checked; drawList(); } }), '버린 카드 ' + gone + '장도 보기') : null));
    const listBox = h('div');
    main.appendChild(listBox);
    function drawList() {
      clear(listBox);
      let docs = (ui.showGone ? all : live).slice();
      const terms = U.normText(ui.q).toLowerCase().split(' ').filter(Boolean);
      if (terms.length) docs = docs.filter((d) => { const t = (d.data.text + '\n' + (d.data.note || '') + '\n' + (d.data.tags || []).map((x) => '#' + x).join(' ')).toLowerCase(); return terms.every((x) => t.includes(x)); });
      if (ui.sort === 'new') docs.sort((a, b) => (b.data.created || 0) - (a.data.created || 0));
      if (!docs.length) { listBox.appendChild(A.empty(terms.length ? '찾는 카드가 없습니다' : '아직 하이라이트가 없습니다')); return; }
      listBox.appendChild(cardList(docs, { terms, focus: focusId }));
    }
    drawList();
    if (focusId) setTimeout(() => { const el = main.querySelector('.card[data-id="' + CSS.escape(focusId) + '"]'); if (el) el.scrollIntoView({ block: 'center' }); }, 0);
  }
  sourceView.ui = {};
  A.views.source = { title: (r) => (A.store.data('src', r.params.id) || {}).title || '서재', render(main, params) { sourceView(main, params.id, null); } };

  // 카드 상세: 그 책 페이지 위에 창을 띄운다
  A.views.card = {
    title: (r) => { const hl = A.store.data('hl', r.params.id); return hl ? A.snippet(hl.text || hl.note, 30) : '카드'; },
    render(main, params) {
      const hl = A.store.data('hl', params.id);
      if (!hl) { main.appendChild(A.empty('카드를 찾을 수 없습니다', '지워졌거나 아직 이 기기에 오지 않았습니다.', [h('a.btn', { href: '#/' }, '홈으로')])); return null; }
      sourceView(main, hl.src, params.id);
      let leaving = false;
      const m = A.openCardModal(params.id, { onClose: () => { if (!leaving) { leaving = true; A.go(A.href.src(hl.src)); } } });
      return () => { leaving = true; if (m) m.close(); };
    },
  };

  function editSource(id) {
    const s = A.store.data('src', id);
    if (!s) return;
    const title = h('input.input', { type: 'text', value: s.title || '', 'aria-label': '제목', autofocus: true });
    const author = h('input.input', { type: 'text', value: s.author || '', 'aria-label': '지은이' });
    const cover = h('input.input', { type: 'url', value: s.cover || '', placeholder: 'https://…', 'aria-label': '표지 그림 주소' });
    const type = h('select.select', { 'aria-label': '종류' }, Object.keys(TYPES).map((k) => h('option', { value: k, selected: s.type === k }, TYPES[k].label)));
    const m = modal({ title: '정보 고치기', cls: 'small', body: h('div.form', h('label', '제목', title), h('label', '지은이', author), h('label', '종류', type), h('label', '표지 그림 주소', cover)),
      footer: [h('button.btn', { type: 'button', onclick: () => m.close() }, '취소'), h('button.btn.primary', { type: 'button', onclick: () => {
        const next = Object.assign({}, s, { title: U.normText(title.value) || s.title, author: U.normText(author.value), type: type.value });
        if (cover.value.trim()) next.cover = cover.value.trim(); else delete next.cover;
        A.store.put('src', id, next); m.close();
      } }, '저장')] });
  }

  /** 하이라이트 직접 더하기 (src 가 없으면 새 책·글을 만든다) */
  function addManual(src, srcId) {
    const type = h('select.select', { 'aria-label': '종류' }, Object.keys(TYPES).map((k) => h('option', { value: k }, TYPES[k].label)));
    const title = h('input.input', { type: 'text', placeholder: '제목', 'aria-label': '제목', list: 'src-titles' });
    const author = h('input.input', { type: 'text', placeholder: '지은이 (없어도 됩니다)', 'aria-label': '지은이' });
    const text = autosize(h('textarea.input.serif', { rows: 4, placeholder: '기억하고 싶은 문장', 'aria-label': '문장', autofocus: !!src }));
    const note = autosize(h('textarea.input', { rows: 2, placeholder: '메모 (없어도 됩니다)', 'aria-label': '메모' }));
    const loc = h('input.input', { type: 'text', placeholder: '쪽수 (없어도 됩니다)', 'aria-label': '쪽수', inputmode: 'numeric' });
    const titles = h('datalist', { id: 'src-titles' }, A.store.list('src').slice(0, 300).map((d) => h('option', { value: d.data.title })));
    const form = h('div.form', src ? h('p.form-src', A.cover(srcId, src, 'mini'), src.title) : [h('label', '종류', type), h('label', '제목', title, titles), h('label', '지은이', author)], h('label', '문장', text), h('label', '메모', note), (src ? src.type : 'book') === 'book' || !src ? h('label', '쪽수', loc) : null);
    if (!src) title.addEventListener('change', () => { const hit = A.store.list('src').find((d) => d.data.title === title.value); if (hit) { type.value = hit.data.type; author.value = hit.data.author || ''; } });
    const m = modal({ title: '하이라이트 더하기', body: form, footer: [h('button.btn', { type: 'button', onclick: () => m.close() }, '취소'), h('button.btn.primary', { type: 'button', onclick: () => {
      const t = text.value.trim();
      if (!t) { toast('문장을 적어 주세요', { error: true }); text.focus(); return; }
      let source;
      if (src) source = Object.assign({ id: srcId }, src);
      else {
        if (!U.normText(title.value)) { toast('제목을 적어 주세요', { error: true }); title.focus(); return; }
        const hit = A.store.list('src').find((d) => d.data.title === U.normText(title.value) && d.data.type === type.value);
        source = hit ? Object.assign({ id: hit.id }, hit.data) : { type: type.value, title: title.value, author: author.value, origin: 'manual' };
      }
      const page = Number(String(loc.value).replace(/[^\d]/g, '')) || 0;
      const r = M.addHighlight(A.store, source, { text: t, note: note.value.trim(), loc: page ? 'Page ' + page : '', pos: page || (M.highlightsOf(A.store, srcId || '').length + 1), created: A.now() }, A.now());
      m.close();
      toast(r.added ? '카드를 더했습니다' : '이미 있는 문장입니다');
      if (!src) A.go(A.href.src(r.srcId));
    } }, '더하기')] });
    if (!src) setTimeout(() => title.focus(), 20);
  }
  A.addManual = addManual;

  // ── 즐겨찾기 · 태그 ──
  A.views.favorites = {
    title: '즐겨찾기',
    render(main) {
      const docs = A.store.list('hl').filter((d) => d.data.fav && !d.data.discarded).sort((a, b) => (b.data.created || 0) - (a.data.created || 0));
      main.appendChild(head('즐겨찾기', null, docs.length ? docs.length + '장' : null));
      main.appendChild(docs.length ? cardList(docs, { showSource: true }) : A.empty('아직 즐겨찾기가 없습니다', '카드의 하트를 누르면 여기에 모입니다.'));
    },
  };
  A.views.tags = {
    title: '태그',
    render(main) {
      const tags = M.tagList(A.store);
      main.appendChild(head('태그', null, tags.length ? tags.length + '개' : null));
      if (!tags.length) { main.appendChild(A.empty('아직 태그가 없습니다', '카드에 태그를 달면 주제별로 모아 볼 수 있습니다.')); return; }
      main.appendChild(h('div.tag-cloud', tags.map((t) => h('span.tag.big',
        h('a', { href: A.href.tag(t.tag) }, '#' + t.tag, h('span.tag-n', String(t.count))),
        ibtn('more', '태그 고치기', (e) => menu(e.currentTarget, [
          { label: '이름 바꾸기', icon: 'edit', run: async () => { const v = await promptBox('태그 이름 바꾸기', t.tag, '새 이름'); if (v && U.normText(v) && U.normText(v) !== t.tag) { const n = M.renameTag(A.store, t.tag, v); toast('카드 ' + n + '장의 태그를 바꿨습니다'); } } },
          { label: '이 태그 없애기', icon: 'trash', danger: true, run: async () => { if (await confirmBox('“#' + t.tag + '” 태그를 카드 ' + t.count + '장에서 뗄까요? 카드는 그대로 남습니다.', '없애기', true)) M.renameTag(A.store, t.tag, ''); } },
        ]))))));
    },
  };
  A.views.tag = {
    title: (r) => '#' + r.params.name,
    render(main, params) {
      const name = params.name.toLowerCase();
      const docs = A.store.list('hl').filter((d) => !d.data.discarded && (d.data.tags || []).some((t) => t.toLowerCase() === name)).sort((a, b) => (b.data.created || 0) - (a.data.created || 0));
      main.appendChild(h('a.crumb', { href: '#/tags' }, icon('left', 14), '태그'));
      main.appendChild(head('#' + params.name, null, docs.length + '장'));
      main.appendChild(docs.length ? cardList(docs, { showSource: true }) : A.empty('이 태그를 단 카드가 없습니다'));
    },
  };

  // ── 검색 ──
  A.views.search = {
    title: '검색',
    render(main, params, query) {
      const q = (query.q || '').trim();
      main.appendChild(head(q ? '“' + q + '” 검색' : '검색'));
      if (!q) { main.appendChild(A.empty('무엇을 찾을까요', '문장 · 메모 · #태그 · 책 제목으로 찾습니다. 낱말을 띄어 쓰면 모두 들어 있는 카드만 나옵니다.')); return; }
      const r = M.search(A.store, q, 300);
      const terms = U.normText(q).toLowerCase().split(' ').filter(Boolean);
      if (r.sources.length) main.appendChild(h('section.block', h('div.block-head', h('h2', '책 · 글'), h('span.block-n', String(r.sources.length))), h('div.grid.tiles', r.sources.slice(0, 12).map(srcTile))));
      main.appendChild(h('section.block', h('div.block-head', h('h2', '카드'), h('span.block-n', String(r.total || 0))),
        r.highlights.length ? cardList(r.highlights, { showSource: true, terms }) : A.empty('찾는 카드가 없습니다', '다른 낱말로 찾아보세요.')));
    },
  };

  // ── 통계 ──
  A.views.stats = {
    title: '통계',
    render(main) {
      const st = A.store, now = A.now();
      const s = M.stats(st, now);
      main.appendChild(head('통계'));
      const tile = (n, label, sub) => h('div.stat-tile', h('b', String(n)), h('span', label), sub ? h('small', sub) : null);
      main.appendChild(h('section.stat-grid',
        tile(s.highlights - s.discarded, '카드', s.discarded ? '버린 카드 ' + s.discarded : null), tile(s.sources, '책 · 글 · 방송', '책 ' + s.byType.book + ' · 글 ' + s.byType.article + ' · 팟캐스트 ' + s.byType.podcast + ' · 영상 ' + s.byType.video),
        tile(s.cards, '퀴즈', s.quizDue ? '오늘 ' + s.quizDue + '개' : null), tile(s.links, '링크', s.boards ? '캔버스 ' + s.boards : null),
        tile(s.streak + '일', '이어서 복습', '모두 ' + s.days + '일'), tile(s.reviews, '복습한 카드', s.quiz ? '퀴즈 정답률 ' + Math.round((s.ok / s.quiz) * 100) + '%' : null),
        tile(s.cards ? Math.round(s.retention * 100) + '%' : '–', '지금 기억하고 있을 가능성', '퀴즈 카드 평균 (추정)'), tile(s.mature, '자리 잡은 퀴즈', '간격 3주 이상')));

      // 지난 18주
      const weeks = 18;
      const today = U.dayKey(now);
      const dow = new Date(U.dayKeyToMs(today)).getDay();
      const startKey = U.addDays(today, -(weeks - 1) * 7 - dow);
      const heat = h('div.heat', { role: 'img', 'aria-label': '지난 ' + weeks + '주 동안 날마다 복습한 카드 수' });
      let max = 1;
      const vals = [];
      for (let i = 0; i < weeks * 7; i++) { const k = U.addDays(startKey, i); const d = st.data('day', k); const n = d && d.ids ? d.ids.length : 0; vals.push([k, n]); if (n > max) max = n; }
      for (const [k, n] of vals) heat.appendChild(h('span.heat-cell' + (k > today ? '.future' : '') + (n ? '.l' + Math.min(4, Math.ceil((n / max) * 4)) : ''), { title: k + ' · ' + n + '장' }));
      main.appendChild(h('section.block', h('div.block-head', h('h2', '날마다 복습한 카드'), h('span.block-n', '지난 ' + weeks + '주')), heat,
        h('div.heat-legend', '적음', h('span.heat-cell'), h('span.heat-cell.l1'), h('span.heat-cell.l2'), h('span.heat-cell.l3'), h('span.heat-cell.l4'), '많음')));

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
      main.appendChild(h('section.block', h('div.block-head', h('h2', '앞으로 2주 동안 돌아올 카드'), h('span.block-n', '진한 색은 퀴즈')),
        h('div.bars', days.map((d, i) => h('div.bar-col', { title: (i === 0 ? '오늘' : i + '일 뒤') + ' · 퀴즈 ' + d.quiz + ' · 읽기 ' + d.hl },
          h('span.bar-n', d.quiz + d.hl ? String(d.quiz + d.hl) : ''), h('div.bar', h('div.bar-hl', { style: { height: (d.hl / top) * 100 + '%' } }), h('div.bar-quiz', { style: { height: (d.quiz / top) * 100 + '%' } })), h('span.bar-label', i === 0 ? '오늘' : (i % 2 ? '' : i + '일')))))));
    },
  };

  // ── 가져오기 · 내보내기 ──
  function reportImport(r, what) {
    toast(what + ': 새 카드 ' + r.added + '장' + (r.sources ? ' · 새 책·글 ' + r.sources + '편' : '') + (r.skipped ? ' · 이미 있던 것 ' + r.skipped + '장' : ''), { ms: 5000 });
  }
  async function importFile(kind) {
    const f = await pickFile(kind === 'csv' ? '.csv,text/csv' : kind === 'clip' ? '.txt,text/plain' : '.json,application/json');
    if (!f) return;
    try {
      const text = await f.text();
      if (kind === 'csv') reportImport(M.applyImport(A.store, I.parseReadwiseCSV(text), A.now(), { low: true }), 'Readwise CSV');
      else if (kind === 'clip') {
        const recs = I.parseClippings(text);
        if (!recs.length) throw new Error('하이라이트를 찾지 못했습니다 — 킨들의 documents/My Clippings.txt 파일이 맞는지 확인하세요');
        reportImport(M.applyImport(A.store, recs, A.now(), { low: true }), 'My Clippings');
      } else { const n = M.fromBackup(A.store, JSON.parse(text)); toast('백업에서 ' + n + '개를 되돌렸습니다'); }
    } catch (e) { toast('가져오지 못했습니다 — ' + ((e && e.message) || e), { error: true, ms: 6000 }); }
  }
  // 킨들 노트북 페이지가 있는 아마존 사이트 (확장 프로그램 manifest 의 목록과 같아야 한다)
  const KINDLE_SITES = [
    ['https://read.amazon.com', '미국 · amazon.com'], ['https://read.amazon.co.jp', '일본 · amazon.co.jp'], ['https://read.amazon.co.uk', '영국 · amazon.co.uk'],
    ['https://read.amazon.ca', '캐나다 · amazon.ca'], ['https://read.amazon.com.au', '호주 · amazon.com.au'], ['https://read.amazon.in', '인도 · amazon.in'],
    ['https://lesen.amazon.de', '독일 · amazon.de'], ['https://lire.amazon.fr', '프랑스 · amazon.fr'], ['https://leer.amazon.es', '스페인 · amazon.es'],
    ['https://leggi.amazon.it', '이탈리아 · amazon.it'], ['https://ler.amazon.com.br', '브라질 · amazon.com.br'], ['https://leer.amazon.com.mx', '멕시코 · amazon.com.mx'],
  ];
  // “킨들에서 열기”가 가는 곳 (이 기기에만 적용 — 고르지 않으면 컴퓨터는 크롬, 전화기는 킨들 앱)
  const KINDLE_OPEN = [['', '알아서 (컴퓨터는 크롬, 전화기는 킨들 앱)'], ['web', '크롬에서 그 책 열기'], ['app', '킨들 앱에서 열기']];
  A.views.import = {
    title: '가져오기 · 내보내기',
    render(main) {
      const st = A.store;
      main.appendChild(head('가져오기 · 내보내기'));
      const stamp = new Date(A.now()).toISOString().slice(0, 10);

      // 킨들
      const kBox = h('div.kindle-state');
      const drawKindle = () => {
        clear(kBox);
        const k = st.meta.get('kindle') || {};
        if (k.state === 'running') {
          const what = k.phase === 'list' || !k.total ? (k.book || '책 목록 읽는 중') : k.done + ' / ' + k.total + '권' + (k.phase === 'deep' ? ' · 서재 전체 확인' : '') + (k.book ? ' · ' + k.book : '');
          kBox.appendChild(h('p.k-run', h('span.spin'), '가져오는 중 — ' + what));
        }
        else if (k.state === 'signin') kBox.appendChild(h('p.k-warn', '아마존에 로그인이 필요합니다. 열린 탭에서 로그인하면 이어서 가져옵니다.'));
        else if (k.state === 'error') kBox.appendChild(h('p.k-warn', '가져오지 못했습니다 — ' + (k.error || '')));
        else if (k.at) {
          kBox.appendChild(h('p.k-ok', '마지막으로 가져온 때: ' + A.ago(k.at) + ' · 책 ' + (k.total || 0) + '권 · 새 카드 ' + (k.added || 0) + '장'));
          // 이번에 책을 어디까지 살폈는지 (책이 적게 왔을 때 까닭을 알 수 있게)
          const lines = [];
          if (k.listed != null) lines.push('아마존 노트북 목록에 올라 있는 책: ' + k.listed + '권');
          if (k.lib && k.lib.n) lines.push('킨들 서재의 책 ' + k.lib.n + '권도 확인 — ' + (k.lib.extra ? '목록에 없던 ' + k.lib.extra + '권에서 밑줄을 더 찾았습니다' : '밑줄이 있는 책은 더 없었습니다') + (k.lib.err ? ' (' + k.lib.err + ')' : ''));
          else if (k.lib && k.lib.err) lines.push('킨들 서재 전체와는 맞춰 보지 못했습니다 (' + k.lib.err + ')');
          if (k.failed) lines.push(k.failed + '권은 읽지 못했습니다 — 다시 누르면 그 책들을 다시 읽습니다');
          if (k.truncated) lines.push('출판사가 내보내기를 막아 둔 문장 ' + k.truncated + '개는 아마존이 가려서 보냅니다');
          if (lines.length) kBox.appendChild(h('ul.k-detail', lines.map((t) => h('li', t))));
        }
      };
      const kStart = (full) => A.ext.runtime.sendMessage({ type: 'kindle:start', full: !!full }, (r) => { void A.ext.runtime.lastError; if (r && r.error) toast(r.error, { error: true }); });
      const kindle = h('section.panel', h('div.panel-head', icon('kindle', 20), h('h2', '킨들 하이라이트')),
        A.ext
          ? [h('p', '아마존에 한 번 로그인해 두면, 킨들에서 밑줄 친 문장과 메모를 책별로 가져옵니다. 이미 가져온 것은 건너뛰고 새 것만 더합니다.'),
            h('div.panel-actions',
              h('button.btn.primary', { type: 'button', onclick: () => kStart(false) }, '킨들에서 가져오기'),
              h('button.btn', { type: 'button', title: '서재의 책을 하나씩 모두 열어 밑줄이 있는지 다시 봅니다 (책이 많으면 몇 분 걸립니다)', onclick: () => kStart(true) }, '서재 전체 다시 확인'),
              h('label.check', h('input', { type: 'checkbox', checked: !!(st.meta.get('kindleAuto')), onchange: (e) => st.meta.set('kindleAuto', e.target.checked ? true : null) }), '하루에 한 번 저절로 가져오기')),
            h('label.k-site', '킨들 책을 사는 아마존',
              h('select.input', { 'aria-label': '킨들 책을 사는 아마존', onchange: (e) => st.meta.set('kindleBase', e.target.value === KINDLE_SITES[0][0] ? null : e.target.value) },
                KINDLE_SITES.map(([v, label]) => h('option', { value: v, selected: v === (st.meta.get('kindleBase') || KINDLE_SITES[0][0]) }, label)))),
            kBox,
            h('details.k-help', h('summary', '책이 생각보다 적게 왔나요?'),
              h('ul',
                h('li', '아마존 노트북에는 ', h('b', '밑줄이나 메모가 있는 책만'), ' 나옵니다 (산 책 전부가 아닙니다). 처음 가져올 때와 “서재 전체 다시 확인”을 누를 때는 서재의 책을 하나씩 모두 열어 보고 그 결과를 위에 적어 둡니다.'),
                h('li', '킨들 스토어에서 사지 않고 ', h('b', '직접 넣은 책'), '(USB · calibre · 보내기)의 밑줄은 아마존 노트북에 올라가지 않습니다. 킨들 기기를 USB 로 연결해 documents/My Clippings.txt 를 아래 “파일에서 가져오기”에 넣으면 그 책들까지 옵니다.'),
                h('li', '책을 다른 나라 아마존에서 샀다면 위의 “킨들 책을 사는 아마존”을 바꾼 뒤 다시 가져오세요.')))]
          : [h('p', '크롬 확장 프로그램 “밑줄”을 깔면, 아마존에 한 번 로그인해 두는 것만으로 킨들 하이라이트를 저절로 가져옵니다. 확장 프로그램의 단추 → “킨들에서 가져오기”.'),
            h('p.hint', '확장 프로그램 없이 옮기려면: 킨들 기기를 USB 로 연결해 documents/My Clippings.txt 파일을 아래에서 고르세요.')],
        h('label.k-site', '“킨들에서 열기”를 누르면',
          h('select.input', { 'aria-label': '킨들 책 여는 곳', onchange: (e) => st.meta.set('kindleOpen', e.target.value || null) },
            KINDLE_OPEN.map(([v, label]) => h('option', { value: v, selected: v === (st.meta.get('kindleOpen') || '') }, label)))),
        h('p.hint', '새 맥용 킨들 앱은 링크를 받아도 앱만 뜨고 책은 열어 주지 않습니다. 그래서 컴퓨터에서는 크롬의 새 탭에서 그 책을 바로 엽니다 (아마존에 로그인되어 있어야 합니다). 아이폰의 킨들 앱은 밑줄 친 자리까지 엽니다.'),
        h('p.hint', '아마존이 웹에서 열어 주지 않는 책도 있습니다 (“Kindle App Is Required”라고 나오고 서재로 돌아가는 단추만 있는 책). 확장 프로그램이 그 화면을 알아채서, 그 뒤로는 그런 책을 곧바로 킨들 앱으로 넘기고 책 제목을 복사해 둡니다 — 맥에서는 앱의 검색 칸에 붙여 넣어 찾으면 됩니다.'));
      main.appendChild(kindle);
      drawKindle();

      main.appendChild(h('section.panel', h('div.panel-head', icon('import', 20), h('h2', '파일에서 가져오기')),
        h('div.import-rows',
          h('div.import-row', h('div', h('b', 'Readwise 에서 옮겨 오기'), h('span', 'Readwise 의 Export → CSV 로 받은 파일. 책·글·팟캐스트·영상과 메모·태그가 그대로 옵니다.')), h('button.btn', { type: 'button', onclick: () => importFile('csv') }, 'CSV 고르기')),
          h('div.import-row', h('div', h('b', '킨들 My Clippings.txt'), h('span', '킨들 기기 안의 documents/My Clippings.txt. 개인 문서(PDF 등)의 하이라이트도 들어 있습니다.')), h('button.btn', { type: 'button', onclick: () => importFile('clip') }, 'txt 고르기')),
          h('div.import-row', h('div', h('b', '밑줄 백업 되돌리기'), h('span', '아래 “백업” 으로 받은 JSON 파일. 더 나중에 고친 것만 덮습니다.')), h('button.btn', { type: 'button', onclick: () => importFile('json') }, 'JSON 고르기')),
          h('div.import-row', h('div', h('b', '직접 적어 넣기'), h('span', '종이책이나 강의에서 건진 문장을 손으로 더합니다.')), h('button.btn', { type: 'button', onclick: () => addManual(null, null) }, '하이라이트 더하기')))));

      main.appendChild(h('section.panel', h('div.panel-head', icon('article', 20), h('h2', '글 · 팟캐스트 · 유튜브')),
        h('ul.plain',
          h('li', h('b', '글 (뉴욕타임스 · 월스트리트저널 · Medium · Substack 등 어느 사이트든)'), ' — 확장 프로그램을 깐 뒤 문장을 끌어서 고르면 나오는 “밑줄” 단추를 누르세요.'),
          h('li', h('b', '유튜브 · 팟캐스트'), ' — 영상·방송 위의 “시작” 단추를 누르면 “끝” 단추로 바뀝니다. 끝을 누르면 그 사이의 자막(전사)이 카드가 되고, 소리는 MP3 로 저장되어 서버에 올라갑니다.'))));

      main.appendChild(h('section.panel', h('div.panel-head', icon('export', 20), h('h2', '내보내기')),
        h('div.import-rows',
          h('div.import-row', h('div', h('b', '마크다운'), h('span', '책별로 문장·메모·태그·링크를 적은 글 파일. 옵시디언 같은 노트 앱에 넣을 수 있습니다.')), h('button.btn', { type: 'button', onclick: () => download('mitjul-' + stamp + '.md', M.toMarkdown(st), 'text/markdown;charset=utf-8') }, '.md 받기')),
          h('div.import-row', h('div', h('b', 'CSV'), h('span', 'Readwise 와 같은 열 이름의 표. 엑셀에서 열 수 있습니다.')), h('button.btn', { type: 'button', onclick: () => download('mitjul-' + stamp + '.csv', '\ufeff' + M.toCSVText(st), 'text/csv;charset=utf-8') }, '.csv 받기')),
          h('div.import-row', h('div', h('b', '백업'), h('span', '카드·퀴즈·복습 기록·링크·캔버스까지 모두 담은 파일. (소리 파일은 빼고)')), h('button.btn', { type: 'button', onclick: () => download('mitjul-backup-' + stamp + '.json', JSON.stringify(M.toBackup(st)), 'application/json') }, '.json 받기')))));
      A.views.import.onSync = drawKindle;
      const off = st.onChange((msg) => { if (msg.meta && msg.meta.includes('kindle')) drawKindle(); });
      return off;
    },
  };

  // ── 설치하기 (웹 사이트 · 크롬 확장 프로그램 · 아이폰) ──
  A.views.install = {
    title: '설치하기',
    render(main) {
      const cfg = root.MITJUL_CONFIG || {};
      const site = U.webUrl(cfg.appUrl) ? String(cfg.appUrl).replace(/\/+$/, '') + '/' : '';
      main.appendChild(head('설치하기', null, '웹 사이트 · 크롬 확장 프로그램 · 아이폰이 같은 계정으로 서로 맞춰집니다'));
      const copy = (text) => h('button.btn.small.copy-addr', { type: 'button', title: text + ' 복사', onclick: async () => {
        try { await navigator.clipboard.writeText(text); toast('복사했습니다 — 주소창에 붙여 넣고 Enter 를 누르세요'); }
        catch (e) { toast('복사하지 못했습니다 — 주소창에 직접 입력해 주세요', { error: true }); }
      } }, icon('copy', 14), '주소 복사');
      const step = (...kids) => h('li', kids);

      // ① 크롬 확장 프로그램
      const ext = h('section#install-ext.panel', h('div.panel-head', icon('down', 20), h('h2', '크롬 확장 프로그램')),
        h('p', '킨들 하이라이트를 한 번에 가져오고, 신문 기사 · 블로그 글에 밑줄을 긋고, 유튜브 · 팟캐스트의 구간을 자막과 소리(MP3)로 저장합니다. 크롬 · 엣지 · 브레이브 · 웨일 같은 크롬 계열 브라우저(컴퓨터)에서 씁니다.'));
      const ver = h('span.dl-meta', 'v' + A.version);
      if (A.ext) {
        ext.appendChild(h('p.dl-row', h('span.dl-ok', icon('check', 15), '이 브라우저에 설치되어 있습니다'), h('span.dl-meta', 'v' + A.ext.runtime.getManifest().version),
          site ? h('a.linkish', { href: site + '#/install', target: '_blank', rel: 'noopener' }, '최신 버전 확인') : null));
      } else {
        // 누르면 내려받기가 시작되고, 바로 아래의 설치 순서를 눈에 띄게 해 준다 (받은 다음에 무엇을 할지 헤매지 않게)
        const guide = () => {
          const steps = main.querySelector('#install-steps');
          if (!steps) return;
          steps.classList.add('lit');
          steps.scrollIntoView({ block: 'center', behavior: 'smooth' });
          toast('내려받기를 시작했습니다 — 아래 순서대로 크롬에 설치하세요', { ms: 6000 });
        };
        ext.appendChild(h('p.dl-row', h('a#ext-download.btn.primary.big', { href: 'download/mitjul-extension.zip', download: 'mitjul-extension.zip', onclick: guide }, icon('down', 16), '확장 프로그램 내려받기'), ver));
        // 올려 둔 묶음의 버전 · 날짜 · 크기 (이 컴퓨터에서 띄운 개발용 서버에는 없다 → 조용히 넘어간다)
        fetch('download/version.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((v) => {
          if (v && typeof v.version === 'string') ver.textContent = 'v' + v.version + (v.date ? ' · ' + String(v.date) : '') + (v.bytes ? ' · ' + (Number(v.bytes) / 1048576).toFixed(1) + ' MB' : '');
        }).catch(() => {});
      }
      ext.appendChild(h('h3.steps-head', '크롬에 설치하는 법'));
      ext.appendChild(h('ol#install-steps.steps',
        step('내려받은 ', h('b', 'mitjul-extension.zip'), ' 을 더블클릭해 압축을 풉니다. ', h('b', 'mitjul-extension'), ' 폴더가 생깁니다. 이 폴더를 지우면 확장 프로그램도 사라지니, 문서 폴더처럼 계속 둘 곳으로 옮겨 두세요.'),
        step('크롬 주소창에 ', h('code', 'chrome://extensions'), ' 를 넣고 Enter 를 누릅니다. ', copy('chrome://extensions'), h('span.step-note', ' (엣지는 edge://extensions · 웨일은 whale://extensions)')),
        step('오른쪽 위의 ', h('b', '개발자 모드'), ' 스위치를 켭니다.'),
        step('왼쪽 위에 나타난 ', h('b', '압축해제된 확장 프로그램을 로드합니다'), ' 를 누르고, 1번에서 만든 ', h('b', 'mitjul-extension'), ' 폴더를 고릅니다.'),
        step('주소창 오른쪽의 퍼즐 모양 단추를 누르고 ', h('b', '밑줄'), ' 옆의 핀을 누르면, 도구 모음에 밑줄 단추가 고정됩니다.'),
        step('밑줄 단추 → ', h('b', '밑줄 열기'), ' → 설정 › 계정에서 이 사이트와 ', h('b', '같은 이메일'), '로 로그인합니다. 이제 확장 프로그램으로 모은 카드가 이 사이트와 아이폰에서도 보입니다.')));
      ext.appendChild(h('p.hint', '크롬이 “개발자 모드 확장 프로그램을 사용 중지하세요” 라고 물으면 그대로 두면 됩니다 — 크롬 웹 스토어에 올리기 전이라 나오는 안내입니다.'));
      ext.appendChild(h('h3.steps-head', '새 버전으로 바꾸는 법'));
      ext.appendChild(h('ol.steps',
        step('새 zip 을 내려받아 압축을 풉니다.'),
        step('전에 쓰던 ', h('b', 'mitjul-extension'), ' 폴더의 내용을 새 폴더의 내용으로 바꿉니다 (폴더의 자리와 이름은 그대로).'),
        step(h('code', 'chrome://extensions'), ' 에서 밑줄 카드의 새로 고침(↻)을 누르고, 열어 둔 탭을 새로 고칩니다. 카드와 로그인은 그대로 남습니다.')));
      main.appendChild(ext);

      // ② 웹 사이트
      main.appendChild(h('section#install-web.panel', h('div.panel-head', icon('user', 20), h('h2', '웹 사이트에서 쓰기')),
        h('ol.steps',
          step(h('a.linkish', { href: '#/settings' }, '설정 › 계정'), ' 에서 이메일과 비밀번호로 가입합니다.'),
          step('받은 편지함의 확인 메일에서 링크를 누르면 가입이 끝납니다 (메일이 보이지 않으면 스팸함도 살펴 주세요).'),
          step('로그인하면 이 브라우저의 카드가 서버에 올라가고, 다른 기기에서 같은 계정으로 로그인하면 같은 카드가 보입니다.')),
        site && !A.ext ? null : site ? h('p.hint', '웹 사이트 주소: ', h('a.linkish', { href: site, target: '_blank', rel: 'noopener' }, site)) : null));

      // ③ 아이폰
      main.appendChild(h('section#install-ios.panel', h('div.panel-head', icon('cards', 20), h('h2', '아이폰')),
        h('p', '아이폰 앱은 앱 스토어 등록을 준비하고 있습니다. 그동안은 아이폰의 사파리에서 이 사이트를 열고, 공유 단추 → ', h('b', '홈 화면에 추가'), ' 를 누르면 앱처럼 열어 복습할 수 있습니다.'),
        h('p.hint', '아이폰에서도 같은 이메일로 로그인하면 컴퓨터에서 모은 카드가 그대로 보입니다.')));
    },
  };

  // ── 설정 ──
  A.views.settings = {
    title: '설정',
    render(main) {
      const st = A.store;
      const set = M.settings(st);
      main.appendChild(head('설정'));
      const acctBox = A.account.panel();
      main.appendChild(acctBox);
      A.views.settings.onSync = () => acctBox._refresh();
      const num = (key, min, max) => h('input.input.num', { type: 'number', min, max, value: set[key], 'aria-label': key, onchange: (e) => { const v = Math.max(min, Math.min(max, Math.round(Number(e.target.value) || min))); e.target.value = v; M.setSetting(st, { [key]: v }); } });
      const share = h('input', { type: 'range', min: 0, max: 100, step: 10, value: Math.round(set.newShare * 100), 'aria-label': '새 카드 비율', oninput: (e) => { shareLabel.textContent = e.target.value + '%'; }, onchange: (e) => M.setSetting(st, { newShare: Number(e.target.value) / 100 }) });
      const shareLabel = h('span.range-val', Math.round(set.newShare * 100) + '%');
      main.appendChild(h('section.panel', h('div.panel-head', icon('cards', 20), h('h2', '복습')),
        h('div.form.rows',
          h('label', h('span', '하루에 볼 카드', h('small', '오늘의 복습에 나오는 카드 수 (퀴즈 포함)')), num('perDay', 1, 100)),
          h('label', h('span', '하루 퀴즈 한도', h('small', '때가 된 퀴즈가 많아도 하루에 이만큼만')), num('maxQuiz', 1, 200)),
          h('label', h('span', '새 카드 비율', h('small', '나머지는 전에 본 카드를 잊을 만할 때 다시')), h('span.range', share, shareLabel)),
          h('label', h('span', '이름', h('small', '홈 화면 인사에 씁니다')), h('input.input', { type: 'text', value: set.name || '', placeholder: '(없음)', 'aria-label': '이름', onchange: (e) => M.setSetting(st, { name: U.normText(e.target.value) }) })))));

      // 알림 (확장 프로그램의 단추 숫자·알림, 아이폰 앱의 알림이 이 값을 따른다)
      main.appendChild(h('section.panel', h('div.panel-head', icon('clock', 20), h('h2', '복습 알림')),
        h('div.form.rows',
          h('label', h('span', '오늘의 복습 알리기', h('small', '크롬 확장 프로그램은 단추에 남은 카드 수를 보여 주고 하루 한 번 알립니다. 아이폰 앱도 이 설정을 따릅니다')),
            h('input.switch', { type: 'checkbox', checked: set.remind !== false, 'aria-label': '오늘의 복습 알리기', onchange: (e) => M.setSetting(st, { remind: e.target.checked }) })),
          h('label', h('span', '알리는 시각', h('small', '아직 복습을 시작하지 않은 날에만')),
            h('input.input.num', { type: 'time', value: /^\d\d:\d\d$/.test(set.remindAt || '') ? set.remindAt : '08:00', 'aria-label': '알리는 시각', onchange: (e) => { if (/^\d\d:\d\d$/.test(e.target.value)) M.setSetting(st, { remindAt: e.target.value }); } })))));

      const samples = st.list('src').filter((d) => d.data.origin === 'sample').length;
      main.appendChild(h('section.panel', h('div.panel-head', icon('settings', 20), h('h2', '이 기기의 데이터')),
        h('div.import-rows',
          samples ? h('div.import-row', h('div', h('b', '예시 카드 지우기'), h('span', '둘러보기로 넣은 예시 ' + samples + '편과 그 카드를 지웁니다.')), h('button.btn', { type: 'button', onclick: () => { const n = A.removeSample(); toast('예시 ' + n + '편을 지웠습니다'); } }, '예시 지우기')) : null,
          h('div.import-row', h('div', h('b', '이 기기의 데이터 모두 지우기'), h('span', '이 브라우저에 저장된 카드와 로그인 정보를 지웁니다. 서버에 올라간 것은 그대로이고, 다시 로그인하면 내려받습니다.')),
            h('button.btn.danger', { type: 'button', onclick: async () => {
              const dirty = st.dirtyDocs().length, aud = A.account ? A.account.localAudio() : 0;
              if (!(await confirmBox('이 기기의 밑줄 데이터를 모두 지울까요?' + (dirty ? ' 아직 서버에 올리지 않은 변경 ' + dirty + '개는 영영 사라집니다.' : '') + (aud ? ' 이 기기에만 있는 소리 ' + aud + '개도 함께 사라집니다.' : '') + (A.signedIn() ? ' 이 기기에서는 로그아웃됩니다.' : ' 로그인하지 않은 상태라서 어디에도 남지 않습니다.'), '모두 지우기', true))) return;
              // 다른 탭 · 배경 일꾼이 맞추는 중이면 끝나기를 기다린다 (비운 저장소에 "여기까지 받았다"는 표시가 되살아나 카드를 다시 받지 못하게 되지 않게)
              await A.lock(async () => {
                if (A.signedIn()) await A.client.signOut().catch(() => {});
                await st.wipe();
              });
              toast('지웠습니다'); A.go('#/');
            } }, '모두 지우기')))));
      main.appendChild(h('p.about', '밑줄 ' + A.version + ' · 카드 ' + st.list('hl').length + '장 · ' + (A.ext ? '확장 프로그램 안에서 실행 중' : '웹에서 실행 중')));
      main.appendChild(h('p.about', h('a.linkish', { href: 'privacy.html', target: '_blank', rel: 'noopener' }, '개인정보 안내')));
      return () => { A.views.settings.onSync = null; };
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
