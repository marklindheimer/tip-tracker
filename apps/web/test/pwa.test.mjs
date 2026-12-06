import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("the manifest is installable and names a 512 icon", () => {
  const manifest = JSON.parse(readFileSync(new URL("public/manifest.webmanifest", root), "utf8"));
  assert.equal(manifest.name, "Tip Tracker");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#0f172a");
  assert.equal(manifest.background_color, "#0f172a");
  const icon = manifest.icons.find((item) => item.sizes === "512x512");
  assert.equal(icon.src, "./icon-512.png");
  assert.equal(manifest.start_url, "./");
  assert.equal(pngSize(new URL("public/icon-512.png", root)), "512x512");
  assert.equal(pngSize(new URL("public/icon-192.png", root)), "192x192");
});

test("the service worker has a fetch handler", () => {
  const source = readFileSync(new URL("public/sw.js", root), "utf8");
  assert.match(source, /addEventListener\("fetch"/);
});

function pngSize(url) {
  const bytes = readFileSync(url);
  assert.equal(bytes.subarray(1, 4).toString(), "PNG");
  return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
}
