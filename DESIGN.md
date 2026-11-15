# Journal — kraft-covered travel journal

The subject is an authenticator: services, account identities and precise verification codes. Journal lays them out like entries in a travel journal: a kraft-paper cover, cream pages with a dot grid, deep brown and pine-green ink, washi tape on the edges and a postmark-red stamp around every current code. The first screen still prioritizes finding and copying a code.

## Visual system

Light: kraft cover `#c9a57a` with a faint crossing fibre hatch, index page `#f7f0e1` and entry page `#fdf8ec` dotted with `#9c805f` at 20px, brown ink `#38271b`, faded ink `#5f4a3a`, pencil `#7c6858`, rules `#b49c7e`, pine `#2d5b45` and postmark red `#a6322b`. Dark: cover `#231a13`, pages `#2f251d` and `#3a2e24`, pale ink `#f3e8d6`, faded `#cdbca6`, warm sage pine `#b3c99a` and vermilion postmark `#f29b6a` (lightened red would read as pink, and a cool mint would clash with the brown paper). Pine green and walnut brown (`#6b4224`, dark `#e2bd96`) are the alternative stamp inks. Ochre `#85570f` marks warnings and expiring timers; alert crimson `#93203d` marks destructive actions. Five washi tints (mustard, sage, sky, coral, lilac) colour the index tape.

Corners are rounded like a bound journal: the spread has 14px outer corners and 6px at the spine, menus and panels 10px, controls are cut almost square (3px). Lines are thin dotted or double rules rather than heavy strokes. Primary controls look stamped: an accent border with a second thin ring inside it. Shadows are soft and fall below the page; the spread also shows the edge of the page beneath it, offset down and to the right.

```text
postmark · brand                                   washi-tape Manage
index page                         | entry page
  Accounts, tallies                |   highlighted service heading
  search line, View disclosure     |   entry: mark · name · account · menu
  washi index tabs on the edge     |          [date stamp: current code]  next ›  tape-roll timer
                                   |  elastic band
host-owned workflows and status, then license links
```

Each entry has a dashed square service mark, the account name and address, the current code inside a rounded date stamp (the copy action), the next code as a pencilled aside, and a ring timer drawn as a roll of tape that empties around a paper core. Service headings are underlined by a highlighter band. Index entries carry a strip of washi tape folded over the page edge; the selected one is longer and its line is highlighted. An elastic band holds the spread on the right. Labels never rotate; only the stamp frame and the Manage tape are tilted slightly, and hovering straightens the tape. TOTP entries carry no type, digit or algorithm label; HOTP entries show a plain HOTP badge, and unresolved outcomes remain explicit. Copy targets stay at least 44px and long identities wrap without forced heights.

Below 1024px the spread closes to one page and the index becomes a row of washi tabs along its top edge; the band is removed. Wide desks flow several service groups down two dotted columns of the entry page.

## Configuration and constraints

`density`, `showOverview`, `handwriting`, `stampInk` (`postmark`, `pine`, `walnut`), `pageRuling` (`dots`, `blank`) and `paperDecorations` (washi tape, band and tilts) are actual appearance settings. Hiding the overview cannot hide HOTP operations, pending changes or errors. Patrick Hand (Latin) and Long Cang (Chinese) are local, optional handwriting fonts; account identifiers use the system stack and OTP digits remain monospace.

Manage is a single journal page with four single-open groups: accounts/data, tools, settings, app/recovery. Known tools and providers are aggregated only while their exact host parent entry is usable; otherwise their individual entries and reasons stay available. Preferences has one host-owned form. Its old route stays a manual entry page with a return path and cannot open a dialog during rendering.

Reduced motion removes transitions; forced colors replace paper, tape and stamps with system colors. The optional host appearance capability and `public-appearance.json` use the same pure palette resolver; see [docs/HOST_APPEARANCE.md](docs/HOST_APPEARANCE.md).
