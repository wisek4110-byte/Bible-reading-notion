/* 설정 전 미리보기용 예시 기록 (실제 기록은 들어 있지 않아요) */
window.SHELF_DEMO = (function () {
  var COUNTS = [50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,
    28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22];
  var FIRST = [], n = 0;
  COUNTS.forEach(function (c) { FIRST.push(n + 1); n += c; });
  function N(b, ch) { return FIRST[b] + ch - 1; }
  function pad(x) { return (x < 10 ? '0' : '') + x; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  var now = new Date(), today = ymd(now);
  var seed = 7;
  function rnd() { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed % 10000) / 10000; }

  // 예시 구절 (책, 장, 글)
  var SAMPLE = [
    [39, 6, '먼저 그의 나라와 그의 의를 구하라 (마 6:33)'],
    [39, 11, '수고하고 무거운 짐 진 자들아 다 내게로 오라 (마 11:28)'],
    [42, 1, '태초에 말씀이 계시니라 (요 1:1)'],
    [42, 15, '나는 포도나무요 너희는 가지라 (요 15:5)'],
    [44, 8, '모든 것이 합력하여 선을 이루느니라 (롬 8:28)'],
    [45, 13, '사랑은 오래 참고 사랑은 온유하며 (고전 13:4)'],
    [49, 4, '내게 능력 주시는 자 안에서 내가 모든 것을 할 수 있느니라 (빌 4:13)'],
    [51, 5, '항상 기뻐하라 쉬지 말고 기도하라 범사에 감사하라 (살전 5:16-18)'],
    [57, 11, '믿음은 바라는 것들의 실상이요 (히 11:1)'],
    [65, 3, '보라 내가 문 밖에 서서 두드리노니 (계 3:20)'],
    [0, 1, '태초에 하나님이 천지를 창조하시니라 (창 1:1)'],
    [5, 1, '강하고 담대하라 (수 1:9)'],
    [18, 23, '여호와는 나의 목자시니 내게 부족함이 없으리로다 (시 23:1)'],
    [18, 1, '복 있는 사람은 시냇가에 심은 나무가 (시 1:3)'],
    [39, 5, '마음이 청결한 자는 복이 있나니 (마 5:8)']
  ];
  var verseAt = {};
  SAMPLE.forEach(function (v) { verseAt[N(v[0], v[1])] = v[2]; });

  // 신약부터 읽고 구약으로 넘어가는 예시 1독
  var seq = [];
  for (var b = 39; b < 66; b++) for (var c = 1; c <= COUNTS[b]; c++) seq.push(N(b, c));
  for (b = 0; b < 39; b++) for (c = 1; c <= COUNTS[b]; c++) seq.push(N(b, c));
  var recs = [], verses = [], start = '2025-03-03', i = 0;
  var d = new Date(2025, 2, 3);
  while (ymd(d) < today && i < seq.length) {
    if (rnd() < 0.62) {
      var k = 1 + Math.floor(rnd() * 3), list = [];
      for (var j = 0; j < k && i < seq.length; j++) { list.push(seq[i]); recs.push([ymd(d), seq[i], 1]); i++; }
      list.forEach(function (x) { if (verseAt[x]) verses.push({ d: ymd(d), c: list.slice(), t: verseAt[x] }); });
    }
    d.setDate(d.getDate() + 1);
  }
  var round = 1;
  function payload(extra) {
    var read = {};
    recs.forEach(function (r) { if (r[2] === round) read[r[1]] = true; });
    var out = { today: today, state: { round: round, start: start, read: Object.keys(read).map(Number), pending: 0, hubPending: false, notion: true, lastError: '', sheetUrl: '' }, recs: recs.slice() };
    for (var k in extra) out[k] = extra[k];
    return out;
  }
  function wait(v, ms) { return new Promise(function (res) { setTimeout(function () { res(JSON.parse(JSON.stringify(v))); }, ms || 350); }); }
  return {
    shelfLoad: function () { return wait(payload()); },
    shelfVerses: function (from) { return wait({ list: verses.filter(function (v) { return v.d >= (from || ''); }), queued: [] }, 500); },
    shelfSave: function (list, date, vs) {
      list.forEach(function (x) { recs.push([date, x, date >= start ? round : round - 1]); });
      if (vs && vs.length) verses.push({ d: date, c: list.slice(), t: vs.join('\n') });
      return wait(payload({ notion: { ok: true, sent: list.length }, counted: date >= start, verse: vs && vs.length ? 'saved' : undefined }), 700);
    },
    shelfResend: function () { return wait(payload({ notion: { ok: true, sent: 0 } })); },
    shelfAdvance: function () { round++; start = today; return wait(payload({ notion: { ok: true } })); },
    shelfPrefs: function (p) { return wait({ theme: (p && p.theme) || 'auto' }, 200); }
  };
})();
