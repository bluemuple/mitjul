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
