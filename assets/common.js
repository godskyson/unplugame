/* 두 게임이 함께 쓰는 기능: 정답 판정, 문제 순서, 효과음, 미디어 오류 안내, 전체화면 */
(function () {
  "use strict";

  // 띄어쓰기·문장부호·대소문자를 무시하고 비교
  function normalize(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[\s .,!?~·\-_'"()[\]{}]/g, "");
  }

  function isCorrect(input, item) {
    var v = normalize(input);
    if (!v) return false;
    var all = [item.answer].concat(item.aliases || []);
    for (var i = 0; i < all.length; i++) {
      if (normalize(all[i]) === v) return true;
    }
    return false;
  }

  function order(items, random) {
    var list = items.slice();
    if (random) {
      for (var i = list.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = list[i]; list[i] = list[j]; list[j] = t;
      }
    }
    return list;
  }

  // 한글 경로를 브라우저가 안전하게 읽도록 인코딩
  function mediaUrl(folder, file) {
    return encodeURI(folder + file);
  }

  // ---- 효과음 (외부 파일 없이 브라우저에서 합성) ----
  var ctx = null;
  function audio() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  function tone(freq, start, dur, type, gain) {
    var a = audio(); if (!a) return;
    var o = a.createOscillator(), g = a.createGain();
    o.type = type || "sine";
    o.frequency.value = freq;
    var t0 = a.currentTime + start;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.25, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(a.destination);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  var sfx = {
    correct: function () { tone(659, 0, 0.18, "triangle"); tone(784, 0.12, 0.18, "triangle"); tone(1047, 0.24, 0.4, "triangle"); },
    wrong: function () { tone(220, 0, 0.22, "square", 0.12); tone(185, 0.18, 0.32, "square", 0.12); },
    hint: function () { tone(880, 0, 0.12, "sine", 0.18); tone(1175, 0.09, 0.2, "sine", 0.18); },
    reveal: function () { tone(523, 0, 0.25, "sine", 0.2); tone(392, 0.2, 0.4, "sine", 0.2); },
    unlock: function () { audio(); }
  };

  // ---- 미디어 파일을 찾지 못했을 때 안내 ----
  var missing = {};
  function reportMissing(path) {
    if (missing[path]) return;
    missing[path] = true;
    var bar = document.getElementById("media-alert");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "media-alert";
      bar.className = "media-alert";
      bar.innerHTML =
        "<strong>자료 파일을 찾을 수 없어요.</strong> 미디어 폴더 2개(<code>누구일까요(젠스파크)</code>, " +
        "<code>데이터 연상퀴즈(제미나이)</code>)가 index.html과 같은 폴더에 있는지 확인하세요." +
        "<ul></ul><button type='button' aria-label='닫기'>×</button>";
      bar.querySelector("button").onclick = function () { bar.remove(); missing = {}; };
      document.body.appendChild(bar);
    }
    var li = document.createElement("li");
    li.textContent = decodeURI(path);
    bar.querySelector("ul").appendChild(li);
  }
  function watchMedia(el) {
    el.addEventListener("error", function () {
      var src = el.getAttribute("src");
      if (src) reportMissing(src); // 화면 전환으로 src를 비운 경우는 무시
    });
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
    } else {
      document.exitFullscreen && document.exitFullscreen();
    }
  }

  // ---- 참가자 이름 · 누적 기록 ----
  // assets/config.js 에 구글 시트 웹 앱 주소가 있으면 온라인(모든 PC 공유) 저장,
  // 없으면 이 브라우저에만 저장. 온라인 저장이 실패하면 이 PC에 보관했다가 다음에 다시 보냄.
  var PLAYER_KEY = "unplugame.player";
  var RECORD_KEY = "unplugame.records";        // 마지막으로 본 기록(화면 표시용 사본)
  var PENDING_KEY = "unplugame.pending";       // 아직 시트에 못 보낸 기록
  var GAME_NAMES = { who: "누구일까요?", data: "데이터 연상퀴즈" };
  var CONFIG = window.UNPLUGAME_CONFIG || {};
  var REMOTE = String(CONFIG.recordsUrl || "").trim();
  var online = /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(REMOTE);

  function store() { try { return window.localStorage; } catch (e) { return null; } }
  function readJSON(key) { var s = store(); if (!s) return []; try { return JSON.parse(s.getItem(key) || "[]"); } catch (e) { return []; } }
  function writeJSON(key, v) { var s = store(); if (s) s.setItem(key, JSON.stringify(v)); }

  function getPlayer() {
    var s = store(); var n = s && s.getItem(PLAYER_KEY);
    return n || "";
  }
  function setPlayer(name) {
    var s = store(); if (!s) return;
    if (name) s.setItem(PLAYER_KEY, name); else s.removeItem(PLAYER_KEY);
  }

  function newId() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }
  function mergeById(base, extra) {
    var seen = {}, out = [];
    base.concat(extra).forEach(function (r) {
      var k = r.id || (r.name + "|" + r.game + "|" + r.at);
      if (!seen[k]) { seen[k] = true; out.push(r); }
    });
    return out;
  }

  // 바로 그릴 수 있는 기록 (마지막으로 받아 둔 사본 + 아직 못 보낸 기록)
  function loadRecords() { return mergeById(readJSON(RECORD_KEY), readJSON(PENDING_KEY)); }

  // 시트에서 최신 기록 받아오기 → Promise<기록 배열>
  var lastError = null;
  function refreshRecords() {
    if (!online) return Promise.resolve(loadRecords());
    return fetch(REMOTE, { cache: "no-store" })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (!data || !data.ok) throw new Error((data && data.error) || "bad response");
        writeJSON(RECORD_KEY, data.records || []);
        lastError = null;
        return loadRecords();
      })
      .catch(function (err) { lastError = err; return loadRecords(); });
  }

  // 못 보낸 기록을 시트로 보내기 (같은 id는 시트에서 한 번만 저장됨)
  var flushing = null;
  function flushPending() {
    if (!online) return Promise.resolve();
    if (flushing) return flushing;
    var queue = readJSON(PENDING_KEY);
    flushing = queue.reduce(function (p, rec) {
      return p.then(function () {
        return fetch(REMOTE, { method: "POST", body: JSON.stringify(rec) })
          .then(function (res) { return res.json(); })
          .then(function (out) {
            if (out && out.ok) {
              writeJSON(PENDING_KEY, readJSON(PENDING_KEY).filter(function (r) { return r.id !== rec.id; }));
              writeJSON(RECORD_KEY, mergeById(readJSON(RECORD_KEY), [rec]));
            } else if (out && out.error === "invalid record") {
              // 시트가 거절한 기록은 다시 보내지 않음
              writeJSON(PENDING_KEY, readJSON(PENDING_KEY).filter(function (r) { return r.id !== rec.id; }));
            }
          })
          .catch(function (err) { lastError = err; });
      });
    }, Promise.resolve()).then(function () { flushing = null; });
    return flushing;
  }

  // rec: { game, score, max, solved, total }  →  이름·시각·id를 붙여 저장
  function saveRecord(rec) {
    var full = {
      id: newId(),
      name: getPlayer() || "이름 없음",
      game: rec.game, score: rec.score, max: rec.max,
      solved: rec.solved, total: rec.total,
      at: new Date().toISOString()
    };
    if (online) {
      writeJSON(PENDING_KEY, readJSON(PENDING_KEY).concat([full]));
    } else {
      writeJSON(RECORD_KEY, readJSON(RECORD_KEY).concat([full]));
    }
    return full;
  }
  // 저장 후 시트까지 보내고, 최신 기록 기준 순위 → Promise<{rank, count, sent}>
  function saveAndRank(rec) {
    var full = saveRecord(rec);
    return flushPending().then(refreshRecords).then(function (list) {
      var sent = !readJSON(PENDING_KEY).some(function (r) { return r.id === full.id; });
      var r = rankOf(full, list); r.sent = sent; r.record = full;
      return r;
    });
  }
  // 온라인 모드에서는 화면에서 지울 수 없음 (시트에서 직접 관리)
  function clearRecords() { if (!online) { var s = store(); if (s) s.removeItem(RECORD_KEY); } }

  // 같은 게임 기록 중 몇 등인지 (점수 높은 순, 동점은 공동 순위)
  function rankOf(rec, list) {
    list = list || loadRecords();
    var same = list.filter(function (r) { return r.game === rec.game; });
    var better = same.filter(function (r) { return r.score > rec.score; }).length;
    return { rank: better + 1, count: same.length };
  }
  function formatDate(iso) {
    var d = new Date(iso);
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return (d.getMonth() + 1) + "/" + d.getDate() + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  // 게임 화면 상단에 참가자 이름 표시 (이름이 없으면 첫 화면으로)
  function showPlayer(elm) {
    var n = getPlayer();
    if (!n) { location.replace("index.html"); return ""; }
    if (elm) elm.textContent = n;
    return n;
  }

  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  window.Game = {
    normalize: normalize, isCorrect: isCorrect, order: order, mediaUrl: mediaUrl,
    sfx: sfx, watchMedia: watchMedia, toggleFullscreen: toggleFullscreen, $: $, el: el,
    getPlayer: getPlayer, setPlayer: setPlayer, showPlayer: showPlayer,
    loadRecords: loadRecords, refreshRecords: refreshRecords, flushPending: flushPending,
    saveRecord: saveRecord, saveAndRank: saveAndRank, clearRecords: clearRecords,
    rankOf: rankOf, formatDate: formatDate, GAME_NAMES: GAME_NAMES,
    isOnline: function () { return online; },
    lastError: function () { return lastError; }
  };
})();
