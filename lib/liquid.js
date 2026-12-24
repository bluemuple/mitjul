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
