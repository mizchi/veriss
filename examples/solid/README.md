# veriss-solid example

[Solid](https://www.solidjs.com/) components with realistic mistakes (`src/broken/`) and their fixes (`src/fixed/`),
checked with [`veriss-solid`](../../packages/solid-adapter/README.md). They are styled with
[solid-styled-components](https://github.com/solidjs/solid-styled-components) (`styled` and `css`), and use Solid's
`<For>`, `<Show>`, `classList` and `style` objects.

## Quick start

In your own project:

```sh
npm install -D veriss veriss-adapter-core veriss-react veriss-solid
npx veriss-solid --viewport 320-1280 src/**/*.tsx
```

In this repository (the example uses the workspace packages through `workspace:*`):

```sh
pnpm install
cd examples/solid
pnpm run check:broken   # exits 1: prints expected.txt
pnpm run check          # exits 0: no error, no warning
```

The checker reads the source: it needs neither `solid-js` nor a build, so this example does not install them. Each
state the props make (`<Show when>`, a `classList` condition, the items of `<For>`) is checked; a finding names the
state it is in, as `[pinned=true]`. `info` lines are never a pass.

## The pairs

| Component | The mistake | Codes on the broken version |
|---|---|---|
| `Banner.tsx` | the class a `classList` condition adds (a `css` class) sets `width: 480px` | `E_LAYOUT_ITEM_SIZE`, `E_LAYOUT_PAGE_OVERFLOW` |
| `PlanGrid.tsx` | a `styled('ul')` with `grid-template-columns: repeat(3, 200px)` | `E_LAYOUT_TRACKS`, `W_LAYOUT_FIXED_TRACKS` |
| `Search.tsx` | the field `<Show>` renders while open has no label | `E_A11Y_LABEL` |

`tests/examples.test.mjs` (in `pnpm test`) runs both scripts and holds `expected.txt` and this table to the real output.
