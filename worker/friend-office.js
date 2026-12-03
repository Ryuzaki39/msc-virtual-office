import { validateOfficeLayout } from "../src/office-layout.js";
import { json } from "./quest-report.js";

const visitableOffice = `
  SELECT offices.player, offices.layout FROM shared_office offices
  WHERE offices.player = ? AND EXISTS (
    SELECT 1 FROM office_friend WHERE accepted_at IS NOT NULL AND
      ((requester = ? AND recipient = offices.player) OR (requester = offices.player AND recipient = ?))
  )
`;
const likeCount = "(SELECT COUNT(*) FROM office_like WHERE owner = offices.player) AS likes";

export async function friendOffice({ operation, peer, layout, liked }, db, player) {
  if (operation === "view" || operation === "like") {
    if (typeof peer !== "string" || !/^[a-f0-9]{32}$/.test(peer) || peer === player) {
      return json({ error: "invalid friend" }, 400);
    }
    const visitArgs = [peer, player, player];
    if (operation === "like") {
      if (typeof liked !== "boolean") return json({ error: "invalid like" }, 400);
      const statement = liked ? `
        INSERT OR IGNORE INTO office_like (owner, visitor)
        SELECT player, ? FROM (${visitableOffice})
      ` : `
        DELETE FROM office_like WHERE owner = ? AND visitor = ? AND EXISTS (${visitableOffice})
      `;
      const mutationArgs = liked ? [player, ...visitArgs] : [peer, player, ...visitArgs];
      await db.prepare(statement).bind(...mutationArgs).run();
    }
    const office = await db.prepare(`
      SELECT offices.layout, ${likeCount},
        EXISTS (SELECT 1 FROM office_like WHERE owner = offices.player AND visitor = ?) AS liked
      FROM (${visitableOffice}) AS offices
    `).bind(player, ...visitArgs).first();
    if (!office) return json({ error: "not available" }, 404);
    const summary = { likes: office.likes, liked: Boolean(office.liked) };
    return json(operation === "view" ? { ...summary, layout: JSON.parse(office.layout) } : summary);
  }
  if (operation === "status") {
    const office = await db.prepare(`SELECT ${likeCount} FROM shared_office offices WHERE offices.player = ?`).bind(player).first();
    return json({ shared: Boolean(office), likes: office?.likes ?? 0 });
  }
  if (operation === "revoke") {
    await db.prepare("DELETE FROM shared_office WHERE player = ?").bind(player).run();
    return json({ shared: false });
  }
  if (operation !== "publish" && operation !== "update") return json({ error: "invalid operation" }, 400);
  const cleaned = validateOfficeLayout(layout);
  if (!cleaned) return json({ error: "invalid layout" }, 400);
  const serialized = JSON.stringify(cleaned);
  if (operation === "publish") {
    await db.prepare(`
      INSERT INTO shared_office (player,layout) VALUES (?,?)
      ON CONFLICT(player) DO UPDATE SET layout = excluded.layout
    `).bind(player, serialized).run();
    return friendOffice({ operation: "status" }, db, player);
  }
  const updated = await db.prepare("UPDATE shared_office SET layout = ? WHERE player = ? RETURNING player").bind(serialized, player).first();
  return updated ? friendOffice({ operation: "status" }, db, player) : json({ shared: false, likes: 0 });
}
