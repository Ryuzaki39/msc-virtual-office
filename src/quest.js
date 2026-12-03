import { quests } from "./quest-data.js";
import { assessmentCompanies, validateAssessmentIdentity } from "./assessment-identity.js";


export function createQuestScreen(onStart, token) {
  const dialog = document.getElementById("quest-screen");
  const content = document.getElementById("quest-content");
  const title = document.getElementById("quest-title");
  const status = document.getElementById("quest-progress");
  const storageKey = "msc-virtual-office-v18-assessments";
  let completed = new Set();
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (Array.isArray(stored)) {
      completed = new Set(quests.filter((quest) => stored.includes(quest.id)).map((quest) => quest.id));
    }
  } catch {}

  let current;
  let index;
  let answered;
  let scores = [];
  let choices = [];
  let attemptId;
  async function send(path, data) {
    const response = await fetch(path, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, ...data }), signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Assessment unavailable");
    return response.json();
  }

  function node(tag, text, className) {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function button(text, callback, className) {
    const element = node("button", text, className);
    element.type = "button";
    element.addEventListener("click", callback);
    return element;
  }

  function updateProgress() {
    status.textContent = `ผ่านแล้ว ${completed.size}/${quests.length} เควส`;
  }

  function showQuestion() {
    answered = false;
    const { prompt, options, correct, reason } = current.questions[index];
    const position = node("p", `ข้อ ${index + 1} จาก ${current.questions.length}`, "quest-position");
    const question = node("h3", prompt, "quest-question");
    question.tabIndex = -1;
    const list = node("div", "", "quest-options");
    const feedback = node("p", "", "quest-feedback");
    feedback.setAttribute("role", "status");
    feedback.hidden = true;
    const next = button(index === current.questions.length - 1 ? "ดูผลเควส" : "ข้อถัดไป", () => {
      index++;
      if (index === current.questions.length) void showResult();
      else showQuestion();
    }, "quest-continue");
    next.hidden = true;

    function choose(selected) {
      if (answered) return;
      answered = true;
      const right = selected === correct;
      scores.push(right);
      choices.push(selected);
      for (const [optionIndex, choice] of [...list.children].entries()) {
        choice.disabled = true;
        if (optionIndex === correct) choice.dataset.result = "correct";
        else if (optionIndex === selected) choice.dataset.result = "incorrect";
      }
      feedback.textContent = right ? `ตอบถูก · ${reason}` : `คำตอบที่เหมาะสมคือ “${options[correct]}” · ${reason}`;
      feedback.hidden = false;
      next.hidden = false;
      next.focus();
    }

    const letters = ["ก", "ข", "ค"];
    for (const [optionIndex, answer] of options.entries()) {
      list.append(button(`${letters[optionIndex]}. ${answer}`, () => choose(optionIndex)));
    }
    content.replaceChildren(position, question, list, feedback, next);
    question.focus();
  }

  async function showResult() {
    const quest = current;
    const results = scores;
    let score;
    const saving = node("p", "กำลังบันทึกผลเควส…", "quest-position");
    saving.setAttribute("role", "status");
    content.replaceChildren(saving);
    try {
      ({ score } = await send("/api/quest", { attemptId, answers: choices }));
    } catch {
      if (!saving.isConnected || !dialog.open) return;
      saving.textContent = "ยังบันทึกผลไม่ได้";
      content.append(button("ลองบันทึกอีกครั้ง", showResult, "quest-continue"));
      return;
    }
    const passed = score >= 2;
    if (passed) {
      completed.add(quest.id);
      try { localStorage.setItem(storageKey, JSON.stringify([...completed])); } catch {}
    }
    updateProgress();
    if (!saving.isConnected || !dialog.open) return;
    const heading = node("h3", passed ? "ผ่านเควสแล้ว" : "ยังไม่ผ่านเควส", "quest-question");
    heading.tabIndex = -1;
    const summary = node("p", `ตอบถูก ${score} จาก ${quest.questions.length} ข้อ · เกณฑ์ผ่าน 2 ข้อ`, "quest-position");
    const review = node("ul", "", "quest-review");
    for (const [i, right] of results.entries()) {
      review.append(node("li", `ข้อ ${i + 1} · ${right ? "ตอบถูก" : "ตอบผิด"}`));
    }
    const actions = node("div", "", "quest-result-actions");
    actions.append(
      button("กลับห้องเควส", () => dialog.close(), "quest-continue"),
      button("ลองอีกครั้ง", () => open(current)),
    );
    content.replaceChildren(heading, summary, review, actions);
    heading.focus();
  }

  function open(quest) {
    onStart();
    current = quest;
    index = 0;
    scores = [];
    choices = [];
    let previousIdentity;
    title.textContent = quest.title;
    document.getElementById("quest-host").textContent = "Assessment";
    const panel = node("form", "", "assessment-start");
    const prompt = node("p", "กรอกข้อมูลให้ครบก่อนเริ่ม ระบบจะบันทึกข้อมูลนี้พร้อมผลแบบทดสอบใน Assessment Log");
    const email = node("input", "");
    email.type = "email";
    email.autocomplete = "email";
    email.maxLength = 254;
    const name = node("input", "");
    name.autocomplete = "name";
    name.maxLength = 120;
    const company = node("select", "");
    const placeholder = node("option", "เลือกบริษัท");
    placeholder.value = "";
    placeholder.disabled = true;
    placeholder.selected = true;
    company.append(placeholder);
    for (const code of assessmentCompanies) company.append(node("option", code));

    const fields = { email, name, company };
    const labels = { email: "อีเมล (E-mail)", name: "ชื่อ", company: "บริษัท" };
    for (const [field, control] of Object.entries(fields)) {
      control.name = field;
      control.required = true;
      const label = node("label", labels[field]);
      label.append(control);
      panel.append(label);
    }

    const feedback = node("p", "", "quest-feedback");
    feedback.setAttribute("role", "status");
    const start = node("button", "เริ่มแบบทดสอบ", "quest-continue");
    start.type = "submit";
    panel.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (start.disabled) return;
      const identity = validateAssessmentIdentity({ email: email.value, name: name.value, company: company.value });
      if (typeof identity === "string") {
        feedback.textContent = `กรุณากรอก${labels[identity]}ให้ถูกต้อง`;
        fields[identity].focus();
        return;
      }
      const identityKey = JSON.stringify(identity);
      if (previousIdentity !== identityKey) attemptId = crypto.randomUUID();
      previousIdentity = identityKey;
      start.disabled = true;
      feedback.textContent = "กำลังเริ่มแบบทดสอบ…";
      try {
        await send("/api/quest/start", { attemptId, questId: quest.id, ...identity });
        if (panel.isConnected && dialog.open) showQuestion();
      } catch {
        if (!panel.isConnected || !dialog.open) return;
        feedback.textContent = "เริ่มไม่ได้ กรุณารอให้เชื่อมต่อแล้วลองอีกครั้ง";
        start.disabled = false;
      }
    });
    panel.prepend(prompt);
    panel.append(start, feedback);
    content.replaceChildren(panel);
    if (!dialog.open) dialog.showModal();
    email.focus();
  }

  document.getElementById("quest-close").addEventListener("click", () => dialog.close());
  updateProgress();
  return { open, dialog, passed: (id) => completed.has(id) };
}
