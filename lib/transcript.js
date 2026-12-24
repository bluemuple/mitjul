/*
 * 밑줄(Mitjul) – 자막 · 전사(transcript) 읽기와 구간 자르기
 *   유튜브 json3 (자동 자막은 낱말마다 시각이 있다) · WebVTT · SRT · TTML · 팟캐스트 JSON 전사(Podcasting 2.0)
 *   → 큐 목록 [{ s, e, t, w? }] (초 단위. w = [{ s, t }] 낱말별 시작 시각)
 *   slice(cues, start, end) → 그 구간의 글
 * 확장 프로그램(콘텐츠 스크립트)과 node 검사가 함께 쓴다. DOM 을 쓰지 않는다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  (root.Mitjul = root.Mitjul || {}).transcript = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', lrm: '', rlm: '' };
  function decodeEntities(s) {
    return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, g) => {
      if (g[0] === '#') { const n = g[1] === 'x' || g[1] === 'X' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
      const k = g.toLowerCase();
      return Object.prototype.hasOwnProperty.call(ENT, k) ? ENT[k] : m;
    });
  }
  /** 큐 글 다듬기: 꼬리표 제거, 줄바꿈은 빈칸으로 */
  function cleanCue(s) {
    return decodeEntities(String(s == null ? '' : s).replace(/<[^>]*>/g, '')).replace(/[\u200b\u200e\u200f\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  }

  /** "1:02:03.5" · "02:03,500" · "12.5s" · "1500ms" · "83" → 초 */
  function parseClock(v) {
    const s = String(v == null ? '' : v).trim();
    if (!s) return NaN;
    let m = s.match(/^(\d+(?:\.\d+)?)\s*ms$/i);
    if (m) return Number(m[1]) / 1000;
    m = s.match(/^(\d+(?:\.\d+)?)\s*s?$/i);
    if (m) return Number(m[1]);
    m = s.match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/);
    if (m) return (Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + Number(m[3]) + (m[4] ? Number((m[4] + '00').slice(0, 3)) / 1000 : 0);
    return NaN;
  }

  function finalize(cues) {
    const out = cues.filter((c) => c && c.t && Number.isFinite(c.s)).sort((a, b) => a.s - b.s);
    for (let i = 0; i < out.length; i++) {
      const c = out[i];
      if (!Number.isFinite(c.e) || c.e <= c.s) c.e = i + 1 < out.length ? Math.max(c.s + 0.2, out[i + 1].s) : c.s + 4;
    }
    return out;
  }

  // ── 유튜브 json3 ──
  function parseJson3(text) {
    let data;
    try { data = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return []; }
    const events = data && Array.isArray(data.events) ? data.events : [];
    const cues = [];
    for (const ev of events) {
      if (!ev || !Array.isArray(ev.segs) || ev.aAppend) continue;
      const start = (Number(ev.tStartMs) || 0) / 1000;
      const dur = (Number(ev.dDurationMs) || 0) / 1000;
      const words = [];
      let joined = '';
      let timed = false;
      for (const sg of ev.segs) {
        const raw = String((sg && sg.utf8) || '');
        if (!raw || raw === '\n') { joined += ' '; continue; }
        joined += raw;
        if (sg.tOffsetMs !== undefined) timed = true;
        const t = cleanCue(raw);
        if (t) words.push({ s: start + (Number(sg.tOffsetMs) || 0) / 1000, t });
      }
      const t = cleanCue(joined);
      if (!t) continue;
      const cue = { s: start, e: dur > 0 ? start + dur : NaN, t };
      if (timed && words.length > 1) cue.w = words;
      cues.push(cue);
    }
    const out = finalize(cues);
    // 자동 자막은 앞 줄이 화면에 남아 있는 동안 다음 줄이 시작된다 → 끝을 다음 시작으로 자른다
    for (let i = 0; i + 1 < out.length; i++) if (out[i].e > out[i + 1].s && out[i].w) out[i].e = Math.max(out[i].s + 0.2, out[i + 1].s);
    return out;
  }

  // ── WebVTT · SRT ──
  function parseVtt(text) {
    const lines = String(text || '').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n');
    const cues = [];
    const TIME = /((?:\d+:)?\d{1,2}:\d{1,2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{1,2}[.,]\d{1,3})/;
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(TIME);
      if (!m) continue;
      const body = [];
      let j = i + 1;
      for (; j < lines.length && lines[j].trim() !== ''; j++) { if (TIME.test(lines[j])) break; body.push(lines[j]); }
      i = j - 1;
      const t = cleanCue(body.join(' '));
      if (t) cues.push({ s: parseClock(m[1]), e: parseClock(m[2]), t });
    }
    return finalize(cues);
  }

  // ── TTML (<p begin end>) ──
  function parseTtml(text) {
    const cues = [];
    const re = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
    let m;
    while ((m = re.exec(String(text || '')))) {
      const b = m[1].match(/\bbegin="([^"]+)"/i), e = m[1].match(/\bend="([^"]+)"/i), d = m[1].match(/\bdur="([^"]+)"/i);
      if (!b) continue;
      const s = parseClock(b[1]);
      const t = cleanCue(m[2].replace(/<br\s*\/?>/gi, ' '));
      if (t && Number.isFinite(s)) cues.push({ s, e: e ? parseClock(e[1]) : (d ? s + parseClock(d[1]) : NaN), t });
    }
    return finalize(cues);
  }

  // ── 팟캐스트 JSON 전사 ({ segments: [{ startTime, endTime, body, speaker }] }) · 비슷한 꼴들 ──
  function parsePodcastJson(text) {
    let data;
    try { data = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return []; }
    const list = Array.isArray(data) ? data : (data && (data.segments || data.cues || data.transcript || data.results || data.items));
    if (!Array.isArray(list)) return [];
    const cues = [];
    const num = (v) => (typeof v === 'number' ? v : parseClock(v));
    for (const it of list) {
      if (!it || typeof it !== 'object') continue;
      const t = cleanCue(it.body != null ? it.body : (it.text != null ? it.text : (it.content != null ? it.content : '')));
      let s = num(it.startTime != null ? it.startTime : (it.start != null ? it.start : (it.begin != null ? it.begin : it.offset)));
      let e = num(it.endTime != null ? it.endTime : (it.end != null ? it.end : NaN));
      if (!Number.isFinite(e) && it.duration != null && Number.isFinite(s)) e = s + num(it.duration);
      if (it.startMs != null) s = Number(it.startMs) / 1000;
      if (it.endMs != null) e = Number(it.endMs) / 1000;
      if (t && Number.isFinite(s)) cues.push({ s, e, t });
    }
    return finalize(cues);
  }

  /** 꼴을 알아맞혀 읽는다. 시각이 없는 글이면 빈 목록 */
  function parseAny(text, hint) {
    const s = String(text == null ? '' : text).replace(/^\ufeff/, '').trimStart();
    const h = String(hint || '').toLowerCase();
    if (!s) return [];
    if (s[0] === '{' || s[0] === '[') {
      if (/"events"\s*:/.test(s.slice(0, 4000)) || /json3/.test(h)) { const c = parseJson3(s); if (c.length) return c; }
      return parsePodcastJson(s);
    }
    if (/^WEBVTT/.test(s) || /-->/.test(s.slice(0, 4000)) || /vtt|srt|subrip/.test(h)) { const c = parseVtt(s); if (c.length) return c; }
    if (/<tt[\s>]|<p\b[^>]*\bbegin=/i.test(s.slice(0, 8000)) || /ttml|dfxp/.test(h)) return parseTtml(s);
    return [];
  }

  // ── 구간 자르기 ──
  const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/;
  /** 조각들을 이어 붙인다: 앞 글의 끝과 뒤 글의 처음이 겹치면(자막이 한 줄씩 밀려 올라가는 경우) 겹친 만큼 뺀다 */
  function joinTexts(parts) {
    let out = '';
    for (const p0 of parts) {
      const p = String(p0 || '').trim();
      if (!p) continue;
      if (!out) { out = p; continue; }
      if (out.endsWith(p)) continue;
      // 낱말 단위로 가장 긴 겹침을 찾는다
      const aw = out.split(' '), bw = p.split(' ');
      let cut = 0;
      for (let n = Math.min(aw.length, bw.length, 40); n >= 1; n--) {
        let same = true;
        for (let k = 0; k < n; k++) if (aw[aw.length - n + k] !== bw[k]) { same = false; break; }
        if (same && (n >= 2 || bw[0].length >= 6)) { cut = n; break; }
      }
      const rest = bw.slice(cut).join(' ');
      if (!rest) continue;
      out += (CJK.test(out[out.length - 1]) && CJK.test(rest[0]) ? '' : ' ') + rest;
    }
    return out;
  }
  const NOISE = /[\[(（【]\s*(?:music|applause|laughter|laughs|음악|박수|웃음|音楽|拍手|笑|笑い|音乐|掌声)\s*[\])）】]/gi;
  function tidy(s) {
    return String(s || '').replace(NOISE, ' ').replace(/(^|\s)>>+(?=\s|$)/g, ' ').replace(/\s+/g, ' ').replace(/\s+([,.!?;:])/g, '$1').trim();
  }

  /**
   * [start, end] 초 구간의 글. 낱말 시각이 있으면 낱말 단위로, 없으면 구간과 넉넉히 겹치는 줄을 고른다.
   * 반환 { text, from, to, count } (from/to = 실제로 담긴 글의 시각)
   */
  function slice(cues, start, end, opts) {
    const o = opts || {};
    const lead = o.lead == null ? 0.35 : o.lead;   // 누르는 손이 조금 늦는 것을 봐준다
    const a = Math.min(start, end), b = Math.max(start, end);
    const parts = [];
    let from = Infinity, to = -Infinity, count = 0;
    for (const c of cues || []) {
      if (c.e < a - lead - 0.01 || c.s > b + 0.2) continue;
      if (c.w && c.w.length) {
        const ws = [];
        for (let i = 0; i < c.w.length; i++) {
          const w = c.w[i];
          if (w.s >= a - lead && w.s < b + 0.15) { ws.push(w.t); if (w.s < from) from = w.s; const we = i + 1 < c.w.length ? c.w[i + 1].s : c.e; if (we > to) to = we; }
        }
        if (ws.length) { parts.push(ws.join(' ')); count++; }
        continue;
      }
      const dur = Math.max(0.01, c.e - c.s);
      const over = Math.min(c.e, b) - Math.max(c.s, a - lead);
      if (over >= Math.min(1, dur * 0.4)) { parts.push(c.t); count++; if (c.s < from) from = c.s; if (c.e > to) to = c.e; }
    }
    return { text: tidy(joinTexts(parts)), from: Number.isFinite(from) ? from : a, to: Number.isFinite(to) ? to : b, count };
  }

  /** 화면에서 본 자막을 시각과 함께 모은 것([{ t(초), text }])을 큐로 바꾼다 */
  function fromSamples(samples) {
    const cues = [];
    let last = '';
    for (const sm of samples || []) {
      const t = cleanCue(sm.text);
      if (!t || t === last) continue;
      last = t;
      cues.push({ s: sm.t, e: NaN, t });
    }
    return finalize(cues);
  }

  /** 자막 트랙 고르기: 지금 켜 둔 것 → 말하는 언어의 손자막 → 자동 자막 → 아무거나 (번역 트랙은 맨 뒤) */
  function pickTrack(tracks, opts) {
    const o = opts || {};
    const list = (tracks || []).filter((t) => t && t.url);
    if (!list.length) return null;
    const base = (l) => String(l || '').toLowerCase().split('-')[0];
    if (o.current) { const cur = list.find((t) => t.id === o.current || (t.lang === o.current && !t.translated)); if (cur) return cur; }
    const asr = list.find((t) => t.asr && !t.translated);
    const spoken = asr ? base(asr.lang) : '';
    return (spoken && list.find((t) => !t.asr && !t.translated && base(t.lang) === spoken)) || asr || list.find((t) => !t.translated) || list[0];
  }

  return { parseClock, cleanCue, decodeEntities, parseJson3, parseVtt, parseTtml, parsePodcastJson, parseAny, joinTexts, tidy, slice, fromSamples, pickTrack };
});
