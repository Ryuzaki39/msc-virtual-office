import { publicSportBoard, sportBoardAdmin } from "./sport-boards.js";
import { sportsMatch } from "./sports.js";
import { liveOfficeLayout, liveRoomLayouts, layoutAdmin, layoutPage } from "./layout-admin.js";
import { meetingAt } from "../src/layout-data.js";
import { buildRoomLayout } from "../src/rooms.js";
import { adminNavigation, adminNavigationStyles, adminNavigationScript } from "./admin-navigation.js";
import { friendOffice } from "./friend-office.js";
import { adminGate, adminIdentity } from "./admin.js";
import { startShot, shoot, leaderboard } from "./basketball.js";
import assets from "./assets.js";
import { rooms, emotes, coworkLayout } from "../src/room-data.js";
import { normalizeAvatar } from "../src/avatar-options.js";
import { getNotice, manageNotice } from "./monthly-notice.js";
import { json, report, saveResult, startQuest } from "./quest-report.js";

const staleAfter = 20000;
const chatLifetime = 3600000;
const hexId = /^[a-f0-9]{32}$/;
const nickname = /^[\p{L}\p{M}\p{N} _.-]{1,24}$/u;

async function playerId(token) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(hash).slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function channelKey(scope, room, id, peer) {
  if (scope === "office") return "global";
  if (scope === "room") return "room:" + room;
  if (scope === "private" && typeof peer === "string" && hexId.test(peer) && peer !== id) {
    return "private:" + [id, peer].sort().join(":");
  }
  return null;
}

async function handlePost(request, db, action) {
  if (request.method !== "POST") return json({ error: "method" }, 405);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return json({ error: "origin" }, 403);
  if (!db) return json({ error: "database unavailable" }, 503);
  const reader = request.body?.getReader();
  if (!reader) return json({ error: "body" }, 400);
  const decoder = new TextDecoder();
  let body = "";
  let bytes = 0;
  let input;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 4096) {
        await reader.cancel();
        return json({ error: "size" }, 413);
      }
      body += decoder.decode(value, { stream: true });
    }
    input = JSON.parse(body + decoder.decode());
  } catch {
    return json({ error: "json" }, 400);
  }
  if (typeof input?.token !== "string" || !hexId.test(input.token)) return json({ error: "session" }, 400);
  return action(input, db, await playerId(input.token), Date.now());
}

const bangkokDay = (now) => Math.floor((now + 7 * 3600000) / 86400000);

async function manageFriend({ peer, operation }, db, id, now) {
  if (typeof peer !== "string" || !hexId.test(peer) || peer === id ||
      !["request", "accept", "decline", "remove"].includes(operation)) {
    return json({ error: "invalid friend action" }, 400);
  }
  if (operation === "request") {
    const result = await db.prepare(`
      INSERT INTO office_friend (requester, recipient, requester_name, recipient_name, requested_at)
      SELECT a.id, b.id, a.name, b.name, ? FROM office_presence a, office_presence b
      WHERE a.id = ? AND b.id = ? AND a.seen >= ? AND b.seen >= ?
      AND (SELECT count(*) FROM office_friend WHERE requester = a.id OR recipient = a.id) < 100
      AND (SELECT count(*) FROM office_friend WHERE requester = b.id OR recipient = b.id) < 100
      ON CONFLICT DO NOTHING
    `).bind(now, id, peer, now - staleAfter, now - staleAfter).run();
    return result.meta.changes ? json({ ok: true }) : json({ error: "friend unavailable" }, 409);
  }
  const active = await db.prepare("SELECT id FROM office_presence WHERE id = ? AND seen >= ?").bind(id, now - staleAfter).first();
  if (!active) return json({ error: "player offline" }, 409);
  if (operation === "accept") {
    const result = await db.prepare(`
      UPDATE office_friend SET accepted_at = ? WHERE requester = ? AND recipient = ? AND accepted_at IS NULL
    `).bind(now, peer, id).run();
    return result.meta.changes ? json({ ok: true }) : json({ error: "no request" }, 409);
  }
  const pendingOnly = operation === "decline";
  const result = await db.prepare(`
    DELETE FROM office_friend
    WHERE (requester = ? AND recipient = ? AND (? = 0 OR accepted_at IS NULL))
       OR (requester = ? AND recipient = ? AND ? = 0)
  `).bind(peer, id, Number(pendingOnly), id, peer, Number(pendingOnly)).run();
  return result.meta.changes ? json({ ok: true }) : json({ error: "no friendship" }, 409);
}

async function sendChat({ requestId, message, scope, peer, room, meeting }, db, id, now) {
  const body = typeof message === "string" ? message.trim() : "";
  const isMeeting = scope === "meeting";
  const knownRoom = typeof room === "string" && Object.hasOwn(rooms, room);
  const layout = isMeeting && knownRoom
    ? await db.prepare("SELECT id FROM room_layout_versions WHERE room = ? ORDER BY id DESC LIMIT 1").bind(room).first()
    : null;
  const channel = isMeeting
    ? layout && typeof meeting === "string" && /^[a-z0-9-]{1,52}$/.test(meeting) && meetingChannel(room, layout.id, meeting)
    : channelKey(scope, room, id, peer);
  if (typeof requestId !== "string" || !hexId.test(requestId) || !channel ||
      (scope === "room" && !Object.hasOwn(rooms, room)) ||
      !body || body.length > 240 || /[\u0000-\u001f\u007f]/u.test(body)) {
    return json({ error: "invalid chat" }, 400);
  }
  const [, receipt] = await db.batch([
    db.prepare(`
      INSERT INTO office_chat (sender, request_id, name, body, sent_at, channel, recipient)
      SELECT p.id, ?, p.name, ?, ?, ?, ? FROM office_presence p
      WHERE p.id = ? AND p.seen >= ? AND (? <> 'room' OR p.room = ?)
      AND (? <> 'private' OR EXISTS (SELECT 1 FROM office_presence WHERE id = ? AND seen >= ?))
      AND ((? = 'meeting' AND p.meeting_channel = ? AND p.room = ?) OR (? <> 'meeting' AND p.meeting_channel IS NULL))
      AND NOT EXISTS (SELECT 1 FROM office_chat WHERE sender = p.id AND sent_at > ?)
      ON CONFLICT(sender, request_id) DO NOTHING
    `).bind(requestId, body, now, channel, scope === "private" ? peer : null, id, now - staleAfter, scope, scope === "room" ? room : null,
      scope, scope === "private" ? peer : null, now - staleAfter, scope, channel, isMeeting ? room : null, scope, now - 750),
    db.prepare("SELECT id FROM office_chat WHERE sender = ? AND request_id = ? AND channel = ?")
      .bind(id, requestId, channel),
    ...(scope === "private" ? [db.prepare(`
      UPDATE office_friend SET closeness = closeness + 1, last_day = ?
      WHERE min(requester, recipient) = ? AND max(requester, recipient) = ? AND accepted_at IS NOT NULL
        AND last_day < ?
        AND EXISTS (SELECT 1 FROM office_chat WHERE sender = ? AND recipient = ? AND request_id = ?
          AND sent_at = ? AND sent_at >= office_friend.accepted_at)
    `).bind(bangkokDay(now), ...[id, peer].sort(), bangkokDay(now), id, peer, requestId, now)] : []),
    db.prepare("DELETE FROM office_chat WHERE sent_at < ?").bind(now - chatLifetime),
  ]);
  return receipt.results.length ? json({ ok: true }) : json({ error: "send unavailable" }, 429);
}

const cachedRoomLayouts = new Map();
const meetingChannel = (room, version, meeting) => "meeting:" + room + ":" + version + ":" + meeting;

async function liveRoomChatModel(db, room, version) {
  const cached = cachedRoomLayouts.get(room);
  if (cached?.version === version) return cached;
  const layout = await liveOfficeLayout(db, room);
  const { seats, meetingZones } = buildRoomLayout(room, layout.items);
  const model = { version: layout.version, seats, meetingZones };
  cachedRoomLayouts.set(room, model);
  return model;
}

async function sync({ room, x, z, rotation, emote = "", name, chatAfter, chatScope, chatPeer, seat = null, avatarStyle, coworkLayout: clientLayout, libraryReady = false, learningReady = false, friendsReady = false, layoutVersion }, db, id, now) {
  const space = typeof room === "string" && Object.hasOwn(rooms, room) ? rooms[room] : null;
  const hasCurrentLayout = clientLayout === coworkLayout;
  const liveRow = space ? await db.prepare("SELECT id FROM room_layout_versions WHERE room = ? ORDER BY id DESC LIMIT 1").bind(room).first() : null;
  const currentVersion = liveRow?.id ?? 0;
  if ((layoutVersion ?? 0) !== currentVersion) seat = null;
  if (room === "cowork" && !hasCurrentLayout) seat = null;
  const model = space && (currentVersion || seat !== null) ? await liveRoomChatModel(db, room, currentVersion) : null;
  const seats = model?.seats ?? space?.seats;
  const invalidSeat = seat !== null && (!Number.isInteger(seat) || !seats?.[seat] ||
    Math.hypot(x - seats[seat].x, z - seats[seat].z) > .1);
  if (invalidSeat) seat = null;
  if (!space || !Number.isFinite(x) || Math.abs(x) > space.width / 2 ||
    !Number.isFinite(z) || Math.abs(z) > space.depth / 2 ||
    !Number.isFinite(rotation) || Math.abs(rotation) > 7 ||
    (emote !== "" && !emotes.includes(emote)) ||
    typeof name !== "string" || !nickname.test(name) || !Number.isSafeInteger(chatAfter) || chatAfter < 0 ||
    !["room", "office", "private", "meeting"].includes(chatScope)) return json({ error: "invalid presence" }, 400);

  const meeting = meetingAt(model?.meetingZones ?? [], x, z);
  const privateChannel = meeting ? meetingChannel(room, model.version, meeting) : null;
  const statements = [
    db.prepare(`
      INSERT INTO office_presence (id, name, room, x, z, rotation, emote, seat, seen, avatar_style, meeting_channel, meeting_since)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, room = excluded.room, x = excluded.x, z = excluded.z,
        rotation = excluded.rotation, emote = excluded.emote, seat = excluded.seat, seen = excluded.seen, avatar_style = excluded.avatar_style,
        meeting_since = CASE WHEN meeting_channel = excluded.meeting_channel AND seen >= ? THEN meeting_since ELSE excluded.meeting_since END,
        meeting_channel = excluded.meeting_channel
    `).bind(id, name, room, x, z, rotation, emote, seat, now, avatarStyle == null ? null : JSON.stringify(normalizeAvatar(avatarStyle)), privateChannel, privateChannel ? now : null, now - staleAfter),
    db.prepare(`
      SELECT id, name, room, x, z, rotation, emote,
        CASE WHEN room = 'cowork' AND (? = 0 OR avatar_style IS NULL) THEN NULL ELSE seat END AS seat,
        avatar_style AS avatarStyle FROM office_presence
      WHERE seen >= ? AND id <> ? AND (? = 1 OR room <> 'library') AND (? = 1 OR room <> 'learning') ORDER BY seen DESC LIMIT 200
    `).bind(Number(hasCurrentLayout), now - staleAfter, id, Number(libraryReady === true), Number(learningReady === true)),
    db.prepare("SELECT COUNT(*) AS total, SUM(room = ?) AS inRoom FROM office_presence WHERE seen >= ?").bind(room, now - staleAfter),
    db.prepare("DELETE FROM office_presence WHERE seen < ?").bind(now - 60000),
    db.prepare(`
      SELECT m.sender, m.name, m.id AS lastId FROM office_chat m JOIN (
        SELECT max(id) AS lastId FROM office_chat WHERE recipient = ? AND sent_at >= ?
        GROUP BY sender ORDER BY lastId DESC LIMIT 30
      ) recent ON recent.lastId = m.id
    `).bind(id, now - chatLifetime),
  ];
  if (friendsReady === true) statements.push(db.prepare(`
    SELECT f.peer AS id, coalesce(p.name, f.name) AS name, CASE WHEN p.seen >= ? THEN 1 ELSE 0 END AS online,
      CASE WHEN f.accepted_at IS NOT NULL THEN 'friend' WHEN f.outgoing = 1 THEN 'outgoing' ELSE 'incoming' END AS state,
      f.closeness
    FROM (
      SELECT recipient AS peer, recipient_name AS name, 1 AS outgoing, accepted_at, closeness
      FROM office_friend WHERE requester = ?
      UNION ALL
      SELECT requester, requester_name, 0, accepted_at, closeness FROM office_friend WHERE recipient = ?
    ) f LEFT JOIN office_presence p ON p.id = f.peer
    ORDER BY f.outgoing, f.name
  `).bind(now - staleAfter, id, id));
  const channel = privateChannel ? (chatScope === "meeting" ? privateChannel : null) : channelKey(chatScope, room, id, chatPeer);
  if (channel) {
    const order = chatAfter ? "ASC" : "DESC";
    statements.push(db.prepare(`
      SELECT id, name, body, sent_at AS sentAt, sender AS senderId, sender = ? AS own
      FROM office_chat WHERE channel = ? AND sent_at >= ? AND id > ?
        AND (? = 0 OR sent_at >= (SELECT meeting_since FROM office_presence WHERE id = ? AND meeting_channel = ?))
      ORDER BY id ${order} LIMIT 50
    `).bind(id, channel, now - chatLifetime, chatAfter, Number(Boolean(privateChannel)), id, channel));
  }
  const [, roster, count, , receipts, ...extras] = await db.batch(statements);
  const friends = friendsReady === true ? extras.shift().results : [];
  const [chat] = extras;
  const players = roster.results.map(peer => ({
    ...peer, avatarStyle: normalizeAvatar(JSON.parse(peer.avatarStyle)),
  }));
  return json({ players, ...count.results[0], privateReceipts: receipts.results, friends,
    messages: chat ? (chatAfter ? chat.results : chat.results.reverse()) : [], serverTime: now, layoutVersion: currentVersion, meeting });
}

async function leave(_input, db, id) {
  await db.prepare("DELETE FROM office_presence WHERE id = ?").bind(id).run();
  return json({ ok: true });
}

async function saveWish({requestId, message}, db, sender, now) {
  if (!hexId.test(requestId) || typeof message !== "string" || !message.trim() || message.length > 400) return json({error:"invalid wish"},400);
  await db.prepare("INSERT INTO shrine_wish (sender,request_id,message,created_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING").bind(sender,requestId,message.trim(),now).run();
  return json({ok:true});
}

async function wishReport(db, url) {
  const page = Math.max(0, Number.parseInt(url.searchParams.get("page"),10) || 0);
  const {results} = await db.prepare("SELECT message,created_at FROM shrine_wish ORDER BY created_at DESC,rowid DESC LIMIT 51 OFFSET ?").bind(page*50).all();
  const escape = value => value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const date = new Intl.DateTimeFormat("th-TH",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Bangkok"});
  const entries = results.slice(0,50).map(row => `<article><small>${date.format(row.created_at)}</small><p>${escape(row.message)}</p></article>`).join("");
  return new Response(`<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>คำอธิษฐานจากศาลเจ้า</title><style>body{font:17px system-ui;color:#183954;max-width:48rem;margin:3rem auto;padding:1rem}article{border-bottom:1px solid #cddeeb;padding:1rem 0}p{white-space:pre-wrap;overflow-wrap:anywhere}a{margin-right:1rem}${adminNavigationStyles}</style>${adminNavigation()}<h1>คำอธิษฐานจากศาลเจ้า</h1>${entries || "ยังไม่มีคำอธิษฐานในหน้านี้"}<nav>${page ? `<a href="?page=${page-1}">ก่อนหน้า</a>` : ""}${results.length>50 ? `<a href="?page=${page+1}">ถัดไป</a>` : ""}</nav></html>`,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
}
const routes = {
  "/api/friend-office": friendOffice,
  "/api/basketball/start": startShot, "/api/basketball/shoot": shoot,
  "/api/wish": saveWish, "/api/sports": sportsMatch,
  "/api/presence": sync, "/api/chat": sendChat, "/api/leave": leave,
  "/api/friends": manageFriend, "/api/quest/start": startQuest, "/api/quest": saveResult,
};

function serveAsset(path, method) {
  if (!Object.hasOwn(assets, path)) return json({ error: "not found" }, 404);
  const [type, base64] = assets[path];
  const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
  return new Response(method === "HEAD" ? null : bytes, { headers: {
    "Content-Type": type, "Cache-Control": path.endsWith(".html") ? "no-store" : "public, max-age=3600",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin",
  } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname === "/" ? "/game.html" : url.pathname;
    try {
      if (path === "/admin-navigation.js" && request.method === "GET") return adminNavigationScript();
      if (["/layout-admin", "/admin/layout-preview"].includes(path)) {
        return await layoutPage(request, env, asset => serveAsset(asset, request.method), path);
      }
      if (path === "/layout-editor.html") return json({ error: "not found" }, 404);
      if (path === "/api/admin/layout") return await layoutAdmin(request, url, env);
      if (path === "/api/office-layout") return request.method === "GET"
        ? json(url.searchParams.has("all") ? await liveRoomLayouts(env.DB) : await liveOfficeLayout(env.DB)) : json({ error: "method" }, 405);
      if (Object.hasOwn(routes, path)) return await handlePost(request, env.DB, routes[path]);
      if (path === "/api/basketball/rank") return request.method === "GET" ? await leaderboard(env.DB) : json({ error: "method" }, 405);
      if (path === "/api/sport-board") return request.method === "GET" ? await publicSportBoard(env.DB, url.searchParams.get("sport"), url.searchParams.get("order")) : json({ error:"method" },405);
      if (path === "/api/monthly-notice") return request.method === "GET" ? await getNotice(env.DB) : json({ error: "method" }, 405);
      if (["/admin", "/admin/login", "/admin/logout", "/quest-report", "/mission-admin", "/wish-report", "/sports-admin"].includes(path)) {
        const gate = await adminGate(request, url, env);
        if (gate) return gate;
        if (path === "/wish-report") return request.method === "GET" ? await wishReport(env.DB,url) : json({error:"method"},405);
        if (path === "/sports-admin") return await sportBoardAdmin(request, url, env.DB);
        if (path === "/mission-admin") return await manageNotice(request, url, env.DB, (await adminIdentity(request, env))?.username ?? "Admin");
        return request.method === "GET" ? await report(env.DB, url) : json({ error: "method" }, 405);
      }
      if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "method" }, 405);
      return serveAsset(path, request.method);
    } catch (error) {
      console.error(path, error.message);
      return json({ error: "service unavailable" }, 503);
    }
  },
};
