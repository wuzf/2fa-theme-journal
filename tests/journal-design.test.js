import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Window } from "happy-dom";
import { mount } from "../src/theme.js";
import { theme } from "../theme.config.js";
import { languages, localText } from "../src/i18n.js";
import { createSyntheticSdk } from "../dev/synthetic-sdk.js";

async function fixture(t, settings = {}, { css = false, width = 1440 } = {}) {
  const window = new Window({ url: "https://journal.test/" });
  window.happyDOM.setWindowSize({ width, height: 1000 });
  const root = window.document.createElement("div");
  window.document.body.append(root);
  if (css) {
    const style = window.document.createElement("style");
    style.textContent = (
      await Promise.all(
        theme.styles.map((path) =>
          readFile(new URL("../" + path, import.meta.url), "utf8"),
        ),
      )
    ).join("\n");
    window.document.head.append(style);
  }
  const mock = createSyntheticSdk();
  let publish;
  const subscribe = mock.sdk.subscribe;
  mock.sdk.subscribe = (listener) => {
    publish = listener;
    return subscribe(listener);
  };
  const app = mount({
    root,
    sdk: mock.sdk,
    appearance: { settings },
  });
  t.after(async () => {
    app.unmount();
    await window.happyDOM.abort();
  });
  return { window, root, mock, app, publish: (next) => publish(next) };
}

test("notebook keeps compact authoritative counts and unique controls across mounts", async (t) => {
  const h = await fixture(t);
  assert.equal(
    h.root.querySelector(".journal-workbook").parentElement.className,
    "journal-theme",
  );
  assert.equal(h.root.querySelectorAll(".journal-tally").length, 2);
  assert.equal(
    h.root.querySelector(".journal-overview-count").textContent,
    String(h.mock.state.library.view.total),
  );
  assert.equal(
    h.root.querySelector(".journal-tally-services strong").textContent,
    String(h.mock.state.library.view.services.length),
  );
  assert.equal(
    h.root.querySelector(".journal-tally-services p").textContent,
    "Service groups",
  );
  assert.ok(
    h.root.querySelector("svg") === null,
    "no decorative hero before the accounts",
  );
  const firstPanel = h.root.querySelector(".journal-toolbar-fields");
  assert.equal(
    h.root
      .querySelector(".journal-options-summary")
      .getAttribute("aria-controls"),
    firstPanel.id,
  );
  const secondRoot = h.window.document.createElement("div");
  h.window.document.body.append(secondRoot);
  const second = mount({ root: secondRoot, sdk: h.mock.sdk, appearance: {} });
  assert.notEqual(
    secondRoot.querySelector(".journal-toolbar-fields").id,
    firstPanel.id,
  );
  second.unmount();
  assert.ok(h.root.querySelector(".journal-toolbar-fields") === firstPanel);
});

for (const width of [320, 1440]) {
  test(`overview caption stays hidden at ${width}px while both authoritative counters remain visible`, async (t) => {
    const h = await fixture(t, {}, { css: true, width });
    const overview = h.root.querySelector(".journal-overview");
    const caption = h.root.querySelector(".journal-overview-caption");
    const labels = [
      h.root.querySelector(
        ".journal-tally-accounts > p:not(.journal-overview-caption)",
      ),
      h.root.querySelector(".journal-tally-services > p"),
    ];
    const counts = [...overview.querySelectorAll(".journal-overview-count")];
    const expected = [
      String(h.mock.state.library.view.total),
      String(h.mock.state.library.view.services.length),
    ];
    function assertVisibleCounters() {
      assert.equal(overview.hidden, false);
      assert.notEqual(h.window.getComputedStyle(overview).display, "none");
      assert.equal(h.window.getComputedStyle(caption).display, "none");
      assert.deepEqual(
        labels.map((label) => label.textContent),
        ["Accounts", "Service groups"],
      );
      assert.deepEqual(
        counts.map((count) => count.textContent),
        expected,
      );
      for (const node of [...labels, ...counts])
        assert.notEqual(h.window.getComputedStyle(node).display, "none");
    }
    assertVisibleCounters();
    h.app.update({ settings: { showOverview: false } });
    assert.equal(overview.hidden, true);
    assert.equal(h.window.getComputedStyle(overview).display, "none");
    assert.deepEqual(
      counts.map((count) => count.textContent),
      expected,
    );
    h.app.update({ settings: { showOverview: true } });
    assertVisibleCounters();
  });
}

test("all six settings have observable effects without resetting business view or focused account DOM", async (t) => {
  const h = await fixture(t);
  assert.deepEqual(
    theme.settings.map((field) => field.key).sort(),
    [
      "density",
      "showOverview",
      "handwriting",
      "stampInk",
      "pageRuling",
      "paperDecorations",
    ].sort(),
  );
  const surface = h.root.firstElementChild;
  const card = h.root.querySelector("[data-account]");
  h.mock.sdk.view.setQuery("Google");
  const search = h.root.querySelector('input[type="search"]');
  search.focus();
  h.app.update({
    settings: {
      density: "compact",
      showOverview: false,
      handwriting: false,
      stampInk: "walnut",
      pageRuling: "blank",
      paperDecorations: false,
    },
  });
  assert.equal(surface.dataset.density, "compact");
  assert.equal(surface.dataset.handwriting, "false");
  assert.equal(surface.dataset.stampInk, "walnut");
  assert.equal(surface.dataset.pageRuling, "blank");
  assert.equal(surface.dataset.paperDecorations, "false");
  assert.equal(h.root.querySelector(".journal-overview").hidden, true);
  assert.ok(h.root.querySelector("[data-account]") === card);
  assert.equal(h.mock.state.library.view.query, "Google");
  assert.ok(h.window.document.activeElement === search);
  assert.equal(h.root.querySelector(".journal-brand-name").textContent, "2FA");
  h.app.update({ settings: {} });
  assert.equal(surface.dataset.stampInk, "postmark");
  assert.equal(surface.dataset.handwriting, "true");
  assert.equal(surface.dataset.pageRuling, "dots");
  assert.equal(surface.dataset.paperDecorations, "true");
  assert.equal(
    h.root.querySelector(".journal-overview").hidden,
    true,
    "a filtered result replaces the general summary",
  );
  h.mock.sdk.view.setQuery("");
  assert.equal(h.root.querySelector(".journal-overview").hidden, false);
});

test("only available runtime updates and incomplete offline status appear; safe mode stays out of the menu", async (t) => {
  const h = await fixture(t);
  for (const value of [undefined, null, false, true]) {
    h.mock.state.host.updateAvailable = value;
    h.mock.state.host.offlineReady = value;
    h.mock.emit();
    h.root.querySelector('[data-action="route"][data-value="more"]').click();
    assert.ok(h.root.querySelector(".journal-runtime-status") === null);
    const controls = h.root.querySelector(
      '.journal-management-group[data-group="application"]',
    );
    controls.open = true;
    controls.dispatchEvent(new h.window.Event("toggle"));
    assert.ok(controls.querySelector('[data-action="reload"]') === null);
    const update = h.root.querySelector(
      '.journal-states [data-action="reload"]',
    );
    assert.equal(Boolean(update), value === true);
    update?.click();
    assert.equal(
      h.root
        .querySelector(".journal-states")
        .textContent.includes("Offline resources"),
      value === false,
    );
    // Safe mode is offered by the host's error bar, not the menu.
    assert.ok(controls.querySelector('[data-value="recovery"]') === null);
  }
  assert.equal(
    h.mock.calls.filter((call) => call.method === "lifecycle.requestReload")
      .length,
    1,
  );
  assert.equal(
    h.mock.calls.filter(
      (call) =>
        call.method === "host.open" && call.value.request.kind === "recovery",
    ).length,
    0,
  );
});

test("loading or unverified library never turns unknown counts into zero or a fake empty library", async (t) => {
  const h = await fixture(t);
  const snapshot = structuredClone(h.mock.sdk.getSnapshot());
  snapshot.library.state = "loading";
  snapshot.library.view.total = null;
  snapshot.library.view.found = null;
  // Derivation belongs to the host. Publish an explicitly unknown public projection.
  h.publish(snapshot);
  assert.equal(
    h.root.querySelector(".journal-overview-count").textContent,
    "—",
  );
  assert.equal(
    h.root.querySelector(".journal-section-description").textContent,
    "Unknown",
  );
  assert.notEqual(
    h.root.querySelector(".journal-empty-state h3").textContent,
    "No accounts yet",
  );
  h.mock.state.session.state = "logged-out";
  h.mock.emit();
  assert.equal(
    h.root.querySelector(".journal-overview-count").textContent,
    "—",
  );
});

test("notebook vocabulary exists in all fifteen languages", () => {
  for (const [locale] of languages.filter(([key]) => key !== "auto")) {
    for (const key of ["services", "notebook", "offlineResources"])
      assert.ok(localText(locale, key));
  }
  assert.equal(localText("zh-CN", "services"), "服务分组");
});

test("real stylesheet creates paper structure, keeps content upright and raises the expanded account", async (t) => {
  const h = await fixture(t, {}, { css: true });
  const card = h.root.querySelector(".journal-card");
  const computed = () => h.window.getComputedStyle(card);
  assert.equal(computed().position, "relative");
  assert.ok(["none", ""].includes(computed().transform));
  // Several groups flow down two page columns, so each group lists one entry per line.
  assert.equal(
    h.window.getComputedStyle(h.root.querySelector(".journal-account-grid"))
      .gridTemplateColumns,
    "minmax(0, 1fr)",
  );

  card.querySelector('[data-action="menu"]').click();
  assert.equal(card.dataset.menuOpen, "true");
  assert.equal(computed().zIndex, "30");
  assert.equal(card.querySelector(".journal-menu").hidden, false);
  const external = h.window.document.createElement("button");
  external.className = "journal-button";
  h.window.document.body.append(external);
  assert.notEqual(h.window.getComputedStyle(external).minHeight, "44px");
  assert.equal(
    h.window.getComputedStyle(card.querySelector('[data-action="menu"]'))
      .minHeight,
    "44px",
  );
  h.app.update({ settings: { showOverview: false } });
  assert.equal(
    h.window.getComputedStyle(h.root.querySelector(".journal-overview"))
      .display,
    "none",
  );
});

test("font aliases and global CSS definitions stay in the journal namespace", async () => {
  const window = new Window();
  const sources = await Promise.all(
    theme.styles.map((path) =>
      readFile(new URL("../" + path, import.meta.url), "utf8"),
    ),
  );
  const sheet = new window.CSSStyleSheet();
  sheet.replaceSync(sources.join("\n"));
  let fonts = 0,
    selectors = 0;
  function inspect(rules) {
    for (const rule of rules) {
      if (rule.selectorText) {
        assert.ok(
          rule.selectorText.startsWith(".journal-theme"),
          rule.selectorText,
        );
        selectors++;
      }
      if (rule.constructor.name === "CSSFontFaceRule") {
        assert.match(rule.style.getPropertyValue("font-family"), /^"?journal-/);
        fonts++;
      }
      if (rule.constructor.name === "CSSKeyframesRule")
        assert.match(rule.name, /^journal-/);
      if (rule.cssRules) inspect(rule.cssRules);
    }
  }
  inspect(sheet.cssRules);
  assert.equal(fonts, 36);
  assert.ok(selectors > 100);
  assert.ok(!sources.join("\n").includes("data:image"));
  await window.happyDOM.abort();
});

test("mobile controls disclose view options without hiding search or resetting their SDK state", async (t) => {
  const h = await fixture(t, {}, { css: true, width: 390 });
  const details = h.root.querySelector(".journal-view-options");
  assert.equal(details.open, false);
  assert.equal(
    h.window.getComputedStyle(h.root.querySelector(".journal-options-summary"))
      .minHeight,
    "44px",
  );
  const service = h.root.querySelector('[data-setting="service"]');
  assert.equal(service.tagName, "SELECT");
  assert.equal(h.window.getComputedStyle(service).minHeight, "44px");
  assert.ok(h.root.querySelector(".journal-filter-bar") === null);
  details.open = true;
  const mode = h.root.querySelector('[data-setting="mode"]');
  mode.value = "flat";
  mode.dispatchEvent(new h.window.Event("change", { bubbles: true }));
  assert.equal(h.mock.state.library.view.mode, "flat");
  assert.equal(details.open, true);
  h.window.happyDOM.setWindowSize({ width: 1440, height: 1000 });
  assert.equal(details.open, true);
});

test("compact density remains smaller than comfortable without reducing action hit areas", async (t) => {
  const h = await fixture(t, {}, { css: true, width: 390 });
  const card = h.root.querySelector(".journal-card");
  const comfortable = parseFloat(h.window.getComputedStyle(card).paddingTop);
  h.app.update({ settings: { density: "compact" } });
  assert.ok(
    parseFloat(h.window.getComputedStyle(card).paddingTop) < comfortable,
  );
  for (const selector of [
    '[data-action="copy"]',
    '[data-action="next"]',
    '[data-action="menu"]',
  ])
    assert.ok(
      parseFloat(
        h.window.getComputedStyle(card.querySelector(selector)).minHeight,
      ) >= 44,
    );
});

test("view disclosure remains user controlled across sizes and closes by keyboard, focus and outside pointer", async (t) => {
  const h = await fixture(t, {}, { css: true, width: 1440 });
  const panel = h.root.querySelector(".journal-view-options");
  const summary = h.root.querySelector(".journal-options-summary");
  const select = h.root.querySelector('[data-setting="mode"]');
  assert.equal(panel.open, false);
  panel.open = true;
  panel.dispatchEvent(new h.window.Event("toggle"));
  assert.equal(summary.getAttribute("aria-expanded"), "true");
  select.focus();
  for (let i = 0; i < 20; i++) h.mock.emit();
  assert.ok(h.window.document.activeElement === select);
  assert.equal(panel.open, true);
  h.window.happyDOM.setWindowSize({ width: 390, height: 844 });
  assert.equal(
    panel.open,
    true,
    "resizing must not reset the user's disclosure",
  );
  select.dispatchEvent(
    new h.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
  );
  assert.equal(panel.open, false);
  assert.ok(h.window.document.activeElement === summary);
  panel.open = true;
  h.root.querySelector('input[type="search"]').focus();
  assert.equal(panel.open, false);
  panel.open = true;
  h.window.document.body.dispatchEvent(
    new h.window.Event("pointerdown", { bubbles: true }),
  );
  assert.equal(panel.open, false);
  h.app.unmount();
  panel.open = true;
  h.window.document.body.dispatchEvent(
    new h.window.Event("pointerdown", { bubbles: true }),
  );
  assert.equal(panel.open, true, "unmount must detach document handlers");
});

async function stylesheetRules(window) {
  const rules = [];
  for (const path of theme.styles) {
    const sheet = new window.CSSStyleSheet();
    sheet.replaceSync(
      await readFile(new URL("../" + path, import.meta.url), "utf8"),
    );
    for (const rule of sheet.cssRules)
      if (rule.selectorText !== undefined) rules.push(rule);
  }
  return rules;
}

function declarations(rules, element) {
  return rules
    .filter((rule) => element.matches(rule.selectorText))
    .map((rule) => rule.style.cssText)
    .join(";");
}

test("TOTP cards render no metadata badge and HOTP cards show only HOTP", async (t) => {
  const h = await fixture(t);
  const rules = await stylesheetRules(h.window);
  const totp = h.root.querySelector('.journal-card[data-type="TOTP"]');
  const hotp = h.root.querySelector('.journal-card[data-type="HOTP"]');
  assert.ok(totp.querySelector(".journal-badge") === null);
  const label = totp.querySelector(".journal-otp-label > span:first-child");
  assert.ok(label.classList.contains("journal-sr-only"));
  const css = declarations(rules, label);
  assert.match(css, /position:\s*absolute/);
  assert.match(css, /clip-path:\s*inset\(50%\)/);
  assert.match(css, /width:\s*1px/);
  assert.match(css, /height:\s*1px/);
  const copy = totp.querySelector(".journal-copy-code");
  // Screen readers hear neither the TOTP type nor its period, digits or algorithm.
  const spoken = [totp, ...totp.querySelectorAll("*")]
    .flatMap((node) =>
      ["aria-label", "aria-description", "title"].map(
        (name) => node.getAttribute(name) || "",
      ),
    )
    .join(" | ");
  assert.doesNotMatch(spoken, /TOTP|SHA|\b6\b|\b30\s*(s|sec|秒)/i);
  assert.ok(copy.hasAttribute("aria-description") === false);
  const hotpBadge = hotp.querySelector(".journal-badge");
  assert.ok(hotpBadge !== null);
  assert.ok(hotpBadge.textContent === "HOTP");
  assert.ok(hotpBadge.classList.contains("journal-sr-only") === false);
  assert.doesNotMatch(declarations(rules, hotpBadge), /clip-path/);
  const hotpCopy = hotp.querySelector(".journal-copy-code");
  assert.doesNotMatch(hotpCopy.getAttribute("aria-description"), /SHA|\b6\b/);
  // HOTP keeps its type and counter for screen readers.
  const account = h.mock.state.library.accounts.find(
    (item) => item.ref.id === "hotp",
  );
  account.counter = 42;
  h.mock.emit();
  assert.match(hotpCopy.getAttribute("aria-description"), /HOTP.*Counter.*42/);
  // Changing the type of an account adds or removes the badge in place.
  account.type = "TOTP";
  h.mock.emit();
  const changed = h.root.querySelector(
    '.journal-card[data-type="TOTP"] .journal-badge',
  );
  assert.ok(changed === null);
  assert.ok(h.root.querySelector(".journal-badge") === null);
  assert.ok(hotpCopy.hasAttribute("aria-description") === false);
  account.type = "HOTP";
  h.mock.emit();
  const restored = h.root.querySelectorAll(".journal-badge");
  assert.ok(restored.length === 1);
  assert.ok(restored[0].textContent === "HOTP");
});

test("service headings carry the highlighter on the text so wrapped names keep it on every line", async (t) => {
  const h = await fixture(t);
  const group = h.mock.state.library.accounts.find(
    (account) => account.ref.id === "long",
  ).service.label;
  const title = [...h.root.querySelectorAll("h3.journal-group-title")].find(
    (node) => node.textContent === group,
  );
  assert.ok(title, "the long service heading is rendered");
  const label = title.querySelector(".journal-group-label");
  assert.ok(label && label.parentElement === title);
  assert.equal(label.textContent, group);
  assert.equal(title.childNodes.length, 1);
  const css = (
    await Promise.all(
      theme.styles.map((path) =>
        readFile(new URL("../" + path, import.meta.url), "utf8"),
      ),
    )
  ).join("\n");
  const block = css.match(
    /\.journal-theme \.journal-group-label \{([^}]*)\}/,
  )?.[1];
  assert.ok(block, "the label has its own highlighter rule");
  assert.match(block, /background:\s*linear-gradient/);
  assert.match(block, /(^|[^-])box-decoration-break:\s*clone/);
  assert.match(block, /-webkit-box-decoration-break:\s*clone/);
  const index = css.match(/\.journal-theme \.journal-index-list \{([^}]*)\}/);
  assert.match(
    index[1],
    /grid-template-columns:\s*minmax\(0, 1fr\)/,
    "long index names shrink to the page instead of widening the column",
  );
  h.mock.state.library.view.query = "zzz-no-match";
  h.mock.emit();
  h.mock.state.library.view.query = "";
  h.mock.emit();
  const again = [...h.root.querySelectorAll("h3.journal-group-title")].find(
    (node) => node.textContent === group,
  );
  assert.ok(
    again && again.querySelectorAll(".journal-group-label").length === 1,
  );
});

test("dark ink stays warm and the all-services tab is highlighted, not struck through", async (t) => {
  const css = (
    await Promise.all(
      theme.styles.map((path) =>
        readFile(new URL("../" + path, import.meta.url), "utf8"),
      ),
    )
  ).join("\n");
  const dark = css.match(
    /\.journal-theme\[data-color-scheme="dark"\] \{([^}]*)\}/,
  )?.[1];
  assert.ok(dark, "the dark palette block exists");
  const token = (name) =>
    dark.match(new RegExp(`--journal-${name}:\\s*(#[0-9a-f]{6})`))?.[1];
  const hex = (value) =>
    [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
  // Postmark: a vermilion whose blue stays well below its green, so the
  // lightened red does not turn pink.
  const [red, green, blue] = hex(token("accent"));
  assert.ok(red > green && green > blue, token("accent"));
  assert.ok(green - blue >= 40, token("accent"));
  // Pine: a warm sage (red above blue), not a cool mint.
  const [pineRed, , pineBlue] = hex(token("pine"));
  assert.ok(pineRed > pineBlue, token("pine"));
  // The all-services tab has no washi tint: its highlight uses the heading
  // highlighter instead of the rule colour.
  const all = css.match(
    /\.journal-index-tab\[data-tone="0"\]\[aria-pressed="true"\] \{([^}]*)\}/,
  )?.[1];
  assert.ok(all);
  assert.match(all, /var\(--journal-note\)/);
  assert.doesNotMatch(all, /--journal-rule/);
  const h = await fixture(t);
  const pressed = h.root.querySelector(
    '.journal-index-tab[aria-pressed="true"]',
  );
  assert.equal(pressed.dataset.tone, "0");
});
