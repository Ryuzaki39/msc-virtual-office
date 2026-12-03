import { json } from "./quest-report.js";
import { basketballProtocol, shotDuration, shotReward, shotHits, shotProfile } from "../src/basketball-rules.js";

const shotId = /^[a-f0-9-]{36}$/;

export async function startShot({ previousShot, protocol }, db, player, now) {
  if (protocol !== basketballProtocol) return json({ error: "โหลดหน้าเกมใหม่เพื่อชู้ตบาสค่ะ" }, 409);
  if (previousShot != null && (typeof previousShot !== "string" || !shotId.test(previousShot))) {
    return json({ error: "invalid previous shot" }, 400);
  }
  const uuid = crypto.randomUUID();
  const id = uuid.slice(0, 14) + "8" + uuid.slice(15);
  const target = (26 + crypto.getRandomValues(new Uint8Array(1))[0] % 49) / 100;
  const shot = await db.prepare(`
    INSERT INTO basketball_rhythm_attempt (player, shot_id, starts_at, target)
    SELECT id, ?, ?, ? FROM office_presence WHERE id = ? AND room = 'basketball' AND seen >= ?
    ON CONFLICT(player) DO UPDATE SET shot_id = CASE
      WHEN basketball_rhythm_attempt.shot_id = ? AND substr(basketball_rhythm_attempt.shot_id, 15, 1) = '8'
        AND basketball_rhythm_attempt.made = 1 AND basketball_rhythm_attempt.starts_at >= ?
      THEN substr(basketball_rhythm_attempt.shot_id, 1, 8) || substr(excluded.shot_id, 9)
      ELSE excluded.shot_id END,
      starts_at = excluded.starts_at, target = excluded.target, made = NULL,
      prior_streak = CASE
        WHEN basketball_rhythm_attempt.shot_id = ? AND substr(basketball_rhythm_attempt.shot_id, 15, 1) = '8' AND basketball_rhythm_attempt.made = 1 AND basketball_rhythm_attempt.starts_at >= ?
        THEN basketball_rhythm_attempt.prior_streak + 1 ELSE 0 END
    WHERE basketball_rhythm_attempt.made IS NOT NULL OR basketball_rhythm_attempt.starts_at < ?
    RETURNING shot_id, prior_streak
  `).bind(id, now + 650, target, player, now - 20000, previousShot ?? null, now - 30000, previousShot ?? null, now - 30000, now - 1600).first();
  return shot ? json({ id: shot.shot_id, startsAt: now + 650, target, profile: shotProfile(shot.prior_streak, shot.shot_id), serverTime: now }) : json({ error: "wait" }, 409);
}

export async function shoot({ id, lag, shownElapsed }, db, player, now) {
  if (typeof id !== "string" || !shotId.test(id)) return json({ error: "invalid shot" }, 400);
  const shot = await db.prepare("SELECT starts_at, target, made, prior_streak FROM basketball_rhythm_attempt WHERE player = ? AND shot_id = ?").bind(player, id).first();
  if (!shot) {
    const previous = await db.prepare("SELECT made, prior_streak FROM basketball_attempt WHERE player = ? AND shot_id = ? AND made IS NOT NULL")
      .bind(player, id).first();
    return previous ? shotReceipt(id, previous) : json({ error: "unknown shot" }, 404);
  }
  if (shot.made !== null) return shotReceipt(id, shot);
  const elapsed = now - shot.starts_at - Math.min(200, Math.max(0, Number(lag) || 0));
  // Judge the exact rendered frame within a bounded offset from server time.
  const rendered = shownElapsed === undefined ? elapsed : shownElapsed;
  const timely = Math.abs(elapsed - rendered) <= 800 && elapsed <= shotDuration + 800;
  const made = timely && shotHits(rendered, shot.target, shotProfile(shot.prior_streak, id));
  const [, receipt] = await db.batch([
    db.prepare(`
      INSERT INTO basketball_rhythm_score (player, name, best_streak, streak_at)
      SELECT p.id, p.name, a.prior_streak + 1, ? FROM office_presence p JOIN basketball_rhythm_attempt a ON a.player = p.id
      WHERE p.id = ? AND p.room = 'basketball' AND p.seen >= ? AND a.shot_id = ? AND a.made IS NULL AND ? = 1
      ON CONFLICT(player) DO UPDATE SET name = excluded.name,
        streak_at = CASE WHEN excluded.best_streak > basketball_rhythm_score.best_streak THEN excluded.streak_at ELSE basketball_rhythm_score.streak_at END,
        best_streak = MAX(excluded.best_streak, basketball_rhythm_score.best_streak)
      RETURNING player
    `).bind(now, player, now - 20000, id, Number(made)),
    db.prepare(`
      UPDATE basketball_rhythm_attempt SET made = CASE WHEN changes() = 1 THEN 1 ELSE 0 END
      WHERE player = ? AND shot_id = ? AND made IS NULL RETURNING made, prior_streak
    `).bind(player, id),
  ]);
  if (!receipt.results.length) {
    const saved = await db.prepare("SELECT made, prior_streak FROM basketball_rhythm_attempt WHERE player = ? AND shot_id = ?").bind(player, id).first();
    if (!saved) return json({ error: "unknown shot" }, 404);
    return shotReceipt(id, saved);
  }
  return shotReceipt(id, receipt.results[0]);
}

function shotReceipt(id, { made, prior_streak }) {
  return json({ id, made: made === 1, reward: made * shotReward, streak: made === 1 ? prior_streak + 1 : 0 });
}

export async function leaderboard(db) {
  const { results } = await db.prepare(`
    SELECT name, streak, streak AS baskets FROM (
      SELECT name, high AS streak, 0 AS streak_at, player FROM sport_board_override WHERE sport = 'basketball'
      UNION ALL
      SELECT name, best_streak, streak_at, player FROM basketball_rhythm_score b
      WHERE NOT EXISTS (SELECT 1 FROM sport_board_override WHERE sport = 'basketball' AND player = b.player)
    ) WHERE streak >= 2 ORDER BY streak DESC, streak_at ASC, player LIMIT 10
  `).all();
  return json({ players: results });
}
