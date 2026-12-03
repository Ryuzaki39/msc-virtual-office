const radius = .29;
const step = .3;
const neighbors = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];

export function canStand(room, blockers, x, z) {
  if (Math.abs(x) > room.width / 2 - radius || Math.abs(z) > room.depth / 2 - radius) return false;
  return !blockers.some((obstacle) =>
    Math.abs(x - obstacle.x) < obstacle.w / 2 + radius &&
    Math.abs(z - obstacle.z) < obstacle.d / 2 + radius,
  );
}

function walkingGrid(room, blockers, start) {
  const columns = Math.floor((room.width - 2 * radius) / step) + 1;
  const rows = Math.floor((room.depth - 2 * radius) / step) + 1;
  const left = -room.width / 2 + radius;
  const back = -room.depth / 2 + radius;
  const point = (index) => ({ x: left + (index % columns) * step, z: back + Math.floor(index / columns) * step });
  const free = new Uint8Array(columns * rows);
  const distance = ({ x, z }, to) => (x - to.x) ** 2 + (z - to.z) ** 2;
  let first = -1;
  let nearest = Infinity;
  for (let index = 0; index < free.length; index++) {
    const position = point(index);
    if (!canStand(room, blockers, position.x, position.z)) continue;
    free[index] = 1;
    const candidate = distance(position, start);
    if (candidate < nearest) {
      first = index;
      nearest = candidate;
    }
  }
  if (first === -1) return null;

  const previous = new Int32Array(free.length).fill(-1);
  const queue = [first];
  previous[first] = first;
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const index = queue[cursor];
    const x = index % columns;
    const z = Math.floor(index / columns);
    for (const [dx, dz] of neighbors) {
      if (x + dx < 0 || x + dx >= columns || z + dz < 0 || z + dz >= rows) continue;
      const next = index + dx + dz * columns;
      if (!free[next] || previous[next] !== -1) continue;
      if (dx && dz && (!free[index + dx] || !free[index + dz * columns])) continue;
      previous[next] = index;
      queue.push(next);
    }
  }
  return { point, first, previous, queue };
}

export function findRoute(room, blockers, start, target) {
  const grid = walkingGrid(room, blockers, start);
  if (!grid) return [];
  const { point, first, previous, queue } = grid;
  let best = first;
  let bestDistance = Infinity;
  for (const index of queue) {
    const { x, z } = point(index);
    const distance = (x - target.x) ** 2 + (z - target.z) ** 2;
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  const route = [];
  for (let index = best; index !== first; index = previous[index]) route.push(point(index));
  route.push(point(first));
  return route.reverse();
}

export function unreachablePoint(room, blockers, start, targets) {
  const grid = walkingGrid(room, blockers, start);
  const reachable = grid?.queue.map(grid.point) ?? [];
  return targets.find(target => !reachable.some(({ x, z }) => Math.hypot(x - target.x, z - target.z) < .30));
}
