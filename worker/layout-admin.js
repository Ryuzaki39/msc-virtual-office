import { adminIdentity, layoutPasswordHash, layoutUsername } from "./admin.js";
import { layoutSchema, readStoredLayout } from "../src/layout-data.js";
import { campusElevatorBuildings, rooms } from "../src/room-data.js";
import { hydrateRoomLayout, roomLayoutDefaults } from "../src/rooms.js";
import { validateOfficeLayout } from "../src/layout-validation.js";
import { json } from "./quest-report.js";


const versions = "room_layout_versions";
const denied = () => json({ error: "บัญชีนี้ไม่มีสิทธิ์ทำรายการ" }, 403);
const conflict = () => json({ error: "มีการเปลี่ยนร่างหรือผังสด กรุณาโหลดข้อมูลล่าสุดก่อนทำรายการอีกครั้ง" }, 409);

function decodeLayout(room, value) {
  const saved = JSON.parse(value);
  const stored = readStoredLayout(saved);
  if (saved.schema >= layoutSchema) return hydrateRoomLayout(room, stored);
  const retained = stored.filter(item => !item.id.startsWith("fixture-meeting-") ||
    (room === "buildingDFloor2" && item.sourceRoom !== "coworkUpstairs")).filter(item =>
    room === "buildingDFloor2" || (item.type !== "meeting" && item.type !== "meetingSmall"));
  if (saved.schema >= 10) return hydrateRoomLayout(room, retained);
  const defaults = roomLayoutDefaults(room);
  if (!(saved.schema >= 7) && /^(dataCenter|warehouseHall)[23]$/.test(room)) {
    const carried = retained.filter(item => item.type !== "fixture");
    return hydrateRoomLayout(room, [...defaults.filter(item => !carried.some(previous => previous.id === item.id)), ...carried]);
  }
  const previousElevator = !(saved.schema >= 5) && Object.values(campusElevatorBuildings).some(({ entry }) => entry === room);
  const rebuildBackWall = previousElevator || room === "cowork" ||
    (!(saved.schema >= 6) && room === "orientation") ||
    (!(saved.schema >= 7) && room === "quest") ||
    (!(saved.schema >= 8) && ["buildingDFloor3", "clinic", "lactation"].includes(room));
  const replacedMeeting = item =>
    (room === "orientation" || item.sourceRoom === "orientation") && item.id === "fixture-meeting-m650-m233";
  const items = retained.filter(item => !replacedMeeting(item) && (!rebuildBackWall || !item.id.startsWith("fixture-wall-back-")));
  const hasCoworkFurniture = !(saved.schema >= 6) && room === "cowork" && items.some(item =>
    !item.sourceRoom && ["fixture-rug-mini-hall", "fixture-rug-cowork-pantry", "fixture-coffee", "fixture-popcorn"].includes(item.id));
  if (hasCoworkFurniture) {
    const previousX = { "fixture-printer": -5.45, "fixture-water": -2.9 };
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      if (item.sourceRoom || previousX[item.id] !== item.x || item.z !== -6.44 || item.turn !== 0) continue;
      const station = defaults.find(entry => entry.id === item.id);
      items[index] = { ...item, x: station.x, z: station.z };
    }
  }
  const ids = new Set(items.map(item => item.id));
  for (const item of defaults) {
    const addedPreviously = !(saved.schema >= 5) &&
      ["fixture-company-logo", "fixture-pantry-backdrop", "fixture-cinema-mini", "fixture-orientation-waterfall"].includes(item.id);
    const addedTruck = !(saved.schema >= 7) && item.id === "fixture-warehouse-truck";
    const addedMockupFixture = (!(saved.schema >= 9) && item.id === "fixture-first-aid-box") ||
      (!(saved.schema >= 8) && ["fixture-medicine-cabinet", "fixture-nursery-crib", "fixture-nursery-changing-table"].includes(item.id));
    const addedCowork = hasCoworkFurniture && /^fixture-(?:phone-box-|computer-bar$|lounge-booth-|curved-lounge$|mini-hall-seating$)/.test(item.id);
    if (!ids.has(item.id) && (addedPreviously || addedCowork || addedTruck || addedMockupFixture ||
        rebuildBackWall && item.id.startsWith("fixture-wall-back-"))) items.push(item);
  }
  return hydrateRoomLayout(room, items, !(saved.schema >= 4));
}

export async function liveOfficeLayout(db, room = "office") {
  const row = await db.prepare("SELECT id, items FROM room_layout_versions WHERE room = ? ORDER BY id DESC LIMIT 1").bind(room).first();
  return row ? { version: row.id, items: decodeLayout(room, row.items) ?? roomLayoutDefaults(room) } : { version: 0, items: roomLayoutDefaults(room) };
}

export async function liveRoomLayouts(db) {
  const { results } = await db.prepare("SELECT r.room, r.id, r.items FROM room_layout_versions r JOIN (SELECT room, MAX(id) AS id FROM room_layout_versions GROUP BY room) latest ON r.id = latest.id").all();
  const layouts = {};
  for (const row of results) {
    if (!Object.hasOwn(rooms, row.room)) continue;
    const items = decodeLayout(row.room, row.items);
    if (items) layouts[row.room] = { version: row.id, items };
  }
  return { layouts };
}

async function draft(db, room) {
  const row = await db.prepare("SELECT revision, items, updated_by AS actor, updated_at FROM room_layout_draft WHERE room = ?").bind(room).first();
  return row ? { revision: row.revision, items: decodeLayout(room, row.items) ?? roomLayoutDefaults(room), actor: row.actor, updatedAt: row.updated_at }
    : { revision: 0, items: (await liveOfficeLayout(db, room)).items };
}

export async function layoutPage(request, env, asset, path) {
  if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "method" }, 405);
  if (!await adminIdentity(request, env)) return new Response(null, {
    status: 303, headers: { Location: "/admin/login?next=" + encodeURIComponent(path), "Cache-Control": "no-store" },
  });
  return asset(path === "/layout-admin" ? "/layout-editor.html" : "/game.html");
}

async function accountAction(data, identity, env) {
  if (identity.role !== "owner") return denied();
  const db = env.DB;
  const { username, role, password, enabled } = data;
  if (typeof username !== "string" || !layoutUsername.test(username) || username === env.OFFICE_ADMIN_USER) {
    return json({ error: "ใช้ชื่อบัญชี a–z, 0–9, _ หรือ - ความยาว 3–32 ตัว และใช้ชื่อที่ต่างจากบัญชีหลัก" }, 422);
  }
  if (data.action === "newAccount") {
    if (!["editor", "publisher"].includes(role) || typeof password !== "string" || password.length < 12 || password.length > 120) {
      return json({ error: "เลือกสิทธิ์และตั้งรหัสผ่าน 12–120 ตัวอักษร" }, 422);
    }
    const salt = crypto.randomUUID();
    const hash = await layoutPasswordHash(password, salt);
    const created = await db.prepare("INSERT OR IGNORE INTO layout_admin_accounts (username, salt, password_hash, role) VALUES (?,?,?,?) RETURNING username")
      .bind(username, salt, hash, role).first();
    return created ? json({ ok: true }) : json({ error: "มีบัญชีชื่อนี้แล้ว" }, 409);
  }
  if (typeof enabled !== "boolean") return json({ error: "สถานะบัญชีไม่ถูกต้อง" }, 422);
  const changed = await db.prepare("UPDATE layout_admin_accounts SET enabled = ?, revoked_at = ? WHERE username = ? RETURNING username")
    .bind(Number(enabled), Date.now(), username).first();
  return changed ? json({ ok: true }) : json({ error: "ไม่พบบัญชี" }, 404);
}

export async function layoutAdmin(request, url, env) {
  const identity = await adminIdentity(request, env);
  if (!identity) return json({ error: "กรุณาเข้าสู่ระบบ Admin ใหม่" }, 401);
  const db = env.DB;
  const room = url.searchParams.get("room") ?? "office";
  if (!Object.hasOwn(rooms, room)) return json({ error: "ไม่พบห้องนี้" }, 404);
  if (request.method === "GET") {
    const [live, currentDraft, history, accounts] = await Promise.all([
      liveOfficeLayout(db, room), draft(db, room),
      db.prepare("SELECT id, actor, draft_actor, action, source_version, created_at FROM room_layout_versions WHERE room = ? ORDER BY id DESC LIMIT 50").bind(room).all(),
      identity.role === "owner" ? db.prepare("SELECT username, role, enabled FROM layout_admin_accounts ORDER BY username").all() : null,
    ]);
    return json({ room, identity, live, draft: currentDraft, history: history.results, accounts: accounts?.results });
  }
  if (request.method !== "POST") return json({ error: "method" }, 405);
  if (request.headers.get("Origin") !== url.origin) return denied();
  const stream = request.body?.getReader();
  if (!stream) return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400);
  let body = "", size = 0;
  const decoder = new TextDecoder();
  for (;;) {
    const { value, done } = await stream.read();
    if (done) break;
    size += value.byteLength;
    if (size > 24000) {
      await stream.cancel();
      return json({ error: "ข้อมูลใหญ่เกินไป" }, 413);
    }
    body += decoder.decode(value, { stream: true });
  }
  let data;
  try { data = JSON.parse(body + decoder.decode()); } catch { return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400); }
  if (!data || typeof data !== "object") return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400);
  const actor = identity.username;
  if (data.action === "newAccount" || data.action === "accountStatus") return accountAction(data, identity, env);
  if (data.action === "save") {
    const hydrated = hydrateRoomLayout(room, data.items);
    if (!hydrated || !Number.isSafeInteger(data.revision) || data.revision < 0) return json({ error: "ข้อมูลผังไม่ถูกต้อง" }, 422);
    const items = JSON.stringify({ schema: layoutSchema, items: hydrated.map(({ id, type, x, z, turn, sourceRoom, text, color }) => ({ id, type, x, z, turn, sourceRoom, text, color })) });
    const saved = await db.prepare(`
      INSERT INTO room_layout_draft (room, items, revision, updated_by, updated_at)
      SELECT ?, ?, 1, ?, ? WHERE ? = 0 OR EXISTS (SELECT 1 FROM room_layout_draft WHERE room = ?)
      ON CONFLICT(room) DO UPDATE SET items=excluded.items, revision=room_layout_draft.revision+1,
        updated_by=excluded.updated_by, updated_at=excluded.updated_at
      WHERE room_layout_draft.revision = ? RETURNING revision
    `).bind(room, items, actor, Date.now(), data.revision, room, data.revision).first();
    return saved ? json({ ok: true, revision: saved.revision }) : conflict();
  }
  if (!["publish", "restore"].includes(data.action)) return json({ error: "รายการไม่ถูกต้อง" }, 400);
  if (identity.role === "editor") return denied();
  const live = await liveOfficeLayout(db, room);
  if (data.liveVersion !== live.version) return conflict();
  let items, source = null, drafter = null;
  if (data.action === "publish") {
    const current = await draft(db, room);
    if (!current.revision || data.revision !== current.revision) return conflict();
    items = current.items;
    drafter = current.actor;
    const issue = validateOfficeLayout(items, room);
    if (issue) return json({ error: issue }, 422);
  } else {
    source = data.source;
    if (!Number.isSafeInteger(source) || source < 0) return json({ error: "เลือกเวอร์ชันที่ต้องการ" }, 422);
    const row = source ? await db.prepare("SELECT items FROM room_layout_versions WHERE room = ? AND id = ?").bind(room, source).first() : null;
    if (source && !row) return json({ error: "ไม่พบเวอร์ชัน" }, 404);
    items = row ? decodeLayout(room, row.items) : roomLayoutDefaults(room);
    if (!items) return json({ error: "ผังเวอร์ชันนี้ใช้กับฉากปัจจุบันไม่ได้" }, 422);
  }
  const published = await db.prepare(`
    INSERT INTO ${versions} (room, items, action, source_version, actor, draft_actor, created_at)
    SELECT ?,?,?,?,?,?,?
    WHERE (SELECT COALESCE(MAX(id),0) FROM ${versions} WHERE room = ?) = ?
      AND (? = 'restore' OR (SELECT revision FROM room_layout_draft WHERE room = ?) = ?)
    RETURNING id
  `).bind(room, JSON.stringify({ schema: layoutSchema, items }), data.action, source, actor, drafter, Date.now(), room, live.version, data.action, room, data.revision ?? null).first();
  return published ? json({ ok: true, version: published.id }) : conflict();
}
