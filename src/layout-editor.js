import * as T from "three";
import { createSoftwareRenderer } from "./software-renderer.js";
import { animateGlassDoors, animateWaterFlow, buildRoomLayout } from "./rooms.js";
import { rooms } from "./room-data.js";
import { layoutCatalog, layoutColor, layoutFootprint, layoutPosition, layoutPositionIssue, maxLayoutItems, mockupParts, snapLayoutItem, validLayout } from "./layout-data.js";
import { prepareLayoutCopy, validateOfficeLayout } from "./layout-validation.js";

const el = id => document.getElementById(id);
const selector = el("room-select");
const initialRoom = new URLSearchParams(location.search).get("room");
let room = Object.hasOwn(rooms, initialRoom) ? initialRoom : "office";
for (const [id, space] of Object.entries(rooms)) selector.add(new Option(space.name, id));
selector.value = room;
const labels = { owner: "ผู้ดูแลหลัก", editor: "ผู้จัดผัง", publisher: "ผู้เผยแพร่" };
const dateFormat = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short",
});
const stage = el("scene");
const scene = new T.Scene();
scene.background = new T.Color(0xd6e6f5);
const renderer = createSoftwareRenderer();
const canvas = renderer.domElement;
canvas.setAttribute("aria-label", "ผังห้อง ใช้ลูกศรเพื่อขยับ และ R เพื่อหมุน");
canvas.setAttribute("aria-describedby", "mode");
canvas.tabIndex = 0;
stage.append(canvas);
const camera = new T.OrthographicCamera(-19, 19, 15, -15, .1, 140);
camera.position.set(13, 24, 27).normalize().multiplyScalar(38);
camera.lookAt(0, .45, 0);
const ray = new T.Raycaster();
const plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
const pointer = new T.Vector2();
let office;
let model;
let items = [];
let copiedLayout;
let doorPreview;
let lastFrame = 0;
let selectedId;
let mode;
let dirty = false;
let busy = false;
let drag;
let movePantry = false;
const undoStack = [];
const directions = {
  left: [-.5, 0], right: [.5, 0], up: [0, -.5], down: [0, .5],
};
const moves = [...document.querySelectorAll("[data-move]")];
const selectedItem = () => items.find(item => item.id === selectedId);


const pantryTypes = new Set(["coffee", "counter", "sink", "fridge"]);
const pantryFixture = /^fixture-(?:coffee$|popcorn$|(?:counter|sink|fridge)-)/;
const pantryRug = /^fixture-rug-(?:pantry|compact-pantry|cowork-pantry)$/;
const isPantryItem = item => item && (pantryTypes.has(item.type) || pantryFixture.test(item.id) || pantryRug.test(item.id));
const nearbyPantry = anchor => items.filter(item => isPantryItem(item) &&
  Math.hypot(item.x - anchor.x, item.z - anchor.z) < 6.6);

function status(text, error = false) {
  el("status").textContent = text;
  el("status").classList.toggle("error", error);
}

async function request(data) {
  const response = await fetch("/api/admin/layout?room=" + encodeURIComponent(room), data ? { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : {});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "บันทึกไม่สำเร็จ");
  return result;
}

function draw() {
  if (!office) return;
  const width = stage.clientWidth, height = stage.clientHeight;
  if (!width || !height) return;
  const aspect = width / height;
  const vertical = Math.max(rooms[room].depth * .63, rooms[room].width * .66 / aspect);
  Object.assign(camera, { left: -vertical * aspect, right: vertical * aspect, top: vertical, bottom: -vertical });
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height);
}
new ResizeObserver(draw).observe(stage);
renderer.setAnimationLoop(now => {
  const delta = Math.min((now - lastFrame) / 1000, .15);
  lastFrame = now;
  if (!office) return;
  animateWaterFlow(office.water, now / 1000);
  const door = doorPreview?.until > now && office.glassDoors.find(entry => entry.id === doorPreview.id);
  if (office.glassDoors.length) animateGlassDoors(office.glassDoors, delta, door || null);
  renderer.render(scene, camera);
});

function rebuild() {
  if (office) {
    scene.remove(office.group);
    const tinted = new Set();
    office.group.traverse(object => {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) if (material?.userData.layoutTint) tinted.add(material);
      if (object.material?.map?.isCanvasTexture) {
        object.material.map.dispose();
        object.material.dispose();
        object.geometry.dispose();
      }
    });
    for (const material of tinted) material.dispose();
  }
  office = buildRoomLayout(room, items);
  scene.add(office.group);
  draw();
  positionOutline(selectedItem());
}

function controls() {
  if (!model) return;
  const selected = selectedItem();
  const editing = busy || Boolean(drag?.moving);
  for (const key of ["save", "load", "add", "validate", "preview", "publish", "catalog"]) el(key).disabled = editing;
  selector.disabled = editing;
  el("publish").disabled = editing || dirty || !model.draft.revision;
  el("publish").hidden = model.identity.role === "editor";
  el("cancel").hidden = !mode;
  canvas.toggleAttribute("data-placing", Boolean(mode));
  canvas.toggleAttribute("data-dragging", Boolean(drag?.moving));
  el("mode").textContent = mode ? "เลือกจุดบนพื้นเพื่อวาง " + layoutCatalog[mode.type].label
    : "วัตถุจัดแนวอัตโนมัติ · กรอบเขียววางได้ กรอบแดงวางไม่ได้";
  el("selected-name").textContent = selected ? (selected.label ?? layoutCatalog[selected.type].label) + " · " + selected.turn * 90 + "°" : "เลือกวัตถุในห้อง";
  for (const button of [...moves, el("rotate"), el("remove")]) button.disabled = editing || !selected;
  const pantry = el("move-pantry");
  pantry.hidden = !isPantryItem(selected) || nearbyPantry(selected).length < 2;
  pantry.disabled = editing;
  pantry.setAttribute("aria-pressed", String(!pantry.hidden && movePantry));
  el("rotate").disabled ||= !pantry.hidden && movePantry;
  el("rename-sign").hidden = selected?.type !== "roomSign";
  el("rename-sign").disabled = editing;
  el("object-color-tools").hidden = !selected || Boolean(mode);
  el("object-color").value = selected?.color ?? "#397db8";
  el("object-color").disabled = el("apply-color").disabled = editing;
  el("reset-color").disabled = editing || !selected?.color;
  el("undo").disabled = editing || !undoStack.length;
  el("copy-layout").disabled = editing;
  el("paste-layout").disabled = editing || !copiedLayout || copiedLayout.room === room;
  el("detach-rug").hidden = selected?.type !== "desk" || room === "buildingDFloor2";
  el("detach-rug").disabled = editing || items.length >= maxLayoutItems;
  el("test-glass-door").hidden = selected?.type !== "glassDoor";
  el("test-glass-door").disabled = editing;
  el("split-mockup").hidden = !mockupParts(selected).length;
  el("split-mockup").disabled = editing;
  el("revision").textContent = `ผังที่เผยแพร่ v${model.live.version} · ร่าง ${model.draft.revision}` +
    (dirty ? " · ยังไม่บันทึก" : model.draft.actor ? " · แก้ไขล่าสุดโดย " + model.draft.actor + " · " + dateFormat.format(model.draft.updatedAt) : "");
  const list = el("items");
  list.replaceChildren(...items.map(item => {
    const option = button(item.label ?? layoutCatalog[item.type].label, () => {
      select(item.id);
      canvas.focus({ preventScroll: true });
    });
    option.setAttribute("aria-pressed", String(item.id === selectedId));
    option.disabled = editing;
    return option;
  }));
  list.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", container: "nearest" });
}

const outline = new T.Group();
const edge = new T.BoxGeometry(1, 1, 1);
const edgeMaterial = new T.MeshBasicMaterial({ color: 0x0874e3 });
for (let i = 0; i < 4; i++) outline.add(new T.Mesh(edge, edgeMaterial));
scene.add(outline);

function positionOutline(item, color = 0x0874e3) {
  outline.visible = Boolean(item);
  if (!item) return;
  edgeMaterial.color.setHex(color);
  const { x, z, w, d } = layoutFootprint(item);
  outline.position.set(x, .055, z);
  outline.children.forEach((mesh, i) => {
    const sign = i % 2 ? 1 : -1;
    if (i < 2) {
      mesh.position.set(0, 0, sign * d / 2);
      mesh.scale.set(w + .09, .055, .09);
    } else {
      mesh.position.set(sign * w / 2, 0, 0);
      mesh.scale.set(.09, .055, d);
    }
  });
}

function select(id) {
  selectedId = id;
  if (!isPantryItem(selectedItem())) movePantry = false;
  mode = null;
  positionOutline(selectedItem());
  controls();
}

function change(next, id = selectedId) {
  undoStack.push({ items, selectedId, dirty });
  if (undoStack.length > 50) undoStack.shift();
  items = next;
  selectedId = id;
  dirty = true;
  mode = null;
  rebuild();
  controls();
  const issue = validateOfficeLayout(items, room);
  status(issue || "ปรับตำแหน่งแล้ว · บันทึกร่างเมื่อพร้อม", Boolean(issue));
  return issue;
}

let lastValidation;
function currentIssue() {
  if (lastValidation?.items !== items || lastValidation.room !== room) {
    lastValidation = { items, room, issue: validateOfficeLayout(items, room) };
  }
  return lastValidation.issue;
}
const withItem = item => items.some(other => other.id === item.id)
  ? items.map(other => other.id === item.id ? item : other)
  : [...items, item];
function proposedPlacement(item) {
  const anchor = selectedItem();
  if (!movePantry || !isPantryItem(anchor) || anchor.id !== item.id || item.turn !== anchor.turn) {
    return { layout: withItem(item), moved: [item] };
  }
  const members = new Set(nearbyPantry(anchor).map(member => member.id));
  const dx = item.x - anchor.x, dz = item.z - anchor.z;
  const layout = items.map(member => members.has(member.id)
    ? { ...member, x: member.x + dx, z: member.z + dz } : member);
  return { layout, moved: layout.filter(member => members.has(member.id)) };
}
let placementCheck;

function checkPlacement(item) {
  const key = [item.id, item.x, item.z, item.turn, item.text, movePantry].join("/");
  if (placementCheck?.items === items && placementCheck.key === key) return placementCheck.issue;
  const { layout, moved } = proposedPlacement(item);
  let issue = "";
  for (const member of moved) {
    issue = layoutPositionIssue(member, layout, office.fixed, rooms[room]);
    if (issue) break;
  }
  if (!issue) {
    const proposedIssue = validateOfficeLayout(layout, room);
    if (proposedIssue && proposedIssue !== currentIssue()) issue = proposedIssue;
  }
  placementCheck = { items, key, issue };
  return issue;
}

function previewPlacement(item) {
  const issue = checkPlacement(item);
  positionOutline(item, issue ? 0xc63449 : 0x198754);
  return issue;
}

function placeItem(item) {
  const issue = checkPlacement(item);
  if (issue) {
    status("วางตรงนี้ไม่ได้ · " + issue, true);
    return false;
  }
  change(proposedPlacement(item).layout, item.id);
  return true;
}

function nudge([dx, dz]) {
  const item = selectedItem();
  if (!item || busy || drag || mode) return;
  placeItem(snapLayoutItem({ ...item, x: item.x + dx, z: item.z + dz }, items, [dx ? "x" : "z"], false));
}

function rotate() {
  const item = selectedItem();
  if (item && !busy && !drag && !mode && !(movePantry && isPantryItem(item))) {
    placeItem(snapLayoutItem({ ...item, turn: (item.turn + 1) % 4 }, items));
  }
}

function button(label, action) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.addEventListener("click", action);
  return element;
}

async function refresh({ replace = true } = {}) {
  const latest = await request();
  if (!replace && dirty) latest.draft = model.draft;
  model = latest;
  if (replace) {
    items = structuredClone(model.draft.items);
    dirty = false;
    undoStack.length = 0;
    rebuild();
    select(selectedId);
  }
  el("identity").textContent = model.identity.username + " · " + labels[model.identity.role];
  el("panel").hidden = false;
  controls();
  draw();
  const history = [...model.history, { id: 0, actor: "MSC", action: "base" }];
  el("history").replaceChildren(...history.map(row => {
    const li = document.createElement("li");
    const description = row.action === "base" ? "ผังเริ่มต้น" : row.action === "restore" ? "ย้อนจาก v" + row.source_version : "เผยแพร่";
    li.textContent = `v${row.id} · ${description}${row.created_at ? " · " + row.actor + " · " + dateFormat.format(row.created_at) : ""}`;
    if (row.draft_actor && row.draft_actor !== row.actor) li.append(" · จัดผังโดย " + row.draft_actor);
    if (model.identity.role !== "editor" && row.id !== model.live.version) {
      li.append(button("ใช้เวอร์ชันนี้", () => {
        if (!confirm("เผยแพร่ผัง v" + row.id + " ให้ผู้เล่นใช้งานหรือไม่?")) return;
        void act(async () => {
          const change = await request({ action: "restore", source: row.id, liveVersion: model.live.version });
          await refresh({ replace: !dirty });
          status("ย้อนผังสำเร็จ · เวอร์ชัน " + change.version);
        });
      }));
    }
    return li;
  }));
  el("account-panel").hidden = !model.accounts;
  el("accounts").replaceChildren(...(model.accounts ?? []).map(account => {
    const li = document.createElement("li");
    li.textContent = account.username + " · " + labels[account.role] + (account.enabled ? "" : " · ปิดใช้งาน");
    li.append(button(account.enabled ? "ปิดใช้งาน" : "เปิดใช้งาน", () => void act(async () => {
      await request({ action: "accountStatus", username: account.username, enabled: !account.enabled });
      await refresh({ replace: !dirty });
      status("อัปเดตบัญชีแล้ว");
    })));
    return li;
  }));
}

async function act(work) {
  if (busy) return;
  busy = true;
  controls();
  try { await work(); }
  catch (error) { status(error.message, true); }
  finally { busy = false; controls(); }
}

async function save() {
  if (!validLayout(items)) throw new Error("ตรวจพิกัดและจำนวนวัตถุ");
  await request({ action: "save", items: items.map(({ id, type, x, z, turn, sourceRoom, text, color }) => ({ id, type, x, z, turn, sourceRoom, text, color })), revision: model.draft.revision });
  await refresh();
  status("บันทึกร่างแล้ว");
}

selector.addEventListener("change", () => {
  if (dirty && !confirm("เปลี่ยนห้องและทิ้งการแก้ไขที่ยังไม่ได้บันทึกหรือไม่?")) {
    selector.value = room;
    return;
  }
  const previous = room;
  void act(async () => {
    room = selector.value;
    try {
      await refresh();
      history.replaceState(null, "", "/layout-admin?room=" + encodeURIComponent(room));
      status("โหลดผัง " + rooms[room].name + " แล้ว");
    } catch (error) {
      room = selector.value = previous;
      throw error;
    }
  });
});
for (const [type, entry] of Object.entries(layoutCatalog)) {
  if (["fixture", "meeting", "meetingSmall"].includes(type)) continue;
  const option = document.createElement("option"); option.value = type; option.textContent = entry.label; el("catalog").append(option);
}
el("copy-layout").addEventListener("click", () => {
  copiedLayout = { room, items: structuredClone(items) };
  controls();
  status("คัดลอกผังแล้ว · เลือกห้องปลายทางเพื่อวางผัง");
});
el("paste-layout").addEventListener("click", () => {
  if (!copiedLayout || copiedLayout.room === room) return;
  const copy = prepareLayoutCopy(copiedLayout.room, copiedLayout.items, room);
  if (!copy.items) return status("ผังมีจำนวนวัตถุเกินที่ห้องรองรับ", true);
  const issue = change(copy.items, null);
  const walls = copy.adjustedWalls ? " · ใช้ผนังรอบห้องตามตำแหน่งประตูของห้องนี้" : "";
  const moved = copy.moved.length ? " · ขยับ " + copy.moved.length + " ชิ้นให้พ้นทางเข้า" : "";
  status("วางผังทับในร่างแล้ว" + walls + moved + (issue ? " · ก่อนเผยแพร่ให้แก้ " + issue : ""), Boolean(issue));
});
el("test-glass-door").addEventListener("click", () => {
  if (selectedItem()?.type === "glassDoor") doorPreview = { id: selectedId, until: performance.now() + 1800 };
});
function recolorSelection(color) {
  const item = selectedItem();
  if (!item || item.color === color || (color !== undefined && !layoutColor.test(color))) return;
  const issue = change(withItem({ ...item, color }));
  if (!issue) status(color ? "เปลี่ยนสีวัตถุแล้ว" : "คืนสีเดิมแล้ว");
}

el("apply-color").addEventListener("click", () => recolorSelection(el("object-color").value));
el("reset-color").addEventListener("click", () => recolorSelection(undefined));
el("rename-sign").addEventListener("click", () => {
  const item = selectedItem();
  if (item?.type !== "roomSign") return;
  const title = prompt("ข้อความบนป้ายชื่อห้อง (ไม่เกิน 96 ตัวอักษร)", item.text ?? "ชื่อห้อง");
  if (title?.trim()) placeItem({ ...item, text: title.trim().slice(0, 96) });
});
el("move-pantry").addEventListener("click", () => {
  movePantry = !movePantry;
  controls();
  status(movePantry ? "ลากหรือกดลูกศรเพื่อย้าย Pantry ทั้งชุด" : "ย้ายวัตถุทีละชิ้น");
});
el("split-mockup").addEventListener("click", () => {
  const item = selectedItem();
  const pieces = mockupParts(item);
  if (!pieces.length) return;
  if (items.length - 1 + pieces.length > maxLayoutItems) {
    return status("แยก Mockup ไม่ได้ เพราะวัตถุจะเกิน " + maxLayoutItems + " ชิ้น", true);
  }
  const index = items.indexOf(item);
  const parts = pieces.map(piece => ({ ...piece, id: crypto.randomUUID() }));
  const next = [...items.slice(0, index), ...parts, ...items.slice(index + 1)];
  const issue = validateOfficeLayout(next, room);
  if (issue && issue !== currentIssue()) return status("แยก Mockup ไม่ได้ · " + issue, true);
  const selectedPart = parts.find(part => ["clinicBed", "nurseryCrib", "studioCamera"].includes(part.type));
  change(next, (selectedPart ?? parts[0]).id);
  if (!issue) status("แยก Mockup แล้ว · เลือกแต่ละชิ้นเพื่อย้าย หมุน หรือลบ");
});
el("detach-rug").addEventListener("click", () => {
  const item = selectedItem();
  if (item?.type !== "desk" || items.length >= maxLayoutItems) return;
  const point = layoutPosition({ x: 0, z: .46 }, item);
  const rug = { id: crypto.randomUUID(), type: "rugDesk", ...point, turn: item.turn, color: item.color };
  const next = [...withItem({ ...item, type: "deskBare" }), rug];
  const issue = validateOfficeLayout(next, room);
  if (issue) return status("แยกพรมไม่ได้ · " + issue, true);
  change(next, rug.id);
  status("แยกพรมแล้ว · ย้ายพรมกับโต๊ะได้อิสระ");
});
el("load").addEventListener("click", () => {
  if (!dirty || confirm("โหลดร่างล่าสุดและทิ้งการแก้ไขบนหน้านี้หรือไม่?")) void act(async () => {
    await refresh(); status("โหลดร่างล่าสุดแล้ว");
  });
});
el("save").addEventListener("click", () => void act(save));
el("preview").addEventListener("click", () => void act(async () => {
  if (dirty) await save();
  location.href = "/admin/layout-preview?room=" + encodeURIComponent(room);
}));
el("validate").addEventListener("click", () => {
  const error = validateOfficeLayout(items, room);
  status(error || "จุดเข้า ลิฟต์ และจุดใช้งานผ่านการตรวจแล้ว", Boolean(error));
});
el("publish").addEventListener("click", () => {
  if (!confirm("เผยแพร่ร่างนี้ให้ผู้เล่นทุกคนหรือไม่?")) return;
  void act(async () => {
    const change = await request({ action: "publish", revision: model.draft.revision, liveVersion: model.live.version });
    await refresh();
    status("เผยแพร่ผังแล้ว · เวอร์ชัน " + change.version);
  });
});
el("account-form").addEventListener("submit", event => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  void act(async () => {
    await request({ ...data, action: "newAccount" });
    form.reset();
    await refresh({ replace: !dirty });
    status("เพิ่มบัญชีจัดผังแล้ว");
  });
});
el("add").addEventListener("click", () => {
  const type = el("catalog").value;
  if (items.length >= maxLayoutItems) return status("วางได้สูงสุด " + maxLayoutItems + " วัตถุ", true);
  select(undefined);
  mode = { id: crypto.randomUUID(), type, turn: 0 };
  controls();
  canvas.focus({ preventScroll: true });
});

el("cancel").addEventListener("click", () => select(selectedId));
for (const control of moves) control.addEventListener("click", () => nudge(directions[control.dataset.move]));
el("rotate").addEventListener("click", rotate);
el("remove").addEventListener("click", () => change(items.filter(item => item.id !== selectedId), null));
el("undo").addEventListener("click", () => {
  const prior = undoStack.pop();
  if (!prior) return;
  ({ items, selectedId, dirty } = prior);
  mode = null;
  rebuild();
  controls();
  status("ย้อนการแก้ไขแล้ว");
});

function floorPoint(event) {
  const bounds = canvas.getBoundingClientRect();
  pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
  ray.setFromCamera(pointer, camera);
  return ray.ray.intersectPlane(plane, new T.Vector3());
}

canvas.addEventListener("pointerdown", event => {
  if (busy || !office || drag || event.button !== 0) return;
  canvas.focus({ preventScroll: true });
  const onFloor = floorPoint(event);
  if (!onFloor) return;
  if (mode) {
    const item = snapLayoutItem({ ...mode, x: onFloor.x, z: onFloor.z }, items);
    previewPlacement(item);
    placeItem(item);
    return;
  }
  scene.updateMatrixWorld(true);
  let nearest;
  for (const [id, { mesh }] of office.objects) {
    const hit = ray.intersectObject(mesh, true)[0];
    if (hit && (!nearest || hit.distance < nearest.distance)) nearest = { id, distance: hit.distance };
  }
  select(nearest?.id);
  if (!nearest) return;
  canvas.setPointerCapture(event.pointerId);
  drag = { pointerId: event.pointerId, item: selectedItem(), start: onFloor, clientX: event.clientX, clientY: event.clientY };
});

canvas.addEventListener("pointermove", event => {
  if (busy || !office) return;
  if (mode) {
    const point = floorPoint(event);
    if (point) previewPlacement(snapLayoutItem({ ...mode, x: point.x, z: point.z }, items));
    return;
  }
  if (drag?.pointerId !== event.pointerId) return;
  if (!drag.moving && Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) < 5) return;
  const point = floorPoint(event);
  if (!point) return;
  if (!drag.moving) {
    drag.moving = true;
    const members = movePantry && isPantryItem(drag.item) ? nearbyPantry(drag.item) : [drag.item];
    drag.meshes = members.map(member => {
      const mesh = office.objects.get(member.id).mesh;
      const origin = mesh.position.clone();
      scene.attach(mesh);
      return { mesh, origin };
    });
    renderer.setSize(canvas.width, canvas.height);
    controls();
  }
  const { item, start, meshes } = drag;
  drag.next = snapLayoutItem({ ...item, x: item.x + point.x - start.x, z: item.z + point.z - start.z }, items);
  const dx = drag.next.x - item.x, dz = drag.next.z - item.z;
  for (const { mesh, origin } of meshes) mesh.position.set(origin.x + dx, origin.y, origin.z + dz);
  previewPlacement(drag.next);
});

function endDrag(event, cancel) {
  if (drag?.pointerId !== event.pointerId) return;
  const { item, next, moving, meshes } = drag;
  drag = undefined;
  if (!moving) return;
  for (const { mesh } of meshes) scene.remove(mesh);
  if (!cancel && next && (next.x !== item.x || next.z !== item.z) && placeItem(next)) return;
  rebuild();
  controls();
}
canvas.addEventListener("pointerleave", () => { if (mode) positionOutline(); });
canvas.addEventListener("pointerup", event => endDrag(event, false));
canvas.addEventListener("pointercancel", event => endDrag(event, true));
canvas.addEventListener("lostpointercapture", event => endDrag(event, true));
canvas.addEventListener("keydown", event => {
  const direction = directions[event.key.slice(5).toLowerCase()];
  if (event.key.startsWith("Arrow") && direction && selectedItem()) {
    event.preventDefault();
    nudge(direction);
  }
  if (event.key.toLowerCase() === "r" && !event.ctrlKey && !event.metaKey) rotate();
  if (event.key === "Escape") select(undefined);
});
window.addEventListener("beforeunload", event => { if (dirty) event.preventDefault(); });
void act(async () => { await refresh(); status("พร้อมจัดผัง"); });
