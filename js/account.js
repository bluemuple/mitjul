/*
 * 밑줄 – 계정: 회원가입 · 로그인 · 메일 확인 · 비밀번호 다시 정하기 · 로그아웃 · 탈퇴 · 서버에 쓴 양
 *
 * 누구나 이메일과 비밀번호로 가입한다. 로그인하지 않아도 이 기기에서는 그대로 쓸 수 있고,
 * 로그인하면 카드·퀴즈·복습 기록·소리가 서버(Supabase)에 올라가 아이폰과 다른 컴퓨터에서 같은 것을 본다.
 */
(function (root) {
  'use strict';
  const Mitjul = root.Mitjul;
  const { h, clear, icon, toast, modal, confirmBox } = Mitjul.ui;
  const Supa = Mitjul.supa;
  const A = Mitjul.app;

  const MIN_PASS = 8;
  /** 계정을 바꾸거나 지워도 이 기기에 남겨 둘 것 (카드가 아니라 기기에 딸린 설정) */
  const DEVICE_META = ['supa', 'kindleBase', 'kindleOpen', 'kindleAuto'];
  const acct = (A.account = { busy: false, MIN_PASS });
  const ui = { tab: 'in', email: '' };
  const store = () => A.store;
  const session = () => { const s = store().meta.get('session'); return s && s.user ? s : null; };
  const errText = (e) => (e && e.message) || String(e);
  const isMail = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);
  const sameMail = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let panels = [];
  const redraw = (force) => { panels = panels.filter((p) => p.isConnected); for (const p of panels) p._refresh(force); };

  /** 메일의 링크(가입 확인 · 비밀번호 재설정)가 돌아올 웹 주소. 확장 프로그램 안에서는 웹 앱 주소(config 의 appUrl)를 쓴다 */
  acct.redirect = () => {
    if (/^https?:$/.test(location.protocol)) return location.origin + location.pathname + location.search;
    const app = String((root.MITJUL_CONFIG || {}).appUrl || '').trim();
    return /^https?:\/\//.test(app) ? app : '';
  };
  const setWait = (kind, email) => store().meta.set('acctWait', kind ? { kind, email, at: A.now() } : null);

  // ── 메일의 링크로 돌아왔을 때 ──
  acct.isAuthHash = (hash) => { const s = String(hash || ''); return !s.startsWith('#/') && /(^#|&)(access_token|error|error_code)=/.test(s); };
  /** 주소 뒤의 # 을 읽어 온다. 토큰이 주소 창과 방문 기록에 남지 않게 바로 지운다. 아직 로그인하지는 않는다 */
  acct.takeHash = async () => {
    const hash = location.hash;
    try { history.replaceState(null, '', location.pathname + location.search + '#/settings'); } catch (e) { /* ignore */ }
    try { return await A.client.readFragment(hash); } catch (e) { return { error: errText(e) }; }
  };
  /** 읽어 온 링크를 처리한다: 누구 계정인지 확인 → (재설정이면) 새 비밀번호 → 로그인 마무리 */
  acct.afterLink = async (link) => {
    if (!link) return;
    if (link.error) { toast('메일의 링크로 들어오지 못했습니다 — ' + link.error, { error: true, ms: 9000 }); return; }
    const wait = store().meta.get('acctWait');
    const cur = session();
    const mine = (wait && sameMail(wait.email, link.user.email)) || (cur && cur.user.id === link.user.id);
    acct.busy = true;
    try {
      if (!mine) {
        // 이 기기에서 시작한 가입·재설정이 아니다 (다른 브라우저에서 가입했거나, 남이 보낸 링크일 수 있다) → 계정을 보여 주고 묻는다
        const n = store().list('hl').length;
        const ok = await confirmBox('메일의 링크로 ' + (link.user.email || '알 수 없는') + ' 계정에 로그인합니다. 내 계정이 맞으면 계속하세요.' + (n && !store().meta.get('uid') ? ' 이 기기에 든 카드 ' + n + '장은 이 계정으로 올라갑니다.' : ''), '이 계정으로 로그인');
        if (!ok) { toast('로그인하지 않았습니다'); return; }
      }
      // 다른 탭 · 배경 일꾼이 앞 계정으로 맞추는 중이면 끝난 뒤에 계정을 바꾼다 (두 계정의 카드가 섞이지 않게)
      await A.lock(() => A.client.adopt(link));
    } finally { acct.busy = false; }
    redraw(true);
    if (link.type === 'recovery') await acct.passwordBox({ recovery: true });
    await acct.settle(link.type === 'recovery' ? 'in' : 'link');
  };

  // ── 로그인한 뒤의 마무리: 이 기기에 다른 계정의 카드가 있으면 어떻게 할지 묻는다 ──
  acct.settle = async (how) => {
    const s = session();
    if (!s) return false;
    const st = store();
    const owner = st.meta.get('uid');
    if (owner && owner !== s.user.id) {
      acct.busy = true;
      try {
        const cards = st.list('hl').length;
        // 카드가 없어도 캔버스(적어 둔 글이 들어 있다) · 복습 기록이 남아 있으면 묻는다 — 말없이 새 계정에 올리지 않는다
        const anyLive = Array.from(st.docs.values()).some((d) => !d.del && d.kind !== 'set');
        if (anyLive) {
          const pick = await switchBox(s.user.email, cards);
          if (pick === 'cancel') { await A.client.signOut(); toast('로그인하지 않았습니다'); redraw(true); return false; }
          await A.lock(async () => {
            if (pick === 'wipe') await st.wipe(DEVICE_META.concat(['session']));
            else { await st.refresh(); await detachLocal(); }
          });
        } else await A.lock(async () => { await st.refresh(); st.detach(); await st.flush(); });
      } finally { acct.busy = false; }
    }
    st.meta.set('acctWait', null);
    toast(how === 'up' ? '가입했습니다 — 로그인된 상태입니다' : how === 'link' ? '가입을 마쳤습니다 — 로그인된 상태입니다' : '로그인했습니다');
    redraw(true);
    A.syncNow({ loud: true });
    return true;
  };
  /** 이 기기에만 있는 소리(서버에 올라가지 않은 MP3)의 수 — 이 기기를 비우면 되찾을 수 없는 것 */
  const localAudio = () => store().list('hl').filter((d) => d.data.media && d.data.media.audio === 'local').length;
  acct.localAudio = localAudio;
  function switchBox(email, cards) {
    return new Promise((resolve) => {
      let done = false;
      const dirty = store().dirtyDocs().length, aud = localAudio();
      const lose = dirty || aud ? h('p.hint.warn', '이 기기에는 ' + [dirty ? '서버에 올라가지 않은 변경 ' + dirty + '개' : '', aud ? '이 기기에만 있는 소리 ' + aud + '개' : ''].filter(Boolean).join('와 ') + '가 있습니다. “지우고 로그인”을 고르면 어디에도 남지 않고 사라집니다.') : null;
      const finish = (v) => { if (done) return; done = true; resolve(v); m.close(); };
      const m = modal({
        title: '이 기기에 다른 계정의 카드가 있습니다', cls: 'small',
        body: h('div.acct-dialog',
          h('p', '이 기기에는 다른 계정으로 맞추던 카드 ' + cards + '장이 들어 있습니다. ', h('b', email || '새 계정'), ' 계정으로 로그인하면서 이 카드를 어떻게 할까요?'),
          h('ul.acct-choices',
            h('li', h('b', '지우고 로그인'), ' — 이 기기를 비우고 새 계정의 카드를 내려받습니다. 다른 사람이 쓰던 컴퓨터라면 이쪽입니다.'),
            h('li', h('b', '합쳐서 로그인'), ' — 이 기기의 카드를 새 계정에 올려 합칩니다. 둘 다 내 계정일 때만 고르세요.')),
          lose),
        footer: [
          h('button.btn', { type: 'button', onclick: () => finish('cancel') }, '취소'),
          h('button.btn', { type: 'button', onclick: () => finish('merge') }, '합쳐서 로그인'),
          h('button.btn.danger', { type: 'button', onclick: () => finish('wipe') }, '지우고 로그인'),
        ],
        onClose: () => { if (!done) { done = true; resolve('cancel'); } },
      });
    });
  }
  /** 이 기기의 카드를 계정에서 떼어 낸다 — 다음에 맞출 때 지금 로그인한 계정으로 모두 올라간다 */
  async function detachLocal() {
    const st = store();
    // 서버에만 있던 소리는 계정과 함께 사라진다. 이 기기에 받아 둔 소리만 다시 올린다
    for (const d of st.list('hl').slice()) {
      const m = d.data.media;
      if (!m || m.audio !== 'cloud') continue;
      const have = await st.blobs.get(Supa.audioKey(d.id)).catch(() => null);
      const media = Object.assign({}, m);
      if (have) media.audio = 'local'; else delete media.audio;
      st.put('hl', d.id, Object.assign({}, d.data, { media }));
    }
    st.detach();
    await st.flush();
  }
  /** 돌고 있는 맞추기가 끝나기를 기다렸다가 한 번 더 맞춘다 */
  async function syncAndWait() {
    for (let i = 0; i < 300 && A.sync.busy; i++) await sleep(100);
    await A.syncNow();
    for (let i = 0; i < 300 && A.sync.busy; i++) await sleep(100);
  }

  // ── 대화 상자 ──
  const passInput = (label, auto) => h('input.input', { type: 'password', autocomplete: auto || 'new-password', 'aria-label': label, placeholder: label });
  const onEnter = (el, fn) => el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); fn(); } });

  /** 비밀번호를 잊었어요 → 다시 정하는 링크를 메일로 */
  acct.forgotBox = (preset) => {
    const email = h('input.input', { type: 'email', value: preset || '', placeholder: '가입한 이메일', autocomplete: 'username', 'aria-label': '가입한 이메일', autofocus: true, spellcheck: 'false' });
    const msg = h('p.hint', { role: 'status' });
    const send = h('button.btn.primary', { type: 'button', onclick: () => go() }, '메일 보내기');
    const m = modal({
      title: '비밀번호 다시 정하기', cls: 'small',
      body: h('div.form',
        h('p', '가입한 이메일로 링크를 보내 드립니다. 그 링크를 누르면 새 비밀번호를 정하는 화면이 열립니다.' + (A.ext ? ' (링크는 웹 앱에서 열립니다 — 거기서 새 비밀번호를 정한 뒤 여기서 로그인하세요)' : '')),
        h('label', '이메일', email), msg),
      footer: [h('button.btn', { type: 'button', onclick: () => m.close() }, '취소'), send],
    });
    async function go() {
      const v = email.value.trim();
      msg.className = 'hint';
      if (!isMail(v)) { msg.textContent = '이메일 주소를 확인해 주세요'; msg.classList.add('warn'); email.focus(); return; }
      send.disabled = true;
      try {
        await A.client.recover(v, acct.redirect());
        setWait('recovery', v);
        m.close();
        toast('메일을 보냈습니다 — 가입한 주소라면 곧 도착합니다. 메일의 링크를 눌러 주세요', { ms: 8000 });
      } catch (e) { msg.textContent = errText(e); msg.classList.add('warn'); send.disabled = false; }
    }
    onEnter(email, go);
  };

  /** 새 비밀번호 정하기 (메일의 링크로 들어왔을 때 · 설정에서 바꿀 때). 바꿨으면 true */
  acct.passwordBox = (o) => new Promise((resolve) => {
    const opts = o || {};
    let changed = false;
    const p1 = passInput('새 비밀번호'), p2 = passInput('새 비밀번호 확인');
    p1.autofocus = true;
    const msg = h('p.hint', { role: 'status' }, MIN_PASS + '자 이상으로 정해 주세요.');
    const save = h('button.btn.primary', { type: 'button', onclick: () => go() }, '비밀번호 바꾸기');
    const m = modal({
      title: '새 비밀번호 정하기', cls: 'small',
      body: h('div.form', opts.recovery ? h('p', '메일의 링크로 들어왔습니다. 앞으로 쓸 새 비밀번호를 정해 주세요.') : null, h('label', '새 비밀번호', p1), h('label', '한 번 더', p2), msg),
      footer: [h('button.btn', { type: 'button', onclick: () => m.close() }, opts.recovery ? '나중에' : '취소'), save],
      onClose: () => resolve(changed),
    });
    async function go() {
      msg.className = 'hint';
      const warn = (t, el) => { msg.textContent = t; msg.classList.add('warn'); if (el) el.focus(); };
      if (p1.value.length < MIN_PASS) return warn('비밀번호는 ' + MIN_PASS + '자 이상이어야 합니다', p1);
      if (p1.value !== p2.value) return warn('두 칸의 비밀번호가 다릅니다', p2);
      save.disabled = true;
      try { await A.client.updateUser({ password: p1.value }); changed = true; m.close(); toast('비밀번호를 바꿨습니다'); }
      catch (e) { warn(errText(e)); save.disabled = false; }
    }
    onEnter(p1, () => p2.focus()); onEnter(p2, go);
  });

  /** 로그아웃: 이 기기의 카드를 남길지 지울지 고른다 */
  acct.signOutBox = () => {
    const s = session();
    if (!s) return;
    const st = store();
    const cards = st.list('hl').length, dirty = st.dirtyDocs().length;
    const msg = h('p.hint', { role: 'status' }, dirty ? '아직 서버에 올리지 않은 변경 ' + dirty + '개는 로그아웃하기 전에 먼저 올립니다.' : '');
    const keep = h('button.btn.primary', { type: 'button', onclick: () => run(false) }, '남기고 로그아웃');
    const wipe = h('button.btn.danger', { type: 'button', onclick: () => run(true) }, '지우고 로그아웃');
    const m = modal({
      title: '로그아웃', cls: 'small',
      body: h('div.acct-dialog',
        h('p', h('b', s.user.email || '이 계정'), ' 에서 로그아웃합니다. 이 기기에 든 카드 ' + cards + '장은 어떻게 할까요?'),
        h('ul.acct-choices',
          h('li', h('b', '남기고 로그아웃'), ' — 로그인하지 않아도 이 기기에서 계속 볼 수 있습니다.'),
          h('li', h('b', '지우고 로그아웃'), ' — 이 기기를 비웁니다. 서버의 카드는 그대로이고, 다시 로그인하면 내려받습니다. 함께 쓰는 컴퓨터라면 이쪽입니다.')),
        msg),
      footer: [h('button.btn', { type: 'button', onclick: () => m.close() }, '취소'), wipe, keep],
    });
    async function run(wipeIt) {
      keep.disabled = wipe.disabled = true;
      if (st.dirtyDocs().length) { msg.textContent = '서버에 올리는 중…'; await syncAndWait(); }
      const left = st.dirtyDocs().length, aud = localAudio();
      // 서버에 올라가지 못한 것(변경 · 너무 크거나 자리가 없어 못 올린 소리)은 이 기기를 비우면 어디에도 남지 않는다
      if (wipeIt && (left || aud) && !(await confirmBox([left ? '아직 서버에 올리지 못한 변경 ' + left + '개' : '', aud ? '이 기기에만 있는 소리 ' + aud + '개' : ''].filter(Boolean).join('와 ') + '는 영영 사라집니다. 그래도 이 기기에서 지울까요?', '지우고 로그아웃', true))) { keep.disabled = wipe.disabled = false; msg.textContent = ''; return; }
      acct.busy = true;
      try {
        for (let i = 0; i < 300 && A.sync.busy; i++) await sleep(100);
        // 다른 탭 · 배경 일꾼이 맞추는 중이면 끝나기를 기다린다 (비운 뒤에 받아 온 카드가 다시 내려앉지 않게)
        await A.lock(async () => {
          await A.client.signOut();
          if (wipeIt) await st.wipe(DEVICE_META);
          else { st.meta.set('acctWait', null); await st.flush(); }
        });
      } finally { acct.busy = false; }
      m.close();
      toast(wipeIt ? '로그아웃하고 이 기기를 비웠습니다' : '로그아웃했습니다 — 이 기기의 카드는 그대로 남습니다');
      A.syncNow();
      redraw(true);
    }
  };

  /** 계정 지우기 (탈퇴) */
  acct.deleteBox = () => {
    const s = session();
    if (!s) return;
    const st = store();
    const typed = h('input.input', { type: 'email', placeholder: s.user.email || '', autocomplete: 'off', 'aria-label': '확인용 이메일', spellcheck: 'false' });
    const also = h('input', { type: 'checkbox', checked: true, 'aria-label': '이 기기에 든 카드도 지우기' });
    const msg = h('p.hint', { role: 'status' });
    const cancel = h('button.btn', { type: 'button', onclick: () => m.close() }, '취소');
    const go = h('button.btn.danger', { type: 'button', disabled: true, onclick: () => run() }, '계정 지우기');
    typed.addEventListener('input', () => { go.disabled = !sameMail(typed.value, s.user.email); });
    const m = modal({
      title: '계정 지우기', cls: 'small',
      body: h('div.form.acct-dialog',
        h('p', '계정을 지우면 서버에 있는 카드·퀴즈·복습 기록·캔버스·소리가 모두 지워지고 ', h('b', '되돌릴 수 없습니다'), '. 아이폰과 다른 컴퓨터에서도 더는 맞춰지지 않습니다.'),
        h('p.hint', '남겨 두고 싶은 것이 있으면 먼저 ', h('a.linkish', { href: '#/import', onclick: () => m.close() }, '가져오기 · 내보내기'), ' 에서 파일로 내보내세요.'),
        h('label', '확인을 위해 계정의 이메일 주소를 적어 주세요', typed),
        h('label.check', also, h('span', '이 기기에 든 카드도 지우기')),
        msg),
      footer: [cancel, go],
    });
    async function run() {
      if (!sameMail(typed.value, s.user.email)) return;
      go.disabled = cancel.disabled = typed.disabled = true;
      msg.className = 'hint';
      acct.busy = true;
      let ok = false;
      try {
        for (let i = 0; i < 300 && A.sync.busy; i++) await sleep(100);
        // 지우는 동안 다른 탭 · 배경 일꾼이 새로 올리지 못하게 맞추기와 차례를 지킨다
        await A.lock(async () => {
          await A.client.deleteAccount((t) => { msg.textContent = t + '…'; });
          ok = true;
          if (also.checked) await st.wipe(DEVICE_META);
          else { await st.refresh(); await detachLocal(); }
        });
      } catch (e) {
        if (ok) console.warn('[밑줄] 탈퇴 뒤 정리 실패', e);
        else { msg.textContent = errText(e); msg.classList.add('warn'); go.disabled = cancel.disabled = typed.disabled = false; }
      } finally { acct.busy = false; }
      if (!ok) return;
      m.close();
      toast(also.checked ? '계정과 이 기기의 카드를 지웠습니다' : '계정을 지웠습니다 — 이 기기의 카드는 그대로 남습니다', { ms: 6000 });
      A.syncNow();
      if (also.checked) A.go('#/'); else redraw(true);
    }
  };

  // ── 서버에 쓴 양 ──
  let usage = null, usageFor = '', usageAt = 0, usageBusy = false;
  const fmtMb = (bytes) => { const v = bytes / 1048576; return bytes > 0 && v < 0.05 ? '0.1MB 미만' : (v >= 10 ? String(Math.round(v)) : (Math.round(v * 10) / 10).toFixed(1)) + 'MB'; };
  const num = (n) => Number(n || 0).toLocaleString('ko-KR');
  function usageEl(uid) {
    const wrap = h('div.usage', { 'aria-label': '서버에 쓴 양' });
    if (usageFor !== uid) usage = null;
    const row = (label, ratio, text) => {
      const pct = Math.max(0, Math.min(1, ratio || 0));
      return [h('span.usage-label', label), h('span.usage-bar' + (pct >= 0.9 ? '.high' : ''), { title: Math.round(pct * 100) + '%' }, h('i', { style: { width: (pct > 0 ? Math.max(2, pct * 100) : 0) + '%' } })), h('span.usage-text', text)];
    };
    const fill = () => {
      clear(wrap);
      if (!usage) return;
      const u = usage;
      const docs = Math.max(u.docs / (u.max_docs || Infinity), u.doc_bytes / ((u.max_doc_mb || Infinity) * 1048576));
      const audio = Math.max(u.audio_files / (u.max_audio_files || Infinity), u.audio_bytes / ((u.max_audio_mb || Infinity) * 1048576));
      for (const el of row('카드 · 기록', docs, num(u.docs) + '개 · ' + fmtMb(u.doc_bytes) + ' / ' + num(u.max_doc_mb) + 'MB')) wrap.appendChild(el);
      for (const el of row('소리', audio, num(u.audio_files) + '개 · ' + fmtMb(u.audio_bytes) + ' / ' + num(u.max_audio_mb) + 'MB')) wrap.appendChild(el);
    };
    fill();
    const stale = usageFor !== uid || A.now() - usageAt > 30000 || usageAt < (store().meta.get('lastSync') || 0);
    if (stale && !usageBusy && navigator.onLine !== false) {
      usageBusy = true;
      A.client.usage().then((u) => { if (u && typeof u.docs === 'number') usage = u; }, () => { /* 예전 스키마이거나 닿지 않는다 — 조용히 넘어간다 */ })
        .finally(() => { usageBusy = false; usageFor = uid; usageAt = A.now(); if (wrap.isConnected && usage) fill(); });
    }
    return wrap;
  }

  // ── 설정 화면의 "계정" 칸 ──
  acct.panel = () => {
    const box = h('section.panel.acct', { id: 'account' });
    let sig = '';
    const sigNow = () => {
      const st = store(), s = session(), cfg = A.config();
      return JSON.stringify([s ? s.user.id : '', A.sync.state, A.sync.error, st.meta.get('lastSync') || 0, st.meta.get('acctWait') || 0, cfg.url, cfg.key, cfg.typedUrl, cfg.typedKey, st.meta.get('audioBlocked') || 0, st.meta.get('audioSkip') || 0, st.meta.get('docSkip') || 0]);
    };
    const draw = () => {
      sig = sigNow();
      clear(box);
      box.appendChild(h('div.panel-head', icon('user', 20), h('h2', '계정')));
      const s = session();
      if (s) drawIn(box, s); else drawOut(box, draw);
    };
    box._refresh = (force) => {
      if (!force && sigNow() === sig) return;   // 그대로면 그대로 둔다
      const a = document.activeElement;
      if (!force && a && box.contains(a) && a.tagName !== 'BUTTON' && a.tagName !== 'SUMMARY') return;   // 쓰는 중
      draw();
    };
    panels.push(box);
    draw();
    return box;
  };

  function drawIn(box, s) {
    const st = store();
    const last = st.meta.get('lastSync');
    box.appendChild(h('p', h('b.acct-mail', s.user.email || '로그인됨'), ' 계정으로 로그인했습니다. 카드·퀴즈·복습 기록·소리를 아이폰·다른 컴퓨터와 맞춥니다.'));
    box.appendChild(h('p.hint' + (A.sync.state === 'error' ? '.warn' : ''), A.sync.state === 'error' ? '맞추지 못했습니다 — ' + A.sync.error : A.sync.state === 'busy' ? '맞추는 중…' : last ? '마지막으로 맞춘 때: ' + A.ago(last) : '아직 맞춘 적이 없습니다'));
    const blocked = st.meta.get('audioBlocked');
    if (blocked) box.appendChild(h('p.hint.warn', '소리 ' + (blocked.n || '') + '개를 서버에 올리지 못했습니다 — 소리 저장 공간이 가득 찼습니다. 소리가 붙은 카드를 지워 자리를 내면 “지금 맞추기”로 다시 올릴 수 있습니다. (글은 그대로 맞춰지고, 소리는 이 기기에서 들을 수 있습니다)'));
    const skipped = Object.keys(st.meta.get('audioSkip') || {}).length;
    if (skipped) box.appendChild(h('p.hint.warn', '소리 ' + skipped + '개는 너무 커서 서버에 올리지 못했습니다 — 이 기기에서만 들을 수 있습니다.'));
    const refused = Object.keys(st.meta.get('docSkip') || {}).length;
    if (refused) box.appendChild(h('p.hint.warn', '카드(문서) ' + refused + '개는 서버가 받지 않아 이 기기에만 있습니다 — 아주 긴 문장이나 메모를 줄이면 다시 올라갑니다. 나머지는 그대로 맞춰집니다.'));
    box.appendChild(usageEl(s.user.id));
    box.appendChild(h('div.panel-actions',
      h('button.btn.primary', { type: 'button', onclick: () => A.syncNow({ loud: true }) }, '지금 맞추기'),
      h('button.btn', { type: 'button', onclick: () => acct.signOutBox() }, '로그아웃')));
    box.appendChild(h('details.adv', h('summary', '계정 관리'),
      h('div.import-rows',
        h('div.import-row', h('div', h('b', '비밀번호 바꾸기'), h('span', '새 비밀번호를 정합니다. 다른 기기는 로그인된 채로 있습니다.')), h('button.btn', { type: 'button', onclick: () => acct.passwordBox() }, '비밀번호 바꾸기')),
        h('div.import-row', h('div', h('b', '계정 지우기'), h('span', '서버에 있는 내 카드·기록·소리와 계정을 모두 지웁니다. 되돌릴 수 없습니다.')), h('button.btn.danger', { type: 'button', onclick: () => acct.deleteBox() }, '계정 지우기')))));
  }

  function drawOut(box, draw) {
    const st = store();
    const cfg = A.config();
    const ready = A.client.configured() && Supa.keyKind(cfg.key) !== 'secret';
    // 서버 주소 (운영자가 넣어 둔 것이 있으면 접어 둔다)
    const url = h('input.input', { type: 'text', inputmode: 'url', autocomplete: 'off', value: cfg.typedUrl, placeholder: cfg.builtIn ? '(기본 서버 사용 중)' : 'https://xxxx.supabase.co', 'aria-label': 'Supabase 주소', spellcheck: 'false' });
    const key = h('input.input', { type: 'text', autocomplete: 'off', value: cfg.typedKey, placeholder: cfg.builtIn ? '(기본 서버 사용 중)' : 'sb_publishable_…', 'aria-label': 'Supabase 키', spellcheck: 'false' });
    const srvMsg = h('p.hint', { role: 'status' });
    const warn = (text) => { srvMsg.className = 'hint warn'; srvMsg.textContent = text; };
    const halfNote = (c) => {
      srvMsg.className = 'hint'; srvMsg.textContent = '';
      if (c.half) warn((c.typedUrl ? (Supa.baseUrl(c.typedUrl) ? '공개 키도 넣어야' : '주소가 올바르지 않습니다 (https://xxxx.supabase.co) — 고쳐야') : '주소도 넣어야') + ' 이 서버를 씁니다. 지금은 ' + (c.builtIn ? '기본 서버를 쓰고 있습니다.' : '서버가 연결되지 않은 상태입니다.'));
    };
    // 바뀐 칸만 저장한다: 두 칸을 통째로 덮어쓰면, 다른 탭에서 바꾼 것을 모르는 오래된 칸이 방금 넣은 값을 지워 버린다
    const saveCfg = (which) => {
      const cur = st.meta.get('supa') || {};
      let u = which === 'url' ? url.value.trim() : String(cur.url || '').trim();
      const k = which === 'key' ? key.value.trim() : String(cur.key || '').trim();
      if (which === 'key' && Supa.keyKind(k) === 'secret') { warn('비밀 키(sb_secret_… · service_role)는 넣으면 안 됩니다 — 공개 키(sb_publishable_…)를 넣어 주세요'); return; }
      if (which === 'url' && u) {
        const clean = Supa.baseUrl(u);
        if (!clean) { warn('주소는 https://xxxx.supabase.co 모양이어야 합니다'); return; }
        const hostName = clean.replace(/^https?:\/\//, '').replace(/:\d+$/, '');
        if (!/(^|\.)supabase\.co$/.test(hostName) && !/^(localhost|127\.0\.0\.1)$/.test(hostName)) { warn('Supabase 프로젝트 주소(https://xxxx.supabase.co)만 쓸 수 있습니다'); return; }
        u = clean;   // 뒤에 붙은 /rest/v1/ 같은 것은 떼어 낸다
        if (url.value !== clean) url.value = clean;
      }
      st.meta.set('supa', u || k ? { url: u, key: k } : null);
      // 건드리지 않은 칸이 저장된 것과 다르면(다른 탭에서 바꿨다) 저장된 것을 보여 준다
      if (which === 'url' && document.activeElement !== key && key.value.trim() !== k) key.value = k;
      if (which === 'key' && document.activeElement !== url && url.value.trim() !== u) url.value = u;
      const c = A.config();
      if ((A.client.configured() && Supa.keyKind(c.key) !== 'secret') !== ready) { draw(); return; }
      halfNote(c);
    };
    url.addEventListener('change', () => saveCfg('url')); key.addEventListener('change', () => saveCfg('key'));
    const reset = cfg.custom || cfg.half ? h('button.linkish.as-btn', { type: 'button', onclick: () => { st.meta.set('supa', null); draw(); } }, cfg.builtIn ? '기본 서버로 되돌리기' : '지우기') : null;
    const server = h('div.form', h('label', 'Supabase 주소', url), h('label', '공개 키', key), srvMsg, reset);
    halfNote(cfg);

    if (!ready) {
      box.appendChild(h('p', '로그인하면 카드·퀴즈·복습 기록·소리가 서버에 올라가서 아이폰 앱과 다른 컴퓨터에서 같은 것을 봅니다. 지금은 이 기기에만 저장됩니다.'));
      box.appendChild(h('p.hint.warn', { id: 'acct-noserver' }, Supa.keyKind(cfg.key) === 'secret' ? '넣어 둔 키가 비밀 키입니다 — 공개 키(sb_publishable_…)로 바꿔 주세요.' : '아직 서버가 연결되지 않았습니다. 운영자가 Supabase 프로젝트의 주소와 공개 키를 넣어야 회원가입과 동기화를 쓸 수 있습니다 (만드는 법: supabase/안내.md).'));
      box.appendChild(server);
      return;
    }

    box.appendChild(h('p', '가입하면 카드·퀴즈·복습 기록·소리가 서버에 올라가서 아이폰 앱과 다른 컴퓨터에서 같은 것을 봅니다. 로그인하지 않으면 이 기기에만 저장됩니다.'));
    const wait = st.meta.get('acctWait');
    if (wait && wait.kind === 'signup') {
      const again = h('button.btn.small', { type: 'button', onclick: async () => {
        again.disabled = true;
        try { await A.client.resend(wait.email, acct.redirect()); toast('확인 메일을 다시 보냈습니다'); }
        catch (e) { toast(errText(e), { error: true, ms: 6000 }); }
        setTimeout(() => { again.disabled = false; }, 4000);
      } }, '메일 다시 보내기');
      box.appendChild(h('div.acct-wait', { role: 'status' },
        h('b', '받은 편지함을 확인해 주세요'),
        h('p', h('span.acct-mail', wait.email), ' 로 확인 메일을 보냈습니다. 메일의 링크를 누르면 가입이 끝납니다.' + (A.ext ? ' 그런 다음 여기로 돌아와 로그인하세요.' : ' 다른 브라우저에서 링크를 열었다면 여기서는 아래에서 로그인하면 됩니다.')),
        h('p.acct-note', '몇 분이 지나도 오지 않으면 스팸함을 확인해 보세요.'),
        h('div.panel-actions', again, h('button.btn.small', { type: 'button', onclick: () => { setWait(null); ui.tab = 'up'; draw(); } }, '다른 주소로 가입'))));
      if (!ui.email) ui.email = wait.email;
      ui.tab = 'in';
    }

    const up = ui.tab === 'up';
    const tab = (id, label) => h('button.seg-item' + (ui.tab === id ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': ui.tab === id ? 'true' : 'false', onclick: () => { ui.email = email.value.trim(); ui.tab = id; draw(); const f = box.querySelector('input[type=email]'); if (f) f.focus(); } }, label);
    const email = h('input.input', { type: 'email', value: ui.email || '', placeholder: 'name@example.com', autocomplete: 'username', 'aria-label': '이메일', spellcheck: 'false' });
    const pass = h('input.input', { type: 'password', placeholder: up ? MIN_PASS + '자 이상' : '비밀번호', autocomplete: up ? 'new-password' : 'current-password', 'aria-label': '비밀번호' });
    const pass2 = up ? h('input.input', { type: 'password', placeholder: '한 번 더', autocomplete: 'new-password', 'aria-label': '비밀번호 확인' }) : null;
    const submit = h('button.btn.primary', { type: 'submit' }, up ? '회원가입' : '로그인');
    const go = async () => {
      const mail = email.value.trim(), pw = pass.value;
      ui.email = mail;
      if (!isMail(mail)) { toast('이메일 주소를 확인해 주세요', { error: true }); email.focus(); return; }
      if (up && pw.length < MIN_PASS) { toast('비밀번호는 ' + MIN_PASS + '자 이상이어야 합니다', { error: true }); pass.focus(); return; }
      if (up && pw !== pass2.value) { toast('두 칸의 비밀번호가 다릅니다', { error: true }); pass2.focus(); return; }
      if (!up && !pw) { toast('비밀번호를 넣어 주세요', { error: true }); pass.focus(); return; }
      submit.disabled = true;
      try {
        if (up) {
          const r = await A.client.signUp(mail, pw, acct.redirect());
          if (r && r.confirm) {
            ui.tab = 'in';
            if (r.existing) { toast('이 주소는 이미 가입되어 있는 것 같습니다 — 로그인하거나, 비밀번호를 잊었으면 다시 정해 주세요', { ms: 8000 }); draw(); }
            else { setWait('signup', mail); toast('확인 메일을 보냈습니다 — 메일의 링크를 눌러 주세요', { ms: 7000 }); draw(); }
            return;
          }
          await acct.settle('up');
        } else {
          await A.lock(() => A.client.signIn(mail, pw));   // 앞 계정으로 맞추는 중이면 끝난 뒤에 바꾼다
          await acct.settle('in');
        }
      } catch (e) {
        submit.disabled = false;
        if (e && e.kind === 'unconfirmed') { setWait('signup', mail); draw(); }
        else if (e && e.kind === 'exists') { ui.tab = 'in'; draw(); }
        toast(errText(e), { error: true, ms: 7000 });
      }
    };
    box.appendChild(h('div.seg.acct-tabs', { role: 'tablist', 'aria-label': '로그인 또는 회원가입' }, tab('in', '로그인'), tab('up', '회원가입')));
    box.appendChild(h('form.form.acct-form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); go(); } },
      h('label', '이메일', email),
      h('label', '비밀번호', pass),
      up ? h('label', '비밀번호 확인', pass2) : null,
      up ? h('p.acct-note', '가입하면 ', h('a.linkish', { href: 'privacy.html', target: '_blank', rel: 'noopener' }, '개인정보 안내'), ' 를 읽고 동의한 것으로 봅니다. 지금 이 기기에 든 카드는 가입한 계정으로 올라갑니다.') : null,
      h('div.panel-actions', submit, up ? null : h('button.linkish.as-btn', { type: 'button', onclick: () => acct.forgotBox(email.value.trim()) }, '비밀번호를 잊었어요'))));
    box.appendChild(h('details.adv', { open: cfg.custom || cfg.half ? true : null }, h('summary', '직접 만든 서버 쓰기'),
      h('p.acct-note', cfg.builtIn ? '비워 두면 기본 서버를 씁니다. 내 Supabase 프로젝트를 쓰려면 주소와 공개 키를 넣으세요.' : '내 Supabase 프로젝트의 주소와 공개 키입니다.'), server));
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
