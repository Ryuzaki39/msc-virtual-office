const policies = {
  gifts: { title: "การให้หรือรับของขวัญ เงินสนับสนุน หรือการบริจาคเพื่อการกุศล 2569", path: "/policies/gifts-sponsorship-donation-2569.pdf", pages: 2 },
  whistleblowing: { title: "การแจ้งเบาะแสหรือข้อร้องเรียน 2569", path: "/policies/whistleblowing-2569.pdf", pages: 3 },
};

export function createOfficeActivities(onDrink) {
  const get = (id) => document.getElementById(id);
  const dialog = get("office-activity");
  const title = get("office-activity-title");
  const body = get("office-activity-body");
  const status = get("office-activity-status");
  const toast = get("office-toast");
  let selectedDocument = "gifts";
  let printState = "";
  let printing = false;
  let toastTimer;

  function node(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  }

  function button(text, callback) {
    const element = node("button", text);
    element.type = "button";
    element.addEventListener("click", callback);
    return element;
  }

  function notify(message) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 3800);
  }

  function renderPrinter() {
    const label = node("label", "เลือกนโยบาย MSC");
    const select = node("select", "");
    for (const [key, policy] of Object.entries(policies)) {
      select.add(new Option(policy.title, key, false, key === selectedDocument));
    }
    const preview = document.createElement("iframe");
    preview.className = "office-policy-preview";
    const link = node("a", "เปิด PDF สำหรับอ่านหรือพิมพ์");
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    function showPolicy() {
      const { path, title } = policies[selectedDocument];
      preview.title = title;
      preview.src = path;
      link.href = path;
    }
    select.disabled = printing;
    select.addEventListener("change", () => {
      selectedDocument = select.value;
      showPolicy();
    });
    label.append(select);
    const print = button("พิมพ์จำลองในเกม", () => {
      printing = true;
      select.disabled = print.disabled = true;
      status.textContent = "กำลังพิมพ์…";
      const { title, pages } = policies[selectedDocument];
      setTimeout(() => {
        printing = false;
        printState = `พิมพ์จำลองเสร็จแล้ว · ${title} · ${pages} หน้า`;
        if (!dialog.open || dialog.dataset.activity !== "printer") return;
        body.querySelector("select").disabled = false;
        body.querySelector("button").disabled = false;
        status.textContent = printState;
      }, 650);
    });
    print.disabled = printing;
    status.textContent = printing ? "กำลังพิมพ์…" : printState;
    showPolicy();
    body.replaceChildren(label, preview, link, print);
  }

  function renderWater() {
    const description = node("p", "เลือกอุณหภูมิน้ำ แล้วตัวละครจะยกแก้วดื่ม");
    const controls = node("div", "");
    controls.className = "office-water-options";
    for (const drink of ["น้ำเย็น", "น้ำอุณหภูมิห้อง"]) {
      controls.append(button(`กด${drink}`, () => {
        dialog.close();
        onDrink();
        notify(`รับ${drink}แล้ว`);
      }));
    }
    body.replaceChildren(description, controls);
  }

  function open(id, label) {
    dialog.dataset.activity = id;
    title.textContent = label;
    status.textContent = "";
    if (id === "printer") renderPrinter();
    else renderWater();
    dialog.showModal();
  }

  dialog.addEventListener("close", () => body.replaceChildren());
  return { dialog, open, notify };
}
