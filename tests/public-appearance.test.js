import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createPublicAppearance } from "../scripts/public-appearance.js";
import { resolveHostAppearance } from "../src/hostAppearance.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
test("public description declares every bundled font slice and fits the declared data budgets", async () => {
  const descriptor = await createPublicAppearance(root);
  assert.equal(descriptor.fonts.length, 36);
  assert.equal(new Set(descriptor.fonts.map((face) => face.family)).size, 2);
  assert.equal(descriptor.fonts.filter((face) => face.unicodeRange).length, 36);
  assert.equal(
    descriptor.fonts.reduce(
      (sum, face) => sum + Buffer.byteLength(face.unicodeRange || ""),
      0,
    ),
    33438,
  );
  assert.ok(
    Buffer.byteLength(JSON.stringify(descriptor, null, 2)) < 128 * 1024,
  );
  for (const face of descriptor.fonts) {
    assert.ok((await readFile(resolve(root, face.path))).length > 0);
    assert.ok(Buffer.byteLength(face.unicodeRange || "") <= 32 * 1024);
    assert.ok((face.unicodeRange || "").split(",").length <= 4096);
  }
});

const hostRoot = process.env.HOST_ROOT;
(hostRoot ? test : test.skip)(
  "production importer derives the same selected public palette as the runtime without publishing settings",
  async () => {
    const { normalizeAppThemeImport, normalizeAppAppearance } = await import(
      pathToFileURL(resolve(hostRoot, "src/themes/appPackage.js")).href
    );
    const { resolvePublicAppearance } = await import(
      pathToFileURL(resolve(hostRoot, "src/themes/publicAppearance.js")).href
    );
    const pkg = await normalizeAppThemeImport({
      bytes: new Uint8Array(
        await readFile(resolve(root, "dist/2fa-theme.zip")),
      ),
    });
    assert.equal(
      pkg.manifest.files.find((file) => file.path === "public-appearance.json")
        .mime,
      "application/json",
    );
    assert.equal(pkg.publicAppearanceDescriptor.fonts.length, 36);
    const families = [
      ...new Set(
        pkg.publicAppearanceDescriptor.fonts.map((face) => face.family),
      ),
    ];
    for (const stampInk of ["postmark", "pine", "walnut"])
      for (const handwriting of [true, false]) {
        const projection = resolvePublicAppearance(pkg, {
          stampInk,
          handwriting,
        });
        assert.equal(projection.fonts.length, handwriting ? 36 : 0);
        assert.deepEqual(Object.keys(projection).sort(), [
          "dark",
          "fonts",
          "formatVersion",
          "light",
          "packageId",
        ]);
        for (const colorScheme of ["light", "dark"]) {
          const expected = resolveHostAppearance({
            colorScheme,
            stampInk,
            handwriting,
          });
          expected.fontFamily = expected.fontFamily.map((family) =>
            families.includes(family)
              ? "2fa-public-" + pkg.packageId + "-" + families.indexOf(family)
              : family,
          );
          assert.deepEqual(projection[colorScheme], expected);
        }
        for (const face of projection.fonts) {
          assert.equal(
            face.url,
            "/theme-packages/" + pkg.packageId + "/" + face.path,
          );
          const file = pkg.files.find((entry) => entry.path === face.path);
          assert.equal(face.hash, file.hash);
          assert.equal(face.size, file.size);
        }
      }
    await assert.rejects(
      normalizeAppAppearance(pkg, {
        settings: { stampInk: "walnut", handwriting: false },
        publicAppearance: { injected: true },
      }),
      (error) => error.code === "THEME_UNKNOWN_FIELD",
    );
    const { appearance } = await normalizeAppAppearance(pkg, {
      settings: { stampInk: "walnut", handwriting: false },
    });
    assert.deepEqual(
      appearance.publicAppearance,
      resolvePublicAppearance(pkg, { stampInk: "walnut", handwriting: false }),
    );
  },
);
