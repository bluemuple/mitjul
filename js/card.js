/*
 * 밑줄 – 하이라이트 카드: 카드 한 장 · 상세 창 · 태그 · 링크 고르기 · 소리 재생
 */
(function (root) {
  'use strict';
  const Mitjul = root.Mitjul;
  const { h, clear, icon, ibtn, toast, modal, menu, confirmBox, autosize, copyText } = Mitjul.ui;
  const U = Mitjul.util, M = Mitjul.model, S = Mitjul.srs, Supa = Mitjul.supa;
  const A = Mitjul.app;

  const snippet = (text, n) => { const t = U.normText(text); return t.length > (n || 60) ? t.slice(0, n || 60).trimEnd() + '…' : t; };
  A.snippet = snippet;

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
      const say = [k.forced ? '아마존이 이 책을 웹에서 열어 주지 않아 킨들 앱으로 넘겼습니다.' : '킨들 앱으로 넘겼습니다.'];
      if (search) say.push(copied ? '책 제목을 복사했으니 앱의 검색 칸에 붙여 넣으세요 (⌘V).' : '앱의 검색 칸에서 책 제목으로 찾으세요.');
      if (search && loc) say.push('밑줄 친 자리: ' + loc);
      toast(say.join(' '), { ms: 12000, action: { label: '크롬에서 열어 보기', run: () => { openKindle(srcId, hl, { web: true }); } } });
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
    const btn = h('button.audio-btn', { type: 'button', title: '듣기', 'aria-label': '듣기' }, icon('play', 16));
    const bar = h('div.audio-bar', h('div.audio-fill'));
    const time = h('span.audio-time', media.dur ? '0:00 / ' + U.fmtClock(Math.round(media.dur)) : (media.end > media.start ? U.fmtClock(Math.round(media.end - media.start)) : ''));
    const rate = h('button.audio-rate', { type: 'button', title: '빠르기' }, '1×');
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
        if (!blob) { toast(media.audio === 'local' ? '이 소리는 아직 녹음한 기기에만 있습니다 — 그 기기에서 서버와 맞추면 여기서도 들을 수 있어요' : '이 카드에는 소리가 없습니다', { error: true }); return null; }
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
      } catch (e) { toast('소리를 불러오지 못했습니다 — ' + ((e && e.message) || e), { error: true }); return null; }
      finally { loading = false; el.classList.remove('loading'); }
    }
    btn.addEventListener('click', async () => {
      const a = await ensure();
      if (!a) return;
      if (a.paused) { if (playing && playing !== stop) playing(); playing = stop; a.play().catch((e) => toast('재생하지 못했습니다 — ' + e.message, { error: true })); }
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
        wrap.appendChild(h('span.tag', h('a', { href: A.href.tag(t), title: '이 태그의 카드 모두 보기' }, '#' + t),
          h('button.tag-x', { type: 'button', title: '태그 떼기', 'aria-label': t + ' 태그 떼기', onclick: () => { M.updateHighlight(A.store, id, { tags: (A.store.data('hl', id).tags || []).filter((x) => x !== t) }); draw(); if (o.onChange) o.onChange(); } }, icon('x', 11))));
      }
      const listId = 'tags-' + id;
      const input = h('input.tag-input', { type: 'text', placeholder: (hl.tags || []).length ? '+ 태그' : '+ 태그 달기', list: listId, 'aria-label': '태그 더하기', size: 8 });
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
      const label = dir === 'both' ? '서로 링크' : dir === 'out' ? '링크' : '백링크';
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
    const input = h('input.input', { type: 'search', placeholder: '링크할 카드를 찾으세요 — 문장 · 메모 · #태그 · 책 제목', autofocus: true, 'aria-label': '링크할 카드 찾기' });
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
      if (!docs.length) { list.appendChild(h('div.pick-empty', q ? '찾는 카드가 없습니다' : '링크할 카드가 아직 없습니다')); return; }
      for (const d of docs) {
        const src = A.store.data('src', d.data.src) || {};
        const linked = ln.out.includes(d.id);
        const back = ln.in.includes(d.id);
        list.appendChild(h('button.pick-row' + (linked ? '.linked' : ''), { type: 'button', onclick: () => {
          if (linked) { M.unlink(A.store, fromId, d.id); toast('링크를 풀었습니다'); }
          else { M.link(A.store, fromId, d.id, A.now()); toast('링크했습니다 — 그 카드에는 백링크가 생깁니다'); }
          m.close();
        } },
          A.cover(d.data.src, src, 'mini'),
          h('span.pick-main', h('span.pick-text', marked(snippet(d.data.text || d.data.note, 150), q ? U.normText(q).toLowerCase().split(' ') : null)), h('span.pick-src', src.title || '')),
          linked ? h('span.pick-state', '링크됨 · 누르면 풀기') : (back ? h('span.pick-state', '← 백링크 있음') : icon('link', 15))));
      }
    };
    input.addEventListener('input', U.debounce(draw, 80));
    const m = modal({ title: '카드 링크', cls: 'picker', body: [h('p.pick-from', '“' + snippet(from.text || from.note, 90) + '” 에서 →'), input, list], onClose: () => { if (onDone) onDone(); } });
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
      box.appendChild(h('div.note' + (hl.note ? '' : '.blank'), { role: 'button', tabindex: '0', title: '메모 고치기', onclick: edit, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); edit(); } } }, icon('note', 14), h('span.note-text', hl.note || '메모를 적어 보세요')));
    };
    function edit() {
      const hl = A.store.data('hl', id);
      if (!hl) return;
      clear(box);
      const ta = autosize(h('textarea.note-edit', { rows: 2, placeholder: '이 문장에서 떠오른 생각 · 써먹을 곳', 'aria-label': '메모' }, hl.note || ''));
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
      box.appendChild(h('div.note-hint', '⌘↩ 저장 · Esc 취소'));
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
    if (hl.discarded) return '버린 카드 — 복습에 나오지 않습니다';
    const cards = M.cardsOf(st, id);
    const end = U.endOfDay(A.now());
    if (cards.length) {
      let next = Infinity;
      for (const c of cards) { const rv = st.data('rv', c.id); if (rv && rv.due < next) next = rv.due; }
      if (next === Infinity) return '퀴즈 ' + cards.length + '개';
      return '퀴즈 ' + cards.length + '개 · ' + (next <= end ? '오늘 복습' : '다음 퀴즈 ' + U.fmtInterval(Math.ceil((next - end) / U.DAY)));
    }
    if (M.srcFactor(st, hl.src) === 0) return '이 책은 복습에 나오지 않게 해 두었습니다';
    const rv = st.data('rv', id);
    if (!rv || !(rv.reps > 0)) return rv && rv.due > end ? '내일 다시 보기로 함' : '아직 복습 전';
    return (rv.due <= end ? '오늘 복습' : '다음 복습 ' + U.fmtInterval(Math.ceil((rv.due - end) / U.DAY))) + ' · ' + rv.reps + '번 봄';
  }
  A.dueLine = dueLine;

  function cardMenu(anchor, id, opts) {
    const o = opts || {};
    const hl = A.store.data('hl', id);
    if (!hl) return;
    const src = A.store.data('src', hl.src) || {};
    const url = openUrl(hl, src);
    menu(anchor, [
      { label: '문장 복사', icon: 'copy', run: async () => { const ok = await copyText(hl.text + (src.title ? '\n\n— ' + src.title + (src.author ? ', ' + src.author : '') : '')); toast(ok ? '복사했습니다' : '복사하지 못했습니다', { error: !ok }); } },
      url ? (src.asin && !hl.url && !src.url
        ? { label: '킨들에서 열기', icon: 'external', run: () => { openKindle(hl.src, hl); } }
        : { label: hl.media ? '그 장면 열기' : '원문 열기', icon: 'external', run: () => openLink(url) }) : null,
      { label: '문장 고치기', icon: 'edit', run: () => editText(id, o.onChange) },
      o.inModal ? null : { label: '카드 크게 보기', icon: 'eye', run: () => A.go(A.href.card(id)) },
      { sep: true },
      hl.discarded ? { label: '되살리기', icon: 'undo', run: () => { M.setDiscarded(A.store, id, false); toast('되살렸습니다'); if (o.onChange) o.onChange(); } }
        : { label: '버리기 (복습에서 빼기)', icon: 'x', run: () => { M.setDiscarded(A.store, id, true); toast('버렸습니다 — 복습에 나오지 않습니다', { action: { label: '되돌리기', run: () => M.setDiscarded(A.store, id, false) } }); if (o.onChange) o.onChange(); } },
      { label: '완전히 지우기', icon: 'trash', danger: true, run: async () => {
        if (!(await confirmBox('이 카드를 완전히 지울까요? 퀴즈와 링크도 함께 사라지고, 되돌릴 수 없습니다.', '지우기', true))) return;
        M.deleteHighlight(A.store, id);
        toast('지웠습니다');
        if (o.onDelete) o.onDelete(); else if (o.onChange) o.onChange();
      } },
    ]);
  }

  function editText(id, onChange) {
    const hl = A.store.data('hl', id);
    if (!hl) return;
    const ta = autosize(h('textarea.input.serif', { rows: 6, autofocus: true, 'aria-label': '문장' }, hl.text));
    const m = modal({
      title: '문장 고치기', body: [ta, h('p.hint', '오타를 고치거나 앞뒤를 다듬을 때 씁니다. 빈칸 퀴즈가 있으면 빈칸 자리도 따라갑니다.')],
      footer: [h('button.btn', { type: 'button', onclick: () => m.close() }, '취소'), h('button.btn.primary', { type: 'button', onclick: () => {
        const v = ta.value.replace(/\r\n?/g, '\n').trim();
        if (!v) { toast('문장이 비어 있습니다', { error: true }); return; }
        M.updateHighlight(A.store, id, { text: v });
        m.close();
        if (onChange) onChange();
      } }, '저장')],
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
    const el = h('article.card.hl' + (hl.discarded ? '.discarded' : '') + (o.focus ? '.focus' : '') + (hl.color ? '.c-' + hl.color : ''), { dataset: { id }, tabindex: '0', 'aria-label': '하이라이트 카드' });
    if (o.showSource) {
      el.appendChild(h('a.card-src', { href: A.href.src(hl.src), onclick: (e) => e.stopPropagation() }, A.cover(hl.src, src, 'mini'), h('span.card-src-title', src.title || '제목 없음'), src.author ? h('span.card-src-author', src.author) : null));
    }
    if (hl.text) el.appendChild(h('div.card-text.serif', marked(hl.text, o.terms)));
    else if (hl.media && !hl.note) el.appendChild(h('div.card-text.no-text', '받아 적은 글이 없는 구간입니다 — 들어 보고 ⋯ › 문장 고치기 로 적어 넣을 수 있어요'));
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
      h('span.card-meta', meta.join(' · '), quiz ? h('span.pill.quiz', { title: A.dueLine(id) }, icon('master', 11), '퀴즈 ' + quiz) : null, hl.discarded ? h('span.pill.off', '버림') : null),
      h('span.card-actions',
        ibtn('heart', hl.fav ? '즐겨찾기에서 빼기' : '즐겨찾기', () => M.toggleFav(st, id), hl.fav ? 'on fav' : 'fav'),
        ibtn('note', hl.note ? '메모 고치기' : '메모 쓰기', () => { const nb = el.querySelector('.note-box'); if (nb && nb._edit) nb._edit(); }),
        ibtn('tag', '태그', () => {
          let te = el.querySelector('.tags');
          if (!te) { te = tagEditor(id, { focus: true }); (el.querySelector('.links') || foot).before(te); }
          else { const inp = te.querySelector('.tag-input'); if (inp) inp.focus(); }
        }),
        ibtn('link', '다른 카드에 링크', () => linkPicker(id)),
        ibtn('master', quiz ? 'Master — 퀴즈 고치기' : 'Master — 퀴즈로 만들기', () => A.masterDialog(id), quiz ? 'on' : ''),
        ibtn('more', '더 보기', (e) => cardMenu(e.currentTarget, id, { onChange: o.onChange }))));
    el.appendChild(foot);
    const open = () => A.go(A.href.card(id));
    el.addEventListener('click', (e) => { if (root.getSelection && String(root.getSelection()).length) return; if (e.target.closest('a,button,input,textarea')) return; open(); });
    el.addEventListener('keydown', (e) => { if (e.target === el && e.key === 'Enter') open(); });
    return el;
  }
  A.cardEl = cardEl;

  // ── 카드 상세 창 ──
  /** 서로 이어진 카드 목록 한 줄 */
  function relRow(other, dir, onUnlink) {
    const o = A.store.data('hl', other);
    if (!o) return null;
    const src = A.store.data('src', o.src) || {};
    const label = { out: '링크', in: '백링크', both: '서로 링크', canvas: '캔버스에서 붙어 있음' }[dir];
    return h('div.rel-row',
      h('a.rel-main', { href: A.href.card(other), title: '이 카드로 가기' },
        h('span.rel-dir.' + dir, { title: label }, dir === 'both' ? '↔' : dir === 'out' ? '→' : dir === 'in' ? '←' : '◍'),
        h('span.rel-body', h('span.rel-text.serif', snippet(o.text || o.note, 130)), h('span.rel-src', (src.title || '') + ' · ' + label))),
      onUnlink ? ibtn('x', '링크 풀기', onUnlink) : null);
  }

  function openCardModal(id, opts) {
    const o = opts || {};
    const st = A.store;
    if (!st.data('hl', id)) { toast('그 카드는 지워졌습니다', { error: true }); return null; }
    const body = h('div.detail');
    const foot = h('div.detail-foot');
    let disposer = null;
    const draw = () => {
      const hl = st.data('hl', id);
      if (!hl) { m.close(); return; }
      const src = st.data('src', hl.src) || { title: '', type: 'book' };
      if (disposer) { disposer(); disposer = null; }
      clear(body);
      body.appendChild(h('a.detail-src', { href: A.href.src(hl.src), title: '이 ' + (M.TYPES[src.type] || M.TYPES.book).label + '의 카드 모두 보기' }, A.cover(hl.src, src, 'small'),
        h('span.detail-src-text', h('span.detail-title', src.title || '제목 없음'), h('span.detail-author', [src.author, A.locText(hl), hl.created ? U.fmtDate(hl.created) : ''].filter(Boolean).join(' · ')))));
      if (hl.text) body.appendChild(h('blockquote.detail-text.serif', hl.text));
      else if (hl.media && !hl.note) body.appendChild(h('blockquote.detail-text.no-text', '받아 적은 글이 없는 구간입니다 — 들어 보고 ⋯ › 문장 고치기 로 적어 넣을 수 있어요'));
      if (hl.media && hl.media.audio) { const p = audioPlayer(id, hl); disposer = p._dispose; body.appendChild(p); }
      body.appendChild(noteBlock(id, { always: true, onChange: draw }));
      body.appendChild(tagEditor(id, { cls: 'detail-tags', onChange: () => {} }));

      // 링크 · 백링크 · 캔버스
      const ln = M.linksOf(st, id);
      const both = new Set(ln.out.filter((x) => ln.in.includes(x)));
      const rel = h('section.detail-sec', h('div.sec-head', h('h3', '이어진 카드'), h('button.btn.small', { type: 'button', onclick: () => linkPicker(id, draw) }, icon('link', 14), '링크 걸기')));
      const rows = [];
      for (const x of ln.out) rows.push(relRow(x, both.has(x) ? 'both' : 'out', () => { M.unlink(st, id, x); draw(); }));
      for (const x of ln.in) if (!both.has(x)) rows.push(relRow(x, 'in'));
      const linked = new Set(ln.out.concat(ln.in));
      for (const x of M.canvasNeighbors(st, id)) if (!linked.has(x)) rows.push(relRow(x, 'canvas'));
      const real = rows.filter(Boolean);
      if (real.length) rel.appendChild(h('div.rel-list', real));
      else rel.appendChild(h('p.sec-empty', '아직 이어진 카드가 없습니다. 링크를 걸면 그 카드에는 백링크가 생겨서, 서로 오갈 수 있습니다.'));
      const boards = M.boardsOf(st, id);
      if (boards.length) rel.appendChild(h('div.rel-boards', '캔버스: ', boards.map((b) => h('a.board-chip', { href: A.href.canvas(b.id) }, icon('canvas', 13), b.title || '캔버스'))));
      body.appendChild(rel);

      // 퀴즈
      const cards = M.cardsOf(st, id);
      const quiz = h('section.detail-sec', h('div.sec-head', h('h3', 'Master 퀴즈'), h('button.btn.small', { type: 'button', onclick: () => A.masterDialog(id, { onDone: draw }) }, icon('master', 14), cards.length ? '고치기 · 더 만들기' : '퀴즈로 만들기')));
      if (cards.length) {
        const end = U.endOfDay(A.now());
        quiz.appendChild(h('div.quiz-list', cards.map((c) => {
          const rv = st.data('rv', c.id);
          const when = rv ? (rv.due <= end ? '오늘' : U.fmtInterval(Math.ceil((rv.due - end) / U.DAY))) : '';
          const main = c.data.type === 'cloze'
            ? h('span.quiz-main.serif', M.clozeParts(c.data.text || hl.text, c.data.ranges).map((p) => (p.hide ? h('span.blank.shown', p.t) : p.t)))
            : h('span.quiz-main', h('b', 'Q. '), c.data.q, h('br'), h('b', 'A. '), c.data.a);
          return h('div.quiz-row', h('span.quiz-kind', c.data.type === 'cloze' ? '빈칸' : '질문'), main, h('span.quiz-when', when),
            ibtn('trash', '이 퀴즈 지우기', async () => { if (await confirmBox('이 퀴즈를 지울까요?', '지우기', true)) { M.deleteCard(st, c.id); draw(); } }));
        })));
      } else quiz.appendChild(h('p.sec-empty', '낱말을 가려 빈칸 퀴즈로 만들거나, 질문과 답을 적어 두면 잊을 만할 때 다시 물어봅니다.'));
      body.appendChild(quiz);
      body.appendChild(h('p.detail-due', icon('clock', 14), dueLine(id)));

      // 아래 단추 줄
      clear(foot);
      const rv = st.data('rv', id) || {};
      const f = rv.f || 1;
      foot.appendChild(h('div.detail-actions',
        h('button.act' + (hl.discarded ? '.on' : ''), { type: 'button', onclick: () => { M.setDiscarded(st, id, !hl.discarded); toast(hl.discarded ? '되살렸습니다' : '버렸습니다 — 복습에 나오지 않습니다'); draw(); } }, icon(hl.discarded ? 'undo' : 'x', 18), h('span', hl.discarded ? '되살리기' : '버리기')),
        h('button.act', { type: 'button', onclick: () => A.masterDialog(id, { onDone: draw }) }, icon('master', 18), h('span', 'Master')),
        h('button.act', { type: 'button', onclick: (e) => menu(e.currentTarget, [
          { note: '이 카드를 얼마나 자주 볼까요' },
          { label: '더 자주 (간격 절반)', checked: f === 0.5, run: () => { M.setCardFreq(st, id, 0.5, A.now()); draw(); } },
          { label: '보통', checked: f === 1, run: () => { M.setCardFreq(st, id, 1, A.now()); draw(); } },
          { label: '덜 자주 (간격 2배)', checked: f === 2, run: () => { M.setCardFreq(st, id, 2, A.now()); draw(); } },
          { label: '아주 가끔 (간격 4배)', checked: f === 4, run: () => { M.setCardFreq(st, id, 4, A.now()); draw(); } },
        ]) }, icon('freq', 18), h('span', '빈도')),
        h('button.act' + (hl.fav ? '.on.fav' : ''), { type: 'button', onclick: () => { M.toggleFav(st, id); draw(); } }, icon('heart', 18), h('span', '즐겨찾기')),
        h('button.act', { type: 'button', onclick: (e) => cardMenu(e.currentTarget, id, { inModal: true, onChange: draw, onDelete: () => m.close() }) }, icon('more', 18), h('span', '더 보기')),
        h('button.act.keep', { type: 'button', onclick: () => m.close() }, icon('check', 18), h('span', '닫기'))));
    };
    let off = null;
    const m = modal({ label: '카드', bare: true, cls: 'detail-modal', body, footer: [foot], onClose: () => { if (off) off(); if (disposer) disposer(); A.stopAudio(); if (o.onClose) o.onClose(); } });
    m.el.insertBefore(h('div.modal-head.slim', h('span'), ibtn('x', '닫기', () => m.close())), m.el.firstChild);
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
        const busy = Mitjul.ui.topModal() !== m || (a && m.el.contains(a) && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'));
        if (busy) { timer = setTimeout(again, 400); return; }
        draw();
      }, 90);
    });
    return m;
  }
  A.openCardModal = openCardModal;
})(typeof globalThis !== 'undefined' ? globalThis : this);
