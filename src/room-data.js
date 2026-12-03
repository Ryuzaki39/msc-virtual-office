const seat = (x, z, facing = 0, drop = .015) => ({ x, z, facing, drop });
const backDoor = (depth, x, next, label) => ({ x, z: -depth / 2 + 1.13, next, label });

export const canteenTables = [-5.05, 5.05].flatMap(x => [-1.55, 3.15].map(z => ({ x, z })));
export const pingPongTable = { x: 0, z: .38 };
export const lobbySauna = { x: -5.75, z: -.75 };
export const boardLink = "https://www.metrosystems.co.th/th/leadership/board-of-directors";
export const inPool = ({x, z}) => Math.abs(x) < 9.52 && z > -4.98 && z < 2.78;
export const poolEntrance = { x: 0, z: 3.9 };
export const microwave = { x: 1.65, z: -5.9, approach: { x: 1.65, z: -4.72 } };
export const canteenSeats = canteenTables.flatMap(({x,z}) =>
  [-1.7, 0, 1.7].flatMap(offset => [-1, 1].map(side => ({
    ...seat(x + offset, z + side*1.28, side === 1 ? Math.PI : 0),
    approach: { x: x + offset, z: z + side*1.95 },
  }))));
export const snackStations = [
  { action: "coffee", label: "กดกาแฟ", x: -9.62, z: -4.26, approach: { x: -8.20, z: -4.26 } },
  { action: "popcorn", label: "กดป๊อปคอร์น", x: -9.62, z: -2.15, approach: { x: -8.20, z: -2.15 } },
];

export const loungeCenters = [2.00, 4.9, 7.8];
export const loungeFront = -1.86;
export const loungeEnd = { x: 7.25, z: 3.02 };
export const miniHall = {
  firstX: -7.05, centerZ: 2.74, screenX: -10.71, width: 5.8, stepDepth: 1.03,
  rowHeights: [1.32, .9, .48], seatOffsets: [-2.07, -.7, .7, 2.07],
};
export const hallRowX = (row) => miniHall.firstX + (2 - row) * miniHall.stepDepth;
const hallSeats = miniHall.rowHeights.flatMap((height, row) => miniHall.seatOffsets.map((offset) => ({
  ...seat(hallRowX(row), miniHall.centerZ + offset, -Math.PI / 2, .51 - height),
  approach: { x: hallRowX(0) + 1.02, z: miniHall.centerZ + offset },
  hallRow: row,
})));
export const coworkComputerBar = { x: 2.0, z: 4.55, width: 6.55, depth: 1.4 };
export const coworkPhoneBoxes = [
  ["เขียว", 0x69ba77], ["เหลือง", 0xf2c64a], ["น้ำเงิน", 0x4d8ad2], ["เทา", 0x9ba8b5],
].map(([color, paint], index) => ({
  id: "phone-box-" + (index + 1), label: `BOX ${index + 1} · ${color}`,
  x: [-5.42, -2.60, 2.43, 5.23][index], z: -6.34, paint,
}));
export const coworkLayout = 3;
export const emotes = ["wave", "clap", "dance", "coffee", "work", "popcorn", "water", "yoga", "aerobics", "fitness", "shoot", "heatMeal", "eatMeal", "washHands", "swim"];
export const learningRoom = "learning";
export const learningDeskX = [-5.6, -.6, 4.4];
export const learningDeskZ = [-2.7, 1.05, 4.8];
export const buildingDFloors = [
  { room: "office", label: "ชั้น 1 · Office", teams: ["ฝ่ายบัญชีการเงิน"] },
  { room: "buildingDFloor2", label: "ชั้น 2 · Office", teams: [
    "กฎหมายและสัญญา", "ฝ่ายเลขานุการบริษัทและกำกับดูแล", "ฝ่าย ITS", "ฝ่าย BAM", "ฝ่าย BPRM",
  ] },
  { room: "buildingDFloor3", label: "ชั้น 3 · Office", teams: ["HR", "AR", "จัดซื้อ"] },
];
export const isBuildingDFloor = (id) => buildingDFloors.some(({ room }) => room === id);
const pantryCounterZ = -10.48;
export const pantryCoffee = { action: "coffee", label: "กดกาแฟ", x: -13.12, z: pantryCounterZ, approach: { x: -13.12, z: -9.1 } };
const compactOffices = new Set(["orientation", "executiveLobby", "salesB", "salesC", "officeH", "officeK"]);
export const compactPantry = {
  coffee: { action: "coffee", label: "กดกาแฟ", x: 5.0, z: -3.6, approach: { x: 5.0, z: -2.24 } },
  sink: { x: 6.64, z: -3.6 },
  fridge: { x: 8.28, z: -3.6 },
};
export const coworkPantry = { fridge: { x: -9.64, z: -6.44 }, sink: { x: -7.55, z: -6.44 } };
export function snacksInRoom(room) {
  if (room === "cowork") return snackStations;
  if (isBuildingDFloor(room)) return [pantryCoffee];
  if (compactOffices.has(room)) return [compactPantry.coffee];
  return [];
}

export const standardOfficeRooms = new Set(["office", "buildingDFloor3", "salesB", "salesC", "officeH", "officeK"]);
const buildingDSize = { width: 32, depth: 24 };
const elevator = (depth, floor, bank = "D") => ({ ...backDoor(depth, 6.55, null, `ลิฟต์ · ชั้น ${floor}`), elevator: true, bank });
const stairs = (x, next, floor) => ({ ...backDoor(16, x, next, `บันไดไปชั้น ${floor}`), stairs: true });
export const buildingAFloors = [
  { room: "orientation", label: "ชั้น 1 · ปฐมนิเทศ", teams: [] },
  { room: "executiveLobby", label: "ชั้น 2 · ผู้บริหาร", teams: ["CEO", "DCEO", "ห้องกรรมการ"] },
];
export function buildingDElevator(room) {
  return room.exits.find(exit => exit.bank === "D");
}

export const libraryCounter = { x: 3.65, z: -.75, approach: { x: 3.65, z: .3 } };
function glassMeeting(x, z, destination) {
  const seats = [-.97, .96].flatMap(offset => [-1, 1].map(side => ({
    ...seat(x + side*1.38, z + offset, -side*Math.PI/2),
    ...(destination && { destination, approach: { x: x + side*2.21, z: z + offset } }),
  })));
  return { x, z, destination, seats };
}
export const officeMeetings = [-5.25, 1.83, 8.91].map((z, index) => {
  const x = 10.93;
  return {
    x, z, label: `ห้องประชุม ${index + 1}`, width: 9.1, depth: 5.38, tableWidth: 2.58, tableDepth: 3.56,
    seats: [-1.18, 0, 1.18].flatMap(offset => [-1, 1].map(side => ({
      ...seat(x + side * 1.73, z + offset, -side * Math.PI / 2),
      approach: { x: x + side * 2.57, z: z + offset },
    }))),
  };
});
export const officeDeskColumns = [-7.05, -1.30];
export const officeDeskRows = [-8.3, -5.65, -3, -.35, 2.3, 4.95];
export const officeSofas = [
  { x: -10.25, z: 8.02, width: 3.55 },
  { x: -5.0, z: 9.65, width: 3.15 },
];
export const floor2Meetings = [
  { ...glassMeeting(10.15, -.55, "library"), label: "Policy Library", icon: "📚" },
  { ...glassMeeting(10.15, 6.65, learningRoom), label: "e-Learning", icon: "💻" },
];
const officeSeats = [
  ...officeDeskColumns.flatMap(x => officeDeskRows.flatMap(z => [-.675, .675].map(offset =>
    seat(x + offset, z + .91, Math.PI)))),
  ...officeSofas.flatMap(({ x, z }) => [-.85, .85].map(offset => seat(x + offset, z + .06, 0, -.055))),
  ...officeMeetings.flatMap(({ seats }) => seats),
];

const printer = { id: "printer", label: "เครื่องพิมพ์", x: -13.38, z: -4.2,
  width: 1.37, depth: 1.61, height: 1.55, approach: { x: -12.13, z: -4.2 } };
const water = { id: "water", label: "ตู้กดน้ำ", x: -13.38, z: -.66,
  width: .84, depth: .85, height: 1.95, approach: { x: -12.22, z: -.66 } };
const meetingStations = officeMeetings.map(({ x, z, label, tableWidth, tableDepth }) =>
  ({ id: "meeting", label, x, z, width: tableWidth, depth: tableDepth, height: 1.0 }));
const fullOfficeStations = [printer, water, ...meetingStations];
const floor2Stations = [printer, water];
const compactOfficeStations = [[printer, 1.1], [water, 3.22]].map(([station, z]) => ({
  ...station, x: 8.2, z, approach: { x: 9.42, z },
}));
const coworkStations = [[printer, -3.15, -2.98], [water, -.12, -3.38]].map(([station, x, z]) => ({
  ...station, x, z, approach: { x, z: z + 1.34 },
}));
export function officeStationsInRoom(id) {
  if (id === "office" || id === "buildingDFloor3") return fullOfficeStations;
  if (id === "buildingDFloor2") return floor2Stations;
  if (id === "cowork") return coworkStations;
  if (compactOffices.has(id)) return compactOfficeStations;
  return [];
}

export const orientationCinema = { x: -6.5, z: -2.33, width: 6.5, depth: 5.8 };
export const orientationWaterfall = { x: -7.15, z: 4.15, width: 3.7, depth: 1.48 };
export const buildingAReception = { x: .35, z: -3.05 };
export const buildingASecretary = { x: -.22, z: -3.48 };
export const buildingALounges = {
  orientation: { x: -.6, z: 1.95 },
  executiveLobby: { x: -.4, z: .95 },
};
const loungeSeats = ({ x, z }) => [-.95, 0, .95].map(offset => ({
  ...seat(x + offset, z + .06, 0, -.055), approach: { x: x + offset, z: z + .88 },
}));

const officePatrol = [{ x: .85, z: 5.4 }, { x: 3.9, z: 7.6 }, { x: 3.9, z: 1.6 }];
export const roomHosts = {
  buildingDFloor2: { x: .85, z: 5.4, patrol: officePatrol, outfit: "metro", line: "ชั้น 2 เป็นพื้นที่ทำงานร่วมกัน กดไอคอนหนังสือหรือคอมพิวเตอร์เพื่อไป Policy Library หรือ e-Learning ได้เลยค่ะ Pantry อยู่มุมซ้ายด้านในค่ะ" },
  buildingDFloor3: { x: .85, z: 5.4, patrol: officePatrol, outfit: "metro", line: "ชั้น 3 เป็นพื้นที่ของ HR, AR และจัดซื้อ ห้องประชุมอยู่ฝั่งขวา และ Pantry อยู่มุมซ้ายด้านในค่ะ" },
  office: { x: .85, z: 5.4, patrol: officePatrol, outfit: "metro", line: "ชั้น 1 เป็นพื้นที่ของฝ่ายบัญชีการเงิน ห้องประชุมอยู่ฝั่งขวา และ Pantry อยู่มุมซ้ายด้านในครับ" },
  cowork: { x: -8.98, z: 6.46, outfit: "casual", line: "พักสักแก้วไหมคะ มุมซ้ายมีตู้กาแฟกับป๊อปคอร์น และเลือกนั่งใน Mini Hall ได้เลยค่ะ มีบาร์คอมและห้องโทรศัพท์สี่สี บันไดด้านขวาขึ้นห้องประชุมกลุ่มได้" },
  quest: { x: -7.67, z: 2.75, outfit: "blazer", line: "ยินดีต้อนรับสู่ SOC เดินชมจอและโต๊ะของทีมเฝ้าระวังได้เลยครับ" },
  library: { x: -6.85, z: 4.48, patrol: [{ x: -6.85, z: 4.48 }, { x: -5.6, z: 6.25 }], outfit: "smart", line: "ยินดีต้อนรับสู่ Policy Library กดที่เคาน์เตอร์เพื่อเปิดคลังนโยบายบริษัทได้เลยค่ะ" },
  learning: { x: -8.89, z: 3.11, patrol: [{ x: -8.89, z: 3.11 }, { x: -8.20, z: 5.60 }], outfit: "jacket", line: "พร้อมเรียนหรือยังคะ เลือกหัวข้อจากปุ่มเปิด Assessment เพื่อเริ่มทำแบบทดสอบได้เลยค่ะ" },
};

const officeRoom = name => ({ name, ...buildingDSize, spawn: { x: 2, z: 5.25 }, exits: [], seats: officeSeats });
export const cinemaSeats = [-2.95, -1.1, .75, 2.6, 4.45].flatMap(z =>
  [-4.65, -3.23, -1.81, 1.81, 3.23, 4.65].map(x => ({
    ...seat(x, z, Math.PI), approach: { x, z: z + .68 },
  })));
const campusRoom = (name, seats = []) => ({
  name, width: 22, depth: 16, spawn: { x: 0, z: 5.5 }, exits: [], seats,
});

export const rooms = {
  office: {
    name: "ตึก D · ชั้น 1 · Office", ...buildingDSize,
    spawn: { x: 2.0, z: 5.25 },
    exits: [elevator(buildingDSize.depth, 1)],
    seats: officeSeats,
  },
  cowork: {
    name: "ตึก F · ชั้น 1 · Co-Working", width: 22, depth: 16,
    spawn: { x: -2.72, z: 5.54 },
    exits: [stairs(7.8, "coworkUpstairs", 2)],
    seats: [...hallSeats, ...loungeCenters.map((x) => seat(x, loungeFront - .74, 0, -.09)),
      ...[-.52, .58].map((offset) => seat(loungeEnd.x + offset, loungeEnd.z + 1.45, 0, -.09))],
  },
  quest: {
    name: "SOC", width: 19, depth: 14,
    spawn: { x: 3.9, z: 4.65 },
    exits: [backDoor(14, 6.29, "salesB", "โถง MCC")],
    seats: [-5.5, -2.1, 1.3, 4.7].map((x) => seat(x, -.15, Math.PI)),
  },
  buildingDFloor2: {
    name: "ตึก D · ชั้น 2 · Office", ...buildingDSize,
    spawn: { x: 0, z: 8.2 },
    exits: [elevator(buildingDSize.depth, 2)],
    seats: [
      ...officeDeskColumns.flatMap(x => officeDeskRows.flatMap(z => [-.675, .675].map(offset => ({
        ...seat(x + offset, z + .91, Math.PI), approach: { x: x + offset, z: z + 1.42 },
      })))),
      ...floor2Meetings.flatMap(meeting => meeting.seats),
    ],
  },
  buildingDFloor3: {
    name: "ตึก D · ชั้น 3 · Office", ...buildingDSize,
    spawn: { x: 2, z: 5.25 },
    exits: [elevator(buildingDSize.depth, 3)],
    seats: officeSeats,
  },
  library: {
    name: "ตึก D · ชั้น 2 · Policy Library", width: 22, depth: 16,
    spawn: { x: 5.4, z: 4.8 },
    exits: [backDoor(16, 8.25, "buildingDFloor2", "โถงชั้น 2")],
    seats: [-3.4, 2.1].flatMap(x => [seat(x,1.85), seat(x,4.05,Math.PI)]),
  },
  [learningRoom]: {
    name: "ตึก D · ชั้น 2 · e-Learning", width: 22, depth: 17,
    spawn: { x: -8.25, z: 6.5 },
    exits: [backDoor(17, -7.55, "buildingDFloor2", "Office ชั้น 2")],
    seats: learningDeskZ.flatMap((z) => learningDeskX.flatMap((x) =>
      [-.83, .83].map((offset) => seat(x + offset, z + 1.12, Math.PI)))),
  },
};

Object.assign(rooms, {
  orientation: {
    ...campusRoom("ตึก A · ชั้น 1 · ปฐมนิเทศ", loungeSeats(buildingALounges.orientation)),
    exits: [elevator(16, 1, "A")],
  },
  cinema: {
    ...campusRoom("ตึก A · ชั้น 1 · ห้องดูหนัง", cinemaSeats),
    exits: [backDoor(16, 8.65, "orientation", "โถงปฐมนิเทศ")],
  },
  coworkUpstairs: {
    ...campusRoom("ตึก F · ชั้น 2 · Co-Working"),
    exits: [stairs(7.8, "cowork", 1)],
  },
  executiveLobby: {
    ...campusRoom("ตึก A · ชั้น 2 · โถงผู้บริหาร", loungeSeats(buildingALounges.executiveLobby)),
    exits: [backDoor(16, -7.9, "ceoOffice", "ห้อง CEO"), backDoor(16, -3.1, "dceoOffice", "ห้อง DCEO"),
      backDoor(16, 1.7, "boardroom", "ห้องกรรมการ"), elevator(16, 2, "A")],
  },
  ceoOffice: {
    ...campusRoom("ตึก A · ชั้น 2 · ห้องทำงาน CEO", [seat(.3, -3.53), seat(-1.15, -.52, Math.PI), seat(1.1, -.52, Math.PI)]),
    exits: [backDoor(16, 7.5, "executiveLobby", "โถงผู้บริหาร")],
  },
  dceoOffice: {
    ...campusRoom("ตึก A · ชั้น 2 · ห้อง DCEO", [seat(-2, 2.03), seat(2, 2.03)]),
    exits: [backDoor(16, 7.5, "executiveLobby", "โถงผู้บริหาร")],
  },
  boardroom: {
    ...campusRoom("ตึก A · ชั้น 2 · ห้องกรรมการ", [-3.2, -1.6, 0, 1.6, 3.2].flatMap(x => [
      seat(x, -1.23), seat(x, 2.03, Math.PI),
    ])),
    exits: [backDoor(16, 7.5, "executiveLobby", "โถงผู้บริหาร")],
  },
  basketball: campusRoom("สนามบาส MSC"),
  pool: campusRoom("สระว่ายน้ำ MSC"),
  salesB: { ...officeRoom("ตึก B · ออฟฟิศ MCC เดิม (สำรอง)"), exits: [backDoor(24, 4, "quest", "SOC")] },
  dataCenter: campusRoom("ตึก E · Data Center"),
  salesC: officeRoom("ตึก C · HIS ฝ่ายขาย"),
  auditorium: {
    ...campusRoom("ตึก G · ชั้น 2 · หอประชุม", [0, 2, 4].flatMap(z => [-6,-4,-2,2,4,6].map(x => seat(x,z,Math.PI)))),
    exits: [stairs(-8.4, "canteen", 1)],
  },
  canteen: {
    ...campusRoom("ตึก G · ชั้น 1 · แคนทีน", canteenSeats),
    exits: [stairs(-8.4, "auditorium", 2)],
  },
  officeH: officeRoom("ตึก H · ออฟฟิศ"),
  warehouseHall: campusRoom("ตึก I · คลังสินค้า"),
  clubLobby: {
    ...campusRoom("ตึก J · ชั้น 1 · สโมสร"),
    exits: [backDoor(16, -2.5, "clubRestroom", "ห้องน้ำ"), stairs(7.7, "clubCanteen", 2)],
  },
  clubSauna1: {
    ...campusRoom("ตึก J · ชั้น 1 · ห้องซาวน่า", [-3, -1, 1, 3].map(x => seat(x, -4.45))),
    exits: [backDoor(16, 7.7, "clubLobby", "โถงสโมสร")],
  },
  clubRestroom: {
    ...campusRoom("ตึก J · ชั้น 1 · ห้องน้ำ"),
    exits: [backDoor(16, 7.7, "clubLobby", "โถงสโมสร")],
  },
  clubCanteen: {
    ...campusRoom("ตึก J · ชั้น 2 · แคนทีน", canteenSeats),
    exits: [stairs(-8.4, "clubLobby", 1), stairs(8.4, "club", 3)],
  },
  club: {
    ...campusRoom("ตึก J · ชั้น 3 · ห้องโยคะ"),
    exits: [backDoor(16, -8.3, "clubSauna3", "ห้องซาวน่า"), backDoor(16, -3.5, "fitnessRoom", "ห้องฟิตเนส"), stairs(8.4, "clubCanteen", 2)],
  },
  clubSauna3: {
    ...campusRoom("ตึก J · ชั้น 3 · ห้องซาวน่า", [-3, -1, 1, 3].map(x => seat(x, -4.45))),
    exits: [backDoor(16, 7.7, "club", "โถงชั้น 3")],
  },
  fitnessRoom: {
    ...campusRoom("ตึก J · ชั้น 3 · ห้องฟิตเนส"),
    exits: [backDoor(16, -4.5, "club", "ห้องโยคะ")],
  },
  clinic: campusRoom("Mockup · ห้องพยาบาล"),
  lactation: campusRoom("Mockup · ห้องให้นมบุตร"),
  officeK: officeRoom("ตึก K · ออฟฟิศ"),
});


export const campusElevatorBuildings = {
  B: { entry: "quest", upper: "salesB", use: "MCC · SOC", upperUse: "MCC · ออฟฟิศ", shaft: 7.6 },
  C: { entry: "salesC", use: "HIS · ฝ่ายขาย", floorLabels: ["SOC", "Office", "MCC"], shaft: 12.5 },
  E: { entry: "dataCenter", use: "Data Center", upperUse: "ออฟฟิศ", floorLabels: ["SOC", "ออฟฟิศ", "MCC"], shaft: 0 },
  H: { entry: "officeH", use: "ออฟฟิศ", shaft: 12.5 },
  I: { entry: "warehouseHall", use: "คลังสินค้า", upperUse: "ออฟฟิศ", shaft: 0 },
  K: { entry: "officeK", use: "ออฟฟิศ", shaft: 12.5 },
};
export const elevatorFloors = { A: buildingAFloors, D: buildingDFloors };
export const upperFloorTemplates = {};
for (const [bank, { entry, upper = entry, use, upperUse = use, floorLabels, shaft }] of Object.entries(campusElevatorBuildings)) {
  const ground = rooms[entry];
  elevatorFloors[bank] = [1, 2, 3].map(floor => {
    const id = floor === 1 ? entry : upper + floor;
    const label = `ชั้น ${floor} · ${floorLabels?.[floor - 1] ?? (floor === 1 ? use : upperUse)}`;
    const officeUpper = floor > 1 && (upperUse !== use || standardOfficeRooms.has(upper));
    const space = officeUpper ? officeRoom(label) : ground;
    const lift = { ...elevator(space.depth, floor, bank), x: officeUpper ? 12.5 : shaft };
    if (floor === 1) {
      ground.name = `ตึก ${bank} · ${label}`;
      ground.exits = [...(bank === "B" ? [] : ground.exits), lift];
    } else {
      rooms[id] = { ...space, name: `ตึก ${bank} · ${label}`, exits: [lift] };
      upperFloorTemplates[id] = officeUpper ? "office" : upper;
      if (officeUpper) standardOfficeRooms.add(id);
    }
    return { room: id, label, teams: [] };
  });
}

export const companyLogo = {
  salesB: "MCC", salesB2: "MCC", salesB3: "MCC", quest: "MCC",
  salesC: "HIS", salesC2: "HIS", salesC3: "HIS",
};

for (const [id, line] of Object.entries({
  clinic: "ห้องพยาบาลสำหรับพักและรับการปฐมพยาบาลค่ะ",
  lactation: "ห้องให้นมบุตรพร้อมมุมเปลี่ยนผ้าอ้อมค่ะ",
  cinema: "ห้องดูหนังตึก A เลือกที่นั่งหน้าจอฉายได้เลยค่ะ",
  coworkUpstairs: "ใช้บันไดด้านขวากลับไป Co-Working ชั้น 1 ได้ค่ะ",
  boardroom: "ยินดีต้อนรับสู่ห้องประชุมคณะกรรมการค่ะ",
  clubLobby: "ชั้น 1 มีโต๊ะปิงปอง ห้องซาวน่า และห้องน้ำ ใช้บันไดด้านขวาไปชั้น 2 ค่ะ",
  clubSauna1: "ยินดีต้อนรับสู่ห้องซาวน่าชั้น 1 ค่ะ",
  clubSauna3: "ยินดีต้อนรับสู่ห้องซาวน่าชั้น 3 ค่ะ",
  clubRestroom: "ห้องน้ำชั้น 1 ค่ะ",
  clubCanteen: "อุ่นอาหารที่ไมโครเวฟ และเลือกโต๊ะนั่งรับประทานได้เลยค่ะ",
  ceoOffice: "ยินดีต้อนรับสู่ห้องทำงาน CEO ภายในตึก A ค่ะ",
  pool: "กดไอคอนว่ายน้ำเพื่อเข้าคิว เมื่อครบ 5 คน ให้กดลูกศรซ้ายและขวาสลับกันให้เร็วที่สุดค่ะ",
  basketball: "กดชู้ตบาส แล้วจับจังหวะตอนตัวเลื่อนเข้าแถบสีเขียวครับ",
  dataCenter: "ยินดีต้อนรับสู่ Data Center ตึก E ค่ะ",
  salesB: "ยินดีต้อนรับสู่ฝ่ายขาย ตึก B",
  salesC: "ยินดีต้อนรับสู่ฝ่ายขาย ตึก C",
  canteen: "กดที่ไมโครเวฟเพื่ออุ่นอาหาร แล้วเลือกนั่งทานที่โต๊ะได้เลยค่ะ",
  auditorium: "เลือกโหมดสัมมนาหรือคอนเสิร์ตจากปุ่มควบคุมเวทีได้เลยค่ะ",
  officeH: "ยินดีต้อนรับสู่ออฟฟิศ ตึก H",
  warehouseHall: "เปิดรายการขายเพื่อขายผลผลิตจากสวนและรับ STK เข้ากระเป๋าค่ะ",
  club: "ฝึกโยคะบนเสื่อหรือเต้นแอโรบิกในโซนด้านซ้ายได้เลยค่ะ",
  fitnessRoom: "เลือกไอคอนลู่วิ่งเพื่อเริ่มวิ่ง โซนเวทอยู่ฝั่งซ้ายของห้องค่ะ",
  officeK: "ยินดีต้อนรับสู่ออฟฟิศ ตึก K",
})) roomHosts[id] = { x: standardOfficeRooms.has(id) ? .85 : -8.3, z: standardOfficeRooms.has(id) ? 5.4 : 4.9, outfit: "metro", ...(standardOfficeRooms.has(id) && { patrol: officePatrol }), line };

for (const [id, entry] of Object.entries(upperFloorTemplates)) {
  roomHosts[id] = { ...roomHosts[entry], line: `ยินดีต้อนรับสู่${rooms[id].name} ใช้ลิฟต์เพื่อเปลี่ยนชั้นได้ค่ะ` };
}

roomHosts.ceoOffice = { x: 1.9, z: -3.6, outfit: "blazer", line: "CEO · ยินดีต้อนรับสู่เมโทรซิสเต็มส์ครับ ขอให้สนุกกับการเรียนรู้และทำความรู้จักเพื่อนร่วมงานนะครับ" };
roomHosts.orientation = {
  x: buildingAReception.x, z: buildingAReception.z - 1.04, outfit: "metro", gender: "woman",
  marker: "ประชาสัมพันธ์", line: "ประชาสัมพันธ์ · ยินดีต้อนรับสู่ MSC ค่ะ สามารถเปิดคู่มือปฐมนิเทศ กดไอคอนที่ห้องดูหนังย่อทางซ้าย หรือขึ้นลิฟต์ไปชั้นผู้บริหารได้ค่ะ",
};
roomHosts.executiveLobby = {
  x: buildingASecretary.x, z: buildingASecretary.z - 1.04, outfit: "smart", gender: "woman",
  marker: "เลขานุการ", line: "เลขานุการ · สวัสดีค่ะ บริเวณนี้มีห้อง CEO ห้อง DCEO และห้องกรรมการ เชิญนั่งรอที่โซฟากลางโถงได้ค่ะ",
};
export const dceoTeam = [
  { name: "นายวนารักษ์ เอกชัย", portrait: "wanarak", role: "ประธานเจ้าหน้าที่สายงานทรัพยากรบุคคล", x: -2.9, z: -1.32, facing: 0,
    line: "สวัสดีครับ ยินดีต้อนรับสู่ห้อง DCEO ครับ" },
  { name: "นายสุรเดช เลิศธรรมจักร์", portrait: "suradet", role: "ประธานเจ้าหน้าที่สายงานธุรกิจ", x: 0, z: -1.32, facing: 0,
    line: "สวัสดีครับ ยินดีที่ได้พบกันในออฟฟิศครับ" },
  { name: "นางสาวสุเมตตา จิตต์ศิริผล", portrait: "sumateta", role: "ประธานเจ้าหน้าที่สายงานบัญชี การเงินและธุรการ", x: -3.95, z: .4, facing: Math.PI / 2, woman: true,
    line: "สวัสดีค่ะ เชิญเข้ามาทักทายและนั่งที่โต๊ะประชุมได้เลยค่ะ" },
  { name: "นางอรวรรณ ใช่วิวัฒน์", portrait: "orawan", role: "ประธานเจ้าหน้าที่สายงานปฏิบัติการ", x: 3.95, z: .4, facing: -Math.PI / 2, woman: true,
    line: "สวัสดีค่ะ ยินดีต้อนรับสู่ชั้นผู้บริหารค่ะ" },
];
roomHosts.dceoOffice = { ...dceoTeam[0], outfit: "blazer", line: "ยินดีต้อนรับสู่ห้อง DCEO ครับ เลือกที่ตัวละครเพื่อดูชื่อและสายงานได้" };
export const exerciseSpots = {
  yoga: { room: "club", x: 0, z: .9, label: "ฝึกโยคะ", icon: "🧘" },
  aerobics: { room: "club", x: -6.55, z: 1.1, label: "เต้นแอโรบิก", icon: "🎵" },
  fitness: { room: "fitnessRoom", x: 5.4, z: -2.55, label: "วิ่งบนลู่วิ่ง", icon: "🏃" },
};
export function binSpot(room, index) {
  const lift = buildingDElevator(room);
  if (lift) return { x: lift.x + 1.9 + index * .72, z: lift.z };
  return { x: room.width / 2 - (room === rooms.cowork ? 3.3 : 4.4) + index * .82, z: room.depth / 2 - .75 };
}
