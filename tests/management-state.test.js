import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { mount } from "../src/theme.js";
import { createSyntheticSdk } from "../dev/synthetic-sdk.js";
import { managementActions } from "../src/navigation.js";

function fixture(t, configure = () => {}) {
  const window = new Window({ url: "https://journal.test/" });
  const root = window.document.createElement("div");
  window.document.body.append(root);
  const mock = createSyntheticSdk();
  mock.sdk.identity.mode = "live";
  configure(mock);
  mock.emit();
  const app = mount({ root, sdk: mock.sdk, appearance: {} });
  const more = root.querySelector('[data-action="route"][data-value="more"]');
  const feature = (id) =>
    root.querySelector(`.journal-feature[data-value="${id}"]`);
  const state = (id) =>
    root.querySelector(`.journal-states [data-value="${id}"]`);
  t.after(async () => {
    app.unmount();
    await window.happyDOM.abort();
  });
  return { window, root, mock, app, more, feature, state };
}

test("normal management omits state-only actions and duplicate refresh/diagnostics", (t) => {
  const h = fixture(t);
  h.more.click();
  for (const id of [
    "hidden-accounts",
    "offline-queue",
    "offline-queue-status-retry",
    "login",
    "pwa-install",
    // Safe mode is offered by the host's error bar, not the menu.
    "recovery",
  ])
    assert.equal(h.feature(id), null, id);
  assert.ok(
    h.root.querySelector('.journal-management [data-action="refresh"]') ===
      null,
  );
  assert.ok(h.root.querySelector(".journal-runtime-status") === null);
  assert.ok(
    h.root.querySelector('.journal-management [data-action="reload"]') === null,
  );
  for (const id of ["scan-import", "import", "export", "backup", "logout"])
    assert.ok(h.feature(id), id);
  assert.equal(
    h.feature("quick-otp").textContent,
    "Generate verification code",
  );
  assert.equal(h.root.querySelector(".journal-queue-region").hidden, true);
});

test("management follows all three session states without changing SDK descriptors", (t) => {
  const h = fixture(t);
  h.more.click();
  for (const state of [
    "authenticated",
    "logged-out",
    "unconfirmed",
    "authenticated",
  ]) {
    h.mock.state.session.state = state;
    h.mock.emit();
    assert.equal(Boolean(h.feature("login")), state === "logged-out");
    assert.equal(Boolean(h.feature("logout")), state !== "logged-out");
    const node = h.feature(state === "logged-out" ? "login" : "logout");
    node.click();
    assert.equal(h.mock.calls.at(-1).value.request.kind, node.dataset.value);
  }
});

test("PWA installation appears only when available and enabled, preserving menu focus", (t) => {
  const h = fixture(t);
  h.more.click();
  const group = h.root.querySelector('[data-group="application"]');
  group.open = true;
  h.mock.state.host.installAvailable = true;
  h.mock.emit();
  const node = h.feature("pwa-install");
  assert.ok(node);
  node.click();
  assert.equal(h.mock.calls.at(-1).value.request.kind, "pwa-install");
  node.focus();
  h.mock.state.host.installAvailable = false;
  h.mock.emit();
  assert.equal(h.feature("pwa-install"), null);
  assert.ok(h.window.document.activeElement === group.querySelector("summary"));
  h.mock.state.host.installAvailable = true;
  h.mock.sdk.host
    .listActions()
    .find((item) => item.actionId === "pwa-install").enabled = false;
  h.mock.emit();
  assert.equal(h.feature("pwa-install"), null);
});

test("hidden account status stays actionable and resolves to a visible stable focus target", (t) => {
  const h = fixture(t);
  h.mock.state.library.hidden.count = 2;
  h.mock.emit();
  const node = h.state("hidden-accounts");
  assert.ok(node);
  node.click();
  assert.deepEqual(h.mock.calls.at(-1).value.request, {
    kind: "hidden-accounts",
  });
  assert.ok(h.mock.calls.at(-1).value.options.returnFocus === h.more);
  node.focus();
  h.mock.state.library.hidden.count = 0;
  h.mock.emit();
  assert.equal(h.state("hidden-accounts"), null);
  assert.ok(h.window.document.activeElement === h.more);
});

test("queue actions remain contextual and keep exact operation ids and stable dialog return focus", (t) => {
  const h = fixture(t, (mock) => {
    mock.state.queue = {
      unavailable: true,
      operations: [
        {
          operationId: "pending-1",
          canEdit: true,
          canRetry: true,
          canCancel: true,
        },
      ],
    };
  });
  const queue = h.root.querySelector(".journal-queue-region");
  assert.equal(queue.hidden, false);
  queue.querySelector('[data-value="offline-queue"]').click();
  assert.ok(h.mock.calls.at(-1).value.options.returnFocus === h.more);
  for (const kind of [
    "offline-queue-edit",
    "offline-queue-retry",
    "offline-queue-cancel",
  ]) {
    queue.querySelector(`[data-value="${kind}"]`).click();
    assert.deepEqual(h.mock.calls.at(-1).value.request, {
      kind,
      operationId: "pending-1",
    });
    assert.ok(h.mock.calls.at(-1).value.options.returnFocus === h.more);
  }
  queue.querySelector('[data-value="offline-queue-status-retry"]').click();
  assert.deepEqual(h.mock.calls.at(-1).value.request, {
    kind: "offline-queue-status-retry",
  });
});

for (const transition of ["region", "row", "button"])
  test(`queue ${transition} removal moves focus off the disappearing control`, (t) => {
    const h = fixture(t, (mock) => {
      mock.state.queue = {
        unavailable: true,
        operations: [
          {
            operationId: "pending-1",
            canEdit: true,
            canRetry: true,
            canCancel: true,
          },
        ],
      };
    });
    const node = h.root.querySelector(
      '.journal-queue-region [data-value="offline-queue-retry"]',
    );
    node.focus();
    if (transition === "button")
      h.mock.state.queue.operations[0].canRetry = false;
    else h.mock.state.queue.operations = [];
    if (transition === "region") h.mock.state.queue.unavailable = false;
    h.mock.emit();
    assert.ok(h.window.document.activeElement === h.more);
  });

test("resolving status never steals host modal focus and preserves the registered return target", (t) => {
  const h = fixture(t, (mock) => {
    mock.state.library.hidden.count = 1;
    mock.state.queue.unavailable = true;
  });
  h.state("hidden-accounts").click();
  const returnFocus = h.mock.calls.at(-1).value.options.returnFocus;
  const modalInput = h.window.document.createElement("input");
  h.window.document.body.append(modalInput);
  modalInput.focus();
  h.mock.state.host.dialogOpen = true;
  h.mock.state.library.hidden.count = 0;
  h.mock.state.queue.unavailable = false;
  h.mock.emit();
  assert.ok(h.window.document.activeElement === modalInput);
  assert.ok(returnFocus === h.more);
  h.mock.state.host.dialogOpen = false;
  h.mock.emit();
  returnFocus.focus();
  assert.ok(h.window.document.activeElement === h.more);
});

test("failure retry and conditional runtime update remain reachable outside management", (t) => {
  const h = fixture(t);
  h.mock.state.library.refreshState = "error";
  h.mock.state.host.updateAvailable = true;
  h.mock.emit();
  h.root.querySelector('.journal-states [data-action="refresh"]').click();
  assert.equal(h.mock.calls.at(-1).method, "accounts.refresh");
  h.root.querySelector('.journal-states [data-action="reload"]').click();
  assert.equal(h.mock.calls.at(-1).method, "lifecycle.requestReload");
  h.mock.state.host.updateAvailable = false;
  h.mock.emit();
  assert.ok(
    h.root.querySelector('.journal-states [data-action="reload"]') === null,
  );
});

test("generating a code from a key sits in the tools group", () => {
  const groups = managementActions(createSyntheticSdk().sdk.host.listActions());
  assert.ok(groups.tools.some((item) => item.actionId === "quick-otp"));
  assert.ok(!groups.application.some((item) => item.actionId === "quick-otp"));
});

test("the host's About page sits with the other settings", () => {
  const groups = managementActions(createSyntheticSdk().sdk.host.listActions());
  assert.ok(groups.settings.some((item) => item.actionId === "settings:about"));
  assert.ok(
    !groups.application.some((item) => item.actionId === "settings:about"),
  );
});
