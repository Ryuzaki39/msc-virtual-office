import { boot } from "./shim.js";

await boot();
await import("../src/game.js");
