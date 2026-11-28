/**
 * unplugame 순위표 — 구글 시트 연결 코드 (Google Apps Script)
 *
 * 설치: 구글 시트 「unplugame 순위표 기록」 → 확장 프로그램 → Apps Script
 *       → 이 코드를 통째로 붙여넣기 → 배포 → 새 배포 → 유형: 웹 앱
 *       → 실행 사용자: 나 / 액세스 권한: 모든 사용자 → 배포 → 웹 앱 URL 복사
 *
 * 시트 첫 번째 탭에 기록이 한 줄씩 쌓입니다.
 * 기록을 지우거나 고치려면 시트에서 직접 행을 수정하세요. (게임 화면에서는 지울 수 없음)
 */

var HEADER = ["일시", "이름", "게임", "점수", "만점", "맞힌 문제", "문제 수", "id"];
var GAMES = { who: { label: "누구일까요?", max: 40 }, data: { label: "데이터 연상퀴즈", max: 30 } };

function sheet_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  if (sh.getLastRow() === 0) sh.appendRow(HEADER);
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function gameCode_(label) {
  for (var k in GAMES) if (GAMES[k].label === label || k === label) return k;
  return String(label);
}

// 기록 읽기
function doGet() {
  var sh = sheet_();
  var rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, HEADER.length).getValues() : [];
  var records = [];
  rows.forEach(function (r) {
    if (r[1] === "" || r[1] == null) return;
    records.push({
      at: r[0] instanceof Date ? r[0].toISOString() : String(r[0]),
      name: String(r[1]),
      game: gameCode_(r[2]),
      score: Number(r[3]) || 0,
      max: Number(r[4]) || 0,
      solved: Number(r[5]) || 0,
      total: Number(r[6]) || 0,
      id: String(r[7] || "")
    });
  });
  return json_({ ok: true, records: records });
}

// 기록 저장 (같은 id는 한 번만 저장)
function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var r = JSON.parse(e.postData.contents);
    var g = GAMES[r.game];
    var name = String(r.name || "").trim().slice(0, 12);
    var score = Math.floor(Number(r.score));
    var solved = Math.floor(Number(r.solved));
    var total = Math.floor(Number(r.total));
    var id = String(r.id || "").slice(0, 64);
    if (!g || !name || !id || !(score >= 0 && score <= g.max) || !(solved >= 0 && solved <= total && total <= 20)) {
      return json_({ ok: false, error: "invalid record" });
    }
    var sh = sheet_();
    var last = sh.getLastRow();
    if (last > 1) {
      var ids = sh.getRange(2, 8, last - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === id) return json_({ ok: true, duplicate: true });
    }
    var at = new Date(r.at); if (isNaN(at.getTime())) at = new Date();
    // 이름이 = + - @ 로 시작하면 시트가 수식으로 읽지 않도록 글자로 고정
    var safeName = /^[=+\-@]/.test(name) ? "'" + name : name;
    sh.appendRow([at, safeName, g.label, score, g.max, solved, total, id]);
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
