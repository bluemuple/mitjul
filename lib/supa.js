/*
 * 밑줄(Mitjul) – 아주 작은 Supabase 클라이언트 + 동기화 (외부 라이브러리 없음)
 *
 * 서버에는 표 하나(mj_docs: kind, id, data, mod, deleted, srv)와 소리 보관함(storage 버킷 mitjul)만 있다.
 * 맞추는 순서: ① 서버에서 지난번 이후 바뀐 행을 받는다(srv 시각, 2분 겹쳐서) ② 이 기기에만 있는 소리(MP3)를 올린다
 *             ③ 이 기기에서 바뀐 문서를 올린다 — 서버는 더 옛 수정(mod 가 작은 것)을 무시하고 자기 것을 돌려준다.
 * 새 publishable 키(sb_publishable_…)는 JWT 가 아니라서 Authorization 에 넣지 않는다 — 로그인한 뒤의 사용자 토큰만 넣는다.
 *
 * 회원제: 누구나 이메일 + 비밀번호로 가입한다. 프로젝트가 메일 확인을 켜 두었으면 가입 뒤 메일의 링크를 눌러야 하고,
 *        그 링크(와 비밀번호 재설정 링크)는 웹 앱 주소 뒤에 #access_token=… 을 달고 돌아온다 (adoptFragment 가 읽는다).
 *        비밀 키(sb_secret_… · service_role)는 절대 앱에 넣지 않는다 — 넣으면 요청을 보내지 않고 멈춘다.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  (root.Mitjul = root.Mitjul || {}).supa = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const U = typeof module === 'object' && module.exports && typeof require === 'function' ? require('./util.js') : root.Mitjul.util;
  const TABLE = 'mj_docs';
  const BUCKET = 'mitjul';
  const PAGE = 1000;
  const OVERLAP_MS = 120000;

  class SupaError extends Error {
    constructor(message, status, code) { super(message); this.name = 'SupaError'; this.status = status || 0; this.code = code || ''; }
  }

  /**
   * Supabase 의 흔한 영어 오류를 한글로. 반환 { message, kind }
   * kind: credentials · unconfirmed · exists · closed · password · same · rate · mail · email · banned · link · jwt · captcha
   *       quota(문서 한도) · denied(보관함이 거절 — 소리 한도) · big · type · schema(서버 준비가 덜 됨) · gone(지워진 계정) · ''
   */
  function explain(status, body) {
    let msg = String(body || ''), code = '';
    try {
      const o = JSON.parse(body);
      msg = String(o.error_description || o.msg || o.message || o.error || body);
      code = [o.error_code, o.code, o.statusCode, o.error].filter((x) => typeof x === 'string' || typeof x === 'number').join(' ');
    } catch (e) { /* 글 그대로 */ }
    const m = (code + ' ' + msg).toLowerCase();
    const has = (...words) => words.some((w) => m.includes(w));
    const out = (message, kind) => ({ message, kind: kind || '' });
    if (has('invalid login credentials', 'invalid_credentials')) return out('이메일 또는 비밀번호가 틀렸습니다', 'credentials');
    if (has('email not confirmed', 'email_not_confirmed')) return out('이메일 확인이 아직 끝나지 않았습니다 — 받은 메일의 링크를 눌러 주세요', 'unconfirmed');
    if (has('signups not allowed', 'signup is disabled', 'signup_disabled')) return out('지금은 새로 가입할 수 없습니다 (운영자가 가입을 닫아 두었습니다) — 이미 만든 계정으로 로그인하세요', 'closed');
    if (has('user already registered', 'user_already_exists', 'email_exists')) return out('이미 가입된 이메일입니다 — 로그인하세요', 'exists');
    if (has('same_password', 'different from the old password')) return out('새 비밀번호가 지금 것과 같습니다', 'same');
    if (has('weak_password', 'password should')) {
      const n = (msg.match(/at least (\d+) characters/i) || [])[1];
      return out(n ? '비밀번호가 너무 짧습니다 — ' + n + '자 이상으로 정해 주세요' : '비밀번호가 서버의 규칙에 맞지 않습니다 — 더 길게, 글자와 숫자·기호를 섞어 정해 주세요', 'password');
    }
    if (has('reauthentication')) return out('보안을 위해 로그아웃했다가 다시 로그인한 뒤에 바꿔 주세요', 'reauth');
    if (has('email_address_not_authorized', 'not authorized')) return out('서버가 이 주소로는 메일을 보낼 수 없습니다 — 운영자가 메일 보내기(SMTP)를 설정해야 합니다', 'mail');
    if (has('error sending')) return out('서버가 메일을 보내지 못했습니다 — 운영자가 메일 보내기(SMTP)를 설정해야 합니다', 'mail');
    if (has('over_email_send_rate_limit', 'email rate limit')) return out('메일을 너무 자주 보냈습니다 — 잠시 뒤에 다시 해 보세요', 'rate');
    if (has('rate limit', 'rate_limit', 'too many requests')) return out('요청이 너무 잦습니다 — 잠시 뒤에 다시 해 보세요', 'rate');
    if (has('email_address_invalid') || (has('email address') && has('invalid'))) return out('이메일 주소가 올바르지 않습니다', 'email');
    if (has('user_banned')) return out('이 계정은 운영자가 막아 두었습니다', 'banned');
    if (has('otp_expired', 'link is invalid or has expired')) return out('메일의 링크가 오래됐거나 이미 쓴 것입니다 — 메일을 다시 받아 주세요', 'link');
    if (has('captcha')) return out('운영자가 자동 가입 방지(CAPTCHA)를 켜 두었는데, 이 앱은 아직 그것을 지원하지 않습니다', 'captcha');
    if (has('refresh token', 'refresh_token_not_found', 'jwt expired', 'invalid jwt', 'bad_jwt', 'session_not_found', 'jwt')) return out('로그인이 풀렸습니다 — 다시 로그인하세요', 'jwt');
    if (has('mj_quota_docs')) return out('이 계정에 담을 수 있는 카드 수를 넘었습니다 — 필요 없는 책이나 카드를 지우거나 운영자에게 문의하세요', 'quota');
    if (has('mj_quota_bytes')) return out('이 계정의 저장 공간이 가득 찼습니다 — 필요 없는 책이나 카드를 지우거나 운영자에게 문의하세요', 'quota');
    if (has('mj_quota_doc_size')) return Object.assign(out('카드 하나가 너무 큽니다 — 아주 긴 문장이나 메모를 줄여 주세요', 'quota'), { one: true });
    if (has('mj_bad_doc')) return Object.assign(out('서버가 받지 않는 문서입니다', 'baddoc'), { one: true });
    if (has('mj_quota_total')) return out('서비스 전체의 저장 공간이 가득 찼습니다 — 운영자에게 알려 주세요', 'quota');
    if (has('mj_audio_left')) return out('소리 파일을 다 지우지 못했습니다 — 다시 해 보세요');
    if (has('mj_docs_user_fk') || (has('foreign key') && has(TABLE))) return out('이 계정은 서버에서 지워졌습니다 — 다시 가입해 주세요', 'gone');
    if (has('mj_my_usage', 'mj_delete_account') && has('could not find', 'does not exist', 'schema cache', 'pgrst202')) return out('서버가 예전 스키마입니다 — 운영자가 supabase/schema.sql 을 다시 실행해야 합니다', 'schema');
    if (has(TABLE) && has('does not exist', 'could not find', 'schema cache')) return out('서버에 밑줄 표가 아직 없습니다 — supabase/schema.sql 을 Supabase 의 SQL Editor 에 붙여 넣어 실행하세요', 'schema');
    if (has('permission denied') && has('mj_')) return out('서버의 권한 설정이 덜 됐습니다 — 운영자가 supabase/schema.sql 을 다시 실행해야 합니다', 'schema');
    if (has('bucket not found')) return out('서버에 소리 보관함이 아직 없습니다 — supabase/schema.sql 을 실행하세요', 'schema');
    if (status === 413 || has('exceeded the maximum allowed size', 'payload too large')) return out('소리 파일이 너무 큽니다 (파일 하나는 20MB 까지)', 'big');
    if (status === 415 || has('invalid_mime_type') || (has('mime type') && has('not supported'))) return out('MP3 가 아닌 파일은 올릴 수 없습니다', 'type');
    if (has('row-level security')) return out('서버가 받지 않았습니다 — 소리 저장 공간이 가득 찼을 수 있습니다', 'denied');
    if (has('invalid path specified')) return out('서버 주소가 올바르지 않습니다 — https://xxxx.supabase.co 까지만 넣어 주세요', 'config');
    return out('HTTP ' + status + ' ' + msg.slice(0, 160));
  }
  const korean = (status, body) => explain(status, body).message;

  /** 키의 종류: 'publishable' | 'anon' | 'secret'(앱에 넣으면 안 되는 키) | 'unknown' | '' */
  function keyKind(k) {
    const s = String(k || '').trim();
    if (!s) return '';
    if (/^sb_secret_/i.test(s)) return 'secret';
    if (/^sb_publishable_/i.test(s)) return 'publishable';
    const parts = s.split('.');
    if (parts.length === 3) {
      try {
        const b = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const bin = typeof root.atob === 'function' ? root.atob(b) : Buffer.from(b, 'base64').toString('binary');
        const role = JSON.parse(bin).role;
        return role === 'service_role' ? 'secret' : role === 'anon' ? 'anon' : 'unknown';
      } catch (e) { return 'unknown'; }
    }
    return 'unknown';
  }

  /**
   * 서버 주소를 다듬는다 — "https://이름.supabase.co" 까지만 남긴다.
   * Supabase 화면은 주소를 …/rest/v1/ 까지 붙여서 보여 주기도 한다: 그대로 붙여 넣어도 되게 뒤는 떼어 낸다.
   * (그대로 쓰면 …/rest/v1/auth/v1/signup 으로 가서 "HTTP 404 Invalid path specified in request URL" 이 난다)
   * 앞의 https:// 를 빼고 적어도 받는다. 주소 모양이 아니면 ''. — 아이폰 앱의 SupaClient.baseUrl 과 같은 규칙
   */
  function baseUrl(v) {
    const s = String(v == null ? '' : v).trim();
    if (!s) return '';
    const low = s.toLowerCase();
    let scheme = 'https', rest = s, typed = true;
    if (low.startsWith('https://')) rest = s.slice(8);
    else if (low.startsWith('http://')) { scheme = 'http'; rest = s.slice(7); }
    else if (s.includes('://')) return '';
    else typed = false;
    let end = rest.length;
    for (const c of '/?#') { const i = rest.indexOf(c); if (i !== -1 && i < end) end = i; }
    const host = rest.slice(0, end).toLowerCase();
    if (!host || !/^[a-z0-9.\-:\[\]]+$/.test(host)) return '';
    if (!typed && (!host.includes('.') || host.startsWith('.') || host.endsWith('.'))) return '';
    return scheme + '://' + host;
  }

  /**
   * 쓸 서버를 고른다. saved: 설정 화면에서 직접 넣은 것 { url, key } · base: 앱에 들어 있는 것 (MITJUL_CONFIG)
   * 직접 넣은 주소와 키가 "둘 다" 있을 때만 그것을 쓴다 — 하나만 넣은 반쪽(half)은 쓰지 않고 앱에 들어 있는 서버를 쓴다.
   * (반쪽을 섞어 쓰면 남의 서버에 이 앱의 키를 보내거나, 지워진 키 때문에 가입 칸이 사라진다)
   */
  function pickConfig(saved, base) {
    const s = saved || {}, b = base || {};
    const typedUrl = String(s.url || '').trim(), typedKey = String(s.key || '').trim();
    const su = baseUrl(typedUrl);
    const bu = baseUrl(b.supabaseUrl), bk = String(b.supabaseKey || '').trim();
    const builtIn = !!(bu && bk);
    const custom = !!(su && typedKey);
    return { url: custom ? su : builtIn ? bu : '', key: custom ? typedKey : builtIn ? bk : '', builtIn, custom, half: !custom && !!(typedUrl || typedKey), typedUrl, typedKey };
  }

  const memLocks = new Map();
  function defaultLock(name, fn) {
    if (root.navigator && root.navigator.locks && root.navigator.locks.request) return root.navigator.locks.request('mitjul:' + name, fn);
    const prev = memLocks.get(name) || Promise.resolve();
    const next = prev.then(fn, fn);
    memLocks.set(name, next.catch(() => {}));
    return next;
  }

  /**
   * opts: { url, key, session: { get(): Promise<obj|null>, set(obj|null): Promise }, fetch?, lock?, now? }
   * url·key 는 함수여도 된다 (설정이 바뀌면 바로 따라가게).
   */
  function createClient(opts) {
    const f = opts.fetch || ((...a) => root.fetch(...a));
    const lock = opts.lock || defaultLock;
    const now = opts.now || (() => Date.now());
    const val = (v) => (typeof v === 'function' ? v() : v);
    const base = () => baseUrl(val(opts.url));
    const key = () => String(val(opts.key) || '').trim();
    const configured = () => /^https?:\/\//.test(base()) && !!key();

    async function raw(path, o) {
      if (!configured()) throw new SupaError('Supabase 주소와 키가 아직 없습니다 — 설정 › 동기화에서 넣어 주세요', 0, 'config');
      if (keyKind(key()) === 'secret') throw new SupaError('비밀 키(sb_secret_… · service_role)는 앱에 넣으면 안 됩니다 — 공개 키(sb_publishable_…)를 넣으세요', 0, 'config');
      const headers = Object.assign({ apikey: key() }, (o && o.headers) || {});
      if (o && o.token) headers.Authorization = 'Bearer ' + o.token;
      let res;
      try { res = await f(base() + path, { method: (o && o.method) || 'GET', headers, body: o && o.body }); }
      catch (e) { throw new SupaError('서버에 닿지 못했습니다 — 인터넷 연결을 확인하세요 (' + ((e && e.message) || e) + ')', 0, 'network'); }
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        const why = explain(res.status, text);
        const err = new SupaError(why.message, res.status, 'http');
        err.kind = why.kind;
        err.one = !!why.one;   // 문서 하나의 문제 (그 문서만 빼면 나머지는 올라간다)
        throw err;
      }
      return res;
    }
    const JSON_H = { 'Content-Type': 'application/json' };
    const withRedirect = (path, redirect) => path + (redirect ? (path.includes('?') ? '&' : '?') + 'redirect_to=' + encodeURIComponent(redirect) : '');

    async function saveSession(j) {
      const s = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: now() + (Number(j.expires_in) || 3600) * 1000, user: j.user ? { id: j.user.id, email: j.user.email } : null };
      await opts.session.set(s);
      return s;
    }
    async function signIn(email, password) {
      const r = await raw('/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      const j = await r.json();
      if (!j.access_token) throw new SupaError('응답에 로그인 정보가 없습니다', 200);
      return saveSession(j);
    }
    /**
     * 가입. 바로 로그인되면 세션({ access_token, user … })을, 메일 확인이 필요하면 { confirm: true, existing } 을 돌려준다.
     * existing: 이미 가입된 주소로 보일 때 (메일 확인을 쓰는 서버는 일부러 오류를 내지 않는다 — 그 주소로는 메일이 가지 않는다)
     * redirect: 메일의 링크를 누른 뒤 돌아올 웹 주소 (프로젝트의 Redirect URLs 에 들어 있어야 한다 — 아니면 Site URL 로 간다)
     */
    async function signUp(email, password, redirect) {
      const r = await raw(withRedirect('/auth/v1/signup', redirect), { method: 'POST', headers: JSON_H, body: JSON.stringify({ email, password }) });
      const j = await r.json();
      if (j.access_token) return saveSession(j);
      const u = j.user || j;
      if (u && (u.id || u.email)) return { confirm: true, existing: Array.isArray(u.identities) && u.identities.length === 0 };
      throw new SupaError('가입 응답을 알아보지 못했습니다 — 잠시 뒤에 다시 해 보세요', 200);
    }
    /** 확인 메일 다시 보내기 */
    async function resend(email, redirect) {
      await raw(withRedirect('/auth/v1/resend', redirect), { method: 'POST', headers: JSON_H, body: JSON.stringify({ type: 'signup', email }) });
    }
    /** 비밀번호를 다시 정하는 메일 보내기 (가입된 주소인지는 서버가 알려 주지 않는다) */
    async function recover(email, redirect) {
      await raw(withRedirect('/auth/v1/recover', redirect), { method: 'POST', headers: JSON_H, body: JSON.stringify({ email }) });
    }
    /** 내 계정 고치기 — { password: '새 비밀번호' } */
    async function updateUser(patch) {
      const r = await authed('/auth/v1/user', { method: 'PUT', headers: JSON_H, body: JSON.stringify(patch) });
      const j = await r.json().catch(() => ({}));
      const s = await opts.session.get();
      if (s && s.user && j && j.email && j.email !== s.user.email) await opts.session.set(Object.assign({}, s, { user: { id: s.user.id, email: j.email } }));
      return j;
    }
    /** 이 기기에서 로그아웃. 서버에도 알려 이 기기의 토큰을 못 쓰게 한다 (닿지 않아도 이 기기에서는 이미 로그아웃이다) */
    async function signOut() {
      let s = null;
      try { s = await opts.session.get(); } catch (e) { /* ignore */ }
      await opts.session.set(null);
      if (!s || !s.access_token || !configured()) return;
      let timer = null;
      const bye = raw('/auth/v1/logout?scope=local', { method: 'POST', token: s.access_token }).catch(() => {});
      await Promise.race([bye, new Promise((r) => { timer = setTimeout(r, 2500); if (timer && timer.unref) timer.unref(); })]);
      clearTimeout(timer);
    }
    /**
     * 메일의 링크(가입 확인 · 비밀번호 재설정)를 누르면 웹 앱 주소 뒤에 #access_token=…&refresh_token=…&type=… 이 붙어 돌아온다.
     * 그 # 뒤를 읽는다 — 아직 로그인하지는 않는다 (누구의 계정인지 보여 주고 물어본 뒤 adopt 로 받아들인다:
     * 남이 보낸 링크를 눌렀다고 해서 이 기기의 카드가 그 사람 계정으로 올라가면 안 된다).
     * 반환: null (그런 주소가 아님) | { error } | { type: 'signup'|'recovery'|…, user: { id, email }, tokens }
     */
    async function readFragment(hash) {
      const h = String(hash || '').replace(/^#/, '');
      if (h.startsWith('/') || !/(^|&)(access_token|error|error_code)=/.test(h)) return null;
      const q = new URLSearchParams(h);
      if (q.get('error') || q.get('error_code')) {
        // 주소에 적힌 오류 글은 그대로 보여 주지 않는다 — 누구나 링크에 아무 글이나 적어 보낼 수 있고, 그 글이 앱의 말처럼 보이기 때문이다.
        // 아는 오류만 우리 말로 옮기고, 모르는 것은 한 가지 글로 답한다
        const why = explain(0, JSON.stringify({ error_code: q.get('error_code') || '', msg: q.get('error_description') || q.get('error') || '' }));
        return { error: why.kind ? why.message.replace(/^HTTP 0 /, '') : '링크가 올바르지 않거나 이미 쓴 것입니다 — 다시 로그인하거나 메일을 다시 받아 주세요' };
      }
      const at = q.get('access_token'), rt = q.get('refresh_token');
      if (!at || !rt) return null;
      const u = await (await raw('/auth/v1/user', { token: at })).json();
      return { type: q.get('type') || '', user: { id: u.id, email: u.email }, tokens: { access_token: at, refresh_token: rt, expires_in: Number(q.get('expires_in')) || 3600 } };
    }
    /** readFragment 로 읽은 링크를 받아들여 로그인한다 */
    async function adopt(link) {
      return saveSession(Object.assign({}, link.tokens, { user: link.user }));
    }
    /** 읽고 바로 받아들인다. 반환: null | { error } | { type, session } */
    async function adoptFragment(hash) {
      const link = await readFragment(hash);
      if (!link || link.error) return link;
      return { type: link.type, session: await adopt(link) };
    }
    async function user() { const s = await opts.session.get(); return s && s.user ? s.user : null; }

    /** 쓸 수 있는 사용자 토큰 (만료 1분 전이면 새로 받는다). 여러 창이 동시에 갱신하지 않게 잠근다 */
    async function token(force) {
      let s = await opts.session.get();
      if (!s || !s.refresh_token) throw new SupaError('로그인이 필요합니다', 401, 'signedout');
      if (!force && s.access_token && s.expires_at - now() > 60000) return s.access_token;
      return lock('token', async () => {
        const again = await opts.session.get();
        if (!again || !again.refresh_token) throw new SupaError('로그인이 필요합니다', 401, 'signedout');
        if (again.access_token && again.expires_at - now() > 60000 && (!force || again.access_token !== s.access_token)) return again.access_token;
        let r;
        try {
          r = await raw('/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: again.refresh_token }) });
        } catch (e) {
          if (e.status === 400 || e.status === 401 || e.status === 403) { await opts.session.set(null); throw new SupaError('로그인이 풀렸습니다 — 다시 로그인하세요', 401, 'signedout'); }
          throw e;
        }
        const j = await r.json();
        if (!j.user && again.user) j.user = again.user;
        return (await saveSession(j)).access_token;
      });
    }
    /** 사용자 토큰으로 요청, 401 이면 한 번 갱신해 다시 */
    async function authed(path, o) {
      let t = await token(false);
      try { return await raw(path, Object.assign({}, o, { token: t })); }
      catch (e) {
        if (e.status !== 401 && e.kind !== 'jwt') throw e;   // 보관함은 만료된 토큰에 400 으로 답하기도 한다
        t = await token(true);
        return raw(path, Object.assign({}, o, { token: t }));
      }
    }

    // ── 문서 표 ──
    /**
     * 서버 시각(srv) 순서로 쪽을 나눠 받는다.
     * 다음 쪽은 "몇 번째부터"(offset)가 아니라 "마지막으로 받은 시각부터" 이어 받는다 — 받는 도중에 다른 기기가 카드를 고치면
     * 그 줄이 맨 뒤로 가면서 순서가 밀리는데, 번째로 세면 그때 한 줄을 건너뛰고 영영 받지 못한다.
     * 같은 시각의 줄은 다시 오므로 이미 받은 것은 걸러 낸다. 한 시각에 쪽보다 많은 줄이 몰려 있을 때만 그 시각 안에서 번째를 센다.
     */
    async function pullDocs(sinceISO, onPage) {
      let total = 0, at = sinceISO, op = 'gt', offset = 0;
      let seen = new Set();   // 시각 at 으로 이미 받은 줄
      const keyOf = (r) => r.kind + '\n' + r.id;
      for (;;) {
        const q = '/rest/v1/' + TABLE + '?select=kind,id,data,mod,deleted,srv&srv=' + op + '.' + encodeURIComponent(at) + '&order=srv.asc,kind.asc,id.asc&limit=' + PAGE + (offset ? '&offset=' + offset : '');
        const rows = await (await authed(q)).json();
        if (!Array.isArray(rows) || !rows.length) break;   // 프로젝트의 "Max rows" 가 1000 보다 작을 수 있어서 빈 쪽이 올 때까지 받는다
        const fresh = op === 'gte' ? rows.filter((r) => !(r.srv === at && seen.has(keyOf(r)))) : rows;
        if (fresh.length) { total += fresh.length; await onPage(fresh); }
        const last = rows[rows.length - 1].srv;
        if (op === 'gte' && last === at) { for (const r of rows) seen.add(keyOf(r)); offset += rows.length; }
        else { seen = new Set(rows.filter((r) => r.srv === last).map(keyOf)); at = last; op = 'gte'; offset = 0; }
      }
      return total;
    }
    async function pushDocs(rows) {
      const r = await authed('/rest/v1/' + TABLE + '?on_conflict=user_id,kind,id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(rows),
      });
      const text = await r.text();
      try { return text ? JSON.parse(text) : []; } catch (e) { return []; }
    }

    // ── 소리 보관함 ──
    const objPath = (uid, name) => '/storage/v1/object/' + BUCKET + '/' + encodeURIComponent(uid) + '/' + String(name).split('/').map(encodeURIComponent).join('/');
    async function upload(name, body, mime) {
      const u = await user();
      if (!u) throw new SupaError('로그인이 필요합니다', 401, 'signedout');
      await authed(objPath(u.id, name), { method: 'POST', headers: { 'Content-Type': mime || 'audio/mpeg', 'x-upsert': 'true' }, body });
    }
    async function download(name) {
      const u = await user();
      if (!u) throw new SupaError('로그인이 필요합니다', 401, 'signedout');
      const r = await authed(objPath(u.id, name));
      return r.blob();
    }
    async function removeFiles(names) {
      const u = await user();
      if (!u || !names.length) return;
      await authed('/storage/v1/object/' + BUCKET, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: names.map((n) => u.id + '/' + n) }) });
    }

    /** 내가 쓴 양과 한도 { docs, doc_bytes, audio_files, audio_bytes, max_docs, max_doc_mb, max_audio_files, max_audio_mb } */
    async function usage() {
      const r = await authed('/rest/v1/rpc/mj_my_usage', { method: 'POST', headers: JSON_H, body: '{}' });
      return r.json();
    }
    /**
     * 회원 탈퇴: 서버의 내 소리 파일 → 내 문서와 계정 차례로 지운다. 되돌릴 수 없다.
     * (소리 파일은 보관함 API 로 지워야 진짜 파일까지 없어진다 — 그래서 앱이 먼저 지운다)
     */
    async function deleteAccount(onStep) {
      const u = await user();
      if (!u) throw new SupaError('로그인이 필요합니다', 401, 'signedout');
      const step = (s) => { if (onStep) { try { onStep(s); } catch (e) { /* ignore */ } } };
      let removed = 0, last = '';
      for (let round = 0; round < 1000; round++) {
        const r = await authed('/storage/v1/object/list/' + BUCKET, { method: 'POST', headers: JSON_H, body: JSON.stringify({ prefix: u.id + '/', limit: 1000, offset: 0, sortBy: { column: 'name', order: 'asc' } }) });
        const list = await r.json().catch(() => []);
        const files = (Array.isArray(list) ? list : []).filter((x) => x && x.name && x.id);   // id 가 없는 것은 폴더
        if (!files.length) break;
        if (files[0].name === last) throw new SupaError('소리 파일을 지우지 못했습니다 — 잠시 뒤에 다시 해 보세요', 0, 'http');
        last = files[0].name;
        step('소리 지우는 중 (' + (removed + files.length) + '개)');
        await authed('/storage/v1/object/' + BUCKET, { method: 'DELETE', headers: JSON_H, body: JSON.stringify({ prefixes: files.map((x) => u.id + '/' + x.name) }) });
        removed += files.length;
      }
      step('계정 지우는 중');
      await authed('/rest/v1/rpc/mj_delete_account', { method: 'POST', headers: JSON_H, body: '{}' });
      await opts.session.set(null);
      return { audio: removed };
    }

    return { configured, signIn, signUp, resend, recover, updateUser, signOut, readFragment, adopt, adoptFragment, user, token, authed, raw, pullDocs, pushDocs, upload, download, removeFiles, usage, deleteAccount };
  }

  const audioName = (hlId) => String(hlId).replace(/[^A-Za-z0-9._-]/g, '_') + '.mp3';
  const audioKey = (hlId) => 'audio:' + hlId;

  /**
   * 한 번 맞추기. 반환 { pulled, pushed, uploaded, removed, audioWaiting }
   * store: lib/store.js 의 Store (blobs 포함), client: createClient 결과
   * opts.retryAudio: 서버가 받지 않아 미뤄 둔 소리를 지금 다시 올려 본다 (사람이 "지금 맞추기"를 눌렀을 때)
   */
  const AUDIO_HOLD_MS = 6 * 3600000;
  async function syncOnce(client, store, onStep, opts) {
    const so = opts || {};
    const step = (s) => { if (onStep) { try { onStep(s); } catch (e) { /* ignore */ } } };
    const u = await client.user();
    if (!u) throw new SupaError('로그인이 필요합니다', 401, 'signedout');
    const owner = store.meta.get('uid');
    if (owner && owner !== u.id) throw new SupaError('이 기기에는 다른 계정의 밑줄이 들어 있습니다 — 설정 › 계정에서 지울지 합칠지 골라 주세요', 0, 'owner');
    if (!owner) store.meta.set('uid', u.id);
    const out = { pulled: 0, pushed: 0, uploaded: 0, removed: 0, audioWaiting: 0, skipped: 0 };
    // 맞추는 도중에 계정이 바뀌거나(다른 탭에서 로그인) 이 기기를 지웠으면 멈춘다 — 두 계정의 카드가 섞이거나, 지운 기기에 뒤늦게 써 넣지 않게
    const guard = async () => {
      const now = await client.user();
      if (!now || now.id !== u.id || store.meta.get('uid') !== u.id) throw new SupaError('계정이 바뀌어 맞추기를 멈췄습니다', 0, 'stale');
    };

    // ① 받기
    // 지난번에 본 마지막 서버 시각보다 조금(2분) 앞에서부터 다시 받는다 — 그 무렵 뒤늦게 저장이 끝난 줄을 놓치지 않으려고.
    // 그 구간을 충분히 지난 뒤에 한 번 다시 읽었으면("settled") 다음부터는 겹치지 않고 그 뒤만 받는다.
    step('받는 중');
    const cursor = store.meta.get('cursor') || '1970-01-01T00:00:00.000Z';
    const cursorMs = Date.parse(cursor) || 0;
    const settled = store.meta.get('cursorSettled') === cursor;
    const since = new Date(Math.max(0, cursorMs - (settled ? 0 : OVERLAP_MS))).toISOString();
    const startedAt = Date.now();
    let maxSrv = cursorMs;
    await client.pullDocs(since, async (rows) => {
      await guard();
      out.pulled += store.applyRemote(rows);
      for (const r of rows) { const t = Date.parse(r.srv); if (t > maxSrv) maxSrv = t; }
    });
    await guard();
    // 받은 것이 이 기기에 실제로 저장된 뒤에만 "여기까지 받았다"고 적는다 (저장에 실패했는데 적어 두면 그 카드를 다시는 받지 않는다)
    if (typeof store.flush === 'function') {
      await store.flush();
      if (store.lastError) throw new SupaError('이 기기에 저장하지 못했습니다 — 저장 공간이 남아 있는지 확인해 주세요', 0, 'storage');
    }
    if (maxSrv > cursorMs) { store.meta.set('cursor', new Date(maxSrv).toISOString()); store.meta.set('cursorAt', startedAt); }
    else if (!settled && cursorMs && startedAt - (store.meta.get('cursorAt') || 0) > OVERLAP_MS + 30000) store.meta.set('cursorSettled', cursor);

    // ② 이 기기에만 있는 소리 올리기
    if (store.blobs) {
      const pending = store.list('hl').filter((d) => d.data.media && d.data.media.audio === 'local');
      // 서버가 소리를 받지 않으면(저장 공간 한도) 글은 계속 맞추고, 소리는 여섯 시간 뒤나 "지금 맞추기"를 누를 때 다시 해 본다.
      // 파일 하나의 문제(너무 큼 · MP3 아님)는 그 파일만 건너뛴다.
      const held = store.meta.get('audioBlocked');
      const bad = Object.assign({}, store.meta.get('audioSkip') || {});
      let stop = !!(held && held.until > Date.now() && !so.retryAudio), denied = false, badChanged = false;
      for (const d of pending) {
        const rec = await store.blobs.get(audioKey(d.id));
        if (!rec) continue;   // 다른 기기에서 아직 올리지 않은 것
        if (stop || (bad[d.id] && !so.retryAudio)) { out.audioWaiting++; continue; }
        step('소리 올리는 중');
        try { await client.upload(audioName(d.id), rec.blob || rec.bytes || rec, 'audio/mpeg'); }
        catch (e) {
          if (e.kind === 'denied') { stop = denied = true; out.audioWaiting++; continue; }
          if (e.kind === 'big' || e.kind === 'type') { bad[d.id] = e.kind; badChanged = true; out.audioWaiting++; continue; }
          throw e;
        }
        if (bad[d.id]) { delete bad[d.id]; badChanged = true; }
        const cur = store.data('hl', d.id);
        if (cur && cur.media) store.put('hl', d.id, Object.assign({}, cur, { media: Object.assign({}, cur.media, { audio: 'cloud' }) }));
        out.uploaded++;
      }
      if (denied) store.meta.set('audioBlocked', { at: Date.now(), until: Date.now() + AUDIO_HOLD_MS, n: out.audioWaiting });
      else if (held && !stop) store.meta.set('audioBlocked', null);
      else if (held && stop && held.n !== out.audioWaiting) store.meta.set('audioBlocked', Object.assign({}, held, { n: out.audioWaiting }));
      if (badChanged) store.meta.set('audioSkip', Object.keys(bad).length ? bad : null);
      // 지운 카드의 소리는 서버에서도 지운다
      const trash = (store.meta.get('audioTrash') || []).slice();
      if (trash.length) {
        // 지웠다가 같은 구간을 다시 저장한 카드(id 가 같다)의 소리는 지우지 않는다 — 방금 올린 새 파일이다
        const gone = trash.filter((id) => { const d = store.get('hl', id); return !d || d.del; });
        // 다 지운 것만 목록에서 뺀다 (그 사이에 새로 지운 카드는 남겨 둔다)
        const forget = () => { const left = (store.meta.get('audioTrash') || []).filter((id) => !trash.includes(id)); store.meta.set('audioTrash', left.length ? left : null); };
        try { if (gone.length) await client.removeFiles(gone.map(audioName)); out.removed = gone.length; forget(); }
        catch (e) { if (e.code === 'network' || e.status === 401) throw e; forget(); }
      }
    }

    // ③ 올리기
    // 서버가 받지 않은 문서(너무 크다 · 서버가 읽지 못하는 글자)는 적어 두고, 고치기 전에는 다시 보내지 않는다.
    // 그 한 장 때문에 같은 묶음의 다른 카드와 뒤의 묶음이 모두 막히지 않게 한다.
    const skip = Object.assign({}, store.meta.get('docSkip') || {});   // { 문서 키: { mod, why } }
    let skipChanged = false, refusals = 0;
    const waiting = store.dirtyDocs();
    const byKey = new Map(waiting.map((d) => [d.k, d]));
    for (const k of Object.keys(skip)) { const d = byKey.get(k); if (!d || d.mod !== skip[k].mod) { delete skip[k]; skipChanged = true; } }
    const todo = waiting.filter((d) => !skip[d.k]);
    // 지운 것부터 따로 보낸다: 가득 찬 계정에서도 지우기는 받아들여져 자리가 난다
    const groups = [];
    for (const list of [todo.filter((d) => d.del), todo.filter((d) => !d.del)]) for (let i = 0; i < list.length; i += 200) groups.push(list.slice(i, i + 200));
    const sendGroup = async (part) => {
      await guard();
      step('올리는 중');
      let back;
      try { back = await client.pushDocs(part.map((d) => ({ kind: d.kind, id: d.id, data: d.del ? {} : U.scrub(d.data), mod: d.mod, deleted: !!d.del }))); }
      catch (e) {
        // 문서 하나의 문제로 보이면 반씩 나눠 그 문서를 찾아 빼고 나머지를 올린다. (계정 전체 한도 · 로그인 · 연결 문제는 나눠도 소용없다)
        const oneDoc = e && (e.one || ((e.status === 400 || e.status === 413 || e.status === 422) && !e.kind));
        if (!oneDoc || ++refusals > 40) throw e;
        if (part.length === 1) { skip[part[0].k] = { mod: part[0].mod, why: String(e.message || '').slice(0, 200) }; skipChanged = true; return; }
        const mid = part.length >> 1;
        await sendGroup(part.slice(0, mid));
        await sendGroup(part.slice(mid));
        return;
      }
      await settleGroup(part, back);
    };
    const settleGroup = async (part, back) => {
      for (const d of part) store.markClean(d.k, d.mod);
      out.pushed += part.length;
      if (back && back.length) {
        // 서버가 더 나중 것을 갖고 있었다면 그것을 돌려준다.
        // 이 기기의 시계가 앞서 있어서 서버가 시각만 낮춰 받은 줄은 서버의 시각을 따른다 (안 그러면 매번 다시 올린다)
        const newer = [];
        for (const r of back) {
          const cur = store.get(r.kind, r.id);
          if (!cur || Number(r.mod) === cur.mod) continue;
          if (Number(r.mod) < cur.mod && !cur.dirty && store.adoptMod(cur.k, r)) continue;
          newer.push(r);
        }
        if (newer.length) out.pulled += store.applyRemote(newer);
      }
    };
    try { for (const part of groups) await sendGroup(part); }
    finally {
      out.skipped = Object.keys(skip).length;
      if (skipChanged) store.meta.set('docSkip', out.skipped ? skip : null);
    }
    store.meta.set('lastSync', Date.now());
    await store.flush();
    return out;
  }

  /** 카드의 소리를 가져온다: 이 기기에 있으면 그것, 없으면 서버에서 받아 둔다. 반환 Blob | null */
  async function audioBlob(client, store, hlId) {
    const have = await store.blobs.get(audioKey(hlId));
    if (have) return have.blob || have;
    const d = store.data('hl', hlId);
    if (!d || !d.media || d.media.audio !== 'cloud') return null;
    const blob = await client.download(audioName(hlId));
    await store.blobs.put(audioKey(hlId), { blob, at: Date.now() });
    return blob;
  }

  return { TABLE, BUCKET, SupaError, korean, explain, keyKind, baseUrl, pickConfig, createClient, syncOnce, audioBlob, audioName, audioKey };
});
