import { adminNavigation, adminNavigationStyles, adminDestinations } from "./admin-navigation.js";
import { json } from "./quest-report.js";

const cookie = "msc_admin";
const encoder = new TextEncoder();
const hex = buffer => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, "0")).join("");
const redirect = (location, session) => new Response(null, { status: 303, headers: {
  Location: location, "Cache-Control": "no-store",
  ...(session ? { "Set-Cookie": session } : {}),
} });
const sessionCookie = (value, age) => `${cookie}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Strict`;

async function matches(a, b) {
  const hashes = await Promise.all([a, b].map(value => crypto.subtle.digest("SHA-256", encoder.encode(value))));
  const [left, right] = hashes.map(hash => new Uint8Array(hash));
  return left.reduce((difference, byte, i) => difference | (byte ^ right[i]), 0) === 0;
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}

export const layoutUsername = /^[a-z0-9][a-z0-9_-]{2,31}$/;

export async function layoutPasswordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256",
    salt: encoder.encode(salt), iterations: 100000 }, key, 256));
}

export async function adminIdentity(request, env) {
  const secret = env.OFFICE_ADMIN_SESSION_KEY;
  if (!secret) return null;
  const value = request.headers.get("Cookie")?.match(/(?:^|;\s*)msc_admin=([a-z0-9._-]+)/)?.[1] ?? "";
  const parts = value.split(".");
  if (parts.length !== 3 && parts.length !== 4) return null;
  const [time, nonce, actor, signature = actor] = parts;
  if (!/^\d{13}$/.test(time) || Number(time) <= Date.now() || !/^[a-f0-9-]{36}$/.test(nonce) ||
      !/^[a-f0-9]{64}$/.test(signature) || !await matches(signature, await sign(parts.slice(0, -1).join("."), secret))) return null;
  if (parts.length === 3) return { username: env.OFFICE_ADMIN_USER || "Admin", role: "owner" };
  if (!layoutUsername.test(actor)) return null;
  return env.DB.prepare("SELECT username, role FROM layout_admin_accounts WHERE username = ? AND enabled = 1 AND revoked_at < ?")
    .bind(actor, Number(time) - 28800000).first();
}

function page(body, status = 200) {
  return new Response(`<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ผู้ดูแลเกม MSC</title><style>body{font:16px system-ui;background:#eaf2fa;color:#123452;margin:0}main{box-sizing:border-box;width:min(92%,32rem);margin:7vh auto;padding:2rem;background:white;border-radius:1rem}label,input{display:block;margin:.7rem 0}input{padding:.6rem;width:90%}button{background:#174a76;color:white;padding:.55rem .85rem;border:0;border-radius:.5rem}a{color:#174a76}li{margin:.65rem 0}${adminNavigationStyles}</style><main>${adminNavigation()}<h1>ผู้ดูแลเกม MSC</h1>${body}</main></html>`, { status, headers: {
    "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
  } });
}

export async function adminGate(request, url, env) {
  const path = url.pathname;
  const next = adminDestinations.includes(url.searchParams.get("next")) ? url.searchParams.get("next") : "/admin";
  if (request.method === "POST" && request.headers.get("Origin") !== url.origin) return json({ error: "origin" }, 403);
  if (path === "/admin/logout") return request.method === "POST" ? redirect("/admin", sessionCookie("", 0)) : json({ error: "method" }, 405);
  if (path === "/admin/login" && request.method === "POST") {
    const { OFFICE_ADMIN_USER: username, OFFICE_ADMIN_PASSWORD: password, OFFICE_ADMIN_SESSION_KEY: secret, DB: db } = env;
    if (!username || !password || !secret) return page("<p>ยังไม่ได้ตั้งค่าบัญชีผู้ดูแล</p>", 503);
    if (Number(request.headers.get("Content-Length")) > 2048) return json({ error: "size" }, 413);
    const body = await request.text();
    if (body.length > 2048) return json({ error: "size" }, 413);
    const form = new URLSearchParams(body);
    const now = Date.now();
    const bucket = Math.floor(now / 900000);
    const ip = request.headers.get("CF-Connecting-IP") ?? "local";
    const client = hex(await crypto.subtle.digest("SHA-256", encoder.encode(ip)));
    await db.prepare("DELETE FROM admin_login_limit WHERE bucket < ?").bind(bucket - 1).run();
    const attempt = await db.prepare(`
      INSERT INTO admin_login_limit (client,bucket,attempts) VALUES (?,?,1)
      ON CONFLICT(client,bucket) DO UPDATE SET attempts = attempts + 1
      WHERE attempts < 8 RETURNING attempts
    `).bind(client, bucket).first();
    if (!attempt) return page("<p>ลองเข้าสู่ระบบหลายครั้ง กรุณารอแล้วลองใหม่อีกครั้ง</p>", 429);
    const loginUser = form.get("username") ?? "";
    const supplied = form.get("password") ?? "";
    const rootName = await matches(loginUser, username);
    const root = rootName && await matches(supplied, password);
    const account = !rootName && layoutUsername.test(loginUser) && supplied.length <= 120
      ? await db.prepare("SELECT username, salt, password_hash FROM layout_admin_accounts WHERE username = ? AND enabled = 1").bind(loginUser).first()
      : null;
    const named = account && await matches(await layoutPasswordHash(supplied, account.salt), account.password_hash);
    if (root || named) {
      await db.prepare("DELETE FROM admin_login_limit WHERE client = ? AND bucket = ?").bind(client, bucket).run();
      const session = (now + 28800000) + "." + crypto.randomUUID() + (root ? "" : "." + loginUser);
      const target = root || next === "/layout-admin" || next === "/admin/layout-preview" ? next : "/layout-admin";
      return redirect(target, sessionCookie(session + "." + await sign(session, secret), 28800));
    }
    return login(next, true);
  }
  const identity = await adminIdentity(request, env);
  if (identity) {
    if (identity.role !== "owner") return (path === "/admin" || path === "/admin/login")
      ? redirect("/layout-admin") : json({ error: "permission" }, 403);
    if (path === "/admin/login") return redirect(next);
    if (path !== "/admin") return null;
    return page('<ul><li><a href="/layout-admin">จัดผังห้อง</a></li><li><a href="/sports-admin">แก้ไขและรีเซ็ตตารางคะแนนกีฬา</a></li><li><a href="/mission-admin">ประกาศภารกิจ</a></li><li><a href="/quest-report">ผลการประเมิน</a></li><li><a href="/wish-report">คำอธิษฐาน</a></li></ul><form action="/admin/logout" method="post"><button>ออกจากระบบ</button></form>');
  }
  return path === "/admin" || path === "/admin/login" ? login(next) : redirect("/admin/login?next=" + encodeURIComponent(path));
}

function login(next, invalid = false) {
  return page(`${invalid ? '<p role="alert">Username หรือ Password ไม่ถูกต้อง</p>' : ""}
  <form method="post" action="/admin/login?next=${encodeURIComponent(next)}">
  <label>Username<input name="username" autocomplete="username" required maxlength="80"></label>
  <label>Password<input name="password" type="password" autocomplete="current-password" required maxlength="120"></label>
  <button>เข้าสู่ระบบ</button></form>`, invalid ? 401 : 200);
}
