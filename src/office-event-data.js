export const officeFees = {
  security: { cost: 50, title: "ค่ารับมือเหตุไซเบอร์ · SOC" },
  "security-loss": { cost: Infinity, title: "สูญเสีย STK ทั้งกระเป๋า · เหตุจำลอง SOC" },
  cleaning: { cost: 20, title: "ค่าทำความสะอาด · แม่บ้าน" },
};

export function socInterval(balance) {
  if (balance >= 600) return 3 * 60;
  if (balance >= 250) return 6 * 60;
  return Infinity;
}

export const incidentTypes = {
  ransomware: {
    title: "ตรวจพบมัลแวร์เรียกค่าไถ่ (Ransomware)",
    description: "ระบบจำลองแจ้งว่าเครื่องสำนักงานบางเครื่องเปิดไฟล์งานไม่ได้ และพบข้อความเรียกค่าไถ่ในเกม",
    response: "ให้ SOC แยกเครื่องที่ได้รับผลกระทบ",
  },
  intrusion: {
    title: "ตรวจพบการเจาะระบบ",
    description: "ระบบจำลองตรวจพบการเข้าสู่ระบบผิดปกติและกิจกรรมที่ไม่ตรงกับสิทธิ์ของบัญชีในเกม",
    response: "ให้ SOC ระงับการเข้าถึงที่ผิดปกติ",
  },
};
