import { test } from "node:test";
import assert from "node:assert/strict";
import { Window } from "happy-dom";
import { mount } from "../src/theme.js";
import { createSyntheticSdk } from "../dev/synthetic-sdk.js";

// The other themes open the settings with the colour scheme and close them
// with About, after the theme settings; the host decides the order between.
test("the settings start with the colour scheme and end with About", async (t) => {
  const window = new Window({ url: "https://journal.test/" });
  const root = window.document.createElement("div");
  window.document.body.append(root);
  const mock = createSyntheticSdk();
  mock.emit();
  const app = mount({ root, sdk: mock.sdk, appearance: { settings: {} } });
  t.after(async () => {
    app.unmount();
    await window.happyDOM.abort();
  });
  const scheme = root.querySelector('[data-action="scheme"]');
  const items = [...scheme.parentElement.children];
  assert.equal(items[0], scheme);
  assert.deepEqual(
    items.slice(1).map((node) => node.dataset.value),
    [
      "settings:security",
      "settings:sync",
      "settings:preferences",
      "settings:custom-code",
      "appearance",
      "settings:about",
    ],
  );
});
