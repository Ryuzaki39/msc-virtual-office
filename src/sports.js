import { inputGrace, minStrokeGap, pingContact, roundTarget, sports, sportsProtocol, swimDuration, swimKeys } from "./sports-rules.js";

export function createSports(token, interrupt, canPlay) {
  const dialog = document.getElementById("sports-match");
  const get = id => document.getElementById("sports-" + id);
  const status = get("status"), board = get("board"), feedback = get("feedback");
  const join = get("join"), chart = get("chart"), table = get("table");
  const ball = get("ball"), landing = get("landing"), paddle = get("paddle"), gauge = get("gauge");
  const ghosts = [...table.querySelectorAll(".sports-ghost-ball")];
  const solo = get("solo");
  const hazards = { extend: "ไม้ยืด", shrink: "ไม้หด", split: "ลูกแยก 3 ลูก · รับลูกสีครีม", flip: "สลับฝั่งโต๊ะ", hide: "ลูกล่องหนชั่วคราว" };
  let sport, match, queued, timer, frame, lobbyPending, pointer, outbound;
  let timeOffset = 0, latency = 0, latestTime = -Infinity, generation = 0;
  let sent = new Set(), waitingPlayers = [], strokes = [];
  let lastStroke = -Infinity, lastKey;
  const countdown = get("countdown"), pace = get("pace"), swimStats = get("stats");
  const setStatus = value => { if (status.textContent !== value) status.textContent = value; };
  const serverTime = () => Date.now() + timeOffset;

  async function send(action, input) {
    const current = generation;
    const begin = Date.now();
    const response = await fetch("/api/sports", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, sport, action, protocol: sportsProtocol, matchId: match?.id, ...input }),
      signal: AbortSignal.timeout(4000),
    });
    const result = await response.json();
    if (current !== generation || action === "leave") return;
    if (!response.ok) throw new Error(result.error);
    if (result.stats) showStats(result.stats);
    if (action === "stats") return;
    const sample = Math.min(inputGrace, (Date.now() - begin) / 2);
    latency = latency ? latency * .7 + sample * .3 : sample;
    timeOffset = result.now + sample - Date.now();
    if (result.now < latestTime) return;
    latestTime = result.now;
    if (result.match?.id !== match?.id) {
      sent = new Set();
      resetStrokes();
    }
    match = result.match;
    waitingPlayers = result.queue ?? [];
    if (match) queued = false;
    else if (queued && action !== "join" && !waitingPlayers.some(peer => peer.own)) {
      queued = false;
      feedback.textContent = "คิวหมดเวลา กดเข้าคิวอีกครั้ง";
    }
    if (action === "hit") {
      const resultHit = match?.played.find(hit => hit.round === input.round);
      feedback.textContent = result.error ?? (resultHit?.power === 2 ? "Power Smash!" :
        resultHit?.power === 1 ? "Perfect · ตบกลับ!" : "รับลูกสำเร็จ");
    }
    if (action === "stroke" && result.error) feedback.textContent = result.error;
    if (!match) setStatus(queued ? "รอผู้เล่น " + result.waiting + " / " + sports[sport].size
      : "กดเข้าคิวเพื่อรอผู้เล่น " + sports[sport].size + " คน");
    updateBoard();
  }

  function updateBoard() {
    const swimming = sport === "swimming";
    const playing = match && !match.finished;
    chart.hidden = !playing || !swimming;
    table.hidden = swimming;
    get("power").hidden = swimming;
    join.hidden = queued || Boolean(playing);
    solo.hidden = !swimming || join.hidden;
    const queueList = get("queue");
    queueList.hidden = !queued;
    if (queued) queueList.replaceChildren(...waitingPlayers.map(peer => {
      const item = document.createElement("li");
      item.textContent = peer.name + (peer.own ? " (คุณ)" : "");
      return item;
    }));
    if (!match) {
      ball.hidden = landing.hidden = paddle.hidden = true;
      ghosts.forEach(ghost => { ghost.hidden = true; });
      board.replaceChildren();
      gauge.value = 0;
      return;
    }
    board.replaceChildren(...match.players.map((name, index) => {
      const row = document.createElement("li");
      const score = match.scores[index];
      row.textContent = (swimming ? "ลู่ " + (index + 1) + " · " : "") + name +
        (index === match.lane ? " (คุณ)" : "") + " · " + score + " คะแนน";
      if (swimming) {
        const water = document.createElement("span");
        water.className = "sports-lane";
        water.style.setProperty("--progress", Math.min(100, score * minStrokeGap / swimDuration * 100) + "%");
        const swimmer = document.createElement("span");
        swimmer.className = "sports-swimmer";
        swimmer.setAttribute("aria-hidden", "true");
        swimmer.textContent = "🏊";
        water.append(swimmer);
        row.append(water);
      }
      return row;
    }));
    if (!swimming) gauge.value = match.charge[match.lane];
    if (match.finished) {
      ball.hidden = landing.hidden = true;
      ghosts.forEach(ghost => { ghost.hidden = true; });
      if (swimming) {
        const winners = match.winners.map(lane => match.players[lane]);
        setStatus(match.solo ? "จบการว่ายเดี่ยว · " + match.scores[match.lane] + " คะแนน" : winners.length === 1 ? "ผู้ชนะ " + winners[0] : winners.length ? "เสมอ · " + winners.join(", ") : "จบการแข่งขัน · ไม่มีคะแนน");
      } else {
        const result = match.winner === match.lane ? "คุณชนะ" : "คุณแพ้";
        const scores = [match.scores[match.lane], match.scores[1 - match.lane]];
        setStatus(result + " · " + scores.join("–") + (match.forfeit ? " · ผู้เล่นออกจากการแข่งขัน" : ""));
      }
      join.textContent = "แข่งอีกครั้ง";
    }
  }

  function resetStrokes() {
    strokes = [];
    lastStroke = -Infinity;
    lastKey = undefined;
    pace.textContent = "← / →";
  }

  function showStats(stats) {
    swimStats.textContent = `สถิติของคุณ · แข่ง ${stats.races} ครั้ง · ชนะ ${stats.wins} ครั้ง · สูงสุด ${stats.best} คะแนน`;
  }

  function place(element, x, y) {
    element.style.left = x * 100 + "%";
    element.style.top = y * 100 + "%";
  }

  function paintPing(now) {
    const { flight, receiver, round, lane } = match;
    if (!flight) return;
    const mine = receiver === lane;
    const distance = now - roundTarget(match, round);
    const progress = Math.min(1, Math.max(0, 1 + distance / flight.flightTime));
    const lift = Math.sin(progress * Math.PI);
    ball.hidden = distance < -flight.flightTime || distance > flight.window ||
      (flight.special === "hide" && progress > .31 && progress < .86);
    table.classList.toggle("is-flipped", flight.special === "flip");
    paddle.style.setProperty("--paddle-width", flight.paddle * 200 + "%");
    landing.hidden = !mine || distance > flight.window || distance < -flight.flightTime - 100 || (flight.special === "hide" && ball.hidden);
    ball.classList.toggle("is-smash", flight.power > 0);
    const x = flight.x * progress + (.5 + (.5 - flight.x) * .55) * (1 - progress);
    const y = .12 + (flight.y - .12) * progress;
    place(ball, mine ? x : 1 - x, (mine ? y : 1 - y) - .055 * lift);
    ghosts.forEach((ghost, index) => {
      ghost.hidden = flight.special !== "split" || ball.hidden;
      place(ghost, (mine ? x : 1-x) + (index ? 1 : -1) * .14 * progress, (mine ? y : 1-y) - .05 * lift);
    });
    ball.style.setProperty("--depth", 1 + lift * .58);
    place(landing, flight.x, flight.y);
    paddle.hidden = !pointer;
    if (pointer) place(paddle, pointer.x, pointer.y);
    const canReturn = pointer && mine && !sent.has(round) && distance >= -18 &&
      pingContact(flight, pointer.x, pointer.y, distance);
    landing.classList.toggle("in-range", Boolean(canReturn));
    if (canReturn) {
      outbound = { x: flight.x, y: flight.y, start: now, smash: canReturn === "perfect" };
      hit(round, pointer);
    }
    if (outbound) {
      const fraction = (now - outbound.start) / (outbound.smash ? 285 : 420);
      if (fraction >= 1) outbound = null;
      else {
        ball.hidden = false;
        ball.classList.toggle("is-smash", outbound.smash);
        const t = Math.max(0, fraction);
        place(ball, outbound.x + (.55 - outbound.x) * t, outbound.y + (.15 - outbound.y) * t - .08 * Math.sin(t * Math.PI));
        ball.style.setProperty("--depth", 1 - t * .3);
      }
    }
  }

  function tick() {
    if (!dialog.open) return;
    if (match && !match.finished) {
      const now = serverTime();
      if (now >= match.start) {
        if (sport === "swimming") {
          const seconds = Math.max(0, Math.ceil((match.start + swimDuration - now) / 1000));
          const text = seconds + " วิ";
          if (countdown.textContent !== text) countdown.textContent = text;
          setStatus(seconds ? "กด ← → สลับกันให้เร็วที่สุด" : "หมดเวลา · กำลังบันทึกผล");
        } else {
          paintPing(now);
          const special = hazards[match.flight?.special];
          setStatus((match.receiver === match.lane ? "ลากไม้ซ้าย–ขวาเพื่อรับลูก" : "ตาคู่แข่งรับลูก") + (special ? " · " + special : ""));
        }
      } else setStatus("เริ่มใน " + Math.ceil((match.start - now) / 1000));
    }
    frame = requestAnimationFrame(tick);
  }

  async function run(action, input) {
    const lobby = action !== "hit" && action !== "stats";
    if ((lobby && lobbyPending) || !dialog.open || !canPlay()) return;
    if (lobby) lobbyPending = true;
    const current = generation;
    try { await send(action, input); }
    catch (error) {
      if (current !== generation) return;
      if (action === "stroke") strokes.unshift(...input.strokes);
      if (action === "join") {
        queued = false;
        setStatus("กดเข้าคิวเพื่อเล่นอีกครั้ง");
        updateBoard();
      }
      feedback.textContent = error.message;
    } finally {
      if (lobby && current === generation) lobbyPending = false;
    }
  }

  function hit(round, input) {
    sent.add(round);
    void run("hit", { round, lag: latency, ...input });
  }

  function stroke(key) {
    if (!dialog.open || sport !== "swimming" || !match || match.finished || !swimKeys.includes(key)) return;
    const elapsed = Math.floor(serverTime() - match.start);
    if (elapsed < 0 || elapsed >= swimDuration || elapsed - lastStroke < minStrokeGap || lastKey === key) return;
    lastStroke = elapsed;
    lastKey = key;
    strokes.push([elapsed, key]);
    pace.textContent = key === "ArrowLeft" ? "→" : "←";
  }
  document.addEventListener("keydown", event => {
    if (!dialog.open || sport !== "swimming" || !swimKeys.includes(event.key) ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (!event.repeat) stroke(event.key);
  });
  for (const button of chart.querySelectorAll("[data-swim-key]")) {
    button.addEventListener("click", () => stroke(button.dataset.swimKey));
  }
  function aim(event) {
    const rect = table.getBoundingClientRect();
    pointer = {
      x: Math.min(.96, Math.max(.04, (event.clientX - rect.left) / rect.width)),
      y: .88,
    };
    if (!match && sport === "pingpong") {
      paddle.hidden = false;
      place(paddle, pointer.x, pointer.y);
    }
  }
  table.addEventListener("pointermove", aim);
  table.addEventListener("pointerdown", event => {
    table.setPointerCapture(event.pointerId);
    aim(event);
  });
  table.addEventListener("pointerleave", () => {
    pointer = null;
    paddle.hidden = true;
  });
  join.onclick = () => {
    if (lobbyPending || queued) return;
    queued = true;
    match = null;
    waitingPlayers = [];
    resetStrokes();
    updateBoard();
    setStatus("กำลังเข้าคิว…");
    void run("join");
  };
  solo.onclick = () => {
    if (!lobbyPending && !queued) {
      match = null;
      resetStrokes();
      void run("solo");
    }
  };
  get("close").onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    clearInterval(timer);
    cancelAnimationFrame(frame);
    generation++;
    void send("leave").catch(() => {});
  });

  function open(nextSport) {
    if (dialog.open || !canPlay()) return;
    generation++;
    sport = nextSport;
    match = pointer = outbound = null;
    latestTime = -Infinity;
    queued = lobbyPending = false;
    waitingPlayers = [];
    resetStrokes();
    countdown.textContent = "";
    dialog.classList.toggle("pingpong-match", sport === "pingpong");
    get("title").textContent = sports[sport].label;
    get("hint").textContent = sport === "swimming"
      ? "กดลูกศรซ้ายและขวาสลับกันให้เร็วที่สุดใน 20 วินาที"
      : "ลากเมาส์หรือนิ้วซ้าย–ขวา · Perfect 3 ครั้งได้ Power Smash · ชนะที่ 7 แต้มเมื่อนำ 2 แต้ม ถ้า 10–10 แต้มถัดไปตัดสิน";
    join.textContent = "เข้าคิว";
    feedback.textContent = "";
    swimStats.hidden = sport !== "swimming";
    if (!swimStats.hidden) swimStats.textContent = "กำลังโหลดสถิติ…";
    setStatus("กดเข้าคิวเพื่อรอผู้เล่น " + sports[sport].size + " คน");
    interrupt();
    updateBoard();
    dialog.showModal();
    if (sport === "swimming") void run("stats");
    timer = setInterval(() => {
      if (lobbyPending || (!queued && (!match || match.finished))) return;
      if (strokes.length) void run("stroke", { strokes: strokes.splice(0, 30) });
      else void run("poll");
    }, 280);
    tick();
  }

  return { dialog, open };
}
