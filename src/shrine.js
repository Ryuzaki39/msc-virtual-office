export function shrineControl(token) {
  const dialog = document.querySelector("#shrine");
  const shake = dialog.querySelector("#shake");
  const fortune = dialog.querySelector("#fortune");
  const form = dialog.querySelector("#wish-form");
  const field = dialog.querySelector("#wish");
  const status = dialog.querySelector("#wish-status");
  const slips = ["วันนี้เหมาะกับการเริ่มต้นสิ่งที่ตั้งใจไว้", "เพื่อนร่วมงานจะช่วยให้เรื่องยากกลายเป็นเรื่องง่าย", "คำถามเล็ก ๆ จะพาไปพบโอกาสใหม่", "สิ่งที่ค่อย ๆ ลงมือทำ จะค่อย ๆ เห็นผล", "ลองแบ่งปันไอเดียดี ๆ ให้คนข้างโต๊ะ"];
  shake.onclick = () => {
    shake.disabled = true;
    dialog.querySelector(".shrine-stick").classList.add("shaking");
    fortune.textContent = "กำลังเขย่า…";
    setTimeout(() => {
      const i = Math.floor(Math.random()*slips.length);
      fortune.textContent = `ใบที่ ${i+1} · ${slips[i]}`;
      dialog.querySelector(".shrine-stick").classList.remove("shaking");
      shake.disabled = false;
    }, 570);
  };
  let requestId;
  field.oninput = () => { requestId = null; status.textContent = ""; };
  form.onsubmit = async event => {
    event.preventDefault();
    const message = field.value.trim();
    if (!message) { status.textContent = "กรุณาเขียนคำอธิษฐานก่อนส่ง"; return; }
    const button = form.querySelector("button");
    if (button.disabled) return;
    requestId ??= crypto.randomUUID().replaceAll("-", "");
    button.disabled = field.disabled = true;
    try {
      const response = await fetch("/api/wish", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({token, requestId, message})});
      if (!response.ok) throw Error();
      field.value = ""; requestId = null;
      status.textContent = "ส่งแล้ว";
    } catch { status.textContent = "ยังส่งไม่สำเร็จ ลองอีกครั้งได้ค่ะ"; }
    finally { button.disabled = field.disabled = false; }
  };
  return () => dialog.showModal();
}
