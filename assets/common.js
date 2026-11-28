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

  // ---- 참가자 이름 · 누적 기록 (이 PC 브라우저에 저장) ----
  var PLAYER_KEY = "unplugame.player";
  var RECORD_KEY = "unplugame.records";
  var GAME_NAMES = { who: "누구일까요?", data: "데이터 연상퀴즈" };

  function store() { try { return window.localStorage; } catch (e) { return null; } }
  function getPlayer() {
    var s = store(); var n = s && s.getItem(PLAYER_KEY);
    return n || "";
  }
  function setPlayer(name) {
    var s = store(); if (!s) return;
    if (name) s.setItem(PLAYER_KEY, name); else s.removeItem(PLAYER_KEY);
  }
  function loadRecords() {
    var s = store(); if (!s) return [];
    try { return JSON.parse(s.getItem(RECORD_KEY) || "[]"); } catch (e) { return []; }
  }
  // rec: { game, score, max, solved, total }  →  이름·시각을 붙여 저장
  function saveRecord(rec) {
    var s = store(); if (!s) return null;
    var full = {
      name: getPlayer() || "이름 없음",
      game: rec.game, score: rec.score, max: rec.max,
      solved: rec.solved, total: rec.total,
      at: new Date().toISOString()
    };
    var all = loadRecords(); all.push(full);
    s.setItem(RECORD_KEY, JSON.stringify(all));
    return full;
  }
  function clearRecords() { var s = store(); if (s) s.removeItem(RECORD_KEY); }
  // 같은 게임 기록 중 몇 등인지 (점수 높은 순, 동점은 공동 순위)
  function rankOf(rec) {
    var better = loadRecords().filter(function (r) { return r.game === rec.game && r.score > rec.score; }).length;
    var count = loadRecords().filter(function (r) { return r.game === rec.game; }).length;
    return { rank: better + 1, count: count };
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
    loadRecords: loadRecords, saveRecord: saveRecord, clearRecords: clearRecords,
    rankOf: rankOf, formatDate: formatDate, GAME_NAMES: GAME_NAMES
  };
})();
