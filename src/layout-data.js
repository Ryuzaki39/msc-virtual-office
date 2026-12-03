import { binSpot, officeDeskColumns, officeDeskRows, officeSofas, officeMeetings, officeStationsInRoom, pantryCoffee, rooms } from "./room-data.js";

const printer = officeStationsInRoom("office").find(station => station.id === "printer");
const water = officeStationsInRoom("office").find(station => station.id === "water");
export const binColors = [0x36a562, 0x267fc2, 0xeebd39, 0xc74a4c];
export const binOffsets = [-1.08, -.36, .36, 1.08];
export const officePlants = [
  { x: -8, z: -10.35, scale: 1.16 },
  { x: -13.8, z: 8.3, scale: 1.3 },
  { x: 3.45, z: 9, scale: 1.25 },
];
export const loungeTable = { x: -8.75, z: 10 };
export const pantryFridge = { x: -14.86, z: pantryCoffee.z };
export const pantryCounter = { x: -10.575, z: pantryCoffee.z };
export const pantrySink = { x: -10.4, z: -8.75 };
export function coffeeFootprint(rotation = 0) {
  const width = 1.52, depth = 1.22;
  const across = Math.abs(Math.cos(rotation)), along = Math.abs(Math.sin(rotation));
  return { width: width * across + depth * along, depth: width * along + depth * across };
}
const coffeeSize = coffeeFootprint();
const bigMeeting = officeMeetings[0];
const smallMeeting = {
  x: 0, z: 0, width: 5.9, depth: 4.65, tableWidth: 1.90, tableDepth: 2.7,
  seats: [-.73, .73].flatMap(z => [-1, 1].map(side => ({
    x: side * 1.37, z, facing: -side * Math.PI / 2, drop: .015,
    approach: { x: side * 2.05, z },
  }))),
};

const template = (label, width, depth, extra = {}) => ({ label, x: 0, z: 0, width, depth, ...extra });
export const layoutCatalog = {
  fixture: template("วัตถุประจำห้อง", 1, 1),
  desk: template("โต๊ะพนักงานคู่พร้อมพรม", 2.7, 1.46, { kind: "desk", centerZ: .26 }),
  deskBare: template("โต๊ะพนักงานคู่", 2.7, 1.46, { kind: "desk", centerZ: .26 }),
  rugDesk: template("พรมสีฟ้าใต้โต๊ะ", 3.2, 2.35, { kind: "rug", color: 0x7798b6 }),
  rugLarge: template("พรมสีเทา", 5.6, 3.4, { kind: "rug", color: 0xa9a9a0 }),
  partition: template("ผนังกั้น", 3.2, .24),
  clinicMockup: template("Mockup · ห้องพยาบาล", 6.4, 5.6),
  lactationMockup: template("Mockup · ห้องให้นมบุตร", 6.4, 5.6),
  clinicFloor: template("พื้นห้องพยาบาล", 6.4, 5.6, { kind: "rug", color: 0xcce3e1 }),
  nurseryFloor: template("พื้นห้องให้นมบุตร", 6.4, 5.6, { kind: "rug", color: 0xffebdc }),
  clinicBackWall: template("ผนังสูงห้องพยาบาล", 6.4, .22, { kind: "mockupWall", height: 2.44, color: 0xa2c9cb }),
  clinicSideWall: template("ผนังเตี้ยห้องพยาบาล", 5.38, .22, { kind: "mockupWall", height: 1.42, color: 0xa2c9cb }),
  nurseryBackWall: template("ผนังสูงห้องให้นมบุตร", 6.4, .22, { kind: "mockupWall", height: 2.44, color: 0xe7bfc1 }),
  nurserySideWall: template("ผนังเตี้ยห้องให้นมบุตร", 5.38, .22, { kind: "mockupWall", height: 1.42, color: 0xe7bfc1 }),
  clinicBed: template("เตียงพยาบาล", 2.55, 3.65),
  clinicCabinet: template("ตู้ห้องพยาบาล", 1.50, 1),
  firstAidBox: template("กล่องปฐมพยาบาลติดผนัง", 1.06, .66),
  nurseryRug: template("พรมสีม่วงห้องให้นมบุตร", 3.45, 2.53, { kind: "rug", color: 0xddcbed }),
  nurseryCrib: template("เตียงเด็ก", 2.2, 1.38),
  nurseryChangingTable: template("โต๊ะเปลี่ยนผ้าอ้อม", 1.7, .94),
  nurserySeat: template("เก้าอี้ให้นมบุตร", 1.25, 1.07, { kind: "sofa", cushions: [0], color: 0x76a99c }),
  nurseryPicture: template("รูปตกแต่งห้องเด็ก", 1.2, .1),
  roundTable: template("โต๊ะกลมไม้พร้อมเก้าอี้", 3.58, 3.53),
  longTable: template("โต๊ะยาวพร้อมเก้าอี้", 5.30, 3.10),
  glassDoor: template("ประตูกระจกอัตโนมัติ", 2.31, .20),
  wallClock: template("นาฬิกาแขวน", .95, .15),
  roomSign: template("ป้ายชื่อห้อง", 2.3, .13),
  cabinet: template("ตู้เก็บเอกสารไม้ 4 บาน", 1.83, .71),
  extinguisher: template("ถังดับเพลิง", .52, .54),
  waterfall: template("น้ำตกตกแต่ง", 3.7, 1.48),
  sofaSingle: template("โซฟา 1 ที่นั่ง", 1.17, 1.07, { kind: "sofa", cushions: [0], color: 0x466f99, mat: "lounge" }),
  sofaDouble: template("โซฟา 2 ที่นั่ง", 2.25, 1.07, { kind: "sofa", cushions: [-.45, .45], color: 0x466f99, mat: "lounge" }),
  sofa: template("โซฟา 3 ที่นั่ง", officeSofas[0].width, 1.07, { kind: "sofa", cushions: [-.85, 0, .85], color: 0x193477, mat: "lounge" }),
  loungeTable: template("โต๊ะกลาง", 1.75, .78, { mat: "lounge" }),
  printer: template("เครื่องพิมพ์", printer.width, printer.depth, { x: printer.x, z: printer.z }),
  water: template("ตู้กดน้ำ", water.width, water.depth, { x: water.x, z: water.z }),
  plant: template("ต้นไม้กระถาง", .86, .86, { scale: 1.25 }),
  coffee: template("เครื่องชงกาแฟ", coffeeSize.width, coffeeSize.depth, { x: pantryCoffee.x, z: pantryCoffee.z, mat: "pantry" }),
  counter: template("ตู้เคาน์เตอร์ Pantry", 3.50, 1.14, { x: pantryCounter.x, z: pantryCounter.z, mat: "pantry" }),
  sink: template("ซิงก์ล้างจาน", 1.54, 1.07, { x: pantrySink.x, z: pantrySink.z, mat: "pantry" }),
  bins: template("ชุดถังขยะแยก 4 สี", 2.92, .74),
  fridge: template("ตู้เย็น", 1.44, 1.36, { x: pantryFridge.x, z: pantryFridge.z, mat: "pantry" }),
  meetingChat: template("ห้องประชุมส่วนตัว · แชตเฉพาะในห้อง", smallMeeting.width, smallMeeting.depth, { kind: "meeting", room: smallMeeting }),
  studioMockup: template("Mockup · สตูดิโอถ่ายทำ", 7.5, 6),
  studioFloor: template("พื้นสตูดิโอ", 7.5, 6, { kind: "rug", color: 0x434d61 }),
  studioAcoustics: template("ผนังซับเสียงสตูดิโอ", 7.5, .27, { kind: "studio" }),
  studioBackdrop: template("ฉากฉายพื้นหลัง", 3.30, .3, { kind: "studio" }),
  studioCamera: template("กล้องถ่ายทำและขาตั้ง", .92, .92, { kind: "studio" }),
  studioLight: template("ไฟซอฟต์บ็อกซ์", .96, .91, { kind: "studio" }),
  studioDesk: template("โต๊ะตัดต่อ", 2.35, .91, { kind: "studio" }),
  studioDisplay: template("จอควบคุมสตูดิโอ", .96, .32, { kind: "studio" }),
  studioMic: template("ไมโครโฟนสตูดิโอ", .65, .65, { kind: "studio" }),
  studioMonitor: template("ลำโพงมอนิเตอร์", .55, .55, { kind: "studio" }),
  meetingSmall: template("ห้องประชุมเล็ก · 4 ที่นั่ง", smallMeeting.width, smallMeeting.depth, { kind: "meeting", room: smallMeeting }),
  meeting: template("ห้องประชุมใหญ่ · 6 ที่นั่ง", bigMeeting.width, bigMeeting.depth, { kind: "meeting", room: bigMeeting, x: bigMeeting.x, z: bigMeeting.z }),
};
export const maxLayoutItems = 100;
export const layoutSchema = 11;
export const layoutColor = /^#[0-9a-f]{6}$/i;
const firstBin = binSpot(rooms.office, 0);
const defaultBins = { x: firstBin.x - binOffsets[0], z: firstBin.z };
const place = (id, type, point, turn = 0) => ({ id, type, x: point.x, z: point.z, turn });
const defaultFurniture = [
  ...officeDeskColumns.flatMap(x => officeDeskRows.map(z => ({ type: "desk", x, z }))),
  ...officeSofas.map(({ x, z }) => ({ type: "sofa", x, z })),
].map((item, i) => place(item.type + "-" + (i + 1), item.type, item));

const amenities = [
  place("water-1", "water", water),
  place("lounge-table-1", "loungeTable", loungeTable),
  ...officePlants.map((point, i) => place("plant-" + (i + 1), "plant", point)),
  place("waste-pack", "bins", defaultBins),
];

const pantryParts = ["coffee", "counter", "fridge", "sink"];
export const defaultOfficeLayout = [
  ...defaultFurniture, ...amenities,
  place("printer-1", "printer", printer),
  ...pantryParts.map(type => place("pantry-1-" + type, type, layoutCatalog[type])),
];

export function validLayout(items) {
  if (!Array.isArray(items) || items.length > maxLayoutItems) return false;
  const ids = new Set();
  for (const item of items) {
    if (!item || !Object.hasOwn(layoutCatalog, item.type) || typeof item.id !== "string" ||
        !/^[a-z0-9-]{1,52}$/.test(item.id) || ids.has(item.id) || !Number.isFinite(item.x) ||
        Math.abs(item.x) > 16 || !Number.isFinite(item.z) || Math.abs(item.z) > 12 ||
        !Number.isInteger(item.turn) || item.turn < 0 || item.turn > 3) return false;
    if (item.type === "roomSign" && item.text !== undefined &&
      (typeof item.text !== "string" || item.text.length > 96 || !item.text.trim())) return false;
    if (item.color !== undefined && (typeof item.color !== "string" || !layoutColor.test(item.color))) return false;
    ids.add(item.id);
  }
  return true;
}

function relocate(point, item, origin) {
  const dx = point.x - origin.x, dz = point.z - origin.z;
  const x = [dx, dz, -dx, -dz][item.turn];
  const z = [dz, -dx, -dz, dx][item.turn];
  return { x: item.x + x, z: item.z + z };
}

export function layoutPosition(point, item) {
  return relocate(point, item, layoutCatalog[item.type]);
}

const mockupRecipes = {
  studioMockup: [
    ["studioFloor", 0, 0], ["studioAcoustics", 0, -2.865], ["studioBackdrop", .4, -2.40],
    ["studioDesk", -2.12, 1.55], ["studioDisplay", -2.12, 2.30], ["studioCamera", .55, 1.62], ["studioMic", .75, -.67],
    ["studioLight", -2.7, -.76], ["studioLight", 2.8, -.76, 3],
    ["studioMonitor", -3.22, -1.85], ["studioMonitor", 3.20, -1.85],
  ],
  clinicMockup: [
    ["clinicFloor", 0, 0],
    ["clinicBackWall", 0, -2.69],
    ["clinicSideWall", -3.09, .11, 1],
    ["clinicBed", -1.15, 0],
    ["clinicCabinet", 1.79, -1.31],
    ["firstAidBox", 1.79, -2.25],
  ],
  lactationMockup: [
    ["nurseryFloor", 0, 0],
    ["nurseryBackWall", 0, -2.69],
    ["nurserySideWall", -3.09, .11, 1],
    ["nurseryRug", 0, .57],
    ["nurseryCrib", -1.32, -1.38],
    ["nurseryChangingTable", 1.36, -1.42],
    ["nurserySeat", 1.42, .27],
    ["nurseryPicture", .32, -2.53],
  ],
};

export function mockupParts(item) {
  return (mockupRecipes[item?.type] ?? []).map(([type, x, z, turn = 0]) => ({
    type, ...layoutPosition({ x, z }, item), turn: (turn + item.turn) % 4, ...(item.color && { color: item.color }),
  }));
}

function transform(spot, item) {
  const next = { ...spot, ...layoutPosition(spot, item) };
  if (spot.approach) next.approach = layoutPosition(spot.approach, item);
  if (spot.facing !== undefined) next.facing = (spot.facing + item.turn * Math.PI / 2) % (Math.PI * 2);
  if (item.turn % 2 && spot.width !== undefined) [next.width, next.depth] = [spot.depth, spot.width];
  return next;
}

export function readStoredLayout(record) {
  if (record.schema >= 3) return record.items;
  const items = Array.isArray(record) ? [...defaultFurniture, ...record] : record.items;
  const ids = new Set(items.map(({ id }) => id));
  const legacyId = id => {
    while (ids.has(id)) id = "old-" + id.slice(0, 44);
    ids.add(id);
    return id;
  };
  if (record.schema === 2) {
    const standalone = items.filter(item => /^bin[0-3]$/.test(item.type));
    const upgraded = items.filter(item => !standalone.includes(item));
    const anchor = standalone.find(item => item.type === "bin2") ?? standalone[0];
    if (anchor) {
      const index = Number(anchor.type.slice(-1));
      const preferred = relocate({ x: 0, z: 0 }, anchor, { x: binOffsets[index], z: 0 });
      insertIfClear(upgraded, place(legacyId("waste-pack"), "bins", preferred, anchor.turn), defaultBins);
    }
    const counter = items.find(item => item.type === "counter");
    if (counter) {
      const preferred = layoutPosition(pantrySink, counter);
      insertIfClear(upgraded, place(legacyId("pantry-sink"), "sink", preferred, counter.turn), pantrySink);
    }
    return upgraded;
  }
  return [
    ...items.flatMap(item => item.type !== "pantry" ? [item] : pantryParts.map(type => {
      const point = relocate(layoutCatalog[type], item, { x: -12.34, z: -8.55 });
      return place(legacyId("legacy-pantry-" + type), type, point, item.turn);
    })),
    ...amenities.map(item => ({ ...item, id: legacyId(item.id) })),
  ];
}

export function roomSignSize(text = "ชื่อห้อง") {
  const count = Array.from(text).filter(character => !/\p{Mark}/u.test(character)).length;
  return { width: Math.max(1.25, Math.min(5.60, count * .135 + .5)), height: count > 37 ? .88 : .54 };
}

export function layoutFootprint(item) {
  const { x, z, width: baseWidth, depth, centerZ = 0 } = item.type === "fixture" ? { x: 0, z: 0, width: item.width, depth: item.depth } : layoutCatalog[item.type];
  const width = item.type === "roomSign" ? roomSignSize(item.text).width : baseWidth;
  return {
    ...layoutPosition({ x, z: z + centerZ }, item),
    w: item.turn % 2 ? depth : width,
    d: item.turn % 2 ? width : depth,
  };
}

export const footprintsOverlap = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 - .025 &&
  Math.abs(a.z - b.z) < (a.d + b.d) / 2 - .025;

export const layoutLayer = item => item.layer ?? layoutCatalog[item.type].kind;

export const layoutLabel = item => item.label ?? layoutCatalog[item.type].label;

export function layoutPositionIssue(item, items, fixed = [], room = rooms.office) {
  const zone = layoutFootprint(item);
  const label = layoutLabel(item);
  if (Math.abs(zone.x) + zone.w / 2 > room.width / 2 + 1e-8 ||
      Math.abs(zone.z) + zone.d / 2 > room.depth / 2 + 1e-8) return label + " อยู่นอกขอบห้อง";
  if (layoutLayer(item) === "rug") return "";
  const obstruction = items.find(other => other.id !== item.id && layoutLayer(other) !== "rug" &&
    footprintsOverlap(zone, layoutFootprint(other)));
  if (obstruction) return label + " ทับ " + layoutLabel(obstruction);
  if (fixed.some(obstacle => footprintsOverlap(zone, obstacle))) return label + " ทับโครงสร้างหรือทางเข้าออก";
  return "";
}

function insertIfClear(items, preferred, fallback) {
  const candidates = [preferred, { ...preferred, ...fallback, turn: 0 }];
  for (let radius = .5; radius <= 4; radius += .5) {
    for (const [dx, dz] of [[0, radius], [0, -radius], [radius, 0], [-radius, 0], [radius, radius], [-radius, radius]]) {
      candidates.push({ ...preferred, x: preferred.x + dx, z: preferred.z + dz });
    }
  }
  items.push(candidates.find(item => !layoutPositionIssue(item, items)) ?? preferred);
}

const gridStep = .25;
const alignDistance = .38;
const rowDistance = .65;

export function snapLayoutItem(item, items, axes = ["x", "z"], align = true) {
  const footprint = layoutFootprint(item);
  const neighbors = items.filter(other => other.id !== item.id).map(other => ({
    ...layoutFootprint(other), type: other.type,
  }));
  const snapped = { ...item };
  for (const axis of axes) {
    const cross = axis === "x" ? "z" : "x";
    const size = axis === "x" ? "w" : "d";
    const crossSize = axis === "x" ? "d" : "w";
    const raw = footprint[axis];
    let target = Math.round(raw / gridStep) * gridStep;
    let distance = alignDistance;
    if (align) {
      const nearby = neighbors.filter(peer => Math.abs(peer[cross] - footprint[cross]) <=
        (peer[crossSize] + footprint[crossSize]) / 2 + 3.1);
      const consider = (value, tolerance = alignDistance) => {
        const delta = Math.abs(raw - value);
        if (delta < distance && delta <= tolerance) {
          target = value;
          distance = delta;
        }
      };
      for (const peer of nearby) {
        consider(peer[axis]);
        if (peer.type !== item.type) {
          const halfDifference = (footprint[size] - peer[size]) / 2;
          consider(peer[axis] + halfDifference, .24);
          consider(peer[axis] - halfDifference, .24);
        }
      }
      const row = nearby.filter(peer => peer.type === item.type &&
        Math.abs(peer[cross] - footprint[cross]) < rowDistance && Math.abs(peer[size] - footprint[size]) < .01)
        .sort((a, b) => a[axis] - b[axis]);
      for (let index = 1; index < row.length; index++) {
        const left = row[index - 1][axis];
        const right = row[index][axis];
        const spacing = right - left;
        if (spacing < footprint[size] + .32 || spacing > footprint[size] + 3) continue;
        consider(left - spacing);
        consider(right + spacing);
      }
    }
    snapped[axis] = Math.round((item[axis] + target - raw) * 10000) / 10000;
  }
  return snapped;
}

export function layoutMats(items, blueMats = true) {
  const colors = blueMats ? { lounge: 0xa8bac9, pantry: 0xb4ccc3 } : { pantry: 0xb4ccc3 };
  const mats = [];
  for (const [kind, color] of Object.entries(colors)) {
    const pending = items.filter(item => layoutCatalog[item.type].mat === kind).map(layoutFootprint);
    while (pending.length) {
      const group = [pending.pop()];
      for (let i = 0; i < group.length; i++) {
        const a = group[i];
        for (let j = pending.length - 1; j >= 0; j--) {
          const b = pending[j];
          if (Math.abs(a.x - b.x) <= (a.w + b.w) / 2 + 1.35 && Math.abs(a.z - b.z) <= (a.d + b.d) / 2 + 1.35) {
            group.push(...pending.splice(j, 1));
          }
        }
      }
      const left = Math.max(-16, Math.min(...group.map(a => a.x - a.w / 2)) - .35);
      const right = Math.min(16, Math.max(...group.map(a => a.x + a.w / 2)) + .35);
      const back = Math.max(-12, Math.min(...group.map(a => a.z - a.d / 2)) - .35);
      const front = Math.min(12, Math.max(...group.map(a => a.z + a.d / 2)) + .35);
      mats.push({ x: (left + right) / 2, z: (back + front) / 2, width: right - left, depth: front - back, color });
    }
  }
  return mats;
}

export function meetingAt(zones, x, z) {
  return zones.find(zone => Math.abs(x - zone.x) < zone.w / 2 - .14 &&
    Math.abs(z - zone.z) < zone.d / 2 - .14)?.id ?? "";
}

export function resolveOfficeLayout(items) {
  const stations = [], seats = [], snacks = [], bins = [];
  const meetings = [];
  for (const item of items) {
    const spec = layoutCatalog[item.type];
    if (spec.kind === "desk") {
      seats.push(...[-.675, .675].map(x => transform({
        x, z: .91, facing: Math.PI, drop: .015, approach: { x, z: 1.42 },
      }, item)));
    }
    if (spec.kind === "sofa") {
      seats.push(...spec.cushions.map(x => transform({ x, z: .06, facing: 0, drop: -.055, approach: { x, z: 1 } }, item)));
    }
    if (spec.kind === "meeting") meetings.push(item);
    if (item.type === "printer") stations.push(transform(printer, item));
    if (item.type === "water") stations.push(transform(water, item));
    if (item.type === "coffee") snacks.push(transform(pantryCoffee, item));
    if (item.type === "bins") {
      for (const [index, x] of binOffsets.entries()) bins.push(transform({ x, z: 0, index, approach: { x, z: 1 } }, item));
    }
  }
  for (const [i, item] of meetings.entries()) {
    const spec = layoutCatalog[item.type];
    const { x, z, tableWidth, tableDepth, seats: spots } = spec.room;
    stations.push(transform({ id: "meeting", label: "ห้องประชุม " + (i + 1),
      x, z, width: tableWidth, depth: tableDepth, height: 1 }, item));
    seats.push(...spots.map(spot => transform(spot, item)));
  }
  return { stations, seats, snacks, bins, meetingZones: meetings.filter(item => item.type === "meetingChat").map(item => ({ id: item.id, ...layoutFootprint(item) })) };
}
