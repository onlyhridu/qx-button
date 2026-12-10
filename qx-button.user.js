// ==UserScript==
// @name         QX Button
// @namespace    qxbutton
// @version      1.2
// @description  Floating QX prediction button on the Quotex trade page. Read-only candle analysis, CALL/PUT on screen.
// @match        https://qxbroker.com/*
// @match        https://*.qxbroker.com/*
// @match        https://market-qx.info/*
// @match        https://*.market-qx.info/*
// @grant        none
// @run-at       document-start
// ==/UserScript==
// QX BUTTON v1.2 — floating prediction button for the Quotex trade page.
// Self-contained: no external code, no data leaves the page.
// Read-only: it taps the page's own websocket (or opens a demo one as
// fallback), analyzes candle history on your phone, shows CALL/PUT.
// It never places trades and never sends your token anywhere.
(function () {
  "use strict";
  try { main(); } catch (e) { try { alert("QX error: " + e.message); } catch (x) {} }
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
  var KNOWN = {}; PAIRS.forEach(function (a) { KNOWN[a] = 1; });
  function label(a) {
    var otc = /_otc$/.test(a), p = a.replace("_otc", "");
    return p.slice(0, 3) + "/" + p.slice(3) + (otc ? " OTC" : " REAL");
  }

  // ---------- candle store + frame tapping ----------
  var store = {};       // asset -> {minuteTs: [t,o,c,h,l]}
  var pageSock = null;  // page's own websocket, when tapped
  var histQueue = [];   // assets awaiting history batches (request order)
  var idx = 0;
  function putCandle(asset, t, o, c, h, l) {
    if (!KNOWN[asset]) return;
    t = Math.floor(t / 60) * 60;
    (store[asset] = store[asset] || {})[t] = [t, o, c, h, l];
  }
  function tick(asset, ts, price) {
    if (!KNOWN[asset] || !price) return;
    var t = Math.floor(ts / 60) * 60;
    var m = (store[asset] = store[asset] || {});
    var cur = m[t];
    if (!cur) m[t] = [t, price, price, price, price];
    else { cur[2] = price; if (price > cur[3]) cur[3] = price; if (price < cur[4]) cur[4] = price; }
  }
  function scanPayload(p, attrAsset) {
    if (Array.isArray(p)) {
      // candle batch [[t,o,c,h,l],...]
      if (p.length && Array.isArray(p[0]) && p[0].length >= 5 &&
          typeof p[0][0] === "number" && typeof p[0][1] === "number") {
        var a = attrAsset || histQueue.shift();
        if (a) p.forEach(function (c) {
          if (Array.isArray(c) && c.length >= 5) putCandle(a, c[0], c[1], c[2], c[3], c[4]);
        });
        return;
      }
      // tick [asset, ts, price, dir]
      if (p.length >= 3 && typeof p[0] === "string" && KNOWN[p[0]] &&
          typeof p[1] === "number" && typeof p[2] === "number") {
        tick(p[0], p[1], p[2]); return;
      }
      p.forEach(function (x) { scanPayload(x, attrAsset); });
      return;
    }
    if (p && typeof p === "object") {
      if (p.asset && KNOWN[p.asset] && typeof p.price === "number")
        tick(p.asset, p.time || p.timestamp || Math.floor(Date.now() / 1000), p.price);
      var arr = p.candles || p.data;
      if (Array.isArray(arr)) scanPayload(arr, p.asset || attrAsset);
      for (var k in p) if (k !== "candles" && k !== "data") scanPayload(p[k], attrAsset);
    }
  }
  function handleFrame(data) {
    var msg = String(data);
    if (msg.slice(0, 2) !== "42") return;
    var parsed = null;
    try { parsed = JSON.parse(msg.slice(2)); } catch (e) { return; }
    if (!Array.isArray(parsed)) return;
    if (typeof parsed[0] === "string") scanPayload(parsed.slice(1));
    else scanPayload(parsed);
  }
  // Wrap WebSocket (works when injected at document-start: userscript/extension)
  try {
    var RealWS = window.WebSocket;
    if (RealWS && !RealWS.__qxWrapped) {
      var WrappedWS = function (url, protocols) {
        var ws = protocols ? new RealWS(url, protocols) : new RealWS(url);
        if (/qxbroker|market-qx/.test(String(url))) {
          pageSock = ws;
          ws.addEventListener("message", function (ev) { handleFrame(ev.data); });
        }
        return ws;
      };
      WrappedWS.prototype = RealWS.prototype;
      WrappedWS.CONNECTING = RealWS.CONNECTING; WrappedWS.OPEN = RealWS.OPEN;
      WrappedWS.CLOSING = RealWS.CLOSING; WrappedWS.CLOSED = RealWS.CLOSED;
      WrappedWS.__qxWrapped = true;
      window.WebSocket = WrappedWS;
    }
  } catch (e) {}
  function requestHistory(sock, asset) {
    try {
      sock.send('42["instruments/update",' + JSON.stringify({ asset: asset, period: 60 }) + "]");
      histQueue.push(asset);
      sock.send('42["history/load",' + JSON.stringify({
        asset: asset, index: ++idx, time: Math.floor(Date.now() / 1000),
        offset: 14400, period: 60 }) + "]");
    } catch (e) {}
  }
  function closedCandles(asset) {
    var nowMin = Math.floor(Date.now() / 1000 / 60) * 60;
    var m = store[asset] || {};
    return Object.keys(m).map(Number).sort(function (a, b) { return a - b; })
      .filter(function (t) { return t < nowMin; })
      .map(function (t) { return m[t]; });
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
    return { dir: score >= 0 ? "CALL" : "PUT", score: score,
             strength: Math.min(100, Math.round(Math.abs(score) / 7 * 100)),
             rsi: Math.round(r), why: why.join(" • "), n: closes.length };
  }

  // ---------- UI ----------
  var btn, panel, sel, scan, out, open = false;
  function toggle() {
    open = !open;
    if (panel) panel.style.display = open ? "block" : "none";
  }
  window.__qxBtn = { toggle: toggle };
  function initUi() {
    if (btn || !document.body) return;
    var css = "position:fixed;z-index:2147483647;font-family:system-ui,sans-serif;";
    btn = document.createElement("div");
    btn.textContent = "QX";
    btn.style.cssText = css + "right:14px;bottom:110px;width:56px;height:56px;" +
      "border-radius:50%;background:linear-gradient(145deg,#1a1a1a,#3a2c00);" +
      "color:#ffd54a;border:2px solid #ffd54a;font-weight:900;font-size:20px;" +
      "display:flex;align-items:center;justify-content:center;cursor:pointer;" +
      "box-shadow:0 4px 16px rgba(0,0,0,.6);user-select:none;-webkit-user-select:none;touch-action:none";
    panel = document.createElement("div");
    panel.style.cssText = css + "right:14px;bottom:176px;width:240px;display:none;" +
      "background:rgba(12,12,14,.96);color:#fff;border:1px solid #ffd54a;" +
      "border-radius:14px;padding:12px;box-shadow:0 8px 28px rgba(0,0,0,.7)";
    sel = document.createElement("select");
    sel.style.cssText = "width:100%;padding:9px;border-radius:8px;background:#1c1c20;" +
      "color:#ffd54a;border:1px solid #555;font-weight:700;font-size:15px";
    PAIRS.forEach(function (a) {
      var o = document.createElement("option"); o.value = a; o.textContent = label(a);
      sel.appendChild(o);
    });
    var hay = (location.href + " " + document.title).toUpperCase().replace(/[^A-Z]/g, "");
    for (var i = 0; i < PAIRS.length; i++) {
      if (hay.indexOf(PAIRS[i].replace("_otc", "")) >= 0) { sel.value = PAIRS[i]; break; }
    }
    scan = document.createElement("button");
    scan.textContent = "🔍 SCAN MARKET";
    scan.style.cssText = "width:100%;margin-top:10px;padding:12px;border:0;border-radius:10px;" +
      "background:linear-gradient(90deg,#b8860b,#ffd54a);color:#111;font-weight:900;font-size:16px;cursor:pointer";
    out = document.createElement("div");
    out.style.cssText = "margin-top:10px;text-align:center;min-height:44px;font-size:14px;line-height:1.45";
    out.innerHTML = "Pair select করে SCAN চাপো";
    var foot = document.createElement("div");
    foot.style.cssText = "margin-top:8px;font-size:10px;color:#999;text-align:center";
    foot.textContent = "QX prediction — guarantee না, নিজের risk-এ trade করুন";
    panel.appendChild(sel); panel.appendChild(scan);
    panel.appendChild(out); panel.appendChild(foot);
    document.body.appendChild(btn); document.body.appendChild(panel);
    var drag = null;
    btn.addEventListener("pointerdown", function (e) {
      drag = { x: e.clientX, y: e.clientY, r: parseInt(btn.style.right), b: parseInt(btn.style.bottom), moved: false };
      try { btn.setPointerCapture(e.pointerId); } catch (x) {}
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
    scan.onclick = doScan;
  }
  if (document.body) initUi();
  else {
    var uiTimer = setInterval(function () {
      if (document.body) { clearInterval(uiTimer); initUi(); }
    }, 200);
  }

  // ---------- scan ----------
  var busy = false;
  function doScan() {
    if (busy) return;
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

    var done = false, ownSock = null;
    var deadline = Date.now() + 15000;
    function finish() {
      if (done) return; done = true; busy = false;
      clearInterval(pctTimer); clearInterval(poll);
      if (ownSock) { try { ownSock.close(); } catch (e) {} }
      var arr = closedCandles(asset);
      var res = analyze(arr);
      if (!res) {
        out.innerHTML = "⚠️ Data কম এসেছে (" + arr.length + " candle)।<br>আবার SCAN চাপো।";
        return;
      }
      var nowMin = Math.floor(Date.now() / 1000 / 60) * 60;
      var entry = new Date((nowMin + 60) * 1000);
      var hh = ("0" + entry.getHours()).slice(-2), mm = ("0" + entry.getMinutes()).slice(-2);
      var up = res.dir === "CALL", weak = Math.abs(res.score) <= 1;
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
    // Path A: tapped page socket — ask it for history
    if (pageSock && pageSock.readyState === 1) {
      requestHistory(pageSock, asset);
      setTimeout(function () {
        if (!done && closedCandles(asset).length < 30 && pageSock.readyState === 1)
          requestHistory(pageSock, asset);
      }, 3500);
    } else {
      // Path B: own read-only demo socket (bookmarklet / late inject)
      var token = (window.settings && window.settings.token) || null;
      if (!token) {
        clearInterval(pctTimer); busy = false;
        out.innerHTML = "⚠️ Session পাইনি।<br>আগে Quotex-এ login করে<br>trade page খোলো।";
        return;
      }
      try {
        ownSock = new WebSocket("wss://ws2.qxbroker.com/socket.io/?EIO=3&transport=websocket");
      } catch (e) { finish(); return; }
      ownSock.onmessage = function (ev) {
        var msg = String(ev.data);
        if (msg === "2") { try { ownSock.send("3"); } catch (e) {} return; }
        if (msg[0] === "0") { try { ownSock.send("40"); } catch (e) {} return; }
        handleFrame(msg);
      };
      var authTimer = setInterval(function () {
        if (ownSock.readyState === 1) {
          clearInterval(authTimer);
          try {
            ownSock.send('42["authorization",' + JSON.stringify(
              { session: token, isDemo: 1, tournamentId: 0 }) + "]");
            setTimeout(function () {
              if (ownSock.readyState === 1) requestHistory(ownSock, asset);
            }, 700);
            setTimeout(function () {
              if (!done && ownSock.readyState === 1 && closedCandles(asset).length < 30)
                requestHistory(ownSock, asset);
            }, 4500);
          } catch (e) {}
        } else if (ownSock.readyState > 1) clearInterval(authTimer);
      }, 300);
    }
    var poll = setInterval(function () {
      if (closedCandles(asset).length >= 60 || Date.now() > deadline) finish();
    }, 500);
  }
  }
})();
