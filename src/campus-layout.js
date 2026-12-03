// X follows the length of the site plan. Negative Z is the upper edge.
export const siteBoundary = [
  [-56, -8], [-53.5, -11], [-12, -9.7], [6, -10.3], [27, -15.6],
  [51, -18.4], [56, -18], [54.5, 13.5], [17, 14.5], [16.7, 12.7], [-37, 12.7],
];
export const buildingFootprints = {
  A: { x: -37.7, z: 1.5, w: 14.6, d: 11.4, floors: 3 },
  B: { x: -22, z: -2.7, w: 11.3, d: 5.7, floors: 3 },
  C: { x: -22, z: 6.1, w: 11.3, d: 5.7, floors: 3 },
  D: { x: -7.7, z: -2.7, w: 11.3, d: 5.7, floors: 4 },
  E: { x: -7.7, z: 6.1, w: 11.3, d: 5.7, floors: 3 },
  F: { x: 9, z: -2.7, w: 11.8, d: 5.6, floors: 2 },
  G: { x: 9, z: 6.1, w: 11.8, d: 5.6, floors: 2 },
  H: { x: 37.6, z: -3.0, w: 12.4, d: 6.3, floors: 3 },
  I: { x: 37.6, z: 6.5, w: 12.4, d: 6.3, floors: 3 },
  J: { x: 32.5, z: -12.15, w: 6.6, d: 4.15, floors: 3 },
  K: { x: 50.2, z: -4.4, w: 4.0, d: 8.2, floors: 3 },
};
export const parking = { x: 23.1, z: 2.0 };
export const chargers = [
  { x: -29.25, z: 1.65, label: "EV · หลังตึก A" },
  { x: .85, z: -.10, label: "EV · หัว A" },
  { x: .85, z: 3.37, label: "EV · หัว B" },
];

export const gardenFootprint = { x: 39.1, z: -12.9, w: 5.3, d: 3.75 };

export const poolFootprint = { x: 25.4, z: -11.85, w: 6.8, d: 3.65 };
