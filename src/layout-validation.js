import { rooms } from "./room-data.js";
import { layoutLabel, layoutPositionIssue } from "./layout-data.js";
import { buildRoomLayout, copyRoomLayout } from "./rooms.js";
import { canStand, unreachablePoint } from "./navigation.js";

const buildingBOffices = new Set(["salesB2", "salesB3"]);

function elevatorLanding(room) {
  const lift = room.exits.find(exit => exit.elevator);
  return { x: lift.x, z: lift.z + .44, label: "พื้นที่หน้าลิฟต์" };
}

export function validateOfficeLayout(items, id = "office") {
  const space = rooms[id];
  const { blockers, fixed, stations, snacks, bins, seats, features } = buildRoomLayout(id, items);
  for (const item of items) {
    const issue = layoutPositionIssue(item, items, fixed, space);
    if (issue) return issue;
  }
  const targets = [
    ...space.exits.map(spot => ({ ...spot, label: spot.label || "ทางเข้าออก" })),
    ...stations.filter(spot => spot.approach).map(spot => ({ ...spot.approach, label: spot.label })),
    ...seats.filter(spot => spot.approach).map(spot => ({ ...spot.approach, label: "จุดนั่ง" })),
    ...snacks.map(spot => ({ ...spot.approach, label: spot.label })),
    ...bins.filter(bin => (bin.index === 2 && snacks.length) || (bin.index === 1 && snacks.some(snack => snack.action === "popcorn")))
      .map(bin => ({ ...bin.approach, label: "ถังขยะ" })),
  ];
  if (buildingBOffices.has(id)) targets.push(elevatorLanding(space));
  if (features?.microwave) targets.push({ ...features.microwave.approach, label: "ไมโครเวฟ" });
  if (features?.sauna) targets.push({ ...features.sauna.approach, label: "ห้องซาวน่า" });
  if (!canStand(space, blockers, space.spawn.x, space.spawn.z)) return "จุดเข้าห้องถูกบัง";
  for (const target of targets) {
    if (!canStand(space, blockers, target.x, target.z)) return target.label + " ถูกบัง";
  }
  const unreachable = unreachablePoint(space, blockers, space.spawn, targets);
  return unreachable ? "เดินไปยัง " + unreachable.label + " ไม่ได้" : "";
}

export function prepareLayoutCopy(source, items, destination) {
  const copy = copyRoomLayout(source, items, destination);
  const moved = [];
  if (!copy.items || !buildingBOffices.has(destination)) return { ...copy, moved };

  const room = rooms[destination];
  const lift = room.exits.find(exit => exit.elevator);
  const access = [room.spawn, lift, elevatorLanding(room)];
  const accessClear = obstacles => access.every(spot => canStand(room, obstacles, spot.x, spot.z));
  const model = buildRoomLayout(destination, copy.items);
  const candidates = [];
  for (let dz = -12; dz <= 12; dz++) {
    for (let dx = -12; dx <= 12; dx++) {
      if (dx || dz) candidates.push({ dx: dx / 4, dz: dz / 4 });
    }
  }
  candidates.sort((a, b) => Math.hypot(a.dx, a.dz) - Math.hypot(b.dx, b.dz));

  for (const [index, item] of copy.items.entries()) {
    const collision = model.objects.get(item.id)?.collision ?? [];
    if (item.layer === "wall" || accessClear(collision)) continue;
    for (const { dx, dz } of candidates) {
      const place = { ...item, x: item.x + dx, z: item.z + dz };
      if (layoutPositionIssue(place, copy.items, model.fixed, room)) continue;
      const shifted = collision.map(obstacle => ({ ...obstacle, x: obstacle.x + dx, z: obstacle.z + dz }));
      if (!accessClear(shifted)) continue;
      copy.items[index] = place;
      moved.push(layoutLabel(item));
      break;
    }
  }
  return { ...copy, moved };
}
