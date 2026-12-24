// 밑줄 – 개인정보 안내: 운영자 연락처가 설정(config.js)에 있으면 보여 준다
(function () {
  'use strict';
  // 영어 화면: 한국어 글을 감추고 영어 글을 보인다 (privacy.html 에 둘 다 적혀 있다)
  var lang = globalThis.Mitjul && globalThis.Mitjul.i18n;
  var en = !!(lang && lang.en);
  if (en) {
    document.documentElement.lang = 'en';
    document.title = 'Mitjul – Privacy';
    var ko = document.querySelectorAll('[data-lang="ko"]'), eng = document.querySelectorAll('[data-lang="en"]');
    for (var i = 0; i < ko.length; i++) ko[i].hidden = true;
    for (var j = 0; j < eng.length; j++) eng[j].hidden = false;
  }
  var c = (globalThis.MITJUL_CONFIG || {}).contact;
  var el = document.getElementById(en ? 'contact-en' : 'contact');
  if (!el || !c || typeof c !== 'string') return;
  c = c.trim();
  el.textContent = en ? 'Operator: ' : '운영자: ';   // i18n:skip (이 페이지는 두 언어를 손으로 가른다)
  if (/^[^@\s<>"']+@[^@\s<>"']+\.[^@\s<>"']+$/.test(c)) {
    var a = document.createElement('a');
    a.href = 'mailto:' + c;
    a.textContent = c;
    el.appendChild(a);
  } else if (/^https:\/\/[^\s<>"']+$/.test(c)) {
    var b = document.createElement('a');
    b.href = c; b.target = '_blank'; b.rel = 'noopener';
    b.textContent = c;
    el.appendChild(b);
  } else {
    el.appendChild(document.createTextNode(c.slice(0, 200)));
  }
})();
