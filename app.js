(function () {
  "use strict";

  var KEY = "vlacek-v1";
  var VOWELS = "aáäeéěiíoóôuúůyý";
  var app = document.getElementById("app");

  // ---------- uložený stav ----------
  var store = { name: "", lang: "cs", caps: true, sound: true, progress: {}, themes: ["doprava"], rides: {}, school: { cs: "r" }, days: [], route: {}, trip: 0,
    rewards: { on: false, prize: "", goal: 10, per: 10, stickers: 0, partial: 0, claimed: 0, v: 2 } };
  var isNew = true; // prvé spustenie na tomto zariadení: najprv uvítanie s menom
  try {
    var saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved && typeof saved === "object") {
      isNew = false;
      for (var k in store) if (saved[k] !== undefined) store[k] = saved[k];
    }
  } catch (e) { /* bez úložiště appka funguje, jen si nepamatuje postup */ }
  // Predvoľby vyššie patria starším uloženým verziám; nový človek začína bez nich.
  if (isNew) { store.name = ""; store.school = { cs: "all" }; }
  if (!window.CONTENT[store.lang]) store.lang = "cs";
  (function () { // doplň chýbajúce polia režimu odmien zo staršej uloženej verzie
    var d = { on: false, prize: "", goal: 10, per: 10, stickers: 0, partial: 0, claimed: 0 };
    for (var k in d) if (store.rewards[k] === undefined) store.rewards[k] = d[k];
    if (store.rewards.v !== 2) { store.rewards.v = 2; store.rewards.per = 10; store.rewards.partial = 0; save(); } // nová predvolená hodnota: 10 jázd na nálepku
  })();

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* nic */ }
  }
  function L() { return window.CONTENT[store.lang]; }
  function t(key, vars) {
    var s = L().ui[key] || key;
    if (vars) for (var v in vars) s = s.split("{" + v + "}").join(vars[v]);
    return s;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }
  function masteredList(levelId) {
    var p = store.progress[store.lang] || (store.progress[store.lang] = {});
    return p[levelId] || (p[levelId] = []);
  }
  // ---------- prebrané písmená ----------
  // Jazyk so školským poradím (content.js → school) dá dieťaťu čítať len to,
  // čo je zložené z písmen, ktoré už v škole prebrali. Tak to robí aj učebnica.
  function school() { return L().school || null; }
  function schoolUpTo() { // posledné prebraté písmeno alebo "all"
    var sc = school(), v = store.school && store.school[store.lang];
    return sc && (v === "all" || sc.order.indexOf(v) >= 0) ? v : "all";
  }
  function learnedLetters() { // prebrané písmená v školskom poradí, dlhé samohlásky hneď za krátkou
    var sc = school(), upto = schoolUpTo(), out = [];
    var n = upto === "all" ? sc.order.length : sc.order.indexOf(upto) + 1;
    sc.order.slice(0, n).forEach(function (l) {
      out.push(l);
      (sc.long[l] || "").split("").forEach(function (x) { out.push(x); });
    });
    return out;
  }
  function letterTokens(text) { // "ch" je jedno písmeno
    return text.toLocaleLowerCase(store.lang).replace(/[\s\-.,!?;:"„“'()]/g, "").match(/ch|./g) || [];
  }
  function readable(text) {
    if (!school() || schoolUpTo() === "all") return true;
    var ok = learnedLetters();
    return letterTokens(text).every(function (x) { return ok.indexOf(x) >= 0; });
  }
  var SHORT = "aeiouy", ALL_V = "aáeéiíoóuúůyý";
  // Otvorené slabiky z prebraných spoluhlások a samohlások. Vynecháva di/ti/ni (čítajú sa mäkko),
  // y po mäkkých spoluhláskach a i po tvrdých, ktoré sa v českých slovách nevyskytujú.
  function syllableItems() {
    var L2 = learnedLetters();
    var cons = L2.filter(function (x) { return ALL_V.indexOf(x) < 0; });
    var vows = L2.filter(function (x) { return ALL_V.indexOf(x) >= 0 && x !== "ů"; });
    var out = [];
    cons.forEach(function (c) {
      vows.forEach(function (v) {
        if ("ií".indexOf(v) >= 0 && ["d", "t", "n", "h", "ch", "k", "r", "g"].indexOf(c) >= 0) return;
        if ("yý".indexOf(v) >= 0 && ["j", "c", "ž", "š", "č", "ř"].indexOf(c) >= 0) return;
        out.push([c + v, null, { temy: ["zaklad"], narocnost: SHORT.indexOf(v) >= 0 ? 0 : 1 }]);
      });
    });
    return out;
  }

  // Položky Levelu: vygenerované podľa školy, zo Slovníka, ak ho jazyk má, inak pevný zoznam
  // z content.js. Vždy len z prebraných písmen.
  var itemCache = {};
  function levelItems(level) {
    var key = store.lang + "/" + level.id + "/" + schoolUpTo();
    if (itemCache[key]) return itemCache[key];
    var dict = (window.SLOVNIK || {})[store.lang], items;
    if (level.gen === "letters" && school()) items = learnedLetters().map(function (x) { return [x]; });
    else if (level.gen === "syllables" && school()) items = syllableItems();
    else if (level.dict && dict) {
      items = dict.filter(function (w) { return w.level === level.id; })
        .map(function (w) { return [w.slovo, w.obrazek || null, w]; });
    } else items = level.items;
    if (school()) items = items.filter(function (it) { return readable(it[0]); });
    return (itemCache[key] = items);
  }
  // Jazda: Sedenie po 20 vybraných Položkách (Slovník, vygenerované slabiky); inak sa prejde celý zoznam.
  function usesDict(level) {
    return !!(level.dict && (window.SLOVNIK || {})[store.lang]) || (level.gen === "syllables" && !!school());
  }
  function countDone(level) {
    var m = masteredList(level.id);
    return levelItems(level).filter(function (it) { return m.indexOf(it[0]) >= 0; }).length;
  }

  // ---------- stav obrazovky ----------
  var S = { view: "home", level: 0, order: [], done: {}, missed: {}, okCount: 0, nextBig: 5, newSticker: -1, grewFrom: -1, pos: 0, retry: {}, split: true, revealed: false, busy: false };

  // ---------- vykreslení textu ke čtení ----------
  function cased(s) { return store.caps ? s.toLocaleUpperCase(store.lang) : s; }

  function wordHtml(item, level, split) {
    var words = item[0].split(" ");
    var single = words.length === 1 && words[0].indexOf("-") < 0;
    var html = words.map(function (raw, wi) {
      var punct = (raw.match(/[.!?]+$/) || [""])[0];
      var word = punct ? raw.slice(0, -punct.length) : raw;
      var out;
      if (single) {
        // jedna slabika: samohlásky zeleně, souhlásky modře
        out = word.split("").map(function (ch, ci) {
          var shown = !store.caps && ci === 0 && item[2] && item[2].vlastniJmeno ? ch.toLocaleUpperCase(store.lang) : cased(ch);
          return '<span class="' + (VOWELS.indexOf(ch) >= 0 ? "v" : "c") + '">' + esc(shown) + "</span>";
        }).join("");
      } else {
        // víc slabik: slabiky se střídají modrá / zelená
        out = word.split("-").map(function (syl, i) {
          var txt = cased(syl);
          var proper = item[2] && item[2].vlastniJmeno;
          if (!store.caps && i === 0 && (proper || (level.kind === "sentence" && wi === 0))) {
            txt = txt.charAt(0).toLocaleUpperCase(store.lang) + txt.slice(1);
          }
          return '<span class="' + (i % 2 ? "b" : "a") + '">' + esc(txt) + "</span>";
        }).join(split ? '<span class="dash">-</span>' : "");
      }
      return '<span class="w">' + out + esc(punct) + "</span>";
    }).join("");
    return html;
  }
  function plain(item) { return item[0].replace(/-/g, ""); }
  function hasSyllables(item) { return item[0].indexOf("-") >= 0; }
  function sizeN(item, level) {
    if (level.kind === "sentence") return 12;
    return Math.max(item[0].length, 2) + (level.kind === "letter" ? 3 : 0);
  }

  // ---------- zvuk ----------
  var actx = null;
  function tone(freq, start, dur, type, to) {
    var o = actx.createOscillator(), g = actx.createGain();
    o.type = type || "triangle";
    o.frequency.setValueAtTime(freq, actx.currentTime + start);
    if (to) o.frequency.exponentialRampToValueAtTime(to, actx.currentTime + start + dur);
    g.gain.setValueAtTime(0.0001, actx.currentTime + start);
    g.gain.exponentialRampToValueAtTime(0.22, actx.currentTime + start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + start + dur);
    o.connect(g); g.connect(actx.destination);
    o.start(actx.currentTime + start); o.stop(actx.currentTime + start + dur + 0.05);
  }
  function play(notes) {
    if (!store.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
      notes.forEach(function (n) { tone(n[0], n[1], n[2], n[3], n[4]); });
    } catch (e) { /* zvuk není k dispozici */ }
  }
  // Bežné „OK“: krátka melódia, zakaždým trochu iná, aby neomrzela.
  var CHIMES = [
    [[784, 0, 0.18], [1175, 0.1, 0.3]],
    [[659, 0, 0.14], [880, 0.08, 0.14], [1319, 0.16, 0.3]],
    [[880, 0, 0.16], [1109, 0.09, 0.16], [1319, 0.18, 0.3]],
    [[1047, 0, 0.12], [784, 0.08, 0.12], [1568, 0.16, 0.32]],
  ];
  var lastChime = -1;
  function chime() {
    var i;
    do { i = (Math.random() * CHIMES.length) | 0; } while (i === lastChime && CHIMES.length > 1);
    lastChime = i; play(CHIMES[i]);
  }
  function fanfare() { play([[523, 0, 0.2], [659, 0.15, 0.2], [784, 0.3, 0.2], [1047, 0.45, 0.6], [784, 0.45, 0.6]]); }
  var canSpeak = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  function speak(text) {
    try {
      var u = new SpeechSynthesisUtterance(text);
      u.lang = L().speech; u.rate = 0.75;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) { /* nic */ }
  }

  // ---------- prskavky ----------
  var fx = document.getElementById("fx"), ctx = fx.getContext("2d"), sparks = [], sprites = [], raf = 0;
  var COLORS = ["#ffbe2e", "#ffe08a", "#ee5a43", "#2f62d0", "#16936a", "#ffffff"];
  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function fitFx() {
    var d = Math.min(window.devicePixelRatio || 1, 2);
    fx.width = innerWidth * d; fx.height = innerHeight * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  addEventListener("resize", fitFx); fitFx();
  function burst(x, y, n, power) {
    if (calm) n = Math.round(n / 4);
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = (0.35 + Math.random()) * power;
      sparks.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - power * 0.25,
        life: 1, fade: 0.012 + Math.random() * 0.02,
        c: COLORS[(Math.random() * COLORS.length) | 0], w: 2 + Math.random() * 3,
      });
    }
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function tick() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.lineCap = "round";
    sparks = sparks.filter(function (p) { return p.life > 0; });
    sparks.forEach(function (p) {
      var px = p.x, py = p.y;
      p.vy += 0.16; p.vx *= 0.985; p.vy *= 0.985;
      p.x += p.vx; p.y += p.vy; p.life -= p.fade;
      ctx.globalAlpha = Math.max(p.life, 0);
      ctx.strokeStyle = p.c; ctx.lineWidth = p.w;
      ctx.beginPath(); ctx.moveTo(px - p.vx, py - p.vy); ctx.lineTo(p.x, p.y); ctx.stroke();
    });
    sprites = sprites.filter(function (p) { return p.life > 0; });
    sprites.forEach(function (p) {
      p.t++;
      if (p.step) p.step(p);
      p.x += p.vx; p.y += p.vy; p.vy += p.g || 0;
      p.life -= p.fade || 0;
      ctx.globalAlpha = Math.max(Math.min(p.life, 1), 0);
      ctx.save(); ctx.translate(p.x, p.y); if (p.rot) ctx.rotate(p.rot); if (p.flip) ctx.scale(-1, 1);
      ctx.font = p.size + "px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(p.e, 0, 0); ctx.restore();
    });
    if (flash > 0) { ctx.globalAlpha = flash; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, innerWidth, innerHeight); flash = Math.max(0, flash - 0.05); }
    ctx.globalAlpha = 1;
    raf = sparks.length || sprites.length || flash > 0 ? requestAnimationFrame(tick) : 0;
  }
  function sprite(o) { o.t = 0; o.life = o.life || 1; sprites.push(o); if (!raf) raf = requestAnimationFrame(tick); }

  // Väčšia oslava zhruba po každej piatej správnej položke. Najprv napätie (darček sa trasie,
  // bubnuje sa), potom veľké predstavenie cez celú obrazovku, zakaždým iné. Skončí pred ďalším slovom.
  var W = function () { return innerWidth; }, H = function () { return innerHeight; };
  var U = function () { return Math.min(innerWidth, innerHeight); };
  var flash = 0;
  function shake(kind, ms) {
    var a = document.getElementById("app");
    a.classList.remove("shake", "rumble"); void a.offsetWidth; a.classList.add(kind);
    setTimeout(function () { a.classList.remove(kind); }, ms);
  }
  function boom(x, y, n, power) { burst(x, y, n, power); flash = 0.55; play([[110, 0, 0.35, "sawtooth", 40], [70, 0.02, 0.5, "square", 35]]); }
  var EFFECTS = {
    raketa: function () { // obrovská raketa preletí šikmo cez celú obrazovku a vybuchne
      var u = U(), x0 = -u * 0.3, y0 = H() + u * 0.3, x1 = W() + u * 0.3, y1 = -u * 0.3, N = 80;
      var rot = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 4;
      sprite({ e: "🚀", size: u * 0.5, x: x0, y: y0, vx: (x1 - x0) / N, vy: (y1 - y0) / N, rot: rot, fade: 0,
        step: function (p) {
          var bx = p.x - p.vx * 3, by = p.y - p.vy * 3;
          for (var i = 0; i < 6; i++) sparks.push({ x: bx, y: by, vx: -p.vx * 0.3 + (Math.random() - 0.5) * 5, vy: -p.vy * 0.3 + (Math.random() - 0.5) * 5,
            life: 1, fade: 0.03, c: COLORS[(Math.random() * 3) | 0], w: 8 + Math.random() * 8 });
          if (p.t === 50) boom(W() * 0.7, H() * 0.3, 220, 15);
          if (p.t === 62) boom(W() * 0.35, H() * 0.22, 160, 13);
          if (p.t > N + 10) p.life = 0;
        } });
      shake("rumble", 1400);
      play([[90, 0, 1.3, "sawtooth", 1600], [60, 0, 1.3, "square", 300]]);
    },
    vlak: function () { // veľký vlak prejde cez obrazovku, zem sa trasie
      var u = U(), sz = u * 0.34, y = H() * 0.62, cars = ["🚂", "🚃", "🚃", "🚃"], v = (W() + sz * 5) / 120;
      cars.forEach(function (e, i) {
        sprite({ e: e, size: sz, x: -sz * 0.6 - i * sz * 0.98, y: y, vx: v, vy: 0, flip: true, fade: 0,
          step: function (p) {
            if (i === 0 && p.t % 5 === 0) sprite({ e: "💨", size: sz * 0.45, x: p.x - sz * 0.1, y: p.y - sz * 0.55, vx: -2, vy: -2.5, fade: 0.025, step: function (q) { q.size *= 1.02; } });
            p.y = y + Math.sin(p.t / 1.6 + i) * 3;
            if (p.x > W() + sz) p.life = 0;
          } });
      });
      shake("rumble", 2000);
      var n = [[880, 0, 0.35, "sine"], [1109, 0, 0.35, "sine"], [880, 0.42, 0.6, "sine"], [1109, 0.42, 0.6, "sine"]];
      for (var k = 0; k < 10; k++) n.push([70, 0.2 + k * 0.18, 0.09, "square"]);
      play(n);
    },
    kamion: function () { // obrovský kamión prefrčí sprava doľava a dvakrát zatrúbi
      var u = U(), sz = u * 0.55, y = H() * 0.62, v = -(W() + sz * 2) / 110;
      sprite({ e: "🚛", size: sz, x: W() + sz * 0.7, y: y, vx: v, vy: 0, fade: 0,
        step: function (p) {
          p.y = y + Math.sin(p.t / 1.8) * 4;
          if (p.t % 4 === 0) sprite({ e: "💨", size: sz * 0.3, x: p.x + sz * 0.45, y: p.y + sz * 0.3, vx: 3, vy: -1, fade: 0.03, step: function (q) { q.size *= 1.03; } });
          if (p.t === 30 || p.t === 52) shake("shake", 350);
          if (p.x < -sz) p.life = 0;
        } });
      play([[330, 0.45, 0.28, "square"], [415, 0.45, 0.28, "square"], [330, 0.82, 0.4, "square"], [415, 0.82, 0.4, "square"]]);
    },
    dort: function () { // obrovská torta vyskočí zdola a z rohov vystrelia konfety
      var u = U(), cy = H() * 0.5, sz = u * 0.6;
      sprite({ e: "🎂", size: sz, x: W() / 2, y: H() + sz, vx: 0, vy: 0, fade: 0,
        step: function (p) {
          var k = Math.min(p.t / 22, 1); // vyskočí a pruží
          p.y = cy + (H() * 0.5 + sz) * (1 - k) - Math.sin(Math.min(p.t / 40, 1) * Math.PI * 3) * 30 * (p.t > 22 ? 1 : 0) * Math.max(0, 1 - (p.t - 22) / 40);
          p.rot = Math.sin(p.t / 6) * 0.06;
          if (p.t === 22) {
            flash = 0.4; shake("shake", 400);
            [[0, H()], [W(), H()]].forEach(function (c, s) {
              for (var i = 0; i < 160; i++) {
                var a = -Math.PI / 2 + (s ? -1 : 1) * (0.25 + Math.random() * 0.55), sp = 10 + Math.random() * 12;
                sparks.push({ x: c[0], y: c[1], vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, fade: 0.009 + Math.random() * 0.01,
                  c: COLORS[(Math.random() * COLORS.length) | 0], w: 4 + Math.random() * 5 });
              }
              sprite({ e: "🎉", size: u * 0.22, x: c[0] + (s ? -u * 0.12 : u * 0.12), y: c[1] - u * 0.12, vx: 0, vy: 0, flip: !!s, fade: 0.015 });
            });
          }
          if (p.t > 120) p.life -= 0.06;
        } });
      play([[300, 0.3, 0.35, "sawtooth", 700], [523, 0.4, 0.15], [659, 0.52, 0.15], [784, 0.64, 0.15], [1047, 0.76, 0.5]]);
    },
    ohnostroj: function () { // veľký ohňostroj na celú oblohu
      [0, 280, 560, 840, 1150].forEach(function (d, i) {
        setTimeout(function () {
          var x = W() * (0.18 + Math.random() * 0.64), y = H() * (0.15 + Math.random() * 0.3);
          boom(x, y, i === 4 ? 320 : 160, i === 4 ? 17 : 13);
          if (i === 4) shake("shake", 450);
        }, d);
      });
    },
    balony: function () { // nebo plné veľkých balónov, niektoré prasknú
      var u = U();
      for (var i = 0; i < 16; i++) {
        (function (i) {
          var x0 = W() * (0.04 + (i % 8) * 0.13) + (Math.random() - 0.5) * 30, pop = i % 4 === 1, popY = H() * (0.25 + Math.random() * 0.3);
          sprite({ e: "🎈", size: u * (0.17 + Math.random() * 0.08), x: x0, y: H() + u * 0.2 + (i >> 3) * u * 0.25, vx: 0, vy: -(H() + u) / (95 + Math.random() * 20), fade: 0,
            step: function (p) {
              p.x = x0 + Math.sin(p.t / 14 + i) * 18;
              if (pop && p.y < popY) { p.life = 0; burst(p.x, p.y, 60, 9); play([[1400, 0, 0.05, "square", 200]]); }
              if (p.y < -u * 0.3) p.life = 0;
            } });
        })(i);
      }
      play([[523, 0, 0.12], [659, 0.1, 0.12], [784, 0.2, 0.12], [1047, 0.3, 0.3], [1319, 0.45, 0.4]]);
    },
    // --- ďalšie dopravné prostriedky (želanie rodiča po prvom behu) ---
    lietadlo: function () { // veľké lietadlo preletí oblohou a nechá za sebou bielu čiaru
      var u = U(), sz = u * 0.45, y0 = H() * 0.32, N = 120;
      sprite({ e: "✈️", size: sz, x: -sz, y: y0 + sz * 0.3, vx: (W() + sz * 2) / N, vy: -sz * 0.6 / N, rot: Math.PI / 4 - 0.25, fade: 0,
        step: function (p) {
          for (var i = 0; i < 3; i++) sparks.push({ x: p.x - sz * 0.35, y: p.y + sz * 0.12 + (Math.random() - 0.5) * 6, vx: -0.5, vy: 0, life: 1, fade: 0.012, c: "#ffffff", w: 7 });
          if (p.x > W() + sz) p.life = 0;
        } });
      play([[140, 0, 1.8, "sawtooth", 180], [70, 0, 1.8, "triangle", 90]]);
    },
    stihacka: function () { // tri stíhačky prefrčia, potom tresk zvukovej bariéry
      var u = U(), sz = u * 0.26, N = 55;
      [[0, 0], [-1, 1], [-1, -1]].forEach(function (o, i) {
        var y = H() * 0.35 + o[1] * sz * 0.7;
        sprite({ e: "✈️", size: sz, x: -sz * 1.2 + o[0] * sz * 1.1, y: y, vx: (W() + sz * 3) / N, vy: 0, rot: Math.PI / 4, fade: 0,
          step: function (p) {
            for (var k = 0; k < 3; k++) sparks.push({ x: p.x - sz * 0.45, y: p.y + (Math.random() - 0.5) * 8, vx: -3 - Math.random() * 3, vy: (Math.random() - 0.5), life: 0.9, fade: 0.05, c: k ? "#ffbe2e" : "#ee5a43", w: 6 + Math.random() * 5 });
            if (i === 0 && p.t === 40) { boom(W() * 0.6, H() * 0.35, 160, 13); shake("shake", 450); }
            if (p.x > W() + sz * 2) p.life = 0;
          } });
      });
      play([[1800, 0, 0.7, "sawtooth", 200]]);
    },
    titanic: function () { // obrovská loď sa pomaly preplaví po vlnách a zatrúbi
      var u = U(), sz = u * 0.62, y = H() * 0.66, N = 150;
      for (var w = 0; w < 7; w++) (function (w) {
        sprite({ e: "🌊", size: u * 0.2, x: W() * (w / 6), y: y + sz * 0.32, vx: 0, vy: 0, fade: 0,
          step: function (p) { p.y = y + sz * 0.32 + Math.sin(p.t / 8 + w) * 6; if (p.t > N) p.life -= 0.08; } });
      })(w);
      sprite({ e: "🚢", size: sz, x: W() + sz * 0.6, y: y, vx: -(W() + sz * 1.2) / N, vy: 0, fade: 0,
        step: function (p) {
          p.y = y + Math.sin(p.t / 12) * 6; p.rot = Math.sin(p.t / 12) * 0.03;
          if (p.t % 7 === 0) sprite({ e: "💨", size: sz * 0.25, x: p.x + sz * 0.05, y: p.y - sz * 0.45, vx: 1.5, vy: -2, fade: 0.025, step: function (q) { q.size *= 1.02; } });
          if (p.x < -sz * 0.6) p.life = 0;
        } });
      play([[98, 0.1, 0.9, "sawtooth"], [147, 0.1, 0.9, "triangle"], [98, 1.15, 0.9, "sawtooth"], [147, 1.15, 0.9, "triangle"]]);
      shake("rumble", 900);
    },
    autobus: function () { // autobus prijde na zastávku, cinkne dverami a odíde
      var u = U(), sz = u * 0.5, y = H() * 0.64, x0 = W() + sz, xm = W() * 0.5, x1 = -sz;
      sprite({ e: "🚏", size: u * 0.28, x: W() * 0.5 - sz * 0.62, y: y - sz * 0.05, vx: 0, vy: 0, fade: 0, step: function (p) { if (p.t > 140) p.life -= 0.08; } });
      sprite({ e: "🚌", size: sz, x: x0, y: y, vx: 0, vy: 0, fade: 0,
        step: function (p) {
          var t = p.t, e;
          if (t < 45) { e = t / 45; p.x = x0 + (xm - x0) * (1 - Math.pow(1 - e, 2)); }
          else if (t < 90) { p.x = xm; if (t === 50) play([[1319, 0, 0.12], [1047, 0.14, 0.2]]); }
          else { e = (t - 90) / 50; p.x = xm + (x1 - xm) * e * e; }
          p.y = y + (t < 45 || t > 90 ? Math.sin(t / 2) * 2 : 0);
          if (t > 140) p.life = 0;
        } });
      play([[110, 0, 0.5, "square", 70]]);
    },
    trolejbus: function () { // trolejbus prefrčí a z tyčí na streche lietajú iskry
      var u = U(), sz = u * 0.5, y = H() * 0.62;
      sprite({ e: "🚎", size: sz, x: W() + sz * 0.7, y: y, vx: -(W() + sz * 1.4) / 115, vy: 0, fade: 0,
        step: function (p) {
          if (p.t % 2 === 0) for (var k = 0; k < 5; k++) sparks.push({ x: p.x + sz * 0.1, y: p.y - sz * 0.5, vx: (Math.random() - 0.3) * 6, vy: -Math.random() * 5, life: 1, fade: 0.04, c: Math.random() < 0.5 ? "#7fd6ff" : "#ffffff", w: 3 });
          if (p.t % 25 === 0) { flash = 0.18; play([[2400, 0, 0.06, "square", 900]]); }
          p.y = y + Math.sin(p.t / 2) * 2;
          if (p.x < -sz) p.life = 0;
        } });
    },
    tramvaj: function () { // tramvaj s dvoma vozňami prejde a zvoní „cink cink“
      var u = U(), sz = u * 0.36, y = H() * 0.63, v = (W() + sz * 3) / 125;
      [0, 1, 2].forEach(function (i) {
        sprite({ e: "🚋", size: sz, x: W() + sz * 0.6 + i * sz * 0.95, y: y, vx: -v, vy: 0, fade: 0,
          step: function (p) { p.y = y + Math.sin(p.t / 2 + i) * 1.5; if (p.x < -sz) p.life = 0; } });
      });
      play([[1568, 0.1, 0.15, "triangle"], [1568, 0.3, 0.15, "triangle"], [1568, 1.3, 0.15, "triangle"], [1568, 1.5, 0.15, "triangle"]]);
      shake("rumble", 1600);
    },
    metro: function () { // metro vyletí z tunela: najprv znak M, potom rýchly vlak a fúkne vietor
      var u = U(), sz = u * 0.34, y = H() * 0.62, v = (W() + sz * 6) / 70;
      sprite({ e: "🚇", size: u * 0.3, x: W() / 2, y: H() * 0.3, vx: 0, vy: 0, fade: 0,
        step: function (p) { p.size = u * (0.3 + Math.min(p.t / 20, 1) * 0.08); if (p.t > 110) p.life -= 0.06; } });
      ["🚄", "🚃", "🚃", "🚃", "🚃"].forEach(function (e, i) {
        sprite({ e: e, size: sz, x: -sz * 0.6 - i * sz * 0.92 - v * 30, y: y, vx: v, vy: 0, flip: true, fade: 0,
          step: function (p) {
            if (i === 4 && p.x > 0 && p.x < W() && p.t % 2 === 0) sparks.push({ x: p.x - sz * 0.5, y: p.y + (Math.random() - 0.5) * sz * 0.6, vx: -8, vy: 0, life: 0.7, fade: 0.05, c: "#ffffff", w: 3 });
            if (p.x > W() + sz * 6) p.life = 0;
          } });
      });
      setTimeout(function () { shake("rumble", 1000); play([[900, 0, 0.9, "sawtooth", 120]]); }, 450);
      play([[659, 0, 0.18], [523, 0.2, 0.3]]); // „pozor, dveře se zavírají“ ding-dong
    },
    iveco: function () { // dodávka Iveco zastaví, zatrúbi a vyhodí balíky
      var u = U(), sz = u * 0.5, y = H() * 0.64, x0 = W() + sz, xm = W() * 0.55, x1 = -sz;
      sprite({ e: "🚐", size: sz, x: x0, y: y, vx: 0, vy: 0, fade: 0,
        step: function (p) {
          var t = p.t, e;
          if (t < 40) { e = t / 40; p.x = x0 + (xm - x0) * (1 - Math.pow(1 - e, 2)); }
          else if (t < 85) {
            p.x = xm;
            if (t === 42) { play([[392, 0, 0.18, "square"], [494, 0, 0.18, "square"], [392, 0.24, 0.3, "square"], [494, 0.24, 0.3, "square"]]); shake("shake", 300); }
            if (t === 50) for (var k = 0; k < 6; k++) sprite({ e: "📦", size: u * (0.1 + Math.random() * 0.06), x: p.x + sz * 0.2, y: p.y - sz * 0.1,
              vx: 2 + Math.random() * 7, vy: -9 - Math.random() * 6, g: 0.5, rot: 0, fade: 0.012, step: function (q) { q.rot += 0.12; if (q.y > H() * 0.75) { q.y = H() * 0.75; q.vy *= -0.45; q.vx *= 0.7; } } });
          }
          else { e = (t - 85) / 50; p.x = xm + (x1 - xm) * e * e; }
          p.y = y + (t < 40 || t > 85 ? Math.sin(t / 2) * 2 : 0);
          if (t > 135) p.life = 0;
        } });
      play([[120, 0, 0.5, "square", 80]]);
    },
  };
  var effectBag = [], lastEffect = "";
  window.__fx = function (n) { if (EFFECTS[n]) EFFECTS[n](); }; // na skúšanie efektov z konzoly
  var SHOW_MS = 3400; // darček (0,8 s) + predstavenie; ďalšie slovo príde až potom
  function celebrate() {
    if (!effectBag.length) {
      effectBag = shuffle(Object.keys(EFFECTS));
      if (effectBag[0] === lastEffect) effectBag.push(effectBag.shift());
    }
    lastEffect = effectBag.shift();
    if (calm) { var r = document.getElementById("word"); if (r) { var b = r.getBoundingClientRect(); burst(b.left + b.width / 2, b.top, 40, 8); } chime(); return; }
    // Napätie: v strede sa objaví darček, trasie sa čoraz viac a bubnuje sa. Potom praskne.
    var u = U(), roll = [], which = lastEffect;
    for (var i = 0; i < 14; i++) roll.push([95 + i * 6, i * 0.055, 0.045, "square"]);
    play(roll);
    sprite({ e: "🎁", size: u * 0.18, x: W() / 2, y: H() / 2, vx: 0, vy: 0, fade: 0,
      step: function (p) {
        p.size = u * (0.18 + Math.min(p.t / 45, 1) * 0.16);
        p.rot = Math.sin(p.t * 0.9) * 0.04 * (1 + p.t / 8);
        if (p.t >= 48) { p.life = 0; burst(p.x, p.y, 90, 10); flash = 0.35; EFFECTS[which](); }
      } });
  }
  var showTimer = 0;
  function fireworks() {
    var shots = 0;
    clearInterval(showTimer);
    showTimer = setInterval(function () {
      if (S.view !== "win" || ++shots > 9) return clearInterval(showTimer);
      burst(innerWidth * (0.15 + Math.random() * 0.7), innerHeight * (0.15 + Math.random() * 0.35), 70, 9);
    }, 420);
    burst(innerWidth / 2, innerHeight * 0.3, 110, 11);
  }

  // ---------- režim odmien ----------
  // Nálepka sa kreslí počas jazdy; po `per` dokončených jazdách je celá a ide na tabuľku.
  // Plná tabuľka (`goal` nálepiek) = odmena, ktorú určil rodič.
  var STICKERS = ["🚐", "🚛", "🚌", "🚜", "🚒", "🚑", "🚂", "🚀", "✈️", "🚁", "🏎️", "🚚", "🛵", "🚢", "🚓"];
  var R = store.rewards;
  function prize() { return R.prize || t("prizeDefault"); }
  function stickerAt(i) { return STICKERS[(R.claimed * 7 + i) % STICKERS.length]; }
  function rideFraction() { return Math.min(1, R.partial / R.per); } // ako ďaleko je rozkreslená nálepka (0 až 1)
  function stickerHtml(e, fill, cls, from) {
    return '<span class="sticker' + (cls ? " " + cls : "") + '" style="--fill:' + Math.round(fill * 100) + '%' +
      (from >= 0 ? ";--from:" + Math.round(from * 100) + "%" : "") + '">' +
      '<span class="ghost">' + e + '</span><span class="ink">' + e + "</span></span>";
  }
  function plural(n) { return n === 1 ? t("jizda1") : n < 5 ? t("jizda2") : t("jizda5"); }
  function boardHtml(newIdx) {
    var full = R.stickers >= R.goal, cells = "";
    for (var i = 0; i < R.goal; i++) {
      var drawing = i === R.stickers && R.partial > 0; // nálepka, ktorá sa práve dokresľuje
      var grow = drawing && S.view === "win" && S.grewFrom >= 0;
      cells += '<span class="bubble' + (i < R.stickers ? " has" : drawing ? " drawing" : "") + '">' +
        (i < R.stickers ? stickerHtml(stickerAt(i), 1, i === newIdx ? "new" : "") :
          drawing ? stickerHtml(stickerAt(i), rideFraction(), grow ? "grow" : "", grow ? S.grewFrom : -1) : "") + "</span>";
    }
    var left = R.per - R.partial;
    return '<section class="board' + (full ? " full" : "") + '" aria-label="' + esc(t("board")) + '">' +
      '<div class="board-head"><strong>' + esc(full ? t("boardFull") : t("board")) + "</strong>" +
      "<span>" + esc(t("boardCount", { a: Math.min(R.stickers, R.goal), b: R.goal })) + "</span></div>" +
      '<div class="bubbles">' + cells + "</div>" +
      (full
        ? '<p class="board-prize">' + esc(t("boardFullSub", { name: store.name, x: prize() })) + "</p>" +
          '<button class="btn primary" data-act="claim">' + esc(t("claim")) + "</button>"
        : '<p class="board-prize">' + esc(t("boardPrize", { x: prize() })) +
          (R.partial ? " · " + esc(t("stickerSoon", { a: left, jizd: plural(left) })) : "") + "</p>") +
      "</section>";
  }
  function earnRide() { // volá sa po dokončení jazdy; vráti index novej nálepky alebo -1
    S.grewFrom = -1;
    if (!R.on || R.stickers >= R.goal) return -1;
    S.grewFrom = rideFraction();
    R.partial++;
    if (R.partial < R.per) { save(); return -1; }
    R.partial = 0; R.stickers++; save();
    return R.stickers - 1;
  }

  // ---------- týždeň, trasa, „Umím…“, gratulácia ----------
  function dayKey(d) { d = d || new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function markDay() {
    var k = dayKey();
    if (store.days.indexOf(k) < 0) { store.days.push(k); store.days = store.days.slice(-90); save(); }
  }
  function weekHtml() { // tichý prehľad pre rodiča: odcvičené dni tohto týždňa, bez série
    var now = new Date(), mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    var names = t("weekDays").split(" "), cells = "", n = 0;
    for (var i = 0; i < 7; i++) {
      var d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i), k = dayKey(d), has = store.days.indexOf(k) >= 0;
      if (has) n++;
      cells += '<span class="day' + (has ? " has" : "") + (k === dayKey(now) ? " today" : "") + '"><b>' + (has ? "📦" : "") + "</b>" + esc(names[i]) + "</span>";
    }
    var dni = n === 1 ? t("den1") : n < 5 ? t("den2") : t("den5");
    return '<section class="week" aria-label="' + esc(t("week")) + '"><div class="days">' + cells + "</div>" +
      "<p>" + esc(n ? t("weekCount", { n: n, dni: dni }) : t("weekCount0")) + "</p></section>";
  }
  function routeStops() {
    var own = store.route && store.route[store.lang];
    return (own || t("routeDefault")).split(",").map(function (x) { return x.trim(); }).filter(Boolean);
  }
  // Trasa kuriéra: po každej dokončenej jazde dodávka popojde o jednu zastávku.
  // Na konci trasy sa otočí a ide späť, ako autobus. Nezávisí od levelu.
  function tripAt(pos, n) {
    if (n < 2) return { i: 0, back: false };
    var c = 2 * (n - 1), k = pos % c;
    return k < n ? { i: k, back: k === n - 1 ? false : false } : { i: c - k, back: true };
  }
  function stopXY(i, n) { // dva rady: tam zľava doprava, potom zákruta a druhý rad sprava doľava
    var top = Math.ceil(n / 2), row = i < top ? 0 : 1, j = row ? i - top : i, cnt = row ? n - top : top;
    var span = 840, x = 80 + (cnt > 1 ? (span * j) / (Math.max(top, 2) - 1) : 0);
    if (row) x = 920 - (span * j) / (Math.max(top, 2) - 1);
    return [x, row ? 250 : 80];
  }
  function vanY(y) { return y > 150 ? y - 26 : y + 84; } // dodávka stojí na opačnej strane cesty ako názov zastávky
  function routeHtml(fromPos) { // fromPos >= 0: dodávka sa animovane presunie z tejto pozície na aktuálnu
    var stops = routeStops(), n = stops.length;
    if (!n) return "";
    var now = tripAt(store.trip, n), pts = stops.map(function (_, i) { return stopXY(i, n); });
    var d = pts.map(function (p, i) { return (i ? "L" : "M") + p[0] + " " + p[1]; }).join(" ");
    var lo = now.back ? now.i : 0, hi = now.back ? n - 1 : now.i;
    var dd = pts.slice(lo, hi + 1).map(function (p, i) { return (i ? "L" : "M") + p[0] + " " + p[1]; }).join(" ");
    var dots = pts.map(function (p, i) {
      var cur = i === now.i, lab = stops[i], below = p[1] > 150;
      return '<g class="stopg' + (cur ? " cur" : "") + '"><circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (cur ? 20 : 14) + '"/>' +
        '<text x="' + p[0] + '" y="' + (below ? p[1] + 58 : p[1] - 34) + '" text-anchor="middle">' + esc(lab) + "</text></g>";
    }).join("");
    var cur = pts[now.i], from = fromPos >= 0 ? pts[tripAt(fromPos, n).i] : cur;
    var row0 = now.i < Math.ceil(n / 2) && !(now.i === Math.ceil(n / 2) - 1 && !now.back && n > 1 && false);
    var flip = row0 !== now.back ? " flip" : ""; // dodávka (emoji smeruje doľava) sa otočí podľa smeru jazdy
    return '<section class="route" aria-label="' + esc(t("sRoute")) + '">' +
      '<p class="route-title">' + esc(t(now.back ? "routeBack" : "routeNow", { x: stops[now.i], y: stops[now.back ? 0 : n - 1] })) + "</p>" +
      '<svg viewBox="-40 -10 1080 350" role="img">' +
      '<path class="road" d="' + d + '"/><path class="road-done" d="' + (dd || "M0 0") + '"/><path class="road-dash" d="' + d + '"/>' + dots +
      '<g class="van" data-x="' + cur[0] + '" data-y="' + vanY(cur[1]) + '" style="transform:translate(' + from[0] + "px," + vanY(from[1]) + 'px)">' +
      '<text x="0" y="0"' + (flip ? ' transform="scale(-1 1)"' : "") + ">🚐</text></g>" +
      "</svg></section>";
  }
  function moveVan() { // po vykreslení víťaznej obrazovky dodávka prejde na novú zastávku
    var v = document.querySelector(".route .van");
    if (!v) return;
    setTimeout(function () { v.style.transform = "translate(" + v.dataset.x + "px," + v.dataset.y + "px)"; play([[392, 0, 0.15, "square"], [494, 0, 0.15, "square"]]); }, 700);
  }
  function canDoHtml(lv) {
    var line = (L().ui.canDo || {})[lv.id];
    if (!line) return "";
    var picks = [];
    S.order.forEach(function (it, k) { if (S.done[k] && !S.missed[k] && !(it[2] && it[2].taste) && picks.length < 3) picks.push(it); });
    return '<section class="cando"><span class="cando-title">' + esc(t("canDoTitle")) + "</span><strong>" + esc(line) + "</strong>" +
      (picks.length ? '<span class="cando-words">' + picks.map(function (it) { return "<span>" + esc(cased(it[0])) + "</span>"; }).join("") + "</span>" : "") +
      "</section>";
  }
  function certHtml(full) { // gratulácia, ktorá sa dá vytlačiť a nalepiť vedľa papierovej tabuľky
    var date = new Date().toLocaleDateString(store.lang === "sk" ? "sk-SK" : "cs-CZ", { day: "numeric", month: "long", year: "numeric" });
    var e = full ? "🏆" : stickerAt(S.newSticker);
    return '<section class="cert' + (full ? " full" : "") + '"><div class="cert-pic">' + e + "</div>" +
      "<h2>" + esc(full ? t("certFull", { name: store.name }) : t("certSticker", { name: store.name })) + "</h2>" +
      "<p>" + esc(full ? t("certFullSub", { x: prize() }) : t("certStickerSub", { n: R.per, jizd: plural(R.per) })) + "</p>" +
      '<p class="cert-date">' + esc(date) + "</p>" +
      '<button class="btn ghost" data-act="print">' + esc(t("print")) + "</button></section>";
  }

  // ---------- ikony ----------
  var IC = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
    fwd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>',
  };

  // ---------- obrazovky ----------
  function render() {
    document.documentElement.lang = store.lang;
    app.className = "view-" + S.view;
    document.title = store.name ? t("appName", { name: store.name }) : t("appTitle");
    if (S.view === "welcome") renderWelcome();
    else if (S.view === "home") renderHome();
    else if (S.view === "map") renderMap();
    else if (S.view === "play") renderPlay();
    else { renderWin(); moveVan(); }
  }

  // Uvítanie pri prvom spustení: meno a nepovinné posledné prebraté písmeno. Uloží sa až po „Začít“.
  function renderWelcome() {
    var sc = school();
    app.innerHTML =
      '<section class="welcome"><div class="welcome-pic" aria-hidden="true">🚂</div>' +
      "<h1>" + esc(t("wTitle")) + "</h1>" +
      '<label class="field" for="w-name"><span>' + esc(t("wName")) + "</span>" +
      '<input id="w-name" type="text" maxlength="20" autocomplete="off" enterkeyhint="done"></label>' +
      (!sc ? "" : '<div class="field"><span id="w-school-label">' + esc(t("wSchool")) + "</span>" +
        '<div class="seg seg-wrap" id="w-school" role="group" aria-labelledby="w-school-label">' + sc.order.map(function (l) {
          return '<button type="button" data-act="wLetter" data-v="' + l + '" aria-pressed="false">' + esc(l.toLocaleUpperCase(store.lang)) + "</button>";
        }).join("") + '</div><small class="help">' + esc(t("wSchoolHelp")) + "</small></div>") +
      '<button class="btn primary" data-act="wStart">' + esc(t("wStart")) + "</button></section>";
    var input = document.getElementById("w-name");
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); startWelcome(); } });
  }
  function startWelcome() {
    var input = document.getElementById("w-name"), name = input.value.trim();
    if (!name) { input.focus(); input.placeholder = t("wNameMissing"); return; }
    var picked = document.querySelector('#w-school [aria-pressed="true"]');
    store.name = name;
    if (school()) store.school[store.lang] = picked ? picked.dataset.v : "all";
    S.view = "home"; save(); render(); scrollTo(0, 0);
  }

  function renderHome() {
    app.innerHTML =
      '<div class="topbar"><span></span>' +
      '<button class="icon-btn" data-act="settings" aria-label="' + esc(t("settings")) + '">' + IC.gear + "</button></div>" +
      '<h1 class="hello">' + t("hello", { name: "<em>" + esc(store.name) + "</em>" }) + "</h1>" +
      '<p class="lead">' + esc(t("pick")) + "</p>" +
      '<div class="modules">' +
      '<button class="module read" data-act="map"><span class="pic">📖</span><strong>' + esc(t("reading")) + "</strong><span>" + esc(t("readingSub")) + "</span></button>" +
      '<button class="module" disabled><span class="pic">🔢</span><strong>' + esc(t("math")) + '</strong><span class="soon">' + esc(t("mathSub")) + "</span></button>" +
      "</div>" + weekHtml() + (R.on ? boardHtml(-1) : "");
  }

  function renderMap() {
    var levels = L().levels, nextIdx = -1;
    levels.forEach(function (lv, i) { if (nextIdx < 0 && countDone(lv) < levelItems(lv).length) nextIdx = i; });
    var sc = school(), upto = sc ? schoolUpTo() : "", letters = !sc ? "" : '<p class="map-sub school">' +
      esc(t("schoolNow", { x: upto === "all" ? t("schoolAll") : cased(sc.order[0]) + "–" + cased(upto) })) + "</p>";
    var names = L().ui.themes, hasDict = !!(window.SLOVNIK || {})[store.lang];
    var chips = !names || !hasDict ? "" : '<div class="themes"><span class="themes-title">' + esc(t("themesTitle")) + "</span>" +
      Object.keys(names).map(function (k) {
        return '<button class="chip-btn theme" data-act="theme" data-v="' + k + '" aria-pressed="' + (store.themes.indexOf(k) >= 0) + '">' + esc(names[k]) + "</button>";
      }).join("") + "</div>";
    app.innerHTML =
      '<div class="topbar">' +
      '<button class="icon-btn" data-act="home" aria-label="' + esc(t("back")) + '">' + IC.back + "</button>" +
      "<h1>" + esc(t("mapTitle")) + "</h1>" +
      '<button class="icon-btn" data-act="settings" aria-label="' + esc(t("settings")) + '">' + IC.gear + "</button></div>" +
      '<p class="map-sub">' + esc(nextIdx < 0 ? t("allDone") : t("mapSub")) + "</p>" + letters +
      routeHtml(-1) + chips +
      '<ol class="stations">' +
      levels.map(function (lv, i) {
        var d = countDone(lv), n = levelItems(lv).length, done = n > 0 && d === n, empty = n === 0;
        var tag = empty ? '<span class="tag">' + esc(t("locked")) + "</span>" : done ? '<span class="tag">★ ' + esc(t("done")) + "</span>" : i === nextIdx ? '<span class="tag">' + esc(t("next")) + "</span>" : "";
        return '<li><button class="station' + (done ? " done" : "") + (empty ? " empty" : "") + (i === nextIdx ? " next" : "") + '" data-act="open" data-i="' + i + '"' + (empty ? " disabled" : "") + ">" +
          '<span class="num">' + (i + 1) + "</span>" +
          '<span class="txt">' + '<span class="title">' + esc(lv.title) + '</span><span class="sample">' + esc(store.caps ? lv.sample : lv.sample.toLocaleLowerCase(store.lang)) + "</span>" + tag + "</span>" +
          '<span class="meta">' + d + " / " + n + "</span></button></li>";
      }).join("") +
      "</ol>";
  }

  function renderPlay() {
    var lv = L().levels[S.level], n = S.order.length;
    var item = S.order[S.pos], meta = item[2] || {};
    var d = S.order.filter(function (_, i) { return S.done[i]; }).length, pct = (d / n) * 100;
    var eyebrow = t("of", { kind: L().ui.kinds[lv.kind], a: S.pos + 1, b: n });
    // Každý prvok karty má svoje pevné miesto, aby sa obrazovka medzi Položkami nehýbala:
    // čo Položka nemá, zostane ako neviditeľná výplň.
    function slot(on, html) { return '<span class="slot' + (on ? "" : " off") + '">' + html + "</span>"; }
    var extras = "";
    var anySyl = S.order.some(hasSyllables), anyPic = S.order.some(function (it) { return it[1]; });
    if (anySyl) {
      extras += slot(hasSyllables(item), '<button class="chip-btn" data-act="toggle">' + esc(t(S.split ? "join" : "split")) + "</button>");
    }
    if (canSpeak && lv.kind !== "letter") {
      extras += slot(true, '<button class="chip-btn" data-act="speak">🔊 ' + esc(t("listen")) + "</button>");
    }
    if (anyPic) {
      extras += slot(!!item[1], S.revealed
        ? '<span class="picture" role="img">' + (item[1] || "") + "</span>"
        : '<button class="chip-btn" data-act="reveal">🎁 ' + esc(t("showPic")) + "</button>");
    }
    // Jedna veľkosť písma na celé Sedenie: podľa najdlhšej Položky.
    var size = Math.max.apply(null, S.order.map(function (it) { return sizeN(it, lv); }));
    var note = meta.taste ? t("taste") : meta.vyslovnost ? t("saidAs", { x: meta.vyslovnost }) : "";
    app.innerHTML =
      '<div class="topbar">' +
      '<button class="icon-btn" data-act="map" aria-label="' + esc(t("back")) + '">' + IC.back + "</button>" +
      "<h1>" + (S.level + 1) + ". " + esc(lv.title) + "</h1>" +
      '<span class="count">' + (R.on && R.stickers < R.goal ? stickerHtml(stickerAt(R.stickers), rideFraction(), "mini") : "") + d + " / " + n + "</span></div>" +
      '<div class="rail" role="progressbar" aria-valuemin="0" aria-valuemax="' + n + '" aria-valuenow="' + d + '" aria-label="' + esc(t("mastered", { a: d, b: n })) + '">' +
      '<div class="track"><div class="fill" style="width:' + pct + '%"></div></div>' +
      '<span class="loco" style="left:calc(22px + (100% - 44px) * ' + (pct / 100) + ')">🚂</span></div>' +
      '<section class="card">' +
      '<div class="eyebrow">' + esc(eyebrow) + "</div>" +
      '<div class="note">' + esc(note) + "</div>" +
      '<button class="word' + (lv.kind === "sentence" ? " sent" : "") + '" id="word" data-act="toggle" style="--n:' + size + '" aria-label="' + esc(plain(item)) + '">' + wordHtml(item, lv, S.split) + "</button>" +
      '<p class="hint">' + esc(lv.hint) + "</p>" +
      '<div class="extras">' + extras + "</div>" +
      "</section>" +
      '<div class="controls">' +
      '<button class="icon-btn" data-act="prev" aria-label="' + esc(t("prev")) + '">' + IC.back + "</button>" +
      '<button class="ok" data-act="ok">✓ ' + esc(t("ok")) + "</button>" +
      '<button class="icon-btn" data-act="next" aria-label="' + esc(t("nextItem")) + '">' + IC.fwd + "</button></div>" +
      '<div class="retry-row"><button class="btn ghost" data-act="retry">↻ ' + esc(t("retry")) + "</button></div>" +
      '<div class="grid">' +
      S.order.map(function (_, i) {
        var cls = i === S.pos ? "cur" : S.done[i] ? "done" : S.retry[i] ? "retry" : "";
        return '<button class="' + cls + '" data-act="jump" data-i="' + i + '">' + (i + 1) + "</button>";
      }).join("") +
      "</div>" +
      '<details class="tip"><summary>' + esc(t("tipTitle")) + "</summary><p>" + esc(lv.tip) + "</p></details>" +
      '<div class="foot"><button class="btn link" data-act="restart">↺ ' + esc(t("restart")) + "</button></div>";
  }

  function renderWin() {
    var last = S.level >= L().levels.length - 1, lv = L().levels[S.level], ride = usesDict(lv);
    var whole = countDone(lv) === levelItems(lv).length;
    app.innerHTML =
      '<section class="win">' +
      '<div class="trophy">🏆</div>' +
      "<h1><span>" + esc(t("winLine1", { name: store.name })) + "</span><span>" + esc(t("winLine2")) + "</span></h1>" +
      "<p>" + esc(ride && !whole ? t("winRide") : t("winSub", { n: S.level + 1 })) + "</p>" +
      '<div class="actions">' +
      (ride && !whole ? '<button class="btn primary" data-act="again">' + esc(t("againRide")) + " →</button>" : "") +
      (last ? "" : '<button class="btn ' + (ride && !whole ? "ghost" : "primary") + '" data-act="nextLevel">' + esc(t("nextLevel")) + " →</button>") +
      (ride && !whole ? "" : '<button class="btn ghost" data-act="again">' + esc(t("again")) + "</button>") +
      '<button class="btn ghost" data-act="map">' + esc(t("toMap")) + "</button>" +
      "</div>" +
      '<p class="trip-line">' + esc(t("tripArrived", { x: (function () { var st = routeStops(); return st[tripAt(store.trip, st.length).i] || ""; })() })) + "</p>" +
      routeHtml(store.trip - 1) +
      canDoHtml(lv) +
      (R.on && S.newSticker >= 0 ? certHtml(R.stickers >= R.goal) : "") +
      (R.on ? (S.newSticker >= 0 ? "" :
        S.grewFrom >= 0 ? '<p class="new-sticker">' + esc(t("stickerGrew")) + "</p>" : "") + boardHtml(S.newSticker) : "") +
      "</section>";
  }

  // ---------- logika levelu ----------
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = (Math.random() * (i + 1)) | 0, x = a[i]; a[i] = a[j]; a[j] = x;
    }
    return a;
  }
  function isDone(lv, pos) { return !!S.done[pos]; }
  function nextOpen(lv, from) {
    var n = S.order.length;
    for (var k = 1; k <= n; k++) {
      var i = (from + k) % n;
      if (!isDone(lv, i)) return i;
    }
    return -1;
  }
  function goTo(pos) {
    var lv = L().levels[S.level];
    S.pos = pos; S.revealed = false; S.busy = false;
    S.split = lv.kind !== "sentence";
    S.view = "play"; render();
  }

  // Jedno Sedenie zo Slovníka: nezvládnuté slová Levelu, zvolené Témy majú prednosť,
  // zvyšok doplní Základná sada; zhruba každé štvrté slovo je Ochutnávka z ďalšieho Levelu.
  var RIDE = 20;
  function byEase(a, b) { return a[2].narocnost - b[2].narocnost || Math.random() - 0.5; }
  function pickWords(level, count) {
    var m = masteredList(level.id), all = levelItems(level);
    var open = all.filter(function (it) { return m.indexOf(it[0]) < 0; });
    if (!open.length) open = shuffle(all.slice());
    function inTheme(it) { return it[2].temy.some(function (x) { return store.themes.indexOf(x) >= 0; }); }
    var themed = open.filter(inTheme).sort(byEase);
    var base = open.filter(function (it) { return !inTheme(it) && it[2].temy.indexOf("zaklad") >= 0; }).sort(byEase);
    var other = open.filter(function (it) { return !inTheme(it) && it[2].temy.indexOf("zaklad") < 0; }).sort(byEase);
    var lead = themed.slice(0, Math.ceil(count * 2 / 3));
    return lead.concat(base, other, themed.slice(lead.length)).slice(0, count);
  }
  // Ochutnávky až od druhej jazdy a len keď posledná jazda Levelu dopadla aspoň na 85 %
  // (položky prečítané hneď na prvý pokus).
  var TASTE_FROM = 0.85;
  function rideStats(levelId) {
    var r = store.rides[store.lang] || (store.rides[store.lang] = {});
    return r[levelId] || (r[levelId] = { count: 0, best: 0, last: 0 });
  }
  function recordRide() {
    var lv = L().levels[S.level];
    if (!usesDict(lv)) return;
    var main = 0, first = 0;
    S.order.forEach(function (it, k) {
      if (it[2] && it[2].taste) return;
      main++;
      if (S.done[k] && !S.missed[k]) first++;
    });
    var st = rideStats(lv.id);
    st.count++;
    st.last = main ? first / main : 0;
    st.best = Math.max(st.best || 0, st.last);
    save();
  }
  function buildRide(i) {
    var levels = L().levels, lv = levels[i], next = levels[i + 1];
    var ready = (rideStats(lv.id).last || 0) >= TASTE_FROM;
    var tasters = ready && next && usesDict(next) && countDone(next) < levelItems(next).length
      ? pickWords(next, Math.floor(RIDE / 4)).map(function (it) {
          var meta = {}; for (var k in it[2]) meta[k] = it[2][k];
          meta.taste = true; return [it[0], it[1], meta];
        })
      : [];
    var main = shuffle(pickWords(lv, RIDE - tasters.length)), out = [];
    main.forEach(function (it, k) {
      out.push(it);
      if ((k + 1) % 3 === 0 && tasters.length) out.push(tasters.shift());
    });
    return out.concat(tasters);
  }
  function openLevel(i, mixed) {
    var lv = L().levels[i], m = masteredList(lv.id);
    S.level = i; S.retry = {}; S.done = {}; S.missed = {}; S.okCount = 0; S.nextBig = 4 + ((Math.random() * 3) | 0);
    if (usesDict(lv)) {
      S.order = buildRide(i);
    } else {
      S.order = levelItems(lv).slice();
      if (!S.order.length) { S.view = "map"; render(); return; }
      if (mixed) shuffle(S.order);
      S.order.forEach(function (it, k) { if (m.indexOf(it[0]) >= 0) S.done[k] = true; });
      if (countDone(lv) === S.order.length) { S.view = "win"; render(); return; }
    }
    goTo(nextOpen(lv, S.order.length - 1));
  }
  function resetLevel(mixed) {
    store.progress[store.lang][L().levels[S.level].id] = [];
    save(); openLevel(S.level, mixed);
  }
  function advance() {
    var lv = L().levels[S.level], nxt = nextOpen(lv, S.pos);
    if (nxt < 0) { recordRide(); markDay(); store.trip = (store.trip || 0) + 1; save(); S.newSticker = earnRide(); S.view = "win"; S.busy = false; render(); fanfare(); fireworks(); return; }
    goTo(nxt);
  }
  function ok() {
    if (S.busy) return;
    S.busy = true;
    var lv = L().levels[S.level], item = S.order[S.pos], m = masteredList(lv.id);
    // Ochutnávka sa do Zvládnutia nepočíta
    if (!(item[2] && item[2].taste) && m.indexOf(item[0]) < 0) m.push(item[0]);
    S.done[S.pos] = true; delete S.retry[S.pos]; save();
    var el = document.getElementById("word");
    // Bežné „OK“ je len potvrdenie (zvuk, poskočenie slova, zelené číslo), bez prskavky.
    if (el) el.classList.add("pop");
    // Po prečítaní ukáž obrázok ako odmenu (dieťa už slovo prečítalo, nehádalo).
    var gift = document.querySelector('[data-act="reveal"]');
    if (gift && item[1]) gift.outerHTML = '<span class="picture" role="img">' + item[1] + "</span>";
    // Väčšia oslava zhruba po každej piatej správnej položke, nie presne: raz po štvrtej,
    // inokedy po šiestej, aby nebola na počkanie.
    S.okCount++;
    var last = nextOpen(lv, S.pos) < 0;
    var big = !last && S.okCount >= S.nextBig;
    if (big) { S.okCount = 0; S.nextBig = 4 + ((Math.random() * 3) | 0); }
    if (big) celebrate(); else chime();
    setTimeout(advance, calm ? 350 : big ? SHOW_MS : item[1] ? 1000 : 750);
  }
  function retry() {
    if (S.busy) return;
    var lv = L().levels[S.level];
    S.retry[S.pos] = true; S.missed[S.pos] = true;
    var nxt = nextOpen(lv, S.pos);
    goTo(nxt < 0 ? S.pos : nxt);
  }
  function step(d) {
    if (S.busy) return;
    var n = S.order.length;
    goTo((S.pos + d + n) % n);
  }

  // ---------- události ----------
  app.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]");
    if (!b) return;
    var act = b.dataset.act;
    if (act === "home") { S.view = "home"; render(); }
    else if (act === "wStart") startWelcome();
    else if (act === "wLetter") { // druhé ťuknutie výber zruší
      var was = b.getAttribute("aria-pressed") === "true";
      document.querySelectorAll("#w-school button").forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
      if (!was) b.setAttribute("aria-pressed", "true");
    }
    else if (act === "map") { S.view = "map"; render(); }
    else if (act === "settings") openSettings();
    else if (act === "open") openLevel(+b.dataset.i, false);
    else if (act === "ok") ok();
    else if (act === "retry") retry();
    else if (act === "prev") step(-1);
    else if (act === "next") step(1);
    else if (act === "jump") { if (!S.busy) goTo(+b.dataset.i); }
    else if (act === "toggle") {
      var item = S.order[S.pos];
      if (!S.busy && hasSyllables(item)) { S.split = !S.split; render(); }
    }
    else if (act === "reveal") { S.revealed = true; render(); }
    else if (act === "speak") speak((S.order[S.pos][2] || {}).vyslovnost || plain(S.order[S.pos]));
    else if (act === "restart") resetLevel(false);
    else if (act === "again") { if (usesDict(L().levels[S.level])) openLevel(S.level, false); else resetLevel(true); }
    else if (act === "print") window.print();
    else if (act === "claim") { R.stickers = 0; R.partial = 0; R.claimed++; S.newSticker = -1; save(); render(); }
    else if (act === "theme") {
      var at = store.themes.indexOf(b.dataset.v);
      if (at >= 0) store.themes.splice(at, 1); else store.themes.push(b.dataset.v);
      save(); render();
    }
    else if (act === "nextLevel") {
      var ni = S.level + 1;
      while (ni < L().levels.length - 1 && !levelItems(L().levels[ni]).length) ni++;
      openLevel(ni, false);
    }
  });
  addEventListener("keydown", function (e) {
    if (S.view !== "play" || dlg.open) return;
    if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "ArrowRight") step(1);
    else if (e.key === "Enter" && !e.target.closest("button, summary")) ok();
  });

  // ---------- nastavení ----------
  var dlg = document.getElementById("settings"), resetArmed = false;
  function $(id) { return document.getElementById(id); }
  function seg(id, options, current, onPick) {
    $(id).innerHTML = options.map(function (o) {
      return '<button type="button" data-v="' + esc(o[0]) + '" aria-pressed="' + (String(o[0]) === String(current)) + '">' + esc(o[1]) + "</button>";
    }).join("");
    $(id).onclick = function (e) {
      var b = e.target.closest("button");
      if (b) { onPick(b.dataset.v); save(); fillSettings(); render(); }
    };
  }
  function fillSettings() {
    $("s-title").textContent = t("settings");
    $("s-name-label").textContent = t("sName");
    $("s-lang-label").textContent = t("sLang");
    $("s-case-label").textContent = t("sCase");
    $("s-sound-label").textContent = t("sSound");
    $("s-method").textContent = t("method");
    $("s-method-text").textContent = t("methodText");
    $("s-close").textContent = t("close");
    $("s-reset").textContent = t(resetArmed ? "sResetSure" : "sReset");
    seg("s-lang", Object.keys(window.CONTENT).map(function (c) { return [c, window.CONTENT[c].label]; }), store.lang, function (v) {
      store.lang = v;
      $("s-route").value = (store.route && store.route[store.lang]) || "";
      if (S.view === "play" || S.view === "win") S.view = "map";
    });
    seg("s-case", [["1", t("sCaseUp")], ["0", t("sCaseLow")]], store.caps ? "1" : "0", function (v) { store.caps = v === "1"; });
    seg("s-sound", [["1", t("on")], ["0", t("off")]], store.sound ? "1" : "0", function (v) { store.sound = v === "1"; });
    var sc = school();
    $("s-school-field").hidden = !sc;
    if (sc) {
      $("s-school-label").textContent = t("sSchool");
      $("s-school-help").textContent = t("sSchoolHelp");
      seg("s-school", sc.order.map(function (l) { return [l, l.toLocaleUpperCase(store.lang)]; }).concat([["all", t("sSchoolAll")]]),
        schoolUpTo(), function (v) { store.school = store.school || {}; store.school[store.lang] = v; });
    }
    $("s-route-label").textContent = t("sRoute");
    $("s-route-help").textContent = t("sRouteHelp");
    $("s-route").placeholder = t("routeDefault");
    $("s-reward-label").textContent = t("sReward");
    $("s-reward-help").textContent = t("sRewardHelp");
    $("s-prize-label").textContent = t("sPrize");
    $("s-prize").placeholder = t("prizeDefault");
    $("s-goal-label").textContent = t("sGoal");
    $("s-per-label").textContent = t("sPer");
    $("s-reward-more").hidden = !R.on;
    seg("s-reward", [["1", t("on")], ["0", t("off")]], R.on ? "1" : "0", function (v) {
      R.on = v === "1";
      // Prvý kúsok zadarmo: po prvom zapnutí je nálepka hneď trochu nakreslená.
      if (R.on && !R.started) { R.started = true; if (!R.stickers && !R.partial && R.per > 1) R.partial = 1; }
    });
    seg("s-goal", [["5", "5"], ["10", "10"], ["15", "15"]], String(R.goal), function (v) { R.goal = +v; });
    seg("s-per", [["1", "1"], ["3", "3"], ["5", "5"], ["10", "10"]], String(R.per), function (v) { R.per = +v; if (R.partial >= R.per) R.partial = R.per - 1; });
  }
  function openSettings() {
    resetArmed = false;
    $("s-name").value = store.name;
    $("s-prize").value = R.prize;
    $("s-route").value = (store.route && store.route[store.lang]) || "";
    fillSettings();
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }
  $("s-prize").addEventListener("input", function () {
    R.prize = this.value.trim(); save(); render();
  });
  $("s-route").addEventListener("input", function () {
    store.route = store.route || {}; store.route[store.lang] = this.value.trim(); save(); render();
  });
  $("s-name").addEventListener("input", function () {
    if (!this.value.trim()) return; // prázdne pole ponechá doterajšie meno
    store.name = this.value.trim(); save(); render();
  });
  $("s-reset").addEventListener("click", function () {
    if (!resetArmed) { resetArmed = true; this.textContent = t("sResetSure"); return; }
    store.progress = {}; save(); resetArmed = false;
    this.textContent = t("sResetDone");
    if (S.view !== "home") S.view = "map";
    render();
  });

  if (isNew) S.view = "welcome";
  render();
})();
