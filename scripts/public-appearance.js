import { readFile } from "node:fs/promises";
import { dirname, posix, resolve } from "node:path";
import { resolveHostAppearance } from "../src/hostAppearance.js";

/** Build a data-only projection from the same palette used by the mounted app. */
export async function createPublicAppearance(root) {
  const light = resolveHostAppearance();
  const dark = resolveHostAppearance({ colorScheme: "dark" });
  const fonts = [];
  for (const stylesheet of ["src/styles/fonts.css", "src/styles/tokens.css"]) {
    const source = await readFile(resolve(root, stylesheet), "utf8");
    for (const [, body] of source.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
      const property = (name) =>
        new RegExp("(?:^|;)\\s*" + name + "\\s*:\\s*([^;]+)", "i")
          .exec(body)?.[1]
          .trim();
      const family = property("font-family")?.replace(/^["']|["']$/g, "");
      const relative = /url\(\s*["']?([^"')\s]+)["']?\s*\)/.exec(
        property("src") || "",
      )?.[1];
      if (!family || !relative || !relative.endsWith(".woff2"))
        throw new Error("Unsupported public font declaration");
      const path = posix.normalize(
        posix.join(dirname(stylesheet).replaceAll("\\", "/"), relative),
      );
      if (!path.startsWith("assets/") || path.includes(".."))
        throw new Error("Public font escaped the package");
      const face = { family, path };
      const range = property("unicode-range");
      if (range) face.unicodeRange = range.replace(/\s+/g, "");
      const weight = property("font-weight");
      if (weight) {
        const values = weight.split(/\s+/).map(Number);
        face.weight = values.length === 1 ? values[0] : values;
      }
      const style = property("font-style");
      if (style) face.style = style;
      fonts.push(face);
    }
  }
  const difference = (base, next) =>
    Object.fromEntries(
      Object.entries(next).filter(
        ([key, value]) => JSON.stringify(base[key]) !== JSON.stringify(value),
      ),
    );
  const stampInks = Object.fromEntries(
    ["pine", "walnut"].map((stampInk) => [
      stampInk,
      {
        light: difference(light, resolveHostAppearance({ stampInk })),
        dark: difference(
          dark,
          resolveHostAppearance({ colorScheme: "dark", stampInk }),
        ),
      },
    ]),
  );
  const descriptor = {
    formatVersion: 1,
    light,
    dark,
    fonts,
    variants: [
      { setting: "stampInk", values: stampInks },
      {
        setting: "handwriting",
        values: {
          false: {
            light: difference(
              light,
              resolveHostAppearance({ handwriting: false }),
            ),
            dark: difference(
              dark,
              resolveHostAppearance({
                colorScheme: "dark",
                handwriting: false,
              }),
            ),
          },
        },
      },
    ],
  };
  if (fonts.length !== 36)
    throw new Error("Journal must declare all 36 public font faces");
  if (Buffer.byteLength(JSON.stringify(descriptor)) > 128 * 1024)
    throw new Error("Public appearance exceeds 128 KiB");
  return descriptor;
}
