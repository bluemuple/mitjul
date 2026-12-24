/*
 * 밑줄(Mitjul) – 복습 간격 (망각 곡선 · Anki 식 간격 반복)
 *
 * 두 가지 카드가 있다.
 *  1) 퀴즈 카드(빈칸 채우기 · 질문과 답): Anki(SM-2) 방식. 답한 뒤 다시/어려움/알맞음/쉬움 으로 다음 간격이 정해진다.
 *     - 새 카드: 다시 = 10분 뒤(같은 복습 안에서 한 번 더), 어려움·알맞음 = 내일, 쉬움 = 4일 뒤
 *     - 복습 카드: 어려움 ×1.2, 알맞음 ×ease(기본 2.5), 쉬움 ×ease×1.3. 늦게 본 날수도 조금 쳐 준다.
 *     - 틀리면(다시) 간격이 1/4 로 줄고 ease 가 0.2 내려간다 (최소 1.3).
 *  2) 그냥 다시 읽는 하이라이트: 잊을 만하면 다시 보이게, 볼 때마다 간격이 2.5배씩 늘어난다 (1→3→8→20→50→125→313→365일).
 *     카드마다 '자주(절반)/보통/가끔(2배)/아주 가끔(4배)' 을 정할 수 있고, 책·글 단위로도 정할 수 있다.
 *
 * 상태: { due(다음에 볼 때, ms), ivl(간격, 일), ease, reps, lapses, last(마지막으로 본 때), f(빈도 배수) }
 * 아이폰 앱(ios/…/SRS.swift)이 똑같은 계산을 한다 — tests/unit 이 만든 값으로 양쪽을 맞춰 본다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  (root.Mitjul = root.Mitjul || {}).srs = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DAY = 86400000, MIN = 60000;
  const AGAIN = 1, HARD = 2, GOOD = 3, EASY = 4;
  const MAX_IVL = 3650, MAX_PASSIVE = 365, PASSIVE_GROWTH = 2.5;

  function fresh() { return { due: 0, ivl: 0, ease: 2.5, reps: 0, lapses: 0, last: 0, f: 1 }; }
  function fill(st) {
    const s = fresh();
    if (st) for (const k of Object.keys(s)) if (typeof st[k] === 'number' && Number.isFinite(st[k])) s[k] = st[k];
    return s;
  }
  function clampEase(e) { return Math.max(1.3, Math.min(3.0, Math.round(e * 100) / 100)); }

  /** 퀴즈 카드에 답했다 → 새 상태 */
  function gradeQuiz(st, rating, now) {
    const s = fill(st);
    const late = s.ivl >= 1 && s.due > 0 ? Math.max(0, Math.floor((now - s.due) / DAY)) : 0;
    let ivl, due;
    if (rating === AGAIN) {
      if (s.ivl >= 1) { s.lapses += 1; s.ease = clampEase(s.ease - 0.2); ivl = Math.max(1, Math.round(s.ivl * 0.25)); }
      else ivl = 0;
      due = now + 10 * MIN;
    } else if (s.ivl < 1) {
      ivl = rating === EASY ? 4 : 1;
      if (rating === HARD) s.ease = clampEase(s.ease - 0.15);
      if (rating === EASY) s.ease = clampEase(s.ease + 0.15);
      due = now + ivl * DAY;
    } else {
      if (rating === HARD) { ivl = Math.max(s.ivl + 1, Math.round(s.ivl * 1.2)); s.ease = clampEase(s.ease - 0.15); }
      else if (rating === EASY) { ivl = Math.max(s.ivl + 1, Math.round((s.ivl + late) * s.ease * 1.3)); s.ease = clampEase(s.ease + 0.15); }
      else ivl = Math.max(s.ivl + 1, Math.round((s.ivl + late / 2) * s.ease));
      ivl = Math.min(ivl, MAX_IVL);
      due = now + ivl * DAY;
    }
    s.ivl = ivl; s.due = due; s.reps += 1; s.last = now;
    return s;
  }

  /** 하이라이트를 복습에서 읽고 넘겼다(간직) → 새 상태. factor = 책·글 빈도 배수 (카드 자신의 배수 f 는 상태 안에 있다) */
  function seenHighlight(st, now, factor) {
    const s = fill(st);
    const base = s.ivl < 1 ? 1 : Math.min(MAX_PASSIVE, Math.max(s.ivl + 1, Math.round(s.ivl * PASSIVE_GROWTH)));
    const k = (s.f > 0 ? s.f : 1) * (factor > 0 ? factor : 1);
    s.ivl = base;
    s.due = now + Math.max(1, Math.round(base * k)) * DAY;
    s.reps += 1; s.last = now;
    return s;
  }

  /** 며칠 뒤에 다시 (예: "내일 다시 보기") — 간격 사다리는 그대로 둔다 */
  function snooze(st, now, days) {
    const s = fill(st);
    s.due = now + Math.max(1, Math.round(days)) * DAY;
    s.last = now;
    return s;
  }

  /** 카드의 빈도 배수를 바꾼다 (0.5 자주 · 1 보통 · 2 가끔 · 4 아주 가끔). 이미 잡힌 다음 날짜도 그에 맞춰 옮긴다 */
  function setFactor(st, f, now) {
    const s = fill(st);
    const old = s.f > 0 ? s.f : 1;
    s.f = f > 0 ? f : 1;
    if (s.due > now && s.last > 0 && s.ivl >= 1) {
      const span = Math.max(DAY, Math.round((s.due - s.last) * (s.f / old)));
      s.due = Math.max(now + DAY, s.last + span);
    }
    return s;
  }

  /** 버튼에 보여 줄 "다음에 볼 때" (일 수; 다시 = 0) */
  function preview(st, rating, now) {
    const n = gradeQuiz(st, rating, now);
    return rating === AGAIN ? 0 : n.ivl;
  }
  function previewSeen(st, now, factor) { return Math.round((seenHighlight(st, now, factor).due - now) / DAY); }

  /** 기억 유지율 추정 (망각 곡선 R = e^(-t/S)): 간격 ivl 일 때 그 간격이 지나면 90% 로 본다 */
  function retention(st, now) {
    const s = fill(st);
    if (!s.last || s.ivl < 1) return s.reps ? 0.5 : 0;
    const t = Math.max(0, (now - s.last) / DAY);
    return Math.exp(Math.log(0.9) * t / s.ivl);
  }

  return { DAY, AGAIN, HARD, GOOD, EASY, MAX_IVL, MAX_PASSIVE, fresh, fill, gradeQuiz, seenHighlight, snooze, setFactor, preview, previewSeen, retention };
});
