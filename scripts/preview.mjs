import { createServer } from "node:http";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../dist/server/index.js";

const sqlite = new DatabaseSync(":memory:");
for (const migration of readdirSync("drizzle").filter((file) => file.endsWith(".sql")).sort()) {
  sqlite.exec(readFileSync(`drizzle/${migration}`, "utf8"));
}
const db = {
  prepare(query) {
    const bind = (...values) => ({
      query, values,
      first: async () => sqlite.prepare(query).get(...values) ?? null,
      run: async () => ({ meta: sqlite.prepare(query).run(...values) }),
      all: async () => ({ results: sqlite.prepare(query).all(...values) }),
    });
    return { ...bind(), bind };
  },
  async batch(statements) {
    return statements.map(({ query, values }) => ({ results: sqlite.prepare(query).all(...values) }));
  },
};
const server = createServer(async (request, response) => {
  try {
    const incoming = new Request(new URL(request.url, `http://${request.headers.host}`), {
      method: request.method,
      headers: request.headers,
      ...(request.method === "POST" && { body: request, duplex: "half" }),
    });
    const result = await worker.fetch(incoming, {
      DB: db,
      OFFICE_ADMIN_USER: process.env.OFFICE_ADMIN_USER,
      OFFICE_ADMIN_PASSWORD: process.env.OFFICE_ADMIN_PASSWORD,
      OFFICE_ADMIN_SESSION_KEY: process.env.OFFICE_ADMIN_SESSION_KEY,
    });
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    response.writeHead(500).end();
  }
});
server.listen(Number(process.env.PORT || 4173), process.env.HOST || "0.0.0.0");
