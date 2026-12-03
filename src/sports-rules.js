export const sportsProtocol = 4;
export const sportsCountdown = 3200;
export const inputGrace = 170;
export const smashCapacity = 3;
export const swimDuration = 20000;
export const minStrokeGap = 65;
export const swimKeys = ["ArrowLeft", "ArrowRight"];
const swimSubmitGrace = 600;

export const sports = {
  swimming: { label: "แข่งว่ายน้ำ", room: "pool", size: 5 },
  pingpong: { label: "แข่งปิงปอง", room: "clubLobby", size: 2, interval: 1780, window: 210 },
};

export const roundTarget = (match, round) => match.start + 1110 + round * sports.pingpong.interval;
export const swimFinish = match => match.start + swimDuration + swimSubmitGrace;
export const matchExpiry = match => match.sport === "swimming"
  ? swimFinish(match) + 45000 : (match.lastActivity ?? match.start) + 100000;

export function pingFlight(match, round, power = 0) {
  const seed = Number.parseInt(match.id.slice(0, 8), 16) >>> 0;
  const random = Math.imul(seed ^ (round + 1), 1597334677) >>> 0;
  const spread = power === 2 ? .73 : .60;
  const special = round % 4 === 3 ? ["extend", "shrink", "split", "flip", "hide"][(random >>> 13) % 5] : "";
  const laneX = .5 + (random % 97 / 96 - .5) * spread;
  return {
    special, x: special === "flip" ? 1 - laneX : laneX, y: .88,
    paddle: special === "extend" ? .142 : special === "shrink" ? .047 : .087,
    power,
    flightTime: power === 2 ? 650 : power === 1 ? 815 : 1100,
    window: power === 2 ? 125 : power === 1 ? 165 : sports.pingpong.window,
  };
}

export function pingContact(flight, x, y, distance) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(distance) > flight.window) return "";
  const offset = Math.abs(x - flight.x) / flight.paddle;
  if (offset > 1) return "";
  return offset <= .48 && Math.abs(distance) <= 110 ? "perfect" : "return";
}

export function sportsStandings(match, now) {
  if (match.sport === "swimming") {
    const scores = match.strokes.map(lane => lane.score);
    const high = Math.max(...scores);
    const finished = now >= swimFinish(match);
    return { scores, finished, winners: !match.solo && finished && high > 0 ? scores.flatMap((score, lane) => score === high ? [lane] : []) : [] };
  }

  const time = match.forfeit === undefined ? now : Math.min(now, match.lastActivity);
  const scores = [0, 0], charge = [0, 0];
  let receiver = 0, rally = 0, power = 0, round = 0, hitIndex = 0;
  let flight = pingFlight(match, round, power);
  for (;;) {
    const hit = match.hits[hitIndex];
    if (hit?.round === round) {
      hitIndex++;
      rally++;
      power = hit.power;
      if (power) charge[receiver] = power === 2 ? 0 : charge[receiver] + 1;
    } else if (time < roundTarget(match, round) + flight.window + inputGrace) break;
    else {
      const winner = 1 - receiver;
      scores[winner]++;
      if (scores[winner] === 11 || (scores[winner] >= 7 && scores[winner] - scores[receiver] >= 2)) {
        return { scores, charge, winner, finished: true };
      }
      rally = power = 0;
    }
    receiver = 1 - receiver;
    flight = pingFlight(match, ++round, power);
  }
  if (match.forfeit !== undefined) return { scores, charge, winner: 1 - match.forfeit, forfeit: true, finished: true };
  return { scores, charge, receiver, rally, round, finished: false, flight };
}
