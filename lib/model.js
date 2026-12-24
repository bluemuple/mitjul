/*
 * 밑줄(Mitjul) – 카드 모델 (저장소 위의 규칙들)
 *
 * 문서 종류와 data 모양
 *   src  { type: book|article|podcast|video, title, author, url, cover, origin, asin, site, tags[], freq, created, lastAt,
 *          appOnly: 아마존이 킨들 웹 리더에서 열어 주지 않는 책 (“킨들에서 열기”는 킨들 앱으로 넘긴다) }
 *   hl   { src, text, note, loc, pos, color, tags[], fav, discarded, url, created,
 *          media: { start, end, dur, rate, audio: 'local'|'cloud' } }
 *   rv   (id = 하이라이트 id 또는 퀴즈 카드 id) { due, ivl, ease, reps, lapses, last, f, lr(마지막 답) }
 *   mc   { hl, type: cloze|qa, text(빈칸 만들 때의 원문), ranges[[s,e]…], q, a, created }
 *   ln   { a, b, created }                 a → b 링크 (b 쪽에서는 백링크로 보인다)
 *   bd   { title, nodes[{id, hl|text, x, y, w, color}], edges[{id, a, b, label}], bonds[[a,b]], view{x,y,z}, created }
 *   day  (id = 'YYYY-MM-DD') { ids[], quiz, ok, extra }
 *   set  (id = 'main') 설정
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports && typeof require === 'function';
  const api = factory(node ? require('./util.js') : root.Mitjul.util, node ? require('./srs.js') : root.Mitjul.srs);
  if (node) module.exports = api;
  (root.Mitjul = root.Mitjul || {}).model = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (U, S) {
  'use strict';

  const DAY = U.DAY;
  const TYPES = {
    book: { label: '책', unit: '권', icon: 'book' },
    article: { label: '글', unit: '편', icon: 'article' },
    podcast: { label: '팟캐스트', unit: '편', icon: 'mic' },
    video: { label: '영상', unit: '편', icon: 'video' },
  };
  const FREQ = { often: 0.5, normal: 1, rare: 2, never: 0 };
  const DEFAULTS = { perDay: 5, maxQuiz: 20, newShare: 0.4, remind: true, remindAt: '08:00', pill: true, name: '' };

  function settings(store) { return Object.assign({}, DEFAULTS, store.data('set', 'main') || {}); }
  function setSetting(store, patch) { store.put('set', 'main', Object.assign({}, store.data('set', 'main') || {}, patch)); }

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
    const d = { type: TYPES[rec.type] ? rec.type : 'book', title: U.normText(rec.title) || '제목 없음', author: U.normText(rec.author), created: rec.created || now };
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
    src: ['type', 'title', 'author', 'url', 'cover', 'origin', 'asin', 'site', 'videoId', 'published'],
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
    if (!plain(data)) return kind === 'hl' ? { src: '', text: '' } : kind === 'src' ? { type: 'book', title: '제목 없음' } : {};
    const out = U.scrub(data);
    for (const f of TEXT[kind] || []) if (f in out) out[f] = str(out[f]);
    if ('tags' in out) out.tags = Array.isArray(out.tags) ? U.cleanTags(out.tags.filter((t) => typeof t === 'string')) : [];
    const web = (f) => { if (f in out) { const u = U.webUrl(out[f]); if (u) out[f] = u; else delete out[f]; } };
    if (kind === 'src') {
      out.type = TYPES[out.type] ? out.type : 'book';
      out.title = str(out.title) || '제목 없음';
      web('url'); web('cover');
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
      for (const d of ix.bySrc.get(srcId) || []) out.push({ id: d.id, src: srcId, text: d.data.text || '', note: d.data.note || '', tags: d.data.tags || [], anchor: d.data.anchor || null, pos: d.data.pos || 0, media: !!d.data.media });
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

  function updateHighlight(store, id, patch) {
    const cur = store.data('hl', id);
    if (!cur) return null;
    const next = Object.assign({}, cur, patch);
    if (patch.tags) next.tags = U.cleanTags(patch.tags);
    if (typeof patch.text === 'string' && patch.text !== cur.text) {
      // 원문이 바뀌면 빈칸 카드의 위치를 새 글에서 다시 찾는다
      for (const c of index(store).cardsByHl.get(id) || []) {
        if (c.data.type !== 'cloze') continue;
        const moved = remapRanges(c.data.text || cur.text, c.data.ranges || [], patch.text);
        if (moved) store.put('mc', c.id, Object.assign({}, c.data, { text: patch.text, ranges: moved }));
      }
    }
    return store.put('hl', id, next);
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
  function markDay(store, now, id, patch) {
    const key = U.dayKey(now);
    const cur = store.data('day', key) || { ids: [], quiz: 0, ok: 0, extra: 0 };
    const next = Object.assign({}, cur, patch || {});
    if (id && !cur.ids.includes(id)) next.ids = cur.ids.concat([id]);
    store.put('day', key, next);
  }

  /**
   * 오늘 볼 것들. 반환 { items: [{ kind: 'quiz'|'hl', id, hl, card?, again? }], done, goal, quizDue, left }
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
    const goal = Math.max(1, Number(set.perDay) || 5) + (Number(day.extra) || 0);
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
    const quizRoom = Math.max(0, (Number(set.maxQuiz) || 20) - quizDone);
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
    return { items, done: done.size, goal, quizDue, left: items.length, pool: { due: dueList.length, fresh: fresh.filter((c) => !c.done).length } };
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
      if (s.author) lines.push('- 지은이: ' + s.author);
      lines.push('- 종류: ' + TYPES[s.type].label);
      if (s.url) lines.push('- 주소: ' + s.url);
      lines.push('', '## 하이라이트', '');
      for (const d of hs) {
        const h = d.data;
        lines.push('> ' + h.text.split('\n').join('\n> '));
        const meta = [locLabel(h), (h.tags || []).map((t) => '#' + t.replace(/\s+/g, '-')).join(' '), h.fav ? '♥' : ''].filter(Boolean).join(' · ');
        if (meta) lines.push('', meta);
        if (h.note) lines.push('', '**메모:** ' + h.note);
        const ln = linksOf(store, d.id);
        const names = (list) => list.map((x) => { const o = store.data('hl', x); return o ? '“' + o.text.slice(0, 50) + (o.text.length > 50 ? '…' : '') + '”' : ''; }).filter(Boolean);
        if (ln.out.length) lines.push('', '**링크:** ' + names(ln.out).join(', '));
        if (ln.in.length) lines.push('', '**백링크:** ' + names(ln.in).join(', '));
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
    if (!obj || obj.app !== 'mitjul' || !Array.isArray(obj.docs)) throw new Error('밑줄 백업 파일이 아닙니다');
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
    store.put('bd', id, { title: U.normText(title) || '새 캔버스', nodes: [], edges: [], bonds: [], view: { x: 0, y: 0, z: 1 }, created: now || store.now() });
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
    TYPES, FREQ, DEFAULTS, settings, setSetting, sourceKey, sourceIdOf, sourceData, applyImport, addHighlight, forPage, highlightsOf, index,
    updateHighlight, toggleFav, setDiscarded, deleteHighlight, deleteSource, tagList, renameTag, link, unlink, linksOf,
    wordRange, normRanges, toggleRange, clozeParts, remapRanges, cardsOf, isMastered, saveCloze, saveQA, deleteCard, firstState,
    srcFactor, dayData, markDay, buildQueue, recordSeen, recordQuiz, recordDiscard, recordMastered, recordSnooze, setCardFreq, setSourceFreq, sourcesByAsin, setAppOnly, addExtra,
    streak, stats, search, locLabel, toMarkdown, toCSVText, toBackup, fromBackup, CSV_HEAD, newBoard, boardsOf, canvasNeighbors,
    KINDS, okDoc, tidy,
  };
});
