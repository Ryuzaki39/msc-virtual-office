// Builds a static, single-player browser demo into dist-demo/.
// The worker backend runs in the page against in-memory SQLite (sql.js).
import { readFile, readdir, mkdir, writeFile, copyFile, rm } from "node:fs/promises";
import { build } from "esbuild";

const THREE = "https://cdn.jsdelivr.net/npm/three@0.187.0";
const SQLJS = "https://cdn.jsdelivr.net/npm/sql.js@1.13.0/dist/sql-asm.js";
const out = "dist-demo";

const PDF = {
  "/policies/gifts-sponsorship-donation-2569.pdf": "/_blob/e3ed286c4ab6268d343f8a4d08797e09",
  "/policies/whistleblowing-2569.pdf": "/_blob/79980f02d7f3cefb6b325411ad7d0155",
};
const relAssets = (text) => Object.entries(PDF).reduce((t, [a, b]) => t.replaceAll(a, b), text)
  .replaceAll('"/assets/', '"assets/').replaceAll("'/assets/", "'assets/")
  // the page restores the player's saved token before the game starts
  .replace("const stored = localStorage.getItem(key);", "const stored = globalThis.__mscToken ?? localStorage.getItem(key);")
  // layout preview opens a separate page on the real server; show a hint instead
  .replace('location.href = "/admin/layout-preview?room=" + encodeURIComponent(room);', "window.__mscPreview?.(room);");

const migrationFiles = (await readdir("drizzle")).filter((f) => f.endsWith(".sql")).sort();
const migrations = await Promise.all(migrationFiles.map((f) => readFile(`drizzle/${f}`, "utf8")));

await rm(out, { recursive: true, force: true });
await mkdir(`${out}/assets`, { recursive: true });

const srcPlugin = { name: "src", setup(b) {
  b.onLoad({ filter: /[\\/]src[\\/].*\.js$/ }, async (args) => ({ contents: relAssets(await readFile(args.path, "utf8")), loader: "js" }));
} };
await build({
  entryPoints: ["src/layout-editor.js"], outfile: `${out}/layout-editor.js`, bundle: true, minify: true,
  format: "esm", target: "es2022", platform: "browser", external: ["three", "three/addons/*"], plugins: [srcPlugin],
});
const editorHtml = (await readFile("public/layout-editor.html", "utf8")).replace("__LAYOUT-EDITOR_SCRIPT__", "layout-editor.js");
const workerAssets = { "/layout-editor.html": ["text/html; charset=utf-8", Buffer.from(editorHtml).toString("base64")] };

await build({
  entryPoints: ["demo/entry.js"],
  outfile: `${out}/game.js`,
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  platform: "browser",
  external: ["three", "three/addons/*"],
  plugins: [{
    name: "demo",
    setup(b) {
      b.onResolve({ filter: /^\.\/assets\.js$/ }, () => ({ path: "assets", namespace: "demo" }));
      b.onResolve({ filter: /^virtual:migrations$/ }, () => ({ path: "migrations", namespace: "demo" }));
      b.onLoad({ filter: /^assets$/, namespace: "demo" }, () => ({ contents: `export default ${JSON.stringify(workerAssets)}` }));
      b.onLoad({ filter: /^migrations$/, namespace: "demo" }, () => ({ contents: `export default ${JSON.stringify(migrations)}` }));
      b.onLoad({ filter: /[\\/]src[\\/].*\.js$/ }, async (args) => ({ contents: relAssets(await readFile(args.path, "utf8")), loader: "js" }));
    },
  }],
});

let html = await readFile("public/game.html", "utf8");
html = relAssets(html).replaceAll('src="/assets/', 'src="assets/');
html = html.replace(
  '<script type="module" src="__GAME_SCRIPT__"></script>',
  `<script src="${SQLJS}"></script>
<script type="importmap">{"imports":{"three":"${THREE}/build/three.module.js","three/addons/":"${THREE}/examples/jsm/"}}</script>
<script type="module" src="game.js"></script>
<div id="demo-boot" role="status" style="position:fixed;inset:auto 0 1rem;margin:auto;width:max-content;max-width:90vw;padding:.6rem 1rem;border-radius:.6rem;background:#122c3e;border:1px solid #315064;color:#f1f8fc;font:15px system-ui,sans-serif;z-index:99">กำลังเริ่มเกม…</div>`,
);
// Admin link shows only for the artifact's owner and editors (see demo/shim.js).
html = html.replace(/<a class="nav-link" href="\/admin">/, '<a class="nav-link" href="/admin" id="demo-admin" hidden>');
await writeFile(`${out}/index.html`, html);

for (const f of await readdir("public/assets")) await copyFile(`public/assets/${f}`, `${out}/assets/${f}`);
console.log("built", out);
