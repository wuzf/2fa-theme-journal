import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Window } from "happy-dom";
import { mount } from "../src/theme.js";
import { localText } from "../src/i18n.js";
import { theme } from "../theme.config.js";
import { createSyntheticSdk } from "../dev/synthetic-sdk.js";

const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};
async function fixture(t, { width = 1440, height = 1000 } = {}) {
  const window = new Window({ url: "https://theme.test/" });
  window.happyDOM.setWindowSize({ width, height });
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
  let time = 0,
    serial = 0,
    scrolls = 0;
  const timers = new Map(),
    history = [];
  window.setTimeout = (callback, delay = 0) => {
    const id = ++serial,
      entry = { callback, delay, due: time + delay };
    timers.set(id, entry);
    history.push(entry);
    return id;
  };
  window.clearTimeout = (id) => timers.delete(id);
  window.scrollTo = () => scrolls++;
  function advance(milliseconds) {
    const end = time + milliseconds;
    while (true) {
      const next = [...timers]
        .filter(([, timer]) => timer.due <= end)
        .sort((a, b) => a[1].due - b[1].due)[0];
      if (!next) break;
      time = next[1].due;
      timers.delete(next[0]);
      next[1].callback();
    }
    time = end;
  }
  const mock = createSyntheticSdk(),
    controller = new AbortController();
  const app = mount({
    root,
    sdk: mock.sdk,
    appearance: {},
    signal: controller.signal,
  });
  const notice = root.querySelector(".journal-notice");
  const click = (selector) => {
    const node = root.querySelector(selector);
    assert.ok(node, selector);
    node.click();
    return node;
  };
  t.after(async () => {
    app.unmount();
    await window.happyDOM.abort();
  });
  return {
    window,
    root,
    mock,
    controller,
    app,
    notice,
    click,
    timers,
    style,
    noticeTimers: () =>
      [...timers.values()].filter((timer) =>
        [4000, 8000].includes(timer.delay),
      ),
    history,
    advance,
    get scrolls() {
      return scrolls;
    },
  };
}

const copySelector = '[data-account="google"] [data-action="copy"]';
test("copy feedback is an atomic noninteractive fixed toast and repeated copies renew four seconds", async (t) => {
  const h = await fixture(t);
  const button = h.root.querySelector(copySelector);
  button.focus();
  h.click(copySelector);
  await flush();
  assert.equal(h.notice.textContent, localText("en", "copied"));
  assert.equal(h.notice.dataset.kind, "success");
  assert.equal(h.notice.hidden, false);
  assert.equal(h.notice.getAttribute("role"), "status");
  assert.equal(h.notice.getAttribute("aria-live"), "polite");
  assert.equal(h.notice.getAttribute("aria-atomic"), "true");
  assert.ok(h.window.document.activeElement === button);
  assert.equal(h.scrolls, 0);
  const css = h.window.getComputedStyle(h.notice);
  assert.equal(css.position, "fixed");
  assert.equal(css.pointerEvents, "none");
  assert.equal(css.zIndex, "100");
  assert.equal(css.minHeight, "44px");
  assert.equal(css.overflowWrap, "anywhere");
  // Happy DOM does not evaluate viewport calculations; Chrome covers the final rectangle.
  assert.match(
    h.style.textContent,
    /width:\s*min\(560px,\s*calc\(100vw - 32px\)\)/,
  );
  assert.doesNotMatch(h.notice.textContent, /008421|312099/);
  for (let node = h.notice.parentElement; node; node = node.parentElement) {
    const ancestor = h.window.getComputedStyle(node);
    assert.ok(!ancestor.transform || ancestor.transform === "none");
    assert.ok(!ancestor.filter || ancestor.filter === "none");
    assert.ok(!ancestor.contain || ancestor.contain === "none");
  }
  const firstTimeout = h.history.at(-1);
  assert.equal(firstTimeout.delay, 4000);
  h.advance(3000);
  h.click(copySelector);
  await flush();
  assert.equal(h.noticeTimers().length, 1);
  firstTimeout.callback();
  assert.equal(
    h.notice.hidden,
    false,
    "an old timeout cannot hide the replacement",
  );
  h.advance(3999);
  assert.equal(h.notice.hidden, false);
  h.advance(1);
  assert.equal(h.notice.hidden, true);
  assert.equal(h.notice.textContent, "");
  assert.equal(h.noticeTimers().length, 0);
});

for (const width of [320, 390, 768, 1440]) {
  test(`complete CSS centers visible success and error notices at ${width}px in both color schemes`, async (t) => {
    const h = await fixture(t, { width, height: 844 });
    const copy = h.mock.sdk.otp.copy;
    for (const scheme of ["light", "dark"]) {
      await h.mock.sdk.preferences.set({ theme: scheme });
      assert.equal(
        h.root.querySelector(".journal-theme").dataset.colorScheme,
        scheme,
      );
      for (const kind of ["success", "error"]) {
        h.mock.sdk.otp.copy =
          kind === "success"
            ? copy
            : () =>
                Promise.resolve({ status: "rejected", reason: "unavailable" });
        h.click(copySelector);
        await flush();
        assert.equal(h.notice.hidden, false);
        assert.equal(h.notice.dataset.kind, kind);
        const css = h.window.getComputedStyle(h.notice);
        assert.notEqual(css.display, "none");
        assert.equal(css.position, "fixed");
        assert.equal(css.left, "50%");
        assert.equal(css.top, "50%");
        assert.equal(css.bottom, "auto");
        assert.equal(css.transform, "translate(-50%, -50%)");
        assert.equal(css.pointerEvents, "none");
        assert.equal(css.zIndex, "100");
      }
    }
  });
}

test("rejected commands and thrown clipboard errors show failure for eight seconds", async (t) => {
  const h = await fixture(t);
  h.mock.sdk.otp.copy = () =>
    Promise.resolve({ status: "rejected", reason: "unavailable" });
  h.click(copySelector);
  await flush();
  assert.equal(h.notice.textContent, localText("en", "unavailable"));
  assert.equal(h.notice.dataset.kind, "error");
  assert.equal(h.history.at(-1).delay, 8000);
  h.advance(7999);
  assert.equal(h.notice.hidden, false);
  h.advance(1);
  assert.equal(h.notice.hidden, true);
  h.mock.sdk.otp.copy = () =>
    Promise.reject(new Error("clipboard unavailable"));
  h.click(copySelector);
  await flush();
  assert.equal(h.notice.textContent, localText("en", "failed"));
  assert.equal(h.history.at(-1).delay, 8000);
  h.mock.sdk.host.open = () => ({ status: "rejected", reason: "unavailable" });
  h.click('[data-action="host"][data-value="account-add"]');
  assert.equal(h.notice.textContent, localText("en", "unavailable"));
  assert.equal(h.history.at(-1).delay, 8000);
});

test("partial HOTP feedback preserves exact recovery facts and expiry never clears the persistent operation", async (t) => {
  const h = await fixture(t);
  const operation = {
    operationId: "pending-copy",
    accountId: "hotp",
    type: "hotp",
    status: "settled",
    clipboard: "failed",
    reservation: "confirmed",
    localCommit: "committed",
    reconciliation: "not-needed",
    recovery: "counter-advanced-copy-failed",
  };
  h.mock.sdk.otp.copy = () => {
    h.mock.state.host.operations = [operation];
    h.mock.emit();
    return Promise.resolve(operation);
  };
  h.click('[data-account="hotp"] [data-action="copy"]');
  await flush();
  const panel = h.root.querySelector(".journal-operation-region");
  assert.equal(panel.hidden, false);
  const facts = [...panel.querySelectorAll(".journal-operation > span")]
    .map((node) => node.textContent)
    .filter(Boolean);
  assert.equal(h.notice.textContent, facts.join(" · "));
  assert.equal(h.notice.dataset.kind, "error");
  assert.equal(h.history.at(-1).delay, 8000);
  h.advance(8000);
  assert.equal(h.notice.hidden, true);
  assert.equal(panel.hidden, false);
  assert.equal(h.mock.state.host.operations[0], operation);
  assert.ok(panel.querySelector('[data-action="reconcile"]'));
});

test("route, clear, session reset and abort prevent pending command results from reviving a notice", async (t) => {
  for (const boundary of ["route", "clear", "session", "abort"]) {
    const h = await fixture(t);
    let resolve;
    h.mock.sdk.otp.copy = () =>
      new Promise((done) => {
        resolve = done;
      });
    h.click(copySelector);
    if (boundary === "route")
      h.click('[data-action="route"][data-value="more"]');
    if (boundary === "clear") h.click('[data-action="clear"]');
    if (boundary === "session") {
      h.mock.state.epochs.session++;
      h.mock.emit();
    }
    if (boundary === "abort") h.controller.abort();
    resolve({
      status: "settled",
      clipboard: "copied",
      reservation: "not-attempted",
    });
    await flush();
    assert.equal(h.notice.hidden, true, boundary);
    assert.equal(h.notice.textContent, "", boundary);
    assert.equal(h.noticeTimers().length, 0, boundary);
    h.app.unmount();
  }
});

test("route clearing and unmount cancel visible timers and stale callbacks stay harmless", async (t) => {
  const h = await fixture(t);
  h.click(copySelector);
  await flush();
  const obsolete = h.history.at(-1);
  h.click('[data-action="route"][data-value="more"]');
  assert.equal(h.notice.hidden, true);
  assert.equal(h.noticeTimers().length, 0);
  obsolete.callback();
  assert.equal(h.notice.hidden, true);
  h.click('[data-action="route"][data-value="accounts"]');
  h.click(copySelector);
  await flush();
  assert.equal(h.notice.hidden, false);
  const finalTimeout = h.history.at(-1);
  h.app.unmount();
  assert.equal(h.noticeTimers().length, 0);
  finalTimeout.callback();
  assert.equal(h.notice.hidden, true);
  assert.equal(h.notice.isConnected, false);
});

test("switching light and dark shows no notice; the page itself shows the change", async (t) => {
  const h = await fixture(t);
  h.click('[data-action="scheme"]');
  await flush();
  assert.ok(h.mock.calls.some((call) => call.method === "preferences.set"));
  assert.equal(h.notice.hidden, true);
  assert.equal(h.notice.textContent, "");
});
