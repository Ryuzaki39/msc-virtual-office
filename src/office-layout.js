import { fitsFurniture, furnishings, furnitureColors, officePosition, wallColors } from "./estate-data.js";

export function officeLayout(state) {
  const equipped = {};
  const positions = {};
  const colors = {};
  for (const id of Object.keys(furnishings)) {
    if (state.equipped[id] !== true) continue;
    equipped[id] = true;
    const position = officePosition(state, id);
    if (fitsFurniture(id, position)) positions[id] = position;
    if (Object.hasOwn(furnitureColors, state.colors[id])) colors[id] = state.colors[id];
  }
  return { wall: state.wall, equipped, positions, colors };
}

export function validateOfficeLayout(layout) {
  if (typeof layout?.wall !== "string" || !Object.hasOwn(wallColors, layout.wall)) return null;
  const equipped = {};
  const positions = {};
  const colors = {};
  for (const id of Object.keys(furnishings)) {
    if (layout.equipped?.[id] !== true) continue;
    equipped[id] = true;
    const position = layout.positions?.[id];
    if (fitsFurniture(id, position) && (position.surface !== "desk" || layout.equipped?.desk === true)) {
      const { x, z, surface, turns = 0 } = position;
      positions[id] = { x, z, surface, turns };
    }
    const color = layout.colors?.[id];
    if (typeof color === "string" && Object.hasOwn(furnitureColors, color)) colors[id] = color;
  }
  return { wall: layout.wall, equipped, positions, colors };
}
