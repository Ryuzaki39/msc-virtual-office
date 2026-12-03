import { readFile, mkdir, writeFile } from "node:fs/promises";
import { build } from "esbuild";
import { createHash } from "node:crypto";

const manifest = await readFile(".openai/hosting.json");
const scripts = Object.fromEntries(await Promise.all(["game", "layout-editor"].map(async (page) => {
  const bundle = await build({
    entryPoints: [`src/${page}.js`],
    bundle: true,
    minify: true,
    write: false,
    format: "esm",
    target: "es2022",
  });
  const bytes = Buffer.from(bundle.outputFiles[0].contents);
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
  return [page, { path: `/${page}-${hash}.js`, bytes }];
})));
const files = {
  "/assets/mcc-white.png": ["image/png", "public/assets/mcc-white.png"],
  ...Object.fromEntries(["ceo", "datacenter", "his", "mcc"].map(name => [`/assets/${name}.webp`, ["image/webp", `public/assets/${name}.webp`]])),
  "/policies/whistleblowing-2569.pdf": ["application/pdf", "public/policies/whistleblowing-2569.pdf"],
  "/policies/gifts-sponsorship-donation-2569.pdf": ["application/pdf", "public/policies/gifts-sponsorship-donation-2569.pdf"],
  "/layout-editor.html": ["text/html; charset=utf-8", "public/layout-editor.html"],
  "/game.html": ["text/html; charset=utf-8", "public/game.html"],
};
const assets = Object.fromEntries(await Promise.all(
  Object.entries(files).map(async ([path, [type, filename]]) => {
    const source = await readFile(filename);
    const page = path.slice(1, -5);
    const content = Object.hasOwn(scripts, page)
      ? Buffer.from(source.toString().replace(`__${page.toUpperCase()}_SCRIPT__`, scripts[page].path))
      : source;
    return [path, [type, content.toString("base64")]];
  }),
));
for (const { path, bytes } of Object.values(scripts)) {
  assets[path] = ["text/javascript; charset=utf-8", bytes.toString("base64")];
}

await build({
  entryPoints: ["worker/index.js"],
  outfile: "dist/server/index.js",
  bundle: true,
  format: "esm",
  platform: "neutral",
  plugins: [{
    name: "embedded-assets",
    setup(builder) {
      builder.onResolve({ filter: /^\.\/assets\.js$/ }, () => ({ path: "office", namespace: "assets" }));
      builder.onLoad({ filter: /.*/, namespace: "assets" }, () => ({ contents: `export default ${JSON.stringify(assets)}` }));
    },
  }],
});
await mkdir("dist/.openai", { recursive: true });
await writeFile("dist/.openai/hosting.json", manifest);
