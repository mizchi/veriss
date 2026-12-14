# styled-components page checked in Playwright

A one-page React app styled with styled-components, built for production: styled-components then inserts its rules
through the CSSOM (`insertRule`) and the `<style>` element's text stays empty, so a snapshot of stylesheet text sees
no rules. `check.mjs` bundles it with esbuild, serves it, opens it in Chromium, waits for React to render, and checks it
with [`veriss-playwright`](../../packages/playwright-adapter/README.md)'s `checkPage` (text measured with Roboto standing
in for `system-ui`).

```sh
pnpm install                       # at the repository root
cd examples/styled-components-app
node check.mjs                     # exit 0 only when verified
node check.mjs --snapshot page.json   # also write {html, css} for tools/blocker-weights.mjs
```

`src/main.jsx` has one deliberate mistake: `Banner` is 360px wide, wider than a 320px viewport less the body's padding.

## What it gives today (2026-12-14, Chromium 156)

The snapshot is complete: one sheet, read from the CSSOM (`style/cssom`), no problems. The analysis stops before the
banner, on Unknowns of the core, one behind the other:

| Page as written / changed | Stops on |
|---|---|
| as written: `grid-template-columns: repeat(auto-fill, minmax(200px, 1fr))` | `U_LAYOUT_GEOMETRY` "Use a bounded integer grid repeat" (the card grid) |
| the grid changed to `minmax(0, 1fr)`, text measured with the font | `U_LAYOUT_INTRINSIC` on every box from the text up (more than 4 texts' ranges, not laid out at every corner) |
| the grid changed to `minmax(0, 1fr)`, text only assumed (`assumeText` without `textMetrics`) | `U_LAYOUT_FLEX` the header's title: text in a flex item without a max-content width |

So the banner's overflow is not reported yet. The common responsive card grid (`auto-fill` with `minmax(<px>, 1fr)`)
and flex rows of measured text are what real CSS-in-JS pages need next from the core.
