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
    if (m) return '위치 ' + m[1];
    m = t.match(/^Page\s+(\S+)/i);
    if (m) return m[1] + '쪽';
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
    if (d <= 0) return '곧';
    if (d === 1) return '내일';
    if (d < 14) return d + '일 뒤';
    if (d < 60) return Math.round(d / 7) + '주 뒤';
    if (d < 365) return Math.round(d / 30) + '개월 뒤';
    const y = Math.round(d / 36.5) / 10;
    return (y % 1 ? y.toFixed(1) : String(y)) + '년 뒤';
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

  return {
    webUrl, siteOf, sameSite, wellFormed, cut, scrub,
    DAY, ROLLOVER_H, fnv1a, hashId, normText, sourceId, highlightId, linkId, uid, cleanUrl, youtubeId,
    amazonSite, kindleReader, kindleWebUrl, kindleAppUrl, kindleOpenMode, kindleOpen, kindleAsinOf, kindleAppNeedsSearch, locText,
    startOfDay, endOfDay, dayKey, dayKeyToMs, addDays, fmtDate, fmtClock, fmtInterval, seededRandom, rank,
    normAnswer, levenshtein, checkAnswer, parseCSV, toCSV, csvCell, csvPlain, escapeHtml, safeName, debounce,
    bytesToBase64, base64ToBytes, cleanTags,
  };
});
