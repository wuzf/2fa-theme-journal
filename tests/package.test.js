import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
const buildScript = fileURLToPath(
  new URL("../scripts/build.js", import.meta.url),
);
execFileSync(process.execPath, [buildScript], { stdio: "pipe" });
test("archive contains exact inventory, local assets, complete notices and no synthetic shell", async () => {
  const archive = unzipSync(
    new Uint8Array(
      await readFile(new URL("../dist/2fa-theme.zip", import.meta.url)),
    ),
  );
  const manifest = JSON.parse(
    new TextDecoder().decode(archive["2fa-theme.json"]),
  );
  assert.equal(manifest.themeApiVersion, 2);
  assert.equal(manifest.kind, "app");
  assert.equal(manifest.sdkApiVersion, 1);
  assert.equal(Object.keys(archive).length, manifest.files.length + 1);
  for (const file of manifest.files) {
    assert.ok(archive[file.path]);
    assert.equal(archive[file.path].length, file.size);
    assert.equal(
      createHash("sha256").update(archive[file.path]).digest("hex"),
      file.sha256,
    );
  }
  assert.ok(
    !Object.keys(archive).some(
      (path) => path.startsWith("dev/") || path.endsWith(".html"),
    ),
  );
  for (const name of [
    "fonts-OFL",
    "Pixel-adapter-MIT",
    "Journal-MIT",
    "NOTICE",
  ])
    assert.ok(archive[`licenses/${name}.txt`]);
});
test("bundled fonts and licenses match the resource inventory and build is reproducible", async () => {
  const before = await readFile(
    new URL("../dist/2fa-theme.zip", import.meta.url),
  );
  execFileSync(process.execPath, [buildScript], { stdio: "pipe" });
  const after = await readFile(
    new URL("../dist/2fa-theme.zip", import.meta.url),
  );
  assert.deepEqual(after, before);
  const archive = unzipSync(new Uint8Array(after));
  const inventory = JSON.parse(
    await readFile(
      new URL("../docs/resource-inventory.json", import.meta.url),
      "utf8",
    ),
  );
  const fonts = Object.keys(archive).filter((path) =>
    path.startsWith("assets/"),
  );
  assert.equal(fonts.length, 36);
  for (const path of fonts)
    assert.ok(
      inventory.some((entry) => entry.path === path),
      path + " is recorded",
    );
  for (const entry of inventory) {
    assert.ok(entry.source, entry.path);
    assert.ok(archive[entry.path], entry.path);
    assert.ok(
      Buffer.from(archive[entry.path]).equals(
        await readFile(new URL("../" + entry.path, import.meta.url)),
      ),
      entry.path,
    );
    assert.equal(archive[entry.path].length, entry.size, entry.path);
    assert.equal(
      createHash("sha256").update(archive[entry.path]).digest("hex"),
      entry.sha256,
      entry.path,
    );
  }
});
