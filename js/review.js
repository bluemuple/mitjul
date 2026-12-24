/*
 * 밑줄 – 오늘의 복습 · Master (빈칸 채우기 / 질문과 답) · 퀴즈 풀기
 */
(function (root) {
  'use strict';
  const Mitjul = root.Mitjul;
  const { h, clear, icon, ibtn, toast, modal, menu, autosize } = Mitjul.ui;
  const U = Mitjul.util, M = Mitjul.model, S = Mitjul.srs;
  const A = Mitjul.app;

  // ── Master 창 ──
  /**
   * 카드를 퀴즈로 만든다. opts: { tab: 'cloze'|'qa', onDone({ cards }) }
   *  · 빈칸 채우기: 낱말을 더블클릭하면 그 자리가 밑줄(빈칸)이 된다. 여러 낱말은 끌어서 고른다.
   *  · 질문과 답: 문장을 보고 질문과 답을 적는다.
   */
  function masterDialog(hlId, opts) {
    const o = opts || {};
    const st = A.store;
    const hl = st.data('hl', hlId);
    if (!hl) return null;
    const existing = M.cardsOf(st, hlId);
    const clozeCard = existing.find((c) => c.data.type === 'cloze');
    const text = hl.text || '';
    // 원문이 바뀌어 빈칸 자리가 안 맞으면 처음부터
    let ranges = clozeCard && (clozeCard.data.text || text) === text ? M.normRanges(clozeCard.data.ranges, text.length) : [];
    let qas = existing.filter((c) => c.data.type === 'qa').map((c) => ({ id: c.id, q: c.data.q, a: c.data.a }));
    if (!qas.length) qas.push({ id: null, q: '', a: '' });
    let tab = o.tab || (clozeCard || !qas[0].id ? 'cloze' : 'qa');
    if (!text) tab = 'qa';

    const tabs = h('div.tabs', { role: 'tablist' });
    const pane = h('div.master-pane');
    const src = st.data('src', hl.src) || {};
    const body = h('div.master', h('div.master-src', A.cover(hl.src, src, 'mini'), h('span', src.title || '')), tabs, pane);

    const drawTabs = () => {
      clear(tabs);
      const mk = (id, label, en, n) => h('button.tab' + (tab === id ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': tab === id ? 'true' : 'false', disabled: id === 'cloze' && !text, onclick: () => { collect(); tab = id; drawTabs(); drawPane(); } },
        h('span.tab-label', label), h('span.tab-en', en), n ? h('span.tab-n', String(n)) : null);
      tabs.appendChild(mk('cloze', '빈칸 채우기', 'Cloze Deletion', ranges.length));
      tabs.appendChild(mk('qa', '질문과 답', 'Question & Answer', qas.filter((x) => x.q.trim() && x.a.trim()).length));
    };
    /** 질문·답 입력 칸의 글을 모은다 */
    const collect = () => {
      if (tab !== 'qa') return;
      const rows = pane.querySelectorAll('.qa-row');
      qas = Array.from(rows).map((r) => ({ id: r.dataset.id || null, q: r.querySelector('.qa-q').value, a: r.querySelector('.qa-a').value }));
    };

    // 글자 자리 찾기: 화면의 (노드, 위치) → 원문에서의 위치
    const offsetOf = (node, off) => {
      const span = node.nodeType === 3 ? node.parentNode : node;
      const host = span && span.closest ? span.closest('[data-s]') : null;
      if (!host) return -1;
      const base = Number(host.dataset.s);
      if (node.nodeType === 3) return base + off;
      return base + (off ? host.textContent.length : 0);
    };
    const pointOffset = (x, y) => {
      let node = null, off = 0;
      if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (r) { node = r.startContainer; off = r.startOffset; } }
      else if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (p) { node = p.offsetNode; off = p.offset; } }
      return node ? offsetOf(node, off) : -1;
    };

    let unhid = null;
    function drawCloze() {
      const editor = h('div.cloze-edit.serif', { tabindex: '0', 'aria-label': '가릴 낱말을 더블클릭하세요' });
      let at = 0;
      for (const p of M.clozeParts(text, ranges)) {
        editor.appendChild(h('span' + (p.hide ? '.blank' : ''), { dataset: { s: String(at) }, title: p.hide ? '누르면 빈칸이 풀립니다' : null }, p.t));
        at += p.t.length;
      }
      const float = h('button.cloze-float', { type: 'button', hidden: true }, '빈칸으로');
      const redraw = () => { drawTabs(); drawPane(); };
      editor.addEventListener('dblclick', (e) => {
        e.preventDefault();
        const idx = pointOffset(e.clientX, e.clientY);
        const sel = root.getSelection && root.getSelection();
        if (sel) sel.removeAllRanges();
        if (idx < 0) return;
        const w = M.wordRange(text, idx);
        if (!w) return;
        // 가려진 낱말을 더블클릭하면 첫 번째 누름에서 이미 풀렸다 — 다시 가리지 않는다
        if (unhid && Date.now() - unhid.t < 700 && w[0] < unhid.e && unhid.s < w[1]) { unhid = null; return; }
        ranges = M.toggleRange(ranges, w[0], w[1], text.length);
        redraw();
      });
      editor.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('.blank');
        if (!b && e.detail === 1) unhid = null;   // 새로 누르기 시작했다 — 앞서 푼 기록은 잊는다
        if (!b || e.detail > 1) return;
        const s = Number(b.dataset.s);
        const hit = ranges.find((r) => r[0] === s);
        if (hit) unhid = { s: hit[0], e: hit[1], t: Date.now() };
        ranges = ranges.filter((r) => r[0] !== s);
        redraw();
      });
      // 끌어서 여러 낱말 고르기
      const selRange = () => {
        const sel = root.getSelection && root.getSelection();
        if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
        const r = sel.getRangeAt(0);
        if (!editor.contains(r.startContainer) || !editor.contains(r.endContainer)) return null;
        let s = offsetOf(r.startContainer, r.startOffset), e = offsetOf(r.endContainer, r.endOffset);
        if (s < 0 || e < 0) return null;
        if (s > e) { const t = s; s = e; e = t; }
        while (s < e && /\s/.test(text[s])) s++;
        while (e > s && /\s/.test(text[e - 1])) e--;
        return e > s ? { s, e, rect: r.getBoundingClientRect() } : null;
      };
      editor.addEventListener('mouseup', (e) => {
        if (e.detail > 1) { float.hidden = true; return; }
        setTimeout(() => {
          const r = selRange();
          if (!r) { float.hidden = true; return; }
          const host = pane.getBoundingClientRect();
          float.hidden = false;
          float.style.left = Math.max(0, Math.min(host.width - 90, r.rect.left + r.rect.width / 2 - host.left - 40)) + 'px';
          float.style.top = (r.rect.top - host.top - 38) + 'px';
        }, 0);
      });
      float.addEventListener('mousedown', (e) => e.preventDefault());
      float.addEventListener('click', () => {
        const r = selRange();
        float.hidden = true;
        if (!r) return;
        root.getSelection().removeAllRanges();
        // 이미 가려진 곳과 겹치면 먼저 풀고 새로 가린다
        ranges = M.normRanges(ranges.filter((x) => !(x[0] < r.e && r.s < x[1])).concat([[r.s, r.e]]), text.length);
        redraw();
      });
      editor.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const r = selRange();
        if (!r) return;
        e.preventDefault(); e.stopPropagation();
        root.getSelection().removeAllRanges();
        ranges = M.normRanges(ranges.filter((x) => !(x[0] < r.e && r.s < x[1])).concat([[r.s, r.e]]), text.length);
        redraw();
      });
      pane.appendChild(h('p.master-help', h('b', '가릴 낱말을 더블클릭'), '하세요. 그 자리가 밑줄로 바뀌고, 복습 때 그 낱말을 직접 입력해 맞춥니다. 여러 낱말을 한 빈칸으로 만들려면 끌어서 고르세요.'));
      pane.appendChild(editor);
      pane.appendChild(float);
      if (ranges.length) {
        pane.appendChild(h('div.cloze-words', h('span.cloze-words-label', '가린 낱말'), ranges.map((r) => h('span.tag', text.slice(r[0], r[1]), h('button.tag-x', { type: 'button', title: '빈칸 풀기', 'aria-label': text.slice(r[0], r[1]) + ' 빈칸 풀기', onclick: () => { ranges = ranges.filter((x) => x !== r); redraw(); } }, icon('x', 11)))),
          h('button.linkish', { type: 'button', onclick: () => { ranges = []; redraw(); } }, '모두 풀기')));
        pane.appendChild(h('div.cloze-preview', h('span.cloze-preview-label', '복습 때는 이렇게 보입니다'), h('p.serif', M.clozeParts(text, ranges).map((p) => (p.hide ? h('span.blank.line', '\u00a0'.repeat(Math.max(4, Math.min(18, p.t.length + 1)))) : p.t)))));
      } else pane.appendChild(h('p.master-none', '아직 가린 낱말이 없습니다.'));
    }
    function drawQA() {
      pane.appendChild(h('p.master-help', '문장을 보고 ', h('b', '질문과 답'), '을 만드세요. 복습 때 질문만 보여 주고, 답을 떠올린 뒤 맞춰 봅니다.'));
      if (text) pane.appendChild(h('blockquote.master-quote.serif', text));
      if (hl.note) pane.appendChild(h('p.master-note', icon('note', 13), hl.note));
      const list = h('div.qa-list');
      qas.forEach((x, i) => {
        const q = autosize(h('textarea.input.qa-q', { rows: 1, placeholder: '질문', 'aria-label': '질문 ' + (i + 1) }, x.q));
        const a = autosize(h('textarea.input.qa-a', { rows: 1, placeholder: '답', 'aria-label': '답 ' + (i + 1) }, x.a));
        list.appendChild(h('div.qa-row', { dataset: { id: x.id || '' } }, h('span.qa-n', 'Q' + (i + 1)), h('div.qa-fields', q, a),
          ibtn('trash', '이 질문 지우기', () => { collect(); qas.splice(i, 1); if (!qas.length) qas.push({ id: null, q: '', a: '' }); drawTabs(); drawPane(); })));
      });
      pane.appendChild(list);
      pane.appendChild(h('button.btn.small', { type: 'button', onclick: () => { collect(); qas.push({ id: null, q: '', a: '' }); drawPane(); const all = pane.querySelectorAll('.qa-q'); if (all.length) all[all.length - 1].focus(); } }, icon('plus', 14), '질문 더하기'));
    }
    function drawPane() {
      clear(pane);
      pane.className = 'master-pane ' + tab;
      if (tab === 'cloze') drawCloze(); else drawQA();
    }

    function save() {
      collect();
      const half = qas.find((x) => (x.q.trim() && !x.a.trim()) || (!x.q.trim() && x.a.trim()));
      if (half) { toast('질문과 답을 둘 다 적어 주세요', { error: true }); tab = 'qa'; drawTabs(); drawPane(); return; }
      let made = 0;
      st.batch(() => {
        const before = M.cardsOf(st, hlId).length;
        M.saveCloze(st, hlId, ranges, A.now());
        const keep = new Set();
        for (const x of qas) {
          if (!x.q.trim()) continue;
          const id = M.saveQA(st, hlId, x.q, x.a, x.id, A.now());
          if (id) keep.add(id);
        }
        for (const c of M.cardsOf(st, hlId).slice()) if (c.data.type === 'qa' && !keep.has(c.id)) M.deleteCard(st, c.id);
        made = M.cardsOf(st, hlId).length - before;
      });
      const n = M.cardsOf(st, hlId).length;
      saved = true;
      m.close();
      toast(n ? (made > 0 ? '퀴즈로 만들었습니다 — 내일부터 복습에 나옵니다' : '퀴즈를 저장했습니다') : '퀴즈를 모두 없앴습니다');
    }
    let saved = false;
    const m = modal({
      title: 'Master — 퀴즈로 만들기', cls: 'master-modal', body,
      footer: [h('span.foot-note', '퀴즈는 잊을 만할 때(망각곡선) 다시 나옵니다'), h('button.btn', { type: 'button', onclick: () => m.close() }, '취소'), h('button.btn.primary', { type: 'button', onclick: save }, '저장')],
      onClose: () => { if (o.onDone) o.onDone({ saved, cards: M.cardsOf(st, hlId).length }); },
    });
    m.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } });
    drawTabs();
    drawPane();
    return m;
  }
  A.masterDialog = masterDialog;

  // ── 오늘의 복습 ──
  const RATE = [
    { r: S.AGAIN, label: '다시', cls: 'again', key: '1' },
    { r: S.HARD, label: '어려움', cls: 'hard', key: '2' },
    { r: S.GOOD, label: '알맞음', cls: 'good', key: '3' },
    { r: S.EASY, label: '쉬움', cls: 'easy', key: '4' },
  ];

  A.views.review = {
    title: '오늘의 복습', live: true, full: true,
    render(main) {
      const st = A.store;
      const stage = h('div.review');
      main.appendChild(stage);
      let queue = null, item = null, phase = 'ask', verdicts = null, suggest = S.GOOD, disposeAudio = null, lastDone = null;

      const next = () => { queue = M.buildQueue(st, A.now()); item = queue.items[0] || null; phase = 'ask'; verdicts = null; draw(); };
      const keepItem = () => {   // 다른 기기에서 맞춰져 들어온 변경: 보던 카드가 그대로 있으면 그대로 둔다
        const q = M.buildQueue(st, A.now());
        if (item && q.items.some((i) => i.id === item.id)) { queue = q; if (phase === 'ask' && !stage.querySelector('input:focus, textarea:focus')) draw(); else drawTop(); }
        else if (!Mitjul.ui.topModal()) next();
      };

      const top = h('div.review-top');
      const body = h('div.review-body');
      stage.appendChild(top);
      stage.appendChild(body);

      function drawTop() {
        clear(top);
        const total = queue.done + queue.left;
        const streak = M.streak(st, A.now());
        top.appendChild(h('a.review-exit', { href: '#/', title: '홈으로 (Esc)' }, icon('back', 16), '홈'));
        top.appendChild(h('div.review-progress', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(queue.done) },
          h('div.progress-bar', h('div.progress-fill', { style: { width: (total ? (queue.done / total) * 100 : 100) + '%' } })),
          h('span.progress-text', item ? (queue.done + 1) + ' / ' + total : queue.done + '장 끝')));
        top.appendChild(h('span.review-streak', { title: '이어서 복습한 날' }, icon('fire', 15), streak + '일째'));
      }

      function draw() {
        if (disposeAudio) { disposeAudio(); disposeAudio = null; }
        A.stopAudio();
        drawTop();
        clear(body);
        if (!item) { drawDone(); return; }
        if (item.kind === 'quiz') drawQuiz(); else drawHighlight();
      }

      function header(hlId) {
        const hl = st.data('hl', hlId) || {};
        const src = st.data('src', hl.src) || { title: '', type: 'book' };
        return h('a.rv-src', { href: A.href.src(hl.src), title: '이 ' + (M.TYPES[src.type] || M.TYPES.book).label + '의 카드 모두 보기' }, A.cover(hl.src, src, 'small'),
          h('span.rv-src-text', h('span.rv-title', src.title || '제목 없음'), h('span.rv-author', [src.author, A.locText(hl)].filter(Boolean).join(' · '))));
      }

      // ── 읽기 카드 ──
      function drawHighlight() {
        const id = item.id;
        const hl = st.data('hl', id);
        if (!hl) { next(); return; }
        const card = h('article.rv-card', { dataset: { id, kind: 'hl' } }, header(id));
        if (hl.text) card.appendChild(h('blockquote.rv-text.serif', hl.text));
        else if (hl.media && !hl.note) card.appendChild(h('blockquote.rv-text.no-text', '받아 적은 글이 없는 구간입니다 — 들어 보고 ⋯ › 문장 고치기 로 적어 넣을 수 있어요'));
        if (hl.media && hl.media.audio) { const p = A.audioPlayer(id, hl); disposeAudio = p._dispose; card.appendChild(p); }
        card.appendChild(A.noteBlock(id, { always: true }));
        card.appendChild(A.tagEditor(id, { cls: 'rv-tags' }));
        const ln = M.linksOf(st, id);
        if (ln.out.length || ln.in.length) {
          card.appendChild(h('div.links', ln.out.concat(ln.in.filter((x) => !ln.out.includes(x))).map((x) => {
            const o = st.data('hl', x);
            return o ? h('a.link-chip.' + (ln.out.includes(x) ? (ln.in.includes(x) ? 'both' : 'out') : 'in'), { href: A.href.card(x) }, h('span.link-dir', ln.out.includes(x) ? (ln.in.includes(x) ? '↔' : '→') : '←'), h('span.link-text', A.snippet(o.text || o.note, 34))) : null;
          })));
        }
        card.appendChild(h('div.rv-tools',
          ibtn('heart', hl.fav ? '즐겨찾기에서 빼기' : '즐겨찾기', () => { M.toggleFav(st, id); draw(); }, hl.fav ? 'on fav' : 'fav'),
          ibtn('link', '다른 카드에 링크', () => A.linkPicker(id, draw)),
          ibtn('eye', '카드 크게 보기', () => A.openCardModal(id, { onClose: () => { if (!st.data('hl', id)) next(); else keepItem(); } }))));
        body.appendChild(card);

        const rv = st.data('rv', id);
        const days = S.previewSeen(rv, A.now(), M.srcFactor(st, hl.src) || 1);
        const f = (rv && rv.f) || 1;
        body.appendChild(h('div.rv-actions',
          h('button.act.discard', { type: 'button', title: '버리기 — 다시 보지 않기 (D)', onclick: discard }, icon('x', 20), h('span', '버리기'), h('kbd', 'D')),
          h('button.act.master', { type: 'button', title: 'Master — 퀴즈로 만들기 (M)', onclick: master }, icon('master', 20), h('span', 'Master'), h('kbd', 'M')),
          h('button.act.freq', { type: 'button', title: '빈도 — 얼마나 자주 볼지 (F)', onclick: (e) => freqMenu(e.currentTarget) }, icon('freq', 20), h('span', '빈도'), h('kbd', 'F')),
          h('button.act.keep', { type: 'button', title: '간직 — ' + U.fmtInterval(days) + ' 다시 봅니다 (Space)', onclick: keep }, icon('check', 20), h('span', '간직'), h('kbd', '␣'))));
        body.appendChild(h('p.rv-hint', '간직하면 ', h('b', U.fmtInterval(days)), ' 다시 보여 드립니다' + (f !== 1 ? ' (빈도 ×' + f + ')' : '')));

        function keep() { M.recordSeen(st, id, A.now()); lastDone = { id, kind: 'seen' }; next(); }
        function discard() {
          M.recordDiscard(st, id, A.now());
          toast('버렸습니다 — 다시 나오지 않습니다', { action: { label: '되돌리기', run: () => M.setDiscarded(st, id, false) } });
          next();
        }
        function master() {
          masterDialog(id, { onDone: (r) => { if (r.cards > 0) { M.recordMastered(st, id, A.now()); next(); } } });
        }
        function freqMenu(anchor) {
          const set = (v) => { M.setCardFreq(st, id, v, A.now()); draw(); };
          menu(anchor, [
            { note: '이 카드를 얼마나 자주 볼까요' },
            { label: '더 자주 (간격 절반)', checked: f === 0.5, run: () => set(0.5) },
            { label: '보통', checked: f === 1, run: () => set(1) },
            { label: '덜 자주 (간격 2배)', checked: f === 2, run: () => set(2) },
            { label: '아주 가끔 (간격 4배)', checked: f === 4, run: () => set(4) },
            { sep: true },
            { label: '내일 다시 보기', icon: 'clock', run: () => { M.recordSnooze(st, id, A.now(), 1); next(); } },
          ]);
        }
        actions = { ' ': keep, Enter: keep, ArrowRight: keep, d: discard, m: master, f: () => freqMenu(body.querySelector('.act.freq')) };
      }

      // ── 퀴즈 카드 ──
      function drawQuiz() {
        const c = st.data('mc', item.card);
        const hl = st.data('hl', item.hl);
        if (!c || !hl) { next(); return; }
        const card = h('article.rv-card.quiz', { dataset: { id: item.card, kind: 'quiz', type: c.type } }, header(item.hl),
          h('div.rv-kind', icon('master', 13), c.type === 'cloze' ? '빈칸 채우기' : '질문과 답', item.again ? h('span.pill.again', '다시 한 번') : null));
        body.appendChild(card);
        const text = c.type === 'cloze' ? (c.text || hl.text || '') : '';
        const inputs = [];
        const rateRow = () => {
          const rv = st.data('rv', item.card);
          const row = h('div.rv-rate');
          for (const x of RATE) {
            const days = S.preview(rv, x.r, A.now());
            row.appendChild(h('button.rate.' + x.cls + (suggest === x.r ? '.suggest' : ''), { type: 'button', onclick: () => grade(x.r) }, h('span.rate-label', x.label), h('span.rate-when', x.r === S.AGAIN ? '10분 뒤' : U.fmtInterval(days)), h('kbd', x.key)));
          }
          return row;
        };
        const grade = (r) => { M.recordQuiz(st, item.card, r, A.now()); lastDone = { id: item.card, kind: 'quiz' }; next(); };
        const original = () => h('details.rv-original', h('summary', '원문과 메모 보기'), hl.text ? h('blockquote.serif', hl.text) : null, hl.note ? h('p.rv-orig-note', icon('note', 13), hl.note) : null,
          h('a.linkish', { href: A.href.card(item.hl) }, '카드 열기'));

        if (c.type === 'cloze') {
          const parts = M.clozeParts(text, c.ranges);
          const p = h('p.rv-text.serif.cloze');
          parts.forEach((part) => {
            if (!part.hide) { p.appendChild(document.createTextNode(part.t)); return; }
            const i = inputs.length;
            if (phase === 'ask') {
              const inp = h('input.cloze-in', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': '빈칸 ' + (i + 1), style: { width: Math.max(3.2, Math.min(22, part.t.length * 0.62 + 1.6)) + 'em' } });
              inp.addEventListener('keydown', (e) => {
                if (e.isComposing) return;
                if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const nx = inputs[i + 1]; if (nx && !nx.el.value) nx.el.focus(); else check(); }
              });
              inputs.push({ el: inp, answer: part.t });
              p.appendChild(inp);
            } else {
              const v = verdicts[i];
              inputs.push({ answer: part.t });
              p.appendChild(h('span.cloze-out.' + v.r, { title: v.r === 'wrong' ? '입력: ' + (v.typed || '(없음)') : null }, part.t, v.r !== 'exact' && v.typed ? h('span.cloze-typed', v.typed) : null));
            }
          });
          card.appendChild(p);
          if (phase === 'ask') {
            card.appendChild(h('div.rv-quiz-actions',
              h('button.btn', { type: 'button', onclick: () => { verdicts = inputs.map((x) => ({ r: 'wrong', typed: x.el.value })); suggest = S.AGAIN; phase = 'answer'; draw(); } }, '모르겠어요'),
              h('button.btn.primary', { type: 'button', onclick: check }, '확인', h('kbd', '↩'))));
            setTimeout(() => { if (inputs[0] && inputs[0].el.isConnected) inputs[0].el.focus(); }, 30);
            actions = {};
          } else {
            const wrong = verdicts.filter((v) => v.r === 'wrong').length, close = verdicts.filter((v) => v.r === 'close').length;
            card.appendChild(h('p.rv-verdict.' + (wrong ? 'bad' : close ? 'near' : 'ok'), wrong ? (verdicts.length > 1 ? verdicts.length + '개 가운데 ' + wrong + '개 틀렸어요' : '아쉬워요 — 답을 확인하세요') : close ? '거의 맞았어요 (철자 조금 다름)' : '맞았어요!'));
            card.appendChild(original());
            body.appendChild(rateRow());
            actions = { Enter: () => grade(suggest), ' ': () => grade(suggest), 1: () => grade(1), 2: () => grade(2), 3: () => grade(3), 4: () => grade(4) };
          }
          function check() {
            verdicts = inputs.map((x) => ({ r: U.checkAnswer(x.el.value, x.answer), typed: x.el.value }));
            suggest = verdicts.some((v) => v.r === 'wrong') ? S.AGAIN : verdicts.some((v) => v.r === 'close') ? S.HARD : S.GOOD;
            phase = 'answer';
            draw();
          }
        } else {
          card.appendChild(h('p.rv-question', h('span.q-mark', 'Q'), c.q));
          if (phase === 'ask') {
            const ta = autosize(h('textarea.input.rv-answer', { rows: 2, placeholder: '답을 떠올려 적어 보세요 (안 적어도 됩니다)', 'aria-label': '내 답' }));
            ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.stopPropagation(); show(); } });
            card.appendChild(ta);
            card.appendChild(h('div.rv-quiz-actions', h('button.btn.primary', { type: 'button', onclick: show }, '답 보기', h('kbd', '↩'))));
            setTimeout(() => { if (ta.isConnected) ta.focus(); }, 30);
            actions = {};
            function show() {
              const typed = ta.value.trim();
              const r = typed ? U.checkAnswer(typed, c.a) : null;
              verdicts = [{ r, typed }];
              suggest = r === 'exact' ? S.GOOD : r === 'close' ? S.HARD : S.GOOD;
              phase = 'answer';
              draw();
            }
          } else {
            const v = verdicts[0] || {};
            if (v.typed) card.appendChild(h('p.rv-mine', h('span.q-mark.mine', '내 답'), v.typed, v.r === 'exact' ? h('span.pill.ok', '같아요') : null));
            card.appendChild(h('p.rv-answer-show', h('span.q-mark.a', 'A'), c.a));
            card.appendChild(h('p.rv-verdict.self', '스스로 채점하세요 — 떠올린 답이 맞았나요?'));
            card.appendChild(original());
            body.appendChild(rateRow());
            actions = { Enter: () => grade(suggest), ' ': () => grade(suggest), 1: () => grade(1), 2: () => grade(2), 3: () => grade(3), 4: () => grade(4) };
          }
        }
      }

      // ── 끝 ──
      function drawDone() {
        actions = {};
        const total = st.list('hl').length;
        if (!total) {
          body.appendChild(A.empty('아직 카드가 없습니다', '킨들 하이라이트를 가져오거나, 확장 프로그램으로 글에 밑줄을 그어 보세요.', [h('a.btn.primary', { href: '#/import' }, '가져오기')]));
          return;
        }
        const day = M.dayData(st, A.now());
        const streak = M.streak(st, A.now());
        const more = M.buildQueue(st, A.now()).pool;
        const box = h('div.rv-done', h('div.rv-done-mark', icon('check', 34)),
          h('h2', queue.done ? '오늘의 복습을 마쳤어요' : '오늘은 볼 카드가 없어요'),
          h('p', queue.done ? '카드 ' + queue.done + '장' + (day.quiz ? ' · 퀴즈 ' + day.quiz + '개 가운데 ' + day.ok + '개 정답' : '') + ' · ' + streak + '일째 이어 가는 중' : '새 하이라이트를 모으면 여기에 나타납니다.'),
          h('div.rv-done-actions',
            (more.due + more.fresh) > 0 || queue.quizDue > 0 ? h('button.btn.primary', { type: 'button', onclick: () => { M.addExtra(st, A.now(), 5); next(); } }, '5장 더 보기') : null,
            h('a.btn', { href: '#/' }, '홈으로')));
        body.appendChild(box);
      }

      let actions = {};
      const onKey = (e) => {
        if (Mitjul.ui.topModal() || e.metaKey || e.ctrlKey || e.altKey) return;
        const a = document.activeElement;
        const typing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
        if (e.key === 'Escape' && !typing) { A.go('#/'); return; }
        if (typing) return;
        if (a && a.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) return;   // 단추에 초점이 있으면 그 단추가 눌린다
        const fn = actions[e.key] || actions[e.key.toLowerCase()];
        if (fn) { e.preventDefault(); fn(); }
      };
      document.addEventListener('keydown', onKey);
      A.views.review.onStore = keepItem;
      next();
      return () => { document.removeEventListener('keydown', onKey); if (disposeAudio) disposeAudio(); A.stopAudio(); };
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
