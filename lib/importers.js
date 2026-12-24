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
    if (rows.length < 2) throw new Error('CSV 에 줄이 없습니다');
    const head = rows[0].map((h) => U.normText(h).toLowerCase());
    const col = (...names) => { for (const n of names) { const i = head.indexOf(n); if (i !== -1) return i; } return -1; };
    const c = {
      text: col('highlight', 'text', 'quote'), title: col('book title', 'title'), author: col('book author', 'author'), asin: col('amazon book id', 'asin'),
      note: col('note', 'notes'), color: col('color'), tags: col('tags'), locType: col('location type'), loc: col('location'), at: col('highlighted at', 'date'),
      docTags: col('document tags'), cat: col('category'), url: col('source url', 'url'), fav: col('favorite'),
    };
    if (c.text === -1 || c.title === -1) throw new Error('Readwise CSV 가 아닌 것 같습니다 — "Highlight" 와 "Book Title" 열이 있어야 합니다');
    const get = (r, i) => (i === -1 || r[i] == null ? '' : String(r[i]));
    const CAT = { books: 'book', book: 'book', articles: 'article', article: 'article', podcasts: 'podcast', podcast: 'podcast', videos: 'video', video: 'video', tweets: 'article', supplementals: 'book' };
    const groups = new Map();
    for (let n = 1; n < rows.length; n++) {
      const r = rows[n];
      const text = get(r, c.text).trim(), note = get(r, c.note).trim();
      if (!text && !note) continue;
      const title = U.normText(get(r, c.title)) || '제목 없음', author = U.normText(get(r, c.author));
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
    if (m) { let h = Number(m[5]); if (m[4] === '오후' && h < 12) h += 12; if (m[4] === '오전' && h === 12) h = 0; return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), h, Number(m[6]), Number(m[7] || 0)).getTime(); }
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
