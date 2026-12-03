export const crops = {
  lettuce: { name: "ผักกาด", icon: "🥬", seed: 10, buy: 18, sell: 15, seconds: 60, color: 0x65ae48 },
  carrot: { name: "แครอต", icon: "🥕", seed: 20, buy: 34, sell: 30, seconds: 120, color: 0xe8873a },
  tomato: { name: "มะเขือเทศ", icon: "🍅", seed: 30, buy: 52, sell: 45, seconds: 180, color: 0xd85b50 },
};

export const furnishings = {
  desk: { name: "โต๊ะทำงานลายไม้", price: 75, color: 0xc99a68, width: 4, depth: 1.5, x: .25, z: -.8 },
  chair: { name: "เก้าอี้ทำงาน", price: 50, color: 0x3776b8, width: 1, depth: 1.05, x: .25, z: 1.1 },
  computer: { name: "คอมพิวเตอร์", price: 120, color: 0x243b58, width: 1.56, depth: .26, x: 0, z: -.35, desktop: true },
  phone: { name: "โทรศัพท์ตั้งโต๊ะ", price: 45, color: 0x465a6c, width: .58, depth: .45, x: 1.37, z: -.1, desktop: true },
  lamp: { name: "โคมไฟตั้งโต๊ะ", price: 55, color: 0xe8af51, width: .46, depth: .46, x: -1.41, z: -.10, desktop: true },
  keyboard: { name: "คีย์บอร์ด", price: 60, color: 0x243b58, width: 1.25, depth: .40, x: 0, z: .39, desktop: true },
};

export const wallColors = {
  metro: { name: "ฟ้า Metro", color: 0xcfe3f5 },
  sage: { name: "เขียวเสจ", color: 0xc9e1d4 },
  sand: { name: "ครีมอบอุ่น", color: 0xeadcc9 },
  lilac: { name: "ม่วงลาเวนเดอร์", color: 0xded7ed },
};

export const furnitureColors = {
  original: { name: "สีเดิม" },
  metro: { name: "น้ำเงิน Metro", color: 0x376eae },
  sage: { name: "เขียวเสจ", color: 0x88a99a },
  ivory: { name: "ขาวงาช้าง", color: 0xe5d9c9 },
  rose: { name: "ชมพูกุหลาบ", color: 0xc3828a },
  graphite: { name: "เทากราไฟต์", color: 0x414b5b },
};
export function furnitureColor(item, option = "original") {
  return furnitureColors[option]?.color ?? furnishings[item].color;
}

export const deskHeight = 1.01;
export const resalePrice = (item) => Math.floor(furnishings[item].price / 2);

export function rotateOffset(x, z, turns = 0) {
  return [{ x, z }, { x: z, z: -x }, { x: -x, z: -z }, { x: -z, z: x }][((turns % 4) + 4) % 4];
}

export function officePosition(state, item) {
  const { x, z, desktop } = furnishings[item];
  const stored = state.positions[item];
  if (stored?.surface === "desk" && !state.equipped.desk) {
    const desk = officePosition(state, "desk");
    const offset = rotateOffset(stored.x, stored.z, desk.turns);
    return { x: desk.x + offset.x, z: desk.z + offset.z, surface: "floor",
      turns: ((stored.turns ?? 0) + (desk.turns ?? 0)) % 4 };
  }
  if (stored) return stored;
  if (!desktop) return { x, z, surface: "floor" };
  if (state.equipped.desk) return { x, z, surface: "desk" };
  return { x: x * 1.6, z: z * 3, surface: "floor" };
}

function withinRoom(item, { x, z, surface, turns = 0 }) {
  const { width, depth, desktop } = furnishings[item];
  const onDesk = surface === "desk" && desktop;
  if ((surface !== "floor" && !onDesk) || !Number.isInteger(turns) || turns < 0 || turns > 3) return false;
  const clearance = onDesk ? [furnishings.desk.width / 2, furnishings.desk.depth / 2] : [4.8, 3.38];
  const [w, d] = turns % 2 ? [depth, width] : [width, depth];
  return Math.abs(x) + w / 2 <= clearance[0] && Math.abs(z) + d / 2 <= clearance[1];
}

export function fitsFurniture(item, position) {
  return Boolean(position && Number.isFinite(position.x) && Number.isFinite(position.z) && withinRoom(item, position));
}

export const maxGardenPlots = 12;
export const gardenPlotPrice = count => 500 + (count - 4) * 175;
export function gardenBeds(count) {
  const expanded = count > 4;
  return Array.from({length: count}, (_, index) => {
    if (!expanded) return { x: index % 2 ? 2.35 : -2.35, z: index < 2 ? -1.67 : 1.67, width: 3.47, depth: 2.06 };
    return { x: (index % 4 - 1.5) * 2.35, z: (Math.floor(index / 4) - 1) * 2.17, width: 1.53, depth: 1.36 };
  });
}

export function newEstate() {
  return { plots: Array(4).fill(null), inventory: {}, owned: {}, equipped: {}, positions: {}, colors: {}, wall: "metro" };
}

function priceLabel(amount) { return amount > 0 ? `+${amount} STK` : amount < 0 ? `${amount} STK` : ""; }

export function estateAction(state, entry, balance) {
  const { action, item, plot, at, position } = entry;
  const crop = Object.hasOwn(crops, item) ? crops[item] : null;
  const furnishing = Object.hasOwn(furnishings, item) ? furnishings[item] : null;
  const slot = Number.isInteger(plot) && plot >= 0 && plot < state.plots.length;
  const quantity = () => state.inventory[item] ?? 0;
  function change(amount, label, apply) {
    if (balance + amount < 0) return { error: "STK คงเหลือไม่พอ" };
    return { amount, label, apply, message: [label, priceLabel(amount)].filter(Boolean).join(" · ") };
  }
  if (action === "buy-plot" && state.plots.length < maxGardenPlots) {
    return change(-gardenPlotPrice(state.plots.length), "ซื้อแปลงผักเพิ่ม", () => state.plots.push(null));
  }
  if (action === "harvest-sell" && crop && slot && state.plots[plot]?.item === item) {
    if (at < state.plots[plot].at + crop.seconds * 1000) return { error: "ผักยังโตไม่พอ" };
    return change(crop.sell, `เก็บและขาย${crop.name}`, () => { state.plots[plot] = null; });
  }
  if (action === "plant" && crop && slot && !state.plots[plot]) {
    return change(-crop.seed, `ปลูก${crop.name}`, () => { state.plots[plot] = { item, at }; });
  }
  if (action === "harvest" && crop && slot && state.plots[plot]?.item === item) {
    if (at < state.plots[plot].at + crop.seconds * 1000) return { error: "ผักยังโตไม่พอ" };
    return change(0, `เก็บ${crop.name}เข้าคลัง`, () => {
      state.plots[plot] = null;
      state.inventory[item] = quantity() + 1;
    });
  }
  if (action === "buy-crop" && crop) {
    return change(-crop.buy, `ซื้อ${crop.name}`, () => { state.inventory[item] = quantity() + 1; });
  }
  if (action === "sell" && crop && quantity() > 0) {
    return change(crop.sell, `ขาย${crop.name}`, () => { state.inventory[item] = quantity() - 1; });
  }
  if (action === "furnish" && furnishing && !state.owned[item]) {
    return change(-furnishing.price, `ซื้อ${furnishing.name}`, () => {
      state.owned[item] = true;
      state.equipped[item] = true;
      if (Object.hasOwn(furnitureColors, plot)) state.colors[item] = plot;
    });
  }
  if (action === "sell-furniture" && furnishing && state.owned[item]) {
    return change(resalePrice(item), `ขาย${furnishing.name}`, () => {
      delete state.owned[item];
      delete state.equipped[item];
      if (item === "desk") {
        for (const [id, position] of Object.entries(state.positions)) {
          if (position.surface === "desk") state.positions[id] = officePosition(state, id);
        }
      }
      delete state.positions[item];
      delete state.colors[item];
    });
  }
  if ((action === "move" || action === "rotate") && furnishing && state.equipped[item] && fitsFurniture(item, position)
      && (position.surface !== "desk" || state.equipped.desk)) {
    const { x, z, surface, turns = 0 } = position;
    return change(0, `${action === "rotate" ? "หมุน" : "ย้าย"}${furnishing.name}`, () => { state.positions[item] = { x, z, surface, turns }; });
  }
  if (action === "recolor" && furnishing && state.owned[item] && Object.hasOwn(furnitureColors, plot)) {
    return change(0, `เปลี่ยนสี${furnishing.name}เป็น${furnitureColors[plot].name}`, () => { state.colors[item] = plot; });
  }
  if (action === "toggle" && furnishing && state.owned[item]) {
    return change(0, state.equipped[item] ? `เก็บ${furnishing.name}` : `วาง${furnishing.name}`,
      () => { state.equipped[item] = !state.equipped[item]; });
  }
  if (action === "paint" && Object.hasOwn(wallColors, item) && state.wall !== item) {
    return change(0, `เปลี่ยนสีห้องเป็น${wallColors[item].name}`, () => { state.wall = item; });
  }
  return { error: "รายการนี้ใช้ไม่ได้แล้ว กรุณาลองอีกครั้ง" };
}
