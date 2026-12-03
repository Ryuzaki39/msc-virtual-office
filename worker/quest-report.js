import { adminNavigation, adminNavigationStyles } from "./admin-navigation.js";
import { validateAssessmentIdentity } from "../src/assessment-identity.js";
import { learningRoom } from "../src/room-data.js";
import { quests } from "../src/quest-data.js";
const catalog = new Map(quests.map((quest) => [quest.id, quest]));
const attemptFormat = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const dateInBangkok = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "medium",
});

export function json(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function startQuest(input, db, player, now) {
  const { attemptId, questId } = input;
  if (typeof attemptId !== "string" || !attemptFormat.test(attemptId) || !catalog.has(questId)) {
    return json({ error: "invalid assessment" }, 400);
  }
  const identity = validateAssessmentIdentity(input);
  if (typeof identity === "string") return json({ error: "invalid assessment identity", field: identity }, 400);
  // Keep the legacy unique email key for existing records and allow repeated use of a respondent's email.
  const legacyEmailKey = "msc-" + attemptId.replaceAll("-", "") + "@example.com";
  const [, receipt] = await db.batch([
    db.prepare(`
      INSERT INTO assessment_attempt (id, player, nickname, email, quest_id, started_at, respondent_email, respondent_name, company)
      SELECT ?, id, name, ?, ?, ?, ?, ?, ? FROM office_presence WHERE id = ? AND room = ? AND seen >= ?
      AND NOT EXISTS (SELECT 1 FROM assessment_attempt WHERE player = ? AND started_at > ?)
      ON CONFLICT(id) DO NOTHING
    `).bind(attemptId, legacyEmailKey, questId, now, identity.email, identity.name, identity.company,
      player, learningRoom, now - 20000, player, now - 1500),
    db.prepare(`
      SELECT id FROM assessment_attempt WHERE id = ? AND player = ? AND quest_id = ?
      AND respondent_email = ? AND respondent_name = ? AND company = ?
    `).bind(attemptId, player, questId, identity.email, identity.name, identity.company),
  ]);
  return receipt.results.length ? json({ ok: true }) : json({ error: "assessment unavailable" }, 409);
}

export async function saveResult({ attemptId, answers }, db, player) {
  if (typeof attemptId !== "string" || !attemptFormat.test(attemptId)) return json({ error: "invalid attempt" }, 400);
  const attempt = await db.prepare("SELECT quest_id FROM assessment_attempt WHERE id = ? AND player = ?").bind(attemptId, player).first();
  if (!attempt) return json({ error: "assessment not found" }, 404);
  const quest = catalog.get(attempt.quest_id);
  if (!quest || !Array.isArray(answers) || answers.length !== quest.questions.length ||
      answers.some((answer, index) => !Number.isInteger(answer) || answer < 0 || answer >= quest.questions[index].options.length)) {
    return json({ error: "invalid answers" }, 400);
  }
  const score = quest.questions.filter((question, index) => question.correct === answers[index]).length;
  const result = await db.prepare(`
    UPDATE assessment_attempt
    SET submitted_at = COALESCE(submitted_at, ?), score = COALESCE(score, ?)
    WHERE id = ? AND player = ? RETURNING score
  `).bind(Date.now(), score, attemptId, player).first();
  return json({ score: result.score });
}

function escape(text) {
  return String(text).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

export async function report(db, url) {
  const pageSize = 100;
  const requested = Number(url.searchParams.get("page"));
  const page = Number.isSafeInteger(requested) && requested > 0 && requested <= Math.floor(Number.MAX_SAFE_INTEGER / pageSize)
    ? requested : 1;
  const { results } = await db.prepare(`
    SELECT nickname, respondent_name, respondent_email, company, quest_id, started_at, submitted_at, score, id FROM assessment_attempt
    ORDER BY started_at DESC, id DESC LIMIT ? OFFSET ?
  `).bind(pageSize + 1, (page - 1) * pageSize).all();
  const date = (value) => value === null ? "—" : dateInBangkok.format(value);
  const rows = results.slice(0, pageSize).map((entry) => {
    const quest = catalog.get(entry.quest_id);
    const passed = entry.score === null ? null : entry.score >= 2;
    const result = passed === null ? "เริ่มแล้ว" : passed ? "ผ่าน" : "ยังไม่ผ่าน";
    const score = entry.score === null || !quest ? "—" : `${entry.score}/${quest.questions.length}`;
    const topic = quest?.title || entry.quest_id;
    return "<tr>" + [entry.respondent_name ?? "—", entry.respondent_email ?? "—", entry.company ?? "—", entry.nickname, topic,
      date(entry.started_at), date(entry.submitted_at), score, result]
      .map((value) => `<td>${escape(value)}</td>`).join("") + "</tr>";
  }).join("");
  const previous = page > 1 ? `<a href="?page=${page - 1}">หน้าก่อน</a>` : "";
  const next = results.length > pageSize ? `<a href="?page=${page + 1}">หน้าถัดไป</a>` : "";
  return new Response(`<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Assessment Log | MSC Virtual Office V18</title>
  <style>body{margin:0;background:#081b2c;color:#edf7ff;font:16px/1.55 system-ui,sans-serif}main{max-width:82rem;margin:auto;padding:clamp(1rem,5vw,3.3rem)}a{color:#a2e7fa}table{border-collapse:collapse;width:100%;text-align:left;min-width:65rem}td,th{padding:.7rem;border-bottom:1px solid #426579;overflow-wrap:anywhere}th{background:#17364b}.table{overflow:auto}h1{font-size:clamp(1.7rem,5vw,2.6rem)}nav{display:flex;gap:1rem;margin-top:1rem}${adminNavigationStyles}</style>
  <main>${adminNavigation()}<h1>Assessment Log</h1>
  ${rows ? `<div class="table"><table><thead><tr><th>ชื่อ</th><th>อีเมล</th><th>บริษัท</th><th>ชื่อเล่น</th><th>เควส</th><th>เวลาเริ่ม (ไทย)</th><th>เวลาส่ง (ไทย)</th><th>คะแนน</th><th>ผล</th></tr></thead><tbody>${rows}</tbody></table></div>` : "<p>ยังไม่มีรายการในหน้านี้</p>"}
  ${previous || next ? `<nav aria-label="หน้ารายงาน">${previous}${next}</nav>` : ""}
  </main></html>`, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
