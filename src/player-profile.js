import { normalizeAvatar } from "./avatar-options.js";

const prefix = "msc-virtual-office-v18-";
const profileKey = prefix + "profile";
export const validName = /^[\p{L}\p{M}\p{N} _.-]{1,24}$/u;

function read(storage, key) {
  try { return globalThis[storage].getItem(key); } catch { return null; }
}

function parse(value) {
  try { return JSON.parse(value); } catch { return null; }
}

function validProfile(profile) {
  return typeof profile?.name === "string" && validName.test(profile.name);
}

export function saveProfile(name, appearance) {
  const data = JSON.stringify({ name, appearance });
  try {
    localStorage.setItem(profileKey, data);
  } catch {
    try { sessionStorage.setItem(profileKey, data); } catch {}
  }
}

export function readProfile() {
  const candidates = [
    parse(read("localStorage", profileKey)),
    parse(read("sessionStorage", profileKey)),
    { name: read("sessionStorage", prefix + "name"),
      appearance: parse(read("sessionStorage", prefix + "appearance")) },
  ];
  const index = candidates.findIndex(validProfile);
  const profile = candidates[index];
  const name = profile?.name ?? "";
  const appearance = normalizeAvatar(profile?.appearance);
  if (index > 0) saveProfile(name, appearance);
  return { name, appearance };
}
