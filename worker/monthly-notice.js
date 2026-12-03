import { adminNavigation, adminNavigationStyles } from "./admin-navigation.js";
import { defaultNotice, questIsOpen } from "../src/monthly-notice-data.js";
import { additionalQuestions, orientationQuestions } from "../src/monthly-questions.js";
import { missions, months } from "../src/monthly-mission-data.js";
import { json } from "./quest-report.js";

async function latest(db) {
  return await db.prepare(`
    SELECT revision AS id, month, title, body FROM office_monthly_notice
    ORDER BY published_at DESC, rowid DESC LIMIT 1
  `).first() ?? defaultNotice;
}

const defaultQuestions = index => index === 0 ? orientationQuestions : [missions[index], ...additionalQuestions[index]];
async function settings(db) {
  const [configured, resets] = await Promise.all([
    db.prepare("SELECT month,unlocked,questions,revision,opens_at,closes_at FROM monthly_quest_settings").all(),
    db.prepare("SELECT month,MAX(id) AS epoch FROM monthly_quest_history WHERE action='reset' GROUP BY month").all(),
  ]);
  const saved = new Map(configured.results.map(row => [row.month, row]));
  const epochs = new Map(resets.results.map(row => [row.month, row.epoch]));
  return Object.fromEntries(months.map((_, index) => {
    const month = index + 1;
    const row = saved.get(month);
    return [month, {
      unlocked: row ? Boolean(row.unlocked) : index === 0,
      revision: row?.revision ?? "",
      opensAt: row?.opens_at ?? null,
      closesAt: row?.closes_at ?? null,
      questions: row?.questions ? JSON.parse(row.questions) : null,
      epoch: Math.max(epochs.get(0) ?? 0, epochs.get(month) ?? 0),
    }];
  }));
}

export async function getNotice(db) {
  const [notice, questSettings] = await Promise.all([latest(db), settings(db)]);
  return json({ ...notice, questSettings, serverTime: Date.now() });
}

function displayInput(timestamp) {
  return timestamp == null ? "" : new Date(timestamp + 7 * 3600000).toISOString().slice(0, 16);
}

function parseInput(value) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return NaN;
  const timestamp = Date.parse(value + ":00+07:00");
  return Number.isFinite(timestamp) && displayInput(timestamp) === value ? timestamp : NaN;
}

const eventLabels = { reset: "รีเซ็ตความคืบหน้า", quest: "แก้คำถามหรือกำหนดเวลา", open: "เปิดให้เล่น", close: "ปิดให้เล่น", defaults: "คืนคำถามมาตรฐาน", notice: "เผยแพร่ประกาศ" };
const formatDate = new Intl.DateTimeFormat("th-TH", { dateStyle:"medium", timeStyle:"short", timeZone:"Asia/Bangkok" });
const adminRedirect = (month, flag) => new Response(null, { status:303,
  headers: { Location: "/mission-admin?month=" + (month || 1) + "&" + flag + "=1", "Cache-Control":"no-store" } });

function event(db, month, action, actor) {
  return db.prepare("INSERT INTO monthly_quest_history(month,action,actor,changed_at) VALUES (?,?,?,?)")
    .bind(month, action, actor, Date.now());
}

function safe(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function manageNotice(request, url, db, actor) {
  if (request.method === "POST") {
    if (request.headers.get("Origin") !== url.origin) return json({ error: "origin" }, 403);
    const raw = await request.text();
    if (raw.length > 24000) return json({ error: "size" }, 413);
    const fields = new URLSearchParams(raw);
    const month = Number(fields.get("month"));
    const action = fields.get("action") ?? "notice";
    const validMonth = Number.isInteger(month) && month >= 1 && month <= 12;
    if (action === "reset") {
      if ((!validMonth && fields.get("month") !== "0") || fields.get("confirmation")?.trim() !== "RESET") {
        return json({ error: "กรุณาพิมพ์ RESET เพื่อยืนยันการรีเซ็ตผู้เล่นทุกคน" }, 422);
      }
      await event(db, month, action, actor).run();
      return adminRedirect(month, "reset");
    }
    if (["open", "close", "defaults"].includes(action)) {
      if (!validMonth) return json({ error: "กรุณาระบุเดือน" }, 400);
      const unlocked = action === "open" || action === "defaults" && month === 1;
      const updates = action === "defaults" ? "questions=NULL" : "unlocked=excluded.unlocked";
      await db.batch([
        db.prepare(`INSERT INTO monthly_quest_settings(month,unlocked,questions,revision) VALUES (?,?,NULL,?)
          ON CONFLICT(month) DO UPDATE SET ${updates},revision=excluded.revision`)
          .bind(month, Number(unlocked), crypto.randomUUID()),
        event(db, month, action, actor),
      ]);
      return adminRedirect(month,"saved");
    }
    if (action === "quest") {
      if (!Number.isInteger(month) || month < 1 || month > 12) return json({ error: "กรุณาระบุเดือน" }, 400);
      const questions = Array.from({length:3}, (_, index) => ({
        scenario: fields.get("scenario"+index)?.trim() ?? "",
        options: Array.from({length:3}, (_, option) => fields.get(`option${index}-${option}`)?.trim() ?? ""),
        correct: Number(fields.get("correct"+index)) - 1,
        reason: fields.get("reason"+index)?.trim() ?? "",
      }));
      if (questions.some(({scenario, options, correct, reason}) =>
        !scenario || scenario.length > 440 || options.some(option => !option || option.length > 220) ||
        ![0,1,2].includes(correct) || reason.length > 440)) return json({ error: "กรอกคำถาม ตัวเลือก และคำตอบที่ถูกให้ครบทั้ง 3 ข้อ" }, 422);
      const opens = parseInput(fields.get("opensAt")), closes = parseInput(fields.get("closesAt"));
      if (Number.isNaN(opens) || Number.isNaN(closes) || (opens !== null && closes !== null && opens >= closes)) {
        return json({ error: "เวลาปิดต้องอยู่หลังเวลาเปิด กรุณาใช้วันและเวลาที่ถูกต้อง" }, 422);
      }
      await db.batch([
        db.prepare(`INSERT INTO monthly_quest_settings(month,unlocked,questions,revision,opens_at,closes_at) VALUES (?,?,?,?,?,?)
          ON CONFLICT(month) DO UPDATE SET unlocked=excluded.unlocked,questions=excluded.questions,revision=excluded.revision,
            opens_at=excluded.opens_at,closes_at=excluded.closes_at`)
          .bind(month, Number(fields.has("unlocked")), JSON.stringify(questions), crypto.randomUUID(), opens, closes),
        event(db, month, action, actor),
      ]);
      return adminRedirect(month, "saved");
    }
    if (action !== "notice") return json({ error: "ไม่พบคำสั่ง" }, 400);
    const title = fields.get("title")?.trim();
    const body = fields.get("body")?.trim();
    if (!Number.isInteger(month) || month < 1 || month > 12 || !title || title.length > 100 || !body || body.length > 1000) {
      return json({ error: "กรุณาระบุเดือน หัวข้อไม่เกิน 100 ตัวอักษร และรายละเอียดไม่เกิน 1,000 ตัวอักษร" }, 400);
    }
    await db.batch([db.prepare(`
      INSERT INTO office_monthly_notice (month, title, body, published_at, revision)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(month) DO UPDATE SET title = excluded.title, body = excluded.body,
        published_at = excluded.published_at, revision = excluded.revision
    `).bind(month, title, body, Date.now(), crypto.randomUUID()), event(db, month, "notice", actor)]);
    return new Response(null, { status: 303, headers: { Location: "/mission-admin?published=1", "Cache-Control": "no-store" } });
  }
  if (request.method !== "GET") return json({ error: "method" }, 405);
  const [active, questSettings, history] = await Promise.all([latest(db), settings(db),
    db.prepare("SELECT month,action,actor,changed_at FROM monthly_quest_history ORDER BY id DESC LIMIT 40").all()]);
  const statusFor = (rule, month) => !rule.unlocked ? "ปิด" : questIsOpen(rule, month - 1) ? "เปิดให้เล่น"
    : rule.opensAt > Date.now() ? "รอเวลาเปิด" : "พ้นช่วงเล่น";
  const calendar = months.map((name, index) => `<a class="month" href="/mission-admin?month=${index+1}#quest-editor">
    <strong>${name}</strong><span>${statusFor(questSettings[index+1], index+1)}</span></a>`).join("");
  const audit = history.results.map(row => `<li><strong>${safe(eventLabels[row.action] ?? row.action)}</strong> ·
    ${row.month ? months[row.month-1] : "ทุกเดือน"} · ${safe(row.actor)} · ${formatDate.format(row.changed_at)}</li>`).join("");
  const requested = Number(url.searchParams.get("month"));
  const selected = Number.isInteger(requested) && requested > 0 && requested <= 12 ? requested : active.month;
  const quest = questSettings[selected];
  const questions = quest.questions ?? defaultQuestions(selected - 1);
  const preview = questions.map(question => `<li>${safe(question.scenario)}<ol>${question.options.map(option => `<li>${safe(option)}</li>`).join("")}</ol></li>`).join("");
  const controls = questions.map((question, index) => `
    <fieldset><legend>คำถาม ${index+1}</legend>
    <label>คำถาม<textarea rows="2" name="scenario${index}" maxlength="440" required>${safe(question.scenario)}</textarea></label>
    ${question.options.map((option,column)=>`<label>ตัวเลือก ${column+1}<input name="option${index}-${column}" value="${safe(option)}" maxlength="220" required></label>`).join("")}
    <label>ตัวเลือกที่ถูก<select name="correct${index}">${[0,1,2].map(value=>`<option value="${value+1}" ${question.correct===value?"selected":""}>${value+1}</option>`).join("")}</select></label>
    <label>คำอธิบาย<textarea name="reason${index}" maxlength="440">${safe(question.reason??"")}</textarea></label></fieldset>`).join("");
  const options = months.map((name, index) => `<option value="${index + 1}"${index + 1 === active.month ? " selected" : ""}>${name}</option>`).join("");
  return new Response(`<!doctype html><html lang="th"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>ประกาศภารกิจรายเดือน | MSC Virtual Office</title>
  <style>
    body{margin:0;background:#eef4fa;color:#102955;font:16px/1.6 system-ui,sans-serif}
    main{max-width:43rem;margin:2rem auto;padding:1.4rem;background:white;border:1px solid #c8daeb;border-radius:1rem}
    nav{display:flex;gap:1rem}a{color:#005a9f}label{display:grid;gap:.35rem;margin-top:1rem;font-weight:650}
    input,select,textarea,button{box-sizing:border-box;font:inherit;padding:.6rem;border:1px solid #7998bb;border-radius:.45rem}
    textarea{resize:vertical}button{margin-top:1rem;background:#005b9e;color:white;cursor:pointer}
    .calendar{display:grid;grid-template-columns:repeat(auto-fit,minmax(8rem,1fr));gap:.5rem}
    .month{display:grid;border:1px solid #c8daeb;border-radius:.5rem;padding:.4rem .65rem;text-decoration:none}
    .month span{font-size:.875rem;color:#3a5978}.quick-actions{display:flex;flex-wrap:wrap;gap:.8rem}
    details,fieldset{margin-top:.8rem}.danger{background:#95363c}
    .success{background:#e5f7ed;color:#175f3a;padding:.65rem;border-radius:.45rem}
  ${adminNavigationStyles}</style>
  <main>${adminNavigation()}<a href="/quest-report">Assessment Log</a>
  <h1>จัดการ Quest รายเดือน</h1>
  <div class="calendar" aria-label="สถานะ Quest ทั้ง 12 เดือน">${calendar}</div>
  <h2>ประกาศภารกิจ</h2>
  <p>ผู้เล่นจะเห็นประกาศล่าสุดเมื่อเข้าเกม การเผยแพร่จะมีผลทันที</p>
  ${url.searchParams.has("published") ? '<p class="success" role="status">เผยแพร่ประกาศแล้ว</p>' : ""}
  <form method="post" action="/mission-admin">
    <label>เดือนภารกิจ<select name="month" required>${options}</select></label>
    <label>หัวข้อประกาศ<input name="title" value="${safe(active.title)}" maxlength="100" required></label>
    <label>รายละเอียด<textarea name="body" rows="6" maxlength="1000" required>${safe(active.body)}</textarea></label>
    <button type="submit">เผยแพร่ประกาศ</button>
  </form>
  <hr><h2 id="quest-editor">คำถามและการปลดล็อก · ${months[selected-1]}</h2>
  <p>สถานะ ${statusFor(quest, selected)}</p>
  <form class="quick-actions" method="post" action="/mission-admin"><input type="hidden" name="month" value="${selected}">
    <button name="action" value="${quest.unlocked ? "close" : "open"}">${quest.unlocked ? "ปิด Quest เดือนนี้" : "ปลดล็อก Quest เดือนนี้"}</button>
  </form>
  <details><summary>ดูตัวอย่างคำถามสำหรับผู้เล่น</summary><ol>${preview}</ol></details>
  ${url.searchParams.has("saved") ? '<p class="success" role="status">บันทึก Quest แล้ว</p>' : ""}
  <form method="get" action="/mission-admin"><label>เลือกเดือน<select name="month">${months.map((name,index)=>`<option value="${index+1}" ${selected===index+1?"selected":""}>${name}</option>`).join("")}</select></label><button>โหลดคำถาม</button></form>
  <form method="post" action="/mission-admin"><input type="hidden" name="action" value="quest"><input type="hidden" name="month" value="${selected}">
  <label><span><input type="checkbox" name="unlocked" ${(quest?.unlocked ?? selected === 1) ? "checked":""}> ปลดล็อกให้พนักงานเล่น</span></label>
  <div class="quick-actions"><label>เปิดอัตโนมัติ (เวลาไทย)<input type="datetime-local" name="opensAt" value="${displayInput(quest.opensAt)}"></label>
  <label>ปิดอัตโนมัติ (เวลาไทย)<input type="datetime-local" name="closesAt" value="${displayInput(quest.closesAt)}"></label></div>
  ${controls}<button>บันทึกคำถามและสถานะ</button></form>
  <details><summary>คืนคำถามมาตรฐานของเดือนนี้</summary><form method="post"><input type="hidden" name="month" value="${selected}">
    <button name="action" value="defaults">คืนคำถามมาตรฐาน</button></form></details>
  <hr><h2>รีเซ็ตความคืบหน้า</h2>
  ${url.searchParams.has("reset") ? '<p class="success" role="status">รีเซ็ตความคืบหน้าของผู้เล่นทุกคนแล้ว</p>' : ""}
  <p>ผู้เล่นเริ่ม Quest ที่เลือกใหม่ เก็บ STK เดิมและผล Assessment ไว้ แต่ละครั้งที่เล่นซ้ำจะไม่นับ STK เพิ่มสำหรับเดือนที่เคยรับแล้ว</p>
  <form method="post" action="/mission-admin"><input type="hidden" name="action" value="reset">
    <label>ขอบเขต<select name="month"><option value="${selected}">เดือน${months[selected-1]} · ผู้เล่นทุกคน</option>
      <option value="0">ทั้ง 12 เดือน · ผู้เล่นทุกคน</option></select></label>
    <label>พิมพ์ RESET เพื่อยืนยัน<input name="confirmation" pattern="RESET" autocomplete="off" required></label>
    <button class="danger">รีเซ็ตความคืบหน้า</button>
  </form><hr><h2>ประวัติการเปลี่ยนแปลง</h2><ol>${audit}</ol></main></html>`, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
