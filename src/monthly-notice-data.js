export const firstMissionTitle = "ปฐมนิเทศพนักงาน MSC";
export const firstMissionDescription = "เข้า Policy Library และคลิกเปิดนโยบายอย่างน้อยหนึ่งฉบับ จากนั้นผ่าน e-Learning 3 เรื่อง ได้แก่ การให้และรับของขวัญ ความขัดแย้งทางผลประโยชน์ และการใช้ข้อมูลภายใน แล้วตอบคำถามท้ายด่าน 3 ข้อ";
export const firstMissionQuests = ["gifts", "conflict", "insider"];

export const defaultNotice = {
  id: "msc-orientation-v3",
  month: 1,
  title: firstMissionTitle,
  body: firstMissionDescription,
};

export function questIsOpen(rule, index, now = Date.now()) {
  return (rule?.unlocked ?? index === 0) &&
    (rule?.opensAt == null || now >= rule.opensAt) &&
    (rule?.closesAt == null || now < rule.closesAt);
}

export function completedMonthlyQuest(ledger, index, epoch) {
  return ledger.some(entry => entry.id === index &&
    ((entry.kind === "earn" && !epoch) || (entry.kind === "complete" && entry.epoch === epoch)));
}
