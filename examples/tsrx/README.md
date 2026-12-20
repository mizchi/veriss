# veriss-tsrx example

[TSRX](https://github.com/tsrx-org/tsrx) components with realistic mistakes (`src/broken/`) and their fixes
(`src/fixed/`), checked with [`veriss-tsrx`](../../packages/tsrx-adapter/README.md). They use `@if`, `@for`, scoped
`<style>` blocks and `data-veriss` contracts.

## Quick start

In your own project:

```sh
npm install -D veriss veriss-adapter-core veriss-react veriss-solid veriss-tsrx
npx veriss-tsrx --viewport 320-1280 src/**/*.tsrx
```

In this repository (the example uses the workspace packages through `workspace:*`):

```sh
pnpm install
cd examples/tsrx
pnpm run check:broken   # exits 1: prints expected.txt
pnpm run check          # exits 0: no error, no warning
pnpm test               # the fidelity tests below
```

Each state the props make (an `@if` branch, the items of `@for`, a class condition) is checked; a finding names the
state it is in, as `[pinned=true]`. `info` lines are never a pass.

## The pairs

| Component | The mistake | Codes on the broken version |
|---|---|---|
| `Banner.tsrx` | the banner `@if (pinned)` renders has `width: 480px` in its scoped style | `E_LAYOUT_ITEM_SIZE`, `E_LAYOUT_PAGE_OVERFLOW` |
| `PlanGrid.tsrx` | a grid of `repeat(3, 200px)` columns | `E_LAYOUT_TRACKS`, `W_LAYOUT_FIXED_TRACKS` |
| `Price.tsrx` | the retired `data-text-max-length` attribute, which veriss no longer reads | `E_CONTRACT_SYNTAX` |
| `Search.tsrx` | the field `@if (open)` renders has no label | `E_A11Y_LABEL` |
| `Steps.tsrx` | the first step (`i === 0`) is a fixed 420px flex item that does not shrink: with two steps the row is too wide (read in the value dialect: it imports `isle`) | `E_LAYOUT_TRACKS` |

## Two dialects

A component that imports `isle` or `react` is read in the value dialect, where an `@for` item is its value and its
index a number (`Steps.tsrx`); others are read as the Solid target renders them (the other components). See
[veriss-tsrx](../../packages/tsrx-adapter/README.md#two-dialects).

## Fidelity

`test/solid.test.mjs` (the solid dialect) compiles `fixtures/*.tsrx` with the TSRX Solid target (`@tsrx/solid`), renders the result with Solid 2.0's
server render for every combination of props, and checks that the set of markups is exactly the set of states
`veriss-tsrx` expands (classes, attributes and structure; texts compared as present or absent). It also keeps the
measurement behind `U_TSRX_FOR_KEYED_ITEM`: a keyed `@for` that reads its item renders that text empty.

`test/values.test.mjs` (the value dialect) compiles `fixtures/Board.tsrx` with the TSRX React target (`@tsrx/react`)
and renders each state's props with `react-dom/server` (React 19.1.10): every state's markup equals the render, an
`@for` that reads its item and an index that picks a class and a text included. What it normalizes is listed at the
top of the test.
