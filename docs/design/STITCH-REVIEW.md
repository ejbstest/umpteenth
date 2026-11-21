# Issues found when the same design was generated in Google Stitch (2026-11-21)

The Claude canvas design (`Main.dc.html`, `ShareCard.dc.html`) is the reference. Stitch reproduced it closely, but these problems showed up. Don't repeat them.

1. **Tabs and some buttons were 36 px tall.** The minimum is 44 px.
2. **The parsing progress bar had no accessible name** (axe: `aria-progressbar-name`).
3. **Share cards printed a domain the owner didn't control.** The card prints the product's own domain, `umpteenth.app`, and the share screen lets you change it.
4. **The Signature was too sparse,** with visible gaps between lines, so it lost its barcode-like density. Lines need gaps of at most 1px, with friction lines at 2px.
5. **Month labels were spread evenly** rather than placed by date, which made the gap between Oct and Nov look wrong.
6. **The mobile Signature was cut off at June with no scroll hint.** Add an edge fade and a "Scroll to see all months" hint.
7. **The mobile tabs were clipped to three, and only three of the five rules showed.** Show all five, stacked, and make the tabs scroll horizontally with an edge fade.
8. **Atkinson Hyperlegible Next shows slashed zeros** ("2026", "101"), which reads like code next to the serif. Check for a non-slashed alternate (VERIFY).

What Stitch did well, and is worth keeping:

- a hairline under the header
- pattern rows ordered as sparkline, then a right-aligned count
- a `design.md` of tokens that maps cleanly to Tailwind
