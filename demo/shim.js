// Browser build: runs the real worker/ backend inside the page against an
// in-memory SQLite (sql.js), and links players through the Claude artifact
// runtime:
//   room  presence -> live players + chat of whoever has the page open now
//         sreq/sres -> /api/sports calls go to one elected "host" page, so
//                      everyone in a match shares one authoritative state
//         sstate    -> host shares office_sport rows (survives host handover)
//   db    players/<uid>         shared scores, office, likes, friends, results
//         reports/<uid>         quest attempts + wishes (admins read)
//         admin/state           notices, quest settings, layouts, board edits
//         data/users/<uid>/save private token + shot attempts
// Admin pages open in an in-page panel for the artifact's owner and editors.
// Without the runtime (e.g. opened as a plain file) it still runs solo.
import worker from "../worker/index.js";
import migrations from "virtual:migrations";
import { rooms as roomInfo } from "../src/room-data.js";

const TOKEN_KEY = "msc-virtual-office-v18-player";
const hex32 = /^[a-f0-9]{32}$/;
const PRESENCE_COLS = ["id", "name", "room", "x", "z", "rotation", "emote", "seat", "avatar_style", "meeting_channel", "meeting_since"];
const CHAT_COLS = ["sender", "request_id", "name", "body", "recipient", "sent_at", "channel"];
const ROW_LIMIT = 300;
const anyone = () => true;
// table -> [owner check for incoming rows, WHERE clause for my rows (one ? = my pid)]
const SHARED = {
  basketball_score: [(r, p) => r.player === p, "player = ?"],
  basketball_rhythm_score: [(r, p) => r.player === p, "player = ?"],
  shared_office: [(r, p) => r.player === p, "player = ?"],
  office_like: [(r, p) => r.visitor === p, "visitor = ?"],
  office_friend: [(r, p) => r.requester === p || r.recipient === p, "(requester = ?1 OR recipient = ?1)"],
  // match results are written by the match host for every lane
  swimming_result: [anyone, "? IS NOT NULL"],
  pingpong_result: [anyone, "? IS NOT NULL"],
};
const REPORTS = {
  assessment_attempt: [(r, p) => r.player === p, "player = ?"],
  shrine_wish: [(r, p) => r.sender === p, "sender = ?"],
};
const PRIVATE = {
  basketball_attempt: [(r, p) => r.player === p, "player = ?"],
  basketball_rhythm_attempt: [(r, p) => r.player === p, "player = ?"],
};
const ADMIN_TABLES = ["office_monthly_notice", "monthly_quest_settings", "monthly_quest_history", "room_layout_draft",
  "room_layout_versions", "sport_board_reset", "sport_board_override"];

let sqlite;
let env;
let myPid = "";
const status = (text) => { const el = document.getElementById("demo-boot"); if (el) el.textContent = text; };
const toast = (text) => {
  const el = document.createElement("div");
  el.textContent = text;
  el.style.cssText = "position:fixed;left:50%;bottom:1rem;transform:translateX(-50%);max-width:90vw;padding:.6rem 1rem;border-radius:.6rem;background:#122c3e;border:1px solid #315064;color:#f1f8fc;font:15px system-ui,sans-serif;z-index:1000";
  document.body.append(el);
  setTimeout(() => el.remove(), 4000);
};

// ---------- SQLite + D1-shaped adapter ----------
const args = (values) => values.map((v) => (typeof v === "boolean" ? Number(v) : v === undefined ? null : v));
function rows(query, values = []) {
  const stmt = sqlite.prepare(query);
  try {
    stmt.bind(args(values));
    const out = [];
    while (stmt.step()) out.push(stmt.getAsObject());
    return out;
  } finally {
    stmt.free();
  }
}
function d1() {
  const lastId = () => sqlite.exec("SELECT last_insert_rowid()")[0]?.values[0][0] ?? 0;
  return {
    prepare(query) {
      const bind = (...values) => ({
        query, values,
        first: async (col) => { const r = rows(query, values)[0] ?? null; return col && r ? r[col] : r; },
        run: async () => { rows(query, values); return { success: true, meta: { changes: sqlite.getRowsModified(), last_row_id: lastId() } }; },
        all: async () => ({ success: true, results: rows(query, values) }),
        raw: async () => rows(query, values).map(Object.values),
      });
      return { ...bind(), bind };
    },
    async batch(list) {
      sqlite.exec("SAVEPOINT b");
      try {
        const out = list.map(({ query, values }) => ({ success: true, results: rows(query, values), meta: { changes: sqlite.getRowsModified() } }));
        sqlite.exec("RELEASE b");
        return out;
      } catch (e) {
        sqlite.exec("ROLLBACK TO b; RELEASE b");
        throw e;
      }
    },
    async exec(sql) { sqlite.exec(sql); return { count: 1 }; },
  };
}

// ---------- row helpers (remote data is untrusted: bound params only) ----------
const tableCols = {};
const colsOf = (t) => (tableCols[t] ??= rows(`PRAGMA table_info(${t})`).map((c) => c.name));
const clean = (v) => (v === null || typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" ? v.slice(0, 200000) : undefined);
function upsert(table, row, mode = "OR REPLACE") {
  const cols = colsOf(table).filter((c) => Object.hasOwn(row, c) && clean(row[c]) !== undefined);
  if (!cols.length) return;
  try {
    rows(`INSERT ${mode} INTO ${table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`, cols.map((c) => clean(row[c])));
  } catch { /* constraint or bad row: skip */ }
}
function mergeFriend(row) {
  upsert("office_friend", row, "OR IGNORE");
  try {
    rows(`UPDATE office_friend SET accepted_at = coalesce(accepted_at, ?), closeness = max(closeness, ?), last_day = max(last_day, ?)
      WHERE requester = ? AND recipient = ?`, [clean(row.accepted_at) ?? null, Number(row.closeness) || 0, Number(row.last_day) || -1, row.requester, row.recipient]);
  } catch { /* skip */ }
}
const basketballCut = () => rows("SELECT cut_at FROM sport_board_reset WHERE sport = 'basketball'")[0]?.cut_at ?? 0;
function purgeBeforeCut() {
  const cut = basketballCut();
  if (!cut) return;
  rows("DELETE FROM basketball_rhythm_score WHERE streak_at < ?", [cut]);
  rows("DELETE FROM basketball_rhythm_attempt WHERE starts_at < ?", [cut]);
}
function applyTables(tables, pid, allowed) {
  if (!tables || typeof tables !== "object") return;
  for (const [table, [owns]] of Object.entries(allowed)) {
    const list = Array.isArray(tables[table]) ? tables[table].slice(0, ROW_LIMIT) : [];
    for (const row of list) {
      if (!row || typeof row !== "object" || !owns(row, pid)) continue;
      if (table === "office_friend") mergeFriend(row); else upsert(table, row);
    }
  }
  purgeBeforeCut();
}
function collect(allowed) {
  const out = {};
  for (const [table, [, where]] of Object.entries(allowed)) {
    out[table] = rows(`SELECT * FROM ${table} WHERE ${where} ORDER BY rowid DESC LIMIT ${ROW_LIMIT}`, [myPid]);
  }
  return out;
}

async function pidOf(token) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(hash).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}
const randomHex = (n = 16) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");
const within = (promise, ms) => Promise.race([promise, new Promise((r) => setTimeout(() => r(null), ms))]);

// ---------- persistence (db) ----------
let db = null;
let uid = null;
let isAdmin = false;
let temporary = false; // second tab/device of the same person: separate, unsaved character
const last = {};
async function writeIfChanged(path, key, body) {
  const text = JSON.stringify(body);
  if (last[key] === text) return;
  await db.doc(path).set({ ...JSON.parse(text), pid: myPid, at: Date.now() });
  last[key] = text;
}
let saving = false;
let saveTimer = 0;
async function save() {
  if (!db || !uid || saving || temporary) return;
  saving = true;
  try {
    await writeIfChanged(`players/${uid}`, "shared", { tables: collect(SHARED) });
    await writeIfChanged(`reports/${uid}`, "reports", { tables: collect(REPORTS) });
    await writeIfChanged(`data/users/${uid}/save`, "private", { token: globalThis.__mscToken, tables: collect(PRIVATE) });
  } catch (e) {
    console.warn("[save]", e?.code ?? e);
  } finally {
    saving = false;
  }
}
const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 2500); };

function adminSnapshot(versionsPerRoom) {
  const tables = {};
  for (const t of ADMIN_TABLES) tables[t] = rows(`SELECT * FROM ${t} ORDER BY rowid DESC LIMIT 400`);
  tables.room_layout_versions = rows(`SELECT * FROM room_layout_versions v WHERE
    (SELECT COUNT(*) FROM room_layout_versions w WHERE w.room = v.room AND w.id > v.id) < ? ORDER BY id`, [versionsPerRoom]);
  return tables;
}
let adminTimer = 0;
async function saveAdmin() {
  if (!db || !isAdmin) return;
  try {
    let tables = adminSnapshot(5);
    if (JSON.stringify(tables).length > 240000) tables = adminSnapshot(1);
    await writeIfChanged("admin/state", "admin", { tables });
  } catch (e) {
    toast("บันทึกการตั้งค่าผู้ดูแลไม่สำเร็จ: " + (e?.code ?? "error"));
  }
}
const scheduleAdminSave = () => { clearTimeout(adminTimer); adminTimer = setTimeout(saveAdmin, 800); };
function applyAdmin(data) {
  const tables = data?.tables;
  if (!tables || typeof tables !== "object") return;
  sqlite.exec("SAVEPOINT a");
  try {
    for (const t of ADMIN_TABLES) {
      if (!Array.isArray(tables[t])) continue;
      rows(`DELETE FROM ${t}`);
      for (const row of tables[t].slice(0, 2000)) if (row && typeof row === "object") upsert(t, row);
    }
    sqlite.exec("RELEASE a");
  } catch {
    sqlite.exec("ROLLBACK TO a; RELEASE a");
  }
  purgeBeforeCut();
  scheduleSave();
}

// ---------- live players (room) ----------
let room = null;
const peerPid = new Map(); // peer label -> pid
let lastPresence = "";
function applyPeer(peer) {
  const p = peer.presence;
  if (!p || typeof p.pid !== "string" || !hex32.test(p.pid) || p.pid === myPid) return;
  peerPid.set(peer.peer, p.pid);
  const row = p.row && typeof p.row === "object" ? p.row : null;
  if (row && row.id === p.pid && typeof row.name === "string" && row.name.length <= 24) {
    const picked = Object.fromEntries(PRESENCE_COLS.filter((c) => Object.hasOwn(row, c)).map((c) => [c, row[c]]));
    upsert("office_presence", { ...picked, seen: Date.now() });
  }
  for (const m of Array.isArray(p.chat) ? p.chat.slice(0, 12) : []) {
    if (!m || m.sender !== p.pid || typeof m.body !== "string" || typeof m.channel !== "string") continue;
    upsert("office_chat", Object.fromEntries(CHAT_COLS.map((c) => [c, m[c] ?? null])), "OR IGNORE");
  }
}
let pill = null;
function showOnline() {
  if (!room) return;
  const pids = new Set([myPid]);
  const others = new Map();
  for (const p of room.peers()) {
    const pid = p.presence?.pid;
    if (p.kind !== "viewer" || typeof pid !== "string") continue;
    pids.add(pid);
    const row = p.presence.row;
    if (pid !== myPid && row && typeof row.name === "string") {
      const place = typeof row.room === "string" && Object.hasOwn(roomInfo, row.room) ? roomInfo[row.room].name : "";
      others.set(pid, String(row.name).slice(0, 24) + (place ? " · " + place : ""));
    }
  }
  if (!pill) {
    pill = document.createElement("div");
    pill.setAttribute("role", "status");
    pill.style.cssText = "position:fixed;left:.75rem;bottom:.75rem;z-index:800;display:flex;align-items:center;gap:.45rem;padding:.35rem .7rem;border-radius:999px;background:#122c3e;border:1px solid #315064;color:#f1f8fc;font:13px system-ui,sans-serif;pointer-events:none";
    document.body.append(pill);
  }
  const n = pids.size;
  pill.innerHTML = `<span style="width:.55rem;height:.55rem;border-radius:50%;background:${room.connected() ? "#3ddc84" : "#f2a33a"}"></span>`;
  const names = [...others.values()];
  pill.append(room.connected() ? (n > 1 ? `ออนไลน์ ${n} คน: ` + names.slice(0, 4).join(", ") + (names.length > 4 ? " …" : "") : "ออนไลน์คนเดียว · ชวนเพื่อนเปิดลิงก์นี้") : "กำลังเชื่อมต่อ…");
  pill.style.maxWidth = "min(92vw, 46rem)";
}
function dropPeer(peer) {
  const pid = peerPid.get(peer.peer);
  peerPid.delete(peer.peer);
  if (pid && ![...peerPid.values()].includes(pid)) rows("DELETE FROM office_presence WHERE id = ?", [pid]);
}
function keepPeersFresh() {
  const pids = [...new Set(peerPid.values())];
  if (pids.length) rows(`UPDATE office_presence SET seen = ? WHERE id IN (${pids.map(() => "?").join(",")})`, [Date.now(), ...pids]);
}
function publishPresence() {
  if (!room) return;
  const row = rows(`SELECT ${PRESENCE_COLS.join(",")} FROM office_presence WHERE id = ?`, [myPid])[0];
  if (!row) return;
  let chat = rows(`SELECT ${CHAT_COLS.join(",")} FROM office_chat WHERE sender = ? AND sent_at >= ? ORDER BY id DESC LIMIT 8`, [myPid, Date.now() - 3600000]);
  let body = { pid: myPid, row, chat };
  while (new TextEncoder().encode(JSON.stringify(body)).length > 3600 && chat.length) {
    chat = chat.slice(0, -1);
    body = { pid: myPid, row, chat };
  }
  const text = JSON.stringify(body);
  if (text === lastPresence) return;
  lastPresence = text;
  room.presence(body).catch(() => {});
}

// ---------- sports host ----------
const myPeer = () => room?.peers().find((p) => p.sameTab)?.peer ?? null;
function sportsHost() {
  if (!room?.connected()) return null;
  const players = room.peers().filter((p) => p.kind === "viewer" && typeof p.presence?.pid === "string").map((p) => p.peer);
  const me = myPeer();
  if (me && !players.includes(me)) players.push(me);
  return players.sort()[0] ?? null;
}
const pending = new Map();
let lastState = 0;
function shareSportState() {
  if (!room || Date.now() - lastState < 700) return;
  lastState = Date.now();
  for (const row of rows("SELECT sport, state, revision FROM office_sport")) {
    if (row.state.length < 3500) room.emit("sstate", row).catch(() => {});
  }
}
function remoteSports(host, body) {
  const id = randomHex(8);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve(new Response(JSON.stringify({ error: "เชื่อมต่อผู้เล่นที่เป็นเจ้าภาพไม่ทัน ลองใหม่อีกครั้ง" }), { status: 503, headers: { "Content-Type": "application/json" } }));
    }, 3800);
    pending.set(id, (data) => {
      clearTimeout(timer);
      resolve(new Response(typeof data.body === "string" ? data.body : "{}", { status: Number(data.status) || 200, headers: { "Content-Type": "application/json" } }));
    });
    room.emit("sreq", { id, to: host, body }).catch(() => {});
  });
}
function listenSports() {
  room.on("sreq", async (msg) => {
    const data = msg.data;
    if (!data || data.to !== myPeer() || typeof data.id !== "string" || typeof data.body !== "string" || data.body.length > 4000) return;
    const response = await callWorker("/api/sports", "POST", { "Content-Type": "application/json" }, data.body);
    let body = await response.text();
    let code = response.status;
    if (body.length > 3800) { body = JSON.stringify({ error: "ข้อมูลการแข่งยาวเกินไป" }); code = 503; }
    room.emit("sres", { id: data.id, to: msg.peer, status: code, body }).catch(() => {});
    shareSportState();
  }, () => {});
  room.on("sres", (msg) => {
    const data = msg.data;
    if (data?.to === myPeer()) pending.get(data.id)?.(data);
    pending.delete(data?.id);
  }, () => {});
  room.on("sstate", (msg) => {
    const r = msg.data;
    if (msg.sameTab || !r || typeof r.sport !== "string" || typeof r.state !== "string" || !Number.isInteger(r.revision)) return;
    const mine = rows("SELECT revision FROM office_sport WHERE sport = ?", [r.sport])[0];
    if (!mine || mine.revision < r.revision) upsert("office_sport", r);
  }, () => {});
}

// ---------- worker calls ----------
let adminCookie = "";
async function callWorker(path, method, headerInit, body) {
  const local = new URL(path, location.origin);
  const forwarded = new Request(local, { method, headers: headerInit, body: ["GET", "HEAD"].includes(method) ? undefined : body });
  const headers = new Headers(forwarded.headers);
  headers.set("Origin", location.origin);
  if (adminCookie) headers.set("Cookie", "msc_admin=" + adminCookie);
  const shim = new Proxy(forwarded, {
    get(target, key) {
      if (key === "headers") return headers;
      const value = target[key];
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  keepPeersFresh();
  try {
    return await worker.fetch(shim, env);
  } catch (error) {
    console.error("[api]", path, error);
    return new Response(JSON.stringify({ error: "demo" }), { status: 503, headers: { "Content-Type": "application/json" } });
  }
}

const NO_SAVE = new Set(["/api/presence", "/api/chat", "/api/leave", "/api/sports"]);
function installFetch() {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const at = url.pathname.indexOf("/api/");
    if (url.origin !== location.origin || at < 0) return realFetch(input, init);
    const path = url.pathname.slice(at);
    const body = ["GET", "HEAD"].includes(request.method) ? undefined : await request.text();
    if (path === "/api/sports" && room) {
      const host = sportsHost();
      if (host && host !== myPeer()) return remoteSports(host, body);
    }
    const response = await callWorker(path + url.search, request.method, request.headers, body);
    if (path === "/api/presence" || path === "/api/chat") publishPresence();
    else if (path === "/api/sports") { shareSportState(); scheduleSave(); }
    else if (path.startsWith("/api/admin/") && request.method === "POST") scheduleAdminSave();
    else if (request.method === "POST" && !NO_SAVE.has(path)) scheduleSave();
    return response;
  };
}

// ---------- admin panel ----------
async function adminSession(secret) {
  const session = (Date.now() + 28800000) + "." + crypto.randomUUID();
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(session));
  return session + "." + Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}
let panel = null;
function closeAdmin() { panel?.remove(); panel = null; }
async function openAdmin(path, method = "GET", form = null) {
  if (!panel) {
    panel = document.createElement("div");
    panel.style.cssText = "position:fixed;inset:0;z-index:900;display:grid;grid-template-rows:auto 1fr;background:#081726";
    const bar = document.createElement("div");
    bar.style.cssText = "display:flex;gap:.5rem;align-items:center;justify-content:space-between;padding:.5rem 1rem;color:#f1f8fc;font:15px system-ui,sans-serif";
    const title = document.createElement("strong");
    title.textContent = "ผู้ดูแลเกม · บันทึกให้ทุกคนอัตโนมัติ";
    const close = document.createElement("button");
    close.textContent = "กลับหน้าเกม";
    close.className = "nav-link";
    close.onclick = closeAdmin;
    bar.append(title, close);
    const frame = document.createElement("iframe");
    frame.title = "ผู้ดูแลเกม";
    frame.style.cssText = "border:0;width:100%;height:100%;background:#eaf2fa";
    panel.append(bar, frame);
    document.body.append(panel);
  }
  const frame = panel.querySelector("iframe");
  let response = await callWorker(path, method, form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}, form ?? undefined);
  if (method === "POST") scheduleAdminSave();
  for (let hops = 0; hops < 5 && response.status >= 300 && response.status < 400; hops++) {
    const next = response.headers.get("Location") ?? "/admin";
    if (next === "/" || next === "/game.html") return closeAdmin();
    path = next;
    response = await callWorker(next, "GET", {});
  }
  const type = response.headers.get("Content-Type") ?? "";
  let html = await response.text();
  if (!type.includes("html")) html = `<pre style="white-space:pre-wrap;font:14px monospace;padding:1rem">${html.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c])}</pre>`;
  const head = `<script>window.fetch=parent.fetch;window.__mscPreview=parent.__mscPreview;</script>` +
    `<script type="importmap">${document.querySelector('script[type="importmap"]')?.textContent ?? "{}"}</script>`;
  html = html.replace(/<script[^>]*src="\/admin-navigation\.js"[^>]*><\/script>/g, "");
  html = /<head>/i.test(html) ? html.replace(/<head>/i, "<head>" + head) : html.replace(/<html[^>]*>/i, (m) => m + head);
  frame.onload = () => wireFrame(frame, path);
  frame.srcdoc = html;
}
function wireFrame(frame, current) {
  const doc = frame.contentDocument;
  if (!doc) return;
  doc.addEventListener("click", (event) => {
    const a = event.target.closest?.("a[href]");
    if (!a) return;
    const href = a.getAttribute("href");
    if (!href || href.startsWith("#") || /^https?:/i.test(href) && !href.startsWith(location.origin)) return;
    event.preventDefault();
    const target = new URL(href, location.origin + current);
    if (target.pathname === "/" || target.pathname === "/game.html") return closeAdmin();
    openAdmin(target.pathname + target.search);
  });
  doc.addEventListener("submit", (event) => {
    const formEl = event.target;
    event.preventDefault();
    const method = (formEl.getAttribute("method") || "GET").toUpperCase();
    const action = new URL(formEl.getAttribute("action") || current, location.origin + current);
    const params = new URLSearchParams(new doc.defaultView.FormData(formEl, event.submitter));
    if (method === "GET") openAdmin(action.pathname + "?" + params);
    else openAdmin(action.pathname + action.search, "POST", params.toString());
  });
}

// ---------- boot ----------
export async function boot() {
  status("กำลังโหลดฐานข้อมูล…");
  const sqlReady = window.initSqlJs().then((SQL) => {
    sqlite = new SQL.Database();
    for (const sql of migrations) sqlite.exec(sql);
  });
  installFetch();
  window.__mscPreview = () => toast("กดเผยแพร่ผัง แล้วกลับหน้าเกมเพื่อดูผลจริง");

  status("กำลังเชื่อมต่อผู้เล่นคนอื่น…");
  const use = (name) => (window.claude?.use ? within(window.claude.use(name).catch(() => null), 11000) : Promise.resolve(null));
  const [dbNs, user, roomNs] = await Promise.all([use("db"), use("user"), use("room")]);
  db = dbNs;
  room = roomNs;
  uid = user ? await within(user.id().catch(() => null), 5000) : null;
  isAdmin = Boolean(user && await within(Promise.resolve(user.canEdit?.()).catch(() => false), 5000));

  let saved = null;
  let report = null;
  if (db && uid) {
    const [a, b] = await Promise.all([
      within(db.doc(`data/users/${uid}/save`).get().catch(() => null), 8000),
      within(db.doc(`reports/${uid}`).get().catch(() => null), 8000),
    ]);
    saved = a?.exists ? a.data() : null;
    report = b?.exists ? b.data() : null;
  }
  // the same person in another tab/device would share one character and hide each other
  let otherTabPids = new Set();
  if (room) {
    await new Promise((r) => setTimeout(r, 1800));
    for (const p of room.peers()) if (!p.sameTab && p.isMe && typeof p.presence?.pid === "string") otherTabPids.add(p.presence.pid);
  }
  let token = typeof saved?.token === "string" && hex32.test(saved.token) ? saved.token : null;
  try { token ??= hex32.test(localStorage.getItem(TOKEN_KEY) ?? "") ? localStorage.getItem(TOKEN_KEY) : null; } catch { /* no storage */ }
  token ??= randomHex();
  try { localStorage.setItem(TOKEN_KEY, token); } catch { /* no storage */ }
  myPid = await pidOf(token);
  if (otherTabPids.has(myPid)) {
    temporary = true;
    token = randomHex();
    myPid = await pidOf(token);
  }
  globalThis.__mscToken = token;
  if (!temporary) try { localStorage.setItem(TOKEN_KEY, token); } catch { /* no storage */ }

  await sqlReady;
  const secret = randomHex(32);
  env = { DB: d1(), OFFICE_ADMIN_USER: "Admin", OFFICE_ADMIN_PASSWORD: randomHex(32), OFFICE_ADMIN_SESSION_KEY: secret };
  if (isAdmin) adminCookie = await adminSession(secret);

  if (db) {
    status("กำลังโหลดข้อมูลของทุกคน…");
    const adminDoc = await within(db.doc("admin/state").get().catch(() => null), 8000);
    if (adminDoc?.exists) applyAdmin(adminDoc.data());
    if (saved) applyTables(saved.tables, myPid, PRIVATE);
    if (report) applyTables(report.tables, myPid, REPORTS);
    const applyDoc = (doc, includeMine, allowed) => {
      const d = doc.data();
      if (!d || typeof d.pid !== "string" || !hex32.test(d.pid)) return;
      if (d.pid === myPid && !includeMine) return;
      applyTables(d.tables, d.pid, allowed);
    };
    const first = await within(db.collection("players").limit(1000).get().catch(() => null), 8000);
    first?.docs.forEach((doc) => applyDoc(doc, true, SHARED));
    db.collection("players").limit(1000).onSnapshot(
      (snap) => snap.docChanges().forEach((c) => c.type !== "removed" && applyDoc(c.doc, false, SHARED)), () => {});
    db.doc("admin/state").onSnapshot((snap) => snap.exists && snap.data()?.pid !== myPid && applyAdmin(snap.data()), () => {});
    if (isAdmin) {
      db.collection("reports").limit(1000).onSnapshot(
        (snap) => snap.docChanges().forEach((c) => c.type !== "removed" && applyDoc(c.doc, false, REPORTS)), () => {});
    }
    addEventListener("visibilitychange", () => document.visibilityState === "hidden" && save());
  }

  if (room) {
    room.onPeers((change) => {
      for (const peer of [...change.joined, ...change.updated]) if (!peer.sameTab) applyPeer(peer);
      for (const peer of change.left) dropPeer(peer);
      showOnline();
    }, () => {});
    room.onConnection(showOnline, () => {});
    listenSports();
  }

  const adminLink = document.getElementById("demo-admin");
  if (adminLink && isAdmin) {
    adminLink.hidden = false;
    adminLink.addEventListener("click", (event) => { event.preventDefault(); openAdmin("/admin"); });
  }
  document.getElementById("demo-boot")?.remove();
  showOnline();
  if (temporary) toast("เปิดเกมซ้อนอีกหน้าต่าง หน้านี้ใช้ตัวละครชั่วคราว (ไม่บันทึก)");
  // save the character right away, not only after the first mini-game
  if (db && uid && !temporary) setTimeout(save, 4000);
}

// exposed for the Node test harness only
export const __test = { callWorker, saveAdmin, get cookie() { return adminCookie; } };
