// 밑줄 – 개인정보 안내: 운영자 연락처가 설정(config.js)에 있으면 보여 준다
(function () {
  'use strict';
  var c = (globalThis.MITJUL_CONFIG || {}).contact;
  var el = document.getElementById('contact');
  if (!el || !c || typeof c !== 'string') return;
  c = c.trim();
  el.textContent = '운영자: ';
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
