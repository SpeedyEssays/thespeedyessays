import console from "node:console";
import { writeFile } from "node:fs/promises";
import { URL } from "node:url";
import app from "../dist/writerswave/server/index.js";

const client = new URL("../dist/writerswave/client/", import.meta.url);

// The workspace shell loads authenticated data from the browser after it opens.
const pages = [
  { path: "/", file: "index.html", marker: "data-writer-home" },
  {
    path: "/writers",
    file: "writers.html",
    marker: "data-writer-workspace-shell",
  },
];
for (const { path, file, marker } of pages) {
  const response = await app.fetch(
    new globalThis.Request(new URL(path, "https://writerswave.invalid")),
    {},
  );
  const html = await response.text();
  if (
    response.status !== 200 ||
    !response.headers.get("content-type")?.includes("text/html") ||
    response.headers.has("set-cookie") ||
    !html.includes(marker)
  ) {
    throw new Error(
      `Cannot publish the WritersWave page ${path} (HTTP ${response.status}).`,
    );
  }
  await writeFile(new URL(file, client), html);
  console.log(`Prerendered WritersWave ${path}`);
}

await writeFile(
  new URL("_headers", client),
  pages
    .map(
      ({ path }) =>
        `${path}\n  Cache-Control: no-cache\n  Referrer-Policy: same-origin\n`,
    )
    .join("\n"),
);
