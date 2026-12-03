import { binColors, binOffsets, coffeeFootprint, defaultOfficeLayout, layoutCatalog, layoutMats, layoutPosition, mockupParts, pantryCounter, pantryFridge, pantrySink, resolveOfficeLayout, roomSignSize, validLayout } from "./layout-data.js";
import { basket, scoreboard } from "./basketball-rules.js";
import { binSpot, buildingALounges, buildingAReception, buildingASecretary, canteenTables, canteenSeats, cinemaSeats, pingPongTable, lobbySauna, compactPantry, coworkPantry, dceoTeam, microwave, libraryCounter, floor2Meetings, orientationCinema, orientationWaterfall, pantryCoffee, companyLogo, upperFloorTemplates, coworkComputerBar, coworkPhoneBoxes } from "./room-data.js";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

import { rooms, snackStations, miniHall, hallRowX, loungeCenters, loungeFront, loungeEnd, learningDeskX, learningDeskZ, officeDeskColumns, officeDeskRows, exerciseSpots, officeStationsInRoom, snacksInRoom, standardOfficeRooms } from "./room-data.js";

import { defaultAvatar } from "./avatar-options.js";

function fixture(parent, blockers, key, label, x, z, width, depth, draw, layer) {
  const context = parent.userData.layoutCapture;
  if (!context) return draw(parent, blockers);
  const id = "fixture-" + key;
  const base = { id, type: "fixture", label, x, z, width, depth, turn: 0, ...(layer && { layer }) };
  context.defaults.push(base);
  context.definitions.set(id, { base, draw, key });
  const item = context.items ? context.items.find(item => item.id === id && item.type === "fixture" && !item.sourceRoom) : base;
  if (!item) return;
  mountFixture(parent, blockers, context, item, { base, draw, key });
}

function mountFixture(parent, blockers, context, item, { base: { x, z }, draw, key }) {
  const pivot = new T.Group(), parts = new T.Group(), local = [];
  const angle = item.turn * Math.PI / 2;
  const shift = point => ({
    ...point, x: item.x + (point.x - x) * Math.cos(angle) + (point.z - z) * Math.sin(angle),
    z: item.z - (point.x - x) * Math.sin(angle) + (point.z - z) * Math.cos(angle),
  });
  draw(parts, local);
  if (item.color) tintLayoutObject(parts, item.color);
  parts.position.set(-x, 0, -z);
  pivot.position.set(item.x, 0, item.z);
  pivot.rotation.y = angle;
  pivot.add(parts);
  parent.add(pivot);
  const collision = local.map(obstacle => ({
    ...shift(obstacle), w: item.turn % 2 ? obstacle.d : obstacle.w, d: item.turn % 2 ? obstacle.w : obstacle.d,
  }));
  context.objects.set(item.id, { mesh: pivot, collision });
  context.transforms.set(key, point => ({
    ...shift(point), ...(point.approach && { approach: shift(point.approach) }),
    ...(point.facing !== undefined && { facing: point.facing + angle }),
  }));
  blockers.push(...collision);
}

function fixtureKey(type, x, z) {
  return type + "-" + [x, z].map(n => Math.round(n * 100).toString().replace("-", "m")).join("-");
}

const cube = new T.BoxGeometry(1, 1, 1);
const avatarBlock = new RoundedBoxGeometry(1, 1, 1, 1, .11);
// Split one surface at the hairline so the scalp and skin share the same edge.
function makeHeadSurfaces() {
  const geometry = new RoundedBoxGeometry(1, 1, 1, 2, .24);
  const { position, normal } = geometry.attributes;
  const surfaces = [{ positions: [], normals: [] }, { positions: [], normals: [] }];
  const hairline = (point) => point.y - T.MathUtils.clamp((point.z - .13) * 1.7 + .08, -.41, .36);
  for (let i = 0; i < position.count; i += 3) {
    const triangle = [i, i + 1, i + 2].map((index) => ({
      point: new T.Vector3().fromBufferAttribute(position, index),
      normal: new T.Vector3().fromBufferAttribute(normal, index),
    }));
    for (const [side, surface] of surfaces.entries()) {
      const polygon = [];
      const sign = side === 0 ? -1 : 1;
      for (const [index, start] of triangle.entries()) {
        const end = triangle[(index + 1) % 3];
        const a = hairline(start.point);
        const b = hairline(end.point);
        if (sign * a >= 0) polygon.push(start);
        if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
          const fraction = a / (a - b);
          polygon.push({
            point: start.point.clone().lerp(end.point, fraction),
            normal: start.normal.clone().lerp(end.normal, fraction).normalize(),
          });
        }
      }
      for (let j = 1; j + 1 < polygon.length; j++) {
        for (const vertex of [polygon[0], polygon[j], polygon[j + 1]]) {
          surface.positions.push(...vertex.point.toArray());
          surface.normals.push(...vertex.normal.toArray());
        }
      }
    }
  }
  geometry.dispose();
  return surfaces.map(({ positions, normals }) => new T.BufferGeometry()
    .setAttribute("position", new T.Float32BufferAttribute(positions, 3))
    .setAttribute("normal", new T.Float32BufferAttribute(normals, 3)));
}

const [avatarHead, avatarScalp] = makeHeadSurfaces();
const sphere = new T.SphereGeometry(1, 14, 10);
const cylinder = new T.CylinderGeometry(1, 1, 1, 16);
const materials = new Map();
function finish(color) {
  if (!materials.has(color)) {
    materials.set(color, new T.MeshStandardMaterial({ color, roughness: .69 }));
  }
  return materials.get(color);
}

function tintLayoutObject(group, color) {
  const tint = new T.Color(color);
  const changed = new Map();
  const recolor = material => {
    if (!material.color || material.map) return material;
    if (!changed.has(material)) {
      const tinted = material.clone();
      const lightness = material.color.getHSL({}).l;
      tinted.color.copy(tint).multiplyScalar(.65 + lightness * .35);
      tinted.userData.layoutTint = true;
      changed.set(material, tinted);
    }
    return changed.get(material);
  };
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(recolor) : recolor(mesh.material);
  });
}

function shape(parent, geometry, color, x, y, z, w, h, d, shadow = true) {
  const mesh = new T.Mesh(geometry, finish(color));
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function box(parent, color, x, y, z, w, h, d, shadow) {
  return shape(parent, cube, color, x, y, z, w, h, d, shadow);
}

function round(parent, color, x, y, z, radius, height) {
  return shape(parent, cylinder, color, x, y, z, radius, height, radius);
}

function ground(parent, color, x, y, z, w, h, d) {
  const surface = box(parent, color, x, y, z, w, h, d, false);
  surface.userData.ground = true;
  return surface;
}

const navy = 0x183b67;
const blue = 0x126cb4;
const cream = 0xe5e9df;
const wood = 0xc0966c;
const metal = 0x8398a0;

function addObstacle(blockers, x, z, w, d) {
  blockers.push({ x, z, w, d });
}

function plant(parent, x, z, scale = 1, y = 0) {
  const group = new T.Group();
  group.position.set(x, y, z);
  group.scale.setScalar(scale);
  parent.add(group);
  round(group, 0xe3ded1, 0, .17, 0, .31, .34);
  round(group, 0x564b40, 0, .345, 0, .265, .025);
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4;
    const size = .16 + (i % 3) * .04;
    const leaf = shape(group, sphere, i % 2 ? 0x3c8057 : 0x579966,
      Math.cos(angle) * .23, .57 + (i % 4) * .14, Math.sin(angle) * .23, size, .34, .088);
    leaf.rotation.set(Math.sin(angle) * .66, angle, Math.cos(angle) * -.66);
  }
}

function drawPottedPlant(parent, blockers, x, z, scale, obstacleX, obstacleZ, width, depth) {
  fixture(parent, blockers, fixtureKey("plant", x, z), "ต้นไม้กระถาง", obstacleX, obstacleZ, width, depth, (mesh, walls) => {
    plant(mesh, x, z, scale);
    addObstacle(walls, obstacleX, obstacleZ, width, depth);
  });
}

function roomRug(parent, blockers, key, color, x, y, z, width, height, depth) {
  fixture(parent, blockers, "rug-" + key, "พรมพื้น", x, z, width, depth,
    mesh => ground(mesh, color, x, y, z, width, height, depth), "rug");
}

function frame(parent, room, palette) {
  const { width, depth, exits } = room;
  ground(parent, 0x567287, 0, -.32, 0, width + .1, .50, depth + .1);
  ground(parent, palette.floor, 0, -.105, 0, width, .21, depth);
  for (let x = -width / 2 + 1; x < width / 2; x++) {
    const offset = (x + width / 2) % 2;
    if (offset === 0) ground(parent, palette.seam, x, .004, 0, .021, .005, depth);
  }
  for (let z = -depth / 2 + 1; z < depth / 2; z++) {
    if (!palette.tile && (z + depth / 2) % 2) continue;
    ground(parent, palette.seam, 0, .004, z, width, .005, .018);
  }

  const backZ = -depth / 2;
  const rightEdge = width / 2;
  const openings = exits.map(({ x }) => x).sort((a, b) => a - b);
  let start = -width / 2;
  const blockers = parent.userData.layoutCapture?.blockers ?? [];
  for (const [index, opening] of [...openings, rightEdge + 1.23].entries()) {
    const end = opening - 1.23;
    if (end - start >= .05) {
      const middle = (start + end) / 2, wallZ = backZ + .125;
      fixture(parent, blockers, "wall-back-" + index, "ผนังด้านหลังและหน้าต่าง", middle, wallZ, end - start, .25, (mesh, walls) => {
        drawWindowBay(mesh, palette.wall, start, end, backZ);
        addObstacle(walls, middle, wallZ, end - start, .25);
      }, "wall");
    }
    start = opening + 1.23;
  }
  fixture(parent, blockers, "wall-left", "ผนังด้านซ้าย", -width / 2 + .125, -.22, .25, depth - .96, (mesh, walls) => {
    box(mesh, palette.wall, -width / 2, 1.46, -.22, .25, 2.92, depth - .96);
    box(mesh, blue, -width / 2 + .12, 1.03, -.22, .024, .11, depth - .96);
    addObstacle(walls, -width / 2 + .125, -.22, .25, depth - .96);
  }, "wall");
  for (const exit of exits) drawPortal(parent, exit, backZ);

  box(parent, 0x7b959e, 0, .055, depth / 2 - .025, width, .13, .08);
  box(parent, 0x7b959e, rightEdge - .025, .055, 0, .08, .13, depth);
}

function drawWindowBay(parent, wall, start, end, z) {
  const width = end - start;
  if (width < .05) return;
  const center = (start + end) / 2;
  box(parent, wall, center, .51, z, width, 1.02, .23);
  box(parent, wall, center, 2.90, z, width, .35, .23);
  const panes = Math.max(1, Math.round(width / 2.25));
  const span = width / panes;
  for (let index = 0; index <= panes; index++) {
    const x = start + span * index;
    if (index < panes) {
      box(parent, 0x66899e, x + span / 2, 1.91, z - .07, span, 1.78, .05, false);
      for (let i = 1; i <= 3; i++) {
        const height = .18 + ((index * 19 + i * 43) % 11) * .047;
        box(parent, [0x87acbe, 0xabc9d4, 0x769aaf][i - 1],
          x + span * i / 4, 1.02 + height / 2, z + .014, span * .12, height, .025, false);
      }
    }
    box(parent, navy, x, 1.90, z + .025, .08, 1.82, .12);
  }
}

function drawPortal(parent, portal, backZ) {
  const group = new T.Group();
  group.position.set(portal.x, 0, backZ);
  parent.add(group);
  for (const x of [-1.12, 1.12]) box(group, navy, x, 1.12, 0, .19, 2.24, .29);
  box(group, navy, 0, 2.23, 0, 2.41, .19, .27);
  box(group, 0x57e3e1, 0, 2.15, .16, 1.80, .047, .023, false);
  if (portal.stairs) {
    for (let step = 0; step < 6; step++) {
      const rise = .15 + step * .20;
      box(group, step % 2 ? 0x94acb4 : 0xb1c2c8, 0, rise / 2, 2.45 - step * .43, 1.99, rise, .44);
    }
    for (const side of [-1, 1]) {
      for (const z of [.43, 2.35]) box(group, 0x556e7e, side * 1.03, .78, z, .085, 1.46, .085);
      const rail = box(group, 0x556e7e, side * 1.03, 1.49, 1.4, .10, .09, 2.26);
      rail.rotation.x = Math.PI / 8;
    }
  }
  if (portal.elevator) {
    for (const side of [-1, 1]) {
      box(group, side < 0 ? 0xa9bac6 : 0xc2cdd3, side * .49, 1.078, .05, .96, 2.15, .12);
      box(group, 0xd4dee3, side * .49, 1.08, .119, .025, 1.97, .018);
    }
    box(group, 0x304e64, 1.39, 1.13, .16, .25, .39, .14);
    box(group, 0x65dcca, 1.39, 1.19, .238, .095, .075, .025);
  }
  if (typeof document === "undefined") return;
  const sign = document.createElement("canvas");
  sign.width = 560;
  sign.height = 122;
  const ink = sign.getContext("2d");
  ink.fillStyle = "#edf3f1";
  ink.fillRect(0, 0, sign.width, sign.height);
  ink.fillStyle = "#136e7c";
  ink.fillRect(0, 0, 20, sign.height);
  ink.fillStyle = "#123044";
  ink.font = "bold 66px system-ui, sans-serif";
  ink.textAlign = "center";
  ink.textBaseline = "middle";
  ink.fillText(portal.label, 291, 59, 505);
  const texture = new T.CanvasTexture(sign);
  texture.colorSpace = T.SRGBColorSpace;
  const plaque = new T.Group();
  plaque.position.set(0, 2.48, .075);
  group.add(plaque);
  box(plaque, navy, 0, 0, 0, 2.86, .64, .145);
  const face = new T.Mesh(new T.PlaneGeometry(2.72, .57), new T.MeshBasicMaterial({ map: texture }));
  face.position.z = .079;
  face.userData.depthBias = -.02;
  plaque.add(face);
  ground(parent, 0x267f92, portal.x, .017, portal.z - .43, 2.17, .025, 1.52);
  for (const offset of [-.46, 0, .46]) ground(parent, 0x9ff2e6, portal.x + offset, .034, portal.z - .05, .24, .006, .068);
}

function desk(parent, blockers, x, z, w = 2.45, workstations = 2) {
  if (parent.userData.layoutCapture) return fixture(parent, blockers, fixtureKey("desk", x, z), "โต๊ะทำงาน", x, z, w, 1.46,
    (mesh, walls) => desk(mesh, walls, x, z, w, workstations));
  box(parent, wood, x, .91, z, w, .13, .91);
  for (let side of [-1, 1]) {
    box(parent, 0x455866, x + side * (w / 2 - .15), .43, z, .08, .86, .73);
  }
  box(parent, 0xf87828, x, 1.29, z - .37, w, .68, .105);
  box(parent, 0xffb16b, x, 1.63, z - .37, w, .042, .12);
  for (let index = 0; index < workstations; index++) {
    const left = x + w * ((index + .5) / workstations - .5);
    box(parent, navy, left, 1.275, z - .19, .62, .36, .055);
    box(parent, 0x86c4da, left, 1.283, z - .157, .55, .285, .008, false);
    box(parent, 0x466273, left, 1.014, z - .17, .22, .07, .2);
    box(parent, 0x384f60, left, .993, z + .126, .46, .022, .13);
    chair(parent, left, z + .91, blue, Math.PI);
  }
  addObstacle(blockers, x, z + .26, w, 1.46);
}

function chair(parent, x, z, color, rotation = 0) {
  const group = new T.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rotation;
  parent.add(group);
  box(group, color, 0, .48, 0, .58, .13, .57);
  box(group, color, 0, .72, -.23, .55, .52, .11);
  for (const dx of [-.2, .2]) {
    for (const dz of [-.2, .2]) box(group, metal, dx, .235, dz, .045, .47, .045);
  }
}

function sofa(parent, blockers, x, z, color, width = 3.15, cushions = [-.85, 0, .85]) {
  if (parent.userData.layoutCapture) return fixture(parent, blockers, fixtureKey("sofa", x, z), "โซฟา", x, z, width, 1.07,
    (mesh, walls) => sofa(mesh, walls, x, z, color, width, cushions));
  box(parent, color, x, .4, z, width, .36, 1.07);
  box(parent, color, x, .77, z - .42, width, .55, .2);
  for (const side of [-1, 1]) {
    box(parent, color, x + side * (width / 2 - .11), .57, z, .22, .36, 1.04);
  }
  const cushionColor = color === navy ? 0x3b6584 : color === blue ? 0xffe9c6 : 0x8abab3;
  for (const offset of cushions) box(parent, cushionColor, x + offset, .6, z + .06, .74, .12, .69);
  addObstacle(blockers, x, z, width, 1.04);
}

function officeFrame(parent, blockers, room) {
  frame(parent, room, { floor: 0xc6ccd0, seam: 0xb1bac3, wall: 0xe1e8ef, tile: true });
  for (const [index, mat] of layoutMats(defaultOfficeLayout).entries()) {
    roomRug(parent, blockers, "office-" + index, mat.color, mat.x, .016, mat.z, mat.width, .020, mat.depth);
  }
}

function drawLoungeTable(parent, blockers, { x, z }) {
  box(parent, wood, x, .35, z, 1.75, .12, .78);
  box(parent, navy, x, .15, z, 1.15, .3, .55);
  addObstacle(blockers, x, z, 1.75, .78);
}

function drawOfficeStations(parent, blockers, stations) {
  for (const station of stations) {
    if (station.id === "printer") drawPrinter(parent, blockers, station);
    if (station.id === "water") drawWaterDispenser(parent, blockers, station);
  }
}

function drawPrinter(parent, blockers, { x, z, width, depth }) {
  if (parent.userData.layoutCapture) return fixture(parent, blockers, "printer", "เครื่องพิมพ์", x, z, width, depth,
    (mesh, walls) => drawPrinter(mesh, walls, { x, z, width, depth }));
  box(parent, 0xe8e7de, x, .49, z, 1.19, .98, 1.55);
  box(parent, 0xd3d9d6, x, 1.18, z, 1.18, .41, 1.55);
  box(parent, 0x425564, x, 1.44, z, .89, .12, 1.26);
  box(parent, 0xf8f5eb, x + .15, 1.525, z, .63, .052, .90);
  box(parent, 0x354b59, x + .608, 1.10, z, .05, .22, .84);
  box(parent, 0xfcf8eb, x + .642, 1.078, z - .056, .185, .028, .49);
  box(parent, 0x9ae0cd, x + .636, 1.385, z + .42, .028, .096, .22, false);
  for (const y of [.26, .52, .76]) box(parent, 0x637782, x + .61, y, z, .028, .027, .62);
  addObstacle(blockers, x, z, width, depth);
}

function drawWaterDispenser(parent, blockers, { x, z, width, depth }) {
  if (parent.userData.layoutCapture) return fixture(parent, blockers, "water", "ตู้กดน้ำ", x, z, width, depth,
    (mesh, walls) => drawWaterDispenser(mesh, walls, { x, z, width, depth }));
  box(parent, 0xf0f2ed, x, .68, z, .74, 1.36, .76);
  box(parent, 0x314c60, x + .382, .864, z, .033, .47, .57);
  box(parent, 0x83cae3, x + .404, 1.061, z - .113, .03, .106, .095);
  box(parent, 0xcd7775, x + .404, 1.061, z + .113, .03, .106, .095);
  round(parent, 0x589ab5, x, 1.616, z, .27, .51);
  round(parent, 0x84c6db, x, 1.768, z, .276, .057);
  round(parent, 0x76afc2, x, 1.899, z, .20, .080);
  addObstacle(blockers, x, z, width, depth);
}

function glassEnclosure(parent, blockers, x, z, floorColor, width = 6.08, depth = 5.88) {
  const frameColor = 0x567784;
  ground(parent, floorColor, x, .023, z, width, .023, depth);

  // Low glazing and a cutaway entrance keep the furniture visible from the game camera.
  const glass = new T.MeshStandardMaterial({ color: 0x9dcbda, opacity: .29, transparent: true, depthWrite: false, roughness: .32 });
  const edge = width / 2 - .06;
  const back = z - depth / 2 + .04;
  const longSide = depth * .575;
  const shortSide = depth * .218;
  for (const [gx, gz, length, angle] of [
    [x, back, width - .05, 0], [x + edge, back + longSide / 2, longSide, Math.PI / 2],
    [x - edge, back + shortSide / 2, shortSide, Math.PI / 2],
  ]) {
    const divider = new T.Group();
    divider.position.set(gx, 0, gz);
    divider.rotation.y = angle;
    parent.add(divider);
    const pane = new T.Mesh(cube, glass);
    pane.position.set(0, 1.04, 0);
    pane.scale.set(length, 1.96, .069);
    divider.add(pane);
    for (const y of [.065, 2.05]) box(divider, frameColor, 0, y, 0, length, .103, .13);
    for (const dx of [-length / 2, 0, length / 2]) box(divider, frameColor, dx, 1.04, 0, .087, 2.07, .13);
    addObstacle(blockers, gx, gz, angle ? .145 : length, angle ? length : .145);
  }
}

function drawAutomaticGlassDoor(parent, blockers, { x, z, width, depth }) {
  const frame = 0x456475, height = 2.26, post = .085;
  const glass = new T.MeshStandardMaterial({ color: 0xc3eaf0, opacity: .27, transparent: true, depthWrite: false, roughness: .28 });
  const panels = [];
  const leafWidth = width / 2 - post;
  for (const side of [-1, 1]) {
    const postX = x + side * (width - post) / 2;
    box(parent, frame, postX, height / 2, z, post, height, depth);
    addObstacle(blockers, postX, z, post, depth);
    const hinge = new T.Group();
    hinge.position.set(x + side * (width / 2 - post), 0, z);
    parent.add(hinge);
    const leafX = -side * leafWidth / 2;
    const pane = new T.Mesh(cube, glass);
    pane.position.set(leafX, 1.08, 0);
    pane.scale.set(leafWidth - .03, 2.10, .048);
    hinge.add(pane);
    for (const y of [.054, 2.13]) box(hinge, frame, leafX, y, 0, leafWidth, .068, .075);
    box(hinge, frame, -side * (leafWidth - .035), 1.08, 0, .07, 2.15, .076);
    box(hinge, 0xa2b7c0, -side * (leafWidth - .15), 1.15, 0, .064, .31, .14);
    hinge.traverse(part => { if (part.isMesh) part.userData.layoutMoving = true; });
    panels.push({ hinge, side });
  }
  box(parent, frame, x, height, z, width, .115, depth);
  box(parent, 0x58e2cb, x, height - .058, z+.105, .23, .045, .025);
  return panels;
}

export function animateGlassDoors(doors, delta, player, peers = []) {
  for (const { x, z, panels } of doors) {
    const near = point => Math.hypot(point.x - x, point.z - z) <= 2;
    const open = (player && near(player)) || peers.some(near);
    for (const { hinge, side } of panels) {
      hinge.rotation.y = T.MathUtils.lerp(hinge.rotation.y, open ? side * 1.48 : 0, 1 - Math.exp(-delta * (open ? 17 : 8)));
    }
  }
}

function meetingArea(parent, blockers, { x, z, width, depth, tableWidth, tableDepth, seats }) {
  if (parent.userData.layoutCapture) return fixture(parent, blockers, fixtureKey("meeting", x, z), "ห้องประชุม", x, z, width, depth,
    (mesh, walls) => meetingArea(mesh, walls, { x, z, width, depth, tableWidth, tableDepth, seats }));
  glassEnclosure(parent, blockers, x, z, 0x789298, width, depth);
  box(parent, 0x516776, x, .42, z, tableWidth - .4, .85, tableDepth - 1.1);
  box(parent, 0xd7b289, x, .895, z, tableWidth, .133, tableDepth);
  addObstacle(blockers, x, z, tableWidth, tableDepth);
  for (const { x: sx, z: sz, facing } of seats) {
    chair(parent, sx, sz, 0x364e65, facing);
    const side = Math.sign(sx - x);
    box(parent, side > 0 ? 0x577e98 : 0xe0e5da, x + side * .79, .981, sz, .48, .041, .53);
  }
  const screenZ = z - depth / 2 + .13;
  box(parent, 0x263c4b, x, 1.32, screenZ, 3.7, 1.42, .095);
  box(parent, 0xb2d5df, x, 1.32, screenZ + .06, 3.44, 1.16, .027, false);
  box(parent, 0x527f97, x - .91, 1.32, screenZ + .079, .99, .67, .014, false);
  for (const y of [1.08, 1.32, 1.56]) {
    box(parent, 0xdbe8e8, x + .57, y, screenZ + .079, 1.36, .071, .015, false);
  }
}

function parquet(parent, { width, depth }) {
  const colors = [0xa66b41, 0xb47b4d, 0xb78152, 0x9c623d, 0xc38b59, 0xa87046];
  const columns = Math.round(width);
  const rows = Math.round(depth);
  const cellW = width / columns;
  const cellD = depth / rows;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const x = (i + .5) * cellW - width / 2;
      const z = (j + .5) * cellD - depth / 2;
      const across = (i + j) % 2 === 0;
      for (let board = 0; board < 3; board++) {
        const shift = (board - 1) / 3;
        const variation = (i * 23 + j * 7 + (i * j + 3) * (board + 1)) % colors.length;
        ground(parent, colors[variation], x + (across ? 0 : shift * cellW), .009,
          z + (across ? shift * cellD : 0), (across ? cellW : cellW / 3) - .018,
          .012, (across ? cellD / 3 : cellD) - .016);
      }
    }
  }
}

function solidShape(parent, outline, color, x, y, z, depth) {
  const geometry = new T.ExtrudeGeometry(outline, { depth, bevelEnabled: false, curveSegments: 12 });
  geometry.setIndex(Array.from({ length: geometry.attributes.position.count }, (_, i) => i));
  return shape(parent, geometry, color, x, y, z, 1, 1, 1);
}

function archOutline(radius, spring, outer, top) {
  const outline = new T.Shape();
  outline.moveTo(-outer, 0);
  outline.lineTo(-radius, 0);
  outline.lineTo(-radius, spring);
  outline.absarc(0, spring, radius, Math.PI, 0, true);
  outline.lineTo(radius, 0);
  outline.lineTo(outer, 0);
  outline.lineTo(outer, top);
  outline.lineTo(-outer, top);
  outline.closePath();
  return outline;
}

function loungeArch(parent, x, z) {
  const trim = new T.Shape();
  const inside = 1.02, outer = 1.24, spring = 1.92;
  trim.moveTo(-outer, 0);
  trim.lineTo(-inside, 0);
  trim.lineTo(-inside, spring);
  trim.absarc(0, spring, inside, Math.PI, 0, true);
  trim.lineTo(inside, 0);
  trim.lineTo(outer, 0);
  trim.lineTo(outer, spring);
  trim.absarc(0, spring, outer, 0, Math.PI, false);
  trim.closePath();
  solidShape(parent, archOutline(1.235, spring, 1.45, 3.36), 0x245cba, x, 0, z - .165, .21);
  solidShape(parent, trim, 0xffbe21, x, 0, z - .18, .33);
}

function curvedEnd(parent, blockers) {
  const { x, z } = loungeEnd;
  if (parent.userData.layoutCapture) return fixture(parent, blockers, "curved-lounge", "ที่นั่งโค้งน้ำเงิน–ครีม", x, z + 1.03, 2.42, 4.50, curvedEnd);
  // The three layers use the same rounded footprint as the seat below.
  function footprint(width, depth, radius) {
    const path = new T.Shape(), left = -width / 2, right = width / 2, top = -depth / 2, bottom = depth / 2;
    path.moveTo(left, top);
    path.lineTo(right - radius, top);
    path.quadraticCurveTo(right, top, right, top + radius);
    path.lineTo(right, bottom - radius);
    path.quadraticCurveTo(right, bottom, right - radius, bottom);
    path.lineTo(left, bottom);
    path.closePath();
    return path;
  }
  for (const [width, depth, radius, color, height, y, offset] of [
    [2.3, 2.15, .58, 0x2861bd, .53, 0, .84],
    [2.3, 2.15, .58, 0xffe2b6, .13, .53, .84],
    [2.3, 1.18, .47, 0x2861bd, .48, .52, .24],
    [2.3, 1.18, .47, 0xe4c6a1, 2.36, 1, .24],
    [2.35, 1.25, .48, 0x245cba, .13, 3.28, .24],
  ]) {
    const layer = solidShape(parent, footprint(width, depth, radius), color, x, y, z + offset, height);
    layer.rotation.x = -Math.PI / 2;
  }
  round(parent, 0xe1b481, x, .88, z + 2.73, .56, .10);
  round(parent, navy, x, .44, z + 2.73, .095, .88);
  addObstacle(blockers, x, z + .35, 2.4, 2.55);
  addObstacle(blockers, x, z + 2.73, 1.10, 1.10);
}

function buildMiniHall(parent, blockers) {
  const { screenX, firstX, centerZ, width, stepDepth } = miniHall;
  roomRug(parent, blockers, "mini-hall", 0x29475e, -7.08, .025, centerZ, 7.48, .035, width + .69);

  box(parent, 0x35546a, screenX, 1.80, centerZ, .17, 1.57, 3.20);
  box(parent, 0x9fbdcd, screenX + .09, 1.8, centerZ, .036, 1.37, 2.98, false);
  box(parent, 0xe1edf0, screenX + .113, 2.15, centerZ, .020, .11, 2.67, false);
  box(parent, 0xc5dce2, screenX + .113, 1.74, centerZ - .54, .021, .53, 1.12, false);
  for (let i = 0; i < 3; i++) {
    box(parent, 0xe1edf0, screenX + .114, 1.90 - i * .169, centerZ + .59, .022, .056, .85, false);
  }
  box(parent, 0xd0a779, -9.65, .12, centerZ, 1.95, .24, 3.75);
  addObstacle(blockers, -9.65, centerZ, 1.95, 3.75);

  fixture(parent, blockers, "mini-hall-seating", "ที่นั่งสีน้ำเงิน Mini Hall", firstX + stepDepth, centerZ, stepDepth * 3, width,
    (mesh, walls) => drawMiniHallSeats(mesh, walls));
}

function drawMiniHallSeats(parent, blockers) {
  const { firstX, centerZ, width, stepDepth, rowHeights, seatOffsets } = miniHall;
  rowHeights.forEach((height, row) => {
    const x = hallRowX(row);
    for (let panel = 0; panel < 8; panel++) {
      const span = width / 8;
      const z = centerZ + (panel - 3.5) * span;
      box(parent, 0x98643d, x, (height - .08) * .5, z, stepDepth, height - .08, span);
      box(parent, 0xe2b879, x, height - .04, z, stepDepth, .08, span);
      box(parent, 0xffda9a, x - stepDepth * .50, height - .04, z, .027, .032, span, false);
    }
    for (const offset of seatOffsets) {
      const pad = box(parent, row === 1 ? 0x356e9a : 0x28577b, x, height + .047, centerZ + offset, .62, .10, 1.04);
      pad.userData.depthBias = -.005;
    }
  });
  addObstacle(blockers, firstX + stepDepth, centerZ, stepDepth * 3, width);
}

function coffeeMachine(parent, blockers, { x, z } = snackStations[0], rotation = Math.PI * .49) {
  const { width, depth } = coffeeFootprint(rotation);
  if (parent.userData.layoutCapture) return fixture(parent, blockers, "coffee", "เครื่องชงกาแฟ", x, z, width, depth,
    (mesh, walls) => coffeeMachine(mesh, walls, { x, z }, rotation));
  const machine = new T.Group();
  machine.position.set(x, 0, z);
  machine.rotation.y = rotation;
  parent.add(machine);
  box(machine, 0x243848, 0, .48, 0, 1.35, .96, 1.05);
  box(machine, 0xbb996d, 0, .995, 0, 1.51, .11, 1.13);
  box(machine, 0xaebfc6, 0, 1.52, -.06, 1.19, .94, .80);
  box(machine, 0x263c4d, 0, 1.70, .36, 1.10, .37, .08);
  box(machine, 0x60d6dd, -.14, 1.71, .405, .33, .14, .018, false);
  round(machine, 0xf8c95d, .28, 1.71, .413, .085, .06).rotation.x = Math.PI / 2;
  box(machine, 0x1a2934, 0, 1.36, .362, .66, .31, .09);
  box(machine, 0x737e82, 0, 1.49, .46, .21, .06, .19);
  box(machine, 0x535f68, 0, 1.09, .455, .75, .05, .31);
  round(machine, 0xffeacf, 0, 1.195, .48, .113, .16);
  addObstacle(blockers, x, z, width, depth);
}

function popcornMachine(parent, blockers) {
  const { x, z } = snackStations[1];
  if (parent.userData.layoutCapture) return fixture(parent, blockers, "popcorn", "เครื่องป๊อปคอร์น", x, z, 1.4, 1.19, popcornMachine);
  box(parent, 0x842e35, x, .45, z, 1.39, .9, 1.13);
  box(parent, 0xac3c43, x, .48, z + .58, 1.18, .60, .045);
  box(parent, 0xe7b25f, x, .93, z, 1.40, .12, 1.16);
  for (const offsetX of [-.57, .57]) {
    for (const offsetZ of [-.46, .46]) box(parent, 0x97494e, x + offsetX, 1.49, z + offsetZ, .068, 1.02, .068);
  }
  box(parent, 0xbb4046, x, 2.005, z, 1.38, .18, 1.12);
  box(parent, 0xf4d490, x, 1.94, z + .57, 1.20, .12, .035);
  round(parent, 0x68727b, x, 1.62, z - .12, .27, .2);
  box(parent, 0x657a86, x, 1.805, z - .12, .05, .22, .05);
  for (let i = 0; i < 20; i++) {
    shape(parent, sphere, i % 3 ? 0xffe1a3 : 0xeeb453,
      x - .46 + (i % 6) * .18, 1.02 + ((i * 3) % 4) * .033, z - .30 + Math.floor(i / 6) * .23,
      .112, .10, .105, false);
  }
  addObstacle(blockers, x, z, 1.4, 1.19);
}

function cowork(parent, blockers, room, stations) {
  frame(parent, room, { floor: 0x845133, seam: 0x845133, wall: 0xe6edf0 });
  parquet(parent, room);
  coffeeMachine(parent, blockers);
  popcornMachine(parent, blockers);
  drawPantryFridge(parent, blockers, coworkPantry.fridge);
  drawPantrySink(parent, blockers, coworkPantry.sink);
  drawOfficeStations(parent, blockers, stations);
  roomRug(parent, blockers, "cowork-pantry", 0x557280, -8.85, .026, -4.49, 4.22, .035, 6.01);
  for (const x of loungeCenters) {
    fixture(parent, blockers, fixtureKey("lounge-booth", x, loungeFront), "ที่นั่งซุ้มเหลือง–น้ำเงิน", x, loungeFront - .76, 2.70, 2.04, (mesh, walls) => {
      box(mesh, 0xf2c56a, x, 1.63, loungeFront - 1.53, 2.75, 3.26, .20);
      box(mesh, 0x245cba, x, 3.32, loungeFront - .81, 2.77, .17, 1.46);
      loungeArch(mesh, x, loungeFront);
      box(mesh, 0x2d65bf, x, .27, loungeFront - .84, 1.85, .54, .72);
      box(mesh, 0xffe5b9, x, .595, loungeFront - .77, 1.86, .13, .72);
      addObstacle(walls, x, loungeFront - .78, 1.9, .82);
      addObstacle(walls, x, loungeFront - 1.55, 2.72, .25);
      for (const side of [-1, 1]) addObstacle(walls, x + side * 1.24, loungeFront, .44, .55);
    });
  }
  drawCoworkComputerBar(parent, blockers);
  for (const booth of coworkPhoneBoxes) drawCoworkPhoneBox(parent, blockers, booth);
  curvedEnd(parent, blockers);
  buildMiniHall(parent, blockers);
  for (const [x, z] of [[9.58, -5.22], [9.62, .2]]) {
    drawPottedPlant(parent, blockers, x, z, 1.23, x, z, .82, .82);
  }
}

function drawCoworkComputerBar(parent, blockers) {
  const { x, z, width, depth } = coworkComputerBar;
  fixture(parent, blockers, "computer-bar", "บาร์คอมพิวเตอร์และสตูล", x, z + .75, width, 3.03, (mesh, walls) => {
    box(mesh, 0xf7f4e9, x, 1.07, z, width, .17, depth);
    box(mesh, 0xe7e0d5, x, .5, z - .23, width - .16, 1.0, .78);
    box(mesh, 0xc8b99f, x, .08, z - .10, width - .24, .16, 1.01);
    addObstacle(walls, x, z, width, depth);
    for (const [index, dx] of [-2.1, 0, 2.1].entries()) {
      consoleScreen(mesh, x + dx, z - .18, 1.23, .71, 1.68, index + 2);
      box(mesh, 0x9eafbb, x + dx, 1.24, z -.15, .19, .22, .20);
      box(mesh, 0xe8edf3, x + dx, 1.17, z + .36, .79, .035, .27);
      round(mesh, 0xf4f1df, x + dx, .76, z + 1.56, .38, .10);
      for (const left of [-.22, .22]) for (const front of [-.22, .22]) {
        box(mesh, 0xc8a37c, x + dx + left, .35, z + 1.56 + front, .068, .71, .068);
      }
    }
  });
}

function drawCoworkPhoneBox(parent, blockers, { id, label, x, z, paint }) {
  fixture(parent, blockers, id, "ห้องโทรศัพท์ " + label, x, z, 2.37, 2.71, (mesh, walls) => {
    const frame = 0x2f404d;
    ground(mesh, paint, x, .025, z, 2.31, .035, 2.66);
    box(mesh, paint, x, 1.31, z - 1.27, 2.32, 2.61, .16);
    box(mesh, 0xd9d0bd, x, 2.72, z - .15, 2.37, .13, 2.38);
    for (const side of [-1, 1]) {
      box(mesh, frame, x + side * 1.13, 1.29, z, .11, 2.58, .16);
      box(mesh, paint, x + side * 1.10, 1.29, z - .30, .10, 2.54, 1.86);
      box(mesh, frame, x + side * .59, 1.33, z + 1.27, .09, 2.65, .10);
      box(mesh, frame, x + side * 1.12, 1.33, z + 1.27, .09, 2.65, .10);
      box(mesh, paint, x + side * .86, .34, z + 1.26, .49, .66, .095);
      addObstacle(walls, x + side * 1.10, z - .22, .11, 2.04);
    }
    box(mesh, frame, x, 2.57, z + 1.28, 2.32, .18, .13);
    box(mesh, 0xe8dac4, x, .92, z -.73, 1.52, .12, .62);
    addObstacle(walls, x, z -.73, 1.52, .62);
    box(mesh, 0x293a4a, x+.38, 1.03, z-.77, .37, .10, .24);
    chair(mesh, x, z + .02, 0xecebe0, Math.PI);
  });
}

function consoleScreen(parent, x, z, width, height, y, pattern = 0) {
  box(parent, 0x122339, x, y, z, width, height, .13);
  box(parent, 0x254764, x, y, z + .073, width - .14, height - .13, .024, false);
  const palette = [0x53d7e8, 0x639cff, 0x88e5c8, 0xffbd66];
  for (let i = 0; i < 9; i++) {
    const rise = .12 + ((i * 5 + pattern * 3 + i * i) % 11) * .052;
    const barHeight = (height - .21) * rise;
    box(parent, palette[(i + pattern) % palette.length], x - width * .38 + i * width * .092,
      y - height * .29 + barHeight / 2, z + .091, width * .035, barHeight, .018, false);
  }
  for (let i = 0; i < 3; i++) {
    box(parent, palette[(i + pattern) % palette.length], x - width * .18 + i * width * .24,
      y + height * .27, z + .091, width * .16, height * .034, .015, false);
  }
}

function soc(parent, blockers, room) {
  frame(parent, room, { floor: 0x647b8e, seam: 0x51677a, wall: 0x7892a1, tile: true });
  roomRug(parent, blockers, "soc", 0x4c647a, -.35, .014, -2.2, 14.6, .025, 7.6);
  for (let i = 0; i < 4; i++) {
    const x = -5.64 + i * 2.86;
    box(parent, 0x223748, x, 1.26, -6.41, 2.86, 2.52, .15);
    consoleScreen(parent, x, -6.25, 2.67, 1.48, 1.57, i);
  }
  for (const [i, { x, z, facing }] of room.seats.entries()) {
    fixture(parent, blockers, fixtureKey("soc-desk", x, -1.25), "โต๊ะเฝ้าระวัง SOC", x, -1.25, 2.95, 1.12, (mesh, walls) => {
      box(mesh, 0x314b61, x, .44, -1.26, 2.83, .87, .88);
      box(mesh, 0x7798a9, x, .91, -1.28, 2.95, .13, 1.12);
      consoleScreen(mesh, x - .56, -1.56, .98, .55, 1.29, i);
      consoleScreen(mesh, x + .56, -1.56, .98, .55, 1.29, i + 1);
      box(mesh, 0x263747, x, 1.00, -1.02, .56, .035, .24);
      chair(mesh, x, z, 0x24528a, facing);
      addObstacle(walls, x, -1.25, 2.95, 1.1);
    });
  }
  for (const x of [-7.8, -6.65]) {
    fixture(parent, blockers, fixtureKey("soc-rack", x, -3.6), "ตู้เครือข่าย", x, -3.6, .99, 1.10, (mesh, walls) => {
      box(mesh, 0x1a2c3e, x, 1.08, -3.6, .99, 2.16, 1.10);
      for (let i = 0; i < 8; i++) {
        box(mesh, 0x3c5567, x, .26 + i * .22, -3.04, .81, .14, .035);
        box(mesh, i % 3 ? 0x39d9c1 : 0xffbb51, x + .25, .26 + i * .22, -3.01, .076, .045, .022);
      }
      addObstacle(walls, x, -3.6, .99, 1.10);
    });
  }
  drawPottedPlant(parent, blockers, -7.9, 4.9, 1.33, -7.9, 4.9, .87, .87);
}

function bookcase(parent, x, z, width, height, rotation, index) {
  const rack = new T.Group();
  rack.position.set(x, 0, z);
  rack.rotation.y = rotation;
  parent.add(rack);
  const timber = 0xad6937;
  const books = [0x455d76, 0xc98758, 0xd8cbb2, 0x668d7e, 0xa85a51, 0xe5b669, 0x789ab4];
  for (const xOffset of [-width / 2, width / 2]) {
    box(rack, timber, xOffset, height / 2, 0, .115, height, .68);
  }
  const levels = Math.round(height / .61);
  const gap = height / levels;
  const slots = Math.floor((width - .17) / .18);
  for (let row = 0; row <= levels; row++) {
    const bottom = row * gap;
    box(rack, timber, 0, bottom, 0, width, .075, .70);
    if (row === levels) continue;
    for (let panel = -1; panel <= 1; panel++) {
      box(rack, 0x785031, panel * width / 3, bottom + gap / 2, -.31, width / 3, gap, .105, false);
    }
    for (let slot = 0; slot < slots; slot++) {
      if ((slot * 13 + row * 7 + index) % 17 === 0) continue;
      const h = gap * (.44 + ((slot * 7 + row * 3 + index) % 5) * .075);
      const offset = (slot + .5 - slots / 2) * .18;
      box(rack, books[(slot + row * 3 + index) % books.length], offset, bottom + .05 + h / 2,
        .07 - ((slot + index) % 3) * .03, .147, h, .34, false);
    }
  }
}

function miniatureLearningRoom(parent, blockers, { x, z, seats, destination }) {
  if (parent.userData.layoutCapture) return fixture(parent, blockers, destination, destination === "library" ? "ห้องย่อ Policy Library" : "ห้องย่อ e-Learning", x, z, 6.08, 5.88,
    (mesh, walls) => miniatureLearningRoom(mesh, walls, { x, z, seats, destination }));
  const isLibrary = destination === "library";
  glassEnclosure(parent, blockers, x, z, isLibrary ? 0xc29e75 : 0xbcb8ae);
  for (const spot of seats) chair(parent, spot.x, spot.z, isLibrary ? 0x508277 : 0x536577, spot.facing);

  if (isLibrary) {
    for (const offset of [-1.36, 1.36]) {
      bookcase(parent, x + offset, z - 2.43, 2.54, 1.88, 0, offset < 0 ? 0 : 3);
      addObstacle(blockers, x + offset, z - 2.43, 2.65, .70);
    }
    box(parent, 0x86674b, x, .43, z, 1.14, .85, 2.47);
    box(parent, 0xddbc8c, x, .90, z, 1.48, .13, 3.20);
    addObstacle(blockers, x, z, 1.48, 3.20);
    for (const [index, spot] of seats.entries()) {
      box(parent, index % 2 ? 0x597d91 : 0xa65f50, x + Math.sign(spot.x - x) * .42, .976, spot.z, .40, .048, .36);
    }
    return;
  }

  consoleScreen(parent, x, z - 2.73, 3.85, 1.35, 1.28, 2);
  for (const offset of [-.97, .96]) {
    box(parent, 0xd5a876, x, .89, z + offset, 1.64, .13, 1.38);
    box(parent, 0x404a4d, x, .43, z + offset, .95, .85, 1.06);
    addObstacle(blockers, x, z + offset, 1.64, 1.38);
    for (const side of [-1, 1]) {
      const station = new T.Group();
      station.position.set(x, 0, z + offset);
      station.rotation.y = side * Math.PI / 2;
      parent.add(station);
      consoleScreen(station, 0, .105, 1.02, .58, 1.32, side + 1);
      box(station, 0xbfc7c5, 0, 1.007, .18, .34, .079, .23);
      box(station, 0xe3e5de, 0, .971, .56, .49, .033, .18);
    }
  }
}

function buildingDFloor2(parent, blockers, room, stations) {
  frame(parent, room, { floor: 0xc6ccd0, seam: 0xb1bac3, wall: 0xe1e8ef, tile: true });
  for (const x of officeDeskColumns) {
    for (const z of officeDeskRows) desk(parent, blockers, x, z, 2.7);
  }
  drawOfficeStations(parent, blockers, stations);
  pantry(parent, blockers);
  for (const meeting of floor2Meetings) miniatureLearningRoom(parent, blockers, meeting);
  sofa(parent, blockers, -8.7, 7.2, navy, 3.1);
  sofa(parent, blockers, -4.5, 7.2, 0x4d819c, 2.5);
  for (const [x,z] of [[-8.0,-10.35],[-12.3,7], [5.5,7.3]]) {
    drawPottedPlant(parent, blockers, x,z,1.34, x,z,.85,.85);
  }
}

function pantry(parent, blockers) {
  roomRug(parent, blockers, "pantry", 0xb4ccc3, -12.34, .023, -9.77, 6.95, .023, 3.65);
  drawPantryCounter(parent, blockers, pantryCounter);
  drawPantryFridge(parent, blockers, pantryFridge);
  drawPantrySink(parent, blockers, pantrySink);
  coffeeMachine(parent, blockers, pantryCoffee, 0);
}

function drawCompactPantry(parent, blockers) {
  const { coffee, sink, fridge } = compactPantry;
  roomRug(parent, blockers, "compact-pantry", 0xb4ccc3, sink.x, .022, sink.z + .54, 5.5, .021, 3.33);
  fixture(parent, blockers, "pantry-backdrop", "ฉากหลัง Pantry", sink.x, sink.z - .76, 5.23, .12, mesh => {
    box(mesh, 0x8fb1b0, sink.x, .98, sink.z - .76, 5.23, 1.96, .12);
  });
  coffeeMachine(parent, blockers, coffee, 0);
  drawPantrySink(parent, blockers, sink);
  drawPantryFridge(parent, blockers, fridge);
}

function drawPantryCounter(parent, blockers, { x, z }) {
  if (parent.userData.layoutCapture) return fixture(parent, blockers, fixtureKey("counter", x, z), "เคาน์เตอร์ Pantry", x, z, 3.5, 1.14,
    (mesh, walls) => drawPantryCounter(mesh, walls, { x, z }));
  box(parent, 0x43807f, x, .53, z, 3.42, 1.06, 1.05);
  box(parent, 0xeae8dd, x, 1.085, z, 3.50, .13, 1.14);
  for (const side of [-1, 1]) {
    box(parent, 0x6d9f96, x + side * .875, .52, z + .54, 1.55, .85, .05);
    box(parent, 0xc1d3ce, x + side * .875, .80, z + .59, .43, .056, .085);
  }
  addObstacle(blockers, x, z, 3.50, 1.14);
}

function drawPantrySink(parent, blockers, { x, z }) {
  if (parent.userData.layoutCapture) return fixture(parent, blockers, fixtureKey("sink", x, z), "ซิงก์", x, z, 1.54, 1.07,
    (mesh, walls) => drawPantrySink(mesh, walls, { x, z }));
  box(parent, 0x43807f, x, .52, z, 1.48, 1.04, 1.0);
  box(parent, 0xeae8dd, x, 1.06, z, 1.54, .09, 1.07);
  drawSinkTop(parent, x, z, 1.105);
  addObstacle(blockers, x, z, 1.54, 1.07);
}

function drawSinkTop(parent, x, z, y) {
  box(parent, 0x607884, x, y + .004, z + .03, 1.11, .025, .69, false);
  box(parent, 0xb0c3c9, x, y + .02, z + .08, .86, .018, .48, false);
  box(parent, 0x596e78, x, y + .031, z + .09, .105, .012, .11, false);
  box(parent, 0x94aeb7, x, y + .115, z - .34, .18, .29, .12);
  box(parent, 0x94aeb7, x, y + .265, z - .23, .13, .10, .32);
}

function drawPantryFridge(parent, blockers, { x, z }) {
  if (parent.userData.layoutCapture) return fixture(parent, blockers, fixtureKey("fridge", x, z), "ตู้เย็น", x, z, 1.44, 1.36,
    (mesh, walls) => drawPantryFridge(mesh, walls, { x, z }));
  box(parent, 0xc3cfd0, x, 1.25, z, 1.4, 2.5, 1.23);
  for (const [y, height] of [[.79, 1.51], [2.05, .86]]) {
    box(parent, 0xe4eeee, x, y, z + .64, 1.38, height, .08);
    box(parent, 0x647e86, x + .45, y, z + .72, .085, .42, .11);
  }
  addObstacle(blockers, x, z, 1.44, 1.36);
}

function library(parent, blockers, room) {
  frame(parent, room, { floor: 0xb89066, seam: 0xa27c56, wall: 0xf3e8d8 });
  const backRacks = [
    [-8.05, -5.35, .18], [-5.68, -5.90, .09], [-3.25, -6.17, 0],
    [-.82, -6.17, -.07], [.98, -5.91, -.15],
  ];
  for (const [i, [x, z, angle]] of backRacks.entries()) {
    bookcase(parent, x, z, 2.43, 5.34 - Math.abs(i - 2.5) * .12, angle, i);
    addObstacle(blockers, x, z, 2.48, .93);
  }
  for (const [i, z] of [-3.10, -.68, 1.74].entries()) {
    bookcase(parent, -8.40 + i * .25, z, 2.42, 4.15, Math.PI / 2 - .10 + i * .08, i + 7);
    addObstacle(blockers, -8.4 + i * .25, z, .94, 2.48);
  }

  roomRug(parent, blockers, "reading", 0xdec7a4, -.6, .021, 3.05, 10.5, .024, 4.67);
  for (const x of [-3.4, 2.1]) {
    fixture(parent, blockers, fixtureKey("reading-desk", x, 2.95), "โต๊ะอ่านหนังสือ", x, 2.95, 2.82, 1.32, (mesh, walls) => {
      box(mesh, 0xcb9c63, x, .88, 2.95, 2.82, .16, 1.32);
      box(mesh, 0x6b4e37, x, .42, 2.95, 2.36, .82, .72);
      box(mesh, 0x407c8a, x - .55, .987, 3.12, .37, .045, .48);
      box(mesh, 0xf8ecda, x + .51, .986, 2.75, .46, .038, .29);
      addObstacle(walls, x, 2.95, 2.82, 1.32);
    });
  }
  for (const { x, z, facing } of room.seats) chair(parent, x, z, 0x437b7a, facing);
  const { x: deskX, z: deskZ } = libraryCounter;
    fixture(parent, blockers, "library-counter", "เคาน์เตอร์คลังนโยบาย", deskX, deskZ, 3.37, 1.27, (mesh, walls) => {
    box(mesh, 0x8d603c, deskX, .45, deskZ, 3.05, .87, 1.09);
    box(mesh, 0xddab70, deskX, .952, deskZ, 3.37, .15, 1.27);
    consoleScreen(mesh, deskX, deskZ - .17, .95, .59, 1.38, 1);
    box(mesh, navy, deskX, 1.042, deskZ + .19, .55, .04, .22);
    addObstacle(walls, deskX, deskZ, 3.37, 1.27);
    });
  for (const [x, z] of [[-7.8, 5.86], [6.99, -4.6], [7.25, 4.9]]) {
    drawPottedPlant(parent, blockers, x, z, 1.32, x, z, .84, .84);
  }
}

function learning(parent, blockers, room) {
  frame(parent, room, { floor: 0x9c704f, seam: 0x9c704f, wall: 0xe7e3da });
  parquet(parent, room);
  roomRug(parent, blockers, "learning", 0x727d84, -.6, .027, 2.0, 14.1, .018, 11.1);
  for (const z of learningDeskZ) {
    for (const x of learningDeskX) {
    fixture(parent, blockers, fixtureKey("learning-desk", x, z), "โต๊ะอบรมและคอมพิวเตอร์", x, z, 3.36, 1.26, (mesh, walls) => {
        box(mesh, 0xd5a876, x, .89, z, 3.36, .14, 1.26);
        for (const dx of [-1.52, 1.52]) {
          for (const dz of [-.49, .49]) box(mesh, 0x404a4d, x + dx, .413, z + dz, .105, .83, .105);
        }
        for (const dx of [-.83, .83]) {
          consoleScreen(mesh, x + dx, z - .20, 1.07, .62, 1.32, Math.round(x + z + 10));
          box(mesh, 0xbfc7c5, x + dx, 1.007, z - .05, .34, .079, .23);
          box(mesh, 0xe3e5de, x + dx, .98, z + .32, .49, .033, .18);
          box(mesh, 0xd2d7d4, x + dx + .31, .983, z + .32, .075, .07, .13);
          chair(mesh, x + dx, z + 1.12, 0x536577, Math.PI);
        }
        addObstacle(walls, x, z, 3.36, 1.26);
    });
    }
  }

  // The display faces the desks. A narrow aisle behind it leads to the rear exits.
  const boardZ = -5.17;
  for (const x of [-2.23, 1.03]) {
    box(parent, 0x344c60, x, 1.50, boardZ - .09, 3.27, 2.37, .20);
    consoleScreen(parent, x, boardZ + .055, 3.14, 1.96, 1.61, x < 0 ? 2 : 6);
  }
  addObstacle(blockers, -.6, boardZ, 6.54, .57);
  box(parent, 0xc6986a, 7.87, .55, -4.93, 2.47, 1.10, 1.09);
  box(parent, 0xe3b98e, 7.87, 1.10, -4.93, 2.61, .13, 1.19);
  consoleScreen(parent, 7.87, -5.02, .91, .54, 1.50, 4);
  addObstacle(blockers, 7.87, -4.93, 2.61, 1.19);
  for (const [x, z, index] of [[-9.26, .25, 4], [9.42, 3.45, 8]]) {
    bookcase(parent, x, z, 1.83, 2.48, x < 0 ? Math.PI / 2 : 0, index);
    addObstacle(blockers, x, z, x < 0 ? .78 : 1.83, x < 0 ? 1.83 : .78);
  }
  for (const [x, z] of [[-9.6, -4.63], [9.6, 6.1]]) {
    drawPottedPlant(parent, blockers, x, z, 1.15, x, z, .76, .76);
  }
}

function buildingAOffice(parent, blockers, room, stations) {
  const isOrientation = room === rooms.orientation;
  const desk = isOrientation ? buildingAReception : buildingASecretary;
  frame(parent, room, { floor: 0xe3e0d8, seam: 0xc5cfce, wall: 0xe2edf3, tile: true });
  if (isOrientation) {
    miniatureCinema(parent, blockers);
    const { x, z, width, depth } = orientationWaterfall;
    fixture(parent, blockers, "orientation-waterfall", "น้ำตกโถงตึก A", x, z, width, depth,
      (mesh, walls) => drawWaterfall(mesh, walls, orientationWaterfall));
  }
  drawReceptionDesk(parent, blockers, desk, isOrientation);
  drawWaitingLounge(parent, blockers, isOrientation ? buildingALounges.orientation : buildingALounges.executiveLobby);
  drawCompactPantry(parent, blockers);
  drawOfficeStations(parent, blockers, stations);
  for (const [x, z] of [[-9.56, 5.46], [9.56, -5.15], [3.88, 4.68]]) {
    drawPottedPlant(parent, blockers, x, z, 1.6, x, z, .9, .9);
  }
}

function miniatureCinema(parent, blockers) {
  const { x, z, width, depth } = orientationCinema;
  fixture(parent, blockers, "cinema-mini", "ห้องดูหนังย่อ", x, z, width, depth, (mesh, walls) => {
    glassEnclosure(mesh, walls, x, z, 0x463e3e, width, depth);
    box(mesh, 0x392e2b, x, 1.32, z - 2.68, 4.75, 2.25, .24);
    box(mesh, 0xd7e9f1, x, 1.35, z - 2.53, 3.9, 1.58, .08, false);
    for (const dx of [-2.3, 2.3]) box(mesh, 0x192635, x + dx, 1.73, z - 2.43, .35, .62, .24);
    for (const dz of [-1, .32, 1.64]) {
      for (const dx of [-1.89, -.99, .99, 1.89]) {
        const chair = new T.Group();
        chair.position.set(x + dx, 0, z + dz);
        chair.rotation.y = Math.PI;
        mesh.add(chair);
        drawCinemaChair(chair, .82);
      }
    }
    addObstacle(walls, x, z, width - .25, depth - .28);
  });
}

function drawReceptionDesk(parent, blockers, { x, z }, isOrientation) {
  const width = isOrientation ? 3.95 : 3.22;
  if (parent.userData.layoutCapture) {
    roomRug(parent, blockers, "information-desk", 0x98b1c2, x, .018, z, width + 1.1, .02, 3.22);
    return fixture(parent, blockers, "reception", isOrientation ? "เคาน์เตอร์ประชาสัมพันธ์" : "โต๊ะเลขานุการ", x, z, width, 1.49,
      (mesh, walls) => drawReceptionDesk(mesh, walls, { x, z }, isOrientation));
  }
  box(parent, 0x355c72, x, .52, z, width - .14, 1.04, 1.36);
  box(parent, 0xd2ad85, x, 1.09, z, width, .14, 1.49);
  box(parent, 0xf2f2e9, x, .61, z + .692, width - .33, .68, .043);
  box(parent, 0x73b7d5, x, .89, z + .722, width - .46, .065, .03);
  consoleScreen(parent, x - .67, z - .15, .94, .53, 1.53, 3);
  box(parent, 0x596c76, x - .67, 1.172, z - .48, .48, .029, .155);
  box(parent, 0xf9f7ed, x + .77, 1.175, z + .27, .55, .029, .31);
  chair(parent, x, z - 1.04, 0x355c72);
  addObstacle(blockers, x, z, width, 1.49);
}

function drawWaitingLounge(parent, blockers, { x, z }) {
  roomRug(parent, blockers, "reception", 0xaacad9, x, .02, z + 1.35, 6.43, .022, 4.22);
  sofa(parent, blockers, x, z, navy, 3.84, [-.95, 0, .95]);
  const armchair = new T.Group();
  armchair.position.set(x - 2.46, 0, z + 1.88);
  armchair.rotation.y = Math.PI / 2;
  parent.add(armchair);
  sofa(armchair, [], 0, 0, 0x548278, 1.14, [0]);
  addObstacle(blockers, x - 2.46, z + 1.88, 1.04, 1.14);
  box(parent, 0x405a68, x, .22, z + 2.22, 1.46, .44, .69);
  box(parent, 0xc49c77, x, .48, z + 2.22, 2.32, .11, 1.12);
  box(parent, 0xece8db, x + .48, .545, z + 2.22, .52, .03, .34);
  addObstacle(blockers, x, z + 2.22, 2.32, 1.12);
}

function ceoOffice(parent, blockers, room) {
  frame(parent, room, { floor: 0xbea38b, seam: 0xa18c76, wall: 0xdee7e9, tile: true });
  roomRug(parent, blockers, "ceo", 0x809ba9, .28, .012, -1.4, 8.1, .024, 6.35);
    fixture(parent, blockers, "ceo-desk", "โต๊ะ CEO และที่นั่งรับแขก", .3, -2.02, 4.71, 3.55, (mesh, walls) => {
    box(mesh, 0x3d4b59, .3, .61, -2.22, 4.48, 1.22, 1.42);
    box(mesh, 0x87634f, .3, 1.23, -2.22, 4.71, .16, 1.59);
    box(mesh, 0x435972, .3, .75, -1.48, 3.68, .7, .09);
    consoleScreen(mesh, -.8, -2.39, 1.31, .72, 1.72, 3);
    box(mesh, 0xd1be9a, 1.4, 1.33, -1.98, .73, .044, .53);
    addObstacle(walls, .3, -2.22, 4.71, 1.59);
    chair(mesh, .3, -3.53, 0x224860);
    chair(mesh, -1.15, -.52, 0x536c7a, Math.PI);
    chair(mesh, 1.1, -.52, 0x536c7a, Math.PI);
    });
  sofa(parent, blockers, -6.82, 3.51, 0x557889, 4.2);
  box(parent, 0xa78467, -6.82, .49, 1.87, 2.58, .14, 1.11);
  box(parent, 0x405a68, -6.82, .25, 1.87, 1.65, .43, .62);
  addObstacle(blockers, -6.82, 1.87, 2.58, 1.11);
  for (const x of [-8.3, -6.08]) {
    bookcase(parent, x, -6.76, 2.07, 2.56, 0, 4);
    addObstacle(blockers, x, -6.76, 2.07, .78);
  }
  for (const [x, z] of [[-9.37, -4.6], [8.83, 3.32], [5.0, -6.25]]) {
    drawPottedPlant(parent, blockers, x, z, 1.34, x, z, .85, .85);
  }
}

function executiveMeeting(parent, blockers, room) {
  frame(parent, room, { floor: 0xbea38b, seam: 0xa18c76, wall: 0xdee7e9, tile: true });
  const executive = room === rooms.dceoOffice;
  const width = executive ? 6.5 : 9.25;
  roomRug(parent, blockers, "executive", 0x809ba9, 0, .014, .4, width + 3.4, .023, 6);
    fixture(parent, blockers, "executive-meeting", "โต๊ะประชุมและเก้าอี้", 0, .4, width + (executive ? 3.45 : 0), 4.05, (mesh, walls) => {
    box(mesh, 0x3d4b59, 0, .47, .4, width - .8, .94, 1.30);
    box(mesh, 0x9e765c, 0, 1.0, .4, width, .14, 2.12);
    addObstacle(walls, 0, .4, width, 2.12);
    for (const { x, z, facing } of [...room.seats, ...(executive ? dceoTeam : [])]) {
      chair(mesh, x, z, 0x34566c, facing);
    }
    for (const x of [-4, 0, 4]) box(mesh, 0xb6c8cb, x * .61, 1.083, .10, .32, .024, .44);
    });
  consoleScreen(parent, 0, -6.8, 5.2, 1.8, 2.1, 3);

  for (const x of [-8.8, 8.8]) {
    drawPottedPlant(parent, blockers, x, -5, 1.45, x, -5, .88, .88);
  }
}

function clubLobby(parent, blockers, room) {
  frame(parent, room, { floor: 0xced8d0, seam: 0xb4c3bd, wall: 0xd5e2dd, tile: true });
  roomRug(parent, blockers, "pingpong", 0xa5c9bd, 0, .018, .42, 11.9, .029, 6.5);
  const { x, z } = pingPongTable;
  fixture(parent, blockers, "pingpong", "โต๊ะปิงปอง", x, z, 2.2, 4.2, (mesh, walls) => {
    const pivot = new T.Group(), table = new T.Group();
    table.position.z = -z;
    drawPingPong(table);
    pivot.add(table);
    pivot.position.set(x, 0, z);
    pivot.rotation.y = Math.PI / 2;
    mesh.add(pivot);
    addObstacle(walls, x, z, 2.2, 4.2);
  });
  fixture(parent, blockers, "sauna", "ห้องซาวน่ากระจก", lobbySauna.x, lobbySauna.z, 5.15, 5.1, drawLobbySauna);
  sofa(parent, blockers, -7, 3.5, 0x466f99, 3.5);
}

function drawPingPong(parent) {
  const width = 4.2, depth = 2.14, z = pingPongTable.z;
  box(parent, 0x207680, 0, .91, z, width, .13, depth);
  for (const side of [-1, 1]) {
    for (const cross of [-1, 1]) box(parent, 0x304d5a, side * 1.69, .43, z + cross * .75, .13, .86, .13);
    box(parent, 0xf4f6ea, 0, .982, z + side * 1.02, width - .08, .015, .04, false);
    box(parent, 0xf4f6ea, side * 2.04, .982, z, .04, .015, depth - .09, false);
  }
  box(parent, 0xd9e8e3, 0, 1.12, z, .085, .27, depth + .12);
  box(parent, 0x27475b, 0, 1.28, z, .09, .065, depth + .18);
  box(parent, 0xde743e, -.88, 1.01, z - .5, .49, .047, .27);
  round(parent, 0xf7eabe, .96, 1.066, z + .43, .085, .14);
}

function drawLobbySauna(parent, blockers) {
  const { x, z } = lobbySauna;
  glassEnclosure(parent, blockers, x, z, 0xbf9d77, 5.15, 5.1);
  for (const [offset, height] of [[-1.75, .82], [-.79, .43]]) {
    box(parent, 0x91674b, x, height / 2, z + offset, 3.67, height, .94);
    for (let n = -3; n <= 3; n++) box(parent, 0xd9af80, x + n * .50, height + .04, z + offset, .48, .08, .93);
    addObstacle(blockers, x, z + offset, 3.67, .92);
  }
  box(parent, 0x48565a, x + 1.78, .4, z + .75, .77, .8, .75);
  for (const dx of [-.2, 0, .22]) round(parent, 0x788987, x + 1.78 + dx, .83, z + .75, .18, .12);
  addObstacle(blockers, x + 1.78, z + .75, .77, .75);
}

function pool(parent, blockers, room) {
  frame(parent, room, { floor: 0xd5e5e1, seam: 0xb2c9c7, wall: 0xe5eff3, tile: true });
  ground(parent, 0x9fc8cd, 0, .014, -1.1, 19.7, .022, 8.86);
  ground(parent, 0x2d9ec7, 0, .033, -1.1, 19.25, .025, 7.96);
  for (let lane = 0; lane < 5; lane++) {
    const z = -4.24 + lane * 1.57;
    ground(parent, 0x1a719e, 0, .047, z, 17.8, .013, .16);
    box(parent, lane % 2 ? 0x177db4 : 0xe6f2ee, -9.17, .3, z, .71, .60, 1.1);
    if (lane < 4) {
      for (let x = -9; x <= 9; x += .48) {
        box(parent, Math.abs(x) > 6.5 ? 0xf58b63 : 0xf1eece, x, .078, z + .785, .39, .082, .1);
      }
    }
  }

  box(parent, 0x294765, 6, 1.68, 3.68, 2.56, 1.21, .16);
  box(parent, 0x1e668c, 6, 1.68, 3.78, 2.32, .98, .05);
  for (const x of [5.0, 7.0]) box(parent, 0x647d8c, x, .57, 3.68, .11, 1.14, .13);
  for (const [index,width] of [1.54,1.20,.90].entries()) box(parent, 0xbce9ed, 5.13+width/2, 1.91-index*.25, 3.82,width,.072,.026);
  for (const x of [-7.5, 7.5]) sofa(parent, blockers, x, 5.1, navy, 3.15);
}

function clubSauna(parent, blockers, room) {
  frame(parent, room, { floor: 0xbd9b76, seam: 0xad8868, wall: 0xdbb98d, tile: true });
  for (let z = -6.9; z <= 6.9; z += .65) {
    ground(parent, 0xd0a77c, 0, .016, z, 21.6, .022, .58);
  }
  for (const [z, y] of [[-5.45, .6], [-6.65, 1.04]]) {
    fixture(parent, blockers, fixtureKey("sauna-bench", 0, z), "ม้านั่งซาวน่า", 0, z, 11.25, 1.22, (mesh, walls) => {
      box(mesh, 0x987153, 0, y / 2, z, 11.25, y, 1.19);
      for (let i = -5; i <= 5; i++) box(mesh, 0xdfb88c, i, y + .045, z, .97, .10, 1.22);
      addObstacle(walls, 0, z, 11.25, 1.22);
    });
  }
    fixture(parent, blockers, "sauna-heater", "เตาหินซาวน่า", 6.2, -3.4, 1.32, 1.23, (mesh, walls) => {
    box(mesh, 0x4d5860, 6.2, .55, -3.4, 1.32, 1.10, 1.23);
    for (const [x,z] of [[6,-3.6],[6.35,-3.33],[6.56,-3.5]]) round(mesh, 0x738083, x, 1.13, z, .22, .15);
    addObstacle(walls, 6.2, -3.4, 1.32, 1.23);
    });

}

function clubRestroom(parent, blockers, room) {
  frame(parent, room, { floor: 0xd1dce0, seam: 0xa8bcc6, wall: 0xdeeaee, tile: true });
  for (const x of [-7, -3.9, -.8]) {
    fixture(parent, blockers, fixtureKey("toilet", x, -4.95), "ชุดสุขภัณฑ์และฉากกั้น", x - .51, -4.95, 1.97, 3.49, (mesh, walls) => {
      box(mesh, 0x84a6a8, x - 1.43, 1.11, -4.95, .13, 2.22, 3.49);
      box(mesh, 0xe6edef, x, .4, -5.79, .79, .80, .41);
      round(mesh, 0xf0f1f0, x, .47, -5.32, .45, .16);
      addObstacle(walls, x - 1.43, -4.95, .13, 3.49);
      addObstacle(walls, x, -5.55, .90, 1.0);
    });
  }
  for (const x of [3.0, 5.1, 7.2]) drawPantrySink(parent, blockers, { x, z: -3.55 });
  box(parent, 0x97b9c8, 5.1, 1.86, -4.13, 5.7, 1.12, .07);
}

function drawCinemaChair(chair, scale = 1) {
  chair.scale.setScalar(scale);
  box(chair, 0x502c28, 0, .255, 0, .82, .51, .73);
  shape(chair, avatarBlock, 0xac3328, 0, .52, .025, .91, .24, .79);
  shape(chair, avatarBlock, 0xc74334, 0, .92, -.35, .96, .91, .28);
  for (const side of [-1, 1]) box(chair, 0x623833, side * .52, .66, .015, .13, .19, .75);
}

function cinema(parent, blockers, room) {
  frame(parent, room, { floor: 0x383433, seam: 0x41403d, wall: 0xe4d8ca, tile: true });
  roomRug(parent, blockers, "cinema", 0x4b3e36, 0, .021, .85, 15.7, .022, 11.3);
  fixture(parent, blockers, "cinema-screen", "จอฉายและลำโพง", 0, -6.23, 13.7, 1.02, (mesh, walls) => {
    box(mesh, 0x714f38, 0, 1.73, -6.48, 12.15, 3.46, .37);
    box(mesh, 0x20262a, 0, 1.87, -6.27, 10.35, 2.92, .29);
    box(mesh, 0xdce7ee, 0, 1.92, -6.10, 9.87, 2.61, .06, false);
    for (const x of [-6.49, 6.49]) box(mesh, 0x27292d, x, 2.57, -6.44, .71, 1.06, .55);
    for (const x of [-4.6, 0, 4.6]) box(mesh, 0x333235, x, 3.47, -6.24, .88, .44, .56);
    box(mesh, 0xad896b, 0, .135, -6.04, 12.55, .27, .62);
    addObstacle(walls, 0, -6.23, 13.7, 1.02);
  });
  for (const z of [-4.35, -.35, 3.65]) {
    fixture(parent, blockers, fixtureKey("acoustic", -9.4, z), "แผงซับเสียง", -9.4, z, .28, 2.9, mesh => {
      box(mesh, 0xd4c5b2, -9.4, 1.55, z, .18, 2.69, 2.88);
      for (let slat = 0; slat < 17; slat++) {
        box(mesh, 0x736756, -9.295, 1.49, z - 1.19 + slat * .148, .045, 1.50 + slat % 4 * .19, .027);
      }
    });
    fixture(parent, blockers, fixtureKey("shade", 9.45, z), "ม่านบังแสง", 9.45, z, .23, 3.46, mesh => {
      box(mesh, 0x2c3038, 9.45, 1.38, z, .18, 2.77, 3.46);
      box(mesh, 0xb08666, 9.34, .35, z, .055, .70, 3.46);
    });
  }
  for (const { x, z, facing } of cinemaSeats) {
    fixture(parent, blockers, fixtureKey("cinema-chair", x, z), "เก้าอี้โรงหนัง", x, z, 1.12, .92, mesh => {
      const seatGroup = new T.Group();
      seatGroup.position.set(x, 0, z);
      seatGroup.rotation.y = facing;
      mesh.add(seatGroup);
      drawCinemaChair(seatGroup);
    });
    if (x === -1.81) {
      for (const side of [-1, 1]) ground(parent, 0xe3ba81, side * 1.06, .041, z + .6, .25, .016, .10);
    }
  }
}

function coworkUpstairs(parent, blockers, room) {
  frame(parent, room, { floor: 0xcfd7d9, seam: 0xb8c5c5, wall: 0xdde8ec, tile: true });
  sofa(parent, blockers, -5.6, 5.65, navy, 3.75);
  drawPottedPlant(parent, blockers, 9.35, 5.1, 1.6, 9.35, 5.1, .95, .95);
}

function auditorium(parent, blockers, room) {
  frame(parent, room, { floor: 0x9f8e80, seam: 0x9b8575, wall: 0xc58d6a, tile: true });
  box(parent, 0xd8b086, 0, .39, -5.12, 15, .78, 4.05);
  box(parent, 0xc58b60, 0, .20, -2.98, 6.2, .40, .9);
  addObstacle(blockers, 0, -7.12, 15, .65);
  for (const x of [-7.28, 7.28]) {
    box(parent, 0x60334e, x, 1.91, -7.4, 2.1, 3.82, .47);
    box(parent, 0x233951, x, 1.68, -4.83, .65, 1.65, .58);
  }
  box(parent, 0x244261, 0, 2.48, -7.48, 11.25, 2.38, .20);
  consoleScreen(parent, 0, -7.34, 10.95, 2.10, 2.49, 1);
  box(parent, 0x385a76, 4.4, 1.22, -4.25, .83, .92, .58);
  roomRug(parent, blockers, "auditorium", 0xc2a77f, 0, .018, 1.7, 1.95, .022, 8.5);
  for (const { x, z } of room.seats) {
    fixture(parent, blockers, fixtureKey("hall-chair", x, z), "เก้าอี้หอประชุม", x, z, .62, .64,
      mesh => chair(mesh, x, z, 0x344867, Math.PI));
  }
  const concert = new T.Group();
  for (const [x, color] of [[-5.6, 0x2acbd8], [-2.4, 0x9963e7], [0, 0xd860bb], [2.4, 0x9963e7], [5.6, 0x2acbd8]]) {
    const beam = box(concert, color, x, 2.42, -7.17, .64, 2.08, .075);
    beam.rotation.z = x * -.054;
  }
  parent.userData.concert = concert;
}

function canteen(parent, blockers, room) {
  frame(parent, room, { floor: 0xd6d4c9, seam: 0xb8c7bf, wall: 0xdeeae1, tile: true });
  roomRug(parent, blockers, "dining", 0xe1e9df, 0, .017, 1.1, 17.6, .023, 10.35);
  for (const [index, { x, z }] of canteenTables.entries()) {
    const seats = canteenSeats.slice(index * 6, (index + 1) * 6);
    fixture(parent, blockers, "dining-" + (index + 1), "โต๊ะอาหารและเก้าอี้", x, z, 5.45, 3.11, (mesh, walls) => {
      box(mesh, 0xc28d60, x, .96, z, 5.45, .15, 1.42);
      for (const side of [-1, 1]) {
        box(mesh, 0x51666a, x + side * 2.2, .48, z, .16, .92, 1.19);
        box(mesh, 0x566b6f, x + side * 2.2, .07, z, .27, .12, 1.4);
      }
      box(mesh, 0x7d9c83, x, 1.046, z, 1.55, .02, .34);
      box(mesh, 0xf2eee2, x, 1.11, z, .31, .12, .19);
      addObstacle(walls, x, z, 5.45, 1.42);
      for (const seat of seats) chair(mesh, seat.x, seat.z, 0x427970, seat.facing);
    });
  }
  const { x, z } = microwave;
  fixture(parent, blockers, "kitchen", "เคาน์เตอร์ครัว · ไมโครเวฟและอ่างล้างมือ", x - .6, z, 7.08, 1.43, (mesh, walls) => {
    const sinkX = x - 2.45, left = x - 4.14, right = x + 2.94;
    for (const [from, to] of [[left, sinkX - .77], [sinkX + .77, right]]) {
      const sectionX = (from + to) / 2, sectionWidth = to - from;
      box(mesh, 0x658d7e, sectionX, .52, z, sectionWidth, 1.04, 1.34);
      box(mesh, 0xeff1df, sectionX, 1.08, z, sectionWidth, .12, 1.43);
    }
    box(mesh, 0x658d7e, sinkX, .46, z, 1.54, .92, 1.34);
    box(mesh, 0xc4d8d9, sinkX, 1.135, z, 1.54, .22, 1.43);
    drawSinkTop(mesh, sinkX, z, 1.26);
    addObstacle(walls, x - .6, z, 7.08, 1.43);
    drawMicrowave(mesh, x, z);
  });
  for (const [px,pz] of [[-7.8,-5.5],[7.35,-5.55],[-9.15,5.7]]) drawPottedPlant(parent, blockers, px, pz, 1.31, px, pz, .84, .84);
}

function drawMicrowave(parent, x, z) {
  box(parent, 0xd4dfe4, x, 1.51, z, 1.67, .74, .86);
  box(parent, 0x253d4a, x-.21, 1.52, z+.44, 1.09, .49, .035);
  box(parent, 0x61a79d, x-.21, 1.51, z+.463, .87, .31, .024);
  box(parent, 0xa9c5c9, x+.40, 1.51, z+.48, .064, .38, .067);
  box(parent, 0x223d48, x+.65, 1.65, z+.444, .22, .10, .035);
  box(parent, 0x71ddac, x+.65, 1.65, z+.47, .12, .026, .02);
  for (const height of [1.40, 1.48, 1.56]) box(parent, 0xe8f3ef, x+.65, height, z+.459, .12, .035, .027);
}

function drawClinicBed(parent, blockers, x, z) {
  for (const dx of [-1.04, 1.04]) {
    for (const dz of [-1.4, 1.4]) box(parent, 0x73939d, x+dx, .34, z+dz, .18, .68, .18);
    box(parent, 0xafc9cf, x+dx*1.15, 1.19, z+.12, .10, .30, 2.02);
  }
  box(parent, 0x73939d, x, .67, z, 2.55, .26, 3.65);
  box(parent, 0xf5f8f4, x, .89, z, 2.31, .29, 3.4);
  box(parent, 0x85c6cb, x, 1.04, z+.40, 2.25, .08, 2.35);
  box(parent, 0xf8fcfe, x, 1.08, z-1.30, 1.78, .20, .67);
  addObstacle(blockers, x, z, 2.55, 3.65);
}

function drawClinicCabinet(parent, blockers, x, z) {
  box(parent, 0xb0c8c7, x, .48, z, 1.44, .96, .93);
  box(parent, 0xe5f1ee, x, .98, z, 1.50, .11, 1);
  addObstacle(blockers, x, z, 1.50, 1);
}

function drawFirstAidBox(parent, x, z) {
  box(parent, 0xf9fdfb, x, 1.67, z, 1.06, .59, .62);
  box(parent, 0xd34c59, x, 1.68, z+.31, .12, .37, .035);
  box(parent, 0xd34c59, x, 1.68, z+.31, .37, .12, .035);
  box(parent, 0x6b8991, x, 2, z, .42, .09, .11);
}

function drawNurseryCrib(parent, blockers, x, z) {
  box(parent, 0xe4c5a3, x, .37, z, 2.2, .18, 1.38);
  box(parent, 0xfff6ee, x, .54, z, 2.02, .18, 1.18);
  box(parent, 0xb2cdc3, x+.35, .65, z, 1.25, .06, 1.10);
  for (const side of [-1, 1]) {
    box(parent, 0xefcba6, x+side*1.05, .67, z, .10, 1.26, 1.38);
    box(parent, 0xdcb58f, x, 1.22, z+side*.64, 2.18, .13, .10);
    for (let slat = -3; slat <= 3; slat++) box(parent, 0xe7bd94, x+slat*.27, .85, z+side*.64, .065, .70, .065);
  }
  addObstacle(blockers, x, z, 2.2, 1.38);
}

function drawChangingTable(parent, blockers, x, z) {
  box(parent, 0xe0c3a4, x, .52, z, 1.7, 1.04, .94);
  box(parent, 0xd9bfdf, x, 1.07, z, 1.68, .15, .88);
  for (const y of [.31, .66]) {
    box(parent, 0xffebd5, x, y, z+.48, 1.48, .28, .052);
    box(parent, 0xbd997b, x, y, z+.52, .34, .06, .07);
  }
  for (const dx of [-.34, .34]) box(parent, 0xf8f4e3, x+dx, 1.20, z, .42, .13, .54);
  addObstacle(blockers, x, z, 1.7, .94);
}

const wellnessPartDrawers = {
  clinicBed: drawClinicBed,
  clinicCabinet: drawClinicCabinet,
  firstAidBox: (parent, blockers, x, z) => drawFirstAidBox(parent, x, z),
  nurseryCrib: drawNurseryCrib,
  nurseryChangingTable: drawChangingTable,
  nurseryPicture(parent, blockers, x, z) {
    box(parent, 0xfff7ed, x, 1.65, z, 1.2, .72, .05);
    round(parent, 0xe8b47c, x, 1.65, z+.036, .22, .026).rotation.x = Math.PI / 2;
  },
};

function drawStudioPart(parent, blockers, type, { x, z, width, depth }) {
  const dark = 0x222937, trim = 0x59677d, violet = 0x9a81db;
  switch (type) {
    case "studioAcoustics":
      box(parent, dark, x, 1.30, z, width, 2.60, .22);
      for (let i = -12; i <= 12; i++) box(parent, i % 3 ? trim : violet, x+i*.28, 1.30, z+.12, .105, 2.4, .024);
      break;
    case "studioBackdrop":
      box(parent, 0x2da46e, x, 1.18, z, width-.14, 2.12, .08);
      for (const side of [-1, 1]) box(parent, dark, x+side*1.6, 1.2, z, .07, 2.38, .13);
      box(parent, trim, x, 2.38, z, width, .09, .14);
      break;
    case "studioCamera":
    case "studioLight":
    case "studioMic": {
      const mic = type === "studioMic", light = type === "studioLight";
      const mast = mic ? 1.2 : light ? 1.73 : 1.14;
      round(parent, trim, x, mast / 2, z, .052, mast);
      for (let i = 0; i < 3; i++) {
        const angle = i * Math.PI * 2 / 3;
        const foot = box(parent, dark, x+Math.cos(angle)*.17, .08, z+Math.sin(angle)*.17, .39, .12, .065);
        foot.rotation.y = -angle;
      }
      if (light) {
        box(parent, dark, x, 1.78, z, .84, .57, .28);
        box(parent, 0xfff4d6, x, 1.78, z+.15, .75, .48, .035);
      } else if (mic) {
        box(parent, trim, x, 1.24, z-.12, .09, .09, .30);
        round(parent, dark, x, 1.36, z-.22, .12, .25);
        round(parent, 0xadb7c5, x, 1.49, z-.22, .115, .095);
      } else {
        box(parent, dark, x, 1.30, z, .51, .30, .42);
        round(parent, trim, x, 1.32, z-.25, .19, .17).rotation.x = Math.PI / 2;
        round(parent, 0x759ab6, x, 1.32, z-.345, .12, .035).rotation.x = Math.PI / 2;
        box(parent, 0x75c9de, x+.08, 1.32, z+.22, .22, .13, .035);
      }
      break;
    }
    case "studioDesk":
      box(parent, dark, x, .86, z, width, .12, depth);
      for (const side of [-1, 1]) {
        box(parent, trim, x+side*.96, .41, z, .115, .82, .72);
      }
      break;
    case "studioDisplay":
      box(parent, trim, x, .05, z, .44, .09, .30);
      box(parent, trim, x, .63, z, .08, 1.21, .08);
      box(parent, dark, x, 1.33, z, .93, .56, .12);
      box(parent, 0x467ca1, x, 1.33, z+.066, .83, .46, .025);
      box(parent, violet, x, 1.25, z+.084, .61, .035, .014);
      break;
    case "studioMonitor":
      box(parent, dark, x, .43, z, width, .86, depth);
      for (const y of [.31, .62]) round(parent, trim, x, y, z+.279, y < .4 ? .16 : .10, .038).rotation.x = Math.PI / 2;
      break;
  }
  addObstacle(blockers, x, z, width, depth);
}

function drawMockupPart(parent, blockers, type, spec) {
  const { x, z, width, depth, kind, color, height, cushions } = spec;
  if (kind === "rug") {
    ground(parent, color, x, type === "nurseryRug" ? .027 : .012, z, width, .024, depth);
  } else if (kind === "studio") {
    drawStudioPart(parent, blockers, type, spec);
  } else if (kind === "mockupWall") {
    box(parent, color, x, height / 2, z, width, height, depth);
    addObstacle(blockers, x, z, width, depth);
  } else if (kind === "sofa") {
    sofa(parent, blockers, x, z, color, width, cushions);
  } else {
    wellnessPartDrawers[type](parent, blockers, x, z);
  }
}

function drawRoomMockup(parent, blockers, type, spec) {
  const { x, z, width, depth } = spec;
  for (const part of mockupParts({ type, x, z, turn: 0 })) {
    const mesh = new T.Group();
    mesh.position.set(part.x, 0, part.z);
    mesh.rotation.y = part.turn * Math.PI / 2;
    drawMockupPart(mesh, [], part.type, layoutCatalog[part.type]);
    parent.add(mesh);
  }
  addObstacle(blockers, x, z, width, depth);
}

function wellnessRoom(parent, blockers, room) {
  const clinic = room === rooms.clinic;
  frame(parent, room, { floor: clinic ? 0xd9e5e3 : 0xffeee1, seam: clinic ? 0xb9c9c7 : 0xe6d2c5, wall: clinic ? 0xeff5ef : 0xf6e5ed, tile: true });
  roomRug(parent, blockers, "wellness", clinic ? 0xb4cfc6 : 0xd9c4e9, -4.4, .015, -1.5, 7, .02, 6);
  if (clinic) {
    for (const x of [-6.4, -2.4]) fixture(parent, blockers, fixtureKey("clinic-bed", x, -2), "เตียงพยาบาล", x, -2, 2.55, 3.65, (mesh, walls) => drawClinicBed(mesh, walls, x, -2));
    fixture(parent, blockers, "medicine-cabinet", "ตู้ห้องพยาบาล", 2.2, -3.5, 1.50, 1, (mesh, walls) => drawClinicCabinet(mesh, walls, 2.2, -3.5));
    fixture(parent, blockers, "first-aid-box", "กล่องปฐมพยาบาลติดผนัง", 2.2, -7.4, 1.06, .66, mesh => drawFirstAidBox(mesh, 2.2, -7.4));
  } else {
    sofa(parent, blockers, -6.2, -2, 0x5b8c85, 3.15);
    drawLoungeTable(parent, blockers, { x: -6.2, z: -.35 });
    drawPantrySink(parent, blockers, { x: 3.65, z: -4.8 });
    drawPantryFridge(parent, blockers, { x: 5.6, z: -4.8 });
    fixture(parent, blockers, "nursery-crib", "เตียงเด็ก", -5, 3, 2.2, 1.38, (mesh, walls) => drawNurseryCrib(mesh, walls, -5, 3));
    fixture(parent, blockers, "nursery-changing-table", "โต๊ะเปลี่ยนผ้าอ้อม", .7, -4.8, 1.7, .94, (mesh, walls) => drawChangingTable(mesh, walls, .7, -4.8));
    fixture(parent, blockers, "privacy-divider", "ฉากกั้นเพื่อความเป็นส่วนตัว", -2.1, -2.9, .20, 4.5, (mesh, walls) => {
      box(mesh, 0xa6c8bf, -2.1, 1.25, -2.9, .20, 2.5, 4.5);
      addObstacle(walls, -2.1, -2.9, .20, 4.5);
    });
  }
  drawPottedPlant(parent, blockers, 8.8, 4.82, 1.33, 8.8, 4.82, .78, .78);
}

function warehouseHall(parent, blockers, room) {
  frame(parent, room, { floor: 0xc2cdd9, seam: 0xaabcca, wall: 0x7192af, tile: true });
  for (const x of [-6, 0, 6]) {
    fixture(parent, blockers, fixtureKey("warehouse-rack", x, -4.6), "ชั้นวางสินค้า", x, -4.6, 3.35, 1.75, (mesh, walls) => {
      for (const dx of [-1.55, 1.55]) box(mesh, navy, x + dx, 1.6, -4.6, .18, 3.2, 1.75);
      for (const y of [.42, 1.37, 2.32]) {
        box(mesh, wood, x, y, -4.6, 3.2, .12, 1.55);
        for (const dx of [-.90, 0, .9]) box(mesh, 0xd8ae7c, x + dx, y + .36, -4.62, .77, .63, .78);
      }
      addObstacle(walls, x, -4.6, 3.35, 1.75);
    });
  }
  fixture(parent, blockers, "warehouse-truck", "รถบรรทุกขนสินค้า", 7.85, 2.10, 3.75, 7.2, (mesh, walls) => {
    box(mesh, 0x263b49, 7.85, .58, 2.10, 3.4, .48, 7.06);
    box(mesh, 0xe7edf0, 7.85, 1.97, .93, 3.26, 2.82, 4.45);
    for (let rib = 0; rib < 12; rib++) box(mesh, 0xb7c6cd, 6.20, 1.97, -.98 + rib * .34, .07, 2.72, .04);
    box(mesh, 0x166cb0, 7.85, 1.45, 4.60, 3.40, 1.96, 2.05);
    box(mesh, 0x7fbdd4, 7.85, 1.89, 5.64, 2.85, .82, .08);
    box(mesh, 0xd2dfe0, 7.85, .66, 5.72, 3.5, .21, .20);
    for (const side of [-1, 1]) for (const z of [-.65, 2.22, 4.64]) {
      round(mesh, 0x20272d, 7.85 + side * 1.6, .51, z, .51, .43).rotation.z = Math.PI / 2;
      round(mesh, 0x87959c, 7.85 + side * 1.83, .51, z, .24, .06).rotation.z = Math.PI / 2;
    }
    addObstacle(walls, 7.85, 2.10, 3.75, 7.2);
  });
  for (const [x, color] of [[-4, 0xdf544b], [0, 0xf5a148], [4, 0x9dbb52]]) {
    fixture(parent, blockers, fixtureKey("produce", x, 0), "ตะกร้าผลผลิต", x, 0, 2.15, 1.65, (mesh, walls) => {
      box(mesh, wood, x, .26, -.05, 2.0, .48, 1.55);
      for (const dx of [-.70, 0, .70]) for (const dz of [-.36, .36]) {
        shape(mesh, sphere, color, x + dx, .58, dz, .25, .25, .25);
      }
      addObstacle(walls, x, 0, 2.15, 1.65);
    });
  }
}

function basketball(parent, blockers, room) {
  frame(parent, room, { floor: 0x397762, seam: 0x397762, wall: 0x7ca491 });
  const line = 0xf5f4de;
  ground(parent, 0x508f77, 0, .015, 0, 17.4, .02, 12.8);
  for (const z of [-6.3, 0, 6.3]) ground(parent, line, 0, .031, z, 17, .012, .075);
  for (const x of [-8.5, 8.5]) ground(parent, line, x, .031, 0, .075, .012, 12.6);
  ground(parent, 0x3b7564, 0, .031, -4.35, 4.8, .016, 3.9);
  for (const x of [-2.4, 2.4]) ground(parent,line,x,.047,-4.35,.075,.012,3.9);
  ground(parent,line,0,.047,-2.4,4.8,.012,.075);
  box(parent, 0x294657, 0,1.8,-6.35,.18,3.6,.21);
  box(parent, 0xeff4f3, 0,3.48,-5.78,1.88,1.02,.14);
  box(parent, 0xb75b34, 0,3.51,-5.70,.62,.37,.025);
  box(parent, 0xf4f2e6, 0,3.51,-5.68,.52,.28,.025);
  const rim = new T.Mesh(new T.TorusGeometry(.26,.035,8,24),new T.MeshStandardMaterial({color:0xdf6631}));
  rim.rotation.x = Math.PI / 2;
  rim.position.set(basket.x,basket.y,basket.z);
  parent.add(rim);
  for (let index = 0; index < 8; index++) {
    const angle = index * Math.PI / 4;
    box(parent,line,Math.cos(angle)*.19,2.89,basket.z+Math.sin(angle)*.19,.015,.29,.015);
  }
  addObstacle(blockers,0,-6.35,.75,.55);
  const { x, z } = scoreboard;
    fixture(parent, blockers, "scoreboard", "ป้ายคะแนนบาส", x, z, 1.80, .38, (mesh, walls) => {
    box(mesh, 0x344b5d, x, .83, z, .15, 1.66, .22);
    box(mesh, 0x17384d, x, 1.88, z, 1.8, 1.1, .17);
    for (const [index, color] of [0xf1c25c, 0x9dd4ed, 0x67b49d].entries()) {
      box(mesh, color, x-.56, 2.15-index*.25, z+.105, .21, .13, .05);
      box(mesh, color, x+.14, 2.15-index*.25, z+.105, .85-index*.14, .067, .05);
    }
    addObstacle(walls, x, z, 1.8, .38);
    });

}

function dataCenter(parent, blockers, room) {
  frame(parent, room, { floor: 0xafbdce, seam: 0x71889d, wall: 0xd0dce7, tile: true });
  for (const x of [-6.4,-3.8,3.8,6.4]) for (const z of [-4.2,-1.85,.5,2.85]) {
    fixture(parent, blockers, fixtureKey("server", x, z), "ตู้เซิร์ฟเวอร์", x, z, 1.45, 1.74, (mesh, walls) => {
      box(mesh, 0x192634, x, 1.53, z, 1.45, 3.06, 1.74);
      for (let row = 0; row < 7; row++) {
        box(mesh, 0x35465a, x, .36 + row*.38, z+.88, 1.24,.27,.035);
        box(mesh, row%3 ? 0x4286de : 0x6bdfc3, x-.42,.38+row*.38,z+.91,.13,.06,.025);
      }
      addObstacle(walls, x,z,1.45,1.74);
    });
  }
}

function yogaStudio(parent, blockers, room) {
  frame(parent, room, { floor: 0xd5c5ae, seam: 0xc1b49d, wall: 0xcce1db, tile: true });
  roomRug(parent, blockers, "yoga", 0xc1d7cc, 3, .018, -.1, 10.3, .025, 8.3);
  roomRug(parent, blockers, "aerobics", 0xc4927a, -6.55, .018, 1.1, 5.35, .025, 5.2);
  for (const x of [0, 3.15, 6.3]) {
    for (const z of [-2.4, .9]) {
    fixture(parent, blockers, fixtureKey("yoga-mat", x, z), "เสื่อโยคะ", x, z, 1.23, 2.28, (mesh, walls) => {
        ground(mesh, 0x32837c, x, .041, z, 1.23, .045, 2.28);
        box(mesh, 0xebead9, x, .078, z - .85, .52, .04, .19);
    });
    }
  }
  for (const x of [-9.2, 9.2]) {
    drawPottedPlant(parent, blockers, x, -4.6, 1.5, x, -4.6, .85, .85);
  }
}

const gymFrame = 0x354e60;
const gymPad = 0x24445c;
const chrome = 0xa4b9c9;
const gymWeight = 0x27313a;

function gymBar(parent, x, y, z, width, plateSize) {
  box(parent, chrome, x, y, z, width, .074, .074);
  for (const side of [-1, 1]) {
    const offset = side * (width / 2 - .22);
    shape(parent, cylinder, gymWeight, x + offset, y, z, plateSize, .14, plateSize).rotation.z = Math.PI / 2;
    box(parent, 0x6a8ba5, x + offset + side * .09, y, z, .035, .17, .17);
  }
}

function gymBench(parent, x, z, length) {
  box(parent, gymPad, x, .62, z, .76, .15, length);
  for (const offset of [-length*.32, length*.32]) {
    box(parent, gymFrame, x, .3, z + offset, .13, .59, .15);
    box(parent, gymFrame, x, .07, z + offset, .85, .11, .19);
  }
}

function latPulldown(parent, blockers, x, z) {
  if (parent.userData.layoutCapture) return fixture(parent, blockers, fixtureKey("latpulldown", x, z), "เครื่อง Lat Pulldown", x, z, 1.72, 2.13,
    (mesh, walls) => latPulldown(mesh, walls, x, z));
  box(parent, gymFrame, x, .085, z, 1.55, .16, 2.05);
  box(parent, gymFrame, x, 1.44, z-.72, .97, 2.77, .49);
  box(parent, chrome, x, 2.74, z-.29, .20, .16, 1.25);
  for (let plate = 0; plate < 9; plate++) {
    box(parent, gymWeight, x, .24 + plate*.13, z-.45, .71, .098, .42);
  }
  box(parent, chrome, x, 2.34, z+.27, .032, .71, .032);
  box(parent, gymWeight, x, 1.98, z+.27, 1.64, .085, .085);
  box(parent, gymFrame, x, .33, z+.5, .16, .56, .15);
  box(parent, gymPad, x, .64, z+.5, .75, .12, .66);
  box(parent, gymPad, x, .9, z+.17, .91, .13, .18);
  addObstacle(blockers, x, z, 1.72, 2.13);
}

function smithMachine(parent, blockers, x, z) {
  if (parent.userData.layoutCapture) return fixture(parent, blockers, fixtureKey("smithmachine", x, z), "เครื่อง Smith Machine", x, z, 2.75, 2.87,
    (mesh, walls) => smithMachine(mesh, walls, x, z));
  for (const side of [-1, 1]) {
    const post = x + side*1.08;
    box(parent, gymFrame, post, 1.48, z-.36, .15, 2.94, .17);
    box(parent, chrome, post - side*.18, 1.5, z-.26, .065, 2.75, .065);
    box(parent, gymFrame, post, .08, z, .17, .15, 2.65);
    box(parent, gymFrame, post, 2.88, z+.12, .15, .17, 1.17);
  }
  box(parent, gymFrame, x, 2.89, z-.36, 2.3, .16, .18);
  gymBar(parent, x, 1.58, z-.2, 2.72, .31);
  gymBench(parent, x, z+.57, 1.65);
  addObstacle(blockers, x, z, 2.75, 2.87);
}

function dumbbellRack(parent, blockers, x, z) {
  if (parent.userData.layoutCapture) return fixture(parent, blockers, fixtureKey("dumbbellrack", x, z), "ชั้นดัมเบลล์", x, z, 3.03, 0.94,
    (mesh, walls) => dumbbellRack(mesh, walls, x, z));
  for (const side of [-1, 1]) box(parent, gymFrame, x+side*1.44, .59, z, .16, 1.17, .77);
  for (const [height, offset] of [[.53,.19],[1.02,-.19]]) {
    box(parent, gymFrame, x, height, z+offset, 2.99, .12, .48);
    for (let index = 0; index < 5; index++) {
      const center = x-1.07+index*.535;
      const size = .18+index*.025 + (height < 1 ? .035 : 0);
      box(parent, chrome, center, height+.16, z+offset, .32,.055,.055);
      for (const side of [-1,1]) box(parent,gymWeight,center+side*.16,height+.16,z+offset,.105,size,size);
    }
  }
  addObstacle(blockers, x, z, 3.03, .94);
}

function benchPress(parent, blockers, x, z) {
  if (parent.userData.layoutCapture) return fixture(parent, blockers, fixtureKey("benchpress", x, z), "แท่น Bench Press", x, z, 2.68, 2.8,
    (mesh, walls) => benchPress(mesh, walls, x, z));
  gymBench(parent, x, z+.38, 2.05);
  for (const side of [-1,1]) {
    const post = x+side*.92;
    box(parent, gymFrame, post, .72, z-.62, .13, 1.44, .15);
    box(parent, gymFrame, post, .07, z-.62, .19, .12, .94);
    box(parent, chrome, post, 1.35, z-.53, .17, .15, .23);
  }
  gymBar(parent, x, 1.5, z-.49, 2.68, .30);
  addObstacle(blockers, x, z, 2.68, 2.8);
}

function fitnessRoom(parent, blockers, room) {
  frame(parent, room, { floor: 0xb8cad6, seam: 0x9eb5c4, wall: 0xc8dbe5, tile: true });
  roomRug(parent, blockers, "weights", 0x8d9da9, -5.1, .018, -.5, 10.05, .025, 9.0);
  latPulldown(parent, blockers, -8.25, -3.75);
  smithMachine(parent, blockers, -4.75, -3.35);
  dumbbellRack(parent, blockers, -7.85, 2.29);
  benchPress(parent, blockers, -3.4, 1.65);
  roomRug(parent, blockers, "treadmills", 0x97aebb, 5.45, .018, -1.9, 8.0, .025, 7.3);
  for (const x of [2.85, 5.4, 7.95]) {
    fixture(parent, blockers, fixtureKey("treadmill", x, -2.8), "ลู่วิ่ง", x, -2.8, 1.42, 2.68, (mesh, walls) => {
      box(mesh, 0x345164, x, .15, -2.8, 1.38, .29, 2.68);
      box(mesh, 0x71848c, x, .32, -2.75, 1.17, .06, 2.29);
      for (const dx of [-.54, .54]) box(mesh, 0x426176, x + dx, .91, -3.78, .12, 1.55, .16);
      box(mesh, navy, x, 1.65, -3.79, 1.3, .27, .37);
      addObstacle(walls, x, -3.82, 1.42, .34);
    });
  }
  box(parent, 0x729dad, 4.65, 1.55, -7.81, 5.9, 1.87, .11);
  drawPottedPlant(parent, blockers, 9.55, -4.5, 1.4, 9.55, -4.5, .85, .85);
}

function drawBin(group, blockers, { x, z }, color) {
  box(group, color, x, .45, z, .68, .9, .62);
  box(group, color, x, .94, z, .75, .12, .70);
  box(group, 0x34444d, x, 1.01, z, .37, .025, .19);
  addObstacle(blockers, x, z, .72, .70);
}

function drawBins(group, blockers, room) {
  const first = binSpot(room, 0), last = binSpot(room, 3);
  fixture(group, blockers, "bins", "ชุดถังขยะแยก 4 สี", (first.x + last.x) / 2, first.z, last.x - first.x + .75, .74, (mesh, walls) => {
    for (const [i, color] of binColors.entries()) drawBin(mesh, walls, binSpot(room, i), color);
  });
}

function drawFilingCabinet(parent, blockers, { x, z, width, depth }) {
  box(parent, 0x302b27, x, .075, z, width, .15, depth);
  box(parent, 0x98653c, x, 1.16, z - .025, width, 2.04, depth - .05);
  box(parent, 0xbe8b53, x, 2.22, z, width, .09, depth);
  for (const [center, height] of [[.57, .79], [1.59, 1.18]]) {
    for (const side of [-1, 1]) {
      const door = x + side * width / 4;
      box(parent, side > 0 ? 0xbd8b55 : 0xc4925a, door, center, z + depth / 2 - .022, width / 2 - .026, height, .045);
      const handleY = center + height / 2 - .13;
      box(parent, 0xc7c1b4, door - side * .11, handleY, z + depth / 2 + .045, .31, .041, .052);
      for (const offset of [-.1, .1]) box(parent, 0x7d7b74, door - side * .11 + offset, handleY, z + depth / 2 + .018, .036, .035, .071);
      for (let grain = 0; grain < 6; grain++) {
        box(parent, grain % 3 ? 0xbc8850 : 0xc99b64, door + (grain - 2.5) * .126,
          center - .045 + grain % 2 * .05, z + depth / 2 + .003, .009, height * .69, .003, false);
      }
    }
    const lock = round(parent, 0x585652, x + .115, center + height * .20, z + depth / 2 + .012, .055, .025);
    lock.rotation.x = Math.PI / 2;
  }
  addObstacle(blockers, x, z, width, depth);
}

function drawExtinguisher(parent, blockers, { x, z, width, depth }) {
  round(parent, 0x272a2e, x, .075, z, .205, .15);
  round(parent, 0xc52f2c, x, .52, z, .196, .83);
  shape(parent, sphere, 0xd33c33, x, .91, z, .19, .145, .19);
  box(parent, 0xeae3ce, x, .55, z + .181, .20, .25, .045);
  box(parent, 0x323635, x, 1.06, z, .26, .083, .13);
  box(parent, 0x353a3b, x - .18, .91, z - .04, .065, .34, .07).rotation.z = -.22;
  addObstacle(blockers, x, z, width, depth);
}

function drawWaterfall(parent, blockers, { x, z, width, depth }) {
  box(parent, 0x283c41, x, .16, z, width, .32, depth);
  box(parent, 0x286466, x, .326, z + .04, width - .17, .036, depth - .17);
  for (let step = 0; step < 12; step++) {
    const height = .44 + step * .235;
    const tier = z + .31 - (step / 11) ** 1.72 * .93;
    box(parent, 0x53626a, x, height - .11, tier, 1.58, .23, .26);
    for (const rail of [-.89, .89]) box(parent, 0x50a9b0, x + rail, height - .17, tier, .24, .35, .27);
    for (let streak = 0; streak < 6; streak++) {
      box(parent, [0x7ebac5, 0xa7d5da, 0xdaedee][(step + streak) % 3], x + (streak - 2.5) * .24,
        height - .096, tier + .135, .041 + (step + streak) % 3 * .018, .188, .013, false);
    }
  }
  for (const side of [-1, 1]) {
    box(parent, 0x354b43, x + side * 1.42, .27, z - .10, .67, .46, .86);
    for (let leaf = 0; leaf < 7; leaf++) {
      const blade = shape(parent, sphere, [0x338e53, 0x67a452, 0x3a7653][leaf % 3],
        x + side * 1.42 + Math.sin(leaf * 2.1) * .20, .55 + leaf % 3 * .07, z - .04 + Math.cos(leaf * 2.1) * .24, .18, .32, .11, false);
      blade.rotation.z = (leaf - 3) * .31;
    }
  }
  box(parent, 0xcf51b0, x, .347, z + .52, .66, .023, .17, false);
  for (let ripple = 0; ripple < 7; ripple++) box(parent, 0xa4d6d4, x + (ripple - 3) * .30,
    .357, z + .35 + (ripple % 2) * .25, .20, .012, .036, false);
  for (let i = 0; i < 18; i++) {
    const drop = box(parent, i % 2 ? 0xd4eff3 : 0x83d5df, x + (i % 6 - 2.5) * .24,
      .45, z, .045, .15, .029, false);
    drop.userData.waterFlow = { z, phase: i / 18 };
  }
  addObstacle(blockers, x, z, width, depth);
}

export function animateWaterFlow(drops, time) {
  for (const drop of drops) {
    const { z, phase } = drop.userData.waterFlow;
    const progress = (time * .53 + phase) % 1;
    const height = 1 - progress;
    drop.position.y = .36 + height * 2.66;
    drop.position.z = z + .46 - height ** 1.72 * .93;
  }
}

function drawCustomSign(parent, { x, z }, text = "ชื่อห้อง", color = "#164265") {
  const { width, height } = roomSignSize(text);
  box(parent, color, x, 2.32, z, width, height, .13);
  if (typeof document === "undefined") return;
  const image = document.createElement("canvas");
  image.width = Math.round(width * 126);
  image.height = Math.round(height * 126);
  const ctx = image.getContext("2d");
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, image.width, image.height);
  const { r, g, b } = new T.Color(color);
  ctx.fillStyle = .2126 * r + .7152 * g + .0722 * b > .179 ? "#000000" : "#ffffff";
  ctx.font = "600 30px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const chars = Array.from(text);
  let split = Math.ceil(chars.length / 2);
  for (let at = split; at > split - 10 && at > 0; at--) {
    if (chars[at] === " ") { split = at; break; }
  }
  const rows = height > .6 ? [chars.slice(0, split).join(""), chars.slice(split).join("").trim()] : [text];
  rows.forEach((row, index) => ctx.fillText(row, image.width / 2, image.height * (index + 1) / (rows.length + 1), image.width - 18));
  const texture = new T.CanvasTexture(image);
  texture.colorSpace = T.SRGBColorSpace;
  const face = new T.Mesh(new T.PlaneGeometry(width - .04, height - .04), new T.MeshBasicMaterial({ map: texture }));
  face.position.set(x, 2.32, z + .068);
  face.userData.depthBias = -.008;
  parent.add(face);
}

function drawAdminTable(parent, blockers, {x, z, width, depth}, circular) {
  if (circular) {
    round(parent, 0xcba475, x, .91, z, 1.25, .12);
    round(parent, 0x514540, x, .44, z, .20, .86);
    for (const dx of [-.71,.71]) chair(parent, x+dx, z+1.35, 0x372d2c, Math.PI);
    chair(parent, x, z-1.28, 0x372d2c);
    addObstacle(blockers, x,z,2.5,2.5);
  } else {
    box(parent, 0xcba475, x,.91,z,width-.12,.12,1.42);
    for (const dx of [-1.85,1.85]) box(parent,0x44515a,x+dx,.425,z,.13,.85,1.10);
    for (const dx of [-1.70,0,1.70]) for (const side of [-1,1]) chair(parent,x+dx,z+side*1.18,0x344c67,side===1 ? Math.PI : 0);
    addObstacle(blockers, x,z,width,1.42);
  }
}

export function buildLayoutOffice(items, room = rooms.office, base) {
  const group = new T.Group();
  group.userData.staticRoom = true;
  const fixed = base?.fixed ?? [];
  if (base) {
    Object.assign(group.userData, base.group.userData);
    group.add(base.group);
  }
  else officeFrame(group, fixed, room);
  const objects = base?.objects ?? new Map();
  const blockers = [...(base?.blockers ?? fixed)];
  const layout = resolveOfficeLayout(items);
  const glassDoors = [];
  for (const item of items) {
    if (item.type === "fixture") continue;
    const mesh = new T.Group();
    const offset = layoutPosition({ x: 0, z: 0 }, item);
    mesh.position.set(offset.x, 0, offset.z);
    mesh.rotation.y = item.turn * Math.PI / 2;
    group.add(mesh);
    const local = [];
    const spec = layoutCatalog[item.type];
    const { x, z, width } = spec;
    if (spec.kind === "sofa") {
      sofa(mesh, local, x, z, spec.color, width, spec.cushions);
    } else if (spec.kind === "meeting") {
      meetingArea(mesh, local, spec.room);
    } else if (spec.kind === "studio" || item.type === "studioFloor") {
      drawMockupPart(mesh, local, item.type, spec);
    } else if (item.type === "bins") {
      for (const [i, x] of binOffsets.entries()) drawBin(mesh, local, { x, z: 0 }, binColors[i]);
    } else {
      switch (item.type) {
        case "desk":
        case "deskBare":
          if (item.type === "desk" && room !== rooms.buildingDFloor2) ground(mesh, 0x7798b6, x, .017, z + .46, width + .5, .020, 2.35);
          desk(mesh, local, x, z, width);
          break;
        case "loungeTable": drawLoungeTable(mesh, local, spec); break;
        case "printer": drawPrinter(mesh, local, spec); break;
        case "water": drawWaterDispenser(mesh, local, spec); break;
        case "coffee": coffeeMachine(mesh, local, pantryCoffee, 0); break;
        case "counter": drawPantryCounter(mesh, local, spec); break;
        case "sink": drawPantrySink(mesh, local, spec); break;
        case "fridge": drawPantryFridge(mesh, local, spec); break;
        case "rugDesk":
        case "rugLarge": ground(mesh, spec.color, x, .016, z, width, .02, spec.depth); break;
        case "partition":
          box(mesh, 0xe1e8e9, x, 1.18, z, width, 2.36, spec.depth);
          box(mesh, 0x6e8791, x, .065, z, width, .13, spec.depth + .028);
          addObstacle(local, x, z, width, spec.depth);
          break;
        case "studioMockup":
        case "clinicMockup":
        case "lactationMockup": drawRoomMockup(mesh, local, item.type, spec); break;
        case "clinicFloor":
        case "nurseryFloor":
        case "clinicBackWall":
        case "clinicSideWall":
        case "nurseryBackWall":
        case "nurserySideWall":
        case "clinicBed":
        case "clinicCabinet":
        case "firstAidBox":
        case "nurseryRug":
        case "nurseryCrib":
        case "nurseryChangingTable":
        case "nurseryPicture": drawMockupPart(mesh, local, item.type, spec); break;
        case "roundTable":
        case "longTable": drawAdminTable(mesh, local, spec, item.type === "roundTable"); break;
        case "glassDoor":
          glassDoors.push({ id: item.id, x: item.x, z: item.z, panels: drawAutomaticGlassDoor(mesh, local, spec) });
          break;
        case "wallClock": {
          round(mesh, 0x263e51, x, 2.22, z, .45, .12).rotation.x = Math.PI / 2;
          round(mesh, 0xf9f8ec, x, 2.22, z+.064, .40, .04).rotation.x = Math.PI / 2;
          box(mesh, 0x263e51, x, 2.34, z+.087, .035, .25, .018);
          box(mesh, 0x263e51, x+.09, 2.22, z+.087, .20, .035, .018);
          break;
        }
        case "roomSign": drawCustomSign(mesh, spec, item.text, item.color); break;
        case "cabinet": drawFilingCabinet(mesh, local, spec); break;
        case "extinguisher": drawExtinguisher(mesh, local, spec); break;
        case "waterfall": drawWaterfall(mesh, local, spec); break;
        case "plant":
          plant(mesh, x, z, spec.scale);
          addObstacle(local, x, z, width, spec.depth);
          break;
      }
    }
    if (item.color && item.type !== "roomSign") tintLayoutObject(mesh, item.color);
    const collision = local.map(obstacle => ({
      ...layoutPosition(obstacle, item),
      w: item.turn % 2 ? obstacle.d : obstacle.w,
      d: item.turn % 2 ? obstacle.w : obstacle.d,
    }));
    objects.set(item.id, { mesh, collision });
    blockers.push(...collision);
  }
  const water = [];
  group.traverse(mesh => { if (mesh.userData.waterFlow) water.push(mesh); });
  return { group, blockers, fixed, objects, water, glassDoors, ...layout };
}

const roomDrawers = {
  cowork, coworkUpstairs, cinema, quest: soc, buildingDFloor2, library, learning,
  clinic: wellnessRoom, lactation: wellnessRoom, orientation: buildingAOffice, executiveLobby: buildingAOffice, basketball, pool, dataCenter, ceoOffice,
  dceoOffice: executiveMeeting, boardroom: executiveMeeting, auditorium, canteen, clubCanteen: canteen,
  warehouseHall, clubLobby, clubSauna1: clubSauna, clubRestroom, club: yogaStudio, clubSauna3: clubSauna, fitnessRoom,
};

const logoTextures = new Map();

function drawCompanyLogo(parent, blockers, room, brand) {
  const x = -3.8, z = -room.depth / 2 + .51;
  fixture(parent, blockers, "company-logo", "โลโก้ " + brand, x, z, 2.9, .22, mesh => {
    box(mesh, brand === "MCC" ? 0xffffff : 0xf6fbff, x, 2.23, z, 2.90, 1.45, .17);
    if (brand === "MCC") {
      const backing = new T.Mesh(new T.PlaneGeometry(2.9, 1.45), new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
      backing.position.set(x, 2.23, z + .087);
      mesh.add(backing);
    }
    if (typeof document === "undefined") return;
    if (!logoTextures.has(brand)) {
      const image = new Image();
      const texture = new T.Texture(image);
      texture.colorSpace = T.SRGBColorSpace;
      image.addEventListener("load", () => { texture.needsUpdate = true; }, { once: true });
      image.src = brand === "MCC" ? "/assets/mcc-white.png" : "/assets/his.webp";
      logoTextures.set(brand, texture);
    }
    const texture = logoTextures.get(brand);
    const face = new T.Mesh(new T.PlaneGeometry(2.64, 1.25), new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    const image = texture.image;
    function fit() {
      const ratio = texture.image.width / texture.image.height;
      face.scale.set(Math.min(1, ratio * 1.25 / 2.64), Math.min(1, 2.64 / (ratio * 1.25)), 1);
      face.material.map = texture;
      face.material.needsUpdate = true;
    }
    if (image?.complete && image.naturalWidth) fit();
    else image.addEventListener("load", fit, { once: true });
    face.position.set(x, 2.23, z + .094);
    face.userData.depthBias = -.02;
    mesh.add(face);
  });
}

function buildBase(id, items) {
  const room = rooms[id];
  const group = new T.Group();
  const blockers = [];
  const context = { items, blockers, defaults: [], definitions: new Map(), objects: new Map(), transforms: new Map() };
  group.userData.layoutCapture = context;
  if (standardOfficeRooms.has(id)) officeFrame(group, blockers, room);
  else {
    roomDrawers[upperFloorTemplates[id] ?? id](group, blockers, room, officeStationsInRoom(id));
    drawBins(group, blockers, room);
  }
  if (companyLogo[id]) drawCompanyLogo(group, blockers, room, companyLogo[id]);
  delete group.userData.layoutCapture;
  for (const item of items ?? []) {
    if (!item.sourceRoom) continue;
    const definition = roomFixtureDefinitions(item.sourceRoom).get(item.id);
    if (definition) mountFixture(group, blockers, context, item, definition);
  }
  const movable = new Set([...context.objects.values()].flatMap(object => object.collision));
  return { group, blockers, fixed: blockers.filter(obstacle => !movable.has(obstacle)), ...context };
}

const defaultFixtures = new Map();
const fixtureDefinitions = new Map();

function roomFixtureDefinitions(id) {
  roomLayoutDefaults(id);
  return fixtureDefinitions.get(id);
}

export function roomLayoutDefaults(id) {
  if (!defaultFixtures.has(id)) {
    const { defaults, definitions } = buildBase(id);
    fixtureDefinitions.set(id, definitions);
    defaultFixtures.set(id, standardOfficeRooms.has(id) ? [...defaultOfficeLayout, ...defaults] : defaults);
  }
  return defaultFixtures.get(id);
}

export function hydrateRoomLayout(id, items, addNewFixtures = false) {
  if (!validLayout(items)) return null;
  const hydrated = [];
  for (const { id: itemId, type, x, z, turn, sourceRoom, text, color } of items) {
    const appearance = color ? { color: color.toLowerCase() } : {};
    if (type === "fixture") {
      if (sourceRoom !== undefined && !Object.hasOwn(rooms, sourceRoom)) return null;
      const definition = roomFixtureDefinitions(sourceRoom ?? id).get(itemId)?.base;
      if (!definition || (sourceRoom && definition.layer === "wall")) return null;
      hydrated.push({ ...definition, x, z, turn, ...appearance, ...(sourceRoom && sourceRoom !== id && { sourceRoom }) });
    } else hydrated.push({ id: itemId, type, x, z, turn, ...appearance, ...(type === "roomSign" && text && { text }) });
  }
  if (addNewFixtures) {
    const saved = new Set(items.map(item => item.id));
    for (const definition of roomLayoutDefaults(id)) {
      if ((definition.layer === "rug" || definition.layer === "wall") && !saved.has(definition.id)) hydrated.push(definition);
    }
  }
  return hydrated;
}

export function copyRoomLayout(sourceRoom, items, targetRoom) {
  const source = rooms[sourceRoom], target = rooms[targetRoom];
  const doors = room => room.exits.map(({ x }) => x).sort((a, b) => a - b).join(",");
  const sameShell = source.width === target.width && source.depth === target.depth && doors(source) === doors(target);
  const copied = items.flatMap(item => {
    if (item.layer === "wall") return sameShell ? [item] : [];
    if (item.type !== "fixture") return [item];
    const origin = item.sourceRoom ?? sourceRoom;
    return [{ ...item, sourceRoom: origin === targetRoom ? undefined : origin }];
  });
  // Perimeter sections are cut around the target's actual doors.
  if (!sameShell) copied.push(...roomLayoutDefaults(targetRoom).filter(item => item.layer === "wall"));
  return { items: hydrateRoomLayout(targetRoom, copied), adjustedWalls: !sameShell };
}

export function buildRoomLayout(id, items) {
  const room = rooms[id];
  const layout = items ?? roomLayoutDefaults(id);
  const base = buildBase(id, layout);
  const result = buildLayoutOffice(layout, room, base);
  const furnitureRoom = layout.find(item => item.sourceRoom)?.sourceRoom ?? id;
  const furniture = rooms[furnitureRoom];
  const reception = furnitureRoom === "orientation" ? buildingAReception : buildingASecretary;
  const feature = (key, point) => base.transforms.get(key)?.(point);
  result.features = {
    microwave: feature("kitchen", microwave),
    phoneBoxes: id === "cowork" ? coworkPhoneBoxes.map(booth => feature(booth.id, booth)).filter(Boolean) : [],
    cinema: id === "orientation" ? feature("cinema-mini", orientationCinema) : undefined,
    miniRooms: floor2Meetings.map(meeting => feature(meeting.destination, meeting)).filter(Boolean),
    library: feature("library-counter", libraryCounter),
    reception: feature("reception", { x: reception.x, z: reception.z - 1.04, facing: 0 }),
    scoreboard: feature("scoreboard", { ...scoreboard, approach: { x: scoreboard.x, z: scoreboard.z + .88 } }),
    executive: base.transforms.get("executive-meeting"), ceo: base.transforms.get("ceo-desk"),
    exercise: id === furnitureRoom && (id === "fitnessRoom" ? feature(fixtureKey("treadmill", 5.4, -2.8), exerciseSpots.fitness)
      : id === "club" ? feature(fixtureKey("yoga-mat", 0, .9), exerciseSpots.yoga) : undefined),
    pingpong: id === "clubLobby" ? feature("pingpong", pingPongTable) : undefined,
    sauna: id === "clubLobby" ? feature("sauna", { ...lobbySauna, approach: { x: lobbySauna.x, z: lobbySauna.z + 1.95 } }) : undefined,
  };
  result.stations.unshift(...officeStationsInRoom(furnitureRoom).filter(station => station.id !== "meeting")
    .map(station => feature(station.id, station)).filter(Boolean));
  result.snacks.unshift(...snacksInRoom(furnitureRoom).map(snack => feature(snack.action, snack)).filter(Boolean));
  if (base.transforms.has("bins")) {
    const first = binSpot(furniture, 0);
    const direction = first.z < 0 ? 1 : -1;
    result.bins.unshift(...binColors.map((_, index) => {
      const bin = binSpot(furniture, index);
      return feature("bins", { ...bin, index, approach: { x: bin.x, z: bin.z + direction } });
    }));
  }
  let seats = standardOfficeRooms.has(furnitureRoom) ? [] : furniture.seats;
  if (furnitureRoom === "canteen" || furnitureRoom === "clubCanteen") {
    seats = canteenSeats.map((seat, index) => feature("dining-" + (1 + Math.floor(index / 6)), seat)).filter(Boolean);
  } else if (furnitureRoom === "buildingDFloor2") {
    seats = furniture.seats.map((seat, index) => seat.destination ? feature(seat.destination, seat) :
      feature(fixtureKey("desk", officeDeskColumns[Math.floor(index / (officeDeskRows.length * 2))],
        officeDeskRows[Math.floor(index / 2) % officeDeskRows.length]), seat)).filter(Boolean);
  } else if (furnitureRoom === "learning") {
    seats = furniture.seats.map((seat, index) => feature(fixtureKey("learning-desk", learningDeskX[Math.floor(index / 2) % 3],
      learningDeskZ[Math.floor(index / 6)]), seat)).filter(Boolean);
  } else if (furnitureRoom === "cinema") {
    seats = cinemaSeats.map(seat => feature(fixtureKey("cinema-chair", seat.x, seat.z), seat)).filter(Boolean);
  } else if (furnitureRoom === "auditorium") {
    seats = furniture.seats.map(seat => feature(fixtureKey("hall-chair", seat.x, seat.z), seat)).filter(Boolean);
  } else if (furnitureRoom === "quest") {
    seats = furniture.seats.map(seat => feature(fixtureKey("soc-desk", seat.x, -1.25), seat)).filter(Boolean);
  } else if (["boardroom", "dceoOffice", "ceoOffice"].includes(furnitureRoom)) {
    seats = furniture.seats.map(seat => feature(furnitureRoom === "ceoOffice" ? "ceo-desk" : "executive-meeting", seat)).filter(Boolean);
  } else if (furnitureRoom === "clubSauna1" || furnitureRoom === "clubSauna3") {
    seats = furniture.seats.map(seat => feature(fixtureKey("sauna-bench", 0, -5.45), seat)).filter(Boolean);
  } else if (furnitureRoom === "cowork") {
    seats = furniture.seats.map((seat, index) => {
      if (seat.hallRow !== undefined) return feature("mini-hall-seating", seat);
      const lounge = loungeCenters[index - miniHall.rowHeights.length * miniHall.seatOffsets.length];
      const key = lounge === undefined ? "curved-lounge" : fixtureKey("lounge-booth", lounge, loungeFront);
      return feature(key, seat);
    }).filter(Boolean);
    const bar = coworkComputerBar;
    seats.push(...[-2.1, 0, 2.1].map(dx => feature("computer-bar", {
      x: bar.x + dx, z: bar.z + 1.56, facing: Math.PI, drop: -.24,
      approach: { x: bar.x + dx, z: bar.z + 2.45 },
    })).filter(Boolean));
    seats.push(...coworkPhoneBoxes.map(booth => feature(booth.id, {
      x: booth.x, z: booth.z + .02, facing: Math.PI, drop: .015, phoneBox: booth.id,
      approach: { x: booth.x, z: booth.z + .36 },
    })).filter(Boolean));
  } else if (furnitureRoom === "orientation" || furnitureRoom === "executiveLobby") {
    const lounge = buildingALounges[furnitureRoom];
    const sofaKey = fixtureKey("sofa", lounge.x, lounge.z);
    seats = furniture.seats.map(seat => feature(sofaKey, seat)).filter(Boolean);
  }
  result.seats.unshift(...seats.map(seat => seat.destination && id !== furnitureRoom ? { ...seat, destination: undefined } : seat));
  return result;
}

export function buildWorld(layouts = {}) {
  return Object.fromEntries(Object.keys(rooms).map(id => [id, buildRoomLayout(id, layouts[id])]));
}

const wardrobe = {
  housekeeping: { top: 0xe87826, pants: 0x253447, accent: 0xfff1e6 },
  metro: { top: 0x193477, pants: 0x273c50, accent: 0xe2edf2 },
  blazer: { top: 0x242e51, pants: 0x26334b, accent: 0xf0e7db },
  casual: { top: 0x25806d, pants: 0x263746, accent: 0xa9dfce },
  smart: { top: 0xead8b7, pants: 0x544443, accent: 0xfff1da },
  dress: { top: 0xbb3044, pants: 0xcc9673, accent: 0xeb8b8f },
  jacket: { top: 0x416886, pants: 0x303b47, accent: 0xc1d4e1 },
};

export function makeAvatar(style = defaultAvatar) {
  const body = new T.Group();
  const skin = 0xcc9673;
  const hair = { black: 0x292634, brown: 0x634234, chestnut: 0x8f4935, blond: 0xcda26b, ash: 0x8e919c }[style.hairColor];
  const { top, pants, accent } = wardrobe[style.outfit];
  const shoulder = style.gender === "woman" ? .45 : style.gender === "neutral" ? .475 : .50;
  const leftLeg = new T.Group();
  const rightLeg = new T.Group();
  const leftArm = new T.Group();
  const rightArm = new T.Group();
  const knees = [];
  for (const [joint, x] of [[leftLeg, -.135], [rightLeg, .135]]) {
    joint.position.set(x, .56, 0);
    body.add(joint);
    shape(joint, avatarBlock, pants, 0, -.112, 0, .23, .225, .24);
    const knee = new T.Group();
    knee.position.y = -.22;
    joint.add(knee);
    shape(knee, avatarBlock, pants, 0, -.108, 0, .225, .226, .235);
    box(knee, navy, 0, -.273, .047, .22, .11, .34);
    knees.push(knee);
  }
  shape(body, avatarBlock, top, 0, .83, 0, shoulder, .55, .33);
  if (style.outfit === "blazer") {
    box(body, accent, 0, .96, .168, .18, .285, .022);
    box(body, 0x436691, 0, 1.002, .186, .034, .171, .021);
    for (const side of [-1, 1]) box(body, 0x51647f, side * .13, .987, .176, .044, .20, .030).rotation.z = side * -.34;
  } else if (style.outfit === "casual") {
    shape(body, sphere, accent, 0, 1.086, -.108, .197, .104, .129);
    for (const side of [-1, 1]) box(body, accent, side * .051, .964, .173, .022, .16, .031);
  } else if (style.outfit === "housekeeping") {
    shape(body, avatarBlock, top, 0, .622, .004, shoulder + .025, .31, .345);
    for (const side of [-1, 1]) {
      box(body, accent, side * .067, 1.05, .168, .117, .060, .022).rotation.z = side * .40;
      box(body, accent, side * .146, .691, .183, .097, .025, .019).rotation.z = side * .22;
    }
    for (const y of [.75, .85, .95]) box(body, 0xf9c294, 0, y, .177, .021, .021, .010, false);
  } else if (style.outfit === "metro") {
    for (const side of [-1, 1]) {
      box(body, 0x244688, side * .057, 1.065, .18, .105, .094, .03).rotation.z = side * .32;
      box(body, 0xd7e2f1, side * .108, 1.066, .202, .012, .070, .008).rotation.z = side * .32;
    }
    box(body, 0x203264, 0, .989, .174, .039, .124, .018);
    box(body, 0xe1e9f5, -.142, .976, .176, .086, .047, .022);
    for (const shift of [-.022, .005, .029]) {
      box(body, 0x768eaa, -.148 + shift, .974, .189, .009, .039, .007).rotation.z = -.42;
    }
    box(body, 0xb9c9df, 0, 1.055, -.173, .079, .028, .013);
  } else if (style.outfit === "dress") {
    shape(body, new T.CylinderGeometry(.28, .43, .41, 6), top, 0, .465, .016, 1, 1, .75);
    box(body, 0x961f36, 0, .668, .168, shoulder, .043, .026);
  } else {
    box(body, accent, 0, 1.042, .169, .12, .105, .027);
    if (style.outfit === "jacket") box(body, accent, 0, .841, .173, .021, .35, .028);
    box(body, style.outfit === "jacket" ? 0x7696ac : 0xb19b7b, -.13, .91, .173, .078, .094, .021);
  }
  round(body, skin, 0, 1.154, 0, .099, .13);
  shape(body, avatarHead, skin, 0, 1.385, 0, .466, .482, .449);
  shape(body, avatarScalp, hair, 0, 1.385, 0, .466, .482, .449);
  if (style.hair === "bob" || style.hair === "long") {
    const long = style.hair === "long";
    shape(body, avatarBlock, hair, 0, long ? 1.105 : 1.176, -.148,
      long ? .433 : .418, long ? .247 : .105, .188);
  } else if (style.hair === "ponytail") {
    const tail = shape(body, sphere, hair, -.12, 1.25, -.233, .104, .25, .123);
    tail.rotation.z = -.29;
    shape(body, sphere, 0xd7a55e, -.09, 1.45, -.218, .09, .045, .067);
  } else if (style.hair === "bun") {
    shape(body, sphere, hair, 0, 1.56, -.23, .142, .12, .13);
  }
  if (style.clip !== "none") {
    const color = { gold: 0xffc867, pink: 0xff7fa7, blue: 0x73dcec }[style.clip];
    box(body, color, .134, 1.565, .233, .077, .019, .018).rotation.z = .30;
  }
  for (const side of [-1, 1]) {
    const eyeX = side * .094;
    box(body, 0x252f43, eyeX, 1.411, .246, .035, .049, .012, false);
    box(body, 0xfff1e4, eyeX + .007, 1.422, .254, .010, .012, .004, false);
  }
  if (style.glasses !== "none") {
    const frame = style.glasses === "round" ? 0xc09347 : 0x152334;
    const lens = style.glasses === "round"
      ? new T.TorusGeometry(.065, .011, 6, 16)
      : new T.TorusGeometry(.068, .011, 5, 4).rotateZ(Math.PI / 4);
    const scale = style.glasses === "round" ? 1 : 1.47;
    for (const side of [-1, 1]) {
      shape(body, lens, frame, side * .094, 1.41, .285, scale, scale * .87, scale);
      box(body, frame, side * .181, 1.417, .214, .021, .02, .145);
    }
    box(body, frame, 0, 1.425, .285, .061, .014, .020);
  }
  if (style.hat === "cap") {
    shape(body, sphere, 0x1c5aaa, 0, 1.641, -.012, .253, .099, .238);
    shape(body, sphere, 0x2674c5, 0, 1.598, .210, .211, .024, .176);
    box(body, 0x82d8ed, 0, 1.65, .227, .097, .036, .016);
  } else if (style.hat === "beanie") {
    shape(body, sphere, 0xb54d40, 0, 1.618, -.023, .256, .178, .24);
    shape(body, cylinder, 0x843c3b, 0, 1.56, -.02, .27, .087, .251);
  }
  for (const [joint, side] of [[leftArm, -1], [rightArm, 1]]) {
    joint.position.set(side * (shoulder / 2 + .07), 1.015, 0);
    body.add(joint);
    const sleeve = ["metro", "dress", "housekeeping"].includes(style.outfit) ? .192 : .31;
    box(joint, top, 0, -sleeve / 2, 0, .15, sleeve, .16);
    if (["metro", "housekeeping"].includes(style.outfit)) box(joint, style.outfit === "housekeeping" ? accent : 0xd7e2f1, 0, -.181, 0, .152, .011, .164);
    if (sleeve < .30) box(joint, skin, 0, -.248, 0, .122, .13, .13);
    shape(joint, sphere, skin, 0, -.32, 0, .078, .104, .079);
  }
  const cup = round(rightArm, 0xffedcc, 0, -.40, .062, .073, .13);
  cup.visible = false;
  const popcorn = new T.Group();
  popcorn.position.set(0, -.397, .064);
  rightArm.add(popcorn);
  shape(popcorn, new T.CylinderGeometry(.092, .065, .16, 8), 0xd6474e, 0, 0, 0, 1, 1, 1);
  for (const dx of [-.045, .045]) {
    box(popcorn, 0xfff1cb, dx, .008, .066, .018, .135, .024);
    shape(popcorn, sphere, 0xffdda0, dx, .088, .025, .05, .041, .06, false);
  }
  popcorn.visible = false;
  const meal = new T.Group();
  leftArm.add(meal);
  meal.position.set(0, -.39, .04);
  shape(meal, cylinder, 0xf4e8d1, 0, 0, 0, .139, .027, .139);
  shape(meal, sphere, 0xe9d4a6, -.032, .022, 0, .067, .033, .074);
  shape(meal, sphere, 0x699b48, .06, .025, 0, .053, .038, .065);
  meal.visible = false;
  const wings = style.wings === "metro" ? addMetroWings(body) : [];
  const pet = style.pet === "metro" ? addMetroPet(body) : null;
  return { body, leftLeg, rightLeg, leftArm, rightArm, knees, cup, popcorn, meal, wings, pet };
}

export function makeHousekeeper(style) {
  const avatar = makeAvatar({ ...style, outfit: "housekeeping" });
  const mop = new T.Group();
  mop.position.set(.39, .03, .12);
  mop.rotation.z = -.24;
  avatar.body.add(mop);
  round(mop, 0xae8551, 0, .56, 0, .025, 1.04);
  box(mop, 0x35669b, 0, .056, 0, .30, .055, .155);
  for (const x of [-.12, -.06, 0, .06, .12]) {
    box(mop, 0xdce7ea, x, .019, .007, .045, .028, .186);
  }
  return { ...avatar, mop };
}

function addMetroWings(body) {
  return [-1, 1].map((side) => {
    const wing = new T.Group();
    wing.position.set(side * .17, 1.02, -.195);
    body.add(wing);
    for (const [index, color] of [0x1a5bc1, 0x287ad7, 0x43a4ec, 0x94ddff].entries()) {
      const feather = shape(wing, avatarBlock, color, side * (.21 + .087 * index),
        .19 - .074 * index, -.011 - index * .018, .55 + .055 * index, .112, .073);
      feather.rotation.z = side * (.75 - .12 * index);
    }
    return wing;
  });
}

function addMetroPet(body) {
  const pet = new T.Group();
  pet.position.set(.56, 0, .13);
  body.add(pet);
  shape(pet, avatarBlock, 0x3682d9, 0, .19, -.036, .25, .23, .33);
  shape(pet, avatarBlock, 0x70b7f1, 0, .363, .073, .275, .226, .229);
  const ear = new T.ConeGeometry(.062, .14, 4);
  for (const side of [-1, 1]) {
    shape(pet, ear, 0x2a66b8, side * .087, .499, .053, 1, 1, 1).rotation.z = -side * .18;
    box(pet, 0x123258, side * .051, .371, .194, .024, .029, .012, false);
    for (const depth of [-.12, .079]) {
      shape(pet, avatarBlock, 0x2158a0, side * .077, .074, depth, .072, .115, .084);
    }
  }
  shape(pet, avatarBlock, 0x62a9e6, 0, .269, -.236, .071, .071, .19).rotation.x = .61;
  box(pet, 0xdff5ff, 0, .327, .192, .070, .034, .014, false);
  return pet;
}

export function animateAvatar(avatar, elapsed, speed, emote, facing, seat) {
  const step = Math.sin(elapsed * 12) * Math.min(speed * .19, .82);
  avatar.body.position.y = -(seat?.drop ?? 0);
  avatar.leftLeg.rotation.x = seat ? -1.32 : step;
  avatar.rightLeg.rotation.x = seat ? -1.32 : -step;
  for (const knee of avatar.knees) knee.rotation.x = seat ? 1.32 : 0;
  avatar.leftArm.rotation.y = avatar.rightArm.rotation.y = 0;
  avatar.leftArm.rotation.x = -step * .76;
  avatar.rightArm.rotation.x = step * .76;
  avatar.rightArm.rotation.z = .08;
  avatar.leftArm.rotation.z = -.08;
  avatar.body.rotation.y = facing;
  avatar.body.rotation.z = 0;
  avatar.cup.visible = emote === "coffee" || emote === "water";
  avatar.popcorn.visible = emote === "popcorn";
  avatar.meal.visible = emote === "eatMeal" || emote === "heatMeal";
  for (const [i, wing] of avatar.wings.entries()) {
    wing.rotation.y = (i === 0 ? -1 : 1) * (.12 + Math.sin(elapsed * 4) * .13);
  }
  if (avatar.pet) avatar.pet.position.y = (seat?.drop ?? 0) + Math.abs(Math.sin(elapsed * 6)) * Math.min(speed * .028, .12);
  if (speed > .17) return;
  if (emote === "aim") {
    const sway = .13 * Math.sin(elapsed * 5);
    avatar.leftArm.rotation.x = -1.48 + sway;
    avatar.rightArm.rotation.x = -1.52 + sway;
    avatar.leftArm.rotation.z = .46;
    avatar.rightArm.rotation.z = -.46;
  }
  if (emote === "swim") {
    const stroke = elapsed * 5.8;
    avatar.leftArm.rotation.x = -.88 + Math.sin(stroke) * 1.10;
    avatar.rightArm.rotation.x = -.88 - Math.sin(stroke) * 1.10;
    avatar.leftArm.rotation.z = .93;
    avatar.rightArm.rotation.z = -.93;
  }
  if (emote === "shoot") { avatar.leftArm.rotation.x = -2.4; avatar.rightArm.rotation.x = -2.65; }
  if (emote === "wave") avatar.rightArm.rotation.z = 2.46 + .36 * Math.sin(elapsed * 17);
  if (emote === "clap") {
    const swing = .59 + .55 * Math.sin(elapsed * 13);
    avatar.leftArm.rotation.set(-1.22, -swing, -.08);
    avatar.rightArm.rotation.set(-1.22, swing, .08);
  }
  if (emote === "dance" || emote === "aerobics") {
    const groove = Math.sin(elapsed * 8);
    avatar.body.rotation.y += .45 * groove;
    avatar.body.rotation.z = .13 * groove;
    avatar.body.position.y += Math.abs(groove) * .15;
    avatar.leftArm.rotation.z = -1.55 + .67 * groove;
    avatar.rightArm.rotation.z = 1.55 + .67 * groove;
    avatar.leftLeg.rotation.x = groove * .35;
    avatar.rightLeg.rotation.x = -groove * .35;
  }
  if (emote === "yoga") {
    const sway = Math.sin(elapsed * 2.3) * .15;
    avatar.body.rotation.z = sway;
    avatar.leftArm.rotation.z = -2.32 + sway;
    avatar.rightArm.rotation.z = 2.32 + sway;
  }
  if (emote === "washHands") {
    const rub = Math.sin(elapsed * 10) * .14;
    avatar.leftArm.rotation.set(-1.29 + rub, -.34, -.10);
    avatar.rightArm.rotation.set(-1.29 - rub, .34, .10);
  }
  if (emote === "heatMeal") {
    avatar.leftArm.rotation.x = -1.57;
    avatar.rightArm.rotation.x = -1.08 - .48 * Math.sin(elapsed * 5);
  }
  if (emote === "eatMeal") {
    avatar.leftArm.rotation.x = -1.56;
    avatar.rightArm.rotation.x = -1.23 - .96 * (.5 + .5 * Math.sin(elapsed * 4.1));
  }
  if (emote === "fitness") {
    const phase = elapsed * 10.5;
    const stride = Math.sin(phase);
    avatar.leftLeg.rotation.x = .58 * stride;
    avatar.rightLeg.rotation.x = -.58 * stride;
    avatar.knees[0].rotation.x = .12 + .78 * Math.max(0, Math.sin(phase - .85));
    avatar.knees[1].rotation.x = .12 + .78 * Math.max(0, -Math.sin(phase - .85));
    avatar.leftArm.rotation.x = -.67 - .49 * stride;
    avatar.rightArm.rotation.x = -.67 + .49 * stride;
    avatar.body.position.y += .045 * (1 - Math.cos(phase * 2));
  }
  if (emote === "coffee" || emote === "water" || emote === "popcorn") avatar.rightArm.rotation.x = -1.36 - .82 * (.5 + .5 * Math.sin(elapsed * 4));
  if (emote === "work") {
    avatar.leftArm.rotation.x = -1.15 + .16 * Math.sin(elapsed * 18);
    avatar.rightArm.rotation.x = -1.15 - .16 * Math.sin(elapsed * 18);
  }
}
