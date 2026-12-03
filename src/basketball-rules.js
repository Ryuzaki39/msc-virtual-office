export const basketballProtocol = 3;
export const shotReward = 5;
export const shotDuration = 12000;
export const scoreboard = { x: -7.35, z: -4.65 };
export const shootingSpot = { x: 0, z: -2.55 };
export const basket = { x: 0, y: 3.06, z: -5.25 };

const sweepTimings = [.91, 1.23, .81, 1.10, .95, 1.16];

export function shotProfile(streak, id) {
  const phase = (Number.parseInt(id.slice(24), 16) % sweepTimings.length);
  if (id[14] !== "8") return {
    width: Math.max(.062, .212 * .88 ** streak),
    duration: Math.max(540, 1040 - streak * 49),
    phase: (Number.parseInt(id.slice(0, 8), 16) >>> 0) % sweepTimings.length,
  };
  let seed = Number.parseInt(id.slice(0, 8), 16) >>> 0;
  let tier = 1, boundary = 8 + (seed % 8);
  while (streak >= boundary) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    boundary += 8 + ((seed >>> 16) % 8);
    tier++;
  }
  return {
    tier, width: Math.max(.047, .212 * .83 ** (tier - 1)),
    duration: Math.max(435, 1040 * .88 ** (tier - 1)),
    phase,
  };
}

export function meterPosition(elapsed, profile) {
  let remaining = Math.max(0, elapsed);
  let sweep = 0;
  let duration = profile.duration * sweepTimings[profile.phase];
  while (remaining >= duration) {
    remaining -= duration;
    sweep++;
    duration = profile.duration * sweepTimings[(profile.phase + sweep) % sweepTimings.length];
  }
  const progress = remaining / duration;
  const rhythm = (sweep + profile.phase) % 3;
  const position = rhythm === 0 ? progress ** 1.38 : rhythm === 1 ? 1 - (1 - progress) ** 1.42 : progress;
  return sweep % 2 === 0 ? position : 1 - position;
}

export function shotHits(elapsed, target, profile) {
  if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed > shotDuration) return false;
  return Math.abs(meterPosition(elapsed, profile) - target) <= profile.width / 2;
}
