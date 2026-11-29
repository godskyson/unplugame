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

  // 전체화면 (iPhone Safari처럼 지원하지 않는 브라우저에서는 안내를 숨김)
  function canFullscreen() {
    var d = document.documentElement;
    return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!(d.requestFullscreen || d.webkitRequestFullscreen);
  }
  function isFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  function enterFullscreen() {
    var d = document.documentElement;
    var p = d.requestFullscreen ? d.requestFullscreen() : (d.webkitRequestFullscreen && d.webkitRequestFullscreen());
    // 휴대폰(안드로이드)에서는 전체화면일 때 가로 방향으로 고정 시도
    Promise.resolve(p).then(function () {
      if (screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape").catch(function () {});
    }).catch(function () {});
  }
  function exitFullscreen() {
    if (document.exitFullscreen) document.exitFullscreen();
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
  }
  function toggleFullscreen() { if (isFullscreen()) exitFullscreen(); else enterFullscreen(); }

  // 어두운 화면에서 전체화면 버튼만 동그랗게 비추는 안내
  function fullscreenCoach(target) {
    if (!target || !canFullscreen() || isFullscreen() || document.querySelector(".fs-coach")) return;
    var box = el("div", "fs-coach");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "전체화면 안내");
    var hole = el("button", "fs-coach-hole");
    hole.type = "button";
    hole.setAttribute("aria-label", "전체화면 켜기");
    var msg = el("div", "fs-coach-msg");
    msg.appendChild(el("strong", null, "전체화면으로 체험하세요!"));
    var skip = el("button", "fs-coach-skip", "그냥 할게요");
    skip.type = "button";
    msg.appendChild(skip);
    box.appendChild(hole); box.appendChild(msg);
    document.body.appendChild(box);

    function place() {
      var r = target.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      var rad = Math.max(34, Math.max(r.width, r.height) / 2 + 14);
      hole.style.left = (cx - rad) + "px"; hole.style.top = (cy - rad) + "px";
      hole.style.width = hole.style.height = (rad * 2) + "px";
      msg.style.top = (cy + rad + 18) + "px";
      msg.style.right = Math.max(12, window.innerWidth - cx - rad) + "px";
    }
    function close() {
      window.removeEventListener("resize", place);
      document.removeEventListener("keydown", onKey);
      box.remove();
    }
    function onKey(e) { if (e.key === "Escape") close(); }
    place();
    window.addEventListener("resize", place);
    document.addEventListener("keydown", onKey);
    hole.onclick = function (e) { e.stopPropagation(); enterFullscreen(); close(); };
    skip.onclick = function (e) { e.stopPropagation(); close(); };
    box.onclick = close; // 어두운 곳을 눌러도 닫힘
    setTimeout(function () { hole.focus(); }, 30);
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


  // ---- 게임별 로비: 이름 입력, TOP 3, 기록 표 (who.html / data-quiz.html 공용) ----
  var MEDALS = ["🥇", "🥈", "🥉"];

  // 한 사람은 최고 기록 하나만, 점수 높은 순 → 같으면 먼저 낸 사람
  function topPlayers(list, game, n) {
    var best = {};
    list.forEach(function (r) {
      if (r.game !== game) return;
      var b = best[r.name];
      if (!b || r.score > b.score || (r.score === b.score && r.at < b.at)) best[r.name] = r;
    });
    return Object.keys(best).map(function (k) { return best[k]; })
      .sort(function (a, b) { return b.score - a.score || a.at.localeCompare(b.at); })
      .slice(0, n);
  }

  function renderPodium(box, game, list) {
    var top = topPlayers(list || loadRecords(), game, 3);
    box.innerHTML = "";
    box.appendChild(el("h3", null, "명예의 전당 TOP 3"));
    var ol = el("ol");
    for (var i = 0; i < 3; i++) {
      var r = top[i], li = el("li", r ? (i === 0 ? "first" : "") : "empty");
      li.appendChild(el("span", "medal", MEDALS[i]));
      li.appendChild(el("span", "who-name", r ? r.name : "도전자를 기다려요"));
      var p = el("span", "pts", r ? String(r.score) : "");
      if (r) p.appendChild(el("small", null, "/ " + r.max));
      li.appendChild(p);
      ol.appendChild(li);
    }
    box.appendChild(ol);
    box.appendChild(el("p", "invite", top.length < 3 ? "지금 도전하면 순위표에 이름이 올라가요." : "1등 기록에 도전해 보세요."));
  }

  function renderRecordTable(opts) {
    var rows = (opts.list || loadRecords()).filter(function (r) { return r.game === opts.game; });
    if (opts.sort === "recent") rows.sort(function (a, b) { return b.at.localeCompare(a.at); });
    else rows.sort(function (a, b) { return b.score - a.score || a.at.localeCompare(b.at); });
    var body = opts.body; body.innerHTML = "";
    var rank = 0, prev = null;
    rows.forEach(function (r, i) {
      if (r.score !== prev) { rank = i + 1; prev = r.score; }
      var byScore = opts.sort !== "recent";
      var tr = el("tr", byScore && rank <= 3 ? "top" : "");
      tr.appendChild(el("td", "rank num", byScore && rank <= 3 ? MEDALS[rank - 1] : String(byScore ? rank : i + 1)));
      tr.appendChild(el("td", "name", r.name));
      var tds = el("td", "score num", String(r.score)); tds.appendChild(el("small", null, "/ " + r.max)); tr.appendChild(tds);
      tr.appendChild(el("td", "num", r.solved + " / " + r.total));
      tr.appendChild(el("td", "num", formatDate(r.at)));
      body.appendChild(tr);
    });
    opts.empty.hidden = rows.length > 0;
    var status = !online ? "이 PC에 저장된 기록" : (lastError ? "인터넷 연결 확인 필요 · 마지막으로 받은 기록" : "온라인 순위표");
    opts.count.textContent = status + " · " + rows.length + "개";
  }

  // 못 보낸 기록을 보내고 최신 기록을 받아 콜백으로 전달
  function syncRecords() { return flushPending().then(refreshRecords); }

  // 입력칸 포커스: 마우스 PC에서만 자동으로 (휴대폰·태블릿은 사용자가 눌러야 키보드가 뜸)
  var finePointer = !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  function focusInput(node, selectAll) {
    if (!node || !finePointer) return;
    node.focus();
    if (selectAll) node.select();
  }
  // 터치 기기에서 답을 낸 뒤에는 키보드를 내려서 힌트·결과가 가려지지 않게
  function releaseInput(node) { if (node && !finePointer) node.blur(); }

  // 튜토리얼: 단계를 하나씩 보여 주고 마지막에 onDone (게임 시작)
  function tutorial(root, onDone) {
    var slides = root.querySelectorAll(".tut-slide");
    var rail = root.querySelectorAll(".tut-rail li");
    var prev = root.querySelector(".tut-prev"), next = root.querySelector(".tut-next"), skip = root.querySelector(".tut-skip");
    var last = slides.length - 1, i = 0;
    function go(n) {
      i = Math.max(0, Math.min(last, n));
      Array.prototype.forEach.call(slides, function (sl, k) { sl.hidden = k !== i; });
      Array.prototype.forEach.call(rail, function (li, k) {
        li.classList.toggle("on", k === i);
        li.classList.toggle("done", k < i);
      });
      enter(slides[i]);
      prev.style.visibility = i === 0 ? "hidden" : "visible";
      skip.style.visibility = i === last ? "hidden" : "visible";
      next.textContent = i === last ? "시작하기!" : "다음";
      next.classList.toggle("go", i === last);
      setTimeout(function () { next.focus(); }, 30);
    }
    next.onclick = function () { if (i === last) onDone(); else go(i + 1); };
    prev.onclick = function () { go(i - 1); };
    skip.onclick = function () { onDone(); };
    document.addEventListener("keydown", function (e) {
      if (root.hidden || e.target.tagName === "INPUT") return;
      if (e.key === "ArrowRight") { e.preventDefault(); next.click(); }
      if (e.key === "ArrowLeft" && i > 0) { e.preventDefault(); go(i - 1); }
    });
    return { reset: function () { go(0); } };
  }

  // 화면 등장 모션 다시 재생: .enter 를 뗐다가 붙임
  function enter(node) {
    if (!node) return;
    node.classList.remove("enter");
    void node.offsetWidth;
    node.classList.add("enter");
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
    sfx: sfx, watchMedia: watchMedia, toggleFullscreen: toggleFullscreen, $: $, el: el, enter: enter,
    focusInput: focusInput, releaseInput: releaseInput,
    tutorial: tutorial,
    canFullscreen: canFullscreen, isFullscreen: isFullscreen, enterFullscreen: enterFullscreen, fullscreenCoach: fullscreenCoach,
    getPlayer: getPlayer, setPlayer: setPlayer,
    renderPodium: renderPodium, renderRecordTable: renderRecordTable, syncRecords: syncRecords,
    loadRecords: loadRecords, refreshRecords: refreshRecords, flushPending: flushPending,
    saveRecord: saveRecord, saveAndRank: saveAndRank, clearRecords: clearRecords,
    rankOf: rankOf, formatDate: formatDate, GAME_NAMES: GAME_NAMES,
    isOnline: function () { return online; },
    lastError: function () { return lastError; }
  };
})();
