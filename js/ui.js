/*
 * 밑줄 – 화면 도우미: 요소 만들기 · 아이콘 · 알림 · 대화 상자 · 메뉴
 */
(function (root) {
  'use strict';
  const Mitjul = (root.Mitjul = root.Mitjul || {});
  const U = Mitjul.util;

  // 링크 · 그림 주소로 써도 되는 것만 속성으로 만든다 — javascript: · data: · vbscript: 같은 주소는 버린다.
  // (저장된 문서는 다른 사이트 · 가져온 파일 · 서버에서 온 것이라, 주소 칸에 무엇이 들어 있을지 믿을 수 없다)
  const URL_ATTR = new Set(['href', 'src', 'action', 'formaction', 'poster', 'data', 'xlink:href', 'ping']);
  function safeLink(v, attr) {
    const s = String(v).replace(/[\u0000-\u0020\u007f-\u009f]+/g, '');
    const m = /^([a-zA-Z][a-zA-Z0-9+.\-]*):/.exec(s);
    if (!m) return true;   // 이 사이트 안의 주소 (#/… · privacy.html)
    const scheme = m[1].toLowerCase();
    if (scheme === 'http' || scheme === 'https' || scheme === 'mailto' || scheme === 'blob' || scheme === 'kindle' || scheme === 'chrome-extension') return true;
    return attr === 'src' && /^data:image\/(png|jpeg|gif|webp|svg\+xml)[;,]/i.test(s);
  }

  /** h('div.card', { onclick }, 'text', child…) */
  function h(spec, attrs, ...kids) {
    const m = String(spec).split('.');
    const tagId = m[0].split('#');
    const el = document.createElement(tagId[0] || 'div');
    if (tagId[1]) el.id = tagId[1];
    if (m.length > 1) el.className = m.slice(1).join(' ');
    if (attrs && (attrs instanceof Node || typeof attrs !== 'object' || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v === undefined || v === null || v === false) continue;
        // on… 은 함수일 때만 듣는다. 글자로 된 on… 속성은 만들지 않는다 — 문서의 칸에 객체가 들어 있어 속성으로 읽혀도 스크립트가 되지 않게
        if (/^on/i.test(k)) { if (typeof v === 'function') el.addEventListener(k.slice(2), v); }
        else if (k === 'srcdoc' || (URL_ATTR.has(k.toLowerCase()) && !safeLink(v, k.toLowerCase()))) continue;
        else if (k === 'class') el.className = (el.className ? el.className + ' ' : '') + v;
        else if (k === 'style' && typeof v === 'object') { for (const p in v) { if (p.startsWith('--')) el.style.setProperty(p, String(v[p])); else el.style[p] = v[p]; } }
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected' || k === 'draggable' || k === 'hidden' || k === 'textContent') el[k] = v;
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    add(el, kids);
    return el;
  }
  function add(el, kids) {
    for (const k of kids) {
      if (k === undefined || k === null || k === false) continue;
      if (Array.isArray(k)) add(el, k);
      else el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
    }
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  // ── 아이콘 (24×24, 선) ──
  const ICONS = {
    home: 'M3 10.5 12 3l9 7.5M5 9.5V20h5v-6h4v6h5V9.5',
    cards: 'M4 7h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM6 4h13a2 2 0 0 1 2 2v10',
    book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4zM5 17a3 3 0 0 1 3-3h11',
    article: 'M5 3h11l4 4v14H5V3zM15 3v5h5M8.5 12h8M8.5 15.5h8M8.5 8.5h3',
    mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7',
    video: 'M3 6h13a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM17 10.5 22 7v10l-5-3.5',
    heart: 'M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z',
    tag: 'M3 12.5V4h8.5l9 9-8.5 8.5-9-9zM7.5 8.5h.01',
    search: 'M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13zM15.5 15.5 21 21',
    canvas: 'M4 4h6v5H4zM14 15h6v5h-6zM14 4h6v5h-6zM7 9v5.5a3 3 0 0 0 3 3h4M10 6.5h4',
    graph: 'M6 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 21.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8.4 5.6l7.2 1M6.7 7.4l1.8 9.2M11.2 18.5l5.4-.4M17.6 9.4l.7 6.6',
    import: 'M12 3v12M7 10.5l5 5 5-5M4 20.5h16',
    export: 'M12 16V4M7 8.5l5-5 5 5M4 20.5h16',
    settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7.7 7.7 0 0 1-1.7 1l-.3 2H11l-.3-2a7.7 7.7 0 0 1-1.7-1l-1.9.7-2-3.4 1.6-1.2a7.6 7.6 0 0 1 0-2L5.1 10.3l2-3.4 1.9.7a7.7 7.7 0 0 1 1.7-1l.3-2h4.1l.3 2a7.7 7.7 0 0 1 1.7 1l1.9-.7 2 3.4-1.6 1.2a7.6 7.6 0 0 1 0 2z',
    plus: 'M12 5v14M5 12h14',
    x: 'M6 6l12 12M18 6 6 18',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    trash: 'M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5',
    edit: 'M4 20h4L19.5 8.5l-4-4L4 16v4zM13.5 6.5l4 4',
    link: 'M10 14a4 4 0 0 0 5.7 0l3.3-3.3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-5.7 0L5 13.3A4 4 0 0 0 10.7 19l1.2-1.2',
    copy: 'M9 9h10v11H9zM5 15V4h10',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    play: 'M7 4.5v15l12-7.5z',
    pause: 'M8 5v14M16 5v14',
    note: 'M5 4h14v11l-5 5H5V4zM14 20v-5h5M8.5 9h7M8.5 12.5h4',
    master: 'M13 2.5 5 13.5h6l-1 8 8-11h-6l1-8z',
    left: 'M15 5l-7 7 7 7',
    right: 'M9 5l7 7-7 7',
    down: 'M5 9l7 7 7-7',
    external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    freq: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
    sync: 'M20 11a8 8 0 0 0-14.3-4.3L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14.3 4.3L20 15.5M20 20v-4.5h-4.5',
    fire: 'M12 21a6.5 6.5 0 0 0 6.5-6.5c0-3-1.8-4.6-3-6.5-.9 1.6-1.6 2.2-2.5 2.5.3-3-1-5.6-3.5-7.5.3 3.3-4 6.2-4 11.5A6.5 6.5 0 0 0 12 21z',
    undo: 'M8 5 3.5 9.5 8 14M4 9.5h10a5.5 5.5 0 0 1 0 11h-3',
    arrow: 'M4 12h15M13.5 6.5 19 12l-5.5 5.5',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2',
    chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
    eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
    back: 'M11 6l-6 6 6 6M5 12h14',
    fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
    memo: 'M4 5h16v10H9l-5 4V5z',
    kindle: 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM8.5 7h7M8.5 10.5h7M8.5 14h4M11 18h2',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  };
  function icon(name, size) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', size || 18); s.setAttribute('height', size || 18);
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.7'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true');
    s.classList.add('ic');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', ICONS[name] || ICONS.more);
    s.appendChild(p);
    return s;
  }
  /** 아이콘 단추 */
  function ibtn(name, title, onclick, cls) {
    return h('button.ibtn' + (cls ? '.' + cls : ''), { type: 'button', title, 'aria-label': title, onclick: (e) => { e.stopPropagation(); onclick(e); } }, icon(name));
  }

  // ── 알림 ──
  let toastBox = null;
  function toast(msg, opts) {
    const o = opts || {};
    if (!toastBox) toastBox = document.body.appendChild(h('div.toasts', { role: 'status', 'aria-live': 'polite' }));
    const el = h('div.toast' + (o.error ? '.error' : ''), msg);
    let timer = null;
    const close = () => { clearTimeout(timer); el.classList.add('out'); setTimeout(() => el.remove(), 200); };
    if (o.action) el.appendChild(h('button.toast-act', { type: 'button', onclick: () => { close(); o.action.run(); } }, o.action.label));
    toastBox.appendChild(el);
    // 알림은 아래 칸을 가리지만 누르는 것을 막지는 않는다 (꾸밈에서 pointer-events: none). 세 개까지만 쌓는다.
    const live = Array.from(toastBox.children).filter((t) => !t.classList.contains('out'));
    for (const old of live.slice(0, Math.max(0, live.length - 3))) { old.classList.add('out'); setTimeout(() => old.remove(), 200); }
    timer = setTimeout(close, o.ms || (o.action ? 7000 : 2800));
    return close;
  }

  // ── 대화 상자 ──
  const stack = [];
  /**
   * modal({ title, body: Node, footer: [Node…], wide, cls, onClose }) → { el, close }
   * Esc · 바깥 클릭으로 닫힌다. 닫을 때 onClose 를 부른다.
   */
  function modal(o) {
    const prevFocus = document.activeElement;
    const box = h('div.modal' + (o.wide ? '.wide' : '') + (o.cls ? '.' + o.cls : ''), { role: 'dialog', 'aria-modal': 'true', 'aria-label': o.title || o.label || '대화 상자', tabindex: '-1' });
    const back = h('div.modal-back', { onmousedown: (e) => { if (e.target === back) api.close(); } }, box);
    if (!o.bare) {
      box.appendChild(h('div.modal-head', h('h2', o.title || ''), ibtn('x', '닫기', () => api.close())));
    }
    const body = h('div.modal-body');
    if (o.body) add(body, [o.body]);
    box.appendChild(body);
    const foot = h('div.modal-foot');
    if (o.footer && o.footer.length) { add(foot, o.footer); box.appendChild(foot); }
    let closed = false;
    const api = {
      el: box, body, foot,
      close(result) {
        if (closed) return;
        closed = true;
        const i = stack.indexOf(api);
        if (i !== -1) stack.splice(i, 1);
        back.remove();
        if (!stack.length) document.body.classList.remove('has-modal');
        if (o.onClose) o.onClose(result);
        // 초점은 조금 뒤에 돌려준다: Enter 로 닫은 그 키 입력이 원래 단추를 한 번 더 누르는 일을 막는다
        setTimeout(() => {
          const a = document.activeElement;
          if (a && a !== document.body && a.isConnected) return;   // 그 사이 다른 곳이 초점을 가져갔다
          if (prevFocus && prevFocus.focus && prevFocus.isConnected) { try { prevFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
        }, 0);
      },
    };
    stack.push(api);
    document.body.appendChild(back);
    document.body.classList.add('has-modal');
    setTimeout(() => { const f = box.querySelector('[autofocus]') || box; try { f.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 0);
    return api;
  }
  function topModal() { return stack[stack.length - 1] || null; }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (closeMenu()) { e.preventDefault(); return; }
    const top = topModal();
    if (top) { e.preventDefault(); e.stopPropagation(); top.close(); }
  }, true);

  function confirmBox(message, okLabel, danger) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (done) return; done = true; resolve(v); };
      const m = modal({
        title: '확인', cls: 'small',
        body: h('p.confirm-msg', message),
        footer: [
          h('button.btn', { type: 'button', onclick: () => { finish(false); m.close(); } }, '취소'),
          h('button.btn' + (danger ? '.danger' : '.primary'), { type: 'button', autofocus: true, onclick: () => { finish(true); m.close(); } }, okLabel || '확인'),
        ],
        onClose: () => finish(false),
      });
    });
  }
  function promptBox(title, value, placeholder, okLabel) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (done) return; done = true; resolve(v); };
      const input = h('input.input', { type: 'text', value: value || '', placeholder: placeholder || '', autofocus: true, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); finish(input.value); m.close(); } } });
      const m = modal({
        title, cls: 'small', body: input,
        footer: [
          h('button.btn', { type: 'button', onclick: () => { finish(null); m.close(); } }, '취소'),
          h('button.btn.primary', { type: 'button', onclick: () => { finish(input.value); m.close(); } }, okLabel || '확인'),
        ],
        onClose: () => finish(null),
      });
      setTimeout(() => input.select(), 10);
    });
  }

  // ── 작은 메뉴 ──
  let openMenu = null;
  function closeMenu() { if (!openMenu) return false; openMenu.remove(); openMenu = null; return true; }
  /** menu(anchorEl, [{ label, icon, run, danger, checked, sep, note }]) */
  function menu(anchor, items) {
    closeMenu();
    const el = h('div.menu', { role: 'menu' });
    for (const it of items) {
      if (!it) continue;
      if (it.sep) { el.appendChild(h('div.menu-sep')); continue; }
      if (it.note) { el.appendChild(h('div.menu-note', it.note)); continue; }
      el.appendChild(h('button.menu-item' + (it.danger ? '.danger' : '') + (it.checked ? '.checked' : ''), { type: 'button', role: 'menuitem', onclick: (e) => { e.stopPropagation(); closeMenu(); it.run(); } },
        it.icon ? icon(it.icon, 16) : h('span.menu-gap'), h('span', it.label), it.checked ? icon('check', 15) : null, it.hint ? h('kbd', it.hint) : null));
    }
    document.body.appendChild(el);
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth, hh = el.offsetHeight;
    let x = Math.min(r.left, innerWidth - w - 8), y = r.bottom + 6;
    if (y + hh > innerHeight - 8) y = Math.max(8, r.top - hh - 6);
    el.style.left = Math.max(8, x) + 'px';
    el.style.top = y + 'px';
    openMenu = el;
    const first = el.querySelector('.menu-item');
    if (first) first.focus({ preventScroll: true });
    return el;
  }
  document.addEventListener('mousedown', (e) => { if (openMenu && !openMenu.contains(e.target)) closeMenu(); }, true);
  root.addEventListener('blur', () => closeMenu());
  root.addEventListener('resize', () => closeMenu());

  /** 글 높이에 맞춰 늘어나는 입력 칸 */
  function autosize(ta) {
    const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 420) + 'px'; };
    ta.addEventListener('input', fit);
    setTimeout(fit, 0);
    return ta;
  }

  function download(name, text, mime) {
    const blob = text instanceof Blob ? text : new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name, style: { display: 'none' } });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 2000);
  }
  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = h('input', { type: 'file', accept: accept || '', style: { display: 'none' } });
      input.addEventListener('change', () => { const f = input.files && input.files[0]; input.remove(); resolve(f || null); });
      document.body.appendChild(input);
      input.click();
    });
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } }, text);
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  /** 표지가 없는 책에 쓰는 색 (id 에서 정해진다) */
  const COVER_HUES = [28, 46, 152, 188, 212, 262, 334, 8, 96];
  function coverColor(id) { const n = U.fnv1a(String(id)); return { hue: COVER_HUES[n % COVER_HUES.length], n }; }

  Mitjul.ui = { h, add, clear, icon, ibtn, toast, modal, topModal, confirmBox, promptBox, menu, closeMenu, autosize, download, pickFile, copyText, coverColor };
})(typeof globalThis !== 'undefined' ? globalThis : this);
