/*
 * 밑줄(Mitjul) – 이 기기의 저장소
 *
 * 모든 것은 "문서" 하나씩이다: { kind, id, data, mod(고친 때 ms), del(지움 표식), dirty(서버에 아직 안 올림) }
 *   kind: src(책·글·팟캐스트·영상) · hl(하이라이트 카드) · rv(복습 상태) · mc(마스터 퀴즈 카드) · ln(카드 링크)
 *         bd(캔버스) · day(그날 복습 기록) · set(설정)
 * 읽기는 메모리에서 바로, 쓰기는 메모리에 먼저 반영하고 IndexedDB 에 모아 쓴다.
 * 같은 저장소를 여는 다른 창(확장 프로그램의 배경 일꾼 · 앱 탭)에는 BroadcastChannel 로 바뀐 문서를 알린다.
 * 서버와 맞출 때는 "나중에 고친 쪽이 이긴다"(mod 비교). day 문서만 복습한 카드 목록을 합친다.
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  (root.Mitjul = root.Mitjul || {}).store = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const keyOf = (kind, id) => kind + ':' + id;
  /** 내용이 같은가 — 키 순서는 따지지 않는다 (서버의 jsonb 는 키 순서를 바꿔 돌려준다) */
  function same(a, b) {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
    const arr = Array.isArray(a);
    if (arr !== Array.isArray(b)) return false;
    if (arr) {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false;
      return true;
    }
    let n = 0;
    for (const k in a) { if (a[k] === undefined) continue; n++; if (!same(a[k], b[k])) return false; }
    for (const k in b) if (b[k] !== undefined) n--;
    return n === 0;
  }

  /**
   * day 문서 합치기: 복습한 카드 목록은 합집합, 숫자는 큰 쪽.
   * 어느 쪽에도 없는 칸은 만들지 않는다 — 만들면 합친 것이 서버 것과 달라져, 방금 올린 것을 받아서 한 번 더 올리게 된다.
   */
  function mergeDay(a, b) {
    const ids = Array.from(new Set([].concat((a && a.ids) || [], (b && b.ids) || [])));
    const out = Object.assign({}, b, a);
    out.ids = ids;
    for (const f of ['quiz', 'ok', 'extra', 'goal']) {
      if ((a && a[f] != null) || (b && b[f] != null)) out[f] = Math.max(Number((a && a[f]) || 0), Number((b && b[f]) || 0));
    }
    return out;
  }

  /** 서버와 맞춘 기록 (계정마다 다르다) */
  const SYNC_META = ['uid', 'cursor', 'cursorSettled', 'cursorAt', 'lastSync', 'audioTrash', 'audioBlocked', 'audioSkip', 'docSkip'];

  class Store {
    constructor(adapter) {
      this.adapter = adapter || null;
      this.docs = new Map();
      this.metaMap = new Map();
      this.listeners = new Set();
      this.version = 0;
      this.now = () => Date.now();
      this.mergers = { day: mergeDay };
      this._lists = new Map();
      this._pending = new Map();
      this._pendingMeta = new Map();
      this._flushing = Promise.resolve();
      this._inbox = Promise.resolve();   // 다른 창이 알린 변경을 차례대로 받아들이는 줄
      this._timer = null;
      const self = this;
      this.meta = {
        get(k, dflt) { return self.metaMap.has(k) ? self.metaMap.get(k) : dflt; },
        set(k, v) {
          if (v === undefined || v === null) self.metaMap.delete(k); else self.metaMap.set(k, v);
          self._pendingMeta.set(k, v === undefined ? null : v);
          self._schedule();
          self._emit({ meta: [k] });
        },
      };
    }

    async load() {
      if (!this.adapter) return this;
      const all = await this.adapter.loadAll();
      this.docs.clear();
      for (const d of all.docs) this.docs.set(d.k, d);
      this.metaMap = new Map(all.meta);
      this._lists.clear();
      this.version++;
      if (this.adapter.listen) this.adapter.listen((msg) => { this._inbox = this._inbox.then(() => this._fromOtherContext(msg)).catch((e) => { if (root.console) root.console.warn('[밑줄] 다른 창의 변경을 읽지 못함', e); }); });
      return this;
    }
    /** 다른 창(탭 · 확장 프로그램의 배경 일꾼)이 방금 알린 변경을 모두 받아들일 때까지 기다린다 */
    async settled() {
      if (!this.adapter) return;
      await new Promise((r) => setTimeout(r, 0));   // 이미 도착해 줄 서 있는 알림이 먼저 처리되게 한 박자 쉰다
      await this._inbox;
    }
    /**
     * 디스크에 있는 것으로 메모리를 다시 채운다.
     * 계정을 바꾸기 직전처럼, 다른 창이 바꾼 것을 하나도 놓치면 안 될 때 쓴다.
     */
    async refresh() {
      if (!this.adapter) return;
      await this.flush();
      await this._inbox;
      const all = await this.adapter.loadAll();
      this.docs.clear();
      for (const d of all.docs) this.docs.set(d.k, d);
      this.metaMap = new Map(all.meta);
      // 읽는 사이에 이 창에서 바꾼 것은 아직 디스크에 없다 — 그것이 더 새것이다
      for (const d of this._pending.values()) this.docs.set(d.k, d);
      for (const [k, v] of this._pendingMeta) { if (v === null || v === undefined) this.metaMap.delete(k); else this.metaMap.set(k, v); }
      this._lists.clear();
      this.version++;
      this._emit({ keys: all.docs.map((d) => d.k), meta: all.meta.map((m) => m[0]), other: true });
    }

    get(kind, id) { return this.docs.get(keyOf(kind, id)); }
    /** 지워지지 않은 문서의 data (없으면 undefined) */
    data(kind, id) { const d = this.docs.get(keyOf(kind, id)); return d && !d.del ? d.data : undefined; }
    has(kind, id) { const d = this.docs.get(keyOf(kind, id)); return !!d && !d.del; }
    /** 지움 표식까지 포함해 이 id 를 본 적이 있나 (가져오기에서 지운 것을 되살리지 않으려고) */
    known(kind, id) { return this.docs.has(keyOf(kind, id)); }

    list(kind) {
      let hit = this._lists.get(kind);
      if (hit && hit.v === this.version) return hit.list;
      const list = [];
      const prefix = kind + ':';
      for (const d of this.docs.values()) if (!d.del && d.kind === kind && d.k.startsWith(prefix)) list.push(d);
      this._lists.set(kind, { v: this.version, list });
      return list;
    }

    put(kind, id, data, opts) {
      const k = keyOf(kind, id);
      const old = this.docs.get(k);
      if (old && !old.del && same(old.data, data)) return old;
      const mod = Math.max(this.now(), old ? old.mod + 1 : 0);
      const doc = { k, kind, id, mod: opts && opts.mod ? opts.mod : mod, del: false, dirty: true, data };
      this._set(doc);
      this._emit({ keys: [k], local: true });
      return doc;
    }
    /** 있는 문서의 몇몇 필드만 바꾼다 (없으면 새로 만든다) */
    patch(kind, id, fields) { return this.put(kind, id, Object.assign({}, this.data(kind, id) || {}, fields)); }
    remove(kind, id) {
      const k = keyOf(kind, id);
      const old = this.docs.get(k);
      if (!old || old.del) return;
      this._set({ k, kind, id, mod: Math.max(this.now(), old.mod + 1), del: true, dirty: true, data: {} });
      this._emit({ keys: [k], local: true });
    }
    /** 여러 변경을 한 번의 알림으로 묶는다 */
    batch(fn) {
      this._batch = (this._batch || 0) + 1;
      try { return fn(); } finally {
        this._batch--;
        if (!this._batch && this._batched) { const m = this._batched; this._batched = null; this._emit(m); }
      }
    }

    dirtyDocs() { const out = []; for (const d of this.docs.values()) if (d.dirty) out.push(d); return out; }
    markClean(k, mod) {
      const d = this.docs.get(k);
      if (d && d.dirty && d.mod === mod) this._set(Object.assign({}, d, { dirty: false }), true);
    }
    /** 서버가 같은 내용을 더 낮은 시각으로 받아 두었으면 그 시각을 따른다. 내용이 다르면 false */
    adoptMod(k, row) {
      const d = this.docs.get(k);
      if (!d || d.del !== !!row.deleted || (!d.del && !same(d.data, row.data || {}))) return false;
      this._set(Object.assign({}, d, { mod: Number(row.mod) || 0, dirty: false }), true);
      return true;
    }

    /** 서버에서 온 행들을 합친다. 반환: 받아들인 수 */
    applyRemote(rows) {
      let applied = 0;
      const keys = [];
      const model = root.Mitjul && root.Mitjul.model;   // 카드 모델이 실려 있으면 그 규칙으로 걸러 낸다 (lib/model.js okDoc · tidy)
      for (const r of rows || []) {
        if (!r || !r.kind || r.id == null) continue;
        // 서버에서 온 줄도 그대로 믿지 않는다: 모르는 종류 · 이상한 id 는 버리고, 내용은 종류에 맞는 모양으로 다듬는다
        if (model && model.okDoc && !model.okDoc(r.kind, String(r.id))) continue;
        const k = keyOf(r.kind, r.id);
        const mod = Number(r.mod) || 0;
        const data = r.deleted ? {} : (model && model.tidy ? model.tidy(r.kind, r.data) : (r.data || {}));
        const remote = { k, kind: r.kind, id: String(r.id), mod, del: !!r.deleted, dirty: false, data };
        const cur = this.docs.get(k);
        const merger = this.mergers[r.kind];
        if (!cur) { this._set(remote, true); applied++; keys.push(k); continue; }
        if (merger && !cur.del && !remote.del) {
          // 두 쪽을 합친다. 합친 결과가 서버 것과 다르면 다시 올려야 한다
          const merged = merger(mod >= cur.mod ? remote.data : cur.data, mod >= cur.mod ? cur.data : remote.data);
          if (same(merged, remote.data)) {
            if (!same(cur.data, merged) || cur.dirty || cur.mod !== mod) { this._set(remote, true); applied++; keys.push(k); }
          } else if (!same(merged, cur.data) || !cur.dirty || cur.mod <= mod) {
            // 서버 것보다 나중 시각을 찍어야 올렸을 때 받아들여진다
            this._set({ k, kind: r.kind, id: String(r.id), mod: Math.max(this.now(), mod + 1, cur.mod + 1), del: false, dirty: true, data: merged }, true);
            applied++; keys.push(k);
          }
          continue;
        }
        if (mod > cur.mod) { this._set(remote, true); applied++; keys.push(k); }
        else if (mod === cur.mod) { if (cur.dirty && cur.del === remote.del && same(cur.data, remote.data)) this._set(remote, true); }
        else if (!cur.dirty) { this._set(Object.assign({}, cur, { dirty: true }), true); } // 서버가 더 옛것을 갖고 있다 → 다시 올린다
      }
      if (keys.length) this._emit({ keys, remote: true });
      return applied;
    }

    onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
    async flush() {
      if (this._timer) { clearTimeout(this._timer); this._timer = null; }
      this._write();
      await this._flushing;
    }
    /**
     * 이 기기의 모든 것을 지운다 (계정을 바꿀 때 · 탈퇴할 때).
     * keep: 남겨 둘 meta 키 — 로그인이나 서버 주소처럼 카드가 아니라 이 기기에 딸린 것
     */
    async wipe(keep) {
      const kept = [];
      for (const k of keep || []) if (this.metaMap.has(k)) kept.push([k, this.metaMap.get(k)]);
      if (this._timer) { clearTimeout(this._timer); this._timer = null; }
      this._pending.clear(); this._pendingMeta.clear();
      await this._flushing;   // 쓰고 있던 것이 지운 뒤에 내려앉지 않게 끝나기를 기다린다
      this.docs.clear(); this.metaMap.clear(); this._pending.clear(); this._pendingMeta.clear(); this._lists.clear();
      this.version++;
      if (this.adapter && this.adapter.wipe) await this.adapter.wipe();
      else if (this.blobs && this.blobs.clear) await this.blobs.clear();
      for (const [k, v] of kept) { this.metaMap.set(k, v); this._pendingMeta.set(k, v); }
      if (kept.length) await this.flush();
      this._emit({ wiped: true });
    }
    /**
     * 이 기기의 문서를 계정에서 떼어 낸다 (탈퇴한 뒤에도 카드를 남길 때 · 다른 계정에 합칠 때).
     * 모든 문서를 "아직 올리지 않은 것"으로 돌리고 맞춘 기록을 지운다 — 다음에 로그인하는 계정으로 모두 올라간다.
     * 지움 표식은 올리지 않는다 (새 계정에는 지울 것이 없다).
     */
    detach() {
      for (const d of Array.from(this.docs.values())) {
        // 지움 표식은 올리지 않고 시각도 0 으로 돌린다: 새 계정에 같은 카드가 살아 있으면 그쪽이 이긴다.
        // (시각을 그대로 두면 첫 받기에서 "이 기기가 더 나중"이 되어 새 계정의 멀쩡한 카드를 지우게 된다)
        if (d.del) { if (d.dirty || d.mod !== 0) this._set(Object.assign({}, d, { dirty: false, mod: 0 }), true); }
        else if (!d.dirty) this._set(Object.assign({}, d, { dirty: true }), true);
      }
      for (const k of SYNC_META) if (this.metaMap.has(k)) this.meta.set(k, null);
    }

    _set(doc, quiet) {
      this.docs.set(doc.k, doc);
      this.version++;
      this._pending.set(doc.k, doc);
      this._schedule();
    }
    _schedule() {
      if (!this.adapter || this._timer) return;
      this._timer = setTimeout(() => { this._timer = null; this._write(); }, 60);
    }
    _write() {
      if (!this.adapter) { this._pending.clear(); this._pendingMeta.clear(); return; }
      if (!this._pending.size && !this._pendingMeta.size) return;
      const docs = Array.from(this._pending.values());
      const meta = Array.from(this._pendingMeta.entries());
      this._pending.clear(); this._pendingMeta.clear();
      this._flushing = this._flushing.then(() => this.adapter.write(docs, meta)).then(() => { this.lastError = null; this._fails = 0; }, (e) => {
        // 디스크에 쓰지 못했다 (저장 공간이 가득 찼다 등) → 버리지 않고 "쓸 것"으로 되돌려 둔다. 그 사이에 더 새로 고친 것이 있으면 그것을 둔다
        this.lastError = e;
        for (const d of docs) if (!this._pending.has(d.k) && this.docs.get(d.k) === d) this._pending.set(d.k, d);
        for (const [k, v] of meta) if (!this._pendingMeta.has(k)) this._pendingMeta.set(k, v);
        this._fails = (this._fails || 0) + 1;
        if (root.console) root.console.warn('[밑줄] 저장 실패', e);
        if (this._fails <= 5 && !this._timer) this._timer = setTimeout(() => { this._timer = null; this._write(); }, 2000 * this._fails);
        for (const fn of this.listeners) { try { fn({ storageError: true, error: e }); } catch (x) { /* ignore */ } }
      });
    }
    _emit(msg) {
      if (this._batch) {
        const b = this._batched || (this._batched = { keys: [], meta: [] });
        if (msg.keys) b.keys.push.apply(b.keys, msg.keys);
        if (msg.meta) b.meta.push.apply(b.meta, msg.meta);
        if (msg.local) b.local = true;
        if (msg.remote) b.remote = true;
        return;
      }
      for (const fn of Array.from(this.listeners)) { try { fn(msg); } catch (e) { if (root.console) root.console.error(e); } }
    }
    async _fromOtherContext(msg) {
      if (!msg) return;
      if (msg.wiped) {
        // 다른 창에서 이 기기를 비웠다 — 아직 쓰지 않은 것도 버린다 (쓰면 지운 것이 되살아난다)
        if (this._timer) { clearTimeout(this._timer); this._timer = null; }
        this.docs.clear(); this.metaMap.clear(); this._pending.clear(); this._pendingMeta.clear(); this._lists.clear();
        this.version++;
        this._emit({ wiped: true, other: true });
        return;
      }
      const keys = [];
      if (msg.keys && msg.keys.length) {
        const docs = await this.adapter.readDocs(msg.keys);
        for (const d of docs) {
          if (!d) continue;
          const cur = this.docs.get(d.k);
          // 같은 시각인데 "올릴 것" 표시만 다르면 디스크를 따른다 (올리기를 마쳤거나, 계정에서 떼어 내 다시 올려야 하게 됐다)
          if (!cur || d.mod > cur.mod || (d.mod === cur.mod && cur.dirty !== d.dirty && !this._pending.has(d.k))) {
            this.docs.set(d.k, d); keys.push(d.k);
            this._pending.delete(d.k);   // 이 창이 쓰려던 더 옛것으로 디스크의 새것을 덮지 않는다
          }
        }
        if (keys.length) this.version++;
      }
      let metaKeys = [];
      if (msg.meta && msg.meta.length) {
        const vals = await this.adapter.readMeta(msg.meta);
        msg.meta.forEach((k, i) => {
          if (this._pendingMeta.has(k)) return;   // 이 창이 방금 바꾸고 아직 쓰지 않은 값이 있다 — 곧 그것이 디스크에 간다
          if (vals[i] === undefined || vals[i] === null) this.metaMap.delete(k); else this.metaMap.set(k, vals[i]);
        });
        metaKeys = msg.meta;
      }
      if (keys.length || metaKeys.length) this._emit({ keys, meta: metaKeys, other: true });
    }
  }

  // ── IndexedDB 어댑터 ──
  function idbAdapter(name) {
    const dbName = name || 'mitjul';
    let dbp = null;
    const chan = typeof BroadcastChannel === 'function' ? new BroadcastChannel('mitjul:' + dbName) : null;
    const open = () => dbp || (dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs', { keyPath: 'k' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
        if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
    const done = (tx) => new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('저장이 중단되었습니다')); });
    const reqP = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    return {
      async loadAll() {
        const db = await open();
        const tx = db.transaction(['docs', 'meta'], 'readonly');
        const docs = await reqP(tx.objectStore('docs').getAll());
        const mk = await reqP(tx.objectStore('meta').getAllKeys());
        const mv = await reqP(tx.objectStore('meta').getAll());
        return { docs, meta: mk.map((k, i) => [k, mv[i]]) };
      },
      async write(docs, meta) {
        const db = await open();
        const tx = db.transaction(['docs', 'meta'], 'readwrite');
        const ds = tx.objectStore('docs'), ms = tx.objectStore('meta');
        for (const d of docs) ds.put(d);
        for (const [k, v] of meta) { if (v === null || v === undefined) ms.delete(k); else ms.put(v, k); }
        await done(tx);
        if (chan) chan.postMessage({ keys: docs.map((d) => d.k), meta: meta.map((m) => m[0]) });
      },
      async readDocs(keys) {
        const db = await open();
        const s = db.transaction('docs', 'readonly').objectStore('docs');
        return Promise.all(keys.map((k) => reqP(s.get(k))));
      },
      async readMeta(keys) {
        const db = await open();
        const s = db.transaction('meta', 'readonly').objectStore('meta');
        return Promise.all(keys.map((k) => reqP(s.get(k))));
      },
      listen(fn) { if (chan) chan.onmessage = (e) => fn(e.data); },
      async wipe() {
        const db = await open();
        const tx = db.transaction(['docs', 'meta', 'blobs'], 'readwrite');
        tx.objectStore('docs').clear(); tx.objectStore('meta').clear(); tx.objectStore('blobs').clear();
        await done(tx);
        if (chan) chan.postMessage({ wiped: true });
      },
      blobs: {
        async get(k) { const db = await open(); return reqP(db.transaction('blobs', 'readonly').objectStore('blobs').get(k)); },
        async put(k, v) { const db = await open(); const tx = db.transaction('blobs', 'readwrite'); tx.objectStore('blobs').put(v, k); await done(tx); },
        async delete(k) { const db = await open(); const tx = db.transaction('blobs', 'readwrite'); tx.objectStore('blobs').delete(k); await done(tx); },
        async keys() { const db = await open(); return reqP(db.transaction('blobs', 'readonly').objectStore('blobs').getAllKeys()); },
      },
    };
  }

  /** 메모리만 쓰는 어댑터 없는 저장소 (테스트 · node) */
  function memory() {
    const s = new Store(null);
    const blobs = new Map();
    s.blobs = {
      async get(k) { return blobs.get(k); },
      async put(k, v) { blobs.set(k, v); },
      async delete(k) { blobs.delete(k); },
      async keys() { return Array.from(blobs.keys()); },
      async clear() { blobs.clear(); },
    };
    return s;
  }

  async function open(name) {
    const adapter = idbAdapter(name);
    const s = new Store(adapter);
    s.blobs = adapter.blobs;
    await s.load();
    return s;
  }

  return { Store, open, memory, idbAdapter, keyOf, mergeDay, same };
});
