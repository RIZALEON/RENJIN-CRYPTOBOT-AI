/*!
 * RTRACER — official Execution Trace UI for RCODE / RDRAGON / RENJIN.
 * Zero dependencies. Vanilla JS custom element <r-tracer>.
 * Views: Live Status Pill (collapsed) and Execution Trace Drawer (expanded, master-detail).
 * Themes: "bracket" (GHOSTMACHINE neon-green bracket frame) and "fluid" (borderless starfield).
 * UNLI TURBO is permanent: 2 s polling, setState applies instantly, no pause.
 * No limitations (Rizal, Jan 1 2027): no buffer/line caps, no trim, no TTL stale downgrade,
 * no pause when hidden. Long feeds are windowed (virtualized) for rendering only; every line is kept.
 */
(function () {
  "use strict";

  var VERSION = "1.1.0";
  var MINIMAL_ROTATE_MS = 1800;
  var POLL_MS = 2000;
  var WINDOW_THRESHOLD = 400;   // rendering-only; buffer itself is unlimited            // UNLI TURBO cadence
  var STEP_KEYS = ["probe_17e", "fix_poller", "run_probe", "verify_ack", "capture_buni"];
  var STEP_LABELS = { probe_17e: "Probe 17e", fix_poller: "Fix poller", run_probe: "Run poll", verify_ack: "Verify ack", capture_buni: "BUNI frame" };
  var LANES = ["RENJIN TURBO RZL", "KROG", "THUNDR", "GEMINI", "MUSE"];
  var ALLOWED_OPS = ["rcode_hello", "type_text", "press_button", "press_enter", "frame", "learn_skill", "learn_lesson", "rmail.msg", "ping"];
  var SHELL_FIELDS = ["shell", "cmd", "command_shell", "exec", "bash", "sh"];

  /* ---------------- secret redaction (fail-closed) ---------------- */
  var SECRET_KEY = /(token|secret|passw|passwd|bearer|api[_-]?key|private[_-]?key|credential|authorization|cookie|session[_-]?id|ghostkey|seed[_-]?phrase|mnemonic|\.p12|keystore)/i;
  var SECRET_PATTERNS = [
    /\b(authorization)\s*[:=]\s*[^\s,;]+(\s+[^\s,;]+)?/gi,
    /\bbearer\s+[A-Za-z0-9._~+\/=-]{6,}/gi,
    /\b(token|secret|password|passwd|api[_-]?key|apikey|private[_-]?key|access[_-]?key|auth)\b(\s*[:=]\s*|\s+)["']?[^\s"',;]{3,}/gi,
    /\b(token_present)\s*[:=]?\s*(true|false)/gi,   // kept: boolean presence flag is not a secret (restored below)
    /[\w.-]*(\.relay_token|token\.txt)\b/gi,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g,      // JWT
    /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
    /\b(sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/g,
    /\bAKIA[0-9A-Z]{16}\b/g,
    /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g
  ];
  function redactText(v) {
    if (v === null || v === undefined) return "";
    var s;
    try { s = typeof v === "string" ? v : (typeof v === "object" ? JSON.stringify(v) : String(v)); }
    catch (e) { return "[redacted: unreadable]"; }   // fail closed
    try {
      var keep = [];
      s = s.replace(/\btoken_present\b(\s*[:=]?\s*)(true|false)/gi, function (m) { keep.push(m); return "\u0000" + (keep.length - 1) + "\u0000"; });
      for (var i = 0; i < SECRET_PATTERNS.length; i++) {
        if (i === 3) continue;
        s = s.replace(SECRET_PATTERNS[i], function (m, k) {
          if (/^-----BEGIN/.test(m)) return "[redacted: key]";
          if (k && /^(authorization|token|secret|password|passwd|api|apikey|private|access|auth)/i.test(k) && /[:=]|\s/.test(m.slice(k.length, k.length + 3))) return k + "=[redacted]";
          return "[redacted]";
        });
      }
      s = s.replace(/\u0000(\d+)\u0000/g, function (_, n) { return keep[+n]; });
      return s;
    } catch (e) { return "[redacted: filter error]"; }
  }
  // Deep scrub: drops secret-named keys entirely, redacts secret-looking strings, drops shell/cmd fields.
  function scrub(obj, depth) {
    depth = depth || 0;
    if (depth > 12) return "[redacted: too deep]";
    if (Array.isArray(obj)) return obj.map(function (x) { return scrub(x, depth + 1); });
    if (obj && typeof obj === "object") {
      var out = {};
      Object.keys(obj).forEach(function (k) {
        if (SECRET_KEY.test(k) && !(k === "token_present" && typeof obj[k] === "boolean")) return; // dropped, never displayed
        if (SHELL_FIELDS.indexOf(k.toLowerCase()) !== -1) { out.shell_field_dropped = true; return; }
        out[k] = scrub(obj[k], depth + 1);
      });
      return out;
    }
    if (typeof obj === "string") return redactText(obj);
    return obj;
  }

  /* ---------------- helpers ---------------- */
  function esc(s) { return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function shortHash(h) { if (!h || typeof h !== "string") return ""; return h.length > 16 ? h.slice(0, 12) + "…" : h; }
  function isHash(h) { return typeof h === "string" && /^[0-9a-f]{8,128}$/i.test(h.trim()); }
  function parseTime(t) { if (t === null || t === undefined || t === "") return NaN; if (typeof t === "number") return t < 1e12 ? t * 1000 : t; var n = Date.parse(t); return n; }
  function fmtClock(ms) { if (!isFinite(ms)) return "--:--:--"; return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" }); }
  function fmtDur(s) { if (!isFinite(s) || s < 0) return "—"; s = Math.round(s); if (s < 60) return s + "s"; var m = Math.floor(s / 60); if (m < 60) return m + "m " + (s % 60) + "s"; return Math.floor(m / 60) + "h " + (m % 60) + "m"; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ---------------- proof rule (no TTL downgrade: RTRACER has no limitations) ---------------- */
  // A step is done ONLY if its proof hash is present: frame_sha256 for capture_buni, ack_sha256 otherwise.
  function proofOf(step) {
    if (step.key === "capture_buni") return isHash(step.frame_sha256) ? step.frame_sha256 : "";
    return isHash(step.ack_sha256) ? step.ack_sha256 : (isHash(step.frame_sha256) ? step.frame_sha256 : "");
  }
  function deriveSteps(state, nowMs) {
    var hb = parseTime(state.last_heartbeat);
    var ageS = isFinite(hb) ? (nowMs - hb) / 1000 : NaN;
    var steps = (state.steps || []).map(function (s) {
      var st = Object.assign({}, s);
      var proof = proofOf(st);
      var claimed = String(st.status || "pending").toLowerCase();
      var eff;
      if (proof) eff = "done";
      else if (claimed === "done") eff = "active";          // claimed done without proof: not done
      else if (claimed === "active" || claimed === "running" || claimed === "in_progress") eff = "active";
      else eff = "pending";
      if (st.op && ALLOWED_OPS.indexOf(st.op) === -1) st.op_note = "op not in allowlist · not shown as executed";
      st.proof = proof;
      st.effective = eff;
      return st;
    });
    return { steps: steps, ageS: ageS, done: steps.filter(function (s) { return s.effective === "done"; }).length };
  }

  /* ---------------- demo state ---------------- */
  function demoBase(nowMs) {
    var t0 = nowMs - 46000;
    var iso = function (ms) { return new Date(ms).toISOString(); };
    return {
      schema: "rzl.rtracer.state.v1",
      simulated: true,
      source: "built-in demo",
      run_id: "demo-krog-17e",
      title: "Test live in-space — KROG → 17e · verify ack",
      lane: "RENJIN TURBO RZL",
      started_at: iso(t0),
      now_line: "KROG → 17e · verifying ack",
      holding: true,
      queue: 0, acks: 3, accepted: 4,
      ttl_s: 300,
      last_heartbeat: iso(nowMs),
      ack_sha256: "", frame_sha256: "", entry_sha: "bb04a8d3e1c7",
      indicators: { vercel_relay: "ok", rpipe_17e: "ok", parcel: "warn", ack: "ok" },
      steps: STEP_KEYS.map(function (k) {
        return { key: k, label: STEP_LABELS[k], status: "pending", op: k === "capture_buni" ? "frame" : "ping", seat: k === "capture_buni" ? "BUNI" : "17e",
          space_rid: "ASSM · SPACE-RID · " + (k === "capture_buni" ? "BUNI" : "17e"), command: "", bytes_in: 0, bytes_out: 0, output: [], exit_code: null,
          ack_sha256: "", frame_sha256: "", receipt: "", started_at: "", ended_at: "", mode: "unli turbo · 2s", lane: "KROG → RMCP", token_present: false };
      }),
      seats: ["17e", "buni", "krog", "moto", "neo", "pixel", "rdragon", "renjin", "rvm", "terminal", "thundr", "wusa", "xcode", "xrcode"],
      registry: [
        { app: "RCODE", seat: "Neo", version: "42.9.78", fly: "status line + allowlisted ops", update: false },
        { app: "RCODE", seat: "17e", version: "42.9.74", fly: "status line + allowlisted ops", update: true, newest: "42.9.78" },
        { app: "RCODE", seat: "Moto", version: "42.9.73", fly: "status line + allowlisted ops", update: true, newest: "42.9.78" },
        { app: "RENJIN", seat: "17e", version: "0.2.6", fly: "glance: checkpoint, lessons, loss", update: false },
        { app: "RENJIN", seat: "Moto", version: "1.0.0-android.5", fly: "glance: checkpoint, lessons, loss", update: false },
        { app: "RENJIN", seat: "Pixel", version: "1.0.4", fly: "glance: checkpoint, lessons, loss", update: false },
        { app: "RDRAGON", seat: "17e", version: "1.0.6.8", fly: "dock tile + @seat composer", update: false }
      ],
      feed: []
    };
  }
  var DEMO_PROOFS = {
    probe_17e: { ack: "3f9a1c07d2b84e61a5c0f7e29d3b6a18c4e5f60718293a4b5c6d7e8f90a1b2c3", cmd: "ping 17e probe", out: ["rcode_hello 17e · seat answered", "bridge_health ok · relay health ok"], bytes: [64, 212] },
    fix_poller: { ack: "8b2d4e6f80a1c3e5f7091b3d5f7a9c1e3f5a7b9d1f3a5c7e9f1b3d5f7a9c1e3", cmd: "rcode_hello poller · cadence 2s", out: ["poller cadence set · 2s", "queue drained · queue0"], bytes: [88, 140] },
    run_probe: { ack: "c5e7a9b1d3f507192b3d5f7a9c1e3f5a7b9d1f3a5c7e9f1b3d5f7a9c1e3f5a7", cmd: "ping 17e run_probe", out: ["probe 7 legs · parcel delivered", "readback queue0"], bytes: [72, 188] },
    verify_ack: { ack: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90", cmd: "ping 17e verify_ack", out: ["ack matched entry_sha bb04a8d3e1c7", "receipt appended (add-only)"], bytes: [72, 236] },
    capture_buni: { frame: "5d5effb5d64b7c8e9f0a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60", cmd: "frame BUNI", out: ["BUNI frame captured · 206 entries", "frame_sha256 recorded"], bytes: [48, 512] }
  };
  var DEMO_NOW = { probe_17e: "KROG → 17e · probing", fix_poller: "KROG → 17e · fixing poller", run_probe: "KROG → 17e · running poll", verify_ack: "KROG → 17e · verifying ack", capture_buni: "KROG → BUNI · capturing frame" };

  /* ---------------- component ---------------- */
  var instances = [];

  class RTracer extends HTMLElement {
    constructor() {
      super();
      this.state = null;
      this.ui = { expanded: false, theme: "bracket", lane: LANES[0], laneOpen: false, selected: null, clearedAt: 0, view: "trace" };
      this.src = { url: null, timer: null, mode: "none", inflight: false, polls: 0, fails: 0 };
      this.demo = { on: false, timer: null, phase: 0, frozen: false };
      this.errors = [];
    }
    static get observedAttributes() { return ["theme", "expanded", "src", "demo", "view", "mode"]; }
    connectedCallback() {
      if (!this._built) this._build();
      if (this.hasAttribute("theme")) this.ui.theme = this.getAttribute("theme") === "fluid" ? "fluid" : "bracket";
      if (this.hasAttribute("expanded")) this.ui.expanded = this.getAttribute("expanded") !== "false";
      if (this.hasAttribute("view")) this.ui.view = this.getAttribute("view");
      if (this.hasAttribute("mode")) this.ui.mode = this.getAttribute("mode") === "minimal" ? "minimal" : "full";
      if (instances.indexOf(this) === -1) instances.push(this);
      if (!this._clock) this._clock = setInterval(this._tick.bind(this), 1000);
      if (!this._rotate) this._rotate = setInterval(this._rotateMinimal.bind(this), 250);
      var src = this.getAttribute("src");
      if (this.getAttribute("demo") === "true" || this.getAttribute("demo") === "") this.startDemo();
      else if (src) this.load(src);
      else if (!this.state) this.startDemo();
      this.render();
    }
    disconnectedCallback() {
      instances = instances.filter(function (x) { return x !== this; }, this);
      clearInterval(this._clock); this._clock = null;
      clearInterval(this._rotate); this._rotate = null;
      this.stopStream();
      this._stopPoll(); this.stopDemo();
    }
    attributeChangedCallback(n, o, v) {
      if (!this._built || o === v) return;
      if (n === "theme") this.setTheme(v);
      if (n === "expanded") { this.ui.expanded = v !== "false" && v !== null; this.render(); }
      if (n === "view") { this.ui.view = v || "trace"; this.render(); }
      if (n === "mode") { this.ui.mode = v === "minimal" ? "minimal" : "full"; this.ui.expanded = false; this.ui.laneOpen = false; this.render(); }
    }

    _build() {
      this._built = true;
      this.innerHTML = '<div class="rt-root"><div class="rt-stars"></div><div class="rt-frame"><span class="rt-corner-tr"></span><span class="rt-corner-bl"></span><div class="rt-mount"></div></div></div>';
      this.mountEl = this.querySelector(".rt-mount");
      this.addEventListener("click", this._onClick.bind(this));
    }

    /* ----- public API ----- */
    setState(obj) {
      if (!obj || typeof obj !== "object") return false;
      this.stopDemo();
      this.state = scrub(clone(obj));
      if (!Array.isArray(this.state.steps)) this.state.steps = [];
      this.state.steps.forEach(function (s) { if (!s.label) s.label = STEP_LABELS[s.key] || s.key; });
      if (this.state.lane && LANES.indexOf(this.state.lane) !== -1 && !this._laneTouched) this.ui.lane = this.state.lane;
      this.render();                       // applied instantly
      this._emit("rtracer:state", { mode: this.src.mode });
      return true;
    }
    load(url) {
      if (url) this.src.url = url;
      if (!this.src.url) return Promise.resolve(false);
      this.stopDemo();
      this._stopPoll();
      var self = this;
      var p = this._fetchOnce();
      this.src.timer = setInterval(function () { self._fetchOnce(); }, POLL_MS);   // UNLI TURBO: always 2 s, never paused when hidden
      return p;
    }
    _fetchOnce() {
      var self = this;
      if (!this.src.url || this.src.inflight) return Promise.resolve(false);
      this.src.inflight = true;
      this.src.polls++;
      return fetch(this.src.url, { cache: "no-store", credentials: "omit" }).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      }).then(function (obj) {
        self.src.inflight = false; self.src.fails = 0;
        var wasSim = self.src.mode !== "live";
        self.src.mode = obj && obj.simulated === false && !obj.snapshot ? "live" : "snapshot";
        self.state = scrub(obj);
        if (!Array.isArray(self.state.steps)) self.state.steps = [];
        self.state.steps.forEach(function (s) { if (!s.label) s.label = STEP_LABELS[s.key] || s.key; });
        if (wasSim && self.src.mode === "live") self.ui.clearedAt = 0;
        self.render();
        return true;
      }).catch(function (e) {
        self.src.inflight = false; self.src.fails++;
        if (self.src.mode !== "live" && self.src.mode !== "snapshot") self.startDemo("source unreachable: " + (e && e.message || "error"));
        else { self._pushFeed("WARN", "source unreachable (" + (e && e.message || "error") + ") · showing last state · still polling every 2s"); self.render(); }
        return false;
      });
    }
    // Instant push where a source supports it: Server-Sent Events carrying a full state object per message.
    stream(url) {
      this.stopStream();
      if (typeof EventSource === "undefined") return false;
      var self = this;
      try {
        this.src.es = new EventSource(url);
        var onEvt = function (ev) { try { var o = JSON.parse(ev.data); self.setState(o); self.src.mode = o && o.simulated === false ? "live" : "snapshot"; self.render(); } catch (e) {} }; this.src.es.onmessage = onEvt; this.src.es.addEventListener("state", onEvt);
        this.src.es.onerror = function () { /* polling continues regardless */ };
        return true;
      } catch (e) { return false; }
    }
    stopStream() { if (this.src.es) { try { this.src.es.close(); } catch (e) {} this.src.es = null; } }
    _stopPoll() { if (this.src.timer) clearInterval(this.src.timer); this.src.timer = null; }
    forcePoll() { if (this.src.url && !this.demo.on) return this._fetchOnce(); this._pushFeed("NOW", "Force poll · demo state refreshed"); this.render(); return Promise.resolve(true); }
    probeNow() {
      if (this.src.url && !this.demo.on) { this._pushFeed("NOW", "PROBE NOW · reading " + this.src.url); return this._fetchOnce(); }
      this._pushFeed("NOW", "PROBE NOW · demo probe · simulated:true");
      this.render(); return Promise.resolve(true);
    }
    clearBuffer() { this.ui.clearedAt = Date.now(); this._localFeed = []; this.render(); }
    startDemo(reason) {
      this._stopPoll();
      this.demo.on = true; this.demo.phase = 0;
      this.src.mode = "simulation";
      this.state = demoBase(Date.now());
      this._localFeed = [];
      if (reason) this._pushFeed("FEED", "SIMULATION · " + reason);
      this._seedRenjinDemo();
      if (!this.hasAttribute("renjin")) this._pushFeed("NOW", "Demo run started · UNLI TURBO 2s · simulated:true");
      this._applyDemoPhase();
      var self = this;
      if (!this.demo.timer) this.demo.timer = setInterval(function () { self._demoTick(); }, 3000);
      this.render();
    }
    stopDemo() { this.demo.on = false; if (this.demo.timer) clearInterval(this.demo.timer); this.demo.timer = null; }
    _demoTick() {
      if (!this.demo.on || !this.state) return;
      if (!this.demo.frozen) {
        this.demo.phase++;
        if (this.demo.phase > 11) { this.demo.phase = 0; var kept = this.ui.mode === "minimal" ? (this._localFeed || []).slice() : []; this.state = demoBase(Date.now()); this._localFeed = kept; if (this.hasAttribute("renjin")) this._seedRenjinDemo(); else this._pushFeed("NOW", "Demo run restarted · simulated:true"); }
        this._applyDemoPhase();
      }
      this.state.last_heartbeat = new Date().toISOString();
      this.render();
    }
    // phase: 0 start; 1..5 step i active; then proof; sequence: active(1) done(2) active(3) done(4) ... active(9) done(10) hold(11)
    _applyDemoPhase() {
      var p = this.demo.phase, st = this.state, now = Date.now();
      var completed = Math.floor(p / 2), activeIdx = p % 2 === 1 ? completed : -1;
      if (p >= 10) { completed = 5; activeIdx = -1; }
      st.steps.forEach(function (s, i) {
        var d = DEMO_PROOFS[s.key];
        s.command = d.cmd;
        if (i < completed) {
          s.status = "done";
          if (s.key === "capture_buni") s.frame_sha256 = d.frame; else s.ack_sha256 = d.ack;
          s.exit_code = 0; s.bytes_in = d.bytes[0]; s.bytes_out = d.bytes[1]; s.output = d.out.slice();
          s.receipt = "file:///RKLOWD/RTRACER-20270101/receipts/" + s.key + ".json";
          if (!s.ended_at) { s.started_at = s.started_at || new Date(now - 3000).toISOString(); s.ended_at = new Date(now).toISOString(); }
        } else if (i === activeIdx) {
          s.status = "active"; s.output = ["working…"]; s.started_at = s.started_at || new Date(now).toISOString(); s.ended_at = "";
        } else { s.status = "pending"; s.ack_sha256 = ""; s.frame_sha256 = ""; }
      });
      var cur = activeIdx >= 0 ? st.steps[activeIdx].key : (completed < 5 ? st.steps[completed].key : null);
      st.now_line = completed >= 5 ? "KROG → 17e · 5/5 proved · holding live buffer" : DEMO_NOW[cur];
      st.acks = Math.min(completed, 4); st.accepted = completed >= 5 ? 5 : completed;
      st.ack_sha256 = completed >= 4 ? DEMO_PROOFS.verify_ack.ack : "";
      st.frame_sha256 = completed >= 5 ? DEMO_PROOFS.capture_buni.frame : "";
      st.indicators.parcel = completed >= 3 ? "ok" : "warn";
      if (p > 0 && p <= 10) {
        if (activeIdx >= 0) this._pushFeed("NOW", STEP_LABELS[st.steps[activeIdx].key] + " · active · " + st.steps[activeIdx].op);
        else { var ds = st.steps[completed - 1]; this._pushFeed("FEED", STEP_LABELS[ds.key] + " · done on " + (ds.key === "capture_buni" ? "frame_sha256 " + ds.frame_sha256 : "ack_sha256 " + ds.ack_sha256)); }
      }
      if (p === 11) this._pushFeed("FEED", "Run complete · 5/5 proved · GHOSTMACHINE add-only receipt");
    }
    _pushFeed(badge, msg) {
      this._localFeed = this._localFeed || [];
      this._localFeed.push({ at: new Date().toISOString(), badge: badge, text: redactText(msg) });
    }
    setMode(m) {
      var next = m === "minimal" ? "minimal" : "full";
      this.ui.mode = next;
      this.ui.expanded = false;
      this.ui.laneOpen = false;
      if (this.getAttribute("mode") !== next) this.setAttribute("mode", next);
      this.render();
    }
    setTheme(t) { this.ui.theme = t === "fluid" ? "fluid" : "bracket"; this.render(); }
    expand() { this.ui.expanded = true; this.render(); }
    collapse() { this.ui.expanded = false; this.ui.laneOpen = false; this.render(); }
    getDerived() { return this.state ? deriveSteps(this.state, Date.now()) : null; }
    _emit(name, detail) { this.dispatchEvent(new CustomEvent(name, { detail: detail, bubbles: true })); }
    _tick() { if (this.state) this.render(); }

    /* ----- events ----- */
    _onClick(ev) {
      var b = ev.target.closest("[data-act]");
      if (!b || !this.contains(b)) { if (this.ui.laneOpen) { this.ui.laneOpen = false; this.render(); } return; }
      var act = b.getAttribute("data-act");
      if (act === "expand") this.expand();
      else if (act === "collapse") this.collapse();
      else if (act === "theme") this.setTheme(this.ui.theme === "fluid" ? "bracket" : "fluid");
      else if (act === "lane") { this.ui.laneOpen = !this.ui.laneOpen; this.render(); }
      else if (act === "pick-lane") { this.ui.lane = b.getAttribute("data-lane"); this._laneTouched = true; this.ui.laneOpen = false; this.ui.view = this.ui.lane === "RENJIN TURBO RZL" ? "registry" : "trace"; this.render(); }
      else if (act === "select") { this.ui.selected = b.getAttribute("data-key"); this.ui.view = "trace"; this.render(); }
      else if (act === "probe") this.probeNow();
      else if (act === "force") this.forcePoll();
      else if (act === "cmd-lane") { this.ui.cmdLane = b.getAttribute("data-val") || "rvm"; this.render(); return; }
      if (act === "send-cmd") { this._sendDirectCmd(); return; }
      if (act === "clear") this.clearBuffer();
      else if (act === "demo") this.startDemo();
      ev.stopPropagation();
    }

_seedRenjinDemo() {
      if (!this.hasAttribute("renjin")) return;
      this._pushFeed("FEED", "FLY · registry 2 updates");
      this._pushFeed("FEED", "TRANSCRYPT · seed ↑ leech ↓");
      this._pushFeed("FEED", "AUTOBUILD · checkpoint step-3508");
      this._pushFeed("NOW", "EVOLVE · verifying checkpoint hash ....");
      this.state.now_line = "EVOLVE · verifying checkpoint hash ....";
    }
    _minimalData() {
      var s = this.state || {}, list = [], counts = new Map();
      var cut = this.ui.clearedAt;
      var all = (Array.isArray(s.feed) ? s.feed : []).concat(this._localFeed || []);
      all.forEach(function (l, i) {
        if (!l) return;
        var t = parseTime(l.at);
        if (cut && isFinite(t) && t <= cut) return;
        var badge = String(l.badge || "FEED").toUpperCase();
        if (badge !== "NOW" && badge !== "FEED" && badge !== "LIVE" && badge !== "WARN") badge = "FEED";
        var text = redactText(l.text || "");
        var shown = /^(NOW|FEED|AUTOBUILD|TRANSCRYPT|FLY|EVOLVE)\s*·/.test(text) ? text : badge + " · " + text;
        var base = JSON.stringify([l.at || "", badge, text]);
        var n = (counts.get(base) || 0) + 1;
        counts.set(base, n);
        list.push({ id: base + "#" + n, text: shown, at: isFinite(t) ? t : 0, order: i });
      });
      list.sort(function (a, b) { return (b.at - a.at) || (b.order - a.order); });
      return list;
    }
    _syncMinimal() {
      if (!this.state) return;
      var list = this._minimalData();
      var m = this._min;
      var now = redactText(this.state.now_line || "");
      var nowText = now ? (/^(NOW|FEED|AUTOBUILD|TRANSCRYPT|FLY|EVOLVE)\s*·/.test(now) ? now : "NOW · " + now) : "";
      var items = [], texts = new Set();
      if (m && m.initialized && now !== m.now) m.nowChanged = nowText;
      var changes = [];
      if (m && m.initialized) list.forEach(function (e) { if (!m.seen.has(e.id)) changes.push(e); });
      var nowFirst = false;
      if (m && m.initialized && now !== m.now && nowText) {
        if (!changes.length) nowFirst = true;
      }
      // Keep the current NOW line in the rotation without changing the underlying buffer.
      var ordered = list.slice();
      if (nowText) {
        if (!m || !m.initialized) {
          if (!list.length) ordered.unshift({ id: "now", text: nowText });
          else if (!this.hasAttribute("renjin")) ordered.push({ id: "now", text: nowText });
        } else ordered.push({ id: "now", text: nowText });
      }
      ordered.forEach(function (e) { if (e.text && !texts.has(e.text)) { texts.add(e.text); items.push(e.text); } });
      if (!m) m = this._min = { initialized: false, current: "", changedAt: 0, items: [], seen: new Set(), now: now };
      var jump = null;
      if (changes.length) jump = changes[0].text;
      else if (nowFirst) jump = nowText;
      if (!m.initialized) { m.current = items[0] || "NOW · working"; m.changedAt = Date.now(); }
      else if (jump !== null) { m.current = jump; m.changedAt = Date.now(); m.preempted = (m.preempted || 0) + 1; }
      else if (items.indexOf(m.current) === -1) { m.current = items[0] || "NOW · working"; m.changedAt = Date.now(); }
      m.items = items;
      m.seen = new Set(list.map(function (e) { return e.id; }));
      m.now = now;
      m.initialized = true;
    }
    _rotateMinimal() {
      if (!this.state || this.ui.mode !== "minimal") return;
      var m = this._min;
      if (!m || !m.items || m.items.length < 2) return;
      if (Date.now() - m.changedAt < MINIMAL_ROTATE_MS) return;
      var i = m.items.indexOf(m.current);
      m.current = m.items[(i + 1) % m.items.length];
      m.changedAt = Date.now();
      if (!this.ui.expanded) this._renderMinimal();
    }
    _renderMinimal() {
      var root = this.mountEl.querySelector(".rt-minimal");
      if (!root) {
        this.mountEl.innerHTML = '<button type="button" class="rt-minimal" data-act="expand" aria-expanded="false" title="Open RTRACER execution trace"><span class="rt-minimal-dot" aria-hidden="true"></span><span class="rt-minimal-text"></span></button>';
        root = this.mountEl.querySelector(".rt-minimal");
      }
      var box = root.querySelector(".rt-minimal-text");
      var text = this._min ? this._min.current : "NOW · working";
      var cur = box.querySelector(".rt-minimal-item.current");
      if (cur && cur.textContent === text) return;
      Array.prototype.slice.call(box.querySelectorAll(".leaving")).forEach(function (n) { n.remove(); });
      if (cur) {
        cur.classList.remove("current", "entering");
        cur.classList.add("leaving");
        cur.setAttribute("aria-hidden", "true");
        setTimeout(function () { cur.remove(); }, 350);
      }
      var next = document.createElement("span");
      next.className = "rt-minimal-item current" + (cur ? " entering" : "");
      next.textContent = text;
      box.appendChild(next);
    }

    /* ----- rendering ----- */
    render() {
      if (!this._built) return;
      this.classList.toggle("theme-fluid", this.ui.theme === "fluid");
      this.classList.toggle("theme-bracket", this.ui.theme !== "fluid");
      var minimal = this.ui.mode === "minimal" && !this.ui.expanded;
      this.classList.toggle("mode-minimal", minimal);
      if (!this.state) { this.mountEl.innerHTML = '<div class="rt-pill">RTRACER · loading…</div>'; return; }
      this._syncMinimal();
      if (minimal) { this._renderMinimal(); return; }
      var d = deriveSteps(this.state, Date.now());
      this.mountEl.innerHTML = this.ui.expanded ? this._drawer(d) : this._pill(d);
      this._windowFeed();
    }
    // Invisible performance guard: for very long feeds, render only the rows near the viewport.
    // No line is dropped from the buffer; scrolling reveals the rest.
    _windowFeed() {
      var pre = this.mountEl.querySelector("[data-feed]");
      if (!pre || !this._feedLines || this._feedLines.length <= WINDOW_THRESHOLD) return;
      var rows = Array.prototype.slice.call(pre.children);
      if (!rows.length) return;
      var h = rows[0].offsetHeight || 22;
      pre.style.maxHeight = "60vh"; pre.style.overflow = "auto";
      var self = this;
      var apply = function () {
        var top = pre.scrollTop, vh = pre.clientHeight || 400;
        var first = Math.max(0, Math.floor(top / h) - 20), last = Math.min(rows.length, Math.ceil((top + vh) / h) + 20);
        rows.forEach(function (r, i) { r.style.display = (i >= first && i < last) ? "" : "none"; });
        pre.style.paddingTop = ""; pre.style.paddingBottom = "";
        pre.setAttribute("data-window", first + "-" + last);
      };
      pre.onscroll = apply; apply();
    }
    _simBadge() {
      if (this.src.mode === "live") return '<span class="rt-live">LIVE</span>';
      if (this.src.mode === "snapshot") return '<span class="rt-sim">SIMULATION · SNAPSHOT</span>';
      return '<span class="rt-sim">SIMULATION</span>';
    }
    _nowText(d) {
      var base = redactText(this.state.now_line || "");
      return base + (isFinite(d.ageS) ? " · heartbeat " + fmtDur(d.ageS) + " ago" : "");
    }
    _indicators() {
      var ind = this.state.indicators || {};
      var names = [["vercel_relay", "Vercel relay"], ["rpipe_17e", "17e rpipe"], ["parcel", "parcel"], ["ack", "ack"]];
      return '<div class="rt-ind">' + names.map(function (n) { var v = ind[n[0]] || "unknown"; var c = v === "ok" ? "ok" : v === "warn" ? "warn" : v === "bad" ? "bad" : ""; return '<span><i class="rt-led ' + c + '"></i>' + n[1] + "</span>"; }).join("") + "</div>";
    }
    _tools(expanded) {
      return '<div class="rt-tools">' +
        '<button class="rt-btn probe" data-act="probe">▶ PROBE NOW</button>' +
        (expanded ? '<button class="rt-btn" data-act="collapse">Collapse</button>' : '<button class="rt-btn" data-act="expand">Expand activity</button>') +
        '<span class="rt-btn turbo" aria-label="UNLI TURBO permanent">⚡ UNLI TURBO</span>' +
        '<button class="rt-btn force" data-act="force">Force Poll</button>' +
        '<button class="rt-btn" data-act="clear">CLEAR BUFFER</button>' +
        '<button class="rt-btn" data-act="theme" title="Switch theme">' + (this.ui.theme === "fluid" ? "◇ bracket" : "✦ fluid") + "</button>" +
        "</div>";
    }
    _laneMenu() {
      var self = this;
      return '<div class="rt-lane"><button data-act="lane" aria-haspopup="listbox" aria-expanded="' + this.ui.laneOpen + '"><span><span class="ck">✓</span> ' + esc(this.ui.lane) + '</span><span>▾</span></button>' +
        (this.ui.laneOpen ? '<div class="rt-menu" role="listbox">' + LANES.map(function (l) { return '<button role="option" data-act="pick-lane" data-lane="' + esc(l) + '"><span class="ck">' + (l === self.ui.lane ? "✓" : "") + "</span>" + esc(l) + "</button>"; }).join("") + "</div>" : "") + "</div>";
    }
    _progress(d) {
      var pct = d.steps.length ? Math.round(100 * d.done / d.steps.length) : 0;
      return '<div class="rt-bar" role="progressbar" aria-valuenow="' + d.done + '" aria-valuemax="' + d.steps.length + '"><span style="width:' + pct + '%"></span></div>';
    }
    _pill(d) {
      var s = this.state;
      var fly = (s.registry || []).map(function (r) { return esc(r.app); }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(" · ");
      return '<section class="rt-pill" aria-label="RTRACER Live Status Pill">' +
        '<div class="rt-pill-top"><span class="rt-bolt">⚡</span><span class="rt-pill-title">THUNDR <small>awake</small></span>' + this._simBadge() + '<span class="rt-count">' + d.done + "/" + d.steps.length + ' done</span></div>' +
        this._progress(d) +
        '<div class="rt-now"><span class="rt-dots"><i></i><i></i><i></i></span><b>' + esc(this._nowText(d)) + "</b></div>" +
        this._indicators() +
        '<div class="rt-fly">Micro Fly: ' + fly + " · " + (s.seats || []).length + ' seats · ⚡ UNLI TURBO · poll ' + (POLL_MS / 1000) + 's</div>' +
        this._tools(false) +
        "</section>";
    }
    _statusBadge(d) {
      if (d.steps.length && d.done === d.steps.length) return '<span class="rt-badge done">DONE ' + d.done + "/" + d.steps.length + "</span>";
      return '<span class="rt-badge prog">IN PROGRESS</span>';
    }
    _drawer(d) {
      var s = this.state, now = Date.now();
      var started = parseTime(s.started_at);
      var elapsed = isFinite(started) ? (now - started) / 1000 : NaN;
      var html = '<section class="rt-drawer" aria-label="RTRACER Execution Trace Drawer">' +
        '<div class="rt-head"><span class="rt-brand">RTRACER <em>· THUNDR SHELL — LIVE</em></span>' + this._statusBadge(d) + this._simBadge() +
        '<span class="rt-btn turbo">⚡ UNLI TURBO</span><span class="rt-spacer"></span><span class="rt-elapsed">⏱ ' + fmtDur(elapsed) + "</span>" +
        '<button class="rt-ctl" data-act="theme">' + (this.ui.theme === "fluid" ? "◇ bracket" : "✦ fluid") + '</button><button class="rt-x" data-act="collapse" aria-label="Close drawer">✕</button></div>' +
        '<div class="rt-title">' + esc(redactText(s.title || "Execution trace")) + "</div>" +
        '<div class="rt-sub"><span>queue ' + esc(s.queue == null ? 0 : s.queue) + "</span><span>acks " + esc(s.acks == null ? 0 : s.acks) + "</span><span>accepted " + esc(s.accepted == null ? 0 : s.accepted) + "</span>" +
        "<span>heartbeat " + (isFinite(d.ageS) ? fmtDur(d.ageS) + " ago" : "none") + "</span>" +
        "<span>entry_sha " + esc(s.entry_sha || "—") + "</span><span>poll " + (POLL_MS / 1000) + "s</span></div>" +
        this._tools(true) + this._laneMenu() +
        '<div class="rt-nowblk"><div class="rt-now"><span class="rt-dots"><i></i><i></i><i></i></span><span class="lbl">NOW ▶</span><b>' + esc(this._nowText(d)) + "</b>" + (s.holding ? '<span class="rt-holding">HOLDING</span>' : "") + "</div>" + this._progress(d) + "</div>" +
        this._indicators();
      if (this.ui.view === "registry") html += this._registry();
      else if (this.ui.view === "seats") html += this._seats();
      else html += this._trace(d);
      html += this._directCmds() + this._feed() +
        '<div class="rt-foot"><span>RTRACER ' + VERSION + " · " + esc(this.ui.lane) + " · RENJIN | KROG | THUNDR | GEMINI | MUSE</span><span>" + (this.src.mode === "live" ? "live source" : "simulated values · not live readings") + "</span></div>" +
        "</section>";
      return html;
    }
    _trace(d) {
      var sel = this.ui.selected;
      if (!sel || !d.steps.some(function (x) { return x.key === sel; })) {
        var act = d.steps.filter(function (x) { return x.effective === "active"; })[0];
        sel = act ? act.key : (d.steps[0] && d.steps[0].key);
      }
      var fluid = this.ui.theme === "fluid";
      var rail = '<div class="rt-rail-wrap"><ol class="rt-rail' + (fluid ? "" : " rt-steplist") + '">' + d.steps.map(function (st, i) {
        var e = st.effective;
        var icon = e === "done" ? '<span class="rt-tick">✓</span>' : e === "pending" ? "·" : "";
        var right = e === "done" ? "done · " + fmtDur(RTracer._stepElapsed(st)) : e === "active" ? "Working… " + fmtDur(RTracer._stepElapsed(st)) : "pending";
        var note = st.key === "capture_buni" && e !== "done" ? "frame_proof_owed" : "";
        return '<li class="' + (st.effective === "done" ? "lit" : "") + '"><button class="rt-step ' + e + (st.key === sel ? " sel" : "") + '" data-act="select" data-key="' + esc(st.key) + '" aria-pressed="' + (st.key === sel) + '">' +
          '<span class="rt-node">' + icon + '</span><span class="rt-step-label"><span class="n">' + esc(st.label) + '</span><span class="k">' + esc(st.key) + (note ? " · " + note : "") + '</span></span><span class="rt-step-state">' + esc(right) + "</span></button></li>";
      }).join("") + "</ol></div>";
      var step = d.steps.filter(function (x) { return x.key === sel; })[0];
      return '<div class="rt-panes">' + rail + '<div class="rt-detail">' + (step ? this._detail(step, d) : "") + "</div></div>";
    }
    static _stepElapsed(st) {
      var a = parseTime(st.started_at); if (!isFinite(a)) return NaN;
      var b = parseTime(st.ended_at); return ((isFinite(b) ? b : Date.now()) - a) / 1000;
    }
    _detail(st, d) {
      var e = st.effective;
      var rows = [];
      function row(k, v, cls) { rows.push("<dt>" + esc(k) + "</dt><dd" + (cls ? ' class="' + cls + '"' : "") + ">" + v + "</dd>"); }
      row("status", esc(e) + (st.key === "capture_buni" && e !== "done" ? " · frame_proof_owed" : ""), e === "done" ? "ok" : e === "stale" ? "owed" : "");
      row("op", esc(st.op || "—") + (st.op_note ? ' <span class="owed">· ' + esc(st.op_note) + "</span>" : ""));
      row("seat", esc(st.seat || "—"));
      row("space_rid", esc(st.space_rid || "—"));
      row("mode", esc(st.mode || "unli turbo · 2s"));
      row("lane", esc(st.lane || "KROG → RMCP"));
      row("token_present", "false · never read by RTRACER");
      row("freshness", isFinite(d.ageS) ? "heartbeat " + fmtDur(d.ageS) + " ago" : "no heartbeat");
      var cmd = redactText(st.command || "");
      row("command", '<code class="rt-cmd" aria-readonly="true">' + esc(cmd || "—") + "</code>");
      row("bytes", "in " + esc(st.bytes_in || 0) + " B · out " + esc(st.bytes_out || 0) + " B");
      row("exit_code", st.exit_code === null || st.exit_code === undefined ? "—" : esc(st.exit_code), st.exit_code === 0 ? "ok" : "");
      row("ack_sha256", st.ack_sha256 ? esc(st.ack_sha256) : "—", st.ack_sha256 ? "ok" : "");
      row("frame_sha256", st.frame_sha256 ? esc(st.frame_sha256) : (st.key === "capture_buni" ? "frame_proof_owed" : "—"), st.frame_sha256 ? "ok" : st.key === "capture_buni" ? "owed" : "");
      var rc = typeof st.receipt === "string" && /^file:\/\//.test(st.receipt) ? st.receipt : "";
      row("receipt", rc ? '<span class="rt-receipt">' + esc(rc) + "</span>" : "—");
      var out = Array.isArray(st.output) ? st.output : (st.output ? [st.output] : []);
      return '<div class="rt-dh"><h3>' + esc(st.label) + '</h3><span class="k">' + esc(st.key) + '</span></div><dl class="rt-kv">' + rows.join("") + "</dl>" +
        '<pre class="rt-out">' + (out.length ? out.map(function (l) { return esc(redactText(typeof l === "string" ? l : (l && l.text) || JSON.stringify(l))); }).join("\n") : "(no output yet)") + "</pre>";
    }
    _feed() {
      var s = this.state;
      var lines = (Array.isArray(s.feed) ? s.feed : []).concat(this._localFeed || []);
      var cut = this.ui.clearedAt;
      lines = lines.filter(function (l) { var t = parseTime(l.at); return !cut || !isFinite(t) || t > cut; });
      lines.sort(function (a, b) { return (parseTime(b.at) || 0) - (parseTime(a.at) || 0); });
      this._feedLines = lines;
      var body = lines.length ? lines.map(function (l, i) {
        var b = String(l.badge || "FEED").toUpperCase();
        var cls = b === "NOW" ? "now" : b === "LIVE" ? "live" : b === "WARN" ? "warn" : "feed";
        return '<div class="rt-feedline" data-i="' + i + '"><span class="ts">' + esc(fmtClock(parseTime(l.at))) + '</span><span class="bd ' + cls + '">' + esc(b) + '</span><span class="msg">' + esc(redactText(l.text || "")) + "</span></div>";
      }).join("") : '<div class="rt-feedline"><span class="ts"></span><span class="bd feed">FEED</span><span class="msg">buffer cleared · waiting for next line</span></div>';
      return '<div class="rt-feed"><h4>LIVE FEED · newest first</h4><pre class="lines" data-feed>' + body + '</pre><div class="rt-feedcount">' + lines.length + ' line' + (lines.length === 1 ? "" : "s") + ' · unlimited buffer</div></div>';
    }
    _registry() {
      var reg = this.state.registry || [];
      return '<div class="rt-reg"><table><caption>MICRO FLY VERSION REGISTRY · example values unless LIVE</caption><thead><tr><th>App</th><th>Seat</th><th>Version</th><th>Micro Fly</th></tr></thead><tbody>' +
        reg.map(function (r) { return "<tr><td>" + esc(r.app) + "</td><td>" + esc(r.seat) + '</td><td class="' + (r.update ? "upd" : "") + '">' + esc(r.version) + (r.update ? '<span class="flag">[update' + (r.newest ? " → " + esc(r.newest) : "") + "]</span>" : "") + "</td><td>" + esc(r.fly || "") + "</td></tr>"; }).join("") +
        "</tbody></table></div>" + this._seats();
    }
    _seats() {
      var seats = this.state.seats || [];
      return '<div class="rt-seats"><span>RMCP ' + seats.length + " seats:</span>" + seats.map(function (x) { return "<span>" + esc(typeof x === "string" ? x : x.name || "") + "</span>"; }).join("") + "</div>";
    }
  }
  RTracer._stepElapsed = RTracer._stepElapsed;
  if (!customElements.get("r-tracer")) customElements.define("r-tracer", RTracer);

  window.addEventListener("message", function (ev) {
    var m = ev && ev.data;
    if (!m || typeof m !== "object" || m.type !== "rtracer:setState" || !m.state) return;
    instances.forEach(function (el) { var o = m.state; el.setState(o); el.src.mode = o.simulated === false ? "live" : "snapshot"; el.render(); });
  });
  function primary() { return instances[0] || document.querySelector("r-tracer"); }
  window.RTRACER = {
    version: VERSION,
    pollMs: POLL_MS,
    allowedOps: ALLOWED_OPS.slice(),
    stepKeys: STEP_KEYS.slice(),
    load: function (url) { var el = primary(); return el ? el.load(url) : Promise.resolve(false); },
    setState: function (obj) { var el = primary(); return el ? el.setState(obj) : false; },
    startDemo: function () { var el = primary(); if (el) el.startDemo(); },
    setMode: function (m) { if (primary()) primary().setMode(m); },
    setTheme: function (t) { var el = primary(); if (el) el.setTheme(t); },
    expand: function () { var el = primary(); if (el) el.expand(); },
    collapse: function () { var el = primary(); if (el) el.collapse(); },
    probeNow: function () { var el = primary(); return el ? el.probeNow() : null; },
    stream: function (url) { var el = primary(); return el ? el.stream(url) : false; },
    forcePoll: function () { var el = primary(); return el ? el.forcePoll() : null; },
    clearBuffer: function () { var el = primary(); if (el) el.clearBuffer(); },
    getState: function () { var el = primary(); return el ? clone(el.state) : null; },
    getDerived: function () { var el = primary(); return el ? el.getDerived() : null; },
    redact: redactText,
    derive: deriveSteps,
    instances: function () { return instances.slice(); }
  };
})();
