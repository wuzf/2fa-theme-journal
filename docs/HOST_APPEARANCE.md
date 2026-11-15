# Journal host appearance

The optional API 1 capability `sdk.host.setAppearance(tokens)` gives official dialogs and notifications colors, fonts, borders, rounded corners and shadows from Journal. The host continues to own form markup, validation, focus, keyboard handling and saving.

- Light/dark mode follows `preferences.resolvedTheme`; `stampInk` and `handwriting` follow the current theme settings. No extra settings are introduced.
- The local palette in `src/hostAppearance.js` mirrors `src/styles/tokens.css`. Behavior tests compare the emitted colors with actual styles for both schemes and every stamp ink/font combination, then pass them through the real host validator.
- The mapping is a complete replacement containing only allowed hexadecimal colors, numeric geometry, structured shadows and already bundled/system font names. Dialogs get the journal's rounded page corners (10px) and square-cut controls (3px).
- A signature of scheme, stamp ink and handwriting prevents account/OTP publications, unrelated branding or layout changes from repeating the call. No computed-style or layout reads are required to synchronize.
- New hosts stage the values until the mounted theme is ready. Unmount/abort requests a reset with `null`; host scope disposal remains authoritative, including when a stale owner attempts a late call.
- Older SDKs without the method keep working with official default dialogs. This is an optional visual enhancement, not a new manifest/API requirement or a business-save command.

The synthetic development SDK records `host.setAppearance` and its current value, including clearing to `null`. It does not simulate real host dialogs or their business outcomes. Preview appearance remains local to its iframe; it cannot change the parent's dialogs.

## Readable accents and viewport feedback

Host accent colors are also used for link/tab text. Every stamp ink (postmark red, pine green, walnut brown) is dark enough in light mode and light enough in dark mode to reach at least 4.5:1 on the surface, subtle and selected backgrounds, and between primary-button text and its accent fill; regression tests check all six combinations.

Theme-owned operation feedback is a fixed, noninteractive status card that never moves focus or scroll. Success/info expires after 4 seconds; errors, rejected commands and partial HOTP outcomes expire after 8 seconds while preserving exact clipboard/reservation facts. Persistent HOTP recovery rows remain independent of that timer.

Every new message replaces and renews the previous timer. Explicit clearing, route changes, session invalidation, abort and unmount invalidate late command notices. Message sequencing prevents an old timeout hiding newer feedback. The notice is an atomic polite status region and never announces the OTP itself.

## Public static appearance

The build emits `public-appearance.json` from the same pure resolver and the font-face declarations in `src/styles/fonts.css`: light and dark tokens, `stampInk` and `handwriting` variants, and 36 local faces in two families (three Patrick Hand subsets and 33 Long Cang slices, each with its unicode range; 33,438 bytes of ranges; the packaged, indented file is 42,822 bytes, under the 128 KiB budget). New hosts validate it and apply it to public pages without running the theme entry; with handwriting off the projection references only system fonts. Old hosts treat it as an ordinary file. The production importer and `resolvePublicAppearance` checks in `tests/public-appearance.test.js` require the projection to equal the runtime palette for every combination.
