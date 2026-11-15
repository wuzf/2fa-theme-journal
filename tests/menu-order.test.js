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
  root.querySelector('[data-action="route"][data-value="more"]').click();
  t.after(async () => {
    app.unmount();
    await window.happyDOM.abort();
  });
  return { root, mock };
}
// The contents page in reading order: each chapter with its entries, the
// colour scheme as "scheme".
function contents(root) {
  return [...root.querySelectorAll(".journal-management-group")]
    .filter((chapter) => !chapter.hidden)
    .map((chapter) => [
      chapter.dataset.group,
      [...chapter.querySelector(".journal-management-list").children].map(
        (node) => node.dataset.value || node.dataset.action,
      ),
    ]);
}
function headings(root) {
  return [...root.querySelectorAll(".journal-management-group")]
    .filter((chapter) => !chapter.hidden)
    .map((chapter) =>
      [".journal-chapter-number", ".journal-chapter-title"]
        .map((part) => chapter.querySelector("summary " + part).textContent)
        .join(" "),
    );
}

test("Manage reads as numbered chapters: data, tools, settings, then the rest", (t) => {
  const { root, mock } = fixture(t);
  assert.deepEqual(contents(root), [
    ["data", ["scan-import", "account-add", "import", "export", "backup"]],
    ["tools", ["tools", "quick-otp"]],
    [
      "settings",
      [
        "scheme",
        "settings:security",
        "settings:sync",
        "settings:preferences",
        "settings:custom-code",
        "appearance",
        "settings:about",
      ],
    ],
    ["application", ["extension", "logout"]],
  ]);
  assert.deepEqual(headings(root), [
    "1. Accounts & data",
    "2. Tools",
    "3. Settings",
    "4. More",
  ]);
  mock.state.preferences.resolvedLanguage = "zh-CN";
  mock.emit();
  assert.deepEqual(headings(root), [
    "一、 账户与数据",
    "二、 工具",
    "三、 设置",
    "四、 其他",
  ]);
});

test("installing and unknown actions join the last chapter, before signing out", (t) => {
  const { root, mock } = fixture(t);
  mock.state.host.installAvailable = true;
  mock.sdk.host.listActions().push({
    actionId: "future-action",
    labelKey: "futureAction",
    enabled: true,
    request: { kind: "future-action" },
  });
  mock.emit();
  assert.deepEqual(contents(root).at(-1), [
    "application",
    ["extension", "pwa-install", "future-action", "logout"],
  ]);
  const entries = contents(root).flatMap(([, ids]) => ids);
  assert.equal(entries[entries.indexOf("appearance") + 1], "settings:about");
  assert.equal(entries.at(-1), "logout");
  // No two entries share a name.
  const labels = [
    ...root.querySelectorAll(".journal-management-list > .journal-button"),
  ].map((node) => node.firstElementChild?.textContent || node.textContent);
  assert.equal(new Set(labels).size, labels.length, labels.join(" | "));
});

test("signing in closes the contents when signed out", (t) => {
  const { root } = fixture(t, (mock) => {
    mock.state.session.state = "logged-out";
  });
  const entries = contents(root).flatMap(([, ids]) => ids);
  assert.equal(entries.at(-1), "login");
  assert.equal(entries.includes("logout"), false);
});

test("entries run along a dotted leader in one column", async () => {
  const css = await readFile(
    new URL("../src/styles/application.css", import.meta.url),
    "utf8",
  );
  const rule = (selector) =>
    css.match(
      new RegExp(
        selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " \\{([^}]*)\\}",
      ),
    )?.[1] || "";
  assert.match(
    rule(".journal-theme .journal-management-list > .journal-button::after"),
    /border-bottom: 2px dotted/,
  );
  assert.match(
    rule(".journal-theme .journal-management-list"),
    /grid-template-columns: minmax\(0, 1fr\);/,
  );
});
