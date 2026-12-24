/*
 * 밑줄 – 연결 지도: 링크로 이어진 카드들을 거미줄처럼 한눈에
 *   실선 화살표 = 링크(반대쪽에서는 백링크), 점선 = 캔버스에서 치즈처럼 붙여 둔 사이
 */
(function (root) {
  'use strict';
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

  A.views.graph = {
    title: '연결 지도', live: true, full: true,
    render(main) {
      const st = A.store;
      const wrap = h('div.graph-view');
      main.appendChild(wrap);
      let raf = 0, alive = true, sig = '';
      function draw() {
        cancelAnimationFrame(raf);
        clear(wrap);
        const g = build(st);
        sig = g.nodes.length + ':' + g.edges.map((e) => e.key + e.kind).join(',');
        wrap.appendChild(h('header.page-head.pad', h('div', h('h1', '연결 지도'), h('p.page-sub', g.nodes.length ? '카드 ' + g.nodes.length + '장 · 연결 ' + g.edges.length + '개 — 점을 누르면 카드가 열립니다' : null)),
          h('div.graph-legend', h('span', h('i.lg.link'), '링크 → 백링크'), h('span', h('i.lg.canvas'), '캔버스에서 붙음'))));
        if (!g.nodes.length) {
          wrap.appendChild(A.empty('아직 이어진 카드가 없습니다', '카드의 링크 단추로 다른 카드에 링크를 걸거나, 캔버스에서 카드를 서로 붙여 보세요. 이어진 카드들이 여기에 거미줄처럼 나타납니다.', [h('a.btn.primary', { href: '#/canvas' }, '캔버스 열기')]));
          return;
        }
        const box = h('div.graph-box');
        wrap.appendChild(box);
        const W = Math.max(400, box.clientWidth || 900), H = Math.max(320, box.clientHeight || 600);
        const el = svg('svg', { class: 'graph', width: '100%', height: '100%', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': '카드 연결 지도' });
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
          grp.addEventListener('pointerenter', () => { clear(tip); tip.appendChild(h('b', src.title || '')); tip.appendChild(h('span.serif', A.snippet(hl.text || hl.note, 160))); tip.hidden = false; place(n); hi(n.id, true); });
          grp.addEventListener('pointerleave', () => { tip.hidden = true; hi(n.id, false); });
          grp.addEventListener('keydown', (e) => { if (e.key === 'Enter') A.openCardModal(n.id, { onClose: () => { if (alive) check(); } }); });
          drag(grp, n);
          gN.appendChild(grp);
          return grp;
        });
        const hi = (id, on) => { g.edges.forEach((e, i) => lines[i].classList.toggle('hot', on && (e.a === id || e.b === id))); g.nodes.forEach((n, i) => dots[i].classList.toggle('dim', on && n.id !== id && !g.edges.some((e) => (e.a === id && e.b === n.id) || (e.b === id && e.a === n.id)))); };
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
              if (!moved) A.openCardModal(n.id, { onClose: () => { if (alive) check(); } });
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
      }
      /** 연결이 달라졌을 때만 다시 그린다 (복습 기록 같은 다른 변경에는 가만히) */
      function check() {
        const g = build(st);
        const now = g.nodes.length + ':' + g.edges.map((e) => e.key + e.kind).join(',');
        if (now !== sig) draw();
      }
      A.views.graph.onStore = check;
      draw();
      return () => { alive = false; cancelAnimationFrame(raf); A.views.graph.onStore = null; };
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
