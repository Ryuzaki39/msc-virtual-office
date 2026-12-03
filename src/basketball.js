import { basketballProtocol, meterPosition, shotDuration } from "./basketball-rules.js";

export function createBasketball({ token, wallet, releaseBall }) {
  const panel = document.getElementById("basketball-game");
  const shoot = document.getElementById("basketball-shoot");
  const status = document.getElementById("basketball-status");
  const meter = document.getElementById("basketball-meter");
  const marker = meter.querySelector(".shot-marker");
  const target = meter.querySelector(".shot-target");
  const ranking = document.getElementById("basketball-ranking");
  const rankStatus = document.getElementById("basketball-rank-status");
  let attempt;
  let pending = false;
  let frame;
  let streak = 0;
  let tier = 1;
  let previousShot;
  let roomActive = false;
  let session = 0;


  async function request(path, data) {
    const response = await fetch("/api/basketball/" + path, data && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...data, token }),
    });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }

  async function refreshRank() {
    try {
      const { players } = await request("rank");
      ranking.replaceChildren(...players.map(({ name, streak }) => {
        const row = document.createElement("li");
        row.textContent = `${name} · ${streak} ลูกติด`;
        return row;
      }));
      rankStatus.textContent = players.length ? "" : "ยังไม่มีสถิติชู้ตลงติดกันอย่างน้อย 2 ลูก";
    } catch {
      rankStatus.textContent = "โหลดอันดับไม่ได้";
    }
  }

  function reset() {
    cancelAnimationFrame(frame);
    attempt = undefined;
    shoot.textContent = "เริ่มจับจังหวะ";
    marker.style.bottom = "0%";
    target.hidden = true;
  }

  function animate(now) {
    if (panel.hidden || !attempt || attempt.frozen) return;
    const elapsed = now - attempt.begin;
    attempt.shownElapsed = elapsed;
    marker.style.bottom = `${meterPosition(Math.min(shotDuration, elapsed), attempt.profile) * 100}%`;
    shoot.disabled = elapsed < 0;
    if (elapsed > shotDuration) {
      releaseBall(false);
      close();
      return;
    }
    frame = requestAnimationFrame(animate);
  }

  const board = document.getElementById("basketball-board");
  function close() {
    session++;
    previousShot = undefined;
    panel.hidden = true;
    reset();
  }

  async function startRound(currentSession) {
    shoot.disabled = true;
    const before = performance.now();
    const data = await request("start", { previousShot, protocol: basketballProtocol });
    if (currentSession !== session) return;
    const now = performance.now();
    const lag = Math.min(200, (now - before) / 2);
    attempt = { id: data.id, begin: now + data.startsAt - data.serverTime - lag, lag, profile: data.profile, shownElapsed: -1 };
    target.style.height = `${data.profile.width * 100}%`;
    target.style.bottom = `${(data.target - data.profile.width / 2) * 100}%`;
    target.hidden = false;
    shoot.textContent = "ชู้ต!";
    const levelUp = data.profile.tier > tier;
    tier = data.profile.tier;
    status.textContent = levelUp ? `ระดับ ${tier} · แถบแคบลงและจังหวะเร็วขึ้น` :
      streak ? `ระดับ ${tier} · ลงติดกัน ${streak} ลูก` : "ระดับ 1 · กดชู้ตเมื่อขีดอยู่ในแถบเขียว";
    frame = requestAnimationFrame(animate);
  }

  document.getElementById("basketball-close").addEventListener("click", () => { if (!pending) close(); });
  shoot.addEventListener("click", async () => {
    if (pending || (attempt && !attempt.frozen && attempt.shownElapsed < 0)) return;
    const currentSession = session;
    shoot.disabled = pending = true;
    try {
      if (!attempt) {
        await startRound(currentSession);
        return;
      }
      attempt.frozen = true;
      cancelAnimationFrame(frame);
      const result = await request("shoot", { id: attempt.id, lag: attempt.lag, shownElapsed: attempt.shownElapsed });
      if (result.made) await wallet.creditBasket(result.id);
      if (currentSession !== session) return;
      releaseBall(result.made);
      void refreshRank();
      if (!result.made) {
        close();
        return;
      }
      streak = result.streak;
      previousShot = result.id;
      reset();
      status.textContent = `ลงติดกัน ${streak} ลูก · เตรียมชู้ตลูกต่อไป`;
      await new Promise(resolve => setTimeout(resolve, 1300));
      if (currentSession === session) await startRound(currentSession);
    } catch (error) {
      if (currentSession !== session) return;
      if (error.message === "404") reset();
      if (attempt?.frozen) shoot.textContent = "ตรวจผลอีกครั้ง";
      status.textContent = error.message === "409" ? "รอสักครู่แล้วเริ่มรอบใหม่" : "เชื่อมต่อไม่ได้ ลองอีกครั้ง";
    } finally {
      pending = false;
      shoot.disabled = Boolean(attempt && !attempt.frozen && attempt.shownElapsed < 0);
    }
  });
  return {
    get aiming() { return !panel.hidden; },
    open() {
      if (!panel.hidden || pending) return;
      streak = 0;
      tier = 1;
      previousShot = undefined;
      panel.hidden = false;
      status.textContent = "ลงห่วงรับ 5 STK";
      shoot.focus({ preventScroll: true });
    },
    board,
    openBoard() {
      if (!roomActive || board.open) return;
      board.showModal();
      void refreshRank();
    },
    setRoom(active) {
      roomActive = active;
      if (!active) {
        board.close();
        close();
      }
    },
  };
}
