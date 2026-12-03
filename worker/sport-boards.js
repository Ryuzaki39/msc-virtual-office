import { adminNavigation, adminNavigationStyles } from "./admin-navigation.js";
import { json } from "./quest-report.js";

const labels = { swimming: "ว่ายน้ำ", pingpong: "ปิงปอง", basketball: "บาสเกตบอล" };
const safe = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const pageHeaders = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" };
export async function sportRows(db, sport, order, limit = 10) {
  const summary = sport === "basketball"
    ? "SELECT player, name, 0 AS wins, best_streak AS high FROM basketball_rhythm_score"
    : `SELECT player, COALESCE(MAX(name), (SELECT p.name FROM office_presence p WHERE p.id = player), 'นักกีฬา MSC') AS name, SUM(won) AS wins, MAX(score) AS high
       FROM ${sport === "swimming" ? "swimming_result" : "pingpong_result"}
       WHERE finished_at >= COALESCE((SELECT cut_at FROM sport_board_reset WHERE sport = ?1), 0)
       GROUP BY player`;
  return (await db.prepare(`
    WITH recorded AS (${summary}), ranked AS (
      SELECT player, name, wins, high FROM sport_board_override WHERE sport = ?1
      UNION ALL
      SELECT player, name, wins, high FROM recorded
      WHERE NOT EXISTS (SELECT 1 FROM sport_board_override WHERE sport = ?1 AND player = recorded.player)
    )
    SELECT player, name, wins, high FROM ranked
      ${order === "wins" && sport !== "basketball" ? "WHERE wins > 0" : ""} ORDER BY
      ${order === "wins" ? "wins DESC, high DESC" : "high DESC, wins DESC"}, name, player LIMIT ?2
  `).bind(sport, limit).all()).results;
}

export async function publicSportBoard(db, sport, order) {
  if (!Object.hasOwn(labels, sport)) return json({ error: "ไม่พบกีฬา" }, 404);
  const rows = await sportRows(db, sport, order);
  return json({ players: rows.map(({name,wins,high}) => ({ name, wins, high })) });
}

export async function sportBoardAdmin(request, url, db) {
  const sport = url.searchParams.get("sport") ?? "swimming";
  if (!Object.hasOwn(labels, sport)) return json({ error: "ไม่พบกีฬา" }, 404);
  const target = "/sports-admin?sport=" + sport;
  if (request.method === "POST") {
    if (request.headers.get("Origin") !== url.origin) return json({ error: "origin" }, 403);
    const data = new URLSearchParams(await request.text());
    if (data.get("action") === "reset") {
      await db.batch([
        db.prepare("INSERT INTO sport_board_reset(sport,cut_at) VALUES (?,?) ON CONFLICT(sport) DO UPDATE SET cut_at=excluded.cut_at").bind(sport, Date.now()),
        db.prepare("DELETE FROM sport_board_override WHERE sport=?").bind(sport),
        ...(sport === "basketball" ? [
          db.prepare("DELETE FROM basketball_rhythm_score"), db.prepare("DELETE FROM basketball_rhythm_attempt"),
        ] : []),
      ]);
    } else if (data.get("action") === "edit") {
      const player = data.get("player");
      const name = data.get("name")?.trim();
      const wins = sport === "basketball" ? 0 : Number(data.get("wins"));
      const high = Number(data.get("high"));
      if (!player || !/^[a-f0-9]{32,64}$/.test(player) || !name || name.length > 42 ||
          ![wins,high].every(score => Number.isSafeInteger(score) && score >= 0 && score <= 1000000)) {
        return json({ error: "ชื่อหรือคะแนนไม่ถูกต้อง" }, 422);
      }
      const table = sport === "swimming" ? "swimming_result" : sport === "pingpong" ? "pingpong_result" : "basketball_rhythm_score";
      const known = await db.prepare(`SELECT player FROM ${table} WHERE player=? LIMIT 1`).bind(player).first();
      if (!known) return json({ error: "ไม่พบผู้เล่นในตารางนี้" }, 404);
      await db.prepare(`INSERT INTO sport_board_override(sport,player,name,wins,high) VALUES (?,?,?,?,?)
        ON CONFLICT(sport,player) DO UPDATE SET name=excluded.name,wins=excluded.wins,high=excluded.high`).bind(sport, player, name, wins, high).run();
    } else return json({ error: "ไม่พบคำสั่ง" }, 400);
    return new Response(null,{status:303,headers:{Location:target,"Cache-Control":"no-store"}});
  }
  if (request.method !== "GET") return json({ error: "method" }, 405);
  const rows = await sportRows(db, sport, "high", 100);
  const tabs = Object.entries(labels).map(([key,label]) => `<a href="/sports-admin?sport=${key}" ${key === sport ? 'aria-current="page"' : ''}>${label}</a>`).join(" ");
  const forms = rows.map(({player,name,wins,high}) => `<form method="post" action="${target}" class="score">
    <input type="hidden" name="action" value="edit"><input type="hidden" name="player" value="${safe(player)}">
    <label>ผู้เล่น<input name="name" maxlength="42" required value="${safe(name)}"></label>
    ${sport === "basketball" ? "" : `<label>ชนะ<input name="wins" type="number" min="0" max="1000000" value="${wins}" required></label>`}
    <label>คะแนนสูงสุด<input name="high" type="number" min="0" max="1000000" value="${high}" required></label><button>บันทึก</button>
  </form>`).join("");
  return new Response(`<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>จัดการตารางคะแนน</title><style>body{margin:0;background:#edf5fc;color:#142f4b;font:16px system-ui}main{max-width:55rem;margin:2rem auto;padding:1rem}nav,.score{display:flex;gap:.75rem;flex-wrap:wrap;align-items:end}.score,details{background:white;margin:.65rem 0;padding:.75rem;border-radius:.6rem}label{display:grid}button,input{font:inherit;padding:.4rem}a{color:#07558b}a[aria-current]{font-weight:bold}${adminNavigationStyles}</style>
  <main>${adminNavigation()}<h1>จัดการตารางคะแนนกีฬา</h1><nav aria-label="กีฬา">${tabs}</nav><h2>${labels[sport]}</h2>${forms || "<p>ยังไม่มีผลการแข่งขัน</p>"}
  <details><summary>รีเซ็ตตาราง${labels[sport]}</summary><form method="post" action="${target}"><input type="hidden" name="action" value="reset">
  <label><span><input required type="checkbox"> ยืนยันเริ่มตารางอันดับใหม่</span></label><button>รีเซ็ตคะแนน</button></form></details></main></html>`, {headers:pageHeaders});
}
