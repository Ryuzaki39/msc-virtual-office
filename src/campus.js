import * as T from "three";
import { buildings } from "./campus-data.js";
import { buildingFootprints, chargers, parking, siteBoundary, gardenFootprint, poolFootprint } from "./campus-layout.js";
import { createSoftwareRenderer } from "./software-renderer.js";

const blockGeometry = new T.BoxGeometry(1, 1, 1);
const roundGeometry = new T.CylinderGeometry(1, 1, 1, 18);
const canopy = new T.IcosahedronGeometry(1, 1);
const palette = new Map();

function mesh(parent, color, x, y, z, w, h, d, geometry = blockGeometry) {
  if (!palette.has(color)) palette.set(color, new T.MeshStandardMaterial({ color }));
  const piece = new T.Mesh(geometry, palette.get(color));
  piece.position.set(x, y, z);
  piece.scale.set(w, h, d);
  parent.add(piece);
  return piece;
}

function tree(parent, x, z, tone) {
  mesh(parent, 0x76624d, x, .64, z, .16, 1.25, .16);
  mesh(parent, tone, x, 1.58, z, .72, .87, .71, canopy);
  mesh(parent, tone, x + .46, 1.46, z + .15, .45, .55, .44, canopy);
}

function surface(parent, color, points, y) {
  const outline = new T.Shape(points.map(([x, z]) => new T.Vector2(x, -z)));
  const shape = new T.ShapeGeometry(outline);
  const face = mesh(parent, color, 0, y, 0, 1, 1, 1, shape);
  face.rotation.x = -Math.PI / 2;
  face.userData.ground = true;
}

function pavement(parent, color, x, z, w, d, angle = 0) {
  const slab = mesh(parent, color, x, .042, z, w, .04, d);
  slab.rotation.y = angle;
  slab.userData.ground = true;
  return slab;
}

function drawBuilding(parent, index, { w, d, floors }) {
  const h = floors * .94 + .55;
  const glass = [0x21658f, 0x437996, 0x326c8e, 0x22547b][index % 4];
  mesh(parent, 0xd8e3e6, 0, .115, 0, w + .72, .23, d + .69);
  mesh(parent, 0xc9d4d8, 0, h / 2, 0, w, h, d);
  for (let floor = 0; floor < floors; floor++) {
    const y = .91 + floor * .94;
    for (const side of [-1, 1]) {
      mesh(parent, glass, side * (w / 2 + .015), y, 0, .07, .53, d - .24);
      mesh(parent, glass, 0, y, side * (d / 2 + .015), w - .24, .53, .07);
    }
    for (let pane = -2; pane <= 2; pane++) {
      mesh(parent, 0x81a9bd, pane * w / 6, y, d / 2 + .057, .033, .52, .026);
    }
  }
  mesh(parent, 0xe1e8eb, 0, h + .06, 0, w + .17, .22, d + .14);
  mesh(parent, 0x96adb9, .4, h + .25, -.35, w * .48, .17, d * .49);
  mesh(parent, 0x254e6a, 0, .62, d / 2 + .09, 1.82, 1.02, .19);
  mesh(parent, 0xe9eeea, 0, 1.31, d / 2 + .33, 2.44, .14, .82);
  return h + .38;
}

function drawBuildingA(parent) {
  const outline = [[-7.18, -4.9], [6.4, -4.9], [6.4, 4.75], [3.56, 5.3],
    [1.53, 3.48], [-2.22, 3.48], [-2.22, .46]];
  const plan = new T.Shape(outline.map(([x, z]) => new T.Vector2(x, -z)));
  function layer(color, height, base) {
    const geometry = new T.ExtrudeGeometry(plan, { depth: height, bevelEnabled: false });
    const face = mesh(parent, color, 0, base, 0, 1, 1, 1, geometry);
    face.rotation.x = -Math.PI / 2;
  }
  layer(0xc8d4dc, .96, 0);
  layer(0x236891, .41, .96);
  layer(0xe0e5e7, .64, 1.37);
  layer(0x2b668d, .43, 2.01);
  layer(0xe2ebed, .56, 2.44);
  const skylight = mesh(parent, 0x4586af, 1.35, 3.17, -.98, 4.07, .45, 2.98);
  skylight.rotation.y = Math.PI / 4;
  mesh(parent, 0x213e57, 3.5, .45, 4.67, 1.75, .9, .13);
  return 3.48;
}

function parkedCar(parent, x, z, color) {
  mesh(parent, 0x314455, x, .19, z, .85, .27, 1.53);
  mesh(parent, color, x, .35, z, .90, .29, 1.57);
  mesh(parent, 0x416478, x, .55, z - .07, .67, .25, .77);
}

function solarParking(parent) {
  const { x, z } = parking;
  pavement(parent, 0x75858d, x, z, 12.8, 17.4);
  pavement(parent, 0xc8d1d4, x, z, 3.25, 17.15);
  for (const bank of [-1, 1]) {
    const lane = x + bank * 3.58;
    for (let row = 0; row < 6; row++) {
      const space = z - 6.25 + row * 2.43;
      pavement(parent, 0xe3e9e6, lane, space + 1.21, 3.82, .075);
      if (row % 3 !== bank + 1) parkedCar(parent, lane + bank * .59, space, [0xdfedf0, 0x568ab1, 0xa4afbc][row % 3]);
    }
    for (const dz of [-6.7, 0, 6.7]) {
      mesh(parent, 0x516c7e, lane + bank * 1.52, 1.13, z + dz, .15, 2.26, .15);
    }
    const canopy = new T.Group();
    canopy.position.set(lane, 2.22, z);
    canopy.rotation.z = bank * .035;
    parent.add(canopy);
    mesh(canopy, 0x194d79, 0, 0, 0, 4.15, .13, 17.3);
    for (const offset of [-1.02, 0, 1.02]) {
      mesh(canopy, 0x5688ae, offset, .14, 0, .026, .018, 17.22);
    }
    for (let row = -8; row <= 8; row++) {
      mesh(canopy, 0x5688ae, 0, .14, row * .96, 4.12, .018, .027);
    }
  }
}

function drawCharger(parent, { x, z }) {
  pavement(parent, 0x318e83, x, z, 2.65, 1.29);
  for (const side of [-1, 1]) {
    const offset = x + side * .66;
    mesh(parent, 0xe6f1ec, offset, .52, z - .35, .37, 1.02, .24);
    mesh(parent, 0x20786c, offset, .70, z - .214, .24, .31, .043);
    mesh(parent, 0x254453, offset + .22, .43, z - .23, .045, .4, .045);
  }
}

function sportsGround(parent) {
  pavement(parent, 0xd4e7df, 25.4, -11.85, 6.8, 3.65);
  pavement(parent, 0x4ba1c6, 25.4, -11.85, 6.24, 3.08);
  for (let lane = 1; lane < 5; lane++) pavement(parent, 0xe5f8ef, 25.4, -11.85 + (lane - 2.5) * .6, 5.93, .046);
  pavement(parent, 0x82b6bf, 47.0, -12.85, 8.25, 5.6);
  pavement(parent, 0x4e957f, 47.0, -12.85, 7.45, 4.8);
  for (const dz of [-2.05, 0, 2.05]) {
    pavement(parent, 0xe3eee0, 47.0, -12.85 + dz, 6.63, .045);
  }
  for (const dx of [-3.3, 0, 3.3]) {
    pavement(parent, 0xe3eee0, 47.0 + dx, -12.85, .045, 4.1);
  }
}

function fountain(parent, offsetX, offsetZ) {
  const fountainGroup = new T.Group();
  fountainGroup.position.set(offsetX, 0, offsetZ);
  parent.add(fountainGroup);
  parent = fountainGroup;
  for (const [color, y, r, h] of [[0xbfcfd4, .12, 2.19, .24], [0xe3e8e4, .32, 1.95, .22], [0x318eba, .44, 1.79, .07], [0xe6e4d3, .53, .53, .22]]) {
    mesh(parent, color, -2.7, y, 6.05, r, h, r, roundGeometry);
  }
  for (const [r, x] of [[.13, -2.7], [.07, -3.15], [.07, -2.25]]) {
    mesh(parent, 0xb4eafa, x, .97, 6.05, r, x === -2.7 ? 1.08 : .75, r, roundGeometry);
  }
}

function shrine(parent) {
  const x = -47;
  mesh(parent, 0x969b97, x, .15, -7.25, 2.3, .3, 2.24);
  for (const dx of [-.69, .69]) for (const dz of [-.55, .55]) {
    mesh(parent, 0xb72b3a, x + dx, .98, -7.25 + dz, .17, 1.47, .17);
  }
  mesh(parent, 0xb93931, x, .75, -7.41, .68, .91, .68);
  for (const side of [-1, 1]) {
    const roof = mesh(parent, 0xcf3b32, x + side * .53, 1.84, -7.25, 1.27, .18, 1.85);
    roof.rotation.z = -.27 * side;
    mesh(parent, 0xe3b568, x + side * 1.12, 1.74, -7.25, .15, .17, 1.90);
  }
  mesh(parent, 0xe2ab60, x, 2.035, -7.25, .18, .15, 1.90);
}

function greenhouse(parent, { x, z, w, d }) {
  pavement(parent, 0x88ac73, x, z, w + .38, d + .38);
  for (const offset of [-.95, 0, .95]) {
    mesh(parent, 0x748853, x, .25, z + offset, w - .48, .15, .55);
    for (let i = -3; i <= 3; i++) mesh(parent, 0x8db948, x + i * .63, .43, z + offset, .45, .22, .34, canopy);
  }
  for (const side of [-1, 1]) {
    const roof = mesh(parent, 0xe9f1eb, x, 1.85, z + side * d / 4, w + .1, .10, d * .55);
    roof.rotation.x = -side * .31;
    for (const dx of [-w / 2, 0, w / 2]) mesh(parent, 0x789995, x + dx, .71, z + side * d / 2, .09, 1.42, .09);
    mesh(parent, 0xa3beb6, x, 1.4, z + side * d / 2, w, .10, .10);
  }
  mesh(parent, 0x8baba4, x, 2.15, z, w + .15, .11, .12);
}

export function createCampus(onEnter, openShrine) {
  const dialog = document.getElementById("campus");
  const view = document.getElementById("campus-scroll");
  const stage = document.getElementById("campus-model");
  const close = document.getElementById("campus-close");
  const title = document.getElementById("campus-selection");

  function showDetail(label) {
    title.textContent = label;
  }

  function describePin(pin, label) {
    for (const event of ["focus", "pointerenter"]) pin.addEventListener(event, () => showDetail(label));
    for (const event of ["blur", "pointerleave"]) pin.addEventListener(event, () => {
      if (!pin.matches(":focus-visible, :hover")) showDetail("");
    });
  }

  const hitboxes = [];
  const ray = new T.Raycaster();
  let drawn = false;

  const width = 1740, height = 500;
  const viewHalfWidth = 60;
  const viewHalfHeight = viewHalfWidth * height / width;
  const camera = new T.OrthographicCamera(-viewHalfWidth, viewHalfWidth, viewHalfHeight, -viewHalfHeight, .1, 230);
  camera.position.set(5, 79, 51);
  camera.lookAt(0, 1, -1);
  camera.updateMatrixWorld();

  function render() {
    if (drawn) return;
    const scene = new T.Scene();
    scene.background = new T.Color(0xe2f1f4);
    const land = new T.Group();
    land.userData.staticRoom = true;
    scene.add(land);
    surface(land, 0x90aa91, siteBoundary, -.22);
    surface(land, 0xbcd5ad, siteBoundary, 0);
    pavement(land, 0xcdd8d8, 1.5, 1.65, 101, 1.55);
    pavement(land, 0xa8b5b8, 7.5, 11.82, 89.0, 1.06);
    pavement(land, 0x92a1a7, -45, 2.7, .98, 17.3, .68);
    pavement(land, 0xc9d6d6, -14.83, 1.65, 4.55, 4.55, Math.PI / 4);
    pavement(land, 0xe0e5df, -14.83, 1.65, 3.51, 3.51, Math.PI / 4);
    shrine(land);
    solarParking(land);
    sportsGround(land);
    greenhouse(land, gardenFootprint);
    for (const charger of chargers) drawCharger(land, charger);
    for (const [x, z] of [[-49,-7],[-45,-7.5],[-31,-7.9],[-25,-7],[-17,-7],[-7,-7], [2,-7],
      [12,-7.3],[18,-8.5],[37.5,-9],[51,-9.6],[-35,10.7],[-27,10.7],[-14.8,10.7],[-3,10.7],
      [3,10.5],[17,10.65],[31,11.1],[46,10.7],[51,9],[52,2.5]]) {
      tree(land, x, z, x % 2 ? 0x6e9d71 : 0x588965);
    }
    for (const [i, building] of buildings.entries()) {
      const footprint = buildingFootprints[building.letter];
      const { x, z, w, d } = footprint;
      const group = new T.Group();
      group.position.set(x, 0, z);
      land.add(group);
      const h = building.letter === "A" ? drawBuildingA(group) : drawBuilding(group, i, footprint);
      hitboxes.push(new T.Box3(new T.Vector3(x - w / 2, 0, z - d / 2),
        new T.Vector3(x + w / 2, h, z + d / 2)));
      if (i === 0) { fountain(group, 0, 0); fountain(group, -6.3, -8.8); }
      const marker = new T.Vector3(x, h + .25, z).project(camera);
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = "campus-pin";
      pin.textContent = building.letter;
      pin.setAttribute("aria-label", `เข้าตึก ${building.letter} ${building.name}`);
      pin.style.left = `${50 + marker.x * 50}%`;
      pin.style.top = `${50 - marker.y * 50}%`;
      describePin(pin, `ตึก ${building.letter} · ${building.name}`);
      pin.addEventListener("click", () => visit(i));
      stage.append(pin);

    }
    for (const { x, z, label } of [
      { x: parking.x, z: parking.z - 1.95, label: "ลานจอดรถโซลาร์เซลล์" }, ...chargers,
    ]) {
      const marker = new T.Vector3(x, label.startsWith("EV") ? 1.85 : 2.9, z).project(camera);
      const tag = document.createElement("span");
      tag.className = "campus-landmark";
      tag.textContent = label;
      tag.style.left = `${50 + marker.x * 50}%`;
      tag.style.top = `${50 - marker.y * 50}%`;
      stage.append(tag);
    }
    const shrinePin = document.createElement("button");
    shrinePin.type = "button";
    shrinePin.className = "shrine-pin";
    shrinePin.textContent = "ศาลเจ้า · ขอพร";
    const point = new T.Vector3(-47, 2.3, -7.25).project(camera);
    shrinePin.style.left = `${50 + point.x * 50}%`;
    shrinePin.style.top = `${50 - point.y * 50}%`;
    describePin(shrinePin, "ศาลเจ้า MSC");
    shrinePin.onclick = openShrine;
    stage.append(shrinePin);
    const courtPin = document.createElement("button");
    courtPin.type = "button";
    courtPin.className = "campus-pin court-pin";
    courtPin.textContent = "🏀";
    courtPin.setAttribute("aria-label", "เข้าสนามบาส");
    const court = new T.Vector3(47, 1.2, -12.85).project(camera);
    courtPin.style.left = `${50 + court.x * 50}%`;
    courtPin.style.top = `${50 - court.y * 50}%`;
    describePin(courtPin, "สนามบาส MSC");
    courtPin.onclick = visitCourt;
    stage.append(courtPin);
    const poolPin = document.createElement("button");
    poolPin.type = "button";
    poolPin.className = "campus-pin";
    poolPin.textContent = "🏊";
    poolPin.setAttribute("aria-label", "เข้าสระว่ายน้ำ");
    const pool = new T.Vector3(poolFootprint.x, .2, poolFootprint.z).project(camera);
    poolPin.style.left = `${50 + pool.x * 50}%`;
    poolPin.style.top = `${50 - pool.y * 50}%`;
    describePin(poolPin, "สระว่ายน้ำ · แข่งพร้อมกัน 5 คน");
    poolPin.onclick = visitPool;
    stage.append(poolPin);
    const gardenPin = document.createElement("button");
    gardenPin.type = "button";
    gardenPin.className = "campus-pin garden-pin";
    gardenPin.textContent = "🌱";
    gardenPin.setAttribute("aria-label", "MSC สวนหลังบ้าน");
    const garden = new T.Vector3(gardenFootprint.x, 2.0, gardenFootprint.z).project(camera);
    gardenPin.style.left = `${50 + garden.x * 50}%`;
    gardenPin.style.top = `${50 - garden.y * 50}%`;
    describePin(gardenPin, "MSC สวนหลังบ้าน · โรงเรือนปลูกผัก");
    gardenPin.onclick = visitGarden;
    stage.append(gardenPin);
    const renderer = createSoftwareRenderer();
    renderer.setSize(width, height);
    renderer.domElement.setAttribute("aria-hidden", "true");
    stage.prepend(renderer.domElement);
    renderer.domElement.addEventListener("click", (event) => {
      const rect = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new T.Vector2((event.clientX - rect.left) * 2 / rect.width - 1,
        1 - (event.clientY - rect.top) * 2 / rect.height), camera);
      const hit = new T.Vector3();
      let target = -1;
      let nearest = Infinity;
      for (const [index, box] of hitboxes.entries()) {
        if (!ray.ray.intersectBox(box, hit)) continue;
        const distance = ray.ray.origin.distanceToSquared(hit);
        if (distance < nearest) {
          nearest = distance;
          target = index;
        }
      }
      if (target !== -1) visit(target);
      else if (ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0), hit)) {
        const { x, z, w, d } = gardenFootprint;
        if (Math.abs(hit.x - x) < w / 2 && Math.abs(hit.z - z) < d / 2) visitGarden();
        else if (Math.abs(hit.x - poolFootprint.x) < poolFootprint.w / 2 && Math.abs(hit.z - poolFootprint.z) < poolFootprint.d / 2) visitPool();
        else if (Math.abs(hit.x - 47) < 4.125 && Math.abs(hit.z + 12.85) < 2.8) visitCourt();
      }
    });
    renderer.render(scene, camera);
    drawn = true;
  }

  function visitCourt() {
    dialog.close();
    onEnter({ room: "basketball" });
  }
  function visitPool() {
    dialog.close();
    onEnter({ room: "pool" });
  }
  function visitGarden() {
    dialog.close();
    onEnter({ room: "garden" });
  }
  function visit(target) {
    dialog.close();
    onEnter(buildings[target]);
  }
  dialog.addEventListener("cancel", (event) => { if (close.hidden) event.preventDefault(); });
  return {
    dialog,
    open(initial = false) {
      close.hidden = initial;
      dialog.showModal();
      render();
      showDetail("");
      if (initial) view.scrollLeft = 0;
    },
  };
}
