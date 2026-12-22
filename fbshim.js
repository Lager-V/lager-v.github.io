/* fbshim.js – leitet alte Firebase-Adressen auf die Vereins-Datenbank (Supabase) um.
   Die Apps rufen weiter fetch(".../pfad.json") und new EventSource(".../pfad.json") auf;
   dieses Skript übersetzt das in Datenbank-Aufrufe und Live-Ereignisse. */
(function (G) {
  "use strict";
  if (G.__fbshim) return; G.__fbshim = true;
  const SB = "https://cxxyhlgbdjxclqmezppo.supabase.co";
  const KEY = "sb_publishable_T9khc_UoaFLm2bzsTDDs8Q_0SlQBr4f";
  const MAP = [
    ["https://lager-52f88-default-rtdb.europe-west1.firebasedatabase.app", ""],
    ["https://dlrg-lst-default-rtdb.europe-west1.firebasedatabase.app", "lst"],
  ];
  const _fetch = G.fetch.bind(G);
  const _ES = G.EventSource;

  function parse(u) {
    u = String(u && u.url ? u.url : u);
    for (const [base, pre] of MAP) {
      if (u === base || u.startsWith(base + "/") || u.startsWith(base + ".json") || u.startsWith(base + "?")) {
        let rest = u.slice(base.length).split("?")[0].replace(/\.json$/, "");
        const segs = rest.split("/").filter(Boolean).map(s => { try { return decodeURIComponent(s) } catch (e) { return s } });
        if (pre) segs.unshift(pre);
        return segs.join("/");
      }
    }
    return null;
  }
  async function rpc(fn, args) {
    const r = await _fetch(SB + "/rest/v1/rpc/" + fn, {
      method: "POST", cache: "no-store",
      headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    if (!r.ok) { let t = ""; try { t = await r.text() } catch (e) { } throw Object.assign(new Error("DB " + r.status + " " + t), { status: r.status }); }
    return r.json();
  }
  G.__fbrpc = rpc;

  G.fetch = async function (input, init) {
    const p = parse(input);
    if (p === null) return _fetch(input, init);
    const m = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
    let body = init && init.body;
    try {
      let val = null;
      if (body != null && body !== "") val = JSON.parse(typeof body === "string" ? body : await new Response(body).text());
      let out;
      if (m === "GET") out = await rpc("fb_get", { p });
      else if (m === "PUT") out = await rpc("fb_put", { p, val });
      else if (m === "PATCH") out = await rpc("fb_patch", { p, val });
      else if (m === "POST") out = await rpc("fb_post", { p, val });
      else if (m === "DELETE") { await rpc("fb_put", { p, val: null }); out = null; }
      else throw Object.assign(new Error("Methode " + m), { status: 405 });
      return new Response(JSON.stringify(out === undefined ? null : out), { status: 200, headers: { "Content-Type": "application/json" } });
    } catch (e) {
      if (!e.status) throw e; // Netzwerkfehler wie bei fetch
      return new Response(JSON.stringify({ error: String(e.message) }), { status: e.status, headers: { "Content-Type": "application/json" } });
    }
  };

  /* ---------- Live-Verbindung (eine für alle Abos) ---------- */
  const subs = new Set();
  let ws = null, wsOk = false, ref = 0, hb = null, retry = 0, joined = false;
  function wsSend(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(Object.assign({ ref: String(++ref) }, o))) }
  function connect() {
    if (ws) return;
    try { ws = new G.WebSocket(SB.replace(/^http/, "ws") + "/realtime/v1/websocket?apikey=" + KEY + "&vsn=1.0.0") }
    catch (e) { ws = null; return later() }
    ws.onopen = () => {
      wsSend({ topic: "realtime:fbev", event: "phx_join", payload: { config: { broadcast: { self: false }, presence: { key: "" }, postgres_changes: [{ event: "INSERT", schema: "public", table: "fb_events" }], private: false } } });
      clearInterval(hb); hb = setInterval(() => { wsSend({ topic: "phoenix", event: "heartbeat", payload: {} }); subs.forEach(s => s.alive()) }, 25000);
    };
    ws.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data) } catch (e) { return }
      if (m.topic === "realtime:fbev" && m.event === "phx_reply") {
        if (m.payload && m.payload.status === "ok") { if (!joined) { joined = true; wsOk = true; retry = 0; subs.forEach(s => s.ready()) } }
        else { G.console && console.warn("Live-Verbindung abgelehnt", m.payload) }
      }
      if (m.event === "postgres_changes" && m.payload && m.payload.data) {
        const rec = m.payload.data.record || m.payload.data.new; if (rec) subs.forEach(s => s.ev(rec));
      }
      if (m.topic === "realtime:fbev" && (m.event === "phx_error" || m.event === "phx_close")) ws && ws.close();
    };
    ws.onclose = () => { ws = null; wsOk = false; joined = false; clearInterval(hb); subs.forEach(s => s.down()); later() };
    ws.onerror = () => { };
  }
  function later() { if (!subs.size) return; setTimeout(connect, Math.min(30000, 1000 * Math.pow(2, retry++))) }

  function under(a, b) { return b === "" || a === b || a.startsWith(b + "/") } // a liegt in/unter b

  class FakeES {
    constructor(url) {
      this.url = String(url); this.path = parse(url); this.readyState = 0; this._l = {};
      this.onopen = this.onmessage = this.onerror = null;
      subs.add(this); if (wsOk) setTimeout(() => this.ready()); else connect();
    }
    addEventListener(t, f) { (this._l[t] = this._l[t] || []).push(f) }
    removeEventListener(t, f) { this._l[t] = (this._l[t] || []).filter(x => x !== f) }
    _emit(t, data) {
      if (this.readyState === 2) return;
      const e = new G.MessageEvent(t, { data: data === undefined ? null : JSON.stringify(data) });
      (this._l[t] || []).slice().forEach(f => { try { f.call(this, e) } catch (x) { setTimeout(() => { throw x }) } });
      const h = this["on" + t]; if (typeof h === "function") try { h.call(this, e) } catch (x) { setTimeout(() => { throw x }) }
    }
    async _full() {
      try { const d = await rpc("fb_get", { p: this.path }); this._emit("put", { path: "/", data: d }) }
      catch (e) { this._emit("error") }
    }
    ready() { if (this.readyState === 2) return; const first = this.readyState !== 1; this.readyState = 1; if (first) this._emit("open"); this._full() }
    down() { if (this.readyState === 2) return; this.readyState = 0; this._emit("error") }
    alive() { if (this.readyState === 1) this._emit("keep-alive") }
    ev(r) {
      if (this.readyState !== 1) return;
      const S = this.path, P = r.path || "";
      if (r.op === "reload") {
        if (under(S, P)) this._full();
        else if (under(P, S)) rpc("fb_get", { p: P }).then(d => this._emit("put", { path: "/" + P.slice(S.length).replace(/^\//, ""), data: d })).catch(() => this._full());
        return;
      }
      if (under(P, S)) { // Änderung innerhalb des Abos
        const rel = "/" + P.slice(S.length).replace(/^\//, "");
        this._emit(r.op === "patch" ? "patch" : "put", { path: rel, data: r.data });
      } else if (under(S, P)) { // Änderung oberhalb: betroffenen Teil herausziehen
        const restSegs = S.slice(P.length).replace(/^\//, "").split("/");
        if (r.op === "put") { let d = r.data; for (const k of restSegs) d = d && typeof d === "object" ? d[k] : undefined; this._emit("put", { path: "/", data: d === undefined ? null : d }) }
        else {
          const d = r.data || {}, out = {}; let any = false, full = false;
          for (const k of Object.keys(d)) {
            const kp = (P ? P + "/" : "") + k.split("/").filter(Boolean).join("/");
            if (under(kp, S)) { any = true; out[kp.slice(S.length).replace(/^\//, "") || ""] = d[k] }
            else if (under(S, kp)) full = true;
          }
          if (full) this._full();
          else if (any) { if ("" in out) this._emit("put", { path: "/", data: out[""] }); else this._emit("patch", { path: "/", data: out }) }
        }
      }
    }
    close() { this.readyState = 2; subs.delete(this) }
  }
  FakeES.CONNECTING = 0; FakeES.OPEN = 1; FakeES.CLOSED = 2;

  G.EventSource = function (url, opt) {
    if (parse(url) === null) { if (!_ES) throw new Error("EventSource fehlt"); return new _ES(url, opt) }
    return new FakeES(url);
  };
  G.EventSource.CONNECTING = 0; G.EventSource.OPEN = 1; G.EventSource.CLOSED = 2;
})(typeof window !== "undefined" ? window : globalThis);
