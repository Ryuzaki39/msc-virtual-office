export const avatarOptions = {
  gender: { man: "ชาย", woman: "หญิง", neutral: "ไม่ระบุ" },
  outfit: { metro: "เสื้อโปโล Metro Blue", blazer: "เบลเซอร์กรมท่า", casual: "เสื้อฮู้ดสีเขียว", smart: "เสื้อเชิ้ตสีครีม", dress: "เดรสสีแดง", jacket: "แจ็กเก็ตยีนส์" },
  hair: { short: "ผมสั้น", bob: "ผมบ๊อบ", long: "ผมยาว", ponytail: "มัดหางม้า", bun: "มัดมวย" },
  hairColor: { black: "ดำ", brown: "น้ำตาล", chestnut: "น้ำตาลแดง", blond: "บลอนด์", ash: "เทาหม่น" },
  clip: { none: "ไม่ติดกิ๊บ", gold: "กิ๊บทอง", pink: "กิ๊บชมพู", blue: "กิ๊บฟ้า" },
  glasses: { none: "ไม่ใส่แว่น", frame: "แว่นกรอบดำ", round: "แว่นทรงกลม" },
  wings: { none: "ไม่ใส่ปีก", metro: "ปีก Metro Blue" },
  pet: { none: "ไม่มีสัตว์เลี้ยง", metro: "น้องเมโทร" },
  hat: { none: "ไม่ใส่หมวก", cap: "หมวกแก๊ป", beanie: "หมวกไหมพรม" },
};

export const defaultAvatar = { gender: "man", outfit: "metro", hair: "short", hairColor: "black", clip: "none", glasses: "none", hat: "none", wings: "none", pet: "none" };

export function normalizeAvatar(style) {
  return Object.fromEntries(Object.entries(avatarOptions).map(([field, choices]) => {
    const value = style?.[field];
    return [field, typeof value === "string" && Object.hasOwn(choices, value) ? value : field === "hair" && style?.gender === "woman" ? "bob" : defaultAvatar[field]];
  }));
}
