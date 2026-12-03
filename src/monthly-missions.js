import { shotReward } from "./basketball-rules.js";
import { estateAction, newEstate } from "./estate-data.js";
import { officeFees } from "./office-event-data.js";
import { additionalQuestions, orientationQuestions } from "./monthly-questions.js";
import { quests } from "./quest-data.js";
import { completedMonthlyQuest, defaultNotice, firstMissionTitle, firstMissionQuests, questIsOpen } from "./monthly-notice-data.js";
import { missions, months, missionPoints, rewards } from "./monthly-mission-data.js";

const ranks = [
  { title: "พนักงานจูเนียร์", minimum: 0 },
  { title: "พนักงานซีเนียร์", minimum: 3 },
  { title: "ผู้จัดการ", minimum: 6 },
  { title: "ผู้บริหาร", minimum: 9 },
];

const storageKey = "msc-virtual-office-v18-missions-2570";
const dateFormat = new Intl.DateTimeFormat("th-TH", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok",
});
const rewardById = new Map(rewards.map((reward) => [reward.id, reward]));
const points = ({ kind, id, amount }) => {
  if (kind === "earn") return missionPoints;
  if (kind === "complete") return 0;
  if (kind === "estate") return amount;
  if (kind === "basketball") return shotReward;
  return kind === "redeem" ? -rewardById.get(id).cost : -amount;
};

function readWallet() {
  const estate = newEstate();
  try {
    const entries = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    const seen = new Set();
    let balance = 0;
    const ledger = entries.filter((entry) => {
      if (!entry || !Number.isFinite(new Date(entry.at).getTime())) return false;
      const { kind, id } = entry;
      const key = (kind === "security-loss" ? "security" : kind) + ":" + id +
        (kind === "complete" ? ":" + entry.epoch : "");
      if (seen.has(key)) return false;
      if (kind === "estate") {
        const operation = estateAction(estate, entry, balance);
        if (!operation.apply || operation.amount !== entry.amount || typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id)) return false;
        operation.apply();
        seen.add(key);
        balance += operation.amount;
        return true;
      }
      const fee = Object.hasOwn(officeFees, kind) ? officeFees[kind] : null;
      const validMonth = Number.isInteger(id) && id >= 0 && id < missions.length;
      const valid = kind === "earn" ? validMonth
        : kind === "complete" ? validMonth && Number.isSafeInteger(entry.epoch) && entry.epoch >= 0
        : kind === "redeem" ? rewardById.has(id) && balance >= rewardById.get(id).cost
          : kind === "basketball" ? typeof id === "string" && /^[a-f0-9-]{36}$/.test(id)
          : fee && typeof id === "string" && /^[a-f0-9-]{36}$/i.test(id)
            && Number.isInteger(entry.amount) && entry.amount >= 0 && entry.amount <= Math.min(fee.cost, balance);
      if (!valid) return false;
      seen.add(key);
      balance += points(entry);
      return true;
    });
    return { ledger, estate };
  } catch {
    return { ledger: [], estate: newEstate() };
  }
}

function create(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}

function action(text, callback, className) {
  const button = create("button", text, className);
  button.type = "button";
  button.addEventListener("click", callback);
  return button;
}

const libraryKey = "msc-virtual-office-v18-orientation-library";
const rulesKey = "msc-virtual-office-v18-monthly-rules";
const noticeKey = "msc-virtual-office-v18-dismissed-mission-banner";

export function createMonthlyMissions({ onOpen, passed, travel, editAvatar }) {
  const dialog = document.getElementById("monthly-dialog");
  const content = document.getElementById("monthly-content");
  const balanceLabel = document.getElementById("monthly-balance");
  const balanceButton = document.getElementById("monthly-wallet-open");
  const levelLabel = document.getElementById("profile-level");
  const banner = document.getElementById("mission-banner");
  const rankLabel = document.getElementById("office-rank");
  const announce = document.getElementById("monthly-status");
  const tabs = [...dialog.querySelectorAll("[data-monthly-view]")];
  let view = "missions";
  let month = 0;
  let pending = false;
  let rewardToConfirm;
  let reviewMonth = -1;
  let { ledger, estate } = readWallet();
  const quizzes = new Map();
  let libraryRead = false;
  let notice = defaultNotice;
  let seenNotice;
  let rulesRequest;
  let clockOffset = 0;
  let lastOpenSignature;
  try {
    libraryRead = localStorage.getItem(libraryKey) === "yes";
    seenNotice = localStorage.getItem(noticeKey);
    const cached = JSON.parse(localStorage.getItem(rulesKey) ?? "null");
    if (cached?.questSettings) notice = cached;
  } catch {}

  const libraryStatus = document.getElementById("library-reading-status");
  function showLibraryStatus() {
    libraryStatus.textContent = libraryRead ? "✓ บันทึกการเปิดอ่านแล้ว" : "";
  }
  showLibraryStatus();
  for (const link of document.querySelectorAll("[data-library-reading]")) {
    const markRead = (event) => {
      if (event.type === "auxclick" && event.button !== 1) return;
      if (libraryRead) return;
      libraryRead = true;
      try { localStorage.setItem(libraryKey, "yes"); } catch {}
      showLibraryStatus();
      render();
    };
    link.addEventListener("click", markRead);
    link.addEventListener("auxclick", markRead);
  }
  const orientationReady = () => libraryRead && firstMissionQuests.every(passed);

  const has = (kind, id) => ledger.some((entry) => entry.kind === kind && entry.id === id);
  const ruleFor = index => notice.questSettings?.[index + 1];
  const epochFor = index => ruleFor(index)?.epoch ?? 0;
  const passedMonth = index => completedMonthlyQuest(ledger, index, epochFor(index));
  const locked = index => !passedMonth(index) && !questIsOpen(ruleFor(index), index, Date.now() + clockOffset);
  const nextMission = () => missions.findIndex((_, index) => !passedMonth(index) && !locked(index));
  const stagesPassed = () => missions.reduce((total, _, index) => total + Number(passedMonth(index)), 0);
  const questionsFor = index => notice.questSettings?.[index + 1]?.questions ??
    (index === 0 ? orientationQuestions : [missions[index], ...additionalQuestions[index]]);
  const currentRank = () => ranks.findLast(({ minimum }) => minimum <= stagesPassed());
  const balance = () => ledger.reduce((total, entry) => total + points(entry), 0);

  const withLedgerLock = (save) => navigator.locks ? navigator.locks.request(storageKey, save) : save();

  async function transactEstate(action, item, plot, position) {
    const message = await withLedgerLock(() => {
      ({ ledger, estate } = readWallet());
      const entry = { kind: "estate", id: crypto.randomUUID(), at: Date.now(), action, item, plot, position };
      const operation = estateAction(estate, entry, balance());
      if (!operation.apply) return operation.error;
      entry.amount = operation.amount;
      entry.label = operation.label;
      const updated = [...ledger, entry];
      localStorage.setItem(storageKey, JSON.stringify(updated));
      operation.apply();
      ledger = updated;
      return operation.message;
    });
    render();
    return message;
  }

  async function creditBasket(id) {
    await withLedgerLock(() => {
      ({ ledger, estate } = readWallet());
      if (has("basketball", id)) return;
      const updated = [...ledger, { kind: "basketball", id, at: Date.now() }];
      localStorage.setItem(storageKey, JSON.stringify(updated));
      ledger = updated;
    });
    render();
  }

  async function charge(kind, id) {
    const fee = officeFees[kind];
    const amount = await withLedgerLock(() => {
      ({ ledger, estate } = readWallet());
      const isSecurity = kind === "security" || kind === "security-loss";
      const previous = ledger.find(entry => entry.id === id &&
        (entry.kind === kind || isSecurity && (entry.kind === "security" || entry.kind === "security-loss")));
      if (previous) return previous.amount;
      const debit = Math.min(fee.cost, balance());
      const updated = [...ledger, { kind, id, at: Date.now(), amount: debit }];
      localStorage.setItem(storageKey, JSON.stringify(updated));
      ledger = updated;
      return debit;
    });
    render();
    return amount;
  }

  async function record(kind, id) {
    if (pending) return;
    pending = true;
    announce.textContent = "";
    function save() {
      ({ ledger, estate } = readWallet());
      if (kind === "earn" ? passedMonth(id) : has(kind, id)) return kind === "earn" ? "ภารกิจนี้ผ่านแล้ว" : "คุณแลกรางวัลนี้แล้ว";
      if (kind === "earn" && id === 0 && !orientationReady()) return "ทำรายการปฐมนิเทศให้ครบก่อนรับ STK";
      if (kind === "earn" && quizzes.get(id)?.index !== 3) return "ตอบให้ครบทั้ง 3 ข้อก่อนรับ STK";
      if (kind === "earn" && locked(id)) return "ภารกิจเดือนนี้ยังไม่เปิด";
      const reward = rewardById.get(id);
      if (kind === "redeem" && balance() < reward.cost) return "STK คงเหลือไม่พอ";
      const previousRank = currentRank();
      const at = Date.now();
      const pays = kind === "earn" && !has("earn", id);
      const currentLedger = ledger.filter(entry => entry.kind !== "complete" || entry.epoch >= epochFor(entry.id));
      const updated = kind === "earn"
        ? [...currentLedger, { kind: "complete", id, at, epoch: epochFor(id) }, ...(pays ? [{ kind, id, at }] : [])]
        : [...currentLedger, { kind, id, at }];
      localStorage.setItem(storageKey, JSON.stringify(updated));
      ledger = updated;
      if (kind === "redeem") return `แลกสำเร็จ รับ ${reward.title}`;
      const next = nextMission();
      const unlock = next === -1 ? (stagesPassed() === missions.length ? "ผ่านครบ 12 ด่านแล้ว!" : "รอภารกิจถัดไปเปิด") : `เล่นด่าน ${next + 1} ต่อได้`;
      const rank = currentRank();
      return `${pays ? "รับ +" + missionPoints + " STK" : "บันทึกว่าผ่านภารกิจแล้ว"} · ${unlock}${rank === previousRank ? "" : " เลื่อนตำแหน่งเป็น" + rank.title + "!"}`;
    }
    try {
      if (kind === "earn" && !await refreshRules()) {
        announce.textContent = "ตรวจสอบสถานะ Quest ไม่ได้ กรุณาเชื่อมต่อแล้วลองอีกครั้ง";
      } else announce.textContent = await withLedgerLock(save);
    } catch {
      announce.textContent = "บันทึกไม่ได้ กรุณาตรวจว่าเบราว์เซอร์อนุญาตให้บันทึกข้อมูล แล้วลองอีกครั้ง";
    } finally {
      pending = false;
    }
    rewardToConfirm = undefined;
    render();
    const heading = content.querySelector("#mission-stage-title") ?? content.querySelector("h3");
    if (dialog.open && heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }

  function renderMission() {
    const mission = missions[month];
    const completed = passedMonth(month);
    const doneCount = stagesPassed();
    const next = nextMission();
    const hero = create("section", "", "mission-hero");
    const tagline = create("p", "MSC COMPLIANCE QUEST", "mission-tagline");
    const headline = create("h3", "ปลดล็อกเส้นทางสายอาชีพ");
    const progress = create("progress", "");
    progress.max = missions.length;
    progress.value = doneCount;
    progress.setAttribute("aria-label", "ความคืบหน้าภารกิจ");
    const orbit = create("span", "✦", "mission-star");
    orbit.setAttribute("aria-hidden", "true");
    hero.append(tagline, headline, create("p", `ผ่านแล้ว ${doneCount} / ${missions.length} ด่าน`), progress, orbit);
    function selectMission(index, focusTarget = "button") {
      if (locked(index) || pending) return;
      month = index;
      announce.textContent = "";
      render();
      const target = content.querySelector(focusTarget === "button" ? `[data-mission="${index}"]` : "#mission-stage-title");
      target.focus();
      if (focusTarget === "heading") target.scrollIntoView({ block: "nearest" });
    }
    const ladder = create("ol", "", "office-rank-ladder");
    ladder.setAttribute("aria-label", "เส้นทางตำแหน่งในเกม");
    const rank = currentRank();
    for (const step of ranks) {
      const li = create("li", "");
      if (rank === step) li.setAttribute("aria-current", "step");
      li.append(create("strong", step.title), create("small", step.minimum ? `ผ่าน ${step.minimum} ด่าน` : "เริ่มต้น"));
      ladder.append(li);
    }
    const path = create("div", "", "mission-path");
    path.setAttribute("role", "group");
    path.setAttribute("aria-label", "แผนที่ด่าน");
    for (const [index, label] of months.entries()) {
      const isLocked = locked(index);
      const passed = passedMonth(index);
      const status = isLocked ? "ล็อก" : passed ? "ผ่านแล้ว" : "พร้อมเล่น";
      const button = action("", () => selectMission(index), "mission-stop");
      button.dataset.mission = index;
      button.dataset.state = isLocked ? "locked" : passed ? "passed" : "open";
      button.disabled = isLocked;
      if (index === month) button.setAttribute("aria-current", "step");
      const icon = create("span", isLocked ? "🔒" : passed ? "✓" : "✦", "mission-stop-icon");
      icon.setAttribute("aria-hidden", "true");
      button.append(
        icon,
        create("strong", `ด่าน ${String(index + 1).padStart(2, "0")}`),
        create("span", label),
        create("small", status),
      );
      path.append(button);
    }
    const panel = create("section", "", "monthly-card");
    const title = create("h3", month === 0 ? firstMissionTitle : mission.title);
    title.id = "mission-stage-title";
    title.tabIndex = -1;
    panel.classList.add("mission-stage");
    panel.append(create("p", `ด่าน ${month + 1} · ${months[month]}`, "mission-stage-month"), title,
      create("strong", completed ? "✓ ผ่านแล้ว" : has("earn", month) ? "รางวัลเดือนนี้รับไปแล้ว" : `★ +${missionPoints} STK`, "monthly-points"));
    if (locked(month)) panel.append(create("p", "ภารกิจเดือนนี้ยังไม่เปิด"));
    else if (month === 0) panel.append(renderOrientation());
    if (completed) {
      if (reviewMonth === month) {
        panel.append(renderQuiz(month, questionsFor(month), true));
      } else {
        panel.append(action("ทบทวนคำถาม 3 ข้อ", () => {
          quizzes.delete(month);
          reviewMonth = month;
          render();
          content.querySelector(".mission-quiz .mission-stage-month")?.focus();
        }));
      }
      if (next !== -1) panel.append(action(`ไปด่าน ${next + 1} · ${months[next]}`, () => selectMission(next, "heading"), "monthly-primary mission-next"));
    } else if (!locked(month) && (month !== 0 || orientationReady())) {
      panel.append(renderQuiz(month, questionsFor(month)));
    }
    const fragment = document.createDocumentFragment();
    fragment.append(hero);
    if (notice.month === month + 1 && notice.body) {
      const details = create("details", "", "mission-announcement-details");
      details.append(create("summary", `ประกาศ · ${notice.title}`), create("p", notice.body));
      fragment.append(details);
    }
    fragment.append(ladder, path, panel);
    return fragment;
  }

  function renderOrientation() {
    const section = create("div", "", "orientation");
    const list = create("ul", "", "orientation-list");
    const tasks = [
      { title: "ศึกษาเอกสารใน Policy Library", done: libraryRead },
      ...firstMissionQuests.map((id) => ({ title: quests.find((quest) => quest.id === id).title, done: passed(id) })),
    ];
    for (const task of tasks) {
      const row = create("li", "");
      row.append(create("span", task.title), create("strong", task.done ? "✓ เสร็จแล้ว" : "รอดำเนินการ"));
      if (task.done) row.dataset.done = "";
      list.append(row);
    }
    const actions = create("div", "", "orientation-actions");
    function go(next) {
      dialog.close();
      travel(next);
    }
    actions.append(action("ไป Policy Library", () => go("library")), action("ไป e-Learning", () => go("learning")));
    section.append(create("p", "คลิกเปิดนโยบายหนึ่งฉบับใน Library และผ่านแบบทดสอบ e-Learning ทั้ง 3 เรื่อง"), list, actions);
    return section;
  }

  function renderQuiz(id, questions, reviewing = false) {
    const state = quizzes.get(id) ?? { index: 0, confirmed: false };
    quizzes.set(id, state);
    const section = create("section", "", "mission-quiz");
    const progress = create("p", state.index === questions.length
      ? "ตอบถูกครบ 3 ข้อ" : `คำถาม ${state.index + 1} / ${questions.length}`, "mission-stage-month");
    progress.tabIndex = -1;
    section.append(progress);
    if (state.index === questions.length) {
      if (reviewing) {
        section.append(action("จบการทบทวน", () => { reviewMonth = -1; render(); }, "monthly-primary"));
        return section;
      }
      const claim = action(has("earn", id) ? "บันทึกการผ่านภารกิจ" : `รับ ${missionPoints} STK`, () => void record("earn", id), "monthly-primary");
      claim.disabled = pending;
      section.append(claim);
      return section;
    }
    const { scenario, options, correct, reason } = questions[state.index];
    const feedback = create("p", state.confirmed ? `✓ ตอบถูก · ${reason}` : "", "monthly-feedback");
    feedback.setAttribute("role", "status");
    const choices = create("div", "", "quest-options");
    const next = action(state.index === questions.length - 1 ? "สรุปผล" : "ข้อถัดไป", () => {
      state.index++;
      state.confirmed = false;
      render();
      content.querySelector(".mission-quiz .mission-stage-month")?.focus({ preventScroll: true });
      content.querySelector(".mission-quiz")?.scrollIntoView({ block: "nearest" });
    }, "monthly-primary");
    next.hidden = !state.confirmed;
    for (const [index, label] of options.entries()) {
      const option = action(label, () => {
        if (state.confirmed || pending) return;
        if (index !== correct) {
          option.dataset.result = "incorrect";
          feedback.textContent = "ลองอีกครั้ง ลองเลือกแนวทางที่จัดการความเสี่ยงได้ตรงจุดที่สุด";
          return;
        }
        state.confirmed = true;
        for (const sibling of choices.children) {
          sibling.disabled = true;
          delete sibling.dataset.result;
        }
        option.dataset.result = "correct";
        feedback.textContent = `✓ ตอบถูก · ${reason}`;
        next.hidden = false;
        next.focus();
      });
      if (state.confirmed) {
        option.disabled = true;
        if (index === correct) option.dataset.result = "correct";
      }
      choices.append(option);
    }
    section.append(create("p", scenario), choices, feedback, next);
    return section;
  }

  function renderRewards() {
    const list = create("div", "", "monthly-rewards");
    for (const reward of rewards) {
      const card = create("section", "", "monthly-card");
      const icon = create("span", reward.icon, "monthly-reward-icon");
      icon.setAttribute("aria-hidden", "true");
      card.append(icon, create("h3", reward.title), create("strong", `★ ${reward.cost} STK`, "monthly-points"));
      const owned = has("redeem", reward.id);
      if (reward.accessory) card.append(create("p", "ใช้ได้ในเมนูปรับแต่งอวาตาร์"));
      if (owned && reward.accessory) {
        card.append(action("ไปปรับแต่งอวาตาร์", () => { dialog.close(); editAvatar(); }, "monthly-primary"));
      } else if (rewardToConfirm === reward.id) {
        card.dataset.confirming = "";
        card.append(
          create("p", `ใช้ ${reward.cost} STK · คงเหลือ ${balance() - reward.cost} STK หลังแลก`),
          action("ยืนยันแลก", () => void record("redeem", reward.id), "monthly-primary"),
          action("ยกเลิก", () => { rewardToConfirm = undefined; render(); focusRedeem(reward.id); }),
        );
      } else {
        const button = action(owned ? "อยู่ในคอลเลกชันแล้ว" : balance() < reward.cost ? `ขาดอีก ${reward.cost - balance()} STK` : "แลกรางวัล", () => {
          rewardToConfirm = reward.id;
          announce.textContent = "";
          render();
          content.querySelector("[data-confirming] button").focus();
        }, "monthly-primary");
        button.dataset.reward = reward.id;
        button.disabled = owned || balance() < reward.cost;
        card.append(button);
      }
      list.append(card);
    }
    return list;
  }

  function focusRedeem(id) {
    [...content.querySelectorAll("[data-reward]")].find((button) => button.dataset.reward === id)?.focus();
  }

  function renderWallet() {
    const fragment = document.createDocumentFragment();
    fragment.append(create("h3", "คอลเลกชันของฉัน"));
    const collection = ledger.filter(({ kind }) => kind === "redeem");
    fragment.append(create("p", collection.length ? collection.map(({ id }) => {
      const { icon, title } = rewardById.get(id);
      return `${icon} ${title}`;
    }).join(" · ") : "เมื่อแลกสำเร็จ รางวัลจะแสดงที่นี่"));
    fragment.append(create("h3", "ประวัติ Star Token"));
    if (!ledger.length) {
      fragment.append(create("p", "ทำภารกิจแรกเพื่อเริ่มสะสม STK"));
      return fragment;
    }
    const list = create("ul", "", "monthly-history");
    for (const entry of [...ledger].reverse()) {
      const row = create("li", "");
      const amount = points(entry);
      if (entry.kind === "complete" || (entry.kind === "estate" && !amount)) continue;
      const label = entry.kind === "earn" ? `${months[entry.id]} · ${entry.id === 0 ? firstMissionTitle : missions[entry.id].title}` : entry.kind === "redeem" ? rewardById.get(entry.id).title : entry.kind === "estate" ? entry.label : entry.kind === "basketball" ? "ชู้ตบาสลงห่วง" : officeFees[entry.kind].title;
      row.append(create("strong", label), create("strong", `${amount > 0 ? "+" : amount < 0 ? "−" : ""}${Math.abs(amount)} STK`, "monthly-points"),
        create("small", dateFormat.format(entry.at)));
      list.append(row);
    }
    fragment.append(list);
    return fragment;
  }

  function render() {
    const label = `★ ${balance()} STK`;
    const rank = currentRank();
    rankLabel.textContent = rank.title;
    levelLabel.textContent = `Lv. ${ranks.indexOf(rank) + 1}`;
    document.getElementById("profile-progress").textContent = `ผ่าน ${stagesPassed()}/${missions.length} ด่าน`;
    balanceLabel.textContent = label;
    balanceButton.textContent = label;
    balanceButton.setAttribute("aria-label", `เปิดกระเป๋า Star Token ยอดคงเหลือ ${balance()} STK`);
    for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.dataset.monthlyView === view));
    if (locked(month) && nextMission() >= 0) month = nextMission();
    if (dialog.open) {
      content.replaceChildren(view === "missions" ? renderMission() : view === "rewards" ? renderRewards() : renderWallet());
    }
  }

  function switchView(next) {
    view = next;
    rewardToConfirm = undefined;
    announce.textContent = "";
    render();
  }

  function open(next, requestedMonth) {
    onOpen();
    ({ ledger, estate } = readWallet());
    month = requestedMonth !== undefined && !locked(requestedMonth) ? requestedMonth : Math.max(0, nextMission());
    dialog.showModal();
    switchView(next);
    tabs.find((tab) => tab.dataset.monthlyView === next).focus();
  }

  function showNotice() {
    document.getElementById("mission-banner-month").textContent = `ภารกิจเดือน${months[notice.month - 1]}`;
    document.getElementById("mission-banner-title").textContent = notice.title;
    banner.hidden = notice.id === seenNotice;
  }

  document.getElementById("mission-banner-close").addEventListener("click", () => {
    seenNotice = notice.id;
    try { localStorage.setItem(noticeKey, seenNotice); } catch {}
    banner.hidden = true;
  });
  function refreshRules() {
    if (rulesRequest) return rulesRequest;
    rulesRequest = (async () => {
      try {
        const response = await fetch("/api/monthly-notice", { cache: "no-store", signal: AbortSignal.timeout(5000) });
        if (!response.ok) return false;
        const updated = await response.json();
        if (!updated.questSettings) return false;
        for (const [key, rules] of Object.entries(updated.questSettings)) {
          const previous = notice.questSettings?.[key];
          if (previous?.revision !== rules.revision || previous?.epoch !== rules.epoch) {
            quizzes.delete(Number(key) - 1);
            if (reviewMonth === Number(key) - 1) reviewMonth = -1;
          }
        }
        const changed = JSON.stringify(notice.questSettings) !== JSON.stringify(updated.questSettings);
        const openSignature = missions.map((_, index) => Number(questIsOpen(updated.questSettings[index + 1], index, updated.serverTime))).join("");
        const scheduleChanged = lastOpenSignature !== openSignature;
        lastOpenSignature = openSignature;
        if (Number.isFinite(updated.serverTime)) clockOffset = updated.serverTime - Date.now();
        notice = updated;
        try { localStorage.setItem(rulesKey, JSON.stringify(updated)); } catch {}
        if (changed || scheduleChanged && dialog.open && view === "missions") render();
        return true;
      } catch {
        return false;
      } finally {
        rulesRequest = undefined;
      }
    })();
    return rulesRequest;
  }

  async function checkNotice(canOpen) {
    await refreshRules();
    if (canOpen()) showNotice();
  }

  document.getElementById("notice-start").addEventListener("click", () => open("missions", notice.month - 1));
  document.getElementById("monthly-open").addEventListener("click", () => { open("missions"); void checkNotice(() => false); });
  balanceButton.addEventListener("click", () => open("wallet"));
  for (const tab of tabs) tab.addEventListener("click", () => switchView(tab.dataset.monthlyView));
  window.addEventListener("storage", (event) => {
    if (event.key === libraryKey) {
      libraryRead = event.newValue === "yes";
      showLibraryStatus();
      render();
      return;
    }
    if (event.key === noticeKey) {
      seenNotice = event.newValue;
      showNotice();
      return;
    }
    if (event.key !== storageKey && event.key !== null) return;
    ({ ledger, estate } = readWallet());
    rewardToConfirm = undefined;
    render();
  });
  render();
  return { dialog, checkNotice, balance, charge, creditBasket, transactEstate, estate: () => estate, ownsAccessory: (field) => rewards.some((reward) => reward.accessory === field && has("redeem", reward.id)) };
}
