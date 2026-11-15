import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Window } from "happy-dom";
import { mount } from "../src/theme.js";
import { createSyntheticSdk } from "../dev/synthetic-sdk.js";

function fixture(t, setup = () => {}) {
  const window = new Window({ url: "https://journal.test/" });
  const root = window.document.createElement("div");
  window.document.body.append(root);
  const mock = createSyntheticSdk();
  setup(mock);
  mock.emit();
  const app = mount({ root, sdk: mock.sdk, appearance: { settings: {} } });
  t.after(async () => {
    app.unmount();
    await window.happyDOM.abort();
  });
  return { root, mock };
}
const about = (root) =>
  root.querySelector(".journal-footer .journal-footer-about");

// The official footer is replaced by the theme; the theme carries what it showed.
test("the footer shows the 2FA version and the project links", (t) => {
  const { root, mock } = fixture(t);
  const row = about(root);
  assert.equal(row.hidden, false);
  assert.equal(
    row.querySelector(".journal-footer-version").textContent,
    "2FA v1.13.1",
  );
  assert.equal(row.querySelector(".journal-footer-update").hidden, true);
  const links = [...row.querySelectorAll("a.journal-footer-link")];
  assert.deepEqual(
    links.map((link) => [link.textContent, link.getAttribute("href")]),
    [
      ["Documentation", "https://github.com/wuzf/2fa/blob/main/README.md"],
      ["Report an issue", "https://github.com/wuzf/2fa/issues"],
      ["Source code", "https://github.com/wuzf/2fa"],
    ],
  );
  for (const link of links) {
    assert.equal(link.target, "_blank");
    assert.equal(link.rel, "noopener noreferrer");
  }
  const extension = row.querySelector('button[data-value="extension"]');
  assert.equal(extension.textContent, "Browser extension");
  extension.click();
  assert.deepEqual(
    mock.calls.filter((call) => call.method === "host.open").at(-1).value
      .request,
    { kind: "extension" },
  );
});

test("a newer release shows a link to it, and goes when there is none", (t) => {
  const { root, mock } = fixture(t);
  mock.state.host.about = {
    ...mock.state.host.about,
    latestVersion: "1.14.0",
    upToDate: false,
  };
  mock.emit();
  const update = about(root).querySelector(".journal-footer-update");
  assert.equal(update.hidden, false);
  assert.equal(update.textContent, "🆕 New version available: v1.14.0");
  assert.equal(
    update.getAttribute("href"),
    "https://github.com/wuzf/2fa/releases/latest",
  );
  assert.equal(update.target, "_blank");
  mock.state.host.about = { ...mock.state.host.about, latestVersion: null };
  mock.emit();
  assert.equal(update.hidden, true);
});

test("the extension entry follows the host action and missing links stay hidden", (t) => {
  const { root, mock } = fixture(t);
  const extension = mock.sdk.host
    .listActions()
    .find((item) => item.actionId === "extension");
  extension.enabled = false;
  mock.state.host.about = {
    ...mock.state.host.about,
    links: { ...mock.state.host.about.links, feedback: undefined },
  };
  mock.emit();
  const row = about(root);
  assert.equal(
    row.querySelector('button[data-value="extension"]').hidden,
    true,
  );
  assert.deepEqual(
    [...row.querySelectorAll("a.journal-footer-link")]
      .filter((link) => !link.hidden)
      .map((link) => link.textContent),
    ["Documentation", "Source code"],
  );
});

test("a host without version data shows no version line", (t) => {
  const { root } = fixture(t, (mock) => {
    delete mock.state.host.about;
  });
  assert.equal(about(root).hidden, true);
});

// Rule preludes with the at-rules around them and their declarations.
function rules(css) {
  const out = [];
  const stack = [];
  let start = 0;
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") {
      stack.push({ prelude: text.slice(start, i).trim(), body: i + 1 });
      start = i + 1;
    } else if (text[i] === "}") {
      const rule = stack.pop();
      if (rule && !rule.prelude.startsWith("@"))
        out.push({
          prelude: rule.prelude.replace(/\s+/g, " "),
          within: stack.map((item) => item.prelude),
          body: text.slice(rule.body, i),
        });
      start = i + 1;
    }
  }
  return out;
}

// A phone sets the four links in two even columns under the version line,
// so none is left alone; wider screens keep the single row.
test("on a phone the links sit in two even columns under the version", async (t) => {
  const { root } = fixture(t);
  const row = about(root);
  const list = row.querySelector(".journal-footer-links");
  assert.ok(list, "links group");
  assert.equal(list.parentElement, row);
  assert.deepEqual(
    [...list.children].map((node) => node.textContent),
    ["Documentation", "Browser extension", "Report an issue", "Source code"],
  );
  for (const selector of [".journal-footer-version", ".journal-footer-update"])
    assert.equal(row.querySelector(selector).parentElement, row, selector);
  const css = await readFile(
    new URL("../src/styles/application.css", import.meta.url),
    "utf8",
  );
  const own = rules(css).filter(
    (rule) => rule.prelude === ".journal-theme .journal-footer-links",
  );
  const phone = own.filter((rule) =>
    rule.within.some((at) => /^@media \(max-width: 600px\)$/.test(at)),
  );
  assert.equal(phone.length, 1);
  assert.match(phone[0].body, /display: grid;/);
  assert.match(
    phone[0].body,
    /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/,
  );
  assert.match(phone[0].body, /justify-items: start;/);
  // Wider screens keep the links in the version's row.
  const wide = own.filter((rule) => rule.within.length === 0);
  assert.equal(wide.length, 1);
  assert.doesNotMatch(wide[0].body, /display: grid/);
  // Hidden links take no grid cell.
  assert.match(
    await readFile(
      new URL("../src/styles/components.css", import.meta.url),
      "utf8",
    ),
    /\.journal-theme \[hidden\] \{\s*display: none !important;/,
  );
});
