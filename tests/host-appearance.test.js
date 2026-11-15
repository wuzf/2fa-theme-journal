import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Window } from "happy-dom";
import { mount } from "../src/theme.js";
import { theme } from "../theme.config.js";
import { createSyntheticSdk } from "../dev/synthetic-sdk.js";

function contrast(first, second) {
  const luminance = (color) => {
    const channels = [1, 3, 5].map(
      (index) => parseInt(color.slice(index, index + 2), 16) / 255,
    );
    const linear = channels.map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };
  const [low, high] = [luminance(first), luminance(second)].sort(
    (a, b) => a - b,
  );
  return (high + 0.05) / (low + 0.05);
}

const appearanceCalls = (mock) =>
  mock.calls.filter((call) => call.method === "host.setAppearance");
async function fixture(t, configure = () => {}) {
  const window = new Window({ url: "https://theme.test/" });
  const root = window.document.createElement("div");
  window.document.body.append(root);
  const style = window.document.createElement("style");
  style.textContent = (
    await Promise.all(
      theme.styles.map((path) =>
        readFile(new URL("../" + path, import.meta.url), "utf8"),
      ),
    )
  ).join("\n");
  window.document.head.append(style);
  const mock = createSyntheticSdk();
  configure(mock);
  const controller = new AbortController();
  const app = mount({
    root,
    sdk: mock.sdk,
    appearance: { settings: {} },
    signal: controller.signal,
  });
  t.after(async () => {
    app.unmount();
    await window.happyDOM.abort();
  });
  return { window, root, mock, controller, app };
}

test("host palette follows actual theme CSS in every scheme, accent and handwriting setting", async (t) => {
  const h = await fixture(t);
  for (const scheme of ["light", "dark"]) {
    await h.mock.sdk.preferences.set({ theme: scheme });
    for (const accent of ["postmark", "pine", "walnut"]) {
      for (const handwriting of [true, false]) {
        h.app.update({ settings: { stampInk: accent, handwriting } });
        const colors = h.window.getComputedStyle(
          h.root.querySelector(".journal-theme"),
        );
        const tokens = h.mock.hostAppearance;
        for (const [field, variable] of Object.entries({
          surface: "leaf",
          subtle: "page",
          hover: "selected",
          selected: "selected",
          text: "ink",
          muted: "faded",
          line: "rule",
          danger: "alert",
          dangerBackground: "alert-wash",
          warning: "ochre",
          warningBackground: "ochre-wash",
          success: "pine",
          successBackground: "pine-wash",
          stroke: "ink",
          accent: "accent",
        })) {
          assert.equal(
            tokens[field],
            colors.getPropertyValue("--journal-" + variable).trim(),
            scheme + ":" + accent + ":" + field,
          );
        }
        assert.equal(tokens.fontFamily.includes("journal-hand"), handwriting);
        for (const background of [
          tokens.surface,
          tokens.subtle,
          tokens.selected,
        ]) {
          assert.ok(
            contrast(tokens.accent, background) >= 4.5,
            `${scheme}/${accent}: host accent text must meet WCAG AA`,
          );
        }
        assert.ok(
          contrast(tokens.accentText, tokens.accent) >= 4.5,
          `${scheme}/${accent}: primary button text must meet WCAG AA`,
        );
        assert.ok(tokens.fontFamily.includes("sans-serif"));
        assert.equal(
          tokens.fontFamily.some((name) => /[;{}()]/.test(name)),
          false,
        );
      }
    }
  }
});

test("OTP and unrelated appearance publications preserve focus and do not repeat visual calls or read computed styles", async (t) => {
  const h = await fixture(t);
  assert.equal(appearanceCalls(h.mock).length, 1);
  const search = h.root.querySelector('input[type="search"]');
  search.focus();
  let reads = 0;
  const getComputedStyle = h.window.getComputedStyle.bind(h.window);
  h.window.getComputedStyle = (...args) => {
    reads++;
    return getComputedStyle(...args);
  };
  for (let i = 0; i < 20; i++) h.mock.emit();
  h.app.update({
    settings: { density: "compact", showOverview: false },
  });
  assert.ok(h.window.document.activeElement === search);
  assert.equal(appearanceCalls(h.mock).length, 1);
  assert.equal(reads, 0);
  h.app.update({ settings: { stampInk: "pine", handwriting: false } });
  assert.equal(appearanceCalls(h.mock).length, 2);
  await h.mock.sdk.preferences.set({ theme: "dark" });
  assert.equal(appearanceCalls(h.mock).length, 3);
  assert.equal(reads, 0);
});

test("abort resets visual state once and late appearance or OTP updates cannot restore it", async (t) => {
  const h = await fixture(t);
  assert.ok(h.mock.hostAppearance);
  h.controller.abort();
  assert.equal(h.mock.hostAppearance, null);
  assert.equal(appearanceCalls(h.mock).length, 2);
  assert.equal(appearanceCalls(h.mock).at(-1).value, null);
  h.app.unmount();
  h.app.update({ settings: { handwriting: false } });
  h.mock.state.preferences.resolvedTheme = "dark";
  h.mock.emit();
  assert.equal(appearanceCalls(h.mock).length, 2);
  assert.equal(h.root.children.length, 0);
});

test("old SDK without visual capability keeps account copy and host editing usable", async (t) => {
  const h = await fixture(t, (mock) => {
    delete mock.sdk.host.setAppearance;
  });
  assert.equal(h.root.querySelectorAll("[data-account]").length, 6);
  h.root.querySelector('[data-account="google"] [data-action="copy"]').click();
  h.root.querySelector('[data-account="google"] [data-action="menu"]').click();
  h.root.querySelector('[data-account="google"] [data-action="edit"]').click();
  assert.deepEqual(
    h.mock.calls.map((call) => call.method),
    ["otp.copy", "host.open"],
  );
  assert.equal(h.mock.calls[1].value.request.kind, "account-edit");
  h.app.update({ settings: { handwriting: false } });
  h.app.unmount();
  assert.equal(h.mock.hostAppearance, null);
  assert.equal(appearanceCalls(h.mock).length, 0);
});

const hostRoot = process.env.HOST_ROOT;
(hostRoot ? test : test.skip)(
  "all emitted visual combinations are accepted by the real host contract",
  async (t) => {
    const { normalizeHostAppearance } = await import(
      pathToFileURL(resolve(hostRoot, "src/ui/runtime/hostAppearance.js")).href
    );
    const h = await fixture(t);
    for (const scheme of ["light", "dark"]) {
      await h.mock.sdk.preferences.set({ theme: scheme });
      for (const accent of ["postmark", "pine", "walnut"]) {
        for (const handwriting of [true, false]) {
          h.app.update({ settings: { stampInk: accent, handwriting } });
          assert.deepEqual(
            normalizeHostAppearance(h.mock.hostAppearance),
            h.mock.hostAppearance,
          );
        }
      }
    }
  },
);
