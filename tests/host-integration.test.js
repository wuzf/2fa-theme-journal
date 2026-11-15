import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { mount } from "../src/theme.js";

const hostRoot = process.env.HOST_ROOT;
const integration = hostRoot ? test : test.skip;

integration(
  "host accepted digits stay 6/8 and rejects 9/10 without manufacturing theme accounts",
  async () => {
    const { validateOTPParams } = await import(
      pathToFileURL(resolve(hostRoot, "src/utils/validation.js")).href
    );
    for (const digits of [6, 8])
      assert.equal(validateOTPParams({ digits }).valid, true);
    for (const digits of [9, 10])
      assert.equal(validateOTPParams({ digits }).valid, false);
  },
);
const records = [
  {
    id: "totp",
    name: "RFC account",
    account: "synthetic@example.invalid",
    secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
    type: "TOTP",
    digits: 8,
    period: 30,
    algorithm: "SHA1",
  },
  {
    id: "hotp",
    name: "RFC HOTP",
    account: "Synthetic counter",
    secret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
    type: "HOTP",
    digits: 6,
    algorithm: "SHA1",
    counter: 0,
    hotpCounterNamespace: "journal-test",
  },
];
async function fixture(
  t,
  { fetch: customFetch, clipboard: customClipboard } = {},
) {
  const { createRuntimeFixture } = await import(
    pathToFileURL(resolve(hostRoot, "tests/helpers/theme-runtime.js")).href
  );
  let server = structuredClone(records);
  const copies = [],
    requests = [];
  const h = await createRuntimeFixture({
    accountDOM: false,
    clipboard: {
      writeText: async (value) => {
        copies.push(value);
        return customClipboard?.writeText(value);
      },
    },
    fetch: async (url, options = {}) => {
      requests.push({ url, options });
      if (customFetch) return customFetch(url, options);
      if (url === "/api/secrets/hotp/counter") {
        server = server.map((item) =>
          item.id === "hotp" ? { ...item, counter: item.counter + 1 } : item,
        );
        return Response.json({
          success: true,
          data: { secret: server.find((item) => item.id === "hotp") },
        });
      }
      if (url === "/api/secrets") return Response.json(server);
      return Response.json({});
    },
  });
  h.setClock(59000);
  const runtime = h.getThemeRuntime();
  h.replaceSecretRecords(server, { source: "server", accessVerified: true });
  await runtime.otp.refresh();
  const root = h.document.createElement("div");
  h.document.body.append(root);
  const app = mount({
    root,
    sdk: runtime.sdk,
    appearance: {
      settings: {},
    },
  });
  t.after(async () => {
    app.unmount();
    await h.dispose();
  });
  const click = (selector) => {
    const node = root.querySelector(selector);
    assert.ok(node, selector);
    node.click();
  };
  async function wait(predicate) {
    for (let n = 0; n < 100; n++) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.ok(predicate(), "Expected host state did not settle");
  }
  return { ...h, runtime, root, app, copies, requests, click, wait };
}

integration(
  "actual navigation groups are labelled as groups when singleton services merge into Other",
  async (t) => {
    const h = await fixture(t);
    h.replaceSecretRecords(
      records.map((account, index) => ({
        ...account,
        name: index ? "GitHub" : "Google",
      })),
      { source: "server", accessVerified: true },
    );
    await h.runtime.otp.refresh();
    const view = h.runtime.sdk.getSnapshot().library.view;
    assert.equal(view.total, 2);
    assert.equal(view.services.length, 1);
    assert.equal(
      h.root.querySelector(".journal-tally-services strong").textContent,
      "1",
    );
    assert.equal(
      h.root.querySelector(".journal-tally-services p").textContent,
      "Service groups",
    );
  },
);

integration(
  "actual HOTP pending clipboard preserves server confirmation without a second copy or reservation",
  async (t) => {
    let finish;
    const pending = new Promise((resolve) => {
      finish = resolve;
    });
    const h = await fixture(t, { clipboard: { writeText: () => pending } });
    h.click('[data-account="hotp"] [data-action="copy"]');
    const operation = () => h.runtime.sdk.getSnapshot().host.operations[0];
    await h.wait(() => operation()?.reservation === "confirmed");
    assert.equal(operation().clipboard, "pending");
    assert.equal(
      h.root.querySelector(".journal-operation-region").hidden,
      false,
    );
    h.runtime.sdk.view.setQuery("RFC account");
    assert.equal(
      h.root.querySelector(".journal-operation-region").hidden,
      false,
    );
    assert.equal(
      h.requests.filter((item) => item.url === "/api/secrets/hotp/counter")
        .length,
      1,
    );
    assert.equal(h.copies.length, 1);
    finish();
    await h.wait(() => operation()?.clipboard === "copied");
    assert.equal(
      h.requests.filter((item) => item.url === "/api/secrets/hotp/counter")
        .length,
      1,
    );
  },
);

integration(
  "actual HOTP reservation survives clipboard failure and remains visibly recoverable",
  async (t) => {
    const h = await fixture(t, {
      clipboard: {
        writeText: async () => {
          throw new Error("Clipboard denied in controlled test");
        },
      },
    });
    h.document.execCommand = () => false;
    h.click('[data-account="hotp"] [data-action="copy"]');
    const operation = () => h.runtime.sdk.getSnapshot().host.operations[0];
    await h.wait(() => operation()?.status === "settled");
    assert.equal(operation().reservation, "confirmed");
    assert.equal(operation().clipboard, "failed");
    assert.equal(operation().counterAdvanced, true);
    assert.equal(
      h.getPrivateRecords().find((account) => account.id === "hotp").counter,
      1,
    );
    assert.equal(
      h.root.querySelector(".journal-operation-region").hidden,
      false,
    );
    assert.equal(
      h.requests.filter((item) => item.url === "/api/secrets/hotp/counter")
        .length,
      1,
    );
    assert.equal(h.copies.length, 1);
  },
);

integration(
  "actual emitted SDK renders RFC TOTP and performs current/next copy without legacy account DOM",
  async (t) => {
    const h = await fixture(t);
    assert.ok(h.document.getElementById("secretsList") === null);
    assert.equal(
      h.root.querySelector('[data-account="totp"] .journal-otp-value')
        .textContent,
      "94287082",
    );
    h.click('[data-account="totp"] [data-action="copy"]');
    assert.deepEqual(h.copies, ["94287082"]);
    const next = h.runtime.sdk
      .getSnapshot()
      .library.accounts.find((item) => item.ref.id === "totp").otp.next.value;
    h.click('[data-account="totp"] [data-action="next"]');
    assert.deepEqual(h.copies, ["94287082", next]);
  },
);
integration(
  "the copy notice says whether the current or the next code was copied",
  async (t) => {
    const h = await fixture(t);
    const notice = h.root.querySelector(".journal-notice");
    const name = h.runtime.sdk
      .getSnapshot()
      .library.accounts.find((item) => item.ref.id === "totp").service.label;
    const said = (key) => h.runtime.sdk.i18n.t(key, { name });
    h.click('[data-account="totp"] [data-action="copy"]');
    await h.wait(() => !notice.hidden);
    assert.equal(notice.textContent, said("coreCopiedService"));
    h.click('[data-account="totp"] [data-action="next"]');
    await h.wait(() => notice.textContent === said("coreCopiedNextService"));
    assert.notEqual(said("coreCopiedService"), said("coreCopiedNextService"));
    assert.match(notice.textContent, new RegExp(name));
  },
);
integration(
  "actual emitted HOTP command reserves exactly once and publishes authoritative counter/code",
  async (t) => {
    const h = await fixture(t);
    h.click('[data-account="hotp"] [data-action="copy"]');
    assert.deepEqual(h.copies, ["755224"]);
    await h.wait(
      () =>
        h.getPrivateRecords().find((item) => item.id === "hotp").counter ===
          1 &&
        h.root.querySelector('[data-account="hotp"] .journal-otp-value')
          .textContent === "287082",
    );
    assert.equal(
      h.requests.filter((item) => item.url === "/api/secrets/hotp/counter")
        .length,
      1,
    );
    assert.equal(
      h.root.querySelector('[data-account="hotp"] .journal-expiry-label strong')
        .textContent,
      "1",
    );
  },
);
integration(
  "actual emitted URI/share-link and host add/edit entry points use real commands and dialogs",
  async (t) => {
    const h = await fixture(t);
    h.click('[data-account="hotp"] [data-action="uri"]');
    assert.match(h.copies[0], /^otpauth:\/\/hotp\//);
    assert.match(h.copies[0], /counter=0/);
    h.click('[data-account="totp"] [data-action="link"]');
    assert.match(h.copies[1], /\/otp\//);
    assert.match(h.copies[1], /digits=8/);
    h.click('[data-account="totp"] [data-action="edit"]');
    await h.wait(
      () => h.document.getElementById("secretName")?.value === "RFC account",
    );
    assert.equal(
      h.document.getElementById("secretService").value,
      "synthetic@example.invalid",
    );
  },
);
integration(
  "actual emitted HOTP partial success remains recoverable after a local counter conflict and failed read",
  async (t) => {
    let finishReservation;
    const reservation = new Promise((resolve) => {
      finishReservation = resolve;
    });
    let reconcileAvailable = false;
    let pendingRead;
    let finishRead;
    const changed = records.map((account) =>
      account.id === "hotp" ? { ...account, counter: 9 } : { ...account },
    );
    const h = await fixture(t, {
      fetch: async (url) => {
        if (url === "/api/secrets/hotp/counter") return reservation;
        if (url === "/api/secrets") {
          if (pendingRead) return pendingRead;
          return reconcileAvailable
            ? Response.json(changed)
            : Response.json(
                { error: "temporarily unavailable" },
                { status: 503 },
              );
        }
        return Response.json({});
      },
    });
    const operation = () => h.runtime.sdk.getSnapshot().host.operations[0];
    const countRequests = (url) =>
      h.requests.filter((request) => request.url === url).length;
    const panel = h.root.querySelector(".journal-operation-region");
    h.click('[data-account="hotp"] [data-action="copy"]');
    assert.deepEqual(h.copies, ["755224"]);
    assert.equal(countRequests("/api/secrets/hotp/counter"), 1);
    const session = h.runtime.sdk.getSnapshot().epochs.session;
    h.replaceSecretRecords(changed, { source: "server", accessVerified: true });
    finishReservation(
      Response.json({
        success: true,
        data: { secret: { ...records[1], counter: 1 } },
      }),
    );
    await h.wait(() => operation()?.status === "settled");
    await Promise.resolve();
    assert.equal(h.runtime.sdk.getSnapshot().epochs.session, session);
    assert.deepEqual(
      Object.fromEntries(
        [
          "status",
          "clipboard",
          "reservation",
          "localCommit",
          "reconciliation",
          "recovery",
        ].map((key) => [key, operation()[key]]),
      ),
      {
        status: "settled",
        clipboard: "copied",
        reservation: "confirmed",
        localCommit: "failed",
        reconciliation: "failed",
        recovery: "retry-reconcile",
      },
    );
    assert.equal(
      h.getPrivateRecords().find((account) => account.id === "hotp").counter,
      9,
    );
    assert.equal(countRequests("/api/secrets"), 1);
    assert.equal(panel.hidden, false);
    assert.equal(panel.querySelectorAll('[data-action="reconcile"]').length, 1);
    const failedText = h.runtime.sdk.i18n.t("coreHotpReconcileFailed");
    const clipboardText = h.runtime.sdk.i18n.t("coreHotpClipboardState", {
      state: h.runtime.sdk.i18n.t("coreHotpStateCopied"),
    });
    const reservationText = h.runtime.sdk.i18n.t("coreHotpReservationState", {
      state: h.runtime.sdk.i18n.t("coreHotpStateConfirmed"),
    });
    assert.ok(panel.textContent.includes(failedText));
    const notice = h.root.querySelector(".journal-notice");
    assert.ok(notice.textContent.includes(clipboardText));
    assert.ok(notice.textContent.includes(reservationText));
    assert.ok(notice.textContent.includes(failedText));
    assert.notEqual(notice.textContent, "Copied");

    h.runtime.sdk.view.setQuery("RFC account");
    assert.ok(
      h.root.querySelector('.journal-groups [data-account="hotp"]') === null,
    );
    assert.equal(panel.hidden, false);
    pendingRead = new Promise((resolve) => {
      finishRead = resolve;
    });
    h.click('.journal-operation-region [data-action="reconcile"]');
    await h.wait(() => countRequests("/api/secrets") === 2);
    assert.equal(operation().reconciliation, "running");
    assert.equal(
      panel.querySelector('[data-action="reconcile"]').disabled,
      true,
    );
    assert.equal(panel.hidden, false);
    finishRead(Response.json({ error: "still unavailable" }, { status: 503 }));
    pendingRead = null;
    await h.wait(
      () =>
        countRequests("/api/secrets") === 2 &&
        operation().reconciliation === "failed",
    );
    assert.equal(panel.hidden, false);
    assert.equal(
      panel.querySelector('[data-action="reconcile"]').disabled,
      false,
    );
    assert.equal(countRequests("/api/secrets/hotp/counter"), 1);
    assert.deepEqual(h.copies, ["755224"]);

    reconcileAvailable = true;
    h.click('.journal-operation-region [data-action="reconcile"]');
    await h.wait(() => operation().reconciliation === "succeeded");
    assert.equal(operation().recovery, "reconciled");
    assert.equal(operation().localCommit, "failed");
    assert.equal(panel.hidden, true);
    assert.equal(countRequests("/api/secrets"), 3);
    assert.equal(countRequests("/api/secrets/hotp/counter"), 1);
    assert.deepEqual(h.copies, ["755224"]);
  },
);
integration(
  "actual emitted unknown HOTP reservation stays explicit after successful reconciliation",
  async (t) => {
    const advanced = records.map((account) =>
      account.id === "hotp" ? { ...account, counter: 1 } : { ...account },
    );
    const h = await fixture(t, {
      fetch: async (url) =>
        url === "/api/secrets/hotp/counter"
          ? Response.json({ error: "reservation unconfirmed" }, { status: 503 })
          : Response.json(url === "/api/secrets" ? advanced : {}),
    });
    h.click('[data-account="hotp"] [data-action="copy"]');
    const operation = () => h.runtime.sdk.getSnapshot().host.operations[0];
    await h.wait(() => operation()?.status === "settled");
    assert.equal(operation().reservation, "unknown");
    assert.equal(operation().reconciliation, "succeeded");
    const panel = h.root.querySelector(".journal-operation-region");
    assert.equal(panel.hidden, false);
    h.click('.journal-operation-region [data-action="reconcile"]');
    const unknown = h.runtime.sdk.i18n.t("coreHotpReservationState", {
      state: h.runtime.sdk.i18n.t("coreHotpStateUnknown"),
    });
    await h.wait(
      () =>
        operation().reconciliation === "succeeded" &&
        h.requests.filter((request) => request.url === "/api/secrets")
          .length === 2,
    );
    await Promise.resolve();
    assert.equal(panel.hidden, false);
    assert.ok(
      h.root.querySelector(".journal-notice").textContent.includes(unknown),
    );
    assert.notEqual(
      h.root.querySelector(".journal-notice").textContent,
      "Done",
    );
    assert.equal(
      h.requests.filter(
        (request) => request.url === "/api/secrets/hotp/counter",
      ).length,
      1,
    );
    assert.deepEqual(h.copies, ["755224"]);
  },
);
integration(
  "actual emitted language/preferences/view contract localizes user actions and excludes state-only menu entries in all 15 languages",
  async (t) => {
    const h = await fixture(t);
    for (const language of [
      "zh-CN",
      "zh-TW",
      "en",
      "ja",
      "ko",
      "de",
      "fr",
      "es",
      "pt-BR",
      "it",
      "ru",
      "tr",
      "id",
      "vi",
      "th",
    ]) {
      await h.runtime.sdk.preferences.set({ language });
      assert.equal(h.root.querySelector(".journal-theme").lang, language);
      for (const descriptor of h.runtime.sdk.host
        .listActions()
        .filter((item) => !item.requires)) {
        const snapshot = h.runtime.sdk.getSnapshot();
        // Safe mode is offered by the host's error bar, never by the menu.
        const stateOnly = [
          "hidden-accounts",
          "offline-queue",
          "offline-queue-status-retry",
          "recovery",
        ].includes(descriptor.actionId);
        const unavailableSession =
          (descriptor.actionId === "login" &&
            snapshot.session.state !== "logged-out") ||
          (descriptor.actionId === "logout" &&
            !["authenticated", "unconfirmed"].includes(snapshot.session.state));
        const unavailableInstall =
          descriptor.actionId === "pwa-install" &&
          !(snapshot.host.installAvailable === true && descriptor.enabled);
        if (stateOnly || unavailableSession || unavailableInstall) {
          assert.ok(
            h.root.querySelector(
              `.journal-feature[data-value="${descriptor.actionId}"]`,
            ) === null,
            language + ": contextual action is not a permanent menu item",
          );
          continue;
        }
        const toolIds = [
          "tool:qr-decode",
          "tool:qr-generate",
          "tool:base32",
          "tool:timestamp",
          "tool:key-check",
          "tool:key-generate",
        ];
        const syncIds = [
          "sync-provider:webdav",
          "sync-provider:s3",
          "sync-provider:onedrive",
          "sync-provider:gdrive",
        ];
        const all = h.runtime.sdk.host.listActions();
        const actionId =
          toolIds.includes(descriptor.actionId) &&
          all.find((item) => item.actionId === "tools")?.enabled
            ? "tools"
            : syncIds.includes(descriptor.actionId) &&
                all.find((item) => item.actionId === "settings:sync")?.enabled
              ? "settings:sync"
              : descriptor.actionId;
        const button = h.root.querySelector(
          `[data-action="host"][data-value="${actionId}"]`,
        );
        assert.ok(button, descriptor.actionId);
        assert.ok(
          !button.textContent.includes(descriptor.labelKey),
          language + ": " + descriptor.labelKey,
        );
        if (descriptor.actionId === "quick-otp") {
          assert.equal(
            button.querySelector("span")?.textContent,
            h.runtime.sdk.i18n.t("quickOtpTitle"),
          );
        }
      }
    }
    h.runtime.sdk.view.setMode("flat");
    h.runtime.sdk.view.setSort({ flatSort: "name-desc" });
    assert.equal(h.root.querySelector('[data-setting="mode"]').value, "flat");
    assert.equal(
      h.root.querySelector('[data-setting="sort"]').value,
      "name-desc",
    );
  },
);
