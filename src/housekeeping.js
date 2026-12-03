import * as T from "three";
import { animateAvatar, makeHousekeeper } from "./rooms.js";
import { normalizeAvatar } from "./avatar-options.js";
import { canStand, findRoute } from "./navigation.js";
import { rooms } from "./room-data.js";

const puddleShape = new T.CircleGeometry(.27, 20).rotateX(-Math.PI / 2);
const puddleColors = { coffee: 0x9b6139, water: 0x73bacb, popcorn: 0xe2aa55 };
const remarks = {
  coffee: "โอ๊ย กาแฟหกอีกแล้ว พี่เพิ่งถูพื้นเสร็จเองนะ!",
  water: "เฮ้อ น้ำหกอีกแล้ว เหนื่อยพี่ต้องมาเช็ดพื้นอีก!",
  popcorn: "ป๊อปคอร์นหกเต็มพื้นอีกแล้ว เดี๋ยวพี่ต้องกวาดอีกรอบ!",
};
const patrolOffsets = [[2, 1], [-2, .8], [1.8, -1.7], [-2.4, -1.6]];
const cleanSeconds = 1.6;

export function createHousekeeping({ scene, world, wallet, notify, makeLabel, placeLabel, showSpeech, hideSpeech }) {
  const model = makeHousekeeper(normalizeAvatar({ gender: "woman", hair: "bun" }));
  const label = makeLabel("แม่บ้าน", false);
  label.classList.add("housekeeper-label");
  const puddle = new T.Mesh(puddleShape, new T.MeshBasicMaterial({ color: puddleColors.water }));
  puddle.scale.set(1.35, 1, .8);
  puddle.visible = false;
  scene.add(model.body, puddle);
  let currentRoom;
  let route = [];
  let job;
  let patrolIndex = 0;
  let pause = .8;
  let facing = .35;

  function go(target) {
    route = findRoute(rooms[currentRoom], world[currentRoom].blockers, model.body.position, target);
  }

  function arrive(room) {
    if (job) finish();
    hideSpeech(label);
    currentRoom = room;
    patrolIndex = 0;
    route = [];
    pause = .85;
    const { spawn } = rooms[room];
    const { blockers } = world[room];
    const choice = patrolOffsets.map(([dx, dz]) => ({ x: spawn.x + dx, z: spawn.z + dz }))
      .find(({ x, z }) => canStand(rooms[room], blockers, x, z)) ?? spawn;
    model.body.position.set(choice.x, 0, choice.z);
  }

  function finish() {
    const finished = job;
    job = undefined;
    puddle.visible = false;
    pause = 2.5;
    void finished.payment.then((amount) => notify(amount === null ? "แม่บ้านทำความสะอาดแล้ว · ยังบันทึก STK ไม่สำเร็จ"
      : `แม่บ้านทำความสะอาดแล้ว · ใช้ ${amount} STK`));
  }

  function spill(source, { x, z }) {
    if (!Object.hasOwn(puddleColors, source) || job) return;
    const payment = wallet.charge("cleaning", crypto.randomUUID()).catch(() => null);
    job = { payment, remaining: cleanSeconds, x, z };
    puddle.material.color.setHex(puddleColors[source]);
    puddle.position.set(x, .045, z);
    puddle.visible = true;
    go(job);
    showSpeech(label, remarks[source], performance.now() + 7800);
    notify("ทำของหก · แม่บ้านกำลังมาทำความสะอาด");
  }

  function update(delta, now) {
    const position = model.body.position;
    let speed = 0;
    if (route.length) {
      const { x, z } = route[0];
      const dx = x - position.x;
      const dz = z - position.z;
      const distance = Math.hypot(dx, dz);
      const step = Math.min(distance, delta * (job ? 4 : 1.35));
      if (distance > 0) {
        position.x += dx * step / distance;
        position.z += dz * step / distance;
        facing = Math.atan2(dx, dz);
        speed = step / delta;
      }
      if (step === distance) route.shift();
    } else if (job) {
      job.remaining -= delta;
      if (job.remaining <= 0) finish();
    } else {
      pause -= delta;
      if (pause <= 0) {
        const { spawn } = rooms[currentRoom];
        const [dx, dz] = patrolOffsets[patrolIndex++ % patrolOffsets.length];
        go({ x: spawn.x + dx, z: spawn.z + dz });
        pause = 4;
      }
    }
    const cleaning = Boolean(job && !route.length);
    model.mop.rotation.x = cleaning ? Math.sin(now / 155) * .28 : 0;
    puddle.scale.x = cleaning ? Math.max(.03, job.remaining / cleanSeconds) * 1.35 : 1.35;
    puddle.scale.z = cleaning ? Math.max(.03, job.remaining / cleanSeconds) * .8 : .8;
    animateAvatar(model, now / 1000, speed, cleaning ? "work" : "", facing);
    placeLabel(label, model, now);
  }

  return { arrive, update, spill };
}
