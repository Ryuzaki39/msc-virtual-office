import { incidentTypes, officeFees, socInterval } from "./office-event-data.js";

const stateKey = "msc-virtual-office-v18-soc";
const timingKey = stateKey + "-play";
const responseTime = 45;
const repeatCooldown = 10 * 60;

function storedIncident() {
  try {
    const state = JSON.parse(localStorage.getItem(stateKey) ?? "null");
    if (state && Object.hasOwn(incidentTypes, state.type) && /^[a-f0-9-]{36}$/i.test(state.id)) return state;
  } catch {}
  return null;
}

export function createSocEvents({ wallet, interrupt, notify }) {
  const get = (id) => document.getElementById(id);
  const dialog = get("soc-alert");
  const panel = get("soc-panel");
  const openButton = get("soc-room-open");
  const respond = get("soc-respond");
  const defer = get("soc-defer");
  const countdown = get("soc-countdown");
  const expense = officeFees.security.cost;
  let incident = storedIncident();
  let seconds = 0;
  let cooldown = 0;
  let lastActivity = -Infinity;
  let busy = false;
  let remaining = responseTime;
  let shouldOpen = Boolean(incident);
  let dismissed = false;
  try {
    const saved = JSON.parse(sessionStorage.getItem(timingKey) ?? "{}");
    seconds = Number.isFinite(saved.seconds) ? Math.max(0, saved.seconds) : 0;
    cooldown = Number.isFinite(saved.cooldown) ? Math.max(0, saved.cooldown) : 0;
    if (incident?.id === saved.id && Number.isFinite(saved.remaining)) {
      remaining = Math.max(0, Math.min(responseTime, saved.remaining));
    }
  } catch {}

  function saveTiming() {
    try { sessionStorage.setItem(timingKey, JSON.stringify({ id: incident?.id, seconds, cooldown, remaining })); } catch {}
  }

  function draw() {
    const details = incident && incidentTypes[incident.type];
    openButton.textContent = details ? "⚠ แจ้งเตือน SOC" : "เปิดจอเฝ้าระวัง";
    openButton.dataset.alert = String(Boolean(incident));
    panel.hidden = !details;
    if (!details) return;
    get("soc-event-title").textContent = details.title;
    get("soc-event-description").textContent = details.description;
    respond.textContent = details.response + ` · ${expense} STK`;
    respond.disabled = busy;
    defer.disabled = busy;
    countdown.textContent = `หากไม่กดป้องกันใน ${remaining} วินาทีที่เล่น จะเสีย STK ทั้งกระเป๋า`;
  }

  function show() {
    if (dialog.open || document.querySelector("dialog[open]")) return;
    interrupt();
    draw();
    dialog.showModal();
    shouldOpen = false;
  }

  async function resolve(automatic) {
    if (busy || !incident) return;
    const current = incident;
    busy = true;
    draw();
    try {
      const amount = await wallet.charge(automatic ? "security-loss" : "security", current.id);
      if (incident?.id === current.id) {
        incident = null;
        try {
          if (storedIncident()?.id === current.id) localStorage.removeItem(stateKey);
        } catch {}
      }
      seconds = 0;
      cooldown = repeatCooldown;
      if (dialog.open) dialog.close();
      notify(automatic ? `พลาดการป้องกัน · เสีย ${amount} STK ทั้งกระเป๋า` : `SOC ควบคุมเหตุจำลองแล้ว · ใช้ ${amount} STK`);
    } catch {
      remaining = responseTime;
      notify("ยังบันทึกค่ารับมือ SOC ไม่สำเร็จ");
    } finally {
      busy = false;
      saveTiming();
      draw();
    }
  }

  function tick(playing) {
    if (!playing || document.hidden || (!incident && performance.now() - lastActivity > 45000 && !dialog.open)) return;
    if (!incident && cooldown > 0) cooldown--;
    if (!incident && cooldown === 0 && ++seconds >= socInterval(wallet.balance())) {
      const shared = storedIncident();
      if (shared) {
        incident = shared;
      } else {
        incident = { id: crypto.randomUUID(), type: Math.random() < .5 ? "ransomware" : "intrusion" };
        try { localStorage.setItem(stateKey, JSON.stringify(incident)); } catch {}
      }
      seconds = 0;
      remaining = responseTime;
      shouldOpen = true;
      dismissed = false;
      draw();
    }
    if (incident && shouldOpen && !dismissed) show();
    if (incident && !shouldOpen && !busy) {
      if (remaining > 0) remaining--;
      if (remaining === 0) void resolve(true);
      else if (dialog.open) draw();
    }
    saveTiming();
  }

  function activity() { lastActivity = performance.now(); }
  window.addEventListener("pointerdown", activity);
  window.addEventListener("keydown", activity);
  window.addEventListener("storage", (event) => {
    if (event.key !== stateKey) return;
    const updated = storedIncident();
    if (updated?.id === incident?.id) return;
    incident = updated;
    shouldOpen = Boolean(incident);
    dismissed = false;
    if (incident) remaining = responseTime;
    else {
      seconds = 0;
      cooldown = repeatCooldown;
      if (dialog.open) dialog.close();
    }
    saveTiming();
    draw();
  });
  openButton.addEventListener("click", show);
  dialog.addEventListener("close", () => {
    if (!incident) return;
    dismissed = true;
    saveTiming();
  });
  respond.addEventListener("click", () => void resolve(false));
  defer.addEventListener("click", () => dialog.close());
  draw();
  return { dialog, tick, activity };
}
