import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { mount } from "../src/theme.js";
import { createSyntheticSdk } from "../dev/synthetic-sdk.js";

function fixture(t, configure = () => {}) {
  const window = new Window({ url: "https://journal.test/" });
  const root = window.document.createElement("div");
  window.document.body.append(root);
  const mock = createSyntheticSdk();
  mock.sdk.identity.mode = "live";
  configure(mock);
  mock.emit();
  const app = mount({ root, sdk: mock.sdk, appearance: {} });
  t.after(async () => {
    app.unmount();
    await window.happyDOM.abort();
  });
  const route = (page) => {
    window.location.hash = "#/theme/journal/" + page;
    window.dispatchEvent(new window.Event("hashchange"));
  };
  return { window, root, mock, app, route };
}

test("200 accounts and 40 services keep one header action and one fixed-size service control", (t) => {
  const h = fixture(t, (mock) => {
    const source = mock.state.library.accounts[0];
    mock.state.library.accounts = Array.from({ length: 200 }, (_, index) => ({
      ...structuredClone(source),
      ref: { id: String(index), generation: 1 },
      service: {
        groupId: "service-" + (index % 40),
        label: "Long 服务 " + (index % 40),
      },
      accountLabel: "account-" + index,
    }));
  });
  assert.equal(h.root.querySelectorAll("[data-account]").length, 200);
  assert.equal(
    h.root.querySelectorAll(".journal-topbar-actions button").length,
    1,
  );
  const select = h.root.querySelector('[data-setting="service"]');
  assert.equal(select.options.length, 41);
  const tabs = h.root.querySelectorAll('[data-action="filter"]');
  assert.equal(tabs.length, 41);
  assert.equal(tabs[0].getAttribute("aria-pressed"), "true");
  assert.ok(
    h.root.querySelector('.journal-account-page [data-action="refresh"]') ===
      null,
  );
  assert.equal(h.root.querySelector(".journal-view-options").open, false);
  assert.equal(
    h.root.querySelector(".journal-section-description").hidden,
    true,
  );
  select.focus();
  select.value = "service-7";
  select.dispatchEvent(new h.window.Event("change", { bubbles: true }));
  assert.equal(h.mock.state.library.view.serviceFilter, "service-7");
  assert.equal(h.root.querySelectorAll("[data-account]").length, 5);
  assert.equal(h.root.querySelector(".journal-overview").hidden, true);
  assert.equal(
    h.root.querySelector(".journal-section-description").hidden,
    false,
  );
  for (let i = 0; i < 20; i++) h.mock.emit();
  assert.ok(h.root.querySelector('[data-setting="service"]') === select);
  assert.ok(h.window.document.activeElement === select);
  assert.equal(select.value, "service-7");
  const search = h.root.querySelector('input[type="search"]');
  search.value = "account-47";
  search.dispatchEvent(new h.window.Event("input", { bubbles: true }));
  assert.equal(h.root.querySelectorAll("[data-account]").length, 1);
  h.root.querySelector('[data-action="clear"]').click();
  assert.equal(h.root.querySelectorAll("[data-account]").length, 200);
  assert.equal(select.value, "");
});

test("unavailable aggregates retain exact atomic requests, disabled reasons and unknown global actions", (t) => {
  const h = fixture(t, (mock) => {
    mock.state.library.hidden.count = 1;
    mock.state.queue.unavailable = true;
    mock.state.host.installAvailable = true;
    const original = mock.sdk.host.listActions();
    mock.sdk.host.listActions = () => [
      ...original.map((item) =>
        ["tools", "settings:sync", "tool:base32"].includes(item.actionId)
          ? { ...item, enabled: false, reason: "offline" }
          : item,
      ),
      {
        actionId: "tool:future-tool",
        request: { kind: "tool", tool: "future-tool" },
        labelKey: "Future",
        enabled: true,
        requires: null,
      },
      {
        actionId: "future:account",
        request: { kind: "future" },
        labelKey: "Future account",
        enabled: true,
        requires: "account",
      },
    ];
  });
  h.route("more");
  // Safe mode is offered by the host's error bar, not the menu.
  const descriptors = h.mock.sdk.host
    .listActions()
    .filter((item) => !item.requires && item.actionId !== "recovery");
  const expected = [];
  h.mock.calls.length = 0;
  for (const item of descriptors) {
    if (["login", "logout"].includes(item.actionId)) {
      h.mock.state.session.state =
        item.actionId === "login" ? "logged-out" : "authenticated";
      h.mock.emit();
    }
    const button = h.root.querySelector(
      `[data-action="host"][data-value="${item.actionId}"]`,
    );
    assert.ok(button, item.actionId);
    const panel = button.closest("details");
    if (panel) {
      panel.open = true;
      panel.dispatchEvent(new h.window.Event("toggle"));
    }
    if (item.enabled) expected.push(item.request);
    else {
      assert.equal(button.disabled, true);
      assert.equal(button.querySelector("small").hidden, false);
      assert.ok(button.querySelector("small").textContent);
    }
    button.click();
  }
  assert.deepEqual(
    h.mock.calls.map((call) => call.value.request),
    expected,
  );
  assert.ok(
    h.root.querySelector('.journal-feature[data-value="future:account"]') ===
      null,
  );
  assert.equal(
    expected.filter((request) => request.kind === "sync-provider").length,
    4,
  );
  assert.equal(expected.filter((request) => request.kind === "tool").length, 6);
});

test("only one management group opens, controls and status actions retain focus through publications", (t) => {
  const h = fixture(t, (mock) => {
    mock.state.library.hidden.count = 1;
  });
  const hidden = h.root.querySelector(
    '.journal-states [data-value="hidden-accounts"]',
  );
  hidden.focus();
  h.mock.state.library.hidden.count = 2;
  for (let i = 0; i < 20; i++) h.mock.emit();
  assert.ok(
    h.root.querySelector('.journal-states [data-value="hidden-accounts"]') ===
      hidden,
  );
  assert.ok(h.window.document.activeElement === hidden);
  assert.match(hidden.textContent, /2/);
  h.route("more");
  const panels = [...h.root.querySelectorAll(".journal-management-group")];
  for (const panel of panels) {
    panel.open = true;
    panel.dispatchEvent(new h.window.Event("toggle"));
    assert.equal(panels.filter((item) => item.open).length, 1);
    const control = panel.querySelector("button:not(:disabled)");
    control.focus();
    for (let i = 0; i < 20; i++) h.mock.emit();
    assert.ok(h.window.document.activeElement === control);
    assert.equal(panel.open, true);
    control.dispatchEvent(
      new h.window.KeyboardEvent("keydown", { bubbles: true, key: "Escape" }),
    );
    assert.equal(panel.open, false);
    assert.ok(
      h.window.document.activeElement === panel.querySelector("summary"),
    );
  }
});

test("legacy preferences navigation reuses one explicit control and can return without changing account view", (t) => {
  const h = fixture(t);
  h.mock.sdk.view.setQuery("Google");
  const entry = h.root.querySelector('[data-value="settings:preferences"]');
  h.mock.calls.length = 0;
  for (const page of ["preferences", "more", "accounts", "preferences"]) {
    h.route(page);
    for (let i = 0; i < 20; i++) h.mock.emit();
    assert.equal(
      h.root.querySelectorAll('[data-value="settings:preferences"]').length,
      1,
    );
    assert.ok(
      h.root.querySelector('[data-value="settings:preferences"]') === entry,
    );
    assert.equal(h.mock.state.library.view.query, "Google");
  }
  assert.equal(h.mock.calls.length, 0);
  entry.click();
  assert.equal(h.mock.calls.length, 1);
  assert.deepEqual(h.mock.calls[0].value.request, {
    kind: "settings",
    section: "preferences",
  });
  assert.ok(h.mock.calls[0].value.options.returnFocus === entry);
  h.root
    .querySelector(".journal-legacy-preferences")
    .previousElementSibling.previousElementSibling.click();
  assert.ok(
    h.window.document.activeElement ===
      h.root.querySelector('input[type="search"]'),
  );
});

test("history navigation moves focus out of a hidden page without stealing an open host dialog", (t) => {
  const h = fixture(t);
  h.route("preferences");
  h.root.querySelector('[data-value="settings:preferences"]').focus();
  h.route("accounts");
  assert.ok(
    h.window.document.activeElement ===
      h.root.querySelector('input[type="search"]'),
  );
  const hostControl = h.window.document.createElement("button");
  h.window.document.body.append(hostControl);
  h.mock.state.host.dialogOpen = true;
  h.mock.emit();
  hostControl.focus();
  h.route("more");
  assert.ok(h.window.document.activeElement === hostControl);
  assert.equal(
    h.mock.calls.filter((call) => call.method === "host.open").length,
    0,
  );
});
