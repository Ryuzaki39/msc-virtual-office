import { createEstateScene } from "./estate-scene.js";
import { officeLayout } from "./office-layout.js";

export function createFriendOffice({ token, wallet, interrupt }) {
  const dialog = document.getElementById("friend-office");
  const title = document.getElementById("friend-office-title");
  const status = document.getElementById("friend-office-status");
  const likeButton = document.getElementById("friend-office-like");
  const container = document.getElementById("friend-office-scene");
  const share = document.getElementById("office-share");
  const toggle = document.getElementById("office-share-toggle");
  const sharingStatus = document.getElementById("office-share-status");
  let scene;
  let viewedPeer;
  let liked = false;
  let shared;
  let revision = 0;
  let operations = Promise.resolve();

  async function request(operation, data) {
    const response = await fetch("/api/friend-office", {
      method: "POST", headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(7000),
      body: JSON.stringify({ token, operation, ...data }),
    });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }

  function displaySharing() {
    toggle.setAttribute("aria-pressed", String(shared === true));
    toggle.textContent = shared === true ? "ปิดให้เพื่อนเข้าชม" : "เปิดให้เพื่อนเข้าชม";
  }

  function changeSharing(operation) {
    toggle.disabled = true;
    operations = operations.then(async () => {
      try {
        const data = operation === "publish" || operation === "update" ? { layout: officeLayout(wallet.estate()) } : undefined;
        const result = await request(operation, data);
        shared = result.shared;
        sharingStatus.textContent = shared ? `เพื่อนเข้าชมได้ · ♥ ${result.likes ?? 0}` : "ห้องส่วนตัว";
      } catch {
        sharingStatus.textContent = "ติดต่อระบบแชร์ห้องไม่ได้ ลองอีกครั้งค่ะ";
      } finally {
        displaySharing();
        toggle.disabled = false;
      }
    });
  }
  toggle.addEventListener("click", () => {
    if (shared === undefined) changeSharing("status");
    else changeSharing(shared ? "revoke" : "publish");
  });
  function renderLike(result) {
    liked = result.liked;
    likeButton.setAttribute("aria-pressed", String(liked));
    likeButton.textContent = `${liked ? "♥ ยกเลิกใจ" : "♡ กดใจ"} · ${result.likes}`;
  }

  likeButton.addEventListener("click", async () => {
    const current = revision;
    if (likeButton.disabled || !viewedPeer) return;
    likeButton.disabled = true;
    try {
      const result = await request("like", { peer: viewedPeer, liked: !liked });
      if (current !== revision || !dialog.open) return;
      renderLike(result);
      status.textContent = liked ? "ให้หัวใจแล้ว" : "ยกเลิกหัวใจแล้ว";
    } catch (error) {
      if (current !== revision || !dialog.open) return;
      if (error.message === "404") {
        container.hidden = likeButton.hidden = true;
        status.textContent = "ห้องนี้ยังไม่ได้เปิดให้คุณเข้าชม";
      } else {
        status.textContent = "อัปเดตหัวใจไม่ได้ ลองอีกครั้งค่ะ";
      }
    } finally {
      if (current === revision) likeButton.disabled = false;
    }
  });
  dialog.addEventListener("close", () => { revision++; viewedPeer = undefined; });

  return {
    dialog,
    setOfficeVisible(visible) {
      share.hidden = !visible;
      if (visible) changeSharing("status");
    },
    update() {
      if (shared === true) changeSharing("update");
    },
    async visit(peer, name) {
      if (dialog.open) return;
      const current = ++revision;
      interrupt();
      title.textContent = "ห้องทำงานของ " + name;
      status.textContent = "กำลังเปิดห้อง…";
      container.hidden = likeButton.hidden = true;
      likeButton.disabled = true;
      viewedPeer = peer;
      dialog.showModal();
      try {
        const result = await request("view", { peer });
        if (current !== revision || !dialog.open) return;
        scene ??= createEstateScene(container);
        container.hidden = false;
        scene.draw("office", result.layout, [], null);
        renderLike(result);
        likeButton.hidden = likeButton.disabled = false;
        status.textContent = "เยี่ยมชมการตกแต่งห้อง";
      } catch (error) {
        if (current !== revision || !dialog.open) return;
        status.textContent = error.message === "404" ? "ห้องนี้ยังไม่ได้เปิดให้คุณเข้าชม" : "เปิดห้องไม่สำเร็จ ลองอีกครั้งค่ะ";
      }
    },
  };
}
