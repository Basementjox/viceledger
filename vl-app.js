/* Vice Ledger app helpers v10: 18+ gate, Big Man labels/quotes, #vl1 crew share links, canvas split receipts, VLBK1 WebCrypto backups, offline SW. Zero tracking. */
(function () {
  "use strict";

  var d = document.documentElement;
  var AGE_KEY = "vice_ledger_age_v1";
  var QUOTE_KEY = "vice_ledger_quote_v1";
  var SHARE_PREFIX = "#vl1.";
  var MAX_SHARE_URL = 7800;
  var MAX_INFLATE_BYTES = 65536;
  var suppressHashEvent = false;

  function $(id) { return document.getElementById(id); }
  function store(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  function showBox(elNode, msg, isErr) {
    if (!elNode) return;
    elNode.textContent = msg;
    elNode.classList.remove("hide");
    elNode.classList.toggle("err", Boolean(isErr));
  }

  /* ---------- Big Man labels & quotes (no em dashes) ---------- */
  var swaps = Array.prototype.slice.call(document.querySelectorAll("[data-bm]"));
  swaps.forEach(function (n) { n.setAttribute("data-norm", n.textContent); });
  function applyLabels() {
    var bm = d.getAttribute("data-theme") === "bigman";
    swaps.forEach(function (n) {
      n.textContent = bm ? n.getAttribute("data-bm") : n.getAttribute("data-norm");
    });
  }

  var QUOTES = [
    "Aye, keep your money where you can see it.",
    "Every dollar has a story. Make sure you're the one telling it, aye.",
    "The quiet ones always ken the count.",
    "Big moves start with wee sums.",
    "Trust is earned. Receipts are kept, aye.",
    "If a deal sounds too good, you cannae trust it - it's a dodgy site."
  ];
  var lastQ = Number(read(QUOTE_KEY));
  var qi = Math.floor(Math.random() * QUOTES.length);
  if (QUOTES.length > 1 && qi === lastQ) qi = (qi + 1) % QUOTES.length;
  store(QUOTE_KEY, String(qi));
  var qEl = $("bmQuote");
  if (qEl) qEl.textContent = "\u201C" + QUOTES[qi] + "\u201D";

  applyLabels();
  new MutationObserver(applyLabels).observe(d, { attributes: true, attributeFilter: ["data-theme"] });

  /* ---------- 18+ gate ---------- */
  var gate = $("ageGate"), wrap = document.querySelector(".wrap"), lastFocus = null;
  function gateFocusables() {
    return Array.prototype.filter.call(gate.querySelectorAll("button, a[href]"), function (n) {
      return !n.closest("[hidden]");
    });
  }
  function openGate() {
    d.classList.add("vl-gate");
    if (wrap) wrap.setAttribute("inert", "");
    var f = gateFocusables();
    if (f[0]) f[0].focus();
  }
  function closeGate() {
    d.classList.remove("vl-gate");
    if (wrap) wrap.removeAttribute("inert");
    var h = document.querySelector("h1");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
    else if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
  }
  if (gate) {
    gate.addEventListener("keydown", function (e) {
      if (!d.classList.contains("vl-gate") || e.key !== "Tab") return;
      var f = gateFocusables();
      if (!f.length) return;
      var first = f[0], lastEl = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
    });
    document.addEventListener("focusin", function (e) {
      if (d.classList.contains("vl-gate") && !gate.contains(e.target)) {
        var f = gateFocusables();
        if (f[0]) f[0].focus();
      }
    });
    $("ageYes").addEventListener("click", function () { store(AGE_KEY, "18plus"); closeGate(); });
    $("ageNo").addEventListener("click", function () {
      $("ageAsk").hidden = true;
      $("ageUnder").hidden = false;
      gate.setAttribute("aria-labelledby", "ageUnderTitle");
      $("ageUnderTitle").focus();
    });
    $("ageBack").addEventListener("click", function () {
      $("ageUnder").hidden = true;
      $("ageAsk").hidden = false;
      gate.setAttribute("aria-labelledby", "ageTitle");
      $("ageNo").focus();
    });
    if (d.classList.contains("vl-gate")) openGate();
  }

  /* ---------- Base64url + RFC 1950 Deflate / Inflate (with built-in fallback) ---------- */
  function toBase64Url(bytes) {
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function fromBase64Url(str) {
    if (typeof str !== "string" || !str.length || /[^A-Za-z0-9\-_]/.test(str)) {
      throw new Error("bad_b64");
    }
    var b64 = str.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function adler32(buf) {
    var a = 1, b = 0;
    for (var i = 0; i < buf.length; i++) {
      a = (a + buf[i]) % 65521;
      b = (b + a) % 65521;
    }
    return ((b << 16) | a) >>> 0;
  }

  // Built-in RFC 1950 zlib framing fallback if CompressionStream is unavailable.
  function zlibDeflateFallback(raw) {
    var blocks = [];
    var pos = 0;
    var total = raw.length;
    if (total === 0) {
      blocks.push(new Uint8Array([1, 0, 0, 255, 255]));
    } else {
      while (pos < total) {
        var len = Math.min(65535, total - pos);
        var last = (pos + len >= total) ? 1 : 0;
        var nlen = (~len) & 0xffff;
        var hdr = new Uint8Array(5 + len);
        hdr[0] = last;
        hdr[1] = len & 0xff;
        hdr[2] = (len >>> 8) & 0xff;
        hdr[3] = nlen & 0xff;
        hdr[4] = (nlen >>> 8) & 0xff;
        hdr.set(raw.subarray(pos, pos + len), 5);
        blocks.push(hdr);
        pos += len;
      }
    }
    var bodyLen = blocks.reduce(function (s, b) { return s + b.length; }, 0);
    var out = new Uint8Array(2 + bodyLen + 4);
    out[0] = 0x78;
    out[1] = 0x01;
    var off = 2;
    blocks.forEach(function (b) { out.set(b, off); off += b.length; });
    var sum = adler32(raw);
    out[off] = (sum >>> 24) & 0xff;
    out[off + 1] = (sum >>> 16) & 0xff;
    out[off + 2] = (sum >>> 8) & 0xff;
    out[off + 3] = sum & 0xff;
    return out;
  }

  // Built-in RFC 1950 / RFC 1951 inflator (supports stored, fixed, and dynamic Huffman blocks).
  var LEN_BASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
  var LEN_EXTRA = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
  var DIST_BASE = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
  var DIST_EXTRA = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
  var CL_ORDER = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];

  function buildHuff(lengths) {
    var maxLen = 0;
    var blCount = new Int32Array(16);
    for (var i = 0; i < lengths.length; i++) {
      var l = lengths[i];
      if (l > 0) {
        blCount[l]++;
        if (l > maxLen) maxLen = l;
      }
    }
    if (maxLen === 0) return { max: 1, tab: new Int32Array([-1, -1]) };
    var nextCode = new Int32Array(16);
    var code = 0;
    for (var b = 1; b <= 15; b++) {
      code = (code + blCount[b - 1]) << 1;
      nextCode[b] = code;
    }
    var size = 1 << maxLen;
    var tab = new Int32Array(size);
    tab.fill(-1);
    for (var sym = 0; sym < lengths.length; sym++) {
      var len = lengths[sym];
      if (!len) continue;
      var c = nextCode[len]++;
      var rev = 0;
      for (var k = 0; k < len; k++) rev = (rev << 1) | ((c >>> k) & 1);
      var packed = (sym << 4) | len;
      for (var fill = rev; fill < size; fill += (1 << len)) tab[fill] = packed;
    }
    return { max: maxLen, tab: tab };
  }

  function zlibInflateFallback(bytes, maxOut) {
    if (!bytes || bytes.length < 6) throw new Error("short_zlib");
    var cmf = bytes[0], flg = bytes[1];
    if ((cmf & 0x0f) !== 8 || (cmf >>> 4) > 7 || (((cmf << 8) | flg) % 31) !== 0 || (flg & 0x20)) {
      throw new Error("bad_zlib_hdr");
    }
    var endPos = bytes.length - 4;
    var pos = 2, bitBuf = 0, bitCnt = 0;
    var out = [];

    function bits(n) {
      while (bitCnt < n) {
        if (pos >= endPos) throw new Error("eof");
        bitBuf |= bytes[pos++] << bitCnt;
        bitCnt += 8;
      }
      var v = bitBuf & ((1 << n) - 1);
      bitBuf >>>= n;
      bitCnt -= n;
      return v;
    }

    function decodeSym(tree) {
      while (bitCnt < tree.max && pos < endPos) {
        bitBuf |= bytes[pos++] << bitCnt;
        bitCnt += 8;
      }
      var entry = tree.tab[bitBuf & ((1 << tree.max) - 1)];
      if (entry < 0) throw new Error("bad_sym");
      var len = entry & 15;
      if (bitCnt < len) throw new Error("eof_sym");
      bitBuf >>>= len;
      bitCnt -= len;
      return entry >>> 4;
    }

    var bfinal = 0;
    while (!bfinal) {
      bfinal = bits(1);
      var btype = bits(2);
      if (btype === 3) throw new Error("bad_btype");
      if (btype === 0) {
        bitBuf = 0;
        bitCnt = 0;
        if (pos + 4 > endPos) throw new Error("eof_stored");
        var len = bytes[pos] | (bytes[pos + 1] << 8);
        var nlen = bytes[pos + 2] | (bytes[pos + 3] << 8);
        pos += 4;
        if (((len ^ 0xffff) & 0xffff) !== nlen || pos + len > endPos) throw new Error("bad_stored");
        if (out.length + len > maxOut) throw new Error("too_large");
        for (var s = 0; s < len; s++) out.push(bytes[pos++]);
      } else {
        var litTree, distTree;
        if (btype === 1) {
          var fl = new Int32Array(288), fd = new Int32Array(32);
          for (var i = 0; i <= 143; i++) fl[i] = 8;
          for (var j = 144; j <= 255; j++) fl[j] = 9;
          for (var m = 256; m <= 279; m++) fl[m] = 7;
          for (var p = 280; p <= 287; p++) fl[p] = 8;
          for (var r = 0; r < 32; r++) fd[r] = 5;
          litTree = buildHuff(fl);
          distTree = buildHuff(fd);
        } else {
          var hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4;
          var clLens = new Int32Array(19);
          for (var c = 0; c < hclen; c++) clLens[CL_ORDER[c]] = bits(3);
          var clTree = buildHuff(clLens);
          var all = [];
          while (all.length < hlit + hdist) {
            var sym = decodeSym(clTree);
            if (sym < 16) all.push(sym);
            else if (sym === 16) {
              if (!all.length) throw new Error("bad_rep");
              var prev = all[all.length - 1], rep = 3 + bits(2);
              while (rep--) all.push(prev);
            } else if (sym === 17) {
              var z3 = 3 + bits(3);
              while (z3--) all.push(0);
            } else {
              var z7 = 11 + bits(7);
              while (z7--) all.push(0);
            }
          }
          litTree = buildHuff(all.slice(0, hlit));
          distTree = buildHuff(all.slice(hlit, hlit + hdist));
        }

        while (true) {
          var codeSym = decodeSym(litTree);
          if (codeSym === 256) break;
          if (codeSym < 256) {
            if (out.length + 1 > maxOut) throw new Error("too_large");
            out.push(codeSym);
          } else {
            var li = codeSym - 257;
            if (li < 0 || li >= LEN_BASE.length) throw new Error("bad_len");
            var copyLen = LEN_BASE[li] + (LEN_EXTRA[li] ? bits(LEN_EXTRA[li]) : 0);
            var di = decodeSym(distTree);
            if (di < 0 || di >= DIST_BASE.length) throw new Error("bad_dist");
            var dist = DIST_BASE[di] + (DIST_EXTRA[di] ? bits(DIST_EXTRA[di]) : 0);
            if (dist > out.length) throw new Error("dist_oob");
            if (out.length + copyLen > maxOut) throw new Error("too_large");
            for (var cp = 0; cp < copyLen; cp++) out.push(out[out.length - dist]);
          }
        }
      }
    }

    var res = new Uint8Array(out);
    var expected = ((bytes[endPos] << 24) | (bytes[endPos + 1] << 16) | (bytes[endPos + 2] << 8) | bytes[endPos + 3]) >>> 0;
    if (adler32(res) !== expected) throw new Error("bad_adler");
    return res;
  }

  async function compressBytes(raw) {
    if (typeof CompressionStream === "function") {
      try {
        var cs = new CompressionStream("deflate");
        var w = cs.writable.getWriter();
        w.write(raw);
        w.close();
        var buf = await new Response(cs.readable).arrayBuffer();
        return new Uint8Array(buf);
      } catch (e) {}
    }
    return zlibDeflateFallback(raw);
  }

  async function decompressBytes(comp, maxOut) {
    if (comp.length > maxOut) throw new Error("too_large");
    if (typeof DecompressionStream === "function") {
      try {
        var ds = new DecompressionStream("deflate");
        var w = ds.writable.getWriter();
        w.write(comp).catch(function () {});
        w.close().catch(function () {});
        var reader = ds.readable.getReader();
        var chunks = [], total = 0;
        while (true) {
          var step = await reader.read();
          if (step.done) break;
          total += step.value.byteLength;
          if (total > maxOut) { try { reader.cancel(); } catch (e) {} throw new Error("too_large"); }
          chunks.push(step.value);
        }
        var merged = new Uint8Array(total);
        var off = 0;
        chunks.forEach(function (ch) { merged.set(ch, off); off += ch.byteLength; });
        return merged;
      } catch (e) {
        return zlibInflateFallback(comp, maxOut);
      }
    }
    return zlibInflateFallback(comp, maxOut);
  }

  function scrubShareState(st) {
    var clean = JSON.parse(JSON.stringify(st || {}));
    if (clean.inputs && typeof clean.inputs === "object") {
      delete clean.inputs.wlName;
      delete clean.inputs.wlEmail;
    }
    delete clean.passphrase;
    return clean;
  }

  async function encodeShareHash(stateObj, baseHref) {
    var clean = scrubShareState(stateObj);
    var raw = new TextEncoder().encode(JSON.stringify(clean));
    var comp = await compressBytes(raw);
    var hash = SHARE_PREFIX + toBase64Url(comp);
    var base = String(baseHref || (location.origin + location.pathname + location.search)).split("#")[0];
    var url = base + hash;
    if (url.length > MAX_SHARE_URL) {
      return {
        ok: false,
        tooBig: true,
        message: "This ledger is too big to fit in a share link. Export an encrypted backup instead."
      };
    }
    return { ok: true, hash: hash, url: url };
  }

  async function decodeShareHash(hashStr) {
    var h = String(hashStr || "");
    if (h.indexOf("#") !== 0) h = "#" + h;
    if (h.indexOf(SHARE_PREFIX) !== 0) throw new Error("unsupported_version");
    var body = h.slice(SHARE_PREFIX.length);
    if (!body || body.length > MAX_SHARE_URL) throw new Error("bad_len");
    var comp = fromBase64Url(body);
    var raw = await decompressBytes(comp, MAX_INFLATE_BYTES);
    var parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bad_state");
    return scrubShareState(parsed);
  }
var api = window.ViceLedgerData;
  var saveNotice = $("saveNotice");
  var splitNotice = $("splitNotice");
  var topShareNotice = $("topShareNotice");
  var shareBanner = $("shareBanner");
  var shareBannerTitle = $("shareBannerTitle");
  var shareBannerText = $("shareBannerText");
  var shareBannerActs = $("shareBannerActs");
  var hadLocalOnLoad = api ? api.hasLocalLedger() : false;

  function clearUrlHashQuietly() {
    suppressHashEvent = true;
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    setTimeout(function () { suppressHashEvent = false; }, 50);
  }

  async function triggerCrewShare(targetNotice) {
    if (!api) return;
    var res = await encodeShareHash(api.exportShareState());
    if (!res.ok) {
      showBox(targetNotice, res.message, true);
      return;
    }
    suppressHashEvent = true;
    try { history.replaceState(null, "", res.hash); } catch (e) {}
    setTimeout(function () { suppressHashEvent = false; }, 50);

    var copied = false;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { await navigator.clipboard.writeText(res.url); copied = true; } catch (e) {}
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: "Vice Ledger crew link", text: "Read-only Vice Ledger crew haul and split:", url: res.url });
        showBox(targetNotice, "Crew share link ready and shared.", false);
        return;
      } catch (e) {
        if (e && e.name === "AbortError" && copied) {
          showBox(targetNotice, "Crew share link copied to your clipboard.", false);
          return;
        }
      }
    }
    showBox(targetNotice, copied
      ? "Crew share link copied to your clipboard. Nothing was sent to any server."
      : "Crew share link written to the address bar. Copy the URL to share it.", false);
  }

  if ($("shareCrewTopBtn")) $("shareCrewTopBtn").addEventListener("click", function () { triggerCrewShare(topShareNotice); });
  if ($("shareCrewTabBtn")) $("shareCrewTabBtn").addEventListener("click", function () { triggerCrewShare(splitNotice); });
  if ($("shareCrewSaveBtn")) $("shareCrewSaveBtn").addEventListener("click", function () { triggerCrewShare(saveNotice); });

  async function inspectIncomingHash() {
    if (suppressHashEvent || !api) return;
    var h = location.hash || "";
    if (!h || h.indexOf("#vl") !== 0) return;
    try {
      var st = await decodeShareHash(h);
      if (!api.previewSharedState(st)) throw new Error("apply_failed");
      if (shareBanner) {
        shareBanner.classList.remove("hide", "warn");
        shareBannerTitle.textContent = "Shared crew copy (read-only)";
        shareBannerText.textContent = "You are viewing a shared crew ledger link. Your own saved numbers on this device have not been changed.";
        if (shareBannerActs) shareBannerActs.classList.remove("hide");
        if ($("shareAcceptBtn")) $("shareAcceptBtn").classList.remove("hide");
      }
    } catch (e) {
      api.exitSharedPreview();
      if (shareBanner) {
        shareBanner.classList.remove("hide");
        shareBanner.classList.add("warn");
        shareBannerTitle.textContent = "Could not open crew share link";
        shareBannerText.textContent = "That share link is incomplete or damaged, so nothing was loaded. Your saved ledger on this device was not changed.";
        if ($("shareAcceptBtn")) $("shareAcceptBtn").classList.add("hide");
      }
    }
  }

  if ($("shareAcceptBtn")) {
    $("shareAcceptBtn").addEventListener("click", function () {
      if (!api) return;
      if (hadLocalOnLoad || api.hasLocalLedger()) {
        var ok = window.confirm("This device already has saved ledger data. Adding this shared ledger will replace what is saved on this phone. Replace your saved ledger?");
        if (!ok) return;
      }
      if (api.commitSharedState()) {
        hadLocalOnLoad = true;
        if (shareBanner) shareBanner.classList.add("hide");
        clearUrlHashQuietly();
        showBox(topShareNotice, "Shared crew ledger added and saved on this device.", false);
      }
    });
  }

  if ($("shareDismissBtn")) {
    $("shareDismissBtn").addEventListener("click", function () {
      if (api) api.exitSharedPreview();
      if (shareBanner) shareBanner.classList.add("hide");
      clearUrlHashQuietly();
    });
  }

  window.addEventListener("hashchange", inspectIncomingHash);
  inspectIncomingHash();

  /* ---------- Tab 2: Canvas Crew Split Receipt (1200x675 & 1080x1350) ---------- */
  function fmtCash(n) {
    var r = Math.round(n);
    return (r < 0 ? "-" : "") + "$" + Math.abs(r).toLocaleString("en-GB");
  }

  function roundRect(ctx, x, y, w, h, rad) {
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function fitText(ctx, str, maxW) {
    var s = String(str || "");
    if (ctx.measureText(s).width <= maxW) return s;
    while (s.length > 1 && ctx.measureText(s + "...").width > maxW) s = s.slice(0, -1);
    return s + "...";
  }

  function drawReceiptCanvas(sp, sizeMode) {
    var tall = sizeMode === "1080x1350";
    var W = tall ? 1080 : 1200;
    var H = tall ? 1350 : 675;
    var cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    var ctx = cv.getContext("2d");
    var sans = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    var mono = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';
    var dateStr = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date());

    ctx.fillStyle = "#070B12";
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "rgba(122, 248, 238, 0.045)";
    ctx.lineWidth = 1;
    for (var gx = 0; gx < W; gx += 36) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
    for (var gy = 0; gy < H; gy += 36) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }

    var pad = tall ? 44 : 34;
    roundRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 24);
    ctx.fillStyle = "#0D1524";
    ctx.fill();
    ctx.strokeStyle = "rgba(34, 230, 214, 0.5)";
    ctx.lineWidth = 2;
    ctx.stroke();

    var ix = pad + (tall ? 38 : 32);
    var iw = W - ix * 2;

    ctx.fillStyle = "#7AF8EE";
    ctx.font = "700 " + (tall ? "16px " : "13px ") + mono;
    ctx.textBaseline = "top";
    ctx.fillText("SYNDICATE PAYOUT LEDGER", ix, pad + (tall ? 32 : 22));

    ctx.fillStyle = "#ECF4FF";
    ctx.font = "800 " + (tall ? "46px " : "34px ") + sans;
    ctx.fillText("Crew Split Receipt", ix, pad + (tall ? 56 : 42));

    ctx.textAlign = "right";
    ctx.fillStyle = "#ECF4FF";
    ctx.font = "700 " + (tall ? "24px " : "19px ") + mono;
    ctx.fillText(dateStr, ix + iw, pad + (tall ? 36 : 26));
    ctx.fillStyle = "#9FB2CC";
    ctx.font = "600 " + (tall ? "18px " : "14px ") + mono;
    ctx.fillText("Gross " + fmtCash(sp.gross) + " | Dye -" + sp.dyePct + "% | Fence -" + sp.fencePct + "%", ix + iw, pad + (tall ? 72 : 54));
    ctx.textAlign = "left";

    var stats = [
      { lbl: "CLEAN POOL", val: fmtCash(sp.cleanPool), col: "#7AF8EE" },
      { lbl: "SETUP / GEAR", val: sp.gear > 0 ? "-" + fmtCash(sp.gear) : "$0", col: "#FFC247" },
      { lbl: "FENCE & DYE", val: "-" + fmtCash(sp.dyeLossAmt + sp.fenceFee), col: "#FF5C9A" },
      { lbl: "NET POCKETED", val: fmtCash(sp.netClean), col: "#4CE89A" }
    ];

    var sy = tall ? 186 : 124;
    if (tall) {
      var bw = (iw - 18) / 2, bh = 104;
      stats.forEach(function (s, idx) {
        var bx = ix + (idx % 2) * (bw + 18);
        var by = sy + Math.floor(idx / 2) * (bh + 16);
        roundRect(ctx, bx, by, bw, bh, 16);
        ctx.fillStyle = "#142033";
        ctx.fill();
        ctx.strokeStyle = "rgba(122, 248, 238, 0.18)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = "#9FB2CC";
        ctx.font = "700 14px " + mono;
        ctx.fillText(s.lbl, bx + 20, by + 18);
        ctx.fillStyle = s.col;
        ctx.font = "800 32px " + mono;
        ctx.fillText(s.val, bx + 20, by + 48);
      });
    } else {
      var sw = (iw - 36) / 4, sh = 76;
      stats.forEach(function (s, idx) {
        var sx = ix + idx * (sw + 12);
        roundRect(ctx, sx, sy, sw, sh, 14);
        ctx.fillStyle = "#142033";
        ctx.fill();
        ctx.strokeStyle = "rgba(122, 248, 238, 0.18)";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = "#9FB2CC";
        ctx.font = "700 12px " + mono;
        ctx.fillText(s.lbl, sx + 16, sy + 13);
        ctx.fillStyle = s.col;
        ctx.font = "800 23px " + mono;
        ctx.fillText(fitText(ctx, s.val, sw - 28), sx + 16, sy + 37);
      });
    }

    var ty = tall ? 442 : 218;
    var cCut = ix + Math.round(iw * 0.48);
    var cGross = ix + Math.round(iw * 0.74);
    var cNet = ix + iw;

    ctx.fillStyle = "#9FB2CC";
    ctx.font = "700 " + (tall ? "15px " : "12.5px ") + mono;
    ctx.fillText("PLAYER", ix + 14, ty);
    ctx.fillText("CUT", cCut, ty);
    ctx.textAlign = "right";
    ctx.fillText("GROSS TAKE", cGross, ty);
    ctx.fillText("NET TAKE-HOME", cNet - 14, ty);
    ctx.textAlign = "left";

    var ry = ty + (tall ? 32 : 24);
    var rh = tall ? 142 : 58;
    var rgap = tall ? 16 : 8;

    sp.rows.forEach(function (r, idx) {
      roundRect(ctx, ix, ry, iw, rh, 14);
      ctx.fillStyle = idx === 0 ? "rgba(34, 230, 214, 0.09)" : "#131E30";
      ctx.fill();
      ctx.strokeStyle = idx === 0 ? "rgba(34, 230, 214, 0.35)" : "rgba(122, 248, 238, 0.13)";
      ctx.lineWidth = 1;
      ctx.stroke();

      var midY = ry + (tall ? 34 : 18);
      ctx.fillStyle = "#ECF4FF";
      ctx.font = "700 " + (tall ? "27px " : "20px ") + sans;
      ctx.fillText(fitText(ctx, r.name, (cCut - ix) - 28), ix + 16, midY);

      if (tall || (idx === 0 && sp.gear > 0)) {
        ctx.fillStyle = "#9FB2CC";
        ctx.font = "600 " + (tall ? "16px " : "12px ") + mono;
        var subNote = idx === 0 && sp.gear > 0
          ? ("Host gear -" + fmtCash(sp.gear))
          : (sp.count > 1 ? (r.preps + " setups helped") : "Solo run");
        if (tall) ctx.fillText(subNote, ix + 16, ry + 84);
        else if (idx === 0 && sp.gear > 0) ctx.fillText(subNote, ix + 16, ry + 39);
      }

      ctx.fillStyle = "#7AF8EE";
      ctx.font = "800 " + (tall ? "28px " : "20px ") + mono;
      ctx.fillText(r.pct + "%", cCut, midY);

      ctx.textAlign = "right";
      ctx.fillStyle = "#ECF4FF";
      ctx.font = "700 " + (tall ? "27px " : "20px ") + mono;
      ctx.fillText(fmtCash(r.grossShare), cGross, midY);

      ctx.fillStyle = r.netShare >= 0 ? "#4CE89A" : "#FFC247";
      ctx.font = "800 " + (tall ? "29px " : "21px ") + mono;
      ctx.fillText(fmtCash(r.netShare), cNet - 16, midY);
      ctx.textAlign = "left";

      ry += rh + rgap;
    });

    var totY = tall ? 1112 : 518;
    var totH = tall ? 88 : 54;
    roundRect(ctx, ix, totY, iw, totH, 14);
    ctx.fillStyle = "#172940";
    ctx.fill();
    ctx.strokeStyle = "#22E6D6";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    var totTextY = totY + (tall ? 28 : 16);
    ctx.fillStyle = "#ECF4FF";
    ctx.font = "800 " + (tall ? "24px " : "18px ") + mono;
    ctx.fillText("TOTAL (" + sp.count + (sp.count === 1 ? " PLAYER)" : " PLAYERS)"), ix + 16, totTextY);
    ctx.fillStyle = "#7AF8EE";
    ctx.fillText(sp.pctTotal + "%", cCut, totTextY);
    ctx.textAlign = "right";
    ctx.fillStyle = "#ECF4FF";
    ctx.fillText(fmtCash(sp.grossShareTotal), cGross, totTextY);
    ctx.fillStyle = "#4CE89A";
    ctx.fillText(fmtCash(sp.netShareTotal), cNet - 16, totTextY);
    ctx.textAlign = "left";

    var footY = H - pad - (tall ? 48 : 34);
    ctx.fillStyle = "#9FB2CC";
    ctx.font = "600 " + (tall ? "16px " : "13px ") + sans;
    ctx.fillText("Unofficial player-made utility · Zero ads · Saved locally", ix, footY);

    ctx.textAlign = "right";
    ctx.fillStyle = "#7AF8EE";
    ctx.font = "800 " + (tall ? "24px " : "19px ") + mono;
    ctx.fillText("viceledger.uk", ix + iw, footY - 2);
    ctx.textAlign = "left";

    return cv;
  }

  function canvasToPngBlob(cv) {
    return new Promise(function (resolve, reject) {
      cv.toBlob(function (b) {
        if (b) resolve(b);
        else reject(new Error("blob_failed"));
      }, "image/png");
    });
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  if ($("receiptSplitBtn")) {
    $("receiptSplitBtn").addEventListener("click", async function () {
      if (!api) return;
      var sp = api.getSplitSnapshot();
      var sizeSel = $("receiptSize") ? $("receiptSize").value : "1200x675";
      var fname = "vice-ledger-receipt-" + new Date().toISOString().slice(0, 10) + ".png";
      try {
        var cv = drawReceiptCanvas(sp, sizeSel);
        var blob = await canvasToPngBlob(cv);
        var file = typeof File === "function" ? new File([blob], fname, { type: "image/png" }) : null;

        if (file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              files: [file],
              title: "Crew Split Receipt",
              text: "Clean Pool " + fmtCash(sp.cleanPool) + " (" + sp.pctTotal + "%) - viceledger.uk"
            });
            showBox(splitNotice, "Crew Split Receipt shared.", false);
            return;
          } catch (shareErr) {
            if (shareErr && shareErr.name === "AbortError") return;
          }
        }

        downloadBlob(blob, fname);
        var extra = "";
        if (navigator.clipboard && typeof ClipboardItem === "function" && navigator.clipboard.write) {
          try {
            await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
            extra = " Image also copied to your clipboard.";
          } catch (clipErr) {
            if (sp.summaryText && navigator.clipboard.writeText) {
              try { await navigator.clipboard.writeText(sp.summaryText); extra = " Text summary also copied."; } catch (e2) {}
            }
          }
        }
        showBox(splitNotice, "Crew Split Receipt PNG downloaded." + extra, false);
      } catch (err) {
        showBox(splitNotice, "Could not generate the receipt image on this browser.", true);
      }
    });
  }

  /* ---------- Encrypted Local Backups: VLBK1 (AES-GCM 256 + PBKDF2-SHA256 600,000 iters) ---------- */
  var MAGIC = [0x56, 0x4c, 0x42, 0x4b, 0x31]; // "VLBK1"
  var PBKDF2_ITERS = 600000;

  async function deriveAesGcm(passphrase, salt, iterations, usage) {
    var base = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(passphrase),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: salt, iterations: iterations, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      [usage]
    );
  }

  async function encryptBackupBytes(saveObj, passphrase, customIters) {
    if (!passphrase || !String(passphrase).trim()) throw new Error("blank_passphrase");
    var iters = customIters || PBKDF2_ITERS;
    var salt = crypto.getRandomValues(new Uint8Array(16));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var hdr = new Uint8Array(40);
    hdr.set(MAGIC, 0);
    hdr[5] = 1; // format version 1
    hdr[6] = 1; // KDF 1 = PBKDF2-SHA256
    hdr[7] = 1; // Cipher 1 = AES-256-GCM
    new DataView(hdr.buffer).setUint32(8, iters, false);
    hdr.set(salt, 12);
    hdr.set(iv, 28);

    var aes = await deriveAesGcm(passphrase, salt, iters, "encrypt");
    var pt = new TextEncoder().encode(JSON.stringify(saveObj));
    var ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: hdr }, aes, pt));
    var out = new Uint8Array(hdr.length + ct.length);
    out.set(hdr, 0);
    out.set(ct, hdr.length);
    return out;
  }

  async function decryptBackupBytes(fileBytes, passphrase) {
    var b = fileBytes instanceof Uint8Array ? fileBytes : new Uint8Array(fileBytes);
    if (!passphrase || b.length < 58 || b.length > 262144) throw new Error("invalid_backup");
    for (var i = 0; i < 5; i++) {
      if (b[i] !== MAGIC[i]) throw new Error("invalid_magic");
    }
    if (b[5] !== 1 || b[6] !== 1 || b[7] !== 1) throw new Error("unsupported_header");
    var iters = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(8, false);
    if (iters < 600000 || iters > 5000000) throw new Error("invalid_kdf");
    var salt = b.slice(12, 28);
    var iv = b.slice(28, 40);
    var hdr = b.slice(0, 40);
    var ct = b.slice(40);

    var aes = await deriveAesGcm(passphrase, salt, iters, "decrypt");
    var pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv, additionalData: hdr }, aes, ct);
    var obj = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(pt));
    if (!obj || typeof obj !== "object" || obj.app !== "vice-ledger" || obj.v !== 1 || !obj.state) {
      throw new Error("invalid_payload");
    }
    return obj;
  }

  if ($("bakExportBtn")) {
    $("bakExportBtn").addEventListener("click", async function () {
      if (!api) return;
      var p1 = $("bakPass1") ? $("bakPass1").value : "";
      var p2 = $("bakPass2") ? $("bakPass2").value : "";
      if (!p1 || !p1.trim()) {
        showBox(saveNotice, "Enter a non-blank passphrase in both boxes first. If you forget this passphrase, this backup cannot be opened. There is no reset.", true);
        return;
      }
      if (p1 !== p2) {
        showBox(saveNotice, "Those two passphrases do not match. Check both boxes and try again.", true);
        return;
      }
      var btn = this;
      btn.disabled = true;
      showBox(saveNotice, "Encrypting your backup on this device...", false);
      try {
        var bytes = await encryptBackupBytes(api.exportSave(), p1);
        var fname = "vice-ledger-backup-" + new Date().toISOString().slice(0, 10) + ".vlbak";
        downloadBlob(new Blob([bytes], { type: "application/octet-stream" }), fname);
        $("bakPass1").value = "";
        $("bakPass2").value = "";
        showBox(saveNotice, "Encrypted backup downloaded (" + fname + "). Keep your passphrase safe: if you forget this passphrase, this backup cannot be opened. There is no reset.", false);
      } catch (e) {
        showBox(saveNotice, "Could not encrypt the backup on this browser.", true);
      } finally {
        btn.disabled = false;
      }
    });
  }

  if ($("bakImportBtn")) {
    $("bakImportBtn").addEventListener("click", async function () {
      if (!api) return;
      var fIn = $("bakFile");
      var f = fIn && fIn.files && fIn.files[0];
      var pass = $("bakOpenPass") ? $("bakOpenPass").value : "";
      if (!f) {
        showBox(saveNotice, "Choose a .vlbak backup file first.", true);
        return;
      }
      if (!pass) {
        showBox(saveNotice, "Enter the backup passphrase to decrypt and import this file.", true);
        return;
      }
      var btn = this;
      btn.disabled = true;
      showBox(saveNotice, "Decrypting backup...", false);
      try {
        var buf = await f.arrayBuffer();
        var obj = await decryptBackupBytes(new Uint8Array(buf), pass);
        if (!api.importSave(obj)) throw new Error("import_rejected");
        hadLocalOnLoad = true;
        if (shareBanner) shareBanner.classList.add("hide");
        clearUrlHashQuietly();
        $("bakOpenPass").value = "";
        fIn.value = "";
        showBox(saveNotice, "Backup decrypted and imported. All your ledger numbers are restored.", false);
      } catch (e) {
        showBox(saveNotice, "That passphrase is wrong, or this is not a Vice Ledger backup. Nothing was changed.", true);
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* ---------- Unencrypted JSON Download / Import / Clear ---------- */
  $("saveDownload").addEventListener("click", function () {
    if (!api) return;
    var blob = new Blob([JSON.stringify(api.exportSave(), null, 2)], { type: "application/json" });
    downloadBlob(blob, "vice-ledger-unencrypted-" + new Date().toISOString().slice(0, 10) + ".json");
    showBox(saveNotice, "Unencrypted JSON copy downloaded. Anyone with that file can read the numbers inside it.", false);
  });

  var fileIn = $("saveFile");
  $("saveLoadBtn").addEventListener("click", function () { fileIn.value = ""; fileIn.click(); });
  fileIn.addEventListener("change", function () {
    var f = fileIn.files && fileIn.files[0];
    if (!f) return;
    if (f.size > 50000) { showBox(saveNotice, "That file is too big to be a Vice Ledger JSON save. Nothing was changed.", true); return; }
    var r = new FileReader();
    r.onload = function () {
      var obj = null;
      try { obj = JSON.parse(String(r.result)); } catch (e) { obj = null; }
      if (api && obj && api.importSave(obj)) {
        hadLocalOnLoad = true;
        if (shareBanner) shareBanner.classList.add("hide");
        clearUrlHashQuietly();
        showBox(saveNotice, "Unencrypted JSON save imported.", false);
      } else {
        showBox(saveNotice, "That does not look like a Vice Ledger JSON save, so nothing was changed.", true);
      }
    };
    r.onerror = function () { showBox(saveNotice, "Could not read that file. Nothing was changed.", true); };
    r.readAsText(f);
  });

  $("saveClear").addEventListener("click", function () {
    if (!window.confirm("Clear everything Vice Ledger has saved on this device? This cannot be undone unless you have a backup file.")) return;
    if (api) api.clearAll();
    clearUrlHashQuietly();
    location.reload();
  });

  /* ---------- Install + Offline Service Worker ---------- */
  var deferred = null, installBtn = $("installBtn");
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    if (installBtn) installBtn.classList.remove("hide");
  });
  if (installBtn) installBtn.addEventListener("click", function () {
    if (!deferred) return;
    deferred.prompt();
    deferred.userChoice.finally(function () { deferred = null; installBtn.classList.add("hide"); });
  });
  window.addEventListener("appinstalled", function () { if (installBtn) installBtn.classList.add("hide"); });
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(function () {});
    });
  }

  window.ViceLedgerTools = Object.freeze({
    encodeShareHash: encodeShareHash,
    decodeShareHash: decodeShareHash,
    encryptBackupBytes: encryptBackupBytes,
    decryptBackupBytes: decryptBackupBytes,
    drawReceiptCanvas: drawReceiptCanvas
  });
})();
