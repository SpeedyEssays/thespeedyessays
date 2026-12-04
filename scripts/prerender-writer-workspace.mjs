import console from "node:console";
import { writeFile } from "node:fs/promises";
import { URL } from "node:url";
import app from "../dist/writerswave/server/index.js";

const client = new URL("../dist/writerswave/client/", import.meta.url);
const response = await app.fetch(
  new globalThis.Request("https://writerswave.invalid/writers"),
  {},
);
const html = await response.text();

// Publish only the anonymous loading shell. The browser requests authenticated
// workspace data separately, so Cloudflare can serve this page as a static asset.
if (
  response.status !== 200 ||
  !response.headers.get("content-type")?.includes("text/html") ||
  response.headers.has("set-cookie") ||
  !html.includes("data-writer-workspace-shell")
) {
  throw new Error(
    `Cannot publish the WritersWave workspace shell (HTTP ${response.status}).`,
  );
}

await writeFile(new URL("writers.html", client), html);
await writeFile(
  new URL("_headers", client),
  "/writers\n  Cache-Control: no-cache\n  Referrer-Policy: same-origin\n",
);
console.log("Prerendered the WritersWave workspace shell");
