import { createEstateScene, furnitureMockup } from "./estate-scene.js";
import { crops, deskHeight, fitsFurniture, furnishings, gardenPlotPrice, maxGardenPlots, furnitureColors, officePosition, resalePrice, rotateOffset, wallColors } from "./estate-data.js";

const titles = { garden: "MSC สวนหลังบ้าน", office: "ห้องทำงานของฉัน", warehouse: "คลังสินค้า" };

function text(tag, value, css) {
  const el = document.createElement(tag);
  el.textContent = value;
  if (css) el.className = css;
  return el;
}

export function createEstate({ wallet, interrupt, sharing }) {
  const dialog = document.getElementById("estate-dialog");
  const content = document.getElementById("estate-content");
  const message = document.getElementById("estate-status");
  const scene = createEstateScene(document.getElementById("estate-scene"));
  let view = "garden";
  let movingItem = null;
  let placing = false;
  let pending = false;
  let interval;
  const selected = Array(maxGardenPlots).fill("lettuce");
  let countdowns = [];
  let sceneKey = "";
  const shopColors = {};

  function button(label, run, { disabled = false, primary = false } = {}) {
    const control = text("button", label, primary ? "monthly-primary" : "");
    control.type = "button";
    control.disabled = disabled;
    control.addEventListener("click", run);
    return control;
  }

  async function transact(action, item, plot, source, position) {
    if (pending) return;
    pending = true;
    if (source) source.disabled = true;
    const focusKey = source?.dataset.control;
    try {
      message.textContent = await wallet.transactEstate(action, item, plot, position);
      if (view === "office") sharing.update();
    } catch {
      message.textContent = "ยังบันทึกรายการไม่ได้ กรุณาลองอีกครั้ง";
    } finally {
      pending = false;
      if (dialog.open) {
        draw();
        if (focusKey) {
          [...content.querySelectorAll("[data-control]")].find((el) => el.dataset.control === focusKey && !el.disabled)?.focus();
        }
      }
    }
  }

  function transaction(label, action, item, plot, options) {
    const control = button(label, () => void transact(action, item, plot, control), options);
    control.dataset.control = [action, item, plot].join(":");
    return control;
  }

  const readyIn = (plot) => Math.max(0, Math.ceil((plot.at + crops[plot.item].seconds * 1000 - Date.now()) / 1000));

  function renderGarden(state) {
    const grid = text("div", "", "estate-grid");
    countdowns = [];
    for (const [index, plot] of state.plots.entries()) {
      const card = text("article", "", "estate-card");
      card.append(text("h3", `แปลง ${index + 1}`));
      if (plot) {
        const crop = crops[plot.item];
        const seconds = readyIn(plot);
        const time = text("p", seconds ? `โตใน ${seconds} วิ` : "พร้อมเก็บเกี่ยว");
        time.dataset.ready = String(!seconds);
        const harvest = transaction("เก็บเข้าคลัง", "harvest", plot.item, index, { disabled: seconds > 0, primary: true });
        const sell = transaction(`เก็บและขาย · +${crop.sell} STK`, "harvest-sell", plot.item, index, { disabled: seconds > 0 });
        countdowns.push({ plot, time, harvest, sell });
        card.append(text("strong", crop.icon + " " + crop.name), time, harvest, sell);
      } else {
        const label = text("label", "เมล็ดผัก");
        const select = text("select", "");
        for (const [id, crop] of Object.entries(crops)) {
          select.add(new Option(`${crop.icon} ${crop.name} · ${crop.seed} STK`, id, false, selected[index] === id));
        }
        const plant = transaction("ปลูก", "plant", selected[index], index, { primary: true });
        select.addEventListener("change", () => {
          selected[index] = select.value;
          const replacement = transaction("ปลูก", "plant", select.value, index, { primary: true });
          card.querySelector("button").replaceWith(replacement);
        });
        label.append(select);
        card.append(label, plant);
      }
      grid.append(card);
    }
    const result = document.createDocumentFragment();
    result.append(grid);
    if (state.plots.length < maxGardenPlots) {
      result.append(transaction(`ซื้อแปลงเพิ่ม · ${gardenPlotPrice(state.plots.length)} STK`, "buy-plot", "", null));
    }
    if (Object.values(state.inventory).some(quantity => quantity > 0)) result.append(renderWarehouse(state, true));
    return result;
  }

  function selectFurniture(item) {
    if (pending) return;
    movingItem = item;
    placing = false;
    message.textContent = "";
    draw();
    if (item) document.getElementById("estate-place-item").focus();
  }

  function renderOffice(state) {
    const result = document.createDocumentFragment();
    const paint = text("section", "", "estate-card");
    const swatches = text("div", "", "estate-swatches");
    for (const [id, color] of Object.entries(wallColors)) {
      const swatch = transaction(color.name, "paint", id, null, { disabled: state.wall === id });
      swatch.style.setProperty("--swatch", "#" + color.color.toString(16).padStart(6, "0"));
      if (state.wall === id) swatch.setAttribute("aria-current", "true");
      swatches.append(swatch);
    }
    paint.append(text("h3", "สีผนัง"), swatches);

    const objects = text("section", "", "estate-office-shop");
    objects.append(text("h3", "ซื้อขายของแต่งห้อง"));
    const grid = text("div", "", "estate-grid");
    for (const [id, item] of Object.entries(furnishings)) {
      const card = text("article", "", "estate-card");
      const image = document.createElement("img");
      image.className = "furniture-preview";
      image.alt = `ภาพจำลอง${item.name}`;
      const label = text("label", "สีสินค้า", "furniture-color");
      const options = document.createElement("select");
      options.setAttribute("aria-label", `สี${item.name}`);
      for (const [key, color] of Object.entries(furnitureColors)) {
        options.add(new Option(color.name, key));
      }
      options.value = (state.owned[id] ? state.colors[id] : shopColors[id]) ?? "original";
      image.src = furnitureMockup(id, options.value);
      options.addEventListener("change", () => {
        image.src = furnitureMockup(id, options.value);
        shopColors[id] = options.value;
        if (state.owned[id]) void transact("recolor", id, options.value, options);
      });
      label.append(options);
      card.append(image, text("h4", item.name), label);
      if (state.owned[id]) {
        const actions = text("div", "", "estate-furniture-actions");
        if (state.equipped[id]) {
          const move = button(movingItem === id ? "เลือกอยู่" : "จัดวาง", () => selectFurniture(id));
          move.setAttribute("aria-label", `ย้าย${item.name}`);
          move.setAttribute("aria-pressed", String(movingItem === id));
          actions.append(move);
        }
        actions.append(transaction(state.equipped[id] ? "เก็บ" : "วาง", "toggle", id));
        card.append(actions, transaction(`ขายคืน · +${resalePrice(id)} STK`, "sell-furniture", id));
      } else {
        const buy = button(`ซื้อ · ${item.price} STK`, () => void transact("furnish", id, options.value, buy), { primary: true });
        card.append(buy);
      }
      grid.append(card);
    }
    objects.append(grid);
    result.append(paint, objects);
    return result;
  }

  function renderWarehouse(state, inGarden = false) {
    const section = text("section", "", "estate-office-shop");
    const grid = text("div", "", "estate-grid");
    for (const [id, crop] of Object.entries(crops)) {
      const quantity = state.inventory[id] ?? 0;
      const card = text("article", "", "estate-card");
      card.append(text("h4", crop.icon + " " + crop.name), text("p", `ในคลัง ${quantity} ชิ้น`),
        transaction(`ขาย · +${crop.sell} STK`, "sell", id, null, { disabled: !quantity, primary: true }));
      grid.append(card);
    }
    section.append(text("h3", "ขายผลผลิตจากคลัง"), grid);
    if (!inGarden) section.append(button("ร้านของแต่งห้อง", () => showView("office")));
    return section;
  }

  function moveTo(position, action = "move") {
    if (!fitsFurniture(movingItem, position)) {
      message.textContent = "วางตรงนี้ไม่ได้ เลือกตำแหน่งที่ของวางได้เต็มชิ้น";
      return;
    }
    void transact(action, movingItem, null, null, position);
  }

  scene.canvas.addEventListener("click", (event) => {
    if (view === "garden") {
      const point = scene.pointAt(event, .08);
      if (point) scene.walkGarden(point);
      return;
    }
    if (pending || view !== "office") return;
    if (!placing) {
      const item = scene.pickFurniture(event);
      if (item) selectFurniture(item);
      else if (movingItem) selectFurniture(null);
      return;
    }
    const state = wallet.estate();
    const current = officePosition(state, movingItem);
    const desk = officePosition(state, "desk");
    const turns = ((current.turns ?? 0) + (current.surface === "desk" ? desk.turns ?? 0 : 0)) % 4;
    if (furnishings[movingItem].desktop && state.equipped.desk) {
      const point = scene.pointAt(event, deskHeight);
      if (point) {
        const { x, z } = rotateOffset(point.x - desk.x, point.z - desk.z, -(desk.turns ?? 0));
        if (Math.abs(x) <= furnishings.desk.width / 2 && Math.abs(z) <= furnishings.desk.depth / 2) {
          moveTo({ x, z, surface: "desk", turns: (turns - (desk.turns ?? 0) + 4) % 4 });
          return;
        }
      }
    }
    const point = scene.pointAt(event, .055);
    if (point) moveTo({ x: point.x, z: point.z, surface: "floor", turns });
  });
  scene.canvas.addEventListener("keydown", (event) => {
    const shift = { ArrowLeft: [-.25, 0], ArrowRight: [.25, 0], ArrowUp: [0, -.25], ArrowDown: [0, .25] }[event.key];
    if (!shift) return;
    if (view === "garden") {
      event.preventDefault();
      scene.walkGarden({ x: scene.gardenPosition.x + shift[0] * 4, z: scene.gardenPosition.z + shift[1] * 4 });
      return;
    }
    if (!movingItem) return;
    event.preventDefault();
    if (pending) return;
    const state = wallet.estate();
    const { x, z, surface, turns } = officePosition(state, movingItem);
    const offset = rotateOffset(...shift, surface === "desk" ? -(officePosition(state, "desk").turns ?? 0) : 0);
    moveTo({ x: x + offset.x, z: z + offset.z, surface, turns });
  });

  function refreshScene() {
    if (!dialog.open) return;
    const state = wallet.estate();
    const ready = state.plots.map((plot) => Boolean(plot && readyIn(plot) === 0));
    const key = JSON.stringify([view, state.wall, state.equipped, state.colors, state.positions, movingItem, state.plots, ready]);
    if (key !== sceneKey) {
      sceneKey = key;
      scene.draw(view, state, ready, movingItem);
    }
    document.getElementById("estate-balance").textContent = `★ ${wallet.balance()} STK`;
    for (const { plot, time, harvest, sell } of countdowns) {
      const seconds = readyIn(plot);
      const label = seconds ? `โตใน ${seconds} วิ` : "พร้อมเก็บเกี่ยว";
      if (label !== time.textContent) time.textContent = label;
      time.dataset.ready = String(!seconds);
      harvest.disabled = sell.disabled = Boolean(seconds) || pending;
    }
  }

  function draw() {
    const state = wallet.estate();
    document.getElementById("estate-title").textContent = titles[view];
    if (movingItem && !state.equipped[movingItem]) {
      movingItem = null;
      placing = false;
    }
    scene.canvas.tabIndex = movingItem || view === "garden" ? 0 : -1;
    scene.canvas.toggleAttribute("aria-hidden", !movingItem && view !== "garden");
    scene.canvas.setAttribute("aria-label", view === "garden" ? "สวนส่วนตัว คลิกหรือใช้ลูกศรเพื่อเดิน" : movingItem ? `ย้าย${furnishings[movingItem].name}ด้วยปุ่มลูกศร` : "");
    scene.canvas.classList.toggle("estate-moving", placing);
    scene.canvas.classList.toggle("estate-furniture-scene", view === "office");
    document.getElementById("estate-place-item").setAttribute("aria-pressed", String(placing));
    const placement = document.getElementById("estate-placement");
    placement.hidden = !movingItem;
    document.getElementById("estate-placement-help").textContent = movingItem
      ? placing ? "คลิกหรือแตะจุดที่จะวาง หรือใช้ปุ่มลูกศร" : furnishings[movingItem].name : "";
    const descriptions = {
      garden: "คลิกพื้นหรือใช้ลูกศรเพื่อเดินในสวน ปลูกและขายผัก หรือซื้อแปลงเพิ่ม",
      office: "คลิกเฟอร์นิเจอร์ในฉากเพื่อหมุนหรือย้าย หรือเลือกจัดวางจากรายการด้านล่าง",
      warehouse: "ขายผลผลิตจากสวนเพื่อรับ STK เข้ากระเป๋า",
    };
    document.getElementById("estate-description").textContent = descriptions[view];
    countdowns = [];
    content.replaceChildren(view === "garden" ? renderGarden(state) : view === "office" ? renderOffice(state) : renderWarehouse(state));
    for (const control of dialog.querySelectorAll("[data-estate-view]")) {
      control.setAttribute("aria-pressed", String(control.dataset.estateView === view));
    }
    refreshScene();
  }

  function showView(next) {
    if (pending) return;
    view = next;
    sharing.setOfficeVisible(view === "office");
    movingItem = null;
    placing = false;
    message.textContent = "";
    draw();
  }

  for (const control of dialog.querySelectorAll("[data-estate-view]")) {
    control.addEventListener("click", () => showView(control.dataset.estateView));
  }
  document.getElementById("estate-place-item").addEventListener("click", () => {
    if (!movingItem || pending) return;
    placing = true;
    message.textContent = "";
    draw();
    scene.canvas.focus();
  });
  for (const [control, step] of [["estate-rotate-left", 3], ["estate-rotate-right", 1]]) {
    document.getElementById(control).addEventListener("click", () => {
      if (!movingItem || pending) return;
      const position = officePosition(wallet.estate(), movingItem);
      moveTo({ ...position, turns: ((position.turns ?? 0) + step) % 4 }, "rotate");
    });
  }
  document.getElementById("estate-finish-move").addEventListener("click", () => {
    const name = furnishings[movingItem]?.name;
    selectFurniture(null);
    if (name) content.querySelector(`button[aria-label="ย้าย${name}"]`)?.focus();
  });
  dialog.addEventListener("close", () => clearInterval(interval));
  window.addEventListener("storage", () => { if (dialog.open) draw(); });

  return {
    dialog,
    open(next) {
      interrupt();
      dialog.showModal();
      showView(next);
      clearInterval(interval);
      interval = setInterval(refreshScene, 1000);
    },
  };
}
