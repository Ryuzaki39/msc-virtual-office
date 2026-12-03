import { createSports } from "./sports.js";
import { boardLink, inPool, poolEntrance } from "./room-data.js";
import { meetingAt, validLayout } from "./layout-data.js";
import { createFriendOffice } from "./friend-office.js";
import { readProfile, saveProfile, validName } from "./player-profile.js";
import { createBasketball } from "./basketball.js";
import { basket, shootingSpot } from "./basketball-rules.js";
import { shrineControl } from "./shrine.js";
import { exerciseSpots, elevatorFloors, buildingDFloors, upperFloorTemplates, dceoTeam } from "./room-data.js";
import { createCampus } from "./campus.js";
import { orientationTopics } from "./campus-data.js";
import { createEstate } from "./estate.js";
import * as T from "three";
import { animateGlassDoors, animateWaterFlow, buildWorld, makeAvatar, animateAvatar } from "./rooms.js";
import { rooms, standardOfficeRooms, emotes, coworkLayout, learningRoom, roomHosts } from "./room-data.js";
import { canStand, findRoute } from "./navigation.js";
import { createSoftwareRenderer } from "./software-renderer.js";
import { quests } from "./quest-data.js";
import { avatarOptions, normalizeAvatar } from "./avatar-options.js";
import { createQuestScreen } from "./quest.js";
import { createSocEvents } from "./soc-events.js";
import { createHousekeeping } from "./housekeeping.js";
import { createOfficeActivities } from "./office-activities.js";
import { createMonthlyMissions } from "./monthly-missions.js";

const layoutPreview = location.pathname === "/admin/layout-preview";
const previewRoom = new URLSearchParams(location.search).get("room");
const layoutVersions = {};
const get = (id) => document.getElementById(id);
const stage = get("stage");
const roster = get("roster");
const labels = document.createElement("div");
labels.className = "avatar-labels";
labels.setAttribute("aria-hidden", "true");
stage.prepend(labels);

const keys = new Set();
const tapKeys = new Set();
const controls = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const letters = { w: "KeyW", a: "KeyA", s: "KeyS", d: "KeyD" };
const getMovementKey = (event) => controls.has(event.code) ? event.code : controls.has(event.key) ? event.key : letters[event.key?.toLowerCase()];
const remote = new Map();
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
const token = (() => {
  const key = "msc-virtual-office-v18-player";
  try {
    const stored = localStorage.getItem(key);
    if (/^[a-f0-9]{32}$/.test(stored ?? "")) return stored;
    const generated = randomId();
    localStorage.setItem(key, generated);
    return generated;
  } catch {
    return randomId();
  }
})();
const chatFeed = get("chat-feed");
const chatInput = get("chat-input");
const chatSend = get("chat-send");
const chatStatus = get("chat-status");
const chatTime = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Bangkok" });
let chatScope = "office";
let activeMeeting = "";
let confirmedMeeting = "";
let previousChatScope = "office";
let chatPeer = "";
const privateRead = new Map();
let privateReceipts = [];
let chatVersion = 0;
let chatAfter = 0;
let chatLoaded = false;
let selfLabel;
let viewportWidth = 0;
const speechLifetime = 7000;
const activeSpeech = new WeakMap();
let chatOnline = false;
let sending = false;
let pendingMessage;
let { name, appearance: avatarStyle } = readProfile();
if (layoutPreview) name = "ทดลองผัง";

let room = "office";
let seat = null;
let latestPlayers = [];
let friendships = [];
let friendOffice;
const friendRequests = new Set();
let facing = .15;
let emote = "";
let emoteUntil = 0;
let route = [];
let changingRooms = false;
let portalCooldown = 0;
let requestPending = false;
let syncAgain = false;
let nextSync;
let currentRoster = "";
let lastConnection = "";
const player = { ...rooms.office.spawn };
const scene = new T.Scene();
const worldColor = new T.Color(0xd6e6f5);
scene.background = worldColor;
const camera = new T.OrthographicCamera(-14, 14, 10, -10, .1, 140);
const plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
const ray = new T.Raycaster();
const mouse = new T.Vector2();
const hit = new T.Vector3();
const projection = new T.Vector3();
const direction = new T.Vector3(13, 24, 27).normalize();
const forward = new T.Vector2(-direction.x, -direction.z).normalize();
const right = new T.Vector2(-forward.y, forward.x);

function makeLabel(text, self) {
  const label = document.createElement("span");
  label.className = self ? "avatar-label self" : "avatar-label";
  const nameTag = document.createElement("span");
  nameTag.className = "avatar-name";
  nameTag.textContent = text;
  const bubble = document.createElement("span");
  bubble.className = "avatar-speech";
  bubble.hidden = true;
  const message = document.createElement("span");
  message.className = "avatar-speech-text";
  message.dir = "auto";
  bubble.append(message);
  label.append(nameTag, bubble);
  labels.append(label);
  return label;
}

function hideSpeech(label) {
  label.lastElementChild.hidden = true;
  activeSpeech.delete(label);
}

function showSpeech(label, message, expires) {
  const bubble = label.lastElementChild;
  bubble.firstElementChild.textContent = message;
  activeSpeech.set(label, expires);
  bubble.hidden = false;
}

function placeLabel(label, avatar, now) {
  projection.copy(avatar.body.position);
  projection.y += 1.84;
  projection.project(camera);
  const x = projection.x * .5 + .5;
  label.style.left = `${x * 100}%`;
  label.style.top = `${(.5 - projection.y * .5) * 100}%`;
  const expires = activeSpeech.get(label);
  if (!expires) return;
  if (now >= expires) {
    hideSpeech(label);
    return;
  }
  const edge = Math.min(101, viewportWidth * .24);
  const anchor = x * viewportWidth;
  const offset = Math.max(edge, Math.min(viewportWidth - edge, anchor)) - anchor;
  label.lastElementChild.style.setProperty("--speech-offset", offset + "px");
}

function drawRoster(players, total = 0, inRoom = 0) {
  latestPlayers = players;
  get("count").textContent = total ? String(total) : "–";
  get("room-count").textContent = total ? inRoom : "–";
  const signature = room + JSON.stringify([players.map(({ id, room, name }) => [id, room, name])
    .sort(([left], [right]) => left.localeCompare(right)), friendships]);
  if (signature === currentRoster) return;
  currentRoster = signature;
  const contacts = new Map(friendships.map((friend) => [friend.id, friend]));
  roster.replaceChildren();
  const ordered = [...players]
    .sort((a, b) => Number(b.room === room) - Number(a.room === room) || a.name.localeCompare(b.name, "th"));
  const online = new Map(ordered.map((peer) => [peer.id, peer]));

  function addAction(container, peer, text, operation) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.setAttribute("aria-label", text + " · " + peer.name);
    button.dataset.peer = peer.id;
    button.dataset.operation = operation;
    container.append(button);
  }

  function row(peer, friendship) {
    const li = document.createElement("li");
    const peerName = document.createElement("strong");
    const location = document.createElement("span");
    const indicator = document.createElement("small");
    const actions = document.createElement("div");
    actions.className = "roster-actions";
    peerName.textContent = peer.name;
    location.textContent = peer.room ? (rooms[peer.room]?.name ?? "อาคาร MSC") : peer.online ? "ออนไลน์" : "ออฟไลน์";
    li.append(peerName, location);
    if (friendship?.state === "friend") {
      const { closeness } = friendship;
      const level = closeness >= 7 ? "เพื่อนสนิท" : closeness >= 3 ? "เพื่อนคุ้นเคย" : "เพื่อนใหม่";
      indicator.textContent = `♥ ${level} · ${closeness} แต้ม`;
      li.append(indicator);
      addAction(actions, peer, "ส่งข้อความส่วนตัว", "message");
      addAction(actions, peer, "ดูห้องทำงาน", "visit-office");
    } else if (friendship?.state === "incoming") {
      indicator.textContent = "ส่งคำขอเป็นเพื่อนถึงคุณ";
      li.append(indicator);
      addAction(actions, peer, "รับคำขอ", "accept");
      addAction(actions, peer, "ปฏิเสธ", "decline");
    } else if (friendship?.state === "outgoing") {
      indicator.textContent = "รอตอบรับ";
      li.append(indicator);
      addAction(actions, peer, "ยกเลิกคำขอ", "remove");
    } else {
      addAction(actions, peer, "ส่งข้อความส่วนตัว", "message");
      addAction(actions, peer, "เพิ่มเพื่อน", "request");
    }
    li.append(actions);
    return li;
  }

  for (const friend of friendships) roster.append(row(online.get(friend.id) ?? friend, friend));
  for (const peer of ordered) {
    if (!contacts.has(peer.id)) roster.append(row(peer));
  }
  if (!roster.childElementCount) {
    const empty = document.createElement("li");
    empty.textContent = "รอผู้เล่นคนอื่นเข้ามา";
    roster.append(empty);
  }
}

function updatePrivateRecipients() {
  const recipients = new Map(privateReceipts.map(({ sender, name }) => [sender, name]));
  for (const friend of friendships) {
    if (friend.state === "friend") recipients.set(friend.id, friend.name + (friend.online ? "" : " (ออฟไลน์)"));
  }
  for (const peer of latestPlayers) recipients.set(peer.id, peer.name);
  const select = get("private-peer");
  const unread = new Set(privateReceipts.filter(({ sender, lastId }) => lastId > (privateRead.get(sender) ?? 0) &&
    !(chatScope === "private" && chatPeer === sender)).map(({ sender }) => sender));
  get("chat-private").textContent = unread.size ? `แชทส่วนตัว (${unread.size})` : "แชทส่วนตัว";
  const options = [...recipients].map(([id, name]) => [id, name + (unread.has(id) ? " • ใหม่" : "")]);
  if (chatPeer && !recipients.has(chatPeer)) options.push([chatPeer, "ผู้เล่นออฟไลน์"]);
  const signature = JSON.stringify(options);
  if (select.dataset.signature !== signature) {
    select.dataset.signature = signature;
    select.replaceChildren(new Option("เลือกผู้เล่น", ""), ...options.map(([id, name]) => new Option(name, id)));
  }
  select.value = chatPeer;
}

function showChatStatus(message) {
  chatStatus.textContent = message;
  chatStatus.hidden = !message;
}

function updateChatButton() {
  const offlinePeer = chatScope === "private" && !latestPlayers.some(({ id }) => id === chatPeer)
    && !friendships.some(({ id, online }) => id === chatPeer && online);
  chatSend.disabled = offlinePeer || !chatOnline || sending || !chatInput.value.trim() ||
    (chatScope === "meeting" && confirmedMeeting !== activeMeeting);
  if (chatScope === "private") get("chat-note").textContent = chatPeer && offlinePeer
    ? "ผู้รับออฟไลน์ · อ่านข้อความเดิมได้" : "เห็นข้อความเฉพาะผู้ส่งและผู้รับ";
}

function updateChatChannel(reset = true) {
  const inMeeting = chatScope === "meeting";
  get("chat-meeting").hidden = !inMeeting;
  for (const scope of ["office", "private", "meeting"]) {
    get("chat-" + scope).hidden = scope === "meeting" ? !inMeeting : inMeeting;
    get("chat-" + scope).setAttribute("aria-pressed", chatScope === scope);
  }
  get("private-peer").hidden = chatScope !== "private";
  get("chat-note").textContent = inMeeting ? "ข้อความเห็นได้เฉพาะผู้เล่นในห้องประชุมนี้" : chatScope === "private" ? "เห็นข้อความเฉพาะผู้ส่งและผู้รับ" :
    "ผู้เล่นทุกห้อง";
  updatePrivateRecipients();
  if (!reset) return;
  chatVersion++;
  chatAfter = 0;
  chatLoaded = false;
  chatInput.value = "";
  pendingMessage = undefined;
  get("chat-empty").hidden = false;
  chatFeed.replaceChildren(get("chat-empty"));
  showChatStatus("");
  updateChatButton();
  void sync(true);
}

function updateMeetingChat(meeting) {
  if (activeMeeting === meeting) return;
  if (!activeMeeting) previousChatScope = chatScope;
  activeMeeting = meeting;
  confirmedMeeting = "";
  chatScope = meeting ? "meeting" : previousChatScope;
  updateChatChannel();
}

for (const scope of ["office", "private"]) {
  get("chat-" + scope).addEventListener("click", () => {
    if (activeMeeting || chatScope === scope || changingRooms) return;
    chatScope = scope;
    updateChatChannel();
  });
}

get("private-peer").addEventListener("change", (event) => {
  chatPeer = event.target.value;
  updateChatChannel();
});
roster.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-peer]");
  if (!button) return;
  const { peer, operation } = button.dataset;
  if (operation === "visit-office") {
    const friend = friendships.find(({ id, state }) => id === peer && state === "friend");
    if (friend) void friendOffice.visit(peer, friend.name);
    return;
  }
  if (operation === "message") {
    if (activeMeeting) return;
    chatScope = "private";
    chatPeer = peer;
    updateChatChannel();
    chatInput.focus();
    return;
  }
  if (friendRequests.has(peer)) return;
  friendRequests.add(peer);
  button.disabled = true;
  const status = get("friend-status");
  try {
    const response = await fetch("./api/friends", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(4500),
      body: JSON.stringify({ token, peer, operation }),
    });
    if (!response.ok) throw new Error("Friend action unavailable");
    const messages = {
      request: "ส่งคำขอเป็นเพื่อนแล้ว", accept: "เพิ่มเพื่อนแล้ว",
      decline: "ปฏิเสธคำขอแล้ว", remove: "ยกเลิกคำขอแล้ว",
    };
    status.textContent = messages[operation];
  } catch {
    status.textContent = "อัปเดตรายชื่อเพื่อนไม่สำเร็จ ลองอีกครั้ง";
  } finally {
    friendRequests.delete(peer);
    button.disabled = false;
    void sync(true);
  }
});

const emojiPicker = get("emoji-picker");
emojiPicker.addEventListener("click", (event) => {
  const emoji = event.target.closest("button[data-emoji]")?.dataset.emoji;
  if (!emoji) return;
  const { selectionStart, selectionEnd, value, maxLength } = chatInput;
  if (value.length - (selectionEnd - selectionStart) + emoji.length > maxLength) return;
  chatInput.setRangeText(emoji, selectionStart, selectionEnd, "end");
  emojiPicker.open = false;
  chatInput.focus();
  updateChatButton();
});

function drawChat(messages, serverTime) {
  const showNewSpeech = chatLoaded;
  chatLoaded = true;
  if (!messages?.length) return;
  const follow = chatFeed.scrollHeight - chatFeed.clientHeight - chatFeed.scrollTop < 38 || messages.some(({ own }) => own);
  get("chat-empty").hidden = true;
  const batch = document.createDocumentFragment();
  for (const { id, name: sender, senderId, body, sentAt, own } of messages) {
    if (id <= chatAfter) continue;
    const item = document.createElement("article");
    item.className = "chat-message";
    item.dataset.own = Boolean(own);
    const byline = document.createElement("div");
    byline.className = "chat-byline";
    const author = document.createElement("strong");
    author.textContent = own ? sender + " · คุณ" : sender;
    const time = document.createElement("time");
    const date = new Date(sentAt);
    time.dateTime = date.toISOString();
    time.textContent = chatTime.format(date);
    const text = document.createElement("p");
    text.className = "chat-body";
    text.dir = "auto";
    text.textContent = body;
    byline.append(author, time);
    item.append(byline, text);
    batch.append(item);
    const label = own ? selfLabel : remote.get(senderId)?.label;
    const age = Math.max(0, serverTime - sentAt);
    if (chatScope === "office" && showNewSpeech && label && age < speechLifetime) {
      showSpeech(label, body, performance.now() + speechLifetime - age);
    }
    chatAfter = id;
  }
  if (chatScope === "private" && chatPeer) privateRead.set(chatPeer, chatAfter);
  chatFeed.append(batch);
  while (chatFeed.childElementCount > 151) chatFeed.children[1].remove();
  if (follow) chatFeed.scrollTop = chatFeed.scrollHeight;
}

chatInput.addEventListener("input", updateChatButton);
get("chat-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const message = chatInput.value.trim();
  if (chatSend.disabled || !message || !chatOnline || sending || changingRooms) return;
  const version = chatVersion;
  if (!pendingMessage || pendingMessage.message !== message) {
    pendingMessage = { requestId: randomId(), message, scope: chatScope, peer: chatPeer, room, meeting: activeMeeting };
  }
  sending = true;
  updateChatButton();
  showChatStatus("กำลังส่ง…");
  try {
    const reply = await fetch("./api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(4500),
      body: JSON.stringify({ token, ...pendingMessage }),
    });
    if (version !== chatVersion) return;
    if (reply.status === 429) {
      showChatStatus("รอสักครู่แล้วกดส่งอีกครั้ง");
      return;
    }
    if (!reply.ok) throw new Error("Chat unavailable");
    pendingMessage = undefined;
    if (chatInput.value.trim() === message) chatInput.value = "";
    showChatStatus("");
    void sync(true);
  } catch {
    if (version === chatVersion) showChatStatus("ส่งข้อความไม่สำเร็จ ลองกดส่งอีกครั้ง");
  } finally {
    sending = false;
    updateChatButton();
  }
});

function connection(message, online) {
  chatOnline = online;
  updateChatButton();
  if (message === lastConnection) return;
  lastConnection = message;
  get("connection").textContent = message;
  get("connection-dot").dataset.live = online;
}

function removePeer(id, peer) {
  scene.remove(peer.avatar.body);
  peer.label.remove();
  remote.delete(id);
}

function updatePeers(players, total, inRoom) {
  const active = new Set();
  for (const state of players) {
    if (state.room !== room) continue;
    active.add(state.id);
    let peer = remote.get(state.id);
    if (!peer) {
      const avatar = makeAvatar(normalizeAvatar(state.avatarStyle));
      avatar.body.position.set(state.x, 0, state.z);
      scene.add(avatar.body);
      peer = { avatar, label: makeLabel(state.name, false), angle: state.rotation };
      remote.set(state.id, peer);
    }
    const signature = JSON.stringify(state.avatarStyle);
    if (peer.state && signature !== peer.styleSignature) {
      const nextAvatar = makeAvatar(normalizeAvatar(state.avatarStyle));
      nextAvatar.body.position.copy(peer.avatar.body.position);
      scene.remove(peer.avatar.body);
      peer.avatar = nextAvatar;
      scene.add(nextAvatar.body);
    }
    peer.styleSignature = signature;
    peer.label.firstElementChild.textContent = state.name;
    peer.state = state;
  }
  for (const [id, peer] of remote) {
    if (!active.has(id)) removePeer(id, peer);
  }
  drawRoster(players, total, inRoom);
}

async function sync(force = false) {
  if (layoutPreview || !name) return;
  clearTimeout(nextSync);
  if (requestPending) {
    syncAgain ||= force;
    return;
  }
  requestPending = true;
  const sentRoom = room;
  const version = chatVersion;
  try {
    const response = await fetch("./api/presence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(4500),
      body: JSON.stringify({ token, room, x: player.x, z: player.z, rotation: facing, emote, name, chatAfter, chatScope, chatPeer, seat, avatarStyle, coworkLayout, layoutVersion: layoutVersions[room] ?? 0, libraryReady: true, learningReady: true, friendsReady: true }),
    });
    if (!response.ok) throw new Error("Presence unavailable");
    const { players, total, inRoom, messages, serverTime, privateReceipts: receipts, friends = [], layoutVersion, meeting } = await response.json();
    if (sentRoom !== room) return;
    if (Number.isSafeInteger(layoutVersion) && layoutVersion !== (layoutVersions[room] ?? 0)) get("layout-reload").hidden = false;
    friendships = friends;
    updatePeers(players, total, inRoom);
    privateReceipts = receipts;
    if (version === chatVersion) {
      confirmedMeeting = meeting === activeMeeting ? meeting : "";
      if (chatScope !== "meeting" || confirmedMeeting) drawChat(messages, serverTime);
    }
    updatePrivateRecipients();
    connection("เชื่อมต่อแล้ว", true);
  } catch {
    if (sentRoom === room) {
      updatePeers([]);
      connection("กำลังเชื่อมต่อใหม่", false);
    }
  } finally {
    requestPending = false;
    if (syncAgain) {
      syncAgain = false;
      void sync();
    } else {
      nextSync = setTimeout(sync, 760);
    }
  }
}

async function init() {
  let layouts = {};
  try {
    const target = layoutPreview ? "/api/admin/layout?room=" + encodeURIComponent(previewRoom || "office") : "/api/office-layout?all=1";
    const response = await fetch(target, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw new Error("layout");
    const result = await response.json();
    if (layoutPreview) {
      room = result.room;
      layouts[room] = result.draft.items;
      Object.assign(player, rooms[room].spawn);
      get("layout-preview-status").textContent = "ทดลองผังร่าง · " + rooms[room].name;
      get("layout-preview-banner").querySelector("a").href = "/layout-admin?room=" + encodeURIComponent(room);
    } else {
      for (const [id, saved] of Object.entries(result.layouts)) {
        if (!Object.hasOwn(rooms, id) || !validLayout(saved.items)) continue;
        layouts[id] = saved.items;
        layoutVersions[id] = saved.version;
      }
    }
  } catch {
    if (layoutPreview) {
      get("layout-preview-status").textContent = "เปิดร่างไม่ได้ กรุณากลับไปเข้าสู่ระบบหรือโหลดร่างใหม่";
      document.body.classList.add("layout-preview");
      get("layout-preview-banner").hidden = false;
      return;
    }
  }
  document.body.classList.toggle("layout-preview", layoutPreview);
  get("layout-preview-banner").hidden = !layoutPreview;
  get("reload-office-layout").addEventListener("click", () => location.reload());
  const gpuCanvas = document.createElement("canvas");
  const context = gpuCanvas.getContext("webgl2", { antialias: true, alpha: false });
  const renderer = context ? new T.WebGLRenderer({ canvas: gpuCanvas, context }) : createSoftwareRenderer();
  const canvas = renderer.domElement;
  canvas.className = "office";
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "ฉากออฟฟิศสามมิติ คลิกพื้นหรือใช้คีย์บอร์ดเพื่อเดิน");
  stage.prepend(canvas);
  if (context) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.13;
  }

  const sky = new T.HemisphereLight(0xe4f2ff, 0x8a98aa, 1.9);
  scene.add(sky);
  const sun = new T.DirectionalLight(0xfff2df, 2.85);
  sun.position.set(-9, 18, 12);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 15, bottom: -15, far: 60 });
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = .028;
  sun.shadow.bias = -.00025;
  scene.add(sun);
  const fill = new T.DirectionalLight(0xc7e9ff, 1.1);
  fill.position.set(12, 8, -7);
  scene.add(fill);

  const world = buildWorld(layouts);
  for (const [id, model] of Object.entries(world)) rooms[id] = { ...rooms[id], seats: model.seats };
  const stationsHere = () => world[room].stations;
  const snacksHere = () => world[room].snacks;
  const microwaveHere = () => world[room].features?.microwave;
  const exerciseHere = key => {
    const spot = exerciseSpots[key];
    if (spot?.room !== room) return;
    return key === "aerobics" ? spot : world[room].features?.exercise;
  };
  scene.add(world[room].group);
  let avatar = makeAvatar(avatarStyle);
  avatar.body.position.set(player.x, 0, player.z);
  scene.add(avatar.body);
  selfLabel = makeLabel(`${name} · คุณ`, true);
  const activityButton = get("activity-button");
  const sitButton = get("sit");
  const menu = get("room-menu");
  const roomMarkers = get("room-markers");
  const hostBubble = get("room-welcome");
  let hostMarker;
  let welcomeTimer;
  let hostWaveUntil = 0;
  const hosts = Object.fromEntries(Object.entries(roomHosts).map(([id, config]) => {
    const model = makeAvatar(normalizeAvatar({ outfit: config.outfit, gender: config.gender, hairColor: id === "ceoOffice" ? "ash" : "black", hair: config.gender === "woman" || id === "cowork" || id === "library" ? "bob" : "short" }));
    const features = world[id].features;
    const position = features?.reception ?? features?.ceo?.(config) ?? config;
    model.body.position.set(position.x, 0, position.z);
    return [id, { ...config, model, route: [], nextStop: 1, resumeAt: 0, facing: position.facing ?? (config.marker ? 0 : .75) }];
  }));
  const executives = dceoTeam.map((original, index) => {
    const member = world.dceoOffice.features.executive?.(original) ?? original;
    const model = index === 0 ? hosts.dceoOffice.model
      : makeAvatar(normalizeAvatar({ outfit: "blazer", gender: member.woman ? "woman" : "man", hair: member.woman ? "bob" : "short" }));
    model.body.position.set(member.x, 0, member.z);
    return { ...member, model, waveUntil: 0 };
  });
  const secretary = makeAvatar(normalizeAvatar({gender:"woman", outfit:"smart", hair:"bun"}));
  secretary.body.position.set(-4.4,0,1.2);
  scene.add(hosts[room].model.body);

  function showHostMessage(line, image, imageAlt = "CEO") {
    clearTimeout(welcomeTimer);
    hostBubble.textContent = line;
    if (image) {
      const portrait = new Image();
      portrait.src = image;
      portrait.alt = imageAlt;
      hostBubble.prepend(portrait);
    }
    hostBubble.hidden = false;
    hostBubble.getAnimations().forEach((animation) => animation.cancel());
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      hostBubble.animate([{ opacity: 0, transform: "translateY(-8px) scale(.97)" }, { opacity: 1, transform: "none" }],
        { duration: 290, easing: "ease-out" });
    }
    welcomeTimer = setTimeout(() => { hostBubble.hidden = true; }, 9200);
  }

  const executiveImage = ({ portrait }) => "https://www.metrosystems.co.th/storage/leadership/" + portrait + ".webp";

  function greetExecutive(executive) {
    executive.waveUntil = performance.now() + 1350;
    if (executive.model === hosts.dceoOffice.model) hostWaveUntil = executive.waveUntil;
    showHostMessage(executive.name + " · " + executive.role + " — " + executive.line, executiveImage(executive), executive.name);
  }

  function showWelcome() {
    if (!name) return;
    const host = hosts[room];
    showHostMessage(host.line, room === "ceoOffice" ? "/assets/ceo.webp" : undefined);
    hostWaveUntil = performance.now() + 1350;
    if (host.patrol) {
      const position = host.model.body.position;
      const dx = player.x - position.x;
      const dz = player.z - position.z;
      if (Math.hypot(dx, dz) > .1) host.facing = Math.atan2(dx, dz);
    }
  }
  get("greet-host").addEventListener("click", showWelcome);
  const libraryDialog = get("policy-library");
  const hallDialog = get("hall-dialog");
  let markers = [];
  let walkAction;
  let snackPending;
  let officePending;
  let spillPending;
  const spillSources = new Set(["coffee", "water", "popcorn"]);
  let seatTarget;
  let seatedTravelTimer;
  let seatForMeal = false;
  let mealReady = false;
  const inCanteen = () => room === "canteen" || room === "clubCanteen";
  const heatButton = get("canteen-heat");
  const eatButton = get("canteen-eat");
  let standPoint;
  function interruptMovement() {
    releaseKeys();
    route = [];
    seatTarget = undefined;
    seatForMeal = false;
    walkAction = undefined;
    snackPending = undefined;
    officePending = undefined;
    spillPending = undefined;
    marker.visible = false;
  }
  const sports = createSports(token, interruptMovement, () => !layoutPreview && Boolean(name));
  const questScreen = createQuestScreen(interruptMovement, token);
  const monthly = createMonthlyMissions({
    onOpen: interruptMovement, passed: questScreen.passed,
    travel: (next) => enterRoom(next, true), editAvatar: openEditor,
  });
  const monthlyDialog = monthly.dialog;
  friendOffice = createFriendOffice({ token, wallet: monthly, interrupt: interruptMovement });
  const estate = createEstate({ wallet: monthly, interrupt: interruptMovement, sharing: friendOffice });
  let pendingCampusRoom;
  function enterCampusDestination(destination) {
    if (destination === "garden") estate.open("garden");
    else if (destination === room) {
      showWelcome();
      checkNotice();
    } else enterRoom(destination, true);
  }
  const campus = createCampus(({ room: destination }) => {
    if (!name) {
      pendingCampusRoom = destination;
      openEditor();
    } else enterCampusDestination(destination);
  }, shrineControl(token));
  const orientation = get("orientation-guide");
  const auditorium = get("auditorium-controls");
  const ball = new T.Mesh(new T.SphereGeometry(.18, 14, 10), new T.MeshStandardMaterial({ color: 0xe28134 }));
  let ballFlight;
  const basketball = createBasketball({
    token, wallet: monthly,
    releaseBall(made) {
      ballFlight = { start: performance.now(), made };
      scene.add(ball);
      facing = Math.PI;
      startEmote("shoot");

    },
  });
  function lineUpShot() {
    if (basketball.aiming || ballFlight) return;
    setRoute(shootingSpot);
    walkAction = { spot: shootingSpot, action: "basketball" };
  }
  const roomAction = get("campus-room-action");
  const boardroomLeadership = get("boardroom-leadership");
  const boardroomDirectory = get("boardroom-directory");
  get("boardroom-official").href = boardLink;
  boardroomLeadership.addEventListener("click", () => {
    interruptMovement();
    boardroomDirectory.showModal();
  });
  const extraActions = {
    basketball: ["ชู้ตบาส", lineUpShot],
    dataCenter: ["ชมภาพ Data Center", () => get("rack-photo").showModal()],
    orientation: ["เปิดคู่มือปฐมนิเทศ", () => orientation.showModal()],
    auditorium: ["ควบคุมเวที", () => auditorium.showModal()],
    warehouseHall: ["เปิดรายการขาย", () => estate.open("warehouse")],
  };
  const actionHere = () => extraActions[room] ?? extraActions[upperFloorTemplates[room]];
  roomAction.addEventListener("click", () => {
    if (!name || changingRooms) return;
    interruptMovement();
    actionHere()?.[1]();
  });
  for (const [title, description] of orientationTopics) {
    const topic = document.createElement("details");
    const label = document.createElement("summary");
    label.textContent = title;
    const copy = document.createElement("p");
    copy.textContent = description;
    topic.append(label, copy);
    get("orientation-topics").append(topic);
  }
  for (const button of orientation.querySelectorAll("[data-orientation-room]")) {
    button.addEventListener("click", () => {
      orientation.close();
      enterRoom(button.dataset.orientationRoom, true);
    });
  }
  const auditoriumGroup = world.auditorium.group;
  const stageModes = auditorium.querySelectorAll("[data-stage-mode]");
  for (const button of stageModes) {
    button.addEventListener("click", () => {
      const lights = auditoriumGroup.userData.concert;
      if (button.dataset.stageMode === "concert") scene.add(lights);
      else scene.remove(lights);
      for (const mode of stageModes) mode.setAttribute("aria-pressed", String(mode === button));
      auditorium.close();
      officeActivities.notify(button.dataset.stageMode === "concert" ? "เปิดโหมดคอนเสิร์ต" : "เปิดโหมดสัมมนา");
    });
  }
  get("auditorium-stage").addEventListener("click", () => {
    auditorium.close();
    stand();
    setRoute({ x: 0, z: -4.65 });
    canvas.focus();
  });
  function stageHeight({ x, z }) {
    const space = rooms[room];
    const step = (2.67 - (z + space.depth / 2)) / .43;
    if (step >= 0 && step < 6 && space.exits.some(exit => exit.stairs && Math.abs(exit.x - x) < .98)) {
      return .15 + Math.floor(step) * .20;
    }
    if (room === "pool" && inPool({ x, z })) return -.39;
    if (room !== "auditorium" || Math.abs(x) >= 7.5) return 0;
    if (z > -7.15 && z < -3.10) return .78;
    return z < -2.52 && z >= -3.10 && Math.abs(x) < 3.1 ? .4 : 0;
  }
  const canShowNotice = () => !layoutPreview && Boolean(name) && !changingRooms && !campus.dialog.open && !document.hidden;
  const checkNotice = () => { if (canShowNotice()) void monthly.checkNotice(canShowNotice); };
  window.addEventListener("focus", checkNotice);
  setInterval(checkNotice, 60000);
  const officeActivities = createOfficeActivities(() => startEmote("water"));
  const soc = createSocEvents({ wallet: monthly, interrupt: interruptMovement, notify: officeActivities.notify });
  const housekeeping = createHousekeeping({ scene, world, wallet: monthly, notify: officeActivities.notify, makeLabel, placeLabel, showSpeech, hideSpeech });
  housekeeping.arrive(room);
  const meetingButton = get("office-meeting");
  const complianceDialog = get("compliance-dialog");
  meetingButton.addEventListener("click", () => {
    interruptMovement();
    complianceDialog.showModal();
  });


  function openOfficeStation(station) {
    interruptMovement();
    facing = Math.atan2(station.x - player.x, station.z - player.z);
    officeActivities.open(station.id, station.label);
  }

  function visitOfficeStation(station) {
    if (!name || changingRooms) return;
    if (station.id === "meeting") {
      meetingButton.click();
      return;
    }
    setRoute(station.approach);
    if (Math.hypot(player.x - station.approach.x, player.z - station.approach.z) <= .55) {
      openOfficeStation(station);
      return;
    }
    officePending = station;
    canvas.focus({ preventScroll: true });
  }
  const assessmentMenu = get("assessment-menu");
  const topics = get("assessment-topics");
  for (const quest of quests) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.quest = quest.id;
    button.textContent = quest.title;
    button.addEventListener("click", () => {
      assessmentMenu.close();
      questScreen.open(quest);
    });
    topics.append(button);
  }
  function openAssessment() {
    for (const button of topics.children) {
      const quest = quests.find(({ id }) => id === button.dataset.quest);
      button.textContent = questScreen.passed(quest.id) ? `✓ ${quest.title} · ผ่านแล้ว` : quest.title;
    }
    interruptMovement();
    assessmentMenu.showModal();
  }
  const ring = new T.Mesh(
    new T.RingGeometry(.41, .48, 36),
    new T.MeshBasicMaterial({ color: 0x086a9b, side: T.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = .025;
  scene.add(ring);

  const marker = new T.Mesh(
    new T.RingGeometry(.18, .25, 28),
    new T.MeshBasicMaterial({ color: 0x006f76, side: T.DoubleSide }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  scene.add(marker);

  viewportWidth = 1;
  let viewportHeight = 1;
  function frameCamera() {
    const { width, depth } = rooms[room];
    const aspect = viewportWidth / viewportHeight;
    const vertical = Math.max(depth * .47 + 2.65, (width + depth * .34 + 1.3) / (2 * aspect));
    const horizontal = vertical * aspect;
    Object.assign(camera, { left: -horizontal, right: horizontal, top: vertical, bottom: -vertical });
    camera.position.copy(direction).multiplyScalar(38);
    camera.position.y += .45;
    camera.lookAt(0, .45, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    for (const marker of markers) positionRoomMarker(marker);
  }

  function positionRoomMarker({ button, point }) {
    projection.copy(point).project(camera);
    button.style.left = `${(projection.x + 1) * 50}%`;
    button.style.top = `${(1 - projection.y) * 50}%`;
  }

  new ResizeObserver(() => {
    viewportWidth = Math.max(stage.clientWidth, 1);
    viewportHeight = Math.max(stage.clientHeight, 1);
    renderer.setSize(viewportWidth, viewportHeight, false);
    frameCamera();
  }).observe(stage);
  frameCamera();

  function stand() {
    if (seat === null) return;
    clearTimeout(seatedTravelTimer);
    seat = null;
    Object.assign(player, standPoint);
    standPoint = undefined;
    sitButton.textContent = "หาที่นั่ง";
    void sync(true);
  }

  function setRoute(target, seatingRoute = false) {
    if (changingRooms || !name) return;
    walkAction = undefined;
    snackPending = undefined;
    officePending = undefined;
    spillPending = spillSources.has(emote) ? emote : undefined;
    if (emote !== "work" || !seatingRoute) stopEmote();
    stand();
    seatTarget = undefined;
    seatForMeal = false;
    route = findRoute(rooms[room], world[room].blockers, player, target);
    const destination = route.at(-1);
    marker.visible = Boolean(destination);
    if (destination) marker.position.set(destination.x, .045, destination.z);
  }

  function occupied(index) {
    return [...remote.values()].some(({ state }) => state.seat === index);
  }

  function sitAt(index, dining = false) {
    if (occupied(index)) {
      if (dining) officeActivities.notify("ที่นั่งนี้มีคนแล้ว ลองกดนั่งทานอาหารอีกครั้งค่ะ");
      return;
    }
    const selected = rooms[room].seats[index];
    interruptMovement();
    standPoint = { ...player };
    seat = index;
    if (emote === "work") emoteUntil = performance.now() + activities.work;
    facing = selected.facing;
    Object.assign(player, { x: selected.x, z: selected.z });
    sitButton.textContent = "ลุกขึ้น";
    if (dining) eatAtTable();
    else void sync(true);
    if (selected.destination) {
      const origin = room;
      officeActivities.notify("กำลังเปิด " + rooms[selected.destination].name.split(" · ").at(-1));
      seatedTravelTimer = setTimeout(() => {
        if (room === origin && seat === index) enterRoom(selected.destination, true);
      }, 650);
    }
  }

  function findSeat(nearby = false, hallRow, dining = false, seatFilter) {
    if (changingRooms) return;
    if (seat !== null) {
      stand();
      if (hallRow === undefined && !seatFilter) return;
    }
    const space = rooms[room];
    const distance = ({ x, z }) => Math.hypot(x - player.x, z - player.z);
    const choices = space.seats.map((spot, index) => ({ ...spot, index })).sort((a, b) => distance(a) - distance(b));
    for (const spot of choices) {
      if (hallRow !== undefined && spot.hallRow !== hallRow) continue;
      if (seatFilter && !seatFilter(spot)) continue;
      if (occupied(spot.index) || (nearby && distance(spot) > 1.65)) continue;
      const point = spot.approach ?? spot;
      if (distance(point) <= (spot.approach ? .55 : 1.52)) {
        sitAt(spot.index, dining);
        return true;
      }
      if (nearby && spot.approach) continue;
      const approaches = spot.approach ? [spot.approach] : Array.from({ length: 8 }, (_, i) => {
        const angle = i * Math.PI / 4;
        return { x: spot.x + Math.cos(angle) * 1.43, z: spot.z + Math.sin(angle) * 1.43 };
      }).filter(({ x, z }) => canStand(space, world[room].blockers, x, z)).sort((a, b) => distance(a) - distance(b));
      for (const approach of approaches) {
        setRoute(approach, true);
        const last = route.at(-1);
        const tolerance = spot.approach ? .54 : 1.5;
        if (last && Math.hypot(last.x - point.x, last.z - point.z) < tolerance) {
          seatTarget = spot.index;
          seatForMeal = dining;
          return true;
        }
      }
    }
    return false;
  }

  function sitInFloor2Meeting(destination) {
    if (room !== "buildingDFloor2" || !name || changingRooms) return;
    if (!findSeat(false, undefined, false, spot => spot.destination === destination)) officeActivities.notify("ห้องนี้ยังไม่มีที่นั่งว่างค่ะ");
    canvas.focus({ preventScroll: true });
  }

  const elevatorDialog = get("building-d-elevator");
  function openElevator(bank) {
    if (elevatorDialog.open || !name || changingRooms || !bank) return;
    interruptMovement();
    get("building-d-elevator-title").textContent = "ลิฟต์ตึก " + bank;
    const floors = elevatorFloors[bank];
    get("building-d-floors").replaceChildren(...floors.map(({ room: destination, label, teams }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.disabled = destination === room;
      const text = document.createElement("strong");
      text.textContent = label + (destination === room ? " · ชั้นปัจจุบัน" : "");
      button.append(text);
      if (teams.length) {
        const departments = document.createElement("small");
        departments.textContent = teams.join(" · ");
        button.append(departments);
      }
      button.addEventListener("click", () => {
        const arrival = rooms[destination].exits.find(exit => exit.bank === bank);
        elevatorDialog.close();
        enterRoom(destination, true, { x: arrival.x, z: arrival.z + .44 });
      });
      return button;
    }));
    elevatorDialog.showModal();
  }

  function visitDoor(exit) {
    setRoute(exit);

    canvas.focus({ preventScroll: true });
  }

  function openLibrary() {
    interruptMovement();
    libraryDialog.showModal();
  }

  function makeRoomMarker(text, point, action, interaction) {
    const button = document.createElement("button");
    button.type = "button";
    if (interaction) {
      const icon = document.createElement("span");
      icon.textContent = interaction.icon;
      icon.setAttribute("aria-hidden", "true");
      button.classList.add("interaction-marker");
      button.setAttribute("aria-label", text);
      button.append(icon);
      button.dataset.hint = "E · " + text;
    } else {
      button.textContent = text;
    }
    button.addEventListener("click", action);
    roomMarkers.append(button);
    return { button, point, interaction };
  }

  function nearestInteraction() {
    let nearest;
    let distance = 1.65;
    for (const marker of markers) {
      if (!marker.interaction || marker.button.hidden) continue;
      const spot = marker.interaction.approach ?? marker.point;
      const gap = Math.hypot(player.x - spot.x, player.z - spot.z);
      if (gap < distance) {
        nearest = marker;
        distance = gap;
      }
    }
    return nearest;
  }

  function updateInteractionMarkers() {
    for (const { interaction, button } of markers) {
      if (interaction) button.hidden = Boolean(interaction.busy?.());
    }
    const nearest = nearestInteraction();
    for (const { interaction, button } of markers) {
      if (interaction) button.classList.toggle("nearby", nearest?.button === button && !roomMarkers.matches(":has(.interaction-marker:hover, .interaction-marker:focus-visible)"));
    }
  }

  const swimBoard = get("swimming-board");
  let swimRankRequest = 0;
  async function showSwimRanks(order = "wins") {
    const current = ++swimRankRequest;
    const list = get("swimming-board-list"), status = get("swimming-board-status");
    for (const button of swimBoard.querySelectorAll("[data-swim-rank]")) {
      button.setAttribute("aria-pressed", String(button.dataset.swimRank === order));
    }
    list.replaceChildren();
    status.textContent = "กำลังโหลดตารางอันดับ…";
    if (!swimBoard.open) {
      interruptMovement();
      swimBoard.showModal();
    }
    try {
      const response = await fetch("/api/sport-board?sport=swimming&order=" + order, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error("rank");
      const { players } = await response.json();
      if (current !== swimRankRequest) return;
      status.textContent = players.length ? "" : "ยังไม่มีผลการแข่งขัน";
      list.replaceChildren(...players.map(player => {
        const row = document.createElement("li");
        row.textContent = player.name + " · " + (order === "wins" ? player.wins + " ชนะ" : player.high + " คะแนน");
        return row;
      }));
    } catch {
      if (current === swimRankRequest) status.textContent = "โหลดตารางอันดับไม่ได้ กรุณาลองอีกครั้ง";
    }
  }
  for (const button of swimBoard.querySelectorAll("[data-swim-rank]")) {
    button.addEventListener("click", () => void showSwimRanks(button.dataset.swimRank));
  }

  function refreshRoomMarkers() {
    roomMarkers.replaceChildren();
    hostMarker = undefined;
    const space = rooms[room];
    markers = space.exits.map((exit) => {
      if (exit.elevator) {
        return makeRoomMarker("เลือกลิฟต์", new T.Vector3(exit.x, 2.85, -space.depth / 2), () => openElevator(exit.bank), {
          icon: "🛗", approach: exit, busy: () => elevatorDialog.open,
        });
      }
      if (exit.stairs) {
        return makeRoomMarker(exit.label, new T.Vector3(exit.x, 2.75, -space.depth / 2), () => visitDoor(exit), {
          icon: "↕", approach: exit,
        });
      }
      const marker = makeRoomMarker(exit.next === "office" ? "กลับ Office" : "ไป " + exit.label,
        new T.Vector3(exit.x, 2.52, -space.depth / 2), () => visitDoor(exit));
      marker.button.classList.add("portal-control");
      return marker;
    });
    if (room === "buildingDFloor2") {
      for (const meeting of world[room].features.miniRooms) {
        markers.push(makeRoomMarker(meeting.label, new T.Vector3(meeting.x, 2.42, meeting.z),
          () => sitInFloor2Meeting(meeting.destination), {
            icon: meeting.icon,
            approach: space.seats.find(seat => seat.destination === meeting.destination)?.approach,
            busy: () => space.seats[seatTarget]?.destination === meeting.destination ||
              space.seats[seat]?.destination === meeting.destination || changingRooms,
          }));
      }
    }
    const miniCinema = world[room].features?.cinema;
    if (miniCinema) {
      markers.push(makeRoomMarker("เข้าห้องดูหนัง", new T.Vector3(miniCinema.x, 2.55, miniCinema.z),
        () => enterRoom("cinema", true), { icon: "🎬", busy: () => changingRooms }));
    }
    if (room === "ceoOffice") {
      markers.push(makeRoomMarker("เลขานุการ",new T.Vector3(-4.4,2,1.2),() => {
        officeActivities.notify("เลขานุการ · สวัสดีค่ะ เชิญพบ CEO ที่โต๊ะทำงานได้เลยค่ะ");
      }, {icon:"ⓘ"}));
    }
    if (room === "dceoOffice") {
      for (const executive of executives) {
        const position = executive.model.body.position;
        const info = makeRoomMarker(executive.name, new T.Vector3(position.x, 2.35, position.z),
          () => greetExecutive(executive), { icon: "ⓘ", approach: position, busy: () => !hostBubble.hidden });
        const photo = new Image();
        photo.className = "executive-portrait";
        photo.alt = "";
        photo.src = executiveImage(executive);
        photo.addEventListener("error", () => photo.remove(), { once: true });
        info.button.append(photo);
        markers.push(info);
      }
    }
    const microwave = microwaveHere();
    if (microwave) {
      markers.push(makeRoomMarker("อุ่นอาหาร", new T.Vector3(microwave.x, 2.05, microwave.z), lineUpMicrowave, {
        icon: "🍱", approach: microwave.approach, busy: microwaveBusy,
      }));
    }
    const pingpong = world[room].features?.pingpong;
    if (pingpong) markers.push(makeRoomMarker("แข่งปิงปอง", new T.Vector3(pingpong.x, 1.9, pingpong.z),
      () => sports.open("pingpong"), { icon: "🏓" }));
    const sauna = world[room].features?.sauna;
    if (sauna) markers.push(makeRoomMarker("เข้าห้องซาวน่า", new T.Vector3(sauna.x, 2.5, sauna.z),
      () => enterRoom("clubSauna1", true), { icon: "♨", approach: sauna.approach }));
    if (room === "pool") {
      markers.push(makeRoomMarker("แข่งว่ายน้ำ", new T.Vector3(poolEntrance.x, 1.2, poolEntrance.z),
        () => sports.open("swimming"), { icon: "🏊", approach: poolEntrance }));
      markers.push(makeRoomMarker("ตารางอันดับว่ายน้ำ", new T.Vector3(6.0, 2.35, 3.68),
        () => void showSwimRanks(), { icon: "🏆", approach: { x: 6, z: 4.3 } }));
    }
    if (room === "basketball") {
      const scoreboard = world[room].features.scoreboard;
      if (scoreboard) markers.push(makeRoomMarker("ดูอันดับชู้ตบาส", new T.Vector3(scoreboard.x, 2.54, scoreboard.z), () => {
        interruptMovement();
        basketball.openBoard();
      }, { icon: "🏆", approach: scoreboard.approach, busy: () => basketball.board.open || basketball.aiming }));
      markers.push(makeRoomMarker("ชู้ตบาส", new T.Vector3(basket.x,3.9,basket.z), lineUpShot, {icon:"🏀", approach:shootingSpot, busy:()=>basketball.aiming || ballFlight || walkAction?.action === "basketball"}));
    }
    for (const key of Object.keys(exerciseSpots)) {
      const spot = exerciseHere(key);
      if (!spot) continue;
      markers.push(makeRoomMarker(spot.label, new T.Vector3(spot.x, .65, spot.z), () => walkToExercise(key), {
        icon: spot.icon, busy: () => emote === key || walkAction?.action === key,
      }));
    }
    const host = hosts[room];
    if (room !== "dceoOffice") {
      const position = host.model.body.position;
      hostMarker = makeRoomMarker(host.marker || "ข้อมูลจากเจ้าบ้าน", new T.Vector3(position.x, 2.35, position.z), showWelcome, {
        icon: "ⓘ", approach: host.marker ? { x: position.x, z: position.z + 2.24 } : position,
        busy: () => !hostBubble.hidden,
      });
      markers.push(hostMarker);
    }
    for (const station of stationsHere()) {
      if (station.id === "meeting") continue;
      markers.push(makeRoomMarker(station.label,
        new T.Vector3(station.x, station.height + .23, station.z), () => visitOfficeStation(station), {
          icon: station.id === "printer" ? "🖨️" : "🚰", approach: station.approach,
          busy: () => officePending === station || officeActivities.dialog.open || (station.id === "water" && emote === "water"),
        }));
    }
    for (const station of snacksHere()) {
      markers.push(makeRoomMarker(station.label, new T.Vector3(station.x, 2.27, station.z), () => orderSnack(station),
        {icon:station.action==="coffee" ? "☕" : "🍿",approach:station.approach,busy:()=>snackPending===station || emote===station.action}));
    }
    if (room === "cowork") {
      const hallSeat = space.seats.find(spot => spot.hallRow === 0);
      if (hallSeat) markers.push(makeRoomMarker("Mini Hall · เลือกที่นั่ง", new T.Vector3(hallSeat.x, 1.94, hallSeat.z), openHall,
        { icon: "🎟️", busy: () => hallDialog.open || seatTarget !== undefined || seat !== null }));
      for (const booth of world[room].features.phoneBoxes) {
        markers.push(makeRoomMarker("เข้าห้องโทรศัพท์ " + booth.label, new T.Vector3(booth.x, 2.82, booth.z + .9), () => {
          if (!findSeat(false, undefined, false, spot => spot.phoneBox === booth.id)) {
            officeActivities.notify("ห้องโทรศัพท์นี้ไม่ว่างหรือเดินไปไม่ถึง");
          }
        }, { icon: "☎", busy: () => space.seats[seat]?.phoneBox === booth.id || space.seats[seatTarget]?.phoneBox === booth.id }));
      }
    }

    if (room === learningRoom) {
      markers.push(makeRoomMarker("เริ่ม Assessment", new T.Vector3(7.87, 2.08, -4.93), openAssessment, {icon:"📝",busy:()=>assessmentMenu.open || questScreen.dialog.open}));
    }
    const libraryCounter = world[room].features?.library;
    if (libraryCounter) {
      markers.push(makeRoomMarker("เปิดคลังนโยบาย", new T.Vector3(libraryCounter.x, 1.92, libraryCounter.z), openLibrary, { icon:"📚", approach:libraryCounter.approach, busy:()=>libraryDialog.open }));
    }
  }

  function openHall() {
    if (!name || changingRooms) return;
    interruptMovement();
    const container = get("hall-seats");
    const status = get("hall-status");
    status.textContent = "";
    container.replaceChildren();
    for (const [row, label] of ["แถวหลัง", "แถวกลาง", "แถวหน้า"].entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "นั่ง " + label;
      button.disabled = rooms.cowork.seats.every((spot, index) => spot.hallRow !== row || occupied(index));
      button.addEventListener("click", () => {
        if (!findSeat(false, row)) {
          interruptMovement();
          status.textContent = "ที่นั่งแถวนี้ไม่ว่างหรือเดินไปไม่ถึง";
          return;
        }
        hallDialog.close();
        canvas.focus({ preventScroll: true });
      });
      container.append(button);
    }
    hallDialog.showModal();
  }

  function orderSnack(station) {
    if (!name || changingRooms) return;
    setRoute(station.approach);
    snackPending = station;
    canvas.focus({ preventScroll: true });
  }

  function updateRoomControls() {
    basketball.setRoom(room === "basketball");
    get("canteen-actions").hidden = !inCanteen();
    menu.open = false;
    const list = get("room-list");
    list.replaceChildren();
    const mapButton = document.createElement("button");
    mapButton.type = "button";
    mapButton.textContent = "แผนที่อาคาร A–K";
    mapButton.addEventListener("click", () => {
      menu.open = false;
      interruptMovement();
      campus.open();
    });
    list.append(mapButton);
    for (const exit of rooms[room].exits) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = exit.next === "office" ? "กลับ Office" : exit.label;
      button.addEventListener("click", () => {
        if (exit.elevator) { menu.open = false; openElevator(exit.bank); }
        else enterRoom(exit.next);
      });
      list.append(button);
    }
    if (world[room].features?.sauna) {
      const saunaButton = document.createElement("button");
      saunaButton.type = "button";
      saunaButton.textContent = "ห้องซาวน่า";
      saunaButton.onclick = () => enterRoom("clubSauna1", true);
      list.append(saunaButton);
    }
    for (const [view, label] of [["garden", "MSC สวนหลังบ้าน"], ["office", "ห้องทำงานของฉัน"], ["warehouse", "คลังสินค้า"]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", () => {
        menu.open = false;
        estate.open(view);
      });
      list.append(button);
    }
    roomAction.hidden = !actionHere();
    boardroomLeadership.hidden = room !== "boardroom";
    roomAction.textContent = actionHere()?.[0] ?? "";
    get("club-actions").hidden = !Object.keys(exerciseSpots).some(exerciseHere);
    for (const key of Object.keys(exerciseSpots)) get(key).hidden = !exerciseHere(key);
    meetingButton.hidden = !stationsHere().some(({ id }) => id === "meeting");
    get("soc-room-open").hidden = room !== "quest";
    sitButton.hidden = !rooms[room].seats.length;
    activityButton.hidden = room !== learningRoom && room !== "library";
    activityButton.textContent = room === "library" ? "เปิดคลังนโยบาย" : "เปิด Assessment";
    refreshRoomMarkers();
    get("room-name").textContent = rooms[room].name;
    const teamsPanel = get("room-departments");
    const floor = buildingDFloors.find(item => item.room === room);
    teamsPanel.hidden = !floor;
    teamsPanel.replaceChildren(...(floor?.teams ?? []).map(team => {
      const line = document.createElement("li");
      line.textContent = team;
      return line;
    }));
  }
  updateRoomControls();
  frameCamera();
  updateChatChannel(false);
  sitButton.addEventListener("click", () => {
    findSeat();
    canvas.focus({ preventScroll: true });
  });
  activityButton.addEventListener("click", () => {
    if (!name || changingRooms) return;
    if (room === "library") openLibrary();
    if (room === learningRoom) openAssessment();
  });

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || changingRooms || !name || basketball.aiming) return;
    canvas.focus({ preventScroll: true });
    const bounds = canvas.getBoundingClientRect();
    mouse.set(2 * (event.clientX - bounds.left) / bounds.width - 1, 1 - 2 * (event.clientY - bounds.top) / bounds.height);
    ray.setFromCamera(mouse, camera);
    const { exits, depth, width } = rooms[room];
    for (const exit of exits) {
      const door = new T.Box3(
        new T.Vector3(exit.x - 1.46, 0, -depth / 2 - .26),
        new T.Vector3(exit.x + 1.46, 2.84, -depth / 2 + .33),
      );
      if (ray.ray.intersectsBox(door)) {
        if (exit.elevator) openElevator(exit.bank);
        else visitDoor(exit);
        return;
      }
    }
    if (room === "orientation") {
      const miniature = world[room].objects.get("fixture-cinema-mini");
      if (miniature && ray.intersectObject(miniature.mesh, true).length) {
        enterRoom("cinema", true);
        return;
      }
    }
    const hitsAvatar = ({ model }) => {
      const { x, z } = model.body.position;
      return ray.ray.intersectsBox(new T.Box3(
        new T.Vector3(x - .41, 0, z - .39), new T.Vector3(x + .41, 1.77, z + .39),
      ));
    };
    const executive = room === "dceoOffice" && executives.find(hitsAvatar);
    if (executive) {
      greetExecutive(executive);
      return;
    }
    if (room !== "dceoOffice" && hitsAvatar(hosts[room])) {
      showWelcome();
      return;
    }
    if (room === "buildingDFloor2" || room === "boardroom") {
      const chair = rooms[room].seats.find(({ x, z, destination }) => (destination || room === "boardroom") && ray.ray.intersectsBox(new T.Box3(
        new T.Vector3(x - .33, 0, z - .34), new T.Vector3(x + .33, .99, z + .34),
      )));
      if (chair) {
        if (room === "boardroom") findSeat(false, undefined, false, spot => spot.x === chair.x && spot.z === chair.z);
        else sitInFloor2Meeting(chair.destination);
        return;
      }
    }
    const microwave = microwaveHere();
    if (microwave && ray.ray.intersectsBox(new T.Box3(
      new T.Vector3(microwave.x - .84, 1.13, microwave.z - .44),
      new T.Vector3(microwave.x + .84, 1.91, microwave.z + .46),
    ))) {
      lineUpMicrowave();
      return;
    }
    for (const station of stationsHere()) {
      const { x, z, width, depth, height } = station;
      const object = new T.Box3(
        new T.Vector3(x - width / 2, 0, z - depth / 2),
        new T.Vector3(x + width / 2, height, z + depth / 2),
      );
      if (ray.ray.intersectsBox(object)) { visitOfficeStation(station); return; }
    }
    for (const station of snacksHere()) {
      const { x, z } = station;
      const machine = new T.Box3(new T.Vector3(x - .76, 0, z - .76), new T.Vector3(x + .76, 2.10, z + .76));
      if (ray.ray.intersectsBox(machine)) { orderSnack(station); return; }
    }
    if (ray.ray.intersectPlane(plane, hit) && Math.abs(hit.x) < width / 2 && Math.abs(hit.z) < depth / 2) {
      setRoute(hit);
    }
  });
  const activities = { wave: 2200, clap: 2900, dance: 4500, coffee: 3400, water: 3400, work: 5000, popcorn: 3600, yoga: 6500, aerobics: 6500, fitness: 6500, shoot: 650, heatMeal: 2400, eatMeal: 5500 };

  function microwaveBusy() {
    return mealReady || emote === "heatMeal" || emote === "eatMeal" || walkAction?.action === "heatMeal";
  }

  function lineUpMicrowave() {
    const microwave = microwaveHere();
    if (!microwave || !name || changingRooms || microwaveBusy()) return;
    setRoute(microwave.approach);
    walkAction = { spot: microwave.approach, action: "heatMeal", fixture: microwave };
    canvas.focus({ preventScroll: true });
  }

  function eatAtTable() {
    if (!mealReady || seat === null || !inCanteen()) return;
    mealReady = false;
    startEmote("eatMeal");
    officeActivities.notify("กำลังนั่งทานอาหาร");
  }

  heatButton.addEventListener("click", lineUpMicrowave);
  eatButton.addEventListener("click", () => {
    if (!mealReady || !inCanteen() || changingRooms) return;
    if (seat !== null) eatAtTable();
    else if (!findSeat(false, undefined, true)) officeActivities.notify("ยังไม่มีที่นั่งว่างค่ะ");
    canvas.focus({ preventScroll: true });
  });

  function walkToExercise(action) {
    const spot = exerciseHere(action);
    if (!spot) return;
    setRoute(spot);
    walkAction = {spot, action};
  }
  function disposeSnack(action) {
    const index = action === "coffee" ? 2 : 1;
    const bins = world[room].bins.filter(bin => bin.index === index);
    const spot = bins.reduce((nearest, bin) => {
      const distance = Math.hypot(bin.approach.x - player.x, bin.approach.z - player.z);
      return !nearest || distance < nearest.distance ? { ...bin.approach, distance } : nearest;
    }, undefined);
    if (!spot) {
      officeActivities.notify(action === "coffee" ? "ชั้นนี้ยังไม่มีถังสีเหลือง" : "ชั้นนี้ยังไม่มีถังสีน้ำเงิน");
      return;
    }
    setRoute(spot);
    walkAction = { spot, action: "dispose" };
    officeActivities.notify(action === "coffee" ? "นำแก้วพลาสติกเปล่าไปถังสีเหลือง" : "นำถุงป๊อปคอร์นเปื้อนอาหารไปถังสีน้ำเงิน");
  }
  function stopEmote() {
    if (!emote) return;
    get(emote)?.setAttribute("aria-pressed", "false");
    emote = "";
    void sync(true);
  }
  function startEmote(action) {
    stopEmote();
    interruptMovement();
    if (["dance", "yoga", "aerobics", "fitness"].includes(action)) stand();
    emote = action;
    emoteUntil = performance.now() + activities[action];
    get(action)?.setAttribute("aria-pressed", "true");
    if (action === "work" && seat === null) findSeat();
    void sync(true);
  }
  for (const action of emotes) {
    get(action)?.addEventListener("click", () => {
      if (!name || changingRooms) return;
      if (emote === action) { stopEmote(); return; }
      const exercise = exerciseSpots[action];
      if (exercise) {
        if (exercise.room === room) walkToExercise(action);
      } else startEmote(action);
    });
  }
  const entry = get("entry");
  const form = get("entry-form");
  const nameInput = get("entry-name");
  const cancel = get("entry-cancel");
  const fields = get("avatar-fields");
  const editorScene = new T.Scene();
  editorScene.background = new T.Color(0xb7d3e4);
  const editorStage = new T.Group();
  editorStage.userData.staticRoom = true;
  editorScene.add(editorStage);
  const pedestal = new T.Mesh(new T.CylinderGeometry(.53, .58, .14, 30), new T.MeshStandardMaterial({ color: 0x467892 }));
  pedestal.position.y = -.082;
  editorStage.add(pedestal);
  const editorCamera = new T.OrthographicCamera(-1.1, 1.1, 1.1, -1.1, .1, 20);
  editorCamera.position.set(3, 2.4, 6);
  editorCamera.lookAt(0, .82, 0);
  editorCamera.updateMatrixWorld();
  const editorRenderer = createSoftwareRenderer();
  editorRenderer.setSize(256, 256);
  get("avatar-preview").append(editorRenderer.domElement);
  let previewAvatar;
  let previewFrame;
  let showBack = false;
  for (const [field, label] of Object.entries({ gender: "เพศ", outfit: "ชุด", hair: "ทรงผม", hairColor: "สีผม", clip: "กิ๊บติดผม", glasses: "แว่น", hat: "หมวก", wings: "ปีก", pet: "สัตว์เลี้ยง" })) {
    const wrapper = document.createElement("label");
    wrapper.textContent = label;
    const select = document.createElement("select");
    select.name = field;
    for (const [value, title] of Object.entries(avatarOptions[field])) select.add(new Option(title, value));
    wrapper.append(select);
    fields.append(wrapper);
  }
  const profileScene = new T.Scene();
  profileScene.background = new T.Color(0xd7ecfa);
  const profileStage = new T.Group();
  profileStage.userData.staticRoom = true;
  profileScene.add(profileStage);
  const profileCamera = new T.OrthographicCamera(-.43, .43, .43, -.43, .1, 10);
  profileCamera.position.set(.6, 1.62, 3.2);
  profileCamera.lookAt(0, 1.40, 0);
  profileCamera.updateMatrixWorld();
  const profileRenderer = createSoftwareRenderer();
  profileRenderer.setSize(120, 120);
  profileRenderer.domElement.setAttribute("aria-hidden", "true");
  get("edit-avatar").append(profileRenderer.domElement);

  function drawProfile() {
    get("profile-name").textContent = name || "ผู้เล่น MSC";
    const portrait = makeAvatar(avatarStyle);
    profileScene.add(portrait.body);
    profileRenderer.render(profileScene, profileCamera);
    profileScene.remove(portrait.body);
  }
  drawProfile();

  const accessoryFields = ["wings", "pet"];
  function selectedStyle() {
    const style = normalizeAvatar(Object.fromEntries(new FormData(form)));
    for (const field of accessoryFields) {
      if (!monthly.ownsAccessory(field)) style[field] = "none";
    }
    return style;
  }
  function drawPreview() {
    if (previewAvatar) editorScene.remove(previewAvatar.body);
    previewAvatar = makeAvatar(selectedStyle());
    editorScene.add(previewAvatar.body);
    animateAvatar(previewAvatar, 0, 0, "", showBack ? Math.PI + .08 : .10);
    clearTimeout(previewFrame);
    previewFrame = setTimeout(() => editorRenderer.render(editorScene, editorCamera), 34);
  }
  function openEditor() {
    nameInput.value = name;
    for (const field of accessoryFields) {
      const option = form.elements[field].options[1];
      option.disabled = !monthly.ownsAccessory(field);
      option.textContent = avatarOptions[field].metro + (option.disabled ? " · แลกด้วย STK" : "");
    }
    for (const [field, value] of Object.entries(avatarStyle)) {
      const control = form.elements[field];
      control.value = [...control.options].some((option) => option.value === value && !option.disabled) ? value : "none";
    }
    get("entry-status").textContent = "";
    get("entry-submit").textContent = name ? "บันทึกอวาตาร์" : "เข้าอาคาร";
    cancel.hidden = !name;
    interruptMovement();
    entry.showModal();
    drawPreview();
  }
  fields.addEventListener("change", drawPreview);
  get("avatar-turn").addEventListener("click", (event) => {
    showBack = !showBack;
    event.currentTarget.textContent = showBack ? "ดูด้านหน้า" : "ดูด้านหลัง";
    drawPreview();
  });
  get("edit-avatar").addEventListener("click", openEditor);
  cancel.addEventListener("click", () => entry.close());
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = nameInput.value.trim();
    if (!validName.test(value)) {
      get("entry-status").textContent = "ใช้ตัวอักษร ตัวเลข เว้นวรรค จุด หรือขีดได้สูงสุด 24 ตัว";
      return;
    }
    name = value;
    avatarStyle = selectedStyle();
    saveProfile(name, avatarStyle);
    const nextAvatar = makeAvatar(avatarStyle);
    nextAvatar.body.position.copy(avatar.body.position);
    scene.remove(avatar.body);
    avatar = nextAvatar;
    scene.add(avatar.body);
    selfLabel.firstElementChild.textContent = `${name} · คุณ`;
    drawProfile();
    entry.close();
    canvas.focus({ preventScroll: true });
    void sync(true);
  });
  entry.addEventListener("cancel", (event) => { if (!name) event.preventDefault(); });
  entry.addEventListener("close", () => {
    if (!pendingCampusRoom || !name) return;
    const destination = pendingCampusRoom;
    pendingCampusRoom = undefined;
    enterCampusDestination(destination);
    checkNotice();
  });
  if (layoutPreview) showWelcome();
  else campus.open(true);
  const full = get("fullscreen");
  function showFullscreenState() {
    const active = Boolean(document.fullscreenElement) || document.body.classList.contains("full-view");
    full.textContent = active ? "ออกจากเต็มจอ" : "เต็มจอ";
    full.setAttribute("aria-pressed", String(active));
  }
  full.addEventListener("click", async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.body.classList.contains("full-view")) document.body.classList.remove("full-view");
    else {
      try { await document.documentElement.requestFullscreen(); }
      catch { document.body.classList.add("full-view"); }
    }
    showFullscreenState();
  });
  document.addEventListener("fullscreenchange", showFullscreenState);

  window.addEventListener("keydown", (event) => {
    if (!name || questScreen.dialog.open || monthlyDialog.open || estate.dialog.open || friendOffice.dialog.open || soc.dialog.open || complianceDialog.open || officeActivities.dialog.open || assessmentMenu.open || libraryDialog.open || hallDialog.open || campus.dialog.open || orientation.open || auditorium.open || elevatorDialog.open || get("rack-photo").open || boardroomDirectory.open || sports.dialog.open || swimBoard.open || basketball.aiming || basketball.board.open || entry.open || menu.open || event.altKey || event.metaKey || event.ctrlKey ||
        event.target.closest?.("input, textarea, select, [contenteditable]")) return;
    if (!event.repeat && !changingRooms && (event.code === "KeyE" || event.key?.toLowerCase() === "e")) {
      event.preventDefault();
      const interaction = nearestInteraction();
      if (interaction && seat === null) interaction.button.click();
      else if (room === learningRoom && seat === null) openAssessment();
      else if (room === "library" && seat === null) openLibrary();
      else findSeat(true);
      return;
    }
    const key = getMovementKey(event);
    if (!key) return;
    event.preventDefault();
    if (changingRooms) return;
    if (spillSources.has(emote)) spillPending = emote;
    stopEmote();
    stand();
    seatTarget = undefined;
    seatForMeal = false;
    walkAction = undefined;
    snackPending = undefined;
    officePending = undefined;
    if (!event.repeat) tapKeys.add(key);
    keys.add(key);
    route = [];
    marker.visible = false;
  });
  window.addEventListener("keyup", (event) => keys.delete(getMovementKey(event)));
  function releaseKeys() {
    keys.clear();
    tapKeys.clear();
  }
  window.addEventListener("blur", releaseKeys);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) releaseKeys();
    if (!document.hidden) void sync(true);
  });

  window.addEventListener("pageshow", (event) => { if (event.persisted) void sync(true); });
  window.addEventListener("pagehide", () => {
    clearTimeout(nextSync);
  });

  function enterRoom(next, missionShortcut = false, arrival) {
    if (layoutPreview || !name || changingRooms || next === room || !Object.hasOwn(rooms, next)) return;
    if (!missionShortcut && !rooms[room].exits.some((exit) => exit.next === next)) return;
    if (next === "buildingDFloor2" && !arrival) {
      const target = rooms[next].seats.find(seat => seat.destination === room);
      if (target) arrival = target.approach;
    }
    stopEmote();
    changingRooms = true;
    stand();
    interruptMovement();
    const transition = get("transition");
    transition.textContent = rooms[next].name;
    transition.classList.add("active");
    setTimeout(() => {
      const previous = room;
      mealReady = false;
      const previousWorld = world[previous].group;
      scene.remove(previousWorld);
      if (previous === "auditorium") {
        scene.remove(auditoriumGroup.userData.concert);
        for (const mode of stageModes) mode.setAttribute("aria-pressed", String(mode.dataset.stageMode === "seminar"));
      }
      if (previous === "ceoOffice") scene.remove(secretary.body);
      if (previous === "dceoOffice") for (const { model } of executives.slice(1)) scene.remove(model.body);
      scene.remove(hosts[previous].model.body);
      hideSpeech(selfLabel);
      room = next;
      housekeeping.arrive(room);
      const roomWorld = world[room].group;
      scene.add(roomWorld);
      if (room === "ceoOffice") scene.add(secretary.body);
      if (room === "dceoOffice") for (const { model } of executives.slice(1)) scene.add(model.body);
      scene.add(hosts[room].model.body);
      get("quest-caption").hidden = room !== learningRoom;
      for (const [id, peer] of remote) removePeer(id, peer);
      Object.assign(player, arrival ?? rooms[room].spawn);
      updateMeetingChat(meetingAt(world[room].meetingZones, player.x, player.z));
      if (arrival) facing = 0;
      avatar.body.position.set(player.x, 0, player.z);
      updateRoomControls();
      currentRoster = "";
      frameCamera();
      portalCooldown = performance.now() + 600;
      transition.classList.remove("active");
      changingRooms = false;
      showWelcome();
      checkNotice();
      void sync(true);
    }, 195);
  }

  function move(dx, dz) {
    const space = rooms[room];
    const { blockers } = world[room];
    if (canStand(space, blockers, player.x + dx, player.z)) player.x += dx;
    if (canStand(space, blockers, player.x, player.z + dz)) player.z += dz;
  }

  function keyboardAxis(positive, alternate, negative, other) {
    const pressed = (key) => keys.has(key) || tapKeys.has(key);
    return Number(pressed(positive) || pressed(alternate)) - Number(pressed(negative) || pressed(other));
  }

  function updatePlayer(delta, now) {
    if (!name || changingRooms || questScreen.dialog.open || monthlyDialog.open || estate.dialog.open || friendOffice.dialog.open || soc.dialog.open || complianceDialog.open || officeActivities.dialog.open || assessmentMenu.open || libraryDialog.open || hallDialog.open || campus.dialog.open || orientation.open || auditorium.open || elevatorDialog.open || get("rack-photo").open || boardroomDirectory.open || sports.dialog.open || swimBoard.open || basketball.aiming || basketball.board.open || entry.open || seat !== null) return 0;
    const { x, z } = player;
    const vertical = keyboardAxis("KeyW", "ArrowUp", "KeyS", "ArrowDown");
    const horizontal = keyboardAxis("KeyD", "ArrowRight", "KeyA", "ArrowLeft");
    const travel = (room === "pool" && inPool(player) ? 3.15 : 4.6) * (tapKeys.size ? Math.max(.035, delta) : delta);
    tapKeys.clear();
    if (vertical || horizontal) {
      const scale = travel / Math.hypot(horizontal, vertical);
      move((right.x * horizontal + forward.x * vertical) * scale, (right.y * horizontal + forward.y * vertical) * scale);
    } else if (route.length) {
      const target = route[0];
      const dx = target.x - player.x;
      const dz = target.z - player.z;
      const distance = Math.hypot(dx, dz);
      if (distance <= travel) {
        move(dx, dz);
        route.shift();
        marker.visible = route.length > 0;
      } else {
        move(dx * travel / distance, dz * travel / distance);
        if (Math.hypot(player.x - x, player.z - z) < .0001) {
          route = [];
          marker.visible = false;
        }
      }
    }
    const dx = player.x - x;
    const dz = player.z - z;
    const speed = Math.hypot(dx, dz) / delta;
    if (speed > .02) {
      facing = Math.atan2(dx, dz);
      soc.activity();
      if (spillPending) {
        if (!layoutPreview) housekeeping.spill(spillPending, { x, z });
        spillPending = undefined;
      }
    }
    if (seatTarget !== undefined && !route.length) {
      const selected = rooms[room].seats[seatTarget];
      const destination = selected.approach ?? selected;
      if (Math.hypot(player.x - destination.x, player.z - destination.z) <= (selected.approach ? .55 : 1.55)) sitAt(seatTarget, seatForMeal);
      seatTarget = undefined;
      seatForMeal = false;
    }
    if (snackPending && !route.length) {
      const { action, x, z, approach } = snackPending;
      snackPending = undefined;
      if (Math.hypot(player.x - approach.x, player.z - approach.z) < .65) {
        facing = Math.atan2(x - player.x, z - player.z);
        startEmote(action);
      }
    }
    if (walkAction && !route.length) {
      const { spot, action, fixture } = walkAction;
      walkAction = undefined;
      if (Math.hypot(player.x-spot.x, player.z-spot.z) < .48) {
        if (action === "basketball") {
          facing = Math.PI;
          basketball.open();
          void sync(true);
        } else if (action === "heatMeal") {
          facing = Math.atan2(fixture.x - player.x, fixture.z - player.z);
          startEmote(action);
          officeActivities.notify("ไมโครเวฟกำลังอุ่นอาหาร…");
        } else if (action === "dispose") {
          facing = 0;
          officeActivities.notify("ทิ้งขยะเรียบร้อยแล้ว ขอบคุณที่ช่วยกันแยกขยะ");
        } else {
          facing = action === "fitness" ? Math.PI : 0;
          startEmote(action);
        }
      }
    }
    if (officePending && !route.length) {
      const station = officePending;
      officePending = undefined;
      if (Math.hypot(player.x - station.approach.x, player.z - station.approach.z) <= .55) {
        openOfficeStation(station);
      } else {
        officeActivities.notify("ยังเดินไปถึงจุดใช้งานไม่ได้ ลองเดินเข้าใกล้แล้วกดอีกครั้ง");
      }
    }
    if (now > portalCooldown) {
      const exit = rooms[room].exits.find(({ x, z, elevator }) => !elevator && Math.hypot(player.x - x, player.z - z) < .46);
      if (exit) enterRoom(exit.next);
    }
    return speed;
  }

  function hostPatrol(host, position) {
    const space = rooms[room], { blockers } = world[room];
    if (!canStand(space, blockers, position.x, position.z)) {
      const start = findRoute(space, blockers, position, position)[0];
      if (start) position.set(start.x, 0, start.z);
    }
    const candidates = [...(host.patrol ?? [])];
    for (const dz of [-3.25, 0, 3.25]) for (const dx of [-3.25, 0, 3.25]) {
      if (dx || dz) candidates.push({ x: position.x + dx, z: position.z + dz });
    }
    const patrol = candidates.flatMap(candidate => {
      const destination = findRoute(space, blockers, position, candidate).at(-1);
      return destination && Math.hypot(destination.x - position.x, destination.z - position.z) > 1.15
        ? [destination] : [];
    });
    return patrol.length ? patrol : [space.spawn];
  }

  function updateHost(delta, now) {
    const host = hosts[room];
    const position = host.model.body.position;
    const greeting = now < hostWaveUntil;
    let speed = 0;
    if (name && !greeting && !changingRooms && !campus.dialog.open) {
      host.waypoints ??= hostPatrol(host, position);
      if (!host.route.length && now >= host.resumeAt) {
        const destination = host.waypoints[host.nextStop % host.waypoints.length];
        host.nextStop = (host.nextStop + 1) % host.waypoints.length;
        host.route = findRoute(rooms[room], world[room].blockers, position, destination);
      }
      const target = host.route[0];
      if (target) {
        const dx = target.x - position.x;
        const dz = target.z - position.z;
        const distance = Math.hypot(dx, dz);
        const step = Math.min(distance, delta * 1.5);
        if (step > 0) {
          position.x += dx * step / distance;
          position.z += dz * step / distance;
          host.facing = Math.atan2(dx, dz);
          speed = step / delta;
        }
        if (step === distance) {
          host.route.shift();
          if (!host.route.length) host.resumeAt = now + 1700;
        }
      }
    }
    animateAvatar(host.model, now / 1000, speed, greeting ? "wave" : "", host.facing);
    if (hostMarker) {
      hostMarker.point.set(position.x, 2.35, position.z);
      if (hostMarker.interaction && room !== "dceoOffice") {
        hostMarker.interaction.approach = position;
      }
      positionRoomMarker(hostMarker);
    }
  }

  function updateRemote(delta, now) {
    for (const peer of remote.values()) {
      const { state, avatar: remoteAvatar } = peer;
      const position = remoteAvatar.body.position;
      const dx = state.x - position.x;
      const dz = state.z - position.z;
      const distance = Math.hypot(dx, dz);
      const pace = Math.min(distance, delta * (distance > 2.5 ? 8.5 : 5.1));
      if (distance > .001) {
        position.x += dx * pace / distance;
        position.z += dz * pace / distance;
      }
      const angleDelta = Math.atan2(Math.sin(state.rotation - peer.angle), Math.cos(state.rotation - peer.angle));
      peer.angle += angleDelta * Math.min(1, delta * 12);
      const spot = rooms[room].seats[state.seat];
    const seated = spot && Math.hypot(state.x - spot.x, state.z - spot.z) < .13 ? spot : undefined;
    animateAvatar(remoteAvatar, now / 1000, pace / delta, room === "pool" && inPool(position) ? "swim" : state.emote, peer.angle, seated);
      remoteAvatar.body.position.y += stageHeight(position) + (room === "fitnessRoom" && state.emote === "fitness" ? .37 : 0);
      placeLabel(peer.label, remoteAvatar, now);
    }
  }

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const delta = Math.max(.001, Math.min((now - last) / 1000, .18));
    last = now;
    const steps = Math.ceil(delta / .03);
    let speed = 0;
    for (let step = 0; step < steps; step++) speed = updatePlayer(delta / steps, now);
    if (room === "basketball" && ballFlight) {
      const progress = Math.max(0, (now - ballFlight.start) / 760);
      const t = Math.min(1, progress);
      const drop = Math.max(0, progress - 1);
      if (ballFlight.made && progress >= 1 && !ballFlight.announced) {
        ballFlight.announced = true;
        officeActivities.notify("ลงห่วง! +5 STK");
      }
      if (progress > 1.65) {
        if (!ballFlight.made) officeActivities.notify("ไม่ลงห่วง");
        scene.remove(ball);
        ballFlight = undefined;
      } else {
        ball.position.set(ballFlight.made ? 0 : .85*t + .32*drop,
          1.48 + (basket.y - 1.48)*t + 2.15*Math.sin(Math.PI*t) - 3.6*drop*drop,
          shootingSpot.z - .45 + (basket.z - shootingSpot.z + .45)*t - (ballFlight.made ? 0 : drop*.56));
      }
    } else if (room === "basketball" && basketball.aiming) {
      if (ball.parent !== scene) scene.add(ball);
      ball.position.set(player.x, 1.18 + .055 * Math.sin(now * .005), player.z - .48);
    } else {
      if (ball.parent === scene) scene.remove(ball);
      ballFlight = undefined;
    }
    if (!layoutPreview) updateMeetingChat(meetingAt(world[room].meetingZones, player.x, player.z));
    avatar.body.position.set(player.x, 0, player.z);
    ring.position.x = player.x;
    ring.position.z = player.z;
    if (emote && now > emoteUntil) {
      const finished = emote;
      stopEmote();
      if (finished === "coffee" || finished === "popcorn") disposeSnack(finished);
      if (finished === "heatMeal") {
        mealReady = true;
        officeActivities.notify("อุ่นเสร็จแล้ว กดนั่งทานอาหารเพื่อไปที่โต๊ะ");
      }
    }
    animateAvatar(avatar, now / 1000, speed, basketball.aiming && !ballFlight ? "aim" : room === "pool" && inPool(player) ? "swim" : emote, facing, rooms[room].seats[seat]);
    avatar.body.position.y += stageHeight(player) + (room === "fitnessRoom" && emote === "fitness" ? .37 : 0);
    placeLabel(selfLabel, avatar, now);
    updateRemote(delta, now);
    housekeeping.update(delta, now);
    if (room === "ceoOffice") animateAvatar(secretary, now/1000,0,"",.35);
    if (room === "dceoOffice") {
      for (const executive of executives) {
        animateAvatar(executive.model, now / 1000, 0, now < executive.waveUntil ? "wave" : "", executive.facing, { drop: .015 });
      }
    }
    if (room !== "dceoOffice") updateHost(delta, now);
    animateWaterFlow(world[room].water, now / 1000);
    if (world[room].glassDoors.length) {
      animateGlassDoors(world[room].glassDoors, delta, player,
        Array.from(remote.values(), peer => peer.avatar.body.position));
    }
    if (inCanteen()) {
      heatButton.disabled = !microwaveHere() || microwaveBusy();
      eatButton.disabled = !mealReady || seatForMeal;
    }
    updateInteractionMarkers();
    renderer.render(scene, camera);
  });
  if (!layoutPreview) setInterval(() => soc.tick(Boolean(name) && !changingRooms && !campus.dialog.open), 1000);
  void sync();
}

init().catch(error => {
  console.error(error);
  get("render-error").hidden = false;
  get("actions").hidden = true;
  connection("ออฟฟิศ 3D ยังไม่พร้อมบนอุปกรณ์นี้", false);
});
