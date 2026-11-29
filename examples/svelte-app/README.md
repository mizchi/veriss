# veriss-svelte on a whole app: a reading list

A small Svelte 5 app (Vite, no framework CSS, no web fonts, in-memory data) built from the visual intent in
[INTENT.md](INTENT.md), checked with [`veriss-svelte`](../../packages/svelte-adapter/README.md) component by component,
then built and looked at in Chromium. [REPORT.md](REPORT.md) is the record: every intent claim with its evidence, the
findings fixed, which deliberately broken copies veriss caught, and the questions the docs did not answer. The guide
section this example backs is [docs/guide/svelte.md](../../docs/guide/svelte.md) (Japanese), "1 つのコンポーネントでなく、
アプリを検査する" and "スコープ付きの CSS と衝突".

```
src/
  page.css              the page around the app (reset, body font and colours): passed as --page-css
  main.js, books.js     mount; the data (?state=empty, ?state=long, ?state=unread-only for the screenshots)
  App.svelte            root: <main class="app"> composing the children below
  lib/AppHeader.svelte  title + unread-count badge
  lib/AddForm.svelte    label, input, Add button
  lib/FilterTabs.svelte All / Unread / Read (filter: 'all' | 'unread' | 'read')
  lib/BookList.svelte   ul/li grid of BookCard, or EmptyState
  lib/BookCard.svelte   title, author, tag chips, Mark read / Mark unread
  lib/EmptyState.svelte the empty message
context/                the place a parent gives a child, as body CSS (second --page-css)
visual/                 Playwright (Chromium) screenshots, measurements and mutants
screenshots/            the screenshots REPORT.md cites (webp)
```

## Run

```sh
pnpm install                                   # at the repository root
pnpm --filter veriss-example-svelte-app dev    # http://localhost:5173/ (?state=empty, ?state=long)
pnpm --filter veriss-example-svelte-app build
```

## Check

```sh
cd examples/svelte-app
pnpm run check      # three veriss-svelte runs; each ends "0 error(s), 0 warning(s), N not checked or assumed"
```

`check` runs veriss-svelte once per *place* a component is rendered in, because each file is checked as if it were
placed directly in the page's body:

| Run | Files | `--page-css` |
|---|---|---|
| the root | `App.svelte` | `src/page.css` |
| App's children | `AppHeader`, `AddForm`, `FilterTabs`, `BookList`, `EmptyState` | `src/page.css`, then `context/in-app.css` (App's `main`: 16px padding, at most 1080px, centred) |
| the card | `BookCard` | `src/page.css`, then `context/in-card-cell.css` (one cell of BookList's 1/2/3-column grid inside App's main) |

All three pass `--font system-ui=…/roboto-variable.ttf`: the page's `font-family` is `system-ui, sans-serif`, and with
the font file the checker measures static text (labels, tab names, button labels) instead of assuming it. The real
`system-ui` font differs per OS, so this checks "the text set in that font"; the browser shots are the check of the real one.

`tests/examples.test.mjs` runs `check` in CI (the `unit` job's root tests): no error, no warning, exit 0.

## Look

```sh
pnpm run build && pnpm run shoot   # Chromium only: visual/out/*.png and visual/out/measure.json
pnpm run summary                   # the numbers each INTENT.md claim is judged on, per shot
pnpm run mutants                   # deliberately broken copies (never shipped): veriss findings + what Chromium shows
```

## What veriss decided, and what it left Unknown

Decided (no error, no warning) across 320–1280px wide and 480–900px tall, in every template state (BookCard read and
unread with 0 and 2 tags; FilterTabs with each filter value; BookList with books and empty), at 100% and 200% text:
nothing sticks out of its box or the viewport, no control lacks a name or label, text contrast is AA (the focus-ring
contrast rule, outside the recommended set, no longer reports either), scoped selectors all match an element of their own component, and no CSS leaves its
component (no `:global`).

Left Unknown or assumed (info), each judged in [REPORT.md](REPORT.md#what-is-left-unknown-and-why-that-is-acceptable):

- `U_SVELTE_COMPONENT` in `App` and `BookList`: the child's markup is checked in the child's own run.
- `U_A11Y_ORDER` in `BookList`: the order of the grid cells depends on the cards' content; nothing reorders them.
- The dynamic texts (book title, author, badge count) are placeholders: their length is not known. The title is
  clamped to two lines and breaks anywhere, the author is ellipsised; the long-URL title was checked in the browser.
  Tag chips (`data-text-max-length="20" data-text-one-line`) and the badge (`data-text-max-length="3"`) are bounded
  and measured.
- Event attributes (`onclick`, `onsubmit`) are placeholders; the UA default colours, the 16px root font and the 200%
  text size are stated assumptions.

What no file's check can show, and the browser did: the toggle buttons lining up across a row, the empty state sitting
where the first card would, and the header/form/tabs not moving between empty and non-empty (claims 4 and 5).
