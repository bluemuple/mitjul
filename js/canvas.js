/*
 * 밑줄 – 캔버스: 카드를 큰 판에 늘어놓고 잇는다
 *   · 왼쪽에서 책을 누르면 그 책의 카드가 나오고, 카드를 끌어다 판에 놓는다
 *   · 카드를 다른 카드 가까이 가져가면 치즈처럼 녹아 붙는다 (멀리 떼면 늘어나다 끊어진다)
 *   · 카드 옆의 ● 를 끌어 다른 카드에 놓거나, "잇기"를 켜고 두 카드를 차례로 누르면 화살표 = 링크 (그 카드에는 백링크)
 */
(function (root) {
  'use strict';
  const Mitjul = root.Mitjul;
  const { h, clear, icon, ibtn, toast, menu, confirmBox, promptBox } = Mitjul.ui;
  const U = Mitjul.util, M = Mitjul.model, L = Mitjul.liquid;
  const A = Mitjul.app;
  const SVG = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs) => { const el = document.createElementNS(SVG, tag); for (const k in attrs || {}) el.setAttribute(k, attrs[k]); return el; };
  const NODE_W = 260;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const core = (b) => JSON.stringify({ t: b.title, n: b.nodes, e: b.edges, b: b.bonds });

  A.views.canvas = {
    title: (r) => (A.store.data('bd', r.params.id) || {}).title || '캔버스', live: true, full: true,
    render(main, params) {
      const st = A.store;
      let boardId = params.id;
      const boards = () => st.list('bd').slice().sort((a, b) => (b.data.created || 0) - (a.data.created || 0));
      if (!boardId) {
        const last = st.meta.get('lastBoard');
        boardId = last && st.has('bd', last) ? last : (boards()[0] || {}).id;
      }
      if (!boardId || !st.has('bd', boardId)) {
        main.appendChild(h('div.cv-none', A.empty(params.id ? '그 캔버스를 찾을 수 없습니다' : '캔버스에 생각을 펼쳐 보세요',
          '카드를 큰 판에 늘어놓고, 가까이 붙이거나 화살표로 이어서 나만의 지도를 만듭니다.',
          [h('button.btn.primary', { type: 'button', onclick: async () => { const t = await promptBox('새 캔버스', '', '이름 (예: 기억과 학습)', '만들기'); if (t === null) return; A.go(A.href.canvas(M.newBoard(st, t || '새 캔버스', A.now()))); } }, '새 캔버스 만들기')])));
        A.views.canvas.onStore = () => { if (!params.id && st.list('bd').length) A.reroute(); };
        return () => { A.views.canvas.onStore = null; };
      }
      st.meta.set('lastBoard', boardId);

      let board = clone(st.data('bd', boardId));
      board.nodes = board.nodes || []; board.edges = board.edges || []; board.bonds = board.bonds || [];
      let view = Object.assign({ x: 60, y: 60, z: 1 }, st.meta.get('bdView:' + boardId) || {});
      let sel = null;            // { node: id } | { edge: key }
      let connect = false, connectFrom = null, dragging = false, pendingReload = false, temp = null;
      const undo = [];
      const els = new Map();
      let openSrc = null, panelQuery = '';

      // ── 뼈대 ──
      const panel = h('aside.cv-panel');
      const world = h('div.cv-world');
      const layer = svg('svg', { class: 'cv-svg', width: 1, height: 1 });
      const defs = svg('defs');
      for (const [id, cls] of [['arrow', 'cv-arrowhead'], ['arrow-sel', 'cv-arrowhead sel']]) {
        const mk = svg('marker', { id: 'mj-' + id, viewBox: '0 0 10 10', refX: 8.5, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
        mk.appendChild(svg('path', { d: 'M1 1.5 9 5 1 8.5z', class: cls }));
        defs.appendChild(mk);
      }
      layer.appendChild(defs);
      const gBridge = svg('g'), gEdge = svg('g'), gTemp = svg('g');
      layer.appendChild(gBridge); layer.appendChild(gEdge); layer.appendChild(gTemp);
      const nodesBox = h('div.cv-nodes');
      world.appendChild(nodesBox);
      world.appendChild(layer);
      const hint = h('div.cv-hint');
      const bar = h('div.cv-bar');
      const emptyMsg = h('div.cv-empty', h('b', '왼쪽에서 책을 고르고'), h('span', '카드를 끌어다 여기에 놓으세요'));
      const cv = h('div.cv', { tabindex: '0', 'aria-label': '캔버스' }, world, emptyMsg, bar, hint);
      main.appendChild(h('div.canvas-view', panel, cv));

      const toWorld = (cx, cy) => { const r = cv.getBoundingClientRect(); return { x: (cx - r.left - view.x) / view.z, y: (cy - r.top - view.y) / view.z }; };
      const applyView = () => { world.style.transform = 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.z + ')'; cv.style.backgroundPosition = view.x + 'px ' + view.y + 'px'; cv.style.backgroundSize = 24 * view.z + 'px ' + 24 * view.z + 'px'; const z = bar.querySelector('.cv-zoom'); if (z) z.textContent = Math.round(view.z * 100) + '%'; };
      const saveView = U.debounce(() => st.meta.set('bdView:' + boardId, { x: Math.round(view.x), y: Math.round(view.y), z: Math.round(view.z * 1000) / 1000 }), 500);
      const nodeById = (id) => board.nodes.find((n) => n.id === id);
      const rectOf = (n) => { const el = els.get(n.id); return { x: n.x, y: n.y, w: n.w || NODE_W, h: el ? el.offsetHeight : 90 }; };

      // ── 저장 · 되돌리기 ──
      function commit(prev, extraUndo) {
        if (prev && prev !== core(board)) undo.push({ board: JSON.parse(prev), extra: extraUndo || null });
        else if (extraUndo) undo.push({ board: null, extra: extraUndo });
        if (undo.length > 80) undo.shift();
        const cur = st.data('bd', boardId) || {};
        st.put('bd', boardId, Object.assign({}, cur, { title: board.title, nodes: board.nodes, edges: board.edges, bonds: board.bonds }));
        drawBar();
      }
      function doUndo() {
        const u = undo.pop();
        if (!u) { toast('되돌릴 것이 없습니다'); return; }
        if (u.extra) u.extra();
        if (u.board) { board.title = u.board.t; board.nodes = u.board.n; board.edges = u.board.e; board.bonds = u.board.b; }
        sel = null;
        const cur = st.data('bd', boardId) || {};
        st.put('bd', boardId, Object.assign({}, cur, { title: board.title, nodes: board.nodes, edges: board.edges, bonds: board.bonds }));
        renderNodes(); drawSvg(); drawBar(); drawPanel();
      }
      const rebond = () => { const ids = board.nodes.map((n) => n.id); board.bonds = L.bonds(board.bonds, ids, board.nodes.map(rectOf)); };

      // ── 카드(노드) ──
      function nodeEl(n) {
        const el = h('div.cv-node' + (n.hl ? '.hl' : '.memo'), { dataset: { id: n.id }, style: { left: n.x + 'px', top: n.y + 'px', width: (n.w || NODE_W) + 'px' } });
        if (n.hl) {
          const hl = st.data('hl', n.hl);
          if (hl) {
            const src = st.data('src', hl.src) || {};
            const c = Mitjul.ui.coverColor(hl.src);
            el.appendChild(h('div.cv-src', h('span.cv-dot', { style: { '--hue': c.hue } }), h('span.cv-src-title', src.title || '')));
            el.appendChild(h('div.cv-text.serif', hl.text || hl.note || ''));
            if (hl.note && hl.text) el.appendChild(h('div.cv-note', icon('note', 12), hl.note));
            if ((hl.tags || []).length) el.appendChild(h('div.cv-tags', hl.tags.slice(0, 4).map((t) => h('span', '#' + t))));
          } else { el.classList.add('gone'); el.appendChild(h('div.cv-text', '지워진 카드')); }
        } else el.appendChild(h('div.cv-memo-text', n.text || '메모'));
        el.appendChild(h('button.cv-x', { type: 'button', title: '캔버스에서 빼기 (카드는 남습니다)', 'aria-label': '캔버스에서 빼기', onpointerdown: (e) => e.stopPropagation(), onclick: (e) => { e.stopPropagation(); removeNode(n.id); } }, icon('x', 12)));
        el.appendChild(h('span.cv-handle', { title: '끌어서 다른 카드에 놓으면 화살표로 이어집니다', onpointerdown: (e) => startConnect(e, n.id) }));
        el.addEventListener('pointerdown', (e) => startDrag(e, n.id));
        el.addEventListener('dblclick', (e) => { e.stopPropagation(); openNode(n.id); });
        return el;
      }
      function renderNodes() {
        clear(nodesBox);
        els.clear();
        for (const n of board.nodes) { const el = nodeEl(n); els.set(n.id, el); nodesBox.appendChild(el); }
        markSel();
        emptyMsg.hidden = board.nodes.length > 0;
      }
      function markSel() {
        for (const [id, el] of els) { el.classList.toggle('sel', !!sel && sel.node === id); el.classList.toggle('from', connectFrom === id); }
        cv.classList.toggle('connecting', connect);
      }
      function openNode(id) {
        const n = nodeById(id);
        if (!n) return;
        if (n.hl) { if (st.has('hl', n.hl)) A.openCardModal(n.hl, { onClose: () => reload(true) }); return; }
        const el = els.get(id);
        const box = el.querySelector('.cv-memo-text');
        const before = core(board);
        box.contentEditable = 'plaintext-only';
        if (box.contentEditable !== 'plaintext-only') box.contentEditable = 'true';
        el.classList.add('editing');
        if (!n.text) box.textContent = '';
        box.focus();
        const r = document.createRange(); r.selectNodeContents(box); const s = root.getSelection(); s.removeAllRanges(); s.addRange(r);
        const done = () => {
          box.removeEventListener('blur', done);
          box.contentEditable = 'false';
          el.classList.remove('editing');
          const v = box.innerText.replace(/\u00a0/g, ' ').trim();
          n.text = v;
          if (!v) box.textContent = '메모';
          rebond(); commit(before); drawSvg();
        };
        box.addEventListener('blur', done);
        box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); box.blur(); } });
      }
      function removeNode(id) {
        const before = core(board);
        board.nodes = board.nodes.filter((n) => n.id !== id);
        board.edges = board.edges.filter((e) => e.a !== id && e.b !== id);
        board.bonds = board.bonds.filter((p) => p[0] !== id && p[1] !== id);
        if (sel && sel.node === id) sel = null;
        commit(before);
        renderNodes(); drawSvg(); drawPanel();
      }
      function addNode(node) {
        const before = core(board);
        board.nodes.push(node);
        const el = nodeEl(node);
        els.set(node.id, el);
        nodesBox.appendChild(el);
        emptyMsg.hidden = true;
        rebond();
        sel = { node: node.id };
        commit(before);
        markSel(); drawSvg(); drawPanel();
        return node;
      }
      function addCard(hlId, at) {
        const have = board.nodes.find((n) => n.hl === hlId);
        if (have) { sel = { node: have.id }; markSel(); centerOn(have); toast('이미 이 캔버스에 있는 카드입니다'); return have; }
        let p = at;
        if (!p) {   // 화면 가운데, 겹치지 않게 조금씩 비켜서
          const r = cv.getBoundingClientRect();
          const c = toWorld(r.left + r.width / 2, r.top + r.height / 2);
          p = { x: c.x - NODE_W / 2, y: c.y - 60 };
          let k = 0;
          while (board.nodes.some((n) => Math.abs(n.x - p.x) < 20 && Math.abs(n.y - p.y) < 20) && k++ < 30) p = { x: p.x + 28, y: p.y + 28 };
        }
        return addNode({ id: U.uid('n_'), hl: hlId, x: Math.round(p.x), y: Math.round(p.y) });
      }
      function centerOn(n) {
        const r = cv.getBoundingClientRect(), b = rectOf(n);
        view.x = r.width / 2 - (b.x + b.w / 2) * view.z; view.y = r.height / 2 - (b.y + b.h / 2) * view.z;
        applyView(); saveView();
      }

      // ── 끌기 ──
      function startDrag(e, id) {
        if (e.button !== 0 || e.target.closest('.cv-x, .cv-handle') || (e.target.isContentEditable)) return;
        e.stopPropagation();
        cv.focus({ preventScroll: true });
        if (connect) { pickConnect(id); return; }
        sel = { node: id }; markSel(); drawSvg();
        const n = nodeById(id);
        const start = { x: e.clientX, y: e.clientY };
        // Shift 를 누르고 끌면 붙어 있는 덩어리가 함께 움직인다
        const group = e.shiftKey ? (L.clusters(board.nodes.map((x) => x.id), board.bonds).find((g) => g.includes(id)) || [id]) : [id];
        const origin = new Map(group.map((g) => { const x = nodeById(g); return [g, { x: x.x, y: x.y }]; }));
        const before = core(board);
        let moved = false;
        const el = els.get(id);
        el.setPointerCapture(e.pointerId);
        const move = (ev) => {
          const dx = (ev.clientX - start.x) / view.z, dy = (ev.clientY - start.y) / view.z;
          if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
          if (!moved) { moved = true; dragging = true; cv.classList.add('dragging'); for (const g of group) els.get(g).classList.add('drag'); }
          for (const g of group) { const x = nodeById(g), o = origin.get(g); x.x = Math.round(o.x + dx); x.y = Math.round(o.y + dy); const ge = els.get(g); ge.style.left = x.x + 'px'; ge.style.top = x.y + 'px'; }
          rebond();
          drawSvg();
        };
        const up = () => {
          el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
          try { el.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          if (moved) {
            dragging = false; cv.classList.remove('dragging');
            for (const g of group) els.get(g) && els.get(g).classList.remove('drag');
            const was = JSON.parse(before).b.length;
            commit(before);
            if (board.bonds.length > was) flash('붙였습니다');
            if (pendingReload) reload(true);
          }
        };
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      }
      let flashTimer = null;
      function flash(msg) { hint.dataset.flash = msg; hint.classList.add('flash'); clearTimeout(flashTimer); flashTimer = setTimeout(() => hint.classList.remove('flash'), 1400); }

      // ── 잇기 (화살표 = 링크) ──
      function linkNodes(aId, bId) {
        if (aId === bId) return;
        const a = nodeById(aId), b = nodeById(bId);
        if (!a || !b) return;
        if (a.hl && b.hl) {
          if (M.linksOf(st, a.hl).out.includes(b.hl)) { toast('이미 그 방향으로 링크되어 있습니다'); return; }
          M.link(st, a.hl, b.hl, A.now());
          undo.push({ board: null, extra: () => M.unlink(st, a.hl, b.hl) });
          toast('링크했습니다 — 그 카드에는 백링크가 생깁니다');
        } else {
          if (board.edges.some((x) => x.a === aId && x.b === bId)) return;
          const before = core(board);
          board.edges.push({ id: U.uid('e_'), a: aId, b: bId });
          commit(before);
        }
        drawSvg(); drawBar();
      }
      function pickConnect(id) {
        if (!connectFrom) { connectFrom = id; markSel(); flash('이을 카드를 누르세요'); return; }
        const from = connectFrom;
        connectFrom = null;
        linkNodes(from, id);
        markSel();
      }
      function startConnect(e, id) {
        if (e.button !== 0) return;
        e.stopPropagation(); e.preventDefault();
        const n = nodeById(id), r = rectOf(n);
        const from = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
        const handle = e.currentTarget;
        handle.setPointerCapture(e.pointerId);
        dragging = true;
        cv.classList.add('linking');
        let over = null;
        const move = (ev) => {
          temp = { from, to: toWorld(ev.clientX, ev.clientY), rect: r };
          const hit = document.elementFromPoint(ev.clientX, ev.clientY);
          const tn = hit && hit.closest ? hit.closest('.cv-node') : null;
          const nid = tn && tn.dataset.id !== id ? tn.dataset.id : null;
          if (nid !== over) { if (over && els.get(over)) els.get(over).classList.remove('target'); over = nid; if (over) els.get(over).classList.add('target'); }
          drawSvg();
        };
        const up = () => {
          handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
          try { handle.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          cv.classList.remove('linking');
          dragging = false;
          temp = null;
          if (over && els.get(over)) els.get(over).classList.remove('target');
          if (over) linkNodes(id, over); else drawSvg();
          if (pendingReload) reload(true);
        };
        handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
      }
      /** 화면에 그릴 화살표들: 카드끼리의 링크(ln) + 메모가 낀 선(edges) */
      function arrows() {
        const out = [];
        const byHl = new Map();
        for (const n of board.nodes) if (n.hl) byHl.set(n.hl, n.id);
        const seen = new Set();
        for (const [hl, nid] of byHl) {
          for (const other of M.linksOf(st, hl).out) {
            const oid = byHl.get(other);
            if (!oid) continue;
            const mutual = M.linksOf(st, other).out.includes(hl);
            const key = mutual ? 'ln:' + [hl, other].sort().join('<>') : 'ln:' + hl + '>' + other;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({ key, a: nid, b: oid, both: mutual, link: [hl, other] });
          }
        }
        for (const e of board.edges) if (nodeById(e.a) && nodeById(e.b)) out.push({ key: 'ed:' + e.id, a: e.a, b: e.b, edge: e.id });
        return out;
      }
      function removeArrow(ar) {
        if (ar.link) {
          const [x, y] = ar.link;
          const had = [M.linksOf(st, x).out.includes(y), M.linksOf(st, y).out.includes(x)];
          const when = [(st.data('ln', U.linkId(x, y)) || {}).created, (st.data('ln', U.linkId(y, x)) || {}).created];
          if (had[0]) M.unlink(st, x, y);
          if (had[1]) M.unlink(st, y, x);
          undo.push({ board: null, extra: () => { if (had[0]) M.link(st, x, y, when[0]); if (had[1]) M.link(st, y, x, when[1]); } });
          toast('링크를 풀었습니다', { action: { label: '되돌리기', run: doUndo } });
        } else {
          const before = core(board);
          board.edges = board.edges.filter((e) => e.id !== ar.edge);
          commit(before);
        }
        sel = null;
        drawSvg(); drawBar();
      }

      // ── 그리기 (치즈 가닥 · 화살표) ──
      const edgePoint = (r, tx, ty, gap) => {
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
        const dx = tx - cx, dy = ty - cy;
        if (!dx && !dy) return { x: cx, y: cy };
        const t = Math.min(dx ? (r.w / 2 + gap) / Math.abs(dx) : Infinity, dy ? (r.h / 2 + gap) / Math.abs(dy) : Infinity);
        return { x: cx + dx * t, y: cy + dy * t };
      };
      function drawSvg() {
        clear(gBridge); clear(gEdge); clear(gTemp);
        const rects = new Map(board.nodes.map((n) => [n.id, rectOf(n)]));
        for (const [a, b] of board.bonds) {
          const ra = rects.get(a), rb = rects.get(b);
          if (!ra || !rb) continue;
          const br = L.bridge(ra, rb, 1, L.STANDARD, 2);
          if (!br) continue;
          const memo = !nodeById(a).hl && !nodeById(b).hl;
          gBridge.appendChild(svg('path', { d: br.fill, class: 'cv-bridge' + (memo ? ' memo' : '') }));
          gBridge.appendChild(svg('path', { d: br.sides, class: 'cv-bridge-side' }));
        }
        for (const ar of arrows()) {
          const ra = rects.get(ar.a), rb = rects.get(ar.b);
          if (!ra || !rb) continue;
          const ca = { x: ra.x + ra.w / 2, y: ra.y + ra.h / 2 }, cb = { x: rb.x + rb.w / 2, y: rb.y + rb.h / 2 };
          const p1 = edgePoint(ra, cb.x, cb.y, 5), p2 = edgePoint(rb, ca.x, ca.y, 7);
          const d = 'M' + p1.x.toFixed(1) + ' ' + p1.y.toFixed(1) + 'L' + p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
          const on = !!sel && sel.edge === ar.key;
          const m = on ? 'url(#mj-arrow-sel)' : 'url(#mj-arrow)';
          const pick = (e) => { e.stopPropagation(); sel = { edge: ar.key }; markSel(); drawSvg(); cv.focus({ preventScroll: true }); };
          const tip = ar.link ? (ar.both ? '서로 링크 — 눌러서 고른 뒤 Delete 로 풉니다' : '링크 — 눌러서 고른 뒤 Delete 로 풉니다') : '선 — 눌러서 고른 뒤 Delete 로 지웁니다';
          // 두 카드가 붙어 있으면 화살표를 그릴 자리가 없다 → 사이에 작은 표시를 단다
          const tight = Math.hypot(p2.x - p1.x, p2.y - p1.y) < 22 || (p2.x - p1.x) * (cb.x - ca.x) + (p2.y - p1.y) * (cb.y - ca.y) <= 0;
          let mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
          if (tight) {
            const e1 = edgePoint(ra, cb.x, cb.y, 0), e2 = edgePoint(rb, ca.x, ca.y, 0);
            const bx = (e1.x + e2.x) / 2, by = (e1.y + e2.y) / 2;
            const ang = (Math.atan2(cb.y - ca.y, cb.x - ca.x) * 180) / Math.PI;
            const badge = svg('g', { class: 'cv-link-badge' + (ar.link ? '' : ' plain') + (on ? ' sel' : ''), transform: 'translate(' + bx.toFixed(1) + ' ' + by.toFixed(1) + ')' });
            badge.dataset.key = ar.key;
            badge.appendChild(svg('circle', { r: 10 }));
            badge.appendChild(svg('path', { d: 'M-4.5 0H4.5M1.5 -3 4.5 0 1.5 3' + (ar.both ? 'M-1.5 -3 -4.5 0 -1.5 3' : ''), transform: 'rotate(' + ang.toFixed(1) + ')' }));
            const bt = svg('title'); bt.textContent = tip; badge.appendChild(bt);
            badge.addEventListener('pointerdown', pick);
            gEdge.appendChild(badge);
            mx = bx + 26; my = by;
          } else {
            const line = svg('path', { d, class: 'cv-arrow' + (ar.link ? ' link' : ' plain') + (on ? ' sel' : ''), 'marker-end': m });
            if (ar.both) line.setAttribute('marker-start', m);
            const hit = svg('path', { d, class: 'cv-arrow-hit' });
            hit.dataset.key = ar.key;
            hit.addEventListener('pointerdown', pick);
            const title = svg('title'); title.textContent = tip;
            hit.appendChild(title);
            gEdge.appendChild(line); gEdge.appendChild(hit);
          }
          if (on) {
            const g = svg('g', { class: 'cv-arrow-x', transform: 'translate(' + mx.toFixed(1) + ' ' + my.toFixed(1) + ')' });
            g.appendChild(svg('circle', { r: 10 }));
            g.appendChild(svg('path', { d: 'M-4 -4 4 4M4 -4 -4 4' }));
            const t2 = svg('title'); t2.textContent = ar.link ? '링크 풀기' : '선 지우기'; g.appendChild(t2);
            g.addEventListener('pointerdown', (e) => { e.stopPropagation(); removeArrow(ar); });
            gEdge.appendChild(g);
          }
        }
        if (temp) {
          const p1 = edgePoint(temp.rect, temp.to.x, temp.to.y, 5);
          gTemp.appendChild(svg('path', { d: 'M' + p1.x.toFixed(1) + ' ' + p1.y.toFixed(1) + 'L' + temp.to.x.toFixed(1) + ' ' + temp.to.y.toFixed(1), class: 'cv-arrow temp', 'marker-end': 'url(#mj-arrow)' }));
        }
      }

      // ── 위쪽 도구 줄 ──
      function drawBar() {
        clear(bar);
        const list = boards();
        const pick = h('select.select.cv-board', { 'aria-label': '캔버스 고르기', onchange: async () => {
          if (pick.value === '+') { const t = await promptBox('새 캔버스', '', '이름', '만들기'); if (t === null) { pick.value = boardId; return; } A.go(A.href.canvas(M.newBoard(st, t || '새 캔버스', A.now()))); }
          else A.go(A.href.canvas(pick.value));
        } }, list.map((b) => h('option', { value: b.id, selected: b.id === boardId }, b.data.title || '캔버스')), h('option', { value: '+' }, '＋ 새 캔버스…'));
        bar.appendChild(pick);
        bar.appendChild(h('button.btn.small', { type: 'button', onclick: () => { const r = cv.getBoundingClientRect(); const c = toWorld(r.left + r.width / 2, r.top + r.height / 2); const n = addNode({ id: U.uid('n_'), text: '', x: Math.round(c.x - 100), y: Math.round(c.y - 30), w: 200 }); setTimeout(() => openNode(n.id), 0); } }, icon('memo', 14), '메모'));
        bar.appendChild(h('button.btn.small' + (connect ? '.on' : ''), { type: 'button', 'aria-pressed': connect ? 'true' : 'false', title: '켜고 두 카드를 차례로 누르면 화살표(링크)로 잇습니다', onclick: () => { connect = !connect; connectFrom = null; markSel(); drawBar(); if (connect) flash('먼저 출발 카드를 누르세요'); } }, icon('arrow', 14), '잇기'));
        bar.appendChild(h('span.cv-sep'));
        bar.appendChild(ibtn('undo', '되돌리기 (⌘Z)', doUndo, undo.length ? '' : 'dim'));
        bar.appendChild(h('button.ibtn', { type: 'button', title: '작게', 'aria-label': '작게', onclick: () => zoomBy(1 / 1.2) }, '−'));
        bar.appendChild(h('button.cv-zoom', { type: 'button', title: '100% 로', onclick: () => zoomTo(1) }, Math.round(view.z * 100) + '%'));
        bar.appendChild(h('button.ibtn', { type: 'button', title: '크게', 'aria-label': '크게', onclick: () => zoomBy(1.2) }, '+'));
        bar.appendChild(ibtn('fit', '모두 보이게 맞추기', fit));
        bar.appendChild(ibtn('more', '캔버스 더 보기', (e) => menu(e.currentTarget, [
          { label: '이름 바꾸기', icon: 'edit', run: async () => { const t = await promptBox('캔버스 이름', board.title, '이름'); if (t && U.normText(t)) { const before = core(board); board.title = U.normText(t); commit(before); document.title = board.title + ' – 밑줄'; } } },
          { label: '이 캔버스 지우기', icon: 'trash', danger: true, run: async () => { if (!(await confirmBox('“' + board.title + '” 캔버스를 지울까요? 카드와 링크는 그대로 남습니다.', '지우기', true))) return; st.remove('bd', boardId); st.meta.set('lastBoard', null); A.go('#/canvas'); } },
        ])));
      }
      function zoomTo(z, cx, cy) {
        const r = cv.getBoundingClientRect();
        const px = cx === undefined ? r.width / 2 : cx - r.left, py = cy === undefined ? r.height / 2 : cy - r.top;
        const nz = Math.max(0.2, Math.min(2.5, z));
        view.x = px - ((px - view.x) / view.z) * nz; view.y = py - ((py - view.y) / view.z) * nz; view.z = nz;
        applyView(); saveView();
      }
      const zoomBy = (f, cx, cy) => zoomTo(view.z * f, cx, cy);
      function fit() {
        if (!board.nodes.length) { view = { x: 60, y: 60, z: 1 }; applyView(); saveView(); return; }
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const n of board.nodes) { const r = rectOf(n); x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }
        const r = cv.getBoundingClientRect();
        const z = Math.max(0.2, Math.min(1.25, Math.min((r.width - 120) / (x1 - x0), (r.height - 150) / (y1 - y0))));
        view = { z, x: (r.width - (x1 - x0) * z) / 2 - x0 * z, y: (r.height - (y1 - y0) * z) / 2 - y0 * z + 14 };
        applyView(); saveView();
      }

      // ── 왼쪽: 책 → 카드 ──
      let redrawList = null;
      const refreshPanel = () => { if (redrawList && (!openSrc || st.has('src', openSrc))) redrawList(); else drawPanel(); };
      function drawPanel() {
        const keepScroll = panel.querySelector('.cv-list') ? panel.querySelector('.cv-list').scrollTop : 0;
        const hadFocus = document.activeElement && document.activeElement.classList.contains('cv-find');
        clear(panel);
        const find = h('input.input.cv-find', { type: 'search', placeholder: openSrc ? '이 안에서 찾기' : '책 · 글 찾기', value: panelQuery, 'aria-label': '찾기' });
        find.addEventListener('input', () => { panelQuery = find.value; drawList(); });
        const list = h('div.cv-list');
        const terms = () => U.normText(panelQuery).toLowerCase().split(' ').filter(Boolean);
        function drawList() {
          clear(list);
          const onBoard = new Set(board.nodes.filter((n) => n.hl).map((n) => n.hl));
          const t = terms();
          if (!openSrc) {
            const srcs = st.list('src').filter((s) => !t.length || t.every((x) => (s.data.title + ' ' + (s.data.author || '')).toLowerCase().includes(x)))
              .sort((a, b) => (b.data.lastAt || b.data.created || 0) - (a.data.lastAt || a.data.created || 0));
            if (!srcs.length) { list.appendChild(h('p.cv-list-empty', st.list('src').length ? '찾는 것이 없습니다' : '아직 카드가 없습니다 — 먼저 하이라이트를 가져오세요')); return; }
            for (const s of srcs) {
              const n = M.highlightsOf(st, s.id).filter((d) => !d.data.discarded);
              const placed = n.filter((d) => onBoard.has(d.id)).length;
              list.appendChild(h('button.cv-srcrow', { type: 'button', onclick: () => { openSrc = s.id; panelQuery = ''; drawPanel(); } }, A.cover(s.id, s.data, 'mini'),
                h('span.cv-srcrow-main', h('span.cv-srcrow-title', s.data.title), h('span.cv-srcrow-sub', n.length + '장' + (placed ? ' · ' + placed + '장 놓음' : ''))), icon('right', 14)));
            }
            return;
          }
          const docs = M.highlightsOf(st, openSrc).filter((d) => !d.data.discarded && (!t.length || t.every((x) => (d.data.text + ' ' + (d.data.note || '')).toLowerCase().includes(x))));
          if (!docs.length) { list.appendChild(h('p.cv-list-empty', '카드가 없습니다')); return; }
          for (const d of docs) {
            const placed = onBoard.has(d.id);
            const row = h('div.cv-cardrow' + (placed ? '.placed' : ''), { tabindex: '0', role: 'button', dataset: { id: d.id }, title: placed ? '이미 캔버스에 있습니다 — 누르면 그 카드로 갑니다' : '끌어서 캔버스에 놓으세요 (두 번 누르거나 Enter 로도 놓습니다)' },
              h('span.cv-cardrow-text.serif', d.data.text || d.data.note), d.data.note && d.data.text ? h('span.cv-cardrow-note', d.data.note) : null, placed ? h('span.cv-placed', '놓음') : icon('grip', 14));
            row.addEventListener('pointerdown', (e) => startListDrag(e, d.id, row));
            row.addEventListener('dblclick', () => addCard(d.id));
            row.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addCard(d.id); } });
            row.addEventListener('click', () => { if (placed) addCard(d.id); });
            list.appendChild(row);
          }
        }
        if (openSrc && !st.has('src', openSrc)) openSrc = null;
        if (openSrc) {
          const s = st.data('src', openSrc);
          panel.appendChild(h('button.cv-back', { type: 'button', onclick: () => { openSrc = null; panelQuery = ''; drawPanel(); } }, icon('left', 14), '모든 책'));
          panel.appendChild(h('div.cv-open', A.cover(openSrc, s, 'mini'), h('span', s.title)));
        } else panel.appendChild(h('div.cv-panel-title', '카드 꺼내기'));
        panel.appendChild(find);
        panel.appendChild(list);
        drawList();
        redrawList = () => { const y = list.scrollTop; drawList(); list.scrollTop = y; };
        list.scrollTop = keepScroll;
        if (hadFocus) { find.focus(); find.setSelectionRange(find.value.length, find.value.length); }
      }
      function startListDrag(e, hlId, row) {
        if (e.button !== 0) return;
        const start = { x: e.clientX, y: e.clientY };
        let ghost = null;
        const move = (ev) => {
          if (!ghost) {
            if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
            ghost = row.cloneNode(true);
            ghost.classList.add('cv-ghost');
            ghost.style.width = row.offsetWidth + 'px';
            document.body.appendChild(ghost);
            document.body.classList.add('cv-dragging-card');
          }
          ghost.style.left = ev.clientX - 30 + 'px';
          ghost.style.top = ev.clientY - 18 + 'px';
          const r = cv.getBoundingClientRect();
          cv.classList.toggle('drop', ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom);
          ev.preventDefault();
        };
        const up = (ev) => {
          root.removeEventListener('pointermove', move, true); root.removeEventListener('pointerup', up, true); root.removeEventListener('pointercancel', up, true);
          if (!ghost) return;
          ghost.remove();
          document.body.classList.remove('cv-dragging-card');
          cv.classList.remove('drop');
          const r = cv.getBoundingClientRect();
          if (ev.type !== 'pointercancel' && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) {
            const p = toWorld(ev.clientX, ev.clientY);
            addCard(hlId, { x: p.x - NODE_W / 2, y: p.y - 30 });
          }
        };
        root.addEventListener('pointermove', move, true); root.addEventListener('pointerup', up, true); root.addEventListener('pointercancel', up, true);
      }

      // ── 판 움직이기 ──
      cv.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('.cv-node, .cv-bar, .cv-arrow-hit, .cv-arrow-x, .cv-link-badge')) return;
        cv.focus({ preventScroll: true });
        const start = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
        let moved = false;
        cv.setPointerCapture(e.pointerId);
        const move = (ev) => {
          if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 3) return;
          moved = true; cv.classList.add('panning');
          view.x = start.vx + ev.clientX - start.x; view.y = start.vy + ev.clientY - start.y;
          applyView();
        };
        const up = () => {
          cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up);
          try { cv.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          cv.classList.remove('panning');
          if (moved) saveView();
          else { if (sel || connectFrom) { sel = null; connectFrom = null; markSel(); drawSvg(); } }
        };
        cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      });
      cv.addEventListener('wheel', (e) => {
        if (e.target.closest('.cv-bar')) return;
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
        else { view.x -= e.deltaX; view.y -= e.deltaY; applyView(); saveView(); }
      }, { passive: false });
      const onKey = (e) => {
        if (Mitjul.ui.topModal()) return;
        const a = document.activeElement;
        if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return;
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); return; }
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === 'Escape') { if (connect || sel || connectFrom) { connect = false; connectFrom = null; sel = null; markSel(); drawSvg(); drawBar(); } return; }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (sel && sel.node) { e.preventDefault(); removeNode(sel.node); }
          else if (sel && sel.edge) { e.preventDefault(); const ar = arrows().find((x) => x.key === sel.edge); if (ar) removeArrow(ar); }
          return;
        }
        if (sel && sel.node && /^Arrow/.test(e.key)) {
          e.preventDefault();
          const n = nodeById(sel.node), before = core(board), d = e.shiftKey ? 40 : 10;
          if (e.key === 'ArrowLeft') n.x -= d; else if (e.key === 'ArrowRight') n.x += d; else if (e.key === 'ArrowUp') n.y -= d; else n.y += d;
          const el = els.get(n.id); el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
          rebond(); commit(before); drawSvg();
          return;
        }
        if (e.key === 'Enter' && sel && sel.node) { e.preventDefault(); openNode(sel.node); }
      };
      document.addEventListener('keydown', onKey);

      /** 저장소가 바뀌었다 (다른 기기 · 카드 고침): 판을 다시 읽는다 */
      function reload(force) {
        if (dragging) { pendingReload = true; return; }
        pendingReload = false;
        const fresh = st.data('bd', boardId);
        if (!fresh) { A.go('#/canvas'); return; }
        const next = { title: fresh.title, nodes: fresh.nodes || [], edges: fresh.edges || [], bonds: fresh.bonds || [] };
        const changed = core(next) !== core(board);
        if (changed) board = clone(next);
        if (!nodesBox.querySelector('.editing')) { renderNodes(); rebond(); }   // 카드의 글·메모가 바뀌었을 수 있어서 늘 다시 그린다
        drawSvg(); refreshPanel(); drawBar();
      }
      A.views.canvas.onStore = () => reload(false);

      hint.appendChild(h('span', '카드를 다른 카드 ', h('b', '가까이'), ' 가져가면 치즈처럼 붙습니다 · ', h('b', '●'), ' 를 끌어 다른 카드에 놓으면 화살표(링크) · Shift+끌기 = 붙은 덩어리째'));
      renderNodes();
      rebond();
      applyView();
      drawSvg(); drawBar(); drawPanel();
      const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => drawSvg()) : null;
      if (ro) ro.observe(nodesBox);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (cv.isConnected) drawSvg(); });
      return () => { document.removeEventListener('keydown', onKey); if (ro) ro.disconnect(); A.views.canvas.onStore = null; document.body.classList.remove('cv-dragging-card'); };
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
