# veriss-solid example

[Solid](https://www.solidjs.com/) components with realistic mistakes (`src/broken/`) and their fixes (`src/fixed/`),
checked with [`veriss-solid`](../../packages/solid-adapter/README.md). They are styled with
[solid-styled-components](https://github.com/solidjs/solid-styled-components) (`styled` and `css`) or with CSS Modules
(`*.module.css`), and use Solid's `<For>`, `<Show>`, `classList` and `style` objects.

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
| `NavMenu.tsx` | none of its own: its module's selector is wrong (next row) | — |
| `NavMenu.module.css` | `.menu > .link`, but the `<a class={styles.link}>` sits in an `<li>`, not directly in the `.menu` list | `W_CSS_SELECTOR_RELATION` |
| `PlanGrid.tsx` | a `styled('ul')` with `grid-template-columns: repeat(3, 200px)` | `E_LAYOUT_TRACKS`, `W_LAYOUT_FIXED_TRACKS` |
| `ProductCard.tsx` | `styles.titel`: a class the module does not define, so the heading gets no class | `E_CSS_MODULE_CLASS` |
| `ProductCard.module.css` | `.title`, which (because of the typo) no element has | `W_CSS_SELECTOR_UNMATCHED` |
| `Search.tsx` | the field `<Show>` renders while open has no label | `E_A11Y_LABEL` |
| `Toast.tsx` | `:global(.dark) .toast` in its module: the look depends on a class outside the component | `E_SCOPE_ESCAPE`, `E_SCOPE_OUTSIDE` |
| `Toast.module.css` | the same rule, whose `.dark` ancestor the markup does not hold | `W_CSS_SELECTOR_RELATION` |

The CSS Modules are read from disk next to the component. A warning about a module's rule is reported at the
module's file and line, with the classes as written.

`tests/examples.test.mjs` (in `pnpm test`) runs both scripts and holds `expected.txt` and this table to the real output.
