# Report: the reading list against its intent

The app was written from [INTENT.md](INTENT.md) using only [docs/guide/vue.md](../../docs/guide/vue.md) and
[docs/guide/README.md](../../docs/guide/README.md), then checked twice: by `veriss-vue` (`pnpm run check`, static) and in
Chromium (`visual.mjs`, measured on the built page). Measured 2026-11-30, macOS, Playwright 1.64.1 Chromium. Every
screenshot below was looked at, not only measured.

## Intent, claim by claim

`visual.mjs` measures each claim at 320, 768 and 1280 px wide, and the breakpoints at 479/480, 639/640 and 1023/1024.
Numbers are CSS px from that run.

| # | Claim | Verdict | Evidence |
|---|---|---|---|
| 1 | Title left, unread badge right, one line, badge never wraps or shrinks | met | Centres level at every width; badge 83.8 px wide, one line, right edge on the content edge (304 / 752 / 1180). [320](screenshots/320.png), [768](screenshots/768.png), [1280](screenshots/1280.png). Statically: `data-text-one-line` + `data-text-max-length="10"` on the badge, measured with `--font` (the shrinking mutant below is caught) |
| 2 | Visible label "Title"; input takes the rest, ≥160 px; one row from 480, button full width under it below | met | 479: button below, both 447 wide; 480: one row, input 344; 320: input 288, button 288 under it; 1280: input 976 + Add 96. [320](screenshots/320.png) |
| 3 | Segmented All / Unread / Read: one row, equal widths, active filled, focus visible | met | Widths 95.33 / 95.33 / 95.34 at 320 (359.33 ×3 at 1280); one `aria-pressed="true"`, filled `#1f6feb`; Tab lands on the tab with `:focus-visible`, a navy band and a white line inside it: [on the filled tab](screenshots/320-focus.png), [on a white tab](screenshots/320-focus-unread.png), [768](screenshots/768-focus.png), [1280](screenshots/1280-focus.png). The first version's ring was dark navy on the blue fill, hard to see on the active tab; changed after looking |
| 4 | 1 / 2 / 3 columns below 640 / from 640 / from 1024, gap 16, max 1080 centred | met | Columns 1 / 2 / 3 at 639 / 640 / 1024 (1 at 320, 2 at 768, 3 at 1280); gaps 16 px; at 1280 the content is 1080 wide from x = 100 |
| 4 | Card: title ≤ 2 lines then ellipsis, author one line with ellipsis, chips wrap, button pinned to the bottom so buttons line up | met | Titles 1–2 lines (`-webkit-line-clamp: 2`), authors 20 px (one line); in each row every button bottom is equal and 17 px (padding + border) above the card bottom (411 / 625 at 768). Chips wrap onto a second line at 320 ([320](screenshots/320.png), second card) |
| 4 | A read card is dimmed and still AA | met | Background `#eef0f3` vs `#fff`, text `#57606a`: 5.60:1 for title and author, 15.8:1 for the button |
| 5 | Empty state centred where the first card was; nothing above moves | met | Empty box top 282 at 320 = first card's top 282 (230 = 230 at 768 and 1280); the controls' box identical before and after; text centred. [320](screenshots/320-empty.png), [768](screenshots/768-empty.png), [1280](screenshots/1280-empty.png) |
| 6 | No horizontal overflow at 320; a long unbroken title does not widen its card | met | `scrollWidth` = viewport at every width and in the empty state; the URL card is as wide as the others (288 / 360 / 349) and its title wraps inside (scroll width = client width) |
| 7 | List is ul/li, buttons are buttons, the badge's accessible name is "3 unread" | met | `ul[role=list] > li > article`; every control is a `<button>`; the badge's accessibility snapshot is `paragraph: 3 unread` (visible text, so no ARIA needed) |

Not checkable here: how the page looks with the OS's own `system-ui` on Windows or Linux (one browser on macOS was
used), and with a user's real font-size setting other than 16 px (the checker analyses 200% text statically).

## Scoped styles do not collide

`.title` is defined in AppHeader, BookCard and EmptyState, `.row` in AppHeader, AddForm, BookCard and EmptyState,
`.button` in AddForm, BookCard and EmptyState, each with different declarations. In Chromium (computed styles at
1280, list and empty state; asserted by `visual.mjs`):

| Class | Component | What it gets | Scope ids on the element |
|---|---|---|---|
| `.title` | AppHeader | 24px / 32px, `flex-grow: 1`, ink `#1f2328` | its own |
| `.title` | BookCard | 18px / 24px, `-webkit-line-clamp: 2` | its own |
| `.title` | EmptyState | 18px / 24px, no clamp | its own |
| `.row` | AppHeader / AddForm / BookCard / EmptyState | flex / grid / flex with `margin-top: auto` / block with grey text | AppHeader's root has two: its own and App's |
| `.button` | AddForm / BookCard / EmptyState | blue fill, 96 px / white, 129 px / white, 160 px | its own |
| `.card` | BookCard's root, styled by BookList | `min-width: 0` from BookList's rule | two: BookCard's and BookList's |

The last two rows are Vue's rule that a child's root element carries the parent's scope id. veriss-vue used to report
BookList's `.card` as `W_CSS_SELECTOR_UNMATCHED`; it now keeps the class written on `<BookCard class="card">` and
treats the rule as one that may style that root (`packages/vue-adapter/test/scoped.test.mjs`).

## Findings fixed

From the first `pnpm run check` to the last (each fixed in the component, nothing suppressed):

| Finding | Where | Fix |
|---|---|---|
| `W_LAYOUT_ROOT_FONT_FIXED` | `page.css`: `body { font: 16px/1.5 … }` | `font: 1rem/1.5 …` (first tried `100%`, which made inherited text unmeasurable; then `1rem` was wrongly reported too, a checker bug fixed below) |
| `U_LAYOUT_CSS` auto margins with max-width | `App.vue` `.page { width: 100%; max-width: 1080px; margin: 0 auto }` | the column comes from `body`'s grid: `minmax(0, 1080px)`, `justify-content: center` |
| `U_LAYOUT_CSS` `max(16px, calc(…))` | `App.vue`, the second attempt at centring | same |
| `U_LAYOUT_NOSHIFT` | `App.vue` `.controls` (its box was unknown while the page width was) | gone with the centring fix: the contract is now checked |
| `U_LAYOUT_GEOMETRY` input | `AddForm.vue` `.input { min-height: 44px }` | `height: 44px` |
| `U_LAYOUT_GEOMETRY` percentage height | `BookCard.vue` `.book { height: 100% }` | removed: the li's grid stretches the card |
| `U_LAYOUT_CSS` `justify-self` / `justify-items: center` | `EmptyState.vue` | `display: block; width: 160px; margin-inline: auto` on the button |
| `U_LAYOUT_FLEX` | `AppHeader.vue` `.title { flex: 1 1 auto }` | `flex: 1 1 0%` |
| `W_A11Y_FORCED_COLORS` (info, outside the recommended rules) | `FilterTabs.vue` `.tab.active`, `AddForm.vue` `.button` | a border (transparent on the tabs) |
| `W_LAYOUT_DECLARATION_INERT` | `AppHeader.vue` `justify-content: space-between` (the title grows) | removed. Seen only once text was measured |
| `E_A11Y_TEXT_RESIZE` | `AddForm.vue` "Add" in a fixed 96 px column (introduced to dodge `U_LAYOUT_GRID_FR`) at 200% text | `auto` column with `min-width: 96px`. Seen only once text was measured |
| placeholder text | `BookCard.vue` `{{ book.read ? 'Mark unread' : 'Mark read' }}` | `<template v-if>` / `v-else` literal text: both labels measured |

Last run: `0 error(s), 0 warning(s), 85 not checked or assumed`. The Unknowns:

- Children are checked by their summaries (ADR-0031). 1 × `U_VUE_COMPONENT`: `<BookCard class="card">` in BookList
  passes a class to the child's root, which its summary was made without. `--compose` expands it (and then finds
  `W_LAYOUT_SCROLLBAR_SHIFT` in App: the page fits the viewport in some states and not in others).
- 1 × `U_LAYOUT_CHILD_SIZE` in App: the page asks for `<AppHeader>`'s height, which its summary does not give. As
  the layout stops there, the noshift contract on the controls is not checked either (1 × `U_LAYOUT_NOSHIFT`).
- 5 × `U_A11Y_CHILD` in App: the contrast of each child was judged over what lay behind it where its summary was
  made, which is not known to hold in App.
- 1 × `U_LAYOUT_FLEX` on `.tag` in BookCard: a chip's text is `{{ tag }}`, bounded with `data-text-max-length="24"`;
  a flex item sized by a length domain is not modeled. The chip is guarded in CSS (`max-width: 100%`, ellipsis).
- 1 × `U_LAYOUT_INTRINSIC` on `.button` in BookCard: the button shrinks to its label, in weight 600, where the exact
  fit rule does not decide the label's width (an interpolated weight): a browser may set it up to a fraction of a pixel
  narrower than the model's bound, so the button's width is not decided.
- The rest are `ASSUMPTION`s (the children's are repeated in App, by their summaries): `v-for` at 0 and 2 items, `{{ }}` as placeholder text, default colours, 16 px default font size,
  200% text analysed, text measured with the stand-in font. Two text boxes in BookCard (title, author) stay assumed:
  they are clamped or ellipsised, and a multi-line clamp cannot take a length contract.

`tests/examples.test.mjs` holds this list: any new error, warning or kind of Unknown fails `pnpm test`.

## Mutants (not shipped)

Each mutant was applied to the app, checked with `pnpm run check`, built, measured with `visual.mjs`, and reverted.

| Mutant | veriss-vue | Browser |
|---|---|---|
| Let the badge shrink (`flex: 0 1 auto; min-width: 0`, no `nowrap`) beside a title with `flex: 0 0 240px` | caught: `E_LAYOUT_CONTENT .badge requires 79.98px but receives 45.99px` (at 354 px), `W_LAYOUT_LONG_WORD` | badge 36 px wide on two lines at 320, page 327 px wide |
| Stop the button row wrapping below 480 (`minmax(160px, 1fr) auto` always) | missed: nothing overflows; "below 480 the button goes under" is intent the checker is not told | input 184 with Add beside it at 320 |
| Same, with the input's minimum 200 px | caught: `E_LAYOUT_TRACKS .row requires 304px but receives 296px`, `E_A11Y_TEXT_RESIZE` | Add's right edge on the page edge at 320 |
| Drop `min-width: 0` / `minmax(0, …)` from the grid, and `overflow-wrap: anywhere` from the title | missed: the title is `{{ book.title }}`, placeholder text; a two-line clamp takes no length contract | card widths unchanged (`overflow: hidden` holds them), but the URL is cut off unwrapped (scroll width 587 in a 254 box) |
| Read card text `#9aa1a9` | caught: `E_A11Y_CONTRAST .title has contrast 2.29:1, below 4.5:1 [book.read=true]` (and `.author`) | 2.29:1 measured |
| (a) EmptyState `<style>` without `scoped` | caught: `E_SCOPE_GLOBAL` on `.empty`, `.title`, `.row`, `.button`, `.button:focus-visible` | leak: the header title turns grey (`.row`'s colour), the Add button and every card button become 160 px wide and centred ([screenshot](screenshots/mutant-a-unscoped-style-320.png)) |
| (b) `:global(.title) { text-transform: uppercase }` in BookCard | caught: `E_SCOPE_ESCAPE` | leak: the header and empty-state titles turn uppercase |
| (c) BookList `.grid :deep(.title) { color: #b00020 }` | caught: `E_SCOPE_ESCAPE` | the cards' titles turn red: the parent restyles the child's inside |
| (d) BookCard `.titel { … }` | caught: `W_CSS_SELECTOR_UNMATCHED … did you mean .title?` | nothing visible (the rule matches nothing) |

Caught 7 of 9. The two misses are the same kind: the checker does not know an intent it is not told (a breakpoint the
page should switch at) or a value it is not shown (a title's length, which no contract can bound for multi-line text).
Before `--font` was added to the check, the badge mutant was missed too, and the read-card contrast mutant was only a
warning (`W_A11Y_CONTRAST_UNPLACED`).

## Friction: what the guide did not answer, and what was done

| # | Friction | Resolution |
|---|---|---|
| 1 | Nearly every text box was "sized by assumption": the `system-ui` stack has no font file, and the guide only showed `--font Roboto=…` | Guide: `--font system-ui=<stand-in>` and its cost (widths a few px off the OS font). It turned two hidden defects into findings (above) |
| 2 | `{{ a ? 'x' : 'y' }}` is placeholder text, so a button label could not be measured; not said anywhere | Guide: write `<template v-if>` / `v-else` literal text |
| 3 | The guide warned `data-text-max-length` is slow (39 s); unclear whether to use it on a badge | It took about a second for a 10-character bound with `data-text-chars`; the Vue guide says so |
| 4 | `body { font: 1rem/1.5 }` (the fix the warning suggests) was reported as `W_LAYOUT_ROOT_FONT_FIXED` | Checker bug: the rule tested the computed size. Fixed in `packages/veriss/src/layout/engine.mjs`, failing test first (`test/root-font-size.test.mjs`) |
| 5 | `font: 100%` instead made inherited text unmeasurable ("not a px size"), with no hint why | Guide: use `1rem`. Left as a gap (TODO.md) |
| 6 | Which centring patterns the checker can lay out was not documented: three common ones were Unknown | Guide: a table of the patterns that were Unknown and what to write instead |
| 7 | Where to put page layout, given that the checker has no `#app` | Guide: style `body`, not `#app` |
| 8 | BookList's `.card` (on `<BookCard class="card">`) was reported unmatched though Vue applies it | Adapter fix (the class is kept on the boundary), failing test first |
| 9 | `E_SCOPE_*` lines pointed at the template's `class="…"` instead of the rule | Fixed in `adapter-core/src/lint.mjs` (the rule's line), failing test first |
| 10 | `<style lang="scss">` with a `$variable` produced `not checked: node.selectors is not iterable` | `U_VUE_STYLE_LANG` names the language; the core names a declaration outside any rule. Tests first |
| 11 | A `v-for` of tabs with `:class="{ active: … }"` checks "all active" and "none active", never "one active" | Guide: say so; the fill and contrast are still checked in both |
| 12 | Why `.card .title` from the parent (subject inside the child) is unmatched while `.card` is not | Guide: the scoped-CSS table, from Vue's `compileStyle` output and the browser |
