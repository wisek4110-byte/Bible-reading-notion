/**
 * 성경 책장 위젯 — 기존 '성경읽기 진행표' Apps Script 프로젝트에 더하는 파일
 *
 * 화면은 GitHub Pages(https://wisek4110-byte.github.io/Bible-reading-notion/)에 있고,
 * 이 파일이 그 화면과 기존 Code.gs 사이를 이어 줘요.
 *
 * - 기록은 기존 Code.gs의 record()를 그대로 불러요. 시트 '기록'에 먼저 쓰고, 노션 '읽기 기록'으로 보내는 방식,
 *   25장씩 묶기, 회독 계산, 실패하면 '대기/실패'로 남겼다가 다시 보내기까지 기존 진행표와 똑같아요.
 * - 더하는 것은 두 가지예요.
 *   1) 기억에 남는 구절: 방금 만든 노션 기록 페이지의 '기억에 남는 구절' 칸에 넣어요.
 *      노션에 바로 못 보냈으면 잠시 보관했다가 '노션에 다시 보내기' 때 함께 넣어요.
 *   2) 연도별 책장: 시트 '기록' 전체와 노션의 구절을 읽어 화면에 보내요.
 *   3) 화면 설정(밝게/어둡게): 스크립트 속성 SHELF_PREFS에 저장해서, 어느 기기·브라우저(시크릿 창 포함)에서 열어도 같아요.
 * - 기존 Code.gs에는 doPost가 없어서, 여기의 doPost와 겹치지 않아요. 기존 진행표(doGet)는 그대로예요.
 * - 오늘의 말씀 위젯(bible-random-notion 저장소의 Verse.gs)을 더하면, 이 doPost가 그 함수도 받아 줘요.
 *
 * 스크립트 속성 (⚙ 프로젝트 설정 → 스크립트 속성)
 *   SHELF_KEY     (필수) 위젯 주소 끝 k= 값과 같아야 열려요. shelfSetup을 실행하면 없을 때 만들어 줘요.
 *   NOTION_TOKEN  기존 '처음 설정'에서 넣은 값을 그대로 써요.
 */

var SHELF = {
  PAGE: 'https://wisek4110-byte.github.io/Bible-reading-notion/',
  VERSE_PROP: '기억에 남는 구절',   // 노션 읽기 기록의 텍스트 칸
  QUEUE: 'SHELF_VERSE_QUEUE',        // 노션에 아직 못 넣은 구절 (스크립트 속성)
  QUEUE_MAX: 40,
  PREFS: 'SHELF_PREFS',              // 화면 설정 (스크립트 속성)
  THEMES: ['auto', 'light', 'dark']
};

/* ------------------------------------------------------------ 웹 앱 (JSON) */

/** 위젯이 보내는 요청: { fn, key, args } (Content-Type: text/plain) */
function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var fns = { shelfLoad: shelfLoad, shelfVerses: shelfVerses, shelfSave: shelfSave, shelfResend: shelfResend, shelfAdvance: shelfAdvance, shelfPrefs: shelfPrefs };
    // 오늘의 말씀 위젯(Verse.gs)을 더했으면 그 함수도 받아요
    if (typeof VERSE_API === 'object' && VERSE_API) {
      for (var k in VERSE_API) if (Object.prototype.hasOwnProperty.call(VERSE_API, k)) fns[k] = VERSE_API[k];
    }
    if (!Object.prototype.hasOwnProperty.call(fns, req.fn)) throw new Error('unknown function');
    shelfCheckKey_(String(req.key || ''));
    var data = fns[req.fn].apply(null, Array.isArray(req.args) ? req.args : []);
    return shelfJson_({ ok: true, data: data });
  } catch (err) {
    return shelfJson_({ ok: false, error: errMsg_(err) });
  }
}

function shelfJson_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function shelfCheckKey_(key) {
  var want = PropertiesService.getScriptProperties().getProperty('SHELF_KEY') || '';
  if (!want) throw new Error('SHELF_KEY 가 설정되지 않았어요. 편집기에서 shelfSetup 을 실행해 주세요.');
  if (key !== want) throw new Error('access key mismatch');
}

/* ------------------------------------------------------------ 위젯이 부르는 함수 */

/** 책장을 처음 열 때: 이번 회독 상태 + 시트 기록 전체 (연도별 책장 계산용) */
function shelfLoad() {
  ensureSheets_();
  return shelfPayload_({ prefs: shelfPrefs_() });
}

/**
 * 화면 설정 저장 (지금은 theme: 'auto' | 'light' | 'dark')
 * 기기마다가 아니라 이 스크립트에 한 벌만 두어서, 어디서 열어도 같은 설정으로 보여요.
 */
function shelfPrefs(p) {
  var cur = shelfPrefs_();
  p = p && typeof p === 'object' ? p : {};
  if (p.theme !== undefined) {
    if (SHELF.THEMES.indexOf(String(p.theme)) === -1) throw new Error('알 수 없는 화면 설정이에요: ' + p.theme);
    cur.theme = String(p.theme);
  }
  PropertiesService.getScriptProperties().setProperty(SHELF.PREFS, JSON.stringify(cur));
  return cur;
}

function shelfPrefs_() {
  var o = {};
  try { o = JSON.parse(PropertiesService.getScriptProperties().getProperty(SHELF.PREFS) || '{}') || {}; } catch (e) { o = {}; }
  return { theme: SHELF.THEMES.indexOf(o.theme) >= 0 ? o.theme : 'auto' };
}

/**
 * 고른 장을 기록해요. 기존 진행표의 record()와 같은 방식이고, 구절이 있으면 노션 기록에 덧붙여요.
 * list: 장 번호(1~1189), date: 'yyyy-MM-dd', verses: 구절 0~2개
 */
function shelfSave(list, date, verses) {
  var nums = cleanList_(list);
  var text = shelfVerseText_(verses);
  var r = record(nums, date);
  var out = { notion: r.notion, counted: r.counted };
  if (text) {
    var first = nums.slice(0, NOTION_BATCH);   // sendPending_ 이 같은 순서로 25장씩 묶어요
    var item = { d: cleanDate_(date), label: label_(first), c: first, t: text, at: new Date().getTime() };
    var done = false;
    if (r.notion && r.notion.ok && !r.notion.skipped) {
      try { done = shelfAttach_(item); } catch (e) { out.verseError = errMsg_(e); }
    }
    if (!done) shelfQueuePush_(item);
    out.verse = done ? 'saved' : 'queued';
  }
  if (r.notion && r.notion.ok && !r.notion.skipped && r.notion.sent > nums.length) {
    try { shelfFlush_(); } catch (e) {}   // 예전에 못 보낸 기록이 이번에 같이 갔으면, 그 구절도 넣어요
  }
  return shelfPayload_(out);
}

/** 노션에 못 보낸 기록을 다시 보내고, 보관해 둔 구절도 넣어요. */
function shelfResend() {
  var r = resendNotion();
  if (r.notion && r.notion.ok) { try { shelfFlush_(); } catch (e) {} }
  return shelfPayload_({ notion: r.notion });
}

/** 모두 읽었을 때 다음 회독으로 (기존 advanceRound 그대로) */
function shelfAdvance() {
  var r = advanceRound();
  return shelfPayload_({ notion: r.notion });
}

/**
 * 연도별 책장 메모용 구절: 노션 읽기 기록 중 '기억에 남는 구절'이 있는 것
 * from: 이 날짜 이후 기록만 ('yyyy-MM-dd')
 * 돌려주는 값: { list: [{ d, c: [장 번호], t }], queued: [노션에 아직 못 넣은 구절] }
 */
function shelfVerses(from) {
  from = /^\d{4}-\d{2}-\d{2}$/.test(String(from || '')) ? String(from) : (Number(today_().slice(0, 4)) - 2) + '-01-01';
  var queued = shelfQueue_().map(function (x) { return { d: x.d, c: x.c, t: x.t, q: 1 }; });
  if (!token_()) return { list: [], queued: queued, notion: false };
  var ids = shelfIdToNum_();
  var list = [], cursor = null, guard = 0;
  do {
    var body = {
      page_size: 100,
      filter: { and: [
        { property: SHELF.VERSE_PROP, rich_text: { is_not_empty: true } },
        { or: [ { property: '날짜', date: { on_or_after: from } }, { property: '날짜', date: { is_empty: true } } ] }
      ] }
    };
    if (cursor) body.start_cursor = cursor;
    var res = notion_('post', '/databases/' + CONFIG.RECORD_DB + '/query', body);
    (res.results || []).forEach(function (pg) {
      var p = pg.properties || {};
      var t = shelfPlain_(p[SHELF.VERSE_PROP] && p[SHELF.VERSE_PROP].rich_text);
      if (!t) return;
      var d = p['날짜'] && p['날짜'].date && p['날짜'].date.start ? String(p['날짜'].date.start).slice(0, 10)
        : Utilities.formatDate(new Date(pg.created_time), CONFIG.TZ, 'yyyy-MM-dd');
      if (d < from) return;
      var c = ((p['장'] && p['장'].relation) || []).map(function (x) { return ids[String(x.id).replace(/-/g, '')]; })
        .filter(function (n) { return n >= 1 && n <= TOTAL; });
      list.push({ d: d, c: c, t: t });
    });
    cursor = res.has_more ? res.next_cursor : null;
  } while (cursor && ++guard < 20);
  return { list: list, queued: queued, notion: true };
}

/* ------------------------------------------------------------ 내부 */

function shelfPayload_(extra) {
  var recs = [];
  rows_('log').forEach(function (r) {
    var n = Number(r[1]), d = day_(r[0]);
    if (n >= 1 && n <= TOTAL && /^\d{4}-\d{2}-\d{2}$/.test(d)) recs.push([d, n, Number(r[3]) || 0]);
  });
  var out = { today: today_(), state: state_(), recs: recs, versesQueued: shelfQueue_().length };
  for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) out[k] = extra[k];
  return out;
}

/** 구절 0~2개 → 한 줄에 하나씩 (노션 텍스트 칸 한 개에 넣어요) */
function shelfVerseText_(verses) {
  if (!Array.isArray(verses)) return '';
  return verses.map(function (v) { return String(v == null ? '' : v).replace(/\s*\n\s*/g, ' ').trim().slice(0, 600); })
    .filter(function (v) { return v; }).slice(0, 2).join('\n');
}

/** 그 날짜의 노션 기록 중 제목(예: 마태복음 11-13장)이 같은 가장 최근 페이지에 구절을 넣어요. */
function shelfAttach_(item) {
  var res = notion_('post', '/databases/' + CONFIG.RECORD_DB + '/query', {
    filter: { property: '날짜', date: { equals: item.d } },
    sorts: [{ timestamp: 'created_time', direction: 'descending' }],
    page_size: 30
  });
  var pages = res.results || [];
  for (var i = 0; i < pages.length; i++) {
    var p = pages[i].properties || {};
    var title = shelfPlain_(p['메모'] && p['메모'].title);
    if (title !== item.label.slice(0, 200)) continue;
    if (!p[SHELF.VERSE_PROP]) throw new Error('노션 읽기 기록에 "' + SHELF.VERSE_PROP + '" 칸이 없어요.');
    var cur = shelfPlain_(p[SHELF.VERSE_PROP].rich_text);
    if (cur && cur.indexOf(item.t) !== -1) return true;
    var next = cur ? cur + '\n' + item.t : item.t;
    var props = {};
    props[SHELF.VERSE_PROP] = { rich_text: shelfRich_(next) };
    notion_('patch', '/pages/' + pages[i].id, { properties: props });
    return true;
  }
  return false;
}

function shelfFlush_() {
  var q = shelfQueue_();
  if (!q.length || !token_()) return;
  var keep = [];
  q.forEach(function (item) {
    var ok = false;
    try { ok = shelfAttach_(item); } catch (e) { ok = false; }
    if (!ok) keep.push(item);
  });
  shelfQueueSave_(keep);
}

function shelfQueue_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(SHELF.QUEUE) || '[]') || []; } catch (e) { return []; }
}
function shelfQueuePush_(item) {
  var q = shelfQueue_();
  q.push(item);
  shelfQueueSave_(q);
}
function shelfQueueSave_(q) {
  q = q.slice(-SHELF.QUEUE_MAX);
  var s = JSON.stringify(q);
  while (q.length && shelfBytes_(s) > 8500) { q.shift(); s = JSON.stringify(q); }   // 스크립트 속성 한 칸은 9KB까지 (한글은 3바이트)
  var props = PropertiesService.getScriptProperties();
  if (q.length) props.setProperty(SHELF.QUEUE, s); else props.deleteProperty(SHELF.QUEUE);
}

function shelfBytes_(s) {
  var n = 0;
  for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); n += c < 0x80 ? 1 : c < 0x800 ? 2 : 3; }
  return n;
}

function shelfIdToNum_() {
  var m = map_(), out = {};
  for (var n in m) if (Object.prototype.hasOwnProperty.call(m, n)) out[String(m[n]).replace(/-/g, '')] = Number(n);
  return out;
}

function shelfPlain_(rt) {
  return (rt || []).map(function (x) { return x.plain_text || (x.text && x.text.content) || ''; }).join('').trim();
}

function shelfRich_(s) {
  var out = [];
  for (var i = 0; i < s.length && out.length < 50; i += 1900) out.push({ type: 'text', text: { content: s.slice(i, i + 1900) } });
  return out;
}

/* ------------------------------------------------------------ 처음 한 번: 점검 + 위젯 주소 */

/** 편집기에서 shelfSetup 을 골라 ▶ 실행하세요. 실행 로그에 노션에 붙일 주소가 나와요. */
function shelfSetup() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('SHELF_KEY');
  if (!key) {
    key = 'shelf-' + Utilities.getUuid().replace(/-/g, '').slice(0, 14);
    props.setProperty('SHELF_KEY', key);
    Logger.log('SHELF_KEY 를 새로 만들었어요.');
  }
  Logger.log('노션 토큰: ' + (token_() ? '있음' : '없음 ← 시트 메뉴 [성경읽기 → 처음 설정]에서 넣어 주세요'));
  try { Logger.log('장목록: ' + Object.keys(map_()).length + '장 연결됨'); } catch (e) { Logger.log('장목록: ' + errMsg_(e)); }
  if (token_()) {
    try {
      var db = notion_('get', '/databases/' + CONFIG.RECORD_DB);
      var prop = (db.properties || {})[SHELF.VERSE_PROP];
      Logger.log('노션 읽기 기록: 연결됨, "' + SHELF.VERSE_PROP + '" 칸 ' + (prop ? (prop.type === 'rich_text' ? '있음' : '있지만 텍스트 칸이 아니에요 (' + prop.type + ')') : '없음 ← 노션 읽기 기록에 텍스트 칸을 만들어 주세요'));
    } catch (e) {
      Logger.log('노션 읽기 기록: ' + errMsg_(e));
    }
  }
  Logger.log('보관 중인 구절: ' + shelfQueue_().length + '개');
  Logger.log('화면 설정: ' + JSON.stringify(shelfPrefs_()));
  var url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  var m = url.match(/\/macros\/s\/([^/]+)\/exec/);
  if (m) {
    Logger.log('노션에 /embed 로 붙일 주소:\n' + SHELF.PAGE + '?s=' + m[1] + '&k=' + key);
  } else {
    Logger.log('웹 앱 주소를 찾지 못했어요. 배포 → 배포 관리에서 웹 앱 주소(…/macros/s/배포ID/exec)의 배포ID를 확인해,\n' +
      SHELF.PAGE + '?s=배포ID&k=' + key + '\n형태로 붙여 주세요.');
  }
}
