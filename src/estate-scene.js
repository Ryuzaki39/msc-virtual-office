import { animateAvatar, makeAvatar } from "./rooms.js";
import { findRoute } from "./navigation.js";
import { furnitureColor, gardenBeds } from "./estate-data.js";
import * as T from "three";
import { createSoftwareRenderer } from "./software-renderer.js";
import { crops, deskHeight, furnishings, officePosition, rotateOffset, wallColors } from "./estate-data.js";

const cube = new T.BoxGeometry(1, 1, 1);
const ball = new T.SphereGeometry(1, 10, 8);
const pot = new T.CylinderGeometry(1, .76, 1, 10);
const materials = new Map();
function object(parent, geometry, color, x, y, z, width, height, depth) {
  if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({ color }));
  const mesh = new T.Mesh(geometry, materials.get(color));
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, depth);
  parent.add(mesh);
  return mesh;
}
function block(parent, color, x, y, z, width, height, depth) {
  return object(parent, cube, color, x, y, z, width, height, depth);
}

function floor(stage, color) {
  const base = block(stage, 0x4d6580, 0, -.28, 0, 10.25, .46, 7.45);
  base.userData.ground = true;
  block(stage, color, 0, -.06, 0, 10.15, .23, 7.36).userData.ground = true;
}

function plant(stage, color, x, y, z, scale = 1) {
  for (let i = 0; i < 4; i++) {
    const leaf = object(stage, ball, i % 2 ? color : 0x3f8353, x + Math.cos(i * 1.57) * .12 * scale,
      y + .14 * scale, z + Math.sin(i * 1.57) * .12 * scale, .115 * scale, .18 * scale, .12 * scale);
    leaf.rotation.z = Math.cos(i * 1.57) * .53;
  }
}

function garden(stage, state, ready) {
  floor(stage, 0x8cbc70);
  for (const x of [-4.85, -2.42, 0, 2.42, 4.85]) {
    block(stage, 0xa9beb9, x, .91, -3.38, .085, 1.75, .085);
    const rib = block(stage, 0xb8ccc5, x, 2, -2.55, .065, .085, 1.82);
    rib.rotation.x = .28;
  }
  for (const [y, z] of [[.2, -3.38], [1.74, -3.38], [2.25, -1.73]]) {
    block(stage, 0xcde0d8, 0, y, z, 9.78, .10, .09);
  }
  const roof = block(stage, 0xe8f0e9, 0, 2.04, -2.52, 9.8, .036, 1.73);
  roof.material = new T.MeshStandardMaterial({ color: 0xd6e9e0, transparent: true, opacity: .40 });
  roof.rotation.x = .28;
  const aisles = state.plots.length > 4 ? [-1.085, 1.085] : [0];
  block(stage, 0xd9c795, 0, .075, 0, .65, .035, 7.25).userData.ground = true;
  for (const z of aisles) block(stage, 0xd9c795, 0, .075, z, 9.55, .034, .58).userData.ground = true;
  const beds = gardenBeds(state.plots.length);
  for (const [i, {x,z,width,depth}] of beds.entries()) {
    block(stage, 0xae7850, x, .17, z, width, .31, depth);
    block(stage, 0x714a36, x, .321, z, width-.18, .035, depth-.16);
    for (const dz of [-.33, 0, .33]) block(stage, 0x916044, x, .344, z + dz*depth, width-.28, .028, .13);
    const plot = state.plots[i];
    if (!plot) continue;
    for (const dx of [-width*.26, 0, width*.26]) for (const dz of [-depth*.24, depth*.24]) {
      const size = ready[i] ? 1.4 : .53;
      plant(stage, 0x83b735, x + dx, .36, z + dz, size);
      if (ready[i]) object(stage, ball, crops[plot.item].color, x + dx + .07, .53, z + dz + .13, .15, .15, .15);
    }
  }
  for (const x of [-4.55, 4.55]) {
    block(stage, 0x936b4d, x, .22, -2.66, .13, .48, .13);
    object(stage, ball, 0x5b963e, x, .66, -2.66, .40, .53, .4);
  }
}

function walls(stage, color) {
  block(stage, color, 0, 1.18, -3.62, 10.13, 2.35, .18);
  block(stage, color, -5.02, 1.18, -.03, .18, 2.35, 7.3);
  block(stage, 0xf3f4e8, 0, .19, -3.50, 10, .22, .08);
  block(stage, 0xf3f4e8, -4.90, .19, 0, .08, .22, 7.2);
}

function table(stage, wood, x, z, width, depth) {
  block(stage, wood, x, .94, z, width, .14, depth);
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
    block(stage, 0x586a80, x + dx * (width / 2 - .2), .48, z + dz * (depth / 2 - .16), .12, .88, .12);
  }
}

function drawFurniture(furniture, id, item, color) {
  if (id === "desk") table(furniture, color, 0, 0, item.width, item.depth);
  if (id === "chair") {
    block(furniture, color, 0, .59, 0, .88, .18, .93);
    block(furniture, color, 0, 1.02, .44, .88, .76, .15);
    block(furniture, 0x3f4c61, 0, .30, 0, .14, .47, .14);
    block(furniture, 0x3f4c61, 0, .10, 0, .75, .09, .20);
  }
  if (id === "computer") {
    block(furniture, color, 0, .60, 0, 1.56, .84, .13);
    block(furniture, 0x80cce8, 0, .60, .069, 1.42, .70, .017);
    block(furniture, color, 0, .125, 0, .18, .23, .24);
  }
  if (id === "keyboard") {
    block(furniture, color, 0, .084, 0, 1.25, .073, .40);
    for (let i = 0; i < 6; i++) block(furniture, 0x91b5ca, -.50 + i * .20, .126, 0, .11, .014, .27);
  }
  if (id === "phone") {
    block(furniture, color, 0, .109, 0, .58, .12, .43);
    block(furniture, 0x233c58, 0, .197, -.09, .53, .093, .14);
  }
  if (id === "lamp") {
    object(furniture, pot, 0xc38a44, 0, .09, 0, .21, .08, .21);
    block(furniture, 0xc38a44, 0, .38, 0, .065, .63, .065);
    object(furniture, pot, color, 0, .67, 0, .22, .26, .22).rotation.x = Math.PI;
  }
}

const mockups = new Map();
export function furnitureMockup(id, option) {
  const key = id + ":" + option;
  if (mockups.has(key)) return mockups.get(key);
  const item = furnishings[id];
  const scene = new T.Scene();
  scene.background = new T.Color(0xe9f3f8);
  const group = new T.Group();
  group.userData.staticRoom = true;
  scene.add(group);
  drawFurniture(group, id, item, furnitureColor(id, option));
  const bounds = new T.Box3().setFromObject(group);
  const center = bounds.getCenter(new T.Vector3());
  const size = bounds.getSize(new T.Vector3());
  const scale = Math.max(size.x * .53, size.y * .60, size.z * .58) + .065;
  const camera = new T.OrthographicCamera(-scale*1.5, scale*1.5, scale, -scale, .1, 30);
  camera.position.copy(center).add(new T.Vector3(4, 3.6, 5.8));
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const renderer = createSoftwareRenderer();
  renderer.setSize(240, 160);
  renderer.render(scene, camera);
  const image = renderer.domElement.toDataURL("image/png");
  mockups.set(key, image);
  return image;
}

function office(stage, state, selectedItem, furnitureTargets) {
  floor(stage, 0xbd9b7e);
  walls(stage, wallColors[state.wall].color);
  for (let z = -3; z < 3.7; z += .62) block(stage, 0xad8d72, 0, .061, z, 9.9, .01, .026).userData.ground = true;

  const desk = officePosition(state, "desk");
  for (const [id, item] of Object.entries(furnishings)) {
    if (!state.equipped[id]) continue;
    const { x, z, surface, turns = 0 } = officePosition(state, id);
    const onDesk = surface === "desk";
    const furniture = new T.Group();
    const offset = onDesk ? rotateOffset(x, z, desk.turns) : { x, z };
    furniture.position.set(onDesk ? desk.x + offset.x : x, onDesk ? deskHeight : 0, onDesk ? desk.z + offset.z : z);
    furniture.rotation.y = (turns + (onDesk ? desk.turns ?? 0 : 0)) * Math.PI / 2;
    stage.add(furniture);
    if (id === selectedItem) {
      const { width, depth } = item;
      const y = .077;
      for (const side of [-1, 1]) {
        block(furniture, 0x12a3c9, 0, y, side * (depth / 2 + .055), width + .16, .026, .045).userData.ground = !onDesk;
        block(furniture, 0x12a3c9, side * (width / 2 + .055), y, 0, .045, .026, depth + .12).userData.ground = !onDesk;
      }
    }
    const firstFurnitureMesh = furniture.children.length;
    drawFurniture(furniture, id, item, furnitureColor(id, state.colors[id]));
    for (const mesh of furniture.children.slice(firstFurnitureMesh)) {
      mesh.userData.furniture = id;
      furnitureTargets.push(mesh);
    }
  }
}

function warehouse(stage) {
  floor(stage, 0xb9c6d1);
  walls(stage, 0x5f86a8);
  block(stage, 0x325776, 3.38, 1.04, -3.51, 2.30, 1.93, .10);
  for (let y = .44; y < 1.95; y += .24) block(stage, 0x9bb3c6, 3.38, y, -3.44, 2.2, .045, .09);
  for (const x of [-3.3, -.48, 2.30]) {
    for (const dx of [-1.04, 1.04]) block(stage, 0x3e6582, x + dx, 1.19, -1.68, .11, 2.31, 1.04);
    for (const y of [.29, .94, 1.59]) {
      block(stage, 0xb28f5c, x, y, -1.68, 2.06, .08, .96);
      for (const dx of [-.61, 0, .57]) {
        block(stage, 0xd9b382, x + dx, y + .21, -1.65, .49, .32, .63);
        block(stage, 0xeed7b0, x + dx, y + .31, -1.326, .16, .08, .013);
      }
    }
  }
  const fruit = [
    { color: 0xc44c42, height: .18 },
    { color: 0xf39439, height: .18 },
    { color: 0xaac64f, height: .23 },
  ];
  for (const [i, { color, height }] of fruit.entries()) {
    const x = -2.68 + 2.48 * i;
    const z = 1.48;
    block(stage, 0xa77448, x, .18, z, 1.85, .16, 1.22);
    for (const side of [-1, 1]) {
      for (const y of [.30, .40, .51]) {
        block(stage, 0xc89559, x, y, z + side * .58, 1.89, .08, .07);
        block(stage, 0xd6a566, x + side * .92, y, z, .08, .08, 1.18);
      }
      for (const corner of [-1, 1]) block(stage, 0x92653e, x + side * .91, .36, z + corner * .56, .12, .48, .12);
    }
    for (const dx of [-.55, 0, .55]) for (const dz of [-.25, .25]) {
      object(stage, ball, color, x + dx, .48, z + dz, .21, height, .21);
      if (i !== 1) block(stage, 0x557748, x + dx, .49 + height, z + dz, .04, .085, .04);
    }
    for (const dx of [-.27, .27]) object(stage, ball, color, x + dx, .70, z, .21, height, .21);
  }
}

export function createEstateScene(container) {
  const renderer = createSoftwareRenderer();
  renderer.setSize(720, 310);
  renderer.domElement.setAttribute("aria-hidden", "true");
  container.replaceChildren(renderer.domElement);
  const camera = new T.OrthographicCamera(-10.55, 10.55, 4.54, -4.54, .1, 70);
  camera.position.set(10, 12, 15);
  camera.lookAt(0, .43, 0);
  camera.updateMatrixWorld();
  let frame, walking, gardenScene, gardenAvatar, blockers;
  const gardenPosition = { x: 0, z: 3.28 };
  let furnitureTargets = [];
  function draw(view, state, ready, movingItem) {
    const scene = new T.Scene();
    scene.background = new T.Color(view === "garden" ? 0xe8f3df : 0xe2edf7);
    const stage = new T.Group();
    stage.userData.staticRoom = true;
    scene.add(stage);
    cancelAnimationFrame(walking);
    gardenScene = gardenAvatar = null;
    if (view === "garden") {
      garden(stage, state, ready);
      blockers = gardenBeds(state.plots.length).map(({x,z,width:w,depth:d}) => ({x,z,w,d}));
      gardenAvatar = makeAvatar();
      gardenAvatar.body.position.set(gardenPosition.x, 0, gardenPosition.z);
      gardenScene = scene;
      scene.add(gardenAvatar.body);
    }
    furnitureTargets = [];
    if (view === "office") office(stage, state, movingItem, furnitureTargets);
    scene.updateMatrixWorld(true);
    if (view === "warehouse") warehouse(stage);
    clearTimeout(frame);
    frame = setTimeout(() => renderer.render(scene, camera), 36);
  }
  const ray = new T.Raycaster();
  function aim(event) {
    const bounds = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(
      (event.clientX - bounds.left) * 2 / bounds.width - 1,
      1 - (event.clientY - bounds.top) * 2 / bounds.height,
    ), camera);
  }
  function pickFurniture(event) {
    aim(event);
    return ray.intersectObjects(furnitureTargets, false)[0]?.object.userData.furniture;
  }
  function pointAt(event, height) {
    aim(event);
    const plane = new T.Plane(new T.Vector3(0, 1, 0), -height);
    return ray.ray.intersectPlane(plane, new T.Vector3());
  }
  function walkGarden(point) {
    if (!gardenScene) return;
    cancelAnimationFrame(walking);
    const route = findRoute({width:10,depth:7.3}, blockers, gardenPosition, {
      x: T.MathUtils.clamp(point.x,-4.65,4.65), z:T.MathUtils.clamp(point.z,-3.3,3.3),
    });
    let previous, angle = 0;
    function walk(now) {
      const target = route[0];
      if (!target || !gardenScene) {
        if (gardenScene) {
          animateAvatar(gardenAvatar, now/1000, 0, "", angle);
          renderer.render(gardenScene,camera);
        }
        return;
      }
      const dx=target.x-gardenPosition.x, dz=target.z-gardenPosition.z;
      const distance=Math.hypot(dx,dz), step=Math.min(distance, Math.min(.045,(now-(previous??now))/1000)*2.4);
      previous=now;
      if (distance <= step) route.shift();
      if (distance > .001) {
        gardenPosition.x += dx*step/distance;
        gardenPosition.z += dz*step/distance;
        angle = Math.atan2(dx,dz);
      }
      gardenAvatar.body.position.set(gardenPosition.x,0,gardenPosition.z);
      animateAvatar(gardenAvatar, now/1000, 2.4, "", angle);
      renderer.render(gardenScene,camera);
      walking=requestAnimationFrame(walk);
    }
    walking=requestAnimationFrame(walk);
  }
  return { draw, pointAt, pickFurniture, walkGarden, gardenPosition, canvas: renderer.domElement };
}
