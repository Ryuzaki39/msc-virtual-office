import { inputGrace, matchExpiry, minStrokeGap, pingContact, roundTarget, smashCapacity, sports, sportsCountdown, sportsProtocol, sportsStandings, swimDuration, swimFinish, swimKeys } from "../src/sports-rules.js";
import { json } from "./quest-report.js";

const queueLifetime = 7000;

function matchView(match, id, now) {
  const lane = match.players.findIndex(player => player.id === id);
  return {
    id: match.id, solo: Boolean(match.solo), start: match.start, players: match.players.map(player => player.name), lane,
    ...(match.sport === "pingpong" && { played: match.hits.filter(hit => hit.lane === lane).map(({ round, power }) => ({ round, power })) }),
    ...sportsStandings(match, now),
  };
}

function applyStrokes(match, lane, strokes, now) {
  if (!Array.isArray(strokes) || !strokes.length || strokes.length > 30) return "รายการจ้วงแขนไม่ถูกต้อง";
  if (match.finalized || now < match.start || now >= swimFinish(match)) return "หมดเวลาแข่งขัน";
  const state = match.strokes[lane];
  for (const entry of strokes) {
    if (!Array.isArray(entry)) continue;
    const [at, key] = entry;
    if (!Number.isInteger(at) || at < 0 || at >= swimDuration || !swimKeys.includes(key) ||
        at > now - match.start + inputGrace || now - match.start - at > 1800 ||
        (state.lastAt !== null && at - state.lastAt < minStrokeGap) || state.key === key) continue;
    state.lastAt = at;
    state.key = key;
    state.score++;
  }
}

function returnPing(match, lane, input, now) {
  const standings = sportsStandings(match, now);
  if (standings.finished || standings.round !== input.round || standings.receiver !== lane) return "จังหวะนี้ผ่านไปแล้ว";
  const lag = Math.min(inputGrace, Math.max(0, Number(input.lag) || 0));
  const contact = pingContact(standings.flight, input.x, input.y, now - lag - roundTarget(match, input.round));
  if (!contact) return "รับลูกไม่ทัน";
  const power = contact === "perfect" ? (standings.charge[lane] + 1 >= smashCapacity ? 2 : 1) : 0;
  match.hits.push({ lane, round: input.round, power });
  match.lastActivity = now;
}

async function recordSwimming(match, db, now) {
  const { finished, scores, winners } = sportsStandings(match, now);
  if (!finished) return;
  const players = match.players.map(({ id, name }, lane) => [id, scores[lane], Number(winners.length === 1 && winners[0] === lane), name]);
  await db.prepare(`
    INSERT OR IGNORE INTO swimming_result (match_id, player, score, won, finished_at, name)
    SELECT ?, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), ?, json_extract(value, '$[3]')
    FROM json_each(?) WHERE ? >= COALESCE((SELECT cut_at FROM sport_board_reset WHERE sport = 'swimming'), 0)
  `).bind(match.id, swimFinish(match), JSON.stringify(players), match.start).run();
}

async function recordPingpong(match, db, now) {
  const { scores, winner, finished } = sportsStandings(match, now);
  if (!finished) return;
  const players = match.players.map(({id,name}, lane) => [id, scores[lane], Number(winner === lane), name]);
  await db.prepare(`
    INSERT OR IGNORE INTO pingpong_result (match_id, player, score, won, name, finished_at)
    SELECT ?, json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]'), json_extract(value, '$[3]'), ?
    FROM json_each(?) WHERE ? >= COALESCE((SELECT cut_at FROM sport_board_reset WHERE sport = 'pingpong'), 0)
  `).bind(match.id, now, JSON.stringify(players), match.start).run();
}

function swimmingStats(db, id) {
  return db.prepare("SELECT COUNT(*) AS races, COALESCE(MAX(score), 0) AS best, COALESCE(SUM(won), 0) AS wins FROM swimming_result WHERE player = ?")
    .bind(id).first();
}

export async function sportsMatch(input, db, id, now) {
  const { sport, action, matchId } = input;
  if (input.protocol !== sportsProtocol) return json({ error: "โหลดหน้าเกมใหม่เพื่อเล่นเวอร์ชันล่าสุดค่ะ" }, 409);
  const rules = Object.hasOwn(sports, sport) ? sports[sport] : null;
  if (!rules || !["join", "solo", "poll", "hit", "stroke", "leave", "stats"].includes(action) ||
      (action === "hit" && sport !== "pingpong") || (["stroke", "stats", "solo"].includes(action) && sport !== "swimming")) {
    return json({ error: "รายการแข่งขันไม่ถูกต้อง" }, 400);
  }
  if (action === "stats") return json({ stats: await swimmingStats(db, id) });
  const player = await db.prepare("SELECT name FROM office_presence WHERE id = ? AND room = ? AND seen >= ?")
    .bind(id, rules.room, now - 20000).first();
  if (!player && action !== "leave") return json({ error: "เข้าห้องแข่งขันในเกมก่อนค่ะ" }, 409);
  await db.prepare("INSERT INTO office_sport (sport, state) VALUES (?, '{}') ON CONFLICT DO NOTHING").bind(sport).run();
  for (let attempt = 0; attempt < 9; attempt++) {
    const { state, revision } = await db.prepare("SELECT state, revision FROM office_sport WHERE sport = ?").bind(sport).first();
    const decoded = JSON.parse(state);
    const { queue = [], matches = [] } = decoded.protocol === sportsProtocol ? decoded : {};
    const validQueue = queue.filter(peer => peer.seen > now - queueLifetime);
    const waiting = validQueue.filter(peer => peer.id !== id);
    const alreadyFinalized = new Set();
    if (sport === "swimming") {
      for (const previous of matches) {
        if (previous.finalized) {
          alreadyFinalized.add(previous.id);
          if (matchExpiry(previous) <= now) await recordSwimming(previous, db, now);
        }
        if (now >= swimFinish(previous)) previous.finalized = true;
      }
    }
    const active = matches.filter(match => matchExpiry(match) > now ||
      (sport === "swimming" && !alreadyFinalized.has(match.id)));
    const assigned = active.findLast(match => match.players.some(peer => peer.id === id));
    let match = assigned?.id === matchId ? assigned : undefined;
    let error;
    if (action === "solo") {
      if (assigned && !sportsStandings(assigned, now).finished) match = assigned;
      else {
        match = { id: crypto.randomUUID(), sport, solo: true, players: [{id, name:player.name}], start: now + sportsCountdown, strokes: [{score:0,lastAt:null}] };
        active.push(match);
      }
    } else if (action === "join" || action === "poll") {
      const entry = validQueue.find(peer => peer.id === id);
      if (assigned && !sportsStandings(assigned, now).finished) match = assigned;
      else if (action === "join" || entry) {
        waiting.push({ id, name: player.name, joined: entry?.joined ?? now, seen: now });
        waiting.sort((a, b) => a.joined - b.joined || a.id.localeCompare(b.id));
        if (waiting.length >= rules.size) {
          const players = waiting.splice(0, rules.size).map(({ id, name }) => ({ id, name }));
          const created = { id: crypto.randomUUID(), sport, players, start: now + sportsCountdown,
            ...(sport === "swimming" ? { strokes: players.map(() => ({ score: 0, lastAt: null })) } : { hits: [] }) };
          active.push(created);
          if (players.some(peer => peer.id === id)) match = created;
        }
      } else if (assigned) match = assigned;
    } else if (action === "leave" && sport === "pingpong" && assigned && !sportsStandings(assigned, now).finished) {
      assigned.forfeit = assigned.players.findIndex(peer => peer.id === id);
      assigned.lastActivity = now;
    } else if (action === "stroke" || action === "hit") {
      const lane = match?.players.findIndex(peer => peer.id === id) ?? -1;
      if (lane < 0 || now < match.start) error = "รอเริ่มการแข่งขัน";
      else error = action === "stroke" ? applyStrokes(match, lane, input.strokes, now) : returnPing(match, lane, input, now);
    }
    const next = JSON.stringify({ protocol: sportsProtocol, queue: waiting, matches: active });
    if (next !== state) {
      const changed = await db.prepare("UPDATE office_sport SET state = ?, revision = revision + 1 WHERE sport = ? AND revision = ? RETURNING revision")
        .bind(next, sport, revision).first();
      if (!changed) continue;
    }
    if (sport === "pingpong") {
      for (const previous of matches) {
        if (previous.finalized || !sportsStandings(previous, now).finished) continue;
        await recordPingpong(previous, db, now);
      }
    }
    const view = match ? matchView(match, id, now) : null;
    let stats;
    if (sport === "swimming") {
      for (const previous of active) {
        if (previous.finalized && (previous.id === assigned?.id || !alreadyFinalized.has(previous.id))) {
          await recordSwimming(previous, db, now);
        }
      }
      if (view?.finished) stats = await swimmingStats(db, id);
    }
    return json({ now, waiting: waiting.length, queue: waiting.map(peer => ({ name: peer.name, own: peer.id === id })), match: view, error, stats });
  }
  return json({ error: "กำลังจัดลู่หรือโต๊ะ กรุณาลองใหม่" }, 409);
}
