// ==UserScript==
// @name         QX Button
// @namespace    qxbutton
// @version      1.0
// @description  Floating QX prediction button on the Quotex trade page. Read-only candle analysis, CALL/PUT on screen.
// @match        https://qxbroker.com/*
// @match        https://*.qxbroker.com/*
// @match        https://market-qx.info/*
// @match        https://*.market-qx.info/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
// QX BUTTON v1.0 — floating prediction button for the Quotex trade page.
// QX BUTTON v1.1 — floating prediction button for the Quotex trade page.
// Works in Chrome (bookmarklet) and any browser. Self-contained:
// no external code, no data leaves the page. It opens a READ-ONLY
// demo websocket with your own session, loads candle history,
// analyzes it on your phone, and shows CALL/PUT on screen.
// It never places trades and never sends your token anywhere.
(function () {
  "use strict";
  try { main(); } catch (e) { alert("QX error: " + e.message); }
  function main() {
  if (window.__qxBtn) { window.__qxBtn.toggle(); return; }

  var PAIRS = ["EURUSD_otc","GBPUSD_otc","USDJPY_otc","AUDUSD_otc","USDCAD_otc",
    "USDCHF_otc","EURGBP_otc","EURJPY_otc","GBPJPY_otc","EURCHF_otc","EURAUD_otc",
    "EURCAD_otc","AUDCAD_otc","AUDCHF_otc","AUDJPY_otc","CADJPY_otc","CHFJPY_otc",
    "GBPAUD_otc","GBPCAD_otc","GBPCHF_otc","USDBDT_otc","USDINR_otc","USDPKR_otc",
    "USDNGN_otc","USDMXN_otc","USDARS_otc",
    "EURUSD","GBPUSD","USDJPY","AUDUSD","USDCAD","USDCHF","EURGBP","EURJPY",
    "GBPJPY","EURAUD","EURCAD","EURCHF","AUDCAD","AUDCHF","AUDJPY","CADJPY",
    "CHFJPY","GBPAUD","GBPCAD","GBPCHF"];
  function label(a) {
    var otc = /_otc$/.test(a), p = a.replace("_otc", "");
    return p.slice(0, 3) + "/" + p.slice(3) + (otc ? " OTC" : " REAL");
  }

  // ---------- analysis (same spirit as the QX bot) ----------
  function ema(vals, n) {
    var k = 2 / (n + 1), e = vals[0];
    for (var i = 1; i < vals.length; i++) e = vals[i] * k + e * (1 - k);
    return e;
  }
  function rsi(closes, n) {
    if (closes.length < n + 1) return 50;
    var g = 0, l = 0;
    for (var i = closes.length - n; i < closes.length; i++) {
      var d = closes[i] - closes[i - 1];
      if (d > 0) g += d; else l -= d;
    }
    if (l === 0) return 100;
    return 100 - 100 / (1 + g / l);
  }
  function analyze(candles) {
    // candles: [[t,o,c,h,l],...] sorted by t, closed M1 only
    var closes = candles.map(function (c) { return c[2]; });
    if (closes.length < 30) return null;
    var price = closes[closes.length - 1];
    var e9 = ema(closes, 9), e21 = ema(closes, 21), r = rsi(closes, 14);
    var mom = price - closes[closes.length - 6];
    var score = 0, why = [];
    if (e9 > e21) { score += 2; why.push("EMA up"); } else { score -= 2; why.push("EMA down"); }
    if (price > e21) score += 1; else score -= 1;
    if (mom > 0) { score += 2; why.push("momentum up"); }
    else if (mom < 0) { score -= 2; why.push("momentum down"); }
    if (r > 55 && r < 72) { score += 1; why.push("RSI " + Math.round(r)); }
    else if (r < 45 && r > 28) { score -= 1; why.push("RSI " + Math.round(r)); }
    var streak = 0;
    for (var i = candles.length - 1; i >= 0; i--) {
      var up = candles[i][2] > candles[i][1], dn = candles[i][2] < candles[i][1];
      if (i === candles.length - 1) { if (!up && !dn) break; streak = up ? 1 : -1; }
      else if ((streak > 0 && up) || (streak < 0 && dn)) streak += streak > 0 ? 1 : -1;
      else break;
    }
    if (streak >= 3) score += 1; else if (streak <= -3) score -= 1;
    var dir = score >= 0 ? "CALL" : "PUT";
    var strength = Math.min(100, Math.round(Math.abs(score) / 7 * 100));
    return { dir: dir, score: score, strength: strength, rsi: Math.round(r),
             why: why.join(" • "), price: price, n: closes.length };
  }

  // ---------- UI ----------
  var css = "position:fixed;z-index:2147483647;font-family:system-ui,sans-serif;";
  var btn = document.createElement("div");
  btn.textContent = "QX";
  btn.style.cssText = css + "right:14px;bottom:110px;width:56px;height:56px;" +
    "border-radius:50%;background:linear-gradient(145deg,#1a1a1a,#3a2c00);" +
    "color:#ffd54a;border:2px solid #ffd54a;font-weight:900;font-size:20px;" +
    "display:flex;align-items:center;justify-content:center;cursor:pointer;" +
    "box-shadow:0 4px 16px rgba(0,0,0,.6);user-select:none;-webkit-user-select:none;touch-action:none";
  var panel = document.createElement("div");
  panel.style.cssText = css + "right:14px;bottom:176px;width:240px;display:none;" +
    "background:rgba(12,12,14,.96);color:#fff;border:1px solid #ffd54a;" +
    "border-radius:14px;padding:12px;box-shadow:0 8px 28px rgba(0,0,0,.7)";
  var sel = document.createElement("select");
  sel.style.cssText = "width:100%;padding:9px;border-radius:8px;background:#1c1c20;" +
    "color:#ffd54a;border:1px solid #555;font-weight:700;font-size:15px";
  PAIRS.forEach(function (a) {
    var o = document.createElement("option"); o.value = a; o.textContent = label(a);
    sel.appendChild(o);
  });
  // preselect pair found in URL/title, else EUR/USD OTC
  var hay = (location.href + " " + document.title).toUpperCase().replace(/[^A-Z]/g, "");
  for (var i = 0; i < PAIRS.length; i++) {
    if (hay.indexOf(PAIRS[i].replace("_otc", "")) >= 0) { sel.value = PAIRS[i]; break; }
  }
  var scan = document.createElement("button");
  scan.textContent = "🔍 SCAN MARKET";
  scan.style.cssText = "width:100%;margin-top:10px;padding:12px;border:0;border-radius:10px;" +
    "background:linear-gradient(90deg,#b8860b,#ffd54a);color:#111;font-weight:900;font-size:16px;cursor:pointer";
  var out = document.createElement("div");
  out.style.cssText = "margin-top:10px;text-align:center;min-height:44px;font-size:14px;line-height:1.45";
  out.innerHTML = "Pair select করে SCAN চাপো";
  var foot = document.createElement("div");
  foot.style.cssText = "margin-top:8px;font-size:10px;color:#999;text-align:center";
  foot.textContent = "QX prediction — guarantee না, নিজের risk-এ trade করুন";
  panel.appendChild(sel); panel.appendChild(scan);
  panel.appendChild(out); panel.appendChild(foot);
  document.body.appendChild(btn); document.body.appendChild(panel);

  var open = false;
  function toggle() { open = !open; panel.style.display = open ? "block" : "none"; }
  // drag + tap (tap = toggle, drag = move)
  var drag = null;
  btn.addEventListener("pointerdown", function (e) {
    drag = { x: e.clientX, y: e.clientY, r: parseInt(btn.style.right), b: parseInt(btn.style.bottom), moved: false };
    btn.setPointerCapture(e.pointerId);
  });
  btn.addEventListener("pointermove", function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 8) drag.moved = true;
    if (drag.moved) {
      btn.style.right = Math.max(0, drag.r - dx) + "px";
      btn.style.bottom = Math.max(0, drag.b - dy) + "px";
      panel.style.right = btn.style.right;
      panel.style.bottom = (parseInt(btn.style.bottom) + 66) + "px";
    }
  });
  btn.addEventListener("pointerup", function () {
    if (drag && !drag.moved) toggle();
    drag = null;
  });
  window.__qxBtn = { toggle: toggle };

  // ---------- scan: own read-only demo socket ----------
  var busy = false;
  scan.onclick = function () {
    if (busy) return;
    var token = (window.settings && window.settings.token) || null;
    if (!token) {
      out.innerHTML = "⚠️ Session পাইনি।<br>আগে Quotex-এ login করে<br>trade page খোলো।";
      return;
    }
    busy = true;
    var asset = sel.value;
    var steps = ["Live feed-এ connect হচ্ছে", "Candle history load হচ্ছে",
                 "Trend analyze হচ্ছে", "Signal তৈরি হচ্ছে"];
    out.innerHTML =
      "<div style='background:#031207;border:1px solid #1f7a3d;border-radius:10px;" +
      "padding:10px;text-align:left;font-family:monospace;color:#39ff7a'>" +
      "<div style='font-weight:900;letter-spacing:1px'>QX CANDLE TRACKER</div>" +
      "<div style='font-size:11px;color:#1f9d55'>MARKET ANALYSIS • " + label(asset) + "</div>" +
      "<div style='height:8px;background:#0a2a12;border-radius:4px;margin:8px 0;overflow:hidden'>" +
      "<div id='qxbar' style='height:100%;width:0%;background:#39ff7a;transition:width .3s'></div></div>" +
      "<div id='qxpct' style='font-size:12px'>0%</div>" +
      "<div id='qxsteps' style='font-size:12px;margin-top:4px'></div></div>";
    var pct = 0;
    var pctTimer = setInterval(function () {
      pct = Math.min(92, pct + Math.random() * 14);
      var bar = document.getElementById("qxbar"), pc = document.getElementById("qxpct"),
          st = document.getElementById("qxsteps");
      if (!bar) { clearInterval(pctTimer); return; }
      bar.style.width = pct + "%";
      pc.textContent = Math.floor(pct) + "%";
      var n = Math.min(steps.length, Math.floor(pct / 26) + 1);
      st.innerHTML = steps.slice(0, n).map(function (s, i) {
        return (i < n - 1 ? "✓ " : "▸ ") + s;
      }).join("<br>");
    }, 450);
    var candles = {}, got = false, done = false;
    var ws;
    try { ws = new WebSocket("wss://ws2.qxbroker.com/socket.io/?EIO=3&transport=websocket"); }
    catch (e) { fail("Connection হয়নি"); return; }
    var timer = setTimeout(function () { finish(); }, 9000);
    function fail(msg) {
      if (done) return; done = true; busy = false;
      clearTimeout(timer); clearInterval(pctTimer);
      try { ws.close(); } catch (e) {}
      out.innerHTML = "⚠️ " + msg + "<br>আবার SCAN চাপো।";
    }
    function finish() {
      if (done) return; done = true; busy = false;
      clearTimeout(timer); clearInterval(pctTimer);
      try { ws.close(); } catch (e) {}
      var nowMin = Math.floor(Date.now() / 1000 / 60) * 60;
      var arr = Object.keys(candles).map(Number).sort(function (a, b) { return a - b; })
        .filter(function (t) { return t < nowMin; })
        .map(function (t) { return candles[t]; });
      var res = analyze(arr);
      if (!res) { out.innerHTML = "⚠️ Data কম এসেছে।<br>আবার SCAN চাপো।"; return; }
      var entry = new Date((nowMin + 60) * 1000);
      var hh = ("0" + entry.getHours()).slice(-2), mm = ("0" + entry.getMinutes()).slice(-2);
      var up = res.dir === "CALL";
      var weak = Math.abs(res.score) <= 1;
      out.innerHTML =
        "<div style='background:#031207;border:1px solid #1f7a3d;border-radius:10px;padding:10px'>" +
        "<div style='font-family:monospace;font-size:11px;color:#1f9d55;letter-spacing:2px'>NEXT SIGNAL • LOCKED</div>" +
        "<div style='font-size:15px;color:#ffd54a;font-weight:700;margin-top:4px'>" + label(asset) + "</div>" +
        "<div style='font-size:36px;font-weight:900;color:" + (up ? "#2ecc71" : "#ff4757") + "'>" +
          (up ? "⬆️ CALL" : "⬇️ PUT") + "</div>" +
        "<div>Strength: <b>" + res.strength + "%</b> • Entry: <b>" + hh + ":" + mm + "</b> (1 min)</div>" +
        "<div style='color:#bbb;font-size:12px'>" + res.why + "</div>" +
        (weak ? "<div style='color:#ffb020;font-weight:700'>⚠️ দুর্বল signal — market choppy</div>" : "") +
        "</div>";
    }
    function putCandle(t, o, c, h, l) {
      t = Math.floor(t / 60) * 60;
      candles[t] = [t, o, c, h, l];
      got = true;
    }
    function scanPayload(p) {
      if (Array.isArray(p)) {
        if (p.length && Array.isArray(p[0]) && p[0].length >= 5 &&
            typeof p[0][0] === "number") {
          p.forEach(function (c) {
            if (Array.isArray(c) && c.length >= 5) putCandle(c[0], c[1], c[2], c[3], c[4]);
          });
          return;
        }
        p.forEach(scanPayload);
        return;
      }
      if (p && typeof p === "object") {
        var arr = p.candles || p.data;
        if (Array.isArray(arr)) scanPayload(arr);
        for (var k in p) if (k !== "candles" && k !== "data") scanPayload(p[k]);
      }
    }
    ws.onmessage = function (ev) {
      var msg = String(ev.data);
      if (msg === "2") { try { ws.send("3"); } catch (e) {} return; }
      if (msg[0] === "0") { try { ws.send("40"); } catch (e) {} return; }
      if (msg.slice(0, 2) !== "42") return;
      var parsed = null;
      try { parsed = JSON.parse(msg.slice(2)); } catch (e) { return; }
      if (!Array.isArray(parsed)) return;
      var evn = parsed[0];
      if (evn === "history/list/v2" || evn === "candles" || evn === "history") {
        scanPayload(parsed.slice(1));
        if (got) setTimeout(finish, 600);
      }
    };
    ws.onerror = function () { fail("Connection error"); };
    ws.onclose = function () { if (!done && got) finish(); else if (!done) fail("Connection বন্ধ হয়ে গেছে"); };
    var authTimer = setInterval(function () {
      if (ws.readyState === 1) {
        clearInterval(authTimer);
        try {
          ws.send('42["authorization",' + JSON.stringify(
            { session: token, isDemo: 1, tournamentId: 0 }) + "]");
          setTimeout(function () {
            if (ws.readyState !== 1) return;
            try {
              ws.send('42["instruments/update",' + JSON.stringify(
                { asset: asset, period: 60 }) + "]");
              ws.send('42["history/load",' + JSON.stringify({
                asset: asset, index: 1, time: Math.floor(Date.now() / 1000),
                offset: 14400, period: 60 }) + "]");
            } catch (e) {}
          }, 700);
        } catch (e) {}
      } else if (ws.readyState > 1) clearInterval(authTimer);
    }, 300);
  };
  }
})();
